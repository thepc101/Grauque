// A deliberately small terminal for the agent: no shell, no arbitrary programs.
// Commands run inside the chosen workspace, and anything that changes git state
// is staged as an approval plan first.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { AgentToolError, listFiles, readFile, resolveInside } = require('./agent-tools');

const MAX_COMMAND_CHARS = 500;
const MAX_OUTPUT_CHARS = 12000;
const MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const MAX_COMMIT_MESSAGE_CHARS = 2000;
const READ_TIMEOUT_MS = 15000;
const WRITE_TIMEOUT_MS = 30000;
const PLAN_TTL_MS = 10 * 60 * 1000;

const READ_ONLY_GIT = new Set(['status', 'diff', 'log', 'branch', 'show', 'remote']);
const MUTATING_GIT = new Set(['add', 'commit', 'push']);
const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/~^@{}-]*$/;
const SAFE_REMOTE = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const SHELL_CHARS = new Set([';', '&', '|', '<', '>', '`', '$', '(', ')']);

const plans = new Map();
const sessions = new Map();

function tokenize(rawCommand) {
  const raw = rawCommand == null ? '' : String(rawCommand).trim();
  if (!raw) throw new AgentToolError('EMPTY_COMMAND', 'Enter a command.');
  if (raw.length > MAX_COMMAND_CHARS) {
    throw new AgentToolError('COMMAND_TOO_LONG', `Commands are limited to ${MAX_COMMAND_CHARS} characters.`);
  }
  if (/[\0\r\n]/.test(raw)) {
    throw new AgentToolError('BAD_COMMAND', 'Commands must be a single line.');
  }

  const tokens = [];
  let current = '';
  let quote = null;
  let hasContent = false;

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (quote) {
      if (char === quote) {
        quote = null;
      } else if (char === '\\' && quote === '"' && index + 1 < raw.length) {
        index += 1;
        current += raw[index];
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      hasContent = true;
      continue;
    }
    if (/\s/.test(char)) {
      if (current || hasContent) {
        tokens.push(current);
        current = '';
        hasContent = false;
      }
      continue;
    }
    if (SHELL_CHARS.has(char)) {
      throw new AgentToolError('SHELL_SYNTAX', 'Shell syntax is not supported. Run one plain command at a time.');
    }
    current += char;
    hasContent = true;
  }

  if (quote) throw new AgentToolError('BAD_COMMAND', 'That quote is not closed.');
  if (current || hasContent) tokens.push(current);
  if (tokens.length === 0) throw new AgentToolError('EMPTY_COMMAND', 'Enter a command.');
  return tokens;
}

function badArgument(message) {
  return new AgentToolError('BAD_ARGUMENT', message);
}

function checkInside(rootReal, cwdAbsolute, value) {
  const raw = value == null ? '' : String(value);
  if (raw.includes('\0')) throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  const candidate = path.resolve(cwdAbsolute, raw);
  if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }
  return resolveInside(rootReal, path.relative(rootReal, candidate), { allowMissing: true });
}

function checkPathArgs(rootReal, cwdAbsolute, args) {
  for (const arg of args) checkInside(rootReal, cwdAbsolute, arg);
}

function checkRef(value) {
  if (!SAFE_REF.test(String(value || ''))) {
    throw badArgument(`"${value}" is not a valid git reference.`);
  }
}

function checkRemote(value) {
  if (!SAFE_REMOTE.test(String(value || '')) || String(value).startsWith('-')) {
    throw badArgument(`"${value}" is not a valid remote.`);
  }
}

function parseStatusArgs(rootReal, cwdAbsolute, args) {
  const flags = new Set(['-s', '--short', '--porcelain', '--porcelain=v1', '--porcelain=v2', '-b', '--branch', '-sb']);
  const paths = [];
  for (const arg of args) {
    if (flags.has(arg)) continue;
    if (arg.startsWith('-')) throw badArgument(`git status does not allow ${arg} here.`);
    paths.push(arg);
  }
  checkPathArgs(rootReal, cwdAbsolute, paths);
}

