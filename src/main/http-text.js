// Read an HTTP response without Electron's net.fetch. That helper turns
// Chromium's status code into a WHATWG Response, and any status outside
// 200–599 throws an uncatchable RangeError inside net's response event.
// Search and page reads only need status, headers, and text, so we read the
// stream ourselves and let callers fail gracefully on odd replies.
const DEFAULT_TIMEOUT_MS = 10000;

function normalizeHeaders(raw = {}) {
  const values = new Map();
  for (const [key, value] of Object.entries(raw)) {
    if (value == null) continue;
    values.set(
      String(key).toLowerCase(),
      Array.isArray(value) ? value.join(', ') : String(value)
    );
  }
  return {
    get: (name) => {
      const key = String(name || '').toLowerCase();
      return values.has(key) ? values.get(key) : null;
    },
    has: (name) => values.has(String(name || '').toLowerCase()),
    entries: () => values.entries(),
    [Symbol.iterator]: () => values.entries()
  };
}

/**
 * Fetch a URL through Electron's net stack and return the full body.
 * Resolves for every HTTP status, including nonstandard ones, so callers
 * decide what is usable. Rejects only on transport errors and timeouts.
 *
 * @returns {Promise<{status:number,statusMessage:string,headers:object,text:string}>}
 */
function requestText(url, {
  method = 'GET',
  headers = {},
  redirect = 'follow',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal,
  requestImpl
} = {}) {
  const request = requestImpl || require('electron').net.request;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    let req = null;

    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (signal) signal.removeEventListener('abort', onAbort);
      fn(value);
    };

    const onAbort = () => {
      const reason = signal?.reason instanceof Error ? signal.reason : new Error('Request aborted.');
      settle(reject, reason);
      try { req?.abort(); } catch (_) { /* already closed */ }
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      req = request({ url: String(url), method, redirect });
    } catch (err) {
      settle(reject, err);
      return;
    }

    for (const [key, value] of Object.entries(headers)) {
      if (value != null) req.setHeader(key, String(value));
    }

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        settle(reject, new Error(`Request timed out after ${timeoutMs}ms.`));
        try { req.abort(); } catch (_) { /* already closed */ }
      }, timeoutMs);
    }

    req.on('error', (err) => settle(reject, err));
    req.on('abort', () => settle(reject, new Error('Request aborted.')));

    req.on('response', (resp) => {
      const status = Number.isInteger(resp.statusCode) ? resp.statusCode : 0;
      const headers = normalizeHeaders(resp.headers);

      // A manual redirect is answered by its status and Location alone.
      // Chromium cancels the redirect body and emits "Redirect was
      // cancelled", so resolve now and let that error land harmlessly.
      if (redirect === 'manual' && status >= 300 && status < 400) {
        settle(resolve, {
          status,
          statusMessage: resp.statusMessage || '',
          headers,
          text: ''
        });
        resp.on('error', () => { /* redirect body cancelled by Chromium */ });
        try { resp.resume(); } catch (_) { /* no body to drain */ }
        return;
      }

      const chunks = [];
      let bodyDone = false;

      const finish = () => {
        if (bodyDone) return;
        bodyDone = true;
        settle(resolve, {
          status,
          statusMessage: resp.statusMessage || '',
          headers,
          text: Buffer.concat(chunks).toString('utf8')
        });
      };

      resp.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      resp.on('end', finish);
      resp.on('error', (err) => settle(reject, err));
      resp.on('aborted', () => settle(reject, new Error('Response aborted.')));
    });

    try {
      req.end();
    } catch (err) {
      settle(reject, err);
    }
  });
}

module.exports = {
  requestText,
  normalizeHeaders
};
