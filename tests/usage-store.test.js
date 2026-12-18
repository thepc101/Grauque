const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { UsageStore, localDateKey } = require('../src/main/usage-store');

const dayOne = new Date(2026, 11, 18, 10, 0, 0).getTime();
const dayTwo = new Date(2026, 11, 19, 8, 0, 0).getTime();
let now = dayOne;

const store = new UsageStore({ now: () => now });

// Fresh store starts empty.
let snap = store.getSnapshot();
assert.strictEqual(snap.date, localDateKey(dayOne));
assert.strictEqual(snap.requests, 0);
assert.strictEqual(snap.tokens, 0);
assert.strictEqual(snap.rateWindow, null);

// Responses accumulate locally and clamp junk values.
snap = store.report({ type: 'response', tokens: 120, model: 'openai/gpt-oss-120b' });
assert.strictEqual(snap.requests, 1);
assert.strictEqual(snap.tokens, 120);
assert.strictEqual(snap.lastModel, 'openai/gpt-oss-120b');
snap = store.recordResponse({ tokens: -50, model: 'openai/gpt-oss-20b' });
assert.strictEqual(snap.requests, 2, 'zero/invalid token replies still count as requests');
assert.strictEqual(snap.tokens, 120, 'negative tokens are ignored');
assert.strictEqual(snap.lastModel, 'openai/gpt-oss-20b');

// Groq rate-limit window snapshot.
now = dayOne + 1000;
snap = store.report({ type: 'rate-window', limitTokens: 8000, remainingTokens: 6500, resetTokensMs: 45000, model: 'openai/gpt-oss-120b' });
assert.deepStrictEqual(snap.rateWindow, {
  limitTokens: 8000,
  usedTokens: 1500,
  remainingTokens: 6500,
  resetAt: now + 45000
});
assert.strictEqual(snap.lastModel, 'openai/gpt-oss-120b', 'rate window records the model that produced it');

// Malformed windows do not overwrite the good snapshot or model.
snap = store.report({ type: 'rate-window', limitTokens: 0, remainingTokens: 10, resetTokensMs: 1000, model: 'bogus/model' });
assert.strictEqual(snap.rateWindow.limitTokens, 8000);
assert.strictEqual(snap.lastModel, 'openai/gpt-oss-120b', 'malformed window does not change the model');
snap = store.report({ type: 'rate-window', limitTokens: 8000, remainingTokens: 9000, resetTokensMs: 45000 });
assert.strictEqual(snap.rateWindow.usedTokens, 0, 'remaining above limit clamps to zero usage');
snap = store.report({ type: 'rate-window', limitTokens: 8000, remainingTokens: 7000, resetAt: now + 30000 });
assert.strictEqual(snap.rateWindow.resetAt, now + 30000);

// Expired windows disappear without losing daily counters.
now += 60000;
snap = store.getSnapshot();
assert.strictEqual(snap.rateWindow, null);
assert.strictEqual(snap.requests, 2);
assert.strictEqual(snap.tokens, 120);

// Date rollover resets daily counters (and keeps requests/tokens sane).
now = dayTwo;
snap = store.getSnapshot();
assert.strictEqual(snap.date, localDateKey(dayTwo));
assert.strictEqual(snap.requests, 0);
assert.strictEqual(snap.tokens, 0);
assert.strictEqual(snap.lastModel, '');

// Persistence roundtrip and corrupt-file recovery.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-usage-'));
try {
  const filePath = path.join(dir, 'usage.json');
  now = dayOne + 5000;
  const persisted = new UsageStore({ filePath, now: () => now, saveDelayMs: 60000 });
  persisted.recordResponse({ tokens: 333, model: 'openai/gpt-oss-120b' });
  persisted.recordRateWindow({ limitTokens: 8000, remainingTokens: 7200, resetTokensMs: 30000, model: 'qwen/qwen3.8-27b' });
  persisted.flush();
  const reloaded = new UsageStore({ filePath, now: () => now + 1000 });
  const loaded = reloaded.getSnapshot();
  assert.strictEqual(loaded.requests, 1);
  assert.strictEqual(loaded.tokens, 333);
  assert.strictEqual(loaded.rateWindow.usedTokens, 800);
  assert.strictEqual(loaded.lastModel, 'qwen/qwen3.8-27b', 'rate-window model persists across restart');

  fs.writeFileSync(filePath, '[]');
  const recovered = new UsageStore({ filePath, now: () => now });
  assert.strictEqual(recovered.getSnapshot().requests, 0, 'array json degrades to fresh state');
  fs.writeFileSync(filePath, '{broken');
  const recovered2 = new UsageStore({ filePath, now: () => now });
  assert.strictEqual(recovered2.getSnapshot().tokens, 0, 'corrupt json degrades to fresh state');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('PASS usage store');
