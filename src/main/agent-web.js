// SSRF-conscious page reader. Every host is validated as a literal or through
// DNS before fetching, and every redirect is validated again before it is
// followed. Only plain text-ish pages are accepted.
const dns = require('dns');
const net = require('net');
const { isPrivateIp, isSafeHttpUrl } = require('./agent-tools');
const { cleanHtmlToText } = require('./web-search');
const { requestText } = require('./http-text');

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const ALLOWED_TYPES = new Set(['text/html', 'application/xhtml+xml', 'text/plain']);
const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

class AgentWebError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'AgentWebError';
    this.code = code;
  }
}

function stripBrackets(hostname) {
  return String(hostname || '').replace(/^\[|\]$/g, '');
}

function defaultLookup(hostname) {
  return dns.promises.lookup(hostname, { all: true });
}

function defaultFetch(url, options = {}) {
  return requestText(url, {
    method: options.method || 'GET',
    headers: options.headers || {},
    redirect: options.redirect === 'manual' ? 'manual' : 'follow',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxBytes: options.maxBytes,
    signal: options.signal
  }).then((response) => ({
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    statusText: response.statusMessage,
    headers: { get: (name) => response.headers.get(name) },
    text: async () => response.text,
    textTruncated: response.truncated === true
  }));
}

async function readResponseText(response, maxBytes) {
  const cap = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : 0;
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    let truncated = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const buffer = Buffer.from(value);
        if (cap > 0 && total + buffer.length > cap) {
          const remaining = cap - total;
          if (remaining > 0) chunks.push(buffer.subarray(0, remaining));
          truncated = true;
          try { await reader.cancel(); } catch (_) { /* stream already closed */ }
          break;
        }
        chunks.push(buffer);
        total += buffer.length;
      }
    } finally {
      if (truncated) {
        try { reader.releaseLock(); } catch (_) { /* already released */ }
      }
    }
    return { text: Buffer.concat(chunks).toString('utf8'), truncated };
  }

  const text = await response.text();
  if (cap > 0) {
    const buffer = Buffer.from(text);
    if (buffer.length > cap) {
      return { text: buffer.subarray(0, cap).toString('utf8'), truncated: true };
    }
  }
  return { text, truncated: response.textTruncated === true };
}

function unsafe() {
  return new AgentWebError('UNSAFE_URL', 'That page address is not allowed.');
}

async function assertHostAllowed(hostname, lookup) {
  const host = stripBrackets(hostname).toLowerCase();
  if (!host) throw unsafe();
  if (isPrivateIp(host)) throw unsafe();
  if (net.isIP(host)) return;

  let addresses;
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new AgentWebError('FETCH_FAILED', 'That page could not be found.');
  }
  const list = Array.isArray(addresses) ? addresses : [addresses];
  if (list.length === 0) throw unsafe();
  for (const entry of list) {
    const address = typeof entry === 'string' ? entry : entry && entry.address;
    if (!address || isPrivateIp(address)) throw unsafe();
  }
}

function parseSafeUrl(value) {
  if (!isSafeHttpUrl(value)) throw unsafe();
  return new URL(String(value));
}

/**
 * Fetch a page with literal/DNS SSRF checks and manual redirect validation.
 */
async function fetchTextSafe(input, {
  fetchImpl,
  lookup,
  maxRedirects = DEFAULT_MAX_REDIRECTS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = DEFAULT_MAX_BYTES,
  accept = 'text/html,application/xhtml+xml,text/plain'
} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) timeoutMs = DEFAULT_TIMEOUT_MS;
  const fetchPage = fetchImpl || defaultFetch;
  const resolveHost = lookup || defaultLookup;

  let current = String(input);
  let redirects = 0;

  for (;;) {
    const parsed = parseSafeUrl(current);
    await assertHostAllowed(parsed.hostname, resolveHost);

    let response;
    try {
      response = await fetchPage(parsed.toString(), {
        redirect: 'manual',
        maxBytes,
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': accept
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      throw new AgentWebError('FETCH_FAILED', 'That page could not be reached.');
    }

    if (!response) throw new AgentWebError('FETCH_FAILED', 'That page could not be reached.');

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new AgentWebError('TOO_MANY_REDIRECTS', 'That page redirected without a destination.');
      redirects += 1;
      if (redirects > maxRedirects) {
        throw new AgentWebError('TOO_MANY_REDIRECTS', 'That page redirected too many times.');
      }
      try {
        current = new URL(location, parsed).toString();
      } catch {
        throw new AgentWebError('UNSAFE_URL', 'That page redirected to an address that is not allowed.');
      }
      continue;
    }

    if (!response.ok) {
      throw new AgentWebError('FETCH_FAILED', `That page returned HTTP ${response.status}.`);
    }

    const contentType = String(response.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!ALLOWED_TYPES.has(contentType)) {
      throw new AgentWebError('UNREADABLE_PAGE', 'That link is not a readable web page.');
    }

    let text;
    let truncated = false;
    try {
      const body = await readResponseText(response, maxBytes);
      text = body.text;
      truncated = body.truncated;
    } catch {
      throw new AgentWebError('FETCH_FAILED', 'That page could not be read.');
    }

    return { text, finalUrl: parsed.toString(), contentType, truncated };
  }
}

/**
 * Read a page and return a title plus bounded plain text.
 */
async function readUrl(url, {
  fetchImpl,
  lookup,
  maxChars = 5000,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : 5000;
  const page = await fetchTextSafe(url, { fetchImpl, lookup, timeoutMs });

  const titleMatch = page.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? cleanHtmlToText(titleMatch[1], 300).trim() : '';

  const full = page.contentType === 'text/plain'
    ? String(page.text).replace(/\s+/g, ' ').trim().slice(0, limit + 1)
    : cleanHtmlToText(page.text, limit + 1);

  const truncated = full.length > limit;
  const content = truncated ? full.slice(0, limit) : full;

  let fallbackTitle = '';
  try {
    fallbackTitle = new URL(page.finalUrl).hostname.replace(/^www\./i, '');
  } catch {
    fallbackTitle = '';
  }

  return {
    title: title || fallbackTitle || 'Web page',
    url: page.finalUrl,
    content,
    truncated
  };
}

module.exports = {
  AgentWebError,
  readUrl,
  fetchTextSafe
};
