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
    await assert.rejects(
      terminal.runCommand(root, 'cd missing-folder'),
      (error) => error.code === 'NOT_A_DIRECTORY',
      'cd reports a missing folder cleanly'
    );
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

      const pull = await terminal.runCommand(root, 'git pull --ff-only');
      assert.strictEqual(pull.kind, 'plan');
      const pulled = await terminal.applyPlan(pull.plan.id, root);
      assert.strictEqual(pulled.exitCode, 0, pulled.output);
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }

    const init = await terminal.runCommand(root, 'git init');
    assert.strictEqual(init.kind, 'plan');
    assert.strictEqual(init.plan.summary, 'Initialize repository');
    assert(terminal.discardPlan(init.plan.id));

    const remoteAdd = await terminal.runCommand(root, 'git remote add backup https://github.com/octocat/Hello-World.git');
    assert.strictEqual(remoteAdd.kind, 'plan');
    assert(remoteAdd.plan.summary.includes('backup'));
    assert(terminal.discardPlan(remoteAdd.plan.id));
    const remoteUrl = await terminal.runCommand(root, 'git remote set-url origin https://github.com/octocat/Hello-World.git');
    assert.strictEqual(remoteUrl.kind, 'plan');
    assert(terminal.discardPlan(remoteUrl.plan.id));
    await assert.rejects(terminal.runCommand(root, 'git remote add origin file:///etc'), (error) => error.code === 'BAD_ARGUMENT');
    await assert.rejects(terminal.runCommand(root, 'git remote add -x https://github.com/x/y.git'), (error) => error.code === 'BAD_ARGUMENT');

    const checkout = await terminal.runCommand(root, 'git checkout -b feature');
    assert.strictEqual(checkout.kind, 'plan');
    assert.strictEqual(checkout.plan.summary, 'Create branch feature');
    assert(terminal.discardPlan(checkout.plan.id));
    await assert.rejects(terminal.runCommand(root, 'git checkout -- readme.txt'), (error) => error.code === 'BAD_ARGUMENT');
    await assert.rejects(terminal.runCommand(root, 'git checkout -b "bad;name"'), (error) => error.code === 'BAD_ARGUMENT');
    await assert.rejects(terminal.runCommand(root, 'git pull --rebase'), (error) => error.code === 'BAD_ARGUMENT');

    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-fresh-'));
    try {
      fs.writeFileSync(path.join(fresh, 'app.js'), 'console.log(1);\n');
      const freshInit = await terminal.runCommand(fresh, 'git init');
      const freshInitOut = await terminal.applyPlan(freshInit.plan.id, fresh);
      assert.strictEqual(freshInitOut.exitCode, 0, freshInitOut.output);
      assert(fs.existsSync(path.join(fresh, '.git')));

      const freshRemote = await terminal.runCommand(fresh, 'git remote add origin https://github.com/octocat/Hello-World.git');
      const freshRemoteOut = await terminal.applyPlan(freshRemote.plan.id, fresh);
      assert.strictEqual(freshRemoteOut.exitCode, 0, freshRemoteOut.output);
      assert(execFileSync('git', ['remote', '-v'], { cwd: fresh, encoding: 'utf8' }).includes('octocat/Hello-World'));

      const freshCheckout = await terminal.runCommand(fresh, 'git checkout -b feature');
      const freshCheckoutOut = await terminal.applyPlan(freshCheckout.plan.id, fresh);
      assert.strictEqual(freshCheckoutOut.exitCode, 0, freshCheckoutOut.output);
      assert.strictEqual(execFileSync('git', ['branch', '--show-current'], { cwd: fresh, encoding: 'utf8' }).trim(), 'feature');
    } finally {
      fs.rmSync(fresh, { recursive: true, force: true });
    }

    // Publish previews are approvals for a specific snapshot and remote.
    const snapshotRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-snapshot-'));
    const snapshotRemote = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-snapshot-remote-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: snapshotRoot });
      execFileSync('git', ['config', 'user.email', 'agent@example.com'], { cwd: snapshotRoot });
      execFileSync('git', ['config', 'user.name', 'Agent Test'], { cwd: snapshotRoot });
      fs.writeFileSync(path.join(snapshotRoot, 'base.txt'), 'base\n');
      execFileSync('git', ['add', 'base.txt'], { cwd: snapshotRoot });
      execFileSync('git', ['commit', '-q', '-m', 'base'], { cwd: snapshotRoot });
      execFileSync('git', ['init', '--bare', '-q'], { cwd: snapshotRemote });
      execFileSync('git', ['remote', 'add', 'origin', snapshotRemote], { cwd: snapshotRoot });

      fs.writeFileSync(path.join(snapshotRoot, 'first.txt'), 'first\n');
      const snapshotPlan = terminal.planPublish(snapshotRoot, { message: 'snapshot publish' });
      fs.writeFileSync(path.join(snapshotRoot, 'late.txt'), 'late\n');
      await assert.rejects(
        terminal.applyPlan(snapshotPlan.id, snapshotRoot),
        (error) => error.code === 'CONFLICT',
        'files added after the preview block publish'
      );
      assert.strictEqual(
        execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: snapshotRoot, encoding: 'utf8' }).trim(),
        '',
        'conflicting publish stages nothing'
      );

      fs.rmSync(path.join(snapshotRoot, 'late.txt'));
      const remotePlan = terminal.planPublish(snapshotRoot, { message: 'remote publish' });
      execFileSync('git', ['remote', 'set-url', 'origin', 'https://github.com/example/other.git'], { cwd: snapshotRoot });
      await assert.rejects(
        terminal.applyPlan(remotePlan.id, snapshotRoot),
        (error) => error.code === 'CONFLICT',
        'changing origin after the preview blocks publish'
      );
      assert.strictEqual(
        execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: snapshotRoot, encoding: 'utf8' }).trim(),
        '',
        'remote conflict stages nothing'
      );

      // Create-repo approvals also lock to the previewed files and no-origin state.
      const repoSnapshot = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-repo-snapshot-'));
      try {
        fs.writeFileSync(path.join(repoSnapshot, 'index.html'), '<h1>Snapshot</h1>\n');
        const filePlan = terminal.planCreateRepo(repoSnapshot, { name: 'snapshot-app' });
        fs.writeFileSync(path.join(repoSnapshot, 'added-later.txt'), 'nope\n');
        await assert.rejects(
          terminal.applyPlan(filePlan.id, repoSnapshot),
          (error) => error.code === 'CONFLICT',
          'files added after the create-repo preview block execution'
        );
        assert.strictEqual(fs.existsSync(path.join(repoSnapshot, '.git')), false, 'conflict does not initialize a repo');

        fs.rmSync(path.join(repoSnapshot, 'added-later.txt'));
        const originPlan = terminal.planCreateRepo(repoSnapshot, { name: 'snapshot-app' });
        execFileSync('git', ['init', '-q'], { cwd: repoSnapshot });
        execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/example/raced.git'], { cwd: repoSnapshot });
        await assert.rejects(
          terminal.applyPlan(originPlan.id, repoSnapshot),
          (error) => error.code === 'CONFLICT',
          'an origin added after the preview blocks create-repo'
        );
      } finally {
        fs.rmSync(repoSnapshot, { recursive: true, force: true });
      }
    } finally {
      fs.rmSync(snapshotRoot, { recursive: true, force: true });
      fs.rmSync(snapshotRemote, { recursive: true, force: true });
    }

    // Stale plans are swept when a new approval is staged.
    const ttlRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-ttl-'));
    const realNow = Date.now;
    let fakeNow = realNow();
    Date.now = () => fakeNow;
    try {
      fs.writeFileSync(path.join(ttlRoot, 'ttl.txt'), 'ttl\n');
      const oldPlan = terminal.planCreateRepo(ttlRoot, { name: 'ttl-old' });
      fakeNow += terminal.PLAN_TTL_MS + 1;
      const freshPlan = terminal.planCreateRepo(ttlRoot, { name: 'ttl-fresh' });
      terminal.discardPlan(freshPlan.id);
      await assert.rejects(terminal.applyPlan(oldPlan.id, ttlRoot), (error) => error.code === 'PLAN_MISSING');
    } finally {
      Date.now = realNow;
      fs.rmSync(ttlRoot, { recursive: true, force: true });
    }

    const shipRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-terminal-ship-'));
    const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-gh-bin-'));
    const ghLog = path.join(fakeBin, 'gh-args.txt');
    const ghPath = path.join(fakeBin, 'gh');
    const oldPath = process.env.PATH;
    try {
      fs.writeFileSync(path.join(shipRoot, 'index.html'), '<h1>Ship</h1>\n');
      fs.writeFileSync(ghPath, `#!/bin/sh\nprintf '%s\\n' "$@" > "${ghLog}"\nexit 0\n`, { mode: 0o755 });
      assert.throws(() => terminal.planCreateRepo(shipRoot, { name: 'bad name' }), (error) => error.code === 'BAD_ARGUMENT');
      assert.throws(() => terminal.planCreateRepo(shipRoot, { name: 'ok-app', visibility: 'secret' }), (error) => error.code === 'BAD_ARGUMENT');
      const dismissed = terminal.planCreateRepo(shipRoot, { name: 'ok-app' });
      assert.strictEqual(dismissed.title, 'Create GitHub repo');
      assert(terminal.discardPlan(dismissed.id));

      const repoPlan = terminal.planCreateRepo(shipRoot, {
        name: 'ship-app',
        visibility: 'public',
        message: 'Ship app'
      });
      assert(repoPlan.preview.includes('git init'));
      assert(repoPlan.preview.includes('gh repo create ship-app --public --source=. --remote=origin --push'));
      process.env.PATH = `${fakeBin}:${oldPath}`;
      const shipped = await terminal.applyPlan(repoPlan.id, shipRoot);
      assert.strictEqual(shipped.exitCode, 0, shipped.output);
      assert(fs.existsSync(path.join(shipRoot, '.git')));
      const ghArgs = fs.readFileSync(ghLog, 'utf8').trim().split('\n');
      assert(ghArgs.includes('create') && ghArgs.includes('ship-app') && ghArgs.includes('--push'));
      assert(execFileSync('git', ['log', '--oneline'], { cwd: shipRoot, encoding: 'utf8' }).includes('Ship app'));

      execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/example/ship-app.git'], { cwd: shipRoot });
      assert.throws(() => terminal.planCreateRepo(shipRoot, { name: 'ship-app' }), (error) => error.code === 'REMOTE_EXISTS');
    } finally {
      process.env.PATH = oldPath;
      fs.rmSync(shipRoot, { recursive: true, force: true });
      fs.rmSync(fakeBin, { recursive: true, force: true });
    }

    // A workspace nested inside a parent git repository must not leak the
    // parent's branch, changes, or remotes into the workspace terminal.
    const parentRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'grauque-parent-repo-'));
    try {
      fs.mkdirSync(path.join(parentRepo, 'workspace'));
      fs.writeFileSync(path.join(parentRepo, 'parent-only.txt'), 'parent secret\n');
      execFileSync('git', ['init', '-q'], { cwd: parentRepo });
      execFileSync('git', ['config', 'user.email', 'agent@example.com'], { cwd: parentRepo });
      execFileSync('git', ['config', 'user.name', 'Agent Test'], { cwd: parentRepo });
      execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/example/parent.git'], { cwd: parentRepo });
      execFileSync('git', ['add', 'parent-only.txt'], { cwd: parentRepo });

      const nested = path.join(parentRepo, 'workspace');
      fs.writeFileSync(path.join(nested, 'child.txt'), 'child only\n');
      terminal.__resetForTests();

      const nestedStatus = await terminal.runCommand(nested, 'git status --short');
      assert.notStrictEqual(nestedStatus.exitCode, 0, 'nested folder is not treated as parent repo');
      assert(!nestedStatus.output.includes('parent-only.txt'), 'parent staged files are hidden');
      const nestedRemotes = await terminal.runCommand(nested, 'git remote -v');
      assert(!nestedRemotes.output.includes('example/parent.git'), 'parent remotes are hidden');

      const nestedPublishPreview = terminal.planPublish(nested, { message: 'child only' });
      assert(!nestedPublishPreview.preview.includes('parent-only.txt'), 'publish preview ignores parent changes');
      assert(terminal.discardPlan(nestedPublishPreview.id));

      const nestedRepoPreview = terminal.planCreateRepo(nested, { name: 'nested-app' });
      assert.strictEqual(nestedRepoPreview.title, 'Create GitHub repo');
      assert(terminal.discardPlan(nestedRepoPreview.id));

      const nestedInit = await terminal.runCommand(nested, 'git init');
      const nestedInitOut = await terminal.applyPlan(nestedInit.plan.id, nested);
      assert.strictEqual(nestedInitOut.exitCode, 0, nestedInitOut.output);
      assert(fs.existsSync(path.join(nested, '.git')));
      const initializedStatus = await terminal.runCommand(nested, 'git status --short');
      assert.strictEqual(initializedStatus.exitCode, 0);
      assert(initializedStatus.output.includes('child.txt'));
      assert(!initializedStatus.output.includes('parent-only.txt'));
      const parentStatus = await terminal.runCommand(parentRepo, 'git status --porcelain');
      assert(parentStatus.output.includes('A  parent-only.txt'), 'parent repo is left untouched');
    } finally {
      fs.rmSync(parentRepo, { recursive: true, force: true });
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
