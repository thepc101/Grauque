// A deliberately small terminal for the agent: no shell, no arbitrary programs.
// Commands run inside the chosen workspace, and anything that changes git state
// is staged as an approval plan first.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');
const { AgentToolError, listFiles, readFile, resolveInside } = require('./agent-tools');

const MAX_COMMAND_CHARS = 500;
const MAX_OUTPUT_CHARS = 12000;
const MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const MAX_COMMIT_MESSAGE_CHARS = 2000;
const READ_TIMEOUT_MS = 15000;
const WRITE_TIMEOUT_MS = 30000;
const CLONE_TIMEOUT_MS = 120000;
const GH_TIMEOUT_MS = 120000;
const PLAN_TTL_MS = 10 * 60 * 1000;

const READ_ONLY_GIT = new Set(['status', 'diff', 'log', 'branch', 'show', 'remote']);
const MUTATING_GIT = new Set(['add', 'commit', 'push', 'clone', 'init', 'pull', 'checkout']);
const SAFE_GH_REPO = /^(?:[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/~^@{}-]*$/;
const SAFE_REMOTE = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const SHELL_CHARS = new Set([';', '&', '|', '<', '>', '`', '$', '(', ')']);

const plans = new Map();
const sessions = new Map();

function pruneExpiredPlans(now = Date.now()) {
  for (const [planId, plan] of plans) {
    if (now - plan.createdAt > PLAN_TTL_MS) plans.delete(planId);
  }
}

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
  if (args.length === 0) return { mutating: false };
  if (args.every((arg) => arg === '-v' || arg === '--verbose')) return { mutating: false };
  const [action, name, url, ...extra] = args;
  if (action !== 'add' && action !== 'set-url') {
    throw badArgument('Use git remote -v, git remote add <name> <url>, or git remote set-url <name> <url>.');
  }
  if (!name || !url || extra.length > 0) throw badArgument(`git remote ${action} takes a name and URL.`);
  checkRemote(name);
  if (!isCloneUrl(url)) throw badArgument('Remote URLs must be https://, ssh://, or git@host:folder.');
  return { mutating: true };
}

function parseInitArgs(args) {
  if (args.length === 0) return;
  if ((args[0] === '-b' || args[0] === '--initial-branch') && args.length === 2) {
    checkRef(args[1]);
    return;
  }
  throw badArgument('git init takes no arguments or -b <branch>.');
}

function parsePullArgs(args) {
  const refs = [];
  for (const arg of args) {
    if (arg === '--ff-only') continue;
    if (arg.startsWith('-')) throw badArgument(`git pull does not allow ${arg} here.`);
    refs.push(arg);
  }
  if (refs.length > 2) throw badArgument('git pull takes at most a remote and a branch.');
  if (refs[0]) checkRemote(refs[0]);
  if (refs[1]) checkRef(refs[1]);
}

function parseCheckoutArgs(args) {
  if (args[0] === '-b') {
    if (args.length !== 2) throw badArgument('git checkout -b needs one branch name.');
    checkRef(args[1]);
    return;
  }
  if (args.length !== 1 || args[0].startsWith('-')) {
    throw badArgument('Use git checkout -b <branch> or git checkout <branch>.');
  }
  checkRef(args[0]);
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

// Clone only accepts real git transports. file:// and ext:: can read local
// paths outside the workspace, so they are never allowed.
function isCloneUrl(value) {
  const url = String(value || '');
  if (!url || url.length > 500 || /[\0\r\n\s]/.test(url) || url.startsWith('-')) return false;
  if (/^https:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  if (/^ssh:\/\//i.test(url)) {
    try {
      return Boolean(new URL(url).hostname);
    } catch {
      return false;
    }
  }
  return /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._~/-]+$/.test(url);
}

function cloneFolderName(url) {
  const cleaned = String(url).replace(/\/+$/, '').replace(/\.git$/i, '');
  const base = cleaned.split(/[/:]/).filter(Boolean).pop() || 'repository';
  const safe = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+/, '').slice(0, 80);
  return safe || 'repository';
}

function parseCloneArgs(rootReal, cwdAbsolute, args) {
  if (args.length < 1 || args.length > 2) {
    throw badArgument('git clone takes a repository URL and an optional folder.');
  }
  const url = String(args[0] || '');
  if (!isCloneUrl(url)) {
    throw badArgument('Clone only supports https://, ssh://, or git@host:folder URLs.');
  }
  const folder = args[1] == null || args[1] === '' ? cloneFolderName(url) : String(args[1]);
  if (folder.startsWith('-') || /[\0\r\n]/.test(folder)) throw badArgument('That clone folder is not valid.');
  if (folder === '.' || folder === './') throw badArgument('Name a folder for the clone.');
  const target = resolveFromCwd(rootReal, cwdAbsolute, folder);
  if (!target.relative) throw badArgument('Name a folder for the clone.');
  return { sub: 'clone', url, dest: path.relative(cwdAbsolute, target.absolute) };
}

