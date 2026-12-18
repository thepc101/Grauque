
const assert = require('assert');

(async () => {
  global.window = {};
  global.document = { getElementById: () => null };
  require('../src/renderer/js/memory-manager');
  const MemoryManager = global.window.MemoryManager;
  const settings = { enableMemory: true, memories: [], apiKey: 'test-key' };
  const app = { settings };
  const reported = [];
  global.window.grauqueApi = {
    saveSettings: async () => true,
    reportUsage: (snapshot) => reported.push(snapshot)
  };
  const usageManager = new MemoryManager(app, {
    retryDelayMs: 0,
    timeoutMs: 1000,
    fetchImpl: async () => new Response(JSON.stringify({
      model: 'openai/gpt-oss-20b',
      usage: { prompt_tokens: 210, completion_tokens: 24 },
      choices: [{ message: { content: '{"memories":[],"replaces":[]}' } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  await usageManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'Something about me.' },
      { role: 'assistant', content: 'Noted.' }
    ],
    apiKey: settings.apiKey
  });
  assert.deepStrictEqual(reported[0], {
    type: 'response',
    tokens: 234,
    model: 'openai/gpt-oss-20b'
  }, 'memory extraction reports its prompt+completion tokens and reported model');

  reported.length = 0;
  const silentManager = new MemoryManager(app, {
    retryDelayMs: 0,
    timeoutMs: 1000,
    fetchImpl: async () => new Response(JSON.stringify({
      usage: { total_tokens: 77 },
      choices: [{ message: { content: '{"memories":[],"replaces":[]}' } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  await silentManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'Another fact.' },
      { role: 'assistant', content: 'Okay.' }
    ],
    apiKey: settings.apiKey
  });
  assert.deepStrictEqual(reported[0], {
    type: 'response',
    tokens: 77,
    model: 'openai/gpt-oss-20b'
  }, 'memory extraction prefers total_tokens and falls back to the extraction model');

  reported.length = 0;
  global.window.grauqueApi = {
    saveSettings: async () => true,
    reportUsage: () => { throw new Error('usage down'); }
  };
  const noUsageManager = new MemoryManager(app, {
    retryDelayMs: 0,
    timeoutMs: 1000,
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: '{"memories":[],"replaces":[]}' } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  await noUsageManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'Missing usage.' },
      { role: 'assistant', content: 'Fine.' }
    ],
    apiKey: settings.apiKey
  });
  console.log('memory-manager usage reporting: ok');
})().catch((error) => { console.error(error); process.exit(1); });
