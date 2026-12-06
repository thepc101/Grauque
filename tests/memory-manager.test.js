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
