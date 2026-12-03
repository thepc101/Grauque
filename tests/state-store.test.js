const assert = require('assert');
const { StateStore } = require('../src/renderer/js/state-store');

// Map shim standing in for localStorage.
function makeStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

const store = new StateStore(makeStorage());

// Quiz roundtrip, per chat.
store.saveQuizState('chat_a', { questionIndex: 4, score: 2, answers: [{ picked: 0, correct: true }], finished: false });
assert.deepStrictEqual(store.loadQuizState('chat_a'), { questionIndex: 4, score: 2, answers: [{ picked: 0, correct: true }], finished: false });
assert.strictEqual(store.loadQuizState('chat_b'), null, 'other chats unaffected');
store.clearQuizState('chat_a');
assert.strictEqual(store.loadQuizState('chat_a'), null, 'cleared quiz state reads null');

// Deck roundtrip.
store.saveDeckState('chat_a', { currentIndex: 2, flipped: true, mastered: [1], needsReview: [0, 2] });
assert.deepStrictEqual(store.loadDeckState('chat_a'), { currentIndex: 2, flipped: true, mastered: [1], needsReview: [0, 2] });
store.clearDeckState('chat_a');
assert.strictEqual(store.loadDeckState('chat_a'), null);

// Drafts roundtrip per chat.
store.saveDraft('chat_a', 'half-typed');
store.saveDraft('chat_b', 'other note');
assert.strictEqual(store.loadDraft('chat_a'), 'half-typed');
assert.strictEqual(store.loadDraft('chat_b'), 'other note');
store.clearDraft('chat_a');
assert.strictEqual(store.loadDraft('chat_a'), '');
assert.strictEqual(store.loadDraft('chat_never'), '', 'unknown chat drafts read empty');

// Last chat pointer.
assert.strictEqual(store.getLastChat(), null, 'defaults null');
store.setLastChat('chat_b');
assert.strictEqual(store.getLastChat(), 'chat_b');

// Corruption never throws — reads degrade to null / defaults.
const corrupt = makeStorage();
corrupt.setItem('grauque_quiz_state', '{not json');
corrupt.setItem('grauque_deck_state', '{not json');
corrupt.setItem('grauque_drafts', '{not json');
corrupt.setItem('grauque_last_chat', '{not json');
const doomed = new StateStore(corrupt);
assert.strictEqual(doomed.loadQuizState('x'), null);
assert.strictEqual(doomed.loadDeckState('x'), null);
assert.strictEqual(doomed.loadDraft('x'), '');
assert.strictEqual(doomed.getLastChat(), null);

console.log('PASS state store');
