/* ScrollShadow — adapted from HeroUI "ScrollShadow"
 * https://www.heroui.com/docs/react/components/scroll-shadow
 * Copyright 2025 NextUI Inc. Licensed under the Apache License, Version 2.0.
 * https://github.com/heroui-inc/heroui/blob/v3/LICENSE
 * Vanilla adaptation for Grauque: scroll-linked edge fades with a
 * measurement fallback that keeps scrollbars readable. */

(function (global) {
  'use strict';

  const instances = new WeakMap();
  const live = new Set();

  class ScrollShadow {
    static metrics(element, orientation = 'vertical', threshold = 1) {
      if (!element) return { start: false, end: false, overflow: false };
      if (orientation === 'horizontal') {
        const scroll = Number(element.scrollLeft) || 0;
        const client = Number(element.clientWidth) || 0;
        const total = Number(element.scrollWidth) || 0;
        const overflow = total - client > threshold;
        return {
          start: scroll > threshold,
          end: overflow && scroll + client < total - threshold,
          overflow
        };
      }
      const scroll = Number(element.scrollTop) || 0;
      const client = Number(element.clientHeight) || 0;
      const total = Number(element.scrollHeight) || 0;
      const overflow = total - client > threshold;
      return {
        start: scroll > threshold,
        end: overflow && scroll + client < total - threshold,
        overflow
      };
    }

    constructor(element, { orientation = null, threshold = 1 } = {}) {
      if (!element) throw new Error('ScrollShadow needs an element');
      this.element = element;
      this.orientation = orientation || (element.getAttribute('data-scroll-shadow-orientation') === 'horizontal' ? 'horizontal' : 'vertical');
      this.threshold = threshold;
      this._frame = null;
      this._update = () => this.update();
      this._schedule = () => this.schedule();

      element.classList.add('scroll-shadow', `scroll-shadow--${this.orientation}`, 'scroll-shadow--fade');
      element.setAttribute('data-scroll-shadow-mode', 'auto');
      if (element.getAttribute('data-scroll-shadow-hide-scrollbar') === 'true') {
        element.classList.add('scroll-shadow--hide-scrollbar');
      }

      element.addEventListener('scroll', this._update, { passive: true });
      if (typeof ResizeObserver === 'function') {
        this._resizeObserver = new ResizeObserver(this._schedule);
        this._resizeObserver.observe(element);
      }
      if (typeof MutationObserver === 'function') {
        this._mutationObserver = new MutationObserver(this._schedule);
        this._mutationObserver.observe(element, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['hidden']
        });
      }
      this.update();
    }

    schedule() {
      if (this._frame != null) return;
      const raf = typeof global.requestAnimationFrame === 'function'
        ? global.requestAnimationFrame.bind(global)
        : (fn) => setTimeout(fn, 16);
      this._frame = raf(() => {
        this._frame = null;
        this.update();
      });
    }

    update() {
      const { start, end } = ScrollShadow.metrics(this.element, this.orientation, this.threshold);
      const element = this.element;
      if (this.orientation === 'horizontal') {
        element.setAttribute('data-left-scroll', String(start));
        element.setAttribute('data-right-scroll', String(end));
        if (start && end) element.setAttribute('data-left-right-scroll', 'true');
        else element.removeAttribute('data-left-right-scroll');
      } else {
        element.setAttribute('data-top-scroll', String(start));
        element.setAttribute('data-bottom-scroll', String(end));
        if (start && end) element.setAttribute('data-top-bottom-scroll', 'true');
        else element.removeAttribute('data-top-bottom-scroll');
      }
    }

    destroy() {
      if (this._frame != null) {
        const cancel = typeof global.cancelAnimationFrame === 'function' ? global.cancelAnimationFrame.bind(global) : clearTimeout;
        cancel(this._frame);
        this._frame = null;
      }
      this.element.removeEventListener('scroll', this._update);
      this._resizeObserver?.disconnect();
      this._mutationObserver?.disconnect();
      instances.delete(this.element);
      live.delete(this);
    }
  }

  ScrollShadow.attach = (element, options = {}) => {
    if (!element) return null;
    const existing = instances.get(element);
    if (existing) {
      existing.update();
      return existing;
    }
    const instance = new ScrollShadow(element, options);
    instances.set(element, instance);
    live.add(instance);
    return instance;
  };

  ScrollShadow.enhance = (root = document) => {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const found = [];
    root.querySelectorAll('[data-scroll-shadow]').forEach((element) => {
      const instance = ScrollShadow.attach(element);
      if (instance) found.push(instance);
    });
    return found;
  };

  ScrollShadow.refresh = (element) => {
    if (!element) return;
    const instance = instances.get(element);
    if (instance) instance.update();
    else ScrollShadow.attach(element);
  };

  ScrollShadow.refreshAll = () => {
    for (const instance of live) instance.update();
  };

  ScrollShadow.instances = () => Array.from(live);

  global.ScrollShadow = ScrollShadow;

  if (typeof document !== 'undefined') {
    const boot = () => ScrollShadow.enhance(document);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
