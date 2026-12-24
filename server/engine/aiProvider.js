/**
 * Pluggable AI execution provider for Autonomous AI Team.
 * Supports:
 *   1. Built-in Free Study / Simulation Mode ($0 cost, zero API key required)
 *   2. Live Google Gemini API Mode (optional BYOK via Settings or GEMINI_API_KEY)
 */

const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';

export function extractInteractionText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  const textParts = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type !== 'model_output') {
      if (textParts.length > 0) break;
      continue;
    }
    const parts = Array.isArray(step.content) ? step.content : [];
    for (const item of parts) {
      if (item?.type === 'text' && typeof item.text === 'string') {
        textParts.unshift(item.text);
      }
    }
  }
  if (textParts.length > 0) return textParts.join('\n').trim();

  // Fallback for legacy outputs shape if ever returned
  const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
  const legacyText = outputs
    .map((o) => (typeof o?.text === 'string' ? o.text : ''))
    .filter(Boolean)
    .join('\n')
    .trim();
  return legacyText;
}

export async function callGeminiInteraction({
  apiKey,
  model = 'gemini-helium',
  systemInstruction,
  input,
  temperature = 0.4,
  maxOutputTokens = 2048,
  jsonSchema = null,
  timeoutMs = 45_000,
}) {
  const cleanModel = String(model || 'gemini-helium').trim();
  const payload = {
    model: cleanModel,
    input,
    store: false,
    generation_config: {
      temperature,
      max_output_tokens: maxOutputTokens,
    },
  };
  if (systemInstruction) {
    payload.system_instruction = systemInstruction;
  }
  if (jsonSchema) {
    payload.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: jsonSchema,
    };
  }

  const res = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey.trim(),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    let message = errText;
    try {
      const parsed = JSON.parse(errText);
      message = parsed?.error?.message || errText;
    } catch {
      // Keep raw error text
    }
    throw new Error(`HTTP ${res.status}: ${String(message).slice(0, 200)}`);
  }

  const data = await res.json();
  const text = extractInteractionText(data);
  if (!text) {
    throw new Error('Empty response returned by Gemini API');
  }
  const usageTokens =
    data?.usage?.total_tokens ||
    (data?.usage?.total_input_tokens || 0) + (data?.usage?.total_output_tokens || 0) ||
    Math.max(400, Math.round(text.length / 4));

  return { text, usageTokens, raw: data };
}

export async function generateDeliverable({
  agent,
  task,
  knowledgeDocs,
  upstreamTask,
  settings,
}) {
  if (settings.providerMode === 'gemini' && settings.geminiApiKey) {
    try {
      return await runGeminiGeneration({
        agent,
        task,
        knowledgeDocs,
        upstreamTask,
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel || 'gemini-helium',
      });
    } catch (err) {
      return {
        ...buildSimulatedDeliverable({ agent, task, knowledgeDocs, upstreamTask }),
        providerUsed: 'simulation-fallback',
        providerNotice: `Gemini API call failed (${err.message}); generated study-mode deliverable instead.`,
      };
    }
  }

  return {
    ...buildSimulatedDeliverable({ agent, task, knowledgeDocs, upstreamTask }),
    providerUsed: 'simulation',
  };
}

async function runGeminiGeneration({ agent, task, knowledgeDocs, upstreamTask, apiKey, model }) {
  const kbContext = (knowledgeDocs || [])
    .slice(0, 4)
    .map((d) => `### ${d.title} (${d.category})\n${d.content}`)
    .join('\n\n');

  const upstreamContext = upstreamTask?.artifact
    ? `\n\n## Upstream Handoff Deliverable (${upstreamTask.title})\n${upstreamTask.artifact.content}`
    : '';

  const revisionContext = task.revisionNotes
    ? `\n\n## CEO Revision Feedback to Address\n${task.revisionNotes}`
    : '';

  const prompt = `## Engineering Knowledge Base
${kbContext || 'Standard clean-code and security practices apply.'}${upstreamContext}${revisionContext}

## Assigned Task
Title: ${task.title}
Priority: ${task.priority}
Description: ${task.description || 'Execute this engineering task cleanly.'}

Respond in clean Markdown with:
1. A clear heading and 1-sentence executive summary
2. Concrete technical deliverable (architecture spec, clean code snippet/diff, review findings, or test plan appropriate to your role)
3. Verification checklist & handoff notes for teammates.`;

  const { text, usageTokens } = await callGeminiInteraction({
    apiKey,
    model,
    systemInstruction: `You are ${agent.name}, working as ${agent.role} (${agent.department}) in a software development team. ${agent.systemPrompt}`,
    input: prompt,
    temperature: 0.4,
    maxOutputTokens: 2048,
    timeoutMs: 35_000,
  });

  const firstParagraph = text
    .split('\n')
    .find((line) => line.trim() && !line.trim().startsWith('#'))
    ?.trim()
    .slice(0, 160);

  return {
    title: `${agent.role} Output: ${task.title}`,
    format: 'markdown',
    summary: firstParagraph || `Completed "${task.title}" via ${model}.`,
    content: text,
    estimatedTokens: usageTokens,
    providerUsed: `gemini:${model}`,
  };
}

