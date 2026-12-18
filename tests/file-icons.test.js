const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/renderer/js/file-icons.js'), 'utf8');
assert(/adapted from Cult UI "File Icons"/.test(source), 'source credits Cult UI File Icons');
assert(/Copyright \(c\) 2023 Jordan-Gilliam/.test(source) && /MIT/.test(source), 'source keeps the MIT copyright');
assert(source.includes('cult-ui.com/docs/components/file-icons'), 'source links the component docs');

const context = { window: {}, console };
context.window.window = context.window;
context.window.globalThis = context.window;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'file-icons.js' });
const FileIcons = context.window.FileIcons;
assert.strictEqual(typeof FileIcons, 'function');

assert.strictEqual(FileIcons.extension('notes/Report.PDF'), 'pdf');
assert.strictEqual(FileIcons.extension('archive.tar.gz'), 'gz');
assert.strictEqual(FileIcons.extension('README'), '');
assert.strictEqual(FileIcons.extension('page.html?x=1'), 'html');
assert.strictEqual(FileIcons.kindForPath('docs/letter.pdf'), 'pdf');
assert.strictEqual(FileIcons.kindForPath('photo.PNG'), 'image');
assert.strictEqual(FileIcons.kindForPath('app.tsx'), 'code');
assert.strictEqual(FileIcons.kindForPath('styles.css'), 'css');
assert.strictEqual(FileIcons.kindForPath('data.json'), 'json');
assert.strictEqual(FileIcons.kindForPath('README.md'), 'markdown');
assert.strictEqual(FileIcons.kindForPath('index.html'), 'html');
assert.strictEqual(FileIcons.kindForPath('notes.txt'), 'text');
assert.strictEqual(FileIcons.kindForPath('mystery.xyz'), 'default');

const pdf = FileIcons.svgFor('letter.pdf');
assert(pdf.startsWith('<svg') && pdf.includes('file-icon-pdf') && pdf.includes('aria-hidden="true"'));
assert(pdf.includes('>PDF</text>'), 'PDF glyph carries its type label');
assert(FileIcons.svgFor('photo.jpg').includes('file-icon-image'));
assert(FileIcons.svgFor('unknown.xyz').includes('file-icon-default'));

console.log('PASS file icons');
