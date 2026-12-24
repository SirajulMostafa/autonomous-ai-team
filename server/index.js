import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OfficeStore } from './store.js';
import { ParallelTaskRunner } from './engine/taskRunner.js';
import { TaskScheduler, computeNextRunAt, describeCron, isValidCron } from './engine/scheduler.js';
import { testGeminiConnection } from './engine/aiProvider.js';
import { ProjectBuilder } from './engine/projectBuilder.js';
import {
  PREVIEW_MIME_TYPES,
  buildWorkspaceZipBuffer,
  deleteProjectWorkspace,
  listWorkspaceFiles,
  readWorkspaceFile,
  resolveWorkspaceFile,
  writeWorkspaceFile,
} from './engine/workspaceManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const PORT = Number(process.env.PORT) || 3001;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const store = new OfficeStore();
const runner = new ParallelTaskRunner(store);
const projectBuilder = new ProjectBuilder(store, runner);
const scheduler = new TaskScheduler(store, runner);
scheduler.start();

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  try {
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
    });
    res.end(data);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

async function handleApi(req, res, method, pathname, url) {
  // --- Health & Telemetry ---
  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      officeName: store.state.officeName,
      uptimeSec: Math.round(process.uptime()),
      runner: runner.getStats(),
    });
  }

  // --- Full Office Snapshot ---
  if (method === 'GET' && pathname === '/api/office') {
    return sendJson(res, 200, {
      ...store.getSnapshot(),
      runner: runner.getStats(),
    });
  }

  // --- Server-Sent Events (Live Real-Time Updates) ---
  if (method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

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
    return;
  }

  const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await readJsonBody(req) : {};

  // --- Agents CRUD ---
  if (method === 'POST' && pathname === '/api/agents') {
    const { name, role } = body;
    if (!name || !String(name).trim() || !role || !String(role).trim()) {
      return sendJson(res, 400, { error: 'Agent name and role are required.' });
    }
    const agent = store.addAgent(body);
    return sendJson(res, 201, agent);
  }

  let match = pathname.match(/^\/api\/agents\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    if (method === 'PATCH') {
      const updated = store.updateAgent(id, body);
      if (!updated) return sendJson(res, 404, { error: 'Agent not found.' });
      return sendJson(res, 200, updated);
    }
    if (method === 'DELETE') {
      if (store.state.agents.length <= 1) {
        return sendJson(res, 400, { error: 'At least one AI agent must remain in the office.' });
      }
      const ok = store.deleteAgent(id);
      if (!ok) return sendJson(res, 404, { error: 'Agent not found.' });
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- Tasks ---
  if (method === 'POST' && pathname === '/api/tasks') {
    const { title } = body;
    if (!title || !String(title).trim()) {
      return sendJson(res, 400, { error: 'Task title is required.' });
    }
    if (body.scheduleType === 'recurring' && body.cronExpression && !isValidCron(body.cronExpression)) {
      return sendJson(res, 400, { error: 'Invalid 5-field cron expression (e.g. "*/15 * * * *").' });
    }
    const task = runner.createTask(body);
    return sendJson(res, 201, task);
  }

  if (method === 'POST' && pathname === '/api/tasks/run-all') {
    const started = runner.runAllQueued();
    return sendJson(res, 200, { ok: true, started });
  }

  match = pathname.match(/^\/api\/tasks\/([^/]+)\/(run|schedule|approve|revise)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const action = match[2];

    if (method === 'POST' && action === 'run') {
      const result = runner.enqueueTask(id, { force: Boolean(body.force) });
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, result.task);
    }

    if (method === 'PATCH' && action === 'schedule') {
      const task = store.getTask(id);
      if (!task) return sendJson(res, 404, { error: 'Task not found.' });
      const { scheduleEnabled, cronExpression, scheduledAt, scheduleType } = body;
      if (cronExpression !== undefined && cronExpression && !isValidCron(cronExpression)) {
        return sendJson(res, 400, { error: 'Invalid cron expression.' });
      }
      const updated = store.updateTask(id, (t) => {
        if (scheduleType) t.scheduleType = scheduleType;
        if (cronExpression) {
          t.cronExpression = cronExpression.trim();
          t.scheduleLabel = describeCron(t.cronExpression);
        }
        if (scheduledAt !== undefined) t.scheduledAt = scheduledAt;
        if (typeof scheduleEnabled === 'boolean') t.scheduleEnabled = scheduleEnabled;
        if (t.scheduleEnabled) {
          if (t.scheduleType === 'recurring' && t.cronExpression) {
            t.nextRunAt = computeNextRunAt(t.cronExpression);
          } else if (t.scheduleType === 'once' && t.scheduledAt) {
            t.nextRunAt = t.scheduledAt;
          }
          if (t.status === 'queued' || t.status === 'completed') t.status = 'scheduled';
        } else {
          t.nextRunAt = null;
          if (t.status === 'scheduled') t.status = 'queued';
        }
      });
      return sendJson(res, 200, updated);
    }

    if (method === 'POST' && action === 'approve') {
      const result = runner.approveTask(id);
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, result.task);
    }

    if (method === 'POST' && action === 'revise') {
      const result = runner.requestRevision(id, body.feedback);
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, result.task);
    }
  }

  match = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (match && method === 'DELETE') {
    const id = decodeURIComponent(match[1]);
    const ok = store.deleteTask(id);
    if (!ok) return sendJson(res, 404, { error: 'Task not found.' });
    return sendJson(res, 200, { ok: true });
  }

  // --- Playbooks & Directives ---
  match = pathname.match(/^\/api\/playbooks\/([^/]+)\/launch$/);
  if (match && method === 'POST') {
    const id = decodeURIComponent(match[1]);
    const result = runner.launchPlaybook(id, body.goal);
    if (!result.ok) return sendJson(res, 404, { error: result.error });
    return sendJson(res, 201, result);
  }

  if (method === 'POST' && pathname === '/api/directives') {
    const goal = body.goal;
    if (!goal || !String(goal).trim()) {
      return sendJson(res, 400, { error: 'Please enter a goal or directive for your team.' });
    }
    return sendJson(res, 201, runner.decomposeDirective(goal));
  }

  // --- Meeting Room Messages ---
  if (method === 'POST' && pathname === '/api/messages') {
    const content = String(body.content || '').trim();
    if (!content) return sendJson(res, 400, { error: 'Message content is required.' });
    const msg = store.addMessage({
      senderId: 'ceo',
      senderName: 'You (CEO)',
      senderRole: 'Founder / Lead',
      type: 'chat',
      content,
    });
    return sendJson(res, 201, msg);
  }

  // --- Knowledge Base ---
  if (method === 'POST' && pathname === '/api/knowledge') {
    const { title, content } = body;
    if (!title || !String(title).trim() || !content || !String(content).trim()) {
      return sendJson(res, 400, { error: 'Document title and content are required.' });
    }
    const doc = store.addKnowledgeDoc(body);
    return sendJson(res, 201, doc);
  }

  match = pathname.match(/^\/api\/knowledge\/([^/]+)$/);
  if (match && method === 'DELETE') {
    const id = decodeURIComponent(match[1]);
    const ok = store.deleteKnowledgeDoc(id);
    if (!ok) return sendJson(res, 404, { error: 'Document not found.' });
    return sendJson(res, 200, { ok: true });
  }

  // --- Real End-to-End Project Builder ---
  if (method === 'GET' && pathname === '/api/projects') {
    const projects = (store.state.projects || []).map((p) => ({
      ...p,
      files: listWorkspaceFiles(p.id),
    }));
    return sendJson(res, 200, projects);
  }

  if (method === 'POST' && pathname === '/api/projects') {
    const result = projectBuilder.createAndBuildProject(body);
    if (!result.ok) return sendJson(res, 400, { error: result.error });
    return sendJson(res, 201, result.project);
  }

  match = pathname.match(/^\/api\/projects\/([^/]+)\/file$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const project = store.getProject(id);
    if (!project) return sendJson(res, 404, { error: 'Project not found.' });

    if (method === 'GET') {
      const filePath = url.searchParams.get('path') || '';
      const file = readWorkspaceFile(id, filePath);
      if (!file) return sendJson(res, 404, { error: `File "${filePath}" not found.` });
      return sendJson(res, 200, file);
    }

    if (method === 'PUT') {
      const filePath = String(body.path || '').trim();
      if (!filePath) return sendJson(res, 400, { error: 'File path is required.' });
      const saved = writeWorkspaceFile(id, filePath, body.content ?? '');
      store.updateProject(id, (p) => {
        p.files = listWorkspaceFiles(id);
        p.updatedAt = new Date().toISOString();
      });
      return sendJson(res, 200, saved);
    }
  }

  match = pathname.match(/^\/api\/projects\/([^/]+)\/(verify|approve|download)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const action = match[2];
    const project = store.getProject(id);
    if (!project) return sendJson(res, 404, { error: 'Project not found.' });

    if (method === 'POST' && action === 'verify') {
      const report = await projectBuilder.runQaAndAutoFix(id);
      return sendJson(res, 200, { project: store.getProject(id), verification: report });
    }

    if (method === 'POST' && action === 'approve') {
      const result = await projectBuilder.approveProject(id);
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, result.project);
    }

    if (method === 'GET' && action === 'download') {
      const zipBuf = buildWorkspaceZipBuffer(id);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${id}.zip"`,
        'Content-Length': zipBuf.length,
      });
      return res.end(zipBuf);
    }
  }

  match = pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    if (method === 'GET') {
      const project = store.getProject(id);
      if (!project) return sendJson(res, 404, { error: 'Project not found.' });
      return sendJson(res, 200, { ...project, files: listWorkspaceFiles(id) });
    }
    if (method === 'DELETE') {
      const ok = store.deleteProject(id);
      if (!ok) return sendJson(res, 404, { error: 'Project not found.' });
      deleteProjectWorkspace(id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- Settings & Demo Reset ---
  if (method === 'PATCH' && pathname === '/api/settings') {
    const updated = store.updateSettings(body);
    runner.drainQueue();
    return sendJson(res, 200, updated);
  }

  if (method === 'POST' && pathname === '/api/settings/test-gemini') {
    const apiKey = body.geminiApiKey || store.settings.geminiApiKey;
    const model = body.geminiModel || store.settings.geminiModel;
    const result = await testGeminiConnection(apiKey, model);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  if (method === 'POST' && pathname === '/api/reset') {
    const snapshot = store.resetDemo();
    return sendJson(res, 200, { ...snapshot, runner: runner.getStats() });
  }

  return sendJson(res, 404, { error: `Unknown API endpoint: ${method} ${pathname}` });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, method, pathname, url);
      return;
    }

    // Live Preview Server for generated projects: /preview/<projectId>/<file>
    const previewMatch = pathname.match(/^\/preview\/([^/]+)(\/.*)?$/);
    if (previewMatch && method === 'GET') {
      const projectId = decodeURIComponent(previewMatch[1]);
      if (!previewMatch[2]) {
        res.writeHead(302, { Location: `/preview/${encodeURIComponent(projectId)}/` });
        return res.end();
      }
      const relPath = previewMatch[2] === '/' ? 'index.html' : previewMatch[2].replace(/^\/+/, '');
      try {
        const { resolved } = resolveWorkspaceFile(projectId, relPath);
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          const ext = path.extname(resolved).toLowerCase();
          const data = fs.readFileSync(resolved);
          res.writeHead(200, {
            'Content-Type': PREVIEW_MIME_TYPES[ext] || 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'Content-Length': data.length,
          });
          return res.end(data);
        }
      } catch {
        // Fall through to 404
      }
      return sendJson(res, 404, { error: 'Preview file not found in project workspace.' });
    }

    // Serve pre-built frontend from public/
    if (fs.existsSync(PUBLIC_DIR)) {
      const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const resolved = path.resolve(PUBLIC_DIR, requested);
      if (resolved.startsWith(PUBLIC_DIR) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        serveStaticFile(res, resolved);
        return;
      }
      const indexFile = path.join(PUBLIC_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        serveStaticFile(res, indexFile);
        return;
      }
    }

    sendJson(res, 404, {
      error: 'Frontend build not found in public/. Run "npm install && npm run build" to build it.',
    });
  } catch (err) {
    sendJson(res, 400, { error: err?.message || 'Internal server error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[Autonomous AI Team] Virtual Office running at http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  scheduler.stop();
  server.close(() => process.exit(0));
});
