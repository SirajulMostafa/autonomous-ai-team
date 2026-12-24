import { generateDeliverable } from './aiProvider.js';
import { computeNextRunAt, describeCron, isValidCron } from './scheduler.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ROLE_STAGES = {
  architect: [
    { stage: 'context', pct: 20, action: 'Reading Engineering Knowledge Base & system constraints' },
    { stage: 'design', pct: 48, action: 'Drafting API contracts, schemas & sequence boundaries' },
    { stage: 'tradeoffs', pct: 74, action: 'Evaluating scalability & failure recovery trade-offs' },
    { stage: 'artifact', pct: 92, action: 'Compiling Architecture Decision Record (ADR)' },
  ],
  backend: [
    { stage: 'context', pct: 18, action: 'Inspecting upstream specs & service dependencies' },
    { stage: 'coding', pct: 45, action: 'Implementing service routes, queue handlers & validation' },
    { stage: 'testing', pct: 75, action: 'Running edge-case assertions & concurrency checks' },
    { stage: 'artifact', pct: 92, action: 'Packaging PR diff & verification checklist' },
  ],
  frontend: [
    { stage: 'context', pct: 20, action: 'Reviewing UX flows, tokens & accessibility guidelines' },
    { stage: 'coding', pct: 50, action: 'Building responsive components & keyboard interactions' },
    { stage: 'a11y', pct: 78, action: 'Verifying WCAG contrast, focus order & light/dark tokens' },
    { stage: 'artifact', pct: 92, action: 'Finalizing component blueprint & UI report' },
  ],
  reviewer: [
    { stage: 'context', pct: 22, action: 'Loading diff context & OWASP security checklist' },
    { stage: 'audit', pct: 55, action: 'Scanning for injection flaws, race conditions & edge cases' },
    { stage: 'perf', pct: 80, action: 'Checking event-loop safety & payload bounds' },
    { stage: 'artifact', pct: 94, action: 'Publishing structured PR review & verdict' },
  ],
  qa: [
    { stage: 'context', pct: 20, action: 'Mapping acceptance criteria & regression boundaries' },
    { stage: 'testing', pct: 52, action: 'Executing happy-path, error-handling & parallel load tests' },
    { stage: 'ci', pct: 80, action: 'Validating build checks & deployment runbook' },
    { stage: 'artifact', pct: 94, action: 'Generating QA verification matrix' },
  ],
  default: [
    { stage: 'context', pct: 25, action: 'Analyzing task requirements & team context' },
    { stage: 'execution', pct: 58, action: 'Executing assigned engineering workflow' },
    { stage: 'artifact', pct: 90, action: 'Writing structured deliverable & handoff summary' },
  ],
};

function getStagesForAgent(agent) {
  const r = (agent?.role || '').toLowerCase();
  if (r.includes('architect')) return ROLE_STAGES.architect;
  if (r.includes('backend')) return ROLE_STAGES.backend;
  if (r.includes('frontend')) return ROLE_STAGES.frontend;
  if (r.includes('review')) return ROLE_STAGES.reviewer;
  if (r.includes('qa') || r.includes('devops')) return ROLE_STAGES.qa;
  return ROLE_STAGES.default;
}

export class ParallelTaskRunner {
  constructor(store) {
    this.store = store;
    this.activeTaskIds = new Set();
    this.pendingQueue = [];
  }

  getStats() {
    return {
      activeCount: this.activeTaskIds.size,
      maxConcurrency: this.store.settings.maxConcurrency,
      queuedWorkerCount: this.pendingQueue.length,
      activeTaskIds: Array.from(this.activeTaskIds),
    };
  }

