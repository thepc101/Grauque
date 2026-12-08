// Glyph Animals engine — the living ASCII background.
// Everything visual lives here; everything pure lives in glyph-core.js.
// Sections follow docs/superpowers/specs/2026-12-07-glyph-animals-brief.md.
(function () {
  'use strict';

  const C = window.GlyphCore;
  const BG = C.BG;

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
    speciesKey: null,
    species: null,
    tuning: {},
    animals: [],
    pellets: [],
    trail: null,
    time: 0,
    raf: 0,
    lastFrameAt: 0,
    accumulator: 0,
    visible: true,
    reduced: false,
    drawnCells: 0,
    frameMsEma: 16.7,
    frames: 0,
    lastDrawMs: 0
  };

  const STEP_HZ = 60;
  const STEP = 1 / STEP_HZ;
  const MAX_STEPS_PER_FRAME = 4;
  const EXTENT = 0.78; // placeholder discs; species set their own extents

  function speciesTuning() {
    return Object.assign({}, C.SHARED_DEFAULTS, state.species.defaults);
  }

  function baseSize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return Math.min(190, Math.max(80, Math.min(w, h) * 0.2)) * state.species.scale;
  }

  function makeAnimal(onScreen) {
    const span = baseSize() * state.tuning.size;
    return {
      id: Math.floor(Math.random() * 1e9),
      x: onScreen ? Math.random() * window.innerWidth : Math.random() * window.innerWidth,
      y: onScreen ? Math.random() * window.innerHeight : Math.random() * window.innerHeight,
      vx: 0,
      vy: 0,
      heading: (state.species.direction * Math.PI) / 180,
      span,
      depth: 1,
      phase: Math.random() * Math.PI * 2
    };
  }

  function resetAnimals(onScreen) {
    const target = C.populationTarget(
      window.innerWidth,
      window.innerHeight,
      baseSize(),
      state.species,
      state.tuning.density
    );
    state.animals = [];
    for (let i = 0; i < target; i++) {
      state.animals.push(makeAnimal(onScreen));
    }
  }

  /* ---------- grid and cached background ---------- */

  function resize() {
    const rect = state.canvas.getBoundingClientRect();
    state.dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = C.cellSize(rect.width, state.tuning.detail);
    state.cw = size.cw;
    state.ch = size.ch;
    state.cols = Math.max(1, Math.ceil(rect.width / state.cw));
    state.rows = Math.max(1, Math.ceil(rect.height / state.ch));
    state.canvas.width = Math.round(rect.width * state.dpr);
    state.canvas.height = Math.round(rect.height * state.dpr);
    state.bgCanvas.width = state.canvas.width;
    state.bgCanvas.height = state.canvas.height;
    state.trail = new Float32Array(state.cols * state.rows);
    paintBackground();
  }

  function paintBackground() {
    const ctx = state.bgCtx;
    const w = state.bgCanvas.width;
    const h = state.bgCanvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgb(${BG[0]},${BG[1]},${BG[2]})`;
    ctx.fillRect(0, 0, w, h);

    const alpha = Math.min(1, Math.max(0, 0.055 * state.tuning.grid));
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

  /* ---------- the cell pipeline (brief §6) ---------- */

  // Colour as seen on screen: hue-shifted, then faded toward the background
  // by this cell's fog, then flickered ±3% (re-rolled six times a second).
  function cellColour(rgb, fog, animalId, cx, cy, shimmerBoost) {
    let colour = rgb;
    if (state.tuning.hue) colour = C.hueRotate(colour, state.tuning.hue);
    if (fog > 0) colour = C.mix(BG, colour, fog);
    const flicker = (C.hash4(animalId, cx, cy, Math.floor(state.time * 6)) * 2 - 1) * 0.03;
    const scale = 1 + flicker + (shimmerBoost || 0);
    return [
      Math.min(255, Math.max(0, Math.round(colour[0] * scale))),
      Math.min(255, Math.max(0, Math.round(colour[1] * scale))),
      Math.min(255, Math.max(0, Math.round(colour[2] * scale)))
    ];
  }

  function sparkleGlyph(cx, cy) {
    if (state.tuning.sparkle <= 0) return null;
    if (C.hash4(cx, cy, 0, Math.floor(state.time * 2.4)) < state.tuning.sparkle) {
      return Math.random() < 0.5 ? '#eaf6ff' : '#dff4ff';
    }
    return null;
  }

  function drawCell(x, y, glyph, fill, glyphColour) {
    const ctx = state.ctx;
    const px = x * state.cw * state.dpr;
    const py = y * state.ch * state.dpr;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(
        px + state.dpr,
        py + state.dpr,
        state.cw * state.dpr - state.dpr,
        state.ch * state.dpr - state.dpr
      );
    }
    ctx.fillStyle = glyphColour;
    ctx.fillText(glyph, px + (state.cw * state.dpr) / 2, py + (state.ch * state.dpr) / 2 + state.dpr);
    state.drawnCells++;
  }

  // Placeholder shape: a Plain disc that stands in for a species body until
  // each species' own probe lands with its motion in Task 5's shapes.
  function probeDisc(animal, u, v) {
    const rr = (u * u + v * v) / (0.25 * animal.span * animal.span);
    if (rr > 1) return false;
    return { kind: 'Plain', colour: state.species.trailColor };
  }

  function drawAnimal(animal) {
    const half = EXTENT * animal.span;
    const cos = Math.cos(animal.heading);
    const sin = Math.sin(animal.heading);
    const minX = Math.max(0, Math.floor((animal.x - half) / state.cw));
    const maxX = Math.min(state.cols - 1, Math.ceil((animal.x + half) / state.cw));
    const minY = Math.max(0, Math.floor((animal.y - half) / state.ch));
    const maxY = Math.min(state.rows - 1, Math.ceil((animal.y + half) / state.ch));
    const fogBase = (1 - animal.depth) * state.tuning.fog;

    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const worldX = cx * state.cw + state.cw / 2;
        const worldY = cy * state.ch + state.ch / 2;
        const dx = worldX - animal.x;
        const dy = worldY - animal.y;
        // Local coordinates: u along the heading, v across it.
        const u = dx * cos + dy * sin;
        const v = -dx * sin + dy * cos;

        let hits = 0;
        const centre = probeDisc(animal, u, v);
        const sub = [
          [0.25, 0.30], [0.75, 0.30], [0.25, 0.72], [0.75, 0.72]
        ];
        for (const [fx, fy] of sub) {
          const su = (cx + fx) * state.cw + state.cw / 2 - animal.x;
          const sv = (cy + fy) * state.ch + state.ch / 2 - animal.y;
          if (probeDisc(animal, su * cos + sv * sin, -su * sin + sv * cos)) hits++;
        }
        if (!centre && hits === 0) continue;

        const coverage = (centre ? 1 : 0) + hits / 5;
        const h = C.hash4(animal.id, Math.round(u), Math.round(v), 0);
        const edge = !centre || coverage < 0.6;

        if (edge) {
          const fog = Math.min(1, fogBase + 0.55 - 0.45 * coverage);
          const colour = cellColour(state.species.trailColor, fog, animal.id, cx, cy, 0);
          const glyphSet = coverage >= 0.5 ? ':;' : ".,'`";
          drawCell(cx, cy, glyphSet[Math.floor(h * glyphSet.length)],
            null, `rgb(${colour[0]},${colour[1]},${colour[2]})`);
          continue;
        }

        const result = centre;
        const fill = cellColour(result.colour, fogBase, animal.id, cx, cy, 0);
        let glyphColour;
        if (result.kind === 'Dark') {
          glyphColour = `rgb(${Math.min(255, fill[0] * 1.7 + 34)},${Math.min(255, fill[1] * 1.7 + 30)},${Math.min(255, fill[2] * 1.7 + 30)})`;
        } else if (result.kind === 'Light') {
          glyphColour = `rgb(${fill[0] * 0.4},${fill[1] * 0.4},${fill[2] * 0.4})`;
        } else {
          glyphColour = `rgb(${fill[0] * 0.42},${fill[1] * 0.42},${fill[2] * 0.42})`;
        }
        const spark = sparkleGlyph(cx, cy);
        if (spark) glyphColour = spark;
        drawCell(cx, cy, C.glyphFor(result.kind, C.luminance(fill) / 255, h),
          `rgb(${fill[0]},${fill[1]},${fill[2]})`, glyphColour);
      }
    }
  }

  function drawTrails() {
    // Task 4 fills this in with the diffusing energy field.
  }

  function drawFrame() {
    const ctx = state.ctx;
    const started = performance.now();
    state.drawnCells = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(state.bgCanvas, 0, 0);
    ctx.font = `600 ${Math.round(state.ch * 0.74 * state.dpr)}px ${state.fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawTrails();
    for (const animal of state.animals) drawAnimal(animal);
    const elapsed = performance.now() - started;
    state.frameMsEma = state.frameMsEma * 0.9 + elapsed * 0.1;
    state.lastDrawMs = elapsed;
    state.frames++;
  }

  /* ---------- simulation ---------- */

  function step(dt) {
    state.time += dt;
    // Placeholder drift until the real flock (Task 4): each disc moves
    // along its heading at cruise speed and wraps at the window edges.
    const cruise = state.species.speed * state.tuning.speed;
    for (const animal of state.animals) {
      animal.phase += dt * 2.6;
      animal.x += Math.cos(animal.heading) * cruise * dt;
      animal.y -= Math.sin(animal.heading) * cruise * dt;
      const margin = animal.span;
      if (animal.x < -margin) animal.x = window.innerWidth + margin;
      if (animal.x > window.innerWidth + margin) animal.x = -margin;
      if (animal.y < -margin) animal.y = window.innerHeight + margin;
      if (animal.y > window.innerHeight + margin) animal.y = -margin;
    }
  }

  function tick(now) {
    state.raf = requestAnimationFrame(tick);
    if (!state.visible || document.hidden) return;
    const delta = Math.min(0.1, (now - state.lastFrameAt) / 1000 || 0);
    state.lastFrameAt = now;
    state.accumulator += delta;
    let steps = 0;
    while (state.accumulator >= STEP && steps < MAX_STEPS_PER_FRAME) {
      step(STEP);
      state.accumulator -= STEP;
      steps++;
    }
    if (state.accumulator > STEP * MAX_STEPS_PER_FRAME) state.accumulator = 0;
    drawFrame();
  }

  /* ---------- lifecycle ---------- */

  function applySpecies(key) {
    state.speciesKey = key;
    state.species = C.SPECIES[key];
    state.tuning = speciesTuning();
    resize();
    resetAnimals(true);
    drawFrame();
  }

  async function start() {
    if (state.started) return;
    state.started = true;
    state.canvas = document.getElementById('glyph-canvas');
    if (!state.canvas) return;
    state.ctx = state.canvas.getContext('2d');
    state.bgCanvas = document.createElement('canvas');
    state.bgCtx = state.bgCanvas.getContext('2d');
    const computed = getComputedStyle(state.canvas);
    if (computed.fontFamily) state.fontStack = computed.fontFamily;
    state.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    applySpecies(C.pickSpecies());

    if (typeof document !== 'undefined' && document.fonts && document.fonts.load) {
      try { await document.fonts.load('600 16px "Geist Mono"'); } catch (_) { /* fonts optional */ }
    }

    if (state.reduced) {
      step(STEP);
      drawFrame();
      return;
    }

    new ResizeObserver(() => { resize(); resetAnimals(false); drawFrame(); }).observe(state.canvas);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        state.visible = entries.some((e) => e.isIntersecting);
      }).observe(state.canvas);
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) state.lastFrameAt = performance.now();
    });

    state.lastFrameAt = performance.now();
    state.raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.started = false;
  }

  window.GlyphAnimals = {
    start,
    stop,
    getSpecies: () => state.speciesKey,
    setSpeciesForTesting: (key) => {
      if (!C.SPECIES[key]) return;
      applySpecies(key);
    },
    tuning: () => state.tuning,
    debug: {
      drawnCells: () => state.drawnCells,
      animalCount: () => state.animals.length,
      pelletCount: () => state.pellets.length,
      frameMs: () => Math.round(state.frameMsEma * 10) / 10,
      lastDrawMs: () => Math.round(state.lastDrawMs * 10) / 10,
      frames: () => state.frames,
      visible: () => state.visible
    }
  };
})();
