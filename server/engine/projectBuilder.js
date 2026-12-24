import {
  ensureProjectDir,
  listWorkspaceFiles,
  readWorkspaceFile,
  runWorkspaceVerification,
  sanitizeSlug,
  writeWorkspaceFile,
} from './workspaceManager.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function detectDomain(name, prompt) {
  const text = `${name} ${prompt}`.toLowerCase();
  if (/expense|budget|finance|money|spending|invoice|wallet|income/.test(text)) {
    return {
      kind: 'finance',
      itemLabel: 'Transaction',
      pluralLabel: 'Transactions',
      amountLabel: 'Amount ($)',
      hasAmount: true,
      categories: ['Engineering Tools', 'Cloud & Hosting', 'Learning', 'Operations', 'Personal'],
      seedItems: [
        { title: 'Cloud Hosting Credits', category: 'Cloud & Hosting', status: 'paid', amount: 45, notes: 'Monthly staging environment' },
        { title: 'Domain Renewal (.dev)', category: 'Engineering Tools', status: 'paid', amount: 18, notes: 'Annual domain registration' },
        { title: 'Systems Design Book', category: 'Learning', status: 'planned', amount: 39, notes: 'Study reference material' },
      ],
    };
  }
  if (/study|course|flashcard|exam|quiz|learn|note|student|homework/.test(text)) {
    return {
      kind: 'study',
      itemLabel: 'Study Topic',
      pluralLabel: 'Study Topics',
      amountLabel: 'Minutes',
      hasAmount: true,
      categories: ['Algorithms', 'System Design', 'Frontend', 'Backend', 'Databases'],
      seedItems: [
        { title: 'Event Loop & Async Queues', category: 'Backend', status: 'completed', amount: 45, notes: 'Practiced microtask vs macrotask order' },
        { title: 'REST vs SSE Real-Time Streams', category: 'System Design', status: 'in_progress', amount: 60, notes: 'Built live streaming prototype' },
        { title: 'Accessible Dialogs & Focus', category: 'Frontend', status: 'planned', amount: 30, notes: 'Native HTML dialog + light-dark CSS' },
      ],
    };
  }
  if (/shop|store|product|inventory|order|ecommerce|catalog/.test(text)) {
    return {
      kind: 'inventory',
      itemLabel: 'Product',
      pluralLabel: 'Products',
      amountLabel: 'Price ($)',
      hasAmount: true,
      categories: ['Hardware', 'Software', 'Accessories', 'Services'],
      seedItems: [
        { title: 'Mechanical Keyboard Kit', category: 'Hardware', status: 'active', amount: 129, notes: 'In stock — 14 units ready' },
        { title: 'Developer Pro License', category: 'Software', status: 'active', amount: 49, notes: 'Digital instant delivery' },
        { title: 'USB-C Dock Station', category: 'Accessories', status: 'planned', amount: 79, notes: 'Restocking next week' },
      ],
    };
  }
  return {
    kind: 'workspace',
    itemLabel: 'Item',
    pluralLabel: 'Items',
    amountLabel: 'Effort (hrs)',
    hasAmount: true,
    categories: ['Feature', 'Backend', 'Frontend', 'Quality', 'Launch'],
    seedItems: [
      { title: 'Core Architecture & Data Store', category: 'Backend', status: 'completed', amount: 4, notes: 'Modular ES module store with validation' },
      { title: 'Responsive Interactive Interface', category: 'Frontend', status: 'in_progress', amount: 6, notes: 'Supports search, filters, and CSV export' },
      { title: 'End-to-End Verification Suite', category: 'Quality', status: 'planned', amount: 2, notes: 'Automated smoke tests before release' },
    ],
  };
}

async function callGeminiStructured({ apiKey, model, systemPrompt, userPrompt }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const raw =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';

  if (!raw) throw new Error('Gemini returned empty JSON output');
  return JSON.parse(raw);
}

function buildStarterArchitectureFiles(project, domain) {
  const manifest = {
    projectId: project.id,
    name: project.name,
    template: project.template,
    domain: domain.kind,
    goal: project.goal,
    files: [
      'ARCHITECTURE.md',
      'manifest.json',
      'package.json',
      'store.js',
      ...(project.template === 'fullstack' ? ['server.js'] : []),
      'index.html',
      'styles.css',
      'app.js',
      'tests/smoke.test.mjs',
      'README.md',
    ],
  };

  const archMd = `# ${project.name} — Architecture Specification

## Product Goal
${project.goal}

## Stack & Structure
- **Template:** ${project.template === 'fullstack' ? 'Full-Stack Node.js (zero-dependency HTTP server) + Interactive Web App' : 'Production Interactive Web App (Vanilla HTML/CSS/ESM JavaScript)'}
- **State Module (\`store.js\`):** Pure ES module managing validation, filtering, summary metrics, CSV export, and \`localStorage\` persistence.
- **UI Layer (\`index.html\`, \`styles.css\`, \`app.js\`):** Accessible semantic layout supporting light & dark schemes, instant search, category filtering, create/toggle/delete actions, and CSV export.
- **Verification (\`tests/smoke.test.mjs\`):** Automated Node.js test suite verifying data validation, CRUD invariants, and HTML asset links.

## Planned Files
${manifest.files.map((f) => `- \`${f}\``).join('\n')}
`;

  return [
    { path: 'ARCHITECTURE.md', content: archMd },
    { path: 'manifest.json', content: JSON.stringify(manifest, null, 2) + '\n' },
  ];
}

function buildStarterBackendFiles(project, domain) {
  const pkg = {
    name: sanitizeSlug(project.name),
    version: '1.0.0',
    description: project.goal.slice(0, 160),
    type: 'module',
    scripts: {
      start: project.template === 'fullstack' ? 'node server.js' : 'npx serve .',
      test: 'node tests/smoke.test.mjs',
    },
  };

  const storeJs = `/**
 * Core data store and business logic for ${project.name}.
 * Pure ES module — works both in the browser and in Node.js automated tests.
 */

