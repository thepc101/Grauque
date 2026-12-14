const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const terminal = require('../src/main/workspace-terminal');

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-'));
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-other-'));
  try {
    fs.mkdirSync(path.join(root, 'notes'));
    fs.writeFileSync(path.join(root, 'readme.txt'), 'hello terminal\n');
    fs.writeFileSync(path.join(root, 'notes', 'page.md'), 'nested\n');
    fs.writeFileSync(path.join(root, '.hidden'), 'secret\n');
    fs.writeFileSync(path.join(root, 'big.txt'), 'x'.repeat(30000));
    terminal.__resetForTests();

    const pwd = await terminal.runCommand(root, 'pwd');
    assert.strictEqual(pwd.kind, 'output');
    assert.strictEqual(pwd.output, '/');
    assert.strictEqual(pwd.exitCode, 0);

    const ls = await terminal.runCommand(root, 'ls');
    assert(ls.output.includes('[dir] notes/'));
    assert(ls.output.includes('[file] readme.txt'));
    assert(!ls.output.includes('.hidden'));
    const lsAll = await terminal.runCommand(root, 'ls -a');
    assert(lsAll.output.includes('[file] .hidden'));

    await terminal.runCommand(root, 'cd notes');
    assert.strictEqual((await terminal.runCommand(root, 'pwd')).output, '/notes');
    assert.strictEqual((await terminal.runCommand(root, 'cat ../readme.txt')).output, 'hello terminal');
    await terminal.runCommand(root, 'cd ..');
    assert.strictEqual((await terminal.runCommand(root, 'pwd')).output, '/');

    await assert.rejects(terminal.runCommand(root, 'cd ../../'), (error) => error.code === 'OUTSIDE_WORKSPACE');
    await assert.rejects(terminal.runCommand(root, 'cat /etc/passwd'), (error) => error.code === 'OUTSIDE_WORKSPACE');
    await assert.rejects(terminal.runCommand(root, 'pwd; cat /etc/passwd'), (error) => error.code === 'SHELL_SYNTAX');
    await assert.rejects(terminal.runCommand(root, 'pwd && pwd'), (error) => error.code === 'SHELL_SYNTAX');
    await assert.rejects(terminal.runCommand(root, 'rm -rf .'), (error) => error.code === 'UNKNOWN_COMMAND');
    await assert.rejects(terminal.runCommand(root, 'git nope'), (error) => error.code === 'BAD_ARGUMENT');
    await assert.rejects(terminal.runCommand(root, 'git diff --output=/tmp/leak'), (error) => error.code === 'BAD_ARGUMENT');
    await assert.rejects(terminal.runCommand(root, 'git push --force'), (error) => error.code === 'BAD_ARGUMENT');

    const big = await terminal.runCommand(root, 'cat big.txt');
    assert.strictEqual(big.truncated, true);
    assert(big.output.length <= terminal.MAX_OUTPUT_CHARS + 40);

    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['config', 'user.email', 'agent@example.com'], { cwd: root });
    execFileSync('git', ['config', 'user.name', 'Agent Test'], { cwd: root });

    const status = await terminal.runCommand(root, 'git status --short');
    assert.strictEqual(status.kind, 'output');
    assert.strictEqual(status.exitCode, 0);

    const add = await terminal.runCommand(root, 'git add readme.txt');
    assert.strictEqual(add.kind, 'plan');
    assert.strictEqual(add.plan.kind, 'terminal');
    assert.strictEqual(add.plan.command, 'git add readme.txt');
    const staged = await terminal.applyPlan(add.plan.id, root);
    assert.strictEqual(staged.exitCode, 0, staged.output);
    assert((await terminal.runCommand(root, 'git status --porcelain')).output.includes('A  readme.txt'));

    const commit = await terminal.runCommand(root, 'git commit -m "initial commit"');
    assert.strictEqual(commit.kind, 'plan');
    assert.strictEqual(commit.plan.summary, 'Commit: initial commit');
    const committed = await terminal.applyPlan(commit.plan.id, root);
    assert.strictEqual(committed.exitCode, 0, committed.output);
    assert((await terminal.runCommand(root, 'git log --oneline')).output.includes('initial commit'));

    const push = await terminal.runCommand(root, 'git push');
    assert.strictEqual(push.kind, 'plan');
    assert.strictEqual(terminal.discardPlan(push.plan.id), true);
    await assert.rejects(terminal.applyPlan(push.plan.id, root), (error) => error.code === 'PLAN_MISSING');

    const bound = await terminal.runCommand(root, 'git add readme.txt');
    await assert.rejects(terminal.applyPlan(bound.plan.id, other), (error) => error.code === 'WORKSPACE_CHANGED');

    const clone = await terminal.runCommand(root, 'git clone https://github.com/octocat/Hello-World.git');
    assert.strictEqual(clone.kind, 'plan');
    assert.strictEqual(clone.plan.summary, 'Clone repository');
    assert(terminal.discardPlan(clone.plan.id));
    await assert.rejects(terminal.runCommand(root, 'git clone file:///etc'), (error) => error.code === 'BAD_ARGUMENT');
    await assert.rejects(terminal.runCommand(root, 'git clone https://github.com/x/y ../escape'), (error) => error.code === 'OUTSIDE_WORKSPACE');

    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-remote-'));
    try {
      execFileSync('git', ['init', '--bare', '-q'], { cwd: bare });
      execFileSync('git', ['remote', 'add', 'origin', bare], { cwd: root });
      fs.writeFileSync(path.join(root, 'publish.txt'), 'publish me\n');
      const publish = terminal.planPublish(root, { message: 'publish smoke' });
      assert.strictEqual(publish.kind, 'terminal');
      assert.strictEqual(publish.summary, 'Commit & push: publish smoke');
      assert(publish.preview.includes('git add -A'));
      const published = await terminal.applyPlan(publish.id, root);
      assert.strictEqual(published.exitCode, 0, published.output);
      const remoteLog = execFileSync('git', ['--git-dir', bare, 'log', '--oneline'], { encoding: 'utf8' });
      assert(remoteLog.includes('publish smoke'));
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }

    terminal.__resetForTests();
    console.log('workspace-terminal: ok');
  } finally {
    terminal.__resetForTests();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(other, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
