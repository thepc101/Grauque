const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/scroll-shadow.js'), 'utf8');

// Attribution stays attached to the HeroUI adaptation.
assert(/adapted from HeroUI "ScrollShadow"/.test(source), 'source credits HeroUI ScrollShadow');
assert(/Copyright 2025 NextUI Inc\./.test(source), 'source keeps the HeroUI copyright');
assert(/Apache License, Version 2\.0/.test(source) && source.includes('heroui-inc/heroui/blob/v3/LICENSE'), 'source keeps Apache-2.0 notice');
assert(source.includes('heroui.com/docs/react/components/scroll-shadow'), 'source links the HeroUI docs');

const context = { window: {}, console, setTimeout, clearTimeout };
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'scroll-shadow.js' });
const ScrollShadow = context.window.ScrollShadow;
assert.strictEqual(typeof ScrollShadow, 'function');

// Pure scroll state math.
const plain = (value) => ({ ...value });
assert.deepStrictEqual(plain(ScrollShadow.metrics(null)), { start: false, end: false, overflow: false });
assert.deepStrictEqual(
  plain(ScrollShadow.metrics({ scrollTop: 0, clientHeight: 200, scrollHeight: 500 })),
  { start: false, end: true, overflow: true },
  'top of a long list fades its bottom edge'
);
assert.deepStrictEqual(
  plain(ScrollShadow.metrics({ scrollTop: 150, clientHeight: 200, scrollHeight: 500 })),
  { start: true, end: true, overflow: true },
  'middle of a long list fades both edges'
);
assert.deepStrictEqual(
  plain(ScrollShadow.metrics({ scrollTop: 300, clientHeight: 200, scrollHeight: 500 })),
  { start: true, end: false, overflow: true },
  'bottom of a long list fades its top edge'
);
assert.deepStrictEqual(
  plain(ScrollShadow.metrics({ scrollTop: 0, clientHeight: 200, scrollHeight: 200 })),
  { start: false, end: false, overflow: false },
  'short content needs no fade'
);
assert.deepStrictEqual(
  plain(ScrollShadow.metrics({ scrollLeft: 0, clientWidth: 200, scrollWidth: 400 }, 'horizontal')),
  { start: false, end: true, overflow: true },
  'horizontal math mirrors vertical'
);

function fakeElement(initial = {}) {
  const attrs = new Map(Object.entries(initial.attrs || {}));
  const classes = new Set();
  const listeners = new Map();
  return {
    ...initial,
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      contains: (name) => classes.has(name)
    },
    setAttribute: (name, value) => attrs.set(name, String(value)),
    getAttribute: (name) => (attrs.has(name) ? attrs.get(name) : null),
    hasAttribute: (name) => attrs.has(name),
    removeAttribute: (name) => attrs.delete(name),
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
    _attrs: attrs,
    _classes: classes,
    _listeners: listeners
  };
}

// Attribute-driven fallback + CSS classes.
const el = fakeElement({ scrollTop: 0, clientHeight: 100, scrollHeight: 300 });
const instance = ScrollShadow.attach(el);
assert.strictEqual(instance.orientation, 'vertical');
assert(el.classList.contains('scroll-shadow') && el.classList.contains('scroll-shadow--vertical') && el.classList.contains('scroll-shadow--fade'), 'classes applied');
assert.strictEqual(el.getAttribute('data-scroll-shadow-mode'), 'auto');
assert.strictEqual(el.getAttribute('data-top-scroll'), 'false');
assert.strictEqual(el.getAttribute('data-bottom-scroll'), 'true');
assert.strictEqual(el.getAttribute('data-top-bottom-scroll'), null);

el.scrollTop = 100;
instance.update();
assert.strictEqual(el.getAttribute('data-top-scroll'), 'true');
assert.strictEqual(el.getAttribute('data-bottom-scroll'), 'true');
assert.strictEqual(el.getAttribute('data-top-bottom-scroll'), 'true');

el.scrollTop = 200;
instance.update();
assert.strictEqual(el.getAttribute('data-top-scroll'), 'true');
assert.strictEqual(el.getAttribute('data-bottom-scroll'), 'false');
assert.strictEqual(el.getAttribute('data-top-bottom-scroll'), null);

ScrollShadow.refresh(el);
assert.strictEqual(ScrollShadow.instances().includes(instance), true);
instance.destroy();
assert.strictEqual(ScrollShadow.instances().includes(instance), false);

const rail = fakeElement({
  attrs: { 'data-scroll-shadow-orientation': 'horizontal' },
  scrollLeft: 50,
  clientWidth: 100,
  scrollWidth: 300
});
const horizontal = ScrollShadow.attach(rail);
assert.strictEqual(horizontal.orientation, 'horizontal');
assert.strictEqual(rail.getAttribute('data-left-scroll'), 'true');
assert.strictEqual(rail.getAttribute('data-right-scroll'), 'true');
assert.strictEqual(rail.getAttribute('data-left-right-scroll'), 'true');
assert(rail.classList.contains('scroll-shadow--horizontal'));
horizontal.destroy();

console.log('PASS scroll shadow');