function parseDiffArgs(rootReal, cwdAbsolute, args) {
  const flags = new Set([
    '--stat', '--shortstat', '--name-only', '--name-status', '--cached', '--staged',
    '--no-color', '--color=never', '--find-renames'
  ]);
  let paths = false;
  for (const arg of args) {
    if (arg === '--') {
      paths = true;
      continue;
    }
    if (!paths && flags.has(arg)) continue;
    if (!paths && arg.startsWith('-')) throw badArgument(`git diff does not allow ${arg} here.`);
    if (paths) checkInside(rootReal, cwdAbsolute, arg);
    else checkRef(arg);
  }
}

function parseLogArgs(rootReal, cwdAbsolute, args) {
  const flags = new Set(['--oneline', '--stat', '--decorate', '--graph', '--all', '--no-color']);
  let paths = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--') {
      paths = true;
      continue;
    }
    if (!paths && flags.has(arg)) continue;
    if (!paths && /^--max-count=\d+$/.test(arg)) continue;
    if (!paths && arg === '-n') {
      if (!/^\d+$/.test(String(args[index + 1] || ''))) throw badArgument('git log -n needs a number.');
      index += 1;
      continue;
    }
    if (!paths && /^-\d+$/.test(arg)) continue;
    if (!paths && arg.startsWith('-')) throw badArgument(`git log does not allow ${arg} here.`);
    if (paths) checkInside(rootReal, cwdAbsolute, arg);
    else checkRef(arg);
  }
}

function parseBranchArgs(args) {
  const flags = new Set(['-a', '-v', '-vv', '--all', '--list', '--show-current', '--no-color']);
  for (const arg of args) {
    if (!flags.has(arg)) throw badArgument('Only listing branches is allowed.');
  }
}

function parseShowArgs(rootReal, cwdAbsolute, args) {
  const flags = new Set(['--stat', '--oneline', '--name-only', '--name-status', '--no-patch', '--no-color']);
  let paths = false;
  for (const arg of args) {
    if (arg === '--') {
      paths = true;
      continue;
    }
    if (!paths && flags.has(arg)) continue;
    if (!paths && arg.startsWith('-')) throw badArgument(`git show does not allow ${arg} here.`);
    if (paths) checkInside(rootReal, cwdAbsolute, arg);
    else checkRef(arg);
  }
}

function parseRemoteArgs(args) {
  for (const arg of args) {
    if (arg !== '-v' && arg !== '--verbose') throw badArgument('Use git remote or git remote -v.');
  }
}

function parseAddArgs(rootReal, cwdAbsolute, args) {
  if (args.length === 0) throw badArgument('git add needs a path (or -A).');
  const flags = new Set(['-A', '--all', '-u', '--update']);
  const paths = [];
  let sawFlag = false;
  for (const arg of args) {
    if (arg === '--') continue;
    if (flags.has(arg)) {
      sawFlag = true;
      continue;
    }
    if (arg.startsWith('-')) throw badArgument(`git add does not allow ${arg}.`);
    paths.push(arg);
  }
  if (!sawFlag && paths.length === 0) throw badArgument('git add needs a path (or -A).');
  checkPathArgs(rootReal, cwdAbsolute, paths);
}

function parseCommitArgs(args) {
  let message = '';
  let sawMessage = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '-a' || arg === '--all') continue;
    if (arg === '-m' || arg === '--message' || arg === '-am' || arg === '-ma') {
      const value = args[index + 1];
      if (value == null) throw badArgument(`${arg} needs a message.`);
      message += (message ? '\n\n' : '') + value;
      sawMessage = true;
      index += 1;
      continue;
    }
    if (arg.startsWith('--message=')) {
      message += (message ? '\n\n' : '') + arg.slice('--message='.length);
      sawMessage = true;
      continue;
    }
    throw badArgument(`git commit does not allow ${arg}. Use -m "message".`);
  }
  if (!sawMessage || !message.trim()) throw badArgument('git commit needs -m "message".');
  if (message.length > MAX_COMMIT_MESSAGE_CHARS) throw badArgument('That commit message is too long.');
  return message.split('\n')[0].trim();
}

