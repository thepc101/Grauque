'use strict';

// Credits audit: every adapted Craftwork component keeps its MIT notice in
// source, and README credits every runtime dependency that shapes the app.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const readme = read('README.md');
const sidebarTabs = read('src/renderer/js/sidebar-tabs.js');
const agentProgress = read('src/renderer/js/agent-progress.js');
const toastStack = read('src/renderer/js/toast-stack.js');
const keycaps = read('src/renderer/js/keycaps.js');
const copyButton = read('src/renderer/js/copy-button.js');
const css = read('src/renderer/css/claude.css');

for (const [file, source] of [
  ['sidebar-tabs.js', sidebarTabs],
  ['agent-progress.js', agentProgress],
  ['toast-stack.js', toastStack],
]) {
  assert(/adapted from BeUI/i.test(source), `${file} names BeUI as the source`);
  assert(/Copyright \(c\) 2026 Saurabh Chauhan/.test(source), `${file} keeps the BeUI copyright`);
  assert(/MIT licensed/i.test(source) && /starc007\/ui-components/.test(source), `${file} keeps the MIT license pointer`);
}

for (const component of ['Morphing Tabs', 'Thinking Shimmer', 'Agent Progress', 'Animated Toast Stack']) {
  assert(new RegExp(`craftwork\\.design/components/beui/[a-z-]+`).test(
    component === 'Morphing Tabs' ? css : component === 'Agent Progress' ? agentProgress : component === 'Animated Toast Stack' ? toastStack : css
  ), `${component} source is documented`);
}

assert(css.includes('adapted from BeUI "Morphing Tabs"') && css.includes('craftwork.design/components/beui/morphing-tabs'), 'CSS keeps the Morphing Tabs attribution');
assert(css.includes('adapted from BeUI "Thinking Shimmer"') && css.includes('craftwork.design/components/beui/thinking-shimmer'), 'CSS keeps the Thinking Shimmer attribution');
assert(css.includes('adapted from BeUI "Animated Toast Stack"') && css.includes('craftwork.design/components/beui/animated-toast-stack'), 'CSS keeps the Animated Toast Stack attribution');
assert(css.includes('adapted from Magic UI "Shine Border"') && css.includes('Copyright (c) Magic UI') && css.includes('craftwork.design/components/magic-ui/shine-border'), 'CSS keeps the Magic UI Shine Border attribution');

// Spell UI (MIT) adaptations: Keyboard Shortcuts, Copy Button, Label Input
// visibility toggle, and a solid-ring Spinner adaptation.
assert(/adapted from Spell UI "Keyboard Shortcuts"/.test(keycaps) && keycaps.includes('spell.sh/docs/kbd'), 'keycaps.js credits Spell UI Keyboard Shortcuts');
assert(/Copyright \(c\) 2025 Spell UI/.test(keycaps) && /MIT licensed/.test(keycaps) && keycaps.includes('xxtomm/spell-ui'), 'keycaps.js keeps the MIT notice and source');
assert(/adapted from Spell UI "Copy Button"/.test(copyButton) && copyButton.includes('spell.sh/docs/copy-button'), 'copy-button.js credits Spell UI Copy Button');
assert(/Copyright \(c\) 2025 Spell UI/.test(copyButton) && /MIT licensed/.test(copyButton) && copyButton.includes('xxtomm/spell-ui'), 'copy-button.js keeps the MIT notice and source');
assert(css.includes('Spell UI "Copy Button"') && css.includes('Spell UI "Keyboard Shortcuts"'), 'CSS keeps the Spell UI component attributions');
assert(htmlComments(css).includes('Spell UI "Label Input"') && htmlComments(css).includes('Spell UI "Spinner"'), 'CSS credits the Spell UI Label Input and Spinner adaptations');
assert(read('src/renderer/index.html').includes('Spell UI "Label Input"') && read('src/renderer/index.html').includes('Spell UI "Keyboard Shortcuts"') && read('src/renderer/index.html').includes('Spell UI "Copy Button"'), 'settings markup keeps Spell UI attributions');

function htmlComments(source) {
  return (source.match(/\/\*[\s\S]*?\*\//g) || []).join('\n');
}

// README Credits must match the runtime dependency graph.
const dependencies = Object.keys(require('../package.json').dependencies);
assert.deepStrictEqual(dependencies.sort(), ['@yogesharc/thinking-orbs', 'diff', 'katex', 'markdown-it', 'prismjs'].sort());
const credits = readme.slice(readme.indexOf('## Credits'));
assert(credits.includes('Groq'), 'Groq credited');
assert(credits.includes('KaTeX') && credits.includes('katex.org'), 'KaTeX credited with link');
assert(credits.includes('markdown-it') && credits.includes('github.com/markdown-it/markdown-it'), 'markdown-it credited with link');
assert(credits.includes('Prism') || credits.includes('PrismJS'), 'PrismJS credited');
assert(credits.includes('diff') && /BSD-3-Clause/i.test(credits), 'diff credited with its BSD-3-Clause license');
assert(credits.includes('Thinking Orbs') && credits.includes('thinkingorbs.com'), 'Thinking Orbs credited');
assert(credits.includes('BeUI') && credits.includes('Saurabh Chauhan'), 'BeUI credited');
assert(credits.includes('Magic UI'), 'Magic UI credited');
for (const component of ['Morphing Tabs', 'Thinking Shimmer', 'Agent Progress', 'Animated Toast Stack', 'Wave Slider', 'Shine Border']) {
  assert(credits.includes(component), `README credits ${component}`);
}
const studentStudio = read('src/renderer/js/student-studio.js');
assert(studentStudio.includes('BeUI "Wave Slider"') && studentStudio.includes('Copyright (c) 2026 Saurabh Chauhan'), 'audio wave scrubber credits BeUI Wave Slider');
assert(css.includes('BeUI "Wave Slider"'), 'CSS credits the BeUI Wave Slider adaptation');
assert(credits.includes('craftwork.design/components/beui/morphing-tabs'), 'README links the Morphing Tabs source');
assert(credits.includes('craftwork.design/components/magic-ui/shine-border'), 'README links the Shine Border source');
assert(credits.includes('Spell UI') && credits.includes('spell.sh'), 'Spell UI credited');
for (const component of ['Keyboard Shortcuts', 'Copy Button', 'Label Input', 'Spinner']) {
  assert(credits.includes(component), `README credits Spell UI ${component}`);
}

console.log('PASS credits audit');
