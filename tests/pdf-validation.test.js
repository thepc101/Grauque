const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const parser = require('../src/main/pdf-parser');

(async () => {
  await assert.rejects(parser.extractText(null), /invalid pdf request/i);
  await assert.rejects(parser.extractText({ filePath: 42 }), /file path/i);
  await assert.rejects(parser.extractText({ filePath: '/tmp/not-a-pdf.txt' }), /only pdf/i);
  await assert.rejects(parser.extractText({ filePath: path.join(os.tmpdir(), 'missing-grauque-file.pdf') }), /not found|invalid/i);
  await assert.rejects(parser.extractText({ fileData: 123 }), /invalid|not found/i);
  await assert.rejects(
    parser.extractText({ fileData: Buffer.alloc(51 * 1024 * 1024) }),
    /too large/i,
    'oversized buffers are rejected before extraction'
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-pdf-validation-'));
  const pdfPath = path.join(tmp, 'valid.pdf');
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'dummy.pdf'), pdfPath);
  const originalNative = parser.runNativeExtract;
  const seenPages = [];
  parser.runNativeExtract = async (_bin, _file, pages) => {
    seenPages.push(pages);
    return {
      success: true,
      title: 'stub',
      totalPages: 1,
      processedPages: 1,
      text: '--- PAGE 1 ---\nStub text',
      pages: [{ page: 1, text: 'Stub text' }]
    };
  };
  try {
    await parser.extractText({ filePath: pdfPath, maxPages: 9999 });
    await parser.extractText({ filePath: pdfPath, maxPages: 0 });
    await parser.extractText({ filePath: pdfPath, maxPages: 'not-a-number' });
    assert.deepStrictEqual(seenPages, [500, 1, 200], 'maxPages is clamped to an integer 1..500');
  } finally {
    parser.runNativeExtract = originalNative;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('PDF validation: ok');
})().catch((error) => { console.error(error); process.exit(1); });
