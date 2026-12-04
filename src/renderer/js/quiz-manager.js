class QuizManager {
  constructor(app) {
    this.app = app;
  }

  getQuizPrompt(topic, count = 5, difficulty = 'Intermediate', attachedDocTitle = '') {
    let groundingClause = '';
    if (attachedDocTitle) {
      groundingClause = `Base every question on the attached document "${attachedDocTitle}". Only mention page numbers when they are present in the source text.\n`;
    }

    return `Create exactly ${count} ${difficulty.toLowerCase()} multiple-choice questions about "${topic}".
${groundingClause}
Return only one \`\`\`quiz-json code block. Do not add an introduction, conclusion, or text outside the block. Make every question self-contained, provide exactly four distinct options, use a zero-based answerIndex, include a concise explanation, and include a brief one-sentence hint that nudges without giving away the answer.

\`\`\`quiz-json
{
  "title": "${topic}",
  "difficulty": "${difficulty}",
  "questions": [
    {
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answerIndex": 0,
      "hint": "A subtle nudge toward the underlying concept.",
      "explanation": "Why the correct answer is right."
    }
  ]
}
\`\`\`
`;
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

  extractQuizData(text) {
    if (!text) return null;

    const codeBlockRegex = /```(?:quiz-json|json)?\s*([\s\S]*?)\s*```/gi;
    let match;
    while ((match = codeBlockRegex.exec(text)) !== null) {
      const candidate = match[1].trim();
      if (candidate.startsWith('{') && (candidate.includes('"questions"') || candidate.includes('questions'))) {
        const parsed = this.cleanAndParseJson(candidate);
        if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          const normalized = this.normalizeQuizData(parsed);
          if (normalized.questions.length > 0) return normalized;
        }
      }
    }

    const rawJsonMatch = text.match(/(\{\s*"title"[\s\S]*?"questions"\s*:\s*\[[\s\S]*?\]\s*\})/i);
    if (rawJsonMatch) {
      const parsed = this.cleanAndParseJson(rawJsonMatch[1]);
      if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        const normalized = this.normalizeQuizData(parsed);
        if (normalized.questions.length > 0) return normalized;
      }
    }

    const markdownQuiz = this.parseMarkdownQuiz(text);
    if (markdownQuiz && markdownQuiz.questions.length >= 1) {
      return this.normalizeQuizData(markdownQuiz);
    }

    return null;
  }

  parseMarkdownQuiz(text) {
    if (!text) return null;

    const hasOptions = /[A-Da-d][\)\.]\s+[^\n]+/.test(text);
    const hasAnswer = /(?:Answer|Correct Answer|Correct|Key)\s*[:\-]/i.test(text);
    if (!hasOptions && !hasAnswer) return null;

    const questions = [];
    const blocks = text.split(/\n(?=(?:(?:\*\*|\b)?(?:Q\d+|\d+)[\.\)]|\#\#\s*Question\s*\d+))/i);

    for (const block of blocks) {
      const trimmed = block.trim();
      if (!trimmed) continue;

      const qMatch = trimmed.match(/^(?:(?:\*\*|\b)?(?:Q\d+|\d+)[\.\)]|\#\#\s*Question\s*\d+[:\.]?)\s*([^\n]+)/i);
      if (!qMatch) continue;
      const questionText = qMatch[1].replace(/[*_~`#]/g, '').trim();

      const optRegex = /(?:^|\n)\s*[-*]?\s*[\(\[]?([A-Da-d])[\)\.\:]\s*([^\n]+)/g;
      const options = [];
      const letters = [];
      let optMatch;
      while ((optMatch = optRegex.exec(trimmed)) !== null) {
        letters.push(optMatch[1].toUpperCase());
        options.push(optMatch[2].replace(/[*_~`]/g, '').trim());
      }

      if (options.length < 2) continue;

      const ansMatch = trimmed.match(/(?:Answer|Correct Answer|Correct|Key)\s*[:\-]?\s*[\*\*_]*\s*[\(\[]?([A-Da-d])[\)\]]?/i);
      let answerIndex = -1;
      if (ansMatch) {
        const letter = ansMatch[1].toUpperCase();
        const foundIdx = letters.indexOf(letter);
        if (foundIdx !== -1) {
          answerIndex = foundIdx;
        } else {
          const charCode = letter.charCodeAt(0) - 65;
          if (charCode >= 0 && charCode < options.length) answerIndex = charCode;
        }
      }
      if (answerIndex < 0) continue;

      const expMatch = trimmed.match(/(?:Explanation|Rationale|Note|Why)\s*[:\-]?\s*[\*\*_]*\s*([^\n]+(?:\n(?!\n|\d+\.)[^\n]+)*)/i);
      const explanation = expMatch ? expMatch[1].replace(/[*_~`]/g, '').trim() : '';

      questions.push({
        question: questionText,
        options,
        answerIndex,
        explanation
      });
    }

    if (questions.length >= 1) {
      return {
        title: 'Quiz',
        difficulty: 'Intermediate',
        questions
      };
    }

    return null;
  }

  normalizeQuizData(data) {
    const questions = (Array.isArray(data.questions) ? data.questions : [])
      .map((q, idx) => {
        const optionSource = q.options ?? q.choices ?? q.answers;
        const rawOptions = Array.isArray(optionSource)
          ? optionSource
          : (optionSource && typeof optionSource === 'object'
            ? Object.keys(optionSource).sort().map(key => optionSource[key])
            : []);
        const options = rawOptions
          .map(option => String(option ?? '').replace(/^[A-F][\).:]\s+/i, '').trim())
          .filter(Boolean);
        const answer = q.answer ?? q.correctAnswer ?? q.correct_answer;
        let ansIdx = Number.parseInt(q.answerIndex, 10);

        if (!Number.isInteger(ansIdx) || ansIdx < 0 || ansIdx >= options.length) {
          if (typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer < options.length) {
            ansIdx = answer;
          } else if (typeof answer === 'string') {
            const letter = answer.trim().match(/^([A-F])(?:[\).:]|\s|$)/i)?.[1]?.toUpperCase();
            const letterIndex = letter ? letter.charCodeAt(0) - 65 : -1;
            const textIndex = options.findIndex(option => option.toLowerCase() === answer.trim().toLowerCase());
            ansIdx = letterIndex >= 0 && letterIndex < options.length ? letterIndex : textIndex;
          }
        }

        return {
          id: idx + 1,
          question: String(q.question || q.prompt || '').trim(),
          options,
          answerIndex: ansIdx,
          hint: String(q.hint || '').trim(),
          explanation: String(q.explanation || q.rationale || '').trim()
        };
      })
      .filter(q => q.question && q.options.length >= 2 &&
        Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < q.options.length);

    return {
      title: String(data.title || 'Quiz').replace(/\s+Quiz$/i, '').trim() || 'Quiz',
      difficulty: data.difficulty || 'Intermediate',
      questions
    };
  }

  playAudioChime(type = 'correct') {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (type === 'correct') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.14);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.008, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.28);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(246.94, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(196.00, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(0.11, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.008, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      }
    } catch (_) {
      // Audio not permitted or available
    }
  }

  renderInteractiveQuiz(quizData, containerId, opts = {}) {
    const container = document.createElement('div');
    container.className = 'interactive-quiz-container';
    container.id = containerId || `quiz-${Date.now()}`;
    container.tabIndex = 0;

    const totalQuestions = quizData.questions.length;
    const store = this.app && this.app.stateStore ? this.app.stateStore : null;
    const chatId = opts.chatId || null;
    const resume = Boolean(opts.resume);

    // A finished quiz reopens fresh — "retake" clears its saved progress.
    // Resume only if the fingerprint matches: a second quiz in this chat (or
    // a retry-missed subset) starts clean instead of inheriting answers.
    let saved = null;
    if (store && chatId && resume) {
      const loaded = store.loadQuizState(chatId);
      if (loaded && store.quizMatches && store.quizMatches(loaded, quizData)) {
        saved = loaded;
      }
    } else if (store && chatId) {
      store.clearQuizState(chatId);
    }

    const answers = new Array(totalQuestions).fill(null); // index -> selected optionIndex
    if (saved) {
      saved.answers.slice(0, totalQuestions).forEach((value, i) => {
        if (Number.isInteger(value) && value >= 0) answers[i] = value;
      });
    }
    const hintsShown = new Set();
    let activeIndex = saved && Number.isInteger(saved.questionIndex)
      ? Math.min(Math.max(saved.questionIndex, 0), Math.max(totalQuestions - 1, 0))
      : 0;
    let viewAll = false;

    const persistQuiz = (finished) => {
      if (!store || !chatId) return;
      let score = 0;
      answers.forEach((picked, idx) => {
        if (picked !== null && picked === quizData.questions[idx].answerIndex) score++;
      });
      store.saveQuizState(chatId, {
        title: quizData.title || '',
        questionCount: totalQuestions,
        questionIndex: activeIndex,
        score,
        answers: [...answers],
        finished
      });
    };

    const optionLetters = ['A', 'B', 'C', 'D', 'E', 'F'];

    const computeStats = () => {
      let answeredCount = 0;
      let score = 0;
      const missed = [];
      quizData.questions.forEach((q, idx) => {
        const picked = answers[idx];
        if (picked !== null) {
          answeredCount++;
          if (picked === q.answerIndex) {
            score++;
          } else {
            missed.push({
              index: idx,
              question: q.question,
              options: q.options,
              answerIndex: q.answerIndex,
              hint: q.hint,
              correctAnswer: q.options[q.answerIndex] || '',
              explanation: q.explanation
            });
          }
        }
      });
      return { answeredCount, score, missed };
    };

    const renderQuestionCard = (q, qIndex) => {
      const picked = answers[qIndex];
      const isAnswered = picked !== null;
      const hintVisible = hintsShown.has(qIndex);

      const qCard = document.createElement('div');
      qCard.className = 'quiz-q-card';

      const headerRow = document.createElement('div');
      headerRow.className = 'quiz-q-meta';
      headerRow.innerHTML = `
        <span class="q-step-label">Question ${qIndex + 1} of ${totalQuestions}</span>
        ${(!isAnswered && q.hint) ? `<button type="button" class="quiz-hint-btn">${hintVisible ? 'Hide hint' : 'Hint'}</button>` : ''}
      `;
      headerRow.querySelector('.quiz-hint-btn')?.addEventListener('click', () => {
        if (hintsShown.has(qIndex)) hintsShown.delete(qIndex);
        else hintsShown.add(qIndex);
        paint();
      });
      qCard.appendChild(headerRow);

      const qTitle = document.createElement('div');
      qTitle.className = 'quiz-q-title';
      qTitle.innerHTML = `<div class="q-text-content">${this.escapeHtml(q.question)}</div>`;
      qCard.appendChild(qTitle);

      if (hintVisible && q.hint && !isAnswered) {
        const hintEl = document.createElement('div');
        hintEl.className = 'quiz-hint-box';
        hintEl.textContent = q.hint;
        qCard.appendChild(hintEl);
      }

      const optionsGrid = document.createElement('div');
      optionsGrid.className = 'quiz-options-grid';

      q.options.forEach((optText, optIndex) => {
        const optBtn = document.createElement('button');
        optBtn.type = 'button';
        optBtn.className = 'quiz-opt-btn';

        let iconHtml = '';
        if (isAnswered) {
          optBtn.disabled = true;
          if (optIndex === picked && picked === q.answerIndex) {
            optBtn.classList.add('correct');
            iconHtml = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
          } else if (optIndex === picked && picked !== q.answerIndex) {
            optBtn.classList.add('incorrect');
            iconHtml = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
          } else if (optIndex === q.answerIndex) {
            optBtn.classList.add('correct-revealed');
            iconHtml = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
          }
        }

        optBtn.innerHTML = `
          <span class="opt-letter">${optionLetters[optIndex] || (optIndex + 1)}</span>
          <span class="opt-text">${this.escapeHtml(optText)}</span>
          <span class="opt-result-icon">${iconHtml}</span>
        `;

        optBtn.addEventListener('click', () => {
          if (answers[qIndex] !== null) return;
          answers[qIndex] = optIndex;
          this.playAudioChime(optIndex === q.answerIndex ? 'correct' : 'incorrect');
          paint();
        });

        optionsGrid.appendChild(optBtn);
      });

      qCard.appendChild(optionsGrid);

      if (isAnswered) {
        const isCorrect = picked === q.answerIndex;
        const explanationBox = document.createElement('div');
        explanationBox.className = `quiz-explanation-box ${isCorrect ? 'is-correct' : 'is-incorrect'}`;
        explanationBox.innerHTML = `
          <div class="exp-header">
            <span class="exp-title">${isCorrect ? 'Correct' : `Answer: ${optionLetters[q.answerIndex] || ''}`}</span>
            <button type="button" class="quiz-ask-btn" title="Ask Grauque to explain this in chat">Ask in chat</button>
          </div>
          ${q.explanation ? `<div class="exp-text">${this.escapeHtml(q.explanation)}</div>` : ''}
        `;
        explanationBox.querySelector('.quiz-ask-btn')?.addEventListener('click', () => {
          if (!this.app || this.app.isGenerating) return;
          const correctText = q.options[q.answerIndex] || '';
          this.app.chatInput.value = `Explain clearly why "${correctText}" is the answer to: "${q.question}"`;
          this.app.handleSend();
        });
        qCard.appendChild(explanationBox);
      }

      if (!viewAll) {
        const navRow = document.createElement('div');
        navRow.className = 'quiz-step-nav';
        navRow.innerHTML = `
          <button type="button" class="quiz-step-btn" id="${container.id}-prev" ${qIndex === 0 ? 'disabled' : ''}>Previous</button>
          <span class="quiz-key-hint">${isAnswered ? 'Enter for next' : 'Press 1–4 to answer'}</span>
          <button type="button" class="quiz-step-btn primary" id="${container.id}-next" ${qIndex >= totalQuestions - 1 ? 'disabled' : ''}>Next</button>
        `;
        navRow.querySelector(`#${container.id}-prev`)?.addEventListener('click', () => {
          if (activeIndex > 0) {
            activeIndex--;
            paint();
          }
        });
        navRow.querySelector(`#${container.id}-next`)?.addEventListener('click', () => {
          if (activeIndex < totalQuestions - 1) {
            activeIndex++;
            paint();
          }
        });
        qCard.appendChild(navRow);
      }

      return qCard;
    };

    const paint = () => {
      const { answeredCount, score, missed } = computeStats();
      persistQuiz(answeredCount === totalQuestions);
      const pct = totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;
      const hadFocus = document.activeElement === container || container.contains(document.activeElement);

      container.replaceChildren();

      // Top bar: difficulty, score, view toggle, pill navigator
      const header = document.createElement('div');
      header.className = 'quiz-header';
      header.innerHTML = `
        <div class="quiz-score-bar">
          <span><b>${answeredCount}</b> of ${totalQuestions}</span>
          <span>Score: <b>${score}</b>${answeredCount > 0 ? ` (${Math.round((score / answeredCount) * 100)}%)` : ''}</span>
          <button type="button" class="quiz-view-toggle">${viewAll ? 'One by one' : 'All questions'}</button>
        </div>
        <div class="quiz-progress-track">
          <div class="quiz-progress-fill" style="width:${Math.round((answeredCount / totalQuestions) * 100)}%;"></div>
        </div>
        <div class="quiz-pills-row"></div>
      `;

      header.querySelector('.quiz-view-toggle')?.addEventListener('click', () => {
        viewAll = !viewAll;
        paint();
      });

      const pillsRow = header.querySelector('.quiz-pills-row');
      quizData.questions.forEach((q, idx) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'quiz-step-pill';
        if (!viewAll && idx === activeIndex) pill.classList.add('active');
        if (answers[idx] !== null) {
          pill.classList.add(answers[idx] === q.answerIndex ? 'correct' : 'incorrect');
        }
        pill.textContent = String(idx + 1);
        pill.addEventListener('click', () => {
          activeIndex = idx;
          if (viewAll) {
            viewAll = false;
          }
          paint();
        });
        pillsRow.appendChild(pill);
      });

      container.appendChild(header);

      const questionsList = document.createElement('div');
      questionsList.className = 'quiz-questions-list';

      if (viewAll) {
        quizData.questions.forEach((q, idx) => {
          questionsList.appendChild(renderQuestionCard(q, idx));
        });
      } else {
        const currentQ = quizData.questions[activeIndex];
        if (currentQ) {
          questionsList.appendChild(renderQuestionCard(currentQ, activeIndex));
        }
      }

      container.appendChild(questionsList);

      // Summary card once all questions are answered
      if (answeredCount === totalQuestions) {
        let grade = 'A';
        let badgeClass = 'grade-a';
        let feedback = 'Strong command of the material.';

        if (pct === 100) {
          grade = 'Perfect';
          badgeClass = 'grade-a';
          feedback = 'Every question right.';
        } else if (pct >= 80) {
          grade = `${pct}%`;
          badgeClass = 'grade-a';
          feedback = 'Solid grasp. Check any missed questions below.';
        } else if (pct >= 65) {
          grade = `${pct}%`;
          badgeClass = 'grade-c';
          feedback = 'Good progress — retry the ones you missed to lock them in.';
        } else {
          grade = `${pct}%`;
          badgeClass = 'grade-needs-review';
          feedback = 'Worth another pass — retry the missed questions or turn them into flashcards.';
        }

        const summaryBox = document.createElement('div');
        summaryBox.className = 'quiz-summary-box';
        summaryBox.innerHTML = `
          <div class="summary-score-large">
            <span class="quiz-grade-badge ${badgeClass}">${grade}</span>
            <span class="quiz-score-num">${score} of ${totalQuestions} correct</span>
          </div>
          <div class="summary-feedback">${this.escapeHtml(feedback)}</div>
          <div class="quiz-summary-actions">
            ${missed.length > 0 ? `<button type="button" class="retake-quiz-btn primary" id="${container.id}-retry-missed">Retry ${missed.length} missed</button>` : ''}
            <button type="button" class="retake-quiz-btn" id="${container.id}-retake">Retake all</button>
            ${missed.length > 0 ? `<button type="button" class="retake-quiz-btn" id="${container.id}-missed-flashcards">Flashcards for missed</button>` : ''}
            <button type="button" class="retake-quiz-btn" id="${container.id}-export">Copy Markdown</button>
          </div>
        `;

        summaryBox.querySelector(`#${container.id}-retake`)?.addEventListener('click', () => {
          const newEl = this.renderInteractiveQuiz(quizData, containerId, { chatId });
          container.replaceWith(newEl);
          const panelTitle = document.querySelector('.quiz-panel-title');
          if (panelTitle) panelTitle.textContent = quizData.title || 'Quiz';
        });

        summaryBox.querySelector(`#${container.id}-retry-missed`)?.addEventListener('click', () => {
          const subset = {
            title: `${quizData.title} (Missed)`,
            difficulty: quizData.difficulty,
            questions: missed.map(m => ({
              question: m.question,
              options: m.options,
              answerIndex: m.answerIndex,
              hint: m.hint,
              explanation: m.explanation
            }))
          };
          const newEl = this.renderInteractiveQuiz(subset, containerId, { chatId });
          container.replaceWith(newEl);
          const panelTitle = document.querySelector('.quiz-panel-title');
          if (panelTitle) panelTitle.textContent = subset.title;
        });

        summaryBox.querySelector(`#${container.id}-missed-flashcards`)?.addEventListener('click', () => {
          if (missed.length === 0 || !this.app || this.app.isGenerating) return;
          const prompt = `Make flashcards for these concepts I missed on the ${quizData.title} quiz:\n` +
            missed.map((m, i) => `${i + 1}. ${m.question} — Answer: ${m.correctAnswer} (${m.explanation})`).join('\n');
          this.app.chatInput.value = prompt;
          this.app.handleSend();
        });

        const exportBtn = summaryBox.querySelector(`#${container.id}-export`);
        exportBtn?.addEventListener('click', () => {
          let md = `# ${quizData.title || 'Quiz'}\n\n`;
          quizData.questions.forEach((q, idx) => {
            md += `### ${idx + 1}. ${q.question}\n`;
            q.options.forEach((opt, oIdx) => {
              const letter = optionLetters[oIdx] || (oIdx + 1);
              const isCorrect = oIdx === q.answerIndex ? ' ✓' : '';
              md += `- **${letter}**: ${opt}${isCorrect}\n`;
            });
            if (q.explanation) md += `\n*${q.explanation}*\n`;
            md += `\n`;
          });
          const write = window.grauqueApi && window.grauqueApi.copyToClipboard
            ? window.grauqueApi.copyToClipboard(md)
            : Promise.reject(new Error('Clipboard bridge unavailable'));
          write.then(() => {
            exportBtn.textContent = 'Copied';
            setTimeout(() => { exportBtn.textContent = 'Copy Markdown'; }, 1800);
          });
        });

        container.appendChild(summaryBox);
      }

      // Replacing the DOM drops focus onto <body>, which silently disables
      // the keyboard path. Keep it on the quiz while the panel is open.
      if (hadFocus) {
        requestAnimationFrame(() => {
          if (container.isConnected) container.focus({ preventScroll: true });
        });
      }
    };

    // Keyboard shortcuts when the quiz container has focus
    container.addEventListener('keydown', (e) => {
      if (viewAll) return;
      if (e.target !== container && e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ')) {
        return;
      }
      const q = quizData.questions[activeIndex];
      if (!q) return;

      const key = e.key.toUpperCase();
      let pickIndex = -1;
      if (['1', '2', '3', '4'].includes(key)) pickIndex = Number(key) - 1;
      else if (['A', 'B', 'C', 'D'].includes(key)) pickIndex = key.charCodeAt(0) - 65;

      if (pickIndex >= 0 && pickIndex < q.options.length && answers[activeIndex] === null) {
        e.preventDefault();
        answers[activeIndex] = pickIndex;
        this.playAudioChime(pickIndex === q.answerIndex ? 'correct' : 'incorrect');
        paint();
      } else if ((e.key === 'ArrowRight' || e.key === 'Enter') && activeIndex < totalQuestions - 1) {
        e.preventDefault();
        activeIndex++;
        paint();
      } else if (e.key === 'ArrowLeft' && activeIndex > 0) {
        e.preventDefault();
        activeIndex--;
        paint();
      }
    });

    paint();
    return container;
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

window.QuizManager = QuizManager;
