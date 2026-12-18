const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const crypto = require('crypto');
const os = require('os');
const zlib = require('zlib');

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_PAGES = 200;
const MAX_PAGES = 500;
const NATIVE_TIMEOUT_MS = 60000;

class PdfParserService {
  constructor() {
    this.binaryPath = this.resolveBinaryPath();
  }

  resolveBinaryPath() {
    // 1. Packaged app: process.resourcesPath/bin/pdf-extract
    if (process.resourcesPath) {
      const prodPath = path.join(process.resourcesPath, 'bin', 'pdf-extract');
      if (fs.existsSync(prodPath)) return prodPath;
    }
    // 2. Dev mode: <project-root>/bin/pdf-extract
    const devPath = path.join(__dirname, '..', '..', 'bin', 'pdf-extract');
    if (fs.existsSync(devPath)) return devPath;

    // 3. Fallback search
    const localPath = path.join(__dirname, 'native', 'pdf-extract');
    if (fs.existsSync(localPath)) return localPath;

    return null;
  }

  /**
   * Parse PDF from file path or buffer
   * @param {Object} options
   * @param {string} [options.filePath] - Absolute path to PDF
   * @param {Buffer|ArrayBuffer|string} [options.fileData] - Binary buffer or base64 string
   * @param {string} [options.fileName] - Original attachment name, used as the display title
   * @param {number} [options.maxPages=200] - Maximum pages to extract (1-500)
   * @returns {Promise<Object>}
   */
  async extractText(options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('Invalid PDF request.');
    }
    const { filePath, fileData, fileName } = options;
    const requestedPages = Number(options.maxPages);
    const maxPages = Number.isFinite(requestedPages)
      ? Math.min(MAX_PAGES, Math.max(1, Math.floor(requestedPages)))
      : DEFAULT_MAX_PAGES;
    const title = typeof fileName === 'string'
      ? fileName.replace(/[\0\r\n]+/g, ' ').trim().slice(0, 200)
      : '';

    let tempPath = null;
    let targetPath = null;

    try {
      if (filePath != null) {
        if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
          throw new Error('Invalid PDF file path.');
        }
        if (path.extname(filePath).toLowerCase() !== '.pdf') {
          throw new Error('Only PDF files can be opened.');
        }
        let stat;
        try {
          stat = fs.statSync(filePath);
        } catch (_) {
          throw new Error('PDF file not found or data is invalid.');
        }
        if (!stat.isFile()) throw new Error('PDF file not found or data is invalid.');
        if (stat.size > MAX_PDF_BYTES) throw new Error('That PDF is too large (50 MB limit).');
        targetPath = filePath;
      } else if (fileData != null) {
        let buf = null;
        if (Buffer.isBuffer(fileData)) {
          buf = fileData;
        } else if (typeof fileData === 'string') {
          const match = fileData.match(/^data:application\/pdf;base64,(.+)$/s);
          const encoded = match ? match[1] : fileData;
          if (encoded.length > Math.ceil(MAX_PDF_BYTES * 4 / 3) + 1024) {
            throw new Error('That PDF is too large (50 MB limit).');
          }
          buf = Buffer.from(encoded, 'base64');
        } else if (fileData instanceof ArrayBuffer) {
          buf = Buffer.from(fileData);
        } else if (ArrayBuffer.isView(fileData)) {
          buf = Buffer.from(fileData.buffer, fileData.byteOffset, fileData.byteLength);
        } else {
          throw new Error('Invalid PDF file data.');
        }

        if (!buf || buf.length === 0) throw new Error('PDF file not found or data is invalid.');
        if (buf.length > MAX_PDF_BYTES) {
          throw new Error('That PDF is too large (50 MB limit).');
        }
        tempPath = path.join(os.tmpdir(), `grauque_pdf_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.pdf`);
        fs.writeFileSync(tempPath, buf, { mode: 0o600 });
        targetPath = tempPath;
      } else {
        throw new Error('PDF file not found or data is invalid.');
      }

      // Try native PDFKit extractor first
      const bin = this.resolveBinaryPath();
      if (bin && fs.existsSync(bin)) {
        try {
          const result = await this.runNativeExtract(bin, targetPath, maxPages);
          if (result && result.success) {
            return this.formatResult(result, path.basename(filePath || 'Document.pdf'), title || null);
          }
        } catch (nativeErr) {
          console.warn('[PdfParserService] Native extractor failed, using JS fallback:', nativeErr.message);
        }
      }