function parsePushArgs(args) {
  const refs = [];
  for (const arg of args) {
    if (arg === '-u' || arg === '--set-upstream') continue;
    if (arg.startsWith('-')) throw badArgument(`git push does not allow ${arg}.`);
    checkRemote(arg);
    refs.push(arg);
  }
  if (refs.length > 2) throw badArgument('git push takes at most a remote and a branch.');
}

function parseGit(rootReal, cwdAbsolute, args) {
  const [sub, ...rest] = args;
  if (!sub) throw badArgument('Add a git command, for example: git status --short.');
  if (sub !== sub.toLowerCase()) throw badArgument('Use lowercase git commands.');
  if (!READ_ONLY_GIT.has(sub) && !MUTATING_GIT.has(sub)) {
    throw badArgument(`git ${sub} is not available. Allowed: ${[...READ_ONLY_GIT, ...MUTATING_GIT].join(', ')}.`);
  }

  switch (sub) {
    case 'status': parseStatusArgs(rootReal, cwdAbsolute, rest); break;
    case 'diff': parseDiffArgs(rootReal, cwdAbsolute, rest); break;
    case 'log': parseLogArgs(rootReal, cwdAbsolute, rest); break;
    case 'branch': parseBranchArgs(rest); break;
    case 'show': parseShowArgs(rootReal, cwdAbsolute, rest); break;
    case 'remote': parseRemoteArgs(rest); break;
    case 'add': parseAddArgs(rootReal, cwdAbsolute, rest); break;
    case 'commit': parseCommitArgs(rest); break;
    case 'push': parsePushArgs(rest); break;
    default: break;
  }

  return {
    op: 'git',
    sub,
    args: rest,
    mutating: MUTATING_GIT.has(sub)
  };
}

function parseTokens(tokens, rootReal, cwdAbsolute) {
  const [name, ...rest] = tokens;
  switch (name.toLowerCase()) {
    case 'pwd':
      if (rest.length > 0) throw badArgument('pwd takes no arguments.');
      return { op: 'pwd', mutating: false };
    case 'cd':
      if (rest.length > 1) throw badArgument('cd takes one folder.');
      return { op: 'cd', target: rest[0] == null ? '' : rest[0], mutating: false };
    case 'ls': {
      let all = false;
      let target = '';
      for (const arg of rest) {
        if (arg === '-a' || arg === '--all') all = true;
        else if (arg.startsWith('-')) throw badArgument(`ls does not allow ${arg}.`);
        else if (target) throw badArgument('ls takes one folder.');
        else target = arg;
      }
      return { op: 'ls', all, target, mutating: false };
    }
    case 'cat':
      if (rest.length !== 1) throw badArgument('cat takes one file.');
      return { op: 'cat', target: rest[0], mutating: false };
    case 'git':
      return parseGit(rootReal, cwdAbsolute, rest);
    default:
      throw new AgentToolError('UNKNOWN_COMMAND', `"${name}" is not available. Allowed: pwd, ls, cat, cd, git.`);
  }
}

function workspaceRoot(root) {
  return resolveInside(root, '');
}

function cwdFor(root) {
  const rootReal = workspaceRoot(root);
  const saved = sessions.get(rootReal) || '';
  if (saved) {
    try {
      const absolute = resolveInside(rootReal, saved);
      if (fs.statSync(absolute).isDirectory()) {
        return { root: rootReal, relative: saved, absolute };
      }
    } catch {
      // The folder disappeared; fall back to the workspace root.
    }
    sessions.delete(rootReal);
  }
  return { root: rootReal, relative: '', absolute: rootReal };
}

