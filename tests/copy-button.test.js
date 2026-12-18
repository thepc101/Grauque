'use strict';

// Spell UI Copy Button adaptation: copies a value from a target element or
// data attribute, swaps to the check state, resets, and handles failures.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'copy-button.js'), 'utf8');

function makeButton(attrs = {}) {
  const classes = new Set();
  const listeners = {};
  const button = {
    attrs: { ...attrs },
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((candidate) => candidate !== fn);
    },
    click() { (listeners.click || []).slice().forEach((fn) => fn({ target: this })); },
    listenerCount: (type) => (listeners[type] || []).length,
  };
  return button;
}

function makeTimers() {
  let now = 0;
  let seq = 1;
  const pending = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = seq++;
      pending.set(id, { fn, at: now + (Number(ms) || 0) });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    advance(ms) {
      now += ms;
      for (const [id, task] of [...pending.entries()]) {
        if (task.at <= now) {
          pending.delete(id);
          task.fn();
        }
      }
    },
  };
}

function load() {
  const sandbox = { window: {}, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'copy-button.js' });
  return sandbox.window.SpellCopyButton;
}

const SpellCopyButton = load();
assert.strictEqual(typeof SpellCopyButton, 'function', 'SpellCopyButton is exposed on window');

(async () => {
  // Copy from a target element's text; check state resets.
  const target = makeButton({});
  target.textContent = '~/Library/Application Support/Grauque/skills/  ';
  const doc = { getElementById: (id) => (id === 'skills-path' ? target : null) };
  const timers = makeTimers();
  const button = makeButton({ 'data-copy-target': 'skills-path', 'aria-label': 'Copy path', title: 'Copy path' });
  const copied = [];
  const instance = new SpellCopyButton(button, {
    document: doc,
    timers,
    copy: async (value) => { copied.push(value); },
  });
  button.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepStrictEqual(copied, ['~/Library/Application Support/Grauque/skills/'], 'copies trimmed target text');
  assert.strictEqual(button.classList.contains('is-copied'), true, 'shows check state');
  assert.strictEqual(button.getAttribute('aria-label'), 'Copied');
  assert.strictEqual(button.getAttribute('title'), 'Copied');
  timers.advance(1600);
  assert.strictEqual(button.classList.contains('is-copied'), false, 'resets after timeout');
  assert.strictEqual(button.getAttribute('aria-label'), 'Copy path', 'restores original aria-label');
  assert.strictEqual(button.getAttribute('title'), 'Copy path', 'restores original title');
  instance.destroy();
  assert.strictEqual(button.listenerCount('click'), 0, 'destroy removes click listener');

  // Literal data-copy-value works without a target.
  const literalButton = makeButton({ 'data-copy-value': 'gsk_demo', title: 'Copy key' });
  const literalCopies = [];
  const literalInstance = new SpellCopyButton(literalButton, {
    timers: makeTimers(),
    copy: async (value) => { literalCopies.push(value); },
  });
  literalButton.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepStrictEqual(literalCopies, ['gsk_demo'], 'copies data-copy-value');
  literalInstance.destroy();

  // Empty values do nothing; failures do not claim success.
  const emptyButton = makeButton({ 'data-copy-value': '' });
  let emptyCalls = 0;
  const emptyInstance = new SpellCopyButton(emptyButton, {
    timers: makeTimers(),
    copy: async () => { emptyCalls += 1; },
  });
  emptyButton.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(emptyCalls, 0, 'empty value skips copy');
  assert.strictEqual(emptyButton.classList.contains('is-copied'), false);
  emptyInstance.destroy();

  const failButton = makeButton({ 'data-copy-value': 'x' });
  const failInstance = new SpellCopyButton(failButton, {
    timers: makeTimers(),
    copy: async () => { throw new Error('denied'); },
  });
  failButton.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(failButton.classList.contains('is-copied'), false, 'failed copy stays in default state');
  failInstance.destroy();

  // bindAll wires buttons once, even when called again.
  const one = makeButton({ 'data-copy-value': 'one' });
  const two = makeButton({ 'data-copy-value': 'two' });
  const scope = {
    querySelectorAll: (selector) => (selector === '[data-copy-button]' ? [one, two] : []),
    ownerDocument: {},
  };
  const copies = [];
  const bound = SpellCopyButton.bindAll(scope, {
    timers: makeTimers(),
    copy: async (value) => { copies.push(value); },
  });
  assert.strictEqual(bound.length, 2, 'bindAll returns one instance per button');
  const second = SpellCopyButton.bindAll(scope, { copy: async () => {} });
  assert.strictEqual(second.length, 0, 'already-bound buttons are not rebound');
  assert.strictEqual(one.listenerCount('click'), 1, 'no duplicate click listeners');
  one.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepStrictEqual(copies, ['one']);
  bound.forEach((instance) => instance.destroy());

  console.log('copy-button: all tests passed');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
