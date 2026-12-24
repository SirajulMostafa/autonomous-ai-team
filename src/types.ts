export type AgentStatus = 'idle' | 'working' | 'waiting_approval';
export type TaskStatus = 'queued' | 'scheduled' | 'running' | 'waiting_approval' | 'completed' | 'failed';
export type TaskPriority = 'high' | 'medium' | 'low';
export type ScheduleType = 'now' | 'once' | 'recurring';

export interface Agent {
  id: string;
  name: string;
  initials: string;
  role: string;
  department: string;
  desk: string;
  accent: string;
  specialty: string;
  systemPrompt: string;
  skills: string[];
  status: AgentStatus;
  currentTaskId: string | null;
  currentAction: string;
  tasksCompleted: number;
  avgDurationSec: number;
}

export interface TaskLog {
  time: string;
  stage: string;
  message: string;
}

export interface TaskArtifact {
  title: string;
  format: string;
  summary: string;
  content: string;
  providerUsed?: string;
  providerNotice?: string | null;
  generatedAt?: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  assigneeId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  requiresApproval: boolean;
  scheduleType: ScheduleType;
  scheduleLabel: string;
  cronExpression: string | null;
  scheduledAt: string | null;
  nextRunAt: string | null;
  scheduleEnabled: boolean;
  dependsOnTaskId: string | null;
  progress: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  revisionNotes: string;
  runCount: number;
  estimatedTokens: number;
  logs: TaskLog[];
  artifact: TaskArtifact | null;
}

export interface Message {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  type: 'announcement' | 'handoff' | 'approval_request' | 'approval' | 'revision' | 'directive' | 'chat' | 'alert' | 'update';
  content: string;
  taskId: string | null;
  createdAt: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  content: string;
  updatedAt: string;
}

export interface PlaybookStep {
  key: string;
  titleTemplate: string;
  descriptionTemplate: string;
  assigneeId: string;
  priority: TaskPriority;
  requiresApproval: boolean;
  dependsOnKey: string | null;
}

export interface Playbook {
  id: string;
  name: string;
  category: string;
  description: string;
  estimatedDuration: string;
  steps: PlaybookStep[];
}

export interface PublicSettings {
  providerMode: 'simulation' | 'gemini';
  geminiModel: string;
  hasGeminiKey: boolean;
  geminiKeyPreview: string;
  maxConcurrency: number;
  simulationSpeed: 'fast' | 'realistic';
  autoStartScheduled: boolean;
}

export interface RunnerStats {
  activeCount: number;
  maxConcurrency: number;
  queuedWorkerCount: number;
  activeTaskIds: string[];
}

export interface ProjectFileMeta {
  path: string;
  size: number;
  updatedAt: string;
}

export interface ProjectStage {
  key: 'architect' | 'backend' | 'frontend' | 'review' | 'qa';
  label: string;
  agentId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  detail: string;
}

export interface VerificationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface VerificationReport {
  passed: boolean;
  ranAt: string;
  checks: VerificationCheck[];
}

export interface BuiltProject {
  id: string;
  name: string;
  goal: string;
  template: 'webapp' | 'fullstack';
  requiresApproval: boolean;
  status: 'building' | 'waiting_approval' | 'ready' | 'failed';
  providerUsed: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  autoFixAttempts: number;
  previewUrl: string;
  downloadUrl: string;
  stages: ProjectStage[];
  verification: VerificationReport | null;
  logs: TaskLog[];
  files: ProjectFileMeta[];
}

export interface OfficeSnapshot {
  officeName: string;
  agents: Agent[];
  tasks: Task[];
  messages: Message[];
  knowledgeDocs: KnowledgeDoc[];
  playbooks: Playbook[];
  projects?: BuiltProject[];
  settings: PublicSettings;
  runner: RunnerStats;
}
