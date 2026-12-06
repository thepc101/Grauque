const assert = require('assert');
global.window = {};
global.document = { getElementById: () => null };
const fakeApp = { settings: { enableMemory: true, memories: [] } };
require('../src/renderer/js/memory-manager');
const MemoryManager = global.window.MemoryManager;

assert.strictEqual(MemoryManager.normalizeMemoryText('  Studies   CS  '), 'Studies CS');
assert.strictEqual(MemoryManager.normalizeMemoryText('x'.repeat(260)).length, 200);

const parsed = MemoryManager.parseExtraction(
  '```json\n{"memories":[{"text":"  Studies   CS ","category":"identity"},{"text":"Likes tea","category":"nonsense"}],"replaces":["Old fact"]}\n```'
);
assert.deepStrictEqual(parsed.memories, [
  { text: 'Studies CS', category: 'identity' },
  { text: 'Likes tea', category: 'context' }
]);
assert.deepStrictEqual(parsed.replaces, ['Old fact']);
assert.deepStrictEqual(MemoryManager.parseExtraction('not json').memories, []);
assert.deepStrictEqual(
  MemoryManager.parseExtraction('{"memories":["Prefers tea"]}').memories,
  [{ text: 'Prefers tea', category: 'context' }]
);

const existing = [
  { id: 'a', text: 'Studies biology', category: 'identity', createdAt: 1 },
  { id: 'b', text: 'Prefers short answers', category: 'preference', createdAt: 2 }
];
const merged = MemoryManager.mergeMemories(existing, { ...parsed, replaces: ['Studies biology'] }, { now: 1000 });
assert.strictEqual(merged.added.length, 2);
assert(!merged.memories.some((m) => m.text === 'Studies biology'), 'replaced memory removed');
assert.strictEqual(merged.memories[0].text, 'Studies CS');
assert.strictEqual(merged.memories[0].source, 'auto');
assert.strictEqual(merged.memories.find((m) => m.id === 'b').text, 'Prefers short answers');

const duplicate = MemoryManager.mergeMemories(
  [{ id: 'c', text: 'Prefers tea', category: 'preference' }],
  { memories: [{ text: 'prefers tea', category: 'preference' }], replaces: [] },
  { now: 1000 }
);
assert.strictEqual(duplicate.added.length, 0);

const many = Array.from({ length: 55 }, (_, i) => ({ id: `m${i}`, text: `Fact ${i}`, category: 'context' }));
const capped = MemoryManager.mergeMemories(many, { memories: [{ text: 'Newest', category: 'context' }], replaces: [] });
assert.strictEqual(capped.memories.length, 50);
assert.strictEqual(capped.memories[0].text, 'Newest');

const blocked = MemoryManager.mergeMemories(
  [],
  { memories: [{ text: 'Studies biology', category: 'identity' }], replaces: [] },
  { forgottenHashes: [MemoryManager.hashMemory('Studies biology')] }
);
assert.strictEqual(blocked.memories.length, 0, 'tombstoned memory is not re-added');

const messages = MemoryManager.buildExtractionMessages({
  messages: [
    { role: 'user', content: 'I am a CS major at Berkeley.' },
    { role: 'assistant', content: 'Got it.' }
  ],
  memories: [{ text: 'Prefers concise answers' }]
});
assert.strictEqual(messages[0].role, 'system');
assert(/durable/i.test(messages[0].content));
assert(/Never save/i.test(messages[0].content));
assert(/credential/i.test(messages[0].content));
assert(messages[0].content.includes('Prefers concise answers'));
assert.strictEqual(messages[1].role, 'user');
assert(messages[1].content.includes('User: I am a CS major at Berkeley.'));
assert(messages[1].content.includes('Grauque: Got it.'));
console.log('memory-manager core: ok');

(async () => {
  const settings = { enableMemory: true, memories: [], forgottenMemories: [] };
  const app = { settings };
  const manager = new MemoryManager(app, { fetchImpl: async () => { throw new Error('no network'); }, retryDelayMs: 0 });
  app.memoryManager = manager;
  global.window.grauqueApi = { saveSettings: async () => true };

  await manager.detectAndSaveFromPrompt('remember that my name is Alex');
  assert.strictEqual(manager.getMemories()[0].text, "User's name is Alex");

  await manager.detectAndSaveFromPrompt('forget my name');
  assert.strictEqual(manager.getMemories().length, 0);
  assert(settings.forgottenMemories.length >= 1, 'deletion leaves a tombstone');

  await manager.detectAndSaveFromPrompt('remember that my name is Alex');
  assert.strictEqual(manager.getMemories().length, 1, 'explicit remember bypasses the tombstone');

  await manager.detectAndSaveFromPrompt('remember that I am taking the MCAT');
  await manager.detectAndSaveFromPrompt('forget everything');
  assert.strictEqual(manager.getMemories().length, 0);
  assert.strictEqual(settings.forgottenMemories.length, 0);
  console.log('memory-manager commands: ok');
})().catch((error) => { console.error(error); process.exit(1); });

