import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WORKSPACES_ROOT = path.resolve(__dirname, '../../workspaces');

const SAFE_EXTENSIONS = new Set([
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.json',
  '.md',
  '.txt',
  '.svg',
  '.env',
  '.yml',
  '.yaml',
  '.gitignore',
]);

export const PREVIEW_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function ensureWorkspacesRoot() {
  if (!fs.existsSync(WORKSPACES_ROOT)) {
    fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });
  }
}

export function sanitizeSlug(name) {
  const base = String(name || 'project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return base || 'project';
}

export function getProjectDir(projectId) {
  ensureWorkspacesRoot();
  const safeId = sanitizeSlug(projectId);
  const target = path.resolve(WORKSPACES_ROOT, safeId);
  if (!target.startsWith(WORKSPACES_ROOT + path.sep)) {
    throw new Error('Invalid project workspace path');
  }
  return target;
}

export function resolveWorkspaceFile(projectId, relativeFilePath) {
  const root = getProjectDir(projectId);
  const cleanRel = String(relativeFilePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..') || cleanRel.includes('\0')) {
    throw new Error(`Unsafe file path rejected: "${relativeFilePath}"`);
  }
  const resolved = path.resolve(root, cleanRel);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error(`Path escapes project workspace: "${relativeFilePath}"`);
  }
  const ext = path.extname(resolved).toLowerCase();
  const base = path.basename(resolved);
  if (ext && !SAFE_EXTENSIONS.has(ext) && base !== '.gitignore' && base !== 'LICENSE') {
    throw new Error(`Unsupported file type "${ext}" for "${cleanRel}"`);
  }
  return { root, cleanRel, resolved };
}

