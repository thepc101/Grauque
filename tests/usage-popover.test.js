const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const html = read('src/renderer/usage-popover.html');
const js = read('src/renderer/js/usage-popover.js');
const mainProc = read('src/main/main.js');
const preload = read('src/main/preload.js');
const app = read('src/renderer/js/app.js');
const groqClient = read('src/renderer/js/groq-client.js');

// --- Popover surface: HeroUI-style meter, flush menu-bar top, no checkmark ---
assert(html.includes('usage-meter-track') && html.includes('role="meter"'), 'usage popover has an accessible meter');
assert(html.includes('aria-valuemin="0"') && html.includes('aria-valuemax="100"') && html.includes('aria-valuetext='), 'meter carries value semantics');
assert(html.includes('usage-meter-fill') && html.includes('usage-pct'), 'meter fill and percentage output exist');
assert(html.includes('usage-requests') && html.includes('usage-tokens'), 'daily request and token counters exist');
assert(!/usage-ready|usage-safe|usage-key-state|usage-check|usage-ring|drawCheck|checkmark/i.test(html), 'no ready pill or checkmark remains');
assert(!/>Ready</.test(html) && !html.includes('usage-ready-text'), 'no readiness pill label remains');
assert(!html.includes('usage-caret') && !html.includes('--usage-caret-x'), 'no detached diamond caret remains on the popover');
assert(/body\s*\{[^}]*padding:\s*0 6px 6px/s.test(html), 'popover top edge starts flush for the menu bar');
assert(html.includes('HeroUI Card, Meter, Separator') && html.includes('and Button patterns'), 'usage surface is composed from HeroUI components');
assert(html.includes('--success: #17c964') && html.includes('--warning: #f5a524') && html.includes('--danger: #f31260') && html.includes('--meter-fill: var(--success)') && html.includes('.meter.is-warm') && html.includes('.meter.is-hot'), 'meter uses HeroUI Meter tokens and success/warning/danger states');
assert(html.includes('class="card usage-shell"') && html.includes('class="separator separator--horizontal"') && html.includes('class="button button--primary button--sm button--full-width"') && html.includes('class="button button--secondary button--sm button--full-width"'), 'HeroUI Card/Separator/Button classes are used');
assert(!html.includes('<kbd') && !html.includes('⌥') && !html.includes('>Space<'), 'Quick prompt button omits the Option+Space hint');
assert(html.includes('filter: url(#liquid-glass)') && html.includes('id="liquid-glass"') && html.includes('feDisplacementMap'), 'clipped liquid-glass refraction layer is defined');
assert(!/backdrop-filter\s*:/.test(html), 'no transparent-window backdrop-filter halo');
assert(html.includes('js/iconly.js') && html.includes('data-iconly="home"') && html.includes('data-iconly="chat"'), 'footer actions use Iconly icons');
assert(html.includes('prefers-reduced-motion') && html.includes('.usage-shell'), 'reduced motion covers the popover surface and meter');
assert(html.includes('js/usage-popover.js') && html.includes('./vendor/thinking-orbs.js'), 'popover loads its script and orb');
assert(/html,\s*body\s*\{[^}]*background:\s*transparent/s.test(html), 'popover window stays transparent around the rounded shell');
assert(!/\.usage-shell\s*\{[^}]*box-shadow:\s*0\s+[^;]*rgba\(0, 0, 0/s.test(html), 'popover shell has no clipped outer drop shadow');
assert(!/usage-popover\.html[\s\S]{0,400}apiKey\s*:/i.test(html), 'popover markup never embeds an API key');

assert(js.includes('getUsage') && js.includes('onUsageUpdate') && js.includes('onUsagePopoverShown'), 'popover subscribes to store + show events');
assert(!/playCheckmark|drawCheck|keyState|usage-check|checkmark/i.test(js), 'no checkmark logic remains in the popover script');
assert(!js.includes('caretX') && !js.includes('--usage-caret-x'), 'popover script has no caret positioning');
assert(js.includes('latest.lastModel || latest.currentModel') && js.includes("modelLabel(latest.lastModel || latest.currentModel)"), 'popup labels the model that actually produced the usage');
assert(app.includes("assistantMsg.model = finalMetrics?.model || assistantMsg.model || modelToUse"), 'final messages record the actual response model');
assert(groqClient.includes('stats.tokenCount = roundBaseTokens;'), 'stream retries do not double-count token usage');
assert(js.includes('closeUsagePopover') && js.includes('openMainWindow') && js.includes('openQuickPrompt'), 'footer buttons use the bridge');
assert(js.includes("event.key === 'Escape'"), 'Escape dismisses the popover');
assert(js.includes('aria-valuetext'), 'meter updates its screen-reader text');

// --- Main process: tray popover, store, IPC, no raw key in payload ---
assert(mainProc.includes("new UsageStore({ filePath: path.join(app.getPath('userData'), 'usage.json') })"), 'usage store persists to userData');
assert(/function createUsageWindow\(\)[\s\S]{0,700}frame:\s*false[\s\S]{0,200}transparent:\s*true[\s\S]{0,400}loadFile\(path\.join\(__dirname, '\.\.\/renderer\/usage-popover\.html'\)\)/.test(mainProc), 'frameless transparent popover loads the usage HTML');
assert(mainProc.includes('function showUsagePopover()') && mainProc.includes('function toggleUsagePopover()'), 'popover has show/toggle controllers');
assert(mainProc.includes('menuBarTray.on(\'click\', () => toggleUsagePopover())'), 'tray click toggles the AI usage popover');
assert(/trayBounds\.x \+ trayBounds\.width \/ 2/.test(mainProc) && /workArea\.x \+ 8/.test(mainProc), 'popover anchors to the tray and clamps to the display');
assert(mainProc.includes('const USAGE_WINDOW_WIDTH = 360;') && mainProc.includes('const USAGE_WINDOW_HEIGHT = 334;'), 'usage popover stays a compact tray window');
assert(mainProc.includes('let y = Math.round(anchorY);') && !mainProc.includes('caretX'), 'popover top edge docks flush at the menu bar without a caret');
assert(/webContents\.send\('usage:popover-shown'\)/.test(mainProc) && mainProc.includes("once('did-finish-load', notifyShown)"), 'show event fires after first load');
assert(mainProc.includes('usagePopoverBlurredAt') && /Date\.now\(\) - usagePopoverBlurredAt < 250/.test(mainProc), 'tray blur/click does not bounce the popover back open');
assert(mainProc.includes("menuBarTray.setToolTip('Grauque — AI usage')"), 'tray tooltip describes usage');

const payloadFn = mainProc.slice(mainProc.indexOf('function buildUsagePayload'), mainProc.indexOf('function pushUsageUpdate'));
assert(payloadFn.includes('apiKeyConfigured: Boolean((settings.apiKey || \'\').trim())'), 'payload exposes only whether a key exists');
assert(!/apiKey\s*:\s*settings\.apiKey/.test(payloadFn), 'raw API key is never sent to the popover');
assert(payloadFn.includes('currentModel: settings.model'), 'payload carries the display model');

for (const channel of ['usage:report', 'usage:get', 'usage:close', 'usage:show-main', 'usage:quick-prompt']) {
  assert(mainProc.includes(channel), `main process handles ${channel}`);
}
assert(preload.includes("reportUsage: (snapshot) => ipcRenderer.send('usage:report', snapshot)"), 'preload exposes reportUsage');
assert(preload.includes("getUsage: () => ipcRenderer.invoke('usage:get')"), 'preload exposes getUsage');
assert(preload.includes("onUsageUpdate:") && preload.includes("onUsagePopoverShown:"), 'preload exposes update subscriptions');
assert(preload.includes("closeUsagePopover:") && preload.includes("openMainWindow:") && preload.includes("openQuickPrompt:"), 'preload exposes popover actions');
assert(mainProc.includes("ipcMain.handle('settings:save'") && /settings:save[\s\S]{0,220}pushUsageUpdate\(\)/.test(mainProc), 'saving settings refreshes readiness');
assert(mainProc.includes("app.on('will-quit'") && /will-quit[\s\S]{0,220}usageStore\.flush\(\)/.test(mainProc), 'usage store flushes on quit');

// --- App reporting + Groq rate headers ---
assert(app.includes('this.groqClient.onUsage = (snapshot) => this.reportUsage(snapshot)'), 'Groq client feeds rate-window usage to main');
assert(/this\.reportUsage\(\{[\s\S]{0,160}type:\s*'response'/.test(app), 'completed replies report daily request/token usage');

const context = {
  window: {},
  console,
  performance,
  fetch: () => {},
  setTimeout,
  clearTimeout,
  AbortController,
  URL,
  TextDecoder,
  Response
};
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(groqClient, context, { filename: 'groq-client.js' });
const GroqClient = context.window.GroqClient;
assert.strictEqual(typeof GroqClient, 'function');
const client = new GroqClient(() => ({}));
const snapshots = [];
client.onUsage = (snapshot) => snapshots.push(snapshot);
const headers = {
  'x-ratelimit-remaining-tokens': '6500',
  'x-ratelimit-limit-tokens': '8000',
  'x-ratelimit-reset-tokens': '45s'
};
client.updateRateBudgetFromResponse({ headers: { get: (name) => headers[name] ?? null } }, 'qwen/qwen3.8-27b');
assert.strictEqual(snapshots.length, 1, 'rate headers emit one usage snapshot');
assert.strictEqual(snapshots[0].type, 'rate-window');
assert.strictEqual(snapshots[0].model, 'qwen/qwen3.8-27b', 'rate snapshot carries the model that produced it');
assert.strictEqual(snapshots[0].limitTokens, 8000);
assert.strictEqual(snapshots[0].remainingTokens, 6500);
assert.strictEqual(snapshots[0].resetTokensMs, 45000);
assert(Number.isFinite(snapshots[0].resetAt) && snapshots[0].resetAt > Date.now(), 'rate window carries an absolute reset time');

// A broken usage listener must never interrupt a response.
client.onUsage = () => { throw new Error('listener failed'); };
assert.doesNotThrow(() => client.updateRateBudgetFromResponse({ headers: { get: (name) => headers[name] ?? null } }));

console.log('PASS usage popover');
