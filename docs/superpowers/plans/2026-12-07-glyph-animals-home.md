# Glyph Animals Home Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Grauque's empty-chat state a living ASCII diorama — a procedural glyph-animal flock on a near-black grid behind a centred glass home stage — while every existing feature keeps working unchanged.

**Architecture:** One new pure module (`glyph-core.js`: colours, hashing, tuning tables, schema) and one new engine module (`glyph-animals.js`: canvas renderer, flock sim, seven species, Tweaks panel) loaded before `app.js`. The canvas sits behind the app; the home stage reuses the existing `state-welcome` body class and the existing composer DOM, restyled and repositioned by CSS only.

**Tech Stack:** Vanilla JS classic scripts, 2D canvas, CSS (no libraries, no build step). Fonts bundled as WOFF2.

**Spec:** `docs/superpowers/specs/2026-12-07-glyph-animals-home-design.md`, which follows the verbatim source brief `docs/superpowers/specs/2026-12-07-glyph-animals-brief.md` (all constants, shapes, tuning tables and Tweaks schema live there — tasks cite sections rather than restating values).

## Global Constraints

- **No feature regresses** — the full existing `npm test` suite stays green; existing regression pins are only updated where the design explicitly retires `#welcome-screen`. Every composer capability (attach, Folder, Branch, model menu, mic, send/stop, slash menu) must still work in home state.
- No new dependencies, no network requests at runtime (fonts bundled from `/private/var/folders/sp/vcz_1rrs4sx2cpbsz34r9k1h0000gq/T/opencode/fonts/`).
- Species is picked at random each launch; no species switcher UI, no persistence of the choice.
- Greeting is nameless, time-based, refreshed every minute (5–11 / 12–16 / 17–21 / else).
- Canvas: DPR capped at 2, fixed-step 60 Hz sim, DPR-aware grid cached offscreen, loop pauses when hidden, reduced-motion draws one still.
- localStorage keys `wild-tab:tweaks:<species>` and `wild-tab:tweaks-open`, all access inside try/catch.
- Geist (400–500) for new UI text, Geist Mono 600 for canvas glyphs, hint, Tweaks headers/values.
- Verify on port 9334 (`grauque-verify-profile`); never reload the user's window on 9333.

## Review Focus

1. **Carry-on:** a chat sent from the home stage docks the composer, streams a reply, and audio/quiz widgets still attach (the bug fixed in `7c7081e`/`2ebec18` must not return). — Task 7 CDP step sends a stubbed reply and asserts the widget lands live.
2. **Scatter denylist:** clicks on real content must select/scroll, never scatter. — Task 4 CDP step clicks a message body and a toolbar button, asserts zero startles.
3. **Legibility:** the greeting must stay readable with animals passing behind. — Task 7 pins the brief's exact text-shadow in CSS and CDP-samples pixels behind the greeting.
4. **Frame budget:** displacement glass over a 60 fps canvas must not stutter; blur-only fallback is acceptable, stutter is not. — Task 8 CDP step samples frame times and asserts the watchdog engages under load.
5. **Storage blocked:** the engine must run with localStorage denied. — Task 2 unit test drives `GlyphCore.storageGet/Set` against a throwing storage.

---

### Task 1: Fonts, tokens, and the glass material

**Files:**
- Create: `src/renderer/fonts/geist.woff2`, `src/renderer/fonts/geistmono.woff2` (copy from `/private/var/folders/sp/vcz_1rrs4sx2cpbsz34r9k1h0000gq/T/opencode/fonts/`)
- Modify: `src/renderer/index.html` (inline `liquid-glass` filter SVG + Chromium head script, per brief §2)
- Modify: `src/renderer/css/claude.css` (brief §2 tokens + §3 `.glass`)
- Test: `tests/regression.test.js`

**Interfaces:**
- Produces: CSS custom properties (`--ga-bg`, `--ga-text`, `--ga-glass-*`, `--ga-accent`), `.glass` class honouring `--blur/--tint/--edge`, `@font-face` families `Geist` and `Geist Mono`, filter `#liquid-glass`, `html.liquid`.

