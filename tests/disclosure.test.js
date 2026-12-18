const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/disclosure.js'), 'utf8');

assert(/adapted from HeroUI "Disclosure"/.test(source), 'source credits HeroUI Disclosure');
assert(/Copyright 2025 NextUI Inc\./.test(source), 'source keeps the HeroUI copyright');
assert(/Apache License, Version 2\.0/.test(source) && source.includes('heroui-inc/heroui/blob/v3/LICENSE'), 'source keeps Apache-2.0 notice');
assert(source.includes('heroui.com/docs/react/components/disclosure'), 'source links the HeroUI docs');
assert(source.includes('prefers-reduced-motion') && source.includes('aria-expanded'), 'reduced motion and expanded state are handled');

const context = { window: { matchMedia: () => ({ matches: false }) }, console, setTimeout, clearTimeout };
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'disclosure.js' });
const Disclosure = context.window.Disclosure;
assert.strictEqual(typeof Disclosure, 'function');

// Content discovery.
const body = { tagName: 'DIV', className: 'reasoning-content' };
const summary = { tagName: 'SUMMARY' };
assert.strictEqual(
  Disclosure.contentFor({ querySelector: () => null, children: [summary, body] }),
  body,
  'falls back to the first non-summary child'
);
const marked = { tagName: 'DIV', className: 'disclosure-content' };
assert.strictEqual(
  Disclosure.contentFor({ querySelector: (selector) => (selector.includes('.disclosure-content') ? marked : null), children: [summary, body] }),
  marked,
  'prefers an explicit disclosure-content wrapper'
);

function makeScenario(initialOpen) {
  const animations = [];
  const content = {
    tagName: 'DIV',
    style: { overflow: '' },
    scrollHeight: 120,
    getBoundingClientRect: () => ({ height: 80 }),
    animate: (keyframes, options) => {
      const anim = {
        keyframes,
        options,
        cancelled: false,
        cancel() { this.cancelled = true; },
        finished: Promise.resolve()
      };
      animations.push(anim);
      return anim;
    }
  };
  const details = {
    tagName: 'DETAILS',
    open: initialOpen,
    dataset: {},
    children: [summary, content],
    querySelector: (selector) => {
      if (selector.includes('.disclosure-content')) return null;
      return selector.includes('summary') ? summary : null;
    },
    matches: (selector) => selector.includes('disclosure'),
    setAttribute(name, value) { this.attrs = this.attrs || {}; this.attrs[name] = value; }
  };
  summary.parentElement = details;
  summary.attributes = {};
  summary.setAttribute = (name, value) => { summary.attributes[name] = value; };
  const doc = { addEventListener() {}, removeEventListener() {} };
  return { details, summary, content, animations, disclosure: new Disclosure(doc).attach() };
}

function click(disclosure, summary) {
  let prevented = false;
  const event = {
    defaultPrevented: false,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    preventDefault() { prevented = true; },
    target: { closest: (selector) => (selector === 'summary' ? summary : null) }
  };
  disclosure.handleClick(event);
  return prevented;
}

(async () => {
  // Closing animates height/opacity, then closes the details.
  const closing = makeScenario(true);
  assert.strictEqual(click(closing.disclosure, closing.summary), true, 'summary click is intercepted');
  assert.strictEqual(closing.details.open, true, 'details stay open while collapsing');
  assert.strictEqual(closing.details.dataset.disclosureClosing, 'true');
  assert.strictEqual(closing.summary.attributes['aria-expanded'], 'false');
  assert.strictEqual(closing.animations.length, 1);
  assert.deepStrictEqual(Array.from(closing.animations[0].keyframes, (frame) => frame.height), ['80px', '0px']);
  await Promise.resolve();
  await Promise.resolve();
  assert.strictEqual(closing.details.open, false, 'closes after the collapse animation');
  assert.strictEqual(closing.details.dataset.disclosureClosing, undefined);
  assert.strictEqual(closing.content.style.overflow, '');
  assert.strictEqual(closing.animations[0].cancelled, true);

  // Opening animates from zero to the measured scroll height.
  const opening = makeScenario(false);
  assert.strictEqual(click(opening.disclosure, opening.summary), true);
  assert.strictEqual(opening.details.open, true, 'opens immediately so height can be measured');
  assert.strictEqual(opening.summary.attributes['aria-expanded'], 'true');
  assert.strictEqual(opening.animations.length, 1);
  assert.deepStrictEqual(Array.from(opening.animations[0].keyframes, (frame) => frame.height), ['0px', '120px']);
  await Promise.resolve();
  await Promise.resolve();
  assert.strictEqual(opening.content.style.overflow, '');

  // Clicking again while the animation runs is ignored.
  const locked = makeScenario(true);
  click(locked.disclosure, locked.summary);
  click(locked.disclosure, locked.summary);
  assert.strictEqual(locked.animations.length, 1, 'rapid double-click does not stack animations');
  await Promise.resolve();
  await Promise.resolve();

  // Non-disclosure details are left to native behavior.
  const plainDetails = { tagName: 'DETAILS', matches: () => false };
  const plainSummary = { parentElement: plainDetails };
  let prevented = true;
  new Disclosure({}).handleClick({
    defaultPrevented: false,
    metaKey: false, ctrlKey: false, shiftKey: false, altKey: false,
    preventDefault() { prevented = false; },
    target: { closest: (selector) => (selector === 'summary' ? plainSummary : null) }
  });
  assert.strictEqual(prevented, true, 'ordinary details elements are not intercepted');

  // Reduced motion flips state without animating.
  context.window.matchMedia = () => ({ matches: true });
  const reduced = makeScenario(true);
  click(reduced.disclosure, reduced.summary);
  assert.strictEqual(reduced.details.open, false);
  assert.strictEqual(reduced.animations.length, 0);

  // enhance() syncs aria-expanded for static panels.
  const enhanced = [];
  const enhancer = new Disclosure({});
  enhancer.enhance({
    querySelectorAll: () => [
      { open: true, dataset: {}, querySelector: () => ({ attributes: {}, setAttribute(name, value) { enhanced.push([name, value]); } }) },
      { open: false, dataset: {}, querySelector: () => ({ attributes: {}, setAttribute(name, value) { enhanced.push([name, value]); } }) }
    ]
  });
  assert.deepStrictEqual(enhanced, [['aria-expanded', 'true'], ['aria-expanded', 'false']]);

  console.log('PASS disclosure');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
