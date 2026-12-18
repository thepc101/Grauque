const assert = require('assert');
const {
  parseVersionTag,
  isNewerVersion,
  pickAssetDmg,
  buildInstallScript
} = require('../src/main/updater-core');

// Release tags arrive as "v2.0.9"; anything outside a numeric version is rejected.
assert.strictEqual(parseVersionTag('v2.0.9'), '2.0.9');
assert.strictEqual(parseVersionTag('2.0.10'), '2.0.10');
assert.strictEqual(parseVersionTag('  v4.6.2  '), '4.6.2');
assert.strictEqual(parseVersionTag('v4.6.2; touch /tmp/pwned'), '');
assert.strictEqual(parseVersionTag('../../4.6.2'), '');
assert.strictEqual(parseVersionTag('4.6.2-beta'), '');

// Version compare is numeric, never string-wise: 2.0.10 > 2.0.9.
assert.strictEqual(isNewerVersion('2.0.10', '2.0.9'), true, '2.0.10 beats 2.0.9');
assert.strictEqual(isNewerVersion('2.0.9', '2.0.9'), false, 'same version is not newer');
assert.strictEqual(isNewerVersion('2.0.9', '2.0.10'), false, 'older is not newer');
assert.strictEqual(isNewerVersion('3.0.0', '2.9.9'), true, 'major bumps count');
assert.strictEqual(isNewerVersion('2.9', '2.10'), false, 'missing parts compare numerically');

// Each Mac gets its own build. GitHub lists assets in upload order, and the
// arm64 asset is usually first — so the x64 branch must exclude it by name,
// not just look for ".dmg" (the arm64 name ends with ".dmg" too).
const realFeedOrder = [
  { name: 'Grauque-2.0.10-arm64.dmg', browser_download_url: 'https://x/arm64', size: 99 },
  { name: 'Grauque-2.0.10.dmg', browser_download_url: 'https://x/x64', size: 104 },
  { name: 'Grauque-2.0.10.dmg.blockmap', browser_download_url: 'https://x/ignored', size: 1 }
];
assert.strictEqual(pickAssetDmg(realFeedOrder, 'x64').name, 'Grauque-2.0.10.dmg', 'x64 never gets the arm64 build');
assert.strictEqual(pickAssetDmg(realFeedOrder, 'arm64').name, 'Grauque-2.0.10-arm64.dmg');
assert.strictEqual(pickAssetDmg([{ name: 'nope.txt' }], 'arm64'), null, 'no match -> null');
assert.strictEqual(pickAssetDmg([{ name: 'Grauque-2.0.10-arm64.dmg', browser_download_url: 'https://x/a' }], 'x64'), null, 'arm64 asset never serves x64');
assert.strictEqual(pickAssetDmg([{ name: 'Grauque-2.0.10.dmg', browser_download_url: 'https://x/b' }], 'arm64'), null, 'x64 asset never serves arm64');

// Download URLs must be public HTTPS and asset names must stay inside Grauque's naming scheme.
const validName = 'Grauque-2.0.10.dmg';
assert.strictEqual(pickAssetDmg([{ name: validName, browser_download_url: 'http://x/plain' }], 'x64'), null, 'plain http rejected');
assert.strictEqual(pickAssetDmg([{ name: validName, browser_download_url: 'file:///tmp/a.dmg' }], 'x64'), null, 'file url rejected');
assert.strictEqual(pickAssetDmg([{ name: validName, browser_download_url: 'https://user:pass@x/a.dmg' }], 'x64'), null, 'credentials rejected');
assert.strictEqual(pickAssetDmg([{ name: validName, browser_download_url: 'https://127.0.0.1/a.dmg' }], 'x64'), null, 'loopback rejected');
assert.strictEqual(pickAssetDmg([{ name: validName, browser_download_url: 'https://localhost/a.dmg' }], 'x64'), null, 'localhost rejected');
assert.strictEqual(pickAssetDmg([{ name: '../other.dmg', browser_download_url: 'https://x/a.dmg' }], 'x64'), null, 'non-Grauque name rejected');
assert.strictEqual(
  pickAssetDmg([{ name: validName, browser_download_url: 'https://github.com/thepc101/Grauque/releases/download/v2.0.10/Grauque-2.0.10.dmg' }], 'x64').name,
  validName,
  'valid GitHub asset accepted'
);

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

// Paths and pid interpolated into the detached bash script are escaped.
const hostilePath = '/tmp/stage"$(touch pwned)`id`\\end';
const escapedPath = '/tmp/stage\\"\\$(touch pwned)\\`id\\`\\\\end';
const hostileScript = buildInstallScript({
  stagedAppPath: hostilePath,
  installPath: '/Applications/Grauque.app',
  oldPath: '/Applications/Grauque.app.old',
  pid: 77
});
assert(hostileScript.includes(`mv "${escapedPath}" "/Applications/Grauque.app"`), 'shell metacharacters in paths are escaped');
assert(!hostileScript.includes('"$(touch pwned)`id`"'), 'raw command substitution never reaches the script');
assert.throws(() => buildInstallScript({
  stagedAppPath: '/tmp/a',
  installPath: '/Applications/Grauque.app',
  oldPath: '/Applications/Grauque.app.old',
  pid: '77; rm -rf /'
}), /pid/i, 'non-numeric pid is rejected');

console.log('PASS updater core');
