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

// Cult UI (MIT) adaptations: Prompt Library, Halo Dropzone, File Icons.
const promptLibrary = read('src/renderer/js/prompt-library.js');
const fileIcons = read('src/renderer/js/file-icons.js');
const indexHtml = read('src/renderer/index.html');
const cssComments = htmlComments(css);
for (const [name, source] of [['Prompt Library', promptLibrary], ['File Icons', fileIcons]]) {
  assert(new RegExp(`adapted from Cult UI "${name}"`).test(source), `${name} source credits Cult UI`);
  assert(/Copyright \(c\) 2023 Jordan-Gilliam/.test(source) && /MIT/.test(source), `${name} keeps the Cult UI MIT copyright`);
  assert(source.includes(`cult-ui.com/docs/components/${name.toLowerCase().replace(/ /g, '-')}`), `${name} links its component docs`);
}
assert(/adapted from Cult UI "Halo Dropzone"/.test(indexHtml) && indexHtml.includes('Copyright (c) 2023 Jordan-Gilliam'), 'Halo Dropzone markup credits Cult UI');
assert(css.includes('Cult UI adaptations') && css.includes('Copyright (c) 2023 Jordan-Gilliam') && css.includes('cult-ui.com/docs/components/prompt-library') && css.includes('cult-ui.com/docs/components/halo-dropzone') && css.includes('cult-ui.com/docs/components/file-icons'), 'CSS credits all Cult UI components');
assert(credits.includes('Cult UI') && credits.includes('cult-ui.com') && credits.includes('Jordan-Gilliam'), 'README credits Cult UI');
for (const component of ['Prompt Library', 'Halo Dropzone', 'File Icons']) {
  assert(credits.includes(component), `README credits Cult UI ${component}`);
}

// assistant-ui (MIT) chat refinements.
assert(css.includes('assistant-ui adaptations') && css.includes('Copyright (c) 2026 AgentbaseAI Inc.') && css.includes('assistant-ui.com/elements/scroll-anchor') && css.includes('assistant-ui.com/docs/guides/quoting') && css.includes('assistant-ui.com/docs/guides/message-timing'), 'CSS credits assistant-ui refinements');
assert(indexHtml.includes('assistant-ui "Scroll anchor"') && indexHtml.includes('Copyright (c) 2026 AgentbaseAI Inc.'), 'scroll anchor markup credits assistant-ui');
assert(credits.includes('assistant-ui') && credits.includes('AgentbaseAI Inc.') && credits.includes('assistant-ui.com/elements/scroll-anchor'), 'README credits assistant-ui');
for (const feature of ['Scroll anchor', 'Quote selection', 'Input history', 'Message timing']) {
  assert(credits.includes(feature), `README credits assistant-ui ${feature}`);
}

// HeroUI (Apache-2.0) adaptations.
const scrollShadow = read('src/renderer/js/scroll-shadow.js');
const tooltipLayer = read('src/renderer/js/tooltip-layer.js');
const disclosure = read('src/renderer/js/disclosure.js');
for (const [name, slug, source] of [
  ['ScrollShadow', 'scroll-shadow', scrollShadow],
  ['Tooltip', 'tooltip', tooltipLayer],
  ['Disclosure', 'disclosure', disclosure],
]) {
  assert(new RegExp(`adapted from HeroUI "${name}"`).test(source), `${name} source credits HeroUI`);
  assert(/Copyright 2025 NextUI Inc\./.test(source), `${name} keeps the HeroUI copyright`);
  assert(/Apache License, Version 2\.0/.test(source) && source.includes('heroui-inc/heroui/blob/v3/LICENSE'), `${name} keeps the Apache-2.0 pointer`);
  assert(source.includes(`heroui.com/docs/react/components/${slug}`), `${name} links its component docs`);
}
assert(css.includes('HeroUI adaptations') && css.includes('Apache-2.0') && css.includes('Copyright 2025 NextUI Inc.') && /heroui\.com\/docs\/react\/components\/scroll-shadow/.test(css) && /heroui\.com\/docs\/react\/components\/tooltip/.test(css) && /heroui\.com\/docs\/react\/components\/disclosure/.test(css) && /heroui\.com\/docs\/react\/components\/search-field/.test(css) && /heroui\.com\/docs\/react\/components\/meter/.test(css), 'CSS credits HeroUI components');
assert(read('src/renderer/js/quiz-manager.js').includes('HeroUI "Meter"'), 'quiz meter credits HeroUI Meter');
assert(credits.includes('HeroUI') && credits.includes('NextUI Inc.') && /Apache License 2\.0|Apache-2\.0/.test(credits), 'README credits HeroUI');
for (const component of ['ScrollShadow', 'Tooltip', 'Disclosure', 'SearchField', 'Meter', 'Card', 'Separator', 'Button', 'Kbd']) {
  assert(credits.includes(component), `README credits HeroUI ${component}`);
}
const usagePopoverHtml = read('src/renderer/usage-popover.html');
assert(usagePopoverHtml.includes('HeroUI Card, Meter, Separator') && usagePopoverHtml.includes('and Button patterns') && usagePopoverHtml.includes('filter: url(#liquid-glass)'), 'usage popover notes its HeroUI composition and glass refraction');
const quickPromptHtml = read('src/renderer/quick-prompt.html');
assert(quickPromptHtml.includes('HeroUI Card, Separator, and Kbd') && quickPromptHtml.includes('filter: url(#liquid-glass)'), 'quick prompt notes its HeroUI composition and glass refraction');
const notices = read('THIRD_PARTY_NOTICES.md');
assert(notices.includes('HeroUI') && notices.includes('Apache License') && notices.includes('Version 2.0') && notices.includes('Copyright 2025 NextUI Inc.'), 'third-party notices include the Apache-2.0 HeroUI license');
assert(credits.includes('THIRD_PARTY_NOTICES.md'), 'README links the full third-party notices');

// Iconly Pro interface icons.
const iconly = read('src/renderer/js/iconly.js');
assert(iconly.includes('Iconly Pro') && iconly.includes('iconly.pro') && iconly.includes('web.iconly.pro/?is_free=1') && iconly.includes('Outline'), 'Iconly source records provenance');
assert(indexHtml.includes('js/iconly.js') && indexHtml.includes('data-iconly="'), 'index hydrates Iconly icons');
assert(indexHtml.indexOf('js/iconly.js') < indexHtml.indexOf('js/app.js'), 'Iconly registry loads before app');
assert(appSourceIncludesIconly(), 'dynamic UI icons use the Iconly registry');
assert(credits.includes('Iconly Pro') && credits.includes('iconly.pro') && credits.includes('web.iconly.pro'), 'README credits Iconly Pro');
assert(notices.includes('Iconly Pro') && notices.includes('is_free=1'), 'third-party notices credit Iconly Pro');
assert(css.includes('Iconly Pro') && css.includes('iconly-icon'), 'CSS documents the Iconly icon classes');

function appSourceIncludesIconly() {
  return ['src/renderer/js/app.js', 'src/renderer/js/quiz-manager.js', 'src/renderer/js/student-studio.js', 'src/renderer/js/memory-manager.js']
    .every((file) => read(file).includes('window.Iconly.svg('));
}

console.log('PASS credits audit');
