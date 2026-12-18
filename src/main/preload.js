const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('grauqueApi', {
  // Quick Prompt IPC
  submitQuickPrompt: (prompt) => ipcRenderer.send('quick-prompt:submit', prompt),
  closeQuickPrompt: () => ipcRenderer.send('quick-prompt:close'),
  onPromptFromQuickBox: (callback) => {
    ipcRenderer.on('prompt:from-quick-box', (_event, data) => callback(data));
  },
  onQuickPromptFocus: (callback) => {
    ipcRenderer.on('quick-prompt:focus', (_event, data) => callback(data));
  },

  // AI usage popover
  reportUsage: (snapshot) => ipcRenderer.send('usage:report', snapshot),
  getUsage: () => ipcRenderer.invoke('usage:get'),
  onUsageUpdate: (callback) => {
    ipcRenderer.on('usage:update', (_event, data) => callback(data));
  },
  onUsagePopoverShown: (callback) => {
    ipcRenderer.on('usage:popover-shown', (_event, data) => callback(data));
  },
  closeUsagePopover: () => ipcRenderer.send('usage:close'),
  openMainWindow: () => ipcRenderer.send('usage:show-main'),
  openQuickPrompt: () => ipcRenderer.send('usage:quick-prompt'),

  // Settings IPC
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  testGroqKey: (key) => ipcRenderer.invoke('groq:test-key', key),

  // Permissions IPC
  checkAccessibility: (prompt) => ipcRenderer.invoke('system:check-accessibility', prompt),
  openAccessibilitySettings: () => ipcRenderer.invoke('system:open-accessibility-settings'),
  requestMicPermission: () => ipcRenderer.invoke('system:request-mic-permission'),

  // PDF Extraction IPC
  parsePdf: (options) => ipcRenderer.invoke('pdf:parse', options),
  pickPdfFile: () => ipcRenderer.invoke('pdf:pick-file'),
  // In-app updater
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateState: (callback) => {
    ipcRenderer.on('update:state', (_event, data) => callback(data));
  },
  // Copy that actually lands on the pasteboard.
  copyToClipboard: (text) => ipcRenderer.invoke('clipboard:write-text', text),
  // Electron 32+ removed File.path; this is the supported replacement.
  getFilePath: (file) => {
    try { return webUtils.getPathForFile(file) || ''; } catch (_) { return ''; }
  },

  // Skills
  listSkills: () => ipcRenderer.invoke('skills:list'),
  getMatchedSkill: (prompt) => ipcRenderer.invoke('skills:match', prompt),

  // Local web search
  webSearch: (query) => ipcRenderer.invoke('web:search', query),

  // Agent tools
  agentPickWorkspace: () => ipcRenderer.invoke('agent:pick-workspace'),
  agentDetectBrowsers: () => ipcRenderer.invoke('agent:detect-browsers'),
  agentReadUrl: (url) => ipcRenderer.invoke('agent:read-url', url),
  agentOpenUrl: (url) => ipcRenderer.invoke('agent:open-url', url),
  agentListFiles: (relativePath) => ipcRenderer.invoke('agent:list-files', relativePath),
  agentReadFile: (relativePath) => ipcRenderer.invoke('agent:read-file', relativePath),
  agentPlanWrite: (plan) => ipcRenderer.invoke('agent:plan-write', plan),
  agentPlanEdit: (plan) => ipcRenderer.invoke('agent:plan-edit', plan),
  agentPlanDelete: (plan) => ipcRenderer.invoke('agent:plan-delete', plan),
  agentApplyPlan: (plan) => ipcRenderer.invoke('agent:apply-plan', plan),
  agentDiscardPlan: (plan) => ipcRenderer.invoke('agent:discard-plan', plan),
  agentOpenFile: (relativePath) => ipcRenderer.invoke('agent:open-file', relativePath),
  agentReveal: (relativePath) => ipcRenderer.invoke('agent:reveal', relativePath),
  agentMkdir: (relativePath) => ipcRenderer.invoke('agent:mkdir', relativePath),
  agentTerminal: (payload) => ipcRenderer.invoke('agent:terminal', payload),
  agentTerminalApply: (payload) => ipcRenderer.invoke('agent:terminal-apply', payload),
  agentTerminalDiscard: (payload) => ipcRenderer.invoke('agent:terminal-discard', payload),
  agentPublish: (payload) => ipcRenderer.invoke('agent:publish', payload),
  agentCreateRepo: (payload) => ipcRenderer.invoke('agent:create-repo', payload),

  // Native macOS speech synthesis (returns data URL for HTML5 <audio>)
  synthesizeSpeech: (options) => ipcRenderer.invoke('tts:synthesize', options),

  // Window Controls
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),

  // System info & URL Opening
  openExternal: (url) => ipcRenderer.invoke('system:open-external', url),
  openPath: (targetPath) => ipcRenderer.invoke('system:open-path', targetPath),
  platform: process.platform,
  arch: process.arch,
  homeDir: process.env.HOME || ''
});
