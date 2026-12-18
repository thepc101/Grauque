/* Copy button — adapted from Spell UI "Copy Button"
 * https://spell.sh/docs/copy-button
 * Copyright (c) 2025 Spell UI. MIT licensed; see
 * https://github.com/xxtomm/spell-ui/blob/main/LICENSE
 * Vanilla adaptation: copies a target's text or a literal value, swaps the
 * copy icon for a check with a blur crossfade, then resets. */

(function (global) {
  'use strict';

  class SpellCopyButton {
    constructor(button, options = {}) {
      this.button = button;
      this.options = options;
      this.resetMs = Number.isFinite(options.resetMs) ? Math.max(0, options.resetMs) : 1600;
      this.timers = options.timers || {
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (id) => clearTimeout(id)
      };
      this.timer = null;
      this.originalLabel = button.getAttribute('aria-label');
      this.originalTitle = button.getAttribute('title');
      this._onClick = () => {
        this.copy().catch(() => {});
      };
      button.addEventListener('click', this._onClick);
    }

    resolveDocument() {
      if (this.options.document) return this.options.document;
      if (this.button && this.button.ownerDocument) return this.button.ownerDocument;
      return typeof document !== 'undefined' ? document : null;
    }

    resolveValue() {
      if (typeof this.options.getValue === 'function') {
        return String(this.options.getValue(this.button) || '');
      }
      const targetId = this.button.getAttribute('data-copy-target');
      if (targetId) {
        const doc = this.resolveDocument();
        const target = doc && typeof doc.getElementById === 'function' ? doc.getElementById(targetId) : null;
        if (target) return String(target.textContent || '').trim();
      }
      return String(this.button.getAttribute('data-copy-value') || '');
    }

    async copy() {
      const value = this.resolveValue();
      if (!value) return false;
      const copyFn = typeof this.options.copy === 'function'
        ? this.options.copy
        : async (text) => {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          }
        };
      try {
        await copyFn(value);
      } catch (_) {
        return false;
      }

      if (this.timer != null) this.timers.clearTimeout(this.timer);
      this.button.classList.add('is-copied');
      this.button.setAttribute('aria-label', 'Copied');
      this.button.setAttribute('title', 'Copied');
      this.timer = this.timers.setTimeout(() => this.reset(), this.resetMs);
      return true;
    }

    reset() {
      this.timer = null;
      this.button.classList.remove('is-copied');
      if (this.originalLabel != null) this.button.setAttribute('aria-label', this.originalLabel);
      if (this.originalTitle != null) this.button.setAttribute('title', this.originalTitle);
    }

    destroy() {
      if (this.timer != null) {
        this.timers.clearTimeout(this.timer);
        this.timer = null;
      }
      this.button.removeEventListener('click', this._onClick);
    }
  }

  SpellCopyButton.bindAll = function bindAll(root, options = {}) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const buttons = Array.from(root.querySelectorAll('[data-copy-button]'));
    return buttons
      .filter((button) => button && !button.__spellCopyBound)
      .map((button) => {
        button.__spellCopyBound = true;
        const instance = new SpellCopyButton(button, options);
        button.__spellCopyInstance = instance;
        return instance;
      });
  };

  global.SpellCopyButton = SpellCopyButton;
})(typeof window !== 'undefined' ? window : globalThis);
