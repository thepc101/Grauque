const assert = require('assert');
global.window = {};
require('../src/renderer/js/agent-runtime');
const { toolSpecs, createToolExecutor, createApprovalGate, formatActivitySummary } = global.window.AgentRuntime;

(async () => {
  const names = (options) => toolSpecs(options).map((tool) => tool.function.name);
  assert.deepStrictEqual(names({ webEnabled: true, hasWorkspace: false }), ['web_search', 'read_url', 'open_url']);
  assert.deepStrictEqual(names({ webEnabled: false, hasWorkspace: true }), ['list_files', 'read_file', 'open_file', 'write_file', 'edit_file', 'delete_file', 'terminal', 'publish', 'create_repo']);
  assert.strictEqual(names({ webEnabled: true, hasWorkspace: true }).length, 12);
  const allSchemas = toolSpecs({ webEnabled: true, hasWorkspace: true });
  assert(JSON.stringify(allSchemas).length < 4600, 'agent tool schemas stay compact per round');

  const calls = [];
  const activity = [];
  const api = {
    webSearch: async (query) => [
      { title: 'One', url: 'https://one.example/a', domain: 'one.example', snippet: 'first', page: 'body' }
    ],
    agentReadUrl: async (url) => ({ ok: true, value: { title: 'Page', url, content: 'text', truncated: false } }),
    agentPlanWrite: async (payload) => ({ ok: true, value: { id: 'plan_1', path: payload.path, summary: payload.summary, diff: { text: '+new' }, additions: 1, deletions: 0, isNew: true } }),
    agentPlanDelete: async (payload) => ({ ok: true, value: { id: 'del_1', kind: 'delete', path: payload.path, summary: payload.summary, diff: { text: '-old' }, additions: 0, deletions: 1, isNew: false } }),
    agentApplyPlan: async ({ id }) => ({ ok: true, value: { path: id === 'del_1' ? 'old.txt' : 'index.html', bytes: 12, additions: 1, deletions: 0 } }),
    agentDiscardPlan: async ({ id }) => { calls.push(`discard:${id}`); return { ok: true }; },
    agentTerminal: async ({ command }) => {
      if (command.startsWith('git add')) {
        return { ok: true, value: { kind: 'plan', plan: { id: 'term_1', kind: 'terminal', command, path: command, summary: 'Stage changes', preview: `$ ${command}` } } };
      }
      return { ok: true, value: { kind: 'output', command, cwd: '/', output: 'clean', exitCode: 0 } };
    },
    agentTerminalApply: async ({ id }) => ({ ok: true, value: { command: 'git add .', cwd: '/', output: 'staged', exitCode: 0 } }),
    agentTerminalDiscard: async ({ id }) => { calls.push(`terminal-discard:${id}`); return { ok: true, value: true }; },
    agentPublish: async ({ message }) => ({
      ok: true,
      value: {
        kind: 'plan',
        plan: {
          id: 'pub_1',
          kind: 'terminal',
          command: `git add -A && git commit -m "${message}" && git push -u origin HEAD`,
          path: 'Commit & push',
          title: 'Commit & push',
          summary: `Commit & push: ${message}`,
          preview: '$ git add -A\n$ git commit -m "release"'
        }
      }
    }),
    agentCreateRepo: async ({ name }) => ({
      ok: true,
      value: {
        kind: 'plan',
        plan: {
          id: 'repo_1',
          kind: 'terminal',
          command: `gh repo create ${name} --private --source=. --remote=origin --push`,
          path: 'Create GitHub repo',
          title: 'Create GitHub repo',
          summary: `Create GitHub repo & push: ${name} (private)`,
          preview: '$ gh repo create'
        }
      }
    })
  };
  const executor = createToolExecutor({ api, requestApproval: async () => false, onActivity: (entry) => activity.push(entry) });

  const web = await executor('web_search', { query: 'groq tools' });
  assert(web.includes('One') && web.includes('https://one.example/a'));
  assert.strictEqual(activity[0].sources[0].url, 'https://one.example/a');

  const declined = await executor('write_file', { path: 'index.html', content: '<h1>x</h1>', summary: 'Page' });
  assert(declined.includes('declined'));
  assert(calls.includes('discard:plan_1'), 'declined plan is discarded');
  assert(!activity.some((entry) => entry.kind === 'write'), 'no write activity on decline');

  const readOnly = await executor('terminal', { command: 'git status --short' });
  assert(readOnly.includes('clean') && readOnly.includes('exit 0'));
  const declinedTerminal = await executor('terminal', { command: 'git add .' });
  assert(declinedTerminal.includes('declined'));
  assert(calls.includes('terminal-discard:term_1'), 'declined terminal plan is discarded');

  const allowedExecutor = createToolExecutor({ api, requestApproval: async () => true, onActivity: (entry) => activity.push(entry) });
  const allowedTerminal = await allowedExecutor('terminal', { command: 'git add .' });
  assert(allowedTerminal.includes('staged') && allowedTerminal.includes('git add .'));
  assert(activity.some((entry) => entry.kind === 'terminal' && entry.detail.includes('/')), 'terminal activity is recorded');

  const declinedPublish = await executor('publish', { message: 'release' });
  assert(declinedPublish.includes('declined'));
  assert(calls.includes('terminal-discard:pub_1'), 'declined publish is discarded');
  const allowedPublish = await allowedExecutor('publish', { message: 'release' });
  assert(allowedPublish.includes('staged'), 'publish applies through the terminal plan');
  assert(activity.some((entry) => entry.kind === 'terminal' && entry.detail.includes('/')), 'publish activity is recorded');

  const declinedDelete = await executor('delete_file', { path: 'old.txt', summary: 'Remove old file' });
  assert(declinedDelete.includes('declined'));
  assert(calls.includes('discard:del_1'), 'declined delete is discarded');
  const allowedDelete = await allowedExecutor('delete_file', { path: 'old.txt', summary: 'Remove old file' });
  assert(allowedDelete.includes('Deleted old.txt'), 'delete applies through the write plan');
  assert(activity.some((entry) => entry.kind === 'write' && entry.label === 'Deleted old.txt'), 'delete activity is recorded');

  const declinedRepo = await executor('create_repo', { name: 'ship-app' });
  assert(declinedRepo.includes('declined'));
  assert(calls.includes('terminal-discard:repo_1'), 'declined repo creation is discarded');
  const allowedRepo = await allowedExecutor('create_repo', { name: 'ship-app' });
  assert(allowedRepo.includes('staged'), 'repo creation applies through the terminal plan');

  // Long terminal/model output is bounded so it does not exhaust Groq's TPM.
  const longExecutor = createToolExecutor({
    api: {
      agentTerminal: async ({ command }) => ({
        ok: true,
        value: { command, cwd: '/', output: 'x'.repeat(5000), exitCode: 0 }
      })
    },
    requestApproval: async () => true,
    onActivity: () => {}
  });
  const boundedTerminal = await longExecutor('terminal', { command: 'git log' });
  assert(boundedTerminal.length <= 2460, 'terminal result sent to the model is bounded');
  assert(boundedTerminal.includes('truncated'));

  const gate = createApprovalGate();
  let shown = 0;
  const pending = gate.request({ id: 'p2', path: 'a.txt' }, (plan, resolve) => {
    shown += 1;
    assert.strictEqual(plan.id, 'p2');
    setTimeout(() => resolve(true), 0);
  });
  assert.strictEqual(gate.pendingPlan().id, 'p2');
  assert.strictEqual(await pending, true);
  assert.strictEqual(gate.resolve(false), false, 'a resolved gate cannot resolve twice');
  assert.strictEqual(shown, 1);
  assert.strictEqual(gate.decline(), false);
  assert.strictEqual(formatActivitySummary([{}, {}, {}], 6200), 'Worked for 6s · 3 steps');
  console.log('agent-runtime: ok');
})().catch((error) => { console.error(error); process.exit(1); });
