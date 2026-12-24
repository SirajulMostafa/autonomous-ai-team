import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createSeedData } from './seedData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const DB_PATH = path.join(DATA_DIR, 'office-db.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function atomicWriteJson(filePath, data) {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

const DEPRECATED_MODEL_RE = /^gemini-(1\.5|2\.0|2\.5)-/i;

function normalizeGeminiModel(model) {
  const clean = String(model || '').trim();
  if (!clean || DEPRECATED_MODEL_RE.test(clean)) return 'gemini-helium';
  return clean;
}

const DEFAULT_SETTINGS = {
  providerMode: process.env.GEMINI_API_KEY ? 'gemini' : 'simulation',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: normalizeGeminiModel(process.env.GEMINI_MODEL),
  maxConcurrency: 4,
  simulationSpeed: 'realistic', // 'fast' | 'realistic'
  autoStartScheduled: true,
};

export class OfficeStore extends EventEmitter {
  constructor() {
    super();
    this.state = this.loadDb();
    this.settings = this.loadSettings();
    this.recoverInterruptedRuns();
  }

  loadDb() {
    ensureDataDir();
    if (fs.existsSync(DB_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
        if (parsed && Array.isArray(parsed.agents) && Array.isArray(parsed.tasks)) {
          if (!Array.isArray(parsed.projects)) parsed.projects = [];
          return parsed;
        }
      } catch (err) {
        console.warn('[Store] Failed to parse existing office-db.json, re-seeding:', err.message);
      }
    }
    const seed = { ...createSeedData(), projects: [] };
    atomicWriteJson(DB_PATH, seed);
    return seed;
  }

  loadSettings() {
    ensureDataDir();
    if (fs.existsSync(SETTINGS_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
        const merged = {
          ...DEFAULT_SETTINGS,
          ...parsed,
          geminiModel: normalizeGeminiModel(parsed.geminiModel || process.env.GEMINI_MODEL),
          geminiApiKey: parsed.geminiApiKey || process.env.GEMINI_API_KEY || '',
        };
        if (parsed.geminiModel && parsed.geminiModel !== merged.geminiModel) {
          atomicWriteJson(SETTINGS_PATH, merged);
        }
        return merged;
      } catch {
        // Fallback to defaults
      }
    }
    atomicWriteJson(SETTINGS_PATH, DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS };
  }

  recoverInterruptedRuns() {
    let changed = false;
    for (const task of this.state.tasks) {
      if (task.status === 'running') {
        task.status = 'queued';
        task.progress = 0;
        task.logs = task.logs || [];
        task.logs.push({
          time: new Date().toISOString(),
          stage: 'system',
          message: 'Server restarted mid-run; task re-queued automatically.',
        });
        changed = true;
      }
    }
    for (const agent of this.state.agents) {
      if (agent.status === 'working') {
        agent.status = 'idle';
        agent.currentTaskId = null;
        agent.currentAction = 'Ready for task assignment';
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  persist() {
    atomicWriteJson(DB_PATH, this.state);
  }

  persistSettings() {
    atomicWriteJson(SETTINGS_PATH, this.settings);
  }

  broadcast(type, payload = {}) {
    this.emit('update', {
      type,
      timestamp: new Date().toISOString(),
      payload,
    });
  }

  getPublicSettings() {
    return {
      providerMode: this.settings.providerMode,
      geminiModel: this.settings.geminiModel,
      hasGeminiKey: Boolean(this.settings.geminiApiKey && this.settings.geminiApiKey.trim().length > 0),
      geminiKeyPreview: this.settings.geminiApiKey
        ? `${this.settings.geminiApiKey.slice(0, 6)}...${this.settings.geminiApiKey.slice(-4)}`
        : '',
      maxConcurrency: this.settings.maxConcurrency,
      simulationSpeed: this.settings.simulationSpeed,
      autoStartScheduled: this.settings.autoStartScheduled,
    };
  }

  getSnapshot() {
    return {
      ...this.state,
      settings: this.getPublicSettings(),
    };
  }

  updateSettings(patch) {
    const allowed = ['providerMode', 'geminiModel', 'maxConcurrency', 'simulationSpeed', 'autoStartScheduled'];
    for (const key of allowed) {
      if (patch[key] !== undefined) {
        this.settings[key] = patch[key];
      }
    }
    if (typeof patch.geminiApiKey === 'string') {
      this.settings.geminiApiKey = patch.geminiApiKey.trim();
    }
    this.settings.maxConcurrency = Math.min(8, Math.max(1, Number(this.settings.maxConcurrency) || 4));
    this.persistSettings();
    this.broadcast('settings_updated', this.getPublicSettings());
    return this.getPublicSettings();
  }

  resetDemo() {
    const existingProjects = Array.isArray(this.state.projects) ? this.state.projects : [];
    this.state = { ...createSeedData(), projects: existingProjects };
    this.persist();
    this.broadcast('state_reset', {});
    return this.getSnapshot();
  }

  getAgent(id) {
    return this.state.agents.find((a) => a.id === id);
  }

  addAgent(agentData) {
    const id = `agent-${Date.now().toString(36)}`;
    const initials = (agentData.name || 'AI')
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'AI';

    const agent = {
      id,
      name: String(agentData.name || 'New Engineer').trim(),
      initials,
      role: String(agentData.role || 'Software Engineer').trim(),
      department: String(agentData.department || 'Engineering').trim(),
      desk: String(agentData.desk || `Bay E${this.state.agents.length + 1}`).trim(),
      accent: agentData.accent || 'teal',
      specialty: String(agentData.specialty || 'Full-Stack Engineering').trim(),
      systemPrompt: String(
        agentData.systemPrompt ||
          `You are a ${agentData.role || 'Software Engineer'}. Produce concise, high-quality technical deliverables.`
      ).trim(),
      skills: Array.isArray(agentData.skills)
        ? agentData.skills.map((s) => String(s).trim()).filter(Boolean)
        : String(agentData.skills || 'TypeScript, Node.js')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Ready at desk for new assignments',
      tasksCompleted: 0,
      avgDurationSec: 20,
    };

    this.state.agents.push(agent);
    this.persist();
    this.broadcast('agent_added', agent);
    return agent;
  }

  updateAgent(id, patch) {
    const agent = this.getAgent(id);
    if (!agent) return null;
    const fields = ['name', 'role', 'department', 'desk', 'accent', 'specialty', 'systemPrompt', 'skills'];
    for (const f of fields) {
      if (patch[f] !== undefined) {
        agent[f] = patch[f];
      }
    }
    if (patch.name) {
      agent.initials = patch.name
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0]?.toUpperCase() || '')
        .join('') || agent.initials;
    }
    this.persist();
    this.broadcast('agent_updated', agent);
    return agent;
  }

  deleteAgent(id) {
    const idx = this.state.agents.findIndex((a) => a.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.agents.splice(idx, 1);
    this.persist();
    this.broadcast('agent_deleted', { id: removed.id });
    return true;
  }

  getTask(id) {
    return this.state.tasks.find((t) => t.id === id);
  }

  addTask(task) {
    this.state.tasks.unshift(task);
    this.persist();
    this.broadcast('task_created', task);
    return task;
  }

  updateTask(id, updater) {
    const task = this.getTask(id);
    if (!task) return null;
    if (typeof updater === 'function') {
      updater(task);
    } else {
      Object.assign(task, updater);
    }
    this.persist();
    this.broadcast('task_updated', task);
    return task;
  }

  deleteTask(id) {
    const idx = this.state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.state.tasks.splice(idx, 1);
    this.persist();
    this.broadcast('task_deleted', { id });
    return true;
  }

  addMessage(msg) {
    const entry = {
      id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      taskId: null,
      type: 'update',
      ...msg,
    };
    this.state.messages.push(entry);
    if (this.state.messages.length > 200) {
      this.state.messages = this.state.messages.slice(-200);
    }
    this.persist();
    this.broadcast('message_created', entry);
    return entry;
  }

  addKnowledgeDoc(doc) {
    const entry = {
      id: `kb-${Date.now().toString(36)}`,
      title: String(doc.title || 'Untitled SOP').trim(),
      category: String(doc.category || 'Engineering').trim(),
      content: String(doc.content || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    this.state.knowledgeDocs.unshift(entry);
    this.persist();
    this.broadcast('kb_updated', entry);
    return entry;
  }

  deleteKnowledgeDoc(id) {
    const idx = this.state.knowledgeDocs.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    this.state.knowledgeDocs.splice(idx, 1);
    this.persist();
    this.broadcast('kb_deleted', { id });
    return true;
  }

  getProject(id) {
    return (this.state.projects || []).find((p) => p.id === id) || null;
  }

  addProject(project) {
    if (!Array.isArray(this.state.projects)) this.state.projects = [];
    this.state.projects.unshift(project);
    this.persist();
    this.broadcast('project_created', project);
    return project;
  }

  updateProject(id, updater) {
    const project = this.getProject(id);
    if (!project) return null;
    if (typeof updater === 'function') {
      updater(project);
    } else {
      Object.assign(project, updater);
    }
    this.persist();
    this.broadcast('project_updated', project);
    return project;
  }

  deleteProject(id) {
    if (!Array.isArray(this.state.projects)) return false;
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.state.projects.splice(idx, 1);
    this.persist();
    this.broadcast('project_deleted', { id });
    return true;
  }
}
