const assert = require('assert');
global.window = {};
require('../src/renderer/js/groq-client');
const { GroqClient } = global.window;

assert.strictEqual(GroqClient.needsVisionFor([{ role: 'user', content: 'hello' }]), false);
assert.strictEqual(GroqClient.needsVisionFor([{ role: 'user', content: 'describe', imageUrl: 'data:x' }]), true);
assert.strictEqual(GroqClient.needsVisionFor([
  { role: 'user', content: 'see this', imageUrl: 'data:x' },
  { role: 'assistant', content: 'A chart.' },
  { role: 'user', content: 'summarize the chart' }
]), true);
assert.strictEqual(GroqClient.needsVisionFor([
  { role: 'user', content: 'see this', imageUrl: 'data:x' },
  { role: 'assistant', content: 'A chart.' },
  { role: 'user', content: 'write a README' }
]), false, 'old image does not force vision forever');

const calls = GroqClient.accumulateToolCallDelta([], [
  { index: 0, id: 'call_1', type: 'function', function: { name: 'write_file', arguments: '{"path":' } }
]);
GroqClient.accumulateToolCallDelta(calls, [
  { index: 0, function: { arguments: '"index.html","content":"hi"}' } }
]);
assert.strictEqual(calls[0].id, 'call_1');
assert.strictEqual(calls[0].function.name, 'write_file');
assert.deepStrictEqual(GroqClient.parseToolCallArguments(calls[0]), { path: 'index.html', content: 'hi' });
assert.throws(() => GroqClient.parseToolCallArguments({ function: { arguments: '{bad' } }), /arguments/i);
assert.deepStrictEqual(GroqClient.parseToolCallArguments({ function: { arguments: '' } }), {});
console.log('groq-agent helpers: ok');
