const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

let listenerProcess = null;
let isTrusted = false;
let spawnProcess = spawn;
let helperPathOverride = null;

function getHelperBinaryPath() {
  if (helperPathOverride) return helperPathOverride;

  const prodPath = path.join(process.resourcesPath, 'bin', 'opt-tap-listener');
  const devPath = path.join(__dirname, '..', '..', 'bin', 'opt-tap-listener');
  
  if (fs.existsSync(prodPath)) {
    return prodPath;
  }
  if (fs.existsSync(devPath)) {
    return devPath;
  }
  return null;
}

function startDoubleOptionListener(onDoubleOption, options = {}) {
  const helperPath = getHelperBinaryPath();
  if (!helperPath) {
    console.warn('[Grauque] Native opt-tap-listener helper not found at', helperPath);
    return false;
  }

  // Ensure helper is executable
  try {
    fs.chmodSync(helperPath, 0o755);
  } catch (err) {
    // ignore
  }

  // Never run two helpers at once (e.g. the accessibility prompt restarting a
  // listener that is already active). Stop the old one before spawning.
  stopDoubleOptionListener();

  const args = [];
  if (options.promptAx) {
    args.push('--prompt-ax');
  }

  try {
    const child = spawnProcess(helperPath, args, {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    listenerProcess = child;

    const handleLine = (rawLine) => {
      if (listenerProcess !== child) return;
      const line = rawLine.trim();
      if (!line) return;

      if (line === 'DOUBLE_OPTION') {
        if (typeof onDoubleOption === 'function') {
          onDoubleOption();
        }
      } else if (line.startsWith('STATUS:')) {
        isTrusted = line === 'STATUS:TRUSTED';
        console.log('[Grauque] Accessibility status:', isTrusted ? 'Trusted' : 'Untrusted');
      } else if (line.startsWith('LISTENER_RUNNING:')) {
        console.log('[Grauque] Option listener running mode:', line.replace('LISTENER_RUNNING:', ''));
      }
    };

    // Keep partial stdout lines between chunks so split commands still parse.
    let pending = '';
    const consume = (text) => {
      pending += text;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const rawLine of lines) handleLine(rawLine);
    };

    child.stdout.on('data', (chunk) => {
      if (listenerProcess !== child) return;
      consume(chunk.toString());
    });

    child.stdout.on('end', () => {
      if (listenerProcess !== child) return;
      if (pending.trim()) handleLine(pending);
      pending = '';
    });

    child.stderr.on('data', (chunk) => {
      if (listenerProcess !== child) return;
      const text = chunk.toString().trim();
      if (text.includes('NOT_TRUSTED')) {
        isTrusted = false;
      } else if (text.includes('TRUSTED')) {
        isTrusted = true;
      }
    });

    child.on('error', (err) => {
      console.warn('[Grauque] Failed to run opt-tap-listener:', err.message);
      if (listenerProcess === child) listenerProcess = null;
    });

    child.on('exit', (code) => {
      console.log('[Grauque] opt-tap-listener exited with code', code);
      if (listenerProcess === child) listenerProcess = null;
    });

    return true;
  } catch (err) {
    console.error('[Grauque] Error spawning opt-tap-listener:', err);
    return false;
  }
}

function stopDoubleOptionListener() {
  if (listenerProcess) {
    const child = listenerProcess;
    listenerProcess = null;
    try {
      child.kill('SIGTERM');
    } catch (e) {
      // ignore
    }
  }
}

function getAccessibilityStatus() {
  return isTrusted;
}

function __setTestHooksForTests(hooks = {}) {
  if (Object.prototype.hasOwnProperty.call(hooks, 'spawn')) spawnProcess = hooks.spawn || spawn;
  if (Object.prototype.hasOwnProperty.call(hooks, 'helperPath')) helperPathOverride = hooks.helperPath || null;
}

module.exports = {
  startDoubleOptionListener,
  stopDoubleOptionListener,
  getAccessibilityStatus,
  __setTestHooksForTests
};
