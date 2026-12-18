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

// Quiz resume is fingerprint-checked: only the quiz that saved the state
// may consume it, never a second quiz in the same chat.
const quiz = { title: 'Basic Chemistry', questions: new Array(3).fill({}) };
assert.strictEqual(store.quizMatches({ title: 'Basic Chemistry', questionCount: 3, answers: [0, null, null], finished: false }, quiz), true, 'same quiz resumes');
assert.strictEqual(store.quizMatches({ title: 'Basic Chemistry', questionCount: 3, answers: [0, null, null], finished: true }, quiz), false, 'finished never resumes');
assert.strictEqual(store.quizMatches({ title: 'Cell Cycle', questionCount: 3, answers: [0, null, null], finished: false }, quiz), false, 'different title never resumes');
assert.strictEqual(store.quizMatches({ title: 'Basic Chemistry', questionCount: 2, answers: [0, null], finished: false }, quiz), false, 'subset retry (different count) never resumes onto the full quiz');
assert.strictEqual(store.quizMatches(null, quiz), false, 'no saved state');
assert.strictEqual(store.quizMatches({ title: 'Basic Chemistry', questionCount: 3, answers: 'x', finished: false }, quiz), false, 'corrupt answers never resume');

// Question fingerprint: two quizzes with the same title and question count
// still must not share saved answers, and a roundtrip save keeps the match.
const quizA = {
  title: 'Basic Chemistry',
  questions: [
    { question: 'What is H2O?', options: ['Water', 'Salt'], answerIndex: 0 },
    { question: 'What is NaCl?', options: ['Salt', 'Water'], answerIndex: 0 },
    { question: 'What is CO2?', options: ['Carbon dioxide', 'Oxygen'], answerIndex: 0 }
  ]
};
const quizB = {
  title: 'Basic Chemistry',
  questions: [
    { question: 'What is the atomic number of carbon?', options: ['6', '12'], answerIndex: 0 },
    { question: 'What is the atomic number of oxygen?', options: ['8', '16'], answerIndex: 0 },
    { question: 'What is the atomic number of nitrogen?', options: ['7', '14'], answerIndex: 0 }
  ]
};
const keyA = store.quizFingerprint(quizA);
assert.strictEqual(typeof keyA, 'string');
assert(keyA.length > 0, 'fingerprint is non-empty');
assert.notStrictEqual(keyA, store.quizFingerprint(quizB), 'different questions with same title/count have different fingerprints');
assert.strictEqual(keyA, store.quizFingerprint(quizA), 'fingerprint is stable');
store.saveQuizState('chat_fp', { title: quizA.title, questionCount: 3, questionsKey: keyA, answers: [0, null, null], finished: false });
const savedFp = store.loadQuizState('chat_fp');
assert.strictEqual(store.quizMatches(savedFp, quizA), true, 'matching fingerprint resumes');
assert.strictEqual(store.quizMatches(savedFp, quizB), false, 'same title/count but different questions never resumes');

// Deck fingerprint: a regenerated flashcard answer in the same chat slot must
// not inherit the old deck's progress when the cards differ.
const deckA = { cards: [{ front: 'H2O', back: 'Water', category: 'Chemistry' }, { front: 'NaCl', back: 'Salt', category: 'Chemistry' }] };
const deckB = { cards: [{ front: 'CO2', back: 'Carbon dioxide', category: 'Chemistry' }, { front: 'O2', back: 'Oxygen', category: 'Chemistry' }] };
const deckKeyA = store.deckFingerprint(deckA);
assert.strictEqual(typeof deckKeyA, 'string');
assert(deckKeyA.length > 0, 'deck fingerprint is non-empty');
assert.strictEqual(deckKeyA, store.deckFingerprint(deckA), 'deck fingerprint is stable');
assert.notStrictEqual(deckKeyA, store.deckFingerprint(deckB), 'different cards have different fingerprints');
assert.strictEqual(store.deckMatches({ cardsKey: deckKeyA, currentIndex: 1 }, deckA), true, 'same deck resumes');
assert.strictEqual(store.deckMatches({ cardsKey: deckKeyA, currentIndex: 1 }, deckB), false, 'different deck never resumes in same slot');
assert.strictEqual(store.deckMatches({ currentIndex: 1 }, deckA), true, 'legacy saved deck without key still resumes');

// A corrupted storage entry that parses as an array is discarded rather than
// swallowing writes as named properties on the array.
const arrayStorage = makeStorage();
arrayStorage.setItem('grauque_quiz_state', '[]');
const arrayStore = new StateStore(arrayStorage);
arrayStore.saveQuizState('chat_arr', { answers: [1], finished: false });
assert.deepStrictEqual(arrayStore.loadQuizState('chat_arr'), { answers: [1], finished: false }, 'array map is replaced with a clean object');

// Deleting a chat clears every trace of its saved state — quiz, decks
// (composite keys included), drafts — and leaves other chats alone.
store.saveQuizState('chat_z', { finished: false });
store.saveDeckState('chat_z::deck1', { currentIndex: 1 });
store.saveDeckState('chat_z::deck2', { currentIndex: 2 });
store.saveDraft('chat_z', 'note');
store.saveDeckState('chat_y::keep', { currentIndex: 0 });
store.clearAllForChat('chat_z');
assert.strictEqual(store.loadQuizState('chat_z'), null, 'quiz state cleared');
assert.strictEqual(store.loadDeckState('chat_z::deck1'), null, 'deck 1 cleared');
assert.strictEqual(store.loadDeckState('chat_z::deck2'), null, 'deck 2 cleared');
assert.strictEqual(store.loadDraft('chat_z'), '', 'draft cleared');
assert.deepStrictEqual(store.loadDeckState('chat_y::keep'), { currentIndex: 0 }, 'other chats untouched');

console.log('PASS state store');
