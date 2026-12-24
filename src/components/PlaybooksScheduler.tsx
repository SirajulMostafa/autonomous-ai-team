import React, { useState } from 'react';
import { CalendarClock, Play, Pause, Workflow, Plus, Eye } from 'lucide-react';
import type { Agent, Playbook, Task } from '../types';

interface PlaybooksSchedulerProps {
  agents: Agent[];
  tasks: Task[];
  playbooks: Playbook[];
  onLaunchPlaybook: (playbookId: string, goal: string) => Promise<void>;
  onToggleSchedule: (taskId: string, enabled: boolean) => void;
  onRunTask: (taskId: string) => void;
  onInspectTask: (taskId: string) => void;
  onCreateScheduledTask: () => void;
}

export function PlaybooksScheduler({
  agents,
  tasks,
  playbooks,
  onLaunchPlaybook,
  onToggleSchedule,
  onRunTask,
  onInspectTask,
  onCreateScheduledTask,
}: PlaybooksSchedulerProps) {
  const [goalInputs, setGoalInputs] = useState<Record<string, string>>({});
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const scheduledTasks = tasks.filter(
    (t) => t.scheduleType === 'recurring' || t.scheduleType === 'once' || t.scheduleEnabled
  );
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  async function handleLaunch(pb: Playbook) {
    const goal = (goalInputs[pb.id] || '').trim() || 'Developer Platform v2';
    setLaunchingId(pb.id);
    try {
      await onLaunchPlaybook(pb.id, goal);
      setGoalInputs((prev) => ({ ...prev, [pb.id]: '' }));
    } finally {
      setLaunchingId(null);
    }
  }

  return (
    <div className="two-col-grid">
      <section className="surface-card" aria-labelledby="scheduler-heading">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div>
            <h2 id="scheduler-heading" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CalendarClock size={18} aria-hidden="true" />
              Automated Task Schedules
            </h2>
            <p className="surface-card-sub">
              One-time and recurring cron jobs automatically dispatch into the parallel worker pool.
            </p>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={onCreateScheduledTask}>
            <Plus size={14} aria-hidden="true" />
            New Schedule
          </button>
        </div>

        {scheduledTasks.length === 0 ? (
          <div className="empty-state">
            No scheduled tasks yet. Click &ldquo;New Schedule&rdquo; to set up a recurring cron job or timed task.
          </div>
        ) : (
          scheduledTasks.map((task) => {
            const owner = task.assigneeId ? agentMap.get(task.assigneeId) : null;
            return (
              <article key={task.id} className="schedule-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{task.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                      Assigned to <strong>{owner?.name || 'Auto'}</strong> ({owner?.role || 'Agent'})
                    </div>
                  </div>
                  <span className={`status-pill ${task.scheduleEnabled ? 'scheduled' : 'idle'}`}>
                    {task.scheduleEnabled ? 'Armed' : 'Paused'}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                    fontSize: '0.76rem',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--ink-muted)',
                  }}
                >
                  <span>Schedule: {task.scheduleLabel}</span>
                  {task.cronExpression && <span>Cron: {task.cronExpression}</span>}
                  <span>Runs: {task.runCount}</span>
                  {task.nextRunAt && (
                    <span>Next: {new Date(task.nextRunAt).toLocaleTimeString()}</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onRunTask(task.id)}
                  >
                    <Play size={12} aria-hidden="true" />
                    Trigger Now
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onToggleSchedule(task.id, !task.scheduleEnabled)}
                  >
                    {task.scheduleEnabled ? (
                      <>
                        <Pause size={12} aria-hidden="true" /> Pause
                      </>
                    ) : (
                      <>
                        <Play size={12} aria-hidden="true" /> Resume
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onInspectTask(task.id)}
                  >
                    <Eye size={12} aria-hidden="true" />
                    Last Output
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>

      <section className="surface-card" aria-labelledby="playbooks-heading">
        <div>
          <h2 id="playbooks-heading" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Workflow size={18} aria-hidden="true" />
            Multi-Agent Playbooks
          </h2>
          <p className="surface-card-sub">
            Launch reusable engineering pipelines with automatic parallel branches and dependency handoffs.
          </p>
        </div>

        {playbooks.map((pb) => (
          <article key={pb.id} className="playbook-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <strong style={{ fontSize: '0.94rem' }}>{pb.name}</strong>
              <span className="skill-tag">{pb.category}</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              {pb.description}
            </p>
            <div className="playbook-steps">
              {pb.steps.map((step, i) => {
                const owner = agentMap.get(step.assigneeId);
                return (
                  <span key={step.key} className="step-chip">
                    {i + 1}. {owner?.initials || 'AI'} ({step.key})
                    {step.requiresApproval ? ' ★' : ''}
                  </span>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
              <label htmlFor={`pb-goal-${pb.id}`} className="visually-hidden">
                Feature or goal for {pb.name}
              </label>
              <input
                id={`pb-goal-${pb.id}`}
                type="text"
                className="text-control"
                style={{ flex: 1, minWidth: '180px' }}
                placeholder='Enter feature/topic (e.g. "Billing Webhooks")'
                value={goalInputs[pb.id] || ''}
                onChange={(e) =>
                  setGoalInputs((prev) => ({ ...prev, [pb.id]: e.target.value }))
                }
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={launchingId === pb.id}
                onClick={() => handleLaunch(pb)}
              >
                <Play size={14} aria-hidden="true" />
                {launchingId === pb.id ? 'Launching...' : 'Launch Pipeline'}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
