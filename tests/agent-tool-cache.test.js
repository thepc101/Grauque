'use strict';

// Credit-efficiency audit: repeated read-only tool calls may reuse their
// cached result, but mutations must invalidate it so git status / read_file
// never returns stale data after a write, commit, or repo change.

const assert = require('assert');
global.window = {};
require('../src/renderer/js/groq-client');
const { GroqClient } = global.window;

function sse(events) {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function delta(content) {
  return { choices: [{ index: 0, delta: { content }, finish_reason: null }] };
}

function toolEvent(id, name, args) {
  return sse([
    {
      choices: [{
        index: 0,
        delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] },
        finish_reason: null
      }]
    },
    { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }
  ]);
}

function stopEvent(text) {
  return sse([delta(text), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
}

function runAgent(script, executeTool) {
  let turn = 0;
  global.fetch = async () => {
    const step = script[turn++];
    if (!step) throw new Error('unexpected request');
    return step();
  };
  return new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test', model: 'openai/gpt-oss-120b' })).streamChat({
      messages: [{ role: 'user', content: 'work' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [
          { type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } },
          { type: 'function', function: { name: 'write_file', parameters: { type: 'object' } } },
          { type: 'function', function: { name: 'terminal', parameters: { type: 'object' } } }
        ],
        executeTool,
        onToolCallStart: () => {},
        onActivity: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
}

(async () => {
  // Cache eligibility is limited to read-only calls.
  assert.strictEqual(GroqClient.isCacheableToolCall('read_file', { path: 'a.txt' }), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('list_files', {}), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('web_search', { query: 'x' }), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('read_url', { url: 'https://example.com' }), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('terminal', { command: 'git status --short' }), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('terminal', { command: 'git remote -v' }), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('terminal', { command: 'ls -a' }), true);
  assert.strictEqual(GroqClient.isCacheableToolCall('terminal', { command: 'git commit -m "x"' }), false);
  assert.strictEqual(GroqClient.isCacheableToolCall('terminal', { command: 'git remote add origin x' }), false);
  assert.strictEqual(GroqClient.isCacheableToolCall('terminal', { command: 'cd src' }), false);
  assert.strictEqual(GroqClient.isCacheableToolCall('write_file', { path: 'a.txt', content: 'x' }), false);
  assert.strictEqual(GroqClient.isCacheableToolCall('publish', { message: 'x' }), false);

  // Repeating a read-only call with identical arguments reuses the result.
  const readCalls = [];
  const readAnswer = await runAgent([
    () => toolEvent('c1', 'read_file', { path: 'a.txt' }),
    () => toolEvent('c2', 'read_file', { path: 'a.txt' }),
    () => stopEvent('Done.')
  ], async (name, args) => {
    readCalls.push([name, args]);
    return 'file contents';
  });
  assert.strictEqual(readAnswer, 'Done.');
  assert.strictEqual(readCalls.length, 1, 'repeated read_file is served from cache');

  // A mutation invalidates cached reads: git status runs again after write_file.
  const mutationCalls = [];
  const mutationAnswer = await runAgent([
    () => toolEvent('m1', 'terminal', { command: 'git status' }),
    () => toolEvent('m2', 'write_file', { path: 'a.txt', content: 'new' }),
    () => toolEvent('m3', 'terminal', { command: 'git status' }),
    () => stopEvent('Updated.')
  ], async (name, args) => {
    mutationCalls.push([name, args]);
    return name === 'terminal' ? `status-${mutationCalls.filter(([n]) => n === 'terminal').length}` : 'written';
  });
  assert.strictEqual(mutationAnswer, 'Updated.');
  assert.deepStrictEqual(mutationCalls.map(([name]) => name), ['terminal', 'write_file', 'terminal']);
  assert.strictEqual(mutationCalls.filter(([name]) => name === 'terminal').length, 2, 'git status reruns after write_file');

  // Mutating tools are never cached; a deliberate retry still executes.
  const writeCalls = [];
  const writeAnswer = await runAgent([
    () => toolEvent('w1', 'write_file', { path: 'a.txt', content: 'v1' }),
    () => toolEvent('w2', 'write_file', { path: 'a.txt', content: 'v1' }),
    () => stopEvent('Written twice.')
  ], async (name, args) => {
    writeCalls.push([name, args]);
    return 'ok';
  });
  assert.strictEqual(writeAnswer, 'Written twice.');
  assert.strictEqual(writeCalls.length, 2, 'write_file is not served from cache');

  console.log('agent-tool-cache: ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
