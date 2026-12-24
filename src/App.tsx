import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Rocket,
  Kanban,
  CalendarClock,
  ShieldCheck,
  MessageSquare,
  Users,
  Settings,
  Plus,
} from 'lucide-react';
import { api } from './api';
import type { OfficeSnapshot, PublicSettings } from './types';
import { OfficeFloor } from './components/OfficeFloor';
import { ProjectStudio } from './components/ProjectStudio';
import { TaskBoard } from './components/TaskBoard';
import { PlaybooksScheduler } from './components/PlaybooksScheduler';
import { ApprovalDesk } from './components/ApprovalDesk';
import { MeetingRoom } from './components/MeetingRoom';
import { TeamKnowledge } from './components/TeamKnowledge';
import { AssignTaskDialog, SettingsDialog, TaskInspectorDialog } from './components/Modals';

type ViewKey = 'floor' | 'projects' | 'board' | 'scheduler' | 'approvals' | 'meeting' | 'team';

const VIEW_META: Record<ViewKey, { title: string; subtitle: string }> = {
  floor: {
    title: 'Virtual Engineering Office',
    subtitle: 'Monitor AI teammates at their desks and run multiple tasks concurrently.',
  },
  projects: {
    title: 'End-to-End Project Builder',
    subtitle: 'Generate real runnable projects on disk with parallel agents, automated QA, live preview, and ZIP export.',
  },
  board: {
    title: 'Task Command Board',
    subtitle: 'Manage queued, scheduled, parallel running, and completed software tasks.',
  },
  scheduler: {
    title: 'Scheduler & Playbooks',
    subtitle: 'Automate recurring cron tasks and launch multi-agent sprint pipelines.',
  },
  approvals: {
    title: 'CEO Approval Desk',
    subtitle: 'Review code specs and PR deliverables before unlocking downstream handoffs.',
  },
  meeting: {
    title: 'Team Meeting Room',
    subtitle: 'Watch real-time agent handoffs or dispatch high-level goals to your team.',
  },
  team: {
    title: 'Team Roster & Knowledge Base',
    subtitle: 'Hire custom AI agents and maintain shared engineering standards.',
  },
};

