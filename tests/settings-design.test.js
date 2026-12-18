'use strict';

// Settings design contract: solid surfaces only (no gradients), centered
// reading column, restrained controls, and the Spell UI settings additions.

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src/renderer/css/claude.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/renderer/js/app.js'), 'utf8');

function rules(source) {
  const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...cleaned.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim(),
    body: match[2],
  }));
}

const settingsRelated = /\.(settings-|glyph-mood|glyph-tweaks|spell-kbd|spell-copy|shortcut-|inline-keys|api-test-badge|status-good|status-warn)/;
for (const rule of rules(css)) {
  if (!settingsRelated.test(rule.selector)) continue;
  assert(!/gradient\s*\(/i.test(rule.body), `settings rule must not use gradients: ${rule.selector}`);
}

// No gradient anywhere in the main settings block or the Home settings block.
const settingsBlock = css.slice(
  css.indexOf('/* -------- Settings: calm Mac utility, solid surfaces, no gradients -------- */'),
  css.indexOf('/* -------- Sources: pill, panel, inline citations -------- */')
);
assert(settingsBlock.length > 5000, 'settings block exists');
assert(!/gradient\s*\(/i.test(settingsBlock), 'settings block contains no gradients');
const homeBlock = css.slice(
  css.indexOf('/* -------- Settings → Home: moods first, sliders second -------- */'),
  css.indexOf('/* -------- Home responsiveness (brief §5, mapped to the app column) -------- */')
);
assert(homeBlock.length > 2000, 'settings Home block exists');
assert(!/gradient\s*\(/i.test(homeBlock), 'settings Home block contains no gradients');

// Layout: full-height rail, centered 780px content column, solid title bar.
assert(/\.settings-nav\s*\{[^}]*width:\s*236px/s.test(settingsBlock), 'settings rail has a fixed quiet width');
assert(/\.settings-header\s*\{[^}]*padding:\s*46px max\(40px,\s*calc\(\(100% - 780px\) \/ 2\)\) 20px/s.test(settingsBlock), 'settings header aligns to the centered column');
assert(/\.settings-content\s*\{[^}]*padding:\s*0 max\(40px,\s*calc\(\(100% - 780px\) \/ 2\)\) 32px/s.test(settingsBlock), 'settings content aligns to the centered column');
assert(/\.settings-footer\s*\{[^}]*padding:\s*14px max\(40px,\s*calc\(\(100% - 780px\) \/ 2\)\)/s.test(settingsBlock), 'settings footer aligns to the centered column');
assert(/\.settings-title\s*\{[^}]*font-size:\s*27px/s.test(settingsBlock), 'settings title has clear hierarchy');
assert(/\.settings-overlay \.settings-dialog\s*\{[^}]*background:\s*var\(--settings-bg\)/s.test(settingsBlock), 'settings background is a solid color');
assert(/\.settings-nav-brand\s*\{/.test(settingsBlock) && html.includes('settings-nav-brand'), 'settings rail carries the app identity');
assert(/\.settings-nav-item\.active::before\s*\{[^}]*background:\s*var\(--settings-accent\)/s.test(settingsBlock), 'active nav item has a crisp accent marker');

// Controls: squared quiet buttons, solid fields, solid toggles.
assert(/\.settings-overlay \.btn-primary\s*\{[^}]*border-radius:\s*7px/s.test(settingsBlock), 'primary settings button is squared off');
assert(/\.settings-overlay \.btn-secondary\s*\{[^}]*border-radius:\s*7px/s.test(settingsBlock), 'secondary settings button is squared off');
assert(!/\.settings-overlay \.btn-(primary|secondary)\s*\{[^}]*border-radius:\s*999px/s.test(settingsBlock), 'settings buttons are not pills');
assert(/\.settings-overlay \.form-input\s*\{[^}]*background:\s*var\(--settings-field\)/s.test(settingsBlock), 'fields use a solid surface');
assert(/\.settings-overlay \.form-input:focus\s*\{[^}]*box-shadow:\s*0 0 0 3px rgba\(150,\s*168,\s*255,\s*0\.15\)/s.test(settingsBlock), 'focus ring is a solid halo');
assert(/\.settings-overlay \.toggle-slider\s*\{[^}]*background-color:\s*#2a2d39/s.test(settingsBlock), 'toggle track is solid');
assert(/\.settings-overlay input:checked \+ \.toggle-slider\s*\{[^}]*background-color:\s*var\(--settings-accent\)/s.test(settingsBlock), 'checked toggle uses the solid accent');
assert(/\.glyph-moods\s*\{[^}]*padding:\s*3px[^}]*background:\s*var\(--settings-field/s.test(homeBlock), 'moods render as a segmented control');
assert(/\.glyph-mood\.active\s*\{[^}]*background:\s*var\(--settings-text[^}]*color:\s*#0c0d13/s.test(homeBlock), 'active mood is a solid ink segment');
const activeMoodRule = rules(homeBlock).find((rule) => rule.selector === '.glyph-mood.active');
assert(activeMoodRule && !/box-shadow/.test(activeMoodRule.body.replace(/box-shadow:\s*none;?/g, '')), 'active mood drops the tinted glow');
assert(/\.glyph-tweaks-host \.tweaks-group\s*\{[^}]*border:\s*none[^}]*background:\s*transparent/s.test(homeBlock), 'advanced tweaks use plain columns, not stacked cards');
assert(/\.glyph-tweaks-host \.tweak-row input\[type="range"\]::-webkit-slider-runnable-track\s*\{[^}]*background:\s*rgba\(232,\s*235,\s*247,\s*0\.16\)/s.test(homeBlock), 'tweak slider track is a solid rule');

// Spell UI settings additions.
assert(/\.settings-key-field\s*\{/.test(settingsBlock) && /\.settings-key-toggle\s*\{/.test(settingsBlock), 'API key visibility toggle sits inside the field');
assert(html.includes('id="btn-toggle-key-visibility"') && html.includes('class="settings-key-toggle"') && html.includes('key-eye-show') && html.includes('key-eye-hide'), 'API key field renders eye icons');
assert(/\.settings-test-btn\.is-loading \.spell-spinner\s*\{[^}]*display:\s*inline-block/s.test(settingsBlock), 'connection test button reveals the solid-ring spinner while loading');
assert(html.includes('class="spell-spinner"') && html.includes('<span class="btn-label">Test</span>'), 'test button markup keeps the spinner and label');
assert(/\.settings-overlay \.shortcut-row\s*\{[^}]*border-bottom:\s*1px solid/s.test(settingsBlock), 'shortcut reference is a ruled list');
assert(/\.spell-kbd\s*\{[^}]*background:\s*#14161f/s.test(settingsBlock), 'keycaps have a solid key surface');
assert(/\.settings-overlay \.shortcut-row\.is-pressed \.spell-kbd[\s\S]{0,260}transform:\s*translateY\(1px\)/s.test(settingsBlock), 'keycaps press down while held');
assert(/\.spell-copy-btn\s*\{[^}]*border-radius:\s*6px/s.test(settingsBlock), 'copy button is a compact square control');
assert(/\.spell-copy-btn\.is-copied \.check-icon\s*\{[^}]*opacity:\s*1/s.test(settingsBlock), 'copy button swaps to a check icon');
assert(html.includes('data-shortcut="cmd+k"') && html.includes('data-shortcut="shift+enter"') && html.includes('data-shortcut="escape"'), 'shortcut rows expose key matching metadata');
assert(html.includes('id="btn-copy-skills-path"') && html.includes('id="btn-copy-workspace"'), 'settings exposes copy buttons for paths');
assert(app.includes('window.SpellCopyButton.bindAll') && app.includes('window.SpellKbd.bind'), 'app wires Spell UI copy buttons and keycaps');
assert(app.includes('setApiTestBadge') && app.includes("classList.toggle('is-visible', show)"), 'app updates badge tones and the eye toggle state');
assert(app.includes('this.btnCopyWorkspace.hidden = !workspace'), 'workspace copy button hides when no folder is chosen');

console.log('PASS settings design audit');
