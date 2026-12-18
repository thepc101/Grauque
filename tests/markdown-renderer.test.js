const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const MarkdownIt = require('markdown-it');

const root = path.resolve(__dirname, '..');
const context = {
  window: {
    markdownit: (options) => new MarkdownIt(options)
  },
  console
};
context.window.window = context.window;
vm.createContext(context);
vm.runInContext(
  fs.readFileSync(path.join(root, 'src/renderer/js/markdown-renderer.js'), 'utf8'),
  context,
  { filename: 'markdown-renderer.js' }
);

const MarkdownRenderer = context.window.MarkdownRenderer;
assert.strictEqual(typeof MarkdownRenderer, 'function', 'renderer class loads');
const renderer = new MarkdownRenderer();

// Fence info strings come from model output: the highlight wrapper must not
// let quotes or tags escape into the language label or <pre> class attribute.
const malicious = '```"><img src=x onerror=alert(1)\nconst x = 1;\n```';
const html = renderer.render(malicious);
assert(!/<img/i.test(html), 'fence language cannot inject HTML');
assert(html.includes('language-&quot;&gt;&lt;img'), 'language attribute is escaped');
assert(html.includes('&quot;&gt;&lt;IMG'), 'language label is escaped');

// Normal fences still produce copyable highlighted code blocks.
const normal = renderer.render('```javascript\nconst answer = 42;\n```');
assert(normal.includes('code-block-container'), 'normal fence renders a code block');
assert(normal.includes('language-javascript'), 'normal language class is kept');
assert(normal.includes('JAVASCRIPT'), 'language label is shown uppercase');

console.log('PASS markdown renderer');
