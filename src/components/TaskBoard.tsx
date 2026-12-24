import React, { useMemo, useState } from 'react';
import { Play, Plus, Clock, Eye, Trash2, Link2, CheckCircle2 } from 'lucide-react';
import type { Agent, Task, TaskStatus } from '../types';

interface TaskBoardProps {
  agents: Agent[];
  tasks: Task[];
  onNewTask: () => void;
  onRunTask: (taskId: string) => void;
  onRunAllQueued: () => void;
  onInspectTask: (taskId: string) => void;
  onApproveTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
}

const COLUMNS: { key: TaskStatus | 'done'; title: string; match: (t: Task) => boolean }[] = [
  { key: 'queued', title: 'Queued', match: (t) => t.status === 'queued' },
  { key: 'scheduled', title: 'Scheduled', match: (t) => t.status === 'scheduled' },
  { key: 'running', title: 'Running (Parallel)', match: (t) => t.status === 'running' },
  { key: 'waiting_approval', title: 'Approval Desk', match: (t) => t.status === 'waiting_approval' },
  { key: 'completed', title: 'Completed / Failed', match: (t) => t.status === 'completed' || t.status === 'failed' },
];

export function TaskBoard({
  agents,
  tasks,
  onNewTask,
  onRunTask,
  onRunAllQueued,
  onInspectTask,
  onApproveTask,
  onDeleteTask,
}: TaskBoardProps) {
  const [agentFilter, setAgentFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [search, setSearch] = useState('');

  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (agentFilter !== 'all' && t.assigneeId !== agentFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q && !`${t.title} ${t.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, agentFilter, priorityFilter, search]);

  const queuedCount = filteredTasks.filter((t) => t.status === 'queued').length;

  return (
    <>
      <div className="toolbar-row">
        <div className="filter-group">
          <label htmlFor="board-search" className="visually-hidden">
            Search tasks
          </label>
          <input
            id="board-search"
            type="search"
            className="text-control"
            placeholder="Filter tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label htmlFor="board-agent-filter" className="visually-hidden">
            Filter by agent
          </label>
          <select
            id="board-agent-filter"
            className="select-control"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
          >
            <option value="all">All Agents</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.role})
              </option>
            ))}
          </select>
          <label htmlFor="board-priority-filter" className="visually-hidden">
            Filter by priority
          </label>
          <select
            id="board-priority-filter"
            className="select-control"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="all">All Priorities</option>
            <option value="high">High Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="low">Low Priority</option>
          </select>
        </div>

        <div className="filter-group">
          {queuedCount > 0 && (
            <button type="button" className="btn" onClick={onRunAllQueued}>
              <Play size={14} aria-hidden="true" />
              Run Queued in Parallel ({queuedCount})
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onNewTask}>
            <Plus size={15} aria-hidden="true" />
            Assign Task
          </button>
        </div>
      </div>

      <div className="kanban-grid" role="region" aria-label="Task Kanban Board">
        {COLUMNS.map((col) => {
          const items = filteredTasks.filter(col.match);
          return (
            <section key={col.key} className="kanban-col" aria-label={`${col.title} tasks`}>
              <div className="kanban-col-header">
                <span className="kanban-col-title">{col.title}</span>
                <span className="nav-badge">{items.length}</span>
              </div>

              {items.length === 0 ? (
                <div className="empty-state" style={{ padding: '20px 12px', fontSize: '0.78rem' }}>
                  No tasks here
                </div>
              ) : (
                items.map((task) => {
                  const agent = task.assigneeId ? agentMap.get(task.assigneeId) : null;
                  const upstream = task.dependsOnTaskId ? taskMap.get(task.dependsOnTaskId) : null;
                  const waitingOnDep = Boolean(upstream && upstream.status !== 'completed');

                  return (
                    <article key={task.id} className="task-card">
                      <div className="task-card-top">
                        <span className={`priority-badge ${task.priority}`}>{task.priority}</span>
                        {task.scheduleEnabled && (
                          <span className="status-pill scheduled" style={{ fontSize: '0.67rem' }}>
                            <Clock size={11} aria-hidden="true" />
                            {task.scheduleLabel}
                          </span>
                        )}
                      </div>

                      <div
                        className="task-card-title"
                        role="button"
                        tabIndex={0}
                        onClick={() => onInspectTask(task.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onInspectTask(task.id);
                          }
                        }}
                      >
                        {task.title}
                      </div>

                      {task.description && <p className="task-card-desc">{task.description}</p>}

                      {upstream && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '0.72rem',
                            color: waitingOnDep ? 'var(--accent-amber)' : 'var(--accent-emerald)',
                          }}
                        >
                          <Link2 size={12} aria-hidden="true" />
                          <span>
                            {waitingOnDep ? 'Waits on: ' : 'After: '}
                            {upstream.title.slice(0, 28)}
                          </span>
                        </div>
                      )}

                      {task.status === 'running' && (
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${task.progress}%` }} />
                        </div>
                      )}

                      <div className="task-card-meta">
                        <span>{agent ? `${agent.name}` : 'Unassigned'}</span>
                        <span>{task.runCount > 0 ? `Runs: ${task.runCount}` : 'Not run'}</span>
                      </div>

                      <div className="task-card-actions">
                        {(task.status === 'queued' ||
                          task.status === 'scheduled' ||
                          task.status === 'failed') && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={waitingOnDep}
                            title={waitingOnDep ? 'Waiting on upstream task' : 'Start task immediately'}
                            onClick={() => onRunTask(task.id)}
                          >
                            <Play size={12} aria-hidden="true" />
                            Run
                          </button>
                        )}
                        {task.status === 'waiting_approval' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => onApproveTask(task.id)}
                          >
                            <CheckCircle2 size={12} aria-hidden="true" />
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onInspectTask(task.id)}
                        >
                          <Eye size={12} aria-hidden="true" />
                          Inspect
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          aria-label={`Delete task ${task.title}`}
                          onClick={() => onDeleteTask(task.id)}
                          style={{ marginLeft: 'auto' }}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
