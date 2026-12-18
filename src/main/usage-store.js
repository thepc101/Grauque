'use strict';

const fs = require('fs');
const path = require('path');

const MAX_COUNT = 9_999_999_999;
const MAX_WINDOW_TOKENS = 50_000_000;

function localDateKey(now) {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toCount(value, max = MAX_COUNT) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.min(max, Math.floor(number));
}

class UsageStore {
  constructor({ filePath = null, now = () => Date.now(), saveDelayMs = 250 } = {}) {
    this.filePath = filePath;
    this.now = now;
    this.saveDelayMs = saveDelayMs;
    this._saveTimer = null;
    this.state = this._load();
  }

  _defaults(now) {
    return {
      version: 1,
      date: localDateKey(now),
      requests: 0,
      tokens: 0,
      lastModel: '',
      rateWindow: null
    };
  }

  _sanitizeRateWindow(raw, now) {
    if (!raw || typeof raw !== 'object') return null;
    const limitTokens = toCount(raw.limitTokens, MAX_WINDOW_TOKENS);
    if (limitTokens <= 0) return null;
    let usedTokens = Number.isFinite(Number(raw.usedTokens))
      ? toCount(raw.usedTokens, limitTokens)
      : null;
    if (usedTokens == null) {
      const remaining = Number.isFinite(Number(raw.remainingTokens))
        ? toCount(raw.remainingTokens, limitTokens)
        : null;
      if (remaining == null) return null;
      usedTokens = Math.max(0, limitTokens - remaining);
    }
    const resetAt = Number(raw.resetAt);
    if (!Number.isFinite(resetAt) || resetAt <= now) return null;
    return {
      limitTokens,
      usedTokens,
      remainingTokens: Math.max(0, limitTokens - usedTokens),
      resetAt
    };
  }

  _sanitize(raw, now) {
    const base = this._defaults(now);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    if (raw.date !== base.date) return base;
    return {
      version: 1,
      date: base.date,
      requests: toCount(raw.requests),
      tokens: toCount(raw.tokens),
      lastModel: typeof raw.lastModel === 'string' ? raw.lastModel.slice(0, 80) : '',
      rateWindow: this._sanitizeRateWindow(raw.rateWindow, now)
    };
  }

  _load() {
    const now = this.now();
    if (!this.filePath) return this._defaults(now);
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      return this._sanitize(raw, now);
    } catch (_) {
      return this._defaults(now);
    }
  }

  _rollDate(now) {
    const today = localDateKey(now);
    if (this.state.date !== today) {
      this.state = this._defaults(now);
      this._scheduleSave();
    }
    if (this.state.rateWindow && this.state.rateWindow.resetAt <= now) {
      this.state.rateWindow = null;
    }
  }

  _scheduleSave() {
    if (!this.filePath) return;
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flush();
    }, this.saveDelayMs);
    if (typeof this._saveTimer.unref === 'function') this._saveTimer.unref();
  }

  flush() {
    if (!this.filePath) return;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(temp, this.filePath);
    } catch (_) {
      // Usage stats are best-effort; failure must never affect chat.
    }
  }

  getSnapshot() {
    const now = this.now();
    this._rollDate(now);
    const rateWindow = this.state.rateWindow && this.state.rateWindow.resetAt > now
      ? { ...this.state.rateWindow }
      : null;
    return {
      date: this.state.date,
      requests: this.state.requests,
      tokens: this.state.tokens,
      lastModel: this.state.lastModel,
      rateWindow
    };
  }

  recordResponse({ tokens = 0, model = '' } = {}) {
    const now = this.now();
    this._rollDate(now);
    this.state.requests = Math.min(MAX_COUNT, this.state.requests + 1);
    this.state.tokens = Math.min(MAX_COUNT, this.state.tokens + toCount(tokens));
    if (typeof model === 'string' && model.trim()) {
      this.state.lastModel = model.trim().slice(0, 80);
    }
    this._scheduleSave();
    return this.getSnapshot();
  }

  recordRateWindow({ limitTokens = 0, remainingTokens = 0, resetTokensMs = 0, resetAt = null, model = '' } = {}) {
    const now = this.now();
    this._rollDate(now);
    const limit = toCount(limitTokens, MAX_WINDOW_TOKENS);
    if (limit <= 0) return this.getSnapshot();
    const remaining = toCount(remainingTokens, limit);
    let expiresAt = Number(resetAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= now) {
      const ms = Number(resetTokensMs);
      expiresAt = Number.isFinite(ms) && ms > 0 ? now + ms : null;
    }
    if (!Number.isFinite(expiresAt) || expiresAt <= now) return this.getSnapshot();
    this.state.rateWindow = {
      limitTokens: limit,
      usedTokens: Math.max(0, limit - remaining),
      remainingTokens: remaining,
      resetAt: expiresAt
    };
    if (typeof model === 'string' && model.trim()) {
      this.state.lastModel = model.trim().slice(0, 80);
    }
    this._scheduleSave();
    return this.getSnapshot();
  }

  report(payload) {
    if (!payload || typeof payload !== 'object') return this.getSnapshot();
    if (payload.type === 'response') {
      return this.recordResponse({ tokens: payload.tokens, model: payload.model });
    }
    if (payload.type === 'rate-window') {
      return this.recordRateWindow({
        limitTokens: payload.limitTokens,
        remainingTokens: payload.remainingTokens,
        resetTokensMs: payload.resetTokensMs,
        resetAt: payload.resetAt,
        model: payload.model
      });
    }
    return this.getSnapshot();
  }
}

module.exports = { UsageStore, localDateKey };
