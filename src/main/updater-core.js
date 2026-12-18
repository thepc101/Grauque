'use strict';

// Pure helpers for the in-app updater. No Electron imports — this module is
// exercised directly by tests/updater-core.test.js.

const net = require('net');

const VERSION_TAG_RE = /^v?(\d+(?:\.\d+){1,3})$/i;
const ASSET_NAME_RE = /^Grauque-\d+(?:\.\d+){1,3}(?:-arm64)?\.dmg$/;

function parseVersionTag(tag) {
  const match = String(tag || '').trim().match(VERSION_TAG_RE);
  return match ? match[1] : '';
}

function isPrivateHost(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host === 'local' || host.endsWith('.local')) {
    return true;
  }
  const version = net.isIP(host);
  if (version === 4) {
    const [a, b, c] = host.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (host === '::' || host === '::1') return true;
    const first = parseInt(host.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return true;
    if ((first & 0xffc0) === 0xfe80) return true;
    if ((first & 0xffc0) === 0xfec0) return true;
    if ((first & 0xff00) === 0xff00) return true;
    return false;
  }
  return false;
}

function isAllowedAssetUrl(value) {
  let parsed;
  try {
    parsed = new URL(String(value || ''));
  } catch {
    return false;
  }
  return parsed.protocol === 'https:' &&
    !parsed.username &&
    !parsed.password &&
    !isPrivateHost(parsed.hostname);
}

// Numeric, part-wise comparison. "2.0.10" is newer than "2.0.9", which a
// string compare would get wrong. Missing parts count as zero.
function isNewerVersion(latest, current) {
  const a = String(latest || '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(current || '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

// electron-builder names: x64 -> "Grauque-<ver>.dmg", arm64 -> "Grauque-<ver>-arm64.dmg".
// A wrong-arch DMG would install an app that cannot launch, so the x64 branch
// must exclude the arm64 name explicitly — "-arm64.dmg" also ends in ".dmg".
function pickAssetDmg(assets, arch) {
  if (!Array.isArray(assets)) return null;
  const suffix = arch === 'arm64' ? '-arm64.dmg' : '.dmg';
  return assets.find((asset) => {
    if (!asset || typeof asset.name !== 'string') return false;
    if (!asset.name.endsWith(suffix)) return false;
    if (arch !== 'arm64' && asset.name.endsWith('-arm64.dmg')) return false;
    if (!ASSET_NAME_RE.test(asset.name)) return false;
    return isAllowedAssetUrl(asset.browser_download_url);
  }) || null;
}

// The swap runs after this app has quit, from a detached shell:
//   1. wait for the pid to exit so nothing holds the bundle open
//   2. clear any stale .old, move the live bundle aside
//   3. move the staged bundle in; if that fails, roll the old one back
//   4. relaunch and clean up
// Only /Applications/Grauque.app is touched. User data lives in
// ~/Library/Application Support and is never written to by this script.
function quoteShellDouble(value) {
  const text = String(value ?? '');
  if (text.includes('\0')) throw new Error('Invalid path.');
  return `"${text.replace(/([\\"$`])/g, '\\$1')}"`;
}

function buildInstallScript({ stagedAppPath, installPath, oldPath, pid }) {
  const safePid = Number(pid);
  if (!Number.isInteger(safePid) || safePid <= 0) throw new Error('Invalid pid.');
  const staged = quoteShellDouble(stagedAppPath);
  const install = quoteShellDouble(installPath);
  const old = quoteShellDouble(oldPath);
  return [
    '#!/bin/bash',
    'set -u',
    `while kill -0 ${safePid} 2>/dev/null; do sleep 0.2; done`,
    `sleep 0.5`,
    `rm -rf ${old}`,
    `mv ${install} ${old} || exit 1`,
    `if mv ${staged} ${install}; then`,
    `  rm -rf ${old}`,
    `else`,
    `  mv ${old} ${install}`,
    `fi`,
    `open ${install}`
  ].join('\n');
}

module.exports = { parseVersionTag, isNewerVersion, pickAssetDmg, buildInstallScript };
