const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/js/groq-client.js'), 'utf8');
const sandbox = { window: {}, console };
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const GroqClient = sandbox.window.GroqClient;

function makePages(count, charsPerPage = 3000) {
  const pages = [];
  for (let i = 1; i <= count; i++) {
    const filler = 'Photosynthesis converts light energy into chemical energy. '.repeat(
      Math.ceil(charsPerPage / 58)
    );
    pages.push(`--- PAGE ${i} ---\n${filler}\nUnique marker longdoc${i}.`);
  }
  return pages.join('\n\n');
}

const client = new GroqClient(() => ({}));

// Short documents are sent whole.
const shortText = '--- PAGE 1 ---\nDummy PDF file';
assert.strictEqual(client.selectDocumentContext({ text: shortText }, 'What is this?'), shortText);

// Long documents keep the page the user asked about.
const longText = makePages(20);
const asked = client.selectDocumentContext(
  { text: longText },
  'Which page has the unique marker longdoc20?'
);
assert(asked.includes('longdoc20'), 'asked-about page must be included');
assert(asked.length < 18000, `context must stay compact, got ${asked.length}`);
assert(asked.includes('PAGE 20'), 'page marker preserved');
assert(!asked.includes('longdoc11'), 'unrelated pages should not all be sent');

// Multiple page references are all honored.
const twoPages = client.selectDocumentContext(
  { text: longText },
  'List the unique markers on pages 3 and 17, comma separated.'
);
assert(twoPages.includes('longdoc3'), 'first named page included');
assert(twoPages.includes('longdoc17'), 'second named page included');

// A summary request gets spread-out coverage rather than only page 1.
const summary = client.selectDocumentContext(
  { text: longText },
  'Summarize the whole document in three bullets.'
);
assert(summary.includes('PAGE 1'), 'first page included');
assert(summary.length < 18000, 'summary context stays compact');
const sampled = [5, 10, 15, 20].filter((page) => summary.includes(`PAGE ${page}`));
assert(sampled.length >= 2, `summary should sample later pages, got ${sampled.join(',')}`);

// A single oversized page still yields usable context.
const giant = '--- PAGE 1 ---\n' + 'word '.repeat(5000) + '\n--- PAGE 2 ---\nShort page.';
const giantContext = client.selectDocumentContext({ text: giant }, 'What is on this page?');
assert(giantContext.length > 1000, 'oversized page keeps content');
assert(giantContext.length <= 16000, 'oversized page stays within budget');

console.log('PASS PDF long-document context');
