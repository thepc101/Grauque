/* Tooltip — adapted from HeroUI "Tooltip"
 * https://www.heroui.com/docs/react/components/tooltip
 * Copyright 2025 NextUI Inc. Licensed under the Apache License, Version 2.0.
 * https://github.com/heroui-inc/heroui/blob/v3/LICENSE
 * Vanilla adaptation for Grauque: one delegated tooltip layer for controls
 * that already carry a title attribute (or an explicit data-tooltip). */

(function (global) {
  'use strict';

  const TRIGGER_SELECTOR = '[data-tooltip], button[title], [role="button"][title], a[title], summary[title]';
  const SHOW_DELAY = 550;
  const HIDE_DELAY = 90;
  const GAP = 8;
  const VIEWPORT_MARGIN = 8;

  class TooltipLayer {
    static computePlacement(triggerRect, tooltipSize, viewport, options = {}) {
      const gap = Number.isFinite(options.gap) ? options.gap : GAP;
      const margin = Number.isFinite(options.margin) ? options.margin : VIEWPORT_MARGIN;
      const trigger = triggerRect || {};
      const size = tooltipSize || {};
      const view = viewport || {};
      const trigLeft = Number(trigger.left) || 0;
      const trigTop = Number(trigger.top) || 0;
      const trigWidth = Number(trigger.width) || 0;
      const trigHeight = Number(trigger.height) || 0;
      const trigBottom = Number.isFinite(trigger.bottom) ? Number(trigger.bottom) : trigTop + trigHeight;
      const tipWidth = Number(size.width) || 0;
      const tipHeight = Number(size.height) || 0;
      const viewWidth = Number(view.width) || 0;
      const viewHeight = Number(view.height) || 0;

      const spaceAbove = trigTop;
      const spaceBelow = viewHeight - trigBottom;
      const placement = (spaceAbove < tipHeight + gap + margin && spaceBelow > spaceAbove) ? 'bottom' : 'top';

      const centerX = trigLeft + trigWidth / 2;
      const maxLeft = Math.max(margin, viewWidth - tipWidth - margin);
      const left = Math.round(Math.max(margin, Math.min(centerX - tipWidth / 2, maxLeft)));

      const rawTop = placement === 'top' ? trigTop - tipHeight - gap : trigBottom + gap;
      const maxTop = Math.max(margin, viewHeight - tipHeight - margin);
      const top = Math.round(Math.max(margin, Math.min(rawTop, maxTop)));

      let arrowLeft = Math.round(centerX - left);
      arrowLeft = Math.max(10, Math.min(Math.max(10, tipWidth - 10), arrowLeft));

      return { placement, left, top, arrowLeft };
    }

    static prefersReducedMotion() {
      try {
        return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (_) {
        return false;
      }
    }

    constructor(doc = document) {
      this.document = doc;
      this.tooltip = null;
      this.currentTrigger = null;
      this.pendingTrigger = null;
      this.isVisible = false;
      this._seq = 0;
      this._showTimer = null;
      this._hideTimer = null;
      this._stashTitle = null;
      this._prevDescribedBy = null;
      this._reduced = null;

      this._onPointerOver = (event) => this.handlePointerOver(event);
      this._onPointerOut = (event) => this.handlePointerOut(event);
      this._onFocusIn = (event) => this.handleFocusIn(event);
      this._onFocusOut = (event) => this.handleFocusOut(event);
      this._onPointerDown = () => this.hide(true);
      this._onKeyDown = (event) => { if (event.key === 'Escape') this.hide(true); };
      this._onScroll = () => this.hide(true);
      this._onResize = () => this.hide(true);
      this._onBlur = () => this.hide(true);
    }

    attach() {
      const doc = this.document;
      if (!doc || this._attached) return this;
      this._attached = true;
      doc.addEventListener('pointerover', this._onPointerOver);
      doc.addEventListener('pointerout', this._onPointerOut);
      doc.addEventListener('focusin', this._onFocusIn);
      doc.addEventListener('focusout', this._onFocusOut);
      doc.addEventListener('pointerdown', this._onPointerDown, true);
      doc.addEventListener('keydown', this._onKeyDown, true);
      doc.addEventListener('scroll', this._onScroll, true);
      global.addEventListener('resize', this._onResize);
      global.addEventListener('blur', this._onBlur);
      return this;
    }

    destroy() {
      const doc = this.document;
      if (doc && this._attached) {
        doc.removeEventListener('pointerover', this._onPointerOver);
        doc.removeEventListener('pointerout', this._onPointerOut);
        doc.removeEventListener('focusin', this._onFocusIn);
        doc.removeEventListener('focusout', this._onFocusOut);
        doc.removeEventListener('pointerdown', this._onPointerDown, true);
        doc.removeEventListener('keydown', this._onKeyDown, true);
        doc.removeEventListener('scroll', this._onScroll, true);
        global.removeEventListener('resize', this._onResize);
        global.removeEventListener('blur', this._onBlur);
        this._attached = false;
      }
      this._clearTimers();
      this._removeTooltip(true);
    }

    _clearTimers() {
      if (this._showTimer) {
        clearTimeout(this._showTimer);
        this._showTimer = null;
      }
      if (this._hideTimer) {
        clearTimeout(this._hideTimer);
        this._hideTimer = null;
      }
    }

    _triggerFor(target) {
      if (!target || typeof target.closest !== 'function') return null;
      if (target.closest('.tooltip')) return null;
      const trigger = target.closest(TRIGGER_SELECTOR);
      if (!trigger) return null;
      if (trigger.getAttribute('data-tooltip') === 'false') return null;
      if (trigger.closest('[data-tooltip-disabled="true"]')) return null;
      return trigger;
    }

    _textFor(trigger) {
      if (!trigger) return '';
      if (trigger.hasAttribute('data-tooltip')) {
        const explicit = trigger.getAttribute('data-tooltip');
        if (explicit === 'false') return '';
        if (explicit) return explicit.trim();
      }
      const title = trigger.getAttribute('title');
      return title ? title.trim() : '';
    }

    _reducedMotion() {
      if (this._reduced == null) this._reduced = TooltipLayer.prefersReducedMotion();
      return this._reduced;
    }

    handlePointerOver(event) {
      if (event.pointerType === 'touch') return;
      const trigger = this._triggerFor(event.target);
      if (!trigger) return;
      if (this.currentTrigger === trigger && this.isVisible) {
        if (this._hideTimer) {
          clearTimeout(this._hideTimer);
          this._hideTimer = null;
        }
        return;
      }
      if (this.pendingTrigger === trigger) return;
      const text = this._textFor(trigger);
      if (!text) return;
      this._clearTimers();
      if (this.currentTrigger && this.currentTrigger !== trigger) {
        this._removeTooltip(true);
      }
      this.pendingTrigger = trigger;
      this._showTimer = setTimeout(() => {
        this._showTimer = null;
        if (this.pendingTrigger === trigger) this._show(trigger);
      }, SHOW_DELAY);
    }

    handlePointerOut(event) {
      if (event.pointerType === 'touch') return;
      const related = event.relatedTarget;
      const active = this.currentTrigger || this.pendingTrigger;
      if (!active) return;
      if (related && typeof active.contains === 'function' && active.contains(related)) return;
      if (this.pendingTrigger && this.pendingTrigger === active) {
        this.pendingTrigger = null;
        if (this._showTimer) {
          clearTimeout(this._showTimer);
          this._showTimer = null;
        }
      }
      if (this.currentTrigger === active) {
        if (this._hideTimer) return;
        this._hideTimer = setTimeout(() => {
          this._hideTimer = null;
          this._removeTooltip(false);
        }, HIDE_DELAY);
      }
    }

    handleFocusIn(event) {
      const trigger = this._triggerFor(event.target);
      if (!trigger) return;
      let keyboardFocus = true;
      try {
        if (typeof trigger.matches === 'function') keyboardFocus = trigger.matches(':focus-visible');
      } catch (_) {
        keyboardFocus = true;
      }
      if (!keyboardFocus) return;
      if (this.currentTrigger === trigger) return;
      if (!this._textFor(trigger)) return;
      this._clearTimers();
      this.pendingTrigger = null;
      this._show(trigger);
    }

    handleFocusOut(event) {
      const trigger = this.currentTrigger || this.pendingTrigger;
      if (!trigger) return;
      const related = event.relatedTarget;
      if (related && typeof trigger.contains === 'function' && trigger.contains(related)) return;
      this.hide(true);
    }

    _show(trigger) {
      const text = this._textFor(trigger);
      if (!text) return;
      if (this.tooltip && this.currentTrigger === trigger && this.isVisible) return;
      this._removeTooltip(true);

      const doc = this.document;
      const tip = doc.createElement('div');
      tip.className = 'tooltip';
      tip.id = `grauque-tooltip-${++this._seq}`;
      tip.setAttribute('role', 'tooltip');
      tip.setAttribute('data-entering', 'true');

      const label = doc.createElement('span');
      label.className = 'tooltip-label';
      label.textContent = text;
      const arrow = doc.createElement('span');
      arrow.className = 'tooltip-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      tip.append(label, arrow);

      // Stash the native title so the browser does not paint a second tooltip.
      this._stashTitle = trigger.hasAttribute('title') ? trigger.getAttribute('title') : null;
      if (this._stashTitle !== null) trigger.removeAttribute('title');

      this.tooltip = tip;
      this.currentTrigger = trigger;
      this.isVisible = true;
      this._prevDescribedBy = trigger.getAttribute('aria-describedby');
      trigger.setAttribute('aria-describedby', tip.id);

      tip.style.left = '0px';
      tip.style.top = '0px';
      tip.style.visibility = 'hidden';
      doc.body.appendChild(tip);

      const tipRect = tip.getBoundingClientRect();
      const place = TooltipLayer.computePlacement(
        trigger.getBoundingClientRect(),
        { width: tipRect.width, height: tipRect.height },
        { width: global.innerWidth, height: global.innerHeight }
      );
      tip.setAttribute('data-placement', place.placement);
      tip.style.left = `${place.left}px`;
      tip.style.top = `${place.top}px`;
      tip.style.visibility = '';
      arrow.style.left = `${place.arrowLeft}px`;

      const done = () => tip.removeAttribute('data-entering');
      tip.addEventListener('animationend', done, { once: true });
      setTimeout(done, 220);
    }

    _removeTooltip(instant) {
      const tip = this.tooltip;
      const trigger = this.currentTrigger;
      const stashTitle = this._stashTitle;
      const prevDescribedBy = this._prevDescribedBy;
      this.tooltip = null;
      this.currentTrigger = null;
      this.pendingTrigger = null;
      this.isVisible = false;
      this._stashTitle = null;
      this._prevDescribedBy = null;

      if (trigger) {
        if (stashTitle !== null && !trigger.hasAttribute('title')) {
          trigger.setAttribute('title', stashTitle);
        }
        if (trigger.getAttribute('aria-describedby') === tip?.id) {
          if (prevDescribedBy == null) trigger.removeAttribute('aria-describedby');
          else trigger.setAttribute('aria-describedby', prevDescribedBy);
        }
      }
      if (!tip) return;
      if (instant || this._reducedMotion() || typeof tip.remove !== 'function') {
        tip.remove();
        return;
      }
      tip.removeAttribute('data-entering');
      tip.setAttribute('data-exiting', 'true');
      setTimeout(() => tip.remove(), 100);
    }

    hide(instant = false) {
      this._clearTimers();
      this.pendingTrigger = null;
      if (!this.tooltip) return;
      this._removeTooltip(instant);
    }
  }

  global.TooltipLayer = TooltipLayer;

  if (typeof document !== 'undefined') {
    const boot = () => {
      if (!global.GrauqueTooltip) {
        global.GrauqueTooltip = new TooltipLayer(document).attach();
      }
      return global.GrauqueTooltip;
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
