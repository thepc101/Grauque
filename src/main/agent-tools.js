const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { createPatch } = require('diff');

const MAX_READ_BYTES = 1024 * 1024;
const MAX_READ_CHARS = 10000;
const MAX_LIST_ENTRIES = 100;
const MAX_WRITE_BYTES = 512 * 1024;
const MAX_DIFF_LINES = 400;
const MAX_DIFF_BYTES = 40000;
const PLAN_TTL_MS = 30 * 60 * 1000;

const SKIP_NAMES = new Set(['.git', 'node_modules', '.DS_Store']);
const plans = new Map();

class AgentToolError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'AgentToolError';
    this.code = code;
  }
}

function workspaceRoot(root) {
  if (!root || typeof root !== 'string' || !root.trim()) {
    throw new AgentToolError('NO_WORKSPACE', 'No workspace folder is selected.');
  }
  let real;
  try {
    real = fs.realpathSync(root);
  } catch {
    throw new AgentToolError('WORKSPACE_MISSING', 'The workspace folder is missing.');
  }
  let stat;
  try {
    stat = fs.statSync(real);
  } catch {
    throw new AgentToolError('WORKSPACE_MISSING', 'The workspace folder is missing.');
  }
  if (!stat.isDirectory()) {
    throw new AgentToolError('WORKSPACE_MISSING', 'The workspace folder is missing.');
  }
  return real;
}

function isInside(rootReal, target) {
  return target === rootReal || target.startsWith(rootReal + path.sep);
}

function normalizeRelative(relativePath) {
  const raw = relativePath == null ? '' : String(relativePath);
  if (raw.includes('\0')) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }
  const normalized = raw.replace(/\\/g, '/');
  if (normalized.startsWith('/')) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'Use a path relative to the workspace.');
  }
  const segments = normalized.split('/').filter((segment) => segment !== '' && segment !== '.');
  if (segments.includes('..')) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }
  return segments.join('/');
}

function resolveInside(root, relativePath, { allowMissing = false } = {}) {
  const rootReal = workspaceRoot(root);
  const relative = normalizeRelative(relativePath);
  const candidate = relative ? path.join(rootReal, relative) : rootReal;

  let realTarget = null;
  try {
    realTarget = fs.realpathSync(candidate);
  } catch (error) {
    if (allowMissing || (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR'))) {
      realTarget = null;
    } else {
      throw new AgentToolError('NOT_FOUND', 'That file or folder does not exist.');
    }
  }

  if (realTarget) {
    if (!isInside(rootReal, realTarget)) {
      throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
    }
    return realTarget;
  }

  let ancestor = path.dirname(candidate);
  const tail = [path.basename(candidate)];
  while (!fs.existsSync(ancestor)) {
    tail.unshift(path.basename(ancestor));
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }

  let ancestorReal;
  try {
    ancestorReal = fs.realpathSync(ancestor);
  } catch {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }
  if (!isInside(rootReal, ancestorReal)) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }

  const resolved = path.join(ancestorReal, ...tail);
  if (!isInside(rootReal, resolved)) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }
  return resolved;
}

function toWorkspacePath(rootReal, target) {
  const relative = path.relative(rootReal, target);
  return relative.split(path.sep).join('/');
}

function listFiles(root, relativePath = '', { includeHidden = false } = {}) {
  const rootReal = workspaceRoot(root);
  const target = resolveInside(rootReal, relativePath);

  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    throw new AgentToolError('NOT_FOUND', 'That folder does not exist.');
  }
  if (!stat.isDirectory()) {
    throw new AgentToolError('NOT_A_FILE', 'That is not a folder.');
  }

  let dirents;
  try {
    dirents = fs.readdirSync(target, { withFileTypes: true });
  } catch {
    throw new AgentToolError('NOT_FOUND', 'That folder cannot be read.');
  }

  const entries = [];
  for (const dirent of dirents) {
    const name = dirent.name;
    if (!includeHidden && name.startsWith('.')) continue;
    if (SKIP_NAMES.has(name)) continue;
    if (dirent.isSymbolicLink()) continue;
    if (!dirent.isDirectory() && !dirent.isFile()) continue;

    const absolute = path.join(target, name);
    let size = 0;
    try {
      if (dirent.isFile()) size = fs.statSync(absolute).size;
    } catch {
      size = 0;
    }
    entries.push({
      name,
      path: toWorkspacePath(rootReal, absolute),
      type: dirent.isDirectory() ? 'dir' : 'file',
      size
    });
  }

  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });

  const truncated = entries.length > MAX_LIST_ENTRIES;
  return {
    path: normalizeRelative(relativePath),
    entries: truncated ? entries.slice(0, MAX_LIST_ENTRIES) : entries,
    truncated
  };
}

