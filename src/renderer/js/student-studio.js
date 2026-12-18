class StudentStudio {
  constructor(appInstance) {
    this.app = appInstance;
    this.activeDecks = new Map(); // deckId -> deckState
    this.timerInterval = null;
    this.timerSeconds = 25 * 60;
    this.timerTotalSeconds = 25 * 60;
    this.timerMode = 'focus';
    this.timerRunning = false;
    this.sessionsCompleted = 0;

    // Audio Overview synthesis & playback state
    this.activeAudioStop = null;
    this.audioOverviewPlaying = false;
    this.audioCache = new Map(); // scriptText -> dataUrl
  }

  // --- Flashcard Generator & Engine ---
  getFlashcardPrompt(topic, count = 6, focus = 'High-Yield Concepts', attachedDocTitle = '') {
    let groundingClause = '';
    if (attachedDocTitle) {
      groundingClause = `\nGround the cards directly in the attached document: "${attachedDocTitle}".`;
    }

    return `Create ${count} flashcards about "${topic}" (${focus}).${groundingClause}

Respond with one \`\`\`flashcard-json code block and nothing else:

\`\`\`flashcard-json
{
  "title": "${topic}",
  "subject": "${topic}",
  "cards": [
    {
      "id": 1,
      "front": "Focused term, concept, or question",
      "back": "Clear, complete explanation or definition",
      "category": "${focus}"
    }
  ]
}
\`\`\``;
  }

  getStudyGuidePrompt(topic, notes = '', attachedDocTitle = '') {
    let p = `Write a study guide for "${topic}".\n`;
    if (attachedDocTitle) {
      p += `\nGround this guide in the attached document: "${attachedDocTitle}".\n`;
    }
    if (notes && notes.trim()) {
      p += `\nSource notes:\n"""\n${notes.trim()}\n"""\n`;
    }
    return p;
  }

  getTutorPrompt(problem, approach = 'step-by-step', attachedDocTitle = '') {
    let styleInstruction = 'Work through the solution step by step, explaining why each step is taken.';
    if (approach === 'socratic-hint') {
      styleInstruction = 'Give one guiding hint and a question without revealing the final answer yet.';
    } else if (approach === 'conceptual-analogy') {
      styleInstruction = 'Explain the core concept with a concrete everyday analogy first, then connect it to the formal solution.';
    }
    const docGrounding = attachedDocTitle ? `\nGrounded in "${attachedDocTitle}".\n` : '';
    return `Walk me through this problem:${docGrounding}\n"""\n${problem}\n"""\n\nApproach: ${styleInstruction}`;
  }

  cleanAndParseJson(str) {
    if (!str) return null;
    const trimmed = str.trim();
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      try {
        const cleaned = trimmed
          .replace(/,\s*([\]}])/g, '$1')
          .replace(/\/\/.*$/gm, '')
          .replace(/\/\*[\s\S]*?\*\//g, '');
        return JSON.parse(cleaned);
      } catch (_) {
        return null;
      }
    }
  }

  extractFlashcardData(text) {
    if (!text) return null;

    const codeBlockRegex = /```(?:flashcard-json|json)?\s*([\s\S]*?)\s*```/gi;
    let match;
    while ((match = codeBlockRegex.exec(text)) !== null) {
      const candidate = match[1].trim();
      if (candidate.startsWith('{') && (candidate.includes('"cards"') || candidate.includes('cards'))) {
        const parsed = this.cleanAndParseJson(candidate);
        if (parsed && Array.isArray(parsed.cards) && parsed.cards.length > 0) {
          return this.normalizeFlashcardData(parsed);
        }
      }
    }

    const rawJsonMatch = text.match(/(\{\s*"title"[\s\S]*?"cards"\s*:\s*\[[\s\S]*?\]\s*\})/i);
    if (rawJsonMatch) {
      const parsed = this.cleanAndParseJson(rawJsonMatch[1]);
      if (parsed && Array.isArray(parsed.cards) && parsed.cards.length > 0) {
        return this.normalizeFlashcardData(parsed);
      }
    }

    const markdownCards = this.parseMarkdownFlashcards(text);
    if (markdownCards && markdownCards.cards.length >= 2) {
      return this.normalizeFlashcardData(markdownCards);
    }

    return null;
  }

  parseMarkdownFlashcards(text) {
    if (!text) return null;
    const cards = [];

    const p1 = /(?:^|\n)\s*(?:\d+[\.\)]\s*)?(?:Front|Q|Question)\s*[:\-]\s*([^\n]+)\s*\n\s*(?:Back|A|Answer|Definition)\s*[:\-]\s*([^\n]+)/gi;
    let m1;
    while ((m1 = p1.exec(text)) !== null) {
      cards.push({
        id: cards.length + 1,
        front: m1[1].replace(/[*_~`#]/g, '').trim(),
        back: m1[2].replace(/[*_~`#]/g, '').trim(),
        category: 'Core'
      });
    }
    if (cards.length >= 2) {
      return { title: 'Flashcards', subject: 'Study', cards };
    }

    const p2 = /(?:^|\n)\s*(?:\d+[\.\)]\s*)?(?:Term|Concept)\s*[:\-]\s*([^\n]+)\s*\n\s*(?:Definition|Meaning|Explanation)\s*[:\-]\s*([^\n]+)/gi;
    let m2;
    while ((m2 = p2.exec(text)) !== null) {
      cards.push({
        id: cards.length + 1,
        front: m2[1].replace(/[*_~`#]/g, '').trim(),
        back: m2[2].replace(/[*_~`#]/g, '').trim(),
        category: 'Term'
      });
    }
    if (cards.length >= 2) {
      return { title: 'Flashcards', subject: 'Definitions', cards };
    }

    return null;
  }

  normalizeFlashcardData(data) {
    const cards = (data.cards || []).map((c, idx) => ({
      id: c.id || (idx + 1),
      front: String(c.front || c.question || c.term || `Card ${idx + 1}`).trim(),
      back: String(c.back || c.answer || c.definition || '').trim(),
      category: String(c.category || data.subject || 'Card').trim()
    })).filter(c => c.front && c.back);

    return {
      title: String(data.title || 'Flashcards').replace(/\s+Flashcards$/i, '').trim() || 'Flashcards',
      subject: data.subject || data.title || 'Flashcards',
      cards
    };
  }

  createFlashcardWidget(deckData, widgetId) {
    const deckId = widgetId || ('deck_' + Math.random().toString(36).substring(2, 9));
    const allCards = deckData.cards || [];
    if (!allCards.length) return null;

    this.activeDecks.set(deckId, {
      title: deckData.title || 'Flashcards',
      subject: deckData.subject || deckData.title || 'Flashcards',
      allCards: [...allCards],
      cards: [...allCards],
      filterReviewOnly: false,
      currentIndex: 0,
      flipped: false,
      mastered: new Set(),
      needsReview: new Set()
    });

    // Restore where this deck left off — closing the app mid-study is not a
    // restart. Keyed per chat and deck so two decks in one chat never collide.
    const store = this.app && this.app.stateStore ? this.app.stateStore : null;
    const chatId = this.app ? this.app.activeConversationId : null;
    if (store && chatId) {
      const saved = store.loadDeckState(`${chatId}::${deckId}`);
      const matchesDeck = saved && (typeof store.deckMatches === 'function'
        ? store.deckMatches(saved, { cards: allCards })
        : !saved.cardsKey || saved.cardsKey === (typeof store.deckFingerprint === 'function' ? store.deckFingerprint({ cards: allCards }) : ''));
      if (matchesDeck && Number.isInteger(saved.currentIndex) && saved.currentIndex >= 0 && saved.currentIndex < allCards.length) {
        const deck = this.activeDecks.get(deckId);
        deck.currentIndex = saved.currentIndex;
        deck.flipped = Boolean(saved.flipped);
        if (Array.isArray(saved.mastered)) deck.mastered = new Set(saved.mastered);
        if (Array.isArray(saved.needsReview)) deck.needsReview = new Set(saved.needsReview);
      }
    }

    const wrap = document.createElement('div');
    wrap.className = 'flashcard-deck-widget';
    wrap.id = deckId;

    wrap.innerHTML = `
      <div class="deck-header">
        <div class="deck-title-row">
          <span class="deck-title-text">${this.escape(deckData.title || 'Flashcards')}</span>
          <span class="deck-counter" id="${deckId}-counter">1 / ${allCards.length}</span>
        </div>
        <div class="deck-header-actions">
          <button class="deck-tool-btn" id="${deckId}-btn-filter" title="Study only cards marked for review" style="display:none;">
            <span>Review only</span>
          </button>
          <button class="deck-icon-btn" id="${deckId}-btn-shuffle" title="Shuffle cards" aria-label="Shuffle cards">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="16 3 21 3 21 8"></polyline>
              <line x1="4" y1="20" x2="21" y2="3"></line>
              <polyline points="21 16 21 21 16 21"></polyline>
              <line x1="15" y1="15" x2="21" y2="21"></line>
              <line x1="4" y1="4" x2="9" y2="9"></line>
            </svg>
          </button>
          <button class="deck-tool-btn deck-quiz-btn" id="${deckId}-btn-quiz" title="Turn this deck into a quiz">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
            <span>Quiz</span>
          </button>
          <button class="deck-icon-btn" id="${deckId}-btn-anki" title="Export for Anki (.txt)" aria-label="Export for Anki">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
          </button>
        </div>
      </div>

      <div class="deck-progress-bar">
        <div class="deck-progress-fill" id="${deckId}-progress" style="width: ${(1 / allCards.length) * 100}%;"></div>
      </div>

      <div class="card-scene" id="${deckId}-scene" tabindex="0" title="Click or press Space to flip">
        <div class="card-flipper" id="${deckId}-flipper">
          <div class="card-face card-front">
            <div class="card-face-header">
              <span class="card-category-tag" id="${deckId}-cat-front">${this.escape(allCards[0].category || 'Term')}</span>
              <span class="card-flip-hint">Space</span>
            </div>
            <div class="card-body-text" id="${deckId}-text-front">${this.escape(allCards[0].front)}</div>
          </div>
          <div class="card-face card-back">
            <div class="card-face-header">
              <span class="card-category-tag" id="${deckId}-cat-back">Answer</span>
              <span class="card-flip-hint">1–4</span>
            </div>
            <div class="card-body-text" id="${deckId}-text-back">${this.escape(allCards[0].back)}</div>
          </div>
        </div>
      </div>

      <div class="deck-controls">
        <div class="deck-nav-buttons">
          <button class="deck-ctrl-btn" id="${deckId}-btn-prev" title="Previous card (←)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
          </button>
          <button class="deck-flip-trigger-btn" id="${deckId}-btn-flip">
            <span>Show answer</span>
          </button>
          <button class="deck-ctrl-btn" id="${deckId}-btn-next" title="Next card (→)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>
        </div>

        <div class="deck-rating-buttons">
          <button class="rate-btn rate-again" id="${deckId}-rate-again" title="Need to review again (1)">
            <span>Review</span>
          </button>
          <button class="rate-btn rate-easy" id="${deckId}-rate-easy" title="Got it (2)">
            <span>Got it</span>
          </button>
        </div>
      </div>

      <div class="deck-mastery-stats" id="${deckId}-stats">
        <span><b id="${deckId}-stat-mastered">0</b> known</span>
        <span class="deck-stat-dot">·</span>
        <span><b id="${deckId}-stat-review">0</b> to review</span>
      </div>
    `;

    this.bindDeckEvents(deckId, wrap);

    return wrap;
  }

  bindDeckEvents(deckId, root = null) {
    const state = this.activeDecks.get(deckId);
    if (!state) return;

    const byId = (suffix) => (root
      ? root.querySelector(`[id="${deckId}-${suffix}"]`)
      : document.getElementById(`${deckId}-${suffix}`));

    const scene = byId('scene');
    const flipper = byId('flipper');
    const btnFlip = byId('btn-flip');
    const widget = root || scene?.closest('.flashcard-deck-widget');
    const btnPrev = byId('btn-prev');
    const btnNext = byId('btn-next');
    const btnShuffle = byId('btn-shuffle');
    const btnFilter = byId('btn-filter');
    const btnQuiz = byId('btn-quiz');
    const btnAnki = byId('btn-anki');
    const rateAgain = byId('rate-again');
    const rateEasy = byId('rate-easy');

    const persistDeck = () => {
      const store = this.app && this.app.stateStore ? this.app.stateStore : null;
      const chatId = this.app ? this.app.activeConversationId : null;
      if (!store || !chatId) return;
      store.saveDeckState(`${chatId}::${deckId}`, {
        cardsKey: typeof store.deckFingerprint === 'function' ? store.deckFingerprint({ cards: state.allCards }) : '',
        currentIndex: state.currentIndex,
        flipped: state.flipped,
        mastered: [...state.mastered],
        needsReview: [...state.needsReview]
      });
    };

    const flipCard = () => {
      state.flipped = !state.flipped;
      if (flipper) {
        flipper.style.transform = state.flipped ? 'rotateY(180deg)' : 'rotateY(0deg)';
      }
      widget?.classList.toggle('is-flipped', state.flipped);
      const flipLabel = btnFlip?.querySelector('span');
      if (flipLabel) flipLabel.textContent = state.flipped ? 'Show question' : 'Show answer';
      persistDeck();
    };

    const updateCardView = () => {
      state.flipped = false;
      if (flipper) flipper.style.transform = 'rotateY(0deg)';
      widget?.classList.remove('is-flipped');
      const flipLabel = btnFlip?.querySelector('span');
      if (flipLabel) flipLabel.textContent = 'Show answer';

      if (state.currentIndex >= state.cards.length) {
        state.currentIndex = 0;
      }
      const card = state.cards[state.currentIndex] || state.allCards[0];
      const textFront = byId('text-front');
      const textBack = byId('text-back');
      const catFront = byId('cat-front');
      const counter = byId('counter');
      const progress = byId('progress');

      if (textFront) textFront.textContent = card.front;
      if (textBack) textBack.textContent = card.back;
      if (catFront) catFront.textContent = card.category || 'Term';
      if (counter) counter.textContent = `${state.currentIndex + 1} / ${state.cards.length}`;
      if (progress) progress.style.width = `${((state.currentIndex + 1) / state.cards.length) * 100}%`;

      const statMastered = byId('stat-mastered');
      const statReview = byId('stat-review');
      if (statMastered) statMastered.textContent = state.mastered.size;
      if (statReview) statReview.textContent = state.needsReview.size;

      if (btnFilter) {
        const hasReview = state.needsReview.size > 0;
        btnFilter.style.display = (hasReview || state.filterReviewOnly) ? 'inline-flex' : 'none';
        btnFilter.classList.toggle('active', state.filterReviewOnly);
        const span = btnFilter.querySelector('span');
        if (span) {
          span.textContent = state.filterReviewOnly ? `All cards (${state.allCards.length})` : `Review (${state.needsReview.size})`;
        }
      }

      persistDeck();
    };

    const nextCard = () => {
      state.currentIndex = state.currentIndex < state.cards.length - 1 ? state.currentIndex + 1 : 0;
      updateCardView();
    };

    const prevCard = () => {
      state.currentIndex = state.currentIndex > 0 ? state.currentIndex - 1 : state.cards.length - 1;
      updateCardView();
    };

    const rateCurrentCard = (known) => {
      const card = state.cards[state.currentIndex];
      if (!card) return;
      if (known) {
        state.mastered.add(card.id);
        state.needsReview.delete(card.id);
      } else {
        state.needsReview.add(card.id);
        state.mastered.delete(card.id);
      }
      if (state.filterReviewOnly && state.needsReview.size > 0) {
        state.cards = state.allCards.filter(c => state.needsReview.has(c.id));
        if (state.currentIndex >= state.cards.length) state.currentIndex = 0;
        updateCardView();
      } else if (state.filterReviewOnly && state.needsReview.size === 0) {
        state.filterReviewOnly = false;
        state.cards = [...state.allCards];
        state.currentIndex = 0;
        updateCardView();
      } else {
        nextCard();
      }
    };

    scene?.addEventListener('click', flipCard);
    btnFlip?.addEventListener('click', flipCard);
    btnNext?.addEventListener('click', nextCard);
    btnPrev?.addEventListener('click', prevCard);

    scene?.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        flipCard();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevCard();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextCard();
      } else if (e.key === '1') {
        e.preventDefault();
        rateCurrentCard(false);
      } else if (e.key === '2' || e.key === '3' || e.key === '4') {
        e.preventDefault();
        rateCurrentCard(true);
      }
    });

    btnShuffle?.addEventListener('click', () => {
      for (let i = state.cards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [state.cards[i], state.cards[j]] = [state.cards[j], state.cards[i]];
      }
      state.currentIndex = 0;
      updateCardView();
    });

    btnFilter?.addEventListener('click', () => {
      if (!state.filterReviewOnly && state.needsReview.size > 0) {
        state.filterReviewOnly = true;
        state.cards = state.allCards.filter(c => state.needsReview.has(c.id));
      } else {
        state.filterReviewOnly = false;
        state.cards = [...state.allCards];
      }
      state.currentIndex = 0;
      updateCardView();
    });

    btnQuiz?.addEventListener('click', () => {
      if (!this.app || this.app.isGenerating) return;
      const topic = state.title || state.subject || 'these flashcards';
      this.app.openQuizSetup(topic);
    });

    rateAgain?.addEventListener('click', () => rateCurrentCard(false));
    rateEasy?.addEventListener('click', () => rateCurrentCard(true));

    btnAnki?.addEventListener('click', () => {
      this.exportDeckToAnki(deckId);
    });

    // Paint once so a restored deck opens on the card it was left on.
    updateCardView();
  }

  exportDeckToAnki(deckId) {
    const deck = this.activeDecks.get(deckId);
    if (!deck) return;

    let tsv = `#separator:tab\n#html:true\n#tags column:3\n`;
    deck.allCards.forEach(card => {
      const front = card.front.replace(/\t/g, ' ').replace(/\n/g, '<br>');
      const back = card.back.replace(/\t/g, ' ').replace(/\n/g, '<br>');
      tsv += `${front}\t${back}\t${card.category || ''}\n`;
    });

    const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(deck.title || 'flashcards').replace(/[^a-z0-9]/gi, '_').toLowerCase()}_anki.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // --- Audio Overview widget (native macOS speech -> HTML5 <audio> player) ---
  formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  estimateDurationSec(scriptText) {
    const words = String(scriptText || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(15, Math.round((words / 155) * 60));
  }

  createAudioOverviewWidget(title, summaryScript, widgetId) {
    const audioId = widgetId || ('audio_' + Math.random().toString(36).substring(2, 9));
    const container = document.createElement('div');
    container.className = 'audio-overview-widget';
    container.id = audioId;

    const cleanTitle = (title && title !== 'Audio Overview') ? title : 'Audio Overview';
    const estSec = this.estimateDurationSec(summaryScript);

    container.innerHTML = `
      <div class="audio-overview-card">
        <div class="audio-card-header">
          <div class="audio-icon-pulse" id="${audioId}-pulse">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
              <line x1="12" y1="19" x2="12" y2="22"></line>
            </svg>
          </div>
          <div class="audio-title-meta">
            <span class="audio-badge">Audio Overview</span>
            <h4 class="audio-main-title">${this.escape(cleanTitle)}</h4>
          </div>
          <div class="audio-header-actions">
            <button class="audio-quiz-btn" id="${audioId}-quiz" title="Quiz me on this overview">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
              </svg>
              <span>Quiz</span>
            </button>
            <button class="audio-download-btn" id="${audioId}-download" title="Save audio (.m4a)">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
              <span>Save</span>
            </button>
          </div>
        </div>

        <!-- Wave scrubber adapted from BeUI "Wave Slider" (MIT, Copyright (c) 2026 Saurabh Chauhan; design contributed by Avinit). -->
        <div class="audio-scrubber-row">
          <span class="audio-time-label" id="${audioId}-current">0:00</span>
          <div class="audio-wave-slider">
            <div class="audio-wave-bars" id="${audioId}-wave" aria-hidden="true">${Array.from({ length: 32 }, () => '<span class="audio-wave-bar"></span>').join('')}</div>
            <span class="audio-wave-playhead" id="${audioId}-playhead" aria-hidden="true"></span>
            <input type="range" class="audio-scrubber audio-wave-input" id="${audioId}-scrubber" min="0" max="1000" value="0" aria-label="Seek audio" />
          </div>
          <span class="audio-time-label" id="${audioId}-duration">~${this.formatTime(estSec)}</span>
        </div>

        <div class="audio-player-controls">
          <button class="audio-play-btn" id="${audioId}-play" title="Play or pause">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" id="${audioId}-play-icon">
              <polygon points="6 4 20 12 6 20 6 4"></polygon>
            </svg>
            <span id="${audioId}-play-label">Play</span>
          </button>

          <button class="audio-skip-btn" id="${audioId}-back" title="Back 10 seconds">−10s</button>
          <button class="audio-skip-btn" id="${audioId}-fwd" title="Forward 10 seconds">+10s</button>

          <div class="audio-rate-picker">
            <button class="audio-speed-btn active" data-speed="1.0">1×</button>
            <button class="audio-speed-btn" data-speed="1.25">1.25×</button>
            <button class="audio-speed-btn" data-speed="1.5">1.5×</button>
          </div>
        </div>

        <details class="audio-transcript-details">
          <summary>Transcript</summary>
          <div class="audio-transcript-text">${this.escape(summaryScript)}</div>
        </details>
      </div>
    `;

    this.bindAudioWidgetEvents(audioId, summaryScript, cleanTitle, container);

    return container;
  }

  stopAudioOverview() {
    if (this.activeAudioStop) {
      try { this.activeAudioStop(); } catch (_) { /* already stopped */ }
      this.activeAudioStop = null;
    }
    this.audioOverviewPlaying = false;
  }

  async synthesizeAudioDataUrl(scriptText) {
    const key = String(scriptText || '').trim();
    if (!key) return null;
    if (this.audioCache.has(key)) {
      return this.audioCache.get(key);
    }
    if (window.grauqueApi?.synthesizeSpeech) {
      const res = await window.grauqueApi.synthesizeSpeech({ text: key });
      if (res && res.success && res.dataUrl) {
        if (this.audioCache.size > 16) {
          const oldest = this.audioCache.keys().next().value;
          this.audioCache.delete(oldest);
        }
        this.audioCache.set(key, res.dataUrl);
        return res.dataUrl;
      }
    }
    return null;
  }

  bindAudioWidgetEvents(audioId, scriptText, titleText = 'audio-overview', root = null) {
    const byId = (suffix) => (root
      ? root.querySelector(`[id="${audioId}-${suffix}"]`)
      : document.getElementById(`${audioId}-${suffix}`));
    const playBtn = byId('play');
    const playIcon = byId('play-icon');
    const playLabel = byId('play-label');
    const backBtn = byId('back');
    const fwdBtn = byId('fwd');
    const downloadBtn = byId('download');
    const quizBtn = byId('quiz');
    const scrubber = byId('scrubber');
    const waveBars = Array.from((root || document).querySelectorAll(`#${audioId} .audio-wave-bar`));
    const playhead = byId('playhead');
    const currentEl = byId('current');
    const durationEl = byId('duration');
    const pulseEl = byId('pulse');
    const speedButtons = (root || document).querySelectorAll(`#${audioId} .audio-speed-btn`);

    let audio = null;
    let currentRate = 1.0;
    let loading = false;
    let scrubbing = false;

    // BeUI Wave Slider adaptation: equalizer bars crest around the handle,
    // bars up to the value stay filled, and the native range input keeps
    // pointer, touch, keyboard, and screen-reader behavior.
    const reduceMotion = Boolean(
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    const WAVE_SPREAD = 2.6;
    const paintWave = () => {
      const percent = Math.max(0, Math.min(100, Number(scrubber?.value || 0) / 10));
      const head = (percent / 100) * Math.max(0, waveBars.length - 1);
      waveBars.forEach((bar, index) => {
        const distance = Math.abs(index - head);
        const crest = Math.exp(-(distance * distance) / (2 * WAVE_SPREAD * WAVE_SPREAD));
        const contour = 0.28 + 0.16 * Math.sin(index * 0.9) ** 2 + 0.1 * Math.sin(index * 1.73 + 0.7) ** 2;
        const scale = reduceMotion ? 0.4 : Math.min(0.95, contour + crest * 0.42);
        bar.style.transform = `scaleY(${scale.toFixed(3)})`;
        bar.classList.toggle('filled', index <= Math.round(head));
      });
      if (playhead) playhead.style.left = `${percent}%`;
      if (scrubber && currentEl) {
        scrubber.setAttribute('aria-valuetext', currentEl.textContent || '0:00');
      }
    };

    const paint = () => {
      const playing = Boolean(audio && !audio.paused && !audio.ended);
      pulseEl?.classList.toggle('playing', playing);
      if (playIcon) {
        playIcon.innerHTML = playing
          ? '<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>'
          : '<polygon points="6 4 20 12 6 20 6 4"></polygon>';
      }
      if (playLabel) {
        if (loading) playLabel.textContent = 'Preparing…';
        else if (playing) playLabel.textContent = 'Pause';
        else if (audio && audio.currentTime > 0 && !audio.ended) playLabel.textContent = 'Resume';
        else playLabel.textContent = 'Play';
      }
    };

    const stop = () => {
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      this.audioOverviewPlaying = false;
      if (this.activeAudioStop === stop) this.activeAudioStop = null;
      paint();
    };

    const ensureAudio = async () => {
      if (audio) return audio;
      loading = true;
      paint();
      try {
        const dataUrl = await this.synthesizeAudioDataUrl(scriptText);
        if (!dataUrl) throw new Error('Audio synthesis unavailable.');
        audio = new Audio(dataUrl);
        audio.playbackRate = currentRate;

        audio.addEventListener('loadedmetadata', () => {
          if (durationEl && Number.isFinite(audio.duration)) {
            durationEl.textContent = this.formatTime(audio.duration);
          }
        });

        audio.addEventListener('timeupdate', () => {
          if (!audio) return;
          if (currentEl) currentEl.textContent = this.formatTime(audio.currentTime);
          if (durationEl && Number.isFinite(audio.duration) && audio.duration > 0) {
            durationEl.textContent = this.formatTime(audio.duration);
            if (scrubber && !scrubbing) {
              scrubber.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
            }
            if (!scrubbing) paintWave();
          }
        });

        audio.addEventListener('play', () => {
          this.audioOverviewPlaying = true;
          paint();
        });

        audio.addEventListener('pause', () => {
          this.audioOverviewPlaying = false;
          paint();
        });

        audio.addEventListener('ended', () => {
          this.audioOverviewPlaying = false;
          if (scrubber) scrubber.value = '0';
          if (currentEl) currentEl.textContent = '0:00';
          audio.currentTime = 0;
          if (this.activeAudioStop === stop) this.activeAudioStop = null;
          paintWave();
          paint();
        });

        return audio;
      } finally {
        loading = false;
        paint();
      }
    };

    playBtn?.addEventListener('click', async () => {
      if (loading) return;
      try {
        if (this.activeAudioStop && this.activeAudioStop !== stop) {
          this.activeAudioStop();
        }
        const player = await ensureAudio();
        if (!player) return;
        this.activeAudioStop = stop;
        if (player.paused || player.ended) {
          player.playbackRate = currentRate;
          await player.play();
        } else {
          player.pause();
        }
      } catch (err) {
        this.app?.showToast?.('Could not play audio overview.');
      }
    });

    backBtn?.addEventListener('click', async () => {
      const player = audio || await ensureAudio();
      if (!player) return;
      player.currentTime = Math.max(0, (player.currentTime || 0) - 10);
    });

    fwdBtn?.addEventListener('click', async () => {
      const player = audio || await ensureAudio();
      if (!player || !Number.isFinite(player.duration)) return;
      player.currentTime = Math.min(player.duration, (player.currentTime || 0) + 10);
    });

    scrubber?.addEventListener('input', () => {
      scrubbing = true;
      if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        const target = (Number(scrubber.value) / 1000) * audio.duration;
        if (currentEl) currentEl.textContent = this.formatTime(target);
      }
      paintWave();
    });

    scrubber?.addEventListener('change', async () => {
      const player = audio || await ensureAudio();
      if (player && Number.isFinite(player.duration) && player.duration > 0) {
        player.currentTime = (Number(scrubber.value) / 1000) * player.duration;
      }
      scrubbing = false;
      paintWave();
    });

    speedButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        speedButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentRate = parseFloat(btn.getAttribute('data-speed')) || 1.0;
        if (audio) audio.playbackRate = currentRate;
      });
    });

    quizBtn?.addEventListener('click', () => {
      if (!this.app || this.app.isGenerating) return;
      const topic = (titleText && titleText !== 'Audio Overview') ? titleText : '';
      this.app.openQuizSetup(topic);
    });

    downloadBtn?.addEventListener('click', async () => {
      if (loading) return;
      const span = downloadBtn.querySelector('span');
      if (span) span.textContent = 'Saving…';
      try {
        const dataUrl = await this.synthesizeAudioDataUrl(scriptText);
        if (!dataUrl) throw new Error('Could not build audio file.');
        const a = document.createElement('a');
        a.href = dataUrl;
        const safeName = String(titleText || 'audio-overview')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'audio-overview';
        a.download = `${safeName}.m4a`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (span) span.textContent = 'Saved';
        setTimeout(() => { if (span) span.textContent = 'Save'; }, 1800);
      } catch (_) {
        if (span) span.textContent = 'Save';
        this.app?.showToast?.('Could not save audio file.');
      }
    });

    paintWave();
    paint();
  }

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

window.StudentStudio = StudentStudio;
