const fs = require('fs');
const path = require('path');

const MAX_READ_BYTES = 1024 * 1024;
const MAX_READ_CHARS = 10000;
const MAX_LIST_ENTRIES = 100;

const SKIP_NAMES = new Set(['.git', 'node_modules', '.DS_Store']);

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

module.exports = {
  AgentToolError,
  resolveInside,
  listFiles,
  readFile,
  MAX_READ_BYTES,
  MAX_READ_CHARS,
  MAX_LIST_ENTRIES
};
