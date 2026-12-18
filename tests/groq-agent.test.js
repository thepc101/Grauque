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
function toolEvent(id, name, args) {
  return sse([
    { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }
  ]);
}
function jsonResponse(status, payload, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  });
}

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

  // Groq's standard TPM 429 includes a "/billing" upgrade URL. It is a
  // transient speed limit, not a plan quota, and must retry instead of
  // showing the "usage limit reached" message.
  const tpmDetail = "Rate limit reached for model `openai/gpt-oss-120b` in organization `org_test` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Used 7500, Requested 1200. Please try again in 12.5s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing";
  assert.strictEqual(GroqClient.isQuotaRateLimit(tpmDetail, 'rate_limit_exceeded', 'tokens'), false);
  assert.strictEqual(GroqClient.isQuotaRateLimit('You have exceeded your daily quota.'), true);
  assert.strictEqual(GroqClient.isQuotaRateLimit('Insufficient credits', 'insufficient_quota', ''), true);
  assert.strictEqual(GroqClient.parseDurationMs('622ms'), 622);
  assert.strictEqual(GroqClient.parseDurationMs('1m2.5s'), 62500);
  assert.strictEqual(GroqClient.parseDurationMs('1h'), 3600000);

  requests.length = 0;
  const waits = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      return jsonResponse(429, {
        error: { message: tpmDetail, type: 'tokens', code: 'rate_limit_exceeded' }
      }, { 'retry-after': '0' });
    }
    return sse([delta('After speed limit.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const speedClient = new GroqClient(() => ({ apiKey: 'test' }));
  speedClient.sleep = async (ms) => { waits.push(ms); };
  const speedDone = await new Promise((resolve, reject) => {
    speedClient.streamChat({
      messages: [{ role: 'user', content: 'hi' }],
      model: 'openai/gpt-oss-120b',
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(speedDone, 'After speed limit.');
  assert.strictEqual(requests.length, 2, 'transient TPM limit retries once');
  assert.strictEqual(waits.length, 1);
  assert(waits[0] >= 300, 'retry waits for the token window');

  requests.length = 0;
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return jsonResponse(429, {
      error: { message: 'You have exceeded your quota.', type: 'insufficient_quota', code: 'insufficient_quota' }
    });
  };
  const quotaOutcome = await new Promise((resolve) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'hi' }],
      model: 'openai/gpt-oss-120b',
      onDone: () => resolve({ done: true }),
      onError: (error) => resolve({ done: false, error })
    });
  });
  assert.strictEqual(quotaOutcome.done, false);
  assert.strictEqual(requests.length, 1, 'true quota limit does not retry');
  assert.strictEqual(quotaOutcome.error.quotaExceeded, true);
  assert(/usage limit/i.test(quotaOutcome.error.message));

  // Token-window headers make the next round wait before sending instead of
  // hitting a mid-task 429.
  requests.length = 0;
  const paceWaits = [];
  const paceStatuses = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return sse([delta('Paced.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const paceClient = new GroqClient(() => ({ apiKey: 'test' }));
  paceClient.sleep = async (ms) => { paceWaits.push(ms); };
  paceClient.rateBudget = { remainingTokens: 100, resetAt: Date.now() + 400 };
  const paced = await new Promise((resolve, reject) => {
    paceClient.streamChat({
      messages: [{ role: 'user', content: 'hi' }],
      model: 'openai/gpt-oss-120b',
      onStatus: (label) => paceStatuses.push(label),
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(paced, 'Paced.');
  assert.strictEqual(paceWaits.length, 1);
  assert(paceWaits[0] >= 300, 'low token window waits for reset');
  assert(paceStatuses.some((label) => /Token window low/.test(label)));

  const headerClient = new GroqClient(() => ({}));
  headerClient.updateRateBudgetFromResponse(new Response('', {
    status: 200,
    headers: {
      'x-ratelimit-remaining-tokens': '120',
      'x-ratelimit-reset-tokens': '2.5s'
    }
  }));
  assert.strictEqual(headerClient.rateBudget.remainingTokens, 120);
  assert(headerClient.rateBudget.resetAt > Date.now() + 2000);

  // Streaming reports the actual request model (including the vision override),
  // attaches it to the rate-window snapshot, and prefers API token usage.
  const visionUsageEvents = [];
  const visionClient = new GroqClient(() => ({ apiKey: 'test' }));
  visionClient.onUsage = (snapshot) => visionUsageEvents.push(snapshot);
  global.fetch = async () => new Response(
    `data: ${JSON.stringify(delta('Vision ready.'))}\n\n` +
    `data: ${JSON.stringify({
      model: 'qwen/qwen3.8-27b',
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 90, completion_tokens: 31, total_tokens: 121 }
    })}\n\n` +
    'data: [DONE]\n\n',
    {
      status: 200,
      headers: {
        'content-type': 'text/event-stream',
        'x-ratelimit-limit-tokens': '8000',
        'x-ratelimit-remaining-tokens': '7879',
        'x-ratelimit-reset-tokens': '12s'
      }
    }
  );
  const visionOutcome = await new Promise((resolve, reject) => {
    visionClient.streamChat({
      messages: [{ role: 'user', content: 'describe this image', imageUrl: 'data:image/png;base64,xx' }],
      model: 'openai/gpt-oss-120b',
      onDone: (text, reasoning, metrics) => resolve({ text, metrics }),
      onError: reject
    });
  });
  assert.strictEqual(visionOutcome.text, 'Vision ready.');
  assert.strictEqual(visionOutcome.metrics.model, 'qwen/qwen3.8-27b', 'vision override is the reported model');
  assert.strictEqual(visionOutcome.metrics.tokenCount, 121, 'reported API total tokens replace the estimate');
  assert.strictEqual(visionUsageEvents.length, 1);
  assert.strictEqual(visionUsageEvents[0].type, 'rate-window');
  assert.strictEqual(visionUsageEvents[0].model, 'qwen/qwen3.8-27b', 'rate window carries the actual model');
  assert.strictEqual(visionUsageEvents[0].limitTokens, 8000);
  assert.strictEqual(visionUsageEvents[0].remainingTokens, 7879);
  assert.strictEqual(visionUsageEvents[0].resetTokensMs, 12000);

  // Repeating the exact same tool call reuses the cached result instead of
  // executing it again.
  requests.length = 0;
  const duplicateCalls = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length <= 2) {
      return toolEvent(`dup_${requests.length}`, 'terminal', { command: 'git status --short' });
    }
    return sse([delta('All clean.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const duplicateDone = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'status' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [{ type: 'function', function: { name: 'terminal', parameters: { type: 'object' } } }],
        executeTool: async (name, args) => { duplicateCalls.push([name, args]); return 'working tree clean'; },
        maxRounds: 4,
        maxCalls: 6,
        onToolCallStart: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(duplicateDone, 'All clean.');
  assert.strictEqual(duplicateCalls.length, 1, 'identical tool call runs only once');
  assert(requests[2].messages.filter((message) => message.role === 'tool').at(-1).content.includes('Already ran'));

  // Older large tool arguments and results are compacted before later rounds
  // while the newest tool results remain intact.
  requests.length = 0;
  const longContent = 'x'.repeat(5000);
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) return toolEvent('c1', 'write_file', { path: 'big.txt', content: longContent, summary: 'Add big file' });
    if (requests.length === 2) return toolEvent('c2', 'read_file', { path: 'big.txt' });
    if (requests.length === 3) return toolEvent('c3', 'terminal', { command: 'git status --short' });
    if (requests.length === 4) return toolEvent('c4', 'terminal', { command: 'git diff --stat' });
    return sse([delta('Done compact.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const compactDone = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'build' }],
      model: 'openai/gpt-oss-120b',
      agent: {
        tools: [
          { type: 'function', function: { name: 'write_file', parameters: { type: 'object' } } },
          { type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } },
          { type: 'function', function: { name: 'terminal', parameters: { type: 'object' } } }
        ],
        executeTool: async (name, args) => {
          if (name === 'write_file') return 'Wrote big.txt (+5000 −0).';
          if (name === 'read_file') return `File: big.txt\n\n${'y'.repeat(5000)}`;
          if (name === 'terminal') return `${'z'.repeat(1200)} ${args.command}`;
          return 'ok';
        },
        maxRounds: 6,
        maxCalls: 10,
        onToolCallStart: () => {}
      },
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(compactDone, 'Done compact.');
  assert.strictEqual(requests.length, 5);
  const lastRequest = requests[4];
  const oldWriteCall = lastRequest.messages.find((message) =>
    message.role === 'assistant' && message.tool_calls?.some((call) => call.function.name === 'write_file')
  );
  assert(oldWriteCall, 'old write call stays in history');
  assert(oldWriteCall.tool_calls[0].function.arguments.includes('chars omitted'), 'large old write content is omitted');
  assert(!JSON.stringify(lastRequest.messages).includes('x'.repeat(500)), 'large old write content is not resent');
  const oldReadResult = lastRequest.messages.find((message) => message.role === 'tool' && message.tool_call_id === 'c2');
  assert(oldReadResult && oldReadResult.content.includes('[earlier tool output trimmed]'), 'older long tool result is trimmed');
  const latestTool = lastRequest.messages.filter((message) => message.role === 'tool').at(-1);
  assert(latestTool.content.includes('git diff --stat'), 'latest tool result stays intact');
  assert(JSON.stringify(lastRequest.messages).length < 12000, 'later agent prompts stay bounded');

  // Oversized streams are cancelled at the byte cap rather than buffered forever.
  let streamCancelled = false;
  const oversizedChunk = `data: ${JSON.stringify(delta('x'.repeat(700000)))}\n\n`;
  let chunksSent = 0;
  const oversizedStream = new ReadableStream({
    pull(controller) {
      if (chunksSent >= 8) {
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        controller.close();
        return;
      }
      chunksSent += 1;
      controller.enqueue(new TextEncoder().encode(oversizedChunk));
    },
    cancel() {
      streamCancelled = true;
    }
  });
  global.fetch = async () => new Response(oversizedStream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' }
  });
  const oversizedOutcome = await new Promise((resolve) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{ role: 'user', content: 'write forever' }],
      model: 'openai/gpt-oss-120b',
      onDone: () => resolve({ done: true }),
      onError: (error) => resolve({ done: false, error })
    });
  });
  assert.strictEqual(oversizedOutcome.done, false, 'oversized stream does not complete');
  assert(/size limit|too large/i.test(oversizedOutcome.error.message), 'oversized stream reports a clear size error');
  assert.strictEqual(streamCancelled, true, 'oversized stream reader is cancelled');

  // A 429 refreshes the token-window budget from its headers instead of
  // silently clearing it, and a quota 429 without headers clears stale state.
  const rateEvents = [];
  let rateRequests = 0;
  global.fetch = async () => {
    rateRequests += 1;
    if (rateRequests === 1) {
      return jsonResponse(429, {
        error: { message: tpmDetail, type: 'tokens', code: 'rate_limit_exceeded' }
      }, {
        'retry-after': '0',
        'x-ratelimit-limit-tokens': '8000',
        'x-ratelimit-remaining-tokens': '12',
        'x-ratelimit-reset-tokens': '3s'
      });
    }
    return sse([delta('Window refreshed.'), { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  };
  const rateClient = new GroqClient(() => ({ apiKey: 'test' }));
  rateClient.sleep = async () => {};
  rateClient.onUsage = (snapshot) => rateEvents.push(snapshot);
  rateClient.rateBudget = { remainingTokens: 5000, resetAt: Date.now() + 9999 };
  const rateDone = await new Promise((resolve, reject) => {
    rateClient.streamChat({
      messages: [{ role: 'user', content: 'hi' }],
      model: 'openai/gpt-oss-120b',
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(rateDone, 'Window refreshed.');
  const rateWindow = rateEvents.find((event) => event.type === 'rate-window');
  assert(rateWindow, '429 headers emit a rate-window snapshot');
  assert.strictEqual(rateWindow.remainingTokens, 12);
  assert.strictEqual(rateWindow.resetTokensMs, 3000);
  assert.strictEqual(rateWindow.limitTokens, 8000);

  const quotaClient = new GroqClient(() => ({ apiKey: 'test' }));
  quotaClient.rateBudget = { remainingTokens: 400, resetAt: Date.now() + 5000 };
  global.fetch = async () => jsonResponse(429, {
    error: { message: 'You have exceeded your quota.', type: 'insufficient_quota', code: 'insufficient_quota' }
  });
  const quotaCleared = await new Promise((resolve) => {
    quotaClient.streamChat({
      messages: [{ role: 'user', content: 'hi' }],
      model: 'openai/gpt-oss-120b',
      onDone: () => resolve({ done: true }),
      onError: (error) => resolve({ done: false, error })
    });
  });
  assert.strictEqual(quotaCleared.done, false);
  assert.strictEqual(quotaClient.rateBudget, null, 'quota 429 without headers clears stale budget');

  // An image message that also carries an attached document keeps both the
  // vision part and the extracted PDF context.
  const payloadRequests = [];
  global.fetch = async (_url, options) => {
    payloadRequests.push(JSON.parse(options.body));
    return sse([
      { choices: [{ index: 0, delta: { content: 'Combined.' }, finish_reason: null }] },
      { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }
    ]);
  };
  const combinedDone = await new Promise((resolve, reject) => {
    new GroqClient(() => ({ apiKey: 'test' })).streamChat({
      messages: [{
        role: 'user',
        content: 'Compare the figure with the paper.',
        imageUrl: 'data:image/jpeg;base64,AAAA',
        pdf: { title: 'paper.pdf', totalPages: 2, text: '--- PAGE 1 ---\nUnique PDF sentence about photons.' }
      }],
      model: 'openai/gpt-oss-120b',
      onDone: resolve,
      onError: reject
    });
  });
  assert.strictEqual(combinedDone, 'Combined.');
  assert.strictEqual(payloadRequests[0].model, 'qwen/qwen3.8-27b', 'image+PDF request uses the vision model');
  const combinedContent = payloadRequests[0].messages.at(-1).content;
  assert(Array.isArray(combinedContent) && combinedContent.length === 2, 'image+PDF message keeps image and text parts');
  assert.strictEqual(combinedContent[0].type, 'image_url');
  assert.strictEqual(combinedContent[1].type, 'text');
  assert(combinedContent[1].text.includes('Compare the figure with the paper.'), 'image+PDF keeps the user question');
  assert(combinedContent[1].text.includes('Unique PDF sentence about photons.'), 'image+PDF keeps the document text');
})().catch((error) => { console.error(error); process.exit(1); });