- [ ] **Step 1: Write failing pins** in `tests/regression.test.js`: html includes `id="liquid-glass"`; css includes `@font-face` for both families with `fonts/geist.woff2` and `fonts/geistmono.woff2`; `.glass` block contains `backdrop-filter` and `var(--blur`; font files exist on disk.
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL (missing).
- [ ] **Step 3: Copy fonts, add `@font-face` (font-display swap), tokens, `.glass`, filter SVG + head script** per brief §2–3. Tokens are namespaced `--ga-*` so existing app tokens stay untouched.
- [ ] **Step 4: Run** `node tests/regression.test.js && node --check src/renderer/js/app.js` — PASS.
- [ ] **Step 5: Commit** `git add -A src/renderer/fonts src/renderer/index.html src/renderer/css/claude.css tests/regression.test.js && git commit -m "feat: glass material, tokens, and bundled fonts"`

### Task 2: Glyph core (pure module)

**Files:**
- Create: `src/renderer/js/glyph-core.js`
- Test: `tests/glyph-core.test.js` (vm-load, no DOM)

**Interfaces:**
- Produces `window.GlyphCore` with: `SPECIES` (7 keys `moth|rabbit|turtle|squid|owl|flyingfish|eagle`, each `{label, scale, area, speed, trailColor, defaults, groups}` exactly per brief §8–9), `SHARED_DEFAULTS`; `cellSize(w, detail)` → `{cw, ch}`; `populationTarget(w, h, base, species, density)`; `mix(bg, colour, t)`; `hueRotate(rgb, deg)` (luminance-preserving); `luminance(rgb)`; `hash2(a,b)`/`hash3(a,b,c)` (stable); `glyphFor(kind, lum, h)`; `storageGet(key, fallback)` / `storageSet(key, value)` (try/catch).
- Consumes: nothing (pure).

- [ ] **Step 1: Write failing tests** (`tests/glyph-core.test.js`, vm pattern from `tests/regression.test.js:57-66`): `cellSize(1440, 1.3)` → `{cw:9, ch:13}`; `hueRotate([100,150,200], 0)` identity; `hueRotate(x, 120)` changes hue, keeps luminance ±2%; `mix` toward bg fades; `hash2` stable across calls; all 7 species present with the brief's tuning keys; group headers exactly per brief §9 (e.g. Moth "Flight" rows Flutter/Glide/Flap rate; Eagle has a `folding flap` toggle; Squid and Owl omit shimmer; flying fish omits hold course); `storageGet` survives a throwing `localStorage`.
- [ ] **Step 2: Run** `node tests/glyph-core.test.js` — FAIL (module missing).
- [ ] **Step 3: Implement `glyph-core.js`** — pure functions only, no DOM/canvas access at load; tuning tables copied verbatim from brief §8.
- [ ] **Step 4: Run** `node tests/glyph-core.test.js && echo glyph-core: ok` — PASS.
- [ ] **Step 5: Commit** `git add src/renderer/js/glyph-core.js tests/glyph-core.test.js && git commit -m "feat: glyph core math and species tables"`; add `node tests/glyph-core.test.js` to `package.json` test chain.

### Task 3: Canvas, grid renderer, frame loop

**Files:**
- Create: `src/renderer/js/glyph-animals.js`
- Modify: `src/renderer/index.html` (canvas first child of `<main>`, script tags before `app.js`)
- Test: `tests/regression.test.js` pins; live CDP check

**Interfaces:**
- Consumes: `window.GlyphCore`.
- Produces `window.GlyphAnimals = { start(), stop(), getSpecies(), setSpeciesForTesting(key), tuning, debug: { drawnCells(), animalCount(), pelletCount(), frameMs() } }`. `start()` is idempotent; `app.js` calls it once on boot.

- [ ] **Step 1: Write failing pins**: html contains `id="glyph-canvas"` with `aria-hidden="true"` as the first child of `<main>`; script order `glyph-core.js` < `glyph-animals.js` < `js/app.js`; regression pins assert no species-switcher markup (`id="choices"` absent).
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL.
- [ ] **Step 3: Implement** the renderer skeleton per brief §6: DPR-capped sizing, offscreen background (rgb(6,7,12) + `0.055 × grid` gridlines) repainted only on resize/grid/hue, per-frame copy, centred `600 round(ch×0.74)px` glyph draw, IntersectionObserver + document.visibilitychange pause, ResizeObserver. A temporary disc shape stands in for animals so the grid is testable.
- [ ] **Step 4: Run** `node tests/regression.test.js` — PASS. Then launch the verify app on 9334 and CDP-assert: `window.GlyphAnimals.getSpecies()` returns one of the 7 keys, `debug.drawnCells() > 0`, zero console exceptions.
- [ ] **Step 5: Commit** `git add src/renderer/index.html src/renderer/js/glyph-animals.js tests/regression.test.js && git commit -m "feat: ascii grid canvas behind the app"`

