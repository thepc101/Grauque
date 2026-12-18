const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fetchJsonBounded, downloadToFile } = require('../src/main/updater-io');

(async () => {
  const json = await fetchJsonBounded(
    async () => new Response(JSON.stringify({ tag_name: 'v4.6.2' }), { status: 200 }),
    'https://api.github.com/repos/example/releases/latest',
    { timeoutMs: 500 }
  );
  assert.deepStrictEqual(json, { tag_name: 'v4.6.2' });

  await assert.rejects(
    fetchJsonBounded(async () => new Response('no', { status: 500 }), 'https://api.github.com/x', { timeoutMs: 500 }),
    /500/
  );
  await assert.rejects(
    fetchJsonBounded(
      async () => new Response('x'.repeat(200), { status: 200 }),
      'https://api.github.com/x',
      { timeoutMs: 500, maxBytes: 16 }
    ),
    /too large|limit/i,
    'oversized release JSON is rejected'
  );
  await assert.rejects(
    fetchJsonBounded(
      (url, options) => new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
      'https://api.github.com/slow',
      { timeoutMs: 20 }
    ),
    /timed out/i,
    'release lookup times out'
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-updater-io-'));
  try {
    const out = path.join(tmp, 'update.dmg');
    const progress = [];
    const bodyStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.enqueue(new Uint8Array([4, 5]));
        controller.close();
      }
    });
    await downloadToFile({
      fetchImpl: async () => new Response(bodyStream, {
        status: 200,
        headers: { 'content-length': '5' }
      }),
      url: 'https://example.com/Grauque-4.6.2.dmg',
      filePath: out,
      onPct: (pct) => progress.push(pct),
      timeoutMs: 500,
      idleTimeoutMs: 500,
      maxBytes: 1024
    });
    assert.deepStrictEqual([...fs.readFileSync(out)], [1, 2, 3, 4, 5]);
    assert(progress.length > 0, 'progress is reported while downloading');

    const oversized = path.join(tmp, 'oversized.dmg');
    await assert.rejects(
      downloadToFile({
        fetchImpl: async () => new Response('1234567890', { status: 200 }),
        url: 'https://example.com/big.dmg',
        filePath: oversized,
        timeoutMs: 500,
        idleTimeoutMs: 500,
        maxBytes: 4
      }),
      /too large|limit/i,
      'oversized download is rejected'
    );
    assert.strictEqual(fs.existsSync(oversized), false, 'failed download leaves no partial file');

    const contentLengthOut = path.join(tmp, 'declared.dmg');
    await assert.rejects(
      downloadToFile({
        fetchImpl: async () => new Response('1234', {
          status: 200,
          headers: { 'content-length': '999999' }
        }),
        url: 'https://example.com/declared.dmg',
        filePath: contentLengthOut,
        timeoutMs: 500,
        idleTimeoutMs: 500,
        maxBytes: 100
      }),
      /too large|limit/i,
      'oversized content-length is rejected before buffering'
    );

    const stalled = path.join(tmp, 'stalled.dmg');
    await assert.rejects(
      downloadToFile({
        fetchImpl: async (url, options) => ({
          ok: true,
          status: 200,
          headers: { get: () => null },
          body: {
            getReader() {
              return {
                read: () => new Promise((resolve, reject) => {
                  options.signal.addEventListener('abort', () => reject(new Error('aborted')));
                }),
                cancel: async () => {}
              };
            }
          }
        }),
        url: 'https://example.com/stalled.dmg',
        filePath: stalled,
        timeoutMs: 1000,
        idleTimeoutMs: 20,
        maxBytes: 1024
      }),
      /timed out|stalled/i,
      'a stalled download times out'
    );
    assert.strictEqual(fs.existsSync(stalled), false, 'stalled download leaves no partial file');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log('updater io: ok');
})().catch((error) => { console.error(error); process.exit(1); });
