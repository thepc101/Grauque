const assert = require('assert');
global.window = {};
require('../src/renderer/js/groq-client');
const { GroqClient } = global.window;

assert.strictEqual(GroqClient.needsVisionFor([{ role: 'user', content: 'hello' }]), false);
assert.strictEqual(GroqClient.needsVisionFor([{ role: 'user', content: 'describe', imageUrl: 'data:x' }]), true);
assert.strictEqual(GroqClient.needsVisionFor([
  { role: 'user', content: 'see this', imageUrl: 'data:x' },
  { role: 'assistant', content: 'A chart.' },
  { role: 'user', content: 'summarize the chart' }
]), true);
assert.strictEqual(GroqClient.needsVisionFor([
  { role: 'user', content: 'see this', imageUrl: 'data:x' },
  { role: 'assistant', content: 'A chart.' },
  { role: 'user', content: 'write a README' }
]), false, 'old image does not force vision forever');

const calls = GroqClient.accumulateToolCallDelta([], [
  { index: 0, id: 'call_1', type: 'function', function: { name: 'write_file', arguments: '{"path":' } }
]);
GroqClient.accumulateToolCallDelta(calls, [
  { index: 0, function: { arguments: '"index.html","content":"hi"}' } }
]);
assert.strictEqual(calls[0].id, 'call_1');
assert.strictEqual(calls[0].function.name, 'write_file');
assert.deepStrictEqual(GroqClient.parseToolCallArguments(calls[0]), { path: 'index.html', content: 'hi' });
assert.throws(() => GroqClient.parseToolCallArguments({ function: { arguments: '{bad' } }), /arguments/i);
assert.deepStrictEqual(GroqClient.parseToolCallArguments({ function: { arguments: '' } }), {});
console.log('groq-agent helpers: ok');

const memorySettings = {
  memories: [
    { text: 'Uses a 13-inch MacBook', category: 'context', createdAt: 1 },
    { text: 'Prefers code first', category: 'preference', createdAt: 2 },
    { text: 'Name is Alex', category: 'identity', createdAt: 3 }
  ]
};
const memoryPrompt = new GroqClient(() => memorySettings).buildSystemPrompt(memorySettings);
assert(memoryPrompt.includes('[User profile & persistent memory]'));
assert(memoryPrompt.indexOf('Name is Alex') < memoryPrompt.indexOf('Prefers code first'));
assert(memoryPrompt.indexOf('Prefers code first') < memoryPrompt.indexOf('Uses a 13-inch MacBook'));

const manyMemories = {
  memories: Array.from({ length: 40 }, (_, i) => ({
    text: `Memory fact ${i}`,
    category: 'context',
    createdAt: i
  }))
};
const cappedPrompt = new GroqClient(() => manyMemories).buildSystemPrompt(manyMemories);
assert.strictEqual((cappedPrompt.match(/Memory fact /g) || []).length, 30, 'injection caps at 30 items');
assert(cappedPrompt.length < 4000, 'injection stays compact');
console.log('memory injection: ok');