(async () => {
  const settings = { enableMemory: true, memories: [], apiKey: 'test-key' };
  const app = { settings };
  const requests = [];
  let memoryPayload = { memories: [{ text: 'Studies CS at Berkeley', category: 'identity' }], replaces: [] };
  const fetchImpl = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(memoryPayload) } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  global.window.grauqueApi = { saveSettings: async () => true };
  const manager = new MemoryManager(app, { fetchImpl, retryDelayMs: 0, timeoutMs: 1000 });
  app.memoryManager = manager;

  const result = await manager.learnFromExchange({
    messages: [
      { role: 'user', content: 'I study CS at Berkeley.' },
      { role: 'assistant', content: 'Nice.' }
    ],
    apiKey: settings.apiKey
  });
  assert.strictEqual(requests.length, 1);
  assert.strictEqual(requests[0].model, 'openai/gpt-oss-20b');
  assert.strictEqual(requests[0].temperature, 0);
  assert.strictEqual(requests[0].max_tokens, 350);
  assert.strictEqual(requests[0].response_format.type, 'json_object');
  assert(requests[0].messages[1].content.includes('I study CS at Berkeley.'));
  assert.strictEqual(result.added.length, 1);
  assert.strictEqual(settings.memories[0].text, 'Studies CS at Berkeley');

  // Disabled memory makes no request.
  requests.length = 0;
  settings.enableMemory = false;
  assert.strictEqual(await manager.learnFromExchange({
    messages: [{ role: 'user', content: 'I study CS.' }], apiKey: settings.apiKey
  }), null);
  assert.strictEqual(requests.length, 0);
  settings.enableMemory = true;

  // Missing key or missing user text makes no request.
  assert.strictEqual(await manager.learnFromExchange({
    messages: [{ role: 'user', content: 'I study CS.' }]
  }), null);
  assert.strictEqual(await manager.learnFromExchange({
    messages: [{ role: 'assistant', content: 'Hello.' }], apiKey: settings.apiKey
  }), null);

  // A 429 retries once and then succeeds.
  let attempts = 0;
  const retryManager = new MemoryManager(app, {
    retryDelayMs: 0,
    timeoutMs: 1000,
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"memories":[],"replaces":[]}' } }]
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
  });
  await retryManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'Remember my timezone.' },
      { role: 'assistant', content: 'Noted.' }
    ],
    apiKey: settings.apiKey
  });
  assert.strictEqual(attempts, 2);

  // Only one request is in flight at a time.
  let releaseFirst;
  let inFlight = 0;
  let maxInFlight = 0;
  const serialManager = new MemoryManager(app, {
    retryDelayMs: 0,
    timeoutMs: 1000,
    fetchImpl: async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (inFlight === 1 && !releaseFirst) await new Promise((resolve) => { releaseFirst = resolve; });
      inFlight -= 1;
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"memories":[],"replaces":[]}' } }]
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
  });
  const first = serialManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'First exchange.' },
      { role: 'assistant', content: 'First answer.' }
    ],
    apiKey: settings.apiKey
  });
  const second = serialManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'Second exchange.' },
      { role: 'assistant', content: 'Second answer.' }
    ],
    apiKey: settings.apiKey
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(maxInFlight, 1);
  releaseFirst();
  await Promise.all([first, second]);
  assert.strictEqual(maxInFlight, 1);

  // Malformed output is silent and adds nothing.
  const badManager = new MemoryManager(app, {
    retryDelayMs: 0,
    timeoutMs: 1000,
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'nonsense' } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  assert.deepStrictEqual(await badManager.learnFromExchange({
    messages: [
      { role: 'user', content: 'Something personal.' },
      { role: 'assistant', content: 'Okay.' }
    ],
    apiKey: settings.apiKey
  }), { added: [] });

  console.log('memory-manager queue: ok');
})().catch((error) => { console.error(error); process.exit(1); });
