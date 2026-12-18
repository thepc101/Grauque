class GrauqueApp {
  constructor() {
    this.stateStore = (typeof window !== 'undefined' && window.StateStore)
      ? new window.StateStore(window.localStorage)
      : null;
    this.conversations = [];
    this.activeConversationId = null;
    this.settings = {};
    this.isGenerating = false;
    this.continueResponseTarget = null;
    this.quizPromptComposed = false;
    this.quizQuestionCount = 10;
    this.currentAttachedImage = null; // base64 data url
    this.searchFilterQuery = '';
    this.activeSpeakingIndex = null;
    this.speechAudio = null;
    this.speechRequestId = 0;
    this.historyMenuEl = null;
    this.inputHistoryIndex = -1;
    this.inputHistoryDraft = null;
    this._historyNavigating = false;
    this.scrollUnread = false;
    this._selectionText = '';

    // Voice dictation state
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.isRecordingVoice = false;
    this.voiceStream = null;

    this.mdRenderer = new MarkdownRenderer();
    this.quizManager = new QuizManager(this);
    this.studentStudio = new StudentStudio(this);
    this.groqClient = new GroqClient(() => this.settings);
    this.groqClient.onUsage = (snapshot) => this.reportUsage(snapshot);

    this.initElements();
    this.bindEvents();
    this.init();
  }

  initElements() {
    // Sidebar
    this.sidebar = document.getElementById('sidebar');
    this.btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    this.btnNavBack = document.getElementById('btn-nav-back');
    this.btnNavFwd = document.getElementById('btn-nav-fwd');
    this.btnFocusSearch = document.getElementById('btn-focus-search');
    this.btnNewChat = document.getElementById('btn-new-chat');
    this.sidebarSearchInput = document.getElementById('sidebar-search-input');
    this.btnClearSearch = document.getElementById('btn-clear-search');
    this.chatHistoryList = document.getElementById('chat-history-list');
    this.projectsList = document.getElementById('sidebar-projects-list');
    this.sidebarTabs = Array.from(document.querySelectorAll('[data-sidebar-tab]'));
    this.sidebarTabsRail = document.getElementById('sidebar-tabs');
    this.sidebarHistoryEl = document.querySelector('.sidebar-history');
    this.btnOpenSettings = document.getElementById('btn-open-settings');
    this.btnExportCurrentChat = document.getElementById('btn-export-current-chat');
    this.btnExportAllChats = document.getElementById('btn-export-all-chats');
    this.btnExportMemories = document.getElementById('btn-export-memories');

    // Composer
    this.inputBoxCard = document.getElementById('input-box-card');
    this.chatInput = document.getElementById('chat-input');
    this.imagePreviewStrip = document.getElementById('image-preview-strip');
    this.imagePreviewImg = document.getElementById('image-preview-img');
    this.btnRemoveImage = document.getElementById('btn-remove-image');
    this.apiKeyHint = document.getElementById('api-key-hint');
    this.btnApiKeyHint = document.getElementById('btn-api-key-hint');

    // Combined attachment input (image or PDF)
    this.btnAttachFile = document.getElementById('btn-attach-file');
    this.unifiedFileInput = document.getElementById('unified-file-input');
    this.haloDropzone = document.getElementById('halo-dropzone');
    this.haloDropzoneGlyphs = document.getElementById('halo-dropzone-glyphs');
    if (this.haloDropzoneGlyphs && window.FileIcons) {
      this.haloDropzoneGlyphs.innerHTML =
        `<span class="halo-dropzone-glyph">${window.FileIcons.svgFor('document.pdf')}</span>` +
        `${window.Iconly.svg('plus', { size: 18, className: 'halo-dropzone-plus' })}` +
        `<span class="halo-dropzone-glyph">${window.FileIcons.svgFor('photo.png')}</span>`;
    }

    // Model
    this.bottomModelSelect = document.getElementById('bottom-model-select');
    this.modelMenuBtn = document.getElementById('model-menu-btn');
    this.modelMenuPop = document.getElementById('model-menu-pop');
    this.modelMenuLabel = document.getElementById('model-menu-label');
    this.messagesContainer = document.getElementById('messages-container');
    this.inputArea = document.querySelector('.input-area');
    this.scrollAnchorBtn = document.getElementById('scroll-anchor-btn');
    this.selectionToolbar = document.getElementById('selection-toolbar');
    this.btnQuoteSelection = document.getElementById('btn-quote-selection');
    this.btnCopySelection = document.getElementById('btn-copy-selection');
    this.glyphGreeting = document.getElementById('glyph-greeting');
    this.settingGlyphAnimals = document.getElementById('setting-glyph-animals');
    this.welcomeWord = document.getElementById('welcome-word');
    this.welcomeWordPop = document.getElementById('welcome-word-pop');

    // Code panel — long answers open beside the chat, like ChatGPT
    this.codePanel = document.getElementById('code-panel');
    this.codePanelLang = document.getElementById('code-panel-lang');
    this.codePanelBody = document.getElementById('code-panel-body');
    this.btnCloseCodePanel = document.getElementById('btn-close-code-panel');
    this.btnCodePanelCopy = document.getElementById('btn-code-panel-copy');
    this.btnCodePanelDownload = document.getElementById('btn-code-panel-download');

    // Agent controls: the composer's quiet run selector, plus Settings.
    this.workspaceSelectBtn = document.getElementById('workspace-select-btn');
    this.workspaceSelectLabel = document.getElementById('workspace-select-label');
    this.workspacePop = document.getElementById('workspace-pop');
    this.workspaceWebToggle = document.getElementById('workspace-web-toggle');
    this.workspacePopFolder = document.getElementById('workspace-pop-name');
    this.workspacePopSub = document.getElementById('workspace-pop-sub');
    this.workspacePopMain = document.getElementById('workspace-pop-main');
    this.workspacePopAnother = document.getElementById('workspace-pop-another');
    this.workspacePopStop = document.getElementById('workspace-pop-stop');

    // Branch selector — subfolders inside the active project
    this.branchSelect = document.getElementById('branch-select');
    this.branchSelectBtn = document.getElementById('branch-select-btn');
    this.branchSelectLabel = document.getElementById('branch-select-label');
    this.branchPop = document.getElementById('branch-pop');
    this.branchPopRows = document.getElementById('branch-pop-rows');
    this.branchNewBtn = document.getElementById('branch-new-btn');
    this.branchNewRow = document.getElementById('branch-new-row');
    this.branchNewInput = document.getElementById('branch-new-input');
    this.settingsAgentWorkspacePath = document.getElementById('agent-workspace-path');
    this.btnCopyWorkspace = document.getElementById('btn-copy-workspace');
    this.btnSettingsChooseWorkspace = document.getElementById('btn-settings-choose-workspace');
    this.btnSettingsRevealWorkspace = document.getElementById('btn-settings-reveal-workspace');
    this.btnSettingsClearWorkspace = document.getElementById('btn-settings-clear-workspace');
    this.settingsAgentBrowsers = document.getElementById('settings-agent-browsers');
    this.agentBrowsers = [];

    // Slash commands — basic, quiet, above the composer.
    this.slashMenu = document.getElementById('slash-menu');
    this.slashSelected = 0;
    this.slashCommands = [
      { cmd: 'new', desc: 'Start a new chat', kind: 'action' },
      { cmd: 'quiz', desc: 'Quiz me on a topic', kind: 'prompt' },
      { cmd: 'flashcards', desc: 'Make flashcards for a topic', kind: 'prompt' },
      { cmd: 'audio', desc: 'Audio overview of a topic', kind: 'prompt' },
      { cmd: 'search', desc: 'Search the web', kind: 'prompt' },
      { cmd: 'folder', desc: 'Choose the workspace folder', kind: 'action' },
      { cmd: 'browse', desc: 'Toggle web tools', kind: 'action' }
    ];

    // Quiz setup popup + side panel
    this.quizSetupModal = document.getElementById('quiz-setup-modal');
    this.quizTopicInput = document.getElementById('quiz-topic-input');
    this.quizCountValue = document.getElementById('quiz-count-value');
    this.quizCountMinus = document.getElementById('quiz-count-minus');
    this.quizCountPlus = document.getElementById('quiz-count-plus');
    this.btnCancelQuizSetup = document.getElementById('btn-cancel-quiz-setup');
    this.btnCloseQuizSetup = document.getElementById('btn-close-quiz-setup');
    this.btnStartQuiz = document.getElementById('btn-start-quiz');
    this.quizPanel = document.getElementById('quiz-panel');
    this.quizPanelTitle = document.getElementById('quiz-panel-title');
    this.quizPanelBody = document.getElementById('quiz-panel-body');
    this.btnCloseQuiz = document.getElementById('btn-close-quiz');
    this.currentQuizData = null;
    this.quizQuestionCount = 10;

    // PDF attachment state
    this.pdfPreviewStrip = document.getElementById('pdf-preview-strip');
    this.pdfFileIcon = document.getElementById('pdf-file-icon');
    if (this.pdfFileIcon && window.FileIcons) {
      this.pdfFileIcon.innerHTML = window.FileIcons.svgFor('document.pdf');
    }
    this.pdfFileName = document.getElementById('pdf-file-name');
    this.pdfMetaBadge = document.getElementById('pdf-meta-badge');
    this.btnRemovePdf = document.getElementById('btn-remove-pdf');
    this.currentAttachedPdf = null;
    this.isPdfParsing = false;
    this.pdfParseRequestId = 0;

    // Voice dictation
    this.btnMicPrompt = document.getElementById('btn-mic-prompt');
    this.voiceRecordingBanner = document.getElementById('voice-recording-banner');
    this.voiceBannerText = document.getElementById('voice-banner-text');
    this.btnStopVoice = document.getElementById('btn-stop-voice');

    this.btnSend = document.getElementById('btn-send');
    this.btnStop = document.getElementById('btn-stop');
    this.liveSpeedLabel = document.getElementById('live-speed-label');

    // Settings modal
    this.settingsModal = document.getElementById('settings-modal');
    this.settingsAppVersion = document.getElementById('settings-app-version');
    this._lastSettingsTab = 'general';
    this.btnCancelSettings = document.getElementById('btn-cancel-settings');
    this.btnSaveSettings = document.getElementById('btn-save-settings');
    this.settingsSaveHint = document.getElementById('settings-save-hint');
    this.settingApiKey = document.getElementById('setting-api-key');
    this.btnToggleKeyVisibility = document.getElementById('btn-toggle-key-visibility');
    this.btnTestGroqKey = document.getElementById('btn-test-groq-key');
    this.btnFetchModels = document.getElementById('btn-fetch-models');
    this.apiTestBadge = document.getElementById('api-test-badge');
    this.settingDefaultModel = document.getElementById('setting-default-model');
    this.settingTemperature = document.getElementById('setting-temperature');
    this.labelTempVal = document.getElementById('label-temp-val');
    this.settingMaxTokens = document.getElementById('setting-max-tokens');
    this.labelTokensVal = document.getElementById('label-tokens-val');
    this.settingSystemPrompt = document.getElementById('setting-system-prompt');
    this.settingEnableDoubleOpt = document.getElementById('setting-enable-double-opt');
    this.settingEnableOptSpace = document.getElementById('setting-enable-opt-space');
    this.settingEnableWebSearch = document.getElementById('setting-enable-web-search');
    this.btnRequestAx = document.getElementById('btn-request-ax');
    this.axStatusDesc = document.getElementById('ax-status-desc');
    this.skillsListContainer = document.getElementById('skills-list-container');
    this.settingsTabs = Array.from(document.querySelectorAll('[data-settings-tab]'));
    this.settingsPanes = Array.from(document.querySelectorAll('[data-settings-pane]'));
    this.settingsPaneTitle = document.getElementById('settings-pane-title');
    this.settingsPaneSubtitle = document.getElementById('settings-pane-subtitle');
    this.settingsContent = document.querySelector('.settings-content');

    // Memory modal
    this.memoryManager = new MemoryManager(this);

    // Agent: one approval gate and one executor for the whole app.
    this.approvalGate = null;
    this.agentExecutor = null;
    if (window.AgentRuntime && window.grauqueApi) {
      this.approvalGate = window.AgentRuntime.createApprovalGate();
      this.agentExecutor = window.AgentRuntime.createToolExecutor({
        api: window.grauqueApi,
        requestApproval: (plan) => this.requestApproval(plan),
        onActivity: (entry) => this.recordAgentActivity(entry)
      });
    }

    // Canvas — files the agent creates open beside the chat
    this.canvasPanel = document.getElementById('canvas-panel');
    this.canvasPanelName = document.getElementById('canvas-panel-name');
    this.canvasBody = document.getElementById('canvas-body');
    this.canvasTabs = document.getElementById('canvas-tabs');
    this.btnCanvasPreview = document.getElementById('btn-canvas-preview');
    this.btnCanvasOpenBrowser = document.getElementById('btn-canvas-open-browser');
    this.btnCanvasReveal = document.getElementById('btn-canvas-reveal');
    this.btnCloseCanvas = document.getElementById('btn-close-canvas');
    this.canvasFiles = [];
    this.canvasActivePath = null;
    this.canvasPreviewOn = false;
    this.btnOpenMemory = document.getElementById('btn-open-memory');
    this.memoryModal = document.getElementById('memory-modal');
    this.confirmModal = document.getElementById('confirm-modal');
    this.confirmTitle = document.getElementById('confirm-modal-title');
    this.confirmMessage = document.getElementById('confirm-modal-message');
    this.btnCloseConfirm = document.getElementById('btn-close-confirm');
    this.btnCancelConfirm = document.getElementById('btn-cancel-confirm');
    this.btnConfirmAction = document.getElementById('btn-confirm-action');
    this.confirmCallback = null;
    this.btnCloseMemory = document.getElementById('btn-close-memory');
    this.btnDoneMemory = document.getElementById('btn-done-memory');
    this.settingEnableMemory = document.getElementById('setting-enable-memory');
    this.btnClearMemories = document.getElementById('btn-clear-memories');
    this.memoryItemsContainer = document.getElementById('memory-items-container');
    if (typeof ResizeObserver === 'function' && this.inputArea) {
      this._inputAreaObserver = new ResizeObserver(() => this.updateScrollAnchor());
      this._inputAreaObserver.observe(this.inputArea);
    }
  }

  async init() {
    await this.loadSettings();
    // The living background starts only after the saved preference is known;
    // it is on by default for every install.
    this.updateGreeting();
    this.greetingTimer = setInterval(() => this.updateGreeting(), 60000);
    this.applyGlyphAnimalsSetting();
    // Read before loadConversations() picks a default chat — that selection
    // would otherwise overwrite the saved pointer.
    const savedLastChat = this.stateStore ? this.stateStore.getLastChat() : null;
    this.loadConversations();
    this.memoryManager.updateMemoryBadge();

    // Reopen where the user left off: their last chat, and an unfinished quiz
    // picked back up at the exact question it was left on. The saved state
    // carries a fingerprint, so only the quiz that wrote it may consume it.
    if (savedLastChat && this.conversations.some((c) => c.id === savedLastChat)) {
      this.setActiveConversation(savedLastChat);
      const chat = this.conversations.find((c) => c.id === savedLastChat);
      const savedQuiz = this.stateStore.loadQuizState(savedLastChat);
      if (savedQuiz && !savedQuiz.finished && !this.isGenerating) {
        const quizMessages = (chat.messages || []).filter((m) => (m.content || '').includes('quiz-json'));
        for (let i = quizMessages.length - 1; i >= 0; i--) {
          const quizData = this.quizManager.extractQuizData(quizMessages[i].content);
          if (quizData && this.stateStore.quizMatches(savedQuiz, quizData)) {
            this.openQuizPanel(quizData);
            break;
          }
        }
      }
    }

    // Listen for prompt submitted from the double-tap Option quick-box!
    if (window.grauqueApi && window.grauqueApi.onPromptFromQuickBox) {
      window.grauqueApi.onPromptFromQuickBox(({ prompt }) => {
        if (prompt && prompt.trim()) {
          this.handleQuickBoxPrompt(prompt.trim());
        }
      });
    }

    this.refreshAccessibilityStatus();
    this.renderAgentControls();
    this.refreshAgentBrowsers();
    this.renderProjectsList();
    this.initUpdateUi();

    // Quitting with a write pending must decline it, not strand it.
    window.addEventListener('beforeunload', () => this.declineApproval());
  }

  // ---- In-app updater: quiet pill, live progress, in-app restart prompt ----
  async initUpdateUi() {
    this.updatePillEl = document.getElementById('update-pill');
    this.updateBtn = document.getElementById('update-btn');
    this.updateLabel = document.getElementById('update-label');
    this.updateRestartModal = document.getElementById('update-restart-modal');
    this.updateReadyToInstall = false;
    this.updateModalShown = false;
    this.updateLatest = '';

    this.updateBtn?.addEventListener('click', async () => {
      if (this.updateBtn.disabled) return;
      if (this.updateReadyToInstall) {
        this.showUpdateRestartModal();
        return;
      }
      this.renderUpdatePill({ state: 'downloading', pct: 0 });
      const result = await window.grauqueApi.installUpdate();
      if (result && result.ready) {
        this.updateReadyToInstall = true;
        this.showUpdateRestartModal();
      } else if (result && !result.success && result.error) {
        this.showToast(result.error);
      }
    });

    document.getElementById('btn-update-restart')?.addEventListener('click', async () => {
      this.hideUpdateRestartModal();
      await window.grauqueApi.installUpdate();
    });
    document.getElementById('btn-update-later')?.addEventListener('click', () => {
      this.hideUpdateRestartModal();
    });
    document.getElementById('btn-update-restart-close')?.addEventListener('click', () => {
      this.hideUpdateRestartModal();
    });

    window.grauqueApi?.onUpdateState?.((payload) => this.handleUpdateState(payload));

    if (window.grauqueApi && window.grauqueApi.checkUpdate) {
      const info = await window.grauqueApi.checkUpdate();
      this.updateCurrentVersion = info.current || '';
      this.renderSettingsAppVersion(this.updateCurrentVersion);
      this.renderUpdatePill({ state: info.state, latest: info.latest, dev: info.dev });
    }
  }

  renderSettingsAppVersion(version) {
    const clean = typeof version === 'string' ? version.trim() : '';
    if (!this.settingsAppVersion) return;
    this.settingsAppVersion.textContent = version ? `Version ${clean}` : 'Version unavailable';
    this.settingsAppVersion.title = clean ? `Grauque ${clean}` : '';
  }

  handleUpdateState(payload) {
    if (!payload || !payload.state) return;
    if (payload.state === 'ready') {
      this.updateReadyToInstall = true;
      this.updateLatest = payload.latest || this.updateLatest;
      if (!this.updateModalShown) this.showUpdateRestartModal();
    }
    this.renderUpdatePill(payload);
  }

  renderUpdatePill(payload = {}) {
    if (!this.updatePillEl || !this.updateBtn || !this.updateLabel) return;
    const { state = 'latest', latest = '', pct, dev } = payload;
    this.updatePillEl.classList.remove('is-latest', 'is-available', 'is-downloading', 'is-ready');

    if (state === 'available') {
      this.updateLatest = latest || this.updateLatest;
      this.updateReadyToInstall = false;
      this.updatePillEl.classList.add('is-available');
      this.updateBtn.disabled = false;
      this.updateLabel.textContent = 'Update';
      this.updateBtn.title = `Grauque ${latest} is available`;
      return;
    }
    if (state === 'downloading') {
      this.updatePillEl.classList.add('is-downloading');
      this.updateBtn.disabled = true;
      this.updateLabel.textContent = typeof pct === 'number' ? `Updating ${pct}%` : 'Updating…';
      this.updateBtn.title = 'Downloading the update';
      return;
    }
    if (state === 'ready') {
      this.updatePillEl.classList.add('is-ready');
      this.updateBtn.disabled = false;
      this.updateLabel.textContent = 'Restart';
      this.updateBtn.title = 'The update is downloaded — restart to install';
      return;
    }
    if (state === 'failed') {
      this.updateReadyToInstall = false;
      this.updatePillEl.classList.add('is-available');
      this.updateBtn.disabled = false;
      this.updateLabel.textContent = 'Update';
      this.updateBtn.title = 'The last attempt failed — try again';
      return;
    }
    this.updatePillEl.classList.add('is-latest');
    this.updateBtn.disabled = true;
    this.updateLabel.textContent = 'Up to date';
    this.updateBtn.title = dev
      ? 'Dev build — updates apply to the installed app'
      : `You're on the latest version — Grauque ${this.updateCurrentVersion || ''}`.trim();
  }

  showUpdateRestartModal() {
    if (!this.updateRestartModal) return;
    this.updateModalShown = true;
    const text = document.getElementById('update-restart-text');
    if (text && this.updateLatest) {
      text.textContent = `Grauque ${this.updateLatest} is downloaded. Restart now to finish installing — your chats, memory, and settings stay exactly as they are.`;
    }
    this.updateRestartModal.classList.add('open');
  }

  hideUpdateRestartModal() {
    this.updateRestartModal?.classList.remove('open');
  }

  async loadSettings() {
    if (window.grauqueApi) {
      this.settings = await window.grauqueApi.getSettings();
    } else {
      this.settings = {
        apiKey: '',
        model: 'openai/gpt-oss-120b',
        temperature: 0.7,
        maxTokens: 4096,
        theme: 'dark',
        glyphAnimals: true
      };
    }

    this.settings.theme = 'dark';

    // Default to gpt-oss-120b if an old deprecated model was saved. The
    // current vision model (qwen/qwen3.8-27b) is not legacy — keep it.
    if (!this.settings.model || this.settings.model.includes('llama') || this.settings.model.includes('gemma') || this.settings.model.includes('mixtral') || (this.settings.model.includes('qwen') && this.settings.model !== 'qwen/qwen3.8-27b') || this.settings.model.includes('deepseek')) {
      this.settings.model = 'openai/gpt-oss-120b';
    }

    // Listen for macOS system color scheme changes
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (this.settings && this.settings.theme === 'system') {
          this.applySettingsToUI();
        }
      });
    }

    this.applySettingsToUI();
  }

  // Nameless, time-aware greeting — refreshed every minute.
  updateGreeting() {
    const el = this.glyphGreeting || document.getElementById('glyph-greeting');
    if (!el) return;
    const hour = new Date().getHours();
    el.textContent = hour >= 5 && hour <= 11 ? 'Good morning.'
      : hour <= 16 ? 'Good afternoon.'
        : hour <= 21 ? 'Good evening.' : 'Still up?';
  }

  // Home-screen glyph animals: on by default, toggled from Settings → Home.
  applyGlyphAnimalsSetting() {
    const enabled = this.settings.glyphAnimals !== false;
    if (this.settingGlyphAnimals) this.settingGlyphAnimals.checked = enabled;
    document.body.classList.toggle('glyph-off', !enabled);
    if (!window.GlyphAnimals) return;
    // Prepare the species and the Settings → Home controls even when the
    // living background is switched off. This is decorative chrome: if it
    // ever fails, the rest of the app must still start.
    try {
      window.GlyphAnimals.prepare();
      if (enabled) window.GlyphAnimals.start();
      else window.GlyphAnimals.stop();
    } catch (err) {
      console.warn('[Grauque] Glyph animals unavailable:', err);
    }
  }

  applySettingsToUI() {
    this.settings.theme = 'dark';
    document.documentElement.setAttribute('data-theme', 'dark');

    const activeModel = this.settings.model || 'openai/gpt-oss-120b';
    if (this.bottomModelSelect) {
      this.ensureModelInDropdown(this.bottomModelSelect, activeModel);
      this.bottomModelSelect.value = activeModel;
    }
    this.syncModelMenu();
    this.refreshApiKeyHint();
  }

  refreshApiKeyHint() {
    if (!this.apiKeyHint) return;
    const hasKey = Boolean((this.settings?.apiKey || '').trim());
    this.apiKeyHint.hidden = hasKey;
  }

  // Keep the composer's model menu in step with the saved model.
  syncModelMenu() {
    const activeModel = this.settings.model || 'openai/gpt-oss-120b';
    const activeName = this.getModelDisplayName(activeModel);
    if (this.modelMenuLabel) {
      this.modelMenuLabel.textContent = activeName;
    }
    if (this.modelMenuBtn) {
      this.modelMenuBtn.setAttribute('aria-label', `Model: ${activeName}`);
    }
    this.modelMenuPop?.querySelectorAll('button[data-model]').forEach(btn => {
      const selected = btn.getAttribute('data-model') === activeModel;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-selected', String(selected));
    });
    // Tool chips follow the model: Low has no tools.
    this.renderAgentControls();
  }

  getModelDisplayName(modelId, isSettings = false) {
    if (!modelId) return isSettings ? 'Grauque Max (Reasoning • Default)' : 'Grauque Max';
    const id = String(modelId).toLowerCase();
    if (id.includes('120b') || id.includes('max')) {
      return isSettings ? 'Grauque Max (Reasoning • Default)' : 'Grauque Max';
    }
    if (id.includes('qwen') || id.includes('image')) {
      return isSettings ? 'Grauque Image (Vision Support)' : 'Grauque Image';
    }
    if (id.includes('20b') || id.includes('medium')) {
      return isSettings ? 'Grauque Medium (Fast)' : 'Grauque Medium';
    }
    if (id.includes('allam') || id.includes('low')) {
      return 'Grauque Low';
    }
    return `Other model (${String(modelId).trim().slice(0, 80)})`;
  }

  ensureModelInDropdown(selectEl, modelId) {
    if (!selectEl) return;
    let exists = false;
    for (let i = 0; i < selectEl.options.length; i++) {
      if (selectEl.options[i].value === modelId) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = modelId;
      const isSettings = selectEl.id === 'setting-default-model';
      opt.textContent = this.getModelDisplayName(modelId, isSettings);
      selectEl.appendChild(opt);
    }
  }

  bindEvents() {
    // Sidebar
    this.btnToggleSidebar?.addEventListener('click', () => {
      this.sidebar.classList.toggle('collapsed');
      if (!this.sidebar.classList.contains('collapsed')) {
        requestAnimationFrame(() => this.sidebarTabsController?.refresh());
      }
    });

    this.btnNavBack?.addEventListener('click', () => this.navigateChat(-1));
    this.btnNavFwd?.addEventListener('click', () => this.navigateChat(1));

    this.btnFocusSearch?.addEventListener('click', () => {
      if (this.sidebar.classList.contains('collapsed')) {
        this.sidebar.classList.remove('collapsed');
        requestAnimationFrame(() => this.sidebarTabsController?.refresh());
      }
      this.sidebarSearchInput?.focus();
    });

    // New chat
    this.btnNewChat?.addEventListener('click', () => {
      this.createNewConversation();
    });

    // Sidebar views: Chats and Projects.
    this.sidebarTabs.forEach((tab) => {
      tab.addEventListener('click', () => this.setSidebarTab(tab.getAttribute('data-sidebar-tab')));
    });
    this.projectsList?.addEventListener('click', (e) => {
      const row = e.target.closest('.project-row');
      if (row && !e.target.closest('.project-delete-btn')) {
        this.activateProject(row.getAttribute('data-project-id'));
        return;
      }
      const del = e.target.closest('.project-delete-btn');
      if (del) {
        this.deleteProject(del.getAttribute('data-project-id'));
        return;
      }
      if (e.target.closest('.project-new-btn')) this.createProject();
    });

    // Conversation search
    this.sidebarSearchInput?.addEventListener('input', (e) => {
      this.searchFilterQuery = e.target.value;
      if (this.btnClearSearch) {
        this.btnClearSearch.style.display = this.searchFilterQuery ? 'block' : 'none';
      }
      this.renderHistoryList();
    });

    this.btnClearSearch?.addEventListener('click', () => {
      if (this.sidebarSearchInput) this.sidebarSearchInput.value = '';
      this.searchFilterQuery = '';
      if (this.btnClearSearch) this.btnClearSearch.style.display = 'none';
      this.renderHistoryList();
    });

    // Model select
    const onModelChange = (e) => {
      this.settings.model = e.target.value;
      if (this.bottomModelSelect && this.bottomModelSelect !== e.target) {
        this.bottomModelSelect.value = e.target.value;
      }
      if (window.grauqueApi) {
        window.grauqueApi.saveSettings(this.settings);
      }
    };
    this.bottomModelSelect?.addEventListener('change', onModelChange);

    // Attachments (images & PDFs)
    this.btnAttachFile?.addEventListener('click', () => {
      this.unifiedFileInput?.click();
    });

    this.unifiedFileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) this.handleChosenFile(file);
      this.unifiedFileInput.value = '';
    });

    // Composer: auto-expand + send
    this.chatInput?.addEventListener('input', () => {
      if (!this._historyNavigating) this.inputHistoryIndex = -1;
      this.chatInput.style.height = 'auto';
      this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 200) + 'px';
      // Drafts are kept per chat, saved quietly a beat behind the typing.
      // Chat id and text are captured now: switching chats before the timer
      // fires must never lose these keystrokes.
      const chatId = this.activeConversationId;
      const value = this.chatInput.value;
      this.scheduleDraftSave(chatId, value);
      this.updateSlashMenu();
    });

    this.chatInput?.addEventListener('keydown', (e) => {
      if (this.slashMenuOpen()) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.moveSlashSelection(1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.moveSlashSelection(-1);
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          this.completeSlashCommand();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closeSlashMenu();
          return;
        }
      }
      if (!this.slashMenuOpen() && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const start = this.chatInput.selectionStart;
        const end = this.chatInput.selectionEnd;
        if (e.key === 'ArrowUp' && (this.inputHistoryIndex >= 0 || !this.chatInput.value || (start === 0 && end === 0))) {
          if (this.navigateInputHistory(-1)) {
            e.preventDefault();
            return;
          }
        }
        if (e.key === 'ArrowDown' && this.inputHistoryIndex >= 0) {
          if (this.navigateInputHistory(1)) {
            e.preventDefault();
            return;
          }
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    });

    this.btnSend?.addEventListener('click', () => this.handleSend());
    this.btnStop?.addEventListener('click', () => this.handleStop());

    this.btnRemoveImage?.addEventListener('click', () => {
      this.clearAttachedImage();
    });

    this.btnRemovePdf?.addEventListener('click', () => {
      this.clearAttachedPdf();
    });

    // Paste image or PDF from clipboard
    window.addEventListener('paste', (e) => {
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        for (const file of files) {
          if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
            e.preventDefault();
            this.handlePdfSelected(file);
            return;
          } else if (file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp|ico)$/i.test(file.name)) {
            e.preventDefault();
            this.handleFileSelected(file);
            return;
          }
        }
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type === 'application/pdf') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            this.handlePdfSelected(file);
            break;
          }
        } else if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            this.handleFileSelected(file);
            break;
          }
        }
      }
    });

    // Drag and drop image or PDF anywhere over the window — adapted from
    // Cult UI "Halo Dropzone" (MIT, Copyright (c) 2023 Jordan-Gilliam).
    const dragHasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    let dragDepth = 0;
    const showDropzone = () => {
      if (this.haloDropzone) this.haloDropzone.hidden = false;
    };
    const hideDropzone = () => {
      dragDepth = 0;
      if (this.haloDropzone) this.haloDropzone.hidden = true;
      this.inputBoxCard?.classList.remove('drag-over');
    };
    window.addEventListener('dragenter', (e) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      dragDepth += 1;
      showDropzone();
    });
    window.addEventListener('dragover', (e) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      showDropzone();
    });
    window.addEventListener('dragleave', (e) => {
      if (!dragHasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) hideDropzone();
    });
    window.addEventListener('drop', (e) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      hideDropzone();
      const files = Array.from(e.dataTransfer?.files || []);
      for (const file of files) {
        if (this.handleChosenFile(file, { silent: true })) break;
      }
      if (files.length > 0 && !files.some((file) => this.isSupportedAttachment(file))) {
        this.showToast('Attach a PDF or image.');
      }
    });

    // PDF chips open the original file in Preview when it is still on disk.
    const openPdfChip = async (card) => {
      const targetPath = card?.getAttribute('data-pdf-path');
      if (!targetPath || !window.grauqueApi?.openPath) return;
      const result = await window.grauqueApi.openPath(targetPath);
      if (!result?.success) this.showToast('Could not open this PDF — it may have moved.');
    };
    this.messagesContainer?.addEventListener('click', (e) => {
      const card = e.target.closest('.msg-attached-pdf[data-pdf-path]');
      if (card) openPdfChip(card);
    });
    this.messagesContainer?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('.msg-attached-pdf[data-pdf-path]');
      if (card) {
        e.preventDefault();
        openPdfChip(card);
      }
    });

    // Scroll anchor: keep position while reading, offer a way back down.
    this.messagesContainer?.addEventListener('scroll', () => {
      this.updateScrollAnchor();
      this.hideSelectionToolbar();
    }, { passive: true });
    this.scrollAnchorBtn?.addEventListener('click', () => {
      this.scrollToBottom({ force: true, smooth: true });
      this.scrollUnread = false;
      this.scrollAnchorBtn?.classList.remove('has-unread');
    });

    // Quote / copy a selection within the conversation (assistant-ui Quote).
    document.addEventListener('mouseup', (e) => {
      if (e.target.closest?.('.selection-toolbar')) return;
      requestAnimationFrame(() => this.updateSelectionToolbar());
    });
    document.addEventListener('keyup', (e) => {
      if (e.shiftKey || e.metaKey || e.ctrlKey || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        requestAnimationFrame(() => this.updateSelectionToolbar());
      }
    });
    this.selectionToolbar?.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
    this.btnQuoteSelection?.addEventListener('click', () => this.quoteSelection());
    this.btnCopySelection?.addEventListener('click', () => this.copySelection());

    // Welcome — the dotted-underlined word picks what to ask
    this.welcomeWord?.addEventListener('click', () => {
      const isOpen = this.welcomeWordPop?.classList.toggle('open');
      this.welcomeWord?.setAttribute('aria-expanded', String(Boolean(isOpen)));
    });

    this.welcomeWordPop?.addEventListener('click', (e) => {
      const option = e.target.closest('button[data-word]');
      if (!option) return;
      const word = option.getAttribute('data-word') || 'anything';
      const prompt = option.getAttribute('data-prompt') || '';
      if (this.welcomeWord) this.welcomeWord.textContent = word;
      this.chatInput.value = prompt;
      this.chatInput.style.height = 'auto';
      this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 200) + 'px';
      this.welcomeWordPop?.classList.remove('open');
      this.welcomeWord?.setAttribute('aria-expanded', 'false');
      this.chatInput.focus();
    });

    // Model menu — Grauque with a level, logo on the button
    this.modelMenuBtn?.addEventListener('click', () => {
      const isOpen = this.modelMenuPop?.classList.toggle('open');
      this.modelMenuBtn?.setAttribute('aria-expanded', String(Boolean(isOpen)));
    });

    this.modelMenuPop?.addEventListener('click', (e) => {
      const option = e.target.closest('button[data-model]');
      if (!option) return;
      const modelId = option.getAttribute('data-model');
      if (!modelId) return;
      this.settings.model = modelId;
      if (this.bottomModelSelect) this.bottomModelSelect.value = modelId;
      this.syncModelMenu();
      this.modelMenuPop?.classList.remove('open');
      this.modelMenuBtn?.setAttribute('aria-expanded', 'false');
      if (window.grauqueApi) {
        window.grauqueApi.saveSettings(this.settings);
      }
    });

    // Code panel — one panel at a time, closed by button, backdrop, or Escape.
    this.btnCloseCodePanel?.addEventListener('click', () => this.closeCodePanel());
    this.btnCodePanelCopy?.addEventListener('click', () => this.copyCodePanel());
    this.btnCodePanelDownload?.addEventListener('click', () => this.downloadCodePanel());
    this.codePanel?.addEventListener('click', (e) => {
      if (e.target === this.codePanel) this.closeCodePanel();
    });

    // Codex-style run control: one selector for web + folder, nothing else.
    this.workspaceSelectBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = !this.workspacePop?.classList.contains('open');
      this.closeWorkspacePop();
      if (opening && this.workspacePop) {
        this.renderAgentControls();
        this.workspacePop.hidden = false;
        this.workspacePop.classList.add('open');
        this.workspaceSelectBtn?.setAttribute('aria-expanded', 'true');
      }
    });
    this.workspaceWebToggle?.addEventListener('change', (e) => this.setAgentWebEnabled(e.target.checked));
    this.workspacePopMain?.addEventListener('click', async () => {
      // One row, one obvious action: pick when empty, reveal when set.
      this.closeWorkspacePop();
      if (this.settings?.agentWorkspace) await this.revealAgentWorkspace();
      else await this.chooseAgentWorkspace();
    });
    this.workspacePopAnother?.addEventListener('click', async () => {
      this.closeWorkspacePop();
      await this.chooseAgentWorkspace();
    });
    this.workspacePopStop?.addEventListener('click', async () => {
      this.closeWorkspacePop();
      await this.clearAgentWorkspace();
    });

    // Branch selector: quiet rows, inline creation.
    this.branchSelectBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = !this.branchPop?.classList.contains('open');
      this.closeWorkspacePop();
      this.closeBranchPop();
      if (opening && this.branchPop) {
        this.renderBranchRows();
        this.branchPop.hidden = false;
        this.branchPop.classList.add('open');
        this.branchSelectBtn?.setAttribute('aria-expanded', 'true');
      }
    });
    this.branchPopRows?.addEventListener('click', (e) => {
      const row = e.target.closest('.branch-row');
      if (!row) return;
      this.closeBranchPop();
      this.selectBranch(row.getAttribute('data-branch') || '');
    });
    this.branchNewBtn?.addEventListener('click', () => {
      if (this.branchNewRow) this.branchNewRow.hidden = false;
      this.branchNewBtn.hidden = true;
      this.branchNewInput?.focus();
    });
    this.branchNewInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.createBranchFromInput();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.cancelBranchInput();
      }
    });
    this.btnSettingsChooseWorkspace?.addEventListener('click', () => this.chooseAgentWorkspace());
    this.btnSettingsRevealWorkspace?.addEventListener('click', () => this.revealAgentWorkspace());
    this.btnSettingsClearWorkspace?.addEventListener('click', () => this.clearAgentWorkspace());
    this.settingsAgentBrowsers?.addEventListener('click', (e) => this.handleAgentBrowserPick(e));

    // Canvas — created files live beside the chat until closed.
    this.btnCloseCanvas?.addEventListener('click', () => this.closeCanvas());
    this.btnCanvasPreview?.addEventListener('click', () => this.toggleCanvasPreview());
    this.btnCanvasOpenBrowser?.addEventListener('click', () => {
      if (this.canvasActivePath && window.grauqueApi?.agentOpenFile) {
        window.grauqueApi.agentOpenFile(this.canvasActivePath).catch(() => {});
      }
    });
    this.btnCanvasReveal?.addEventListener('click', () => {
      if (this.canvasActivePath && window.grauqueApi?.agentReveal) {
        window.grauqueApi.agentReveal(this.canvasActivePath).catch(() => {});
      }
    });
    this.canvasTabs?.addEventListener('click', (e) => {
      const tab = e.target.closest('.canvas-tab');
      if (!tab) return;
      const path = tab.getAttribute('data-path');
      if (path) this.openCanvasFile(path);
    });

    // Close floating menus when clicking elsewhere
    window.addEventListener('click', (e) => {
      if (this.welcomeWordPop?.classList.contains('open') && !e.target.closest('.welcome-word-wrap')) {
        this.welcomeWordPop.classList.remove('open');
        this.welcomeWord?.setAttribute('aria-expanded', 'false');
      }
      if (this.modelMenuPop?.classList.contains('open') && !e.target.closest('.model-menu')) {
        this.modelMenuPop.classList.remove('open');
        this.modelMenuBtn?.setAttribute('aria-expanded', 'false');
      }
      if (this.workspacePop?.classList.contains('open') && !e.target.closest('#workspace-select')) {
        this.closeWorkspacePop();
      }
      if (this.branchPop?.classList.contains('open') && !e.target.closest('#branch-select')) {
        this.closeBranchPop();
      }
    });

    // External links open in the default browser
    document.addEventListener('click', (e) => {
      const anchor = e.target.closest('a');
      if (anchor && anchor.href && (anchor.href.startsWith('http://') || anchor.href.startsWith('https://'))) {
        e.preventDefault();
        if (window.grauqueApi && window.grauqueApi.openExternal) {
          window.grauqueApi.openExternal(anchor.href);
        } else {
          window.open(anchor.href, '_blank');
        }
      }
    });

    // Voice dictation
    this.btnMicPrompt?.addEventListener('click', () => this.toggleVoiceRecording());
    this.btnStopVoice?.addEventListener('click', () => this.stopVoiceRecording());

    // Settings modal
    this.btnOpenSettings?.addEventListener('click', () => this.openSettings());
    this.btnCancelSettings?.addEventListener('click', () => this.closeSettings());
    this.btnSaveSettings?.addEventListener('click', () => this.handleSaveSettings());
    this.btnApiKeyHint?.addEventListener('click', () => this.openSettings());
    this.btnFetchModels?.addEventListener('click', () => this.handleFetchLiveModels());

    this.btnToggleKeyVisibility?.addEventListener('click', () => {
      const show = this.settingApiKey.getAttribute('type') === 'password';
      this.settingApiKey.setAttribute('type', show ? 'text' : 'password');
      this.btnToggleKeyVisibility.classList.toggle('is-visible', show);
      this.btnToggleKeyVisibility.setAttribute('aria-pressed', String(show));
      const label = show ? 'Hide API key' : 'Show API key';
      this.btnToggleKeyVisibility.setAttribute('aria-label', label);
      this.btnToggleKeyVisibility.title = label;
    });

    this.btnTestGroqKey?.addEventListener('click', () => this.handleTestKey());

    this.settingTemperature?.addEventListener('input', (e) => {
      this.labelTempVal.textContent = e.target.value;
    });

    this.settingMaxTokens?.addEventListener('input', (e) => {
      this.labelTokensVal.textContent = e.target.value;
    });

    this.settingGlyphAnimals?.addEventListener('change', () => {
      this.settings.glyphAnimals = this.settingGlyphAnimals.checked;
      this.applyGlyphAnimalsSetting();
      if (window.grauqueApi) window.grauqueApi.saveSettings(this.settings);
    });

    this.btnRequestAx?.addEventListener('click', async () => {
      if (window.grauqueApi) {
        await window.grauqueApi.openAccessibilitySettings();
      }
    });

    // Data exports live in Settings; the sidebar stays for navigation.
    this.btnExportCurrentChat?.addEventListener('click', () => this.exportCurrentChat());
    this.btnExportAllChats?.addEventListener('click', () => this.exportAllChats());
    this.btnExportMemories?.addEventListener('click', () => this.exportMemories());

    // Settings sections — one pane at a time keeps the page readable.
    this.settingsTabs.forEach(tab => {
      tab.addEventListener('click', () => this.setSettingsTab(tab.getAttribute('data-settings-tab')));
    });

    // Quiz setup popup — questions and difficulty before it runs
    this.quizCountMinus?.addEventListener('click', () => this.stepQuizCount(-1));
    this.quizCountPlus?.addEventListener('click', () => this.stepQuizCount(1));
    this.btnCancelQuizSetup?.addEventListener('click', () => this.closeQuizSetup());
    this.btnCloseQuizSetup?.addEventListener('click', () => this.closeQuizSetup());
    this.btnStartQuiz?.addEventListener('click', () => this.startQuizFromSetup());
    this.quizSetupModal?.addEventListener('click', (e) => {
      if (e.target === this.quizSetupModal) this.closeQuizSetup();
    });

    this.settingsModal?.addEventListener('click', (e) => {
      if (e.target === this.settingsModal) this.closeSettings();
    });

    // Difficulty segmented control
    document.querySelectorAll('.difficulty-segment button').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.difficulty-segment button').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    // Quiz side panel — close only; the X ends the sector.
    this.btnCloseQuiz?.addEventListener('click', () => this.closeQuizPanel());

    // Memory modal
    // Destructive actions ask once, in the app's own voice.
    this.btnCloseConfirm?.addEventListener('click', () => this.closeConfirm());
    this.btnCancelConfirm?.addEventListener('click', () => this.closeConfirm());
    this.btnConfirmAction?.addEventListener('click', () => {
      const callback = this.confirmCallback;
      this.closeConfirm();
      callback?.();
    });
    this.confirmModal?.addEventListener('click', (e) => {
      if (e.target === this.confirmModal) this.closeConfirm();
    });

    this.btnOpenMemory?.addEventListener('click', () => this.openMemoryModal());
    this.btnCloseMemory?.addEventListener('click', () => this.closeMemoryModal());
    this.btnDoneMemory?.addEventListener('click', () => this.closeMemoryModal());

    this.settingEnableMemory?.addEventListener('change', (e) => {
      this.memoryManager.setMemoryEnabled(e.target.checked);
    });

    this.btnClearMemories?.addEventListener('click', () => {
      this.confirmAction({
        title: 'Clear all memories?',
        message: 'Grauque will forget everything it has saved about you. This can’t be undone.',
        confirmLabel: 'Clear',
        onConfirm: async () => {
          await this.memoryManager.clearAllMemories();
          this.memoryManager.renderMemoryList(this.memoryItemsContainer);
        }
      });
    });

    // Spell UI adaptations: copy buttons in Settings and live keycap feedback.
    if (typeof window.SpellCopyButton === 'function') {
      window.SpellCopyButton.bindAll(document, {
        copy: (value) => {
          if (!window.grauqueApi?.copyToClipboard) return Promise.reject(new Error('Clipboard unavailable'));
          return window.grauqueApi.copyToClipboard(value);
        }
      });
    }
    if (window.SpellKbd && typeof window.SpellKbd.bind === 'function') {
      window.SpellKbd.bind(this.settingsModal || document, { window: window });
    }

    // Global keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        this.createNewConversation();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
        e.preventDefault();
        this.sidebar.classList.toggle('collapsed');
        if (!this.sidebar.classList.contains('collapsed')) {
          requestAnimationFrame(() => this.sidebarTabsController?.refresh());
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        this.openSettings();
      } else if (e.key === 'Escape') {
        if (this.workspacePop?.classList.contains('open')) {
          this.closeWorkspacePop();
        } else if (this.branchPop?.classList.contains('open')) {
          this.closeBranchPop();
        } else if (this.modelMenuPop?.classList.contains('open')) {
          this.modelMenuPop.classList.remove('open');
          this.modelMenuBtn?.setAttribute('aria-expanded', 'false');
        } else if (this.welcomeWordPop?.classList.contains('open')) {
          this.welcomeWordPop.classList.remove('open');
          this.welcomeWord?.setAttribute('aria-expanded', 'false');
        } else if (this.confirmModal?.classList.contains('open')) {
          this.closeConfirm();
        } else if (this.updateRestartModal?.classList.contains('open')) {
          this.hideUpdateRestartModal();
        } else if (this.memoryModal?.classList.contains('open')) {
          this.closeMemoryModal();
        } else if (this.settingsModal?.classList.contains('open')) {
          this.closeSettings();
        } else if (this.quizSetupModal?.classList.contains('open')) {
          this.closeQuizSetup();
        } else if (this.codePanel?.classList.contains('open')) {
          this.closeCodePanel();
        } else if (this.canvasPanel?.classList.contains('open')) {
          this.closeCanvas();
        } else if (document.querySelector('#approval-dock .approval-card')) {
          this.declineApproval();
        }
      }
    });

    // Sidebar morphing tabs: gliding active fill and shared-morph view change.
    if (typeof window.SidebarTabs === 'function' && this.sidebarTabsRail) {
      this.sidebarTabsController = new window.SidebarTabs(this.sidebarTabsRail, this.sidebarTabs, {
        onSelect: (name) => this.setSidebarTab(name),
        historyEl: this.sidebarHistoryEl,
      });
      const activeTab = this.sidebarTabs.find((tab) => tab.classList.contains('active'));
      this.sidebarTabsController.sync(activeTab?.getAttribute('data-sidebar-tab') || 'chats');
      requestAnimationFrame(() => this.sidebarTabsController?.refresh());
    }
  }

  // Drafts are saved a beat after typing; callers flush before switching or
  // sending so a pending timer can never write the wrong chat's text.
  flushDraftSave({ save = true } = {}) {
    if (this._draftSaveTimer) {
      clearTimeout(this._draftSaveTimer);
      this._draftSaveTimer = null;
    }
    const pending = this._pendingDraft;
    this._pendingDraft = null;
    if (save && pending && pending.chatId && this.stateStore) {
      this.stateStore.saveDraft(pending.chatId, pending.value);
    }
  }

  scheduleDraftSave(chatId, value) {
    this._pendingDraft = { chatId, value };
    clearTimeout(this._draftSaveTimer);
    const timer = setTimeout(() => {
      this._draftSaveTimer = null;
      const pending = this._pendingDraft;
      this._pendingDraft = null;
      const chatId = pending?.chatId;
      const value = pending?.value;
      if (chatId && this.stateStore) {
        this.stateStore.saveDraft(chatId, value);
      }
    }, 400);
    this._draftSaveTimer = timer;
  }

  isSupportedImageFile(file) {
    if (!file || this.isHeicFile(file)) return false;
    const type = String(file.type || '').toLowerCase();
    const safeMime = /^image\/(?:jpe?g|png|gif|webp|bmp|x-icon|vnd\.microsoft\.icon)$/;
    if (safeMime.test(type)) return true;
    return /\.(?:jpe?g|png|gif|webp|bmp|ico)$/i.test(String(file.name || ''));
  }

  isSupportedAttachment(file) {
    if (!file) return false;
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return true;
    return this.isSupportedImageFile(file);
  }

  isHeicFile(file) {
    if (!file) return false;
    const type = String(file.type || '').toLowerCase();
    if (type === 'image/heic' || type === 'image/heif') return true;
    return /\.(?:heic|heif)$/i.test(String(file.name || ''));
  }

  sanitizeAttachedImageUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed || trimmed.length > 8 * 1024 * 1024) return '';
    return /^data:image\/(?:png|jpe?g|gif|webp|bmp|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=\s]+$/i.test(trimmed)
      ? trimmed
      : '';
  }

  handleChosenFile(file, { silent = false } = {}) {
    if (!file) return false;
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      this.handlePdfSelected(file);
      return true;
    }
    if (this.isHeicFile(file)) {
      if (!silent) this.showToast('HEIC images aren’t supported — use PNG or JPEG.');
      return false;
    }
    if (this.isSupportedImageFile(file)) {
      this.handleFileSelected(file);
      return true;
    }
    if (!silent) this.showToast('Attach a PDF or image.');
    return false;
  }

  insertPrompt(promptText) {
    if (!this.chatInput) return;
    const text = String(promptText || '');
    const value = this.chatInput.value || '';
    const start = Number.isInteger(this.chatInput.selectionStart) ? this.chatInput.selectionStart : value.length;
    const end = Number.isInteger(this.chatInput.selectionEnd) ? this.chatInput.selectionEnd : start;
    const needsNewline = value.length > 0 && start === value.length && !/\s$/.test(value) && text && !text.startsWith('\n');
    const insertion = (needsNewline ? '\n' : '') + text;
    const next = value.slice(0, start) + insertion + value.slice(end);
    this.chatInput.value = next;
    const caret = start + insertion.length;
    this.chatInput.setSelectionRange(caret, caret);
    this.chatInput.dispatchEvent(new Event('input', { bubbles: true }));
    this.closeSlashMenu();
    this.chatInput.focus();
  }

  reportUsage(snapshot) {
    if (!snapshot || !window.grauqueApi?.reportUsage) return;
    try {
      window.grauqueApi.reportUsage(snapshot);
    } catch (_) {
      // Usage stats are best-effort and never block chatting.
    }
  }

  disclosureIndicator() {
    return window.Iconly.svg('chevron-down', { size: 14, className: 'disclosure-indicator' });
  }

  async handleFileSelected(file) {
    if (!file) return;
    if (this.isHeicFile(file)) {
      this.showToast('HEIC images aren’t supported — use PNG or JPEG.');
      return;
    }
    if (!this.isSupportedImageFile(file)) {
      this.showToast('Attach a PDF or image.');
      return;
    }
    try {
      const optimizedDataUrl = await this.compressAndResizeImage(file);
      this.setAttachedImage(optimizedDataUrl);
    } catch (err) {
      console.warn('Image optimization fallback:', err);
      const reader = new FileReader();
      reader.onload = (e) => {
        this.setAttachedImage(e.target.result);
      };
      reader.readAsDataURL(file);
    }
  }

  // Heavily downscale and compress images to stay well within Groq OTPM/token limits
  compressAndResizeImage(fileOrDataUrl, maxDimension = 640, quality = 0.70) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        // Downscale proportionally if either dimension exceeds maxDimension
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        // Groq requires at least 32 pixels in each dimension
        width = Math.max(32, width || 64);
        height = Math.max(32, height || 64);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let result = canvas.toDataURL('image/jpeg', quality);

        // Secondary pass if still over 150KB
        if (result.length > 200000) {
          const passCanvas = document.createElement('canvas');
          passCanvas.width = Math.max(32, Math.round(width * 0.7));
          passCanvas.height = Math.max(32, Math.round(height * 0.7));
          const passCtx = passCanvas.getContext('2d');
          passCtx.fillStyle = '#FFFFFF';
          passCtx.fillRect(0, 0, passCanvas.width, passCanvas.height);
          passCtx.drawImage(canvas, 0, 0, passCanvas.width, passCanvas.height);
          result = passCanvas.toDataURL('image/jpeg', 0.65);
        }

        resolve(result);
      };

      img.onerror = (err) => reject(err);

      if (typeof fileOrDataUrl === 'string') {
        img.src = fileOrDataUrl;
      } else {
        const reader = new FileReader();
        reader.onload = (e) => {
          img.src = e.target.result;
        };
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(fileOrDataUrl);
      }
    });
  }

  setAttachedImage(dataUrl) {
    const safe = this.sanitizeAttachedImageUrl(dataUrl);
    if (!safe) {
      this.clearAttachedImage();
      this.showToast('That image format isn’t supported — use PNG or JPEG.');
      return;
    }
    this.currentAttachedImage = safe;
    if (this.imagePreviewStrip && this.imagePreviewImg) {
      this.imagePreviewImg.src = safe;
      this.imagePreviewStrip.style.display = 'flex';
    }
    if (this.btnAttachFile) {
      this.btnAttachFile.classList.add('has-file');
    }
    // Images are handled automatically — the request itself switches to
    // a vision model in the background. The selected level stays as-is.
  }

  clearAttachedImage() {
    this.currentAttachedImage = null;
    if (this.imagePreviewStrip) {
      this.imagePreviewStrip.style.display = 'none';
    }
    if (this.imagePreviewImg) {
      this.imagePreviewImg.src = '';
    }
    if (this.btnAttachFile && !this.currentAttachedPdf) {
      this.btnAttachFile.classList.remove('has-file');
    }
  }

  // Handle PDF Attachment and Extraction
  async handlePdfSelected(file) {
    if (!file) return;

    const requestId = ++this.pdfParseRequestId;
    this.isPdfParsing = true;
    const fileName = file.name || 'Document.pdf';
    if (this.pdfPreviewStrip) {
      this.pdfPreviewStrip.style.display = 'flex';
      if (this.pdfFileName) this.pdfFileName.textContent = fileName;
      if (this.pdfMetaBadge) this.pdfMetaBadge.textContent = 'Extracting document text...';
    }
    if (this.btnAttachFile) {
      this.btnAttachFile.classList.add('has-file');
    }

    try {
      let filePath = file.path;
      if (!filePath && window.grauqueApi?.getFilePath) {
        try { filePath = window.grauqueApi.getFilePath(file) || ''; } catch (_) { filePath = ''; }
      }
      let fileData = null;

      // Fallback if path is empty (e.g. web drag & drop)
      if (!filePath) {
        const arrayBuf = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        const chunks = [];
        const CHUNK = 0x8000;
        for (let i = 0; i < bytes.byteLength; i += CHUNK) {
          chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
        }
        fileData = btoa(chunks.join(''));
      }

      if (window.grauqueApi && window.grauqueApi.parsePdf) {
        const result = await window.grauqueApi.parsePdf({ filePath, fileData, fileName });
        if (requestId !== this.pdfParseRequestId) return;
        if (result && result.success && result.text) {
          if (!result.title) result.title = fileName;
          this.handleParsedPdfResult(result, filePath);
        } else {
          throw new Error(result?.error || 'No readable text content found in PDF.');
        }
      } else {
        throw new Error('PDF extraction service is unavailable.');
      }
    } catch (err) {
      if (requestId !== this.pdfParseRequestId) return;
      console.error('PDF parsing error:', err);
      if (this.pdfMetaBadge) {
        this.pdfMetaBadge.textContent = `Error: ${err.message || 'Could not parse PDF'}`;
      }
    } finally {
      if (requestId === this.pdfParseRequestId) this.isPdfParsing = false;
    }
  }

  handleParsedPdfResult(result, sourcePath = '') {
    if (!result || !result.success) return;

    this.currentAttachedPdf = {
      title: result.title || 'Document.pdf',
      totalPages: result.totalPages || 1,
      wordCount: result.wordCount || 0,
      characterCount: result.characterCount || (result.text ? result.text.length : 0),
      text: result.text || '',
      isTruncated: Boolean(result.isTruncated),
      usedOCR: Boolean(result.usedOCR),
      sourcePath: sourcePath || ''
    };

    if (this.pdfPreviewStrip) {
      this.pdfPreviewStrip.style.display = 'flex';
    }
    if (this.pdfFileName) {
      this.pdfFileName.textContent = this.currentAttachedPdf.title;
    }
    if (this.pdfMetaBadge) {
      const wordStr = this.currentAttachedPdf.wordCount ? ` • ${this.currentAttachedPdf.wordCount.toLocaleString()} words` : '';
      const ocrStr = this.currentAttachedPdf.usedOCR ? ' • scanned text' : '';
      const truncStr = this.currentAttachedPdf.isTruncated ? ' • very long (partial)' : '';
      this.pdfMetaBadge.textContent = `Ready • ${this.currentAttachedPdf.totalPages} page${this.currentAttachedPdf.totalPages === 1 ? '' : 's'}${wordStr}${ocrStr}${truncStr}`;
    }
    if (this.btnAttachFile) {
      this.btnAttachFile.classList.add('has-file');
    }
  }

  clearAttachedPdf() {
    this.pdfParseRequestId += 1;
    this.isPdfParsing = false;
    this.currentAttachedPdf = null;
    if (this.pdfPreviewStrip) {
      this.pdfPreviewStrip.style.display = 'none';
    }
    if (this.btnAttachFile && !this.currentAttachedImage) {
      this.btnAttachFile.classList.remove('has-file');
    }
  }

  async refreshAccessibilityStatus() {
    if (window.grauqueApi && window.grauqueApi.checkAccessibility) {
      const trusted = await window.grauqueApi.checkAccessibility(false);
      if (this.axStatusDesc) {
        if (trusted) {
          this.axStatusDesc.innerHTML = '<strong class="status-good">Granted</strong> — Double-tap Option is active everywhere.';
        } else {
          this.axStatusDesc.innerHTML = '<strong class="status-warn">Not enabled</strong> — Grant access in Privacy Settings for global double Option.';
        }
      }
    }
  }

  // Conversation Management
  loadConversations() {
    try {
      const saved = localStorage.getItem('grauque_conversations');
      if (saved) {
        this.conversations = JSON.parse(saved);
        // Sanitize historical conversations from oversized raw images
        if (Array.isArray(this.conversations)) {
          this.conversations.forEach(c => {
            if (Array.isArray(c.messages)) {
              c.messages.forEach(m => {
                if (m.imageUrl && m.imageUrl.length > 400000) {
                  m.imageUrl = null; // strip bloated historical raw images
                }
              });
            }
          });
        }
      }
    } catch (e) {
      this.conversations = [];
    }

    if (!Array.isArray(this.conversations)) {
      this.conversations = [];
    }

    if (this.conversations.length > 0) {
      this.setActiveConversation(this.conversations[0].id);
    } else {
      this.createNewConversation();
    }

    this.renderHistoryList();
  }

  saveConversations() {
    // Approval cards are transient UI state — never persisted.
    for (const chat of this.conversations || []) {
      for (const message of chat.messages || []) {
        if (message.pendingApproval) message.pendingApproval = null;
      }
    }
    const persist = () => localStorage.setItem('grauque_conversations', JSON.stringify(this.conversations));
    try {
      persist();
      return;
    } catch (e) {
      if (e?.name !== 'QuotaExceededError') {
        console.warn('Failed to save conversations:', e);
        return;
      }
    }

    // Documents can be large. If history hits the localStorage quota, release
    // the extracted text from the oldest chats first so the chats themselves
    // are never lost.
    const oldestFirst = [...this.conversations].sort(
      (a, b) => (a.updatedAt || a.createdAt || 0) - (b.updatedAt || b.createdAt || 0)
    );
    for (const chat of oldestFirst) {
      for (const message of chat.messages || []) {
        if (!message.pdf?.text) continue;
        message.pdf.text = '';
        message.pdf.textReleased = true;
        try {
          persist();
          return;
        } catch (_) {
          // Still over quota — release the next document.
        }
      }
    }
    console.warn('Failed to save conversations: local storage is full.');
  }

  createNewConversation() {
    const newChat = {
      id: 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      title: 'New Conversation',
      messages: [],
      // Chats made inside a project belong to it.
      projectId: this.settings?.activeProjectId || null,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    this.conversations.unshift(newChat);
    this.saveConversations();
    this.setActiveConversation(newChat.id);
    this.renderHistoryList();
    this.clearAttachedImage();
    this.clearAttachedPdf();
    this.chatInput?.focus();
  }

  setActiveConversation(id) {
    this.flushDraftSave();
    this.declineApproval();
    this.activeConversationId = id;
    this.stateStore?.setLastChat(id);
    const chat = this.conversations.find(c => c.id === id);
    if (!chat) return;

    // A project chat always carries its folder with it. This restores the
    // workspace even when the app was closed from the All chats view.
    this.syncProjectWorkspaceForChat(chat);

    // Attachments belong to the composer draft, not the next chat.
    this.clearAttachedImage();
    this.clearAttachedPdf();
    this.hideSelectionToolbar();
    this.inputHistoryIndex = -1;
    this.inputHistoryDraft = null;
    this.closeSlashMenu();
    this.closeCanvas();
    this.canvasFiles = [];
    for (const m of chat.messages || []) {
      for (const f of m.agentFiles || []) {
        if (!this.canvasFiles.includes(f)) this.canvasFiles.push(f);
      }
    }
    this.renderMessages(chat.messages);
    // A run still streaming in this chat picks its row back up.
    this.mountActiveRunUI();
    this.renderHistoryList();
    this.updateNavButtons();

    // A half-typed message survives chat switches and app restarts.
    if (this.chatInput) {
      this.chatInput.value = this.stateStore ? this.stateStore.loadDraft(id) : '';
      this.chatInput.style.height = 'auto';
      if (this.chatInput.value) {
        this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 200) + 'px';
      }
    }
  }

  // Step through conversations with the sidebar arrows.
  sortedConversations() {
    return [...this.conversations].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
  }

  navigateChat(direction) {
    const sorted = this.sortedConversations();
    if (sorted.length === 0) return;
    const currentIndex = sorted.findIndex(chat => chat.id === this.activeConversationId);
    const nextIndex = currentIndex + direction;
    if (currentIndex === -1 || nextIndex < 0 || nextIndex >= sorted.length) return;
    this.setActiveConversation(sorted[nextIndex].id);
  }

  updateNavButtons() {
    const sorted = this.sortedConversations();
    const currentIndex = sorted.findIndex(chat => chat.id === this.activeConversationId);
    if (this.btnNavBack) {
      this.btnNavBack.disabled = currentIndex <= 0;
    }
    if (this.btnNavFwd) {
      this.btnNavFwd.disabled = currentIndex === -1 || currentIndex >= sorted.length - 1;
    }
  }

  deleteConversation(id, event) {
    if (event) event.stopPropagation();
    // Deleting the chat a run belongs to must not leave a write pending.
    if (this.activeRun?.chatId === id) this.declineApproval();
    this.conversations = this.conversations.filter(c => c.id !== id);
    this.stateStore?.clearAllForChat(id);
    this.saveConversations();
    if (this.activeConversationId === id) {
      if (this.conversations.length > 0) {
        this.setActiveConversation(this.conversations[0].id);
      } else {
        this.createNewConversation();
      }
    } else {
      this.renderHistoryList();
    }
  }

  // --- Projects: coding work has a home -------------------------------------

  activeProject() {
    const id = this.settings?.activeProjectId || '';
    if (!id) return null;
    return (this.settings.projects || []).find(p => p.id === id) || null;
  }

  projectForChat(chat) {
    const id = chat?.projectId;
    if (!id) return null;
    return (this.settings?.projects || []).find(p => p.id === id) || null;
  }

  // Keep the saved workspace and active project in step with the open chat.
  // Returns true when the stored project/workspace changed.
  syncProjectWorkspaceForChat(chat, { save = true } = {}) {
    const project = this.projectForChat(chat);
    if (!project || !project.path) return false;
    const nextWorkspace = project.branch ? `${project.path}/${project.branch}` : project.path;
    if (this.settings.activeProjectId === project.id && this.settings.agentWorkspace === nextWorkspace) {
      return false;
    }
    this.settings.activeProjectId = project.id;
    this.settings.agentWorkspace = nextWorkspace;
    this.renderAgentControls();
    if (save && window.grauqueApi?.saveSettings) {
      window.grauqueApi.saveSettings(this.settings);
    }
    return true;
  }

  setSidebarTab(tab) {
    const selected = tab === 'projects' ? 'projects' : 'chats';
    this.sidebarTabs.forEach((button) => {
      const active = button.getAttribute('data-sidebar-tab') === selected;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    if (this.chatHistoryList) this.chatHistoryList.hidden = selected === 'projects';
    if (this.projectsList) this.projectsList.hidden = selected !== 'projects';
    if (selected === 'projects') this.renderProjectsList();
    this.sidebarTabsController?.sync(selected);
  }

  renderProjectsList() {
    if (!this.projectsList) return;
    const projects = this.settings?.projects || [];
    const activeId = this.settings?.activeProjectId || '';
    this.projectsList.replaceChildren();

    const newRow = document.createElement('button');
    newRow.type = 'button';
    newRow.className = 'project-new-btn';
    newRow.innerHTML = `
      ${window.Iconly.svg('plus', { size: 13 })}
      <span>New project</span>
    `;
    this.projectsList.appendChild(newRow);

    if (projects.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = 'A project is a folder the agent works in, with its own chats.';
      this.projectsList.appendChild(empty);
      return;
    }

    for (const project of projects) {
      const chats = this.conversations.filter(chat => chat.projectId === project.id).length;
      const row = document.createElement('div');
      row.className = 'project-row' + (project.id === activeId ? ' active' : '');
      row.setAttribute('data-project-id', project.id);
      row.innerHTML = `
        ${window.Iconly.svg('folder', { size: 15, className: 'project-icon' })}
        <span class="project-text">
          <span class="project-name">${this.escapeHtml(project.name || 'Project')}</span>
          <span class="project-path">${this.escapeHtml(project.path || '')}</span>
          <span class="project-count">${chats} chat${chats === 1 ? '' : 's'}</span>
        </span>
        <button class="project-delete-btn" data-project-id="${this.escapeHtml(project.id)}" title="Remove project">&times;</button>
      `;
      this.projectsList.appendChild(row);
    }
  }

  async createProject() {
    if (!window.grauqueApi?.agentPickWorkspace) return;
    const result = await window.grauqueApi.agentPickWorkspace();
    const picked = result && result.ok ? result.value : null;
    if (!picked) return;
    if (!Array.isArray(this.settings.projects)) this.settings.projects = [];
    const project = {
      id: 'proj_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      name: (picked.split('/').pop() || 'Project'),
      path: picked,
      branches: [],
      branch: '',
      createdAt: Date.now()
    };
    this.settings.projects.push(project);
    await this.activateProject(project.id, { saveList: true });
    this.renderProjectsList();
  }

  async activateProject(projectId, { saveList = false } = {}) {
    const project = (this.settings.projects || []).find(p => p.id === projectId);
    if (!project) return;
    if (!Array.isArray(project.branches)) project.branches = [];
    this.settings.activeProjectId = project.id;
    this.applyBranch(project);
    if (saveList && window.grauqueApi) {
      await window.grauqueApi.saveSettings(this.settings);
    } else if (window.grauqueApi) {
      window.grauqueApi.saveSettings(this.settings);
    }
    this.renderAgentControls();
    this.setSidebarTab('chats');
    this.renderHistoryList();
  }

  async exitProject() {
    this.settings.activeProjectId = '';
    this.settings.agentWorkspace = '';
    if (window.grauqueApi) await window.grauqueApi.saveSettings(this.settings);
    this.renderAgentControls();
    this.renderHistoryList();
  }

  deleteProject(projectId) {
    const project = (this.settings.projects || []).find(p => p.id === projectId);
    if (!project) return;
    this.confirmAction({
      title: 'Remove project?',
      message: `“${project.name}” leaves the sidebar. The folder and its files stay on disk.`,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        this.settings.projects = this.settings.projects.filter(p => p.id !== projectId);
        if (this.settings.activeProjectId === projectId) {
          this.settings.activeProjectId = '';
          this.settings.agentWorkspace = '';
        }
        if (window.grauqueApi) await window.grauqueApi.saveSettings(this.settings);
        this.renderAgentControls();
        this.renderProjectsList();
        this.renderHistoryList();
      }
    });
  }

  // --- Branches: subfolders inside the project -------------------------------

  closeBranchPop() {
    if (!this.branchPop) return;
    this.branchPop.classList.remove('open');
    this.branchPop.hidden = true;
    this.branchSelectBtn?.setAttribute('aria-expanded', 'false');
    this.cancelBranchInput();
  }

  cancelBranchInput() {
    if (this.branchNewRow) this.branchNewRow.hidden = true;
    if (this.branchNewBtn) this.branchNewBtn.hidden = false;
    if (this.branchNewInput) this.branchNewInput.value = '';
  }

  renderBranchControls() {
    const project = this.activeProject();
    if (this.branchSelect) this.branchSelect.hidden = !project;
    if (!project) return;
    if (this.branchSelectLabel) {
      this.branchSelectLabel.textContent = project.branch || 'main';
    }
  }

  applyBranch(project) {
    if (!project) return;
    this.settings.agentWorkspace = project.branch
      ? `${project.path}/${project.branch}`
      : project.path;
  }

  renderBranchRows() {
    if (!this.branchPopRows) return;
    const project = this.activeProject();
    if (!project) return;
    const branches = Array.isArray(project.branches) ? project.branches : [];
    const active = project.branch || '';
    this.branchPopRows.replaceChildren();

    const branchCheck = window.Iconly.svg('tick-square', { size: 14, className: 'branch-check-icon' });
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'workspace-menu-row branch-row' + (active === '' ? ' selected' : '');
    main.setAttribute('data-branch', '');
    main.innerHTML = `<span class="workspace-menu-name">main</span><span class="workspace-menu-sub">The project folder itself</span>${active === '' ? branchCheck : ''}`;
    this.branchPopRows.appendChild(main);

    for (const name of branches) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'workspace-menu-row branch-row' + (active === name ? ' selected' : '');
      row.setAttribute('data-branch', name);
      row.innerHTML = `<span class="workspace-menu-name">${this.escapeHtml(name)}</span>${active === name ? branchCheck : ''}`;
      this.branchPopRows.appendChild(row);
    }
  }

  async selectBranch(name) {
    const project = this.activeProject();
    if (!project) return;
    project.branch = name || '';
    this.applyBranch(project);
    if (window.grauqueApi) await window.grauqueApi.saveSettings(this.settings);
    this.renderAgentControls();
  }

  async createBranchFromInput() {
    const project = this.activeProject();
    const raw = (this.branchNewInput?.value || '').trim();
    if (!project || !raw) return;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(raw)) {
      this.showToast('Branch names use letters, numbers, dots, dashes.');
      return;
    }
    if (!Array.isArray(project.branches)) project.branches = [];
    if (raw !== 'main' && !project.branches.includes(raw)) project.branches.push(raw);
    if (window.grauqueApi?.agentMkdir) {
      try {
        await window.grauqueApi.agentMkdir(raw);
      } catch (_) {
        // The folder appears on the first write either way.
      }
    }
    this.closeBranchPop();
    project.branch = raw;
    this.applyBranch(project);
    if (window.grauqueApi) await window.grauqueApi.saveSettings(this.settings);
    this.renderAgentControls();
    this.showToast(`Branch “${raw}” ready`);
  }

  renderHistoryList() {
    if (!this.chatHistoryList) return;
    this.closeHistoryMenu();

    const project = this.activeProject();
    let filtered = this.conversations;
    if (project) {
      // Inside a project: only its chats, plus a way back to everything.
      filtered = this.conversations.filter(chat => chat.projectId === project.id);
    }
    if (this.searchFilterQuery && this.searchFilterQuery.trim()) {
      const q = this.searchFilterQuery.trim().toLowerCase();
      filtered = filtered.filter(chat => {
        if (chat.title && chat.title.toLowerCase().includes(q)) return true;
        if (Array.isArray(chat.messages) && chat.messages.some(m => m.content && typeof m.content === 'string' && m.content.toLowerCase().includes(q))) return true;
        return false;
      });
    }

    const sorted = [...filtered].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });

    this.chatHistoryList.replaceChildren();

    if (project) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'project-back-row';
      back.innerHTML = `
        ${window.Iconly.svg('arrow-left', { size: 13 })}
        <span>All chats</span>
      `;
      back.addEventListener('click', () => this.exitProject());
      this.chatHistoryList.appendChild(back);
    }

    if (sorted.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'history-empty';
      emptyEl.textContent = this.searchFilterQuery ? 'No matching chats' : (project ? 'No chats in this project yet' : 'No chats yet');
      this.chatHistoryList.appendChild(emptyEl);
      return;
    }

    if (this.searchFilterQuery && this.searchFilterQuery.trim()) {
      this.appendHistoryGroup('Results', sorted, false);
      return;
    }

    const pinned = sorted.filter(chat => chat.pinned);
    const rest = sorted.filter(chat => !chat.pinned);
    if (pinned.length) this.appendHistoryGroup('Pinned', pinned, true);
    this.appendHistoryGroup('Chats', rest, false);
  }

  appendHistoryGroup(title, chats, isPinned) {
    if (!chats.length) return;
    const heading = document.createElement('div');
    heading.className = 'history-section-title';
    heading.innerHTML = isPinned
      ? `${window.Iconly.svg('bookmark', { size: 11 })}<span>${title}</span>`
      : `<span>${title}</span>`;
    this.chatHistoryList.appendChild(heading);
    chats.forEach(chat => this.chatHistoryList.appendChild(this.createHistoryItem(chat)));
  }

  createHistoryItem(chat) {
    const item = document.createElement('div');
    item.className = 'history-item' + (chat.id === this.activeConversationId ? ' active' : '') + (chat.pinned ? ' pinned' : '');
    item.innerHTML = `
      <span class="history-title" id="title-${chat.id}" title="${this.escapeHtml(chat.title)}">${this.escapeHtml(chat.title)}</span>
      ${chat.pinned ? window.Iconly.svg('bookmark', { size: 11, className: 'history-pin-mark', ariaLabel: 'Pinned' }) : ''}
      <button class="history-menu-btn" type="button" aria-haspopup="menu" aria-label="Chat options">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle>
        </svg>
      </button>
    `;

    item.addEventListener('click', (e) => {
      if (e.target.closest('.history-menu-btn') || e.target.closest('.history-rename-input')) return;
      this.setActiveConversation(chat.id);
    });

    const titleSpan = item.querySelector(`#title-${chat.id}`);
    titleSpan?.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.startInlineRename(chat, titleSpan);
    });

    item.querySelector('.history-menu-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openHistoryMenu(chat, e.currentTarget, item);
    });

    return item;
  }

  openHistoryMenu(chat, anchor, item) {
    this.closeHistoryMenu();
    const menu = document.createElement('div');
    menu.className = 'history-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
      <button type="button" role="menuitem" data-action="pin">
        ${window.Iconly.svg('bookmark', { size: 14 })}
        <span>${chat.pinned ? 'Unpin' : 'Pin'}</span>
      </button>
      <button type="button" role="menuitem" data-action="rename">
        ${window.Iconly.svg('edit', { size: 14 })}
        <span>Rename</span>
      </button>
      <div class="history-menu-sep"></div>
      <button type="button" role="menuitem" data-action="delete" class="danger">
        ${window.Iconly.svg('delete', { size: 14 })}
        <span>Delete</span>
      </button>
    `;

    document.body.appendChild(menu);
    const rect = anchor.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const left = Math.max(10, Math.min(rect.left, window.innerWidth - menuRect.width - 10));
    const top = Math.max(10, Math.min(rect.bottom + 6, window.innerHeight - menuRect.height - 10));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    requestAnimationFrame(() => menu.classList.add('visible'));

    menu.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      this.closeHistoryMenu();
      if (action === 'pin') {
        chat.pinned = !chat.pinned;
        this.saveConversations();
        this.renderHistoryList();
      } else if (action === 'rename') {
        this.startInlineRename(chat, item.querySelector(`#title-${chat.id}`));
      } else if (action === 'delete') {
        this.confirmAction({
          title: 'Delete chat?',
          message: `“${chat.title || 'This chat'}” will be removed from this Mac. This can’t be undone.`,
          confirmLabel: 'Delete',
          onConfirm: () => this.deleteConversation(chat.id)
        });
      }
    });

    const closeOnOutside = (e) => {
      if (!menu.contains(e.target)) this.closeHistoryMenu();
    };
    const closeOnEscape = (e) => {
      if (e.key === 'Escape') this.closeHistoryMenu();
    };
    setTimeout(() => document.addEventListener('mousedown', closeOnOutside), 0);
    document.addEventListener('keydown', closeOnEscape);
    this._historyMenuCleanup = () => {
      document.removeEventListener('mousedown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
    this.historyMenuEl = menu;
  }

  closeHistoryMenu() {
    if (!this.historyMenuEl) return;
    this._historyMenuCleanup?.();
    this._historyMenuCleanup = null;
    this.historyMenuEl.remove();
    this.historyMenuEl = null;
  }

  startInlineRename(chat, titleSpan) {
    if (!titleSpan) return;
    const oldTitle = chat.title;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'history-rename-input';
    input.value = oldTitle;

    // Enter commits and rebuilds the list, which removes the focused input
    // and fires blur synchronously. Without this guard that nested blur
    // commit rebuilds the list a second time mid-removal and throws.
    let renameSettled = false;
    const commitRename = () => {
      if (renameSettled) return;
      renameSettled = true;
      const val = input.value.trim();
      chat.title = val || oldTitle;
      chat.updatedAt = Date.now();
      this.saveConversations();
      this.renderHistoryList();
    };

    const cancelRename = () => {
      if (renameSettled) return;
      renameSettled = true;
      this.renderHistoryList();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitRename();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelRename();
      }
    });

    input.addEventListener('blur', () => {
      commitRename();
    });

    titleSpan.replaceWith(input);
    input.focus();
    input.select();
  }

  renderMessages(messages) {
    this.hideSelectionToolbar();
    this.studentStudio?.stopAudioOverview?.();
    this.stopSpeaking();
    this.messagesContainer.innerHTML = '';
    const isEmpty = !messages || messages.length === 0;
    document.body.classList.toggle('state-welcome', isEmpty);
    if (isEmpty) return;

    messages.forEach((msg, idx) => {
      const precedingUserText = [...messages.slice(0, idx)]
        .reverse()
        .find(previous => previous.role === 'user' && typeof previous.content === 'string')
        ?.content || '';
      this.appendMessageElement(msg, idx, precedingUserText);
    });

    this.scrollToBottom();
    this.updateScrollAnchor();
  }

  appendMessageElement(msg, idx, precedingUserText = '') {
    document.body.classList.remove('state-welcome');
    const row = document.createElement('div');
    row.className = `message-row ${msg.role}`;
    row.id = `msg-${idx}`;

    if (msg.role === 'user') {
      let imageHtml = '';
      if (msg.imageUrl) {
        const safeImageUrl = this.sanitizeAttachedImageUrl(msg.imageUrl);
        if (safeImageUrl) {
          imageHtml = `<img src="${this.escapeHtml(safeImageUrl)}" class="msg-attached-image" alt="Attached image" />`;
        }
      }
      let pdfHtml = '';
      if (msg.pdf) {
        const canOpen = Boolean(msg.pdf.sourcePath);
        const openAttrs = canOpen
          ? ` data-pdf-path="${this.escapeHtml(msg.pdf.sourcePath)}" role="button" tabindex="0" title="Open in Preview"`
          : '';
        const pdfGlyph = window.FileIcons
          ? window.FileIcons.svgFor(msg.pdf.sourcePath || msg.pdf.title || 'document.pdf')
          : window.Iconly.svg('document', { size: 15 });
        pdfHtml = `
          <div class="msg-attached-pdf${canOpen ? ' is-openable' : ''}"${openAttrs}>
            ${pdfGlyph}
            <span class="msg-pdf-name">${this.escapeHtml(msg.pdf.title || 'Document.pdf')}</span>
            <span class="msg-pdf-pages">(${msg.pdf.totalPages || 1} pg${msg.pdf.totalPages === 1 ? '' : 's'})</span>
          </div>
        `;
      }

      row.innerHTML = `
        <div class="user-bubble-container" id="user-container-${idx}">
          <div class="user-bubble" id="user-bubble-${idx}">
            ${imageHtml}
            ${pdfHtml}
            <div class="user-text" id="user-text-${idx}">${this.escapeHtml(msg.content)}</div>
          </div>
          <div class="user-actions-bar">
            <button class="msg-action-btn btn-edit-user" data-idx="${idx}" title="Edit prompt">
              ${window.Iconly.svg('edit', { size: 12 })}
              <span>Edit</span>
            </button>
            <button class="msg-action-btn btn-copy-user" data-idx="${idx}" title="Copy prompt">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
              <span>Copy</span>
            </button>
          </div>
        </div>
      `;

      const editBtn = row.querySelector('.btn-edit-user');
      editBtn?.addEventListener('click', () => this.handleEditUserMessage(idx));

      const copyBtn = row.querySelector('.btn-copy-user');
      copyBtn?.addEventListener('click', () => {
        window.grauqueApi?.copyToClipboard?.(msg.content);
        const span = copyBtn.querySelector('span');
        if (span) span.textContent = 'Copied!';
        setTimeout(() => { if (span) span.textContent = 'Copy'; }, 1800);
      });
    } else {
      let reasoningHtml = '';
      if (msg.reasoning && msg.reasoning.trim()) {
        reasoningHtml = `
          <details class="reasoning-details disclosure" data-disclosure>
            <summary aria-expanded="false">Thought for a moment${this.disclosureIndicator()}</summary>
            <div class="reasoning-content">${this.escapeHtml(msg.reasoning)}</div>
          </details>
        `;
      }

      const isLiveStreamingRow = Boolean(
        this.activeRun &&
        this.activeRun.chatId === this.activeConversationId &&
        idx === this.activeRun.assistantIndex
      );
      const formattedContent = this.mdRenderer.render(this.stripStructuredBlocks(msg.content));

      row.innerHTML = `
        <div class="assistant-container">
          <div class="assistant-content-wrapper">
            <div id="reasoning-wrapper-${idx}">${reasoningHtml}</div>
            <div class="assistant-body" id="body-${idx}">${formattedContent}${isLiveStreamingRow ? '<span class="typing-cursor"></span>' : ''}</div>
            ${isLiveStreamingRow ? '' : `<div class="assistant-actions-bar" id="actions-${idx}">
              ${msg.truncated ? `<button class="msg-action-btn btn-continue-response" data-idx="${idx}" title="Continue the response that reached its output limit"><span>Continue</span></button>` : ''}
              <button class="msg-action-btn btn-copy-response" data-idx="${idx}" title="Copy response">
                <span>Copy</span>
              </button>
              <button class="msg-action-btn btn-speak-response" data-idx="${idx}" title="Read aloud">
                <span>Read</span>
              </button>
              <button class="msg-action-btn btn-retry-response" data-idx="${idx}" title="Regenerate this response">
                <span>Retry</span>
              </button>
            </div>`}
          </div>
        </div>
      `;

      if (isLiveStreamingRow) {
        this.messagesContainer.appendChild(row);
        return;
      }

      this.wireAssistantActionButtons(row, idx, msg);
      this.renderMessageTiming(row, msg);
      this.renderSourcesUI(row, msg, idx);

      // A finished agent run keeps its step list under the answer.
      if (Array.isArray(msg.activity) && msg.activity.length > 0) {
        this.renderAgentActivity(msg, idx);
      }

      // A quiz lives in the side panel; chat keeps a quiet launcher for it.
      const quizData = this.quizManager.extractQuizData(msg.content);
      if (quizData) {
        const bodyEl = row.querySelector(`#body-${idx}`);
        this.renderQuizLauncher(bodyEl, quizData, `open-quiz-${idx}`);
      }

      // Check for structured flashcard deck
      const flashcardData = this.studentStudio.extractFlashcardData(msg.content);
      if (flashcardData) {
        const bodyEl = row.querySelector(`#body-${idx}`);
        const flashcardWidget = this.studentStudio.createFlashcardWidget(flashcardData, `flashcard-widget-${idx}`);
        if (flashcardWidget) bodyEl.appendChild(flashcardWidget);
      }

      // An audio overview is requested in chat, so the player belongs here.
      const isAudioOverview = Boolean(msg.isAudioOverview) ||
        this.wantsAudioOverview(precedingUserText) ||
        this.looksLikeAudioOverview(msg.content);
      if (isAudioOverview && !quizData && !flashcardData) {
        const bodyEl = row.querySelector(`#body-${idx}`);
        const audioWidget = this.studentStudio.createAudioOverviewWidget(
          msg.audioTitle || this.audioOverviewTitle(precedingUserText),
          msg.content,
          `audio-widget-${idx}`
        );
        if (audioWidget && bodyEl) bodyEl.replaceChildren(audioWidget);
      }

      const bodyEl = row.querySelector(`#body-${idx}`);
      if (bodyEl && !isAudioOverview) this.decorateCitations(bodyEl, msg.sources);

      // Code gets the quiz treatment: a quiet Open row, not a sidebar that
      // jumps out on its own.
      if (bodyEl && !isAudioOverview && !quizData) {
        this.renderCodeLauncher(bodyEl, msg, idx);
      }
    }

    this.messagesContainer.appendChild(row);
  }

  stripStructuredBlocks(text) {
    return String(text || '')
      .replace(/```(?:quiz-json|flashcard-json)\s*[\s\S]*?```/gi, '')
      .replace(/```json\s*[\s\S]*?```/gi, (block) => (
        /"(?:questions|cards)"\s*:/.test(block) ? '' : block
      ))
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  sourceDomain(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (_) {
      return String(url || '').replace(/^https?:\/\//i, '').split('/')[0] || 'Source';
    }
  }

  renderSourcesUI(row, msg, idx) {
    if (!row || !Array.isArray(msg.sources) || msg.sources.length === 0) return;
    if (row.querySelector(`#sources-panel-${idx}`)) return;
    const actions = row.querySelector(`#actions-${idx}`);
    const wrapper = row.querySelector('.assistant-content-wrapper');
    if (!actions || !wrapper) return;

    const sources = msg.sources.filter(source => source && source.url);
    if (!sources.length) return;

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'msg-action-btn sources-toggle-btn';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = `
      ${window.Iconly.svg('earth', { size: 13 })}
      <span>Sources</span>
      <span class="sources-count">${sources.length}</span>
    `;

    const panel = document.createElement('div');
    panel.className = 'sources-panel';
    panel.id = `sources-panel-${idx}`;
    panel.hidden = true;
    panel.innerHTML = `
      <div class="sources-panel-head">
        <span>Sources</span>
        <span class="sources-panel-query">${this.escapeHtml(msg.webQuery || '')}</span>
      </div>
      <div class="sources-list">
        ${sources.map((source, i) => `
          <a class="source-row" href="${this.escapeHtml(source.url)}" title="${this.escapeHtml(source.title || source.url)}">
            <span class="source-index">${i + 1}</span>
            <span class="source-copy">
              <span class="source-title">${this.escapeHtml(source.title || this.sourceDomain(source.url))}</span>
              <span class="source-domain">${this.escapeHtml(this.sourceDomain(source.url))}</span>
            </span>
            <svg class="source-open-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
              <polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
          </a>
        `).join('')}
      </div>
    `;

    toggle.addEventListener('click', () => {
      const open = panel.hidden;
      panel.hidden = !open;
      toggle.classList.toggle('active', open);
      toggle.setAttribute('aria-expanded', String(open));
    });

    wrapper.insertBefore(toggle, actions);
    wrapper.insertBefore(panel, actions);
  }

  decorateCitations(container, sources) {
    if (!container || !Array.isArray(sources) || sources.length === 0) return;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        if (!/\[\d+\]/.test(node.nodeValue || '')) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('a, code, pre, button, .katex, .sources-panel, .hidden-structured-data')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    textNodes.forEach(node => {
      const fragment = document.createDocumentFragment();
      const parts = String(node.nodeValue).split(/(\[\d+\])/g);
      parts.forEach(part => {
        const match = part.match(/^\[(\d+)\]$/);
        const index = match ? Number(match[1]) : 0;
        if (index >= 1 && index <= sources.length && sources[index - 1]?.url) {
          const link = document.createElement('a');
          link.className = 'cite-pill';
          link.href = sources[index - 1].url;
          link.title = sources[index - 1].title || sources[index - 1].url;
          link.setAttribute('aria-label', `Source ${index}: ${sources[index - 1].title || sources[index - 1].url}`);
          link.textContent = String(index);
          fragment.appendChild(link);
        } else {
          fragment.appendChild(document.createTextNode(part));
        }
      });
      node.replaceWith(fragment);
    });
  }

  wireAssistantActionButtons(row, idx, msg) {
    const copyBtn = row.querySelector(`.btn-copy-response[data-idx="${idx}"]`);
    copyBtn?.addEventListener('click', () => {
      window.grauqueApi?.copyToClipboard?.(msg.content);
      const span = copyBtn.querySelector('span');
      if (span) span.textContent = 'Copied!';
      setTimeout(() => { if (span) span.textContent = 'Copy'; }, 1800);
    });

    const speakBtn = row.querySelector(`.btn-speak-response[data-idx="${idx}"]`);
    speakBtn?.addEventListener('click', () => {
      this.toggleSpeakMessage(msg.content, idx, speakBtn);
    });

    const retryBtn = row.querySelector(`.btn-retry-response[data-idx="${idx}"]`);
    retryBtn?.addEventListener('click', () => {
      this.handleRetryResponse(idx);
    });

    const exportBtn = row.querySelector(`.btn-export-response[data-idx="${idx}"]`);
    exportBtn?.addEventListener('click', () => {
      this.exportSingleMessage(msg);
    });

    const continueBtn = row.querySelector(`.btn-continue-response[data-idx="${idx}"]`);
    continueBtn?.addEventListener('click', () => {
      if (this.isGenerating || !msg.truncated) return;
      const chat = this.conversations.find(conversation => conversation.id === this.activeConversationId);
      if (!chat || idx !== chat.messages.length - 1) {
        this.showToast('Continue is available for the latest response only.');
        return;
      }
      this.continueResponseTarget = idx;
      this.chatInput.value = 'Continue your previous response from exactly where it ended. Do not repeat completed text. Keep the same format and finish any incomplete JSON or code block.';
      this.handleSend();
    });
  }

  renderAssistantActionBar(row, idx, msg) {
    let actionsEl = row.querySelector(`#actions-${idx}`);
    if (!actionsEl) {
      const wrapper = row.querySelector('.assistant-content-wrapper');
      if (wrapper) {
        actionsEl = document.createElement('div');
        actionsEl.className = 'assistant-actions-bar';
        actionsEl.id = `actions-${idx}`;
        wrapper.appendChild(actionsEl);
      }
    }
    if (actionsEl) {
      actionsEl.innerHTML = `
        ${msg.truncated ? `<button class="msg-action-btn btn-continue-response" data-idx="${idx}" title="Continue the response that reached its output limit"><span>Continue</span></button>` : ''}
        <button class="msg-action-btn btn-copy-response" data-idx="${idx}" title="Copy response">
          <span>Copy</span>
        </button>
        <button class="msg-action-btn btn-speak-response" data-idx="${idx}" title="Read aloud">
          <span>Read</span>
        </button>
        <button class="msg-action-btn btn-retry-response" data-idx="${idx}" title="Regenerate this response">
          <span>Retry</span>
        </button>
      `;
      this.wireAssistantActionButtons(row, idx, msg);
      this.renderMessageTiming(row, msg);
    }
  }

  async toggleSpeakMessage(text, idx, btn) {
    const wasPlaying = this.activeSpeakingIndex === idx && this.speechAudio && !this.speechAudio.paused;
    this.stopSpeaking();
    if (wasPlaying) return;

    if (!window.grauqueApi?.synthesizeSpeech) {
      this.showToast('Read aloud is available in the desktop app.');
      return;
    }

    const requestId = ++this.speechRequestId;
    const label = btn.querySelector('span');
    btn.classList.add('speaking');
    btn.disabled = true;
    if (label) label.textContent = 'Preparing…';

    try {
      const result = await window.grauqueApi.synthesizeSpeech({ text });
      if (requestId !== this.speechRequestId) return;
      if (!result?.success || !result.dataUrl) {
        throw new Error(result?.error || 'Could not prepare audio.');
      }

      const audio = new Audio(result.dataUrl);
      this.speechAudio = audio;
      this.activeSpeakingIndex = idx;

      const reset = () => {
        if (this.speechAudio === audio) {
          this.speechAudio = null;
          this.activeSpeakingIndex = null;
        }
        btn.classList.remove('speaking');
        btn.disabled = false;
        if (label) label.textContent = 'Read';
      };

      audio.onended = reset;
      audio.onerror = reset;
      audio.onplay = () => {
        btn.classList.add('speaking');
        btn.disabled = false;
        if (label) label.textContent = 'Stop';
      };
      this._speechReset = reset;

      await audio.play();
    } catch (err) {
      if (requestId !== this.speechRequestId) return;
      btn.classList.remove('speaking');
      btn.disabled = false;
      if (label) label.textContent = 'Read';
      this.showToast('Could not read this aloud.');
    }
  }

  stopSpeaking() {
    this.speechRequestId++;
    if (this.speechAudio) {
      try {
        this.speechAudio.pause();
        this.speechAudio.src = '';
      } catch (_) {
        // The audio element may already be gone.
      }
      this.speechAudio = null;
    }
    this.activeSpeakingIndex = null;
    this._speechReset = null;
    document.querySelectorAll('.btn-speak-response').forEach(button => {
      button.classList.remove('speaking');
      button.disabled = false;
      const label = button.querySelector('span');
      if (label) label.textContent = 'Read';
    });
  }

  async handleRetryResponse(assistantIndex) {
    if (this.isGenerating) return;
    const chat = this.conversations.find(c => c.id === this.activeConversationId);
    if (!chat || assistantIndex <= 0 || assistantIndex >= chat.messages.length) return;

    chat.messages = chat.messages.slice(0, assistantIndex);
    this.saveConversations();
    this.renderMessages(chat.messages);

    await this.runGenerationForChat(chat);
  }

  handleEditUserMessage(userIndex) {
    const chat = this.conversations.find(c => c.id === this.activeConversationId);
    if (!chat || !chat.messages[userIndex]) return;

    const userMsg = chat.messages[userIndex];
    const container = document.getElementById(`user-container-${userIndex}`);
    if (!container) return;

    container.innerHTML = `
      <div class="user-inline-edit-box">
        <textarea class="user-inline-edit-textarea" id="inline-edit-${userIndex}">${this.escapeHtml(userMsg.content)}</textarea>
        <div class="user-inline-edit-actions">
          <button class="btn-inline-cancel" id="btn-cancel-edit-${userIndex}">Cancel</button>
          <button class="btn-inline-submit" id="btn-submit-edit-${userIndex}">Save & Submit</button>
        </div>
      </div>
    `;

    const textarea = container.querySelector(`#inline-edit-${userIndex}`);
    const cancelBtn = container.querySelector(`#btn-cancel-edit-${userIndex}`);
    const submitBtn = container.querySelector(`#btn-submit-edit-${userIndex}`);

    textarea?.focus();
    textarea?.setSelectionRange(textarea.value.length, textarea.value.length);

    cancelBtn?.addEventListener('click', () => {
      this.renderMessages(chat.messages);
    });

    submitBtn?.addEventListener('click', async () => {
      const newText = textarea.value.trim();
      if (!newText) return;

      userMsg.content = newText;
      chat.messages = chat.messages.slice(0, userIndex + 1);
      this.saveConversations();
      this.renderMessages(chat.messages);

      await this.runGenerationForChat(chat);
    });
  }

  exportSingleMessage(msg) {
    const text = `# Response from Grauque (${msg.model || 'Groq'})\n\n${msg.content}\n\n---\n*Generated by Grauque on ${new Date(msg.timestamp || Date.now()).toLocaleString()}*`;
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `grauque-response-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.showToast('Response saved as Markdown');
  }

  showToast(message, options = {}) {
    if (typeof window.ToastStack === 'function') {
      if (!this.toastStack) {
        this.toastStack = new window.ToastStack({
          container: document.getElementById('toast-stack')
        });
      }
      this.toastStack.show(message, options);
      return;
    }
    let toast = document.getElementById('grauque-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'grauque-toast';
      toast.className = 'grauque-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, 2400);
  }

  handleQuickBoxPrompt(prompt) {
    if (this.isGenerating || this.isPdfParsing) {
      this.showToast('Finish the current reply or document before starting a quick prompt.');
      return;
    }
    let activeChat = this.conversations.find(c => c.id === this.activeConversationId);
    if (!activeChat || (activeChat.messages && activeChat.messages.length > 0)) {
      this.createNewConversation();
      activeChat = this.conversations.find(c => c.id === this.activeConversationId);
    }

    this.chatInput.value = prompt;
    this.handleSend();
  }

  async handleSend() {
    let text = this.chatInput.value.trim();
    const attachedImage = this.currentAttachedImage;
    const attachedPdf = this.currentAttachedPdf;

    this.closeSlashMenu();
    if ((!text && !attachedImage && !attachedPdf) || this.isGenerating) return;
    if (this.isPdfParsing) {
      this.showToast('Still reading the document — one moment.');
      return;
    }

    // Slash commands typed in full run their action right here.
    const bareCommand = text.match(/^\/(new|folder|browse)$/i);
    if (bareCommand && !attachedImage && !attachedPdf) {
      this.chatInput.value = '';
      this.chatInput.style.height = 'auto';
      this.runSlashAction(bareCommand[1].toLowerCase());
      return;
    }

    if (/^\/quiz$/i.test(text) && !attachedImage && !attachedPdf) {
      this.chatInput.value = '';
      this.chatInput.style.height = 'auto';
      this.openQuizSetup('', '');
      return;
    }

    // /quiz, /flashcards, /audio, /search expand into the phrasing the
    // skills already understand.
    text = this.expandSlashPrompt(text);

    // A quiz request opens the setup popup — questions and difficulty first.
    if (!this.quizPromptComposed && text && !attachedImage && !attachedPdf && this.isQuizRequest(text)) {
      this.openQuizSetup(this.extractQuizTopic(text), text);
      return;
    }
    this.quizPromptComposed = false;

    const apiKey = (this.settings.apiKey || '').trim();
    if (!apiKey) {
      this.continueResponseTarget = null;
      this.openSettings();
      this.showToast('Add your Groq API key in Settings to begin.');
      requestAnimationFrame(() => this.settingApiKey?.focus());
      return;
    }

    this.flushDraftSave({ save: false });
    this.chatInput.value = '';
    this.chatInput.style.height = 'auto';
    this.inputHistoryIndex = -1;
    this.inputHistoryDraft = null;
    this.stateStore?.clearDraft(this.activeConversationId);
    this.clearAttachedImage();
    this.clearAttachedPdf();

    let chat = this.conversations.find(c => c.id === this.activeConversationId);
    if (!chat) {
      this.createNewConversation();
      chat = this.conversations.find(c => c.id === this.activeConversationId);
    }

    if (chat.messages.length === 0) {
      let titleSource = text;
      if (!titleSource && attachedPdf) titleSource = attachedPdf.title;
      if (!titleSource && attachedImage) titleSource = 'Image Analysis';
      titleSource = titleSource || 'New Conversation';
      chat.title = titleSource.length > 36 ? titleSource.substring(0, 36) + '...' : titleSource;
      this.renderHistoryList();
    }

    // Add user message
    const userMsg = {
      role: 'user',
      content: text || (attachedPdf ? `Please analyze and summarize this attached document: ${attachedPdf.title}` : ''),
      imageUrl: attachedImage || null,
      pdf: attachedPdf || null,
      timestamp: Date.now()
    };
    if (Number.isInteger(this.continueResponseTarget)) {
      userMsg.continueFor = this.continueResponseTarget;
      this.continueResponseTarget = null;
    }
    chat.messages.push(userMsg);
    chat.updatedAt = Date.now();
    this.saveConversations();
    this.renderHistoryList();
    this.appendMessageElement(userMsg, chat.messages.length - 1);
    this.scrollToBottom();

    // Automatic Memory Detection: check if prompt expresses a personal fact or preference to remember
    if (text) {
      try {
        await this.memoryManager?.detectAndSaveFromPrompt(text);
      } catch (_) {
        // A memory failure should never block the chat.
      }
    }

    await this.runGenerationForChat(chat);
  }

  async runGenerationForChat(chat) {
    if (this.isGenerating) return;

    // Make sure the main process sees this project chat's workspace before
    // any file or terminal IPC runs. Save even when already synced so a
    // fire-and-forget save from chat selection cannot race the first tool.
    const hasProjectWorkspace = Boolean(this.projectForChat(chat)?.path);
    this.syncProjectWorkspaceForChat(chat, { save: false });
    if (hasProjectWorkspace && window.grauqueApi?.saveSettings) {
      await window.grauqueApi.saveSettings(this.settings);
    }

    const lastUserMsg = chat.messages[chat.messages.length - 1];

    // Determine model. Images never change the user's chosen level —
    // the request itself switches to a vision model in the background.
    const modelToUse = this.settings.model || 'openai/gpt-oss-120b';

    const assistantIndex = chat.messages.length;
    const assistantMsg = {
      role: 'assistant',
      content: '',
      reasoning: '',
      model: modelToUse,
      timestamp: Date.now()
    };
    if (Number.isInteger(lastUserMsg?.continueFor)) {
      assistantMsg.continuationOf = lastUserMsg.continueFor;
    }
    chat.messages.push(assistantMsg);

    const row = document.createElement('div');
    row.className = 'message-row assistant';
    row.id = `msg-${assistantIndex}`;
    row.innerHTML = `
      <div class="assistant-container">
        <div class="assistant-content-wrapper">
          <div class="assistant-status" id="status-row-${assistantIndex}">
            <span class="status-label" id="status-${assistantIndex}">Thinking</span>
            <span class="status-elapsed" id="elapsed-${assistantIndex}"></span>
            <span class="status-speed" id="speed-${assistantIndex}"></span>
          </div>
          <div id="reasoning-wrapper-${assistantIndex}"></div>
          <div class="assistant-body" id="body-${assistantIndex}">
            <span class="typing-cursor"></span>
          </div>
        </div>
      </div>
    `;
    document.body.classList.remove('state-welcome');
    this.messagesContainer.appendChild(row);
    this.scrollToBottom();

    this.setGenerating(true);

    // The run is bound to its chat: streaming writes re-query the DOM on each
    // update, so switching away and back never breaks or duplicates the row.
    const runState = {
      chatId: chat.id,
      assistantIndex,
      assistantMsg,
      startedAt: Date.now(),
      steps: [],
      cancelled: false,
      timer: null,
      updateElapsed: null
    };
    this.activeRun = runState;
    const runStartedAt = this.activeRun.startedAt;
    const runEl = (suffix) => {
      // Bind to the visible chat, not the live run: finalize() clears activeRun
      // before it attaches audio/quiz widgets, so a run-based guard would drop
      // them until the chat is re-rendered. Off-screen chats still get null.
      if (this.activeConversationId !== chat.id) return null;
      return document.getElementById(`${suffix}-${assistantIndex}`);
    };
    const bodyEl = () => runEl('body');
    const reasoningWrapEl = () => runEl('reasoning-wrapper');
    const speedEl = () => runEl('speed');
    const statusEl = () => runEl('status');
    const elapsedEl = () => runEl('elapsed');

    // Calm, text-only status — no blinking lights, ChatGPT-quiet.
    const setStatus = (label) => {
      const status = statusEl();
      if (status && typeof label === 'string') status.textContent = label;
    };

    // Agent Progress: a live tabular timer beside the working verb.
    const formatElapsed = (ms) => (
      window.AgentProgress && typeof window.AgentProgress.formatElapsed === 'function'
        ? window.AgentProgress.formatElapsed(ms)
        : ''
    );
    const updateElapsed = () => {
      const el = elapsedEl();
      if (!el) return;
      const text = formatElapsed(Date.now() - runStartedAt);
      if (text) el.textContent = text;
    };
    runState.updateElapsed = updateElapsed;
    updateElapsed();
    runState.timer = setInterval(updateElapsed, 1000);

    // A moment of visible thinking — the orb runs while the model works,
    // and the answer reveals the moment content arrives. No artificial delay.
    let finalized = false;
    const finishRun = () => {
      if (runState.timer) {
        clearInterval(runState.timer);
        runState.timer = null;
      }
      if (this.activeRun && this.activeRun.chatId === chat.id) this.activeRun = null;
    };
    // Safety net: a stalled stream or tool must never leave the app thinking
    // forever. It lasts beyond an agent task and re-arms on activity.
    const WATCHDOG_TIMEOUT_MS = 330000;
    let watchdog = null;
    const armWatchdog = () => {
      if (finalized) return;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (finalized) return;
        finalized = true;
        this.declineApproval();
        cancelScheduledRender();
        this.groqClient.cancelActiveRequest();
        finishRun();
        document.getElementById(`status-row-${assistantIndex}`)?.remove();
        const stalledBody = bodyEl();
        if (stalledBody) {
          stalledBody.innerHTML = `<div class="empty-response-note"><span>Grauque stopped waiting — the connection stalled. Your API key and settings are fine; try again.</span><button class="empty-response-retry" id="retry-stalled-${assistantIndex}">Ask again</button></div>`;
          document.getElementById(`retry-stalled-${assistantIndex}`)?.addEventListener('click', () => {
            if (this.isGenerating) return;
            this.handleRetryResponse(assistantIndex);
          });
        }
        this.setGenerating(false);
        this.saveConversations();
      }, WATCHDOG_TIMEOUT_MS);
    };
    armWatchdog();
    runState.armWatchdog = armWatchdog;

    // High-performance streaming render scheduler to eliminate DOM thrashing and lag
    let renderPending = false;
    let renderFrame = null;
    let renderTimer = null;
    let pendingText = '';
    let pendingReasoning = '';
    let lastRenderedText = '';
    let lastRenderedReasoning = '';
    let lastRenderTime = 0;

    const cancelScheduledRender = () => {
      renderPending = false;
      if (renderTimer) {
        clearTimeout(renderTimer);
        renderTimer = null;
      }
      if (renderFrame) {
        cancelAnimationFrame(renderFrame);
        renderFrame = null;
      }
    };

    const updateRender = () => {
      renderFrame = null;
      renderPending = false;
      // A frame queued before the answer landed must never overwrite the
      // finished message (audio players, flashcards, citations live there).
      if (finalized) return;
      lastRenderTime = performance.now();

      const reasoningWrap = reasoningWrapEl();
      if (pendingReasoning && reasoningWrap && pendingReasoning !== lastRenderedReasoning) {
        lastRenderedReasoning = pendingReasoning;
        let contentEl = reasoningWrap.querySelector('.reasoning-content');
        if (!contentEl) {
          reasoningWrap.innerHTML = `
            <details class="reasoning-details disclosure" data-disclosure open>
              <summary aria-expanded="true">Thinking${this.disclosureIndicator()}</summary>
              <div class="reasoning-content"></div>
            </details>
          `;
          contentEl = reasoningWrap.querySelector('.reasoning-content');
        }
        if (contentEl) contentEl.textContent = pendingReasoning;
      }

      const body = bodyEl();
      if (!body) return; // The chat is not on screen; state still updates.
      if (pendingText !== lastRenderedText) {
        lastRenderedText = pendingText;
        if (pendingText) {
          body.innerHTML = this.mdRenderer.render(this.stripStructuredBlocks(pendingText)) + '<span class="typing-cursor"></span>';
        } else {
          body.innerHTML = '<span class="typing-cursor"></span>';
        }
      }
      const scroller = this.messagesContainer;
      if (scroller && (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 140)) {
        this.scrollToBottom();
      } else if (scroller) {
        this.markScrollUnread();
      }
    };

    const scheduleRender = () => {
      if (renderPending || finalized) return;
      const now = performance.now();
      const elapsed = now - lastRenderTime;
      const throttleMs = pendingText.length > 5000 ? 75 : 32;
      renderPending = true;
      if (elapsed >= throttleMs) {
        renderFrame = requestAnimationFrame(updateRender);
      } else {
        renderTimer = setTimeout(() => {
          renderTimer = null;
          renderFrame = requestAnimationFrame(updateRender);
        }, throttleMs - elapsed);
      }
    };

    const userText = typeof lastUserMsg?.content === 'string' ? lastUserMsg.content : '';

    // Any IPC step that never settles would leave the app thinking forever.
    const withTimeout = (promise, ms, message) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message)), ms);
      Promise.resolve(promise).then(
        value => { clearTimeout(timer); resolve(value); },
        err => { clearTimeout(timer); reject(err); }
      );
    });

    // Skills — the user's own or the built-ins; whichever matches this request.
    let skillContent = null;
    let matchedSkill = null;
    try {
      if (userText && window.grauqueApi?.getMatchedSkill) {
        const skill = await withTimeout(window.grauqueApi.getMatchedSkill(userText), 5000, 'Skill lookup timed out');
        if (skill && skill.content) {
          skillContent = skill.content;
          matchedSkill = skill;
        }
      }
    } catch (_) {
      // Skills are optional; carry on without one.
    }

    // The agent can run tools (web + workspace). When it does, the old
    // one-shot prefetch is skipped — the model searches and reads itself.
    const explicitWeb = this.wantsWebSearch(userText);
    if (explicitWeb && this.settings.webSearchEnabled === false) {
      // Asking for the web means web tools, even if they were switched off.
      this.settings.webSearchEnabled = true;
      if (window.grauqueApi) window.grauqueApi.saveSettings(this.settings);
      this.renderAgentControls();
    }
    const agentTools = window.AgentRuntime?.toolSpecs({
      webEnabled: this.settings.webSearchEnabled !== false,
      hasWorkspace: Boolean(this.settings.agentWorkspace)
    }) || [];
    const visionBlocked = Boolean(window.GroqClient?.needsVisionFor?.(chat.messages.slice(0, -1)));
    const modelSupportsTools = String(modelToUse).includes('gpt-oss');
    const agentActive = agentTools.length > 0 && modelSupportsTools && !visionBlocked;

    // Local web search — the tool-less fallback for vision turns and Grauque Low.
    let webContext = null;
    let webSearchFailed = false;
    if (!agentActive && this.settings.webSearchEnabled !== false && this.wantsWebSearch(userText) && window.grauqueApi?.webSearch) {
      setStatus('Searching the web', 'searching');
      try {
        const query = this.extractSearchQuery(userText);
        const results = await withTimeout(window.grauqueApi.webSearch(query), 30000, 'Web search timed out');
        if (results && results.length > 0) {
          setStatus(`Searched the web — ${results.length} results`);
          webContext = { query, results };
        } else {
          webSearchFailed = true;
          setStatus('No web results');
        }
      } catch (_) {
        webSearchFailed = true;
        setStatus('Web search unavailable');
      }
    }

    // The matched skill can carry the audio intent even when the follow-up
    // wording ("make that playable") no longer matches the prompt regex.
    const skillIsAudio = /audio|podcast|narrat|deep dive|voice/i.test(matchedSkill?.name || '');
    const previousAssistant = [...chat.messages]
      .slice(0, -1)
      .reverse()
      .find(message => message.role === 'assistant');
    const followUpAudio = Boolean(previousAssistant?.isAudioOverview) &&
      /\b(?:play|playable|audio|voice|hear|listen|narrat|script|speak)\b/i.test(userText || '');
    const audioMode = this.wantsAudioOverview(userText) || skillIsAudio || followUpAudio;

    const failGeneration = (err) => {
      if (finalized) return;
      finalized = true;
      clearTimeout(watchdog);
      this.declineApproval();
      cancelScheduledRender();
      finishRun();
      document.getElementById(`status-row-${assistantIndex}`)?.remove();
      const message = String(err?.message || err);
      const rateLimited = Boolean(err?.rateLimited) ||
        /rate limit|429|too many requests|quota|credit|billing|insufficient/i.test(message);
      const quota = rateLimited
        ? Boolean(err?.quotaExceeded)
        : /quota|credit|billing|insufficient/i.test(message);
      const failedBody = bodyEl();
      if (failedBody) {
        failedBody.innerHTML = `<div class="response-error">
          <strong>${rateLimited ? (quota ? "Groq's usage limit was reached." : "Groq's speed limit for this minute was hit.") : 'Something went wrong.'}</strong>
          ${rateLimited
            ? (quota
              ? ' It resets automatically; if this keeps happening, check your Groq plan.'
              : ' Wait a few seconds, then ask again.')
            : ' ' + this.escapeHtml(message)}
        </div>`;
      }
      this.setGenerating(false);
      this.saveConversations();
    };

    const finalizeStoppedBeforeContent = () => {
      if (finalized) return;
      finalized = true;
      clearTimeout(watchdog);
      this.declineApproval();
      cancelScheduledRender();
      finishRun();
      document.getElementById(`status-row-${assistantIndex}`)?.remove();
      const stoppedBody = bodyEl();
      if (stoppedBody) {
        stoppedBody.innerHTML = `
          <div class="empty-response-note">
            <span>Stopped.</span>
            <button class="empty-response-retry" id="retry-empty-${assistantIndex}">Ask again</button>
          </div>`;
        document.getElementById(`retry-empty-${assistantIndex}`)?.addEventListener('click', () => {
          if (this.isGenerating) return;
          this.handleRetryResponse(assistantIndex);
        });
        this.renderAssistantActionBar(row, assistantIndex, assistantMsg);
      }
      this.setGenerating(false);
      this.saveConversations();
    };

    if (runState.cancelled) {
      finalizeStoppedBeforeContent();
      return;
    }

    await this.groqClient.streamChat({
      messages: chat.messages.slice(0, -1),
      model: modelToUse,
      skillContent,
      webContext,
      webSearchFailed,
      audioMode,
      agent: agentActive ? {
        tools: agentTools,
        executeTool: this.agentExecutor,
        onToolCallStart: () => {
          armWatchdog();
          // A tool call replaces the partial narration on screen.
          pendingText = '';
          pendingReasoning = '';
          const toolBody = bodyEl();
          if (toolBody) toolBody.innerHTML = '';
        },
        maxRounds: 8,
        maxCalls: 16
      } : null,
      onStatus: (label) => {
        armWatchdog();
        setStatus(label, 'working');
      },
      onChunk: (chunkContent, fullText, chunkReasoning, fullReasoning) => {
        armWatchdog();
        if (fullText && statusEl() && statusEl().textContent !== 'Responding') {
          setStatus('Responding', 'working');
        }
        assistantMsg.content = fullText;
        assistantMsg.reasoning = fullReasoning;
        pendingText = fullText;
        pendingReasoning = fullReasoning;
        scheduleRender();
      },
      onMetrics: (metrics) => {
        armWatchdog();
        const speed = speedEl();
        if (speed) {
          speed.textContent = `${metrics.tokensPerSec} t/s`;
        }
        if (this.liveSpeedLabel) {
          this.liveSpeedLabel.textContent = `${metrics.tokensPerSec} tokens/s`;
        }
      },
      onDone: (fullText, fullReasoning, finalMetrics) => {
        const finalize = () => {
          if (finalized) return;
          finalized = true;
          clearTimeout(watchdog);
          cancelScheduledRender();
          finishRun();
          assistantMsg.content = fullText;
          assistantMsg.reasoning = fullReasoning;
          assistantMsg.metrics = finalMetrics;
          assistantMsg.model = finalMetrics?.model || assistantMsg.model || modelToUse;
          chat.updatedAt = Date.now();
          this.reportUsage({
            type: 'response',
            tokens: Number(finalMetrics?.tokenCount) || 0,
            model: finalMetrics?.model || modelToUse
          });

          // The live status line disappears once the answer lands.
          document.getElementById(`status-row-${assistantIndex}`)?.remove();

          // When the chat is not on screen, only state updates; returning
          // re-renders the finished answer from the message object.
          const body = bodyEl();
          const reasoningWrap = reasoningWrapEl();

          // Nothing came back — say so plainly instead of an empty bubble.
          if (!fullText || !fullText.trim()) {
            if (body) {
              let reasonText = 'Groq returned an empty answer. Try again.';
              if (finalMetrics?.stopped) {
                reasonText = 'Stopped.';
              } else if (finalMetrics?.truncated || finalMetrics?.finishReason === 'length') {
                reasonText = 'Grauque couldn\'t finish this answer — the response was cut off before any text arrived. Try again.';
              } else if (!finalMetrics?.finishReason) {
                reasonText = 'The connection ended before Groq returned a complete answer. Try again.';
              }
              body.innerHTML = `
                <div class="empty-response-note">
                  <span>${reasonText}</span>
                  <button class="empty-response-retry" id="retry-empty-${assistantIndex}">Ask again</button>
                </div>`;
              document.getElementById(`retry-empty-${assistantIndex}`)?.addEventListener('click', () => {
                if (this.isGenerating) return;
                this.handleRetryResponse(assistantIndex);
              });
              this.renderAssistantActionBar(row, assistantIndex, assistantMsg);
            }
            this.setGenerating(false);
            this.saveConversations();
            return;
          }

          if (Number.isInteger(assistantMsg.continuationOf)) {
            const continuationIndex = assistantMsg.continuationOf;
            const originalMsg = chat.messages[continuationIndex];
            const canMerge = continuationIndex >= 0 &&
              continuationIndex < assistantIndex &&
              Boolean(originalMsg && originalMsg.role === 'assistant');
            if (canMerge) {
              assistantMsg.continuationOf = null;
              const combinedText = `${originalMsg.content || ''}${fullText}`;
              originalMsg.content = combinedText;
              originalMsg.reasoning = `${originalMsg.reasoning || ''}${fullReasoning}`;
              originalMsg.metrics = finalMetrics;
              originalMsg.model = finalMetrics?.model || originalMsg.model || modelToUse;
              originalMsg.truncated = Boolean(finalMetrics.truncated);
              originalMsg.isAudioOverview = audioMode || this.looksLikeAudioOverview(originalMsg.content);
              originalMsg.audioTitle = this.audioOverviewTitle(userText);
              if (webContext?.results?.length) {
                originalMsg.sources = webContext.results.map(result => ({
                  title: result.title || this.sourceDomain(result.url),
                  url: result.url,
                  snippet: result.snippet || ''
                })).filter(source => source.url);
                originalMsg.webQuery = webContext.query;
              }
              if (!finalMetrics.stopped) {
                this.queueMemoryLearn(chat.messages.slice(0, assistantIndex), combinedText);
              }
              // The continuation is merged into the original answer so structured
              // quiz JSON can be parsed and rendered as one complete response.
              chat.messages.splice(assistantIndex - 1, 2);
              this.setGenerating(false);
              this.saveConversations();
              this.renderMessages(chat.messages);
              this.scrollToBottom();
              return;
            }
            // Broken continuation target: keep this as a normal reply rather
            // than splicing into the wrong message.
            assistantMsg.continuationOf = null;
          }

          assistantMsg.truncated = Boolean(finalMetrics.truncated);

          if (fullReasoning && reasoningWrap) {
            const seconds = Math.max(1, Math.round(parseFloat(finalMetrics.elapsedSec) || 0));
            reasoningWrap.innerHTML = `
              <details class="reasoning-details disclosure" data-disclosure>
                <summary aria-expanded="false">Thought for ${seconds}s${this.disclosureIndicator()}</summary>
                <div class="reasoning-content">${this.escapeHtml(fullReasoning)}</div>
              </details>
            `;
          }

          assistantMsg.isAudioOverview = audioMode || this.looksLikeAudioOverview(fullText);
          if (assistantMsg.isAudioOverview) {
            assistantMsg.audioTitle = this.audioOverviewTitle(userText);
          }
          if (webContext?.results?.length) {
            assistantMsg.sources = webContext.results.map(result => ({
              title: result.title || this.sourceDomain(result.url),
              url: result.url,
              snippet: result.snippet || ''
            })).filter(source => source.url);
            assistantMsg.webQuery = webContext.query;
          }

          if (body) {
            body.innerHTML = this.mdRenderer.render(this.stripStructuredBlocks(fullText));

            const quizData = this.quizManager.extractQuizData(fullText);
            if (quizData) {
              this.renderQuizLauncher(body, quizData, `open-quiz-${assistantIndex}`);
              this.openQuizPanel(quizData);
            }

            const flashcardData = this.studentStudio.extractFlashcardData(fullText);
            if (flashcardData) {
              const flashcardWidget = this.studentStudio.createFlashcardWidget(flashcardData, `flashcard-widget-${assistantIndex}`);
              if (flashcardWidget) body.appendChild(flashcardWidget);
            }

            if (assistantMsg.isAudioOverview && !quizData && !flashcardData) {
              const audioWidget = this.studentStudio.createAudioOverviewWidget(
                assistantMsg.audioTitle,
                fullText,
                `audio-widget-${assistantIndex}`
              );
              if (audioWidget) body.replaceChildren(audioWidget);
            }

            this.renderAssistantActionBar(row, assistantIndex, assistantMsg);
            this.renderSourcesUI(row, assistantMsg, assistantIndex);
            if (!assistantMsg.isAudioOverview) this.decorateCitations(body, assistantMsg.sources);
            if (!assistantMsg.isAudioOverview && !quizData) {
              this.renderCodeLauncher(body, assistantMsg, assistantIndex);
            }
          }

          this.setGenerating(false);
          this.saveConversations();
          if (!finalMetrics.stopped) {
            this.queueMemoryLearn(chat.messages.slice(0, assistantIndex), fullText);
          }
          if (Array.isArray(assistantMsg.activity) && assistantMsg.activity.length > 0) {
            assistantMsg.activitySummary = window.AgentRuntime?.formatActivitySummary?.(
              assistantMsg.activity,
              Date.now() - runStartedAt
            ) || `Worked · ${assistantMsg.activity.length} steps`;
            this.renderAgentActivity(assistantMsg, assistantIndex);
          }
          this.scrollToBottom({ force: false });
          this.updateScrollAnchor();
          window.ScrollShadow?.refresh?.(this.messagesContainer);
        };

        finalize();
      },
      onError: failGeneration
    }).catch(failGeneration);
  }

  // --- Code panel — long code reads better beside the chat ------------------

  codePanelExtensionFor(lang) {
    const map = {
      javascript: 'js', js: 'js', jsx: 'jsx', typescript: 'ts', ts: 'ts',
      tsx: 'tsx', python: 'py', py: 'py', html: 'html', css: 'css',
      json: 'json', markdown: 'md', md: 'md', bash: 'sh', shell: 'sh',
      sh: 'sh', zsh: 'sh', ruby: 'rb', go: 'go', rust: 'rs', rs: 'rs',
      java: 'java', kotlin: 'kt', swift: 'swift', c: 'c', cpp: 'cpp',
      'c++': 'cpp', 'c#': 'cs', csharp: 'cs', php: 'php', sql: 'sql',
      yaml: 'yaml', yml: 'yml', xml: 'xml', toml: 'toml', text: 'txt',
      plaintext: 'txt', code: 'txt'
    };
    const key = String(lang || '').toLowerCase().trim();
    return map[key] || 'txt';
  }

  extractCodeBlocks(content) {
    const blocks = [];
    const re = /```([A-Za-z0-9_+-]*)\r?\n([\s\S]*?)```/g;
    let match;
    while ((match = re.exec(String(content || ''))) !== null) {
      const code = match[2].replace(/\r?\n$/, '');
      if (code.trim()) blocks.push({ lang: (match[1] || 'text').toLowerCase(), code });
    }
    return blocks;
  }

  // Quiz-style: a quiet launcher row in the reply opens code beside the chat.
  renderCodeLauncher(body, msg, idx) {
    if (!body || !msg) return;
    if (body.querySelector('.code-launcher')) return;
    const blocks = this.extractCodeBlocks(msg.content);
    if (blocks.length === 0) return;
    if (body.querySelector('.quiz-inline-launcher, .audio-overview-widget')) return;

    const launcher = document.createElement('div');
    launcher.className = 'code-launcher';
    const label = blocks.length === 1
      ? `${this.escapeHtml(this.codeLanguageName(blocks[0].lang))} · ${blocks[0].code.split('\n').length} lines`
      : `${blocks.length} code blocks`;
    launcher.innerHTML = `
      <span class="code-launcher-text">${label}</span>
      <button class="code-launcher-btn btn-open-code" data-idx="${idx}">Open</button>
    `;
    launcher.querySelector('.btn-open-code')?.addEventListener('click', () => {
      this.openCodePanelFromMessage(msg, idx);
    });
    body.appendChild(launcher);
  }

  codeLanguageName(lang) {
    const names = {
      javascript: 'JavaScript', js: 'JavaScript', typescript: 'TypeScript', ts: 'TypeScript',
      html: 'HTML', markup: 'HTML', css: 'CSS', json: 'JSON', python: 'Python', py: 'Python',
      ruby: 'Ruby', go: 'Go', rust: 'Rust', java: 'Java', kotlin: 'Kotlin', swift: 'Swift',
      c: 'C', cpp: 'C++', csharp: 'C#', php: 'PHP', sql: 'SQL', bash: 'Shell', sh: 'Shell',
      yaml: 'YAML', toml: 'TOML', markdown: 'Markdown', md: 'Markdown', text: 'Code'
    };
    return names[String(lang || '').toLowerCase()] || 'Code';
  }

  openCodePanelFromMessage(msg, idx) {
    if (!this.codePanel || !this.codePanelBody) return;
    this.closeCanvas();
    this.closeQuizPanel();
    const blocks = this.extractCodeBlocks(msg?.content);
    if (blocks.length === 0) return;

    // Tabs, one per block, so long answers stay navigable.
    const tabs = document.getElementById('code-panel-tabs');
    if (tabs) {
      tabs.replaceChildren();
      tabs.hidden = blocks.length < 2;
      blocks.forEach((block, index) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'canvas-tab' + (index === 0 ? ' active' : '');
        tab.textContent = this.codeLanguageName(block.lang) + (blocks.length > 1 ? ` ${index + 1}` : '');
        tab.addEventListener('click', () => {
          tabs.querySelectorAll('.canvas-tab').forEach((t) => t.classList.remove('active'));
          tab.classList.add('active');
          this.renderCodePanelBlock(block);
        });
        tabs.appendChild(tab);
      });
    }

    this.renderCodePanelBlock(blocks[0]);
    this.codePanel.classList.add('open');
    this.codePanel.setAttribute('aria-hidden', 'false');
  }

  renderCodePanelBlock(block) {
    if (!this.codePanelBody) return;
    const lang = block.lang === 'markup' ? 'markup' : block.lang;
    if (this.codePanelLang) this.codePanelLang.textContent = this.codeLanguageName(block.lang);
    this._codePanelLang = block.lang;

    let highlighted = this.escapeHtml(block.code);
    if (window.Prism?.languages?.[lang]) {
      try { highlighted = window.Prism.highlight(block.code, window.Prism.languages[lang], lang); } catch (_) {}
    }

    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = `language-${lang}`;
    code.innerHTML = highlighted;
    pre.appendChild(code);
    this.codePanelBody.replaceChildren(pre);
  }

  closeCodePanel() {
    if (!this.codePanel) return;
    this.codePanel.classList.remove('open');
    this.codePanel.setAttribute('aria-hidden', 'true');
    if (this.codePanelBody) this.codePanelBody.replaceChildren();
  }

  copyCodePanel() {
    const code = this.codePanelBody?.querySelector('pre')?.innerText || '';
    if (!code) return;
    if (!window.grauqueApi?.copyToClipboard) return;
    window.grauqueApi.copyToClipboard(code).then(() => {
      const label = this.btnCodePanelCopy?.querySelector('span');
      if (!label) return;
      const original = label.textContent;
      label.textContent = 'Copied';
      setTimeout(() => { label.textContent = original; }, 1600);
    }).catch((error) => console.error('Clipboard copy failed:', error));
  }

  downloadCodePanel() {
    const code = this.codePanelBody?.querySelector('pre')?.innerText || '';
    if (!code) return;
    const ext = this.codePanelExtensionFor(this._codePanelLang);
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `grauque-snippet-${Date.now()}.${ext}`;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast('Snippet downloaded');
  }

  // --- Agent controls: chips, workspace, browsers ---------------------------

  closeWorkspacePop() {
    if (!this.workspacePop) return;
    this.workspacePop.classList.remove('open');
    this.workspacePop.hidden = true;
    this.workspaceSelectBtn?.setAttribute('aria-expanded', 'false');
  }

  setAgentWebEnabled(enabled) {
    if (!this.settings) this.settings = {};
    this.settings.webSearchEnabled = Boolean(enabled);
    if (window.grauqueApi) window.grauqueApi.saveSettings(this.settings);
    this.renderAgentControls();
  }

  async chooseAgentWorkspace() {
    if (!window.grauqueApi?.agentPickWorkspace) return;
    const result = await window.grauqueApi.agentPickWorkspace();
    const picked = result && result.ok ? result.value : null;
    if (!picked) return;
    this.declineApproval();
    this.settings.agentWorkspace = picked;
    this.settings.activeProjectId = '';
    if (window.grauqueApi) await window.grauqueApi.saveSettings(this.settings);
    this.renderAgentControls();
    this.renderProjectsList();
  }

  async revealAgentWorkspace() {
    if (!this.settings?.agentWorkspace || !window.grauqueApi?.agentReveal) return;
    try {
      // No relative path reveals the workspace folder itself.
      await window.grauqueApi.agentReveal({});
    } catch (_) {
      this.showToast('Could not open the folder — it may have moved.');
    }
  }

  async clearAgentWorkspace() {
    this.declineApproval();
    this.settings.agentWorkspace = '';
    this.settings.activeProjectId = '';
    if (window.grauqueApi) await window.grauqueApi.saveSettings(this.settings);
    this.renderAgentControls();
    this.renderProjectsList();
    this.renderHistoryList();
  }

  async refreshAgentBrowsers() {
    if (!window.grauqueApi?.agentDetectBrowsers) return;
    try {
      const result = await window.grauqueApi.agentDetectBrowsers();
      const browsers = result && result.ok ? result.value : [];
      this.agentBrowsers = Array.isArray(browsers) ? browsers : [];
    } catch (_) {
      this.agentBrowsers = [];
    }
    this.renderAgentBrowsers(this.settingsAgentBrowsers);
  }

  renderAgentBrowsers(container) {
    if (!container) return;
    const selected = this.settings?.agentBrowser || 'default';
    const rows = [{ id: 'default', name: 'Default browser' }, ...(this.agentBrowsers || [])];
    container.replaceChildren();
    for (const browser of rows) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'agent-browser-row' + (browser.id === selected ? ' selected' : '');
      row.setAttribute('data-browser', browser.id || 'default');
      row.textContent = browser.name || browser.id || 'Browser';
      container.appendChild(row);
    }
  }

  handleAgentBrowserPick(event) {
    const row = event.target.closest('.agent-browser-row');
    if (!row) return;
    this.settings.agentBrowser = row.getAttribute('data-browser') || 'default';
    if (window.grauqueApi) window.grauqueApi.saveSettings(this.settings);
    this.renderAgentBrowsers(this.settingsAgentBrowsers);
  }

  renderAgentControls() {
    if (!this.settings) return;
    const webEnabled = this.settings.webSearchEnabled !== false;
    const workspace = this.settings.agentWorkspace || '';

    // Composer run selector.
    if (this.workspaceSelectLabel) {
      this.workspaceSelectLabel.textContent = workspace ? (workspace.split('/').pop() || 'Folder') : 'Folder';
    }
    if (this.workspaceWebToggle) this.workspaceWebToggle.checked = webEnabled;
    this.renderBranchControls();

    // The menu reads like a macOS menu: one row, one action.
    if (this.workspacePopFolder) {
      if (workspace) {
        this.workspacePopFolder.textContent = workspace.split('/').pop() || 'Workspace';
        if (this.workspacePopSub) {
          this.workspacePopSub.hidden = false;
          this.workspacePopSub.textContent = 'Reveal in Finder';
        }
        this.workspacePopMain?.setAttribute('title', 'Reveal in Finder');
      } else {
        this.workspacePopFolder.textContent = 'Choose folder…';
        if (this.workspacePopSub) this.workspacePopSub.hidden = true;
        this.workspacePopMain?.setAttribute('title', 'Choose the folder the agent works in');
      }
    }
    if (this.workspacePopAnother) this.workspacePopAnother.hidden = !workspace;
    if (this.workspacePopStop) this.workspacePopStop.hidden = !workspace;

    // Settings pane mirrors the same state.
    if (this.settingsAgentWorkspacePath) {
      this.settingsAgentWorkspacePath.textContent = workspace || 'No folder chosen yet.';
    }
    if (this.btnCopyWorkspace) this.btnCopyWorkspace.hidden = !workspace;
    [this.btnSettingsRevealWorkspace, this.btnSettingsClearWorkspace].forEach((btn) => {
      if (btn) btn.disabled = !workspace;
    });
  }

  // --- Agent run: approvals, activity, created files ------------------------

  requestApproval(plan) {
    if (!this.activeRun || !this.approvalGate) return Promise.resolve(false);
    const msg = this.activeRun.assistantMsg;
    return this.approvalGate.request(plan, (pending, finish) => {
      msg.pendingApproval = { ...pending, finish };
      this.showApprovalCard(msg, this.activeRun.assistantIndex);
    });
  }

  showApprovalCard(msg, idx) {
    const plan = msg?.pendingApproval;
    if (!plan) return;
    // Permissions dock above the message bar — never inside the answer.
    const dock = document.getElementById('approval-dock');
    if (!dock) return;

    let card = dock.querySelector('.approval-card');
    if (!card) {
      card = document.createElement('div');
      card.className = 'approval-card';
      dock.replaceChildren(card);
    }

    const isTerminal = plan.kind === 'terminal';
    const isDelete = plan.kind === 'delete';
    const workspace = plan.workspace || this.settings?.agentWorkspace || '';
    const workspaceHtml = workspace
      ? `<div class="approval-workspace" title="Workspace">Workspace · ${this.escapeHtml(workspace)}</div>`
      : '';
    let title = isDelete ? 'Delete file' : plan.isNew ? 'Write file' : 'Edit file';
    let summary = plan.summary || '';
    if (isTerminal) {
      title = plan.title || summary || 'Run command';
      const colon = summary.indexOf(':');
      if (summary.startsWith(title) && colon > 0) summary = summary.slice(colon + 1).trim();
      else if (!plan.title || summary === title) summary = '';
    } else if (summary === title) {
      summary = '';
    }
    const target = isTerminal ? (plan.compact ? '' : plan.command) : plan.path;
    const stats = isTerminal ? '' : `+${plan.additions ?? 0} −${plan.deletions ?? 0}`;
    const diffLines = isTerminal
      ? String(plan.preview || plan.command || '').split('\n')
      : String(plan.diff?.text || '')
        .split('\n')
        .slice(2) // drop the unified-diff file headers
        .filter((line) => line.startsWith('+') || line.startsWith('-') || line.startsWith('@@') || line.trim() === '')
        .slice(0, 400);
    const diffHtml = diffLines.map((line) => {
      const escaped = this.escapeHtml(line) || '&nbsp;';
      if (line.startsWith('+')) return `<div class="diff-line add">${escaped}</div>`;
      if (line.startsWith('-')) return `<div class="diff-line del">${escaped}</div>`;
      if (line.startsWith('@@')) return `<div class="diff-line hunk">${escaped}</div>`;
      if (line.startsWith('$')) return `<div class="diff-line cmd">${escaped}</div>`;
      return `<div class="diff-line">${escaped}</div>`;
    }).join('');
    const approveLabel = plan.approveLabel || (isDelete ? 'Delete' : 'Allow');

    card.className = 'approval-card' + (isDelete ? ' danger' : '');
    card.innerHTML = `
      <div class="approval-head">
        <div class="approval-heading">
          <div class="approval-title">
            <span>${this.escapeHtml(title)}</span>
            ${target ? `<span class="approval-target">${this.escapeHtml(target)}</span>` : ''}
            ${stats ? `<span class="approval-stats">${stats}</span>` : ''}
          </div>
          ${workspaceHtml}
          ${summary ? `<div class="approval-summary">${this.escapeHtml(summary)}</div>` : ''}
        </div>
        <div class="approval-actions">
          <button type="button" class="btn-secondary approval-cancel">Cancel</button>
          <button type="button" class="btn-primary approval-allow">${this.escapeHtml(approveLabel)}</button>
        </div>
      </div>
      <details class="approval-diff-details"${isTerminal || isDelete ? ' open' : ''}>
        <summary>${isTerminal ? 'Command' : isDelete ? 'Details' : 'View changes'}</summary>
        <div class="approval-diff">${diffHtml || '<div class="diff-line">No changes to show.</div>'}</div>
      </details>
    `;

    card.querySelector('.approval-cancel')?.addEventListener('click', () => {
      msg.pendingApproval = null;
      card.remove();
      this.approvalGate?.decline();
    });
    card.querySelector('.approval-allow')?.addEventListener('click', () => {
      const finish = msg.pendingApproval?.finish;
      msg.pendingApproval = null;
      card.remove();
      if (typeof finish === 'function') finish(true);
      else this.approvalGate?.resolve(true);
    });
  }

  declineApproval() {
    this.approvalGate?.decline();
    if (this.activeRun?.assistantMsg) this.activeRun.assistantMsg.pendingApproval = null;
    const dock = document.getElementById('approval-dock');
    if (dock) dock.replaceChildren();
    document.querySelectorAll('.approval-card').forEach((card) => card.remove());
  }

  recordAgentActivity(entry) {
    if (!entry) return;
    this.activeRun?.armWatchdog?.();
    const msg = this.activeRun?.assistantMsg;
    if (!msg) return;
    if (!Array.isArray(msg.activity)) msg.activity = [];
    msg.activity.push(entry);
    this.activeRun.steps.push(entry);

    // Sources merge, deduped by URL.
    if (Array.isArray(entry.sources) && entry.sources.length > 0) {
      const seen = new Set((msg.sources || []).map((source) => source.url));
      msg.sources = [...(msg.sources || []), ...entry.sources.filter((source) => source.url && !seen.has(source.url))];
    }

    // A created file becomes a canvas tab and opens beside the chat.
    if (entry.kind === 'write' && entry.path) {
      this.registerAgentFile(msg, entry.path);
      this.openCanvasFile(entry.path);
    }

    this.renderAgentActivity(msg, this.activeRun.assistantIndex, true);
  }

  registerAgentFile(msg, filePath) {
    if (!Array.isArray(msg.agentFiles)) msg.agentFiles = [];
    if (!msg.agentFiles.includes(filePath)) msg.agentFiles.push(filePath);
    if (!this.canvasFiles.includes(filePath)) this.canvasFiles.push(filePath);
  }

  renderAgentActivity(msg, idx, live = false) {
    if (!msg || !Array.isArray(msg.activity) || msg.activity.length === 0) return;
    const row = document.getElementById(`msg-${idx}`);
    if (!row) return;
    const body = document.getElementById(`body-${idx}`);
    if (!body) return;

    let activity = document.getElementById(`agent-activity-${idx}`);
    if (!activity) {
      activity = document.createElement('details');
      activity.className = 'agent-activity disclosure';
      activity.setAttribute('data-disclosure', '');
      activity.id = `agent-activity-${idx}`;
      const actionsBar = document.getElementById(`actions-${idx}`);
      if (actionsBar?.parentElement) {
        actionsBar.parentElement.insertBefore(activity, actionsBar);
      } else {
        body.parentElement.insertBefore(activity, body.nextSibling);
      }
    }

    const summary = live
      ? `Working · ${msg.activity.length} step${msg.activity.length === 1 ? '' : 's'}`
      : (msg.activitySummary || `Worked · ${msg.activity.length} step${msg.activity.length === 1 ? '' : 's'}`);
    activity.open = live;

    // Plain text rows, opencode-style: dot, verb, quiet detail.
    const rows = msg.activity.map((entry) => `
      <div class="agent-activity-row">
        <span class="agent-activity-dot" aria-hidden="true"></span>
        <span class="agent-activity-label">${this.escapeHtml(entry.label || '')}</span>
        ${entry.detail ? `<span class="agent-activity-detail">${this.escapeHtml(entry.detail)}</span>` : ''}
        ${entry.kind === 'write' && entry.path ? `
          <button class="agent-activity-link btn-canvas-open" data-path="${this.escapeHtml(entry.path)}">view</button>` : ''}
      </div>
    `).join('');

    activity.innerHTML = `<summary aria-expanded="${activity.open ? 'true' : 'false'}">${this.escapeHtml(summary)}${this.disclosureIndicator()}</summary><div class="agent-activity-body">${rows}</div>`;

    activity.querySelectorAll('.btn-canvas-open').forEach((button) => {
      button.addEventListener('click', () => this.openCanvasFile(button.getAttribute('data-path')));
    });
  }

  // --- Canvas: created files beside the chat --------------------------------

  canvasLanguageFor(path) {
    const ext = String(path || '').split('.').pop().toLowerCase();
    const map = {
      js: 'javascript', mjs: 'javascript', jsx: 'javascript',
      ts: 'typescript', tsx: 'typescript',
      html: 'markup', htm: 'markup', xml: 'markup', svg: 'markup',
      css: 'css', scss: 'css',
      json: 'json', md: 'markdown', markdown: 'markdown',
      py: 'python', rb: 'ruby', go: 'go', rs: 'rust',
      java: 'java', kt: 'kotlin', swift: 'swift',
      c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp',
      php: 'php', sql: 'sql', sh: 'bash', bash: 'bash', zsh: 'bash',
      yml: 'yaml', yaml: 'yaml', toml: 'toml', txt: 'text'
    };
    return map[ext] || 'text';
  }

  isHtmlFile(path) {
    return /\.html?$/i.test(String(path || ''));
  }

  async openCanvasFile(filePath) {
    if (!filePath || !window.grauqueApi?.agentReadFile || !this.canvasBody) return;
    let content = '';
    try {
      const result = await window.grauqueApi.agentReadFile(filePath);
      content = result && result.ok ? String(result.value?.content || '') : '';
    } catch (_) {
      this.showToast('Could not read the file — it may have moved.');
      return;
    }

    this.canvasActivePath = filePath;
    if (this.canvasPanelName) {
      this.canvasPanelName.textContent = filePath.split('/').pop() || filePath;
      this.canvasPanelName.title = filePath;
    }

    // Tabs appear the moment more than one file exists in the run.
    if (this.canvasFiles.length > 1 && this.canvasTabs) {
      this.canvasTabs.hidden = false;
      this.canvasTabs.replaceChildren();
      for (const path of this.canvasFiles) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'canvas-tab' + (path === filePath ? ' active' : '');
        tab.setAttribute('data-path', path);
        const name = path.split('/').pop() || path;
        const icon = window.FileIcons ? window.FileIcons.svgFor(path) : '';
        tab.innerHTML = `${icon}<span class="canvas-tab-name">${this.escapeHtml(name)}</span>`;
        this.canvasTabs.appendChild(tab);
      }
    } else if (this.canvasTabs) {
      this.canvasTabs.hidden = true;
    }

    const isHtml = this.isHtmlFile(filePath);
    if (this.btnCanvasPreview) this.btnCanvasPreview.hidden = !isHtml;
    if (this.btnCanvasOpenBrowser) this.btnCanvasOpenBrowser.hidden = !isHtml;
    if (!isHtml) this.canvasPreviewOn = false;

    this.renderCanvasContent(filePath, content);
    this.closeCodePanel();
    this.closeQuizPanel();
    this.canvasPanel?.classList.add('open');
    this.canvasPanel?.setAttribute('aria-hidden', 'false');
  }

  renderCanvasContent(filePath, content) {
    if (!this.canvasBody) return;
    this.canvasBody.replaceChildren();

    if (this.canvasPreviewOn && this.isHtmlFile(filePath)) {
      const frame = document.createElement('iframe');
      frame.className = 'canvas-preview-frame';
      frame.setAttribute('sandbox', 'allow-scripts allow-forms');
      frame.setAttribute('title', 'Rendered preview');
      frame.srcdoc = content;
      this.canvasBody.appendChild(frame);
      if (this.btnCanvasPreview) this.btnCanvasPreview.classList.add('active');
      return;
    }

    if (this.btnCanvasPreview) this.btnCanvasPreview.classList.remove('active');

    const pre = document.createElement('pre');
    const code = document.createElement('code');
    const lang = this.canvasLanguageFor(filePath);
    let highlighted = this.escapeHtml(content);
    if (window.Prism?.languages?.[lang]) {
      try { highlighted = window.Prism.highlight(content, window.Prism.languages[lang], lang); } catch (_) {}
    }
    code.className = `language-${lang}`;
    code.innerHTML = highlighted;
    pre.appendChild(code);
    this.canvasBody.appendChild(pre);
  }

  toggleCanvasPreview() {
    this.canvasPreviewOn = !this.canvasPreviewOn;
    if (!this.canvasActivePath) return;
    window.grauqueApi?.agentReadFile(this.canvasActivePath).then((result) => {
      const content = result && result.ok ? String(result.value?.content || '') : '';
      this.renderCanvasContent(this.canvasActivePath, content);
    }).catch(() => {});
  }

  closeCanvas() {
    this.canvasPanel?.classList.remove('open');
    this.canvasPanel?.setAttribute('aria-hidden', 'true');
    this.canvasBody?.replaceChildren();
  }

  // --- Local web search, only when asked ----------------------------------

  wantsWebSearch(text) {
    if (!text) return false;
    const t = String(text);
    // "Research X" is unambiguous web intent.
    if (/\bresearch\b/i.test(t)) return true;
    const asksToSearch = /\b(?:search|searching|google|look\s?up|browse)\b/i.test(t);
    const webWord = /\b(?:web|online|internet)\b/i.test(t);
    const fresh = /\b(?:latest|news|recent|updates?|price|weather|stock|score|release date|who won|election|this (?:week|month|year))\b/i.test(t);
    const questionWord = /\b(?:what|who|when|where|which|how|is|are|was|were|did|does)\b/i.test(t);
    const needsLive = /\b(?:weather|stock price|share price|score|who won|release date|election results?)\b/i.test(t);
    const implicit = /\bwhat(?:'s| is)\s+(?:the\s+)?(?:latest|current)\b/i.test(t) ||
      /\bany\s+(?:news|updates)\b/i.test(t);
    return needsLive ||
      (asksToSearch && (webWord || fresh || questionWord)) ||
      (webWord && /\b(?:search|look|find|check)\b/i.test(t)) ||
      (fresh && questionWord) ||
      implicit;
  }

  looksLikeAudioOverview(text) {
    return /\b(?:audio overview|deep dive)\b/i.test(String(text || ''));
  }

  wantsAudioOverview(text) {
    return /\b(?:audio\s+(?:overview|briefing|summary|recording|version|file)|deep\s+dive|podcast|narrat(?:e|ed)|read\s+(?:it|this|that)\s+aloud|spoken\s+(?:audio|overview|summary)|voice\s?over|make\s+(?:it|that|this)\s+(?:playable|audio)|turn\s+(?:it|that|this)\s+into\s+(?:an?\s+)?audio|listen\s+to\s+(?:it|this|that))\b/i.test(String(text || ''));
  }

  audioOverviewTitle(text) {
    const match = String(text || '').match(/\b(?:audio\s+(?:overview|briefing|summary|recording|version|file)|deep\s+dive|podcast(?:\s+about)?|narrat(?:e|ed)|voice\s?over)\b\s*(?:of|on|about|for)?\s*(.*)$/i);
    let topic = (match?.[1] || '').trim().replace(/^["'“”]|["'“”]$/g, '').replace(/[.?!]+$/, '').trim();
    topic = topic.replace(/[\s,–-]+(?:audio|please)$/i, '').trim();
    if (!topic) return 'Audio Overview';
    return topic.length > 80 ? `${topic.slice(0, 77).trim()}…` : topic;
  }

  extractSearchQuery(text) {
    let query = text.trim();
    query = query.replace(/^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+)?(?:quickly\s+)?/i, '');
    query = query.replace(/^(?:web\s+)?(?:research|researching)\s+(?:the\s+|into\s+|about\s+)?/i, '');
    query = query.replace(/^(?:web\s+)?(?:search|searching|google|look\s?up|browse)\s+(?:the\s+web\s+for\s+|the\s+web\s+|the\s+internet\s+for\s+|online\s+for\s+|for\s+|up\s+)?/i, '');
    query = query.replace(/[.?!]+$/, '');
    // A request often carries instructions after the search phrase. Keep the
    // query itself and drop the summarizing/formatting tail.
    query = query.replace(/\s+(?:and|then|also)\s+(?:summari[sz]e|explain|tell|give|list|show|compare|include|write|make|keep|use|cite|answer|format|respond)\b[\s\S]*$/i, '');
    query = query.replace(/\s+(?:in|as)\s+(?:\d+\s+)?(?:bullet|sentence|paragraph|word)s?\b[\s\S]*$/i, '');
    query = query.replace(/[\s,;:–—-]+$/, '').trim();
    return query || text.trim();
  }

  handleStop() {
    if (this.activeRun) this.activeRun.cancelled = true;
    this.declineApproval();
    this.groqClient.cancelActiveRequest();
    if (this.activeRun) this.activeRun = null;
    this.setGenerating(false);
  }

  // --- Slash commands — basic, quiet, above the composer --------------------

  slashMenuOpen() {
    return Boolean(this.slashMenu && !this.slashMenu.hidden);
  }

  matchingSlashCommands() {
    const value = this.chatInput?.value || '';
    // The menu appears only while typing a bare command. Once arguments
    // follow (a space) it stays out of the way — no phantom popups.
    if (!/^\/[a-z]*$/i.test(value)) return [];
    const term = value.slice(1).toLowerCase();
    return this.slashCommands.filter((item) => item.cmd.startsWith(term));
  }

  updateSlashMenu() {
    if (!this.slashMenu) return;
    const matches = this.matchingSlashCommands();
    if (matches.length === 0) {
      this.closeSlashMenu();
      return;
    }
    if (this.slashSelected >= matches.length) this.slashSelected = 0;

    this.slashMenu.replaceChildren();
    matches.forEach((item, index) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'slash-row' + (index === this.slashSelected ? ' selected' : '');
      row.setAttribute('role', 'option');
      row.innerHTML = `<span class="slash-cmd">/${this.escapeHtml(item.cmd)}</span><span class="slash-desc">${this.escapeHtml(item.desc)}</span>`;
      row.addEventListener('click', () => {
        this.slashSelected = index;
        this.completeSlashCommand();
      });
      this.slashMenu.appendChild(row);
    });

    this.slashMenu.hidden = false;
  }

  moveSlashSelection(delta) {
    const matches = this.matchingSlashCommands();
    if (matches.length === 0) return;
    this.slashSelected = (this.slashSelected + delta + matches.length) % matches.length;
    this.updateSlashMenu();
  }

  completeSlashCommand() {
    const matches = this.matchingSlashCommands();
    const item = matches[this.slashSelected] || matches[0];
    if (!item || !this.chatInput) return;
    this.closeSlashMenu();
    if (item.kind === 'action') {
      this.chatInput.value = '';
      this.chatInput.style.height = 'auto';
      this.runSlashAction(item.cmd);
      this.chatInput.focus();
      return;
    }
    // Prompt commands complete in place and expand at send time.
    const rest = (this.chatInput.value || '').replace(/^\/[a-z]*\s*/i, '');
    this.chatInput.value = `/${item.cmd} ${rest}`.trim() + ' ';
    this.chatInput.style.height = 'auto';
    this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 200) + 'px';
    this.chatInput.focus();
  }

  closeSlashMenu() {
    if (this.slashMenu) this.slashMenu.hidden = true;
  }

  runSlashAction(cmd) {
    if (cmd === 'new') this.createNewConversation();
    if (cmd === 'folder') this.chooseAgentWorkspace();
    if (cmd === 'browse') {
      const enabled = this.settings?.webSearchEnabled === false;
      this.setAgentWebEnabled(enabled);
      this.showToast(enabled ? 'Web tools are on.' : 'Web tools are off.');
    }
  }

  expandSlashPrompt(text) {
    const value = String(text || '').trim();
    const match = value.match(/^\/(quiz|flashcards|audio|search)\s+([\s\S]+)$/i);
    if (!match) return value;
    const cmd = match[1].toLowerCase();
    const rest = match[2].trim();
    if (cmd === 'quiz') return `Quiz me on ${rest}. 10 questions.`;
    if (cmd === 'flashcards') return `Make flashcards for ${rest}.`;
    if (cmd === 'audio') return `Give me an audio overview of ${rest}.`;
    return `Search the web for ${rest}.`;
  }

  // Returning to a chat with a live run re-mounts its quiet status row so
  // streaming can keep writing to the same per-index element IDs.
  mountActiveRunUI() {
    if (!this.activeRun || this.activeRun.chatId !== this.activeConversationId) return;
    const { assistantIndex, assistantMsg } = this.activeRun;
    if (document.getElementById(`status-row-${assistantIndex}`)) return;
    const body = document.getElementById(`body-${assistantIndex}`);
    if (!body || !body.parentElement) return;

    const statusRow = document.createElement('div');
    statusRow.className = 'assistant-status';
    statusRow.id = `status-row-${assistantIndex}`;
    statusRow.innerHTML = `
      <span class="status-label" id="status-${assistantIndex}">Working</span>
      <span class="status-elapsed" id="elapsed-${assistantIndex}"></span>
      <span class="status-speed" id="speed-${assistantIndex}"></span>
    `;
    const anchor = document.getElementById(`reasoning-wrapper-${assistantIndex}`) || body;
    body.parentElement.insertBefore(statusRow, anchor);
    if (typeof this.activeRun.updateElapsed === 'function') this.activeRun.updateElapsed();

    // A pending write approval re-appears exactly where it was.
    if (assistantMsg?.pendingApproval && typeof this.showApprovalCard === 'function') {
      this.showApprovalCard(assistantMsg, assistantIndex);
    }
  }

  setGenerating(isGen) {
    this.isGenerating = isGen;
    if (this.btnSend && this.btnStop) {
      if (isGen) {
        this.btnSend.style.display = 'none';
        this.btnStop.style.display = 'flex';
      } else {
        this.btnSend.style.display = 'flex';
        this.btnStop.style.display = 'none';
        if (this.liveSpeedLabel) this.liveSpeedLabel.textContent = '';
      }
    }
  }

  isNearBottom(threshold = 120) {
    const scroller = this.messagesContainer;
    if (!scroller) return true;
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= threshold;
  }

  updateScrollAnchor() {
    if (!this.scrollAnchorBtn) return;
    const welcome = document.body.classList.contains('state-welcome');
    const near = this.isNearBottom(110);
    const show = !welcome && !near;
    this.scrollAnchorBtn.hidden = !show;
    if (show && this.inputArea) {
      this.scrollAnchorBtn.style.bottom = `${this.inputArea.offsetHeight + 10}px`;
    }
    if (near) {
      this.scrollUnread = false;
      this.scrollAnchorBtn.classList.remove('has-unread');
    }
  }

  markScrollUnread() {
    if (!this.scrollAnchorBtn || document.body.classList.contains('state-welcome')) return;
    this.scrollUnread = true;
    this.updateScrollAnchor();
    window.ScrollShadow?.refresh?.(this.messagesContainer);
    if (!this.isNearBottom(110)) this.scrollAnchorBtn.classList.add('has-unread');
  }

  scrollToBottom({ force = true, smooth = false } = {}) {
    const scroller = this.messagesContainer;
    if (!scroller) return;
    if (!force && !this.isNearBottom(120)) return;
    if (smooth && typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      this.scrollUnread = false;
      this.scrollAnchorBtn?.classList.remove('has-unread');
      if (this.scrollAnchorBtn) this.scrollAnchorBtn.hidden = true;
      return;
    }
    scroller.scrollTop = scroller.scrollHeight;
    this.scrollUnread = false;
    this.scrollAnchorBtn?.classList.remove('has-unread');
    this.updateScrollAnchor();
  }

  // Input history — ArrowUp/ArrowDown recalls sent prompts (assistant-ui Input history).
  getInputHistory() {
    const chat = this.conversations.find(c => c.id === this.activeConversationId);
    if (!chat || !Array.isArray(chat.messages)) return [];
    return chat.messages
      .filter(m => m && m.role === 'user' && typeof m.content === 'string' && m.content.trim())
      .map(m => m.content);
  }

  setComposerValue(value) {
    if (!this.chatInput) return;
    this._historyNavigating = true;
    this.chatInput.value = value;
    this.chatInput.style.height = 'auto';
    this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 200) + 'px';
    this.chatInput.dispatchEvent(new Event('input', { bubbles: true }));
    this._historyNavigating = false;
    this.chatInput.focus();
    const end = value.length;
    this.chatInput.setSelectionRange(end, end);
  }

  navigateInputHistory(direction) {
    const history = this.getInputHistory();
    if (history.length === 0) return false;
    if (this.inputHistoryIndex === -1) {
      if (direction > 0) return false;
      this.inputHistoryDraft = this.chatInput.value;
      this.inputHistoryIndex = history.length - 1;
    } else {
      const next = this.inputHistoryIndex + direction;
      if (next < 0) {
        this.inputHistoryIndex = 0;
      } else if (next >= history.length) {
        this.inputHistoryIndex = -1;
        this.setComposerValue(this.inputHistoryDraft || '');
        return true;
      } else {
        this.inputHistoryIndex = next;
      }
    }
    this.setComposerValue(history[this.inputHistoryIndex]);
    return true;
  }

  // Message timing & token stats (assistant-ui Message timing).
  formatMessageTiming(msg) {
    const metrics = msg && msg.metrics;
    if (!metrics || typeof metrics !== 'object') return '';
    const parts = [];
    const modelLabel = this.getModelDisplayName(msg.model || metrics.model);
    if (modelLabel) parts.push(modelLabel);
    const elapsed = Number.parseFloat(metrics.elapsedSec);
    if (Number.isFinite(elapsed) && elapsed > 0) {
      parts.push(`${elapsed >= 10 ? elapsed.toFixed(0) : elapsed.toFixed(1)}s`);
    }
    const speed = Number.parseInt(metrics.tokensPerSec, 10);
    if (Number.isFinite(speed) && speed > 0) parts.push(`${speed} t/s`);
    const tokens = Number.parseInt(metrics.tokenCount, 10);
    if (Number.isFinite(tokens) && tokens > 0) parts.push(`${tokens} tok`);
    return parts.join(' · ');
  }

  renderMessageTiming(row, msg) {
    const actions = row?.querySelector('.assistant-actions-bar');
    if (!actions || actions.querySelector('.message-timing')) return;
    const text = this.formatMessageTiming(msg);
    if (!text) return;
    const timing = document.createElement('span');
    timing.className = 'message-timing';
    timing.title = 'Response timing and token estimate';
    timing.textContent = text;
    actions.insertBefore(timing, actions.firstChild);
  }

  // Selection toolbar (assistant-ui Quote / Selection toolbar).
  updateSelectionToolbar() {
    if (!this.selectionToolbar || !this.messagesContainer) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      this.hideSelectionToolbar();
      return;
    }
    const text = selection.toString().trim();
    if (!text) {
      this.hideSelectionToolbar();
      return;
    }
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const ancestor = node.nodeType === 1 ? node : node.parentElement;
    if (!ancestor || !this.messagesContainer.contains(ancestor) ||
        ancestor.closest('button, textarea, input, .hidden-structured-data, .selection-toolbar')) {
      this.hideSelectionToolbar();
      return;
    }
    this._selectionText = text.slice(0, 4000);
    const rect = range.getBoundingClientRect();
    this.selectionToolbar.hidden = false;
    const width = this.selectionToolbar.offsetWidth || 150;
    const height = this.selectionToolbar.offsetHeight || 34;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
    let top = rect.top - height - 8;
    if (top < 8) top = Math.min(window.innerHeight - height - 8, rect.bottom + 8);
    this.selectionToolbar.style.left = `${Math.round(left)}px`;
    this.selectionToolbar.style.top = `${Math.round(Math.max(8, top))}px`;
  }

  hideSelectionToolbar() {
    if (this.selectionToolbar) this.selectionToolbar.hidden = true;
    this._selectionText = '';
  }

  quoteSelection() {
    const text = String(this._selectionText || '').trim();
    if (!text) return;
    const quoted = text.split(/\r?\n/).map(line => `> ${line}`).join('\n') + '\n\n';
    window.getSelection()?.removeAllRanges?.();
    this.hideSelectionToolbar();
    this.insertPrompt(quoted);
  }

  copySelection() {
    const text = String(this._selectionText || '').trim();
    if (!text) return;
    const label = this.btnCopySelection?.querySelector('span');
    const write = window.grauqueApi?.copyToClipboard
      ? window.grauqueApi.copyToClipboard(text)
      : Promise.reject(new Error('Clipboard bridge unavailable'));
    write.then(() => {
      if (label) label.textContent = 'Copied';
      setTimeout(() => { if (label) label.textContent = 'Copy'; }, 1400);
    }).catch(() => {
      this.showToast('Could not copy selection.');
    });
  }

  // Voice Dictation (Groq Whisper Large v3 Turbo)
  async toggleVoiceRecording() {
    if (this.isRecordingVoice) {
      await this.stopVoiceRecording();
    } else {
      await this.startVoiceRecording();
    }
  }

  async startVoiceRecording() {
    const apiKey = (this.settings.apiKey || '').trim();
    if (!apiKey) {
      this.openSettings();
      this.showToast('Add your Groq API key in Settings to use Voice Dictation.');
      requestAnimationFrame(() => this.settingApiKey?.focus());
      return;
    }

    try {
      if (window.grauqueApi && window.grauqueApi.requestMicPermission) {
        await window.grauqueApi.requestMicPermission();
      }

      this.audioChunks = [];
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.voiceStream = stream;

      let mimeType = 'audio/webm';
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        }
      }

      this.mediaRecorder = new MediaRecorder(stream, { mimeType });

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.audioChunks.push(e.data);
        }
      };

      this.mediaRecorder.onstart = () => {
        this.isRecordingVoice = true;
        this.btnMicPrompt?.classList.add('recording');
        if (this.voiceRecordingBanner) this.voiceRecordingBanner.style.display = 'flex';
        if (this.voiceBannerText) this.voiceBannerText.textContent = 'Listening... Speak your prompt clearly';
      };

      this.mediaRecorder.start(250);
    } catch (err) {
      console.error('[Grauque] Microphone recording error:', err);
      this.showToast(`Microphone unavailable — allow access in System Settings > Privacy > Microphone.`);
      this.resetVoiceUI();
    }
  }

  async stopVoiceRecording() {
    if (!this.mediaRecorder || !this.isRecordingVoice) return;

    return new Promise((resolve) => {
      this.mediaRecorder.onstop = async () => {
        if (this.voiceStream) {
          this.voiceStream.getTracks().forEach(t => t.stop());
          this.voiceStream = null;
        }

        if (this.voiceBannerText) {
          this.voiceBannerText.textContent = 'Transcribing with Groq Whisper Large v3 Turbo...';
        }

        const audioBlob = new Blob(this.audioChunks, { type: this.mediaRecorder.mimeType || 'audio/webm' });
        this.resetVoiceUI();

        if (audioBlob.size < 1000) {
          resolve();
          return;
        }

        try {
          const transcribedText = await this.groqClient.transcribeAudio(audioBlob);
          if (transcribedText && transcribedText.trim()) {
            const current = this.chatInput.value.trim();
            this.chatInput.value = current ? `${current} ${transcribedText.trim()}` : transcribedText.trim();
            this.chatInput.style.height = 'auto';
            this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 180) + 'px';
            this.chatInput.focus();
          }
        } catch (transcribeErr) {
          console.error('[Grauque] Transcription error:', transcribeErr);
          this.showToast(`Voice transcription failed: ${transcribeErr.message || transcribeErr}`);
        }
        resolve();
      };

      this.mediaRecorder.stop();
    });
  }

  resetVoiceUI() {
    this.isRecordingVoice = false;
    this.btnMicPrompt?.classList.remove('recording');
    if (this.voiceRecordingBanner) this.voiceRecordingBanner.style.display = 'none';
  }

  // Memory Modal Handlers
  openMemoryModal() {
    if (this.settingEnableMemory) {
      this.settingEnableMemory.checked = this.memoryManager.isMemoryEnabled();
    }
    if (this.memoryItemsContainer) {
      this.memoryManager.renderMemoryList(this.memoryItemsContainer);
    }
    this.memoryModal?.classList.add('open');
  }

  closeMemoryModal() {
    this.memoryModal?.classList.remove('open');
  }

  // Fire-and-forget: a learned fact must never delay or break the answer above it.
  queueMemoryLearn(historyMessages, answerText) {
    const answer = typeof answerText === 'string' ? answerText.trim() : '';
    if (!answer) return;
    try {
      const messages = (Array.isArray(historyMessages) ? historyMessages : [])
        .filter((message) => message && (message.role === 'user' || message.role === 'assistant'))
        .filter((message) => typeof message.content === 'string' && message.content.trim())
        .slice(-6)
        .map((message) => ({ role: message.role, content: message.content.trim() }));
      messages.push({ role: 'assistant', content: answer });

      const apiKey = (this.settings?.apiKey || '').trim();
      if (!apiKey) return;
      const pending = this.memoryManager?.learnFromExchange({ messages, apiKey });
      if (pending && typeof pending.catch === 'function') {
        pending.catch((error) => {
          console.warn('[Grauque] Memory extraction skipped:', error && error.message ? error.message : error);
        });
      }
    } catch (error) {
      console.warn('[Grauque] Memory extraction skipped:', error && error.message ? error.message : error);
    }
  }

  // --- Quiz setup popup + side panel --------------------------------------

  isQuizRequest(text) {
    return /\b(?:quiz|test)\s+me\b/i.test(text) ||
      /^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+)?(?:make|create|generate)\s+(?:me\s+)?(?:a\s+|an\s+)?quiz\b/i.test(text);
  }

  extractQuizTopic(text) {
    let topic = String(text || '').trim();
    topic = topic.replace(/^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+)?(?:quiz|test)\s+me\s+(?:on\s+|about\s+|for\s+)?/i, '');
    topic = topic.replace(/^(?:make|create|generate)\s+(?:me\s+)?(?:a\s+|an\s+)?quiz\s+(?:on\s+|about\s+|for\s+)?/i, '');
    topic = topic.replace(/[,;]?\s*\b\d{1,2}\s*(?:questions?|qs?)\b[\s\S]*$/i, '').trim();
    topic = topic.replace(/[.!?]+$/, '').trim();
    if (topic.length >= 3) return topic;

    // No topic given — use what this conversation is about.
    const chat = this.conversations.find(c => c.id === this.activeConversationId);
    if (chat && chat.title && chat.title !== 'New Conversation') return chat.title;
    return '';
  }

  openQuizSetup(topic, requestText = '') {
    if (!this.quizSetupModal) return;
    if (this.quizTopicInput) this.quizTopicInput.value = topic || '';
    const requestedCount = String(requestText || '').match(/\b(\d{1,2})\s*(?:questions?|qs?)\b/i);
    this.quizQuestionCount = requestedCount
      ? Math.max(3, Math.min(20, Number(requestedCount[1])))
      : 10;
    this.updateQuizCountValue();
    const standard = document.querySelector('.difficulty-segment button[data-value="Intermediate"]');
    document.querySelectorAll('.difficulty-segment button').forEach(b => b.classList.remove('selected'));
    (standard || document.querySelector('.difficulty-segment button'))?.classList.add('selected');
    this.quizSetupModal.classList.add('open');
    setTimeout(() => this.quizTopicInput?.focus(), 40);
  }

  closeQuizSetup() {
    this.quizSetupModal?.classList.remove('open');
  }

  stepQuizCount(delta) {
    this.quizQuestionCount = Math.max(3, Math.min(20, this.quizQuestionCount + delta));
    this.updateQuizCountValue();
  }

  updateQuizCountValue() {
    if (this.quizCountValue) this.quizCountValue.textContent = this.quizQuestionCount;
  }

  startQuizFromSetup() {
    const topic = (this.quizTopicInput?.value || '').trim();
    if (!topic) {
      this.quizTopicInput?.focus();
      return;
    }
    const difficultyBtn = document.querySelector('.difficulty-segment button.selected');
    const difficulty = difficultyBtn?.getAttribute('data-value') || 'Intermediate';
    this.closeQuizSetup();

    this.quizPromptComposed = true;
    this.chatInput.value = `Quiz me on ${topic}. ${this.quizQuestionCount} questions, ${difficulty} difficulty.`;
    this.handleSend();
  }

  openQuizPanel(quizData) {
    if (!quizData || !this.quizPanel || !this.quizPanelBody) return;
    this.closeCodePanel();
    this.closeCanvas();
    if (this.quizPanelTitle) {
      this.quizPanelTitle.textContent = quizData.title || 'Quiz';
    }
    // Reopening the same quiz keeps its answers; a new quiz starts fresh.
    if (quizData !== this.currentQuizData || !this.quizPanelBody.hasChildNodes()) {
      this.currentQuizData = quizData;
      this.quizPanelBody.replaceChildren();
      this.quizPanelBody.appendChild(
        this.quizManager.renderInteractiveQuiz(quizData, 'quiz-panel-widget', {
          chatId: this.activeConversationId,
          resume: true
        })
      );
      this.quizPanelBody.scrollTop = 0;
    }
    this.quizPanel.classList.add('open');
    this.quizPanel.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      this.quizPanelBody?.querySelector('.interactive-quiz-container')?.focus({ preventScroll: true });
    });
  }

  closeQuizPanel() {
    if (!this.quizPanel) return;
    this.quizPanel.classList.remove('open');
    this.quizPanel.setAttribute('aria-hidden', 'true');
  }

  // In chat, a quiz becomes a quiet line with an open button; the quiz itself
  // lives in the side panel so the conversation stays readable.
  renderQuizLauncher(bodyEl, quizData, launcherId) {
    if (!bodyEl || !quizData) return;
    const count = quizData.questions.length;
    const launcher = document.createElement('div');
    launcher.className = 'quiz-inline-launcher';
    launcher.innerHTML = `
      <span class="quiz-launcher-text">Quiz on ${this.escapeHtml(quizData.title || 'this topic')} — ${count} question${count === 1 ? '' : 's'} ready.</span>
      <button class="quiz-launcher-btn" id="${launcherId}">Open</button>
    `;
    bodyEl.replaceChildren(launcher);
    launcher.querySelector(`#${launcherId}`)?.addEventListener('click', () => this.openQuizPanel(quizData));
  }

  // Shared confirmation dialog for destructive actions.
  confirmAction({ title = 'Are you sure?', message = '', confirmLabel = 'Delete', onConfirm = null } = {}) {
    if (!this.confirmModal) {
      if (confirm(message)) onConfirm?.();
      return;
    }
    if (this.confirmTitle) this.confirmTitle.textContent = title;
    if (this.confirmMessage) this.confirmMessage.textContent = message;
    if (this.btnConfirmAction) this.btnConfirmAction.textContent = confirmLabel;
    this.confirmCallback = onConfirm;
    this.confirmModal.classList.add('open');
    requestAnimationFrame(() => this.btnCancelConfirm?.focus());
  }

  closeConfirm() {
    this.confirmCallback = null;
    this.confirmModal?.classList.remove('open');
  }

  // Settings Modal Handlers
  openSettings() {
    this._settingsReturnFocus = document.activeElement && typeof document.activeElement.focus === 'function'
      ? document.activeElement
      : null;
    document.body.classList.add('settings-open');
    this.settingApiKey.value = this.settings.apiKey || '';
    this.ensureModelInDropdown(this.settingDefaultModel, this.settings.model || 'openai/gpt-oss-120b');
    this.settingDefaultModel.value = this.settings.model || 'openai/gpt-oss-120b';
    this.settingTemperature.value = this.settings.temperature ?? 0.7;
    this.labelTempVal.textContent = this.settingTemperature.value;
    this.settingMaxTokens.value = this.settings.maxTokens ?? 4096;
    this.labelTokensVal.textContent = this.settingMaxTokens.value;
    this.settingSystemPrompt.value = this.settings.systemPrompt || '';
    this.settingEnableDoubleOpt.checked = this.settings.enableDoubleOption !== false;
    this.settingEnableOptSpace.checked = this.settings.enableOptionSpace !== false;
    if (this.settingEnableWebSearch) this.settingEnableWebSearch.checked = this.settings.webSearchEnabled !== false;
    if (this.settingGlyphAnimals) this.settingGlyphAnimals.checked = this.settings.glyphAnimals !== false;

    this.setApiTestBadge('');
    this.setSettingsTab('general');
    this.refreshAccessibilityStatus();
    this.refreshSkillsList();
    this.refreshDataExportState();
    this.settingsModal.classList.add('open');
    const focusTarget = this.settingsModal.querySelector('.settings-nav-item.active') || this.settingApiKey;
    focusTarget?.focus?.();
    requestAnimationFrame(() => {
      if (this.settingsModal?.classList.contains('open')) {
        focusTarget?.focus?.();
      }
    });
  }

  setSettingsTab(tab) {
    const meta = {
      general: {
        title: 'General',
        subtitle: 'Your key, model, and how Grauque writes.'
      },
      home: {
        title: 'Home',
        subtitle: 'The living background, and how its animals move.'
      },
      agents: {
        title: 'Agents',
        subtitle: 'Where Grauque can work, and what it may do there.'
      },
      skills: {
        title: 'Skills',
        subtitle: 'What Grauque knows how to handle.'
      },
      shortcuts: {
        title: 'Shortcuts',
        subtitle: 'Summon Grauque without leaving what you are doing.'
      },
      data: {
        title: 'Data',
        subtitle: 'Export your chats and what Grauque remembers.'
      }
    };
    const selected = meta[tab] ? tab : 'general';
    this._lastSettingsTab = selected;

    this.settingsTabs.forEach(button => {
      const active = button.getAttribute('data-settings-tab') === selected;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    this.settingsPanes.forEach(pane => {
      const active = pane.getAttribute('data-settings-pane') === selected;
      pane.classList.toggle('active', active);
      pane.hidden = !active;
    });

    if (this.settingsPaneTitle) this.settingsPaneTitle.textContent = meta[selected].title;
    if (this.settingsPaneSubtitle) this.settingsPaneSubtitle.textContent = meta[selected].subtitle;
    if (selected === 'data') this.refreshDataExportState();

    // Home controls save as they change, so the footer should not pretend a
    // separate Save is needed. Other panes still use the normal Save flow.
    const home = selected === 'home';
    if (this.settingsSaveHint) {
      this.settingsSaveHint.textContent = home
        ? 'Home changes save as you go.'
        : 'Changes apply to new messages.';
    }
    if (this.btnSaveSettings) this.btnSaveSettings.textContent = home ? 'Done' : 'Save changes';
    if (this.btnCancelSettings) this.btnCancelSettings.style.display = home ? 'none' : '';
    window.ScrollShadow?.refresh?.(this.settingsContent);
  }

  closeSettings() {
    const returnFocus = this._settingsReturnFocus;
    this._settingsReturnFocus = null;
    this.settingsModal?.classList.remove('open');
    document.body.classList.remove('settings-open');
    if (returnFocus && typeof returnFocus.focus === 'function' && returnFocus.isConnected !== false) {
      requestAnimationFrame(() => {
        try { returnFocus.focus(); } catch (_) { /* element gone */ }
      });
    }
  }

  setApiTestBadge(message, tone = '') {
    if (!this.apiTestBadge) return;
    this.apiTestBadge.textContent = message || '';
    this.apiTestBadge.className = 'api-test-badge' + (tone ? ` is-${tone}` : '');
  }

  async handleTestKey() {
    const key = this.settingApiKey.value.trim();
    if (!key) {
      this.setApiTestBadge('Enter a Groq API key first.', 'error');
      return;
    }

    const label = this.btnTestGroqKey?.querySelector('.btn-label');
    this.btnTestGroqKey?.classList.add('is-loading');
    if (this.btnTestGroqKey) this.btnTestGroqKey.disabled = true;
    if (label) label.textContent = 'Testing';

    try {
      if (window.grauqueApi) {
        const result = await window.grauqueApi.testGroqKey(key);
        if (result.success) {
          this.setApiTestBadge(`Connected (${result.modelCount} models verified)`, 'success');
          if (Array.isArray(result.models) && result.models.length > 0) {
            this.updateModelDropdowns(result.models);
          }
        } else {
          this.setApiTestBadge(`Failed: ${result.error}`, 'error');
        }
      }
    } catch (e) {
      this.setApiTestBadge(`Error: ${e.message}`, 'error');
    } finally {
      this.btnTestGroqKey?.classList.remove('is-loading');
      if (this.btnTestGroqKey) this.btnTestGroqKey.disabled = false;
      if (label) label.textContent = 'Test';
    }
  }

  async handleFetchLiveModels() {
    const key = this.settingApiKey.value.trim();
    if (!key) {
      this.setApiTestBadge('Enter a Groq API key first.', 'error');
      return;
    }
    this.btnFetchModels.textContent = 'Fetching…';
    this.btnFetchModels.disabled = true;

    try {
      if (window.grauqueApi) {
        const result = await window.grauqueApi.testGroqKey(key);
        if (result.success && Array.isArray(result.models)) {
          this.updateModelDropdowns(result.models);
          this.setApiTestBadge(`Refreshed (${result.models.length} models)`, 'success');
        } else {
          this.setApiTestBadge(`Failed: ${result.error || 'Unknown error'}`, 'error');
        }
      }
    } catch (e) {
      this.setApiTestBadge(`Error: ${e.message}`, 'error');
    } finally {
      this.btnFetchModels.textContent = 'Refresh list';
      this.btnFetchModels.disabled = false;
    }
  }

  updateModelDropdowns(modelsList) {
    const dropdowns = [this.settingDefaultModel];
    // Filter out decommissioned models
    const filteredModels = modelsList.filter(m => !m.includes('llama') && !m.includes('deepseek'));
    dropdowns.forEach(selectEl => {
      if (!selectEl) return;
      const currentVal = selectEl.value;
      selectEl.innerHTML = '';
      const isSettings = selectEl.id === 'setting-default-model';

      filteredModels.forEach(modelId => {
        const opt = document.createElement('option');
        opt.value = modelId;
        opt.textContent = this.getModelDisplayName(modelId, isSettings);
        selectEl.appendChild(opt);
      });

      if (filteredModels.includes(currentVal)) {
        selectEl.value = currentVal;
      } else {
        selectEl.value = 'openai/gpt-oss-120b';
      }
    });
  }

  async handleSaveSettings() {
    this.settings.apiKey = this.settingApiKey.value.trim();
    this.settings.model = this.settingDefaultModel.value;
    const parsedTemperature = parseFloat(this.settingTemperature.value);
    this.settings.temperature = Number.isFinite(parsedTemperature) ? parsedTemperature : 0.7;
    this.settings.maxTokens = parseInt(this.settingMaxTokens.value, 10) || 4096;
    this.settings.systemPrompt = this.settingSystemPrompt.value.trim();
    this.settings.enableDoubleOption = this.settingEnableDoubleOpt.checked;
    this.settings.enableOptionSpace = this.settingEnableOptSpace.checked;
    if (this.settingEnableWebSearch) this.settings.webSearchEnabled = this.settingEnableWebSearch.checked;
    if (this.settingGlyphAnimals) this.settings.glyphAnimals = this.settingGlyphAnimals.checked;
    this.settings.theme = 'dark';

    if (window.grauqueApi) {
      await window.grauqueApi.saveSettings(this.settings);
    }

    this.applySettingsToUI();
    this.closeSettings();
    this.showToast('Settings saved');
  }

  async refreshSkillsList() {
    if (!this.skillsListContainer) return;
    try {
      if (window.grauqueApi?.listSkills) {
        const skills = (await window.grauqueApi.listSkills()) || [];
        this.skillsListContainer.innerHTML = '';
        if (skills.length === 0) {
          this.skillsListContainer.innerHTML = '<div class="form-hint">No skills found.</div>';
          return;
        }
        skills.forEach(skill => {
          const row = document.createElement('div');
          row.className = 'skill-row';
          row.innerHTML = `<span class="skill-name">${this.escapeHtml(skill.name)}</span><span class="skill-source">${this.escapeHtml(skill.source)}</span>`;
          this.skillsListContainer.appendChild(row);
        });
      }
    } catch (_) {
      // Skills listing is optional.
    }
  }

  refreshDataExportState() {
    const exporter = window.DataExporter;
    if (!exporter) return;

    const activeChat = this.conversations.find(c => c.id === this.activeConversationId);
    const hasChat = Boolean(activeChat && exporter.messageBlocks(activeChat.messages).length > 0);
    const hasChats = (this.conversations || []).some(chat => exporter.messageBlocks(chat.messages).length > 0);
    const hasMemories = this.memoryManager ? this.memoryManager.getMemories().length > 0 : false;

    const apply = (button, enabled, reason) => {
      if (!button) return;
      button.disabled = !enabled;
      button.title = enabled ? '' : reason;
    };
    apply(this.btnExportCurrentChat, hasChat, 'No messages in this chat');
    apply(this.btnExportAllChats, hasChats, 'No chats to export');
    apply(this.btnExportMemories, hasMemories, 'No memories to export');
  }

  exportCurrentChat() {
    if (!window.DataExporter) return;
    const chat = this.conversations.find(c => c.id === this.activeConversationId);
    if (!chat || window.DataExporter.messageBlocks(chat.messages).length === 0) {
      this.showToast('No messages to export.');
      return;
    }

    try {
      const text = window.DataExporter.chatToMarkdown(chat);
      const filename = window.DataExporter.filenameFor('chat', chat);
      window.DataExporter.downloadMarkdown(filename, text);
      this.showToast('Chat exported');
    } catch (_) {
      this.showToast('Export failed.');
    }
  }

  exportAllChats() {
    if (!window.DataExporter) return;
    const chats = (this.conversations || []).filter(chat => window.DataExporter.messageBlocks(chat.messages).length > 0);
    if (chats.length === 0) {
      this.showToast('No chats to export.');
      return;
    }

    try {
      const text = window.DataExporter.allChatsToMarkdown(chats);
      window.DataExporter.downloadMarkdown(window.DataExporter.filenameFor('all'), text);
      this.showToast('All chats exported');
    } catch (_) {
      this.showToast('Export failed.');
    }
  }

  exportMemories() {
    if (!window.DataExporter) return;
    const memories = this.memoryManager ? this.memoryManager.getMemories() : [];
    if (memories.length === 0) {
      this.showToast('No memories to export.');
      return;
    }

    try {
      const text = window.DataExporter.memoriesToMarkdown(memories);
      window.DataExporter.downloadMarkdown(window.DataExporter.filenameFor('memories'), text);
      this.showToast('Memories exported');
    } catch (_) {
      this.showToast('Export failed.');
    }
  }

  escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.app = new GrauqueApp();
});
