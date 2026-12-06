const assert = require('assert');
global.window = {};
require('../src/renderer/js/data-export');
const { chatToMarkdown, allChatsToMarkdown, memoriesToMarkdown, filenameFor } = global.window.DataExporter;

const now = new Date(2026, 11, 5, 10, 30);
const chat = {
  title: 'Organic Chem',
  messages: [
    { role: 'user', content: 'Explain SN1', timestamp: Date.now() },
    { role: 'assistant', content: 'An SN1 reaction proceeds in two steps.', timestamp: Date.now() }
  ]
};
const empty = { title: 'Empty Chat', messages: [] };
const second = {
  title: 'Calculus / Limits?',
  messages: [{ role: 'user', content: 'What is a limit?' }]
};

const current = chatToMarkdown(chat, now);
assert(current.startsWith('# Organic Chem'));
assert(current.includes('*Exported 2026-12-05*'));
assert(current.includes('### User\n\nExplain SN1'));
assert(current.includes('### Grauque\n\nAn SN1 reaction proceeds in two steps.'));

const all = allChatsToMarkdown([chat, empty, second], now);
assert(all.startsWith('# Grauque chats'));
assert(all.includes('*2 conversations · exported 2026-12-05*'));
assert(all.includes('## Organic Chem'));
assert(all.includes('## Calculus / Limits?'));
assert(!all.includes('## Empty Chat'), 'empty chats are excluded');
assert.strictEqual((all.match(/^## /gm) || []).length, 2);

const memories = memoriesToMarkdown([
  { text: 'Prefers code first', category: 'preference' },
  { text: 'Name is Alex', category: 'identity' },
  { text: 'Taking the MCAT in spring', category: 'goal' },
  { text: 'Uses a 13-inch MacBook', category: 'context' }
], now);
assert(memories.startsWith('# Grauque memories'));
assert(memories.includes('*Exported 2026-12-05*'));
assert(memories.indexOf('## Identity') < memories.indexOf('## Preference'));
assert(memories.includes('- Name is Alex'));
assert(memories.includes('- Prefers code first'));
assert(!memoriesToMarkdown([], now).includes('- '), 'empty memory export is empty or omitted');

assert.strictEqual(filenameFor('chat', chat, now), 'grauque-chat-organic-chem-2026-12-05.md');
assert.strictEqual(filenameFor('chat', second, now), 'grauque-chat-calculus-limits-2026-12-05.md');
assert.strictEqual(filenameFor('all', null, now), 'grauque-chats-2026-12-05.md');
assert.strictEqual(filenameFor('memories', null, now), 'grauque-memories-2026-12-05.md');
console.log('data-export: ok');
