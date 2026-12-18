const els = {
  model: document.getElementById('usage-model'),
  pct: document.getElementById('usage-pct'),
  meter: document.getElementById('usage-meter'),
  fill: document.getElementById('usage-meter-fill'),
  windowCount: document.getElementById('usage-window-count'),
  reset: document.getElementById('usage-reset'),
  requests: document.getElementById('usage-requests'),
  tokens: document.getElementById('usage-tokens'),
  openApp: document.getElementById('usage-open-app'),
  quickPrompt: document.getElementById('usage-quick-prompt')
};

const numberFormat = new Intl.NumberFormat('en-US');
let latest = null;
let countdownTimer = null;

function modelLabel(modelId) {
  if (!modelId) return 'AI usage';
  const raw = String(modelId).trim();
  if (!raw) return 'AI usage';
  const id = raw.toLowerCase();
  let label = 'Other model';
  if (id.includes('120b') || id.includes('max')) label = 'Grauque Max';
  else if (id.includes('qwen') || id.includes('image')) label = 'Grauque Image';
  else if (id.includes('20b') || id.includes('medium')) label = 'Grauque Medium';
  else if (id.includes('allam') || id.includes('low')) label = 'Grauque Low';
  return `${label} (${raw.slice(0, 80)})`;
}

function formatCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return '0';
  return numberFormat.format(Math.floor(number));
}

function formatReset(resetAt) {
  if (!Number.isFinite(Number(resetAt))) return 'Resets after a request';
  const seconds = Math.max(0, Math.ceil((Number(resetAt) - Date.now()) / 1000));
  if (seconds <= 0) return 'Window reset';
  if (seconds < 60) return `Resets in ${seconds}s`;
  const minutes = Math.ceil(seconds / 60);
  return `Resets in ${minutes}m`;
}

function clearMeter() {
  if (els.pct) els.pct.textContent = '—';
  if (els.fill) els.fill.style.width = '0%';
  if (els.meter) {
    els.meter.setAttribute('aria-valuenow', '0');
    els.meter.setAttribute('aria-valuetext', 'No live token window yet');
    els.meter.classList.remove('is-warm', 'is-hot');
  }
  if (els.windowCount) els.windowCount.textContent = 'No live token window yet';
}

function renderUsage(data) {
  latest = data || {};
  const ready = Boolean(latest.apiKeyConfigured);
  // Show the model that actually produced the latest usage (including vision
  // overrides); fall back to the selected model before any request is made.
  if (els.model) {
    const label = modelLabel(latest.lastModel || latest.currentModel);
    els.model.textContent = label;
    els.model.title = label;
  }
  if (els.requests) els.requests.textContent = formatCount(latest.requests);
  if (els.tokens) els.tokens.textContent = formatCount(latest.tokens);

  const win = latest.rateWindow && Number.isFinite(Number(latest.rateWindow.limitTokens)) && Number(latest.rateWindow.limitTokens) > 0
    ? latest.rateWindow
    : null;
  if (win) {
    const used = Math.max(0, Math.min(Number(win.limitTokens), Number(win.usedTokens) || 0));
    const limit = Number(win.limitTokens);
    const pct = Math.max(0, Math.min(100, Math.round((used / limit) * 100)));
    if (els.pct) els.pct.textContent = `${pct}%`;
    if (els.fill) els.fill.style.width = `${pct}%`;
    if (els.meter) {
      els.meter.setAttribute('aria-valuenow', String(pct));
      els.meter.setAttribute('aria-valuetext', `${pct}% of the token window used`);
      els.meter.classList.toggle('is-warm', pct >= 75 && pct < 90);
      els.meter.classList.toggle('is-hot', pct >= 90);
    }
    if (els.windowCount) els.windowCount.textContent = `${formatCount(used)} of ${formatCount(limit)} used`;
    if (els.reset) els.reset.textContent = formatReset(win.resetAt);
  } else {
    clearMeter();
    if (els.reset) els.reset.textContent = ready ? 'Send a message to measure usage' : 'Add a Groq key in Settings';
  }
}

function refreshCountdown() {
  if (!latest || !latest.rateWindow || !els.reset) return;
  const win = latest.rateWindow;
  if (!Number.isFinite(Number(win.resetAt))) return;
  els.reset.textContent = formatReset(win.resetAt);
  if (Number(win.resetAt) <= Date.now()) {
    // The meter refreshes fully on the next real response; until then, avoid
    // leaving a stale countdown visible.
    clearMeter();
    els.reset.textContent = latest.apiKeyConfigured ? 'Send a message to measure usage' : 'Add a Groq key in Settings';
  }
}

async function loadUsage() {
  const api = window.grauqueApi;
  if (!api || !api.getUsage) return;
  try {
    const data = await api.getUsage();
    renderUsage(data);
  } catch (_) {
    // Leave the last known values visible.
  }
}

els.openApp?.addEventListener('click', () => window.grauqueApi?.openMainWindow?.());
els.quickPrompt?.addEventListener('click', () => window.grauqueApi?.openQuickPrompt?.());

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    window.grauqueApi?.closeUsagePopover?.();
  }
});

if (window.grauqueApi?.onUsageUpdate) {
  window.grauqueApi.onUsageUpdate((data) => renderUsage(data));
}

if (window.grauqueApi?.onUsagePopoverShown) {
  window.grauqueApi.onUsagePopoverShown(() => {
    loadUsage();
  });
}

countdownTimer = setInterval(refreshCountdown, 1000);
window.addEventListener('beforeunload', () => clearInterval(countdownTimer));

loadUsage();
