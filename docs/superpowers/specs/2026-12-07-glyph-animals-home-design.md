# Glyph Animals — Grauque home screen

Date: 2026-12-07
Status: awaiting approval

## Intent

Turn Grauque's empty-chat state into a living ASCII diorama: a near-black
character grid where a flock of procedurally drawn keyboard-glyph animals
travels across the window, behind a centred greeting and the glass composer.
The reference brief is committed alongside this document as
`2026-12-07-glyph-animals-brief.md`; it specifies the renderer, seven
species, the glass material, the Tweaks panel and all tuning defaults,
and this design follows it line by line except where it says otherwise.

## Why

The app's home screen is currently static. The brief shows what a premium,
art-first home can feel like — quiet, alive, unmistakably Grauque — and the
user asked for that energy inside the product ("this makes art and the ai
sector better"). It also has to stay a chat app: the composer keeps every
existing capability.

## Goals

- The canvas runs as the app background on every screen: fixed, full-window,
  aria-hidden, procedurally drawn each frame, no images or libraries.
- Empty chat = the brief's "stage": marble avatar with the Grauque orb mark,
  a time-aware greeting, the word-switcher line ("Ask me …"), and the
  composer centred vertically mid-screen, all in liquid glass.
- Once a chat has messages, the composer docks back to the bottom (existing
  layout) and the masthead hides; animals keep moving behind the transcript.
- Seven species — Moth, Rabbit, Sea turtle, Squid, Owl, Flying fish, Eagle —
  drawn exactly per the brief (shapes, kinds, glyphs, colours, motion,
  startles, trails, sparkle, fog).
- Species is chosen at random on each app launch (user decision). No
  switcher pills; no top bar.
- Tweaks panel per the brief: opener pill top-right, glass aside, Movement /
  species / Look / Chat glass groups, live sliders, per-species
  localStorage, Copy / Reset, double-click to reset a row, tooltips.
- "click to scatter" hint bottom-left in Geist Mono; clicking empty canvas
  scatters (or feeds turtles) and stamps trails.
- Reduced motion draws one settled still; no loop, no scatter.

## Non-goals

- No species switcher UI (explicit user decision).
- No changes to chat behaviour, agent tools, approvals, or settings beyond
  the home screen's look.
- No new dependencies, no build step, no network requests.

## Constraints

- Single new renderer script (`src/renderer/js/glyph-animals.js`), classic
  script tag, exposed as `window.GlyphAnimals`; `app.js` integration stays
  thin (home-state class, greeting timer, no ownership of flock logic).
- Geist (400–500) and Geist Mono (600) are bundled as `.woff2` files in
  `src/renderer/fonts/` with `@font-face font-display: swap` — the app
  equivalent of the brief's embedded base64 (zero network either way; the
  base64-inline rule existed only for the single-file constraint).
- The renderer waits for `document.fonts.load('600 16px Geist Mono')` before
  its reduced-motion still; DPR capped at 2; the loop pauses when the window
  is hidden; grid background is cached offscreen and repainted only on
  resize/grid/hue change.
- Chromium (Electron) gets the SVG `feDisplacementMap` liquid-glass filter
  inside `backdrop-filter`; the filter SVG ships inline in `index.html`.
- All localStorage access wrapped in try/catch (existing app pattern).

## Approaches considered

1. **Standalone HTML file** — faithful, but a dead-end artifact; the user
   chose the app's home screen instead.
2. **Full-screen overlay replacing the app on empty chats** — rejected: the
   composer must stay the real one, and a separate overlay duplicates markup.
3. **Background canvas + home-state restyle of the existing DOM** (picked) —
   the existing footer/composer is repositioned with CSS when the chat is
   empty; a masthead renders inside the footer above the input card; the
   existing `#welcome-screen` is retired in favour of the masthead. One
   renderer module owns everything canvas; `app.js` only toggles state.

## Design

### Layout and DOM (`index.html`)

- New `<canvas class="glyph-field" id="glyph-canvas" aria-hidden="true">`
  as the first child of `<main>`, `position: fixed; inset: 0; z-index: 0`,
  behind all existing layers; existing app content sits above it.
- Masthead markup (avatar + greeting + word-switcher line) becomes the first
  child of `.input-area`, `hidden` unless the app is in home state. The old
  `#welcome-screen` block is removed and its orb moves into the masthead's
  avatar disc.
- Tweaks opener pill + panel container are appended near the end of `<main>`
  (created by script per the brief, so markup stays lean).
- Hint paragraph `#glyph-hint` ("click to scatter") fixed bottom-left.
- Inline SVG (0×0) with the `liquid-glass` filter; a head script adds
  `class="liquid"` — Electron is Chromium, so this always applies, but the
  guard keeps the CSS honest.

### Home state

