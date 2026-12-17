/* Animated Toast Stack — adapted from BeUI "Animated Toast Stack"
 * https://craftwork.design/components/beui/animated-toast-stack
 * Copyright (c) 2026 Saurabh Chauhan. MIT licensed; see
 * https://github.com/starc007/ui-components/blob/main/LICENSE
 * Vanilla adaptation: stacked pill toasts, hover-paused countdowns,
 * optional action buttons, and a bounded visible stack. */

(function (global) {
  'use strict';

  const DEFAULT_DURATION = 2800;
  const DEFAULT_EXIT_MS = 160;
  const DEFAULT_MAX_VISIBLE = 3;
  const TOAST_TYPES = new Set(['info', 'success', 'error']);

  class ToastStack {
    constructor(options = {}) {
      this.document = options.document || (typeof document !== 'undefined' ? document : null);
      this.timers = options.timers || {
        now: () => Date.now(),
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (id) => clearTimeout(id)
      };
      this.duration = Number.isFinite(options.duration) ? Math.max(0, options.duration) : DEFAULT_DURATION;
      this.exitMs = Number.isFinite(options.exitMs) ? Math.max(0, options.exitMs) : DEFAULT_EXIT_MS;
      this.maxVisible = Math.max(1, Number.isFinite(options.maxVisible) ? options.maxVisible : DEFAULT_MAX_VISIBLE);
      this._seq = 0;
      this._toasts = [];
      this._exitTimers = [];
      this._paused = false;

      let container = options.container || null;
      if (!container && this.document && typeof this.document.getElementById === 'function') {
        container = this.document.getElementById('toast-stack');
      }
      if (!container && this.document && typeof this.document.createElement === 'function' && this.document.body) {
        container = this.document.createElement('div');
        container.id = 'toast-stack';
        container.className = 'toast-stack';
        container.setAttribute('role', 'status');
        container.setAttribute('aria-live', 'polite');
        container.setAttribute('aria-atomic', 'false');
        this.document.body.appendChild(container);
      }
      this.container = container;

      this._onEnter = () => this.pause();
      this._onLeave = () => this.resume();
      if (this.container && typeof this.container.addEventListener === 'function') {
        this.container.addEventListener('mouseenter', this._onEnter);
        this.container.addEventListener('mouseleave', this._onLeave);
      }
    }

    show(message, options = {}) {
      if (!this.container || !this.document || typeof this.document.createElement !== 'function') return null;
      const type = TOAST_TYPES.has(options.type) ? options.type : 'info';
      const duration = Number.isFinite(options.duration) ? Math.max(0, options.duration) : this.duration;
      const id = `toast-${++this._seq}`;

      const el = this.document.createElement('div');
      el.className = 'toast-item';
      el.setAttribute('data-type', type);

      const dot = this.document.createElement('span');
      dot.className = 'toast-dot';
      dot.setAttribute('aria-hidden', 'true');
      el.appendChild(dot);

      const text = this.document.createElement('span');
      text.className = 'toast-message';
      text.textContent = String(message == null ? '' : message);
      el.appendChild(text);

      if (options.action && typeof options.action.label === 'string' && typeof options.action.onClick === 'function') {
        const action = this.document.createElement('button');
        action.type = 'button';
        action.className = 'toast-action';
        action.textContent = options.action.label;
        action.addEventListener('click', () => {
          try {
            options.action.onClick();
          } finally {
            this.dismiss(id);
          }
        });
        el.appendChild(action);
      }

      this.container.appendChild(el);
      const record = {
        id,
        el,
        duration,
        remaining: duration,
        startedAt: null,
        timer: null,
        paused: false
      };
      this._toasts.push(record);
      if (duration > 0) this._schedule(record);
      if (this._paused) this._pauseRecord(record);

      while (this._toasts.length > this.maxVisible) {
        const oldest = this._toasts.shift();
        this._clearTimer(oldest);
        oldest.el.remove();
      }
      return id;
    }

    _schedule(record) {
      if (!record || record.duration <= 0 || record.remaining <= 0) return;
      this._clearTimer(record);
      record.startedAt = this.timers.now();
      record.timer = this.timers.setTimeout(() => {
        record.timer = null;
        this.dismiss(record.id);
      }, record.remaining);
    }

    _clearTimer(record) {
      if (record && record.timer != null) {
        this.timers.clearTimeout(record.timer);
        record.timer = null;
      }
    }

    _pauseRecord(record) {
      if (!record || record.timer == null) return;
      this._clearTimer(record);
      const elapsed = Math.max(0, this.timers.now() - (record.startedAt || 0));
      record.remaining = Math.max(0, record.remaining - elapsed);
      record.paused = true;
    }

    pause() {
      this._paused = true;
      this._toasts.forEach((record) => this._pauseRecord(record));
    }

    resume() {
      this._paused = false;
      this._toasts.slice().forEach((record) => {
        if (!record.paused) return;
        record.paused = false;
        if (record.remaining > 0) this._schedule(record);
        else this.dismiss(record.id);
      });
    }

    dismiss(id) {
      const index = this._toasts.findIndex((record) => record.id === id);
      if (index === -1) return false;
      const [record] = this._toasts.splice(index, 1);
      this._clearTimer(record);
      record.el.classList.add('is-leaving');
      if (this.exitMs > 0) {
        const timer = this.timers.setTimeout(() => {
          this._exitTimers = this._exitTimers.filter((candidate) => candidate !== timer);
          record.el.remove();
        }, this.exitMs);
        this._exitTimers.push(timer);
      } else {
        record.el.remove();
      }
      return true;
    }

    destroy() {
      if (this.container && typeof this.container.removeEventListener === 'function') {
        this.container.removeEventListener('mouseenter', this._onEnter);
        this.container.removeEventListener('mouseleave', this._onLeave);
      }
      // Drop everything immediately: destroy() tears down the stack itself,
      // so no exit animation or timer may keep detached nodes around.
      this._toasts.forEach((record) => {
        this._clearTimer(record);
        record.el.remove();
      });
      this._toasts = [];
      this._exitTimers.forEach((timer) => this.timers.clearTimeout(timer));
      this._exitTimers = [];
    }
  }

  global.ToastStack = ToastStack;
})(typeof window !== 'undefined' ? window : globalThis);
