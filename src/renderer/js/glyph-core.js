// Glyph Animals core — pure math, hashing, colour, and the species tables.
// No DOM, no canvas: this loads first and everything visual consumes it.
// Values follow docs/superpowers/specs/2026-12-07-glyph-animals-brief.md §6–9.
(function () {
  'use strict';

  const BG = [6, 7, 12];

  const SHARED_DEFAULTS = {
    density: 1, speed: 1, sway: 0.04, spread: 0.06, size: 1,
    farthest: 0.45, farBias: 1.6, grip: 2, separation: 300,
    hue: 0, shimmer: 0.3, sparkle: 0.12, fog: 0.75,
    trail: 1, trailFade: 1.3, grid: 1.05, detail: 1.3
  };

  const slider = (label, key, min, max, step, value) => ({ label, key, min, max, step, value, type: 'slider' });
  const toggle = (label, key, value) => ({ label, key, value: Boolean(value), type: 'toggle' });

  // Movement rows are shared by every species; Direction's default is null
  // and resolved against the species' own travel direction at build time.
  const COMMON_GROUPS = {
    movement: {
      name: 'Movement',
      rows: [
        slider('Density', 'density', 0.1, 4, 0.05, 1),
        toggle('Corner to corner', 'cornerToCorner', false),
        slider('Direction', 'direction', 0, 360, 1, null),
        slider('Speed', 'speed', 0.1, 3, 0.05, 1),
        slider('Sway', 'sway', 0, 0.6, 0.01, 0.04),
        slider('Spread', 'spread', 0, 0.8, 0.02, 0.06),
        slider('Size', 'size', 0.3, 2.5, 0.05, 1),
        slider('Farthest depth', 'farthest', 0.1, 1, 0.01, 0.45),
        slider('Far bias', 'farBias', 0.3, 3, 0.05, 1.6),
        slider('Hold course', 'grip', 0.2, 5, 0.05, 2),
        slider('Separation', 'separation', 0, 1000, 10, 300)
      ]
    },
    look: {
      name: 'Look',
      rows: [
        slider('Hue shift', 'hue', -180, 180, 1, 0),
        slider('Shimmer', 'shimmer', 0, 1, 0.01, 0.3),
        slider('Sparkle', 'sparkle', 0, 1, 0.01, 0.12),
        slider('Distance fade', 'fog', 0, 1, 0.01, 0.75),
        slider('Trail', 'trail', 0, 4, 0.05, 1),
        slider('Trail fade', 'trailFade', 0.05, 6, 0.05, 1.3),
        slider('Grid', 'grid', 0, 4, 0.05, 1.05),
        slider('ASCII detail', 'detail', 0.5, 2, 0.05, 1.3)
      ]
    },
    glass: {
      name: 'Chat glass',
      rows: [
        slider('Blur', 'glassBlur', 0, 30, 0.5, 3.5),
        slider('Refraction', 'glassRefraction', 0, 150, 1, 40),
        slider('Ripple', 'glassRipple', 0.001, 0.04, 0.001, 0.007),
        slider('Tint', 'glassTint', 0, 3, 0.05, 0),
        slider('Edge', 'glassEdge', 0, 2, 0.05, 0.55),
        slider('Corner radius', 'glassRadius', 0, 48, 1, 24),
        slider('Width', 'glassWidth', 320, 960, 10, 720)
      ]
    }
  };

  const SPECIES = {
    moth: {
      label: 'Moth', scale: 1, area: 48000, speed: 90, trailColor: [255, 196, 156], direction: 49,
      defaults: {
        density: 1.05, speed: 1.05, sway: 0, spread: 0, size: 1.25,
        farthest: 0.18, farBias: 1.7, grip: 5, separation: 700,
        trail: 1.55, trailFade: 0.15, flutter: 0, glide: 2.75, flapRate: 1
      },
      groups: [{
        name: 'Flight',
        rows: [
          slider('Flutter', 'flutter', 0, 3, 0.05, 0),
          slider('Glide', 'glide', 0, 8, 0.05, 2.75),
          slider('Flap rate', 'flapRate', 0.2, 3, 0.05, 1)
        ]
      }]
    },
    rabbit: {
      label: 'Rabbit', scale: 1.15, area: 80000, speed: 95, trailColor: [226, 190, 168], direction: 0,
      defaults: {
        direction: 0, detail: 1.7, fog: 0.12, density: 1.6, sway: 0, spread: 0,
        farthest: 0.3, farBias: 0.8, grip: 3, separation: 420,
        trail: 1.2, trailFade: 0.35, shimmer: 0.1, sparkle: 0.03,
        burst: 1, pause: 1, hopSpeed: 1, scare: 0.6
      },
      groups: [{
        name: 'Hopping',
        rows: [
          slider('Burst length', 'burst', 0.1, 4, 0.05, 1),
          slider('Pause length', 'pause', 0, 4, 0.05, 1),
          slider('Hop speed', 'hopSpeed', 0.2, 3, 0.05, 1),
          slider('Scare', 'scare', 0, 2, 0.05, 0.6)
        ]
      }]
    },
    turtle: {
      label: 'Sea turtle', scale: 1.6, area: 110000, speed: 46, trailColor: [110, 200, 186], direction: 49,
      defaults: {
        fog: 0.64, density: 1.4, speed: 1.4, spread: 0, sway: 0,
        farthest: 0.33, farBias: 1.3, grip: 2.65, separation: 780,
        trail: 3, trailFade: 0.4, shimmer: 0.35, sparkle: 0.08,
        meander: 0.4, flipperBeat: 1
      },
      groups: [{
        name: 'Swimming',
        rows: [
          slider('Meander', 'meander', 0, 2, 0.05, 0.4),
          slider('Flipper beat', 'flipperBeat', 0.2, 3, 0.05, 1)
        ]
      }]
    },
    squid: {
      label: 'Squid', scale: 1.55, area: 95000, speed: 55, trailColor: [255, 140, 196], direction: 131,
      hideShimmer: true,
      defaults: {
        speed: 1.05, sway: 0.04, spread: 0.08, farthest: 0.3, farBias: 1.4,
        grip: 1.4, trail: 0.8, trailFade: 0.6, sparkle: 0.1,
        pulseRate: 1, pulsePower: 1, pulseGlow: 1, armLength: 1
      },
      groups: [{
        name: 'Swimming',
        rows: [
          slider('Pulse rate', 'pulseRate', 0.1, 3, 0.05, 1),
          slider('Pulse power', 'pulsePower', 0, 3, 0.05, 1),
          slider('Pulse glow', 'pulseGlow', 0, 2, 0.05, 1),
          slider('Arm length', 'armLength', 0.2, 2, 0.05, 1)
        ]
      }]
    },
    owl: {
      label: 'Owl', scale: 2.1, area: 130000, speed: 70, trailColor: [236, 212, 170], direction: 49,
      hideShimmer: true,
      defaults: {
        fog: 0.26, density: 1.5, sway: 0, spread: 0, farthest: 0.32,
        farBias: 2.4, grip: 5, separation: 720, trail: 0.6, trailFade: 1.2,
        sparkle: 0.08, hover: 1.3, cruising: 0.5, swoopSpeed: 1.3, wingbeat: 1
      },
      groups: [{
        name: 'Flight',
        rows: [
          slider('Hover time', 'hover', 0, 6, 0.05, 1.3),
          slider('Cruising', 'cruising', 0, 1, 0.01, 0.5),
          slider('Swoop speed', 'swoopSpeed', 0.2, 3, 0.05, 1.3),
          slider('Wingbeat', 'wingbeat', 0.2, 3, 0.05, 1)
        ]
      }]
    },
    flyingfish: {
      label: 'Flying fish', scale: 1.25, area: 85000, speed: 80, trailColor: [120, 214, 226], direction: 131,
      hideHoldCourse: true,
      defaults: {
        fog: 0, size: 1.2, density: 1.3, sway: 0, spread: 0, farthest: 0.35,
        farBias: 1.4, separation: 450, trail: 3.45, trailFade: 0.4,
        shimmer: 0.25, sparkle: 0.1, howOften: 1, leapLength: 0.6, leapHeight: 1
      },
      groups: [{
        name: 'Leaping',
        rows: [
          slider('How often', 'howOften', 0.1, 4, 0.05, 1),
          slider('Leap length', 'leapLength', 0.1, 2, 0.05, 0.6),
          slider('Leap height', 'leapHeight', 0, 2, 0.05, 1)
        ]
      }]
    },
    eagle: {
      label: 'Eagle', scale: 1.5, area: 60000, speed: 82, trailColor: [200, 204, 226], direction: 49,
      defaults: {
        detail: 1.7, density: 0.75, speed: 1.4, sway: 0, spread: 0,
        farthest: 0.35, farBias: 1.3, grip: 3, separation: 150, trail: 0,
        shimmer: 0.1, sparkle: 0.04, wingbeat: 0.85, glide: 1.6,
        foldingFlap: false
      },
      groups: [{
        name: 'Flight',
        rows: [
          slider('Wingbeat', 'wingbeat', 0.2, 3, 0.05, 0.85),
          slider('Glide', 'glide', 0, 8, 0.05, 1.6),
          toggle('Folding flap', 'foldingFlap', false)
        ]
      }]
    }
  };

  function cellSize(viewportWidth, detail) {
    const cw = Math.min(24, Math.max(5, Math.round(viewportWidth / 124 / (detail || 1.3))));
    return { cw, ch: Math.round(cw * 1.45) };
  }

  function populationTarget(w, h, base, species, density) {
    const ratio = base / species.scale / 160;
    const target = Math.round((w * h) / (species.area * ratio * ratio) * (density || 1));
    return Math.min(200, Math.max(1, target));
  }

  function mix(bg, colour, t) {
    const f = Math.min(1, Math.max(0, t));
    return [
      Math.round(colour[0] + (bg[0] - colour[0]) * f),
      Math.round(colour[1] + (bg[1] - colour[1]) * f),
      Math.round(colour[2] + (bg[2] - colour[2]) * f)
    ];
  }

  function luminance(rgb) {
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  // Luminance-preserving hue rotation: a Rodrigues rotation about the
  // luminance axis itself. The SVG feColorMatrix hueRotate matrix is a
  // rounded approximation of this; the exact construction keeps
  // w · colour invariant for every angle (clamping aside).
  const LUM_W = [0.213, 0.715, 0.072];
  const LUM_LEN = Math.hypot(LUM_W[0], LUM_W[1], LUM_W[2]);

  function hueRotate(rgb, degrees) {
    if (!degrees) return [rgb[0], rgb[1], rgb[2]];
    const rad = (degrees * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const k = [LUM_W[0] / LUM_LEN, LUM_W[1] / LUM_LEN, LUM_W[2] / LUM_LEN];
    const dot = k[0] * rgb[0] + k[1] * rgb[1] + k[2] * rgb[2];
    const cross = [
      k[1] * rgb[2] - k[2] * rgb[1],
      k[2] * rgb[0] - k[0] * rgb[2],
      k[0] * rgb[1] - k[1] * rgb[0]
    ];
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      out[i] = Math.min(255, Math.max(0, Math.round(
        rgb[i] * cos + cross[i] * sin + k[i] * dot * (1 - cos)
      )));
    }
    return out;
  }

  // Stable hashes: the same inputs always give the same unit float, so
  // glyph patterns stick to a moving body instead of flickering.
  function hash2(a, b) {
    let h = 2166136261;
    h = Math.imul(h ^ (a | 0), 16777619);
    h = Math.imul(h ^ (b | 0), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  function hash3(a, b, c) {
    let h = 2166136261;
    h = Math.imul(h ^ (a | 0), 16777619);
    h = Math.imul(h ^ (b | 0), 16777619);
    h = Math.imul(h ^ (c | 0), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  function hash4(a, b, c, d) {
    let h = 2166136261;
    h = Math.imul(h ^ (a | 0), 16777619);
    h = Math.imul(h ^ (b | 0), 16777619);
    h = Math.imul(h ^ (c | 0), 16777619);
    h = Math.imul(h ^ (d | 0), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  const GLYPHS = {
    Plain: '.:;+=*%#',
    Shine: '.:;+=*%#',
    Soft: '.:;+=*%#',
    Dark: '#%@',
    Light: 'o*',
    Fur: '8#@',
    Bright: '.:*',
    Line: '.:+*'
  };

  // Pick a glyph for a cell: light areas take thin characters, dark areas
  // take dense ones, and the hash jitters by one step so bodies aren't flat.
  function glyphFor(kind, lum, h) {
    const set = GLYPHS[kind] || GLYPHS.Plain;
    let idx;
    if (kind === 'Plain' || kind === 'Shine' || kind === 'Soft' || kind === 'Line') {
      idx = Math.round((1 - Math.min(1, Math.max(0, lum))) * (set.length - 1));
      idx += h < 0.5 ? -1 : 1;
    } else {
      idx = Math.floor(Math.min(0.999, Math.max(0, h)) * set.length);
    }
    return set[Math.min(set.length - 1, Math.max(0, idx))];
  }

  // Storage can be blocked (private mode, hardened Electron); never throw.
  function storageGet(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) { /* storage blocked: tweaks stay in memory */ }
  }

  function storageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) { /* storage blocked */ }
  }

  // Deadline-based frame pacer. A frame that arrives up to `toleranceMs`
  // early still renders, so a 60fps field stays locked to a 60Hz vsync and
  // runs cleanly on 120Hz displays too. A frame more than a whole deadline
  // behind resets the clock instead of triggering a catch-up burst.
  function createPacer(targetMs, toleranceMs = 4) {
    const target = Number(targetMs) > 0 ? Number(targetMs) : 1000 / 60;
    const tolerance = Math.max(0, Number(toleranceMs) || 0);
    let nextAt = 0;
    let lastAt = 0;
    let windowStart = 0;
    let rendered = 0;
    let dropped = 0;
    let intervals = [];
    let intervalSum = 0;
    return {
      reset(now = 0) {
        nextAt = 0;
        lastAt = now;
        windowStart = now;
        rendered = 0;
        dropped = 0;
        intervals = [];
        intervalSum = 0;
      },
      due(now) {
        if (!nextAt) {
          nextAt = now + target;
        } else {
          if (now + tolerance < nextAt) return false;
          const late = now - nextAt;
          if (late >= target) {
            dropped += Math.max(1, Math.round(late / target));
            nextAt = now + target;
          } else if (late > tolerance) {
            // A late frame starts a fresh deadline instead of leaving a
            // half-frame due immediately after it.
            nextAt = now + target;
          } else {
            nextAt += target;
          }
        }
        if (!rendered) {
          windowStart = now;
        } else {
          const interval = now - lastAt;
          intervals.push(interval);
          intervalSum += interval;
          if (intervals.length > 120) intervalSum -= intervals.shift();
        }
        lastAt = now;
        rendered += 1;
        return true;
      },
      recentFps() {
        if (intervals.length < 10) return 0;
        const average = intervalSum / intervals.length;
        return average > 0 ? Math.round((1000 / average) * 10) / 10 : 0;
      },
      stats(now = lastAt) {
        const sorted = intervals.slice().sort((a, b) => a - b);
        const pct = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] || 0;
        const elapsed = lastAt - windowStart;
        const cumulative = elapsed > 0 ? Math.round((rendered / (elapsed / 1000)) * 10) / 10 : 0;
        const rolling = intervals.length >= 10
          ? Math.round((1000 / (intervalSum / intervals.length)) * 10) / 10
          : cumulative;
        return {
          targetFps: Math.round(1000 / target),
          fps: rolling,
          fpsSinceReset: cumulative,
          rendered,
          dropped,
          intervalP50: Math.round(pct(0.5) * 10) / 10,
          intervalP95: Math.round(pct(0.95) * 10) / 10
        };
      }
    };
  }

  // Adaptive quality with hysteresis. It watches the real render rate, not a
  // single jittery interval, so a 60fps field with occasional gaps keeps its
  // tuned cell. Refinement is wall-clock time with headroom, so a bumped
  // field can actually recover.
  function createQualityController(options = {}) {
    const config = Object.assign({
      warmupMs: 2000,
      cooldownMs: 2000,
      coarsenAfterMs: 900,
      refineAfterMs: 6000,
      slowDrawMs: 18,
      refineDrawMs: 9,
      slowFps: 52,
      refineFps: 57,
      maxBump: 8
    }, options);
    let bump = 0;
    let slowMs = 0;
    let fastMs = 0;
    let lastAt = 0;
    let activeAt = 0;
    let cooldownUntil = 0;

    return {
      reset(now = 0, { warmupMs = config.warmupMs } = {}) {
        bump = 0;
        slowMs = 0;
        fastMs = 0;
        lastAt = now;
        activeAt = now + Math.max(0, warmupMs);
        cooldownUntil = 0;
      },
      arm(now = 0) {
        lastAt = now;
        activeAt = now + config.warmupMs;
      },
      resume(now = 0) {
        lastAt = now;
      },
      sample(now = 0, drawMs = 0, fps = 0) {
        const dt = lastAt ? Math.min(100, Math.max(0, now - lastAt)) : 0;
        lastAt = now;
        if (now < activeAt || now < cooldownUntil || dt <= 0) return null;

        const draw = Number(drawMs) || 0;
        const rate = Number(fps) || 0;
        const slow = (rate > 0 && rate < config.slowFps) || draw > config.slowDrawMs;
        const fast = !slow && draw < config.refineDrawMs && (rate === 0 || rate >= config.refineFps);
        if (slow) {
          slowMs += dt;
          fastMs = 0;
        } else if (fast) {
          fastMs += dt;
          slowMs = Math.max(0, slowMs - dt * 2);
        } else {
          slowMs = Math.max(0, slowMs - dt);
          fastMs = 0;
        }

        if (slowMs >= config.coarsenAfterMs && bump < config.maxBump) {
          bump += 1;
          slowMs = 0;
          fastMs = 0;
          cooldownUntil = now + config.cooldownMs;
          return 'coarsen';
        }
        if (fastMs >= config.refineAfterMs && bump > 0) {
          bump -= 1;
          fastMs = 0;
          slowMs = 0;
          cooldownUntil = now + config.cooldownMs;
          return 'refine';
        }
        return null;
      },
      cellBump: () => bump,
      debug: () => ({
        cellBump: bump,
        slowMs: Math.round(slowMs),
        fastMs: Math.round(fastMs),
        activeAt: Math.round(activeAt),
        cooldownUntil: Math.round(cooldownUntil)
      })
    };
  }

  // The species is a surprise each launch; nothing persists the choice.
  function pickSpecies() {
    const keys = Object.keys(SPECIES);
    return keys[Math.floor(Math.random() * keys.length)];
  }

  const api = {
    BG,
    SHARED_DEFAULTS,
    SPECIES,
    COMMON_GROUPS,
    cellSize,
    populationTarget,
    mix,
    luminance,
    hueRotate,
    hash2,
    hash3,
    hash4,
    glyphFor,
    storageGet,
    storageSet,
    storageRemove,
    pickSpecies,
    createPacer,
    createQualityController
  };

  if (typeof window !== 'undefined') {
    window.GlyphCore = api;
  } else {
    globalThis.GlyphCore = api;
  }
})();
