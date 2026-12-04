'use strict';

const { app, ipcMain, net } = require('electron');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { parseVersionTag, isNewerVersion, pickAssetDmg, buildInstallScript } = require('./updater-core');

// Manual in-app updater for an unsigned app: check GitHub's latest release,
// download the right DMG, stage the new bundle, then let a detached helper
// swap it in after this process exits. User data lives in
// ~/Library/Application Support and is never touched by any of this.

const API_BASE = () =>
  process.env.GRAUQUE_UPDATE_API || 'https://api.github.com/repos/thepc101/Grauque/releases/latest';
const INSTALL_PATH = '/Applications/Grauque.app';
const OLD_PATH = '/Applications/Grauque.app.old';
const CHECK_DELAY_MS = 5_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let win = null;
let state = 'latest'; // latest | available | downloading | ready | failed
let pending = null;   // { latest, dmgUrl, size }
let stagedScriptPath = null;
let ipcRegistered = false;
let timersArmed = false;

function registerIpcHandlers() {
  // macOS recreates the window on Dock-activate; handlers must be registered
  // exactly once or the second registration throws and kills the new window.
  if (ipcRegistered) return;
  ipcRegistered = true;
  ipcMain.handle('update:check', () => check());
  ipcMain.handle('update:install', () => install());
}

function pushState(payload) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('update:state', payload);
  } catch (_) { /* window gone */ }
}

function isDev() {
  return !app.isPackaged;
}

async function fetchLatestRelease() {
  const response = await net.fetch(API_BASE(), {
    headers: { 'User-Agent': 'Grauque-Updater', Accept: 'application/vnd.github+json' }
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);
  return response.json();
}

async function check() {
  const current = app.getVersion();
  if (isDev()) {
    return { current, state: 'latest', dev: true };
  }

  try {
    const release = await fetchLatestRelease();
    const latest = parseVersionTag(release.tag_name || '');
    const asset = pickAssetDmg(release.assets || [], process.arch === 'arm64' ? 'arm64' : 'x64');
    if (!latest || !asset || !isNewerVersion(latest, current)) {
      state = 'latest';
      return { current, state: 'latest' };
    }
    // A periodic check never disturbs an update already in flight: it must
    // not flip "Restart" back to "Update" or restart a download mid-stream.
    const canTransition = state === 'latest' || state === 'failed';
    if (canTransition) {
      pending = { latest, dmgUrl: asset.browser_download_url, size: asset.size || 0 };
      state = 'available';
      pushState({ state: 'available', latest });
    }
    return { current, latest, state: 'available', dmgUrl: pending.dmgUrl, size: pending.size };
  } catch (_) {
    // Offline, rate-limited, or GitHub down: stay quiet.
    return { current, state: state === 'available' || state === 'ready' ? state : 'latest' };
  }
}

async function downloadTo(filePath, onPct) {
  const response = await net.fetch(pending.dmgUrl, {
    headers: { 'User-Agent': 'Grauque-Updater' }
  });
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  const total = Number(response.headers.get('content-length')) || pending.size;

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      received += value.length;
      if (total > 0) onPct(Math.min(99, Math.round((received / total) * 100)));
    }
    fs.writeFileSync(filePath, Buffer.concat(chunks));
  } else {
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(filePath, buffer);
    onPct(99);
  }
}

function readStagedVersion(stagedAppPath) {
  const plist = path.join(stagedAppPath, 'Contents', 'Info.plist');
  const result = spawnSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist], {
    encoding: 'utf8'
  });
  return result.status === 0 ? String(result.stdout).trim() : '';
}

async function install() {
  if (isDev()) return { success: false, error: 'Updates apply to the installed app.' };
  if (state === 'ready' && stagedScriptPath) {
    // Second call: the user answered "Restart now" in the app.
    spawn('/bin/bash', [stagedScriptPath], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 100);
    return { success: true };
  }
  if (state !== 'available' || !pending) {
    return { success: false, error: 'No update is ready to install.' };
  }

  const tmpDir = app.getPath('temp');
  const dmgPath = path.join(tmpDir, `Grauque-${pending.latest}.dmg`);
  const mountPoint = path.join(tmpDir, 'grauque-dmg-mount');
  const stagingDir = path.join(tmpDir, 'grauque-update-staging');
  const stagedAppPath = path.join(stagingDir, 'Grauque.app');

  let mounted = false;
  try {
    state = 'downloading';
    pushState({ state: 'downloading', latest: pending.latest });
    await downloadTo(dmgPath, (pct) => pushState({ state: 'downloading', latest: pending.latest, pct }));

    try { fs.rmSync(mountPoint, { force: true, recursive: true }); } catch (_) { /* live mount from a failed attempt */ }
    fs.mkdirSync(mountPoint, { recursive: true });
    const mount = spawnSync('hdiutil', ['attach', dmgPath, '-nobrowse', '-readonly', '-mountpoint', mountPoint], { encoding: 'utf8' });
    if (mount.status !== 0 || !fs.existsSync(path.join(mountPoint, 'Grauque.app'))) {
      throw new Error('The downloaded update could not be opened.');
    }
    mounted = true;

    fs.rmSync(stagingDir, { force: true, recursive: true });
    const stage = spawnSync('ditto', [path.join(mountPoint, 'Grauque.app'), stagedAppPath], { encoding: 'utf8' });
    if (stage.status !== 0) throw new Error('The update could not be prepared.');

    const stagedVersion = readStagedVersion(stagedAppPath);
    if (stagedVersion !== pending.latest) {
      throw new Error(`Staged version mismatch (${stagedVersion || 'unknown'})`);
    }

    stagedScriptPath = path.join(tmpDir, 'grauque-install.sh');
    fs.writeFileSync(
      stagedScriptPath,
      buildInstallScript({ stagedAppPath, installPath: INSTALL_PATH, oldPath: OLD_PATH, pid: process.pid })
    );
    fs.chmodSync(stagedScriptPath, 0o755);

    state = 'ready';
    pushState({ state: 'ready', latest: pending.latest });
    return { success: true, ready: true };
  } catch (err) {
    state = 'available';
    pushState({ state: 'failed', error: err.message, latest: pending.latest });
    return { success: false, error: err.message };
  } finally {
    // A mounted DMG left behind would wedge every retry against a read-only
    // mount — always detach, success or failure.
    if (mounted) {
      spawnSync('hdiutil', ['detach', mountPoint, '-quiet'], { encoding: 'utf8' });
    }
  }
}

function initUpdater(browserWindow) {
  win = browserWindow;

  // Clear any leftover from a previous self-update.
  try { fs.rmSync(OLD_PATH, { force: true, recursive: true }); } catch (_) { }

  registerIpcHandlers();

  if (!timersArmed) {
    timersArmed = true;
    const runCheck = () => { check().catch(() => { }); };
    setTimeout(runCheck, CHECK_DELAY_MS);
    setInterval(runCheck, CHECK_INTERVAL_MS).unref();
  }
}

module.exports = { initUpdater };
