const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/prompt-library.js'), 'utf8');
assert(/adapted from Cult UI "Prompt Library"/.test(source), 'source credits Cult UI Prompt Library');
assert(/Copyright \(c\) 2023 Jordan-Gilliam/.test(source) && /MIT/.test(source), 'source keeps the MIT copyright');
assert(source.includes('cult-ui.com/docs/components/prompt-library'), 'source links the component docs');

const context = { window: {}, console };
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'prompt-library.js' });
const PromptLibrary = context.window.PromptLibrary;
assert.strictEqual(typeof PromptLibrary, 'function');

const prompts = PromptLibrary.defaultPrompts();
assert(prompts.length >= 12, 'library has a useful set of built-in prompts');
assert.strictEqual(new Set(prompts.map((item) => item.id)).size, prompts.length, 'prompt ids are unique');
for (const category of ['Study', 'Code', 'Read', 'Write']) {
  assert(prompts.some((item) => item.category === category), `category ${category} exists`);
}
assert(prompts.every((item) => item.title && item.description && item.prompt), 'every prompt has title, description, and prompt text');

// Filtering is case-insensitive and multi-token.
assert.strictEqual(PromptLibrary.filterPrompts(prompts, 'quiz').some((item) => item.id === 'study-quiz'), true);
assert.strictEqual(PromptLibrary.filterPrompts(prompts, 'EXPLAIN code').some((item) => item.id === 'code-explain'), true);
assert.strictEqual(PromptLibrary.filterPrompts(prompts, 'definitely-no-such-prompt').length, 0);
assert.strictEqual(PromptLibrary.filterPrompts(prompts, '   ').length, prompts.length, 'blank query returns everything');

// Group ordering stays stable.
const groups = PromptLibrary.groupPrompts(prompts);
assert.deepStrictEqual(Array.from(groups.map((group) => group.category)), ['Study', 'Code', 'Read', 'Write']);
assert.strictEqual(groups.reduce((sum, group) => sum + group.items.length, 0), prompts.length);

// SearchField clear affordance + keyboard handling live on the controller.
assert(source.includes('clearButton') && source.includes('clearSearch') && source.includes('syncClearButton'), 'search clear affordance wired');
assert(source.includes('this._onDocKeyDown') && source.includes("event.key !== 'Escape'"), 'escape is handled while the popover is open');

// Escaping for rendered descriptions.
assert.strictEqual(PromptLibrary.escapeHtml('<b>"&</b>'), '&lt;b&gt;&quot;&amp;&lt;/b&gt;');

console.log('PASS prompt library');
