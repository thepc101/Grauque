/* Keyboard shortcuts — adapted from Spell UI "Keyboard Shortcuts"
 * https://spell.sh/docs/kbd
 * Copyright (c) 2025 Spell UI. MIT licensed; see
 * https://github.com/xxtomm/spell-ui/blob/main/LICENSE
 * Vanilla adaptation: key-symbol display, exact modifier matching, and
 * pressed-state feedback while a shortcut is held. */

(function (global) {
  'use strict';

  const KEY_SYMBOLS = {
    cmd: '⌘',
    command: '⌘',
    meta: '⌘',
    ctrl: '⌃',
    control: '⌃',
    alt: '⌥',
    option: '⌥',
    opt: '⌥',
    shift: '⇧',
    enter: '↵',
    return: '↵',
    space: '␣',
    left: '←',
    arrowleft: '←',
    right: '→',
    arrowright: '→',
    up: '↑',
    arrowup: '↑',
    down: '↓',
    arrowdown: '↓',
    escape: 'Esc',
    esc: 'Esc',
    tab: '⇥',
    backspace: '⌫',
    delete: '⌦'
  };

  const MODIFIERS = new Set(['cmd', 'command', 'meta', 'ctrl', 'control', 'alt', 'option', 'opt', 'shift']);

  function display(key) {
    const raw = String(key == null ? '' : key);
    const lower = raw.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(KEY_SYMBOLS, lower)) return KEY_SYMBOLS[lower];
    return raw.length === 1 ? raw.toUpperCase() : raw;
  }

  function normalizeEventKey(event) {
    const key = String(event && event.key != null ? event.key : '').toLowerCase();
    if (key === ' ' || key === 'spacebar') return 'space';
    if (key === 'esc' || key === 'escape') return 'escape';
    if (key === 'return' || key === 'enter') return 'enter';
    if (key === 'arrowleft') return 'left';
    if (key === 'arrowright') return 'right';
    if (key === 'arrowup') return 'up';
    if (key === 'arrowdown') return 'down';
    return key;
  }

  function parseShortcut(shortcut) {
    const tokens = String(shortcut == null ? '' : shortcut).toLowerCase().split('+').map((part) => part.trim()).filter(Boolean);
    const mods = new Set();
    let key = '';
    for (const token of tokens) {
      if (MODIFIERS.has(token)) {
        if (token === 'command') mods.add('meta');
        else if (token === 'meta') mods.add('meta');
        else if (token === 'cmd') mods.add('cmd');
        else if (token === 'control' || token === 'ctrl') mods.add('cmd');
        else if (token === 'option' || token === 'opt') mods.add('alt');
        else mods.add(token);
      } else {
        key = token;
      }
    }
    return { mods, key };
  }

  function matches(event, shortcut) {
    if (!event) return false;
    const { mods, key } = parseShortcut(shortcut);
    if (!key) return false;
    const wantsCmd = mods.has('cmd') || mods.has('meta');
    const hasCmd = Boolean(event.metaKey || event.ctrlKey);
    if (wantsCmd !== hasCmd) return false;
    if (mods.has('alt') !== Boolean(event.altKey)) return false;
    if (mods.has('shift') !== Boolean(event.shiftKey)) return false;
    return normalizeEventKey(event) === key;
  }

  function isEditable(target) {
    if (!target) return false;
    const tag = String(target.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
  }

  function bind(root, options = {}) {
    if (!root || typeof root.querySelectorAll !== 'function') return () => {};
    const win = options.window || (typeof window !== 'undefined' ? window : null);
    if (!win || typeof win.addEventListener !== 'function') return () => {};
    const items = Array.from(root.querySelectorAll('[data-shortcut]'));
    if (items.length === 0) return () => {};

    const clear = () => {
      items.forEach((item) => item.classList.remove('is-pressed'));
    };
    const onKeyDown = (event) => {
      if (!event) return;
      clear();
      if (isEditable(event.target)) return;
      items.forEach((item) => {
        if (matches(event, item.getAttribute('data-shortcut'))) {
          item.classList.add('is-pressed');
        }
      });
    };
    const onKeyUp = () => clear();

    win.addEventListener('keydown', onKeyDown);
    win.addEventListener('keyup', onKeyUp);
    win.addEventListener('blur', clear);

    return () => {
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', clear);
    };
  }

  global.SpellKbd = { display, matches, bind };
})(typeof window !== 'undefined' ? window : globalThis);
