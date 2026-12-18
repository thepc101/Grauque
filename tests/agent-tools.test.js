const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  AgentToolError, resolveInside, listFiles, readFile, MAX_READ_CHARS,
  planWrite, planEdit, planDelete, applyPlan, discardPlan, makeDiff, __resetPlansForTests,
  detectBrowsers
} = require('../src/main/agent-tools');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-agent-read-'));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-agent-outside-'));
try {
  fs.mkdirSync(path.join(root, 'notes'));
  fs.writeFileSync(path.join(root, 'readme.txt'), 'hello workspace');
  fs.writeFileSync(path.join(root, 'notes', 'page.md'), 'nested');
  fs.writeFileSync(path.join(root, 'binary.bin'), Buffer.from([0, 1, 2, 3]));
  fs.writeFileSync(path.join(root, '.hidden'), 'secret');
  fs.symlinkSync(outside, path.join(root, 'escape'));
  fs.writeFileSync(path.join(outside, 'loot.txt'), 'outside');
  fs.writeFileSync(path.join(root, 'long.txt'), 'x'.repeat(MAX_READ_CHARS + 50));

  assert.strictEqual(resolveInside(root, 'readme.txt'), path.join(fs.realpathSync(root), 'readme.txt'));
  assert.throws(() => resolveInside(root, '../loot.txt'), (e) => e instanceof AgentToolError && e.code === 'OUTSIDE_WORKSPACE');
  assert.throws(() => resolveInside(root, path.join(outside, 'loot.txt')), (e) => e.code === 'OUTSIDE_WORKSPACE');
  assert.throws(() => resolveInside(root, 'escape/loot.txt'), (e) => e.code === 'OUTSIDE_WORKSPACE');

  const listing = listFiles(root);
  assert.deepStrictEqual(listing.entries.map((entry) => entry.name), ['notes', 'binary.bin', 'long.txt', 'readme.txt']);
  assert.strictEqual(listing.entries.find((entry) => entry.name === 'notes').type, 'dir');
  assert(!listing.entries.some((entry) => entry.name === '.hidden'), 'hidden entries skipped');
  assert(!listing.entries.some((entry) => entry.name === 'escape'), 'symlinks skipped');

  assert.strictEqual(readFile(root, 'readme.txt').content, 'hello workspace');
  assert.strictEqual(readFile(root, 'notes/page.md').content, 'nested');
  assert.throws(() => readFile(root, 'binary.bin'), (e) => e.code === 'BINARY_FILE');
  assert.throws(() => readFile(root, 'missing.txt'), (e) => e.code === 'NOT_FOUND');
  const long = readFile(root, 'long.txt');
  assert.strictEqual(long.content.length, MAX_READ_CHARS);
  assert.strictEqual(long.truncated, true);
  assert.throws(() => listFiles(path.join(root, 'nope')), (e) => e.code === 'WORKSPACE_MISSING');
  console.log('agent-tools reads: ok');

  __resetPlansForTests();

  const readmePath = path.join(root, 'README.md');
  fs.writeFileSync(readmePath, '# Demo\n\nOld setup\n');
  const writePlan = planWrite({ root, relativePath: 'site/index.html', content: '<h1>Hello</h1>\n', summary: 'Landing page' });
  assert.strictEqual(writePlan.isNew, true);
  assert.strictEqual(fs.existsSync(path.join(root, 'site/index.html')), false, 'planning never writes');
  assert(writePlan.diff.text.includes('+<h1>Hello</h1>'));
  assert.strictEqual(writePlan.additions, 1);
  const applied = applyPlan(writePlan.id);
  assert.strictEqual(applied.isNew, true);
  assert.strictEqual(fs.readFileSync(path.join(root, 'site/index.html'), 'utf8'), '<h1>Hello</h1>\n');
  assert.throws(() => applyPlan(writePlan.id), (e) => e.code === 'PLAN_MISSING', 'plan applies once');

  const editPlan = planEdit({ root, relativePath: 'README.md', oldText: 'Old setup', newText: '## Setup\n\nRun it.' });
  assert(editPlan.diff.text.includes('-Old setup'));
  assert(editPlan.diff.text.includes('+## Setup'));
  assert.strictEqual(fs.readFileSync(readmePath, 'utf8'), '# Demo\n\nOld setup\n', 'edit is staged');
  const editApplied = applyPlan(editPlan.id);
  assert.strictEqual(editApplied.additions, 3);
  assert.strictEqual(fs.readFileSync(readmePath, 'utf8'), '# Demo\n\n## Setup\n\nRun it.\n');

  // Replacement text is literal file content, never a String.replace pattern:
  // "$&", "$$", "$'" and "`" must survive an edit verbatim.
  fs.writeFileSync(path.join(root, 'template.txt'), 'value = 1\n');
  const literalEdit = planEdit({
    root,
    relativePath: 'template.txt',
    oldText: 'value = 1',
    newText: 'const price = "$& $$ $\' $`";'
  });
  applyPlan(literalEdit.id);
  assert.strictEqual(
    fs.readFileSync(path.join(root, 'template.txt'), 'utf8'),
    'const price = "$& $$ $\' $`";\n',
    'edit replacement keeps dollar patterns literal'
  );

  fs.writeFileSync(path.join(root, 'twice.txt'), 'same same');
  assert.throws(
    () => planEdit({ root, relativePath: 'twice.txt', oldText: 'same', newText: 'once' }),
    (e) => e.code === 'NOT_UNIQUE'
  );

  const conflictPlan = planEdit({ root, relativePath: 'README.md', oldText: 'Run it.', newText: 'Run this.' });
  fs.writeFileSync(readmePath, '# Changed underneath\n');
  assert.throws(() => applyPlan(conflictPlan.id), (e) => e.code === 'CONFLICT');
  assert.strictEqual(fs.readFileSync(readmePath, 'utf8'), '# Changed underneath\n');

  const expiring = planWrite({ root, relativePath: 'later.txt', content: 'later', now: Date.now() - 31 * 60 * 1000 });
  assert.throws(() => applyPlan(expiring.id), (e) => e.code === 'PLAN_EXPIRED');

  const stale = planWrite({ root, relativePath: 'stale.txt', content: 'stale', now: Date.now() - 31 * 60 * 1000 });
  const cleanupTrigger = planWrite({ root, relativePath: 'cleanup-trigger.txt', content: 'fresh' });
  assert.throws(() => applyPlan(stale.id), (e) => e.code === 'PLAN_MISSING', 'expired plans are swept');
  discardPlan(cleanupTrigger.id);

  const boundPlan = planWrite({ root, relativePath: 'bound.txt', content: 'bound' });
  assert.throws(
    () => applyPlan(boundPlan.id, { root: outside }),
    (e) => e.code === 'WORKSPACE_CHANGED'
  );
  assert.strictEqual(fs.existsSync(path.join(root, 'bound.txt')), false, 'wrong workspace writes nothing');
  const boundAllowed = planWrite({ root, relativePath: 'allowed.txt', content: 'allowed' });
  assert.strictEqual(applyPlan(boundAllowed.id, { root }).isNew, true);

  fs.writeFileSync(path.join(root, 'not-a-folder'), 'plain file');
  const invalidParent = planWrite({ root, relativePath: 'not-a-folder/child.txt', content: 'x' });
  assert.throws(
    () => applyPlan(invalidParent.id),
    (e) => e instanceof AgentToolError && e.code === 'WRITE_FAILED',
    'mkdir failures are wrapped as write errors'
  );

  const discarded = planWrite({ root, relativePath: 'discard.txt', content: 'no' });
  assert.strictEqual(discardPlan(discarded.id), true);
  assert.strictEqual(discardPlan(discarded.id), false);

  const diff = makeDiff('a\nb\n', 'a\nc\n');
  assert.strictEqual(diff.additions, 1);
  assert.strictEqual(diff.deletions, 1);
  assert(diff.text.includes('-b') && diff.text.includes('+c'));
  console.log('agent-tools writes: ok');

  const doomed = path.join(root, 'notes', 'old.md');
  fs.writeFileSync(doomed, 'line one\nline two\n');
  const deletePlan = planDelete({ root, relativePath: 'notes/old.md', summary: 'Remove old note' });
  assert.strictEqual(deletePlan.kind, 'delete');
  assert.strictEqual(deletePlan.deletions, 2);
  assert(deletePlan.diff.text.includes('-line one'));
  assert.strictEqual(fs.existsSync(doomed), true, 'delete is staged');
  assert.throws(() => planDelete({ root, relativePath: 'missing.md' }), (e) => e.code === 'NOT_FOUND');
  assert.throws(() => planDelete({ root, relativePath: '../outside.txt' }), (e) => e.code === 'OUTSIDE_WORKSPACE');
  const conflictDelete = planDelete({ root, relativePath: 'notes/old.md' });
  fs.writeFileSync(doomed, 'changed after planning\n');
  assert.throws(() => applyPlan(conflictDelete.id), (e) => e.code === 'CONFLICT');
  assert.strictEqual(fs.existsSync(doomed), true, 'conflict keeps the file');
  fs.writeFileSync(doomed, 'line one\nline two\n');
  const deleted = applyPlan(deletePlan.id);
  assert.strictEqual(deleted.deleted, true);
  assert.strictEqual(fs.existsSync(doomed), false);
  assert.throws(() => applyPlan(deletePlan.id), (e) => e.code === 'PLAN_MISSING');
  console.log('agent-tools deletes: ok');

  const apps = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-browsers-'));
  try {
    fs.mkdirSync(path.join(apps, 'Safari.app'));
    fs.mkdirSync(path.join(apps, 'Google Chrome.app'));
    const browsers = detectBrowsers({ appDirs: [apps], homeDir: apps });
    assert.deepStrictEqual(browsers.map((browser) => browser.id), ['safari', 'chrome']);
    assert.strictEqual(browsers[1].path, path.join(apps, 'Google Chrome.app'));
    console.log('agent-tools browsers: ok');
  } finally {
    fs.rmSync(apps, { recursive: true, force: true });
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
}
