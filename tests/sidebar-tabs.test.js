'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'sidebar-tabs.js'), 'utf8');

function makeClassList() {
  const set = new Set();
  return {
    add: (name) => set.add(name),
    remove: (name) => set.delete(name),
    contains: (name) => set.has(name),
  };
}

function makeElement({ attrs = {}, offsetLeft = 0, offsetWidth = 0 } = {}) {
  const listeners = {};
  return {
    attrs: { ...attrs },
    offsetLeft,
    offsetWidth,
    style: {},
    tabIndex: 0,
    focused: false,
    classList: makeClassList(),
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((candidate) => candidate !== fn);
    },
    dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event)); },
    focus() { this.focused = true; },
  };
}

function loadHelper({ reducedMotion = false } = {}) {
  const glider = makeElement();
  const rail = makeElement({ offsetWidth: 200 });
  rail.querySelector = (selector) => (selector === '.sidebar-tab-glider' ? glider : null);

  const chats = makeElement({ attrs: { 'data-sidebar-tab': 'chats' }, offsetLeft: 2, offsetWidth: 96 });
  const projects = makeElement({ attrs: { 'data-sidebar-tab': 'projects' }, offsetLeft: 100, offsetWidth: 96 });
  const historyEl = makeElement();
  const selected = [];
  const windowListeners = {};
  const document = { fonts: undefined };
  const sandbox = {
    console,
    document,
    window: {
      matchMedia: () => ({ matches: reducedMotion }),
      addEventListener: (type, fn) => { (windowListeners[type] = windowListeners[type] || []).push(fn); },
      removeEventListener: (type, fn) => {
        if (!windowListeners[type]) return;
        windowListeners[type] = windowListeners[type].filter((candidate) => candidate !== fn);
      },
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'sidebar-tabs.js' });

  const SidebarTabs = sandbox.window.SidebarTabs;
  const controller = new SidebarTabs(rail, [chats, projects], {
    onSelect: (name) => selected.push(name),
    historyEl,
  });
  return { SidebarTabs, controller, glider, rail, chats, projects, historyEl, selected, windowListeners };
}

function testNextIndex() {
  const { SidebarTabs } = loadHelper();
  assert.strictEqual(SidebarTabs.nextIndex('ArrowRight', 0, 2), 1, 'ArrowRight advances');
  assert.strictEqual(SidebarTabs.nextIndex('ArrowLeft', 0, 2), 1, 'ArrowLeft wraps to the last tab');
  assert.strictEqual(SidebarTabs.nextIndex('Home', 1, 2), 0, 'Home selects the first tab');
  assert.strictEqual(SidebarTabs.nextIndex('End', 0, 2), 1, 'End selects the last tab');
  assert.strictEqual(SidebarTabs.nextIndex('Enter', 0, 2), 0, 'unknown keys leave selection unchanged');
  assert.strictEqual(SidebarTabs.nextIndex('ArrowRight', 0, 0), 0, 'empty tab list is safe');
}

function testSyncGeometryAndMorph() {
  const { controller, glider, chats, projects, historyEl } = loadHelper();

  controller.sync('chats');
  assert.strictEqual(glider.style.width, '96px', 'initial glider width matches the active tab');
  assert.strictEqual(glider.style.transform, 'translate3d(2px, 0, 0)', 'initial glider sits over Chats');
  assert.strictEqual(chats.tabIndex, 0, 'active tab is tabbable');
  assert.strictEqual(projects.tabIndex, -1, 'inactive tab is removed from tab order');
  assert.strictEqual(historyEl.classList.contains('is-switching'), false, 'initial sync does not animate');

  controller.sync('projects');
  assert.strictEqual(glider.style.transform, 'translate3d(100px, 0, 0)', 'glider moves to Projects');
  assert.strictEqual(glider.style.width, '96px', 'glider keeps the measured width');
  assert.strictEqual(projects.tabIndex, 0, 'Projects becomes tabbable');
  assert.strictEqual(chats.tabIndex, -1, 'Chats leaves the tab order');
  assert.strictEqual(historyEl.classList.contains('is-switching'), true, 'selection change triggers the shared morph');
  historyEl.dispatch('animationend', {});
  assert.strictEqual(historyEl.classList.contains('is-switching'), false, 'morph class clears when the animation ends');

  controller.sync('projects');
  assert.strictEqual(historyEl.classList.contains('is-switching'), false, 'repeating the same selection does not re-animate');

  controller.sync('chats');
  assert.strictEqual(historyEl.classList.contains('is-switching'), true, 'switching back morphs again');
}

function testZeroWidthIsIgnored() {
  const { controller, glider, projects } = loadHelper();
  controller.sync('chats');
  projects.offsetWidth = 0;
  controller.sync('projects');
  assert.strictEqual(glider.style.width, '96px', 'zero-width tab does not overwrite glider width');
  assert.strictEqual(glider.style.transform, 'translate3d(2px, 0, 0)', 'zero-width tab does not overwrite glider position');
  assert.ok(!String(glider.style.transform).includes('NaN'), 'no NaN geometry');
}

function testReducedMotionSkipsMorph() {
  const { controller, historyEl } = loadHelper({ reducedMotion: true });
  controller.sync('chats');
  controller.sync('projects');
  assert.strictEqual(historyEl.classList.contains('is-switching'), false, 'reduced motion skips the panel morph');
}

function testKeyboardNavigation() {
  const { controller, rail, chats, projects, selected } = loadHelper();
  controller.sync('chats');
  let prevented = false;
  rail.dispatch('keydown', { key: 'ArrowRight', preventDefault() { prevented = true; } });
  assert.strictEqual(prevented, true, 'handled arrow key prevents page scroll');
  assert.deepStrictEqual(selected, ['projects'], 'ArrowRight asks the app to select Projects');
  assert.strictEqual(projects.focused, true, 'focus follows selection');
  assert.strictEqual(chats.focused, false, 'unselected tab is not focused');

  prevented = false;
  controller.sync('projects');
  rail.dispatch('keydown', { key: 'Home', preventDefault() { prevented = true; } });
  assert.deepStrictEqual(selected, ['projects', 'chats'], 'Home asks for the first tab');
  assert.strictEqual(chats.focused, true, 'Home moves focus to Chats');
  assert.strictEqual(prevented, true, 'Home prevents default scrolling');

  prevented = false;
  rail.dispatch('keydown', { key: 'Tab', preventDefault() { prevented = true; } });
  assert.strictEqual(prevented, false, 'unrelated keys are untouched');
}

testNextIndex();
testSyncGeometryAndMorph();
testZeroWidthIsIgnored();
testReducedMotionSkipsMorph();
testKeyboardNavigation();
console.log('sidebar-tabs: all tests passed');