export const STORAGE_KEY = ${JSON.stringify(`aat_proj_${project.id}_items`)};
export const CATEGORIES = ${JSON.stringify(domain.categories)};

export const DEFAULT_ITEMS = ${JSON.stringify(
    domain.seedItems.map((item, idx) => ({
      id: `item-${idx + 1}`,
      ...item,
      createdAt: new Date(Date.now() - (idx + 1) * 3600_000).toISOString(),
    })),
    null,
    2
  )};

export function validateItemInput(input) {
  const title = String(input?.title || '').trim();
  if (title.length < 2) {
    throw new Error('Title must be at least 2 characters long.');
  }
  const category = String(input?.category || CATEGORIES[0]).trim();
  const status = String(input?.status || 'planned').trim();
  const amount = Number(input?.amount ?? 0);
  if (Number.isNaN(amount) || amount < 0) {
    throw new Error('Numeric value must be 0 or greater.');
  }
  const notes = String(input?.notes || '').trim().slice(0, 240);
  return { title: title.slice(0, 120), category, status, amount, notes };
}

export function createItem(items, input) {
  const clean = validateItemInput(input);
  const next = {
    id: \`item-\${Date.now().toString(36)}-\${Math.random().toString(36).slice(2, 5)}\`,
    ...clean,
    createdAt: new Date().toISOString(),
  };
  return [next, ...items];
}

export function toggleItemStatus(items, id) {
  return items.map((item) => {
    if (item.id !== id) return item;
    const done = item.status === 'completed' || item.status === 'paid' || item.status === 'active';
    return { ...item, status: done ? 'planned' : 'completed' };
  });
}

export function deleteItem(items, id) {
  return items.filter((item) => item.id !== id);
}

export function filterItems(items, { query = '', category = 'all', status = 'all' } = {}) {
  const q = String(query).trim().toLowerCase();
  return items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (status !== 'all' && item.status !== status) return false;
    if (q && !\`\${item.title} \${item.category} \${item.notes}\`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
}

export function computeMetrics(items) {
  const totalCount = items.length;
  const completedCount = items.filter((i) =>
    ['completed', 'paid', 'active'].includes(i.status)
  ).length;
  const totalValue = items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const completionPct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  return { totalCount, completedCount, totalValue, completionPct };
}

export function toCsv(items) {
  const header = ['id', 'title', 'category', 'status', 'amount', 'notes', 'createdAt'];
  const escapeCell = (v) => \`"\${String(v ?? '').replaceAll('"', '""')}"\`;
  const rows = items.map((item) => header.map((k) => escapeCell(item[k])).join(','));
  return [header.join(','), ...rows].join('\\n');
}
`;

  const smokeTest = `import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createItem, toggleItemStatus, deleteItem, filterItems, computeMetrics, toCsv, DEFAULT_ITEMS } from '../store.js';

// 1. Verify HTML entry exists and references app.js + styles.css
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(html.includes('styles.css'), 'index.html must reference styles.css');
assert.ok(html.includes('app.js'), 'index.html must reference app.js');

// 2. Verify CRUD + validation invariants
let list = [...DEFAULT_ITEMS];
const initialCount = list.length;
list = createItem(list, { title: 'Automated QA Record', category: list[0]?.category || 'General', amount: 25, status: 'planned', notes: 'Smoke check' });
assert.equal(list.length, initialCount + 1, 'createItem should prepend new record');

const createdId = list[0].id;
list = toggleItemStatus(list, createdId);
assert.equal(list[0].status, 'completed', 'toggleItemStatus should mark item completed');

const filtered = filterItems(list, { query: 'automated qa' });
assert.equal(filtered.length, 1, 'filterItems should match query');

const metrics = computeMetrics(list);
assert.ok(metrics.totalValue >= 25, 'computeMetrics should sum values accurately');

const csv = toCsv(list);
assert.ok(csv.includes('Automated QA Record'), 'toCsv should serialize records');

list = deleteItem(list, createdId);
assert.equal(list.length, initialCount, 'deleteItem should remove record');

assert.throws(() => createItem(list, { title: 'x' }), /at least 2 characters/, 'short titles must fail validation');

console.log(\`PASS: 7/7 automated assertions verified for ${project.name.replaceAll('`', '')}\`);
`;

  const files = [
    { path: 'package.json', content: JSON.stringify(pkg, null, 2) + '\n' },
    { path: 'store.js', content: storeJs },
    { path: 'tests/smoke.test.mjs', content: smokeTest },
  ];

  if (project.template === 'fullstack') {
    const serverJs = `import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/health') {
    const body = JSON.stringify({ ok: true, project: ${JSON.stringify(project.name)} });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(body);
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\\/+/, '');
  const target = path.resolve(__dirname, rel);
  if (target.startsWith(__dirname) && fs.existsSync(target) && fs.statSync(target).isFile()) {
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    return res.end(fs.readFileSync(target));
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`${project.name} running at http://localhost:\${PORT}\`);
});
`;
    files.push({ path: 'server.js', content: serverJs });
  }

  return files;
}

