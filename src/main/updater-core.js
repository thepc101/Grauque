'use strict';

// Pure helpers for the in-app updater. No Electron imports — this module is
// exercised directly by tests/updater-core.test.js.

function parseVersionTag(tag) {
  return String(tag || '').trim().replace(/^v/i, '');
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
  if (arch === 'arm64') {
    return (
      assets.find(
        (asset) =>
          asset &&
          typeof asset.name === 'string' &&
          asset.name.endsWith('-arm64.dmg') &&
          !asset.name.endsWith('.dmg.blockmap') &&
          asset.browser_download_url
      ) || null
    );
  }
  return (
    assets.find(
      (asset) =>
        asset &&
        typeof asset.name === 'string' &&
        asset.name.endsWith('.dmg') &&
        !asset.name.endsWith('-arm64.dmg') &&
        !asset.name.endsWith('.dmg.blockmap') &&
        asset.browser_download_url
    ) || null
  );
}

// The swap runs after this app has quit, from a detached shell:
//   1. wait for the pid to exit so nothing holds the bundle open
//   2. clear any stale .old, move the live bundle aside
//   3. move the staged bundle in; if that fails, roll the old one back
//   4. relaunch and clean up
// Only /Applications/Grauque.app is touched. User data lives in
// ~/Library/Application Support and is never written to by this script.
function buildInstallScript({ stagedAppPath, installPath, oldPath, pid }) {
  return [
    '#!/bin/bash',
    'set -u',
    `while kill -0 ${Number(pid)} 2>/dev/null; do sleep 0.2; done`,
    `sleep 0.5`,
    `rm -rf "${oldPath}"`,
    `mv "${installPath}" "${oldPath}" || exit 1`,
    `if mv "${stagedAppPath}" "${installPath}"; then`,
    `  rm -rf "${oldPath}"`,
    `else`,
    `  mv "${oldPath}" "${installPath}"`,
    `fi`,
    `open "${installPath}"`
  ].join('\n');
}

module.exports = { parseVersionTag, isNewerVersion, pickAssetDmg, buildInstallScript };