function displayCwd(relative) {
  return relative ? `/${relative}` : '/';
}

function relativeCwd(rootReal, absolute) {
  return path.relative(rootReal, absolute).split(path.sep).join('/');
}

function resolveFromCwd(rootReal, cwdAbsolute, value) {
  const raw = value == null ? '' : String(value);
  if (raw.includes('\0')) throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  const candidate = raw ? path.resolve(cwdAbsolute, raw) : cwdAbsolute;
  if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) {
    throw new AgentToolError('OUTSIDE_WORKSPACE', 'That path is not inside the workspace.');
  }
  const absolute = resolveInside(rootReal, path.relative(rootReal, candidate));
  return { absolute, relative: relativeCwd(rootReal, absolute) };
}

function capOutput(raw) {
  let text = String(raw == null ? '' : raw)
    .replace(/\r\n/g, '\n')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .trimEnd();
  const truncated = text.length > MAX_OUTPUT_CHARS;
  if (truncated) text = `${text.slice(0, MAX_OUTPUT_CHARS)}\n… output truncated`;
  return { text, truncated };
}

function runGit(root, cwdAbsolute, args, timeout) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', PAGER: 'cat', LC_ALL: 'C' };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;

  return new Promise((resolve) => {
    execFile('git', ['--no-pager', ...args], {
      cwd: cwdAbsolute,
      timeout,
      maxBuffer: MAX_BUFFER_BYTES,
      env
    }, (error, stdout, stderr) => {
      const { text, truncated } = capOutput(`${stdout || ''}${stderr || ''}`);
      if (error && (error.killed || error.signal)) {
        resolve({ output: `${text}${text ? '\n' : ''}Command timed out after ${Math.round(timeout / 1000)}s.`, exitCode: 124, truncated: true });
      } else if (error) {
        resolve({
          output: text || String(error.message || 'The command failed.'),
          exitCode: typeof error.code === 'number' ? error.code : 1,
          truncated
        });
      } else {
        resolve({ output: text || '(no output)', exitCode: 0, truncated });
      }
    });
  });
}

function describePlan(parsed) {
  if (parsed.sub === 'add') return 'Stage changes';
  if (parsed.sub === 'commit') {
    const message = parseCommitArgs(parsed.args);
    return `Commit: ${message}`;
  }
  if (parsed.sub === 'push') return 'Push to remote';
  return `git ${parsed.sub}`;
}

function stagePlan(root, command, parsed) {
  const ctx = cwdFor(root);
  const plan = {
    id: `term_${crypto.randomUUID()}`,
    kind: 'terminal',
    root: ctx.root,
    cwdRelative: ctx.relative,
    command,
    sub: parsed.sub,
    args: parsed.args,
    summary: describePlan(parsed),
    preview: `$ ${command}\n(cwd: ${displayCwd(ctx.relative)})`,
    createdAt: Date.now()
  };
  plans.set(plan.id, plan);
  return publicPlan(plan);
}

function publicPlan(plan) {
  return {
    id: plan.id,
    kind: 'terminal',
    command: plan.command,
    path: plan.command,
    summary: plan.summary,
    preview: plan.preview,
    additions: 0,
    deletions: 0,
    isNew: false
  };
}

