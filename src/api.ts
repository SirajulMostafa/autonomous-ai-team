import type { Agent, KnowledgeDoc, OfficeSnapshot, PublicSettings, Task } from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getOffice: () => request<OfficeSnapshot>('/api/office'),

  createTask: (payload: {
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
  }) =>
    request<Task>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runTask: (id: string, force = false) =>
    request<Task>(`/api/tasks/${id}/run`, {
      method: 'POST',
      body: JSON.stringify({ force }),
    }),

  runAllQueued: () =>
    request<{ ok: boolean; started: number }>('/api/tasks/run-all', {
      method: 'POST',
    }),

  updateSchedule: (
    id: string,
    patch: {
      scheduleEnabled?: boolean;
      cronExpression?: string;
      scheduledAt?: string;
      scheduleType?: string;
    }
  ) =>
    request<Task>(`/api/tasks/${id}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  approveTask: (id: string) =>
    request<Task>(`/api/tasks/${id}/approve`, { method: 'POST' }),

  reviseTask: (id: string, feedback: string) =>
    request<Task>(`/api/tasks/${id}/revise`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    }),

  deleteTask: (id: string) =>
    request<{ ok: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  launchPlaybook: (id: string, goal: string) =>
    request<{ ok: boolean; tasks: Task[] }>(`/api/playbooks/${id}/launch`, {
      method: 'POST',
      body: JSON.stringify({ goal }),
    }),

  sendDirective: (goal: string) =>
    request<{ ok: boolean; tasks: Task[] }>('/api/directives', {
      method: 'POST',
      body: JSON.stringify({ goal }),
    }),

  postMessage: (content: string) =>
    request('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  addAgent: (payload: {
    name: string;
    role: string;
    department: string;
    desk: string;
    accent: string;
    specialty: string;
    systemPrompt: string;
    skills: string[];
  }) =>
    request<Agent>('/api/agents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAgent: (id: string) =>
    request<{ ok: boolean }>(`/api/agents/${id}`, { method: 'DELETE' }),

  addKnowledgeDoc: (payload: { title: string; category: string; content: string }) =>
    request<KnowledgeDoc>('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteKnowledgeDoc: (id: string) =>
    request<{ ok: boolean }>(`/api/knowledge/${id}`, { method: 'DELETE' }),

  updateSettings: (patch: Partial<PublicSettings> & { geminiApiKey?: string }) =>
    request<PublicSettings>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  testGemini: (geminiApiKey: string, geminiModel: string) =>
    request<{ ok: boolean; message: string }>('/api/settings/test-gemini', {
      method: 'POST',
      body: JSON.stringify({ geminiApiKey, geminiModel }),
    }),

  resetDemo: () =>
    request<OfficeSnapshot>('/api/reset', { method: 'POST' }),

  createProject: (payload: {
    name: string;
    goal: string;
    template: 'webapp' | 'fullstack';
    requiresApproval: boolean;
  }) =>
    request<import('./types').BuiltProject>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  readProjectFile: (projectId: string, filePath: string) =>
    request<{ path: string; content: string; size: number; updatedAt: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(filePath)}`
    ),

  saveProjectFile: (projectId: string, filePath: string, content: string) =>
    request<{ path: string; size: number; updatedAt: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/file`,
      {
        method: 'PUT',
        body: JSON.stringify({ path: filePath, content }),
      }
    ),

  verifyProject: (projectId: string) =>
    request<{ project: import('./types').BuiltProject; verification: import('./types').VerificationReport }>(
      `/api/projects/${encodeURIComponent(projectId)}/verify`,
      { method: 'POST' }
    ),

  approveProject: (projectId: string) =>
    request<import('./types').BuiltProject>(
      `/api/projects/${encodeURIComponent(projectId)}/approve`,
      { method: 'POST' }
    ),

  deleteProject: (projectId: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    }),
};
