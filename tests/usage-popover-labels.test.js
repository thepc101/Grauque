const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/usage-popover.js'), 'utf8');

function makeElement() {
  return {
    textContent: '',
    title: '',
    style: {},
    classList: { toggle() {}, remove() {}, add() {} },
    setAttribute() {},
    addEventListener() {}
  };
}

const elements = new Map();
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, makeElement());
    return elements.get(id);
  }
};
let pushUpdate = null;
const windowObj = {
  addEventListener() {},
  grauqueApi: {
    getUsage: async () => ({ apiKeyConfigured: true }),
    onUsageUpdate: (callback) => { pushUpdate = callback; },
    onUsagePopoverShown() {},
    closeUsagePopover() {},
    openMainWindow() {},
    openQuickPrompt() {}
  }
};
windowObj.window = windowObj;
const context = {
  window: windowObj,
  document,
  console,
  Intl,
  setInterval: () => 1,
  clearInterval() {},
  setTimeout,
  clearTimeout
};
vm.createContext(context);
vm.runInContext(source, context, { filename: 'usage-popover.js' });
assert.strictEqual(typeof pushUpdate, 'function', 'usage updates are subscribed');

pushUpdate({ apiKeyConfigured: true, lastModel: 'qwen/qwen3.8-27b' });
assert.strictEqual(document.getElementById('usage-model').textContent, 'Grauque Image (qwen/qwen3.8-27b)');
assert.strictEqual(document.getElementById('usage-model').title, 'Grauque Image (qwen/qwen3.8-27b)');

pushUpdate({ apiKeyConfigured: true, lastModel: 'meta-llama/llama-4-scout-17b' });
assert.strictEqual(document.getElementById('usage-model').textContent, 'Other model (meta-llama/llama-4-scout-17b)', 'unknown models show their real id');

pushUpdate({ apiKeyConfigured: true, currentModel: 'openai/gpt-oss-20b' });
assert.strictEqual(document.getElementById('usage-model').textContent, 'Grauque Medium (openai/gpt-oss-20b)', 'current model fallback keeps its exact id');

pushUpdate({ apiKeyConfigured: true });
assert.strictEqual(document.getElementById('usage-model').textContent, 'AI usage');

assert(source.includes('latest.lastModel || latest.currentModel') && source.includes('modelLabel(latest.lastModel || latest.currentModel)'), 'popover still labels the model that produced the latest usage');
console.log('PASS usage popover model labels');
