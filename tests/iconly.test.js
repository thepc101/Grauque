const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/iconly.js'), 'utf8');

// Provenance + credit for the Iconly free set.
assert(/Iconly Pro/.test(source) && source.includes('https://iconly.pro'), 'source credits Iconly Pro');
assert(source.includes('web.iconly.pro/?is_free=1'), 'source records the free Iconly web app');
assert(source.includes('Outline') && source.includes('10592'), 'source records the Outline set and the Light earth glyph');
assert(source.includes('licensing-guide'), 'source links Iconly licensing guidance');

const context = { window: {}, console };
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'iconly.js' });
const Iconly = context.window.Iconly;
assert.strictEqual(typeof Iconly, 'function');

const names = Iconly.names();
assert(names.length >= 45, `Iconly registry has a useful set (${names.length})`);
for (const required of [
  'search', 'setting', 'home', 'folder', 'edit', 'edit-square', 'delete', 'download',
  'send', 'voice', 'earth', 'plus', 'chevron-down', 'chevron-left', 'chevron-right',
  'arrow-left', 'arrow-right', 'arrow-down', 'bookmark', 'tick-square', 'close-square',
  'show', 'hide', 'chat', 'work', 'star', 'info-square', 'document', 'more-square', 'swap'
]) {
  assert.strictEqual(Iconly.has(required), true, `registry has ${required}`);
}
assert.strictEqual(Iconly.has('does-not-exist'), false);
assert.strictEqual(Iconly.label('search'), 'Search');
assert.strictEqual(Iconly.label('earth'), 'Earth');

// Every glyph is an inline currentColor path set — never a dark-only plate.
for (const name of names) {
  const inner = Iconly.inner(name);
  assert(inner.length > 30 && /<(path|circle|rect|g)\b/.test(inner), `${name} has vector markup`);
  assert(!inner.includes('<svg'), `${name} is stored as inner markup`);
  assert(!/#000(?:000)?\b|stroke="black"|fill="black"/i.test(inner), `${name} follows currentColor`);
  assert(!inner.includes('<script'), `${name} stays inert`);
}

// Generator output.
const svg = Iconly.svg('search', { size: 16 });
assert(svg.startsWith('<svg class="iconly-icon"') && svg.includes('width="16" height="16"') && svg.includes('viewBox="0 0 24 24"'), 'default SVG wrapper is correct');
assert(svg.includes('fill="none"') && svg.includes('aria-hidden="true"') && svg.includes('focusable="false"'), 'decorative SVG attributes are present');
assert(svg.includes('<path'), 'SVG includes the Iconly path data');
const labelled = Iconly.svg('send', { size: 20, className: 'send-glyph', ariaLabel: 'Send message', id: 'send-icon', style: 'color: red' });
assert(labelled.includes('class="iconly-icon send-glyph"') && labelled.includes('id="send-icon"'), 'options apply class + id');
assert(labelled.includes('role="img" aria-label="Send message"') && !labelled.includes('aria-hidden="true"'), 'ariaLabel makes it an img');
assert(labelled.includes('width="20" height="20"') && labelled.includes('style="color: red"'), 'size + style apply');
const fallback = Iconly.svg('missing-icon', { size: 14 });
assert(fallback.includes(Iconly.inner('document')), 'unknown names fall back to the document glyph');

// Static mount hydrates placeholders and ignores unknown names.
const hydrated = [
  (() => {
    const node = {
      attrs: { 'data-iconly': 'setting' },
      innerHTML: '',
      added: [],
      classList: { add(name) { node.added.push(name); } },
      getAttribute(name) { return this.attrs[name]; },
      setAttribute(name, value) { this.attrs[name] = value; }
    };
    return node;
  })(),
  {
    attrs: { 'data-iconly': 'not-a-real-icon' },
    innerHTML: '',
    classList: { add() {} },
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = value; }
  }
];
const mounted = Iconly.mount({ querySelectorAll: () => hydrated });
assert.strictEqual(mounted, 1, 'only known icons hydrate');
assert(hydrated[0].innerHTML.length > 30 && hydrated[0].added.includes('iconly-icon'), 'placeholder receives icon markup');
assert.strictEqual(hydrated[0].attrs['data-iconly-ready'], 'true');
assert.strictEqual(hydrated[1].innerHTML, '', 'unknown placeholder stays empty');

// Every icon reference in the app resolves to a registry entry.
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const staticRefs = [...html.matchAll(/data-iconly="([^"]+)"/g)].map((match) => match[1]);
assert(staticRefs.length >= 35, 'static markup uses Iconly across the shell');
assert(staticRefs.every((name) => Iconly.has(name)), 'all static data-iconly names exist');
for (const file of [
  'src/renderer/js/app.js',
  'src/renderer/js/quiz-manager.js',
  'src/renderer/js/student-studio.js',
  'src/renderer/js/memory-manager.js'
]) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const refs = [...text.matchAll(/Iconly\.svg\('([^']+)'/g)].map((match) => match[1]);
  assert(refs.length > 0, `${file} uses Iconly`);
  assert(refs.every((name) => Iconly.has(name)), `${file} references only real Iconly glyphs`);
}
assert(html.includes('js/iconly.js') && html.indexOf('js/iconly.js') < html.indexOf('js/app.js'), 'icon registry loads before app');

console.log('PASS iconly icons');
