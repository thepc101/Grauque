const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/renderer/js/glyph-core.js'), 'utf8');

// Classic script: loads against a bare window, no DOM.
const ctx = { window: {}, console };
ctx.globalThis = ctx;
ctx.localStorage = {
  getItem: () => { throw new Error('storage blocked'); },
  setItem: () => { throw new Error('storage blocked'); }
};
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'glyph-core.js' });
const G = ctx.window.GlyphCore;

assert(G, 'GlyphCore loads without DOM');

// Cell math (brief §6): 1440 wide, detail 1.3 → 9 × 13 px cells.
// (Scalar comparisons: vm-realm objects fail cross-realm deepStrictEqual.)
assert(G.cellSize(1440, 1.3).cw === 9 && G.cellSize(1440, 1.3).ch === 13, 'cell size at reference width');
assert(G.cellSize(200, 1.3).cw === 5 && G.cellSize(200, 1.3).ch === 7, 'cell width clamps low');
assert(G.cellSize(4000, 1.3).cw <= 24, 'cell width clamps high');

// Population (brief §7).
const moth = G.SPECIES.moth;
const target = G.populationTarget(1440, 900, 160, moth, 1);
assert(target >= 1 && target <= 200 && Number.isInteger(target), 'population target is a clamped integer');
assert(G.populationTarget(1440, 900, 160, moth, 4) > target, 'density raises the target');

// Colour math.
const eq = (a, b) => a.length === 3 && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
assert(eq(G.hueRotate([100, 150, 200], 0), [100, 150, 200]), 'hue 0 is identity');
const turned = G.hueRotate([100, 150, 200], 120);
assert(turned.some((c, i) => Math.abs(c - [100, 150, 200][i]) > 8), 'hue 120 changes the colour');
const lum = (rgb) => 0.213 * rgb[0] + 0.715 * rgb[1] + 0.072 * rgb[2];
// Small angles keep muted colours in gamut, where luminance preservation
// is exact (out-of-gamut results must clamp — inherent to RGB hue rotation).
const muted = [120, 130, 140];
const mutedTurn = G.hueRotate(muted, 15);
assert(Math.abs(lum(mutedTurn) - lum(muted)) / lum(muted) < 0.02, 'hue rotation preserves luminance in gamut');
assert(eq(G.mix([6, 7, 12], [200, 100, 50], 1), [6, 7, 12]), 'mix at 1 is the background');
assert(eq(G.mix([6, 7, 12], [200, 100, 50], 0), [200, 100, 50]), 'mix at 0 is the colour');
const half = G.mix([6, 7, 12], [200, 100, 50], 0.5);
assert(half[0] > 6 && half[0] < 200, 'mix at 0.5 lands between');
assert(G.luminance([255, 255, 255]) > G.luminance([0, 0, 0]), 'luminance orders brightness');

// Stable hashing.
assert(G.hash2(3, 7) === G.hash2(3, 7), 'hash2 is stable');
assert(G.hash3(3, 7, 9) === G.hash3(3, 7, 9), 'hash3 is stable');
assert(G.hash2(3, 7) !== G.hash2(7, 3), 'hash arguments matter');
assert(G.hash2(3, 7) >= 0 && G.hash2(3, 7) < 1, 'hash returns a unit float');

// Glyph ramps (brief §6 kind table).
const plain = '.:;+=*%#';
assert(plain.includes(G.glyphFor('Plain', 0.9, 0)), 'bright Plain cells take light glyphs');
assert(plain.includes(G.glyphFor('Plain', 0.05, 0)), 'dark Plain cells take dense glyphs');
assert('#%@'.includes(G.glyphFor('Dark', 0.5, 0)), 'Dark uses its own ramp');
assert('o*'.includes(G.glyphFor('Light', 0.5, 0)), 'Light uses its own ramp');
assert('8#@'.includes(G.glyphFor('Fur', 0.5, 0)), 'Fur uses its own ramp');
assert('.:*'.includes(G.glyphFor('Bright', 0.5, 0)), 'Bright uses its own ramp');
assert('.:+*'.includes(G.glyphFor('Line', 0.5, 0)), 'Line uses its own ramp');
assert('.:;+=*%#'.includes(G.glyphFor('Soft', 0.5, 0)), 'Soft uses the plain ramp');

// Seven species with the brief's §8 tuning.
const keys = Object.keys(G.SPECIES);
assert(keys.sort().join(',') === 'eagle,flyingfish,moth,owl,rabbit,squid,turtle', 'all seven species');
for (const key of keys) {
  const s = G.SPECIES[key];
  assert(s.label && s.scale > 0 && s.area > 0 && s.speed > 0 && Array.isArray(s.trailColor), key + ' carries its species constants');
}
const trailEq = (actual, expected) => eq(actual, expected);
assert(trailEq(G.SPECIES.moth.trailColor, [255, 196, 156]), 'moth trail colour');
assert(trailEq(G.SPECIES.rabbit.trailColor, [226, 190, 168]), 'rabbit trail colour');
assert(trailEq(G.SPECIES.turtle.trailColor, [110, 200, 186]), 'turtle trail colour');
assert(trailEq(G.SPECIES.squid.trailColor, [255, 140, 196]), 'squid trail colour');
assert(trailEq(G.SPECIES.owl.trailColor, [236, 212, 170]), 'owl trail colour');
assert(trailEq(G.SPECIES.flyingfish.trailColor, [120, 214, 226]), 'flying fish trail colour');
assert(trailEq(G.SPECIES.eagle.trailColor, [200, 204, 226]), 'eagle trail colour');

