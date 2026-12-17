'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'toast-stack.js'), 'utf8');

function makeClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((name) => set.add(name)),
    remove: (...names) => names.forEach((name) => set.delete(name)),
    contains: (name) => set.has(name),
    toString: () => [...set].join(' '),
  };
}

function makeElement(tag = 'div') {
  const listeners = {};
  const el = {
    tagName: String(tag).toUpperCase(),
    id: '',
    className: '',
    attrs: {},
    style: {},
    children: [],
    parentNode: null,
    textContent: '',
    removed: false,
    classList: makeClassList(),
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    remove() {
      this.removed = true;
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
      }
    },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((candidate) => candidate !== fn);
    },
    dispatch(type, event = {}) { (listeners[type] || []).forEach((fn) => fn(event)); },
  };
  Object.defineProperty(el, 'className', {
    get() { return el.classList.toString(); },
    set(value) { el.classList = makeClassList(); String(value || '').split(/\s+/).filter(Boolean).forEach((n) => el.classList.add(n)); },
  });
  return el;
}

function makeTimers() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextId++;
      pending.set(id, { fn, at: now + Math.max(0, Number(ms) || 0) });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    advance(ms) {
      const target = now + Math.max(0, Number(ms) || 0);
      while (true) {
        let next = null;
        for (const [id, task] of pending) {
          if (task.at <= target && (!next || task.at < next.task.at)) next = { id, task };
        }
        if (!next) break;
        pending.delete(next.id);
        now = next.task.at;
        next.task.fn();
      }
      now = target;
    },
    pendingCount: () => pending.size,
  };
}

function loadStack() {
  const body = makeElement('body');
  const document = {
    body,
    createElement: (tag) => makeElement(tag),
    getElementById: (id) => (id === 'toast-stack' ? container : null),
  };
  const container = makeElement('div');
  container.id = 'toast-stack';
  container.className = 'toast-stack';
  body.appendChild(container);
  const sandbox = { window: {}, document, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'toast-stack.js' });
  const ToastStack = sandbox.window.ToastStack;
  const timers = makeTimers();
  const stack = new ToastStack({ document, timers, duration: 2000, maxVisible: 2, exitMs: 150 });
  return { ToastStack, stack, container, body, document, timers };
}

function textOf(el) {
  return el.children.map((child) => child.textContent).join('');
}

// Exposes the helper and creates the container when missing.
{
  const body = makeElement('body');
  const document = {
    body,
    createElement: (tag) => makeElement(tag),
    getElementById: () => null,
  };
  const sandbox = { window: {}, document, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'toast-stack.js' });
  const stack = new sandbox.window.ToastStack({ document, timers: makeTimers() });
  stack.show('Hello');
  assert.strictEqual(body.children.length, 1, 'missing container is created in document.body');
  assert.strictEqual(body.children[0].id, 'toast-stack', 'created container uses the app id');
  assert.strictEqual(body.children[0].children.length, 1, 'toast is appended to the created container');
}

// Show, stack, trim to maxVisible, and auto-dismiss.
{
  const { stack, container, timers } = loadStack();
  const first = stack.show('First');
  const second = stack.show('Second', { type: 'success' });
  assert.strictEqual(container.children.length, 2, 'two toasts are visible');
  assert.strictEqual(textOf(container.children[0]), 'First');
  assert.strictEqual(textOf(container.children[1]), 'Second');
  assert.strictEqual(container.children[1].getAttribute('data-type'), 'success');
  assert.strictEqual(container.children[0].getAttribute('data-type'), 'info', 'neutral default type');

  const third = stack.show('Third', { duration: 500 });
  assert.strictEqual(container.children.length, 2, 'third toast trims the oldest to maxVisible');
  assert.strictEqual(textOf(container.children[0]), 'Second');
  assert.strictEqual(textOf(container.children[1]), 'Third');

  // Oldest toast exits after exitMs, newest keeps its shorter duration.
  timers.advance(150);
  assert.strictEqual(container.children.length, 2, 'second toast is still visible');
  assert.strictEqual(textOf(container.children[0]), 'Second');
  assert.ok(stack._toasts.some((record) => record.id === first) === false, 'trimmed toast is forgotten');

  timers.advance(350);
  assert.ok(stack._toasts.some((record) => record.id === third) === false, 'toast with custom duration dismisses');
  timers.advance(150);
  assert.strictEqual(container.children.length, 1, 'exited toast is removed after exit animation');
  assert.strictEqual(textOf(container.children[0]), 'Second');

  timers.advance(1600);
  timers.advance(150);
  assert.strictEqual(container.children.length, 0, 'auto-dismiss removes the last toast');
  assert.ok(second, 'ids are returned');
}

// Hover pauses the countdown and resuming finishes the remaining time.
{
  const { stack, container, timers } = loadStack();
  stack.show('Pause me', { duration: 1000 });
  timers.advance(400);
  container.dispatch('mouseenter');
  timers.advance(5000);
  assert.strictEqual(container.children.length, 1, 'hover keeps the toast open');
  container.dispatch('mouseleave');
  timers.advance(500);
  assert.strictEqual(container.children.length, 1, 'less than the remaining 600ms stays open');
  timers.advance(120);
  assert.strictEqual(stack._toasts.length, 0, 'countdown resumes from where it paused');
  timers.advance(150);
  assert.strictEqual(container.children.length, 0, 'toast leaves after the exit animation');
}

// Actions run and dismiss the toast.
{
  const { stack, container, timers } = loadStack();
  let acted = 0;
  stack.show('Copied', { action: { label: 'Undo', onClick: () => { acted += 1; } } });
  const action = container.children[0].children.find((child) => child.tagName === 'BUTTON');
  assert.ok(action, 'action button is rendered');
  assert.strictEqual(action.textContent, 'Undo');
  action.dispatch('click');
  assert.strictEqual(acted, 1, 'action callback runs');
  assert.strictEqual(stack._toasts.length, 0, 'action dismisses the toast');
  timers.advance(150);
  assert.strictEqual(container.children.length, 0, 'action toast is removed after exit');
}

// Text is assigned through textContent (no HTML injection).
{
  const { stack, container } = loadStack();
  stack.show('<img src=x onerror=alert(1)>');
  const message = container.children[0].children.find((child) => child.classList.contains('toast-message'));
  assert.strictEqual(message.textContent, '<img src=x onerror=alert(1)>', 'message text stays literal');
  assert.strictEqual(message.children.length, 0, 'no markup is parsed from the message');
}

// Destroy tears the stack down immediately, with no lingering timers/nodes.
{
  const { stack, container, timers } = loadStack();
  stack.show('One', { duration: 5000 });
  stack.show('Two', { duration: 5000 });
  stack.destroy();
  assert.strictEqual(container.children.length, 0, 'destroy removes toasts immediately');
  assert.strictEqual(stack._toasts.length, 0, 'destroy forgets all toasts');
  assert.strictEqual(timers.pendingCount(), 0, 'destroy clears every pending timer');
}

console.log('toast-stack: all tests passed');