async function execute(root, parsed, command) {
  const ctx = cwdFor(root);
  if (parsed.op === 'pwd') {
    return { command, cwd: displayCwd(ctx.relative), output: displayCwd(ctx.relative), exitCode: 0, truncated: false };
  }
  if (parsed.op === 'cd') {
    const target = resolveFromCwd(ctx.root, ctx.absolute, parsed.target);
    if (!fs.statSync(target.absolute).isDirectory()) {
      throw new AgentToolError('NOT_A_DIRECTORY', 'That is not a folder.');
    }
    sessions.set(ctx.root, target.relative);
    return { command, cwd: displayCwd(target.relative), output: `Now in ${displayCwd(target.relative)}`, exitCode: 0, truncated: false };
  }
  if (parsed.op === 'ls') {
    const target = parsed.target ? resolveFromCwd(ctx.root, ctx.absolute, parsed.target) : { relative: ctx.relative, absolute: ctx.absolute };
    const listing = listFiles(ctx.root, target.relative, { includeHidden: parsed.all });
    const rows = listing.entries.map((entry) => (
      entry.type === 'dir' ? `[dir] ${entry.name}/` : `[file] ${entry.name} (${entry.size} B)`
    ));
    return {
      command,
      cwd: displayCwd(ctx.relative),
      output: rows.length ? rows.join('\n') : '(empty folder)',
      exitCode: 0,
      truncated: listing.truncated
    };
  }
  if (parsed.op === 'cat') {
    const target = resolveFromCwd(ctx.root, ctx.absolute, parsed.target);
    if (!target.relative) throw new AgentToolError('NOT_A_FILE', 'That is not a file.');
    const file = readFile(ctx.root, target.relative);
    const { text, truncated } = capOutput(file.content);
    return {
      command,
      cwd: displayCwd(ctx.relative),
      output: `${text}${file.truncated && !truncated ? '\n… file truncated' : ''}`,
      exitCode: 0,
      truncated: file.truncated || truncated
    };
  }
  if (parsed.op === 'git') {
    const result = await runGit(ctx.root, ctx.absolute, [parsed.sub, ...parsed.args], READ_TIMEOUT_MS);
    return { command, cwd: displayCwd(ctx.relative), ...result };
  }
  throw new AgentToolError('UNKNOWN_COMMAND', 'That command is not available.');
}

async function runCommand(root, rawCommand) {
  const ctx = cwdFor(root);
  const tokens = tokenize(rawCommand);
  const parsed = parseTokens(tokens, ctx.root, ctx.absolute);
  if (parsed.mutating) {
    return { kind: 'plan', plan: stagePlan(ctx.root, String(rawCommand).trim(), parsed) };
  }
  const result = await execute(ctx.root, parsed, String(rawCommand).trim());
  return { kind: 'output', ...result };
}

async function applyPlan(id, root) {
  const plan = plans.get(String(id || ''));
  if (!plan) throw new AgentToolError('PLAN_MISSING', 'That command approval is no longer available.');
  if (Date.now() - plan.createdAt > PLAN_TTL_MS) {
    plans.delete(plan.id);
    throw new AgentToolError('PLAN_EXPIRED', 'That command approval expired. Ask again to retry.');
  }

  const rootReal = workspaceRoot(root);
  if (rootReal !== plan.root) {
    plans.delete(plan.id);
    throw new AgentToolError('WORKSPACE_CHANGED', 'The workspace changed while the command was waiting for approval.');
  }

  let cwdAbsolute;
  try {
    cwdAbsolute = resolveInside(plan.root, plan.cwdRelative);
    if (!fs.statSync(cwdAbsolute).isDirectory()) throw new Error('not a folder');
  } catch {
    plans.delete(plan.id);
    throw new AgentToolError('NOT_A_DIRECTORY', 'That terminal folder no longer exists.');
  }

  plans.delete(plan.id);
  const result = await runGit(plan.root, cwdAbsolute, [plan.sub, ...plan.args], WRITE_TIMEOUT_MS);
  return {
    command: plan.command,
    cwd: displayCwd(plan.cwdRelative),
    ...result
  };
}

function discardPlan(id) {
  return plans.delete(String(id || ''));
}

function __resetForTests() {
  plans.clear();
  sessions.clear();
}

module.exports = {
  tokenize,
  parseTokens,
  runCommand,
  applyPlan,
  discardPlan,
  __resetForTests,
  MAX_COMMAND_CHARS,
  MAX_OUTPUT_CHARS,
  PLAN_TTL_MS
};