  createTask(input) {
    const nowIso = new Date().toISOString();
    const id = `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const scheduleType = ['now', 'once', 'recurring'].includes(input.scheduleType)
      ? input.scheduleType
      : 'now';

    let cronExpression = null;
    let scheduledAt = null;
    let nextRunAt = null;
    let scheduleEnabled = false;
    let scheduleLabel = 'Immediate';

    if (scheduleType === 'recurring') {
      const expr = (input.cronExpression || '*/15 * * * *').trim();
      cronExpression = isValidCron(expr) ? expr : '*/15 * * * *';
      nextRunAt = computeNextRunAt(cronExpression);
      scheduleEnabled = true;
      scheduleLabel = describeCron(cronExpression);
    } else if (scheduleType === 'once' && input.scheduledAt) {
      const parsed = Date.parse(input.scheduledAt);
      if (!Number.isNaN(parsed)) {
        scheduledAt = new Date(parsed).toISOString();
        nextRunAt = scheduledAt;
        scheduleEnabled = true;
        scheduleLabel = `Once at ${new Date(parsed).toLocaleString()}`;
      }
    } else if (input.startMode === 'queue') {
      scheduleLabel = 'Manual Queue';
    }

    const assignee =
      this.store.getAgent(input.assigneeId) ||
      this.pickBestAgent(`${input.title} ${input.description || ''}`);

    const dependsOnTaskId = input.dependsOnTaskId || null;
    const upstreamTask = dependsOnTaskId ? this.store.getTask(dependsOnTaskId) : null;
    const blockedByDependency = Boolean(upstreamTask && upstreamTask.status !== 'completed');

    let initialStatus = 'queued';
    if (scheduleEnabled && !blockedByDependency) {
      initialStatus = 'scheduled';
    }

    const task = {
      id,
      title: String(input.title || 'Untitled Engineering Task').trim(),
      description: String(input.description || '').trim(),
      assigneeId: assignee ? assignee.id : null,
      priority: ['high', 'medium', 'low'].includes(input.priority) ? input.priority : 'medium',
      status: initialStatus,
      requiresApproval: Boolean(input.requiresApproval),
      scheduleType,
      scheduleLabel: blockedByDependency ? `Waits on "${upstreamTask.title.slice(0, 28)}"` : scheduleLabel,
      cronExpression,
      scheduledAt,
      nextRunAt,
      scheduleEnabled,
      dependsOnTaskId,
      progress: 0,
      createdAt: nowIso,
      startedAt: null,
      completedAt: null,
      revisionNotes: '',
      runCount: 0,
      estimatedTokens: 0,
      logs: [
        {
          time: nowIso,
          stage: 'created',
          message: `Assigned to ${assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned'}${
            blockedByDependency ? ' — waiting for upstream dependency' : ''
          }.`,
        },
      ],
      artifact: null,
    };

    this.store.addTask(task);

    // Automatically start if immediate & unblocked & not explicitly queue-only
    if (scheduleType === 'now' && input.startMode !== 'queue' && !blockedByDependency) {
      this.enqueueTask(task.id);
    }

    return task;
  }

  pickBestAgent(text) {
    const lower = String(text || '').toLowerCase();
    const agents = this.store.state.agents;
    const findByRole = (kw) => agents.find((a) => a.role.toLowerCase().includes(kw));

    if (/architect|design|schema|adr|system|spec|diagram/.test(lower)) {
      return findByRole('architect') || agents[0];
    }
    if (/ui|frontend|react|css|component|accessibility|layout|form|modal|button/.test(lower)) {
      return findByRole('frontend') || agents[0];
    }
    if (/review|security|audit|owasp|vulnerability|diff|pr/.test(lower)) {
      return findByRole('review') || agents[0];
    }
    if (/test|qa|ci|cd|deploy|devops|regression|pipeline|docker/.test(lower)) {
      return findByRole('qa') || agents[0];
    }
    if (/api|backend|server|database|queue|cron|webhook|auth|worker|endpoint/.test(lower)) {
      return findByRole('backend') || agents[0];
    }
    return findByRole('backend') || agents[0];
  }

  enqueueTask(taskId, { force = false } = {}) {
    const task = this.store.getTask(taskId);
    if (!task) return { ok: false, error: 'Task not found' };

    if (this.activeTaskIds.has(taskId)) {
      return { ok: false, error: 'Task is already running' };
    }

    if (!force && task.dependsOnTaskId) {
      const upstream = this.store.getTask(task.dependsOnTaskId);
      if (upstream && upstream.status !== 'completed') {
        return {
          ok: false,
          error: `Waiting on upstream task "${upstream.title}" to complete first.`,
        };
      }
    }

    if (!this.pendingQueue.includes(taskId)) {
      this.store.updateTask(taskId, (t) => {
        t.status = 'queued';
        t.progress = 0;
      });
      // High priority tasks go ahead of lower priority queued tasks
      if (task.priority === 'high') {
        this.pendingQueue.unshift(taskId);
      } else {
        this.pendingQueue.push(taskId);
      }
    }

    this.drainQueue();
    return { ok: true, task: this.store.getTask(taskId) };
  }

  runAllQueued() {
    const queued = this.store.state.tasks.filter((t) => {
      if (t.status !== 'queued') return false;
      if (t.dependsOnTaskId) {
        const up = this.store.getTask(t.dependsOnTaskId);
        if (up && up.status !== 'completed') return false;
      }
      return true;
    });
    for (const t of queued) {
      this.enqueueTask(t.id);
    }
    return queued.length;
  }

  drainQueue() {
    const maxConcurrency = this.store.settings.maxConcurrency || 4;
    while (this.activeTaskIds.size < maxConcurrency && this.pendingQueue.length > 0) {
      const nextId = this.pendingQueue.shift();
      if (!nextId || this.activeTaskIds.has(nextId)) continue;
      const task = this.store.getTask(nextId);
      if (!task) continue;
      this.activeTaskIds.add(nextId);
      // Fire asynchronously so multiple workers run concurrently in parallel!
      this.executeTask(nextId).finally(() => {
        this.activeTaskIds.delete(nextId);
        this.store.broadcast('runner_stats', this.getStats());
        this.drainQueue();
      });
    }
    this.store.broadcast('runner_stats', this.getStats());
  }

  async executeTask(taskId) {
    const task = this.store.getTask(taskId);
    if (!task) return;

    const agent = this.store.getAgent(task.assigneeId) || this.store.state.agents[0];
    const startMs = Date.now();
    const stepDelayMs = this.store.settings.simulationSpeed === 'fast' ? 550 : 1450;

    // Mark task running and agent working at their desk
    this.store.updateTask(taskId, (t) => {
      t.status = 'running';
      t.startedAt = new Date().toISOString();
      t.progress = 8;
      t.runCount = (t.runCount || 0) + 1;
      t.logs = t.logs || [];
      t.logs.push({
        time: new Date().toISOString(),
        stage: 'start',
        message: `${agent.name} picked up task (Worker pool: ${this.activeTaskIds.size}/${this.store.settings.maxConcurrency} parallel).`,
      });
    });

    this.setAgentStatus(agent.id, 'working', taskId, `Working on: ${task.title}`);

    try {
      const stages = getStagesForAgent(agent);

      for (const s of stages) {
        await sleep(stepDelayMs);
        // Check if task was deleted while running
        if (!this.store.getTask(taskId)) {
          this.releaseAgentIfHolding(agent.id, taskId);
          return;
        }
        this.store.updateTask(taskId, (t) => {
          t.progress = s.pct;
          t.logs.push({
            time: new Date().toISOString(),
            stage: s.stage,
            message: s.action,
          });
        });
        this.setAgentStatus(agent.id, 'working', taskId, s.action);
      }

      const upstreamTask = task.dependsOnTaskId ? this.store.getTask(task.dependsOnTaskId) : null;
      const deliverable = await generateDeliverable({
        agent,
        task: this.store.getTask(taskId),
        knowledgeDocs: this.store.state.knowledgeDocs,
        upstreamTask,
        settings: this.store.settings,
      });

      const elapsedSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
      const latestTask = this.store.getTask(taskId);
      if (!latestTask) {
        this.releaseAgentIfHolding(agent.id, taskId);
        return;
      }

      if (latestTask.requiresApproval) {
        this.store.updateTask(taskId, (t) => {
          t.status = 'waiting_approval';
          t.progress = 95;
          t.estimatedTokens = deliverable.estimatedTokens;
          t.artifact = {
            title: deliverable.title,
            format: deliverable.format,
            summary: deliverable.summary,
            content: deliverable.content,
            providerUsed: deliverable.providerUsed,
            providerNotice: deliverable.providerNotice || null,
            generatedAt: new Date().toISOString(),
          };
          t.logs.push({
            time: new Date().toISOString(),
            stage: 'approval',
            message: `Deliverable ready (${elapsedSec}s). Paused at CEO Approval Desk.`,
          });
        });

        this.setAgentStatus(
          agent.id,
          'waiting_approval',
          taskId,
          `Awaiting CEO review on "${latestTask.title.slice(0, 36)}"`
        );

        this.store.addMessage({
          senderId: agent.id,
          senderName: agent.name,
          senderRole: agent.role,
          type: 'approval_request',
          taskId,
          content: `Deliverable ready for "${latestTask.title}". Please review at the CEO Approval Desk.`,
        });
      } else {
        this.finalizeCompletedTask(taskId, agent, deliverable, elapsedSec);
      }
    } catch (err) {
      this.store.updateTask(taskId, (t) => {
        t.status = 'failed';
        t.logs.push({
          time: new Date().toISOString(),
          stage: 'error',
          message: `Execution failed: ${err.message}`,
        });
      });
      this.releaseAgentIfHolding(agent.id, taskId, 'Encountered error — ready to retry');
      this.store.addMessage({
        senderId: agent.id,
        senderName: agent.name,
        senderRole: agent.role,
        type: 'alert',
        taskId,
        content: `Hit an error on "${task.title}": ${err.message}`,
      });
    }
  }

  finalizeCompletedTask(taskId, agent, deliverable, elapsedSec) {
    const isRecurring = Boolean(this.store.getTask(taskId)?.scheduleType === 'recurring' && this.store.getTask(taskId)?.scheduleEnabled);

    this.store.updateTask(taskId, (t) => {
      t.status = isRecurring ? 'scheduled' : 'completed';
      t.progress = 100;
      t.completedAt = new Date().toISOString();
      if (deliverable) {
        t.estimatedTokens = deliverable.estimatedTokens || t.estimatedTokens;
        t.artifact = {
          title: deliverable.title,
          format: deliverable.format,
          summary: deliverable.summary,
          content: deliverable.content,
          providerUsed: deliverable.providerUsed,
          providerNotice: deliverable.providerNotice || null,
          generatedAt: new Date().toISOString(),
        };
      }
      t.logs.push({
        time: new Date().toISOString(),
        stage: 'complete',
        message: isRecurring
          ? `Run #${t.runCount} completed (${elapsedSec}s). Armed for next scheduled run.`
          : `Completed in ${elapsedSec}s and saved deliverable.`,
      });
    });

    if (agent) {
      agent.tasksCompleted = (agent.tasksCompleted || 0) + 1;
      agent.avgDurationSec = Math.round(((agent.avgDurationSec || 18) * 3 + elapsedSec) / 4);
      this.releaseAgentIfHolding(agent.id, taskId, 'Ready at desk for next assignment');
    }

    const completedTask = this.store.getTask(taskId);
    this.store.addMessage({
      senderId: agent?.id || 'system',
      senderName: agent?.name || 'System',
      senderRole: agent?.role || 'Automation',
      type: 'handoff',
      taskId,
      content: `Finished "${completedTask.title}". ${completedTask.artifact?.summary || ''}`,
    });

    // Automatically trigger any downstream dependent tasks!
    this.triggerDependentTasks(taskId);
  }

  triggerDependentTasks(completedTaskId) {
    const dependents = this.store.state.tasks.filter(
      (t) => t.dependsOnTaskId === completedTaskId && t.status === 'queued'
    );
    for (const dep of dependents) {
      this.store.updateTask(dep.id, (t) => {
        t.logs = t.logs || [];
        t.logs.push({
          time: new Date().toISOString(),
          stage: 'handoff',
          message: 'Upstream dependency completed — auto-starting task!',
        });
      });
      this.enqueueTask(dep.id);
    }
  }

  approveTask(taskId) {
    const task = this.store.getTask(taskId);
    if (!task) return { ok: false, error: 'Task not found' };
    if (task.status !== 'waiting_approval') {
      return { ok: false, error: 'Task is not waiting for approval' };
    }

    const agent = this.store.getAgent(task.assigneeId);
    this.store.updateTask(taskId, (t) => {
      t.status = t.scheduleType === 'recurring' && t.scheduleEnabled ? 'scheduled' : 'completed';
      t.progress = 100;
      t.completedAt = new Date().toISOString();
      t.logs.push({
        time: new Date().toISOString(),
        stage: 'approved',
        message: 'CEO approved deliverable at the Approval Desk.',
      });
    });

    if (agent) {
      agent.tasksCompleted = (agent.tasksCompleted || 0) + 1;
      this.releaseAgentIfHolding(agent.id, taskId, 'Deliverable approved — ready for next task');
    }

    this.store.addMessage({
      senderId: 'ceo',
      senderName: 'You (CEO)',
      senderRole: 'Founder / Lead',
      type: 'approval',
      taskId,
      content: `Approved "${task.title}". Downstream team handoffs unlocked.`,
    });

    this.triggerDependentTasks(taskId);
    return { ok: true, task: this.store.getTask(taskId) };
  }

  requestRevision(taskId, feedback) {
    const task = this.store.getTask(taskId);
    if (!task) return { ok: false, error: 'Task not found' };
    const cleanFeedback = String(feedback || 'Please refine implementation and edge cases.').trim();
    const agent = this.store.getAgent(task.assigneeId);

    this.store.updateTask(taskId, (t) => {
      t.revisionNotes = cleanFeedback;
      t.status = 'queued';
      t.progress = 0;
      t.logs.push({
        time: new Date().toISOString(),
        stage: 'revision',
        message: `CEO requested changes: "${cleanFeedback}"`,
      });
    });

    if (agent) {
      this.releaseAgentIfHolding(agent.id, taskId, 'Reviewing CEO revision notes');
    }

    this.store.addMessage({
      senderId: 'ceo',
      senderName: 'You (CEO)',
      senderRole: 'Founder / Lead',
      type: 'revision',
      taskId,
      content: `Requested changes on "${task.title}": ${cleanFeedback}`,
    });

    this.enqueueTask(taskId, { force: true });
    return { ok: true, task: this.store.getTask(taskId) };
  }

  launchPlaybook(playbookId, goalText) {
    const playbook = this.store.state.playbooks.find((p) => p.id === playbookId);
    if (!playbook) return { ok: false, error: 'Playbook not found' };

    const goal = String(goalText || 'Core Platform Sprint').trim();
    const createdByKey = new Map();
    const createdTasks = [];

    for (const step of playbook.steps) {
      const dependsOnTaskId = step.dependsOnKey ? createdByKey.get(step.dependsOnKey)?.id || null : null;
      const task = this.createTask({
        title: step.titleTemplate.replaceAll('{{goal}}', goal),
        description: step.descriptionTemplate.replaceAll('{{goal}}', goal),
        assigneeId: step.assigneeId,
        priority: step.priority,
        requiresApproval: step.requiresApproval,
        scheduleType: 'now',
        dependsOnTaskId,
      });
      createdByKey.set(step.key, task);
      createdTasks.push(task);
    }

    const manager = this.store.getAgent('agent-manager') || this.store.state.agents[0];
    this.store.addMessage({
      senderId: manager.id,
      senderName: manager.name,
      senderRole: manager.role,
      type: 'announcement',
      content: `Launched playbook "${playbook.name}" for "${goal}" — spawned ${createdTasks.length} coordinated team tasks.`,
    });

    return { ok: true, tasks: createdTasks };
  }

  decomposeDirective(goalText) {
    const goal = String(goalText || '').trim();
    if (!goal) return { ok: false, error: 'Directive goal is required' };

    this.store.addMessage({
      senderId: 'ceo',
      senderName: 'You (CEO)',
      senderRole: 'Founder / Lead',
      type: 'directive',
      content: goal,
    });

    // Engineering Manager decomposes the goal into a 4-task parallel sprint
    const specTask = this.createTask({
      title: `Tech Spec & API Design: ${goal.slice(0, 64)}`,
      description: `Produce concise architecture spec, endpoints, and data model for directive: "${goal}".`,
      assigneeId: 'agent-architect',
      priority: 'high',
      requiresApproval: false,
      scheduleType: 'now',
    });

    const backendTask = this.createTask({
      title: `Backend Service & Tests: ${goal.slice(0, 64)}`,
      description: `Build server implementation and validation middleware for: "${goal}".`,
      assigneeId: 'agent-backend',
      priority: 'high',
      requiresApproval: false,
      scheduleType: 'now',
      dependsOnTaskId: specTask.id,
    });

    const frontendTask = this.createTask({
      title: `Frontend UI & Flows: ${goal.slice(0, 64)}`,
      description: `Build responsive accessible interface components for: "${goal}".`,
      assigneeId: 'agent-frontend',
      priority: 'high',
      requiresApproval: false,
      scheduleType: 'now',
      dependsOnTaskId: specTask.id,
    });

    const reviewTask = this.createTask({
      title: `Code Review & Release Gate: ${goal.slice(0, 64)}`,
      description: `Audit backend & frontend outputs for security and quality before CEO sign-off.`,
      assigneeId: 'agent-reviewer',
      priority: 'high',
      requiresApproval: true,
      scheduleType: 'now',
      dependsOnTaskId: backendTask.id,
    });

    const manager = this.store.getAgent('agent-manager') || this.store.state.agents[0];
    this.store.addMessage({
      senderId: manager.id,
      senderName: manager.name,
      senderRole: manager.role,
      type: 'announcement',
      taskId: specTask.id,
      content: `Decomposed CEO directive into 4 linked tasks: Arjun (Spec) -> Marcus & Elena (Backend + Frontend in parallel) -> Sora (Security Review + Approval Gate).`,
    });

    return { ok: true, tasks: [specTask, backendTask, frontendTask, reviewTask] };
  }

  setAgentStatus(agentId, status, taskId, action) {
    const agent = this.store.getAgent(agentId);
    if (!agent) return;
    agent.status = status;
    agent.currentTaskId = taskId;
    agent.currentAction = action;
    this.store.persist();
    this.store.broadcast('agent_updated', agent);
  }

  releaseAgentIfHolding(agentId, taskId, nextAction = 'Ready at desk') {
    const agent = this.store.getAgent(agentId);
    if (!agent) return;
    if (agent.currentTaskId === taskId || agent.currentTaskId === null) {
      // Check if this agent is actively working on another parallel task
      const otherRunning = this.store.state.tasks.find(
        (t) => t.id !== taskId && t.assigneeId === agentId && t.status === 'running'
      );
      if (otherRunning) {
        agent.status = 'working';
        agent.currentTaskId = otherRunning.id;
        agent.currentAction = `Working on: ${otherRunning.title}`;
      } else {
        agent.status = 'idle';
        agent.currentTaskId = null;
        agent.currentAction = nextAction;
      }
      this.store.persist();
      this.store.broadcast('agent_updated', agent);
    }
  }
}
