/* Prompt library adapted from Cult UI "Prompt Library"
 * (MIT, Copyright (c) 2023 Jordan-Gilliam).
 * https://www.cult-ui.com/docs/components/prompt-library
 * Vanilla popover adaptation for Grauque's composer. */

(function (global) {
  'use strict';

  const DEFAULT_PROMPTS = [
    {
      id: 'study-quiz',
      category: 'Study',
      title: 'Quiz me',
      description: 'Turn a topic or document into a scored quiz',
      prompt: 'Quiz me on '
    },
    {
      id: 'study-flashcards',
      category: 'Study',
      title: 'Flashcards',
      description: 'Generate a study deck from notes or a topic',
      prompt: 'Make flashcards for '
    },
    {
      id: 'study-audio',
      category: 'Study',
      title: 'Audio overview',
      description: 'Get a narrated summary you can play',
      prompt: 'Give me an audio overview of '
    },
    {
      id: 'study-tutor',
      category: 'Study',
      title: 'Step-by-step tutor',
      description: 'Work through a problem with guided reasoning',
      prompt: 'Walk me through this step by step: '
    },
    {
      id: 'code-explain',
      category: 'Code',
      title: 'Explain code',
      description: 'Break down how a file or snippet works',
      prompt: 'Explain this code clearly:\n\n'
    },
    {
      id: 'code-debug',
      category: 'Code',
      title: 'Debug an error',
      description: 'Trace a bug and suggest a safe fix',
      prompt: 'Help me debug this error:\n\n'
    },
    {
      id: 'code-review',
      category: 'Code',
      title: 'Review changes',
      description: 'Check code for bugs, clarity, and edge cases',
      prompt: 'Review this code for bugs, clarity, and edge cases:\n\n'
    },
    {
      id: 'code-tests',
      category: 'Code',
      title: 'Write tests',
      description: 'Generate focused unit tests for this code',
      prompt: 'Write focused tests for this code:\n\n'
    },
    {
      id: 'read-summarize',
      category: 'Read',
      title: 'Summarize a PDF',
      description: 'Pull out the key points from a document',
      prompt: 'Summarize the key points of this document.'
    },
    {
      id: 'read-page',
      category: 'Read',
      title: 'Explain a page',
      description: 'Ask about one specific page or section',
      prompt: 'Explain this section of the document in detail: '
    },
    {
      id: 'read-compare',
      category: 'Read',
      title: 'Compare sources',
      description: 'Cross-check two documents or links',
      prompt: 'Compare these sources and highlight where they agree or differ:\n\n'
    },
    {
      id: 'write-polish',
      category: 'Write',
      title: 'Polish my writing',
      description: 'Tighten wording while keeping my voice',
      prompt: 'Polish this writing for clarity and flow, keeping my voice:\n\n'
    },
    {
      id: 'write-email',
      category: 'Write',
      title: 'Draft an email',
      description: 'Write a clear, concise message',
      prompt: 'Draft a concise email about '
    },
    {
      id: 'write-plan',
      category: 'Write',
      title: 'Make a plan',
      description: 'Break a goal into concrete steps',
      prompt: 'Make a step-by-step plan for '
    },
    {
      id: 'write-ideas',
      category: 'Write',
      title: 'Brainstorm ideas',
      description: 'Generate a few practical options',
      prompt: 'Brainstorm 5 practical ideas for '
    }
  ];

  const CATEGORY_ORDER = ['Study', 'Code', 'Read', 'Write'];

  class PromptLibrary {
    static defaultPrompts() {
      return DEFAULT_PROMPTS.map((item) => ({ ...item }));
    }

    static filterPrompts(prompts, query) {
      const list = Array.isArray(prompts) ? prompts : [];
      const tokens = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return list.slice();
      return list.filter((item) => {
        const haystack = `${item.title || ''} ${item.description || ''} ${item.category || ''} ${item.prompt || ''}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });
    }

    static groupPrompts(prompts) {
      const list = Array.isArray(prompts) ? prompts : [];
      const map = new Map();
      for (const item of list) {
        const category = item.category || 'Other';
        if (!map.has(category)) map.set(category, []);
        map.get(category).push(item);
      }
      const categories = [
        ...CATEGORY_ORDER.filter((category) => map.has(category)),
        ...[...map.keys()].filter((category) => !CATEGORY_ORDER.includes(category))
      ];
      return categories.map((category) => ({ category, items: map.get(category) }));
    }

    constructor({ root, searchInput, list, trigger, clearButton, onInsert } = {}) {
      this.root = root || null;
      this.searchInput = searchInput || null;
      this.list = list || null;
      this.trigger = trigger || null;
      this.clearButton = clearButton || null;
      this.onInsert = typeof onInsert === 'function' ? onInsert : () => {};
      this.prompts = PromptLibrary.defaultPrompts();
      this.filtered = [];
      this.ordered = [];
      this.selectedIndex = 0;
      this.isOpen = false;

      this._onTriggerClick = (event) => {
        event.preventDefault();
        this.toggle();
      };
      this._onSearchInput = () => {
        this.syncClearButton();
        this.refresh();
      };
      this._onSearchKeyDown = (event) => this.handleKeyDown(event);
      this._onClearClick = () => this.clearSearch();
      this._onDocKeyDown = (event) => {
        if (!this.isOpen || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (this.searchInput && this.searchInput.value.trim()) {
          this.clearSearch();
        } else {
          this.close({ restoreFocus: true });
          this.trigger?.focus?.();
        }
      };
      this._onListClick = (event) => {
        const item = event.target.closest('.prompt-library-item');
        if (!item) return;
        const prompt = this.prompts.find((entry) => entry.id === item.getAttribute('data-prompt-id'));
        if (prompt) this.selectPrompt(prompt);
      };
      this._onListMouseOver = (event) => {
        const item = event.target.closest('.prompt-library-item');
        if (!item) return;
        const index = this.ordered.findIndex((entry) => entry.id === item.getAttribute('data-prompt-id'));
        if (index >= 0 && index !== this.selectedIndex) {
          this.selectedIndex = index;
          this.paintSelection();
        }
      };

      this.trigger?.addEventListener('click', this._onTriggerClick);
      this.searchInput?.addEventListener('input', this._onSearchInput);
      this.searchInput?.addEventListener('keydown', this._onSearchKeyDown);
      this.clearButton?.addEventListener('click', this._onClearClick);
      this.list?.addEventListener('click', this._onListClick);
      this.list?.addEventListener('mousemove', this._onListMouseOver);
      if (typeof document !== 'undefined') {
        document.addEventListener('keydown', this._onDocKeyDown, true);
      }
    }

    static escapeHtml(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    open() {
      if (!this.root) return;
      this.isOpen = true;
      this.root.hidden = false;
      this.root.classList.add('open');
      this.trigger?.setAttribute('aria-expanded', 'true');
      if (this.searchInput) this.searchInput.value = '';
      this.selectedIndex = 0;
      this.syncClearButton();
      this.refresh();
      requestAnimationFrame(() => this.searchInput?.focus());
    }

    close({ restoreFocus = false } = {}) {
      if (!this.root) return;
      const wasOpen = this.isOpen;
      this.isOpen = false;
      this.root.hidden = true;
      this.root.classList.remove('open');
      this.trigger?.setAttribute('aria-expanded', 'false');
      if (wasOpen && restoreFocus) {
        this.searchInput?.blur();
      }
    }

    toggle() {
      if (this.isOpen) this.close();
      else this.open();
    }

    syncClearButton() {
      if (!this.clearButton) return;
      const hasValue = Boolean(this.searchInput && this.searchInput.value.length > 0);
      this.clearButton.hidden = !hasValue;
    }

    clearSearch() {
      if (!this.searchInput) return;
      this.searchInput.value = '';
      this.selectedIndex = 0;
      this.syncClearButton();
      this.refresh();
      this.searchInput.focus();
    }

    refresh() {
      const query = this.searchInput ? this.searchInput.value : '';
      this.filtered = PromptLibrary.filterPrompts(this.prompts, query);
      const groups = PromptLibrary.groupPrompts(this.filtered);
      this.ordered = groups.flatMap((group) => group.items);
      if (this.selectedIndex >= this.ordered.length) this.selectedIndex = Math.max(0, this.ordered.length - 1);
      this.render(query, groups);
    }

    render(query = '', groups = null) {
      if (!this.list) return;
      if (this.ordered.length === 0) {
        this.list.innerHTML = `<div class="prompt-library-empty">No prompts match “${PromptLibrary.escapeHtml(query.trim())}”.</div>`;
        this.searchInput?.removeAttribute('aria-activedescendant');
        return;
      }
      const grouped = groups || PromptLibrary.groupPrompts(this.filtered);
      let flatIndex = 0;
      const html = grouped.map((group) => {
        const items = group.items.map((item) => {
          const index = flatIndex++;
          const selected = index === this.selectedIndex;
          const optionId = `prompt-lib-${item.id}`;
          return `<button type="button" class="prompt-library-item${selected ? ' selected' : ''}" role="option" id="${optionId}" data-prompt-id="${PromptLibrary.escapeHtml(item.id)}" aria-selected="${selected ? 'true' : 'false'}">
            <span class="prompt-library-item-mark" aria-hidden="true"></span>
            <span class="prompt-library-item-copy">
              <span class="prompt-library-item-title">${PromptLibrary.escapeHtml(item.title)}</span>
              <span class="prompt-library-item-desc">${PromptLibrary.escapeHtml(item.description)}</span>
            </span>
          </button>`;
        }).join('');
        return `<div class="prompt-library-group" role="group" aria-label="${PromptLibrary.escapeHtml(group.category)}">
          <div class="prompt-library-group-label">${PromptLibrary.escapeHtml(group.category)}</div>
          ${items}
        </div>`;
      }).join('');
      this.list.innerHTML = html;
      this.paintSelection(false);
    }

    paintSelection(scroll = true) {
      if (!this.list) return;
      const active = this.ordered[this.selectedIndex];
      this.list.querySelectorAll('.prompt-library-item').forEach((item, index) => {
        const selected = index === this.selectedIndex;
        item.classList.toggle('selected', selected);
        item.setAttribute('aria-selected', selected ? 'true' : 'false');
        if (selected && scroll) item.scrollIntoView({ block: 'nearest' });
      });
      if (active && this.searchInput) this.searchInput.setAttribute('aria-activedescendant', `prompt-lib-${active.id}`);
    }

    move(delta) {
      if (this.ordered.length === 0) return;
      const next = this.selectedIndex + delta;
      this.selectedIndex = Math.max(0, Math.min(this.ordered.length - 1, next));
      this.paintSelection();
    }

    handleKeyDown(event) {
      if (!this.isOpen) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.move(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.move(-1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        this.selectedIndex = 0;
        this.paintSelection();
      } else if (event.key === 'End') {
        event.preventDefault();
        this.selectedIndex = Math.max(0, this.ordered.length - 1);
        this.paintSelection();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const prompt = this.ordered[this.selectedIndex];
        if (prompt) this.selectPrompt(prompt);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.close({ restoreFocus: true });
      }
    }

    selectPrompt(prompt) {
      if (!prompt) return;
      this.close({ restoreFocus: true });
      this.onInsert(prompt.prompt, prompt);
    }

    contains(element) {
      return Boolean(this.root && this.root.contains(element)) ||
        Boolean(this.trigger && this.trigger.contains(element));
    }

    destroy() {
      this.trigger?.removeEventListener('click', this._onTriggerClick);
      this.searchInput?.removeEventListener('input', this._onSearchInput);
      this.searchInput?.removeEventListener('keydown', this._onSearchKeyDown);
      this.clearButton?.removeEventListener('click', this._onClearClick);
      this.list?.removeEventListener('click', this._onListClick);
      this.list?.removeEventListener('mousemove', this._onListMouseOver);
      if (typeof document !== 'undefined') {
        document.removeEventListener('keydown', this._onDocKeyDown, true);
      }
    }
  }

  global.PromptLibrary = PromptLibrary;
})(typeof window !== 'undefined' ? window : globalThis);
