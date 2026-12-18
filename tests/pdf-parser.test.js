const assert = require('assert');
const fs = require('fs');
const path = require('path');
const parser = require('../src/main/pdf-parser');

(async () => {
  const file = path.join(__dirname, '..', 'bin', 'pdf-extract');
  assert(fs.existsSync(file), 'native PDF extractor is built');

  const pdfPath = path.join(require('os').tmpdir(), 'grauque-test-document.pdf');
  fs.copyFileSync(
    path.join(__dirname, 'fixtures', 'dummy.pdf'),
    pdfPath
  );
  const scannedPath = path.join(__dirname, 'fixtures', 'scanned.pdf');

  try {
    const byPath = await parser.extractText({ filePath: pdfPath, fileName: 'My Notes.pdf' });
    assert.strictEqual(byPath.success, true);
    assert.strictEqual(byPath.title, 'My Notes.pdf', 'attachment keeps the user-facing filename');
    assert.strictEqual(byPath.totalPages, 1);
    assert(byPath.text.includes('Dummy PDF file'), 'page text extracted');

    const byData = await parser.extractText({
      fileData: fs.readFileSync(pdfPath).toString('base64'),
      fileName: 'Pasted Document.pdf'
    });
    assert.strictEqual(byData.success, true);
    assert.strictEqual(byData.title, 'Pasted Document.pdf');
    assert(byData.text.includes('Dummy PDF file'), 'base64 path extracts text');

    // Image-only PDFs are read with macOS Vision OCR. Headless/CI macOS
    // images may ship without the on-device Vision text model; in that case
    // the extractor must still fail cleanly instead of returning junk.
    const scanned = await parser.extractText({ filePath: scannedPath, fileName: 'Scanned Notes.pdf' });
    if (scanned.success && scanned.usedOCR) {
      assert.strictEqual(scanned.usedOCR, true, 'OCR flagged');
      assert(/Dummy PDF file/i.test(scanned.text), 'OCR text extracted');
    } else {
      assert.strictEqual(scanned.success, false, 'empty OCR reports a failure');
      assert(/No readable text found/i.test(scanned.error || ''), 'OCR-less host fails cleanly');
      console.warn('SKIP OCR text assertion: macOS Vision returned no text observations on this host.');
    }

    // Broken files fail clearly instead of pretending to be a document.
    const broken = await parser.extractText({
      fileData: Buffer.from('not a real pdf').toString('base64'),
      fileName: 'Broken.pdf'
    });
    assert.strictEqual(broken.success, false);
    assert(/No readable text found/i.test(broken.error), 'clear empty-document error');
  } finally {
    fs.unlinkSync(pdfPath);
  }

  console.log('PASS PDF parser path and title');
})();
