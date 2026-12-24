import React, { useEffect, useMemo, useState } from 'react';
import {
  Rocket,
  FolderCode,
  FileCode2,
  ExternalLink,
  Download,
  CheckCircle2,
  XCircle,
  Save,
  RefreshCw,
  Trash2,
  Eye,
  Code2,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api';
import type { Agent, BuiltProject } from '../types';

interface ProjectStudioProps {
  agents: Agent[];
  projects: BuiltProject[];
  providerMode: 'simulation' | 'gemini';
  onCreateProject: (payload: {
    name: string;
    goal: string;
    template: 'webapp' | 'fullstack';
    requiresApproval: boolean;
  }) => Promise<BuiltProject | void>;
  onApproveProject: (projectId: string) => Promise<void>;
  onVerifyProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const STARTER_IDEAS = [
  {
    name: 'Personal Expense Tracker',
    goal: 'Build a personal expense and budget tracker with categories, progress metrics, live search, and CSV export.',
  },
  {
    name: 'Study Sprint Planner',
    goal: 'Build a computer science study planner to track topics, study minutes, completion progress, and filter by subject.',
  },
  {
    name: 'Dev Store Inventory',
    goal: 'Build a clean developer hardware & software inventory dashboard with search, category filter, and CSV export.',
  },
];

export function ProjectStudio({
  agents,
  projects,
  providerMode,
  onCreateProject,
  onApproveProject,
  onVerifyProject,
  onDeleteProject,
  onNotify,
}: ProjectStudioProps) {
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [template, setTemplate] = useState<'webapp' | 'fullstack'>('webapp');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id || null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [paneMode, setPaneMode] = useState<'code' | 'preview'>('code');
  const [previewNonce, setPreviewNonce] = useState(0);

  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedId) || projects[0] || null,
    [projects, selectedId]
  );

  useEffect(() => {
    if (!selectedId && projects.length > 0) {
      setSelectedId(projects[0].id);
    }
  }, [projects, selectedId]);

  // Auto-select index.html (or first file) whenever switching project or files arrive
  useEffect(() => {
    if (!activeProject || activeProject.files.length === 0) {
      setSelectedFile(null);
      setFileContent('');
      setDirty(false);
      return;
    }
    const stillExists = activeProject.files.some((f) => f.path === selectedFile);
    if (!stillExists) {
      const preferred =
        activeProject.files.find((f) => f.path === 'index.html')?.path ||
        activeProject.files[0].path;
      setSelectedFile(preferred);
    }
  }, [activeProject, selectedFile]);

  // Load file contents from disk whenever selectedFile changes
  useEffect(() => {
    if (!activeProject || !selectedFile) return;
    let cancelled = false;
    setLoadingFile(true);
    api
      .readProjectFile(activeProject.id, selectedFile)
      .then((res) => {
        if (!cancelled) {
          setFileContent(res.content);
          setDirty(false);
        }
      })
      .catch((err) => {
        if (!cancelled) onNotify((err as Error).message, true);
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProject?.id, selectedFile, onNotify]);

  async function handleLaunchBuild(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !goal.trim() || creating) return;
    setCreating(true);
    try {
      const created = await onCreateProject({
        name: name.trim(),
        goal: goal.trim(),
        template,
        requiresApproval,
      });
      if (created?.id) {
        setSelectedId(created.id);
        setPaneMode('code');
      }
      setName('');
      setGoal('');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveFile() {
    if (!activeProject || !selectedFile || savingFile) return;
    setSavingFile(true);
    try {
      await api.saveProjectFile(activeProject.id, selectedFile, fileContent);
      setDirty(false);
      setPreviewNonce((n) => n + 1);
      onNotify(`Saved ${selectedFile} to workspaces/${activeProject.id}/`);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSavingFile(false);
    }
  }

  async function handleReverify() {
    if (!activeProject || verifying) return;
    setVerifying(true);
    try {
      await onVerifyProject(activeProject.id);
      setPreviewNonce((n) => n + 1);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Launcher Card */}
      <section className="surface-card" aria-labelledby="project-launcher-heading">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <h2 id="project-launcher-heading" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Rocket size={18} aria-hidden="true" />
              End-to-End Real Project Builder
            </h2>
            <p className="surface-card-sub">
              Your AI team writes real runnable project files into <code>workspaces/&lt;project&gt;/</code>, runs automated <code>node --check</code> &amp; smoke tests with auto-fix, and serves a live preview + ZIP export.
            </p>
          </div>
          <span className="status-pill scheduled">
            {providerMode === 'gemini' ? 'Engine: Live Gemini Code-Gen' : 'Engine: Free Study App Builder ($0)'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', alignSelf: 'center' }}>
            Quick templates:
          </span>
          {STARTER_IDEAS.map((idea) => (
            <button
              key={idea.name}
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setName(idea.name);
                setGoal(idea.goal);
              }}
            >
              {idea.name}
            </button>
          ))}
        </div>

        <form onSubmit={handleLaunchBuild} className="form-grid">
          <div className="field">
            <label htmlFor="project-name-input">Project Name</label>
            <input
              id="project-name-input"
              className="text-control"
              required
              minLength={2}
              placeholder='e.g. "Personal Expense Tracker"'
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <span className="field-error">Enter a project name (at least 2 characters).</span>
          </div>

          <div className="field">
            <label htmlFor="project-template-select">Target Stack</label>
            <select
              id="project-template-select"
              className="select-control"
              value={template}
              onChange={(e) => setTemplate(e.target.value as 'webapp' | 'fullstack')}
            >
              <option value="webapp">Interactive Web App (HTML / CSS / ESM JS + Tests)</option>
              <option value="fullstack">Full-Stack Node.js Server + Web App + Tests</option>
            </select>
          </div>

          <div className="field full">
            <label htmlFor="project-goal-input">Project Requirements &amp; Features</label>
            <textarea
              id="project-goal-input"
              className="textarea-control"
              required
              minLength={6}
              rows={2}
              placeholder="Describe the features, user flows, categories, exports, and behavior you want your AI team to build..."
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
            <span className="field-error">Describe the project requirements (at least 6 characters).</span>
          </div>

          <div className="field full" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <label className="checkbox-row" style={{ flex: 1, minWidth: '240px' }}>
              <input
                type="checkbox"
                checked={requiresApproval}
                onChange={(e) => setRequiresApproval(e.target.checked)}
              />
              <span>Pause after Code Review for CEO sign-off before running QA &amp; release</span>
            </label>

            <button
              id="btn-launch-project"
              type="submit"
              className="btn btn-primary"
              disabled={creating || !name.trim() || !goal.trim()}
            >
              <Rocket size={15} aria-hidden="true" />
              {creating ? 'Starting Build...' : 'Build Real Project End-to-End'}
            </button>
          </div>
        </form>
      </section>

      {/* Active Workspace IDE */}
      {projects.length === 0 ? (
        <section className="surface-card">
          <div className="empty-state" style={{ padding: '40px 20px' }}>
            <FolderCode size={28} style={{ color: 'var(--accent-teal)', marginBottom: '8px' }} aria-hidden="true" />
            <div style={{ fontWeight: 700, color: 'var(--ink-primary)', marginBottom: '4px' }}>
              No Generated Projects Yet
            </div>
            <div>
              Pick a quick template above or describe your own app, then click <strong>Build Real Project End-to-End</strong> to watch your AI team create real files, test them, and launch a live preview.
            </div>
          </div>
        </section>
      ) : (
        <div className="studio-layout">
          {/* Left: Built Projects Selector */}
          <aside className="surface-card" aria-label="Built projects list" style={{ padding: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '0.9rem' }}>Workspaces ({projects.length})</h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {projects.map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  className={`live-task-item ${activeProject?.id === proj.id ? 'selected-project' : ''}`}
                  onClick={() => {
                    setSelectedId(proj.id);
                    setPaneMode('code');
                  }}
                >
                  <div className="live-task-meta">
                    <span className={`status-pill ${proj.status === 'ready' ? 'completed' : proj.status === 'building' ? 'running' : proj.status}`}>
                      <span className="status-dot" aria-hidden="true" />
                      {proj.status === 'ready' ? 'Ready' : proj.status === 'building' ? 'Building' : proj.status.replace('_', ' ')}
                    </span>
                    <span>{proj.files.length} files</span>
                  </div>
                  <span className="live-task-title">{proj.name}</span>
                  <span style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)' }}>
                    workspaces/{proj.id}
                  </span>
                </button>
              ))}
            </div>
          </aside>

          {/* Right: Selected Project Pipeline + File Explorer + Code Editor / Live Preview */}
          {activeProject && (
            <section className="surface-card" aria-label={`Workspace for ${activeProject.name}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0 }}>{activeProject.name}</h2>
                    <span className={`status-pill ${activeProject.status === 'ready' ? 'completed' : activeProject.status === 'building' ? 'running' : activeProject.status}`}>
                      <span className="status-dot" aria-hidden="true" />
                      {activeProject.status.replace('_', ' ')}
                    </span>
                    <span className="skill-tag">{activeProject.providerUsed}</span>
                  </div>
                  <p className="surface-card-sub" style={{ marginTop: '4px' }}>{activeProject.goal}</p>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {activeProject.status === 'waiting_approval' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onApproveProject(activeProject.id)}
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      Approve &amp; Run QA
                    </button>
                  )}

                  {activeProject.files.some((f) => f.path === 'index.html') && (
                    <>
                      <button
                        type="button"
                        className={`btn ${paneMode === 'preview' ? 'btn-primary' : ''}`}
                        onClick={() => {
                          setPaneMode(paneMode === 'preview' ? 'code' : 'preview');
                          setPreviewNonce((n) => n + 1);
                        }}
                      >
                        {paneMode === 'preview' ? (
                          <>
                            <Code2 size={14} aria-hidden="true" /> Code Editor
                          </>
                        ) : (
                          <>
                            <Eye size={14} aria-hidden="true" /> Live Preview
                          </>
                        )}
                      </button>

                      <a
                        href={activeProject.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn"
                        style={{ textDecoration: 'none' }}
                      >
                        <ExternalLink size={14} aria-hidden="true" />
                        Open Tab
                      </a>
                    </>
                  )}

                  {activeProject.files.length > 0 && (
                    <a
                      href={activeProject.downloadUrl}
                      download={`${activeProject.id}.zip`}
                      className="btn"
                      style={{ textDecoration: 'none' }}
                    >
                      <Download size={14} aria-hidden="true" />
                      Download .zip
                    </a>
                  )}

                  <button
                    type="button"
                    className="btn"
                    disabled={verifying || activeProject.status === 'building'}
                    onClick={handleReverify}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    {verifying ? 'Verifying...' : 'Run QA'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-label={`Delete project ${activeProject.name}`}
                    onClick={() => onDeleteProject(activeProject.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* 5-Stage Pipeline Tracker */}
              <div className="pipeline-grid" aria-label="Multi-agent build pipeline">
                {activeProject.stages.map((stage) => {
                  const agent = agentMap.get(stage.agentId);
                  return (
                    <div key={stage.key} className={`pipeline-step ${stage.status}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ fontSize: '0.8rem' }}>{stage.label}</strong>
                        <span className={`status-pill ${stage.status}`} style={{ fontSize: '0.67rem', padding: '1px 7px' }}>
                          {stage.status}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
                        {agent?.name || 'Agent'}
                      </div>
                      {stage.detail && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>{stage.detail}</div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Real QA Verification Results */}
              {activeProject.verification && (
                <div className="qa-checks-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                    <strong style={{ fontSize: '0.84rem' }}>
                      Real Automated QA Verification ({activeProject.verification.passed ? 'ALL PASSED' : 'ISSUES FOUND'})
                    </strong>
                    <span style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)' }}>
                      Auto-fix passes: {activeProject.autoFixAttempts}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {activeProject.verification.checks.map((c) => (
                      <div key={c.name} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem' }}>
                        {c.passed ? (
                          <CheckCircle2 size={15} style={{ color: 'var(--accent-emerald)', flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
                        ) : (
                          <XCircle size={15} style={{ color: 'var(--accent-rose)', flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
                        )}
                        <div>
                          <strong>{c.name}:</strong>{' '}
                          <span style={{ color: 'var(--ink-secondary)' }}>{c.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Embedded Live Preview OR Workspace File Explorer + Code Editor */}
              {paneMode === 'preview' ? (
                <div className="preview-frame-wrap">
                  <div className="preview-frame-bar">
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}>
                      {activeProject.previewUrl}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setPreviewNonce((n) => n + 1)}
                    >
                      <RefreshCw size={12} aria-hidden="true" />
                      Reload Preview
                    </button>
                  </div>
                  <iframe
                    key={`${activeProject.id}-${previewNonce}`}
                    title={`Live preview of ${activeProject.name}`}
                    src={`${activeProject.previewUrl}?v=${previewNonce}`}
                    className="preview-iframe"
                  />
                </div>
              ) : (
                <div className="ide-split">
                  <div className="file-tree" aria-label="Project workspace files">
                    <div className="file-tree-header">
                      Files ({activeProject.files.length})
                    </div>
                    {activeProject.files.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        className={`file-tree-btn ${selectedFile === f.path ? 'active' : ''}`}
                        onClick={() => setSelectedFile(f.path)}
                      >
                        <FileCode2 size={13} aria-hidden="true" />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.path}</span>
                        <span className="file-size">{Math.max(1, Math.round(f.size / 1024))}KB</span>
                      </button>
                    ))}
                  </div>

                  <div className="code-pane">
                    <div className="code-pane-header">
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', fontWeight: 600 }}>
                        {selectedFile || 'Select a file'} {dirty ? '• unsaved' : ''}
                      </span>
                      {selectedFile && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={!dirty || savingFile}
                          onClick={handleSaveFile}
                        >
                          <Save size={13} aria-hidden="true" />
                          {savingFile ? 'Saving...' : 'Save File'}
                        </button>
                      )}
                    </div>
                    <textarea
                      aria-label={selectedFile ? `Code editor for ${selectedFile}` : 'Code editor'}
                      className="code-editor"
                      spellCheck={false}
                      value={loadingFile ? 'Loading file from disk...' : fileContent}
                      onChange={(e) => {
                        setFileContent(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
