'use strict';

const fs = require('fs');
const path = require('path');

const VOICE_RE = /^[A-Za-z0-9][A-Za-z0-9 ._(),-]{0,79}$/;
const DEFAULT_VOICE = 'Samantha';
const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_MAX_FILES = 100;
const DEFAULT_MAX_BYTES = 200 * 1024 * 1024;

function sanitizeTtsVoice(value, fallback = DEFAULT_VOICE) {
  const safeFallback = VOICE_RE.test(String(fallback || '')) ? String(fallback) : DEFAULT_VOICE;
  if (value == null) return safeFallback;
  const voice = String(value).trim();
  if (!voice) return safeFallback;
  if (!VOICE_RE.test(voice)) return safeFallback;
  return voice;
}

function pruneTtsCache(dir, {
  now = Date.now(),
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  maxFiles = DEFAULT_MAX_FILES,
  maxBytes = DEFAULT_MAX_BYTES
} = {}) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (_) {
    return { removed: 0, kept: 0 };
  }

  let removed = 0;
  const entries = [];
  for (const name of names) {
    if (!name.endsWith('.m4a')) continue;
    const filePath = path.join(dir, name);
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch (_) {
      continue;
    }
    if (!stat.isFile()) continue;
    if (now - stat.mtimeMs > maxAgeMs || stat.size < 256) {
      try { fs.unlinkSync(filePath); removed += 1; } catch (_) { /* already gone */ }
      continue;
    }
    entries.push({ filePath, mtimeMs: stat.mtimeMs, size: stat.size });
  }

  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  let totalBytes = 0;
  let kept = 0;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const overCount = index >= maxFiles;
    const overBytes = totalBytes + entry.size > maxBytes;
    if (overCount || overBytes) {
      try { fs.unlinkSync(entry.filePath); removed += 1; } catch (_) { /* already gone */ }
      continue;
    }
    totalBytes += entry.size;
    kept += 1;
  }
  return { removed, kept };
}

module.exports = {
  sanitizeTtsVoice,
  pruneTtsCache,
  DEFAULT_VOICE,
  DEFAULT_MAX_AGE_MS,
  DEFAULT_MAX_FILES,
  DEFAULT_MAX_BYTES
};
