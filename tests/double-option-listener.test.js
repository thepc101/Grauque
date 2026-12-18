const assert = require('assert');
const { EventEmitter } = require('events');
const {
  startDoubleOptionListener,
  stopDoubleOptionListener,
  getAccessibilityStatus,
  __setTestHooksForTests
} = require('../src/main/double-option-listener');

function makeFakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kills = [];
  child.kill = (signal) => {
    child.kills.push(signal);
  };
  return child;
}

const children = [];
const spawns = [];
function fakeSpawn(command, args, options) {
  const child = makeFakeChild();
  children.push(child);
  spawns.push({ command, args, options });
  return child;
}

try {
  __setTestHooksForTests({ spawn: fakeSpawn, helperPath: '/tmp/fake-opt-tap-listener' });
  stopDoubleOptionListener();

  let triggered = 0;
  assert.strictEqual(startDoubleOptionListener(() => { triggered += 1; }), true, 'first start succeeds');
  const first = children[0];

  // Starting again (e.g. while prompting for accessibility) must stop the old
  // helper instead of running two global Option listeners side by side.
  assert.strictEqual(startDoubleOptionListener(() => { triggered += 1; }), true, 'second start succeeds');
  const second = children[1];
  assert.strictEqual(first.kills.length, 1, 'old helper is stopped before spawning a new one');
  assert.strictEqual(first.kills[0], 'SIGTERM');

  // An old helper exiting later must not clear the new helper handle.
  first.emit('exit', 0);
  stopDoubleOptionListener();
  assert.strictEqual(second.kills.length, 1, 'current helper is still tracked after old exit');
  assert.strictEqual(children.length, 2, 'exactly two helpers spawned');

  // Partial stdout chunks must be buffered until a complete line arrives.
  assert.strictEqual(startDoubleOptionListener(() => { triggered += 1; }), true, 'third start succeeds');
  const third = children[2];
  third.stdout.emit('data', Buffer.from('STATUS:TRUSTED\nDOUBL'));
  assert.strictEqual(getAccessibilityStatus(), true, 'complete status line is processed');
  assert.strictEqual(triggered, 0, 'partial DOUBL line waits for the rest');
  third.stdout.emit('data', Buffer.from('E_OPTION\n'));
  assert.strictEqual(triggered, 1, 'split DOUBLE_OPTION line fires once');
  third.stdout.emit('data', Buffer.from('DOUBLE_OPTION\r\n'));
  assert.strictEqual(triggered, 2, 'CRLF lines still fire');
  third.stdout.emit('data', Buffer.from('STATUS:UNTRUSTED\n'));
  assert.strictEqual(getAccessibilityStatus(), false, 'untrusted status updates');
  stopDoubleOptionListener();
} finally {
  stopDoubleOptionListener();
  __setTestHooksForTests({ spawn: require('child_process').spawn, helperPath: null });
}

console.log('PASS double option listener');