function slugify(text) {
  return String(text || 'feature')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'module';
}

function buildSimulatedDeliverable({ agent, task, knowledgeDocs, upstreamTask }) {
  const slug = slugify(task.title);
  const kbTitles = (knowledgeDocs || []).map((d) => d.title).slice(0, 3);
  const revisionBlock = task.revisionNotes
    ? `\n> **Addressed CEO Revision Notes:** ${task.revisionNotes}\n`
    : '';
  const upstreamBlock = upstreamTask
    ? `\n- **Built on Upstream Handoff:** ${upstreamTask.title}`
    : '';

  const role = (agent.role || '').toLowerCase();
  let content = '';
  let summary = '';

  if (role.includes('architect')) {
    summary = `Designed system architecture, TypeScript contracts, and failure boundaries for ${task.title}.`;
    content = `# Architecture Design Record: ${task.title}
${revisionBlock}
## Overview
Scoped resilient architecture aligned with team SOPs (${kbTitles.join(', ') || 'Core Standards'}).${upstreamBlock}

## Component Boundaries
1. **API Layer (\`/api/${slug}\`):** Validates input payloads and enforces idempotency keys.
2. **Execution Worker:** Runs asynchronously with bounded concurrency and structured telemetry.
3. **Persistence Layer:** Atomic state transitions with audit trail timestamps.

## Interface Contract
\`\`\`ts
export interface ${slug.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase())}Request {
  requestId: string;
  actor: string;
  payload: Record<string, unknown>;
  scheduledAt?: string;
}

export interface ExecutionResult {
  status: 'accepted' | 'completed' | 'needs_review';
  durationMs: number;
  artifacts: string[];
}
\`\`\`

## Risks & Mitigations
- **Duplicate Triggers:** Deduplicate scheduled runs using \`taskId + runWindow\`.
- **Cascading Failures:** Isolate worker exceptions and surface structured alerts to Engineering Manager.`;
  } else if (role.includes('backend')) {
    summary = `Implemented Node.js service handler, input guards, and unit-tested worker logic for ${task.title}.`;
    content = `# Backend Implementation: ${task.title}
${revisionBlock}
## Summary of Changes
- Added \`server/services/${slug}.js\` with strict input validation and AbortSignal timeout guards.${upstreamBlock}
- Integrated event emission so the Virtual Office live dashboard updates in real time.

## Implementation Diff
\`\`\`js
export async function execute${slug.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase())}(input, { signal } = {}) {
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid task payload: expected JSON object');
  }

  const startedAt = Date.now();
  const result = {
    id: \`run-\${startedAt.toString(36)}\`,
    processedAt: new Date().toISOString(),
    status: 'verified',
    metrics: { elapsedMs: Date.now() - startedAt },
  };

  if (signal?.aborted) throw new Error('Execution cancelled');
  return result;
}
\`\`\`

## Verification Checklist
- [x] Input validation rejects malformed payloads with HTTP 400
- [x] No blocking synchronous I/O inside request loop
- [x] Ready for Code Review & QA verification`;
  } else if (role.includes('frontend')) {
    summary = `Built accessible React UI module, responsive CSS layout, and keyboard interactions for ${task.title}.`;
    content = `# Frontend Delivery: ${task.title}
${revisionBlock}
## UX & Accessibility Decisions
- Built with semantic HTML landmarks, native \`<dialog>\` focus handling, and \`light-dark()\` theme tokens.${upstreamBlock}
- Deferred validation feedback via \`:user-invalid\` so forms never flash premature errors.

## Component Blueprint
\`\`\`tsx
export function ${slug.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase())}Panel({ items, onAction }: Props) {
  return (
    <section aria-labelledby="${slug}-heading" className="panel-card">
      <header className="panel-header">
        <h2 id="${slug}-heading">${task.title}</h2>
        <span className="status-chip">{items.length} active</span>
      </header>
      <div className="panel-body">
        {items.map((item) => (
          <article key={item.id} className="panel-row">
            <strong>{item.title}</strong>
            <button type="button" onClick={() => onAction(item.id)}>Inspect</button>
          </article>
        ))}
      </div>
    </section>
  );
}
\`\`\`

## Browser & A11y Checks
- [x] Full keyboard navigation (Tab / Enter / Escape)
- [x] Contrast ratio >= 4.5:1 in both Light and Dark schemes
- [x] Responsive layout down to 375px viewport width`;
  } else if (role.includes('review')) {
    summary = `Completed security, concurrency, and maintainability audit for ${task.title} with actionable findings.`;
    content = `# Code & Security Review: ${task.title}
${revisionBlock}
## Audit Scope
Reviewed implementation against **${kbTitles.join(', ') || 'OWASP & Engineering Standards'}**.${upstreamBlock}

## Findings
| Severity | Area | Finding | Status |
| :--- | :--- | :--- | :--- |
| Low | Validation | Trim and bound string lengths on user-submitted descriptions | Recommended |
| Low | Concurrency | Ensure idempotent state transition when task is double-clicked | Verified Safe |
| Info | Observability | Structured stage logs emitted cleanly over SSE | Approved |

## Verdict
**Approved with minor polish notes.** No injection, secret exposure, or race-condition blockers detected.`;
  } else if (role.includes('qa') || role.includes('devops')) {
    summary = `Authored automated test matrix, edge-case coverage, and release readiness sign-off for ${task.title}.`;
    content = `# QA & Release Verification: ${task.title}
${revisionBlock}
## Automated Test Matrix
| Case | Scenario | Expected Result | Outcome |
| :--- | :--- | :--- | :--- |
| TC-01 | Happy path execution | Artifact persisted & SSE event emitted | PASS |
| TC-02 | Parallel load (4 concurrent tasks) | Isolated context, zero state bleed | PASS |
| TC-03 | Invalid payload / missing fields | Clean HTTP 400 with field error | PASS |
| TC-04 | Scheduled cron trigger | Fires on schedule & updates \`nextRunAt\` | PASS |

## Release Checklist
- [x] TypeScript compilation clean (\`tsc --noEmit\`)
- [x] Backend syntax & health endpoint verified (\`/api/health\`)
- [x] Rollback path documented in runbook`;
  } else {
    summary = `Coordinated sprint breakdown, task priorities, and owner assignments for ${task.title}.`;
    content = `# Engineering Manager Plan: ${task.title}
${revisionBlock}
## Delivery Plan
1. **Scope Alignment:** Confirm interfaces and dependencies with System Architect.${upstreamBlock}
2. **Parallel Execution:** Dispatch Backend and Frontend tracks concurrently to cut cycle time in half.
3. **Quality Gate:** Route final PR through Code Reviewer and CEO Approval Desk before release.

## Next Actions
- Track active worker utilization on the Office Floor
- Unblock any tasks waiting on human review`;
  }

  return {
    title: `${agent.role} Deliverable: ${task.title}`,
    format: 'markdown',
    summary,
    content,
    estimatedTokens: 950 + Math.floor(Math.random() * 1100),
  };
}

export async function testGeminiConnection(apiKey, model = 'gemini-helium') {
  if (!apiKey || !apiKey.trim()) {
    return { ok: false, message: 'No API key provided.' };
  }
  const cleanModel = String(model || 'gemini-helium').trim();
  try {
    await callGeminiInteraction({
      apiKey,
      model: cleanModel,
      input: 'Reply with OK in one word.',
      temperature: 0,
      maxOutputTokens: 16,
      timeoutMs: 15_000,
    });
    return { ok: true, message: `Connected successfully to ${cleanModel}!` };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}
