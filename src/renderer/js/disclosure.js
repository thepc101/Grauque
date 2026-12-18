/* Disclosure — adapted from HeroUI "Disclosure"
 * https://www.heroui.com/docs/react/components/disclosure
 * Copyright 2025 NextUI Inc. Licensed under the Apache License, Version 2.0.
 * https://github.com/heroui-inc/heroui/blob/v3/LICENSE
 * Vanilla adaptation for Grauque: native <details> elements keep their
 * semantics while gaining the animated panel and rotating indicator. */

(function (global) {
  'use strict';

  const DURATION = 200;
  const EASING = 'cubic-bezier(0.25, 1, 0.5, 1)';

  class Disclosure {
    static prefersReducedMotion() {
      try {
        return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (_) {
        return false;
      }
    }

    static contentFor(details) {
      if (!details) return null;
      const marked = details.querySelector(':scope > .disclosure-content, :scope > .disclosure-body');
      if (marked) return marked;
      for (const child of Array.from(details.children || [])) {
        if (child.tagName !== 'SUMMARY') return child;
      }
      return null;
    }

    constructor(doc = document) {
      this.document = doc;
      this._running = new Set();
      this._onClick = (event) => this.handleClick(event);
      this._attached = false;
    }

    attach() {
      if (!this.document || this._attached) return this;
      this._attached = true;
      this.document.addEventListener('click', this._onClick);
      return this;
    }

    destroy() {
      if (this.document && this._attached) {
        this.document.removeEventListener('click', this._onClick);
        this._attached = false;
      }
      this._running.clear();
    }

    handleClick(event) {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!target || typeof target.closest !== 'function') return;
      const summary = target.closest('summary');
      if (!summary) return;
      const details = summary.parentElement;
      if (!details || details.tagName !== 'DETAILS') return;
      if (!details.matches('.disclosure, [data-disclosure]')) return;
      event.preventDefault();
      this.toggle(details, summary);
    }

    toggle(details, summary) {
      if (!details || this._running.has(details)) return;
      const content = Disclosure.contentFor(details);
      if (!content) {
        details.open = !details.open;
        this._syncSummary(details, summary);
        return;
      }

      const wasOpen = details.open;
      const reduce = Disclosure.prefersReducedMotion() || typeof content.animate !== 'function';

      if (wasOpen) {
        this._syncSummary(details, false, summary);
        if (reduce) {
          details.open = false;
          delete details.dataset.disclosureClosing;
          this._syncSummary(details, false, summary);
          return;
        }
        details.dataset.disclosureClosing = 'true';
        const startHeight = Math.max(0, content.getBoundingClientRect().height);
        content.style.overflow = 'hidden';
        const animation = content.animate(
          [
            { height: `${startHeight}px`, opacity: 1 },
            { height: '0px', opacity: 0 }
          ],
          { duration: DURATION, easing: EASING, fill: 'both' }
        );
        this._finishLater(details, content, animation, () => {
          details.open = false;
          delete details.dataset.disclosureClosing;
          content.style.overflow = '';
          this._syncSummary(details, false, summary);
        });
        this._syncSummary(details, false, summary);
      } else {
        details.open = true;
        delete details.dataset.disclosureClosing;
        this._syncSummary(details, true, summary);
        if (reduce) return;
        const targetHeight = Math.max(0, content.scrollHeight);
        content.style.overflow = 'hidden';
        const animation = content.animate(
          [
            { height: '0px', opacity: 0 },
            { height: `${targetHeight}px`, opacity: 1 }
          ],
          { duration: DURATION, easing: EASING, fill: 'both' }
        );
        this._finishLater(details, content, animation, () => {
          content.style.overflow = '';
        });
      }
    }

    _finishLater(details, content, animation, done) {
      this._running.add(details);
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this._running.delete(details);
        try { animation.cancel(); } catch (_) { /* already gone */ }
        if (content && content.style) content.style.overflow = '';
        try { done(); } catch (_) { /* panel left DOM */ }
      };
      if (animation && typeof animation.finished?.then === 'function') {
        animation.finished.then(finish, () => {
          // A cancelled animation still has to release the lock.
          this._running.delete(details);
        });
      } else {
        setTimeout(finish, DURATION);
      }
    }

    _syncSummary(details, open, summary = null) {
      const trigger = summary || details?.querySelector(':scope > summary');
      if (trigger) trigger.setAttribute('aria-expanded', String(Boolean(open)));
    }

    enhance(root = this.document) {
      if (!root || typeof root.querySelectorAll !== 'function') return;
      root.querySelectorAll('details.disclosure, details[data-disclosure]').forEach((details) => {
        const summary = details.querySelector(':scope > summary');
        if (summary) this._syncSummary(details, details.open, summary);
      });
    }
  }

  global.Disclosure = Disclosure;

  if (typeof document !== 'undefined') {
    const boot = () => {
      if (!global.GrauqueDisclosure) {
        global.GrauqueDisclosure = new Disclosure(document).attach();
      }
      global.GrauqueDisclosure.enhance(document);
      return global.GrauqueDisclosure;
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
