const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// 1. Settings and shell markup: one modal, five panes, no duplicate IDs.
const html = read('src/renderer/index.html');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
assert.deepStrictEqual(duplicates, [], `duplicate DOM ids: ${duplicates.join(', ')}`);
assert.strictEqual((html.match(/id="settings-modal"/g) || []).length, 1, 'one settings modal');
assert.strictEqual((html.match(/data-settings-pane=/g) || []).length, 6, 'six settings panes');
assert.strictEqual((html.match(/data-settings-tab=/g) || []).length, 6, 'six settings tabs');
assert(html.includes('data-settings-pane="agents"') && html.includes('data-settings-pane="skills"'), 'agents and skills have their own tabs');
assert(html.includes('settings-overlay'), 'settings opens full screen');
assert(html.includes('id="setting-enable-web-search"'), 'web search toggle exists');
assert(html.includes('id="confirm-modal"'), 'destructive action confirmation exists');
assert(!/data-settings-pane="mcp"/i.test(html), 'MCP settings pane removed');

// 2. Streaming must never overwrite a finished answer (audio/flashcard widgets).
const app = read('src/renderer/js/app.js');
const renderStart = app.indexOf('const updateRender = () => {');
assert(renderStart !== -1, 'streaming renderer exists');
assert(
  app.slice(renderStart, renderStart + 420).includes('if (finalized) return;'),
  'streaming render is guarded after finalization'
);
assert(
  (app.match(/cancelScheduledRender\(\);/g) || []).length >= 3,
  'scheduled renders are cancelled on finish and failure'
);
assert(app.includes('const cancelScheduledRender = () => {'), 'render cancellation helper exists');
const runElStart = app.indexOf('const runEl = (suffix) => {');
assert(runElStart !== -1, 'live run DOM lookup exists');
assert(
  app.slice(runElStart, runElStart + 420).includes('this.activeConversationId !== chat.id'),
  'finished widgets bind to the visible chat, not the cleared live run'
);
assert(app.includes('this.settings.webSearchEnabled !== false'), 'web search setting gates search');
assert(app.includes('requestedCount'), 'quiz setup honors a requested question count');
assert(!/confirm\(`Delete/.test(app), 'chat deletion uses the in-app confirmation');
assert(!/confirm\('Forget/.test(app), 'memory clearing uses the in-app confirmation');
assert(app.includes('if (this.isPdfParsing)'), 'send waits for PDF extraction');
assert(app.includes('getFilePath'), 'file paths come from the Electron bridge');
assert(!html.includes('id="input-new-memory"'), 'manual memory input removed');
assert(
  html.includes('id="memory-items-container"') &&
  html.includes('id="btn-clear-memories"') &&
  html.includes('id="setting-enable-memory"'),
  'memory window keeps list, clear, and toggle'
);
assert(app.includes('queueMemoryLearn') && app.includes('learnFromExchange'), 'finished replies feed the memory queue');

const mainProc = read('src/main/main.js');
assert(mainProc.includes('initUpdater(mainWindow)'), 'updater service starts with the window');
assert(mainProc.includes('forgottenMemories'), 'forgotten memory list has a default');
assert(read('src/renderer/js/memory-manager.js').includes('forgottenMemories'), 'deletions leave tombstones');
assert(read('src/renderer/js/memory-manager.js').includes('hashMemory'), 'tombstones are hashed');

// Classic scripts share one global scope; duplicate top-level constants blank the app.
const vm = require('vm');
const sharedWindow = { window: {}, document: { getElementById: () => null }, console };
sharedWindow.globalThis = sharedWindow;
vm.createContext(sharedWindow);
vm.runInContext(read('src/renderer/js/memory-manager.js'), sharedWindow, { filename: 'memory-manager.js' });
vm.runInContext(read('src/renderer/js/data-export.js'), sharedWindow, { filename: 'data-export.js' });
vm.runInContext(read('src/renderer/js/groq-client.js'), sharedWindow, { filename: 'groq-client.js' });
assert.strictEqual(typeof sharedWindow.window.MemoryManager, 'function', 'memory manager loads');
assert.strictEqual(typeof sharedWindow.window.DataExporter, 'function', 'data exporter loads');
assert.strictEqual(typeof sharedWindow.window.GroqClient, 'function', 'Groq client loads beside them');
const preloadSrc = read('src/main/preload.js');
assert(preloadSrc.includes('checkUpdate') && preloadSrc.includes('installUpdate') && preloadSrc.includes('onUpdateState'), 'updater bridges exposed');
const indexHtml = read('src/renderer/index.html');
assert(indexHtml.includes('id="update-btn"'), 'update pill present in the UI');
assert(indexHtml.includes('id="update-restart-modal"'), 'restart prompt is an in-app modal');
assert(indexHtml.includes('data-settings-pane="data"'), 'Data settings pane exists');
assert(indexHtml.includes('id="btn-export-current-chat"'), 'current chat export exists');
assert(indexHtml.includes('id="btn-export-all-chats"'), 'all chats export exists');
assert(indexHtml.includes('id="btn-export-memories"'), 'memories export exists');
assert(!indexHtml.includes('id="btn-export-chat"'), 'sidebar export removed');
assert(indexHtml.indexOf('js/data-export.js') < indexHtml.indexOf('js/app.js'), 'exporter loads before app');
assert(app.includes('refreshDataExportState'), 'export buttons refresh their enabled state');
assert(app.includes('DataExporter.chatToMarkdown') && app.includes('DataExporter.memoriesToMarkdown'), 'settings use the export helpers');
assert(app.includes('renderUpdatePill'), 'renderer renders updater states');
assert(indexHtml.includes('js/state-store.js'), 'state store loaded before the app');
assert(read('src/renderer/js/quiz-manager.js').includes('saveQuizState'), 'quiz progress persists');
assert(read('src/renderer/js/student-studio.js').includes('saveDeckState'), 'flashcard progress persists');
assert(app.includes('saveDraft') && app.includes('setLastChat'), 'drafts and last chat persist');
const updater = read('src/main/updater.js');
assert(updater.includes('releases/latest'), 'checks the GitHub releases API');
assert(updater.includes('registerIpcHandlers') && updater.includes('if (ipcRegistered) return;'), 'IPC handlers registered once, safe on window recreation');
const updaterCore = read('src/main/updater-core.js');
assert(updaterCore.includes('ASSET_NAME_RE') && updaterCore.includes("arch !== 'arm64' && asset.name.endsWith('-arm64.dmg')"), 'x64 Macs never get the arm64 build and release assets stay pinned to Grauque DMGs');
assert(read('src/renderer/js/quiz-manager.js').includes('quizMatches'), 'quiz resume is fingerprint-checked');
assert(app.includes('quizMatches(savedQuiz, quizData)'), 'boot restore matches the quiz fingerprint');

// Copy works through the Electron bridge, never the permission-gated web API.
['src/renderer/js/app.js', 'src/renderer/js/markdown-renderer.js', 'src/renderer/js/quiz-manager.js'].forEach((f) => {
  assert(!read(f).includes('navigator.clipboard'), f + ' does not use the fragile web clipboard');
});
assert(preloadSrc.includes('copyToClipboard'), 'clipboard bridge exposed');
assert(mainProc.includes('clipboard:write-text') && mainProc.includes('clipboard.writeText'), 'main-process clipboard handler');

// Review-hardening pins.
assert(updater.includes('canTransition'), 'periodic checks never clobber an in-flight update state');
assert(/finally\s*\{[\s\S]*?hdiutil/.test(updater), 'failed installs always unmount the DMG');
assert(/if \(state === 'failed'\) \{[\s\S]{0,600}this\.updateReadyToInstall = false;/.test(app), 'failure resets the restart flag');
assert(/this\.stateStore\.saveDraft\(chatId,/.test(app) && /const chatId = this\.activeConversationId;[\s\S]{0,220}const value = this\.chatInput\.value;/.test(app), 'drafts capture chat + text at typing time');
assert(/deleteConversation\(id, event\) \{[\s\S]{0,700}clearAllForChat\(id\)/.test(app), 'deleting a chat clears its saved state');
const updateFlow = app.slice(app.indexOf('async initUpdateUi'), app.indexOf('renderMessages(messages)'));
assert(!/\balert\(|\bconfirm\(/.test(updateFlow), 'the update flow stays inside the app');

// Menu bar item: the logo lives in the macOS menu bar; a click opens the
// AI usage popover. Option+Space and double-Option still open the quick prompt.
assert((mainProc.match(/sandbox: true/g) || []).length >= 3, 'all renderer windows run sandboxed');
assert(mainProc.includes('function preventRemoteNavigation') && mainProc.includes("String(url).startsWith('file://')"), 'renderers cannot navigate to remote content');
assert(mainProc.includes('new Tray'), 'menu bar item created');
assert(/\.on\('click'[^\n]{0,40}\(\) => toggleUsagePopover\(\)\)/.test(mainProc), 'menu bar click opens the AI usage popover');
assert(mainProc.includes("globalShortcut.register('Alt+Space'") && mainProc.includes('showQuickPrompt()'), 'Option+Space still opens the quick prompt');
assert(require('../package.json').build.mac.extraResources.some(r => r.from === 'build/tray-icon.png'), 'tray icon packaged');
assert(require('../package.json').build.mac.extraResources.some(r => r.from === 'build/tray-icon@2x.png'), 'retina tray icon packaged');
assert(require('fs').existsSync('build/tray-icon.png') && require('fs').existsSync('build/tray-icon@2x.png'), 'tray icons exist at build time');
assert(/nativeImage\.createFromPath\(iconPath\)[\s\S]{0,160}setTemplateImage\(true\)/.test(mainProc), 'menu bar icon is a template image');
assert(!/\balert\(|\bconfirm\(/.test(updateFlow), 'the update flow stays inside the app');
assert(updater.includes('update:state'), 'pushes state to the renderer');
assert(!/\balert\(|\bconfirm\(/.test(updater), 'update flow stays inside the app');

const groqClient = read('src/renderer/js/groq-client.js');
assert(groqClient.includes('selectDocumentContext'), 'long PDFs use page-aware context');
assert(/let systemPrompt =/.test(groqClient), 'system prompt can accept document rules');

// 4.3.2: project workspace restoration, git ceiling, and stream recovery.
assert(app.includes('syncProjectWorkspaceForChat(chat)'), 'opening a project chat restores its workspace');
assert(app.includes('syncProjectWorkspaceForChat(chat, { save: false })'), 'generation syncs project workspace before tools');
assert(app.includes('projectForChat(chat)'), 'chats resolve their project workspace');
assert(mainProc.includes('project.branch ?'), 'main process falls back to the active project workspace');
assert(read('src/main/workspace-terminal.js').includes('GIT_CEILING_DIRECTORIES'), 'git discovery is confined to the workspace');
assert(groqClient.includes('max_completion_tokens'), 'reasoning models use max_completion_tokens');
assert(groqClient.includes('STARVATION_MAX_TOKENS') && groqClient.includes('starvationRetries'), 'starved answers escalate with bounded retries');
assert(groqClient.includes('tool_use_failed') && groqClient.includes('[Tool call correction]'), 'invalid SSE tool calls retry with correction');
assert(groqClient.includes('buildToolInstructions') && groqClient.includes('No workspace folder is selected'), 'tool prompt matches exposed tools');
assert(app.includes('the response was cut off before any text arrived'), 'empty response note is accurate after retries');

// 4.3.3: token-efficient agent rounds and accurate rate-limit handling.
const agentRuntimeSrc = read('src/renderer/js/agent-runtime.js');
assert(groqClient.includes('isQuotaRateLimit'), 'Groq TPM 429s are not mislabeled as plan quota');
assert(groqClient.includes('waitForRateBudget') && groqClient.includes('updateRateBudgetFromResponse'), 'agent rounds pace themselves to the token window');
assert(groqClient.includes('compactAgentMessages') && groqClient.includes('AGENT_TOOL_RESULT_MAX_CHARS'), 'agent transcripts stay bounded across rounds');
assert(groqClient.includes('seenToolCalls.has(callKey)'), 'identical repeated tool calls use the cached result');
assert(agentRuntimeSrc.includes('MAX_TERMINAL_CHARS = 2400') && agentRuntimeSrc.includes('MAX_FILE_CHARS = 6000'), 'tool outputs sent to the model are compact');
assert(app.includes('maxRounds: 8') && app.includes('maxCalls: 16'), 'agent loop has a tighter step budget');
assert(app.includes('const quota = rateLimited'), 'rate-limit UI trusts the client classification');

// 3. Audio overview and speech bridge.
const audioSkill = read('src/main/skills/audio-overview.md');
assert(/never say you cannot generate audio/i.test(audioSkill), 'audio skill must not refuse');
assert(/make \(\?:it\|that\|this\) playable/.test(audioSkill), 'audio skill matches follow-up requests');
assert(/html/i.test(audioSkill), 'audio skill forbids model-generated HTML players');

const preload = read('src/main/preload.js');
assert(preload.includes('synthesizeSpeech'), 'preload exposes native speech synthesis');
const main = read('src/main/main.js');
assert(main.includes('tts:synthesize'), 'main process handles speech synthesis');
assert(main.includes('/usr/bin/say') || main.includes('execFile'), 'native macOS speech is used');

// 4. MCP is gone from the runtime and package graph.
assert(!fs.existsSync(path.join(root, 'src/main/mcp-manager.js')), 'MCP manager removed');
const pkg = read('package.json');
assert(!/modelcontextprotocol/i.test(pkg), 'MCP SDK removed from dependencies');
assert(!/mcp/i.test(preload), 'preload has no MCP bridge');
assert(!/mcpManager|mcp:list-tools|mcp:call-tool/.test(main), 'main process has no MCP handlers');

// 5. Web search relevance and query cleanup.
const { sanitizeSearchQuery, scoreResultsRelevance } = require(path.join(root, 'src/main/web-search.js'));
assert(!read('src/main/web-search.js').includes('net.fetch'), 'web search never builds a Response from a raw status');
assert(!read('src/main/agent-web.js').includes('net.fetch'), 'page reader never builds a Response from a raw status');
assert(read('src/main/web-search.js').includes('fetchTextSafe'), 'web search uses the status-safe SSRF-checked reader');
assert(read('src/main/agent-web.js').includes('requestText'), 'page reader uses the status-safe reader');
assert.strictEqual(sanitizeSearchQuery('web search codestarters.org'), 'codestarters.org');
assert.strictEqual(
  scoreResultsRelevance('codestarters.org', [
    { title: 'Breaking News | CNN', url: 'https://www.cnn.com', snippet: 'CNN news' }
  ]),
  0,
  'unrelated results score zero'
);
assert(
  scoreResultsRelevance('codestarters.org', [
    { title: 'Codestarters Foundation', url: 'https://github.com/Codestarters-Foundation', snippet: 'Codestarters' }
  ]) > 0,
  'relevant results score above zero'
);

// 6. Query extraction strips instructions, not the subject.
// The method lives in the renderer class; keep the source-level guard.
assert(app.includes('summari[sz]e|explain|tell|give'), 'search query drops instruction tails');

// Agent bridge: main owns the workspace and exposes no shell.
assert(mainProc.includes("agent:plan-write"), 'write planning IPC exists');
assert(mainProc.includes("agent:apply-plan"), 'apply plan IPC exists');
assert(preloadSrc.includes('agentPlanWrite') && preloadSrc.includes('agentApplyPlan'), 'agent write bridges exposed');
assert(preloadSrc.includes('agentPickWorkspace') && preloadSrc.includes('agentDetectBrowsers'), 'workspace and browser bridges exposed');
assert(preloadSrc.includes('agentTerminal') && mainProc.includes("agent:terminal"), 'terminal bridge exists');
assert(mainProc.includes("workspace-terminal"), 'terminal engine is main-owned');
assert(read('src/main/workspace-terminal.js').includes('execFile') && !read('src/main/workspace-terminal.js').includes('shell: true'), 'terminal never uses a shell');
assert(read('src/renderer/js/agent-runtime.js').includes("'terminal'"), 'agent tool schema includes the terminal');
assert(read('src/main/workspace-terminal.js').includes("'clone'") && read('src/renderer/js/agent-runtime.js').includes("'publish'"), 'clone and one-approval publish are wired');
assert(preloadSrc.includes('agentPublish') && mainProc.includes("agent:publish"), 'publish bridge exists');
assert(preloadSrc.includes('agentCreateRepo') && mainProc.includes("agent:create-repo"), 'GitHub repo creation bridge exists');
assert(read('src/renderer/js/agent-runtime.js').includes("'create_repo'"), 'agent tool schema includes create_repo');
assert(read('src/main/workspace-terminal.js').includes('isCloneUrl') && /MUTATING_GIT = new Set\(\['add', 'commit', 'push', 'clone', 'init', 'pull', 'checkout'\]\)/.test(read('src/main/workspace-terminal.js')), 'git changes are approval-gated and clone URLs are checked');
assert(preloadSrc.includes('agentPlanDelete') && mainProc.includes("agent:plan-delete"), 'file delete is approval-gated through the write plan');
assert(read('src/main/agent-tools.js').includes('function planDelete') && read('src/renderer/js/agent-runtime.js').includes("'delete_file'"), 'delete_file tool is wired');
assert(app.includes('plan.approveLabel') && app.includes("plan.kind === 'delete'"), 'approval cards use plan labels and delete styling');
assert(mainProc.includes('agentWorkspace') && mainProc.includes('agentBrowser'), 'agent settings defaults exist');
assert(mainProc.includes('loadSettings().agentWorkspace'), 'file IPC reads the saved workspace');
assert(!mainProc.includes('agent:shell'), 'no shell IPC');

// The visual identity stays; features grow around it. Code side panel = ChatGPT-style.
assert(html.includes('id="welcome-word"'), 'welcome word-switcher kept');
assert(html.includes('data-orb'), 'orb identity kept');
assert(html.includes('id="code-panel"'), 'code side panel exists');
assert(html.includes('id="btn-code-panel-copy"') && html.includes('id="btn-code-panel-download"'), 'panel copy and download exist');
assert(app.includes('openCodePanelFromMessage') && app.includes('closeCodePanel'), 'code panel is wired');
const css = read('src/renderer/css/claude.css');
assert(/\.code-panel\.open\s*\{/.test(css), 'code panel has an open state');

// 4.3.4: sidebar orb + Chats/Projects toggle restored, quiet permission card.
assert(/<div class="brand-title-row">\s*<svg data-orb="idle" data-orb-size="20" aria-hidden="true"><\/svg>\s*<span class="brand-name">Grauque<\/span>/.test(html), 'sidebar brand restores the Grauque orb');
assert(/\.brand-title-row\s*\{[^}]*gap:\s*10px/s.test(css) && /\.brand-title-row svg\s*\{[^}]*color:/s.test(css), 'brand orb sits beside the wordmark');
assert(/\.sidebar-tabs\s*\{[^}]*position:\s*relative/s.test(css) && /\.sidebar-tabs\s*\{[^}]*background:\s*rgba\(255,\s*255,\s*255,\s*0\.04\)/s.test(css) && /\.sidebar-tab-glider\s*\{[^}]*background:\s*rgba\(255,\s*255,\s*255,\s*0\.08\)/s.test(css), 'Chats/Projects keeps the segmented rail with a morphing glider');
assert(/\.sidebar-tab\.active\s*\{[^}]*background:\s*transparent/s.test(css), 'active fill lives on the glider, not the button');
assert(!css.includes('.sidebar-tab.active::after'), 'old underline tab style removed');
assert(html.includes('<span class="sidebar-tab-glider"'), 'sidebar tabs include the morphing glider');
assert(html.includes('role="tabpanel"'), 'sidebar views expose tabpanel roles');
assert(html.indexOf('js/sidebar-tabs.js') !== -1 && html.indexOf('js/sidebar-tabs.js') < html.indexOf('js/app.js'), 'sidebar tabs helper loads before app');
assert(app.includes('new window.SidebarTabs('), 'app creates the sidebar tabs controller');
assert(app.includes('this.sidebarTabsController?.sync(selected)'), 'tab changes sync the glider');
assert(/@keyframes\s+sidebar-tab-panel\s*\{/.test(css), 'shared-morph panel animation exists');
assert(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.sidebar-tab-glider\s*\{[^}]*transition:\s*none/s.test(css), 'reduced motion disables the glider transition');
const approvalMarkup = app.slice(app.indexOf('showApprovalCard(msg, idx) {'), app.indexOf('  declineApproval() {'));
assert(!approvalMarkup.includes('approval-icon') && !approvalMarkup.includes('approval-kicker') && !approvalMarkup.includes('approval-count'), 'permission card has no icon tile, kicker, or count pill');
assert(!css.includes('.approval-icon') && !css.includes('.approval-kicker') && !css.includes('.approval-count'), 'old permission card clutter styles removed');
assert(/\.approval-actions \.btn-primary\s*\{[^}]*border-radius:\s*6px/s.test(css) && !/\.approval-card\s*\{[^}]*linear-gradient/s.test(css), 'permission actions stay flat and quiet');
assert(approvalMarkup.includes('approval-diff-details') && approvalMarkup.includes('approval-cancel'), 'permission details and controls stay wired');
assert(/\.diff-line\.add\s*\{[^}]*color:\s*#56d364/s.test(css) && /\.diff-line\.del\s*\{[^}]*color:\s*#ff7b72/s.test(css), 'permission diff marks additions green and deletions red');

// Composer agent chips + Agent settings (Task 9, restyled flat per user).
assert(!html.includes('btn-browse-chip') && !html.includes('btn-files-chip'), 'no pills in the composer');
assert(html.includes('id="settings-agent-browsers"'), 'browser picker lives in settings');
assert(!html.includes('id="browse-popover"') && !html.includes('id="files-popover"'), 'no popover chrome on the composer');
assert(html.includes('id="agent-workspace-path"'), 'Agent settings section exists');
assert(app.includes('renderAgentControls') && app.includes('refreshAgentBrowsers'), 'agent controls are rendered');
assert(app.includes('agentPickWorkspace') && app.includes('agentBrowser'), 'workspace/browser settings wired');

// Agent runs are bound to their chat (Task 10).
assert(app.includes('this.activeRun'), 'active run is tracked');
assert(app.includes('mountActiveRunUI'), 'returning to a chat restores live run UI');
assert(app.includes('declineApproval'), 'stop/delete can decline a pending write');
assert(app.includes('this.activeRun.chatId'), 'run is bound to its chat');

// Agent execution: approvals, activity, sources (Task 11).
assert(html.includes('js/agent-runtime.js'), 'agent runtime loaded');
assert(app.includes('window.AgentRuntime.createToolExecutor'), 'tool executor wired');
assert(app.includes('createApprovalGate'), 'approval gate wired');
assert(app.includes('onToolCallStart'), 'intermediate narration can be cleared');
assert(app.includes('assistantMsg.activity'), 'activity persists on the message');
assert(app.includes('pendingApproval'), 'approval cards are transient');
assert(app.includes('webSearchEnabled = true'), 'explicit web requests enable web tools');
assert(css.includes('.agent-activity') && css.includes('.approval-card'), 'agent UI styles exist');
// Canvas panel — created files open beside the chat, closable and reopenable.
assert(html.includes('id="canvas-panel"'), 'created-file canvas panel exists');
assert(app.includes('openCanvasFile'), 'agent writes open the canvas');
assert(app.includes('registerAgentFile'), 'created files are tracked on the message');
assert(css.includes('.canvas-preview-toggle'), 'canvas has a code/preview toggle');
assert(!html.includes('id="canvas-restore-tab"'), 'no files grip floating on the edge');

// Slash commands — basic, opencode-style (user request).
assert(html.includes('id="slash-menu"'), 'slash command menu exists');
assert(app.includes('slashCommands'), 'slash commands are defined');
assert(app.includes('completeSlashCommand'), 'slash completion is wired');
assert(app.includes('expandSlashPrompt'), 'prompts expand at send time');

// Premium pass: calm status, quiz-style code launcher, ChatGPT-exact reply text.
assert(!html.includes('status-orb-slot'), 'no blinking orb in the live status row');
assert(!app.includes('mountStatusOrb'), 'status orb mount removed');
assert(!app.includes('.code-expand-btn'), 'no expand button cluttering code headers');
assert(app.includes('renderCodeLauncher'), 'code gets a quiz-style Open launcher');
assert(/\.assistant-body\s*\{[^}]*background:\s*transparent/s.test(css), 'assistant replies are plain text, ChatGPT-exact');
assert(css.includes('.code-launcher'), 'code launcher styles exist');

// Codex-style run control + no stray pills on the main screen.
assert(html.includes('id="workspace-select"') && html.includes('id="workspace-pop"'), 'composer has a quiet workspace selector');
assert(app.includes('closeWorkspacePop') && app.includes('workspaceWebToggle'), 'run selector is wired');
assert(css.includes('.workspace-select-btn'), 'selector is quiet text, not a pill');
assert(/\.update-pill\.is-latest\s*\{[^}]*display:\s*none/s.test(css), 'no up-to-date pill on the main screen');
assert(/\.update-pill\s*\{[^}]*padding:\s*1\.5px[^}]*border-radius:\s*999px/s.test(css), 'update pill reserves room for the shine ring');
const shineBase = css.slice(css.indexOf('.update-pill::before'), css.indexOf('.update-pill::before') + 900);
assert(shineBase.includes('mask-composite: exclude') && shineBase.includes('-webkit-mask-composite: xor'), 'shine ring uses the Magic UI border mask');
assert(shineBase.includes('background-size: 300% 300%') && shineBase.includes('pointer-events: none'), 'shine ring is a non-blocking gradient sweep');
assert(/\.update-pill\.is-available::before,\s*\.update-pill\.is-downloading::before,\s*\.update-pill\.is-ready::before\s*\{[^}]*animation:\s*update-shine/s.test(css), 'shine animates only on active update states');
assert(/@keyframes\s+update-shine\s*\{/.test(css), 'shine border keyframes exist');
assert(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.update-pill::before\s*\{[^}]*animation:\s*none/s.test(css), 'reduced motion stills the shine border');

// 4.4.0: BeUI components adapted beside Morphing Tabs — Thinking Shimmer,
// Agent Progress, and Animated Toast Stack.
assert(/\.status-label\s*\{[^}]*background-clip:\s*text/s.test(css) && /\.status-label\s*\{[^}]*animation:\s*status-shimmer/s.test(css), 'thinking shimmer runs on the live status label');
assert(/@keyframes\s+status-shimmer\s*\{/.test(css), 'thinking shimmer keyframes exist');
assert(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.status-label\s*\{[^}]*animation:\s*none[^}]*background:\s*none/s.test(css), 'reduced motion stills the thinking shimmer');
assert(/\.status-elapsed\s*\{[^}]*font-variant-numeric:\s*tabular-nums/s.test(css), 'agent progress timer uses tabular numerals');
assert(html.indexOf('js/agent-progress.js') !== -1 && html.indexOf('js/agent-progress.js') < html.indexOf('js/app.js'), 'agent progress helper loads before app');
assert(app.includes('AgentProgress.formatElapsed'), 'live status uses the Agent Progress formatter');
assert(app.includes('status-elapsed'), 'live status renders the elapsed timer');
assert(html.indexOf('js/toast-stack.js') !== -1 && html.indexOf('js/toast-stack.js') < html.indexOf('js/app.js'), 'toast stack helper loads before app');
assert(html.includes('id="toast-stack"'), 'toast stack container exists');
assert(app.includes('new window.ToastStack('), 'app creates the toast stack');
assert(css.includes('.toast-stack') && css.includes('.toast-item') && /@keyframes\s+toast-enter\s*\{/.test(css), 'toast stack styles exist');
assert(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.toast-item\s*\{[^}]*animation:\s*none/s.test(css), 'reduced motion stills toast enter animation');

// 4.5.0: Spell UI adaptations in Settings.
assert(html.indexOf('js/keycaps.js') !== -1 && html.indexOf('js/keycaps.js') < html.indexOf('js/app.js'), 'keycap helper loads before app');
assert(html.indexOf('js/copy-button.js') !== -1 && html.indexOf('js/copy-button.js') < html.indexOf('js/app.js'), 'copy button helper loads before app');
assert(html.includes('data-shortcut="cmd+k"') && html.includes('id="btn-copy-skills-path"') && html.includes('id="btn-copy-workspace"'), 'settings carries Spell UI shortcuts and copy buttons');

// 4.5.0 follow-up: sidebar joins the app's blue-black palette and the branch
// selector uses a standard git-branch icon + real check icon (no CSS glyphs).
assert(/\.sidebar\s*\{[^}]*--sidebar-bg:\s*#0c0d14/s.test(css) && /\.sidebar\s*\{[^}]*--sidebar-hover:\s*rgba\(232,\s*235,\s*247,\s*0\.055\)/s.test(css) && /\.sidebar\s*\{[^}]*--sidebar-border:\s*rgba\(232,\s*235,\s*247,\s*0\.07\)/s.test(css), 'sidebar matches the app blue-black palette');
assert(!css.includes('--sidebar-bg: #171717') && !css.includes('--sidebar-bg: #212121'), 'old warm-grey sidebar palette is gone');
assert(!html.includes('M15 12H9c0-3 3-3 6-3'), 'malformed branch icon path is removed');
assert(html.includes('d="M18 9a9 9 0 0 1-9 9"') && html.includes('<circle cx="18" cy="6" r="3">') && html.includes('<circle cx="6" cy="18" r="3">'), 'branch selector uses a standard git-branch icon');
assert(!css.includes('.branch-row.selected::after'), 'branch menu no longer draws a CSS check glyph');
assert(app.includes('branch-check-icon') && app.includes("Iconly.svg('tick-square'"), 'branch menu renders a real check icon');

// 4.5.2: quiz redesign, docked side sectors, and wave audio scrubber.
const shellStart = html.indexOf('<div class="app-container">');
const shellEnd = html.indexOf('<!-- Update ready modal -->');
const appShell = html.slice(shellStart, shellEnd);
assert(appShell.includes('id="code-panel"') && appShell.includes('id="canvas-panel"') && appShell.includes('id="quiz-panel"'), 'code, canvas, and quiz panels dock inside the app shell');
const quizManagerSrc = read('src/renderer/js/quiz-manager.js');
assert(quizManagerSrc.includes('quiz-question-rail') && quizManagerSrc.includes('quiz-question-tab') && !quizManagerSrc.includes('quiz-step-pill') && !quizManagerSrc.includes('quiz-pills-row'), 'quiz questions use a linear rail, not circular pills');
assert(quizManagerSrc.includes('quiz-view-switch') && quizManagerSrc.includes('quiz-difficulty-badge'), 'quiz top bar uses a segmented view switch and difficulty badge');
assert(quizManagerSrc.includes('kbd class="spell-kbd"') && quizManagerSrc.includes('1</kbd>') && quizManagerSrc.includes('4</kbd>'), 'quiz keyboard hints use Spell UI keycaps');
assert(css.includes('.quiz-question-tab') && css.includes('.quiz-question-rail') && !css.includes('.quiz-step-pill'), 'old circular quiz pills are removed');
assert(/\.code-panel\.open\s*\{[^}]*width:\s*clamp\(360px,\s*40vw,\s*540px\)/s.test(css) && /\.canvas-panel\.open\s*\{[^}]*width:\s*clamp\(380px,\s*44vw,\s*580px\)/s.test(css) && /\.quiz-panel\.open\s*\{[^}]*width:\s*clamp\(360px,\s*38vw,\s*460px\)/s.test(css), 'side panels dock as flexible sectors');
assert(!html.includes('btn-minimize-quiz') && !html.includes('quiz-restore-tab') && !/minimiz/i.test(css) && !/minimiz/i.test(app), 'code and quiz sectors have no minimize control — only the close X');
assert(/\.code-panel,\s*\.canvas-panel,\s*\.quiz-panel\s*\{[^}]*position:\s*relative/s.test(css), 'side panels are in-flow sectors, not fixed overlays');
const openCodeFn = app.slice(app.indexOf('openCodePanelFromMessage(msg, idx) {'), app.indexOf('renderCodePanelBlock(block) {'));
assert(openCodeFn.includes('this.closeQuizPanel()'), 'opening the code panel closes the quiz sector');
const openQuizFn = app.slice(app.indexOf('openQuizPanel(quizData) {'), app.indexOf('renderQuizLauncher(bodyEl, quizData, launcherId) {'));
assert(openQuizFn.includes('this.closeCodePanel()') && openQuizFn.includes('this.closeCanvas()'), 'opening the quiz closes other side sectors');
const studioSrc = read('src/renderer/js/student-studio.js');
assert(studioSrc.includes('audio-wave-slider') && studioSrc.includes('audio-wave-bars') && studioSrc.includes('paintWave') && studioSrc.includes('length: 32'), 'audio overview uses the 32-bar wave scrubber');
assert(css.includes('.audio-wave-slider') && css.includes('.audio-wave-bar.filled') && css.includes('.audio-wave-playhead'), 'wave scrubber styles exist');

// Hidden means hidden: no CSS display rule may resurrect a hidden shell.
assert(/\[hidden\]\s*\{[^}]*display:\s*none\s*!important/.test(css), 'hidden attribute always wins over display rules');

// v3: permission requests dock above the message bar, never inside answers.
assert(html.includes('id="approval-dock"'), 'approval dock exists above the message bar');
assert(css.includes('.approval-dock'), 'dock styles exist');
assert(app.includes("getElementById('approval-dock')"), 'approvals render into the dock');
assert(app.includes('approval-diff-details'), 'diffs are collapsed until asked for');
assert(!/approval-\$\{/.test(app.split('showApprovalCard')[1] || ''), 'no approval card inside message rows');

// v3: projects give coding work a home on the sidebar.
assert(html.includes('data-sidebar-tab="chats"') && html.includes('data-sidebar-tab="projects"'), 'sidebar has Chats and Projects tabs');
assert(html.includes('id="sidebar-projects-list"'), 'projects list exists');
assert(app.includes('createProject') && app.includes('renderProjectsList'), 'projects are managed');
assert(app.includes('activateProject') && app.includes('exitProject'), 'project switching is wired');
assert(mainProc.includes('projects: []') && mainProc.includes('activeProjectId'), 'projects persist in settings');

// v3: branches — subfolders inside the project, selected from the message bar.
assert(html.includes('id="branch-select"') && html.includes('id="branch-pop"'), 'branch selector exists in the message bar');
assert(app.includes('selectBranch') && app.includes('createBranchFromInput'), 'branch switching and creation are wired');
assert(preloadSrc.includes('agentMkdir') && mainProc.includes('agent:mkdir'), 'branch folders are created through the bridge');

// v3.1: glyph home — fonts, glass material, and the refraction filter.
assert(fs.existsSync(path.join(root, 'src/renderer/fonts/geist.woff2')), 'Geist is bundled');
assert(fs.existsSync(path.join(root, 'src/renderer/fonts/geistmono.woff2')), 'Geist Mono is bundled');
const fontBlocks = css.match(/@font-face\s*\{[^}]*\}/g) || [];
const geistBlock = fontBlocks.find((b) => /font-family:\s*'Geist'/.test(b) && /fonts\/geist\.woff2/.test(b));
assert(geistBlock && /font-display:\s*swap/.test(geistBlock), 'Geist is self-hosted with swap');
const monoBlock = fontBlocks.find((b) => /font-family:\s*'Geist Mono'/.test(b) && /fonts\/geistmono\.woff2/.test(b));
assert(monoBlock && /font-display:\s*swap/.test(monoBlock), 'Geist Mono is self-hosted with swap');
assert(html.includes('id="liquid-glass"'), 'liquid glass filter is inline');
assert(/feTurbulence[^>]*baseFrequency="0\.007 0\.011"/.test(html), 'filter uses the brief ripple values');
assert(/feDisplacementMap[^>]*scale="40"/.test(html), 'filter displaces at the brief scale');
assert(/userAgent[^;]{0,120}Chrome\//.test(html), 'Chromium is detected for the displacement filter');
assert(/\.glass\s*\{[^}]*backdrop-filter:[^}]*var\(--blur/s.test(css), 'glass surfaces take a --blur backdrop');

// v3.1: the glyph field — canvas behind the app, no species switcher.
assert(/<main class="main-content">\s*(?:<!--[\s\S]*?-->\s*)*<canvas class="glyph-field" id="glyph-canvas" aria-hidden="true"/.test(html), 'glyph canvas is the first child of main and aria-hidden');
assert(html.indexOf('js/glyph-core.js') < html.indexOf('js/glyph-animals.js') &&
  html.indexOf('js/glyph-animals.js') < html.indexOf('js/app.js'), 'glyph scripts load before the app');
assert(!html.includes('id="choices"'), 'no species switcher in the app');
const glyphAnimals = read('src/renderer/js/glyph-animals.js');
const glyphCore = read('src/renderer/js/glyph-core.js');
assert(glyphAnimals.includes('window.GlyphAnimals'), 'engine exposes its API');
assert(glyphAnimals.includes('window.GlyphCore'), 'engine consumes the pure core');
assert(glyphAnimals.includes("prefers-reduced-motion"), 'engine honours reduced motion');

// v3.1: flock, trails, and every species. Scatter is intentionally gone.
assert(!glyphAnimals.includes('scatter(') && !glyphAnimals.includes('onPointerDown'), 'click-to-scatter is gone');
assert(!html.includes('glyph-hint'), 'no scatter hint remains');
assert(glyphAnimals.includes('populationTarget'), 'flock population comes from the core');
assert(glyphAnimals.includes('trail'), 'trail energy field exists');
for (const fn of ['drawMoth', 'drawRabbit', 'drawTurtle', 'drawSquid', 'drawOwl', 'drawFlyingFish', 'drawEagle']) {
  assert(glyphAnimals.includes(fn), `${fn} exists`);
}
assert(!glyphAnimals.includes('pellet'), 'turtle pellet feeding is gone with scatter');

// v3.1: tweaks panel — schema-driven, persistent, resettable.
assert(glyphAnimals.includes('COMMON_GROUPS'), 'tweaks build from the core schema');
assert(glyphAnimals.includes('wild-tab:tweaks:'), 'tweaks persist per species');
assert(glyphAnimals.includes('dblclick'), 'double-click resets a row');
assert(glyphAnimals.includes('Reset all?'), 'reset asks for confirmation');
assert(html.includes('data-settings-tab="home"') && html.includes('data-settings-pane="home"'), 'Home settings tab exists');
assert(html.includes('id="glyph-tweaks-host"'), 'tweaks live inside Settings');
assert(!html.includes('id="tweaks-opener"') && !glyphAnimals.includes('tweaks-opener'), 'no floating Tweaks button');
assert(glyphAnimals.includes('glyph-tweaks-host'), 'engine mounts its controls in the settings host');
assert(!glyphAnimals.includes('wild-tab:tweaks-open'), 'no floating-panel open state');
assert(html.includes('id="glyph-moods"') && html.includes('data-glyph-preset="calm"') && html.includes('data-glyph-preset="lively"'), 'plain-language moods lead the Home pane');
assert(glyphAnimals.includes('MOOD_KEYS') && glyphAnimals.includes('applyMood'), 'moods drive the tuning schema');
assert(html.includes('<details class="glyph-advanced disclosure"') && html.includes('id="glyph-tweaks-host"'), 'fine controls live under Advanced');
assert(html.includes('id="settings-save-hint"') && app.includes('Home changes save as you go.'), 'Home footer explains automatic saving');
assert(css.includes('.glyph-mood.active'), 'the selected mood is visibly marked');

// v3.1: home stage and reduced motion.
assert(!html.includes('id="welcome-screen"'), 'old welcome block retired');
assert(html.includes('id="glyph-masthead"') && html.includes('id="glyph-greeting"'), 'masthead and greeting exist');
assert(html.includes('glyph-avatar'), 'logo mark exists');
assert(!/\.glyph-avatar::before/.test(css), 'avatar is just the logo, not a striped grille');
assert(app.includes('Good morning.') && app.includes('Still up?'), 'nameless greeting is time-aware');
assert(css.includes('body.state-welcome'), 'home state drives the layout');
assert(/body\.state-welcome\s+\.input-area[^{]*\{[^}]*flex:\s*1[^}]*justify-content:\s*flex-end/s.test(css), 'home state fills the stage and docks the composer');
assert(/body\.state-welcome\s+\.glyph-masthead[^{]*\{[^}]*margin-top:\s*auto[^}]*margin-bottom:\s*auto/s.test(css), 'greeting centres between the top and the composer');
assert(css.includes('glyph-greeting') && css.includes('text-shadow'), 'greeting carries its legibility shadow');
assert(/\.glyph-field\s*\{[^}]*width:\s*100vw[^}]*height:\s*100vh/s.test(css), 'glyph field has a stable viewport-sized CSS box');
assert(glyphAnimals.includes('    prepare,'), 'prepare is part of the engine API');
assert(glyphAnimals.includes('window.innerWidth') && glyphAnimals.includes('window.innerHeight'), 'canvas sizing comes from the window, not its own feedback loop');
assert(glyphAnimals.includes('REDUCED_RATE'), 'reduced motion drifts gently instead of freezing');

// v3.2: performance budget and cheaper glass.
assert(glyphAnimals.includes('const DPR_CAP = 1;'), 'field renders at CSS resolution');
assert(!glyphAnimals.includes('HOME_FRAME_MS') && !glyphAnimals.includes('CHAT_FRAME_MS'), 'one shared field rate');
assert(/const FIELD_FRAME_MS = 1000 \/ 60/.test(glyphAnimals), 'field targets 60fps');
assert(glyphAnimals.includes('slowFps: 52') && glyphAnimals.includes('refineFps: 57') && glyphAnimals.includes('slowDrawMs: 18') && glyphAnimals.includes('refineDrawMs: 9'), 'quality controller is tuned to a 60fps budget');
assert(glyphAnimals.includes('function flushBatch') && glyphAnimals.includes('activeFillBatch') && glyphAnimals.includes('pushFill') && glyphAnimals.includes('pushGlyph'), 'canvas draw calls are batched by style');
assert(glyphAnimals.includes('function syncDrawOrder') && glyphAnimals.includes('state.drawOrder'), 'field draw order is cached instead of sorting every frame');
assert(glyphAnimals.includes('function lobeProfileTable') && glyphAnimals.includes('_lobeCache') && glyphAnimals.includes('LOBE_STEPS'), 'wing lobes use precomputed profile tables');
assert(glyphAnimals.includes('function bladeFast') && glyphAnimals.includes('turtlePrepare'), 'turtle flippers cache direction vectors and reject empty regions cheaply');
assert(glyphAnimals.includes('state.pacer.recentFps()'), 'adaptation uses the rolling render rate');
assert(glyphAnimals.includes('pacer.due(now)'), 'render loop uses the pacer');
assert(!glyphAnimals.includes('lastRenderAt < budget'), 'old elapsed-time gate is gone');
assert(glyphCore.includes('function createPacer'), 'pacer is pure and testable');
assert(glyphCore.includes('function createQualityController'), 'quality adaptation is pure and testable');
assert(glyphAnimals.includes('pacing: () =>'), 'pacing telemetry exists');
assert(glyphAnimals.includes('drawFrame(true)'), 'live frames drive adaptation');
assert(!glyphAnimals.includes('homeBudget'), 'adaptation is not Home-only');
const startBody = glyphAnimals.slice(glyphAnimals.indexOf('async function start()'), glyphAnimals.indexOf('function onVisibilityChange'));
assert(!startBody.includes('state.raf = requestAnimationFrame'), 'start never races an existing loop');
assert(startBody.includes('wake();'), 'start joins the existing loop instead of scheduling a duplicate');
assert(/state\.quality\.arm\(state\.lastFrameAt\)/.test(glyphAnimals) && /state\.quality\.reset\(performance\.now\(\)\)/.test(glyphAnimals), 'warm-up starts with the loop and resets on changes');
assert(glyphAnimals.includes("alpha: false"), 'field canvas is opaque');
assert(glyphAnimals.includes('state.quality.sample') && glyphCore.includes('createQualityController'), 'the field adapts through the quality controller');
assert(app.includes("classList.add('settings-open')") && glyphAnimals.includes("contains('settings-open')"), 'the field pauses behind Settings');
assert(css.includes('body.glyph-live .sidebar'), 'sidebar drops its backdrop filter while the field is live');
assert(!/html\.liquid\s+\.input-box-card\.composer/.test(css), 'composer skips the expensive displacement filter');

// v3.2 audit: bug fixes and performance caches.
assert(!glyphAnimals.includes('swimSpeed'), 'turtleMotion has no undefined swimSpeed reference');
assert((app.match(/^\s*declineApproval\s*\(\)\s*\{/gm) || []).length === 1, 'real declineApproval is not shadowed by an old stub');
assert(/appendMessageElement\([^)]*\)\s*\{[\s\S]{0,120}classList\.remove\('state-welcome'\)/.test(app), 'sending a first message exits welcome state');
assert(/bareCommand\s*=\s*text\.match\(\/\^\\\/\(new\|folder\|browse\)\$\/i\)/.test(app), '/folder slash command executes locally');
assert(/stopDoubleOptionListener\(\);\s*\n\s*if\s*\(currentSettings\.enableDoubleOption/.test(mainProc), 'disabling Double-tap Option stops the listener');
assert(read('src/renderer/js/markdown-renderer.js').includes('prismCache'), 'MarkdownRenderer caches Prism highlights');

// 4.5.4 bug bash: state, settings, quick prompt, quiz/deck fingerprints,
// markdown fence escaping, and model migration pins.
assert(app.includes('Number.isFinite(parsedTemperature)'), 'saving temperature 0 is not replaced by the default');
assert(/setActiveConversation\(id\) \{[\s\S]{0,520}clearAttachedImage\(\);[\s\S]{0,80}clearAttachedPdf\(\);/.test(app), 'switching chats clears both image and PDF attachments');
assert(mainProc.includes('!mainWindow || mainWindow.isDestroyed()'), 'Dock activate recreates a closed main window even when the quick-prompt window exists');
assert(mainProc.includes("once('did-finish-load', sendPrompt)"), 'quick-prompt submit waits for a recreated window to finish loading');
assert(read('src/renderer/js/state-store.js').includes('deckMatches'), 'deck resume is content-fingerprinted');
assert(quizManagerSrc.includes('questionsKey'), 'saved quiz state records a question fingerprint');
assert(app.includes("this.settings.model !== 'qwen/qwen3.8-27b'") && mainProc.includes("parsed.model !== 'qwen/qwen3.8-27b'"), 'current vision model is not treated as legacy on load');
assert(read('src/renderer/js/markdown-renderer.js').includes('safeLangAttr'), 'markdown code fence language is escaped');
assert(!read('index.html').includes('petalyx') && read('index.html').toLowerCase().includes('grauque'), 'landing page is branded for Grauque');

// Quick prompt: minimal HeroUI Card + liquid-glass refraction, readable input,
// no clipped transparent-window blur/outer-shadow halo, and no Option+Space hint.
const quickPromptHtml = read('src/renderer/quick-prompt.html');
assert(!quickPromptHtml.includes('backdrop-filter'), 'quick prompt has no rectangular window blur halo');
assert(!/\.quick-box\s*\{[^}]*0 24px 64px/.test(quickPromptHtml), 'quick prompt has no clipped outer drop shadow');
assert(quickPromptHtml.includes('class="card quick-box"') && quickPromptHtml.includes('class="separator separator--horizontal"') && quickPromptHtml.includes('class="kbd"'), 'quick prompt uses HeroUI Card/Separator/Kbd patterns');
assert(quickPromptHtml.includes('filter: url(#liquid-glass)') && quickPromptHtml.includes('feDisplacementMap'), 'quick prompt uses clipped liquid-glass refraction');
assert(quickPromptHtml.includes('font-size: 19px') && quickPromptHtml.includes('Ask Grauque anything…'), 'quick prompt keeps readable 19px input text');
assert(quickPromptHtml.includes('--foreground: #f4f5f7') && quickPromptHtml.includes('--muted: #9aa0b0') && quickPromptHtml.includes('color: #d0d1d8'), 'quick prompt keeps readable local contrast tokens');
assert(!quickPromptHtml.includes('⌥') && !quickPromptHtml.includes('Option+Space'), 'quick prompt does not advertise the Option+Space shortcut');

// 4.6.1 composer cleanup: Prompt Library is gone and the original plain +
// attach button is back.
assert(!html.includes('btn-prompt-library') && !html.includes('prompt-library-pop') && !html.includes('js/prompt-library.js'), 'Prompt Library is removed from the composer');
assert(!app.includes('window.PromptLibrary') && !app.includes('promptLibrary'), 'no Prompt Library runtime remains');
assert(/<button class="toolbar-icon-btn" id="btn-attach-file"[^>]*>[\s\S]{0,220}<line x1="12" y1="5" x2="12" y2="19"><\/line>[\s\S]{0,80}<line x1="5" y1="12" x2="19" y2="12"><\/line>/.test(html), 'the original plain + attach button is restored');
assert(app.includes('<circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle>') && !app.includes("Iconly.svg('more-square'"), 'chat options keep the original three-dot icon');
assert(html.includes('id="halo-dropzone"') && html.includes('halo-dropzone-rim') && html.includes('id="halo-dropzone-glyphs"'), 'Halo Dropzone overlay exists');
assert(html.includes('id="pdf-file-icon"') && html.includes('js/file-icons.js'), 'file icons are loaded');
assert(html.indexOf('js/file-icons.js') < html.indexOf('js/app.js'), 'file icon helper loads before app');
assert(app.includes('window.FileIcons.svgFor'), 'app wires File Icons');
assert(app.includes('isSupportedAttachment') && app.includes('handleChosenFile') && app.includes("window.addEventListener('drop'"), 'window-level Halo Dropzone drop handling exists');
assert(app.includes('insertPrompt(quoted)') && app.includes('window.FileIcons.svgFor(path)'), 'selection quoting and canvas tab icons stay wired');
assert(app.includes('svgFor(msg.pdf.sourcePath'), 'PDF chips use file icons');

assert(html.includes('id="scroll-anchor-btn"') && html.includes('id="selection-toolbar"'), 'scroll anchor and selection toolbar markup exist');
assert(html.includes('id="btn-quote-selection"') && html.includes('id="btn-copy-selection"'), 'selection toolbar exposes quote and copy');
assert(app.includes('isNearBottom(threshold = 120)') && app.includes('scrollToBottom({ force = true, smooth = false } = {})'), 'scroll anchoring guards the reader position');
assert(app.includes('navigateInputHistory') && app.includes('getInputHistory'), 'composer input history is wired');
assert(app.includes('quoteSelection()') && app.includes('updateSelectionToolbar()'), 'selection quote/copy handlers are wired');
assert(app.includes('formatMessageTiming') && app.includes('renderMessageTiming'), 'message timing stats render under replies');
const orbBridge = read('src/renderer/vendor/thinking-orbs-bridge.js');
assert(orbBridge.includes("const decorative = svg.getAttribute('aria-hidden') === 'true'") && orbBridge.includes('label: decorative ? undefined'), 'decorative orbs no longer pollute accessible names');
assert(!/<svg data-orb=(?![^>]*aria-hidden="true")/.test(html), 'every static main-window orb is decorative');
assert(app.includes('`Model: ${activeName}`'), 'model selector exposes a clear accessible name');
assert(app.includes('assistantMsg.metrics = finalMetrics'), 'final response metrics are persisted for timing');
assert(!html.includes('home-suggestions') && !html.includes('Suggested prompts') && !app.includes('home-suggestions'), 'no starter prompt chips were added');

assert(html.includes('class="messages-container" id="messages-container" data-scroll-shadow"') || /id="messages-container"[^>]*data-scroll-shadow|data-scroll-shadow[^>]*id="messages-container"/.test(html), 'messages container opts into ScrollShadow');
assert(html.includes('class="sidebar-history" data-scroll-shadow') && html.includes('class="settings-content" data-scroll-shadow'), 'sidebar and settings opt into ScrollShadow');
assert(/id="quiz-panel-body"[^>]*data-scroll-shadow/.test(html), 'quiz panel opts into ScrollShadow');
for (const script of ['js/scroll-shadow.js', 'js/disclosure.js', 'js/tooltip-layer.js']) {
  assert(html.includes(script) && html.indexOf(script) < html.indexOf('js/app.js'), `${script} loads before app`);
}
assert(html.includes('class="settings-advanced disclosure" data-disclosure') && html.includes('class="glyph-advanced disclosure" data-disclosure'), 'settings details use Disclosure');
assert(app.includes('disclosureIndicator()') && app.includes('reasoning-details disclosure') && app.includes('agent-activity disclosure'), 'reasoning and agent panels use Disclosure');
assert(app.includes('window.ScrollShadow?.refresh?.(this.messagesContainer)') && app.includes('window.ScrollShadow?.refresh?.(this.settingsContent)'), 'dynamic scroll surfaces refresh shadows');
assert(quizManagerSrc.includes("meter.setAttribute('role', 'meter')") && quizManagerSrc.includes('quiz-meter-fill'), 'quiz progress uses the Meter pattern');
assert(css.includes('HeroUI adaptations') && css.includes('Copyright 2025 NextUI Inc.') && css.includes('Apache-2.0'), 'CSS credits HeroUI');
assert(css.includes('.scroll-shadow--vertical') && css.includes('.tooltip[data-entering="true"]') && css.includes('.disclosure-indicator') && css.includes('.quiz-meter-fill'), 'HeroUI adaptation styles exist');
assert(css.includes('Cult UI adaptations') && css.includes('Copyright (c) 2023 Jordan-Gilliam') && css.includes('.halo-dropzone'), 'CSS credits and styles Cult UI components');
assert(css.includes('assistant-ui adaptations') && css.includes('Copyright (c) 2026 AgentbaseAI Inc.') && css.includes('.scroll-anchor-btn') && css.includes('.selection-toolbar') && css.includes('.message-timing'), 'CSS credits and styles assistant-ui refinements');
const usagePopoverMarkup = read('src/renderer/usage-popover.html');
assert(usagePopoverMarkup.includes('usage-meter-track') && !usagePopoverMarkup.includes('usage-check') && !usagePopoverMarkup.includes('usage-caret') && read('src/main/main.js').includes('toggleUsagePopover'), 'menu-bar usage popover is present, checkmark-free, and docked without a caret');

console.log('PASS release regression checks');
