const assert = require('assert');
global.window = {};
require('../src/renderer/js/agent-runtime');
const { toolSpecs, createToolExecutor, createApprovalGate, formatActivitySummary } = global.window.AgentRuntime;

(async () => {
  const names = (options) => toolSpecs(options).map((tool) => tool.function.name);
  assert.deepStrictEqual(names({ webEnabled: true, hasWorkspace: false }), ['web_search', 'read_url', 'open_url']);
  assert.deepStrictEqual(names({ webEnabled: false, hasWorkspace: true }), ['list_files', 'read_file', 'open_file', 'write_file', 'edit_file']);
  assert.strictEqual(names({ webEnabled: true, hasWorkspace: true }).length, 8);

  const calls = [];
  const activity = [];
  const api = {
    webSearch: async (query) => [
      { title: 'One', url: 'https://one.example/a', domain: 'one.example', snippet: 'first', page: 'body' }
    ],
    agentReadUrl: async (url) => ({ ok: true, value: { title: 'Page', url, content: 'text', truncated: false } }),
    agentPlanWrite: async (payload) => ({ ok: true, value: { id: 'plan_1', path: payload.path, summary: payload.summary, diff: { text: '+new' }, additions: 1, deletions: 0, isNew: true } }),
    agentApplyPlan: async ({ id }) => ({ ok: true, value: { path: 'index.html', bytes: 12, additions: 1, deletions: 0 } }),
    agentDiscardPlan: async ({ id }) => { calls.push(`discard:${id}`); return { ok: true }; }
  };
  const executor = createToolExecutor({ api, requestApproval: async () => false, onActivity: (entry) => activity.push(entry) });

  const web = await executor('web_search', { query: 'groq tools' });
  assert(web.includes('One') && web.includes('https://one.example/a'));
  assert.strictEqual(activity[0].sources[0].url, 'https://one.example/a');

  const declined = await executor('write_file', { path: 'index.html', content: '<h1>x</h1>', summary: 'Page' });
  assert(declined.includes('declined'));
  assert(calls.includes('discard:plan_1'), 'declined plan is discarded');
  assert(!activity.some((entry) => entry.kind === 'write'), 'no write activity on decline');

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