export function ensureProjectDir(projectId) {
  const dir = getProjectDir(projectId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeWorkspaceFile(projectId, relativeFilePath, content) {
  const { cleanRel, resolved } = resolveWorkspaceFile(projectId, relativeFilePath);
  const text = String(content ?? '');
  if (Buffer.byteLength(text, 'utf8') > 512 * 1024) {
    throw new Error(`File "${cleanRel}" exceeds 512KB safety limit`);
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, text, 'utf8');
  const stat = fs.statSync(resolved);
  return {
    path: cleanRel,
    size: stat.size,
    updatedAt: stat.mtime.toISOString(),
  };
}

export function readWorkspaceFile(projectId, relativeFilePath) {
  const { cleanRel, resolved } = resolveWorkspaceFile(projectId, relativeFilePath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return null;
  }
  const stat = fs.statSync(resolved);
  return {
    path: cleanRel,
    content: fs.readFileSync(resolved, 'utf8'),
    size: stat.size,
    updatedAt: stat.mtime.toISOString(),
  };
}

export function listWorkspaceFiles(projectId) {
  const root = getProjectDir(projectId);
  if (!fs.existsSync(root)) return [];

  const results = [];
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const stat = fs.statSync(fullPath);
        results.push({
          path: path.relative(root, fullPath).replace(/\\/g, '/'),
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      }
    }
  }
  walk(root);
  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}

export function deleteProjectWorkspace(projectId) {
  const root = getProjectDir(projectId);
  if (fs.existsSync(root)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/**
 * Runs real automated verification checks against actual files in the workspace:
 *   1. index.html presence & local script/stylesheet reference integrity
 *   2. JSON syntax validation on all .json files
 *   3. Real `node --check` syntax validation on all .js/.mjs/.cjs files
 *   4. Executes `tests/smoke.test.mjs` if present (with strict 10s timeout)
 */
export async function runWorkspaceVerification(projectId) {
  const root = getProjectDir(projectId);
  const files = listWorkspaceFiles(projectId);
  const fileSet = new Set(files.map((f) => f.path));
  const checks = [];

  // 1. Workspace non-empty & index.html
  if (files.length === 0) {
    return {
      passed: false,
      ranAt: new Date().toISOString(),
      checks: [{ name: 'Workspace Files', passed: false, detail: 'No source files were generated.' }],
    };
  }

  const hasIndex = fileSet.has('index.html');
  checks.push({
    name: 'Entrypoint (index.html)',
    passed: hasIndex,
    detail: hasIndex
      ? `Found index.html (${files.length} total files in workspace)`
      : 'Missing index.html in project root',
  });

  // 2. HTML local asset reference integrity
  if (hasIndex) {
    const html = readWorkspaceFile(projectId, 'index.html')?.content || '';
    const refs = [];
    const attrRe = /(?:src|href)=["']([^"']+)["']/gi;
    let m;
    while ((m = attrRe.exec(html)) !== null) {
      const ref = m[1].trim();
      if (
        !ref ||
        ref.startsWith('http://') ||
        ref.startsWith('https://') ||
        ref.startsWith('#') ||
        ref.startsWith('data:') ||
        ref.startsWith('mailto:')
      ) {
        continue;
      }
      const normalized = ref.replace(/^\.\//, '').split('?')[0].split('#')[0];
      if (normalized) refs.push(normalized);
    }
    const missingRefs = refs.filter((r) => !fileSet.has(r));
    checks.push({
      name: 'HTML Asset Links',
      passed: missingRefs.length === 0,
      detail:
        missingRefs.length === 0
          ? `Verified ${refs.length} local script/style reference(s) exist on disk`
          : `Broken local reference(s) in index.html: ${missingRefs.join(', ')}`,
    });
  }

  // 3. JSON validation
  const jsonFiles = files.filter((f) => f.path.endsWith('.json'));
  const badJson = [];
  for (const jf of jsonFiles) {
    try {
      const raw = readWorkspaceFile(projectId, jf.path)?.content || '';
      JSON.parse(raw);
    } catch (err) {
      badJson.push(`${jf.path}: ${err.message}`);
    }
  }
  if (jsonFiles.length > 0) {
    checks.push({
      name: 'JSON Validation',
      passed: badJson.length === 0,
      detail:
        badJson.length === 0
          ? `All ${jsonFiles.length} JSON file(s) parsed cleanly`
          : badJson.join(' | '),
    });
  }

  // 4. Real `node --check` on every JS/MJS/CJS file
  const jsFiles = files.filter((f) => /\.(m?js|cjs)$/.test(f.path));
  const jsErrors = [];
  for (const jf of jsFiles) {
    const fullPath = path.join(root, jf.path);
    try {
      await execFileAsync(process.execPath, ['--check', fullPath], {
        cwd: root,
        timeout: 8_000,
      });
    } catch (err) {
      jsErrors.push(`${jf.path}: ${(err.stderr || err.message || '').trim().slice(0, 220)}`);
    }
  }
  checks.push({
    name: 'JavaScript Syntax (node --check)',
    passed: jsErrors.length === 0,
    detail:
      jsErrors.length === 0
        ? `Passed syntax check on ${jsFiles.length} JavaScript module(s)`
        : jsErrors.join(' | '),
  });

  // 5. Execute real smoke test suite if present
  if (fileSet.has('tests/smoke.test.mjs')) {
    const testPath = path.join(root, 'tests/smoke.test.mjs');
    try {
      const { stdout } = await execFileAsync(process.execPath, [testPath], {
        cwd: root,
        timeout: 10_000,
      });
      checks.push({
        name: 'Automated Smoke Tests (tests/smoke.test.mjs)',
        passed: true,
        detail: (stdout || 'All smoke assertions passed').trim().slice(0, 220),
      });
    } catch (err) {
      checks.push({
        name: 'Automated Smoke Tests (tests/smoke.test.mjs)',
        passed: false,
        detail: (err.stderr || err.stdout || err.message || 'Smoke test failed').trim().slice(0, 240),
      });
    }
  }

  return {
    passed: checks.every((c) => c.passed),
    ranAt: new Date().toISOString(),
    checks,
  };
}

/* ---------- Zero-Dependency Standard ZIP Archive Builder ---------- */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildWorkspaceZipBuffer(projectId) {
  const root = getProjectDir(projectId);
  const files = listWorkspaceFiles(projectId);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const rawData = fs.readFileSync(path.join(root, file.path));
    const compressed = zlib.deflateRawSync(rawData);
    const nameBuf = Buffer.from(file.path, 'utf8');
    const crc = crc32(rawData);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // deflate compression
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}