function parseGit(rootReal, cwdAbsolute, args) {
  const [sub, ...rest] = args;
  if (!sub) throw badArgument('Add a git command, for example: git status --short.');
  if (sub !== sub.toLowerCase()) throw badArgument('Use lowercase git commands.');
  if (!READ_ONLY_GIT.has(sub) && !MUTATING_GIT.has(sub)) {
    throw badArgument(`git ${sub} is not available. Allowed: ${[...READ_ONLY_GIT, ...MUTATING_GIT].join(', ')}.`);
  }

  let remoteMutating = false;
  switch (sub) {
    case 'status': parseStatusArgs(rootReal, cwdAbsolute, rest); break;
    case 'diff': parseDiffArgs(rootReal, cwdAbsolute, rest); break;
    case 'log': parseLogArgs(rootReal, cwdAbsolute, rest); break;
    case 'branch': parseBranchArgs(rest); break;
    case 'show': parseShowArgs(rootReal, cwdAbsolute, rest); break;
    case 'remote': remoteMutating = parseRemoteArgs(rest).mutating; break;
    case 'add': parseAddArgs(rootReal, cwdAbsolute, rest); break;
    case 'commit': parseCommitArgs(rest); break;
    case 'push': parsePushArgs(rest); break;
    case 'init': parseInitArgs(rest); break;
    case 'pull': parsePullArgs(rest); break;
    case 'checkout': parseCheckoutArgs(rest); break;
    case 'clone': {
      const clone = parseCloneArgs(rootReal, cwdAbsolute, rest);
      return {
        op: 'git',
        sub: 'clone',
        url: clone.url,
        dest: clone.dest,
        args: [clone.url, clone.dest],
        mutating: true
      };
    }
    default: break;
  }

  return {
    op: 'git',
    sub,
    args: rest,
    mutating: MUTATING_GIT.has(sub) || remoteMutating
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

function gitEnv(root, extra = {}) {
  const env = { ...process.env, ...extra, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', PAGER: 'cat', LC_ALL: 'C' };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  // Without a ceiling, a workspace inside another git folder (for example a
  // project under a home directory that happens to be a repo) reports and
  // commits against the parent repo. Stop discovery before the parent.
  if (root) {
    try {
      const rootReal = workspaceRoot(root);
      const parent = path.dirname(rootReal);
      if (parent && parent !== rootReal) {
        env.GIT_CEILING_DIRECTORIES = parent;
      }
    } catch (_) {
      // Invalid workspace is reported by the actual command.
    }
  }
  return env;
}

function runGit(root, cwdAbsolute, args, timeout) {
  const env = gitEnv(root);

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

function runProgram(root, file, args, cwdAbsolute, timeout) {
  const env = gitEnv(root, { GH_PROMPT_DISABLED: '1', GH_PAGER: 'cat' });
  return new Promise((resolve) => {
    execFile(file, args, {
      cwd: cwdAbsolute,
      timeout,
      maxBuffer: MAX_BUFFER_BYTES,
      env
    }, (error, stdout, stderr) => {
      const { text, truncated } = capOutput(`${stdout || ''}${stderr || ''}`);
      if (error && error.code === 'ENOENT') {
        resolve({
          output: `${file} is not installed. Install GitHub CLI (gh) and sign in, or add a remote and use publish.`,
          exitCode: 127,
          truncated: false
        });
      } else if (error && (error.killed || error.signal)) {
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

function displayCommand(file, args) {
  return [file, ...args.map((arg) => (
    /^[A-Za-z0-9_.,:=/@%+-]+$/.test(arg) ? arg : JSON.stringify(arg)
  ))].join(' ');
}

function describePlan(parsed) {
  if (parsed.sub === 'add') return 'Stage changes';
  if (parsed.sub === 'commit') {
    const message = parseCommitArgs(parsed.args);
    return `Commit: ${message}`;
  }
  if (parsed.sub === 'push') return 'Push to remote';
  if (parsed.sub === 'clone') return 'Clone repository';
  if (parsed.sub === 'init') return 'Initialize repository';
  if (parsed.sub === 'pull') return 'Pull changes';
  if (parsed.sub === 'remote') return `${parsed.args[0] === 'set-url' ? 'Update' : 'Add'} remote ${parsed.args[1]}`;
  if (parsed.sub === 'checkout') {
    return parsed.args[0] === '-b' ? `Create branch ${parsed.args[1]}` : `Switch to ${parsed.args[0]}`;
  }
  return `git ${parsed.sub}`;
}

function planTitle(parsed) {
  if (parsed.sub === 'clone') return 'Clone repository';
  return '';
}

function stagePlan(root, command, parsed) {
  pruneExpiredPlans();
  const ctx = cwdFor(root);
  const plan = {
    id: `term_${crypto.randomUUID()}`,
    kind: 'terminal',
    root: ctx.root,
    cwdRelative: ctx.relative,
    command,
    sub: parsed.sub,
    args: parsed.args,
    title: planTitle(parsed),
    approveLabel: parsed.sub === 'clone' ? 'Clone' : '',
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
    title: plan.title || '',
    compact: Boolean(plan.compact),
    approveLabel: plan.approveLabel || '',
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
    let stat;
    try {
      stat = fs.statSync(target.absolute);
    } catch {
      throw new AgentToolError('NOT_A_DIRECTORY', 'That folder does not exist.');
    }
    if (!stat.isDirectory()) {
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

function normalizePublishMessage(value) {
  const message = String(value == null ? '' : value).replace(/\r\n/g, '\n').trim();
  if (!message) throw badArgument('Publish needs a commit message.');
  if (message.length > MAX_COMMIT_MESSAGE_CHARS) throw badArgument('That commit message is too long.');
  return (message.split('\n').find((line) => line.trim()) || '').trim();
}

// One approval for the everyday git flow: stage everything, commit, push.
function readOriginUrl(root, cwdAbsolute) {
  try {
    return execFileSync('git', ['--no-pager', 'remote', 'get-url', 'origin'], {
      cwd: cwdAbsolute,
      timeout: 5000,
      encoding: 'utf8',
      env: gitEnv(root),
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch {
    return '';
  }
}

function readStatusSnapshot(root, cwdAbsolute) {
  try {
    const output = execFileSync('git', ['--no-pager', 'status', '--short'], {
      cwd: cwdAbsolute,
      timeout: 5000,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER_BYTES,
      env: gitEnv(root),
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return capOutput(output).text;
  } catch {
    return null;
  }
}

function workspaceTreeSnapshot(directory) {
  const records = [];
  const maxEntries = 2000;
  let truncated = false;
  const visit = (absolute, relative) => {
    if (truncated) return;
    let entries;
    try {
      entries = fs.readdirSync(absolute, { withFileTypes: true });
    } catch {
      records.push(`${relative || '.'}\tunreadable`);
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (records.length >= maxEntries) {
        truncated = true;
        break;
      }
      if (entry.name === '.git') continue;
      const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
      const childAbsolute = path.join(absolute, entry.name);
      if (entry.isSymbolicLink()) {
        records.push(`${childRelative}\tlink`);
      } else if (entry.isDirectory()) {
        records.push(`${childRelative}\tdir`);
        visit(childAbsolute, childRelative);
      } else if (entry.isFile()) {
        let stat = null;
        try { stat = fs.statSync(childAbsolute); } catch { /* raced away */ }
        records.push(`${childRelative}\tfile\t${stat ? stat.size : 0}\t${stat ? stat.mtimeMs : 0}`);
      }
    }
  };
  visit(directory, '');
  const digest = crypto.createHash('sha256')
    .update(`${truncated ? 'truncated\n' : ''}${records.sort().join('\n')}`)
    .digest('hex');
  return digest;
}

function planPublish(root, options = {}) {
  pruneExpiredPlans();
  const ctx = cwdFor(root);
  const message = normalizePublishMessage(options.message);
  const quoted = JSON.stringify(message);
  const command = `git add -A && git commit -m ${quoted} && git push -u origin HEAD`;
  const lines = [
    '$ git add -A',
    `$ git commit -m ${quoted}`,
    '$ git push -u origin HEAD',
    `(cwd: ${displayCwd(ctx.relative)})`
  ];
  const statusText = readStatusSnapshot(ctx.root, ctx.absolute);
  const remoteOrigin = readOriginUrl(ctx.root, ctx.absolute);
  if (statusText === null) {
    lines.push('', 'Git status is unavailable; publish will report the error.');
  } else if (statusText) {
    lines.push('', `Changes to publish:\n${statusText}`);
  } else {
    lines.push('', 'No changes yet; publish will push any existing commits.');
  }

  const plan = {
    id: `term_${crypto.randomUUID()}`,
    kind: 'terminal',
    action: 'publish',
    root: ctx.root,
    cwdRelative: ctx.relative,
    command,
    title: 'Commit & push',
    compact: true,
    approveLabel: 'Commit & push',
    summary: `Commit & push: ${message}`,
    preview: lines.join('\n'),
    message,
    previewStatus: statusText,
    remoteOrigin,
    createdAt: Date.now()
  };
  plans.set(plan.id, plan);
  return publicPlan(plan);
}

async function runPublish(plan, cwdAbsolute) {
  // The approval preview is bound to the exact changes and remote the user saw.
  const statusNow = readStatusSnapshot(plan.root, cwdAbsolute);
  if (statusNow !== plan.previewStatus) {
    throw new AgentToolError('CONFLICT', 'The workspace changes changed after the preview. Ask again to review and approve.');
  }
  const originNow = readOriginUrl(plan.root, cwdAbsolute);
  if (!originNow) {
    throw new AgentToolError('NO_REMOTE', 'Add an origin remote before publishing.');
  }
  if (originNow !== plan.remoteOrigin) {
    throw new AgentToolError('CONFLICT', 'The origin remote changed after the preview. Ask again to review and approve.');
  }

  const sections = [];
  const add = await runGit(plan.root, cwdAbsolute, ['add', '-A'], WRITE_TIMEOUT_MS);
  sections.push({ label: '$ git add -A', result: add });
  if (add.exitCode !== 0) return publishResult(plan, sections, add.exitCode);

  const commitArgs = ['commit', '-m', plan.message];
  const commit = await runGit(plan.root, cwdAbsolute, commitArgs, WRITE_TIMEOUT_MS);
  sections.push({ label: `$ git commit -m ${JSON.stringify(plan.message)}`, result: commit });
  const nothingToCommit = commit.exitCode !== 0 &&
    /nothing to commit|no changes added|empty commit/i.test(commit.output);
  if (commit.exitCode !== 0 && !nothingToCommit) return publishResult(plan, sections, commit.exitCode);

  const push = await runGit(plan.root, cwdAbsolute, ['push', '-u', 'origin', 'HEAD'], WRITE_TIMEOUT_MS);
  sections.push({ label: '$ git push -u origin HEAD', result: push });
  return publishResult(plan, sections, push.exitCode);
}

function publishResult(plan, sections, exitCode) {
  const { text, truncated } = capOutput(
    sections.map(({ label, result }) => `${label}\n${result.output}`).join('\n\n')
  );
  return {
    command: plan.command,
    cwd: displayCwd(plan.cwdRelative),
    output: text,
    exitCode,
    truncated: truncated || sections.some(({ result }) => result.truncated)
  };
}

function planCreateRepo(root, options = {}) {
  pruneExpiredPlans();
  const ctx = cwdFor(root);
  const name = String(options.name == null ? '' : options.name).trim();
  if (!SAFE_GH_REPO.test(name)) throw badArgument('Use a repository name like my-app or owner/my-app.');
  const visibility = String(options.visibility == null || options.visibility === '' ? 'private' : options.visibility).toLowerCase();
  if (visibility !== 'public' && visibility !== 'private') throw badArgument('Choose public or private visibility.');
  const description = String(options.description == null ? '' : options.description).replace(/[\r\n]+/g, ' ').trim();
  if (description.length > 200) throw badArgument('That repository description is too long.');
  const message = normalizePublishMessage(options.message == null || options.message === '' ? 'Initial commit' : options.message);

  const origin = readOriginUrl(ctx.root, ctx.absolute);
  if (origin) throw new AgentToolError('REMOTE_EXISTS', 'This folder already has an origin remote. Use publish instead.');
  const filesHash = workspaceTreeSnapshot(ctx.absolute);

  const ghArgs = ['repo', 'create', name, `--${visibility}`];
  if (description) ghArgs.push('--description', description);
  ghArgs.push('--source=.', '--remote=origin', '--push');
  const ghCommand = displayCommand('gh', ghArgs);
  const lines = [
    '$ git init',
    '$ git add -A',
    `$ git commit -m ${JSON.stringify(message)}`,
    `$ ${ghCommand}`,
    `(cwd: ${displayCwd(ctx.relative)})`
  ];
  const status = readStatusSnapshot(ctx.root, ctx.absolute) || '';
  lines.push('', status ? `Files to publish:\n${status}` : 'All files in this folder will be added.');

  const plan = {
    id: `term_${crypto.randomUUID()}`,
    kind: 'terminal',
    action: 'create-repo',
    root: ctx.root,
    cwdRelative: ctx.relative,
    command: ghCommand,
    title: 'Create GitHub repo',
    compact: true,
    approveLabel: 'Create & push',
    summary: `Create GitHub repo & push: ${name} (${visibility})`,
    preview: lines.join('\n'),
    name,
    visibility,
    description,
    message,
    filesHash,
    remoteOrigin: '',
    createdAt: Date.now()
  };
  plans.set(plan.id, plan);
  return publicPlan(plan);
}

async function runCreateRepo(plan, cwdAbsolute) {
  const originNow = readOriginUrl(plan.root, cwdAbsolute);
  if (originNow !== plan.remoteOrigin) {
    throw new AgentToolError('CONFLICT', 'An origin remote appeared after the preview. Ask again to review and approve.');
  }
  const filesNow = workspaceTreeSnapshot(cwdAbsolute);
  if (filesNow !== plan.filesHash) {
    throw new AgentToolError('CONFLICT', 'Files changed after the preview. Ask again to review and approve.');
  }

  const sections = [];
  let top = null;
  try {
    top = await runGit(plan.root, cwdAbsolute, ['rev-parse', '--show-toplevel'], READ_TIMEOUT_MS);
  } catch {
    top = null;
  }
  let atRoot = false;
  if (top && top.exitCode === 0) {
    try {
      atRoot = fs.realpathSync(path.resolve(top.output.trim())) === fs.realpathSync(cwdAbsolute);
    } catch {
      atRoot = false;
    }
  }
  if (!atRoot) {
    const init = await runGit(plan.root, cwdAbsolute, ['init'], WRITE_TIMEOUT_MS);
    sections.push({ label: '$ git init', result: init });
    if (init.exitCode !== 0) return publishResult(plan, sections, init.exitCode);
  }

  const add = await runGit(plan.root, cwdAbsolute, ['add', '-A'], WRITE_TIMEOUT_MS);
  sections.push({ label: '$ git add -A', result: add });
  if (add.exitCode !== 0) return publishResult(plan, sections, add.exitCode);

  const status = await runGit(plan.root, cwdAbsolute, ['status', '--porcelain'], READ_TIMEOUT_MS);
  const head = await runGit(plan.root, cwdAbsolute, ['rev-parse', '--verify', 'HEAD'], READ_TIMEOUT_MS);
  const statusText = status.exitCode === 0 ? status.output.trim() : '';
  const hasChanges = Boolean(statusText) && statusText !== '(no output)';
  if (hasChanges || head.exitCode !== 0) {
    const commitArgs = ['commit', '-m', plan.message];
    if (!hasChanges) commitArgs.push('--allow-empty');
    const commit = await runGit(plan.root, cwdAbsolute, commitArgs, WRITE_TIMEOUT_MS);
    sections.push({ label: `$ git commit -m ${JSON.stringify(plan.message)}`, result: commit });
    if (commit.exitCode !== 0) return publishResult(plan, sections, commit.exitCode);
  }

  const ghArgs = ['repo', 'create', plan.name, `--${plan.visibility}`];
  if (plan.description) ghArgs.push('--description', plan.description);
  ghArgs.push('--source=.', '--remote=origin', '--push');
  const gh = await runProgram(plan.root, 'gh', ghArgs, cwdAbsolute, GH_TIMEOUT_MS);
  sections.push({ label: `$ ${displayCommand('gh', ghArgs)}`, result: gh });
  return publishResult(plan, sections, gh.exitCode);
}

function takePlan(id, root) {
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
  return { plan, cwdAbsolute };
}

async function applyPlan(id, root) {
  const { plan, cwdAbsolute } = takePlan(id, root);
  if (plan.action === 'publish') return runPublish(plan, cwdAbsolute);
  if (plan.action === 'create-repo') return runCreateRepo(plan, cwdAbsolute);

  const timeout = plan.sub === 'clone' || plan.sub === 'pull' ? CLONE_TIMEOUT_MS : WRITE_TIMEOUT_MS;
  const result = await runGit(plan.root, cwdAbsolute, [plan.sub, ...plan.args], timeout);
  if (plan.sub === 'clone' && result.exitCode === 0) {
    try {
      const cloned = path.resolve(cwdAbsolute, plan.args[1]);
      sessions.set(plan.root, relativeCwd(plan.root, cloned));
    } catch {
      // The clone still succeeded; only the remembered folder is skipped.
    }
  }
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
  planPublish,
  planCreateRepo,
  applyPlan,
  discardPlan,
  __resetForTests,
  MAX_COMMAND_CHARS,
  MAX_OUTPUT_CHARS,
  PLAN_TTL_MS
};