### Task 4: Flock simulation, trails, and scatter

**Files:**
- Modify: `src/renderer/js/glyph-animals.js`
- Test: live CDP script; regression pin for the denylist

**Interfaces:**
- Consumes: `GlyphCore.populationTarget`, tuning keys from §7.
- Produces: internal flock (fixed-step 60 Hz, ≤4 steps/frame, dt cap 0.1 s), trail energy field (diffuse `(4×self+4×neighbours)/8`, decay `exp(−dt × trailFade)`, six alpha steps, never over solids), window-level scatter with denylist `[...composer, sidebar, transcript rows, tweaks panel, buttons, inputs, textarea, labels, a, svg]`.

- [ ] **Step 1: Write failing pin** in regression test: `glyph-animals.js` contains the denylist check `closest(...)` string used by scatter.
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL.
- [ ] **Step 3: Implement** flock + trails + tap per brief §7 with the temporary disc shape; random species per launch via `Math.random()`; `debug.animalCount()`.
- [ ] **Step 4: Run** regression (PASS), then CDP on 9334: animals move over 60 frames (positions change), count matches `populationTarget`, wrap keeps count constant over 10 s, `pointerdown` on empty space startles (velocities jump) and stamps trail energy, `pointerdown` on the composer's send button dispatches nothing (denylist), zero exceptions.
- [ ] **Step 5: Commit** `git add src/renderer/js/glyph-animals.js tests/regression.test.js && git commit -m "feat: flock motion, trails, and empty-space scatter"`

### Task 5: The seven species

**Files:**
- Modify: `src/renderer/js/glyph-animals.js`

**Interfaces:**
- Consumes: `GlyphCore.SPECIES`, kinds and probe rules per brief §6.
- Produces: per-species `motion(a, dt, t)` and `shape(u, v, a)` probes with kinds Plain/Shine/Dark/Light/Fur/Soft/Bright/Line, stable glyph hashing, ±3% flicker at 6 Hz, sparkle at ~2.4 Hz, depth fog, hue shift; turtle pellets with feeding motion; squid marine snow.

- [ ] **Step 1: Write failing pin**: `glyph-animals.js` names all seven shape functions (`drawMoth|drawRabbit|drawTurtle|drawSquid|drawOwl|drawFlyingFish|drawEagle`) and the turtle's pellet override.
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL.
- [ ] **Step 3: Implement each species verbatim from brief §8** (shapes, motion, startles, antennae/barbs/pellets/snow). Cell probe = centre + 4 sub-points, coverage < 0.6 → edge stroke, else kind table §6.
- [ ] **Step 4: Verify per species on 9334** via `setSpeciesForTesting(key)`: `debug.drawnCells()` in the hundreds, zero exceptions, and for `turtle` a tap raises `debug.pelletCount()`; for every other species a tap startles. Re-run full `npm test`.
- [ ] **Step 5: Commit** `git add src/renderer/js/glyph-animals.js tests/regression.test.js && git commit -m "feat: seven glyph species with motion and startles"`

### Task 6: Tweaks panel

**Files:**
- Modify: `src/renderer/js/glyph-animals.js`
- Test: live CDP script; regression pins

**Interfaces:**
- Consumes: `GlyphCore.SPECIES[*].groups` schema, `storageGet/Set`, `wild-tab:tweaks:<species>` / `wild-tab:tweaks-open`.
- Produces: opener pill + glass panel built by script (brief §9), live tuning application, `body.update-pending` shifts the opener down 44px.

- [ ] **Step 1: Write failing pins**: `glyph-animals.js` contains the four group headers plus `Chat glass`, slider rows build from schema, `Copy`/`Reset` handlers, double-click label reset.
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL.
- [ ] **Step 3: Implement the panel** per brief §9: sliders with `--fill`, toggles, tooltips ("Double-click the name to reset it."), Reset's red two-step confirm, Copy to clipboard with console fallback, per-species persistence of non-default values, opener shift under `body.update-pending`.
- [ ] **Step 4: CDP on 9334**: open panel, set Density to 4 → `debug.animalCount()` rises; set to 0.1 → falls; hue slider repaints background; double-click label resets the row; `localStorage` holds the diff; reload keeps values; Reset (two clicks) restores defaults and clears the key; zero exceptions. Regression + full `npm test` green.
- [ ] **Step 5: Commit** `git add src/renderer/js/glyph-animals.js tests/regression.test.js && git commit -m "feat: live tweaks panel with per-species persistence"`

