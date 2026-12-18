const { app, BrowserWindow, ipcMain, globalShortcut, screen, shell, net, session, systemPreferences, dialog, clipboard, Tray, nativeImage } = require('electron');
const { initUpdater } = require('./updater');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { exec, execFile } = require('child_process');
const pdfParser = require('./pdf-parser');
const skillsManager = require('./skills-manager');
const { searchWeb } = require('./web-search');
const agentTools = require('./agent-tools');
const workspaceTerminal = require('./workspace-terminal');
const { readUrl } = require('./agent-web');
const { readTextBounded } = require('./updater-io');
const { sanitizeTtsVoice, pruneTtsCache } = require('./tts-utils');
const { UsageStore } = require('./usage-store');
const {
  startDoubleOptionListener,
  stopDoubleOptionListener,
  getAccessibilityStatus
} = require('./double-option-listener');

let mainWindow = null;
let quickPromptWindow = null;
let usageWindow = null;
let usagePopoverBlurredAt = 0;

// Renderers load local files only. Model output or a malformed link must not
// be able to navigate a window to remote content.
function preventRemoteNavigation(webContents) {
  webContents.on('will-navigate', (event, url) => {
    if (!String(url).startsWith('file://')) event.preventDefault();
  });
}

const settingsPath = path.join(app.getPath('userData'), 'settings.json');
const usageStore = new UsageStore({ filePath: path.join(app.getPath('userData'), 'usage.json') });

const defaultSettings = {
  apiKey: '',
  model: 'openai/gpt-oss-120b',
  temperature: 0.7,
  maxTokens: 4096,
  systemPrompt: '',
  enableDoubleOption: true,
  enableOptionSpace: true,
  enableMemory: true,
  webSearchEnabled: true,
  // The living ASCII home background is on from the first install.
  glyphAnimals: true,
  agentWorkspace: '',
  agentBrowser: 'default',
  memories: [],
  forgottenMemories: [],
  projects: [],
  activeProjectId: '',
  theme: 'dark'
};

function loadSettings() {
  try {
    if (fs.existsSync(settingsPath)) {
      const data = fs.readFileSync(settingsPath, 'utf8');
      const parsed = JSON.parse(data);
      // 800 was the old default, which routinely cut off longer answers and quizzes.
      if (parsed.maxTokens === 800) parsed.maxTokens = 4096;
      // Migrate deprecated models automatically if present
      if (parsed.model && (
        parsed.model.includes('llama') ||
        parsed.model.includes('deepseek') ||
        parsed.model.includes('gemma') ||
        parsed.model.includes('mixtral') ||
        (parsed.model.includes('qwen') && parsed.model !== 'qwen/qwen3.8-27b')
      )) {
        parsed.model = 'openai/gpt-oss-120b';
      }
      // Older builds stored tool servers that are no longer used. Web
      // search is built in now, so drop that legacy configuration.
      delete parsed.mcpServers;
      return { ...defaultSettings, ...parsed };
    }
  } catch (err) {
    console.warn('[Grauque] Error loading settings:', err);
  }
  return { ...defaultSettings };
}

function saveSettings(settings) {
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[Grauque] Error saving settings:', err);
    return false;
  }
}

function agentFailure(error) {
  return {
    ok: false,
    error: {
      code: error && error.code ? error.code : 'AGENT_ERROR',
      message: error && error.message ? error.message : String(error)
    }
  };
}

function agentResult(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    return agentFailure(error);
  }
}

async function agentResultAsync(fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return agentFailure(error);
  }
}

function getAgentWorkspace() {
  const workspace = loadSettings().agentWorkspace;
  if (workspace) return workspace;
  const settings = loadSettings();
  const project = (settings.projects || []).find((entry) => entry.id === settings.activeProjectId);
  if (project && project.path) {
    return project.branch ? `${project.path}/${project.branch}` : project.path;
  }
  throw new agentTools.AgentToolError('NO_WORKSPACE', 'Choose a workspace folder first.');
}

