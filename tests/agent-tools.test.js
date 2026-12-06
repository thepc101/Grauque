const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  AgentToolError, resolveInside, listFiles, readFile, MAX_READ_CHARS
} = require('../src/main/agent-tools');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-agent-read-'));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-agent-outside-'));
try {
  fs.mkdirSync(path.join(root, 'notes'));
  fs.writeFileSync(path.join(root, 'readme.txt'), 'hello workspace');
  fs.writeFileSync(path.join(root, 'notes', 'page.md'), 'nested');
  fs.writeFileSync(path.join(root, 'binary.bin'), Buffer.from([0, 1, 2, 3]));
  fs.writeFileSync(path.join(root, '.hidden'), 'secret');
  fs.symlinkSync(outside, path.join(root, 'escape'));
  fs.writeFileSync(path.join(outside, 'loot.txt'), 'outside');
  fs.writeFileSync(path.join(root, 'long.txt'), 'x'.repeat(MAX_READ_CHARS + 50));

  assert.strictEqual(resolveInside(root, 'readme.txt'), path.join(fs.realpathSync(root), 'readme.txt'));
  assert.throws(() => resolveInside(root, '../loot.txt'), (e) => e instanceof AgentToolError && e.code === 'OUTSIDE_WORKSPACE');
  assert.throws(() => resolveInside(root, path.join(outside, 'loot.txt')), (e) => e.code === 'OUTSIDE_WORKSPACE');
  assert.throws(() => resolveInside(root, 'escape/loot.txt'), (e) => e.code === 'OUTSIDE_WORKSPACE');

  const listing = listFiles(root);
  assert.deepStrictEqual(listing.entries.map((entry) => entry.name), ['notes', 'binary.bin', 'long.txt', 'readme.txt']);
  assert.strictEqual(listing.entries.find((entry) => entry.name === 'notes').type, 'dir');
  assert(!listing.entries.some((entry) => entry.name === '.hidden'), 'hidden entries skipped');
  assert(!listing.entries.some((entry) => entry.name === 'escape'), 'symlinks skipped');

  assert.strictEqual(readFile(root, 'readme.txt').content, 'hello workspace');
  assert.strictEqual(readFile(root, 'notes/page.md').content, 'nested');
  assert.throws(() => readFile(root, 'binary.bin'), (e) => e.code === 'BINARY_FILE');
  assert.throws(() => readFile(root, 'missing.txt'), (e) => e.code === 'NOT_FOUND');
  const long = readFile(root, 'long.txt');
  assert.strictEqual(long.content.length, MAX_READ_CHARS);
  assert.strictEqual(long.truncated, true);
  assert.throws(() => listFiles(path.join(root, 'nope')), (e) => e.code === 'WORKSPACE_MISSING');
  console.log('agent-tools reads: ok');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
}
