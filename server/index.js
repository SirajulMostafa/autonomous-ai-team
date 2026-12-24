import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { OfficeStore } from './store.js';
import { ParallelTaskRunner } from './engine/taskRunner.js';
import { TaskScheduler, computeNextRunAt, describeCron, isValidCron } from './engine/scheduler.js';
import { testGeminiConnection } from './engine/aiProvider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.use(express.json({ limit: '1mb' }));

const store = new OfficeStore();
const runner = new ParallelTaskRunner(store);
const scheduler = new TaskScheduler(store, runner);
scheduler.start();

// --- Health & Telemetry ---
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    officeName: store.state.officeName,
    uptimeSec: Math.round(process.uptime()),
    runner: runner.getStats(),
  });
});

// --- Full Office Snapshot ---
app.get('/api/office', (_req, res) => {
  res.json({
    ...store.getSnapshot(),
    runner: runner.getStats(),
  });
});

// --- Server-Sent Events (Live Real-Time Updates) ---
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  sendEvent({
    type: 'connected',
    timestamp: new Date().toISOString(),
    payload: { runner: runner.getStats() },
  });

  const onUpdate = (evt) => sendEvent(evt);
  store.on('update', onUpdate);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    store.off('update', onUpdate);
  });
});

// --- Agents CRUD ---
app.post('/api/agents', (req, res) => {
  const { name, role } = req.body || {};
  if (!name || !String(name).trim() || !role || !String(role).trim()) {
    return res.status(400).json({ error: 'Agent name and role are required.' });
  }
  const agent = store.addAgent(req.body);
  res.status(201).json(agent);
});

app.patch('/api/agents/:id', (req, res) => {
  const updated = store.updateAgent(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Agent not found.' });
  res.json(updated);
});

app.delete('/api/agents/:id', (req, res) => {
  if (store.state.agents.length <= 1) {
    return res.status(400).json({ error: 'At least one AI agent must remain in the office.' });
  }
  const ok = store.deleteAgent(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Agent not found.' });
  res.json({ ok: true });
});

// --- Tasks, Parallel Execution, Scheduling & Approvals ---
app.post('/api/tasks', (req, res) => {
  const { title } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Task title is required.' });
  }
  if (req.body.scheduleType === 'recurring' && req.body.cronExpression && !isValidCron(req.body.cronExpression)) {
    return res.status(400).json({ error: 'Invalid 5-field cron expression (e.g. "*/15 * * * *").' });
  }
  const task = runner.createTask(req.body);
  res.status(201).json(task);
});

app.post('/api/tasks/:id/run', (req, res) => {
  const result = runner.enqueueTask(req.params.id, { force: Boolean(req.body?.force) });
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(result.task);
});

app.post('/api/tasks/run-all', (_req, res) => {
  const started = runner.runAllQueued();
  res.json({ ok: true, started });
});

app.patch('/api/tasks/:id/schedule', (req, res) => {
  const task = store.getTask(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found.' });

  const { scheduleEnabled, cronExpression, scheduledAt, scheduleType } = req.body || {};
  if (cronExpression !== undefined && cronExpression && !isValidCron(cronExpression)) {
    return res.status(400).json({ error: 'Invalid cron expression.' });
  }

  const updated = store.updateTask(req.params.id, (t) => {
    if (scheduleType) t.scheduleType = scheduleType;
    if (cronExpression) {
      t.cronExpression = cronExpression.trim();
      t.scheduleLabel = describeCron(t.cronExpression);
    }
    if (scheduledAt !== undefined) {
      t.scheduledAt = scheduledAt;
    }
    if (typeof scheduleEnabled === 'boolean') {
      t.scheduleEnabled = scheduleEnabled;
    }
    if (t.scheduleEnabled) {
      if (t.scheduleType === 'recurring' && t.cronExpression) {
        t.nextRunAt = computeNextRunAt(t.cronExpression);
      } else if (t.scheduleType === 'once' && t.scheduledAt) {
        t.nextRunAt = t.scheduledAt;
      }
      if (t.status === 'queued' || t.status === 'completed') {
        t.status = 'scheduled';
      }
    } else {
      t.nextRunAt = null;
      if (t.status === 'scheduled') {
        t.status = 'queued';
      }
    }
  });

  res.json(updated);
});

app.post('/api/tasks/:id/approve', (req, res) => {
  const result = runner.approveTask(req.params.id);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(result.task);
});

app.post('/api/tasks/:id/revise', (req, res) => {
  const result = runner.requestRevision(req.params.id, req.body?.feedback);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(result.task);
});

app.delete('/api/tasks/:id', (req, res) => {
  const ok = store.deleteTask(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Task not found.' });
  res.json({ ok: true });
});

// --- Playbooks & Engineering Manager Directive Decomposition ---
app.post('/api/playbooks/:id/launch', (req, res) => {
  const result = runner.launchPlaybook(req.params.id, req.body?.goal);
  if (!result.ok) return res.status(404).json({ error: result.error });
  res.status(201).json(result);
});

app.post('/api/directives', (req, res) => {
  const goal = req.body?.goal;
  if (!goal || !String(goal).trim()) {
    return res.status(400).json({ error: 'Please enter a goal or directive for your team.' });
  }
  const result = runner.decomposeDirective(goal);
  res.status(201).json(result);
});

// --- Meeting Room Messages ---
app.post('/api/messages', (req, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content) return res.status(400).json({ error: 'Message content is required.' });
  const msg = store.addMessage({
    senderId: 'ceo',
    senderName: 'You (CEO)',
    senderRole: 'Founder / Lead',
    type: 'chat',
    content,
  });
  res.status(201).json(msg);
});

// --- Knowledge Base ---
app.post('/api/knowledge', (req, res) => {
  const { title, content } = req.body || {};
  if (!title || !String(title).trim() || !content || !String(content).trim()) {
    return res.status(400).json({ error: 'Document title and content are required.' });
  }
  const doc = store.addKnowledgeDoc(req.body);
  res.status(201).json(doc);
});

app.delete('/api/knowledge/:id', (req, res) => {
  const ok = store.deleteKnowledgeDoc(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Document not found.' });
  res.json({ ok: true });
});

// --- Settings & Demo Reset ---
app.patch('/api/settings', (req, res) => {
  const updated = store.updateSettings(req.body || {});
  runner.drainQueue();
  res.json(updated);
});

app.post('/api/settings/test-gemini', async (req, res) => {
  const apiKey = req.body?.geminiApiKey || store.settings.geminiApiKey;
  const model = req.body?.geminiModel || store.settings.geminiModel;
  const result = await testGeminiConnection(apiKey, model);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/reset', (_req, res) => {
  const snapshot = store.resetDemo();
  res.json({ ...snapshot, runner: runner.getStats() });
});

// --- Serve Built Frontend in Production ---
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Autonomous AI Team] API server running at http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  scheduler.stop();
  server.close(() => process.exit(0));
});