function selectedBrowser() {
  const settings = loadSettings();
  const selected = settings.agentBrowser || 'default';
  if (selected === 'default') return null;
  const browser = agentTools.detectBrowsers().find((entry) => entry.id === selected);
  if (!browser) {
    settings.agentBrowser = 'default';
    saveSettings(settings);
    return null;
  }
  return browser;
}

function openInBrowser(target, { file = false } = {}) {
  const browser = selectedBrowser();
  if (browser) {
    return new Promise((resolve, reject) => {
      execFile('/usr/bin/open', ['-a', browser.path, target], (error) => {
        if (error) reject(error);
        else resolve(true);
      });
    });
  }
  if (file) {
    return shell.openPath(target).then((error) => {
      if (error) throw new Error(error);
      return true;
    });
  }
  return shell.openExternal(target).then(() => true);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 680,
    minHeight: 520,
    title: 'Grauque',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 16 },
    vibrancy: 'under-window',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    },
    show: false
  });

  preventRemoteNavigation(mainWindow.webContents);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  initUpdater(mainWindow);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createQuickPromptWindow() {
  quickPromptWindow = new BrowserWindow({
    width: 680,
    height: 190,
    frame: false,
    resizable: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    roundedCorners: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  preventRemoteNavigation(quickPromptWindow.webContents);
  quickPromptWindow.loadFile(path.join(__dirname, '../renderer/quick-prompt.html'));

  quickPromptWindow.on('blur', () => {
    quickPromptWindow.hide();
  });
}

const USAGE_WINDOW_WIDTH = 360;
const USAGE_WINDOW_HEIGHT = 334;

function buildUsagePayload() {
  const snapshot = usageStore.getSnapshot();
  const settings = loadSettings();
  return {
    ...snapshot,
    apiKeyConfigured: Boolean((settings.apiKey || '').trim()),
    currentModel: settings.model || 'openai/gpt-oss-120b'
  };
}

function pushUsageUpdate() {
  try {
    if (usageWindow && !usageWindow.isDestroyed()) {
      usageWindow.webContents.send('usage:update', buildUsagePayload());
    }
  } catch (_) { /* window is closing */ }
}

function createUsageWindow() {
  usageWindow = new BrowserWindow({
    width: USAGE_WINDOW_WIDTH,
    height: USAGE_WINDOW_HEIGHT,
    frame: false,
    resizable: false,
    movable: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    roundedCorners: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  preventRemoteNavigation(usageWindow.webContents);
  usageWindow.loadFile(path.join(__dirname, '../renderer/usage-popover.html'));
  usageWindow.on('blur', () => {
    if (usageWindow && !usageWindow.isDestroyed() && usageWindow.isVisible()) {
      usageWindow.hide();
      // Clicking the tray icon blurs the popover before the tray click fires;
      // remember this so the click toggles it closed instead of reopening.
      usagePopoverBlurredAt = Date.now();
    }
  });
  usageWindow.on('closed', () => {
    usageWindow = null;
  });
}

function showUsagePopover() {
  if (!usageWindow || usageWindow.isDestroyed()) {
    createUsageWindow();
  }
  const trayBounds = menuBarTray && typeof menuBarTray.getBounds === 'function'
    ? menuBarTray.getBounds()
    : null;
  const cursor = screen.getCursorScreenPoint();
  const anchorX = trayBounds && trayBounds.width ? trayBounds.x + trayBounds.width / 2 : cursor.x;
  const anchorY = trayBounds && trayBounds.height ? trayBounds.y + trayBounds.height : 28;
  const display = screen.getDisplayNearestPoint({ x: Math.round(anchorX), y: Math.round(anchorY) });
  const workArea = display.workArea;
  let x = Math.round(anchorX - USAGE_WINDOW_WIDTH / 2);
  x = Math.max(workArea.x + 8, Math.min(x, workArea.x + workArea.width - USAGE_WINDOW_WIDTH - 8));
  // Dock the popover's top edge directly to the menu bar, like a native
  // menu-bar popover; no detached caret.
  let y = Math.round(anchorY);
  y = Math.max(workArea.y, Math.min(y, workArea.y + workArea.height - USAGE_WINDOW_HEIGHT - 8));
  usageWindow.setBounds({ x, y, width: USAGE_WINDOW_WIDTH, height: USAGE_WINDOW_HEIGHT });
  usagePopoverBlurredAt = 0;
  usageWindow.show();
  usageWindow.focus();
  const notifyShown = () => {
    try {
      if (usageWindow && !usageWindow.isDestroyed()) {
        usageWindow.webContents.send('usage:popover-shown');
      }
    } catch (_) { /* window closed while showing */ }
  };
  if (usageWindow.webContents.isLoading()) {
    usageWindow.webContents.once('did-finish-load', notifyShown);
  } else {
    notifyShown();
  }
}

function hideUsagePopover() {
  if (usageWindow && !usageWindow.isDestroyed()) usageWindow.hide();
}

function toggleUsagePopover() {
  if (usageWindow && !usageWindow.isDestroyed() && usageWindow.isVisible()) {
    usageWindow.hide();
    return;
  }
  // A blur caused by the tray click itself should close, not bounce open.
  if (Date.now() - usagePopoverBlurredAt < 250) {
    usagePopoverBlurredAt = 0;
    return;
  }
  usagePopoverBlurredAt = 0;
  showUsagePopover();
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function showQuickPrompt() {
  if (!quickPromptWindow || quickPromptWindow.isDestroyed()) {
    createQuickPromptWindow();
  }

  const cursorPoint = screen.getCursorScreenPoint();
  const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const { x, y, width, height } = activeDisplay.bounds;

  const windowWidth = 680;
  const windowHeight = 190;
  const posX = Math.round(x + (width - windowWidth) / 2);
  const posY = Math.round(y + height * 0.22);

  quickPromptWindow.setBounds({
    x: posX,
    y: posY,
    width: windowWidth,
    height: windowHeight
  });

  quickPromptWindow.show();
  quickPromptWindow.focus();
  quickPromptWindow.webContents.send('quick-prompt:focus');
}

let menuBarTray = null;

// The Grauque logo lives in the macOS menu bar; one click opens the AI usage
// popover. Option+Space and double-Option still open the quick prompt.
function createMenuBarItem() {
  if (process.platform !== 'darwin') return;
  try {
    const iconPath = app.isPackaged
      ? path.join(process.resourcesPath, 'build', 'tray-icon.png')
      : path.join(__dirname, '../../build', 'tray-icon.png');
    if (!fs.existsSync(iconPath)) return;
    if (menuBarTray) return;
    // Template images let macOS tint the mark correctly in light and dark
    // menu bars instead of showing a fixed-color plate.
    const icon = nativeImage.createFromPath(iconPath);
    icon.setTemplateImage(true);
    menuBarTray = new Tray(icon);
    menuBarTray.setToolTip('Grauque — AI usage');
    menuBarTray.on('click', () => toggleUsagePopover());
  } catch (err) {
    console.warn('[Grauque] Menu bar item unavailable:', err.message);
  }
}

function registerShortcuts() {  globalShortcut.unregisterAll();
  const currentSettings = loadSettings();

  if (currentSettings.enableOptionSpace !== false) {
    try {
      const registered = globalShortcut.register('Alt+Space', () => {
        showQuickPrompt();
      });
      if (!registered) {
        globalShortcut.register('CommandOrControl+Shift+G', () => {
          showQuickPrompt();
        });
      }
    } catch (e) {
      console.warn('[Grauque] Failed to register Alt+Space:', e);
    }
  }

  stopDoubleOptionListener();
  if (currentSettings.enableDoubleOption !== false) {
    startDoubleOptionListener(() => {
      showQuickPrompt();
    });
  }
}

app.whenReady().then(() => {
  // Set macOS Dock Icon dynamically
  if (process.platform === 'darwin' && app.dock) {
    const iconPath = path.join(__dirname, '../renderer/assets/icon.png');
    if (fs.existsSync(iconPath)) {
      app.dock.setIcon(iconPath);
    }
  }

  createMenuBarItem();

  // Allow microphone access for voice transcription
  if (session && session.defaultSession) {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      const isAppWindow = webContents.getURL().startsWith('file://');
      callback(permission === 'media' && isAppWindow);
    });
  }

  createMainWindow();
  createQuickPromptWindow();
  registerShortcuts();

  // Make sure the skills folder exists and has a template waiting,
  // so anyone can write their own skill.
  try {
    const skillsDir = path.join(app.getPath('userData'), 'skills');
    fs.mkdirSync(skillsDir, { recursive: true });
    const templatePath = path.join(skillsDir, 'My skill — copy me.md');
    if (!fs.existsSync(templatePath)) {
      fs.writeFileSync(templatePath, `---
name: My skill
triggers: do this thing|handle these requests
description: What this skill helps with, in plain words.
---

How Grauque should handle these requests:

- First rule.
- Second rule.

Write instructions here, in plain language. Grauque follows them
whenever what you type matches the triggers above.
Rename this file, change the header, and it becomes a real skill.
`);
    }
  } catch (err) {
    console.warn('[Grauque] Could not prepare skills folder:', err.message);
  }

  app.on('activate', () => {
    // A hidden quick-prompt window can still exist while the main window is
    // closed; only reuse the main window when it is actually alive.
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopDoubleOptionListener();
  usageStore.flush();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Event Handlers
ipcMain.on('quick-prompt:submit', (_event, prompt) => {
  if (quickPromptWindow) {
    quickPromptWindow.hide();
  }

  const createdWindow = !mainWindow || mainWindow.isDestroyed();
  if (createdWindow) {
    createMainWindow();
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.show();
  mainWindow.focus();

  const sendPrompt = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('prompt:from-quick-box', { prompt });
  };
  // A freshly created window has not loaded the renderer yet, so wait for
  // did-finish-load instead of dropping the prompt into an empty page.
  if (createdWindow || mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', sendPrompt);
  } else {
    sendPrompt();
  }
});

ipcMain.on('quick-prompt:close', () => {
  if (quickPromptWindow) {
    quickPromptWindow.hide();
  }
});

ipcMain.handle('settings:get', () => {
  return loadSettings();
});

ipcMain.handle('settings:save', (_event, newSettings) => {
  const result = saveSettings(newSettings);
  registerShortcuts();
  pushUsageUpdate();
  return result;
});

// AI usage — local counters plus the latest Groq token-window snapshot.
ipcMain.on('usage:report', (_event, payload) => {
  usageStore.report(payload);
  pushUsageUpdate();
});

ipcMain.handle('usage:get', () => buildUsagePayload());

ipcMain.on('usage:close', () => hideUsagePopover());

ipcMain.on('usage:show-main', () => {
  hideUsagePopover();
  showMainWindow();
});

ipcMain.on('usage:quick-prompt', () => {
  hideUsagePopover();
  showQuickPrompt();
});

// Skills — matched automatically from what the user types.
ipcMain.handle('skills:list', () => skillsManager.list());

ipcMain.handle('skills:match', (_event, prompt) => {
  const skill = skillsManager.match(prompt);
  if (!skill) return null;
  return {
    name: skill.name,
    description: skill.description,
    content: skill.content,
    source: skill.source
  };
});

// Local web search — runs from this Mac, no third-party search API.
ipcMain.handle('web:search', async (_event, query) => {
  try {
    return await searchWeb(query, { limit: 6, fetchPages: 2 });
  } catch (err) {
    console.warn('[Grauque] Web search failed:', err.message);
    throw new Error(err.message || 'Web search failed.');
  }
});

// Agent tools — the main process owns the workspace and network access.
ipcMain.handle('agent:pick-workspace', async () => {
  if (!mainWindow) return { ok: true, value: null };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose a workspace folder',
    buttonLabel: 'Choose',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return { ok: true, value: null };
  }
  return { ok: true, value: result.filePaths[0] };
});

ipcMain.handle('agent:detect-browsers', () => {
  return agentResult(() => agentTools.detectBrowsers());
});

ipcMain.handle('agent:read-url', (_event, url) => {
  return agentResultAsync(async () => readUrl(String(url || ''), { maxChars: 5000 }));
});

ipcMain.handle('agent:open-url', (_event, url) => {
  return agentResultAsync(async () => {
    if (!agentTools.isSafeHttpUrl(url)) {
      throw new agentTools.AgentToolError('UNSAFE_URL', 'That link is not allowed.');
    }
    await openInBrowser(String(url));
    return true;
  });
});

ipcMain.handle('agent:list-files', (_event, relativePath) => {
  return agentResult(() => agentTools.listFiles(getAgentWorkspace(), relativePath || ''));
});

ipcMain.handle('agent:read-file', (_event, relativePath) => {
  return agentResult(() => agentTools.readFile(getAgentWorkspace(), String(relativePath || '')));
});

ipcMain.handle('agent:plan-write', (_event, plan = {}) => {
  return agentResult(() => agentTools.planWrite({
    root: getAgentWorkspace(),
    relativePath: plan.path,
    content: plan.content,
    summary: plan.summary || ''
  }));
});

ipcMain.handle('agent:plan-edit', (_event, plan = {}) => {
  return agentResult(() => agentTools.planEdit({
    root: getAgentWorkspace(),
    relativePath: plan.path,
    oldText: plan.oldText,
    newText: plan.newText,
    summary: plan.summary || ''
  }));
});

ipcMain.handle('agent:plan-delete', (_event, plan = {}) => {
  return agentResult(() => agentTools.planDelete({
    root: getAgentWorkspace(),
    relativePath: plan.path,
    summary: plan.summary || ''
  }));
});

ipcMain.handle('agent:apply-plan', (_event, payload = {}) => {
  return agentResult(() => agentTools.applyPlan(
    typeof payload === 'string' ? payload : payload.id,
    { root: getAgentWorkspace() }
  ));
});

ipcMain.handle('agent:discard-plan', (_event, payload = {}) => {
  return agentResult(() => agentTools.discardPlan(typeof payload === 'string' ? payload : payload.id));
});

ipcMain.handle('agent:mkdir', (_event, payload = {}) => {
  return agentResult(() => agentTools.mkdir(getAgentWorkspace(), typeof payload === 'string' ? payload : payload.path));
});

ipcMain.handle('agent:terminal', (_event, payload = {}) => {
  return agentResultAsync(() => workspaceTerminal.runCommand(
    getAgentWorkspace(),
    typeof payload === 'string' ? payload : payload.command
  ));
});

ipcMain.handle('agent:terminal-apply', (_event, payload = {}) => {
  return agentResultAsync(() => workspaceTerminal.applyPlan(
    typeof payload === 'string' ? payload : payload.id,
    getAgentWorkspace()
  ));
});

ipcMain.handle('agent:terminal-discard', (_event, payload = {}) => {
  return agentResult(() => workspaceTerminal.discardPlan(typeof payload === 'string' ? payload : payload.id));
});

ipcMain.handle('agent:publish', (_event, payload = {}) => {
  return agentResult(() => workspaceTerminal.planPublish(
    getAgentWorkspace(),
    { message: typeof payload === 'string' ? payload : payload.message }
  ));
});

ipcMain.handle('agent:create-repo', (_event, payload = {}) => {
  const options = payload && typeof payload === 'object' ? payload : { name: payload };
  return agentResult(() => workspaceTerminal.planCreateRepo(getAgentWorkspace(), {
    name: options.name,
    visibility: options.visibility,
    description: options.description,
    message: options.message
  }));
});

ipcMain.handle('agent:open-file', (_event, payload = {}) => {
  return agentResultAsync(async () => {
    const relative = typeof payload === 'string' ? payload : payload.path;
    const target = agentTools.resolveInside(getAgentWorkspace(), String(relative || ''));
    const extension = path.extname(target).toLowerCase();
    if (extension !== '.html' && extension !== '.htm') {
      throw new agentTools.AgentToolError('NOT_A_FILE', 'Only HTML files can be opened in the browser.');
    }
    await openInBrowser(target, { file: true });
    return true;
  });
});

ipcMain.handle('agent:reveal', (_event, payload = {}) => {
  return agentResult(() => {
    const workspace = getAgentWorkspace();
    const relative = typeof payload === 'string' ? payload : payload.path;
    if (relative) {
      shell.showItemInFolder(agentTools.resolveInside(workspace, String(relative)));
    } else {
      shell.showItemInFolder(workspace);
    }
    return true;
  });
});

// Native macOS speech synthesis — generates an AAC (.m4a) buffer via /usr/bin/say
// because Electron's Chromium speechSynthesis has 0 voices on unsigned macOS builds.
const ttsCacheDir = path.join(os.tmpdir(), 'grauque-tts-cache');
let cachedMacVoice = null;

function resolveBestMacVoice() {
  if (cachedMacVoice) return cachedMacVoice;
  cachedMacVoice = 'Samantha';
  return cachedMacVoice;
}

function cleanTextForTts(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\[(\d+)\]/g, ' ')
    .replace(/【[^】]+】/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_~`#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12000);
}

ipcMain.handle('tts:synthesize', async (_event, options = {}) => {
  const opts = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const cleaned = cleanTextForTts(typeof opts.text === 'string' ? opts.text : '');
  if (!cleaned) {
    return { success: false, error: 'Nothing to read aloud.' };
  }

  try {
    fs.mkdirSync(ttsCacheDir, { recursive: true });
    pruneTtsCache(ttsCacheDir);
    const voice = sanitizeTtsVoice(opts.voice);
    const hash = crypto.createHash('sha1').update(`${voice}:${cleaned}`).digest('hex');
    const outPath = path.join(ttsCacheDir, `${hash}.m4a`);

    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 256) {
      await new Promise((resolve, reject) => {
        execFile(
          '/usr/bin/say',
          ['-v', voice, '-o', outPath, '--data-format=aac', cleaned],
          { timeout: 45000 },
          (err) => {
            if (err) {
              // Fallback without specifying voice in case default system voice differs
              execFile(
                '/usr/bin/say',
                ['-o', outPath, '--data-format=aac', cleaned],
                { timeout: 45000 },
                (err2) => (err2 ? reject(err2) : resolve())
              );
            } else {
              resolve();
            }
          }
        );
      });
    }
    pruneTtsCache(ttsCacheDir);

    const buf = fs.readFileSync(outPath);
    return {
      success: true,
      mimeType: 'audio/mp4',
      dataUrl: `data:audio/mp4;base64,${buf.toString('base64')}`
    };
  } catch (err) {
    console.error('[Grauque] TTS synthesis failed:', err);
    return { success: false, error: err.message || 'Could not synthesize audio.' };
  }
});

// Test API Key and fetch live models
ipcMain.handle('groq:test-key', async (_event, apiKey) => {
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    return { success: false, error: 'API key is empty.' };
  }
  if (apiKey.trim().length > 512) {
    return { success: false, error: 'That API key is too long.' };
  }

  try {
    const response = await net.fetch('https://api.groq.com/openai/v1/models', {
      headers: {
        'Authorization': `Bearer ${apiKey.trim()}`
      },
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      let errText = '';
      try { errText = await readTextBounded(response, 8192); } catch (_) { /* ignore oversized/error body */ }
      return { success: false, status: response.status, error: errText || `HTTP ${response.status}` };
    }

    const raw = await readTextBounded(response, 512 * 1024);
    let data;
    try {
      data = JSON.parse(raw);
    } catch (_) {
      return { success: false, error: 'Groq returned an unexpected response.' };
    }
    const rawModels = Array.isArray(data && data.data) ? data.data : [];
    
    // Filter to active chat & vision models (exclude audio/whisper/guard/decommissioned)
    const validChatModels = rawModels
      .map(m => m && m.id)
      .filter(id => typeof id === 'string' && !id.includes('whisper') && !id.includes('guard') && !id.includes('llama') && !id.includes('deepseek'));

    return {
      success: true,
      modelCount: validChatModels.length,
      models: validChatModels
    };
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      return { success: false, error: 'Groq did not respond in time.' };
    }
    return { success: false, error: err.message || 'Could not verify the API key.' };
  }
});

ipcMain.handle('system:check-accessibility', (_event, shouldPrompt) => {
  const trusted = getAccessibilityStatus();
  if (!trusted && shouldPrompt) {
    startDoubleOptionListener(() => {
      showQuickPrompt();
    }, { promptAx: true });
  }
  return trusted;
});

ipcMain.handle('system:open-accessibility-settings', () => {
  const url = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';
  shell.openExternal(url).catch(() => {
    exec('open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"');
  });
  return true;
});

ipcMain.handle('clipboard:write-text', (_event, text) => {
  // The web async clipboard API is permission-gated and fails on file://
  // pages ("Document is not focused"); the main process always works.
  clipboard.writeText(String(text ?? ''));
  return true;
});

ipcMain.handle('system:open-path', async (_event, targetPath) => {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0') || !/\.pdf$/i.test(targetPath)) {
    return { success: false, error: 'Only PDF files can be opened here.' };
  }
  let realPath;
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isFile() || stat.size > 50 * 1024 * 1024) {
      return { success: false, error: 'That PDF file is not available.' };
    }
    realPath = fs.realpathSync(targetPath);
  } catch (_) {
    return { success: false, error: 'That PDF file is not available.' };
  }
  if (!/\.pdf$/i.test(realPath)) {
    return { success: false, error: 'Only PDF files can be opened here.' };
  }
  const error = await shell.openPath(realPath);
  return error ? { success: false, error } : { success: true };
});

ipcMain.handle('system:open-external', (_event, url) => {
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    shell.openExternal(url).catch(() => {});
    return true;
  }
  return false;
});

ipcMain.handle('system:request-mic-permission', async () => {
  if (process.platform === 'darwin' && systemPreferences && systemPreferences.askForMediaAccess) {
    try {
      const status = systemPreferences.getMediaAccessStatus('microphone');
      if (status === 'not-determined') {
        const granted = await systemPreferences.askForMediaAccess('microphone');
        return { status: granted ? 'granted' : 'denied' };
      }
      return { status };
    } catch (e) {
      return { status: 'granted' };
    }
  }
  return { status: 'granted' };
});

// PDF Extraction Handlers
ipcMain.handle('pdf:parse', async (_event, options) => {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    return { success: false, error: 'Invalid PDF request.', text: '' };
  }
  try {
    return await pdfParser.extractText({
      filePath: options.filePath,
      fileData: options.fileData,
      fileName: options.fileName,
      maxPages: options.maxPages
    });
  } catch (err) {
    console.error('[Grauque] PDF extraction error:', err);
    return { success: false, error: err.message || 'Could not read that PDF.', text: '' };
  }
});

ipcMain.handle('pdf:pick-file', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select PDF Document',
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }
  const filePath = result.filePaths[0];
  try {
    const extracted = await pdfParser.extractText({ filePath });
    return {
      filePath,
      ...extracted
    };
  } catch (err) {
    return {
      filePath,
      success: false,
      error: err.message || 'Could not read that PDF.',
      text: ''
    };
  }
});

ipcMain.on('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window:maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window:close', () => {
  if (mainWindow) mainWindow.close();
});