const d = (key) => Object.assign({}, G.SHARED_DEFAULTS, G.SPECIES[key].defaults);
assert(d('moth').flutter === 0 && d('moth').glide === 2.75 && d('moth').flapRate === 1, 'moth flight defaults');
assert(d('rabbit').scare === 0.6 && d('rabbit').burst === 1 && d('rabbit').pause === 1, 'rabbit hopping defaults');
assert(d('turtle').meander === 0.4 && d('turtle').foodRange === undefined, 'turtle defaults');
assert(d('squid').pulseRate === 1 && d('squid').pulsePower === 1 && d('squid').armLength === 1, 'squid defaults');
assert(d('owl').hover === 1.3 && d('owl').cruising === 0.5 && d('owl').swoopSpeed === 1.3, 'owl defaults');
assert(d('flyingfish').howOften === 1 && d('flyingfish').leapLength === 0.6 && d('flyingfish').leapHeight === 1, 'flying fish defaults');
assert(d('eagle').wingbeat === 0.85 && d('eagle').glide === 1.6 && d('eagle').foldingFlap === false, 'eagle defaults');
assert(d('moth').fog === 0.75, 'unlisted moth fog falls back to shared');

// Groups (brief §9) — joined strings, again avoiding cross-realm deep equal.
const rows = (s, name) => (G.SPECIES[s].groups.find((g) => g.name === name) || { rows: [] }).rows.map((r) => r.label).join(',');
assert(rows('moth', 'Flight') === 'Flutter,Glide,Flap rate', 'moth Flight rows');
assert(rows('rabbit', 'Hopping') === 'Burst length,Pause length,Hop speed,Scare', 'rabbit rows');
assert(rows('turtle', 'Swimming') === 'Meander,Flipper beat', 'turtle swimming rows');
assert(rows('turtle', 'Feeding').length === 0, 'turtle feeding rows are gone with scatter');
assert(rows('squid', 'Swimming') === 'Pulse rate,Pulse power,Pulse glow,Arm length', 'squid rows');
assert(rows('owl', 'Flight') === 'Hover time,Cruising,Swoop speed,Wingbeat', 'owl rows');
assert(rows('flyingfish', 'Leaping') === 'How often,Leap length,Leap height', 'flying fish rows');
assert(rows('eagle', 'Flight') === 'Wingbeat,Glide,Folding flap', 'eagle rows');
const movement = G.COMMON_GROUPS.movement.rows.map((r) => r.label).join(',');
assert(['Density', 'Corner to corner', 'Direction', 'Speed', 'Sway', 'Spread', 'Size', 'Farthest depth', 'Far bias', 'Hold course', 'Separation']
  .every((label) => movement.includes(label)), 'movement group rows');
const look = G.COMMON_GROUPS.look.rows.map((r) => r.label).join(',');
assert(['Hue shift', 'Trail', 'Trail fade', 'Grid', 'ASCII detail']
  .every((label) => look.includes(label)), 'look group rows');
const glassRows = G.COMMON_GROUPS.glass.rows.map((r) => r.label).join(',');
assert(['Blur', 'Refraction', 'Ripple', 'Tint', 'Edge', 'Corner radius', 'Width']
  .every((label) => glassRows.includes(label)), 'chat glass rows');
const glassDefault = (label) => G.COMMON_GROUPS.glass.rows.find((r) => r.label === label).value;
assert(glassDefault('Blur') === 3.5 && glassDefault('Refraction') === 40 && glassDefault('Ripple') === 0.007 &&
  glassDefault('Tint') === 0 && glassDefault('Edge') === 0.55 && glassDefault('Corner radius') === 24 &&
  glassDefault('Width') === 720, 'chat glass defaults');
assert(G.SPECIES.squid.hideShimmer === true && G.SPECIES.owl.hideShimmer === true, 'squid and owl hide shimmer');
assert(G.SPECIES.flyingfish.hideHoldCourse === true, 'flying fish hides hold course');
assert(G.SPECIES.eagle.groups.find((g) => g.name === 'Flight').rows.find((r) => r.label === 'Folding flap').type === 'toggle', 'folding flap is a toggle');

// Storage blocked still works.
assert.strictEqual(G.storageGet('never-written', 'fallback'), 'fallback', 'storageGet survives a throwing store');
assert.doesNotThrow(() => G.storageSet('k', { a: 1 }), 'storageSet never throws');

// Random species pick is one of the seven.
assert(keys.includes(G.pickSpecies()), 'random species is valid');

// 30 fps pacer: jitter tolerance, no catch-up bursts.
const pacer = G.createPacer(1000 / 30, 4);
pacer.reset(0);
assert(pacer.due(0), 'first frame renders immediately');
assert(!pacer.due(16), 'half a frame early is skipped');
assert(pacer.due(32), 'a one-vsync-early deadline still renders');
pacer.reset(0);
assert(pacer.due(0), 'reset renders immediately');
assert(pacer.due(100), 'a late frame renders once');
assert(!pacer.due(101), 'a late frame does not start a catch-up burst');
const pstats = pacer.stats(200);
assert(pstats.targetFps === 30, 'pacer reports 30 fps target');
assert(pstats.dropped >= 1, 'pacer counts dropped deadlines');

console.log('glyph-core: ok');