- `document.body` gets `is-home` when the active chat has no messages.
- In home state: `.messages-container` stops growing, `.input-area` gets
  `margin: auto 0` so the masthead + composer sit centred; the greeting is
  time-aware ("Good morning / Good afternoon / Good evening", 5–11 / 12–16 /
  17–21, else "Still up?"), nameless (the brief's hardcoded name was
  dropped by the user's decision), refreshed every minute; the
  word-switcher keeps its current options and behaviour ("Ask me
  **anything**." line under the greeting).
- With messages: footer docks bottom as today; a translucent gradient scrim
  (`#06070c` ≈ 78% over the transcript column) keeps replies readable while
  animals pass behind at the edges.

### Glass material

- The brief's `--bg/--text/--muted/--accent/...` tokens are added scoped to
  the new home components (existing app tokens stay untouched); `.glass`
  class implements the tint/rim/glow/sheen/backdrop recipe from the brief,
  with `--blur`, `--tint`, `--edge` driven by Tweaks.
- Composer, masthead avatar, Tweaks opener/panel and hint adopt the glass
  treatment; existing composer controls (attach, Folder, Branch, model, mic,
  send) keep their behaviour and inherit the new surface styling.

### Renderer (`glyph-animals.js`)

- Implements the brief's sections 6–9 verbatim: cell grid, cached
  background, coverage-probed shape functions, kinds (Plain/Shine/Dark/
  Light/Fur/Soft/Bright/Line), stable per-cell glyph hashing, flicker and
  sparkle, fog and hue rotation, line/dot/spot rasterisation, trail energy
  field with diffusion/decay, fixed-step flock sim (population, depth,
  steering, separation, wrapping, tap startles), and all seven species with
  their tuning tables.
- Species is picked with `Math.random()` once per launch; `?count=` / URL
  params are dropped (not a browser); the species' default tuning plus its
  saved tweaks configure the flock.
- Tweaks panel is built from a declarative group/row schema; values persist
  per species under `wild-tab:tweaks:<species>`, panel state under
  `wild-tab:tweaks-open`, species choice is *not* persisted (random each
  launch per the user's decision).
- Reduced motion: simulate 240 steps silently, draw one frame, redraw on
  tweak/resize/preference change; scatter disabled.

### Files touched

- `src/renderer/index.html` — canvas, masthead, hint, filter SVG, font
  `<link>`s replaced by bundled `@font-face`, script tag.
- `src/renderer/css/claude.css` — glass tokens + material, home-state layout,
  responsive rules (920/720/640/520/360 widths, 640×521–700, height ≤ 520),
  tweaks styles, scrim.
- `src/renderer/js/glyph-animals.js` — new, ~everything canvas.
- `src/renderer/js/app.js` — home-state toggle, greeting timer, orb into
  masthead, welcome-screen removal fallout.
- `src/renderer/fonts/` — Geist + Geist Mono woff2.
- `tests/regression.test.js` — pins updated: canvas exists, no species
  switcher, glyph module loaded before app.js, `is-home` toggle, fonts
  referenced; the `welcome-word` pin stays (feature kept).

## Answers from the builder check

The check asked four things; one was already answered (the brief's location —
it is now committed beside this doc as `2026-12-07-glyph-animals-brief.md`,
and the renderer implements it verbatim). The rest are settled here as my
calls:

1. **What stays live in docked state.** The Tweaks opener is always visible
   (it tunes the background everywhere). The "click to scatter" hint is
   home-only — in docked state the middle of the window is transcript, and a
   scatter hint there would be a lie. Scatter itself is a window-level
   `pointerdown` with a target denylist (composer, sidebar, transcript rows,
   panel, buttons, inputs, text): clicks that land on real empty space
   scatter; clicks on content select and scroll exactly as today. No
   `pointer-events` juggling on the canvas.
2. **Corner collisions.** The update pill owns the top-right corner; when it
   is visible, `app.js`'s update-pill render also toggles a body class that
   shifts the Tweaks opener down by the pill's height plus a gap. The hint is
   anchored inside `<main>` (not the window) so it never covers the
   sidebar's footer buttons, and it only exists in home state anyway.
3. **Glass displacement over a 60 fps backdrop.** Displacement stays only on
   the two small surfaces the brief already gives it — the composer and the
   masthead avatar (Tweaks elements are plain blur by the brief's own rule).
   A rolling frame-time watchdog (average frame budget exceeded for ~2 s)
   drops displacement to plain blur for the session via a body class. The CDP
   test pass includes a frame-budget check; blur-only fallback counts as
   done, a stuttering displacement does not.

## Left to the builder

- Exact easing constants and probe sub-positions are specified in the brief;
  any spot the brief is silent (e.g. trail colour alpha steps beyond the
  six listed) follows the nearest listed value.
- Population caps and cell-size clamps are taken as written; if the grid
  costs too much at 4K widths, DPR cap and cell clamp already bound it.
- Test plan: CDP live checks (canvas non-blank, zero console errors,
  greeting matches local hour, click scatters, tweaks open and persist,
  home centring, reduced-motion still), plus regression pins and
  `node --check`.
