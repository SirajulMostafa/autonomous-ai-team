import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, ShieldCheck, Link2 } from 'lucide-react';
import type { Agent, Task } from '../types';

interface ApprovalDeskProps {
  agents: Agent[];
  tasks: Task[];
  onApprove: (taskId: string) => Promise<void>;
  onRevise: (taskId: string, feedback: string) => Promise<void>;
}

export function ApprovalDesk({ agents, tasks, onApprove, onRevise }: ApprovalDeskProps) {
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const pending = tasks.filter((t) => t.status === 'waiting_approval');
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  async function handleApprove(taskId: string) {
    setBusyId(taskId);
    try {
      await onApprove(taskId);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevise(taskId: string) {
    const fb = (feedbackMap[taskId] || '').trim();
    if (!fb) return;
    setBusyId(taskId);
    try {
      await onRevise(taskId, fb);
      setFeedbackMap((prev) => ({ ...prev, [taskId]: '' }));
    } finally {
      setBusyId(null);
    }
  }

  if (pending.length === 0) {
    return (
      <section className="surface-card">
        <div className="empty-state" style={{ padding: '44px 24px' }}>
          <ShieldCheck size={28} style={{ marginBottom: '8px', color: 'var(--accent-teal)' }} aria-hidden="true" />
          <div style={{ fontWeight: 700, color: 'var(--ink-primary)', marginBottom: '4px' }}>
            CEO Approval Desk is Clear
          </div>
          <div>
            Tasks marked with &ldquo;Require CEO Approval&rdquo; pause here for your sign-off before unlocking downstream handoffs.
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="approval-list">
      {pending.map((task) => {
        const owner = task.assigneeId ? agentMap.get(task.assigneeId) : null;
        const downstreamTasks = tasks.filter((t) => t.dependsOnTaskId === task.id);

        return (
          <article key={task.id} className="approval-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span className="status-pill waiting_approval">Awaiting CEO Sign-Off</span>
                  <span className={`priority-badge ${task.priority}`}>{task.priority}</span>
                </div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>{task.title}</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                  Submitted by <strong>{owner?.name || 'Agent'}</strong> ({owner?.role}) ·{' '}
                  {task.artifact?.summary || task.description}
                </p>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                disabled={busyId === task.id}
                onClick={() => handleApprove(task.id)}
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                {busyId === task.id ? 'Processing...' : 'Approve & Complete'}
              </button>
            </div>

            {downstreamTasks.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  fontSize: '0.8rem',
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--accent-teal-soft)',
                  color: 'var(--accent-teal)',
                  fontWeight: 600,
                }}
              >
                <Link2 size={14} aria-hidden="true" />
                <span>
                  Approving will automatically start {downstreamTasks.length} downstream task(s):{' '}
                  {downstreamTasks.map((d) => d.title).join(', ')}
                </span>
              </div>
            )}

            {task.artifact && (
              <pre className="artifact-viewer" aria-label={`Deliverable for ${task.title}`}>
                {task.artifact.content}
              </pre>
            )}

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <label htmlFor={`revise-input-${task.id}`} className="visually-hidden">
                Revision feedback for {task.title}
              </label>
              <input
                id={`revise-input-${task.id}`}
                type="text"
                className="text-control"
                style={{ flex: 1, minWidth: '240px' }}
                placeholder="Want changes? Type revision notes (e.g. 'Add rate-limit test for 429 retry-after')..."
                value={feedbackMap[task.id] || ''}
                onChange={(e) =>
                  setFeedbackMap((prev) => ({ ...prev, [task.id]: e.target.value }))
                }
              />
              <button
                type="button"
                className="btn"
                disabled={busyId === task.id || !(feedbackMap[task.id] || '').trim()}
                onClick={() => handleRevise(task.id)}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Request Revisions
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