function sse(events) {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
function delta(content) { return { choices: [{ index: 0, delta: { content }, finish_reason: null }] }; }

(async () => {
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return sse([
        { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'web_search', arguments: '{"query":"groq"}' } }] }, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }
      ]);
    }
    return sse([delta('The answer is [1].'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const executed = [];
  const client = new GroqClient(() => ({ apiKey: 'test', model: 'openai/gpt-oss-120b', temperature: 0.7, maxTokens: 4096 }));
  const done = await new Promise((resolve, reject) => {
    client.streamChat({
      messages: [{ role: 'user', content: 'search groq' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [{ type: 'function', function: { name: 'web_search', description: 'search', parameters: { type: 'object', properties: { query: { type: 'string' } } } } }],
        executeTool: async (name, args) => { executed.push([name, args]); return '1. Groq\nhttps://groq.com'; },
        onActivity: () => {},
        onToolCallStart: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
  assert.deepStrictEqual(executed, [['web_search', { query: 'groq' }]]);
  assert.strictEqual(done, 'The answer is [1].');
  assert.strictEqual(requests.length, 2);
  assert.strictEqual(requests[1].messages.at(-1).role, 'tool');
  assert.strictEqual(requests[1].messages.at(-1).tool_call_id, 'c1');
  assert.strictEqual(requests[1].messages.at(-2).role, 'assistant');
  assert.strictEqual(requests[1].messages.at(-2).tool_calls[0].function.name, 'web_search');

  // A malformed tool call becomes a tool error, then the model recovers.
  requests.length = 0;
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return sse([{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c2', type: 'function', function: { name: 'read_file', arguments: '{broken' } }] }, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }]);
    }
    return sse([delta('Recovered.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const recovered = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'read' }],
      model: 'openai/gpt-oss-120b',
      agent: { tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } }], executeTool: async () => 'never', onActivity: () => {}, onToolCallStart: () => {} },
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(recovered, 'Recovered.');
  assert(requests[1].messages.at(-1).content.includes('arguments'), 'invalid arguments returned as tool error');

  // Reaching a round cap still produces a tools-disabled summary round.
  requests.length = 0;
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return sse([{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c3', type: 'function', function: { name: 'web_search', arguments: '{"query":"x"}' } }] }, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }]);
    }
    return sse([delta('Summary only.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const capped = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'search' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [{ type: 'function', function: { name: 'web_search', parameters: { type: 'object' } } }],
        executeTool: async () => 'result',
        maxRounds: 1,
        onActivity: () => {},
        onToolCallStart: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(capped, 'Summary only.');
  assert.strictEqual(requests[1].tools, undefined, 'cap summary round has no tools');
  assert(requests[1].messages.some((message) => message.role === 'system' && /budget/i.test(message.content)), 'cap summary asks for a summary');
  console.log('groq-agent rounds: ok');

  // Tool instructions only advertise tools actually sent; no workspace means
  // no terminal/file hints that make the model invent "exec".
  const webOnlyInstructions = GroqClient.buildToolInstructions([
    { type: 'function', function: { name: 'web_search' } },
    { type: 'function', function: { name: 'read_url' } }
  ]);
  assert(webOnlyInstructions.includes('Available tools: web_search, read_url'));
  assert(webOnlyInstructions.includes('No workspace folder is selected'));
  assert(!webOnlyInstructions.includes('write_file') && !webOnlyInstructions.includes('create_repo'));
  const workspaceInstructions = GroqClient.buildToolInstructions([
    { type: 'function', function: { name: 'list_files' } },
    { type: 'function', function: { name: 'write_file' } },
    { type: 'function', function: { name: 'terminal' } },
    { type: 'function', function: { name: 'publish' } }
  ]);
  assert(workspaceInstructions.includes('write_file') && workspaceInstructions.includes('terminal') && workspaceInstructions.includes('publish'));

  // Starvation retry actually raises the GPT-OSS completion budget and uses
  // the recommended max_completion_tokens field.
  requests.length = 0;
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return sse([
        { choices: [{ index: 0, delta: { reasoning: 'long private reasoning' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason: 'length' }] }
      ]);
    }
    return sse([delta('Finished after retry.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const starvedDone = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test', maxTokens: 2048 })).streamChat({
      messages: [{ role: 'user', content: 'answer me' }],
      model: 'openai/gpt-oss-120b',
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(starvedDone, 'Finished after retry.');
  assert.strictEqual(requests.length, 2, 'starved answer retried once');
  assert.strictEqual(requests[0].max_completion_tokens, 2048);
  assert.strictEqual(requests[0].max_tokens, undefined, 'reasoning model uses max_completion_tokens');
  assert.strictEqual(requests[0].reasoning_effort, 'low');
  assert.strictEqual(requests[1].max_completion_tokens, 4096, 'retry doubles the completion budget');
  assert(requests[1].max_completion_tokens > requests[0].max_completion_tokens);

  // A truncated tool call is discarded with the retry state instead of being
  // merged with the next attempt's valid call.
  requests.length = 0;
  const retriedTools = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return sse([
        { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'broken', type: 'function', function: { name: 'terminal', arguments: '{"command":"git st' } }] }, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason: 'length' }] }
      ]);
    }
    if (requests.length === 2) {
      return sse([
        { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'good', type: 'function', function: { name: 'terminal', arguments: '{"command":"git status"}' } }] }, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }
      ]);
    }
    return sse([delta('Clean.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const retriedToolDone = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'check git' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [{ type: 'function', function: { name: 'terminal', parameters: { type: 'object' } } }],
        executeTool: async (name, args) => { retriedTools.push([name, args]); return 'clean'; },
        onToolCallStart: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(retriedToolDone, 'Clean.');
  assert.deepStrictEqual(retriedTools, [['terminal', { command: 'git status' }]], 'truncated call was not merged or executed');
  assert.strictEqual(requests[0].max_completion_tokens, 4096);
  assert.strictEqual(requests[1].max_completion_tokens, 6144, 'agent retry gets more room under the TPM cap');
  assert.strictEqual(requests[1].messages.at(-2).tool_calls, undefined, 'retry starts with clean stream state');

  // Groq can report tool_use_failed as an SSE error inside an HTTP 200 stream.
  // Retry once with an explicit tool-name correction instead of ending empty.
  requests.length = 0;
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return new Response(
        `event: error\ndata: ${JSON.stringify({ error: { message: "attempted to call tool 'exec' which was not in request.tools", code: 'tool_use_failed', status_code: 400 } })}\n\n`,
        { status: 200, headers: { 'content-type': 'text/event-stream' } }
      );
    }
    return sse([delta('Recovered from bad tool name.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const toolRecovered = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'run it' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [{ type: 'function', function: { name: 'web_search', parameters: { type: 'object' } } }],
        executeTool: async () => 'never',
        onToolCallStart: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(toolRecovered, 'Recovered from bad tool name.');
  assert.strictEqual(requests.length, 2, 'tool_use_failed retried once');
  assert(requests[1].messages[0].content.includes('[Tool call correction]'));
  assert(requests[1].messages[0].content.includes('web_search'));

  // A stream that ends with no finish_reason and no content is an error, not
  // an empty successful answer that the UI mislabels as thinking.
  global.fetch = async () => sse([
    { choices: [{ index: 0, delta: { reasoning: 'partial thought only' }, finish_reason: null }] }
  ]);
  const incomplete = await new Promise((resolve) => {
    let sawDone = false;
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'hello' }],
      model: 'openai/gpt-oss-120b',
      onDone: () => { sawDone = true; resolve({ done: true }); },
      onError: (error) => resolve({ done: sawDone, error })
    });
  });
  assert.strictEqual(incomplete.done, false, 'incomplete stream does not call onDone');
  assert(incomplete.error && /connection ended|complete answer/i.test(incomplete.error.message));
})().catch((error) => { console.error(error); process.exit(1); });
