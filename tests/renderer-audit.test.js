const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const app = read('src/renderer/js/app.js');
const html = read('src/renderer/index.html');
const css = read('src/renderer/css/claude.css');
const quick = read('src/renderer/js/quick-prompt.js');

// --- Settings app-version readout -------------------------------------------
assert(html.includes('id="settings-app-version"'), 'Settings shows a visible app-version readout');
assert(app.includes("document.getElementById('settings-app-version')"), 'app wires the Settings version readout');
assert(app.includes('this.settingsAppVersion.textContent = version ?'), 'Settings version readout renders a real version string');
assert(/renderSettingsAppVersion\(this\.updateCurrentVersion\)/.test(app), 'update check feeds the Settings version readout');

// --- Export cleanup ----------------------------------------------------------
assert(!app.includes('URL.revokeObjectURL(a)'), 'export never revokes the anchor element');
assert(/exportSingleMessage\(msg\) \{[\s\S]{0,900}URL\.revokeObjectURL\(url\)/.test(app), 'single-message export revokes its object URL');

// --- Attachment image safety -------------------------------------------------
assert(app.includes('sanitizeAttachedImageUrl'), 'attached image URLs are validated before rendering');
assert(app.includes('sanitizeAttachedImageUrl(msg.imageUrl)'), 'rendered images go through URL validation');
assert(!/imageHtml = `<img src="\$\{msg\.imageUrl\}/.test(app), 'raw image URLs are never interpolated into HTML');
assert(app.includes('isHeicFile') && !/\(\?:jpe\?g\|png\|gif\|webp\|bmp\|ico\|heic\)/.test(app), 'HEIC is rejected consistently in attachment paths');
assert(!/id="unified-file-input" accept="image\/\*/.test(html), 'file input accept list matches supported image formats');

// --- Quiz and max-token hints ------------------------------------------------
assert(html.includes('Between 3 and 20.') && !html.includes('Between 5 and 20.'), 'quiz hint matches the 3-20 clamp');
assert(html.includes('Everyday replies stay under 2,048 tokens'), 'max-token hint explains the 2,048-token daily cap');

// --- Dialog semantics --------------------------------------------------------
function assertDialog(modalId, titleId) {
  const start = html.indexOf(`id="${modalId}"`);
  assert(start !== -1, `${modalId} exists`);
  const segment = html.slice(start, start + 420);
  assert(/role="dialog"/.test(segment), `${modalId} has dialog role`);
  assert(/aria-modal="true"/.test(segment), `${modalId} is modal`);
  assert(segment.includes(`aria-labelledby="${titleId}"`), `${modalId} names its title`);
  assert(html.includes(`id="${titleId}"`), `${modalId} title exists`);
}
assertDialog('update-restart-modal', 'update-restart-title');
assertDialog('quiz-setup-modal', 'quiz-setup-title');
assertDialog('memory-modal', 'memory-modal-title');
assertDialog('settings-modal', 'settings-pane-title');
assert(html.includes('id="btn-update-restart-close" aria-label="Close"'), 'update dialog close button is labeled');
assert(html.includes('id="btn-close-quiz-setup" aria-label="Close"'), 'quiz dialog close button is labeled');
assert(html.includes('id="btn-close-memory" aria-label="Close"'), 'memory dialog close button is labeled');

// --- Streaming watchdog and approval safety ---------------------------------
assert(app.includes('const WATCHDOG_TIMEOUT_MS = 330000;'), 'streaming watchdog lasts longer than a 5-minute agent task');
assert(!app.includes('}, 140000);'), 'old 140-second watchdog removed');
assert((app.match(/armWatchdog\(\);/g) || []).length >= 4, 'watchdog resets on stream and tool activity');
assert(/const armWatchdog = \(\) => \{[\s\S]{0,160}clearTimeout\(watchdog\)/.test(app), 'watchdog reset clears the previous timer');
assert(/setActiveConversation\(id\) \{[\s\S]{0,180}this\.declineApproval\(\)/.test(app), 'switching chats declines pending approvals');
assert(/chooseAgentWorkspace\(\) \{[\s\S]{0,600}this\.declineApproval\(\)/.test(app), 'choosing a workspace declines pending approvals');
assert(/clearAgentWorkspace\(\) \{[\s\S]{0,200}this\.declineApproval\(\)/.test(app), 'clearing a workspace declines pending approvals');
assert(/showApprovalCard\(msg, idx\) \{[\s\S]{0,2000}approval-workspace/.test(app), 'approval card shows its workspace');
assert(css.includes('.approval-workspace'), 'approval workspace has quiet styling');

// --- Error card CSS ----------------------------------------------------------
assert(app.includes('class="response-error"') && !app.includes('style="color:#F87171'), 'failed response uses a CSS class, not inline styles');
assert(css.includes('.response-error'), 'response error class exists');

// --- Dead attachment code ----------------------------------------------------
assert(!app.includes('btnAttachImage'), 'dead single-image button references removed');
assert(!app.includes('btnAttachPdf'), 'dead separate PDF button references removed');
assert(!app.includes('pdfFileInput'), 'dead PDF file input references removed');
assert(!app.includes('micStatusLabel'), 'dead mic status label references removed');

// --- Slash commands ----------------------------------------------------------
assert(/bareCommand = text\.match\(\/\^\\\/\(new\|folder\|browse\)\$\/i\)/.test(app), 'bare slash command list has no hidden /files alias');
assert(!/runSlashAction\(cmd\) \{[\s\S]{0,500}cmd === 'files'/.test(app), '/files is not silently mapped to the folder picker');
assert(/cmd === 'browse'[\s\S]{0,240}showToast/.test(app), '/browse confirms the new web-tool state');

// --- Draft timer flush -------------------------------------------------------
assert(app.includes('flushDraftSave'), 'pending drafts have an explicit flush');
assert(app.includes('this.flushDraftSave({ save: false })'), 'sending cancels a pending draft save');
assert(/setActiveConversation\(id\) \{[\s\S]{0,220}this\.flushDraftSave\(\)/.test(app), 'switching chats flushes the old draft before loading the next');
assert(!/this\._draftSaveTimer = setTimeout\(\(\) => \{/.test(app), 'draft timer is owned by the flush helper');

// --- Quick prompt while busy -------------------------------------------------
assert(/handleQuickBoxPrompt\(prompt\) \{[\s\S]{0,420}if \(this\.isGenerating \|\| this\.isPdfParsing\)[\s\S]{0,180}showToast[\s\S]{0,200}return;/.test(app), 'quick prompt refuses to switch chats while busy');
assert(/handleQuickBoxPrompt\(prompt\) \{[\s\S]{0,800}this\.createNewConversation\(\)/.test(app), 'quick prompt still starts a fresh chat when idle');

// --- Continuation guard ------------------------------------------------------
assert(/if \(canMerge\) \{[\s\S]{0,1600}assistantMsg\.continuationOf = null;/.test(app), 'broken continuations fall back to a normal reply instead of splicing the wrong message');

// --- First-run API-key hint --------------------------------------------------
assert(html.includes('id="api-key-hint"') && html.includes('id="btn-api-key-hint"'), 'first-run API-key hint exists');
assert(app.includes('refreshApiKeyHint') && /applySettingsToUI\(\) \{[\s\S]{0,1800}refreshApiKeyHint/.test(app), 'API-key hint follows the saved settings');
assert(css.includes('.api-key-hint'), 'API-key hint has styling');

// --- Settings focus management ----------------------------------------------
assert(app.includes('_settingsReturnFocus'), 'Settings restores focus when it closes');
assert(/openSettings\(\) \{[\s\S]{0,1900}requestAnimationFrame\(\(\) =>/.test(app), 'Settings moves focus into the dialog');
assert(/closeSettings\(\) \{[\s\S]{0,360}_settingsReturnFocus/.test(app), 'closing Settings returns focus');

// --- Unknown model labels ----------------------------------------------------
assert(/getModelDisplayName\(modelId, isSettings = false\) \{[\s\S]{0,900}Other model/.test(app), 'unknown custom models are labeled explicitly in the app');
assert(/function getModelDisplayName\(modelId\) \{[\s\S]{0,600}return String\(modelId\)/.test(quick), 'unknown custom models show their real id in quick prompt');

// --- Low-key scroll anchor ---------------------------------------------------
const anchorStart = html.indexOf('id="scroll-anchor-btn"');
assert(anchorStart !== -1, 'scroll anchor exists');
const anchorMarkup = html.slice(html.lastIndexOf('<button', anchorStart), html.indexOf('</button>', anchorStart) + 9);
assert(/data-iconly="arrow-down"/.test(anchorMarkup), 'scroll anchor keeps its down-arrow icon');
assert(!/>\s*Latest\s*</.test(anchorMarkup), 'scroll anchor is icon-only with no Latest label');
assert(!anchorMarkup.includes('scroll-anchor-dot'), 'scroll anchor markup has no status light');
assert(!css.includes('.scroll-anchor-dot') && !css.includes('.has-unread'), 'scroll anchor dot and unread light styles are removed');
assert(/\.scroll-anchor-btn\s*\{[^}]*width:\s*32px[^}]*height:\s*32px[^}]*padding:\s*0[^}]*border-radius:\s*50%/s.test(css), 'scroll anchor is a quiet circular icon button');
assert(!app.includes('has-unread') && !app.includes('scroll-anchor-dot'), 'renderer no longer toggles an unread pill light');
assert(app.includes('updateScrollAnchor()') && app.includes('scrollToBottom({ force: true, smooth: true })'), 'scroll anchor still tracks reading position and jumps to bottom');
const readme = read('README.md');
assert(!readme.includes('quiet **Latest** pill'), 'README no longer advertises the Latest pill');

console.log('PASS renderer audit hardening');
