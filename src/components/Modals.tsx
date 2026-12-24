import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Play,
  Download,
  Copy,
  CheckCircle2,
  RotateCcw,
  RefreshCw,
  FlaskConical,
} from 'lucide-react';
import type { Agent, PublicSettings, Task } from '../types';

/**
 * Progressive light-dismiss helper for native <dialog closedby="any">
 * (Safari fallback using pointer-position bounds rather than event.target).
 */
function useNativeModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Safari fallback for closedby="any"
    let cleanupFallback = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback();
    };
  }, [onClose]);

  return ref;
}

/* ---------------- 1. Assign Task Dialog ---------------- */
interface AssignTaskDialogProps {
  open: boolean;
  defaultAgentId?: string;
  defaultScheduleType?: 'now' | 'once' | 'recurring';
  agents: Agent[];
  tasks: Task[];
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description: string;
    assigneeId?: string;
    priority: string;
    requiresApproval: boolean;
    scheduleType: 'now' | 'once' | 'recurring';
    cronExpression?: string;
    scheduledAt?: string;
    dependsOnTaskId?: string | null;
    startMode?: 'immediate' | 'queue';
  }) => Promise<void>;
}

export function AssignTaskDialog({
  open,
  defaultAgentId,
  defaultScheduleType = 'now',
  agents,
  tasks,
  onClose,
  onSubmit,
}: AssignTaskDialogProps) {
  const dialogRef = useNativeModal(open, onClose);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState(defaultAgentId || '');
  const [priority, setPriority] = useState('high');
  const [scheduleType, setScheduleType] = useState<'now' | 'once' | 'recurring'>(defaultScheduleType);
  const [startMode, setStartMode] = useState<'immediate' | 'queue'>('immediate');
  const [cronExpression, setCronExpression] = useState('*/15 * * * *');
  const [scheduledAt, setScheduledAt] = useState('');
  const [dependsOnTaskId, setDependsOnTaskId] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setAssigneeId(defaultAgentId || '');
      setScheduleType(defaultScheduleType);
      const in5Min = new Date(Date.now() + 5 * 60_000);
      const localIso = new Date(in5Min.getTime() - in5Min.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 16);
      setScheduledAt(localIso);
    }
  }, [open, defaultAgentId, defaultScheduleType]);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        assigneeId: assigneeId || undefined,
        priority,
        requiresApproval,
        scheduleType,
        cronExpression: scheduleType === 'recurring' ? cronExpression : undefined,
        scheduledAt: scheduleType === 'once' && scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        dependsOnTaskId: dependsOnTaskId || null,
        startMode: scheduleType === 'now' ? startMode : undefined,
      });
      setTitle('');
      setDescription('');
      setDependsOnTaskId('');
      setRequiresApproval(false);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="assign-task-dialog"
      className="office-dialog"
      aria-labelledby="assign-task-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="assign-task-title">Assign Engineering Task</h1>
        <button type="button" className="btn btn-sm btn-ghost" aria-label="Close dialog" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleFormSubmit}>
        <div className="dialog-body">
          <div className="form-grid">
            <div className="field full">
              <label htmlFor="task-title-input">Task Title</label>
              <input
                id="task-title-input"
                className="text-control"
                required
                minLength={3}
                autoFocus
                placeholder='e.g. "Implement JWT refresh token rotation middleware"'
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <span className="field-error">Please enter a task title (at least 3 characters).</span>
            </div>

            <div className="field full">
              <label htmlFor="task-desc-input">Technical Instructions & Acceptance Criteria</label>
              <textarea
                id="task-desc-input"
                className="textarea-control"
                rows={3}
                placeholder="Describe endpoints, constraints, edge cases, or deliverables expected..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="task-assignee-select">Assign To Agent</label>
              <select
                id="task-assignee-select"
                className="select-control"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">Auto-Route (Best Specialist)</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.role}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="task-priority-select">Priority</label>
              <select
                id="task-priority-select"
                className="select-control"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="high">High (Jumps Parallel Queue)</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="task-schedule-select">Execution Schedule</label>
              <select
                id="task-schedule-select"
                className="select-control"
                value={scheduleType}
                onChange={(e) => setScheduleType(e.target.value as 'now' | 'once' | 'recurring')}
              >
                <option value="now">Run Immediately / Queue</option>
                <option value="once">One-Time Schedule</option>
                <option value="recurring">Recurring Cron Schedule</option>
              </select>
            </div>

            {scheduleType === 'now' && (
              <div className="field">
                <label htmlFor="task-startmode-select">Launch Mode</label>
                <select
                  id="task-startmode-select"
                  className="select-control"
                  value={startMode}
                  onChange={(e) => setStartMode(e.target.value as 'immediate' | 'queue')}
                >
                  <option value="immediate">Start Immediately in Parallel</option>
                  <option value="queue">Add to Manual Queue</option>
                </select>
              </div>
            )}

            {scheduleType === 'once' && (
              <div className="field">
                <label htmlFor="task-datetime-input">Run Date & Time</label>
                <input
                  id="task-datetime-input"
                  type="datetime-local"
                  className="text-control"
                  required
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                />
              </div>
            )}

            {scheduleType === 'recurring' && (
              <div className="field">
                <label htmlFor="task-cron-input">Cron Schedule (5 fields)</label>
                <input
                  id="task-cron-input"
                  className="text-control"
                  required
                  value={cronExpression}
                  onChange={(e) => setCronExpression(e.target.value)}
                  list="cron-presets"
                  placeholder="*/15 * * * *"
                />
                <datalist id="cron-presets">
                  <option value="*/1 * * * *">Every 1 minute (great for testing)</option>
                  <option value="*/5 * * * *">Every 5 minutes</option>
                  <option value="*/15 * * * *">Every 15 minutes</option>
                  <option value="0 * * * *">Hourly</option>
                  <option value="0 9 * * *">Daily at 09:00</option>
                  <option value="0 9 * * 1">Weekly (Mon 09:00)</option>
                </datalist>
              </div>
            )}

            <div className="field full">
              <label htmlFor="task-dep-select">Optional Dependency (Auto-run after task finishes)</label>
              <select
                id="task-dep-select"
                className="select-control"
                value={dependsOnTaskId}
                onChange={(e) => setDependsOnTaskId(e.target.value)}
              >
                <option value="">None (Run independently)</option>
                {tasks
                  .filter((t) => t.status !== 'completed')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      Wait for: {t.title}
                    </option>
                  ))}
              </select>
            </div>

            <div className="field full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={requiresApproval}
                  onChange={(e) => setRequiresApproval(e.target.checked)}
                />
                <span>
                  <strong>Pause at CEO Approval Desk</strong> before marking complete or triggering dependent tasks
                </span>
              </label>
            </div>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Play size={14} aria-hidden="true" />
            {submitting ? 'Assigning...' : scheduleType === 'now' && startMode === 'immediate' ? 'Assign & Start' : 'Save Task'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/* ---------------- 2. Task Inspector Dialog ---------------- */
interface TaskInspectorDialogProps {
  task: Task | null;
  agents: Agent[];
  onClose: () => void;
  onRunTask: (taskId: string) => void;
  onApproveTask: (taskId: string) => void;
  onReviseTask: (taskId: string, feedback: string) => void;
}

export function TaskInspectorDialog({
  task,
  agents,
  onClose,
  onRunTask,
  onApproveTask,
  onReviseTask,
}: TaskInspectorDialogProps) {
  const dialogRef = useNativeModal(Boolean(task), onClose);
  const [copied, setCopied] = useState(false);
  const [revision, setRevision] = useState('');

  const owner = task?.assigneeId ? agents.find((a) => a.id === task.assigneeId) : null;

  async function handleCopy() {
    if (!task?.artifact?.content) return;
    await navigator.clipboard.writeText(task.artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDownload() {
    if (!task?.artifact?.content) return;
    const blob = new Blob([task.artifact.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${task.id}-deliverable.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <dialog
      ref={dialogRef}
      id="task-inspector-dialog"
      className="office-dialog wide"
      aria-labelledby="inspector-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {task && (
        <>
          <div className="dialog-header">
            <div>
              <h1 id="inspector-title">{task.title}</h1>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                {owner ? `${owner.name} (${owner.role})` : 'Unassigned'} · {task.scheduleLabel} · Runs: {task.runCount}
                {task.estimatedTokens > 0 ? ` · ~${task.estimatedTokens} tokens` : ''}
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" aria-label="Close inspector" onClick={onClose}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-body">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className={`status-pill ${task.status}`}>
                <span className="status-dot" aria-hidden="true" />
                {task.status.replace('_', ' ')}
              </span>
              <span className={`priority-badge ${task.priority}`}>{task.priority}</span>
              {task.artifact?.providerUsed && (
                <span className="skill-tag">Engine: {task.artifact.providerUsed}</span>
              )}
              {task.status === 'running' && (
                <span className="skill-tag">{task.progress}% complete</span>
              )}
            </div>

            {task.description && (
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                {task.description}
              </p>
            )}

            <div>
              <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '6px' }}>
                Live Execution Log ({task.logs.length})
              </div>
              <div className="log-timeline">
                {task.logs.length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                    No execution logs yet. Start this task to watch live progress.
                  </div>
                ) : (
                  task.logs.map((log, idx) => (
                    <div key={`${log.time}-${idx}`} className="log-row">
                      <span className="log-time">
                        {new Date(log.time).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <span className="log-stage">{log.stage}</span>
                      <span>{log.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {task.artifact && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '6px',
                    gap: '8px',
                  }}
                >
                  <strong style={{ fontSize: '0.84rem' }}>{task.artifact.title}</strong>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn btn-sm" onClick={handleCopy}>
                      <Copy size={12} aria-hidden="true" />
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={handleDownload}>
                      <Download size={12} aria-hidden="true" />
                      Download .md
                    </button>
                  </div>
                </div>
                {task.artifact.providerNotice && (
                  <div
                    role="alert"
                    style={{
                      marginBottom: '8px',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--accent-amber-soft)',
                      color: 'var(--accent-amber)',
                      fontSize: '0.78rem',
                    }}
                  >
                    {task.artifact.providerNotice}
                  </div>
                )}
                <pre className="artifact-viewer">{task.artifact.content}</pre>
              </div>
            )}

            {task.status === 'waiting_approval' && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="text-control"
                  style={{ flex: 1, minWidth: '200px' }}
                  placeholder="Optional revision feedback..."
                  value={revision}
                  onChange={(e) => setRevision(e.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={!revision.trim()}
                  onClick={() => {
                    onReviseTask(task.id, revision.trim());
                    setRevision('');
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Request Changes
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onApproveTask(task.id)}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Approve
                </button>
              </div>
            )}
          </div>

          <div className="dialog-footer">
            {task.status !== 'running' && (
              <button type="button" className="btn" onClick={() => onRunTask(task.id)}>
                <Play size={14} aria-hidden="true" />
                {task.runCount > 0 ? 'Re-run Task' : 'Run Now'}
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

/* ---------------- 3. Office Settings Dialog ---------------- */
interface SettingsDialogProps {
  open: boolean;
  settings: PublicSettings;
  colorScheme: 'system' | 'light' | 'dark';
  onColorSchemeChange: (scheme: 'system' | 'light' | 'dark') => void;
  onSaveSettings: (patch: Partial<PublicSettings> & { geminiApiKey?: string }) => Promise<void>;
  onTestGemini: (apiKey: string, model: string) => Promise<{ ok: boolean; message: string }>;
  onResetDemo: () => Promise<void>;
  onClose: () => void;
}

export function SettingsDialog({
  open,
  settings,
  colorScheme,
  onColorSchemeChange,
  onSaveSettings,
  onTestGemini,
  onResetDemo,
  onClose,
}: SettingsDialogProps) {
  const dialogRef = useNativeModal(open, onClose);
  const [providerMode, setProviderMode] = useState<'simulation' | 'gemini'>(settings.providerMode);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState(settings.geminiModel);
  const [maxConcurrency, setMaxConcurrency] = useState(settings.maxConcurrency);
  const [simulationSpeed, setSimulationSpeed] = useState<'fast' | 'realistic'>(settings.simulationSpeed);
  const [autoStartScheduled, setAutoStartScheduled] = useState(settings.autoStartScheduled);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setProviderMode(settings.providerMode);
      setGeminiModel(settings.geminiModel);
      setMaxConcurrency(settings.maxConcurrency);
      setSimulationSpeed(settings.simulationSpeed);
      setAutoStartScheduled(settings.autoStartScheduled);
      setTestResult(null);
    }
  }, [open, settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        providerMode,
        geminiModel,
        maxConcurrency,
        simulationSpeed,
        autoStartScheduled,
        ...(geminiApiKey.trim() ? { geminiApiKey: geminiApiKey.trim() } : {}),
      });
      setGeminiApiKey('');
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTestResult({ ok: true, message: 'Testing Gemini connection...' });
    try {
      const res = await onTestGemini(geminiApiKey.trim(), geminiModel);
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, message: (err as Error).message });
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="settings-dialog"
      className="office-dialog"
      aria-labelledby="settings-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="settings-title">Office Engine & Appearance Settings</h1>
        <button type="button" className="btn btn-sm btn-ghost" aria-label="Close settings" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSave}>
        <div className="dialog-body">
          <div className="field">
            <label>Color Scheme</label>
            <div className="segmented-group" role="radiogroup" aria-label="Color scheme preference">
              {(['system', 'light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={colorScheme === mode}
                  className={`segmented-btn ${colorScheme === mode ? 'active' : ''}`}
                  onClick={() => onColorSchemeChange(mode)}
                >
                  {mode === 'system' ? 'System' : mode === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="settings-provider">AI Execution Engine</label>
              <select
                id="settings-provider"
                className="select-control"
                value={providerMode}
                onChange={(e) => setProviderMode(e.target.value as 'simulation' | 'gemini')}
              >
                <option value="simulation">Free Study / Simulation Mode ($0)</option>
                <option value="gemini">Live Gemini API (BYOK)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="settings-concurrency">Max Parallel Workers ({maxConcurrency})</label>
              <input
                id="settings-concurrency"
                type="range"
                min={1}
                max={8}
                value={maxConcurrency}
                onChange={(e) => setMaxConcurrency(Number(e.target.value))}
                style={{ accentColor: 'var(--accent-teal)' }}
              />
              <span className="field-hint">Up to {maxConcurrency} agents run concurrently.</span>
            </div>
          </div>

          {providerMode === 'gemini' && (
            <div
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-hairline)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div className="field">
                <label htmlFor="settings-gemini-key">
                  Google AI Studio API Key {settings.hasGeminiKey ? `(Saved: ${settings.geminiKeyPreview})` : ''}
                </label>
                <span className="field-hint">
                  Stored only in local git-ignored data/settings.json on your machine.
                </span>
                <input
                  id="settings-gemini-key"
                  type="password"
                  className="text-control"
                  placeholder={settings.hasGeminiKey ? 'Leave blank to keep saved key' : 'AIza...'}
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="settings-gemini-model">Gemini Model</label>
                  <select
                    id="settings-gemini-model"
                    className="select-control"
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                  >
                    <option value="gemini-helium">gemini-helium (Default — Fast &amp; Coding)</option>
                    <option value="gemini-4-neon">gemini-4-neon (Frontier Intelligence, Fast)</option>
                    <option value="gemini-4-carbon">gemini-4-carbon (Deepest Reasoning &amp; Audits)</option>
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Lowest-Cost High Speed)</option>
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen (Fast General Purpose)</option>
                  </select>
                </div>
                <button type="button" className="btn" onClick={handleTest}>
                  <FlaskConical size={14} aria-hidden="true" />
                  Test Key
                </button>
              </div>

              {testResult && (
                <div
                  role="status"
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: testResult.ok ? 'var(--accent-emerald)' : 'var(--accent-rose)',
                  }}
                >
                  {testResult.message}
                </div>
              )}
            </div>
          )}

          <div className="form-grid">
            <div className="field">
              <label htmlFor="settings-speed">Study Mode Step Pacing</label>
              <select
                id="settings-speed"
                className="select-control"
                value={simulationSpeed}
                onChange={(e) => setSimulationSpeed(e.target.value as 'fast' | 'realistic')}
              >
                <option value="realistic">Realistic (~6s per task)</option>
                <option value="fast">Fast (~2.5s per task)</option>
              </select>
            </div>

            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={autoStartScheduled}
                  onChange={(e) => setAutoStartScheduled(e.target.checked)}
                />
                <span>Background cron scheduler active</span>
              </label>
            </div>
          </div>

          <div
            style={{
              paddingTop: '12px',
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              Want a fresh workspace for studying?
            </span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await onResetDemo();
                onClose();
              }}
            >
              <RefreshCw size={13} aria-hidden="true" />
              Reset Starter Office Data
            </button>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
