const assert = require('assert');
const {
  parseVersionTag,
  isNewerVersion,
  pickAssetDmg,
  buildInstallScript
} = require('../src/main/updater-core');

// Release tags arrive as "v2.0.9".
assert.strictEqual(parseVersionTag('v2.0.9'), '2.0.9');
assert.strictEqual(parseVersionTag('2.0.10'), '2.0.10');

// Version compare is numeric, never string-wise: 2.0.10 > 2.0.9.
assert.strictEqual(isNewerVersion('2.0.10', '2.0.9'), true, '2.0.10 beats 2.0.9');
assert.strictEqual(isNewerVersion('2.0.9', '2.0.9'), false, 'same version is not newer');
assert.strictEqual(isNewerVersion('2.0.9', '2.0.10'), false, 'older is not newer');
assert.strictEqual(isNewerVersion('3.0.0', '2.9.9'), true, 'major bumps count');
assert.strictEqual(isNewerVersion('2.9', '2.10'), false, 'missing parts compare numerically');

// Each Mac gets its own build.
const assets = [
  { name: 'Grauque-2.0.10.dmg', browser_download_url: 'https://x/Grauque-2.0.10.dmg', size: 104 },
  { name: 'Grauque-2.0.10-arm64.dmg', browser_download_url: 'https://x/Grauque-2.0.10-arm64.dmg', size: 99 },
  { name: 'Grauque-2.0.10.dmg.blockmap', browser_download_url: 'https://x/ignored', size: 1 }
];
assert.strictEqual(pickAssetDmg(assets, 'x64').name, 'Grauque-2.0.10.dmg');
assert.strictEqual(pickAssetDmg(assets, 'arm64').name, 'Grauque-2.0.10-arm64.dmg');
assert.strictEqual(pickAssetDmg([{ name: 'nope.txt' }], 'arm64'), null, 'no match -> null');
assert.strictEqual(pickAssetDmg([{ name: 'Grauque-2.0.10-arm64.dmg' }], 'x64'), null, 'arm64 asset never serves x64');

// The install script waits for the app to die, swaps with renames, rolls back.
const script = buildInstallScript({
  stagedAppPath: '/tmp/staging/Grauque.app',
  installPath: '/Applications/Grauque.app',
  oldPath: '/Applications/Grauque.app.old',
  pid: 4242
});
assert(script.includes('kill -0 4242'), 'waits for pid');
assert(script.includes('while kill -0 4242'), 'wait loop shape');
assert(script.includes('rm -rf "/Applications/Grauque.app.old"'), 'clears stale .old first');
assert(script.includes('mv "/Applications/Grauque.app" "/Applications/Grauque.app.old"'), 'old moved aside');
assert(script.includes('mv "/tmp/staging/Grauque.app" "/Applications/Grauque.app"'), 'new moved in');
assert(/if\s+mv[^\n]+;?[\s\S]*then[\s\S]*mv "\/Applications\/Grauque\.app\.old" "\/Applications\/Grauque\.app"/.test(script)
  || /mv "\/Applications\/Grauque\.app\.old" "\\/.test(script), 'rollback restores old bundle');
assert(script.includes('open "/Applications/Grauque.app"'), 'relaunches the new app');
assert(!script.includes('Library/Application Support'), 'never touches user data');
assert(!script.includes('rm -rf "/Applications/Grauque.app"'), 'never deletes the running bundle outright');

console.log('PASS updater core');
