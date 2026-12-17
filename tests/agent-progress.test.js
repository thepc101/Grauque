'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'agent-progress.js'), 'utf8');
const sandbox = { window: {}, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: 'agent-progress.js' });

const AgentProgress = sandbox.window.AgentProgress;

assert.strictEqual(typeof AgentProgress, 'object', 'AgentProgress is exposed on window');
assert.deepStrictEqual(
  [0, 400, 999, 1000, 59000, 60000, 61000].map((ms) => AgentProgress.formatElapsed(ms)),
  ['0:00', '0:00', '0:00', '0:01', '0:59', '1:00', '1:01'],
  'elapsed formats as m:ss'
);
assert.strictEqual(AgentProgress.formatElapsed(3600000), '1:00:00', 'hours format as h:mm:ss');
assert.strictEqual(AgentProgress.formatElapsed(3661000), '1:01:01', 'hour rollover keeps minutes and seconds');
assert.strictEqual(AgentProgress.formatElapsed(-5000), '0:00', 'negative elapsed clamps to zero');
assert.strictEqual(AgentProgress.formatElapsed('nonsense'), '0:00', 'non-numeric elapsed clamps to zero');
assert.strictEqual(AgentProgress.elapsed(1000, 4500), 3500, 'elapsed measures from startedAt');
assert.strictEqual(AgentProgress.elapsed(5000, 4500), 0, 'clock skew never yields negative elapsed');
assert.strictEqual(AgentProgress.elapsed('bad', 4500), 0, 'invalid startedAt yields zero');

console.log('agent-progress: all tests passed');
