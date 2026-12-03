const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Regression: attaching a PDF used to throw "Assignment to constant variable."
// inside streamChat because the system prompt was declared const and appended to.
const source = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/js/groq-client.js'), 'utf8');

function createClient() {
  const sse = [
    'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}',
    '',
    'data: [DONE]',
    ''
  ].join('\n');

  const sandbox = {
    window: {},
    console,
    performance: { now: () => Date.now() },
    setTimeout,
    clearTimeout,
    AbortController,
    TextDecoder,
    fetch: async () => ({
      ok: true,
      headers: { get: () => null },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sse));
          controller.close();
        }
      })
    })
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const GroqClient = sandbox.window.GroqClient;
  return new GroqClient(() => ({
    apiKey: 'test-key',
    model: 'openai/gpt-oss-120b',
    temperature: 0.2,
    maxTokens: 512
  }));
}

(async () => {
  const client = createClient();
  let doneText = null;
  let failure = null;

  await new Promise((resolve) => {
    client.streamChat({
      messages: [{
        role: 'user',
        content: 'Summarize this document.',
        pdf: { title: 'dummy.pdf', totalPages: 1, text: 'Dummy PDF file' }
      }],
      onStatus() {},
      onChunk() {},
      onMetrics() {},
      onDone(text) { doneText = text; resolve(); },
      onError(err) { failure = err; resolve(); }
    }).catch((err) => { failure = err; resolve(); });
  });

  assert.ifError(failure);
  assert.strictEqual(doneText, 'ok');
  console.log('PASS PDF attachment generation');
})();