### Task 7: Home stage — masthead, greeting, docking

**Files:**
- Modify: `src/renderer/index.html` (masthead as first child of `.input-area`; remove `#welcome-screen`; hint element inside `<main>`)
- Modify: `src/renderer/js/app.js:71,1855-1865,2456` (drop `welcomeScreen` juggling; keep `body.state-welcome` toggle; greeting timer; `renderUpdatePill` toggles `body.update-pending`)
- Modify: `src/renderer/css/claude.css` (masthead, marble avatar, home docking, scrim, hint, brief §5 responsive adapted to the chat column)
- Test: `tests/regression.test.js` updates; live CDP script

**Interfaces:**
- Consumes: `state-welcome` (already toggled at `app.js:1858`), existing `svg[data-orb]` bridge, existing `#welcome-word` switcher (element moves into the masthead, all handlers untouched).
- Produces: home layout (`body.state-welcome` centring), `#glyph-greeting` text set per minute, orb inside the avatar, transcript scrim in docked state, hint shown only in home state.

- [ ] **Step 1: Update pins**: remove the `#welcome-screen` expectation; keep `id="welcome-word"` (now inside the masthead); add `id="glyph-greeting"`, `id="glyph-hint"`, avatar class, and a pin that no species-switcher buttons exist.
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL (old pins now describe the past).
- [ ] **Step 3: Implement** per design doc + brief §4: masthead (66px marble avatar with orb, greeting with the exact text-shadow), word-switcher line under the greeting, greeting timer in `app.js` (`Good morning.`/`Good afternoon.`/`Good evening.`/`Still up?`), CSS home docking (`body.state-welcome .messages-container { flex: 0 }`, `.input-area { margin: auto 0 }`), scrim over the transcript when docked, hint fixed bottom-left inside `<main>`, responsive rules from brief §5 mapped to the app's widths.
- [ ] **Step 4: CDP on 9334**: greeting matches the local hour; composer vertically centred with no messages; send a stubbed stream (pattern from the audio/quiz verification) → `state-welcome` cleared, composer docked, `.audio-overview-widget` attaches live (Review Focus 1); word-switcher popup opens and fills the input; Folder/Branch/model/mic menus open and close; settings opens; text-shadow pinned (Review Focus 3); clicking a message body startles nothing (Review Focus 2, now with a real message present).
- [ ] **Step 5: Commit** `git add src/renderer/index.html src/renderer/js/app.js src/renderer/css/claude.css tests/regression.test.js && git commit -m "feat: glyph home stage with centred composer and greeting"`

### Task 8: Reduced motion, watchdog, and the carry-on sweep

**Files:**
- Modify: `src/renderer/js/glyph-animals.js`
- Test: live CDP script; regression pins

**Interfaces:**
- Consumes: everything above.
- Produces: reduced-motion still (240 silent steps, one frame, redraw on tweak/resize/preference flip), frame watchdog (`debug.frameMs()` rolling average > 24 ms for 2 s → `body.glass-fallback` for the session), storage-block resilience.

- [ ] **Step 1: Write failing pins**: `glyph-animals.js` contains `matchMedia('(prefers-reduced-motion')` handling, the 240-step still, and the frame watchdog threshold.
- [ ] **Step 2: Run** `node tests/regression.test.js` — FAIL.
- [ ] **Step 3: Implement** reduced motion + watchdog per brief §10 and the design doc's fallback rule.
- [ ] **Step 4: Full verification on 9334**: `Emulation.setEmulateMediaFeatures prefers-reduced-motion: reduce` → two frames byte-identical, scatter no-op, flip back → animates; frame-time sample ≥ 30 fps over 5 s and the watchdog's class toggles when a synthetic 25 ms budget is forced; then the carry-on sweep — full `npm test` (all suites), `node --check` on all touched files, `git diff --check`, plus live: quiz launcher, code panel open, memory toast on "remember…", export buttons enable, update pill shifts the Tweaks opener, Escape closes everything it did before.
- [ ] **Step 5: Commit** `git add src/renderer/js/glyph-animals.js tests/regression.test.js && git commit -m "feat: reduced-motion still, glass fallback, and hardening"`
