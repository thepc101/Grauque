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

class StateStore {
  constructor(storage) {
    this.storage = storage || (typeof window !== 'undefined' && window.localStorage) || null;
  }

  _mapRead(key, chatId, fallback) {
    const whole = safeGet(this.storage, key);
    return whole && typeof whole === 'object' && whole[chatId] !== undefined ? whole[chatId] : fallback;
  }

  _mapWrite(key, chatId, value) {
    const whole = safeGet(this.storage, key) || {};
    if (!whole || typeof whole !== 'object') return;
    whole[chatId] = value;
    safeSet(this.storage, key, whole);
  }

  _mapClear(key, chatId) {
    const whole = safeGet(this.storage, key);
    if (!whole || typeof whole !== 'object') return;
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
    if (whole && typeof whole === 'object') {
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

  // Only the quiz that saved this state may consume it: a second quiz in the
  // same chat, or a retry-missed subset, must start fresh rather than inherit
  // answers that belong to different questions.
  quizMatches(saved, quizData) {
    const count = quizData && Array.isArray(quizData.questions) ? quizData.questions.length : -1;
    return Boolean(
      saved &&
        quizData &&
        saved.title === (quizData.title || '') &&
        saved.questionCount === count &&
        Array.isArray(saved.answers) &&
        saved.answers.length === count &&
        !saved.finished
    );
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { StateStore };
}
if (typeof window !== 'undefined') {
  window.StateStore = StateStore;
}