function buildStarterFrontendFiles(project, domain) {
  const safeName = escapeHtml(project.name);
  const safeGoal = escapeHtml(project.goal);

  const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <title>${safeName}</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <header class="app-header">
      <div class="header-inner">
        <div>
          <h1>${safeName}</h1>
          <p class="subtitle">${safeGoal}</p>
        </div>
        <div class="header-actions">
          <button id="export-csv-btn" type="button" class="btn">Export CSV</button>
          <button id="reset-btn" type="button" class="btn btn-subtle">Reset Sample Data</button>
        </div>
      </div>
    </header>

    <main class="container">
      <section class="metrics-grid" aria-label="Summary metrics">
        <article class="metric-card">
          <span class="metric-label">Total ${escapeHtml(domain.pluralLabel)}</span>
          <strong id="metric-total" class="metric-value">0</strong>
        </article>
        <article class="metric-card">
          <span class="metric-label">Completed</span>
          <strong id="metric-completed" class="metric-value">0</strong>
        </article>
        <article class="metric-card">
          <span class="metric-label">Total ${escapeHtml(domain.amountLabel)}</span>
          <strong id="metric-amount" class="metric-value">0</strong>
        </article>
        <article class="metric-card">
          <span class="metric-label">Progress</span>
          <strong id="metric-progress" class="metric-value">0%</strong>
          <div class="progress-bar"><div id="progress-fill" class="progress-fill"></div></div>
        </article>
      </section>

      <div class="workspace-grid">
        <section class="card" aria-labelledby="form-heading">
          <h2 id="form-heading">Add ${escapeHtml(domain.itemLabel)}</h2>
          <form id="item-form" class="item-form">
            <div class="field">
              <label for="item-title">Title</label>
              <input id="item-title" name="title" type="text" required minlength="2" placeholder="Enter ${escapeHtml(domain.itemLabel.toLowerCase())} title..." />
            </div>
            <div class="field-row">
              <div class="field">
                <label for="item-category">Category</label>
                <select id="item-category" name="category"></select>
              </div>
              <div class="field">
                <label for="item-amount">${escapeHtml(domain.amountLabel)}</label>
                <input id="item-amount" name="amount" type="number" min="0" step="any" value="0" />
              </div>
            </div>
            <div class="field">
              <label for="item-notes">Notes</label>
              <textarea id="item-notes" name="notes" rows="2" placeholder="Optional details or context..."></textarea>
            </div>
            <div id="form-error" class="form-error" role="alert"></div>
            <button type="submit" class="btn btn-primary">Add ${escapeHtml(domain.itemLabel)}</button>
          </form>
        </section>

        <section class="card" aria-labelledby="list-heading">
          <div class="list-header">
            <h2 id="list-heading">${escapeHtml(domain.pluralLabel)}</h2>
            <div class="filters">
              <input id="search-input" type="search" placeholder="Search..." aria-label="Search records" />
              <select id="category-filter" aria-label="Filter by category">
                <option value="all">All Categories</option>
              </select>
            </div>
          </div>
          <div id="items-list" class="items-list" aria-live="polite"></div>
        </section>
      </div>
    </main>

    <script type="module" src="app.js"></script>
  </body>
</html>
`;

  const stylesCss = `:root {
  color-scheme: light dark;
  --bg: light-dark(#f6f5f0, #111417);
  --surface: light-dark(#ffffff, #191e23);
  --elevated: light-dark(#faf9f5, #212830);
  --border: light-dark(#e3e0d7, #2b3440);
  --ink: light-dark(#181b1f, #edf1f5);
  --muted: light-dark(#5c636e, #9ca6b2);
  --accent: light-dark(#0f766e, #2dd4bf);
  --accent-ink: light-dark(#ffffff, #071e1c);
  --accent-soft: light-dark(#e6f4f1, rgba(45, 212, 191, 0.14));
  --danger: light-dark(#be123c, #fb7185);
}

* { box-sizing: border-box; }

body {
  margin: 0;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  background: var(--bg);
  color: var(--ink);
  line-height: 1.5;
}

.app-header {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 20px 24px;
}

.header-inner {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

h1 { margin: 0; font-size: 1.35rem; letter-spacing: -0.02em; }
h2 { margin: 0 0 14px; font-size: 1rem; letter-spacing: -0.01em; }
.subtitle { margin: 4px 0 0; color: var(--muted); font-size: 0.88rem; max-width: 660px; }

.header-actions { display: flex; gap: 8px; flex-wrap: wrap; }

.container {
  max-width: 1120px;
  margin: 0 auto;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 14px;
}

.metric-card, .card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 18px;
}

.metric-label {
  display: block;
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--muted);
}

.metric-value {
  display: block;
  font-size: 1.6rem;
  margin-top: 4px;
  letter-spacing: -0.02em;
}

.progress-bar {
  margin-top: 8px;
  height: 6px;
  border-radius: 999px;
  background: var(--elevated);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--accent);
  width: 0%;
  transition: width 0.25s ease;
}

.workspace-grid {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.item-form { display: flex; flex-direction: column; gap: 12px; }
.field { display: flex; flex-direction: column; gap: 4px; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
label { font-size: 0.8rem; font-weight: 600; }

input, select, textarea {
  font: inherit;
  color: inherit;
  background: var(--elevated);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 0.88rem;
}

input:focus, select:focus, textarea:focus {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-color: transparent;
}

.btn {
  font: inherit;
  cursor: pointer;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
  font-size: 0.85rem;
}

.btn-primary {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: transparent;
}

.btn-subtle { background: var(--elevated); }
.btn-sm { padding: 4px 9px; font-size: 0.78rem; }

.list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.list-header h2 { margin: 0; }
.filters { display: flex; gap: 8px; flex-wrap: wrap; }

.items-list { display: flex; flex-direction: column; gap: 10px; }

.item-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 13px;
  border-radius: 10px;
  background: var(--elevated);
  border: 1px solid var(--border);
}

.item-title { font-weight: 700; font-size: 0.94rem; }
.item-meta { font-size: 0.78rem; color: var(--muted); margin-top: 3px; }
.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  background: var(--accent-soft);
  color: var(--accent);
  margin-right: 6px;
}

.item-actions { display: flex; gap: 6px; flex-shrink: 0; }
.form-error { color: var(--danger); font-size: 0.8rem; font-weight: 600; min-height: 18px; }
.empty { text-align: center; padding: 28px; color: var(--muted); border: 1px dashed var(--border); border-radius: 10px; }

@media (max-width: 820px) {
  .workspace-grid { grid-template-columns: 1fr; }
}
`;

  const appJs = `import {
  CATEGORIES,
  DEFAULT_ITEMS,
  STORAGE_KEY,
  computeMetrics,
  createItem,
  deleteItem,
  filterItems,
  toCsv,
  toggleItemStatus,
} from './store.js';

function loadItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fallback to starter records
  }
  return [...DEFAULT_ITEMS];
}

function saveItems(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

let items = loadItems();
let query = '';
let selectedCategory = 'all';

const form = document.getElementById('item-form');
const categorySelect = document.getElementById('item-category');
const categoryFilter = document.getElementById('category-filter');
const searchInput = document.getElementById('search-input');
const itemsList = document.getElementById('items-list');
const formError = document.getElementById('form-error');
const exportBtn = document.getElementById('export-csv-btn');
const resetBtn = document.getElementById('reset-btn');

for (const cat of CATEGORIES) {
  const opt1 = document.createElement('option');
  opt1.value = cat;
  opt1.textContent = cat;
  categorySelect.appendChild(opt1);

  const opt2 = document.createElement('option');
  opt2.value = cat;
  opt2.textContent = cat;
  categoryFilter.appendChild(opt2);
}

function render() {
  const metrics = computeMetrics(items);
  document.getElementById('metric-total').textContent = String(metrics.totalCount);
  document.getElementById('metric-completed').textContent = String(metrics.completedCount);
  document.getElementById('metric-amount').textContent = metrics.totalValue.toLocaleString();
  document.getElementById('metric-progress').textContent = \`\${metrics.completionPct}%\`;
  document.getElementById('progress-fill').style.width = \`\${metrics.completionPct}%\`;

  const visible = filterItems(items, { query, category: selectedCategory });
  itemsList.replaceChildren();

  if (visible.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No matching records found. Add one using the form.';
    itemsList.appendChild(empty);
    return;
  }

  for (const item of visible) {
    const row = document.createElement('article');
    row.className = 'item-row';

    const left = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'item-title';
    titleEl.textContent = item.title;

    const metaEl = document.createElement('div');
    metaEl.className = 'item-meta';
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = \`\${item.category} · \${item.status}\`;
    metaEl.appendChild(badge);
    const detailText = document.createTextNode(
      \`\${Number(item.amount) > 0 ? \`\${item.amount} · \` : ''}\${item.notes || 'No notes'}\`
    );
    metaEl.appendChild(detailText);

    left.append(titleEl, metaEl);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-sm';
    const isDone = ['completed', 'paid', 'active'].includes(item.status);
    toggleBtn.textContent = isDone ? 'Reopen' : 'Complete';
    toggleBtn.addEventListener('click', () => {
      items = toggleItemStatus(items, item.id);
      saveItems(items);
      render();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-subtle';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => {
      items = deleteItem(items, item.id);
      saveItems(items);
      render();
    });

    actions.append(toggleBtn, delBtn);
    row.append(left, actions);
    itemsList.appendChild(row);
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  formError.textContent = '';
  const data = new FormData(form);
  try {
    items = createItem(items, {
      title: data.get('title'),
      category: data.get('category'),
      amount: data.get('amount'),
      notes: data.get('notes'),
      status: 'planned',
    });
    saveItems(items);
    form.reset();
    render();
  } catch (err) {
    formError.textContent = err.message;
  }
});

searchInput.addEventListener('input', (e) => {
  query = e.target.value;
  render();
});

categoryFilter.addEventListener('change', (e) => {
  selectedCategory = e.target.value;
  render();
});

exportBtn.addEventListener('click', () => {
  const blob = new Blob([toCsv(items)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '${sanitizeSlug(project.name)}.csv';
  a.click();
  URL.revokeObjectURL(url);
});

resetBtn.addEventListener('click', () => {
  items = [...DEFAULT_ITEMS];
  saveItems(items);
  render();
});

render();
`;

  const readmeMd = `# ${project.name}

${project.goal}

## Built by Autonomous AI Team
- **Architecture:** \`ARCHITECTURE.md\` & \`manifest.json\`
- **Core Logic:** \`store.js\`${project.template === 'fullstack' ? ' & `server.js`' : ''}
- **Interface:** \`index.html\`, \`styles.css\`, \`app.js\`
- **Automated Tests:** Run \`node tests/smoke.test.mjs\`

## Run Locally
${
  project.template === 'fullstack'
    ? '```bash\nnode server.js\n```\nThen open `http://localhost:4000`.'
    : 'Open `index.html` directly or serve the folder with any static HTTP server.'
}
`;

  return [
    { path: 'index.html', content: indexHtml },
    { path: 'styles.css', content: stylesCss },
    { path: 'app.js', content: appJs },
    { path: 'README.md', content: readmeMd },
  ];
}

function runStaticSecurityAudit(projectId) {
  const files = listWorkspaceFiles(projectId);
  const findings = [];
  for (const f of files) {
    if (!/\.(html|js|mjs|ts|tsx)$/.test(f.path)) continue;
    const content = readWorkspaceFile(projectId, f.path)?.content || '';
    if (/\beval\s*\(/.test(content)) {
      findings.push({ severity: 'High', file: f.path, issue: 'Uses eval() — remove dynamic code execution.' });
    }
    if (/document\.write\s*\(/.test(content)) {
      findings.push({ severity: 'Medium', file: f.path, issue: 'Uses document.write() — prefer DOM APIs.' });
    }
    if (/\.innerHTML\s*=/.test(content)) {
      findings.push({ severity: 'Medium', file: f.path, issue: 'Direct innerHTML assignment detected — prefer textContent/createElement to prevent XSS.' });
    }
  }
  return { filesAudited: files.length, findings };
}

export class ProjectBuilder {
  constructor(store, runner) {
    this.store = store;
    this.runner = runner;
    this.activeBuilds = new Set();
  }

  createAndBuildProject(input) {
    const name = String(input?.name || '').trim();
    const goal = String(input?.goal || '').trim();
    if (!name || name.length < 2) {
      return { ok: false, error: 'Project name must be at least 2 characters.' };
    }
    if (!goal || goal.length < 6) {
      return { ok: false, error: 'Please describe what you want the team to build (at least 6 characters).' };
    }

    const template = input?.template === 'fullstack' ? 'fullstack' : 'webapp';
    const requiresApproval = Boolean(input?.requiresApproval);
    const id = `${sanitizeSlug(name)}-${Date.now().toString(36).slice(-4)}`;
    ensureProjectDir(id);

    const now = new Date().toISOString();
    const project = {
      id,
      name,
      goal,
      template,
      requiresApproval,
      status: 'building', // 'building' | 'waiting_approval' | 'ready' | 'failed'
      providerUsed: this.store.settings.providerMode === 'gemini' && this.store.settings.geminiApiKey
        ? `gemini:${this.store.settings.geminiModel}`
        : 'simulation',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      autoFixAttempts: 0,
      previewUrl: `/preview/${id}/`,
      downloadUrl: `/api/projects/${id}/download`,
      stages: [
        { key: 'architect', label: 'Architecture & File Plan', agentId: 'agent-architect', status: 'pending', detail: '' },
        { key: 'backend', label: 'Core Logic & Tests', agentId: 'agent-backend', status: 'pending', detail: '' },
        { key: 'frontend', label: 'UI & Interactions', agentId: 'agent-frontend', status: 'pending', detail: '' },
        { key: 'review', label: 'Security & Code Review', agentId: 'agent-reviewer', status: 'pending', detail: '' },
        { key: 'qa', label: 'Real Build & QA Verification', agentId: 'agent-qa', status: 'pending', detail: '' },
      ],
      verification: null,
      logs: [{ time: now, stage: 'init', message: `Initialized workspace workspaces/${id}/` }],
      files: [],
    };

    this.store.addProject(project);
    this.store.addMessage({
      senderId: 'agent-manager',
      senderName: 'Maya Chen',
      senderRole: 'Engineering Manager',
      type: 'announcement',
      content: `Kicking off end-to-end project build "${name}" in workspaces/${id}/. Architect starts first, followed by Backend & Frontend writing real files in parallel.`,
    });

    // Run full multi-agent pipeline asynchronously
    this.runPipeline(id);
    return { ok: true, project };
  }

  updateStage(projectId, stageKey, status, detail) {
    this.store.updateProject(projectId, (p) => {
      const stage = p.stages.find((s) => s.key === stageKey);
      if (stage) {
        stage.status = status;
        if (detail !== undefined) stage.detail = detail;
      }
      p.updatedAt = new Date().toISOString();
      p.files = listWorkspaceFiles(projectId);
    });
  }

  addProjectLog(projectId, stage, message) {
    this.store.updateProject(projectId, (p) => {
      p.logs.push({ time: new Date().toISOString(), stage, message });
      p.updatedAt = new Date().toISOString();
      p.files = listWorkspaceFiles(projectId);
    });
  }

  async runPipeline(projectId) {
    if (this.activeBuilds.has(projectId)) return;
    this.activeBuilds.add(projectId);

    const pacing = this.store.settings.simulationSpeed === 'fast' ? 500 : 1100;
    const useGemini = Boolean(
      this.store.settings.providerMode === 'gemini' && this.store.settings.geminiApiKey
    );

    try {
      const project = this.store.getProject(projectId);
      if (!project) return;
      const domain = detectDomain(project.name, project.goal);

      // --- STAGE 1: System Architect ---
      this.updateStage(projectId, 'architect', 'running', 'Designing file manifest & architecture spec');
      this.runner.setAgentStatus('agent-architect', 'working', null, `Architecting project: ${project.name}`);
      await sleep(pacing);

      let archFiles = buildStarterArchitectureFiles(project, domain);
      if (useGemini) {
        try {
          const kb = this.store.state.knowledgeDocs.map((d) => `${d.title}: ${d.content}`).join('\n');
          const res = await callGeminiStructured({
            apiKey: this.store.settings.geminiApiKey,
            model: this.store.settings.geminiModel,
            systemPrompt:
              'You are a Principal System Architect. Return JSON: { "summary": string, "files": [{ "path": string, "content": string }] } containing ARCHITECTURE.md and manifest.json for a clean, zero-dependency static HTML/CSS/ESM-JS web app (with optional Node server.js if fullstack).',
            userPrompt: `Project Name: ${project.name}\nTemplate: ${project.template}\nGoal: ${project.goal}\nStandards:\n${kb}`,
          });
          if (Array.isArray(res?.files) && res.files.length > 0) {
            archFiles = res.files;
          }
        } catch (err) {
          this.addProjectLog(projectId, 'architect', `Gemini fallback to starter blueprint: ${err.message}`);
        }
      }

      for (const f of archFiles) {
        writeWorkspaceFile(projectId, f.path, f.content);
      }
      this.updateStage(projectId, 'architect', 'completed', `Wrote ${archFiles.map((f) => f.path).join(', ')}`);
      this.addProjectLog(projectId, 'architect', `Arjun Patel created architecture files (${archFiles.length}).`);
      this.runner.releaseAgentIfHolding('agent-architect', null, 'Architecture handoff complete');

      // --- STAGE 2 & 3 IN PARALLEL: Backend Engineer + Frontend Engineer ---
      this.updateStage(projectId, 'backend', 'running', 'Writing store, package.json & smoke tests');
      this.updateStage(projectId, 'frontend', 'running', 'Writing index.html, styles.css & app.js');
      this.runner.setAgentStatus('agent-backend', 'working', null, `Building core logic for ${project.name}`);
      this.runner.setAgentStatus('agent-frontend', 'working', null, `Building UI for ${project.name}`);

      const archContext = readWorkspaceFile(projectId, 'ARCHITECTURE.md')?.content || project.goal;

      const runBackendTrack = async () => {
        await sleep(pacing);
        let files = buildStarterBackendFiles(project, domain);
        if (useGemini) {
          try {
            const res = await callGeminiStructured({
              apiKey: this.store.settings.geminiApiKey,
              model: this.store.settings.geminiModel,
              systemPrompt:
                'You are a Senior Backend/JS Engineer. Return strict JSON: { "summary": string, "files": [{ "path": string, "content": string }] }. Generate clean ES module "store.js" (pure JS state/CRUD/validation/metrics/CSV functions exported by name), "package.json", and runnable Node.js test "tests/smoke.test.mjs" using node:assert/strict that imports ../store.js and validates index.html exists. No external npm packages.',
              userPrompt: `Project: ${project.name}\nTemplate: ${project.template}\nGoal: ${project.goal}\nArchitecture:\n${archContext.slice(0, 2200)}`,
            });
            if (Array.isArray(res?.files) && res.files.some((f) => f.path === 'store.js')) {
              files = res.files;
            }
          } catch (err) {
            this.addProjectLog(projectId, 'backend', `Gemini fallback on backend track: ${err.message}`);
          }
        }
        for (const f of files) {
          writeWorkspaceFile(projectId, f.path, f.content);
        }
        this.updateStage(projectId, 'backend', 'completed', `Wrote ${files.map((f) => f.path).join(', ')}`);
        this.addProjectLog(projectId, 'backend', `Marcus Cole wrote ${files.length} backend/logic file(s).`);
        this.runner.releaseAgentIfHolding('agent-backend', null, 'Core logic written to workspace');
      };

      const runFrontendTrack = async () => {
        await sleep(Math.round(pacing * 1.15));
        let files = buildStarterFrontendFiles(project, domain);
        if (useGemini) {
          try {
            const storeCode = readWorkspaceFile(projectId, 'store.js')?.content || '';
            const res = await callGeminiStructured({
              apiKey: this.store.settings.geminiApiKey,
              model: this.store.settings.geminiModel,
              systemPrompt:
                'You are a Staff Frontend Engineer. Return strict JSON: { "summary": string, "files": [{ "path": string, "content": string }] }. Generate "index.html", "styles.css", "app.js" (type="module", no external CDN frameworks, avoid innerHTML on user strings — use textContent/createElement), and "README.md". Make the UI polished, accessible, responsive, and light/dark compatible using CSS light-dark(). Ensure index.html links styles.css and app.js cleanly.',
              userPrompt: `Project: ${project.name}\nGoal: ${project.goal}\nArchitecture:\n${archContext.slice(0, 1800)}\nExisting store.js (if available — align imports if you import it, or keep app.js self-contained):\n${storeCode.slice(0, 1800)}`,
            });
            if (Array.isArray(res?.files) && res.files.some((f) => f.path === 'index.html')) {
              files = res.files;
            }
          } catch (err) {
            this.addProjectLog(projectId, 'frontend', `Gemini fallback on frontend track: ${err.message}`);
          }
        }
        for (const f of files) {
          writeWorkspaceFile(projectId, f.path, f.content);
        }
        this.updateStage(projectId, 'frontend', 'completed', `Wrote ${files.map((f) => f.path).join(', ')}`);
        this.addProjectLog(projectId, 'frontend', `Elena Vance wrote ${files.length} frontend UI file(s).`);
        this.runner.releaseAgentIfHolding('agent-frontend', null, 'Frontend UI written to workspace');
      };

      // Execute Backend and Frontend genuinely in parallel!
      await Promise.all([runBackendTrack(), runFrontendTrack()]);

      // --- STAGE 4: Security & Code Review ---
      this.updateStage(projectId, 'review', 'running', 'Auditing generated source files on disk');
      this.runner.setAgentStatus('agent-reviewer', 'working', null, `Auditing workspace: ${project.name}`);
      await sleep(pacing);

      const audit = runStaticSecurityAudit(projectId);
      const reviewMd = `# Code & Security Review: ${project.name}

- **Files Audited:** ${audit.filesAudited}
- **Findings:** ${audit.findings.length === 0 ? '0 security issues detected' : `${audit.findings.length} item(s) flagged`}

${
  audit.findings.length === 0
    ? 'All generated HTML/JS modules passed static security screening (no `eval`, `document.write`, or raw `innerHTML` sinks found).'
    : audit.findings.map((f) => `- **[${f.severity}] \`${f.file}\`:** ${f.issue}`).join('\n')
}
`;
      writeWorkspaceFile(projectId, 'REVIEW.md', reviewMd);
      this.updateStage(
        projectId,
        'review',
        'completed',
        audit.findings.length === 0
          ? `Audited ${audit.filesAudited} files — clean`
          : `${audit.findings.length} warning(s) logged in REVIEW.md`
      );
      this.addProjectLog(projectId, 'review', `Sora Takahashi wrote REVIEW.md (${audit.findings.length} findings).`);
      this.runner.releaseAgentIfHolding('agent-reviewer', null, 'Code review complete');

      const latest = this.store.getProject(projectId);
      if (latest?.requiresApproval) {
        this.store.updateProject(projectId, (p) => {
          p.status = 'waiting_approval';
          p.updatedAt = new Date().toISOString();
          p.files = listWorkspaceFiles(projectId);
        });
        this.updateStage(projectId, 'qa', 'pending', 'Paused — awaiting CEO approval before QA & release');
        this.addProjectLog(projectId, 'approval', 'Paused before final QA release for CEO sign-off.');
        this.store.addMessage({
          senderId: 'agent-reviewer',
          senderName: 'Sora Takahashi',
          senderRole: 'Code Reviewer',
          type: 'approval_request',
          content: `Project "${project.name}" code review is complete. Approve it in Project Builder to run final QA & publish live preview.`,
        });
        return;
      }

      await this.runQaAndAutoFix(projectId);
    } catch (err) {
      this.store.updateProject(projectId, (p) => {
        p.status = 'failed';
        p.logs.push({ time: new Date().toISOString(), stage: 'error', message: err.message });
      });
    } finally {
      this.activeBuilds.delete(projectId);
    }
  }

  async approveProject(projectId) {
    const project = this.store.getProject(projectId);
    if (!project) return { ok: false, error: 'Project not found' };
    this.addProjectLog(projectId, 'approved', 'CEO approved code review — starting real QA verification.');
    this.store.updateProject(projectId, (p) => {
      p.status = 'building';
    });
    this.runQaAndAutoFix(projectId);
    return { ok: true, project: this.store.getProject(projectId) };
  }

  async runQaAndAutoFix(projectId) {
    const project = this.store.getProject(projectId);
    if (!project) return null;

    this.updateStage(projectId, 'qa', 'running', 'Running node --check, asset checks & smoke tests');
    this.runner.setAgentStatus('agent-qa', 'working', null, `Verifying build: ${project.name}`);

    let report = await runWorkspaceVerification(projectId);
    let attempts = 0;

    // Real Auto-Fix Loop (up to 2 automatic repair passes if a check fails!)
    while (!report.passed && attempts < 2) {
      attempts += 1;
      const failedSummary = report.checks
        .filter((c) => !c.passed)
        .map((c) => `${c.name}: ${c.detail}`)
        .join('\n');

      this.addProjectLog(
        projectId,
        'autofix',
        `QA failed — launching Auto-Fix pass #${attempts}: ${failedSummary.slice(0, 180)}`
      );
      this.store.updateProject(projectId, (p) => {
        p.autoFixAttempts = attempts;
      });

      const useGemini = Boolean(
        this.store.settings.providerMode === 'gemini' && this.store.settings.geminiApiKey
      );
      if (useGemini) {
        try {
          const allFiles = listWorkspaceFiles(projectId)
            .filter((f) => /\.(html|css|js|mjs|json)$/.test(f.path))
            .map((f) => `--- ${f.path} ---\n${readWorkspaceFile(projectId, f.path)?.content || ''}`)
            .join('\n\n');

          const fixRes = await callGeminiStructured({
            apiKey: this.store.settings.geminiApiKey,
            model: this.store.settings.geminiModel,
            systemPrompt:
              'You are a Senior Debugging Engineer fixing failing QA checks. Return strict JSON: { "summary": string, "files": [{ "path": string, "content": string }] } with complete corrected file contents for every broken file.',
            userPrompt: `Failing QA Checks:\n${failedSummary}\n\nCurrent Workspace Files:\n${allFiles.slice(0, 9000)}`,
          });
          if (Array.isArray(fixRes?.files)) {
            for (const f of fixRes.files) {
              writeWorkspaceFile(projectId, f.path, f.content);
            }
          }
        } catch (err) {
          this.addProjectLog(projectId, 'autofix', `Gemini auto-fix fallback: ${err.message}`);
          // Ensure clean verified starter files if Gemini output was unfixable
          const domain = detectDomain(project.name, project.goal);
          for (const f of [...buildStarterBackendFiles(project, domain), ...buildStarterFrontendFiles(project, domain)]) {
            writeWorkspaceFile(projectId, f.path, f.content);
          }
        }
      } else {
        const domain = detectDomain(project.name, project.goal);
        for (const f of [...buildStarterBackendFiles(project, domain), ...buildStarterFrontendFiles(project, domain)]) {
          writeWorkspaceFile(projectId, f.path, f.content);
        }
      }

      report = await runWorkspaceVerification(projectId);
    }

    const qaMd = `# QA & Build Verification Report — ${project.name}

- **Overall Status:** ${report.passed ? 'PASS' : 'FAIL'}
- **Executed At:** ${report.ranAt}
- **Auto-Fix Passes Used:** ${attempts}

## Check Results
${report.checks.map((c) => `- [${c.passed ? 'x' : ' '}] **${c.name}:** ${c.detail}`).join('\n')}
`;
    writeWorkspaceFile(projectId, 'QA_REPORT.md', qaMd);

    this.store.updateProject(projectId, (p) => {
      p.verification = report;
      p.status = report.passed ? 'ready' : 'failed';
      p.completedAt = new Date().toISOString();
      p.updatedAt = new Date().toISOString();
      p.files = listWorkspaceFiles(projectId);
    });

    this.updateStage(
      projectId,
      'qa',
      report.passed ? 'completed' : 'failed',
      `${report.checks.filter((c) => c.passed).length}/${report.checks.length} checks passed`
    );
    this.addProjectLog(
      projectId,
      'qa',
      report.passed
        ? `Devon Brooks verified all ${report.checks.length} checks — Live Preview & ZIP download ready!`
        : 'QA verification completed with failures. Inspect QA_REPORT.md or edit files to re-run.'
    );
    this.runner.releaseAgentIfHolding('agent-qa', null, 'QA verification complete');

    this.store.addMessage({
      senderId: 'agent-qa',
      senderName: 'Devon Brooks',
      senderRole: 'QA & DevOps Engineer',
      type: 'handoff',
      content: report.passed
        ? `Project "${project.name}" passed all ${report.checks.length} automated checks! Open Live Preview or download the ZIP from Project Builder.`
        : `Project "${project.name}" had QA failures — check QA_REPORT.md in Project Builder.`,
    });

    return report;
  }
}
