export function createSeedData() {
  const now = new Date();
  const minutesAgo = (m) => new Date(now.getTime() - m * 60_000).toISOString();
  const minutesFromNow = (m) => new Date(now.getTime() + m * 60_000).toISOString();

  const agents = [
    {
      id: 'agent-manager',
      name: 'Maya Chen',
      initials: 'MC',
      role: 'Engineering Manager',
      department: 'Leadership',
      desk: 'Suite A1',
      accent: 'teal',
      specialty: 'Sprint Decomposition & Auto-Routing',
      systemPrompt:
        'You are an experienced Engineering Manager. Break high-level software goals into well-scoped engineering subtasks, assign the right specialists, flag dependencies, and ensure clear acceptance criteria.',
      skills: ['Sprint Planning', 'Task Decomposition', 'Risk Triage', 'Release Sign-off'],
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Ready to decompose directives & coordinate team handoffs',
      tasksCompleted: 14,
      avgDurationSec: 18,
    },
    {
      id: 'agent-architect',
      name: 'Arjun Patel',
      initials: 'AP',
      role: 'System Architect',
      department: 'Architecture',
      desk: 'Studio B1',
      accent: 'slate',
      specialty: 'APIs, Data Models & ADRs',
      systemPrompt:
        'You are a Principal System Architect. Produce concise Architecture Decision Records (ADRs), REST/WebSocket schemas, data models, and scalability trade-offs.',
      skills: ['System Design', 'API Contracts', 'Database Modeling', 'ADRs'],
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Monitoring system design requests',
      tasksCompleted: 11,
      avgDurationSec: 22,
    },
    {
      id: 'agent-backend',
      name: 'Marcus Cole',
      initials: 'MK',
      role: 'Backend Engineer',
      department: 'Engineering',
      desk: 'Bay C1',
      accent: 'emerald',
      specialty: 'Node.js, Queues, Schedulers & APIs',
      systemPrompt:
        'You are a Senior Backend Engineer. Write clean, resilient Node.js/TypeScript server logic, job queues, schedulers, validation middleware, and clear code diffs.',
      skills: ['Node.js / Express', 'Job Queues', 'Cron Schedulers', 'Error Handling'],
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Available for API & service implementation',
      tasksCompleted: 19,
      avgDurationSec: 24,
    },
    {
      id: 'agent-frontend',
      name: 'Elena Vance',
      initials: 'EV',
      role: 'Frontend Engineer',
      department: 'Engineering',
      desk: 'Bay C2',
      accent: 'sky',
      specialty: 'React, Accessible UI & Design Systems',
      systemPrompt:
        'You are a Staff Frontend Engineer. Craft accessible semantic HTML, responsive CSS, React components, keyboard navigation, and crisp state management.',
      skills: ['React / TypeScript', 'Accessible HTML', 'CSS Architecture', 'Real-time UI'],
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Available for UI components & interactions',
      tasksCompleted: 17,
      avgDurationSec: 21,
    },
    {
      id: 'agent-reviewer',
      name: 'Sora Takahashi',
      initials: 'ST',
      role: 'Code Reviewer',
      department: 'Quality & Security',
      desk: 'Lab D1',
      accent: 'amber',
      specialty: 'Security Audits, Perf & PR Reviews',
      systemPrompt:
        'You are a Security-Focused Staff Code Reviewer. Audit diffs for injection flaws, race conditions, missing validation, edge cases, and maintainability.',
      skills: ['Security Audits', 'Diff Review', 'Concurrency Safety', 'Performance'],
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Standing by for PR & security reviews',
      tasksCompleted: 23,
      avgDurationSec: 16,
    },
    {
      id: 'agent-qa',
      name: 'Devon Brooks',
      initials: 'DB',
      role: 'QA & DevOps Engineer',
      department: 'Quality & Security',
      desk: 'Lab D2',
      accent: 'rose',
      specialty: 'Test Suites, CI/CD & Release Runbooks',
      systemPrompt:
        'You are a QA & DevOps Automation Engineer. Write thorough integration test plans, edge-case matrices, GitHub Actions CI workflows, and zero-downtime deployment checklists.',
      skills: ['Integration Tests', 'CI/CD Pipelines', 'Regression Checks', 'Release Ops'],
      status: 'idle',
      currentTaskId: null,
      currentAction: 'Ready to verify builds & run test suites',
      tasksCompleted: 15,
      avgDurationSec: 19,
    },
  ];

  const tasks = [
    {
      id: 'task-seed-1',
      title: 'Design Authentication & Rate-Limiting Architecture (ADR-004)',
      description:
        'Draft the API contract, token lifecycle, and sliding-window rate limiter spec for the public developer gateway.',
      assigneeId: 'agent-architect',
      priority: 'high',
      status: 'completed',
      requiresApproval: false,
      scheduleType: 'now',
      scheduleLabel: 'Immediate',
      cronExpression: null,
      scheduledAt: null,
      nextRunAt: null,
      scheduleEnabled: false,
      dependsOnTaskId: null,
      progress: 100,
      createdAt: minutesAgo(48),
      startedAt: minutesAgo(47),
      completedAt: minutesAgo(44),
      revisionNotes: '',
      runCount: 1,
      estimatedTokens: 1840,
      logs: [
        { time: minutesAgo(47), stage: 'context', message: 'Loaded 3 Engineering Knowledge Base SOPs.' },
        { time: minutesAgo(46), stage: 'design', message: 'Modeled sliding-window limiter with per-key burst budgets.' },
        { time: minutesAgo(45), stage: 'artifact', message: 'Generated ADR-004 specification and OpenAPI snippet.' },
        { time: minutesAgo(44), stage: 'complete', message: 'Task completed and handed off to Engineering.' },
      ],
      artifact: {
        title: 'ADR-004: Gateway Auth & Sliding-Window Rate Limiter',
        format: 'markdown',
        summary: 'Defines scoped API key rotation, 100 req/min sliding window, and standard 429 Retry-After headers.',
        content: `# ADR-004: Gateway Auth & Rate Limiting

## Context
Public API routes require predictable abuse protection without penalizing legitimate burst traffic from CI runners.

## Architecture Decision
1. **Token Format:** Prefix keys with \`aat_live_\` and store only SHA-256 hashes server-side.
2. **Rate Limiter:** Sliding window counter (60s window, burst allowance 25 req/5s) keyed by \`keyId + routeGroup\`.
3. **Response Headers:** Emit \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\`, and \`Retry-After\`.

## Endpoint Contract
\`\`\`ts
export interface RateLimitPolicy {
  routeGroup: 'read' | 'write' | 'execute';
  requestsPerMinute: number;
  burstCapacity: number;
}
\`\`\`

## Handoff Notes
- **Backend (Marcus):** Implement middleware in \`server/middleware/rateLimit.js\`.
- **QA (Devon):** Add burst boundary test cases (59s vs 61s rollover).`,
      },
    },
    {
      id: 'task-seed-2',
      title: 'Implement Parallel Webhook Dispatcher with Exponential Backoff',
      description:
        'Build an isolated webhook delivery queue with max 3 retries, jittered exponential backoff, and dead-letter logging.',
      assigneeId: 'agent-backend',
      priority: 'high',
      status: 'waiting_approval',
      requiresApproval: true,
      scheduleType: 'now',
      scheduleLabel: 'Immediate',
      cronExpression: null,
      scheduledAt: null,
      nextRunAt: null,
      scheduleEnabled: false,
      dependsOnTaskId: 'task-seed-1',
      progress: 90,
      createdAt: minutesAgo(26),
      startedAt: minutesAgo(25),
      completedAt: null,
      revisionNotes: '',
      runCount: 1,
      estimatedTokens: 2420,
      logs: [
        { time: minutesAgo(25), stage: 'context', message: 'Inherited upstream deliverable from ADR-004.' },
        { time: minutesAgo(24), stage: 'coding', message: 'Implemented bounded concurrency worker & HMAC signature header.' },
        { time: minutesAgo(23), stage: 'testing', message: 'Verified 3-retry exponential backoff (1s, 4s, 16s + jitter).' },
        { time: minutesAgo(22), stage: 'approval', message: 'Paused at CEO Approval Desk before merging to main.' },
      ],
      artifact: {
        title: 'PR #42: Parallel Webhook Dispatcher + Backoff Queue',
        format: 'markdown',
        summary: 'Ready for CEO sign-off: adds HMAC-SHA256 signing, bounded concurrency (4 workers), and dead-letter capture.',
        content: `# PR #42: Parallel Webhook Dispatcher

## Changes Summary
- Added \`WebhookDispatcher\` with configurable \`maxConcurrency\` (default \`4\`)
- Added HMAC-SHA256 \`X-Team-Signature\` header using timing-safe comparison
- Implemented exponential backoff (\`baseDelayMs * 2^attempt + jitter\`) with dead-letter sink

## Core Implementation
\`\`\`js
export async function deliverWithRetry(job, maxAttempts = 3) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(job.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Team-Signature': signPayload(job.payload, job.secret),
      },
      body: JSON.stringify(job.payload),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { delivered: true, attempts: attempt };
    if (attempt < maxAttempts) {
      const jitter = Math.floor(Math.random() * 250);
      await sleep(1000 * Math.pow(4, attempt - 1) + jitter);
    }
  }
  return { delivered: false, deadLettered: true };
}
\`\`\`

## Verification Checklist
- [x] Unit test for 503 transient failure -> succeeds on attempt 2
- [x] Timeout guard (8s AbortSignal) prevents worker starvation
- [ ] Awaiting CEO Approval to merge & trigger QA Regression Suite`,
      },
    },
    {
      id: 'task-seed-3',
      title: 'Scheduled Dependency & Security Vulnerability Sweep',
      description:
        'Audit package lockfile, inspect API input sanitization, and summarize outdated packages with severity ratings.',
      assigneeId: 'agent-reviewer',
      priority: 'medium',
      status: 'scheduled',
      requiresApproval: false,
      scheduleType: 'recurring',
      scheduleLabel: 'Every 15 minutes',
      cronExpression: '*/15 * * * *',
      scheduledAt: null,
      nextRunAt: minutesFromNow(12),
      scheduleEnabled: true,
      dependsOnTaskId: null,
      progress: 0,
      createdAt: minutesAgo(60),
      startedAt: null,
      completedAt: null,
      revisionNotes: '',
      runCount: 2,
      estimatedTokens: 1310,
      logs: [
        { time: minutesAgo(15), stage: 'schedule', message: 'Completed previous scheduled sweep — 0 critical CVEs found.' },
      ],
      artifact: {
        title: 'Security Sweep Report (Last Run)',
        format: 'markdown',
        summary: 'Zero critical or high advisories; recommended stricter CSP headers for production deployments.',
        content: `# Automated Security Sweep Summary

- **Critical / High CVEs:** 0
- **Input Validation Check:** All POST/PATCH routes validate required fields & types
- **Recommendation:** Add explicit \`Content-Security-Policy\` header before public deployment.`,
      },
    },
    {
      id: 'task-seed-4',
      title: 'Build Accessible Sprint Metrics Drawer & Keyboard Shortcuts',
      description:
        'Create a keyboard-navigable sprint velocity panel with native dialog support and responsive dark/light tokens.',
      assigneeId: 'agent-frontend',
      priority: 'medium',
      status: 'queued',
      requiresApproval: false,
      scheduleType: 'now',
      scheduleLabel: 'Manual Queue',
      cronExpression: null,
      scheduledAt: null,
      nextRunAt: null,
      scheduleEnabled: false,
      dependsOnTaskId: null,
      progress: 0,
      createdAt: minutesAgo(10),
      startedAt: null,
      completedAt: null,
      revisionNotes: '',
      runCount: 0,
      estimatedTokens: 0,
      logs: [],
      artifact: null,
    },
    {
      id: 'task-seed-5',
      title: 'Write End-to-End Regression Suite for Webhook Pipeline',
      description:
        'Automatically triggered once PR #42 is approved: verify retries, signature validation, and dead-letter recovery.',
      assigneeId: 'agent-qa',
      priority: 'high',
      status: 'queued',
      requiresApproval: false,
      scheduleType: 'now',
      scheduleLabel: 'Auto-runs after PR #42 approval',
      cronExpression: null,
      scheduledAt: null,
      nextRunAt: null,
      scheduleEnabled: false,
      dependsOnTaskId: 'task-seed-2',
      progress: 0,
      createdAt: minutesAgo(9),
      startedAt: null,
      completedAt: null,
      revisionNotes: '',
      runCount: 0,
      estimatedTokens: 0,
      logs: [],
      artifact: null,
    },
  ];

  const messages = [
    {
      id: 'msg-1',
      senderId: 'agent-manager',
      senderName: 'Maya Chen',
      senderRole: 'Engineering Manager',
      type: 'announcement',
      content:
        'Virtual Engineering Office is online. Assign tasks individually, schedule recurring audits, or drop a high-level goal here and I will decompose it into parallel sprint tasks.',
      taskId: null,
      createdAt: minutesAgo(50),
    },
    {
      id: 'msg-2',
      senderId: 'agent-architect',
      senderName: 'Arjun Patel',
      senderRole: 'System Architect',
      type: 'handoff',
      content:
        'Completed ADR-004 (Gateway Auth & Rate Limiting). Handing off API contracts to Marcus Cole for implementation.',
      taskId: 'task-seed-1',
      createdAt: minutesAgo(44),
    },
    {
      id: 'msg-3',
      senderId: 'agent-backend',
      senderName: 'Marcus Cole',
      senderRole: 'Backend Engineer',
      type: 'approval_request',
      content:
        'PR #42 (Parallel Webhook Dispatcher) is ready for CEO review at the Approval Desk. Approving will automatically kick off Devon Brooks on the E2E Regression Suite.',
      taskId: 'task-seed-2',
      createdAt: minutesAgo(22),
    },
  ];

  const knowledgeDocs = [
    {
      id: 'kb-1',
      title: 'Engineering Code Style & Architecture Standards',
      category: 'Architecture',
      updatedAt: minutesAgo(120),
      content:
        'Use ESM modules, strict TypeScript on the client, explicit error handling with actionable messages, and avoid blocking the Node.js event loop. Every new service must define clear input/output types and bounded concurrency.',
    },
    {
      id: 'kb-2',
      title: 'Security & Code Review Checklist',
      category: 'Security',
      updatedAt: minutesAgo(95),
      content:
        'Validate all user inputs on the server, never log secrets or API keys, use AbortSignal timeouts on external HTTP calls, and require CEO Approval before merging auth or billing changes.',
    },
    {
      id: 'kb-3',
      title: 'Frontend Accessibility & UI Guidelines',
      category: 'Frontend',
      updatedAt: minutesAgo(80),
      content:
        'Prefer native HTML elements (<dialog>, <button>, semantic landmarks), support light and dark color schemes automatically, and show form validation errors only after user interaction (:user-invalid).',
    },
  ];

  const playbooks = [
    {
      id: 'pb-feature-sprint',
      name: 'Full-Stack Feature Sprint',
      category: 'Delivery',
      description:
        'Architect drafts the spec, then Backend and Frontend build in parallel, followed automatically by Code Review & QA verification.',
      estimatedDuration: '~45s in Study Mode',
      steps: [
        {
          key: 'spec',
          titleTemplate: 'Architecture & API Spec: {{goal}}',
          descriptionTemplate: 'Define system architecture, REST contract, and edge cases for: {{goal}}.',
          assigneeId: 'agent-architect',
          priority: 'high',
          requiresApproval: false,
          dependsOnKey: null,
        },
        {
          key: 'backend',
          titleTemplate: 'Backend Implementation: {{goal}}',
          descriptionTemplate: 'Implement server endpoints, persistence logic, and validation for: {{goal}}.',
          assigneeId: 'agent-backend',
          priority: 'high',
          requiresApproval: false,
          dependsOnKey: 'spec',
        },
        {
          key: 'frontend',
          titleTemplate: 'Frontend UI & State: {{goal}}',
          descriptionTemplate: 'Build accessible responsive interface and live state bindings for: {{goal}}.',
          assigneeId: 'agent-frontend',
          priority: 'high',
          requiresApproval: false,
          dependsOnKey: 'spec',
        },
        {
          key: 'review',
          titleTemplate: 'Security & Code Review: {{goal}}',
          descriptionTemplate: 'Audit backend & frontend deliverables for bugs, security risks, and maintainability.',
          assigneeId: 'agent-reviewer',
          priority: 'high',
          requiresApproval: true,
          dependsOnKey: 'backend',
        },
        {
          key: 'qa',
          titleTemplate: 'QA Test Plan & Release Check: {{goal}}',
          descriptionTemplate: 'Create automated test matrix, CI verification steps, and release sign-off for: {{goal}}.',
          assigneeId: 'agent-qa',
          priority: 'medium',
          requiresApproval: false,
          dependsOnKey: 'review',
        },
      ],
    },
    {
      id: 'pb-bug-hotfix',
      name: 'Bug Triage & Hotfix Pipeline',
      category: 'Incident',
      description:
        'Rapid parallel root-cause diagnosis & patch prep, security verification, and regression test checklist.',
      estimatedDuration: '~25s in Study Mode',
      steps: [
        {
          key: 'patch',
          titleTemplate: 'Root Cause & Hotfix Patch: {{goal}}',
          descriptionTemplate: 'Diagnose root cause, craft minimal safe patch, and add defensive guards for: {{goal}}.',
          assigneeId: 'agent-backend',
          priority: 'high',
          requiresApproval: false,
          dependsOnKey: null,
        },
        {
          key: 'audit',
          titleTemplate: 'Hotfix Diff Audit: {{goal}}',
          descriptionTemplate: 'Review hotfix patch for side effects, race conditions, and rollback safety.',
          assigneeId: 'agent-reviewer',
          priority: 'high',
          requiresApproval: true,
          dependsOnKey: 'patch',
        },
        {
          key: 'regression',
          titleTemplate: 'Regression Verification: {{goal}}',
          descriptionTemplate: 'Write regression test case preventing recurrence of: {{goal}}.',
          assigneeId: 'agent-qa',
          priority: 'high',
          requiresApproval: false,
          dependsOnKey: 'audit',
        },
      ],
    },
    {
      id: 'pb-parallel-audit',
      name: '3-Way Parallel Codebase Health Check',
      category: 'Audit',
      description:
        'Fires Architecture, Security Review, and QA Performance checks all at the exact same time in parallel.',
      estimatedDuration: '~15s in Study Mode',
      steps: [
        {
          key: 'arch-audit',
          titleTemplate: 'Architecture Scalability Check: {{goal}}',
          descriptionTemplate: 'Evaluate modularity, bottlenecks, and coupling for: {{goal}}.',
          assigneeId: 'agent-architect',
          priority: 'medium',
          requiresApproval: false,
          dependsOnKey: null,
        },
        {
          key: 'sec-audit',
          titleTemplate: 'Security & OWASP Audit: {{goal}}',
          descriptionTemplate: 'Audit authentication, validation, and data hygiene for: {{goal}}.',
          assigneeId: 'agent-reviewer',
          priority: 'high',
          requiresApproval: false,
          dependsOnKey: null,
        },
        {
          key: 'qa-audit',
          titleTemplate: 'Test Coverage & CI Audit: {{goal}}',
          descriptionTemplate: 'Identify untested critical paths and CI speedups for: {{goal}}.',
          assigneeId: 'agent-qa',
          priority: 'medium',
          requiresApproval: false,
          dependsOnKey: null,
        },
      ],
    },
  ];

  return {
    officeName: 'Autonomous Dev Studio',
    agents,
    tasks,
    messages,
    knowledgeDocs,
    playbooks,
  };
}
