'use strict';

// Credit-efficiency audit: pin the token budgets, transcript compaction,
// web/document context caps, and memory-injection caps that keep requests
// inside Groq's per-minute window without dropping necessary context.

const assert = require('assert');
global.window = {};
global.document = { getElementById: () => null };
require('../src/renderer/js/groq-client');
require('../src/renderer/js/memory-manager');
const { GroqClient } = global.window;
const { MemoryManager } = global.window;

// 1. Agent transcript compaction.
{
  const longArgs = JSON.stringify({ path: 'src/very-long-name.js', content: 'x'.repeat(900) });
  const messages = [
    { role: 'system', content: 'sys' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'old', type: 'function', function: { name: 'write_file', arguments: longArgs } }] },
    { role: 'tool', tool_call_id: 'old', content: 'o'.repeat(2000) },
    { role: 'assistant', content: null, tool_calls: [{ id: 'newer', type: 'function', function: { name: 'read_file', arguments: longArgs } }] },
    { role: 'tool', tool_call_id: 'newer', content: 'r'.repeat(5000) },
    { role: 'tool', tool_call_id: 'latest', content: 'l'.repeat(5000) },
    { role: 'assistant', content: null, tool_calls: [{ id: 'last', type: 'function', function: { name: 'terminal', arguments: longArgs } }] }
  ];
  GroqClient.compactAgentMessages(messages);
  assert(messages[2].content.includes('[earlier tool output trimmed]'), 'old tool output is trimmed');
  assert(messages[2].content.length < 500, 'old tool output stays under 350 chars plus marker');
  assert(messages[4].content.endsWith('… truncated') && messages[4].content.length < 4100, 'recent tool output capped at 4000 chars');
  assert(messages[5].content.endsWith('… truncated') && messages[5].content.length < 4100, 'latest tool output capped at 4000 chars');
  const oldArgs = JSON.parse(messages[1].tool_calls[0].function.arguments);
  assert(oldArgs.content.includes('chars omitted'), 'old tool arguments are summarized');
  assert.strictEqual(messages[6].tool_calls[0].function.arguments, longArgs, 'the latest tool call arguments stay exact');
}

// 2. Output budgets and reasoning effort.
function sseStop(content) {
  const body = `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: null }] })}\n\n` +
    `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n` +
    'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function captureRequest(prompt, settings) {
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return sseStop('ok');
  };
  await new Promise((resolve, reject) => {
    new GroqClient(() => settings).streamChat({
      messages: [{ role: 'user', content: prompt }],
      model: settings.model,
      onDone: resolve,
      onError: reject
    });
  });
  return requests[0];
}

(async () => {
  const daily = await captureRequest('Explain ATP briefly.', {
    apiKey: 'test', model: 'openai/gpt-oss-120b', temperature: 0.7, maxTokens: 4096
  });
  assert.strictEqual(daily.max_completion_tokens, 2048, 'everyday answers cap at 2048 tokens even if settings ask for more');
  assert.strictEqual(daily.reasoning_effort, 'low', 'reasoning effort stays low for speed and efficiency');
  assert.strictEqual(daily.max_tokens, undefined, 'gpt-oss uses max_completion_tokens');

  const quiz = await captureRequest('Quiz me on organic chemistry. 8 questions.', {
    apiKey: 'test', model: 'openai/gpt-oss-120b', temperature: 0.7, maxTokens: 4096
  });
  assert.strictEqual(quiz.max_completion_tokens, 900 + 8 * 520, 'quiz budget scales with requested question count');

  const bigQuiz = await captureRequest('Quiz me on organic chemistry. 20 questions.', {
    apiKey: 'test', model: 'openai/gpt-oss-120b', temperature: 0.7, maxTokens: 4096
  });
  assert.strictEqual(bigQuiz.max_completion_tokens, 900 + 20 * 520, '20-question quizzes get their full budget');
  const tinyQuiz = await captureRequest('Quiz me on organic chemistry. 1 question.', {
    apiKey: 'test', model: 'openai/gpt-oss-120b', temperature: 0.7, maxTokens: 1000
  });
  assert.strictEqual(tinyQuiz.max_completion_tokens, 900 + 3 * 520, 'quiz count clamps at three');

  const low = await captureRequest('What is 2 + 2?', {
    apiKey: 'test', model: 'allam-2-7b', temperature: 0.7, maxTokens: 2048
  });
  assert.strictEqual(low.max_tokens, 2048, 'non-reasoning models use max_tokens');
  assert.strictEqual(low.max_completion_tokens, undefined);
  assert.strictEqual(low.reasoning_effort, undefined);

  // 3. Web context caps: snippets and page bodies are bounded before injection.
  const bigResults = Array.from({ length: 6 }, (_, i) => ({
    title: `Result ${i}`,
    url: `https://example.com/${i}`,
    snippet: 's'.repeat(1000),
    page: 'p'.repeat(3000)
  }));
  const webPrompt = new GroqClient(() => ({}))
    .buildSystemPrompt({ enableMemory: false }, '', { query: 'test', results: bigResults });
  assert(webPrompt.includes('[more results truncated]'), 'web context truncates once over budget');
  assert(!webPrompt.includes('p'.repeat(1300)), 'page bodies are capped at 1200 chars');
  assert(webPrompt.length < 7000, 'web context stays bounded');

  // 4. Memory injection cap: 30 memories and 2500 chars of memory text.
  const manyMemories = {
    enableMemory: true,
    memories: Array.from({ length: 45 }, (_, i) => ({
      text: `Fact ${String(i).padStart(2, '0')} ` + 'x'.repeat(280),
      category: 'context',
      createdAt: i
    }))
  };
  const memoryPrompt = new GroqClient(() => manyMemories).buildSystemPrompt(manyMemories);
  assert(memoryPrompt.includes('[more memories omitted]'), 'long memory blocks truncate cleanly');
  const memorySection = memoryPrompt.slice(memoryPrompt.indexOf('[User profile & persistent memory]'));
  assert(memorySection.length < 3200, 'memory injection stays bounded');
  assert((memorySection.match(/Fact /g) || []).length <= 30, 'at most 30 memories are injected');

  // 5. Extraction prompt caps known memories at 40 items.
  const extraction = MemoryManager.buildExtractionMessages({
    messages: [{ role: 'user', content: 'I prefer short answers.' }],
    memories: Array.from({ length: 60 }, (_, i) => ({ text: `Known ${i} ` + 'y'.repeat(200) }))
  });
  assert.strictEqual((extraction[0].content.match(/- Known /g) || []).length, 40, 'memory extraction prompt caps known memories');
  assert(!extraction[0].content.includes('Known 59'), 'memories beyond the cap are omitted');
  assert(extraction[0].content.length < 9000, 'memory extraction prompt stays bounded');

  console.log('credit-efficiency: ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
