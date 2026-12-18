'use strict';

// Spell UI Keyboard Shortcuts (Kbd) adaptation: exact modifier matching,
// keycap display, and pressed-state feedback while a shortcut is held.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'keycaps.js'), 'utf8');

function load() {
  const listeners = {};
  const win = {
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((candidate) => candidate !== fn);
    },
    dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event)); },
  };
  const sandbox = { window: win, document: {}, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'keycaps.js' });
  return { SpellKbd: sandbox.window.SpellKbd, win, listeners };
}

function makeRow(shortcut) {
  const classes = new Set();
  return {
    shortcut,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    getAttribute(name) { return name === 'data-shortcut' ? this.shortcut : null; },
  };
}

function ev(overrides) {
  return { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, key: '', ...overrides };
}

const { SpellKbd, win } = load();
assert.strictEqual(typeof SpellKbd, 'object', 'SpellKbd is exposed on window');

// Exact modifier matching.
assert.strictEqual(SpellKbd.matches(ev({ metaKey: true, key: 'k' }), 'cmd+k'), true, 'cmd+k matches');
assert.strictEqual(SpellKbd.matches(ev({ ctrlKey: true, key: 'k' }), 'cmd+k'), true, 'ctrl+k is accepted as the app command modifier');
assert.strictEqual(SpellKbd.matches(ev({ key: 'k' }), 'cmd+k'), false, 'plain k does not match cmd+k');
assert.strictEqual(SpellKbd.matches(ev({ metaKey: true, shiftKey: true, key: 'k' }), 'cmd+k'), false, 'extra shift does not match cmd+k');
assert.strictEqual(SpellKbd.matches(ev({ metaKey: true, key: 'K' }), 'cmd+k'), true, 'uppercase key normalizes');
assert.strictEqual(SpellKbd.matches(ev({ metaKey: true, key: 'b' }), 'cmd+b'), true, 'cmd+b matches');
assert.strictEqual(SpellKbd.matches(ev({ metaKey: true, key: ',' }), 'cmd+,'), true, 'cmd+, matches the settings shortcut');
assert.strictEqual(SpellKbd.matches(ev({ key: '/' }), '/'), true, 'slash matches');
assert.strictEqual(SpellKbd.matches(ev({ metaKey: true, key: '/' }), '/'), false, 'modified slash does not match slash');
assert.strictEqual(SpellKbd.matches(ev({ key: 'Escape' }), 'escape'), true, 'Escape matches escape');
assert.strictEqual(SpellKbd.matches(ev({ key: 'Enter' }), 'enter'), true, 'Enter matches enter');
assert.strictEqual(SpellKbd.matches(ev({ shiftKey: true, key: 'Enter' }), 'shift+enter'), true, 'Shift+Enter matches');
assert.strictEqual(SpellKbd.matches(ev({ key: 'Enter' }), 'shift+enter'), false, 'Enter alone does not match Shift+Enter');
assert.strictEqual(SpellKbd.matches(ev({ key: ' ' }), 'space'), true, 'space matches');
assert.strictEqual(SpellKbd.matches(ev({ shiftKey: true, key: ' ' }), 'space'), false, 'modified space does not match');
assert.strictEqual(SpellKbd.matches(ev({ key: 'ArrowLeft' }), 'left'), true, 'ArrowLeft matches left');
assert.strictEqual(SpellKbd.matches(ev({ key: 'ArrowRight' }), 'right'), true, 'ArrowRight matches right');
assert.strictEqual(SpellKbd.matches(ev({ altKey: true, key: ' ' }), 'alt+space'), true, 'Option+Space matches alt+space');
assert.strictEqual(SpellKbd.matches(ev({ key: 'x' }), 'cmd+x'), false, 'wrong key does not match');

// Key symbols from Spell UI.
assert.deepStrictEqual(
  ['cmd', 'ctrl', 'alt', 'option', 'shift', 'enter', 'space', 'left', 'right', 'escape', 'k', ',', '/'].map((key) => SpellKbd.display(key)),
  ['⌘', '⌃', '⌥', '⌥', '⇧', '↵', '␣', '←', '→', 'Esc', 'K', ',', '/'],
  'key symbols render correctly'
);

// Pressed-state feedback on settings rows.
const rows = [makeRow('cmd+k'), makeRow('shift+enter')];
const root = { querySelectorAll: (selector) => (selector === '[data-shortcut]' ? rows : []) };
const destroy = SpellKbd.bind(root, { window: win });
win.dispatch('keydown', ev({ metaKey: true, key: 'k' }));
assert.strictEqual(rows[0].classList.contains('is-pressed'), true, 'matching shortcut row lights up');
assert.strictEqual(rows[1].classList.contains('is-pressed'), false, 'other rows stay idle');
win.dispatch('keyup', ev({ metaKey: true, key: 'k' }));
assert.strictEqual(rows[0].classList.contains('is-pressed'), false, 'keyup clears pressed state');

win.dispatch('keydown', ev({ shiftKey: true, key: 'Enter' }));
assert.strictEqual(rows[1].classList.contains('is-pressed'), true);
win.dispatch('keydown', ev({ key: 'k', target: { tagName: 'INPUT' } }));
assert.strictEqual(rows[1].classList.contains('is-pressed'), false, 'typing in an input clears/does not trigger keycaps');
assert.strictEqual(rows[0].classList.contains('is-pressed'), false, 'typing in an input does not trigger shortcuts');

win.dispatch('keydown', ev({ metaKey: true, key: 'k' }));
win.dispatch('blur', {});
assert.strictEqual(rows[0].classList.contains('is-pressed'), false, 'window blur clears pressed state');

destroy();
win.dispatch('keydown', ev({ metaKey: true, key: 'k' }));
assert.strictEqual(rows[0].classList.contains('is-pressed'), false, 'destroy removes listeners');

console.log('keycaps: all tests passed');
