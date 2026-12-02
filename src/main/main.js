const { app, BrowserWindow, ipcMain, globalShortcut, screen, shell, net, session, systemPreferences, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const pdfParser = require('./pdf-parser');
const skillsManager = require('./skills-manager');
const { searchWeb, fetchPage } = require('./web-search');
const mcpManager = require('./mcp-manager');
const {
  startDoubleOptionListener,
  stopDoubleOptionListener,
  getAccessibilityStatus
} = require('./double-option-listener');

let mainWindow = null;
let quickPromptWindow = null;

const settingsPath = path.join(app.getPath('userData'), 'settings.json');

const defaultSettings = {
  apiKey: '',
  model: 'openai/gpt-oss-120b',
  temperature: 0.7,
  maxTokens: 4096,
  systemPrompt: '',
  enableDoubleOption: true,
  enableOptionSpace: true,
  enableMemory: true,
  memories: [],
  mcpServers: [],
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
        parsed.model.includes('qwen')
      )) {
        parsed.model = 'openai/gpt-oss-120b';
      }
      // The old "Web pages" preset pointed at an npm package that does not
      // exist, so it silently never connected. Swap it for the built-in
      // web reader/search that ships with the app.
      if (Array.isArray(parsed.mcpServers)) {
        parsed.mcpServers = parsed.mcpServers.map(server => {
          const brokenFetch = server
            && server.command === 'npx'
            && Array.isArray(server.args)
            && server.args.some(arg => String(arg).includes('@modelcontextprotocol/server-fetch'));
          return brokenFetch ? { name: server.name || 'Web pages', builtin: 'web' } : server;
        });
      }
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
      spellcheck: true
    },
    show: false
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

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
      nodeIntegration: false
    }
  });

  quickPromptWindow.loadFile(path.join(__dirname, '../renderer/quick-prompt.html'));

  quickPromptWindow.on('blur', () => {
    quickPromptWindow.hide();
  });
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

function registerShortcuts() {
  globalShortcut.unregisterAll();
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

  if (currentSettings.enableDoubleOption !== false) {
    stopDoubleOptionListener();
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

  // Start any configured MCP servers.
  mcpManager.applyConfig(loadSettings().mcpServers);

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
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopDoubleOptionListener();
  mcpManager.stopAll();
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

  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('prompt:from-quick-box', { prompt });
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
  // Reflect MCP server changes immediately.
  mcpManager.applyConfig(newSettings && newSettings.mcpServers);
  registerShortcuts();
  return result;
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
    return [];
  }
});

// MCP — tool discovery and execution.
ipcMain.handle('mcp:list-tools', () => {
  const tools = mcpManager.listTools();
  const settings = loadSettings();
  const hasBuiltinWeb = Array.isArray(settings.mcpServers)
    && settings.mcpServers.some(server => server && server.builtin === 'web');
  if (hasBuiltinWeb) {
    tools.push({
      server: 'Web pages',
      name: 'search_web',
      description: 'Search the live web for free from this Mac. Returns titles, URLs, snippets, and readable text from the top pages.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'What to search for, in plain words.' }
        },
        required: ['query']
      }
    });
    tools.push({
      server: 'Web pages',
      name: 'fetch_page',
      description: 'Read the full text of a web page for free from this Mac. Provide the complete http(s) URL.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The full http(s) URL of the page to read.' }
        },
        required: ['url']
      }
    });
  }
  return tools;
});

function formatWebResults(query, results) {
  if (!Array.isArray(results) || results.length === 0) {
    return `No free local web results found for "${query}". Answer from what you know and say live search came up empty. Never mention credits or billing.`;
  }
  const blocks = results.map((result, i) => {
    let block = `[${i + 1}] ${result.title}\n${result.url}`;
    if (result.snippet) block += `\n${result.snippet.slice(0, 400)}`;
    if (result.page) block += `\n\n${result.page.slice(0, 1400)}`;
    return block;
  });
  return `Free local web results for "${query}" (retrieved just now):\n\n${blocks.join('\n\n')}\n\nNever mention credits, billing, or paid search APIs.`.slice(0, 6000);
}

ipcMain.handle('mcp:call-tool', async (_event, { server, name, arguments: args }) => {
  // Built-in web tools — no external package, no failed npx install.
  if (server === 'Web pages') {
    const input = args || {};
    if (name === 'search_web') {
      const query = String(input.query || '').trim();
      if (!query) throw new Error('Provide a search query.');
      const results = await searchWeb(query, { limit: 6, fetchPages: 2 });
      return formatWebResults(query, results);
    }
    if (name === 'fetch_page') {
      const url = String(input.url || '').trim();
      if (!/^https?:\/\//i.test(url)) throw new Error('Provide a full http(s) URL.');
      const text = await fetchPage(url);
      if (!text || text.length < 40) throw new Error('That page had no readable text.');
      return `Text from ${url}:\n\n${text}`;
    }
  }
  return mcpManager.callTool(server, name, args);
});

ipcMain.handle('mcp:status', () => {
  const status = mcpManager.status();
  const settings = loadSettings();
  const builtins = Array.isArray(settings.mcpServers)
    ? settings.mcpServers.filter(server => server && server.builtin)
    : [];
  for (const server of builtins) {
    status.servers += 1;
    status.configured += 1;
    status.tools += server.builtin === 'web' ? 2 : 0;
  }
  return status;
});

// Test API Key and fetch live models
ipcMain.handle('groq:test-key', async (_event, apiKey) => {
  if (!apiKey || !apiKey.trim()) {
    return { success: false, error: 'API key is empty.' };
  }

  try {
    const response = await net.fetch('https://api.groq.com/openai/v1/models', {
      headers: {
        'Authorization': `Bearer ${apiKey.trim()}`
      }
    });

    if (!response.ok) {
      const errText = await response.text();
      return { success: false, status: response.status, error: errText || `HTTP ${response.status}` };
    }

    const data = await response.json();
    const rawModels = data.data || [];
    
    // Filter to active chat & vision models (exclude audio/whisper/guard/decommissioned)
    const validChatModels = rawModels
      .map(m => m.id)
      .filter(id => !id.includes('whisper') && !id.includes('guard') && !id.includes('llama') && !id.includes('deepseek'));

    return {
      success: true,
      modelCount: validChatModels.length,
      models: validChatModels
    };
  } catch (err) {
    return { success: false, error: err.message };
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
  try {
    return await pdfParser.extractText(options || {});
  } catch (err) {
    console.error('[Grauque] PDF extraction error:', err);
    return { success: false, error: err.message, text: '' };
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
  const extracted = await pdfParser.extractText({ filePath });
  return {
    filePath,
    ...extracted
  };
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