      // Fallback: Pure Node.js PDF stream extractor
      const fallback = await this.extractWithNodeFallback(targetPath, maxPages, title || null);
      if (!fallback.success) return fallback;
      return this.formatResult(
        fallback,
        path.basename(filePath || title || 'Document.pdf'),
        title || null
      );
    } finally {
      if (tempPath && fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch (_) {}
      }
    }
  }

  runNativeExtract(binaryPath, filePath, maxPages) {
    return new Promise((resolve, reject) => {
      execFile(binaryPath, [filePath, String(maxPages || DEFAULT_MAX_PAGES)], {
        maxBuffer: 10 * 1024 * 1024,
        timeout: NATIVE_TIMEOUT_MS
      }, (err, stdout, stderr) => {
        if (err) {
          const timeout = err.killed || err.signal ? ` (timed out after ${Math.round(NATIVE_TIMEOUT_MS / 1000)}s)` : '';
          return reject(new Error(`${stderr || err.message}${timeout}`));
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(parsed);
        } catch (parseErr) {
          reject(new Error(`Failed to parse pdf-extract output: ${parseErr.message}`));
        }
      });
    });
  }

  extractWithNodeFallback(filePath, maxPages = 50, fileName = null) {
    return new Promise((resolve) => {
      try {
        const buffer = fs.readFileSync(filePath);
        const textChunks = [];
        
        // Scan for streams in the PDF
        const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
        let match;
        let pagesFound = 0;

        while ((match = streamRegex.exec(buffer.toString('binary'))) !== null) {
          let streamData = match[1];
          let decoded = '';

          // Attempt FlateDecode decompression
          try {
            const rawBytes = Buffer.from(streamData, 'binary');
            const unzipped = zlib.inflateSync(rawBytes, { maxOutputLength: 10 * 1024 * 1024 });
            decoded = unzipped.toString('utf8');
          } catch (e) {
            // Not compressed or invalid zlib
            decoded = streamData;
          }

          // Extract text literals from Tj and TJ operators
          const extractedPageText = [];
          
          // Pattern for (Text) Tj
          const tjRegex = /\(([^)]+)\)\s*Tj/g;
          let tjMatch;
          while ((tjMatch = tjRegex.exec(decoded)) !== null) {
            extractedPageText.push(tjMatch[1]);
          }

          // Pattern for [(T) 10 (ext)] TJ
          const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
          let arrayMatch;
          while ((arrayMatch = tjArrayRegex.exec(decoded)) !== null) {
            const inner = arrayMatch[1];
            const innerMatches = inner.match(/\(([^)]+)\)/g);
            if (innerMatches) {
              const joined = innerMatches.map(s => s.slice(1, -1)).join('');
              extractedPageText.push(joined);
            }
          }

          if (extractedPageText.length > 0) {
            pagesFound++;
            textChunks.push({
              page: pagesFound,
              text: extractedPageText.join(' ')
            });
            if (pagesFound >= maxPages) break;
          }
        }

        const fullText = textChunks.map(c => `--- PAGE ${c.page} ---\n${c.text}`).join('\n\n');
        resolve({
          success: true,
          title: fileName || path.basename(filePath),
          totalPages: pagesFound,
          processedPages: pagesFound,
          characterCount: fullText.length,
          text: fullText,
          pages: textChunks,
          isFallback: true
        });
      } catch (err) {
        resolve({
          success: false,
          error: `JS PDF fallback failed: ${err.message}`,
          text: '',
          pages: []
        });
      }
    });
  }

  formatResult(rawResult, defaultTitle, preferredTitle = null) {
    const totalPages = rawResult.totalPages || 0;
    const processedPages = rawResult.processedPages || totalPages;
    const rawText = rawResult.text || '';

    // Keep the full document locally; the client selects only the relevant
    // pages for each request so Groq stays under its per-minute token limit.
    const MAX_SAFE_CHARS = 500000;
    let safeText = rawText;
    let isTruncated = false;

    if (rawText.length > MAX_SAFE_CHARS) {
      safeText = rawText.slice(0, MAX_SAFE_CHARS) + `\n\n[... Note: this document is very long; content beyond ${MAX_SAFE_CHARS.toLocaleString()} characters was not stored ...]`;
      isTruncated = true;
    }

    const meaningfulText = safeText.replace(/--- PAGE \d+ ---/g, '').trim();
    if (!meaningfulText) {
      return {
        success: false,
        error: 'No readable text found. This PDF may be blank, password-protected, or a scan that could not be read.',
        text: '',
        pages: rawResult.pages || []
      };
    }

    const wordCount = safeText.split(/\s+/).filter(Boolean).length;

    return {
      success: true,
      // The attachment keeps the name the user chose, not the PDF's embedded
      // metadata title or the extractor's temporary filename.
      title: preferredTitle || rawResult.title || defaultTitle,
      author: rawResult.author || '',
      totalPages,
      processedPages,
      wordCount,
      characterCount: rawResult.characterCount || rawText.length,
      isTruncated,
      usedOCR: Boolean(rawResult.usedOCR),
      text: safeText,
      pages: rawResult.pages || []
    };
  }
}

module.exports = new PdfParserService();
module.exports.MAX_PDF_BYTES = MAX_PDF_BYTES;
module.exports.MAX_PAGES = MAX_PAGES;
