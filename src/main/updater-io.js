'use strict';

// Bounded network helpers for the in-app updater. Electron's net.fetch is
// injected so this module stays testable without an Electron process.

const fs = require('fs');

const MAX_RELEASE_BYTES = 512 * 1024;
const MAX_DOWNLOAD_BYTES = 1024 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_IDLE_TIMEOUT_MS = 30000;

function declaredLength(response) {
  const raw = response && response.headers && typeof response.headers.get === 'function'
    ? Number(response.headers.get('content-length'))
    : NaN;
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

async function readTextBounded(response, maxBytes) {
  const cap = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : MAX_RELEASE_BYTES;
  const declared = declaredLength(response);
  if (declared > cap) throw new Error('Release response is too large.');

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const buffer = Buffer.from(value);
        total += buffer.length;
        if (total > cap) {
          try { await reader.cancel(); } catch (_) { /* stream already closed */ }
          throw new Error('Release response is too large.');
        }
        chunks.push(buffer);
      }
    } finally {
      try { reader.releaseLock(); } catch (_) { /* lock already released */ }
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > cap) throw new Error('Release response is too large.');
  return text;
}

async function fetchJsonBounded(fetchImpl, url, {
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = MAX_RELEASE_BYTES
} = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS);

  try {
    let response;
    try {
      response = await fetchImpl(String(url), { headers, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error('Release check timed out.');
      throw error;
    }
    if (!response || !response.ok) {
      throw new Error(`GitHub API ${response && response.status ? response.status : 'request failed'}`);
    }
    const text = await readTextBounded(response, maxBytes);
    try {
      return JSON.parse(text);
    } catch (_) {
      throw new Error('Release response was not valid JSON.');
    }
  } catch (error) {
    if (timedOut) throw new Error('Release check timed out.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadToFile({
  fetchImpl,
  url,
  filePath,
  onPct = () => {},
  headers = {},
  expectedSize = 0,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  maxBytes = MAX_DOWNLOAD_BYTES
} = {}) {
  const controller = new AbortController();
  const cap = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : MAX_DOWNLOAD_BYTES;
  let timedOut = false;
  let timer = null;
  let fd = null;

  const arm = (ms) => {
    if (timer) clearTimeout(timer);
    const delay = Number.isFinite(ms) && ms > 0 ? ms : DEFAULT_TIMEOUT_MS;
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, delay);
  };

  const closeFd = () => {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_) { /* already closed */ }
      fd = null;
    }
  };

  const cleanupPartial = () => {
    closeFd();
    try { fs.rmSync(filePath, { force: true }); } catch (_) { /* no partial file */ }
  };

  try {
    arm(timeoutMs);
    let response;
    try {
      response = await fetchImpl(String(url), { headers, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error('Download timed out.');
      throw error;
    }
    if (!response || !response.ok) {
      throw new Error(`Download failed (${response && response.status ? response.status : 'request failed'})`);
    }
    arm(idleTimeoutMs);

    const declared = declaredLength(response);
    if (declared > cap) throw new Error('Download is too large.');
    const total = declared || (Number.isFinite(expectedSize) && expectedSize > 0 ? expectedSize : 0);

    fd = fs.openSync(filePath, 'w');
    let received = 0;
    const writeBuffer = (buffer) => {
      let offset = 0;
      while (offset < buffer.length) {
        offset += fs.writeSync(fd, buffer, offset, buffer.length - offset);
      }
    };
    const report = () => {
      if (total > 0 && typeof onPct === 'function') {
        try { onPct(Math.min(99, Math.round((received / total) * 100))); } catch (_) { /* UI gone */ }
      }
    };

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      try {
        for (;;) {
          arm(idleTimeoutMs);
          const { done, value } = await reader.read();
          arm(idleTimeoutMs);
          if (done) break;
          const buffer = Buffer.from(value);
          received += buffer.length;
          if (received > cap) {
            try { await reader.cancel(); } catch (_) { /* stream already closed */ }
            throw new Error('Download is too large.');
          }
          writeBuffer(buffer);
          report();
        }
      } finally {
        try { reader.releaseLock(); } catch (_) { /* lock already released */ }
      }
    } else {
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > cap) throw new Error('Download is too large.');
      received = buffer.length;
      writeBuffer(buffer);
      report();
    }

    closeFd();
    return { bytes: received, total };
  } catch (error) {
    cleanupPartial();
    if (timedOut) throw new Error('Download timed out.');
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    closeFd();
  }
}

module.exports = {
  fetchJsonBounded,
  downloadToFile,
  readTextBounded,
  MAX_RELEASE_BYTES,
  MAX_DOWNLOAD_BYTES
};
