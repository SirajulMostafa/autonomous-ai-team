import React, { useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Sparkles,
  Eye,
  Clock,
  CheckCircle2,
  ShieldAlert,
  Cpu,
} from 'lucide-react';
import type { Agent, RunnerStats, Task } from '../types';

interface OfficeFloorProps {
  agents: Agent[];
  tasks: Task[];
  runner: RunnerStats;
  onAssignToAgent: (agentId: string) => void;
  onInspectTask: (taskId: string) => void;
  onRunTask: (taskId: string) => void;
  onRunAllQueued: () => void;
  onSendDirective: (goal: string) => Promise<void>;
}

const DEPARTMENT_ORDER = ['Leadership', 'Architecture', 'Engineering', 'Quality & Security'];

function formatStatusLabel(status: string) {
  switch (status) {
    case 'working':
      return 'Working';
    case 'waiting_approval':
      return 'Awaiting Review';
    case 'running':
      return 'Running';
    default:
      return 'Idle';
  }
}

export function OfficeFloor({
  agents,
  tasks,
  runner,
  onAssignToAgent,
  onInspectTask,
  onRunTask,
  onRunAllQueued,
  onSendDirective,
}: OfficeFloorProps) {
  const [directiveGoal, setDirectiveGoal] = useState('');
  const [dispatching, setDispatching] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, Agent[]>();
    for (const dept of DEPARTMENT_ORDER) map.set(dept, []);
    for (const agent of agents) {
      const list = map.get(agent.department) || [];
      list.push(agent);
      map.set(agent.department, list);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [agents]);

  const runningTasks = useMemo(() => tasks.filter((t) => t.status === 'running'), [tasks]);
  const queuedReadyTasks = useMemo(() => {
    const completedIds = new Set(tasks.filter((t) => t.status === 'completed').map((t) => t.id));
    return tasks.filter(
      (t) => t.status === 'queued' && (!t.dependsOnTaskId || completedIds.has(t.dependsOnTaskId))
    );
  }, [tasks]);
  const approvalCount = useMemo(
    () => tasks.filter((t) => t.status === 'waiting_approval').length,
    [tasks]
  );
  const scheduledCount = useMemo(
    () => tasks.filter((t) => t.scheduleEnabled).length,
    [tasks]
  );
  const completedCount = useMemo(
    () => tasks.filter((t) => t.status === 'completed').length,
    [tasks]
  );

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  async function handleDirectiveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!directiveGoal.trim() || dispatching) return;
    setDispatching(true);
    try {
      await onSendDirective(directiveGoal.trim());
      setDirectiveGoal('');
    } finally {
      setDispatching(false);
    }
  }

  return (
    <>
      <section className="directive-bar" aria-labelledby="directive-heading">
        <div className="directive-header">
          <h2 id="directive-heading">
            <Sparkles size={16} aria-hidden="true" />
            CEO Sprint Directive (Auto-Decompose into Parallel Tasks)
          </h2>
          <span className="room-meta">
            Maya Chen splits your goal across Architect → Backend + Frontend in parallel → Code Review
          </span>
        </div>
        <form className="directive-form" onSubmit={handleDirectiveSubmit}>
          <label htmlFor="ceo-directive-input" className="visually-hidden">
            Describe a software feature or engineering goal
          </label>
          <input
            id="ceo-directive-input"
            type="text"
            className="directive-input"
            placeholder='e.g. "Build OAuth2 API key management with audit logs and usage dashboard"'
            value={directiveGoal}
            onChange={(e) => setDirectiveGoal(e.target.value)}
            required
          />
          <button
            id="btn-dispatch-directive"
            type="submit"
            className="btn btn-primary"
            disabled={dispatching || !directiveGoal.trim()}
          >
            <Play size={15} aria-hidden="true" />
            {dispatching ? 'Dispatching...' : 'Dispatch Parallel Sprint'}
          </button>
        </form>
      </section>

      <section className="metrics-strip" aria-label="Office live telemetry">
        <div className="metric-tile">
          <span className="metric-label">Parallel Workers</span>
          <span className="metric-value">
            {runner.activeCount} / {runner.maxConcurrency}
          </span>
          <span className="metric-sub">
            {runningTasks.length > 0 ? 'Executing tasks concurrently' : 'Workers ready for dispatch'}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">CEO Approval Desk</span>
          <span className="metric-value">{approvalCount}</span>
          <span className="metric-sub">
            {approvalCount > 0 ? 'Deliverables waiting sign-off' : 'No blockers awaiting review'}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Active Schedules</span>
          <span className="metric-value">{scheduledCount}</span>
          <span className="metric-sub">Recurring & timed jobs armed</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Completed Outputs</span>
          <span className="metric-value">{completedCount}</span>
          <span className="metric-sub">{queuedReadyTasks.length} queued ready to launch</span>
        </div>
      </section>

      <div className="office-layout">
        <div className="departments-stack">
          {grouped.map(([department, deptAgents]) => {
            const busyCount = deptAgents.filter((a) => a.status === 'working').length;
            return (
              <section
                key={department}
                className="department-room"
                aria-labelledby={`room-${department.toLowerCase().replace(/\W+/g, '-')}`}
              >
                <div className="room-header">
                  <h2
                    id={`room-${department.toLowerCase().replace(/\W+/g, '-')}`}
                    className="room-title"
                  >
                    {department}
                  </h2>
                  <span className="room-meta">
                    {busyCount} active / {deptAgents.length} desks
                  </span>
                </div>

                <div className="desks-grid">
                  {deptAgents.map((agent) => {
                    const activeTask = agent.currentTaskId ? taskById.get(agent.currentTaskId) : null;
                    const agentTasksCount = tasks.filter(
                      (t) => t.assigneeId === agent.id && t.status !== 'completed'
                    ).length;

                    return (
                      <article
                        key={agent.id}
                        className={`agent-desk ${agent.status === 'working' ? 'working' : ''}`}
                      >
                        <div className="desk-top">
                          <div className="agent-identity">
                            <div className="avatar" data-accent={agent.accent} aria-hidden="true">
                              {agent.initials}
                            </div>
                            <div>
                              <div className="agent-name">{agent.name}</div>
                              <div className="agent-role">{agent.role}</div>
                              <div className="desk-location">{agent.desk}</div>
                            </div>
                          </div>
                          <span className={`status-pill ${agent.status}`}>
                            <span className="status-dot" aria-hidden="true" />
                            {formatStatusLabel(agent.status)}
                          </span>
                        </div>

                        <div className="desk-activity">
                          <span className="desk-activity-line">{agent.currentAction}</span>
                          {activeTask && activeTask.status === 'running' && (
                            <div className="progress-track" aria-label={`Progress ${activeTask.progress}%`}>
                              <div
                                className="progress-fill"
                                style={{ width: `${activeTask.progress}%` }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="desk-skills">
                          {agent.skills.slice(0, 3).map((skill) => (
                            <span key={skill} className="skill-tag">
                              {skill}
                            </span>
                          ))}
                        </div>

                        <div className="desk-footer">
                          <span className="desk-stats">
                            {agent.tasksCompleted} done · {agentTasksCount} open
                          </span>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            {activeTask && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => onInspectTask(activeTask.id)}
                              >
                                <Eye size={13} aria-hidden="true" />
                                Inspect
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => onAssignToAgent(agent.id)}
                            >
                              <Plus size={13} aria-hidden="true" />
                              Assign
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <aside className="live-panel" aria-labelledby="live-queue-heading">
          <div className="live-panel-header">
            <h2 id="live-queue-heading" style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <Cpu size={16} aria-hidden="true" />
              Live Parallel Queue
            </h2>
            {queuedReadyTasks.length > 0 && (
              <button
                id="btn-run-all-queued"
                type="button"
                className="btn btn-sm btn-primary"
                onClick={onRunAllQueued}
              >
                <Play size={13} aria-hidden="true" />
                Run All ({queuedReadyTasks.length})
              </button>
            )}
          </div>

          <div className="live-task-list">
            {runningTasks.length === 0 && queuedReadyTasks.length === 0 ? (
              <div className="empty-state">
                All parallel workers are clear. Assign a task or launch a sprint directive above to see multiple agents work simultaneously.
              </div>
            ) : (
              <>
                {runningTasks.map((task) => {
                  const owner = agents.find((a) => a.id === task.assigneeId);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      className="live-task-item"
                      onClick={() => onInspectTask(task.id)}
                    >
                      <div className="live-task-meta">
                        <span className="status-pill running">
                          <span className="status-dot" aria-hidden="true" />
                          Running {task.progress}%
                        </span>
                        <span>{owner?.name || 'Agent'}</span>
                      </div>
                      <span className="live-task-title">{task.title}</span>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${task.progress}%` }} />
                      </div>
                    </button>
                  );
                })}

                {queuedReadyTasks.map((task) => {
                  const owner = agents.find((a) => a.id === task.assigneeId);
                  return (
                    <div key={task.id} className="live-task-item">
                      <div className="live-task-meta">
                        <span className="status-pill queued">Queued</span>
                        <span>{owner?.name || 'Auto'}</span>
                      </div>
                      <span className="live-task-title">{task.title}</span>
                      <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onRunTask(task.id)}
                        >
                          <Play size={12} aria-hidden="true" />
                          Start Now
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onInspectTask(task.id)}
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>

          <div
            style={{
              paddingTop: '12px',
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '0.78rem',
              color: 'var(--ink-secondary)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldAlert size={14} aria-hidden="true" />
              <span>{approvalCount} task(s) paused at Approval Desk</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={14} aria-hidden="true" />
              <span>{scheduledCount} scheduled job(s) watching clock</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>{completedCount} completed engineering deliverable(s)</span>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
