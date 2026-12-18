const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sanitizeTtsVoice, pruneTtsCache } = require('../src/main/tts-utils');

assert.strictEqual(sanitizeTtsVoice(''), 'Samantha');
assert.strictEqual(sanitizeTtsVoice(null), 'Samantha');
assert.strictEqual(sanitizeTtsVoice('--help'), 'Samantha');
assert.strictEqual(sanitizeTtsVoice('Samantha; rm -rf /'), 'Samantha');
assert.strictEqual(sanitizeTtsVoice('Alex'), 'Alex');
assert.strictEqual(sanitizeTtsVoice('Eddy (English (US))'), 'Eddy (English (US))');
assert.strictEqual(sanitizeTtsVoice('Alex', 'Alex'), 'Alex');
assert.strictEqual(sanitizeTtsVoice('', 'Alex'), 'Alex');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-tts-cache-'));
try {
  const now = 1_800_000_000_000;
  const old = path.join(dir, 'old.m4a');
  const fresh = path.join(dir, 'fresh.m4a');
  const newest = path.join(dir, 'newest.m4a');
  const ignored = path.join(dir, 'keep.txt');
  fs.writeFileSync(old, Buffer.alloc(512, 'o'));
  fs.writeFileSync(fresh, Buffer.alloc(512, 'f'));
  fs.writeFileSync(newest, Buffer.alloc(512, 'n'));
  fs.writeFileSync(ignored, 'ignore');
  fs.utimesSync(old, now / 1000 - 8 * 24 * 60 * 60, now / 1000 - 8 * 24 * 60 * 60);
  fs.utimesSync(fresh, now / 1000 - 100, now / 1000 - 100);
  fs.utimesSync(newest, now / 1000 - 10, now / 1000 - 10);

  const first = pruneTtsCache(dir, { now, maxAgeMs: 7 * 24 * 60 * 60 * 1000, maxFiles: 10 });
  assert.strictEqual(first.removed, 1);
  assert.strictEqual(fs.existsSync(old), false, 'old cache entry removed');
  assert.strictEqual(fs.existsSync(fresh), true, 'fresh cache entry kept');
  assert.strictEqual(fs.existsSync(ignored), true, 'non-audio files untouched');

  const second = pruneTtsCache(dir, { now, maxAgeMs: 7 * 24 * 60 * 60 * 1000, maxFiles: 1 });
  assert.strictEqual(second.removed, 1);
  assert.strictEqual(fs.existsSync(fresh), false, 'oldest file removed when maxFiles exceeded');
  assert.strictEqual(fs.existsSync(newest), true, 'newest file retained');
  assert.strictEqual(fs.existsSync(ignored), true);

  const missing = pruneTtsCache(path.join(dir, 'missing'));
  assert.strictEqual(missing.removed, 0);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('tts utils: ok');