function readFile(root, relativePath) {
  const rootReal = workspaceRoot(root);
  const target = resolveInside(rootReal, relativePath);

  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    throw new AgentToolError('NOT_FOUND', 'That file does not exist.');
  }
  if (!stat.isFile()) {
    throw new AgentToolError('NOT_A_FILE', 'That is not a file.');
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new AgentToolError('TOO_LARGE', 'That file is too large to read.');
  }

  let buffer;
  try {
    buffer = fs.readFileSync(target);
  } catch {
    throw new AgentToolError('NOT_FOUND', 'That file cannot be read.');
  }
  if (buffer.subarray(0, 8192).includes(0)) {
    throw new AgentToolError('BINARY_FILE', 'That file is not plain text.');
  }

  const text = buffer.toString('utf8');
  const truncated = text.length > MAX_READ_CHARS;
  return {
    path: toWorkspacePath(rootReal, target),
    content: truncated ? text.slice(0, MAX_READ_CHARS) : text,
    bytes: buffer.length,
    truncated
  };
}

function isPrivateIp(address) {
  if (!address) return false;
  let value = String(address).trim().replace(/^\[|\]$/g, '').toLowerCase();
  const zone = value.indexOf('%');
  if (zone !== -1) value = value.slice(0, zone);

  const version = net.isIP(value);
  if (version === 4) {
    const parts = value.split('.').map(Number);
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }

  if (version === 6) {
    if (value === '::' || value === '::1') return true;
    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const mappedHex = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const high = parseInt(mappedHex[1], 16);
      const low = parseInt(mappedHex[2], 16);
      return isPrivateIp(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    const first = parseInt(value.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((first & 0xffc0) === 0xfec0) return true; // fec0::/10
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8
    return false;
  }

  return false;
}

function isSafeHttpUrl(value) {
  let parsed;
  try {
    parsed = new URL(String(value));
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host === 'local' || host.endsWith('.local')) return false;
  if (net.isIP(host) && isPrivateIp(host)) return false;
  return true;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function trimDiff(text) {
  let display = text;
  let truncated = false;
  const lines = display.split('\n');
  if (lines.length > MAX_DIFF_LINES) {
    display = lines.slice(0, MAX_DIFF_LINES).join('\n');
    truncated = true;
  }
  if (Buffer.byteLength(display, 'utf8') > MAX_DIFF_BYTES) {
    display = display.slice(0, MAX_DIFF_BYTES);
    truncated = true;
  }
  return truncated ? `${display}\n… diff truncated …` : display;
}

function makeDiff(before, after) {
  const patch = createPatch('file', before, after, '', '', { context: 3 });
  let additions = 0;
  let deletions = 0;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
    else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
  }
  return { text: trimDiff(patch), additions, deletions };
}

function readWorkspaceText(root, relativePath, { allowMissing = false } = {}) {
  const rootReal = workspaceRoot(root);
  const target = resolveInside(rootReal, relativePath, { allowMissing });

  let stat = null;
  try {
    stat = fs.statSync(target);
  } catch (error) {
    if (!allowMissing) throw new AgentToolError('NOT_FOUND', 'That file does not exist.');
  }

  if (!stat) {
    return { rootReal, target, exists: false, content: '' };
  }
  if (!stat.isFile()) {
    throw new AgentToolError('NOT_A_FILE', 'That is not a file.');
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new AgentToolError('TOO_LARGE', 'That file is too large to edit.');
  }

  let buffer;
  try {
    buffer = fs.readFileSync(target);
  } catch {
    throw new AgentToolError('NOT_FOUND', 'That file cannot be read.');
  }
  if (buffer.subarray(0, 8192).includes(0)) {
    throw new AgentToolError('BINARY_FILE', 'That file is not plain text.');
  }
  return { rootReal, target, exists: true, content: buffer.toString('utf8') };
}

function pruneExpiredPlans(now = Date.now()) {
  for (const [planId, plan] of plans) {
    if (now - plan.createdAt > PLAN_TTL_MS) plans.delete(planId);
  }
}

function publicPlan(plan) {
  return {
    id: plan.id,
    kind: plan.kind,
    path: plan.path,
    summary: plan.summary,
    diff: plan.diff,
    additions: plan.additions,
    deletions: plan.deletions,
    bytes: plan.bytes,
    isNew: plan.isNew
  };
}

function planWrite({ root, relativePath, content, summary = '', now = Date.now() }) {
  pruneExpiredPlans(now);
  const targetText = content == null ? '' : String(content);
  if (Buffer.byteLength(targetText, 'utf8') > MAX_WRITE_BYTES) {
    throw new AgentToolError('TOO_LARGE', 'That file is too large to write.');
  }

  const current = readWorkspaceText(root, relativePath, { allowMissing: true });
  const relative = toWorkspacePath(current.rootReal, current.target);
  if (!relative) {
    throw new AgentToolError('NOT_A_FILE', 'That path is not a file.');
  }

  const diff = makeDiff(current.content, targetText);
  const id = `plan_${crypto.randomUUID()}`;
  const plan = {
    id,
    kind: 'write',
    root: current.rootReal,
    path: relative,
    summary: String(summary || ''),
    content: targetText,
    beforeHash: sha256(current.content),
    beforeExists: current.exists,
    diff,
    additions: diff.additions,
    deletions: diff.deletions,
    bytes: Buffer.byteLength(targetText, 'utf8'),
    isNew: !current.exists,
    createdAt: now
  };
  plans.set(id, plan);
  return publicPlan(plan);
}

function planEdit({ root, relativePath, oldText, newText, summary = '', now = Date.now() }) {
  if (typeof oldText !== 'string' || !oldText) {
    throw new AgentToolError('NOT_UNIQUE', 'The text to replace must not be empty.');
  }
  const current = readWorkspaceText(root, relativePath);
  const occurrences = current.content.split(oldText).length - 1;
  if (occurrences === 0) {
    throw new AgentToolError('NOT_FOUND', 'The text to replace was not found in the file.');
  }
  if (occurrences > 1) {
    throw new AgentToolError('NOT_UNIQUE', 'The text to replace appears more than once. Use write_file with the full content instead.');
  }

  // Function replacement keeps $&, $$, $', etc. literal in file content.
  const nextText = newText == null ? '' : String(newText);
  const replacement = current.content.replace(oldText, () => nextText);
  const plan = planWrite({ root, relativePath, content: replacement, summary, now });
  const stored = plans.get(plan.id);
  stored.kind = 'edit';
  return publicPlan(stored);
}

function planDelete({ root, relativePath, summary = '', now = Date.now() }) {
  pruneExpiredPlans(now);
  const current = readWorkspaceText(root, relativePath);
  const relative = toWorkspacePath(current.rootReal, current.target);
  if (!relative) {
    throw new AgentToolError('NOT_A_FILE', 'That path is not a file.');
  }
  const diff = makeDiff(current.content, '');
  const id = `plan_${crypto.randomUUID()}`;
  const plan = {
    id,
    kind: 'delete',
    root: current.rootReal,
    path: relative,
    summary: String(summary || ''),
    content: '',
    beforeHash: sha256(current.content),
    beforeExists: true,
    diff,
    additions: 0,
    deletions: diff.deletions,
    bytes: 0,
    isNew: false,
    createdAt: now
  };
  plans.set(id, plan);
  return publicPlan(plan);
}

function applyPlan(id, options = {}) {
  const { root, now = Date.now() } = typeof options === 'string'
    ? { root: options, now: Date.now() }
    : (options || {});
  const plan = plans.get(id);
  if (!plan) {
    throw new AgentToolError('PLAN_MISSING', 'That write is no longer available.');
  }
  if (now - plan.createdAt > PLAN_TTL_MS) {
    plans.delete(id);
    throw new AgentToolError('PLAN_EXPIRED', 'That write approval expired. Ask again to retry.');
  }
  if (root !== undefined) {
    let currentRoot;
    try {
      currentRoot = workspaceRoot(root);
    } catch {
      currentRoot = null;
    }
    if (currentRoot !== plan.root) {
      plans.delete(id);
      throw new AgentToolError('WORKSPACE_CHANGED', 'The workspace changed while the write was waiting for approval.');
    }
  }

  const current = readWorkspaceText(plan.root, plan.path, { allowMissing: true });
  if (current.exists !== plan.beforeExists) {
    plans.delete(id);
    throw new AgentToolError('CONFLICT', 'That file changed while the write was waiting for approval.');
  }
  if (current.exists && sha256(current.content) !== plan.beforeHash) {
    plans.delete(id);
    throw new AgentToolError('CONFLICT', 'That file changed while the write was waiting for approval.');
  }

  if (plan.kind === 'delete') {
    try {
      fs.unlinkSync(current.target);
    } catch (error) {
      throw new AgentToolError('WRITE_FAILED', `The file could not be deleted: ${error.message}`);
    }
    plans.delete(id);
    return {
      path: plan.path,
      bytes: 0,
      additions: 0,
      deletions: plan.deletions,
      isNew: false,
      deleted: true
    };
  }

  const parent = path.dirname(current.target);
  const temp = path.join(parent, `.grauque-${id}.tmp`);
  try {
    fs.mkdirSync(parent, { recursive: true });
    fs.writeFileSync(temp, plan.content, 'utf8');
    fs.renameSync(temp, current.target);
  } catch (error) {
    try { fs.rmSync(temp, { force: true }); } catch { /* ignore */ }
    throw new AgentToolError('WRITE_FAILED', `The file could not be written: ${error.message}`);
  }

  plans.delete(id);
  return {
    path: plan.path,
    bytes: plan.bytes,
    additions: plan.additions,
    deletions: plan.deletions,
    isNew: plan.isNew
  };
}

function discardPlan(id) {
  return plans.delete(id);
}

function __resetPlansForTests() {
  plans.clear();
}

const KNOWN_BROWSERS = [
  { id: 'safari', name: 'Safari', bundle: 'Safari.app' },
  { id: 'chrome', name: 'Google Chrome', bundle: 'Google Chrome.app' },
  { id: 'arc', name: 'Arc', bundle: 'Arc.app' },
  { id: 'firefox', name: 'Firefox', bundle: 'Firefox.app' },
  { id: 'edge', name: 'Microsoft Edge', bundle: 'Microsoft Edge.app' },
  { id: 'brave', name: 'Brave', bundle: 'Brave Browser.app' }
];

function detectBrowsers({ homeDir = os.homedir(), appDirs } = {}) {
  const dirs = Array.isArray(appDirs) && appDirs.length > 0
    ? appDirs
    : ['/Applications', path.join(homeDir, 'Applications')];
  const found = [];
  for (const browser of KNOWN_BROWSERS) {
    for (const dir of dirs) {
      const candidate = path.join(dir, browser.bundle);
      try {
        if (fs.statSync(candidate).isDirectory()) {
          found.push({ id: browser.id, name: browser.name, path: candidate });
          break;
        }
      } catch {
        // Not installed in this location.
      }
    }
  }
  return found;
}

function mkdir(root, relativePath = '') {
  // allowMissing: the branch folder is about to exist, not already there.
  const target = resolveInside(workspaceRoot(root), String(relativePath || ''), { allowMissing: true });
  try {
    fs.mkdirSync(target, { recursive: true });
  } catch (error) {
    throw new AgentToolError('NOT_A_FILE', `The folder could not be created: ${error.message}`);
  }
  return { path: toWorkspacePath(workspaceRoot(root), target) || String(relativePath || '') };
}

module.exports = {
  AgentToolError,
  resolveInside,
  listFiles,
  readFile,
  makeDiff,
  mkdir,
  planWrite,
  planEdit,
  planDelete,
  applyPlan,
  discardPlan,
  __resetPlansForTests,
  isPrivateIp,
  isSafeHttpUrl,
  detectBrowsers,
  MAX_READ_BYTES,
  MAX_READ_CHARS,
  MAX_LIST_ENTRIES,
  MAX_WRITE_BYTES,
  PLAN_TTL_MS
};
