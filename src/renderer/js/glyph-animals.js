// Glyph Animals engine — the living ASCII background.
// Everything visual lives here; everything pure lives in glyph-core.js.
// Sections follow docs/superpowers/specs/2026-12-07-glyph-animals-brief.md.
(function () {
  'use strict';

  const C = window.GlyphCore;
  const BG = C.BG;
  const TAU = Math.PI * 2;
  const STEP_HZ = 60;
  const STEP = 1 / STEP_HZ;
  const MAX_STEPS_PER_FRAME = 4;
  // Reduced motion keeps the diorama alive, just at a gentle drift instead
  // of a full-speed flock.
  const REDUCED_RATE = 0.3;
  // The drift is slow, but 60fps removes the visible 30fps stepping and
  // keeps the backdrop matched to the display's refresh cadence. Home and
  // chat share the target: the field is the same scene in both.
  const FIELD_FRAME_MS = 1000 / 60;
  // Render the backdrop at CSS resolution. The field is decorative; the app's
  // real text stays vector-sharp. This cuts canvas pixels to a quarter on
  // Retina screens, which is where most of the compositor cost was going.
  const DPR_CAP = 1;
  // Launch, font loading, and the first paints are transiently slow; they
  // say nothing about steady-state headroom, so never coarsen for them.
  const ADAPT_WARMUP_MS = 2000;

  const state = {
    started: false,
    canvas: null,
    ctx: null,
    bgCanvas: null,
    bgCtx: null,
    dpr: 1,
    cw: 9,
    ch: 13,
    cols: 0,
    rows: 0,
    fontStack: '"Geist Mono", ui-monospace, Menlo, monospace',
    currentFillStyle: '',
    cellW: 9,
    cellH: 13,
    trailActive: false,
    trailPalette: null,
    trailPaletteKey: '',
    speciesKey: null,
    species: null,
    fx: null,
    tuning: {},
    animals: [],
    drawOrder: [],
    snow: [],
    trail: null,
    trailNext: null,
    time: 0,
    course: 0,
    groupAim: 0,
    raf: 0,
    lastFrameAt: 0,
    lastIntervalMs: 0,
    pacer: C.createPacer(FIELD_FRAME_MS, 4),
    accumulator: 0,
    visible: true,
    reduced: false,
    drawnCells: 0,
    frameMsEma: 16.7,
    frames: 0,
    lastDrawMs: 0,
    dprCap: DPR_CAP,
    adaptEnabled: true,
    cellBump: 0,
    quality: C.createQualityController({
      warmupMs: ADAPT_WARMUP_MS,
      slowDrawMs: 18,
      refineDrawMs: 9,
      slowFps: 52,
      refineFps: 57
    }),
    popTimer: 0,
    tweaksBuilt: false,
    tweaksRefs: {},
    resetConfirm: false,
    resetTimer: 0,
    media: null,
    visibilityBound: false,
    resizeObserver: null,
    intersectionObserver: null
  };

  /* ---------- small maths ---------- */

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const fract = (v) => v - Math.floor(v);
  const smoothstep = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const hypot = Math.hypot;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  function turnToward(current, target, rate, dt) {
    let d = ((target - current + Math.PI) % TAU + TAU) % TAU - Math.PI;
    return current + clamp(d, -rate * dt, rate * dt);
  }

  /* ---------- tuning, storage, defaults ---------- */

  function defaultTuning(key) {
    const species = C.SPECIES[key];
    const t = Object.assign({}, C.SHARED_DEFAULTS, species.defaults);
    if (t.direction == null) t.direction = species.direction;
    t.cornerToCorner = false;
    for (const row of C.COMMON_GROUPS.glass.rows) t[row.key] = row.value;
    return t;
  }

  function savedTweaks(key) {
    const saved = C.storageGet('wild-tab:tweaks:' + key, null);
    return saved && typeof saved === 'object' ? saved : {};
  }

  function loadTuning(key) {
    const saved = savedTweaks(key);
    const tuning = Object.assign(defaultTuning(key), saved);
    // A mood is a global preference. Apply it to a species that has no
    // per-animal motion overrides, so picking "Calm" survives tomorrow's
    // new animal while hand-tuned motion stays exactly where it was left.
    const hasMotionOverride = MOOD_KEYS.some((k) => Object.prototype.hasOwnProperty.call(saved, k));
    if (!hasMotionOverride) {
      const values = moodValues(C.storageGet(MOOD_STORAGE_KEY, null), key);
      if (values) {
        for (const k of MOOD_KEYS) tuning[k] = values[k];
      }
    }
    return tuning;
  }

  function persistTweaks() {
    if (!state.speciesKey) return;
    const def = defaultTuning(state.speciesKey);
    const diff = {};
    for (const key of Object.keys(state.tuning)) {
      if (state.tuning[key] !== def[key]) diff[key] = state.tuning[key];
    }
    if (Object.keys(diff).length) {
      C.storageSet('wild-tab:tweaks:' + state.speciesKey, diff);
    } else {
      C.storageRemove('wild-tab:tweaks:' + state.speciesKey);
    }
  }

  /* ---------- animals and population ---------- */

  function baseSize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return Math.min(190, Math.max(80, Math.min(w, h) * 0.2)) * state.species.scale;
  }

  function courseAngle() {
    if (state.tuning.cornerToCorner) {
      return Math.atan2(window.innerHeight, window.innerWidth);
    }
    return (state.tuning.direction * Math.PI) / 180;
  }

  function depthFor(roll) {
    const far = state.tuning.farthest;
    return far + (1 - far) * Math.pow(roll, state.tuning.farBias);
  }

  function spanFor(roll) {
    return baseSize() * depthFor(roll) * state.tuning.size;
  }

  function upwindEdge(distance) {
    const aim = courseAngle();
    const dx = Math.cos(aim);
    const dy = -Math.sin(aim);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (Math.abs(dx) >= Math.abs(dy)) {
      return { x: dx > 0 ? -distance : w + distance, y: Math.random() * h };
    }
    return { x: Math.random() * w, y: dy > 0 ? -distance : h + distance };
  }

  function makeAnimal(onScreen) {
    const roll = Math.random();
    const aim = courseAngle();
    const span = spanFor(roll);
    const edge = onScreen ? { x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight } : upwindEdge(span);
    const a = {
      id: 1 + Math.floor(Math.random() * 1e9),
      hash: Math.random(),
      roll,
      depth: depthFor(roll),
      span,
      x: edge.x,
      y: edge.y,
      vx: Math.cos(aim) * 12,
      vy: -Math.sin(aim) * 12,
      heading: aim,
      phase: Math.random() * TAU,
      bias: Math.random() * 2 - 1,
      tilt: 0,
      side: Math.random() < 0.5 ? -1 : 1,
      glideAmt: 0,
      gliding: false,
      glideTimer: 0.4 + Math.random() * 1.2,
      wingOpening: 0.6,
      squeeze: 0,
      glow: 0,
      turnRate: 0,
      fvx: 0,
      fvy: 0,
      alarm: 0,
      hopAmt: 0,
      hopPhase: 0,
      rabbitState: 'run',
      rabbitTimer: 0.5 + Math.random() * 1.1,
      fleeTime: 0,
      fleeDur: 1,
      fleeSpeed: 0,
      fleeDir: aim,
      owlState: 'hover',
      owlTimer: (0.15 + Math.random() * 0.9) * 1.3,
      tuck: 0,
      leap: null,
      leapWait: 0.5 + Math.random() * 2,
      leapScale: 1,
      extraFog: 0,
      arm: 1,
      hand: 1,
      pace: 0.8 + Math.random() * 0.4
    };
    return a;
  }

  function syncDrawOrder() {
    state.drawOrder = state.animals.slice().sort((a, b) => a.roll - b.roll);
  }

  function resetAnimals(onScreen) {
    const target = populationTarget();
    state.animals = [];
    for (let i = 0; i < target; i++) state.animals.push(makeAnimal(onScreen));
    syncDrawOrder();
    state.popTimer = 0.5;
  }

  function populationTarget() {
    return C.populationTarget(
      window.innerWidth,
      window.innerHeight,
      baseSize(),
      state.species,
      state.tuning.density
    );
  }

  function adjustPopulation() {
    if (!state.animals.length && !state.started) return;
    for (const a of state.animals) {
      a.depth = depthFor(a.roll);
      a.span = spanFor(a.roll);
    }
    const target = populationTarget();
    const before = state.animals.length;
    while (state.animals.length < target) state.animals.push(makeAnimal(false));
    while (state.animals.length > target) {
      state.animals.splice(Math.floor(Math.random() * state.animals.length), 1);
    }
    if (state.animals.length !== before) syncDrawOrder();
  }

  /* ---------- trails ---------- */

  function trailIndex(cx, cy) {
    return cy * state.cols + cx;
  }

  function shedWorld(x, y, amount) {
    if (!state.trail || amount <= 0) return;
    const cx = Math.floor(x / state.cw);
    const cy = Math.floor(y / state.ch);
    if (cx < 0 || cy < 0 || cx >= state.cols || cy >= state.rows) return;
    const i = cy * state.cols + cx;
    state.trail[i] = Math.min(1.6, state.trail[i] + amount);
    state.trailActive = true;
  }

  function stampWorld(x, y, radiusCells, amount) {
    if (!state.trail || amount <= 0) return;
    const cx0 = Math.floor(x / state.cw);
    const cy0 = Math.floor(y / state.ch);
    const r = Math.max(0, radiusCells);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = cx0 + dx;
        const cy = cy0 + dy;
        if (cx < 0 || cy < 0 || cx >= state.cols || cy >= state.rows) continue;
        const dist = Math.hypot(dx, dy * 1.4);
        if (dist > r + 0.001) continue;
        const weight = r === 0 ? 1 : 1 - dist / (r + 0.5);
        const i = cy * state.cols + cx;
        state.trail[i] = Math.min(1.6, state.trail[i] + amount * Math.max(0.1, weight));
      }
    }
    state.trailActive = true;
  }

  function shedLocal(a, u, v, amount) {
    const b = basis(a);
    shedWorld(a.x + u * a.span * b.ux + v * a.span * b.vx,
      a.y + u * a.span * b.uy + v * a.span * b.vy, amount);
  }

  function stepTrails(dt) {
    if (!state.trail || !state.trailActive) return;
    const src = state.trail;
    const dst = state.trailNext;
    const cols = state.cols;
    const rows = state.rows;
    const decay = Math.exp(-dt * state.tuning.trailFade);
    let anyActive = false;
    for (let y = 0; y < rows; y++) {
      const row = y * cols;
      const up = y > 0 ? row - cols : row;
      const down = y < rows - 1 ? row + cols : row;
      for (let x = 0; x < cols; x++) {
        const left = x > 0 ? x - 1 : x;
        const right = x < cols - 1 ? x + 1 : x;
        const sum = src[row + x] * 4 + src[row + left] + src[row + right] +
          src[up + x] + src[down + x];
        const next = (sum / 8) * decay;
        if (next > 0.004) {
          dst[row + x] = next;
          anyActive = true;
        } else {
          dst[row + x] = 0;
        }
      }
    }
    state.trail = dst;
    state.trailNext = src;
    state.trailActive = anyActive;
  }

  /* ---------- canvas sizing and cached background ---------- */

  function resize() {
    // Never measure the canvas itself: its intrinsic size follows its width
    // attribute, so using its bounding box would feed each resize into the
    // next and grow without bound. The field is fixed to the window.
    const width = window.innerWidth;
    const height = window.innerHeight;
    state.dpr = Math.min(state.dprCap, window.devicePixelRatio || 1);
    const size = C.cellSize(width, state.tuning.detail);
    // Adaptive density only ever makes cells larger, so the tuned look is
    // the ceiling; on a slow GPU the field gets sparser, never blurrier.
    state.cw = Math.min(24, size.cw + state.cellBump);
    state.ch = Math.round(state.cw * 1.45);
    state.cellW = state.cw * state.dpr;
    state.cellH = state.ch * state.dpr;
    state.cols = Math.max(1, Math.ceil(width / state.cw));
    state.rows = Math.max(1, Math.ceil(height / state.ch));
    state.canvas.width = Math.round(width * state.dpr);
    state.canvas.height = Math.round(height * state.dpr);
    state.bgCanvas.width = state.canvas.width;
    state.bgCanvas.height = state.canvas.height;
    state.trail = new Float32Array(state.cols * state.rows);
    state.trailNext = new Float32Array(state.cols * state.rows);
    state.trailActive = false;
    paintBackground();
  }

  function paintBackground() {
    const ctx = state.bgCtx;
    const w = state.bgCanvas.width;
    const h = state.bgCanvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgb(${BG[0]},${BG[1]},${BG[2]})`;
    ctx.fillRect(0, 0, w, h);

    const alpha = clamp(0.055 * state.tuning.grid, 0, 1);
    if (alpha > 0.002) {
      const line = state.tuning.hue
        ? C.hueRotate([255, 255, 255], state.tuning.hue)
        : [255, 255, 255];
      ctx.strokeStyle = `rgba(${line[0]},${line[1]},${line[2]},${alpha})`;
      ctx.lineWidth = state.dpr;
      ctx.beginPath();
      for (let c = 1; c < state.cols; c++) {
        const x = Math.round(c * state.cw * state.dpr) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let r = 1; r < state.rows; r++) {
        const y = Math.round(r * state.ch * state.dpr) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }
  }

  /* ---------- cell drawing ---------- */

  const LUM_WX = 0.213 / 0.7495718778;
  const LUM_WY = 0.715 / 0.7495718778;
  const LUM_WZ = 0.072 / 0.7495718778;
  const _hueCache = { deg: 0, cos: 1, sin: 0 };
  const _rgbScratch = [0, 0, 0];
  const SUB_OFFSETS = [[0.25, 0.30], [0.75, 0.30], [0.25, 0.72], [0.75, 0.72]];

  function syncHueCache() {
    const deg = state.tuning.hue || 0;
    if (deg !== _hueCache.deg) {
      _hueCache.deg = deg;
      const rad = (deg * Math.PI) / 180;
      _hueCache.cos = Math.cos(rad);
      _hueCache.sin = Math.sin(rad);
    }
  }

  function cellColourInto(out, r, g, b, fog) {
    if (_hueCache.deg) {
      const cos = _hueCache.cos;
      const sin = _hueCache.sin;
      const dot = LUM_WX * r + LUM_WY * g + LUM_WZ * b;
      const oneMinusCos = 1 - cos;
      const cr = LUM_WY * b - LUM_WZ * g;
      const cg = LUM_WZ * r - LUM_WX * b;
      const cb = LUM_WX * g - LUM_WY * r;
      r = clamp(Math.round(r * cos + cr * sin + LUM_WX * dot * oneMinusCos), 0, 255);
      g = clamp(Math.round(g * cos + cg * sin + LUM_WY * dot * oneMinusCos), 0, 255);
      b = clamp(Math.round(b * cos + cb * sin + LUM_WZ * dot * oneMinusCos), 0, 255);
    }
    if (fog > 0) {
      const f = fog > 1 ? 1 : fog;
      r = Math.round(r + (BG[0] - r) * f);
      g = Math.round(g + (BG[1] - g) * f);
      b = Math.round(b + (BG[2] - b) * f);
    }
    out[0] = clamp(Math.round(r), 0, 255);
    out[1] = clamp(Math.round(g), 0, 255);
    out[2] = clamp(Math.round(b), 0, 255);
  }

  const _colorCache = new Map();
  const COLOR_CACHE_LIMIT = 8192;
  function rgbInt(r, g, b) {
    const key = (r << 16) | (g << 8) | b;
    let value = _colorCache.get(key);
    if (value === undefined) {
      value = `rgb(${r},${g},${b})`;
      if (_colorCache.size >= COLOR_CACHE_LIMIT) _colorCache.clear();
      _colorCache.set(key, value);
    }
    return value;
  }
  const rgb = (c) => rgbInt(clamp(Math.round(c[0]), 0, 255), clamp(Math.round(c[1]), 0, 255), clamp(Math.round(c[2]), 0, 255));
  const rgbScalars = (r, g, b) => rgbInt(clamp(Math.round(r), 0, 255), clamp(Math.round(g), 0, 255), clamp(Math.round(b), 0, 255));

  function setFillStyle(ctx, style) {
    if (style !== state.currentFillStyle) {
      ctx.fillStyle = style;
      state.currentFillStyle = style;
    }
  }

  // Per-animal draw batches. Grouping fillRect/fillText calls by style avoids
  // thousands of canvas fillStyle switches per frame (the biggest cost in
  // the old per-cell path) while preserving back-to-front animal layering.
  let activeFillBatch = null;
  let activeGlyphBatch = null;

  function pushFill(batch, style, x, y, w, h) {
    let list = batch.get(style);
    if (!list) {
      list = [];
      batch.set(style, list);
    }
    list.push(x, y, w, h);
  }

  function pushGlyph(batch, style, glyph, x, y) {
    let list = batch.get(style);
    if (!list) {
      list = [];
      batch.set(style, list);
    }
    list.push(glyph, x, y);
  }

  function flushBatch(fills, glyphs) {
    const ctx = state.ctx;
    for (const [style, list] of fills) {
      ctx.fillStyle = style;
      state.currentFillStyle = style;
      for (let i = 0; i < list.length; i += 4) {
        ctx.fillRect(list[i], list[i + 1], list[i + 2], list[i + 3]);
      }
    }
    for (const [style, list] of glyphs) {
      ctx.fillStyle = style;
      state.currentFillStyle = style;
      for (let i = 0; i < list.length; i += 3) {
        ctx.fillText(list[i], list[i + 1], list[i + 2]);
      }
    }
  }

  function drawCell(x, y, glyph, fill, glyphColour) {
    const ctx = state.ctx;
    const cellW = state.cellW;
    const cellH = state.cellH;
    const dpr = state.dpr;
    const px = x * cellW;
    const py = y * cellH;
    if (activeFillBatch) {
      if (fill) pushFill(activeFillBatch, fill, px + dpr, py + dpr, cellW - dpr, cellH - dpr);
      if (glyph) pushGlyph(activeGlyphBatch, glyphColour, glyph, px + cellW * 0.5, py + cellH * 0.5 + dpr);
      state.drawnCells++;
      return;
    }
    if (fill) {
      setFillStyle(ctx, fill);
      ctx.fillRect(px + dpr, py + dpr, cellW - dpr, cellH - dpr);
    }
    if (glyph) {
      setFillStyle(ctx, glyphColour);
      ctx.fillText(glyph, px + cellW * 0.5, py + cellH * 0.5 + dpr);
    }
    state.drawnCells++;
  }

  function drawGlyphWorld(x, y, glyph, colour, fill) {
    if (!glyph || x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;
    const cx = Math.floor(x / state.cw);
    const cy = Math.floor(y / state.ch);
    if (cx < 0 || cy < 0 || cx >= state.cols || cy >= state.rows) return;
    drawCell(cx, cy, glyph, fill || null, colour);
  }

  function angleGlyph(radians) {
    const deg = ((radians * 180) / Math.PI % 180 + 180) % 180;
    if (deg < 22.5 || deg >= 157.5) return '-';
    if (deg < 67.5) return '\\';
    if (deg < 112.5) return '|';
    return '/';
  }

  function drawLineWorld(x0, y0, x1, y1, colour, stepCells) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = hypot(dx, dy);
    const step = Math.max(1, state.cw * (stepCells || 0.5));
    const n = Math.max(1, Math.ceil(length / step));
    const glyph = angleGlyph(Math.atan2(dy, dx));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      drawGlyphWorld(x0 + dx * t, y0 + dy * t, glyph, colour, null);
    }
  }

  function basis(a) {
    if (state.fx && state.fx.basis) return state.fx.basis(a);
    const c = Math.cos(a.heading);
    const s = Math.sin(a.heading);
    return { ux: c, uy: -s, vx: s, vy: c };
  }

  function localToWorld(a, u, v) {
    const b = basis(a);
    const span = a.span;
    return {
      x: a.x + (u * b.ux + v * b.vx) * span,
      y: a.y + (u * b.uy + v * b.vy) * span
    };
  }

  /* ---------- species helpers ---------- */

  // Lobe profiles depend only on (peak, roundness, scallop), not on the
  // animal-specific pivot/open/reach. Precompute them once in 1/128 steps so
  // each cell skips Math.log/Math.pow/Math.sin and reads a Float32Array.
  const LOBE_STEPS = 128;
  const _lobeCache = new Map();
  function lobeProfileTable(peak, roundness, scallop) {
    const key = `${peak},${roundness},${scallop}`;
    let table = _lobeCache.get(key);
    if (table) return table;
    const exponent = Math.log(0.5) / Math.log(clamp(peak, 0.05, 0.95));
    table = new Float32Array(LOBE_STEPS + 1);
    for (let i = 0; i <= LOBE_STEPS; i++) {
      const t = i / LOBE_STEPS;
      let prof = Math.pow(Math.sin(Math.PI * Math.pow(t, exponent)), 0.55 + roundness);
      if (scallop) prof *= 1 - 0.07 * (0.5 + 0.5 * Math.cos(t * TAU * 5));
      table[i] = prof;
    }
    _lobeCache.set(key, table);
    return table;
  }

  function polarLobe(u, v, pivot, open, a0, a1, reach, peak, roundness, scallop) {
    const du = u - pivot;
    const dv = Math.abs(v) / Math.max(0.02, open);
    // Cheap reject: no lobe point can sit outside its reach circle.
    const r2 = du * du + dv * dv;
    if (r2 > reach * reach) return null;
    const ang = Math.atan2(du, dv);
    if (ang < a0 || ang > a1) return null;
    const t = (ang - a0) / (a1 - a0);
    const table = lobeProfileTable(peak, roundness, scallop);
    const pos = t * LOBE_STEPS;
    const idx = pos | 0;
    const next = Math.min(LOBE_STEPS, idx + 1);
    const prof = table[idx] + (table[next] - table[idx]) * (pos - idx);
    const r = Math.sqrt(r2);
    const max = reach * Math.max(0.02, prof);
    if (r > max) return null;
    return { rn: r / max, t };
  }

  function blade(u, v, bu, bv, angle, sign, length, width, taper) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle) * sign;
    const t = ((u - bu) * dx + (v - bv) * dy) / (length * length);
    if (t < 0 || t > 1) return -1;
    const px = bu + dx * length * t;
    const py = bv + dy * length * t;
    const w = width * (1 - t * taper);
    return hypot(u - px, v - py) <= w ? t : -1;
  }

  // The turtle calls blade four times per cell; with cached direction vectors
  // its probe no longer pays for Math.cos/Math.sin on every call.
  function bladeFast(u, v, bu, bv, dx, dy, length, width, taper) {
    const t = ((u - bu) * dx + (v - bv) * dy) / (length * length);
    if (t < 0 || t > 1) return -1;
    const px = bu + dx * length * t;
    const py = bv + dy * length * t;
    const dxu = u - px;
    const dyv = v - py;
    const w = width * (1 - t * taper);
    return dxu * dxu + dyv * dyv <= w * w ? t : -1;
  }

  function bandColour(a, u, v) {
    return C.hash4(a.id, Math.round(u * 30), Math.round(v * 30), 7);
  }

  /* ---------- Moth (brief §8) ---------- */

  function drawMoth(a, u, v) {
    const opening = Math.max(0.05, a.wingOpening);

    // Head, thorax and banded abdomen, along the body axis.
    if ((u - 0.15) * (u - 0.15) + v * v < 0.04 * 0.04) {
      return { kind: 'Fur', colour: [112, 70, 50], glyphs: '%#8' };
    }
    if (u >= -0.04 && u <= 0.11 && Math.abs(v) <= 0.05) {
      return { kind: 'Fur', colour: [112, 70, 50], glyphs: '%#8' };
    }
    if (u >= -0.34 && u < -0.04) {
      const half = lerp(0.046, 0.016, (-0.04 - u) / 0.30);
      if (Math.abs(v) <= half) {
        const band = Math.floor((u + 0.34) * 22);
        return { kind: 'Fur', colour: band % 2 ? [150, 98, 72] : [70, 42, 32], glyphs: '%#8' };
      }
    }

    const light = 0.6 + 0.4 * opening;
    const fore = polarLobe(u, v, 0.05, opening, -0.78, 0.46, 0.64, 0.70, 0.30, false);
    if (fore) {
      const h = C.hash4(a.id, Math.round(u * 30), Math.round(v * 30), 2);
      if (fore.rn > 0.86) {
        if (h < 0.32) return { kind: 'Light', colour: [252, 230, 204], glyph: '*' };
        return { kind: 'Dark', colour: [84, 46, 32], glyphs: '#%@' };
      }
      if (fore.rn < 0.1) return { kind: 'Dark', colour: [120, 72, 50], glyphs: '#%@' };
      if (Math.abs(fore.rn - 0.5) < 0.045) {
        return { kind: 'Dark', colour: [150, 88, 60], glyphs: '#%@' };
      }
      return {
        kind: 'Shine',
        colour: [(200 + 48 * fore.rn) * light, (132 + 46 * fore.rn) * light, (96 + 40 * fore.rn) * light]
      };
    }

    const hind = polarLobe(u, v, -0.05, opening, -1.55, -0.30, 0.38, 0.50, 0.55, true);
    if (hind) {
      if (Math.abs(hind.t - 0.56) < 0.08 && Math.abs(hind.rn - 0.45) < 0.1) {
        return { kind: 'Dark', colour: [70, 40, 30], glyph: '@' };
      }
      if (hind.rn > 0.86) return { kind: 'Dark', colour: [84, 46, 32], glyphs: '#%@' };
      if (hind.rn < 0.1) return { kind: 'Dark', colour: [120, 72, 50], glyphs: '#%@' };
      return {
        kind: 'Shine',
        colour: [(180 + 42 * hind.rn) * light, (116 + 40 * hind.rn) * light, (84 + 34 * hind.rn) * light]
      };
    }
    return false;
  }

  function mothDecor(a) {
    const wobble = Math.sin(state.time * 3.4 + a.hash * TAU) * 0.012;
    for (const side of [-1, 1]) {
      const from = localToWorld(a, 0.17, 0.014 * side);
      const mid = localToWorld(a, 0.27, (0.08 + wobble) * side);
      const tip = localToWorld(a, 0.36, (0.13 + wobble) * side);
      drawLineWorld(from.x, from.y, mid.x, mid.y, 'rgb(214,170,130)', 0.5);
      drawLineWorld(mid.x, mid.y, tip.x, tip.y, 'rgb(214,170,130)', 0.5);
      if (a.span > 70) {
        for (let i = 1; i <= 3; i++) {
          const t = i / 4;
          const bx = lerp(mid.x, tip.x, t);
          const by = lerp(mid.y, tip.y, t);
          drawGlyphWorld(bx + 0.012 * a.span * side, by, "'", 'rgb(214,170,130)');
        }
      }
    }
  }

  function mothMotion(a, dt) {
    const tune = state.tuning;
    const speed = cruise(a);
    a.glideTimer -= dt;
    if (a.gliding) {
      if (a.glideTimer <= 0) {
        a.gliding = false;
        a.glideTimer = 0.4 + Math.random();
      }
    } else if (Math.random() < 0.35 * tune.glide * dt) {
      a.gliding = true;
      a.glideTimer = 0.5 + Math.random() * 0.9;
    }
    a.glideAmt += ((a.gliding ? 1 : 0) - a.glideAmt) * Math.min(1, dt * 6);

    const speedFraction = Math.min(1, hypot(a.vx, a.vy) / Math.max(1, speed));
    a.phase += TAU * 2.6 * tune.flapRate * (0.8 + 0.6 * speedFraction) * (1 - 0.9 * a.glideAmt) * dt;

    steer(a, aimFor(a), speed, tune.grip * 2.2, dt);

    if (tune.flutter) {
      a.fvx += (Math.random() * 2 - 1) * Math.sqrt(dt) * 520 * 1.3 * tune.flutter * 0.35;
      a.fvy += (Math.random() * 2 - 1) * Math.sqrt(dt) * 520 * 1.3 * tune.flutter * 0.35;
      a.fvx *= Math.max(0, 1 - dt * 3);
      a.fvy *= Math.max(0, 1 - dt * 3);
      a.vx += a.fvx * dt;
      a.vy += a.fvy * dt;
    }

    const down = Math.max(0, -Math.sin(a.phase));
    a.vx += Math.cos(a.heading) * down * 1.4 * speed * dt * 2.6;
    a.vy -= Math.sin(a.heading) * down * 1.4 * speed * dt * 2.6;

    faceVelocity(a, dt, tune.grip * 2);
    a.wingOpening = 0.1 + 0.9 * (
      Math.pow(0.5 + 0.5 * Math.cos(a.phase), 0.8) * (1 - a.glideAmt) + 0.96 * a.glideAmt
    );

    const rate = tune.trail * dt * (down > 0 ? 8 : 2.5);
    shedLocal(a, 0.05, 0.55 * a.wingOpening, rate * 0.45);
    shedLocal(a, 0.05, -0.55 * a.wingOpening, rate * 0.45);
  }

  /* ---------- Rabbit (brief §8) ---------- */

  function rabbitEar(u, v, bu, bv, angle, length, width) {
    const tx = bu - Math.sin(angle) * length;
    const ty = bv - Math.cos(angle) * length;
    const dx = tx - bu;
    const dy = ty - bv;
    const t = clamp(((u - bu) * dx + (v - bv) * dy) / (dx * dx + dy * dy), 0, 1);
    const px = bu + dx * t;
    const py = bv + dy * t;
    return { t, dist: hypot(u - px, v - py) };
  }

  function drawRabbit(a, u, v) {
    const earAngle = 0.35 + 0.35 * a.hopAmt + 0.25 * a.alarm;
    const near = rabbitEar(u, v, 0.13, -0.12, earAngle, 0.24, 0.034);
    if (near.dist <= 0.034 * (1 - near.t * 0.72)) {
      if (near.dist < 0.012 && near.t > 0.12) {
        return { kind: 'Light', colour: [244, 150, 156], glyphs: '.:' };
      }
      return { kind: 'Fur', colour: [248, 199, 181], glyphs: '%8' };
    }
    const far = rabbitEar(u, v, 0.105, -0.11, earAngle, 0.24, 0.034);
    if (far.dist <= 0.034 * (1 - far.t * 0.72)) {
      return { kind: 'Fur', colour: [203, 163, 148], glyphs: '%8' };
    }

    // Head, nose and eye.
    if (Math.pow((u - 0.17) / 0.09, 2) + Math.pow((v + 0.07) / 0.072, 2) <= 1) {
      if (u > 0.245 && Math.abs(v + 0.06) < 0.018) {
        return { kind: 'Light', colour: [244, 150, 156], glyph: '.' };
      }
      return { kind: 'Fur', colour: [248, 199, 181], glyphs: '%8' };
    }
    if (hypot(u - 0.2, v + 0.09) < 0.017) {
      return { kind: 'Light', colour: [248, 199, 181], glyph: '●' };
    }

    // Cotton tail.
    if (hypot(u + 0.28, v + 0.01) < 0.048) {
      return { kind: 'Light', colour: [255, 250, 246], glyphs: '*@' };
    }

    // Body, stretched a little on the hop, plus the haunch.
    const stretch = 1 + 0.06 * Math.sin(TAU * fract(a.hopPhase) - 0.4);
    if (Math.pow((u + 0.05) / (0.2 * stretch), 2) + Math.pow((v - 0.02) / 0.125, 2) <= 1 ||
      hypot(u + 0.15, v - 0.05) < 0.12) {
      const h = bandColour(a, u, v);
      if (v > 0.08) return { kind: 'Fur', colour: [206, 150, 132], glyphs: '%8' };
      if (h > 0.78) return { kind: 'Fur', colour: [236, 180, 160], glyphs: '%8' };
      return { kind: 'Fur', colour: [248, 199, 181], glyphs: '%8' };
    }

    // Hind foot, which reaches out during the hop.
    if (Math.pow((u + 0.12 - 0.05 * a.hopAmt) / 0.1, 2) +
      Math.pow((v - 0.18 + 0.03 * a.hopAmt) / 0.035, 2) <= 1) {
      return { kind: 'Fur', colour: [226, 180, 162], glyphs: '%8' };
    }
    return false;
  }

  function rabbitDecor(a) {
    if (a.hopAmt < 0.1) return;
    const from = localToWorld(a, 0.1, 0.13);
    const to = localToWorld(a, 0.26, 0.17 + 0.02 * a.hopAmt);
    drawLineWorld(from.x, from.y, to.x, to.y, 'rgb(226,180,162)', 0.5);
  }

  function rabbitScale(a) {
    return 1 + 0.08 * a.hopAmt;
  }

  function rabbitOffsetY(a) {
    return -0.16 * a.span * Math.sin(Math.PI * fract(a.hopPhase)) * a.hopAmt;
  }

  function rabbitBasis(a) {
    const tilt = a.tilt;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const side = a.side || 1;
    // u faces the direction of travel, v stays down (never upside down).
    return {
      ux: cos * side, uy: sin * side,
      vx: -sin, vy: cos
    };
  }

  function rabbitMotion(a, dt) {
    const tune = state.tuning;

    if (a.fleeTime > 0) {
      a.fleeTime -= dt;
      const fade = Math.max(0, a.fleeTime / a.fleeDur);
      steer(a, a.fleeDir, a.fleeSpeed * fade * fade, 9, dt);
      faceVelocity(a, dt, 10);
    } else {
      a.rabbitTimer -= dt;
      if (a.rabbitState === 'run') {
        steer(a, aimFor(a), cruise(a), tune.grip * 3, dt);
        if (a.rabbitTimer <= 0) {
          a.rabbitState = 'rest';
          a.rabbitTimer = (0.3 + Math.random() * 1.1) * tune.pause;
        }
      } else {
        a.vx *= Math.exp(-dt * 8);
        a.vy *= Math.exp(-dt * 8);
        if (a.rabbitTimer <= 0) {
          a.rabbitState = 'run';
          a.rabbitTimer = (0.5 + Math.random() * 1.1) * tune.burst;
        }
      }
      faceVelocity(a, dt, 3);
    }

    if (Math.abs(a.vx) > 2) a.side = Math.sign(a.vx);
    const speed = hypot(a.vx, a.vy);
    a.hopAmt += ((speed > 12 ? 1 : 0) - a.hopAmt) * Math.min(1, dt * 8);
    const previous = Math.floor(a.hopPhase);
    a.hopPhase += dt * Math.max(speed, 30 * a.hopAmt) * tune.hopSpeed / Math.max(4, 0.32 * a.span);
    if (Math.floor(a.hopPhase) !== previous && a.hopAmt > 0.2) {
      const foot = localToWorld(a, -0.08, 0.2);
      const cx = Math.floor(foot.x / state.cw);
      const cy = Math.floor((foot.y + 0.02 * a.span) / state.ch);
      if (cx >= 0 && cy >= 0 && cx < state.cols && cy < state.rows) {
        const idx = cy * state.cols + cx;
        state.trail[idx] = Math.min(1.6, state.trail[idx] + 0.5 * a.depth * tune.trail);
        if (tune.trail > 0) state.trailActive = true;
      }
    }
    a.alarm = Math.max(0, a.alarm - dt * 0.7);
    a.tilt = clamp(Math.atan2(a.vy, Math.max(1, Math.abs(a.vx))) * 0.35, -0.6, 0.6);
  }

  /* ---------- Sea turtle (brief §8) ---------- */

  function turtlePrepare(a) {
    const beat = state.tuning.flipperBeat;
    const front = 1.25 - 0.6 * Math.sin(a.phase) * beat;
    const rear = 2.5 + 0.28 * Math.sin(a.phase + 1.4) * beat;
    a._frontDx = Math.cos(front);
    a._frontDy = Math.sin(front);
    a._rearDx = Math.cos(rear);
    a._rearDy = Math.sin(rear);
  }

  function drawTurtle(a, u, v) {
    const nu = (u + 0.02) / 0.28;
    const nv = v / 0.22;
    const rn = hypot(nu, nv);

    if (rn <= 1) {
      if (rn > 0.83) return { kind: 'Dark', colour: [74, 132, 100], glyph: '=' };
      if (Math.abs(nv) > 0.30 && Math.abs(nv) < 0.38 && rn < 0.86) {
        return { kind: 'Dark', colour: [40, 84, 62], glyph: '=' };
      }
      const spacing = Math.abs(nv) < 0.3 ? 1 / 1.7 : 1 / 1.4;
      if (fract((nu + 1) / spacing) < 0.06) {
        return { kind: 'Dark', colour: [40, 84, 62], glyph: '|' };
      }
      const shade = 0.86 + 0.32 * (1 - rn);
      return { kind: 'Shine', colour: [109 * shade, 176 * shade, 138 * shade] };
    }

    // Head and neck. The broad box rejects most empty cells before the
    // ellipse checks run.
    if (u > 0.215 && u < 0.43 && Math.abs(v) < 0.075) {
      const ex = (u - 0.33) / 0.085;
      if (ex * ex + Math.pow(v / 0.07, 2) <= 1 ||
        (u > 0.23 && u < 0.33 && Math.abs(v) < 0.05)) {
        const skin = [142, 200, 164];
        if (hypot(u - 0.37, Math.abs(v) - 0.045) < 0.018) {
          return { kind: 'Light', colour: skin, glyph: '●' };
        }
        return { kind: 'Plain', colour: skin };
      }
    }

    // Flippers: tapered blades that beat with the swim cycle. The coarse
    // bands keep the four blade probes off the empty space between them.
    const av = Math.abs(v);
    if (av > 0.065 && av < 0.29) {
      if (u > -0.16 && u < 0.40) {
        for (const side of [-1, 1]) {
          if (v * side < 0) continue;
          if (bladeFast(u, v, 0.12, 0.17 * side,
            a._frontDx, a._frontDy * side, 0.24, 0.035, 0.72) >= 0) {
            return { kind: 'Plain', colour: [142, 200, 164] };
          }
        }
      }
      if (u > -0.37 && u < -0.04) {
        for (const side of [-1, 1]) {
          if (v * side < 0) continue;
          if (bladeFast(u, v, -0.2, 0.13 * side,
            a._rearDx, a._rearDy * side, 0.11, 0.03, 0.7) >= 0) {
            return { kind: 'Plain', colour: [134, 192, 156] };
          }
        }
      }
    }

    if (u < -0.29 && u > -0.37 && Math.abs(v) < 0.035 &&
      Math.abs(v) < lerp(0.035, 0.008, (-0.29 - u) / 0.08)) {
      return { kind: 'Plain', colour: [134, 192, 156] };
    }
    return false;
  }

  function turtleMotion(a, dt) {
    const tune = state.tuning;
    const speed = cruise(a) * (0.85 + 0.25 * Math.sin(0.5 * state.time + a.hash * 10));

    const aim = aimFor(a) + tune.meander * 0.6 * Math.sin(0.35 * state.time + 1.7 * a.hash * 10);
    steer(a, aim, speed, tune.grip * 2.4, dt);
    faceVelocity(a, dt, 1.5);
    a.phase += (1.4 + speed / 40) * tune.flipperBeat * dt;

    const back = localToWorld(a, -0.3, 0);
    shedWorld(back.x, back.y, tune.trail * dt * 1.8);
  }

  /* ---------- Squid (brief §8) ---------- */

  function drawSquid(a, u, v) {
    const squeeze = a.squeeze;
    const s = (u + 0.02) / 0.54;

    if (s >= 0 && s <= 1) {
      const mantle = 0.1 * (1 - 0.16 * squeeze) * Math.sqrt(Math.max(0, 1 - Math.pow(s, 2.4)));
      const finStart = 0.62;
      const fin = s > finStart ? 0.11 * Math.sin(Math.PI * (s - finStart) / (1 - finStart)) : 0;
      const av = Math.abs(v);
      if (av <= mantle + fin) {
        if (av > mantle) return { kind: 'Soft', colour: [232, 106, 160] };
        if (av > mantle - 0.012) return { kind: 'Bright', colour: [255, 200, 226], glyphs: ':;' };
        if (av < 0.012 && s < 0.9) return { kind: 'Bright', colour: [255, 190, 220], glyph: '|' };
        if (C.hash4(a.id, Math.round(u * 24), Math.round(v * 24), Math.floor(state.time * 2)) < 0.07) {
          return { kind: 'Dark', colour: [150, 40, 96], glyphs: '%#' };
        }
        const bright = 1 + 0.3 * (1 - av / Math.max(0.001, mantle));
        return { kind: 'Shine', colour: [232 * bright, 106 * bright, 160 * bright] };
      }
      const halo = mantle + fin + 0.025;
      if (a.glow > 0.12 && av <= halo) {
        return { kind: 'Soft', colour: [255, 170, 210] };
      }
    }

    if (Math.pow((u + 0.06) / 0.07, 2) + Math.pow(v / 0.055, 2) <= 1) {
      if (hypot(u + 0.055, Math.abs(v) - 0.06) < 0.018) {
        return { kind: 'Light', colour: [232, 106, 160], glyph: '●' };
      }
      return { kind: 'Plain', colour: [232, 120, 170] };
    }
    return false;
  }

  function squidDecor(a) {
    const tune = state.tuning;
    const headU = -0.06;
    const armLen = 0.42 * tune.armLength;
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const idx = i % 4;
      let prevX = 0;
      let prevY = 0;
      for (let seg = 0; seg <= 12; seg++) {
        const t = seg / 12;
        const spread = 0.06 * (1 - 0.55 * a.squeeze) * t;
        const wave = 0.035 * Math.sin(a.phase - 3.5 * t + 1.3 * i);
        const u = headU - armLen * t * (0.85 + 0.3 * ((i * 0.37) % 1));
        const v = side * (0.02 + idx * 0.012 + spread + wave);
        const p = localToWorld(a, u, v);
        if (seg > 0) {
          const fade = 1 - 0.55 * t;
          const r = Math.round(232 * fade + BG[0] * (1 - fade));
          const g = Math.round(104 * fade + BG[1] * (1 - fade));
          const b = Math.round(168 * fade + BG[2] * (1 - fade));
          drawLineWorld(prevX, prevY, p.x, p.y, `rgb(${r},${g},${b})`, 0.55);
        }
        prevX = p.x;
        prevY = p.y;
      }
    }

    // Two long tentacles ending in clubs.
    for (const side of [-1, 1]) {
      const len = 0.78 * tune.armLength;
      for (let step = 0; step <= 22; step++) {
        const t = step / 22;
        const wave = 0.05 * Math.sin(a.phase - 3.0 * t + side * 0.9);
        const p = localToWorld(a, headU - len * t, side * (0.04 + 0.12 * t) + wave);
        if (step === 22) {
          drawGlyphWorld(p.x - state.cw, p.y, 'o', 'rgb(255,160,204)');
          drawGlyphWorld(p.x, p.y, '@', 'rgb(255,160,204)');
          drawGlyphWorld(p.x + state.cw, p.y, 'o', 'rgb(255,160,204)');
        } else if (step % 2 === 0) {
          drawGlyphWorld(p.x, p.y, step % 4 === 0 ? ':' : '|', 'rgb(232,140,184)');
        }
      }
    }
  }

  function squidMotion(a, dt) {
    const tune = state.tuning;
    a.phase += TAU * 0.6 * tune.pulseRate * (0.9 + 0.2 * a.roll) * dt;
    const c = fract(a.phase / TAU);
    a.squeeze = c < 0.22 ? smoothstep(c / 0.22) : 1 - smoothstep((c - 0.22) / 0.78);
    a.glow = c < 0.16 ? smoothstep(c / 0.16) : Math.exp(-4.5 * (c - 0.16));

    const previous = a.heading;
    a.heading = turnToward(a.heading, aimFor(a), 0.6 * tune.grip, dt);
    a.turnRate = lerp(a.turnRate, (a.heading - previous) / Math.max(dt, 0.001), Math.min(1, dt * 5));

    if (c < 0.22) {
      const kick = 6.2 * cruise(a) * tune.pulsePower;
      a.vx += Math.cos(a.heading) * kick * dt;
      a.vy -= Math.sin(a.heading) * kick * dt;
    }
    a.vx -= a.vx * 1.4 * dt;
    a.vy -= a.vy * 1.4 * dt;

    const speed = hypot(a.vx, a.vy);
    const wantX = Math.cos(a.heading) * speed;
    const wantY = -Math.sin(a.heading) * speed;
    a.vx += (wantX - a.vx) * Math.min(1, dt * 2.4);
    a.vy += (wantY - a.vy) * Math.min(1, dt * 2.4);

    shedLocal(a, -0.06 - 0.78 * tune.armLength, 0, tune.trail * dt * 0.25);
  }

  function initSnow() {
    state.snow = [];
    if (state.speciesKey !== 'squid') return;
    const count = Math.round((window.innerWidth * window.innerHeight) / 6000);
    for (let i = 0; i < count; i++) {
      state.snow.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        vy: 3 + Math.random() * 9,
        phase: Math.random() * TAU,
        star: Math.random() < 0.08
      });
    }
  }

  function stepSnow(dt) {
    for (const p of state.snow) {
      p.phase += dt;
      p.y += p.vy * dt;
      p.x += Math.sin(p.phase * 0.8 + p.y * 0.01) * 4 * dt;
      if (p.y > window.innerHeight + 4) {
        p.y = -4;
        p.x = Math.random() * window.innerWidth;
      }
    }
  }

  function drawSnow() {
    if (!state.snow.length) return;
    const base = state.tuning.hue
      ? C.hueRotate([255, 176, 214], state.tuning.hue)
      : [255, 176, 214];
    for (const p of state.snow) {
      const twinkle = 0.55 + 0.45 * Math.sin(state.time * 2 + p.phase);
      const t = 0.55 + 0.3 * twinkle;
      const r = Math.round(base[0] + (BG[0] - base[0]) * t);
      const g = Math.round(base[1] + (BG[1] - base[1]) * t);
      const b = Math.round(base[2] + (BG[2] - base[2]) * t);
      drawGlyphWorld(p.x, p.y, p.star ? '*' : '.', rgbScalars(r, g, b));
    }
  }

  /* ---------- Owl (brief §8) ---------- */

  function drawOwl(a, u, v) {
    const av = Math.abs(v);

    // Face disc, rim, beak and ear tufts.
    const face = hypot(u - 0.13, v);
    if (face <= 0.1) {
      if (face > 0.082) return { kind: 'Dark', colour: [128, 100, 70], glyphs: '#%@' };
      if (u > 0.19 && Math.abs(v) < 0.022) {
        return { kind: 'Dark', colour: [90, 66, 42], glyph: 'v' };
      }
      return { kind: 'Plain', colour: [244, 232, 206] };
    }
    if (Math.hypot(u - 0.135, av - 0.045) < 0.021) {
      return { kind: 'Light', colour: [250, 186, 58], glyph: '●' };
    }
    for (const side of [-1, 1]) {
      const t = (u - 0.19) / 0.07;
      if (t >= 0 && t <= 1 && Math.abs(v - side * (0.055 + 0.025 * t)) < 0.011) {
        return { kind: 'Fur', colour: [217, 195, 160], glyph: '^' };
      }
    }

    // Body with its chevrons, and the barred tail.
    if (Math.pow((u + 0.06) / 0.16, 2) + Math.pow(v / 0.085, 2) <= 1) {
      if (fract((u + 0.16) / 0.05) < 0.13 && av < 0.07) {
        return { kind: 'Dark', colour: [150, 118, 82], glyph: 'v' };
      }
      return { kind: 'Fur', colour: [217, 195, 160], glyphs: '%8' };
    }
    if (u < -0.18 && u > -0.34 && Math.abs(v) < lerp(0.055, 0.085, (-0.18 - u) / 0.16)) {
      if (fract((-u) / 0.035) < 0.24) {
        return { kind: 'Dark', colour: [150, 118, 82], glyph: '=' };
      }
      return { kind: 'Fur', colour: [217, 195, 160], glyphs: '%8' };
    }

    // Wings, from the body edge out to the tips.
    const open = Math.max(0.3, a.wingOpening);
    const start = 0.06;
    const span = 0.5 * open;
    if (av >= start && av <= start + span) {
      const s = (av - start) / Math.max(0.001, span);
      let lead = 0.12 - 0.04 * s - 0.06 * s * s;
      let trail = -0.18 + 0.08 * s;
      if (s > 0.8) {
        const round = Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.8) / 0.2, 2)));
        const mid = (lead + trail) / 2;
        const half = (lead - trail) / 2 * round;
        if (Math.abs(u - mid) > half) return false;
        if (fract(s * 5) < 0.12) return false;
      }
      if (u >= trail && u <= lead) {
        if (s < 0.35 && u > trail * 0.55) {
          return { kind: 'Light', colour: [238, 220, 184] };
        }
        if (s > 0.35 && fract(s * 6) < 0.12) {
          return { kind: 'Dark', colour: [150, 118, 82], glyphs: '=#' };
        }
        const shade = 0.9 + 0.25 * ((u - trail) / Math.max(0.001, lead - trail));
        return { kind: 'Plain', colour: [217 * shade, 195 * shade, 160 * shade] };
      }
    }
    return false;
  }

  function owlMotion(a, dt) {
    const tune = state.tuning;
    a.owlTimer -= dt;

    if (a.owlTimer <= 0) {
      if (a.owlState === 'hover') {
        a.owlState = 'swoop';
        a.owlTimer = 0.15 + Math.random() * 0.3;
      } else if (a.owlState === 'swoop') {
        if (Math.random() < tune.cruising) {
          a.owlState = 'cruise';
          a.owlTimer = 1.2 + Math.random() * 3.3;
        } else {
          a.owlState = 'hover';
          a.owlTimer = Math.min(3, Math.max(0.15, -Math.log(1 - Math.random()) * 0.7)) * tune.hover;
        }
      } else {
        a.owlState = Math.random() < 0.35 ? 'swoop' : 'hover';
        a.owlTimer = a.owlState === 'swoop'
          ? 0.15 + Math.random() * 0.3
          : Math.min(3, Math.max(0.15, -Math.log(1 - Math.random()) * 0.7)) * tune.hover;
      }
    }

    let speed = cruise(a);
    let gain = tune.grip * 2;
    let turn = 6;
    if (a.owlState === 'hover') {
      speed *= 0.25;
      gain = tune.grip * 2.4;
      a.vx += Math.sin(state.time * 1.7 + a.hash * TAU) * 40 * dt;
      a.vy += Math.cos(state.time * 1.3 + a.hash * TAU) * 40 * dt;
      turn = 6;
    } else if (a.owlState === 'swoop') {
      speed *= 4 * tune.swoopSpeed;
      gain = 10;
      turn = 14;
      shedLocal(a, -0.1, 0, tune.trail * dt * 4);
    } else {
      speed *= 1;
      turn = 5;
    }
    steer(a, aimFor(a), speed, gain, dt);
    faceVelocity(a, dt, turn);

    a.tuck += ((a.owlState === 'swoop' ? 1 : 0) - a.tuck) * Math.min(1, dt * 5);
    const hz = a.owlState === 'hover' ? 3.4 : 2.2;
    a.phase += TAU * hz * tune.wingbeat * (1 - 0.85 * a.tuck) * dt;
    a.wingOpening = Math.max(0.3,
      (0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.cos(a.phase), 0.8)) * (1 - 0.5 * a.tuck));
  }

  /* ---------- Flying fish (brief §8) ---------- */

  function drawFlyingFish(a, u, v) {
    const tune = state.tuning;
    const leap = a.leap;
    const s = leap ? leap.s : 0;
    const spread = s < 0.16 ? s / 0.16 : s > 0.72 ? 1 - (s - 0.72) / 0.28 : 1;
    const opening = 0.42 + 0.58 * clamp(spread, 0, 1);

    // Body.
    if (u >= -0.3 && u <= 0.32) {
      const half = 0.082 * Math.pow(Math.sin(Math.PI * (u + 0.3) / 0.62), 0.7);
      if (Math.abs(v) <= half) {
        if (hypot(u - 0.24, Math.abs(v) - 0.032) < 0.016) {
          return { kind: 'Light', colour: [224, 250, 246], glyph: '●' };
        }
        if (v < 0) return { kind: 'Dark', colour: [62, 150, 150], glyphs: '=:' };
        if (v > 0.015) return { kind: 'Light', colour: [224, 250, 246], glyphs: 'o.' };
        return { kind: 'Shine', colour: [133, 227, 221] };
      }
    }

    // Forked tail, lower lobe a little longer.
    if (u < -0.28 && u > -0.46) {
      const t = (-0.28 - u) / 0.18;
      const w = 0.12 * t;
      if (Math.abs(v) < w * (v > 0 ? 1.15 : 1)) {
        return { kind: 'Shine', colour: [112, 210, 208] };
      }
    }

    // Pectoral wings.
    const wing = polarLobe(u, v, 0.12, opening, -1.2, -0.12, 0.46, 0.36, 0.42, true);
    if (wing) {
      if (fract(wing.t * 8) < 0.08) {
        return { kind: 'Line', colour: [92, 190, 186] };
      }
      return { kind: 'Soft', colour: [160, 238, 232] };
    }
    const pelvic = polarLobe(u, v, -0.1, opening, -1.4, -0.3, 0.2, 0.5, 0.5, true);
    if (pelvic) return { kind: 'Soft', colour: [150, 226, 220] };
    return false;
  }

  function startLeap(a, aim, power) {
    const tune = state.tuning;
    const distance = a.span * (2.4 + Math.random() * 1.2) * tune.leapLength * tune.speed * (power || 1);
    const clamped = aim === undefined
      ? aimFor(a) + (Math.random() * 2 - 1) * 0.35 * tune.spread
      : aim;
    a.leap = {
      sx: a.x,
      sy: a.y,
      tx: a.x + Math.cos(clamped) * distance,
      ty: a.y - Math.sin(clamped) * distance,
      t: 0,
      dur: (0.42 + Math.random() * 0.13) * Math.sqrt(Math.max(0.1, tune.leapLength)) / Math.sqrt(power || 1),
      s: 0
    };
    a.heading = clamped;
  }

  function fishMotion(a, dt) {
    const tune = state.tuning;
    if (a.leap) {
      a.leap.t += dt;
      const s = Math.min(1, a.leap.t / a.leap.dur);
      a.leap.s = s;
      a.x = lerp(a.leap.sx, a.leap.tx, s);
      a.y = lerp(a.leap.sy, a.leap.ty, s);
      a.vx = (a.leap.tx - a.leap.sx) / a.leap.dur;
      a.vy = (a.leap.ty - a.leap.sy) / a.leap.dur;
      if (s >= 1) {
        stampWorld(a.x, a.y, 2, 0.7 * a.depth * tune.trail);
        a.leap = null;
        a.leapWait = (0.5 + Math.random() * 1.7) / Math.max(0.1, tune.howOften * tune.speed);
        a.bias = Math.random() * 2 - 1;
      }
    } else {
      a.leapWait -= dt;
      a.vx *= Math.exp(-dt * 4);
      a.vy *= Math.exp(-dt * 4);
      a.heading = turnToward(a.heading, aimFor(a), 3, dt);
      if (a.leapWait <= 0) startLeap(a, aimFor(a) + a.bias * 0.35, 1);
    }
    const s = a.leap ? a.leap.s : 0;
    const surface = a.leap ? Math.min(1, s / 0.1, (1 - s) / 0.1) : 0;
    a.extraFog = 0.22 * (1 - clamp(surface, 0, 1));
    a.leapScale = a.leap ? 1 + 0.35 * 4 * s * (1 - s) * tune.leapHeight : 1;
  }

  /* ---------- Eagle (brief §8) ---------- */

  function drawEagle(a, u, v) {
    const av = Math.abs(v);
    const tune = state.tuning;

    // Body, head, beak, tail.
    if (Math.pow((u + 0.02) / 0.17, 2) + Math.pow(v / 0.062, 2) <= 1) {
      if (fract((u + 0.17) / 0.05) < 0.12) {
        return { kind: 'Dark', colour: [196, 200, 214], glyph: 'v' };
      }
      return { kind: 'Plain', colour: [236, 238, 246] };
    }
    if (Math.pow((u - 0.215) / 0.075, 2) + Math.pow(v / 0.048, 2) <= 1) {
      if (u > 0.27 && Math.abs(v) < 0.024) {
        return { kind: 'Dark', colour: [240, 190, 70], glyph: '@' };
      }
      const eyeRadius = Math.max(0.026, state.cw / Math.max(1, a.span));
      if (hypot(u - 0.225, av - eyeRadius) < 0.016) {
        return { kind: 'Light', colour: [250, 200, 90], glyph: '●' };
      }
      return { kind: 'Light', colour: [252, 252, 255], glyphs: 'o.' };
    }
    if (u < -0.14 && u > -0.38) {
      const t = (-0.14 - u) / 0.24;
      const half = 0.12 * t;
      if (Math.abs(v) < half) {
        if (t > 0.82 && fract(v * 12) < 0.16) return false;
        return { kind: 'Light', colour: [244, 246, 252], glyphs: 'o.' };
      }
    }

    // Wings: arm from the body out to the wrist, then the hand tip.
    const arm = clamp(a.arm || 1, 0.12, 1.1);
    const hand = clamp(a.hand || 1, 0.12, 1.1);
    const wrist = 0.25;
    const span = 0.05 + 0.49 * arm;
    if (av >= 0.05 && av <= span) {
      const s = (av - 0.05) / Math.max(0.001, span - 0.05);
      let lead = 0.13 + 0.02 * s - 0.07 * s * s;
      let trail = -0.115 + 0.025 * s;
      if (av > wrist) {
        lead *= hand;
        trail *= hand;
      }
      if (s < 0.74) {
        trail += 0.012 * (0.5 + 0.5 * Math.cos(s * 8 * TAU));
      } else {
        const round = Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.7) / 0.3, 2)));
        const mid = (lead + trail) / 2;
        const half = (lead - trail) / 2 * round;
        if (Math.abs(u - mid) > half) return false;
        if (fract(s * 6) < 0.11) return false;
      }
      if (u >= trail && u <= lead) {
        const light = 0.82 + 0.18 * arm;
        if (s > 0.72) return { kind: 'Dark', colour: [112 * light, 120 * light, 144 * light], glyphs: '=#' };
        if (u < trail + 0.03) return { kind: 'Dark', colour: [150 * light, 158 * light, 180 * light], glyphs: '=#' };
        if (u > lead - 0.05) return { kind: 'Light', colour: [236 * light, 238 * light, 246 * light] };
        return { kind: 'Plain', colour: [206 * light, 210 * light, 224 * light] };
      }
    }
    return false;
  }

  function eagleMotion(a, dt) {
    const tune = state.tuning;
    a.glideTimer -= dt;
    if (a.gliding) {
      if (a.glideTimer <= 0) a.gliding = false;
    } else if (Math.random() < 0.25 * tune.glide * dt) {
      a.gliding = true;
      a.glideTimer = 1 + Math.random() * 1.5;
    }
    a.glideAmt += ((a.gliding ? 1 : 0) - a.glideAmt) * Math.min(1, dt * 3);

    a.phase += TAU * 1.25 * tune.wingbeat * a.pace * (1 - 0.92 * a.glideAmt) * dt;
    steer(a, aimFor(a), cruise(a), tune.grip * 2.4, dt);
    faceVelocity(a, dt, 2);

    const flap = Math.pow(0.5 + 0.5 * Math.cos(a.phase), 0.8);
    if (!tune.foldingFlap) {
      const pose = Math.max(0.12, 0.25 + 0.75 * (flap * (1 - a.glideAmt) + a.glideAmt));
      a.arm = pose;
      a.hand = pose;
    } else {
      const c = fract(a.phase / TAU);
      if (c < 0.6) {
        const down = smoothstep(c / 0.6);
        a.arm = lerp(1, 0.82, down);
        a.hand = lerp(1, 0.92, down);
      } else {
        const up = smoothstep((c - 0.6) / 0.4);
        a.arm = lerp(0.82, 0.62, up);
        a.hand = lerp(0.92, 0.2, up);
      }
      a.arm = lerp(a.arm, 1, a.glideAmt);
      a.hand = lerp(a.hand, 1, a.glideAmt);
    }
  }

  function eagleDecor(a) {
    // Two gold talon lines under the tail.
    for (const side of [-1, 1]) {
      const from = localToWorld(a, -0.14, 0.035 * side);
      const to = localToWorld(a, -0.2, 0.05 * side);
      drawLineWorld(from.x, from.y, to.x, to.y, 'rgb(220,170,70)', 0.5);
    }
  }

  /* ---------- species registry ---------- */

  const FX = {
    moth: {
      extent: 0.78, motion: mothMotion, probe: drawMoth, decorate: mothDecor
    },
    rabbit: {
      extent: 0.56, motion: rabbitMotion, probe: drawRabbit, decorate: rabbitDecor,
      basis: rabbitBasis, scale: rabbitScale, offsetY: rabbitOffsetY
    },
    turtle: {
      extent: 0.58, motion: turtleMotion, probe: drawTurtle, prepare: turtlePrepare
    },
    squid: {
      extent: 1.0, motion: squidMotion, probe: drawSquid, decorate: squidDecor
    },
    owl: {
      extent: 0.66, motion: owlMotion, probe: drawOwl
    },
    flyingfish: {
      extent: 0.62, motion: fishMotion, probe: drawFlyingFish,
      scale: (a) => a.leapScale
    },
    eagle: {
      extent: 0.68, motion: eagleMotion, probe: drawEagle, decorate: eagleDecor
    }
  };

  /* ---------- flock movement ---------- */

  function aimFor(a) {
    return state.groupAim + a.bias * state.tuning.spread;
  }

  function cruise(a) {
    return state.species.speed * (0.55 + 0.45 * a.depth) * state.tuning.speed;
  }

  function steer(a, aim, speed, gain, dt) {
    const wantX = Math.cos(aim) * speed;
    const wantY = -Math.sin(aim) * speed;
    const g = Math.min(18, Math.max(0.1, gain));
    a.vx += (wantX - a.vx) * g * dt;
    a.vy += (wantY - a.vy) * g * dt;
  }

  function faceVelocity(a, dt, rate) {
    const speed = hypot(a.vx, a.vy);
    if (speed < 1) return;
    a.heading = turnToward(a.heading, Math.atan2(-a.vy, a.vx), rate, dt);
  }

  function capSpeed(a) {
    const cap = Math.max(320, cruise(a) * 6);
    const speed = hypot(a.vx, a.vy);
    if (speed > cap) {
      a.vx = (a.vx / speed) * cap;
      a.vy = (a.vy / speed) * cap;
    }
  }

  function separation(a, dt) {
    const reach = 0.55;
    for (const b of state.animals) {
      if (b === a) continue;
      if (Math.abs(a.depth - b.depth) > 0.18) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = hypot(dx, dy);
      const min = (a.span + b.span) * reach;
      if (dist < 0.001 || dist > min) continue;
      const push = (1 - dist / min) * state.tuning.separation * 0.8;
      a.vx += (dx / dist) * push * dt;
      a.vy += (dy / dist) * push * dt;
    }
  }

  function respawn(a) {
    const aim = state.groupAim;
    const dx = Math.cos(aim);
    const dy = -Math.sin(aim);
    const m = a.span;
    if (Math.abs(dx) >= Math.abs(dy)) {
      a.x = dx > 0 ? -m : window.innerWidth + m;
      a.y = Math.random() * window.innerHeight;
    } else {
      a.x = Math.random() * window.innerWidth;
      a.y = dy > 0 ? -m : window.innerHeight + m;
    }
  }

  function wrap(a) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const m = a.span;
    const aim = state.groupAim;
    const dx = Math.cos(aim);
    const dy = -Math.sin(aim);
    let off = false;
    if (dx > 0.05 && a.x > w + m) off = true;
    if (dx < -0.05 && a.x < -m) off = true;
    if (dy > 0.05 && a.y > h + m) off = true;
    if (dy < -0.05 && a.y < -m) off = true;
    if (a.x < -m * 3 || a.x > w + m * 3 || a.y < -m * 3 || a.y > h + m * 3) off = true;
    if (off) respawn(a);
  }

  function step(dt) {
    state.time += dt;
    state.groupAim = state.course +
      state.tuning.sway * (Math.sin(0.13 * state.time) + 0.5 * Math.sin(0.31 * state.time + 1.7));

    for (const a of state.animals) {
      state.fx.motion(a, dt);
      separation(a, dt);
      capSpeed(a);
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      wrap(a);
    }

    if (state.speciesKey === 'squid') stepSnow(dt);
    stepTrails(dt);

    state.popTimer -= dt;
    if (state.popTimer <= 0) {
      state.popTimer = 0.5;
      adjustPopulation();
    }
  }

  /* ---------- rendering ---------- */

  function ensureTrailPalette(base) {
    const key = `${base[0]},${base[1]},${base[2]}`;
    if (state.trailPalette && state.trailPaletteKey === key) return state.trailPalette;
    const palette = new Array(24);
    for (let s = 1; s <= 6; s++) {
      for (let q = 0; q < 4; q++) {
        const twinkle = 0.75 + 0.25 * (q / 3);
        const alpha = 0.85 * (s / 6) * twinkle;
        palette[(s - 1) * 4 + q] = `rgba(${base[0]},${base[1]},${base[2]},${alpha.toFixed(3)})`;
      }
    }
    state.trailPalette = palette;
    state.trailPaletteKey = key;
    return palette;
  }

  function drawTrails() {
    if (!state.trail || !state.trailActive) return;
    const base = state.tuning.hue
      ? C.hueRotate(state.species.trailColor, state.tuning.hue)
      : state.species.trailColor;
    const palette = ensureTrailPalette(base);
    const dot = Math.max(2, Math.round(0.19 * state.cw)) * state.dpr;
    const dotBig = dot * 1.45;
    const halfDot = dot * 0.5;
    const halfDotBig = dotBig * 0.5;
    const cellW = state.cellW;
    const cellH = state.cellH;
    const cols = state.cols;
    const rows = state.rows;
    const trail = state.trail;
    const ctx = state.ctx;
    const t5 = 5 * state.time;
    for (let cy = 0; cy < rows; cy++) {
      const rowOffset = cy * cols;
      const py = cy * cellH + cellH * 0.6;
      for (let cx = 0; cx < cols; cx++) {
        const e = trail[rowOffset + cx];
        if (e < 0.06) continue;
        const step = clamp(Math.ceil(e * 6), 1, 6);
        const tw = 0.5 + 0.5 * Math.sin(t5 + C.hash2(cx, cy) * 40);
        const q = Math.min(3, (tw * 4) | 0);
        setFillStyle(ctx, palette[(step - 1) * 4 + q]);
        const big = e > 0.6;
        const size = big ? dotBig : dot;
        const half = big ? halfDotBig : halfDot;
        ctx.fillRect(cx * cellW + cellW * 0.5 - half, py - half, size, size);
      }
    }
  }

  function drawAnimal(a, sparkleBucket) {
    const fx = state.fx;
    const scale = fx.scale ? fx.scale(a) : 1;
    const span = a.span * scale;
    const ext = fx.extent;
    const half = ext * span;
    const b = fx.basis ? fx.basis(a) : basis(a);
    const offsetY = fx.offsetY ? fx.offsetY(a) : 0;
    const ox = a.x;
    const oy = a.y + offsetY;
    const minX = Math.max(0, Math.floor((ox - half) / state.cw));
    const maxX = Math.min(state.cols - 1, Math.ceil((ox + half) / state.cw));
    const minY = Math.max(0, Math.floor((oy - half) / state.ch));
    const maxY = Math.min(state.rows - 1, Math.ceil((oy + half) / state.ch));
    const fogBase = clamp((1 - a.depth) * state.tuning.fog + (a.extraFog || 0), 0, 1);

    if (fx.prepare) fx.prepare(a);
    if (fx.decorate) fx.decorate(a);

    const cw = state.cw;
    const ch = state.ch;
    const halfCw = cw * 0.5;
    const halfCh = ch * 0.5;
    const sparkle = state.tuning.sparkle;
    const shimmer = state.tuning.shimmer;
    const time22 = 2.2 * state.time + a.tilt + 2 * a.heading;
    const fallbackTrail = state.species.trailColor;

    for (let cy = minY; cy <= maxY; cy++) {
      const baseDy = cy * ch + halfCh - oy;
      for (let cx = minX; cx <= maxX; cx++) {
        const dx = cx * cw + halfCw - ox;
        const u = (dx * b.ux + baseDy * b.uy) / span;
        const v = (dx * b.vx + baseDy * b.vy) / span;

        const centre = fx.probe(a, u, v);
        let hits = 0;
        let edgeResult = centre || null;
        // Sub-cell probes only refine the silhouette of partial (edge) cells.
        // When the centre is solid, coverage is already >= 1 and the edge
        // branch below can never run, so probing the corners is pure waste.
        if (!centre) {
          for (let sIdx = 0; sIdx < 4; sIdx++) {
            const subPt = SUB_OFFSETS[sIdx];
            const su = (cx + subPt[0]) * cw - ox;
            const sv = (cy + subPt[1]) * ch - oy;
            const hit = fx.probe(a,
              (su * b.ux + sv * b.uy) / span,
              (su * b.vx + sv * b.vy) / span);
            if (hit) {
              hits++;
              if (!edgeResult) edgeResult = hit;
            }
          }
        }
        if (!centre && hits === 0) continue;

        const h = C.hash4(a.id, Math.round(u * 20), Math.round(v * 20), 0);
        const coverage = (centre ? 1 : 0) + hits / 5;

        if (!centre || coverage < 0.6) {
          const fog = Math.min(1, fogBase + 0.55 - 0.45 * coverage);
          const ec = edgeResult ? edgeResult.colour : fallbackTrail;
          cellColourInto(_rgbScratch, ec[0], ec[1], ec[2], fog);
          const glyphs = coverage >= 0.5 ? ':;' : ".,'`";
          drawCell(cx, cy, glyphs[Math.floor(h * glyphs.length)], null, rgb(_rgbScratch));
          continue;
        }

        let r0 = centre.colour[0];
        let g0 = centre.colour[1];
        let b0 = centre.colour[2];
        if (centre.kind === 'Shine') {
          const f = 1 - 0.4 * shimmer + shimmer * Math.sin(time22 + 9 * u + 6 * v);
          r0 *= f;
          g0 *= f;
          b0 *= f;
        }
        let fog = fogBase;
        if (centre.kind === 'Soft') fog = Math.min(1, 0.62 + 0.38 * fog);
        cellColourInto(_rgbScratch, r0, g0, b0, fog);
        const fr = _rgbScratch[0];
        const fg = _rgbScratch[1];
        const fb = _rgbScratch[2];

        let glyphColour;
        let fillColour = rgb(_rgbScratch);
        if (centre.kind === 'Dark') {
          glyphColour = rgbScalars(fr * 1.7 + 34, fg * 1.7 + 30, fb * 1.7 + 30);
        } else if (centre.kind === 'Fur') {
          glyphColour = rgbScalars(fr * 1.6 + 44, fg * 1.6 + 40, fb * 1.6 + 36);
        } else if (centre.kind === 'Light') {
          glyphColour = rgbScalars(fr * 0.4, fg * 0.4, fb * 0.4);
        } else if (centre.kind === 'Bright') {
          fillColour = rgbScalars(fr * 0.58, fg * 0.58, fb * 0.58);
          glyphColour = rgbScalars(fr * 1.05 + 50, fg * 1.05 + 50, fb * 1.05 + 50);
        } else if (centre.kind === 'Soft') {
          glyphColour = fillColour;
        } else if (centre.kind === 'Line') {
          fillColour = null;
          glyphColour = rgb(_rgbScratch);
        } else {
          glyphColour = rgbScalars(fr * 0.42, fg * 0.42, fb * 0.42);
        }

        const sparkleRate = centre.kind === 'Shine' ? 1
          : (centre.kind === 'Plain' || centre.kind === 'Soft' || centre.kind === 'Bright' ? 0.33 : 0);
        if (sparkleRate > 0 && sparkle > 0 &&
          C.hash4(cx, cy, 0, sparkleBucket) < sparkle * sparkleRate) {
          const roll = C.hash4(cx, cy, 1, sparkleBucket);
          glyphColour = roll < 0.34 ? '#eaf6ff' : roll < 0.67 ? '#dff4ff' : '#d8f6ff';
        }

        let glyph;
        if (centre.glyph) glyph = centre.glyph;
        else if (centre.glyphs) glyph = centre.glyphs[Math.floor(h * centre.glyphs.length)];
        else glyph = C.glyphFor(centre.kind, (0.2126 * fr + 0.7152 * fg + 0.0722 * fb) / 255, h);
        drawCell(cx, cy, glyph, fillColour, glyphColour);
      }
    }
  }

  function drawFrame(live = false) {
    const ctx = state.ctx;
    const started = performance.now();
    state.drawnCells = 0;
    syncHueCache();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(state.bgCanvas, 0, 0);
    ctx.font = `600 ${Math.round(state.ch * 0.74 * state.dpr)}px ${state.fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    state.currentFillStyle = '';
    const afterBg = performance.now();
    // Only frames the loop actually paced feed the density controller.
    // Direct draws (startup, settings previews, tests) leave it alone.
    drawTrails();
    drawSnow();
    const afterTrails = performance.now();
    const sparkleBucket = Math.floor(state.time * 2.4);
    if (state.drawOrder.length !== state.animals.length) syncDrawOrder();
    const ordered = state.drawOrder;
    const batchFills = new Map();
    const batchGlyphs = new Map();
    for (let i = 0; i < ordered.length; i++) {
      activeFillBatch = batchFills;
      activeGlyphBatch = batchGlyphs;
      drawAnimal(ordered[i], sparkleBucket);
      activeFillBatch = null;
      activeGlyphBatch = null;
      flushBatch(batchFills, batchGlyphs);
      batchFills.clear();
      batchGlyphs.clear();
    }
    const elapsed = performance.now() - started;
    state.timings = {
      bg: Math.round((afterBg - started) * 10) / 10,
      trails: Math.round((afterTrails - afterBg) * 10) / 10,
      animals: Math.round((elapsed - (afterTrails - started)) * 10) / 10,
      total: Math.round(elapsed * 10) / 10
    };
    state.frameMsEma = state.frameMsEma * 0.9 + elapsed * 0.1;
    state.lastDrawMs = elapsed;
    state.frames++;
    if (live) adaptDensity(performance.now(), elapsed);
  }

  // Cheap machines pay per glyph, so the honest knob is how many cells the
  // animal covers. The controller watches the rolling render rate, not one
  // jittery interval, and refines by wall-clock time so a bump can recover.
  function adaptDensity(now, elapsed) {
    if (!state.adaptEnabled) return;
    const action = state.quality.sample(now, elapsed, state.pacer.recentFps());
    if (!action) return;
    state.cellBump = state.quality.cellBump();
    resize();
  }

  /* ---------- loop, reduced motion, frame budget ---------- */

  function resetAdaptation() {
    state.quality.reset(performance.now());
    state.cellBump = 0;
    state.lastIntervalMs = 0;
  }

  function frameBudget() {
    // Settings covers the field; drawing behind it is pure waste.
    if (document.body.classList.contains('settings-open')) return 0;
    return FIELD_FRAME_MS;
  }

  function wake() {
    if (!state.started || state.raf) return;
    if (!state.visible || document.hidden || !frameBudget()) return;
    state.lastFrameAt = performance.now();
    state.lastIntervalMs = 0;
    state.pacer.reset(state.lastFrameAt);
    state.quality.resume(state.lastFrameAt);
    state.raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    if (!state.started || !state.visible || document.hidden) {
      state.raf = 0;
      return;
    }
    const budget = frameBudget();
    if (!budget) {
      state.raf = 0;
      return;
    }
    state.raf = requestAnimationFrame(tick);
    if (!state.pacer.due(now)) return;
    const delta = Math.min(0.1, (now - state.lastFrameAt) / 1000 || 0);
    state.lastIntervalMs = delta * 1000;
    state.lastFrameAt = now;
    state.accumulator += delta * (state.reduced ? REDUCED_RATE : 1);
    let steps = 0;
    while (state.accumulator >= STEP && steps < MAX_STEPS_PER_FRAME) {
      step(STEP);
      state.accumulator -= STEP;
      steps++;
    }
    if (state.accumulator > STEP * MAX_STEPS_PER_FRAME) state.accumulator = 0;
    drawFrame(true);
  }

  /* ---------- tweaks panel (brief §9) ---------- */

  function formatValue(value, step) {
    const decimals = (String(step).split('.')[1] || '').length;
    const fixed = Number(value).toFixed(decimals);
    return decimals ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  }

  function settingRows() {
    const groups = [];
    groups.push(C.COMMON_GROUPS.movement);
    for (const group of state.species.groups) groups.push(group);
    groups.push(C.COMMON_GROUPS.look);
    groups.push(C.COMMON_GROUPS.glass);
    return groups.map((group) => ({
      name: group.name,
      rows: group.rows.filter((row) => {
        if (row.key === 'shimmer' && state.species.hideShimmer) return false;
        if (row.key === 'grip' && state.species.hideHoldCourse) return false;
        return true;
      })
    }));
  }

  // Plain-language moods sit above the schema sliders so nobody has to tune
  // twenty-nine numbers to make the background feel right.
  const MOOD_STORAGE_KEY = 'wild-tab:mood';
  const MOOD_KEYS = ['density', 'speed', 'sway', 'spread', 'trail'];
  const MOODS = {
    calm: { density: 0.8, speed: 0.7, sway: 0.02, spread: 0.03, trail: 0.9 },
    lively: { density: 1.7, speed: 1.45, sway: 0.08, spread: 0.12, trail: 1.5 }
  };

  function moodValues(key, speciesKey = state.speciesKey) {
    if (key === 'balanced') {
      const def = defaultTuning(speciesKey);
      const out = {};
      for (const k of MOOD_KEYS) out[k] = def[k];
      return out;
    }
    return MOODS[key] || null;
  }

  function detectMood() {
    for (const key of ['calm', 'balanced', 'lively']) {
      const values = moodValues(key);
      if (!values) continue;
      if (MOOD_KEYS.every((k) => Math.abs(Number(state.tuning[k]) - Number(values[k])) < 1e-9)) {
        return key;
      }
    }
    return null;
  }

  function updateMoodButtons(active) {
    const container = document.getElementById('glyph-moods');
    if (!container) return;
    for (const button of container.querySelectorAll('[data-glyph-preset]')) {
      const on = button.dataset.glyphPreset === active;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }

  function rememberMood() {
    const mood = detectMood();
    if (mood) C.storageSet(MOOD_STORAGE_KEY, mood);
    else C.storageRemove(MOOD_STORAGE_KEY);
  }

  function applyMood(key) {
    const values = moodValues(key);
    if (!values) return;
    for (const k of MOOD_KEYS) state.tuning[k] = values[k];
    C.storageSet(MOOD_STORAGE_KEY, key);
    applyTune();
    persistTweaks();
    renderTweaks();
  }

  function buildTweaks() {
    if (state.tweaksBuilt) return;
    const host = document.getElementById('glyph-tweaks-host');
    if (!host) return;
    state.tweaksBuilt = true;

    state.tweaksRefs.body = host;
    state.tweaksRefs.reset = document.getElementById('glyph-tweaks-reset');
    state.tweaksRefs.reset?.addEventListener('click', resetAllTweaks);

    const moods = document.getElementById('glyph-moods');
    moods?.querySelectorAll('[data-glyph-preset]').forEach((button) => {
      button.addEventListener('click', () => applyMood(button.dataset.glyphPreset));
    });
  }

  function renderTweaks() {
    const body = state.tweaksRefs.body;
    if (!body) return;
    const speciesLabel = document.getElementById('glyph-tweaks-species');
    if (speciesLabel && state.species) speciesLabel.textContent = state.species.label;
    body.innerHTML = '';
    const groups = settingRows();
    for (const group of groups) {
      const section = document.createElement('section');
      section.className = 'tweaks-group';
      const head = document.createElement('div');
      head.className = 'tweaks-group-name';
      head.textContent = group.name;
      section.appendChild(head);
      for (const row of group.rows) {
        section.appendChild(buildRow(row));
      }
      body.appendChild(section);
    }
    updateDirectionDisabled();
    updateMoodButtons(detectMood());
  }

  function buildRow(row) {
    const wrap = document.createElement('div');
    wrap.className = 'tweak-row' + (row.type === 'toggle' ? ' tweak-toggle-row' : '');
    wrap.dataset.key = row.key;
    const head = document.createElement('div');
    head.className = 'tweak-head';
    const label = document.createElement('label');
    label.className = 'tweak-label';
    label.textContent = row.label;
    label.title = 'Double-click to reset this value.';
    label.tabIndex = 0;
    head.appendChild(label);

    label.addEventListener('dblclick', (event) => {
      event.preventDefault();
      resetRow(row);
    });

    if (row.type === 'toggle') {
      const value = Boolean(state.tuning[row.key]);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tweak-toggle';
      button.setAttribute('role', 'switch');
      button.setAttribute('aria-checked', String(value));
      button.innerHTML = '<span class="tweak-knob"></span>';
      button.addEventListener('click', () => {
        const next = !state.tuning[row.key];
        state.tuning[row.key] = next;
        button.setAttribute('aria-checked', String(next));
        applyTune();
        persistTweaks();
        updateDirectionDisabled();
        updateMoodButtons(detectMood());
      });
      head.appendChild(button);
      wrap.appendChild(head);
      if (row.key === 'cornerToCorner') wrap.dataset.toggle = 'corner';
      return wrap;
    }

    const value = Number(state.tuning[row.key]);
    const valueEl = document.createElement('span');
    valueEl.className = 'tweak-value';
    valueEl.textContent = formatValue(value, row.step);
    head.appendChild(valueEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = row.min;
    input.max = row.max;
    input.step = row.step;
    input.value = value;
    input.setAttribute('aria-label', row.label);
    input.addEventListener('input', () => {
      const next = parseFloat(input.value);
      state.tuning[row.key] = next;
      valueEl.textContent = formatValue(next, row.step);
      input.style.setProperty('--fill', `${((next - row.min) / (row.max - row.min)) * 100}%`);
      applyTune();
      persistTweaks();
      if (MOOD_KEYS.includes(row.key)) rememberMood();
      updateMoodButtons(detectMood());
    });
    input.style.setProperty('--fill', `${((value - row.min) / (row.max - row.min)) * 100}%`);

    wrap.appendChild(head);
    wrap.appendChild(input);
    return wrap;
  }

  function updateDirectionDisabled() {
    const row = state.tweaksRefs.body?.querySelector('.tweak-row[data-key="direction"]');
    if (!row) return;
    row.classList.toggle('is-disabled', Boolean(state.tuning.cornerToCorner));
  }

  function resetRow(row) {
    const def = defaultTuning(state.speciesKey)[row.key];
    state.tuning[row.key] = def;
    const wrap = state.tweaksRefs.body?.querySelector(`.tweak-row[data-key="${row.key}"]`);
    if (wrap) {
      if (row.type === 'toggle') {
        const button = wrap.querySelector('.tweak-toggle');
        button?.setAttribute('aria-checked', String(Boolean(def)));
      } else {
        const input = wrap.querySelector('input');
        const valueEl = wrap.querySelector('.tweak-value');
        if (input) {
          input.value = def;
          input.style.setProperty('--fill',
            `${((def - row.min) / (row.max - row.min)) * 100}%`);
        }
        if (valueEl) valueEl.textContent = formatValue(def, row.step);
      }
    }
    applyTune();
    persistTweaks();
    updateDirectionDisabled();
    if (MOOD_KEYS.includes(row.key)) rememberMood();
    updateMoodButtons(detectMood());
  }

  function resetAllTweaks() {
    const button = state.tweaksRefs.reset;
    if (!state.resetConfirm) {
      state.resetConfirm = true;
      button?.classList.add('confirm');
      if (button) button.textContent = 'Reset all?';
      clearTimeout(state.resetTimer);
      state.resetTimer = setTimeout(() => {
        state.resetConfirm = false;
        button?.classList.remove('confirm');
        if (button) button.textContent = 'Reset';
      }, 3000);
      return;
    }
    clearTimeout(state.resetTimer);
    state.resetConfirm = false;
    button?.classList.remove('confirm');
    if (button) button.textContent = 'Reset';
    state.tuning = defaultTuning(state.speciesKey);
    C.storageRemove('wild-tab:tweaks:' + state.speciesKey);
    C.storageRemove(MOOD_STORAGE_KEY);
    applyTune();
    renderTweaks();
  }

  function applyTune() {
    state.course = courseAngle();
    // With the background switched off there is no live surface to repaint;
    // the glass dials still apply and every change is still persisted.
    if (!state.started) {
      applyGlass();
      return;
    }
    if (state.tuning.detail !== state.lastDetail) {
      state.lastDetail = state.tuning.detail;
      // An explicit density choice starts from the tuned look again.
      resetAdaptation();
      resize();
      adjustPopulation();
    }
    paintBackground();
    if (state.tuning.density !== state.lastDensity ||
      state.tuning.size !== state.lastSize ||
      state.tuning.farthest !== state.lastFarthest ||
      state.tuning.farBias !== state.lastFarBias) {
      state.lastDensity = state.tuning.density;
      state.lastSize = state.tuning.size;
      state.lastFarthest = state.tuning.farthest;
      state.lastFarBias = state.tuning.farBias;
      adjustPopulation();
    }
    applyGlass();
    if (state.started) drawFrame();
  }

  let glassRefs = null;

  function getGlassRefs() {
    if (glassRefs && glassRefs.card?.isConnected) return glassRefs;
    const filter = document.getElementById('liquid-glass');
    glassRefs = {
      card: document.getElementById('input-box-card'),
      area: document.querySelector('.input-area'),
      disp: filter?.querySelector('feDisplacementMap') || null,
      turb: filter?.querySelector('feTurbulence') || null
    };
    return glassRefs;
  }

  function applyGlass() {
    const tune = state.tuning;
    const refs = getGlassRefs();
    if (refs.card) {
      refs.card.style.setProperty('--blur', `${tune.glassBlur}px`);
      refs.card.style.setProperty('--tint', String(tune.glassTint));
      refs.card.style.setProperty('--edge', String(tune.glassEdge));
      refs.card.style.setProperty('--composer-radius', `${tune.glassRadius}px`);
    }
    if (refs.area) refs.area.style.setProperty('--composer-width', `${tune.glassWidth}px`);
    if (refs.disp) refs.disp.setAttribute('scale', String(tune.glassRefraction));
    if (refs.turb) {
      refs.turb.setAttribute('baseFrequency', `${tune.glassRipple} ${(tune.glassRipple * 1.5).toFixed(4)}`);
    }
    document.documentElement.style.setProperty('--ga-tint', String(tune.glassTint));
    document.documentElement.style.setProperty('--ga-edge', String(tune.glassEdge));
  }

  /* ---------- lifecycle ---------- */

  function applySpecies(key) {
    if (!C.SPECIES[key]) return;
    state.speciesKey = key;
    state.species = C.SPECIES[key];
    state.fx = FX[key];
    state.tuning = loadTuning(key);
    state.course = courseAngle();
    state.groupAim = state.course;
    state.lastDetail = state.tuning.detail;
    state.lastDensity = state.tuning.density;
    state.lastSize = state.tuning.size;
    state.lastFarthest = state.tuning.farthest;
    state.lastFarBias = state.tuning.farBias;
    // A species change starts the density controller from the tuned look.
    resetAdaptation();
    state.time = 0;
    if (state.ctx) {
      resize();
      initSnow();
      resetAnimals(true);
      drawFrame();
    } else {
      state.animals = [];
      state.snow = [];
    }
    renderTweaks();
    applyGlass();
  }

  // Load the species and its settings controls without starting the loop.
  // This keeps Settings → Home populated when the background is off.
  function prepare() {
    buildTweaks();
    if (state.speciesKey) {
      renderTweaks();
      return;
    }
    applySpecies(C.pickSpecies());
  }

  async function start() {
    if (state.started) return;
    state.started = true;
    state.canvas = document.getElementById('glyph-canvas');
    if (!state.canvas) {
      state.started = false;
      return;
    }
    if (!state.ctx) {
      // Opaque: the field repaints every frame anyway, and an alpha canvas
      // forces an extra compositing pass on the GPU.
      state.ctx = state.canvas.getContext('2d', { alpha: false });
      state.bgCanvas = document.createElement('canvas');
      state.bgCtx = state.bgCanvas.getContext('2d');
      const computed = getComputedStyle(state.canvas);
      if (computed.fontFamily) state.fontStack = computed.fontFamily;
    }

    if (!state.media) {
      state.media = window.matchMedia('(prefers-reduced-motion: reduce)');
      state.reduced = state.media.matches;
      state.media.addEventListener?.('change', onReducedChange);
    } else {
      state.reduced = state.media.matches;
    }

    buildTweaks();
    // A toggle off/on within one launch keeps that launch's species.
    applySpecies(state.speciesKey || C.pickSpecies());
    document.body.classList.add('glyph-live');

    if (!state.visibilityBound) {
      document.addEventListener('visibilitychange', onVisibilityChange);
      state.visibilityBound = true;
    }

    if (!state.resizeObserver && 'ResizeObserver' in window) {
      state.resizeObserver = new ResizeObserver(() => {
        if (!state.started) return;
        resize();
        adjustPopulation();
        drawFrame();
      });
    }
    state.resizeObserver?.observe(state.canvas);

    if (!state.intersectionObserver && 'IntersectionObserver' in window) {
      state.intersectionObserver = new IntersectionObserver((entries) => {
        state.visible = entries.some((entry) => entry.isIntersecting);
        if (state.visible) wake();
      });
    }
    state.intersectionObserver?.observe(state.canvas);

    if (!state.classObserver && 'MutationObserver' in window) {
      state.classObserver = new MutationObserver(() => {
        if (!document.body.classList.contains('settings-open')) wake();
      });
    }
    state.classObserver?.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    if (document.fonts && document.fonts.load) {
      try { await document.fonts.load('600 16px "Geist Mono"'); } catch (_) { /* fonts optional */ }
    }

    state.lastFrameAt = performance.now();
    state.lastIntervalMs = 0;
    state.pacer.reset(state.lastFrameAt);
    // Warm-up starts when the loop actually starts, not before font loading.
    state.quality.arm(state.lastFrameAt);
    // An observer may have already started the loop while fonts loaded.
    // wake() joins it rather than scheduling a second rAF loop.
    wake();
  }

  function onVisibilityChange() {
    if (!document.hidden) wake();
  }

  function onReducedChange(event) {
    state.reduced = event.matches;
    wake();
  }

  function stop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.started = false;
    state.resizeObserver?.disconnect();
    state.intersectionObserver?.disconnect();
    state.classObserver?.disconnect();
    state.visible = false;
    document.body.classList.remove('glyph-live');
    if (state.visibilityBound) {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      state.visibilityBound = false;
    }
  }

  window.GlyphAnimals = {
    start,
    stop,
    prepare,
    getSpecies: () => state.speciesKey,
    setSpeciesForTesting: (key) => {
      if (!C.SPECIES[key]) return;
      applySpecies(key);
    },
    tuning: () => state.tuning,
    debug: {
      drawnCells: () => state.drawnCells,
      animalCount: () => state.animals.length,
      frameMs: () => Math.round(state.frameMsEma * 10) / 10,
      lastDrawMs: () => Math.round(state.lastDrawMs * 10) / 10,
      cellBump: () => state.cellBump,
      cell: () => [state.cw, state.ch],
      setDprForTesting: (dpr) => {
        state.dprCap = dpr;
        resize();
      },
      setAdaptForTesting: (on) => {
        state.adaptEnabled = on;
        resetAdaptation();
        resize();
      },
      pacing: () => Object.assign(state.pacer.stats(performance.now()), {
        cellBump: state.cellBump,
        lastDrawMs: Math.round(state.lastDrawMs * 10) / 10,
        quality: state.quality.debug()
      }),
      resetPacing: () => {
        const now = performance.now();
        state.pacer.reset(now);
        state.lastFrameAt = now;
        state.lastIntervalMs = 0;
      },
      targetFps: () => Math.round(1000 / FIELD_FRAME_MS),
      timings: () => state.timings || null,
      drawOnce: () => drawFrame(),
      frames: () => state.frames,
      visible: () => state.visible,
      trailSum: () => Array.from(state.trail || []).reduce((sum, value) => sum + value, 0),
      positions: () => state.animals.map((a) => ({
        x: Math.round(a.x), y: Math.round(a.y),
        vx: Math.round(a.vx), vy: Math.round(a.vy)
      }))
    }
  };
})();
