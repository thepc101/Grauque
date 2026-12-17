/* Sidebar component — adapted from BeUI "Morphing Tabs"
 * https://craftwork.design/components/beui/morphing-tabs
 * Copyright (c) 2026 Saurabh Chauhan. MIT licensed; see
 * https://github.com/starc007/ui-components/blob/main/LICENSE
 * Vanilla adaptation for Grauque's sidebar segmented control. */

(function (global) {
  'use strict';

  const HANDLED_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

  class SidebarTabs {
    static nextIndex(key, currentIndex, count) {
      if (!count || count < 1) return 0;
      const current = Math.max(0, Math.min(Number(currentIndex) || 0, count - 1));
      if (key === 'ArrowRight') return (current + 1) % count;
      if (key === 'ArrowLeft') return (current - 1 + count) % count;
      if (key === 'Home') return 0;
      if (key === 'End') return count - 1;
      return current;
    }

    constructor(railEl, tabs, options = {}) {
      this.rail = railEl || null;
      this.tabs = Array.from(tabs || []);
      this.onSelect = typeof options.onSelect === 'function' ? options.onSelect : () => {};
      this.historyEl = options.historyEl || null;
      this.glider = this.rail ? this.rail.querySelector('.sidebar-tab-glider') : null;
      this._selected = null;

      this._onKeyDown = (event) => this.handleKeyDown(event);
      this._onRefresh = () => this.refresh();
      this.rail?.addEventListener('keydown', this._onKeyDown);

      if (typeof ResizeObserver === 'function' && this.rail) {
        this._observer = new ResizeObserver(this._onRefresh);
        this._observer.observe(this.rail);
      } else if (typeof global.addEventListener === 'function') {
        global.addEventListener('resize', this._onRefresh);
        this._resizeListener = true;
      }

      const fonts = typeof document !== 'undefined' && document.fonts;
      if (fonts && fonts.ready && typeof fonts.ready.then === 'function') {
        fonts.ready.then(this._onRefresh).catch(() => {});
      }
    }

    prefersReducedMotion() {
      try {
        return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (_) {
        return false;
      }
    }

    findTab(name) {
      return this.tabs.find((tab) => tab.getAttribute('data-sidebar-tab') === name) || null;
    }

    currentName() {
      const active = this.tabs.find((tab) =>
        tab.classList.contains('active') || tab.getAttribute('aria-selected') === 'true'
      );
      return active ? active.getAttribute('data-sidebar-tab') : this._selected;
    }

    sync(selected) {
      const name = selected === 'projects' ? 'projects' : 'chats';
      const changed = this._selected !== null && this._selected !== name;
      this._selected = name;

      let activeTab = null;
      this.tabs.forEach((tab) => {
        const active = tab.getAttribute('data-sidebar-tab') === name;
        tab.tabIndex = active ? 0 : -1;
        if (active) activeTab = tab;
      });

      if (activeTab) this.position(activeTab);

      if (changed && this.historyEl) this.morphHistory();
    }

    morphHistory() {
      const el = this.historyEl;
      if (!el || this.prefersReducedMotion()) return;
      this.clearHistoryMorph();
      el.classList.remove('is-switching');
      void el.offsetWidth;
      el.classList.add('is-switching');
      this._morphCleanup = () => this.clearHistoryMorph();
      el.addEventListener('animationend', this._morphCleanup);
      if (typeof setTimeout === 'function') {
        this._morphTimer = setTimeout(this._morphCleanup, 400);
      }
    }

    clearHistoryMorph() {
      if (this._morphTimer && typeof clearTimeout === 'function') {
        clearTimeout(this._morphTimer);
        this._morphTimer = null;
      }
      if (this.historyEl && this._morphCleanup) {
        this.historyEl.removeEventListener('animationend', this._morphCleanup);
        this.historyEl.classList.remove('is-switching');
      }
      this._morphCleanup = null;
    }

    position(tab) {
      if (!this.glider || !tab) return;
      const width = tab.offsetWidth;
      if (!width || (this.rail && !this.rail.offsetWidth)) return;
      const left = tab.offsetLeft;
      if (!Number.isFinite(width) || !Number.isFinite(left)) return;
      this.glider.style.width = width + 'px';
      this.glider.style.transform = 'translate3d(' + left + 'px, 0, 0)';
    }

    refresh() {
      if (!this._selected) return;
      const active = this.findTab(this._selected)
        || this.tabs.find((tab) => tab.classList.contains('active'));
      if (active) this.position(active);
    }

    handleKeyDown(event) {
      if (!event || !HANDLED_KEYS.has(event.key)) return;
      const currentIndex = Math.max(
        0,
        this.tabs.findIndex((tab) => tab.getAttribute('data-sidebar-tab') === this.currentName())
      );
      const nextIndex = SidebarTabs.nextIndex(event.key, currentIndex, this.tabs.length);
      event.preventDefault?.();
      const nextTab = this.tabs[nextIndex];
      if (!nextTab) return;
      const nextName = nextTab.getAttribute('data-sidebar-tab');
      if (nextName === this._selected) return;
      this.onSelect(nextName);
      nextTab.focus();
    }

    destroy() {
      this.rail?.removeEventListener('keydown', this._onKeyDown);
      this.clearHistoryMorph();
      if (this._observer) {
        this._observer.disconnect();
        this._observer = null;
      }
      if (this._resizeListener && typeof global.removeEventListener === 'function') {
        global.removeEventListener('resize', this._onRefresh);
        this._resizeListener = false;
      }
    }
  }

  global.SidebarTabs = SidebarTabs;
})(typeof window !== 'undefined' ? window : globalThis);
