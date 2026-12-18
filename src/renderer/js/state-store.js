'use strict';

// Tiny persistence layer over localStorage (injectable for tests).
// Everything here degrades silently: corrupted or missing data reads as
// null/empty and never throws.

const KEYS = {
  quiz: 'grauque_quiz_state',
  deck: 'grauque_deck_state',
  drafts: 'grauque_drafts',
  lastChat: 'grauque_last_chat'
};

function safeGet(storage, key, sub) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sub ? parsed[sub] ?? null : parsed;
  } catch (_) {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (_) {
    // Quota exceeded or unavailable storage: state stays in memory.
  }
}

function isPlainMap(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

class StateStore {
  constructor(storage) {
    this.storage = storage || (typeof window !== 'undefined' && window.localStorage) || null;
  }

  _mapRead(key, chatId, fallback) {
    const whole = safeGet(this.storage, key);
    if (!isPlainMap(whole)) return fallback;
    return Object.prototype.hasOwnProperty.call(whole, chatId) ? whole[chatId] : fallback;
  }

  _mapWrite(key, chatId, value) {
    const stored = safeGet(this.storage, key);
    const whole = isPlainMap(stored) ? stored : {};
    whole[chatId] = value;
    safeSet(this.storage, key, whole);
  }

  _mapClear(key, chatId) {
    const whole = safeGet(this.storage, key);
    if (!isPlainMap(whole)) return;
    delete whole[chatId];
    safeSet(this.storage, key, whole);
  }

  saveQuizState(chatId, state) { this._mapWrite(KEYS.quiz, chatId, state); }
  loadQuizState(chatId) { return this._mapRead(KEYS.quiz, chatId, null); }
  clearQuizState(chatId) { this._mapClear(KEYS.quiz, chatId); }

  saveDeckState(chatId, state) { this._mapWrite(KEYS.deck, chatId, state); }
  loadDeckState(chatId) { return this._mapRead(KEYS.deck, chatId, null); }
  clearDeckState(chatId) { this._mapClear(KEYS.deck, chatId); }

  // Deleting a chat should leave nothing behind: its quiz, its drafts, and
  // every deck stored under its composite `${chatId}::${deckId}` keys.
  clearAllForChat(chatId) {
    this._mapClear(KEYS.quiz, chatId);
    this._mapClear(KEYS.drafts, chatId);
    const whole = safeGet(this.storage, KEYS.deck);
    if (isPlainMap(whole)) {
      Object.keys(whole).forEach((key) => {
        if (key === chatId || key.startsWith(`${chatId}::`)) delete whole[key];
      });
      safeSet(this.storage, KEYS.deck, whole);
    }
  }

  saveDraft(chatId, text) { this._mapWrite(KEYS.drafts, chatId, String(text || '')); }
  loadDraft(chatId) {
    const draft = this._mapRead(KEYS.drafts, chatId, null);
    return typeof draft === 'string' ? draft : '';
  }
  clearDraft(chatId) { this._mapClear(KEYS.drafts, chatId); }

  setLastChat(chatId) { safeSet(this.storage, KEYS.lastChat, chatId); }
  getLastChat() {
    const value = safeGet(this.storage, KEYS.lastChat);
    return typeof value === 'string' ? value : null;
  }

  _fingerprint(value) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  // Stable content fingerprint for a quiz's questions. Two quizzes can share
  // a title and count (e.g. a regenerated quiz in the same chat), so saved
  // answers are tied to the actual questions.
  quizFingerprint(quizData) {
    const questions = quizData && Array.isArray(quizData.questions) ? quizData.questions : [];
    if (questions.length === 0) return '';
    const canonical = questions.map((q) => ({
      question: String(q && q.question || ''),
      options: Array.isArray(q && q.options) ? q.options.map((opt) => String(opt ?? '')) : [],
      answerIndex: Number.isInteger(q && q.answerIndex) ? q.answerIndex : -1
    }));
    return this._fingerprint(JSON.stringify(canonical));
  }

  // Stable content fingerprint for a flashcard deck's cards. Regenerating an
  // answer into the same chat slot must not inherit the old deck's progress.
  deckFingerprint(deckData) {
    const cards = deckData && Array.isArray(deckData.cards) ? deckData.cards : [];
    if (cards.length === 0) return '';
    const canonical = cards.map((card) => ({
      front: String(card && card.front || ''),
      back: String(card && card.back || ''),
      category: String(card && card.category || '')
    }));
    return this._fingerprint(JSON.stringify(canonical));
  }

  deckMatches(saved, deckData) {
    if (!saved || !deckData || !Array.isArray(deckData.cards) || deckData.cards.length === 0) return false;
    if (saved.cardsKey && saved.cardsKey !== this.deckFingerprint(deckData)) return false;
    return true;
  }

  // Only the quiz that saved this state may consume it: a second quiz in the
  // same chat, or a retry-missed subset, must start fresh rather than inherit
  // answers that belong to different questions.
  quizMatches(saved, quizData) {
    const count = quizData && Array.isArray(quizData.questions) ? quizData.questions.length : -1;
    if (!(
      saved &&
        quizData &&
        saved.title === (quizData.title || '') &&
        saved.questionCount === count &&
        Array.isArray(saved.answers) &&
        saved.answers.length === count &&
        !saved.finished
    )) return false;
    // Legacy saved state without a fingerprint keeps the title/count check.
    if (saved.questionsKey && saved.questionsKey !== this.quizFingerprint(quizData)) return false;
    return true;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { StateStore };
}
if (typeof window !== 'undefined') {
  window.StateStore = StateStore;
}
