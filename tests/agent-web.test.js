const assert = require('assert');
const { readUrl, fetchTextSafe } = require('../src/main/agent-web');

const html = '<html><head><title>Docs</title></head><body><script>bad()</script><h1>Hello</h1><p>World</p></body></html>';
const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const fetchHtml = async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });

(async () => {
  const page = await readUrl('https://example.com/docs', { fetchImpl: fetchHtml, lookup: publicLookup });
  assert.strictEqual(page.title, 'Docs');
  assert(page.content.includes('Hello') && page.content.includes('World'));
  assert(!page.content.includes('bad()'));

  for (const bad of [
    'file:///etc/passwd', 'http://localhost/', 'http://127.0.0.1/', 'http://192.168.1.4/',
    'http://[::1]/', 'http://printer.local/'
  ]) {
    await assert.rejects(
      fetchTextSafe(bad, { fetchImpl: fetchHtml, lookup: publicLookup }),
      (e) => e.code === 'UNSAFE_URL',
      bad
    );
  }

  await assert.rejects(
    fetchTextSafe('https://public.example/', { fetchImpl: fetchHtml, lookup: async () => [{ address: '10.0.0.2', family: 4 }] }),
    (e) => e.code === 'UNSAFE_URL',
    'DNS resolution to private address'
  );

  const redirecting = async (url) => {
    if (url === 'https://public.example/start') {
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } });
    }
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
  };
  await assert.rejects(
    fetchTextSafe('https://public.example/start', { fetchImpl: redirecting, lookup: publicLookup }),
    (e) => e.code === 'UNSAFE_URL',
    'redirect to private host'
  );

  const cappedPage = await fetchTextSafe('https://example.com/big', {
    fetchImpl: async () => new Response('x'.repeat(4096), { status: 200, headers: { 'content-type': 'text/plain' } }),
    lookup: publicLookup,
    maxBytes: 100
  });
  assert.strictEqual(cappedPage.text.length, 100, 'response text is capped at maxBytes');
  assert.strictEqual(cappedPage.truncated, true);

  const long = await readUrl('https://example.com/', {
    fetchImpl: async () => new Response(`<title>Long</title><body>${'y'.repeat(9000)}</body>`, { status: 200, headers: { 'content-type': 'text/html' } }),
    lookup: publicLookup
  });
  assert.strictEqual(long.content.length, 5000);
  assert.strictEqual(long.truncated, true);

  await assert.rejects(
    fetchTextSafe('https://example.com/file.pdf', {
      fetchImpl: async () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } }),
      lookup: publicLookup
    }),
    (e) => e.code === 'UNREADABLE_PAGE'
  );
  console.log('agent-web: ok');
})().catch((error) => { console.error(error); process.exit(1); });