export function App() {
  const [office, setOffice] = useState<OfficeSnapshot | null>(null);
  const [activeView, setActiveView] = useState<ViewKey>('floor');
  const [syncMode, setSyncMode] = useState<'live' | 'polling' | 'offline'>('polling');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const [assignModal, setAssignModal] = useState<{
    open: boolean;
    agentId?: string;
    scheduleType?: 'now' | 'once' | 'recurring';
  }>({ open: false });
  const [inspectedTaskId, setInspectedTaskId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [colorScheme, setColorScheme] = useState<'system' | 'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('color-scheme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access restrictions
    }
    return 'system';
  });

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);

  const applyColorScheme = useCallback((mode: 'system' | 'light' | 'dark') => {
    setColorScheme(mode);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) {
      meta.content = mode === 'system' ? 'light dark' : mode;
    }
    try {
      if (mode === 'system') {
        localStorage.removeItem('color-scheme');
      } else {
        localStorage.setItem('color-scheme', mode);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  // Sync color-scheme across tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'color-scheme') return;
      const val = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system';
      applyColorScheme(val);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyColorScheme]);

  const refreshOffice = useCallback(async () => {
    try {
      const data = await api.getOffice();
      setOffice(data);
      setSyncMode((prev) => (prev === 'live' ? 'live' : 'polling'));
    } catch (err) {
      setSyncMode('offline');
      showToast((err as Error).message, true);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    refreshOffice();

    let sseActive = false;
    const source = new EventSource('/api/events');
    source.onopen = () => {
      sseActive = true;
      setSyncMode('live');
    };
    source.onmessage = () => {
      sseActive = true;
      setSyncMode('live');
      refreshOffice();
    };
    source.onerror = () => {
      sseActive = false;
      setSyncMode((prev) => (prev === 'offline' ? 'offline' : 'polling'));
    };

    // Fallback polling when SSE is proxied or buffered
    const poll = setInterval(() => {
      if (!sseActive) refreshOffice();
    }, 3000);

    return () => {
      clearInterval(poll);
      source.close();
    };
  }, [refreshOffice]);

  const inspectedTask = useMemo(
    () => office?.tasks.find((t) => t.id === inspectedTaskId) || null,
    [office, inspectedTaskId]
  );

  const counts = useMemo(() => {
    const tasks = office?.tasks || [];
    return {
      running: tasks.filter((t) => t.status === 'running').length,
      approvals: tasks.filter((t) => t.status === 'waiting_approval').length,
      scheduled: tasks.filter((t) => t.scheduleEnabled).length,
      openTasks: tasks.filter((t) => t.status !== 'completed').length,
    };
  }, [office]);

  async function safeAction(fn: () => Promise<unknown>, successMsg?: string) {
    try {
      await fn();
      if (successMsg) showToast(successMsg);
      await refreshOffice();
    } catch (err) {
      showToast((err as Error).message, true);
    }
  }

  if (loading || !office) {
    return (
      <main style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: '24px' }}>
        <div className="surface-card" style={{ maxWidth: '360px', textAlign: 'center' }}>
          <h1 style={{ margin: 0, fontSize: '1.1rem' }}>Opening Virtual Office...</h1>
          <p className="surface-card-sub">Connecting to local AI team runner & scheduler.</p>
        </div>
      </main>
    );
  }

  const meta = VIEW_META[activeView];

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Office Navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            AT
          </div>
          <div>
            <div className="brand-title">{office.officeName}</div>
            <div className="brand-sub">Software Dev AI Team</div>
          </div>
        </div>

        <nav>
          <div className="nav-section-label">Workspace</div>
          <div className="nav-list">
            <button
              id="nav-floor"
              type="button"
              className={`nav-btn ${activeView === 'floor' ? 'active' : ''}`}
              onClick={() => setActiveView('floor')}
            >
              <span className="nav-btn-left">
                <Building2 size={16} aria-hidden="true" />
                Office Floor
              </span>
              {counts.running > 0 && <span className="nav-badge live">{counts.running} live</span>}
            </button>

            <button
              id="nav-projects"
              type="button"
              className={`nav-btn ${activeView === 'projects' ? 'active' : ''}`}
              onClick={() => setActiveView('projects')}
            >
              <span className="nav-btn-left">
                <Rocket size={16} aria-hidden="true" />
                Project Builder
              </span>
              {(office.projects?.length || 0) > 0 && (
                <span className={`nav-badge ${office.projects?.some((p) => p.status === 'building') ? 'live' : ''}`}>
                  {office.projects?.length}
                </span>
              )}
            </button>

            <button
              id="nav-board"
              type="button"
              className={`nav-btn ${activeView === 'board' ? 'active' : ''}`}
              onClick={() => setActiveView('board')}
            >
              <span className="nav-btn-left">
                <Kanban size={16} aria-hidden="true" />
                Task Board
              </span>
              <span className="nav-badge">{counts.openTasks}</span>
            </button>

            <button
              id="nav-scheduler"
              type="button"
              className={`nav-btn ${activeView === 'scheduler' ? 'active' : ''}`}
              onClick={() => setActiveView('scheduler')}
            >
              <span className="nav-btn-left">
                <CalendarClock size={16} aria-hidden="true" />
                Scheduler & Playbooks
              </span>
              {counts.scheduled > 0 && <span className="nav-badge">{counts.scheduled}</span>}
            </button>

            <button
              id="nav-approvals"
              type="button"
              className={`nav-btn ${activeView === 'approvals' ? 'active' : ''}`}
              onClick={() => setActiveView('approvals')}
            >
              <span className="nav-btn-left">
                <ShieldCheck size={16} aria-hidden="true" />
                Approval Desk
              </span>
              {counts.approvals > 0 && <span className="nav-badge alert">{counts.approvals}</span>}
            </button>

            <button
              id="nav-meeting"
              type="button"
              className={`nav-btn ${activeView === 'meeting' ? 'active' : ''}`}
              onClick={() => setActiveView('meeting')}
            >
              <span className="nav-btn-left">
                <MessageSquare size={16} aria-hidden="true" />
                Meeting Room
              </span>
            </button>

            <button
              id="nav-team"
              type="button"
              className={`nav-btn ${activeView === 'team' ? 'active' : ''}`}
              onClick={() => setActiveView('team')}
            >
              <span className="nav-btn-left">
                <Users size={16} aria-hidden="true" />
                Team & Knowledge
              </span>
              <span className="nav-badge">{office.agents.length}</span>
            </button>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="engine-status-card">
            <div className="engine-status-row">
              <span>
                <span className={`live-dot ${syncMode === 'offline' ? 'offline' : ''}`} aria-hidden="true" />
                {syncMode === 'live' ? 'Live Stream On' : syncMode === 'polling' ? 'Auto-Sync On' : 'Offline'}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>
                {office.settings.providerMode === 'gemini' ? 'Gemini API' : 'Study Mode'}
              </span>
            </div>
            <div className="engine-status-row" style={{ color: 'var(--ink-muted)' }}>
              <span>Scheduler</span>
              <span>{office.settings.autoStartScheduled ? 'Running' : 'Paused'}</span>
            </div>
          </div>

          <button
            id="btn-open-settings"
            type="button"
            className="btn"
            style={{ width: '100%' }}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={15} aria-hidden="true" />
            Settings & AI Engine
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-title-group">
            <h1>{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </div>

          <div className="topbar-actions">
            <div className="worker-meter" title="Active parallel worker pool">
              <span>Workers</span>
              <span className="worker-slots" aria-hidden="true">
                {Array.from({ length: office.runner.maxConcurrency }).map((_, i) => (
                  <span
                    key={i}
                    className={`worker-slot ${i < office.runner.activeCount ? 'busy' : ''}`}
                  />
                ))}
              </span>
              <span>
                {office.runner.activeCount}/{office.runner.maxConcurrency}
              </span>
            </div>

            <button
              id="btn-new-task"
              type="button"
              className="btn btn-primary"
              onClick={() => setAssignModal({ open: true, scheduleType: 'now' })}
            >
              <Plus size={15} aria-hidden="true" />
              Assign Task
            </button>
          </div>
        </header>

        <main className="content-wrap">
          {activeView === 'floor' && (
            <OfficeFloor
              agents={office.agents}
              tasks={office.tasks}
              runner={office.runner}
              onAssignToAgent={(agentId) => setAssignModal({ open: true, agentId, scheduleType: 'now' })}
              onInspectTask={(taskId) => setInspectedTaskId(taskId)}
              onRunTask={(taskId) => safeAction(() => api.runTask(taskId), 'Task started in parallel worker pool')}
              onRunAllQueued={() =>
                safeAction(async () => {
                  const res = await api.runAllQueued();
                  showToast(`Launched ${res.started} queued task(s) in parallel`);
                })
              }
              onSendDirective={(goal) =>
                safeAction(
                  () => api.sendDirective(goal),
                  'Engineering Manager decomposed directive into parallel sprint tasks!'
                )
              }
            />
          )}

          {activeView === 'projects' && (
            <ProjectStudio
              agents={office.agents}
              projects={office.projects || []}
              providerMode={office.settings.providerMode}
              onCreateProject={async (payload) => {
                try {
                  const created = await api.createProject(payload);
                  showToast(`Started end-to-end build for "${created.name}"`);
                  await refreshOffice();
                  return created;
                } catch (err) {
                  showToast((err as Error).message, true);
                }
              }}
              onApproveProject={(projectId) =>
                safeAction(() => api.approveProject(projectId), 'Approved! Running real QA & release checks.')
              }
              onVerifyProject={(projectId) =>
                safeAction(async () => {
                  const res = await api.verifyProject(projectId);
                  showToast(
                    res.verification.passed
                      ? 'All automated QA checks passed!'
                      : 'QA found issues — inspect QA_REPORT.md',
                    !res.verification.passed
                  );
                })
              }
              onDeleteProject={(projectId) =>
                safeAction(() => api.deleteProject(projectId), 'Project workspace deleted')
              }
              onNotify={showToast}
            />
          )}

          {activeView === 'board' && (
            <TaskBoard
              agents={office.agents}
              tasks={office.tasks}
              onNewTask={() => setAssignModal({ open: true, scheduleType: 'now' })}
              onRunTask={(taskId) => safeAction(() => api.runTask(taskId), 'Task dispatched to worker pool')}
              onRunAllQueued={() =>
                safeAction(async () => {
                  const res = await api.runAllQueued();
                  showToast(`Started ${res.started} task(s) concurrently`);
                })
              }
              onInspectTask={(taskId) => setInspectedTaskId(taskId)}
              onApproveTask={(taskId) => safeAction(() => api.approveTask(taskId), 'Deliverable approved & handoffs triggered')}
              onDeleteTask={(taskId) => safeAction(() => api.deleteTask(taskId), 'Task removed')}
            />
          )}

          {activeView === 'scheduler' && (
            <PlaybooksScheduler
              agents={office.agents}
              tasks={office.tasks}
              playbooks={office.playbooks}
              onLaunchPlaybook={(pbId, goal) =>
                safeAction(() => api.launchPlaybook(pbId, goal), `Launched multi-agent pipeline for "${goal}"`)
              }
              onToggleSchedule={(taskId, enabled) =>
                safeAction(
                  () => api.updateSchedule(taskId, { scheduleEnabled: enabled }),
                  enabled ? 'Schedule resumed' : 'Schedule paused'
                )
              }
              onRunTask={(taskId) => safeAction(() => api.runTask(taskId, true), 'Triggered scheduled task now')}
              onInspectTask={(taskId) => setInspectedTaskId(taskId)}
              onCreateScheduledTask={() => setAssignModal({ open: true, scheduleType: 'recurring' })}
            />
          )}

          {activeView === 'approvals' && (
            <ApprovalDesk
              agents={office.agents}
              tasks={office.tasks}
              onApprove={(taskId) => safeAction(() => api.approveTask(taskId), 'Approved! Dependent downstream tasks unlocked.')}
              onRevise={(taskId, feedback) =>
                safeAction(() => api.reviseTask(taskId, feedback), 'Sent revision notes back to engineer')
              }
            />
          )}

          {activeView === 'meeting' && (
            <MeetingRoom
              agents={office.agents}
              messages={office.messages}
              onPostMessage={(content) => safeAction(() => api.postMessage(content))}
              onSendDirective={(goal) =>
                safeAction(() => api.sendDirective(goal), 'Sprint directive dispatched to team!')
              }
              onInspectTask={(taskId) => setInspectedTaskId(taskId)}
            />
          )}

          {activeView === 'team' && (
            <TeamKnowledge
              agents={office.agents}
              knowledgeDocs={office.knowledgeDocs}
              onAddAgent={(payload) => safeAction(() => api.addAgent(payload), `Added ${payload.name} to the team`)}
              onDeleteAgent={(id) => safeAction(() => api.deleteAgent(id), 'Agent removed from roster')}
              onAddDoc={(payload) => safeAction(() => api.addKnowledgeDoc(payload), 'Saved SOP to Office Knowledge Base')}
              onDeleteDoc={(id) => safeAction(() => api.deleteKnowledgeDoc(id), 'Removed knowledge doc')}
            />
          )}
        </main>
      </div>

      <AssignTaskDialog
        open={assignModal.open}
        defaultAgentId={assignModal.agentId}
        defaultScheduleType={assignModal.scheduleType}
        agents={office.agents}
        tasks={office.tasks}
        onClose={() => setAssignModal({ open: false })}
        onSubmit={(payload) =>
          safeAction(
            () => api.createTask(payload),
            payload.scheduleType === 'now'
              ? 'Task assigned and dispatched!'
              : 'Scheduled task armed in background scheduler!'
          )
        }
      />

      <TaskInspectorDialog
        task={inspectedTask}
        agents={office.agents}
        onClose={() => setInspectedTaskId(null)}
        onRunTask={(taskId) => safeAction(() => api.runTask(taskId, true), 'Task started')}
        onApproveTask={(taskId) => safeAction(() => api.approveTask(taskId), 'Task approved!')}
        onReviseTask={(taskId, feedback) =>
          safeAction(() => api.reviseTask(taskId, feedback), 'Revision requested — engineer re-assigned')
        }
      />

      <SettingsDialog
        open={settingsOpen}
        settings={office.settings}
        colorScheme={colorScheme}
        onColorSchemeChange={applyColorScheme}
        onSaveSettings={(patch: Partial<PublicSettings> & { geminiApiKey?: string }) =>
          safeAction(() => api.updateSettings(patch), 'Office settings updated')
        }
        onTestGemini={(apiKey, model) => api.testGemini(apiKey, model)}
        onResetDemo={() => safeAction(() => api.resetDemo(), 'Starter office data restored')}
        onClose={() => setSettingsOpen(false)}
      />

      {toast && (
        <div className={`toast-banner ${toast.isError ? 'error' : ''}`} role="status" aria-live="polite">
          {toast.text}
        </div>
      )}
    </div>
  );
}
