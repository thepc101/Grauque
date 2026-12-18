const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/tooltip-layer.js'), 'utf8');

assert(/adapted from HeroUI "Tooltip"/.test(source), 'source credits HeroUI Tooltip');
assert(/Copyright 2025 NextUI Inc\./.test(source), 'source keeps the HeroUI copyright');
assert(/Apache License, Version 2\.0/.test(source) && source.includes('heroui-inc/heroui/blob/v3/LICENSE'), 'source keeps Apache-2.0 notice');
assert(source.includes('heroui.com/docs/react/components/tooltip'), 'source links the HeroUI docs');
assert(source.includes('data-tooltip=true') || source.includes('data-tooltip') , 'supports explicit tooltip text');
assert(source.includes('aria-describedby') && source.includes("setAttribute('role', 'tooltip')"), 'tooltip is described accessibly');
assert(source.includes('focus-visible') && source.includes("event.key === 'Escape'"), 'keyboard focus and Escape are handled');
assert(source.includes('prefers-reduced-motion'), 'reduced motion is respected');

const context = {
  window: { addEventListener() {}, removeEventListener() {}, innerWidth: 800, innerHeight: 600 },
  console,
  setTimeout,
  clearTimeout
};
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'tooltip-layer.js' });
const TooltipLayer = context.window.TooltipLayer;
assert.strictEqual(typeof TooltipLayer, 'function');

const baseTrigger = { left: 350, top: 200, width: 100, height: 30, bottom: 230 };
let placed = TooltipLayer.computePlacement(baseTrigger, { width: 120, height: 28 }, { width: 800, height: 600 });
assert.deepStrictEqual({ ...placed }, { placement: 'top', left: 340, top: 164, arrowLeft: 60 });

// Flips below when there is no room above.
placed = TooltipLayer.computePlacement(
  { left: 350, top: 10, width: 100, height: 30, bottom: 40 },
  { width: 120, height: 28 },
  { width: 800, height: 600 }
);
assert.strictEqual(placed.placement, 'bottom');
assert.strictEqual(placed.top, 48);

// Clamps against the left/right viewport edges and keeps the arrow inside.
placed = TooltipLayer.computePlacement(
  { left: 0, top: 200, width: 20, height: 30, bottom: 230 },
  { width: 160, height: 28 },
  { width: 800, height: 600 }
);
assert.strictEqual(placed.left, 8);
assert.strictEqual(placed.arrowLeft, 10);

placed = TooltipLayer.computePlacement(
  { left: 380, top: 200, width: 20, height: 30, bottom: 230 },
  { width: 160, height: 28 },
  { width: 400, height: 600 }
);
assert.strictEqual(placed.left, 232);
assert.strictEqual(placed.arrowLeft, 150);

// Explicit data-tooltip wins over the title fallback; blanks are ignored.
const layer = new TooltipLayer({});
const explicit = { hasAttribute: (name) => name === 'data-tooltip', getAttribute: (name) => (name === 'data-tooltip' ? '  Save changes  ' : null) };
assert.strictEqual(layer._textFor(explicit), 'Save changes');
const titled = { hasAttribute: (name) => name === 'title', getAttribute: (name) => (name === 'title' ? '  Copy  ' : null) };
assert.strictEqual(layer._textFor(titled), 'Copy');
const disabled = { hasAttribute: (name) => name === 'data-tooltip' || name === 'title', getAttribute: (name) => (name === 'data-tooltip' ? 'false' : 'Copy') };
assert.strictEqual(layer._textFor(disabled), '');
assert.strictEqual(layer._textFor(null), '');

// Listener lifecycle.
const docEvents = new Map();
const fakeDoc = {
  addEventListener: (name, fn) => docEvents.set(name, (docEvents.get(name) || 0) + 1),
  removeEventListener: (name, fn) => docEvents.set(name, (docEvents.get(name) || 0) - 1)
};
const attached = new TooltipLayer(fakeDoc).attach();
assert(docEvents.get('pointerover') === 1 && docEvents.get('focusin') === 1 && docEvents.get('keydown') === 1, 'tooltip layer listens for pointer and keyboard input');
attached.destroy();
assert(docEvents.get('pointerover') === 0 && docEvents.get('keydown') === 0, 'destroy removes delegated listeners');

console.log('PASS tooltip layer');
