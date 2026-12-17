/* Agent Progress — adapted from BeUI "Agent Progress"
 * https://craftwork.design/components/beui/agent-progress
 * Copyright (c) 2026 Saurabh Chauhan. MIT licensed; see
 * https://github.com/starc007/ui-components/blob/main/LICENSE
 * Vanilla adaptation for Grauque's live run status line. */

(function (global) {
  'use strict';

  const AgentProgress = {
    formatElapsed(elapsedMs) {
      const ms = Number(elapsedMs);
      const totalSeconds = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
      const seconds = totalSeconds % 60;
      const totalMinutes = Math.floor(totalSeconds / 60);
      const minutes = totalMinutes % 60;
      const hours = Math.floor(totalMinutes / 60);
      if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
      return `${totalMinutes}:${String(seconds).padStart(2, '0')}`;
    },

    elapsed(startedAt, now = Date.now()) {
      const start = Number(startedAt);
      const current = Number(now);
      if (!Number.isFinite(start) || !Number.isFinite(current)) return 0;
      return Math.max(0, current - start);
    }
  };

  global.AgentProgress = AgentProgress;
})(typeof window !== 'undefined' ? window : globalThis);
