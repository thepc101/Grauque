const assert = require('assert');
const { EventEmitter } = require('events');
const { requestText } = require('../src/main/http-text');

class FakeIncoming extends EventEmitter {
  constructor(statusCode, headers, body) {
    super();
    this.statusCode = statusCode;
    this.statusMessage = '';
    this.headers = headers;
    this.body = body;
  }
}

class FakeRequest extends EventEmitter {
  constructor(respond) {
    super();
    this.respond = respond;
    this.headers = {};
  }
  setHeader(key, value) { this.headers[key] = value; }
  end() {
    setImmediate(() => this.emit('response', this.respond()));
  }
  abort() {
    this.emit('abort');
  }
}

function responder(statusCode, headers, body) {
  return () => {
    const incoming = new FakeIncoming(statusCode, headers, body);
    setImmediate(() => {
      if (body) incoming.emit('data', Buffer.from(body));
      incoming.emit('end');
    });
    return incoming;
  };
}

(async () => {
  // A normal page resolves with status, joined headers, and text.
  const ok = await requestText('https://example.com/', {
    requestImpl: () => new FakeRequest(responder(200, { 'content-type': ['text/html'] }, '<h1>Hi</h1>'))
  });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.text, '<h1>Hi</h1>');
  assert.strictEqual(ok.headers.get('content-type'), 'text/html');

  // Byte caps stop oversized responses before they are buffered in full.
  const cappedIncoming = new FakeIncoming(200, {}, null);
  cappedIncoming.body = null;
  const cappedRequest = new FakeRequest(() => cappedIncoming);
  cappedRequest.end = () => {
    setImmediate(() => {
      cappedRequest.emit('response', cappedIncoming);
      setImmediate(() => {
        cappedIncoming.emit('data', Buffer.from('hello '));
        cappedIncoming.emit('data', Buffer.from('world'));
        cappedIncoming.emit('end');
      });
    });
  };
  const capped = await requestText('https://example.com/big', {
    maxBytes: 5,
    requestImpl: () => cappedRequest
  });
  assert.strictEqual(capped.text, 'hello');
  assert.strictEqual(capped.truncated, true);
  assert.strictEqual(capped.status, 200);

  // Manual redirects keep the 3xx and Location instead of building a Response.
  const redirect = await requestText('https://example.com/start', {
    redirect: 'manual',
    requestImpl: () => new FakeRequest(responder(302, { location: 'https://example.com/next' }, ''))
  });
  assert.strictEqual(redirect.status, 302);
  assert.strictEqual(redirect.headers.get('location'), 'https://example.com/next');

  // Chromium cancels a manual redirect's body; the status and Location must
  // still resolve without waiting for an end event.
  const manualCancelled = await requestText('https://example.com/start', {
    redirect: 'manual',
    requestImpl: () => new FakeRequest(() => new FakeIncoming(302, { location: '/next' }, null))
  });
  assert.strictEqual(manualCancelled.status, 302);
  assert.strictEqual(manualCancelled.headers.get('location'), '/next');

  // Nonstandard statuses resolve so callers can fail gracefully; Electron's
  // net.fetch throws an uncatchable RangeError on exactly this shape.
  const weird = await requestText('https://example.com/weird', {
    requestImpl: () => new FakeRequest(responder(999, {}, 'odd'))
  });
  assert.strictEqual(weird.status, 999);
  assert.strictEqual(weird.text, 'odd');

  // Timeouts reject instead of hanging forever.
  await assert.rejects(
    requestText('https://example.com/slow', {
      timeoutMs: 25,
      requestImpl: () => new FakeRequest(() => new FakeIncoming(200, {}, ''))
    }),
    /timed out/i
  );

  // Transport errors reject cleanly.
  const failing = new FakeRequest(() => new FakeIncoming(200, {}, ''));
  failing.end = () => setImmediate(() => failing.emit('error', new Error('net down')));
  await assert.rejects(
    requestText('https://example.com/down', { requestImpl: () => failing }),
    /net down/
  );

  console.log('http-text: ok');
})().catch((error) => { console.error(error); process.exit(1); });
