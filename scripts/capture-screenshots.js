'use strict';

// Captures the current Grauque desktop UI for the website and README.
// Run with: npx electron scripts/capture-screenshots.js
//
// Every screenshot uses seeded, local demo data and mocked IPC — no network
// requests, no API key, and no changes to the app's on-disk settings.

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

// Keep the output at 2x on every display so the committed assets stay sharp.
app.commandLine.appendSwitch('force-device-scale-factor', '2');

const rootDir = path.join(__dirname, '..');
const outputDir = path.join(rootDir, 'assets', 'screenshots');
fs.mkdirSync(outputDir, { recursive: true });

// Use a disposable profile so capturing never touches the real app's data.
const screenshotProfile = path.join(os.tmpdir(), 'grauque-screenshot-profile');
fs.rmSync(screenshotProfile, { recursive: true, force: true });
app.setPath('userData', screenshotProfile);

const demoNow = Date.now();

const settings = {
  apiKey: '',
  model: 'openai/gpt-oss-120b',
  temperature: 0.7,
  maxTokens: 4096,
  systemPrompt: '',
  enableDoubleOption: true,
  enableOptionSpace: true,
  enableMemory: true,
  webSearchEnabled: true,
  glyphAnimals: true,
  agentWorkspace: '',
  agentBrowser: 'default',
  memories: [
    'Majoring in Biochemistry & Computational Biology',
    'Prefers interactive recall quizzes with KaTeX formulas',
    'Study schedule: Final exam in 2 weeks'
  ],
  forgottenMemories: [],
  projects: [],
  activeProjectId: '',
  theme: 'dark'
};

function block(language, data) {
  return '```' + language + '\n' + JSON.stringify(data, null, 2) + '\n```';
}

const respirationQuiz = block('quiz-json', {
  title: 'Oxidative Phosphorylation',
  difficulty: 'Standard',
  questions: [
    {
      question: 'Which enzyme complex in the electron transport chain is also part of the Citric Acid (Krebs) Cycle?',
      options: [
        'Complex I (NADH dehydrogenase)',
        'Complex II (Succinate dehydrogenase)',
        'Complex III (Cytochrome bc1 complex)',
        'Complex IV (Cytochrome c oxidase)'
      ],
      answerIndex: 1,
      hint: 'It oxidizes succinate to fumarate.',
      explanation: 'Succinate dehydrogenase (Complex II) oxidizes succinate to fumarate while transferring electrons to FAD and ubiquinone.'
    },
    {
      question: 'What does 2,4-dinitrophenol (DNP) do to mitochondria?',
      options: [
        'Blocks Complex IV binding to O2',
        'Uncouples the proton gradient from ATP synthesis',
        'Inhibits ATP synthase directly',
        'Stops pyruvate transport'
      ],
      answerIndex: 1,
      hint: 'It carries protons across the inner membrane.',
      explanation: 'DNP is a lipid-soluble proton ionophore. It dissipates the proton gradient, so electron flow continues but energy is released as heat.'
    },
    {
      question: 'Using modern P/O ratios, how much ATP does one NADH yield?',
      options: ['1 ATP', '1.5 ATP', '2.5 ATP', '3 ATP'],
      answerIndex: 2,
      hint: 'FADH2 yields 1.5 ATP; NADH enters at Complex I.',
      explanation: 'NADH donates electrons at Complex I, pumping enough protons to drive roughly 2.5 ATP of synthesis.'
    },
    {
      question: 'Where does the proton gradient accumulate during chemiosmosis?',
      options: [
        'Mitochondrial matrix',
        'Intermembrane space',
        'Cytosol',
        'Outer mitochondrial membrane'
      ],
      answerIndex: 1,
      hint: 'Protons are pumped out of the matrix.',
      explanation: 'Complexes I, III, and IV pump protons from the matrix into the intermembrane space, building the electrochemical gradient.'
    },
    {
      question: 'What is the final electron acceptor in the electron transport chain?',
      options: ['NAD+', 'FAD', 'Oxygen', 'Water'],
      answerIndex: 2,
      hint: 'It binds electrons and protons at Complex IV.',
      explanation: 'Oxygen accepts electrons at Complex IV and combines with protons to form water.'
    }
  ]
});

const chemistryQuiz = block('quiz-json', {
  title: 'Basic Chemistry',
  difficulty: 'Standard',
  questions: [
    {
      question: 'Which type of bond involves the sharing of electron pairs between atoms?',
      options: ['Ionic', 'Covalent', 'Metallic', 'Hydrogen'],
      answerIndex: 1,
      hint: 'Think about equal sharing of valence electrons.',
      explanation: 'A covalent bond forms when two atoms share one or more pairs of electrons.'
    },
    {
      question: 'Which intermolecular force is strongest between water molecules?',
      options: ['London dispersion', 'Dipole–dipole', 'Hydrogen bonding', 'Ion–dipole'],
      answerIndex: 2,
      hint: 'It forms between O–H hydrogens and oxygen lone pairs.',
      explanation: 'Hydrogen bonding between O–H hydrogens and oxygen lone pairs gives water its unusually high boiling point.'
    },
    {
      question: 'What is the pH of a neutral aqueous solution at 25 °C?',
      options: ['5', '6', '7', '8'],
      answerIndex: 2,
      hint: 'Pure water sits in the middle of the scale.',
      explanation: 'At 25 °C, neutral water has [H+] = [OH−] = 10⁻⁷ M, so pH = 7.'
    },
    {
      question: 'How many moles are in 18 g of water (molar mass ≈ 18 g/mol)?',
      options: ['0.5 mol', '1.0 mol', '2.0 mol', '18 mol'],
      answerIndex: 1,
      hint: 'Divide mass by molar mass.',
      explanation: '18 g ÷ 18 g/mol = 1.0 mol of water.'
    },
    {
      question: "Which particle determines an element's identity?",
      options: ['Neutrons', 'Electrons', 'Protons', 'Photons'],
      answerIndex: 2,
      hint: 'It is the atomic number.',
      explanation: 'The number of protons (atomic number) defines which element an atom is.'
    }
  ]
});

const cellCycleDeck = block('flashcard-json', {
  title: 'Cell Cycle',
  subject: 'Cell Biology',
  cards: [
    {
      id: 1,
      front: 'What are the main phases of the eukaryotic cell cycle in order?',
      back: 'Interphase (G1, S, G2), mitosis (prophase, metaphase, anaphase, telophase), and cytokinesis.',
      category: 'High-yield'
    },
    {
      id: 2,
      front: 'What happens during S phase?',
      back: 'DNA is replicated so each daughter cell receives a complete genome.',
      category: 'Interphase'
    },
    {
      id: 3,
      front: 'Which checkpoint verifies DNA integrity before mitosis?',
      back: 'The G2/M checkpoint checks DNA replication and repairs damage before division.',
      category: 'Checkpoints'
    },
    {
      id: 4,
      front: 'What separates during anaphase?',
      back: 'Sister chromatids are pulled to opposite poles by the mitotic spindle.',
      category: 'Mitosis'
    },
    {
      id: 5,
      front: 'What is the role of cyclin–CDK complexes?',
      back: 'They phosphorylate target proteins to drive transitions between cell-cycle phases.',
      category: 'Regulation'
    },
    {
      id: 6,
      front: 'How does a cell exit the cycle into G0?',
      back: 'It leaves active division and enters a quiescent or differentiated state.',
      category: 'Regulation'
    }
  ]
});

const respirationScript = [
  'Welcome to your audio overview of cellular respiration.',
  'Every cell needs ATP, and most of it comes from three linked stages: glycolysis, the citric acid cycle, and oxidative phosphorylation.',
  'Glycolysis splits glucose in the cytoplasm and yields a small amount of ATP plus NADH.',
  'Inside the mitochondria, the citric acid cycle oxidizes acetyl groups and loads electron carriers.',
  'Those electrons travel down the electron transport chain, powering proton pumps that build a gradient across the inner membrane.',
  'Protons then flow back through ATP synthase, spinning it like a turbine to produce most of the cell\'s ATP.',
  'Oxygen waits at the end of the chain to accept electrons and form water.',
  'When oxygen is scarce, the chain stalls and cells fall back on fermentation.',
  'Remember the big picture: nutrients are oxidized, electrons fall to oxygen, and the released energy drives ATP synthesis.',
  'That is cellular respiration in one minute.'
].join(' ');

const heroAnswer = [
  '### Oxidative Phosphorylation',
  '',
  'Cells turn nutrient energy into ATP using electron carriers.',
  '',
  '- **Complexes I–IV** pass electrons toward oxygen.',
  '- Protons are pumped into the intermembrane space.',
  '- **ATP synthase** uses the gradient to make ATP.',
  '- Net: $\\mathrm{NADH} + \\mathrm{H}^+ + \\tfrac{1}{2}\\mathrm{O}_2 \\rightarrow \\mathrm{NAD}^+ + \\mathrm{H}_2\\mathrm{O}$'
].join('\n');

const mockConversations = [
  {
    id: 'demo-respiration',
    title: 'Cellular Respiration',
    pinned: true,
    updatedAt: demoNow - 10 * 60 * 1000,
    messages: [
      {
        role: 'user',
        content: 'Summarize the key points of this lecture on oxidative phosphorylation.',
        pdf: {
          title: 'Respiration_Lecture_08.pdf',
          totalPages: 24,
          wordCount: 8420
        },
        timestamp: demoNow - 7200000
      },
      {
        role: 'assistant',
        model: 'Grauque Max',
        reasoning: 'Reviewed 24 lecture pages on chemiosmosis and summarized the main steps of oxidative phosphorylation.',
        content: heroAnswer,
        metrics: { tokensPerSec: 312, elapsedSec: '0.9' },
        timestamp: demoNow - 7100000
      },
      {
        role: 'user',
        content: 'Now quiz me on oxidative phosphorylation to check what I remember.',
        timestamp: demoNow - 7000000
      },
      {
        role: 'assistant',
        model: 'Grauque Max',
        content: 'Quiz on Oxidative Phosphorylation is ready.\n\n' + respirationQuiz,
        metrics: { tokensPerSec: 298, elapsedSec: '1.2' },
        timestamp: demoNow - 6900000
      }
    ]
  },
  {
    id: 'demo-study',
    title: 'Cell Cycle & Mitosis',
    pinned: true,
    updatedAt: demoNow - 2 * 60 * 60 * 1000,
    messages: [
      {
        role: 'user',
        content: 'Make a flashcard deck for the cell cycle.',
        timestamp: demoNow - 7400000
      },
      {
        role: 'assistant',
        model: 'Grauque Max',
        content: cellCycleDeck,
        metrics: { tokensPerSec: 284, elapsedSec: '1.1' },
        timestamp: demoNow - 7300000
      },
      {
        role: 'user',
        content: 'Now give me a 1-minute audio overview of cellular respiration.',
        timestamp: demoNow - 7200000
      },
      {
        role: 'assistant',
        model: 'Grauque Max',
        isAudioOverview: true,
        audioTitle: 'Cellular Respiration',
        content: respirationScript,
        metrics: { tokensPerSec: 276, elapsedSec: '1.0' },
        timestamp: demoNow - 7100000
      }
    ]
  },
  {
    id: 'demo-chemistry',
    title: 'Basic Chemistry',
    pinned: false,
    updatedAt: demoNow - 4 * 60 * 60 * 1000,
    messages: [
      {
        role: 'user',
        content: 'Explain covalent vs ionic bonding in two short lines.',
        timestamp: demoNow - 9000000
      },
      {
        role: 'assistant',
        model: 'Grauque Max',
        reasoning: 'Kept the comparison focused on how electrons are shared or transferred.',
        content: '**Covalent bonds** share electron pairs between atoms.\n\n**Ionic bonds** transfer electrons from one atom to another.',
        metrics: { tokensPerSec: 304, elapsedSec: '0.6' },
        timestamp: demoNow - 8900000
      },
      {
        role: 'user',
        content: 'Quiz me on basic chemistry: bonding, acids and bases, and stoichiometry.',
        timestamp: demoNow - 8800000
      },
      {
        role: 'assistant',
        model: 'Grauque Max',
        content: 'Quiz on Basic Chemistry is ready.\n\n' + chemistryQuiz,
        metrics: { tokensPerSec: 291, elapsedSec: '1.0' },
        timestamp: demoNow - 8700000
      }
    ]
  },
  {
    id: 'demo-organic',
    title: 'Organic Chemistry II',
    pinned: false,
    updatedAt: demoNow - 86400000,
    messages: []
  },
  {
    id: 'demo-quantum',
    title: 'Quantum Harmonic Oscillator',
    pinned: false,
    updatedAt: demoNow - 172800000,
    messages: []
  }
];

ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:save', () => true);
ipcMain.handle('system:check-accessibility', () => true);
ipcMain.handle('system:open-accessibility-settings', () => true);
ipcMain.handle('system:request-mic-permission', () => ({ status: 'granted' }));
ipcMain.handle('system:open-external', () => true);
ipcMain.handle('system:open-path', () => ({ success: true }));
ipcMain.handle('clipboard:write-text', () => true);
ipcMain.handle('update:check', () => ({
  current: app.getVersion(),
  latest: app.getVersion(),
  state: 'latest',
  dev: false
}));
ipcMain.handle('update:install', () => ({ success: false }));
ipcMain.handle('skills:list', () => []);
ipcMain.handle('skills:match', () => null);
ipcMain.handle('web:search', () => []);
ipcMain.handle('groq:test-key', () => ({ success: false, error: 'Screenshot capture does not call Groq.' }));
ipcMain.handle('agent:detect-browsers', () => ({ ok: true, value: [] }));
ipcMain.handle('agent:pick-workspace', () => ({ ok: true, value: null }));
ipcMain.handle('agent:mkdir', () => ({ ok: true, value: true }));
ipcMain.handle('agent:reveal', () => ({ ok: true, value: true }));
ipcMain.handle('agent:open-file', () => ({ ok: true, value: true }));
ipcMain.handle('agent:read-file', () => ({ ok: false, error: { code: 'NO_WORKSPACE', message: 'No workspace in screenshots.' } }));
ipcMain.handle('pdf:pick-file', () => null);
ipcMain.handle('pdf:parse', () => ({ success: true, text: '', numPages: 24, wordCount: 8420 }));
ipcMain.handle('tts:synthesize', () => ({ success: false, error: 'Audio is not synthesized while capturing screenshots.' }));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function writeCapture(win, filename, expected) {
  const image = await win.webContents.capturePage();
  const size = image.getSize();
  if (expected && (size.width !== expected.width || size.height !== expected.height)) {
    throw new Error(`${filename}: expected ${expected.width}x${expected.height}, got ${size.width}x${size.height}`);
  }
  const target = path.join(outputDir, filename);
  fs.writeFileSync(target, image.toPNG());
  console.log(`[Capture] Saved ${filename} (${size.width}x${size.height})`);
}

async function captureHeroBanner() {
  const fileUrl = (relativePath) => pathToFileURL(path.join(rootDir, relativePath)).href;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  @font-face {
    font-family: "Geist";
    src: url("${fileUrl('assets/fonts/geist.woff2')}") format("woff2");
    font-weight: 100 900;
    font-style: normal;
  }
  @font-face {
    font-family: "Geist Mono";
    src: url("${fileUrl('assets/fonts/geistmono.woff2')}") format("woff2");
    font-weight: 100 900;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 980px; height: 260px; overflow: hidden; background: #0b0b0a; }
  body {
    color: #f0efe9;
    font-family: "Geist", sans-serif;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  .banner { display: flex; width: 980px; height: 260px; background: #0b0b0a; }
  .left {
    flex: 0 0 560px;
    width: 560px;
    padding: 32px 36px 0 48px;
    display: flex;
    flex-direction: column;
  }
  .brand { display: flex; align-items: center; gap: 14px; }
  .brand img { display: block; width: 50px; height: 50px; }
  .wordmark {
    font-size: 66px;
    font-weight: 580;
    line-height: 0.9;
    letter-spacing: -0.052em;
    color: #f0efe9;
  }
  .tagline {
    margin-top: 22px;
    max-width: 480px;
    font-size: 28px;
    font-weight: 520;
    line-height: 1.08;
    letter-spacing: -0.042em;
    color: #f0efe9;
  }
  .tagline .dot { color: #8fa2ff; }
  .meta {
    margin-top: auto;
    margin-bottom: 26px;
    padding-top: 11px;
    border-top: 1px solid #242421;
    display: flex;
    align-items: center;
    gap: 13px;
    font-family: "Geist Mono", monospace;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.005em;
    color: #9b9a92;
    white-space: nowrap;
  }
  .meta span + span { padding-left: 13px; border-left: 1px solid #242421; }
  .right {
    flex: 1;
    background: #111110;
    border-left: 1px solid #242421;
    padding: 15px 40px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .shot {
    width: 340px;
    aspect-ratio: 2880 / 1762;
    border: 1px solid #383833;
    background: #06070c;
    overflow: hidden;
  }
  .shot img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .caption {
    width: 340px;
    margin-top: 7px;
    display: flex;
    gap: 9px;
    align-items: baseline;
    font-family: "Geist Mono", monospace;
    font-size: 10.5px;
    letter-spacing: 0.005em;
    color: #817f78;
    white-space: nowrap;
  }
  .caption b { font-weight: 500; color: #9b9a92; }
</style>
</head>
<body>
  <div class="banner">
    <div class="left">
      <div class="brand">
        <img src="${fileUrl('src/renderer/assets/icon.png')}" alt="">
        <span class="wordmark">Grauque</span>
      </div>
      <div class="tagline">The assistant your Mac deserves<span class="dot">.</span></div>
      <div class="meta">
        <span>macOS 11+</span>
        <span>Apple silicon &amp; Intel</span>
        <span>Local-first</span>
        <span>Built with Groq</span>
      </div>
    </div>
    <div class="right">
      <div class="shot">
        <img src="${fileUrl('assets/screenshots/grauque-chat.png')}" alt="">
      </div>
      <div class="caption"><b>FIG. 01</b><span>Chat, quiz panel, and study tools.</span></div>
    </div>
  </div>
</body>
</html>`;
  const tempHtml = path.join(os.tmpdir(), `grauque-hero-${process.pid}.html`);
  fs.writeFileSync(tempHtml, html);
  const heroWin = new BrowserWindow({
    width: 980,
    height: 260,
    useContentSize: true,
    frame: false,
    show: false,
    backgroundColor: '#0b0b0a',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  try {
    await heroWin.loadFile(tempHtml);
    await heroWin.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    await wait(300);
    await writeCapture(heroWin, 'grauque-hero.png', { width: 1960, height: 520 });
  } finally {
    if (!heroWin.isDestroyed()) heroWin.destroy();
    try { fs.unlinkSync(tempHtml); } catch (_) { /* ignore */ }
  }
}

async function main() {
  const win = new BrowserWindow({
    width: 1440,
    height: 881,
    useContentSize: true,
    show: false,
    backgroundColor: '#06070c',
    webPreferences: {
      preload: path.join(rootDir, 'src/main/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.webContents.on('preload-error', (_event, _preloadPath, error) => {
    console.error('[Capture] Preload failed:', error);
  });
  win.webContents.on('console-message', (_event, level, message) => {
    if (level >= 2 && !/Electron Security Warning/.test(message)) {
      console.error('[Renderer]', message);
    }
  });

  await win.loadFile(path.join(rootDir, 'src/renderer/index.html'));
  await wait(900);

  await win.webContents.executeJavaScript(`
    (async () => {
      await document.fonts.ready;
      const mockData = ${JSON.stringify(mockConversations)};
      localStorage.setItem('grauque_conversations', JSON.stringify(mockData));
      localStorage.removeItem('grauque_quiz_state');
      localStorage.removeItem('grauque_deck_state');
      localStorage.removeItem('grauque_drafts');
      window.app.conversations = mockData;
      window.app.closeQuizPanel();
      window.app.renderHistoryList();
      window.app.memoryManager.updateMemoryBadge();
      window.app.renderProjectsList();
      return true;
    })();
  `);

  const openConversation = async (id) => {
    await win.webContents.executeJavaScript(`
      (() => {
        window.app.closeQuizPanel();
        window.app.setActiveConversation(${JSON.stringify(id)});
        return true;
      })();
    `);
    await wait(450);
  };

  const scrollMessages = async (expression) => {
    await win.webContents.executeJavaScript(`
      (() => {
        const container = document.getElementById('messages-container');
        if (!container) return false;
        ${expression}
        return true;
      })();
    `);
    await wait(200);
  };

  // 1. Hero: PDF chat, grounded answer, and an open quiz beside it.
  await openConversation('demo-respiration');
  await win.webContents.executeJavaScript(`
    (async () => {
      const chat = window.app.conversations.find(c => c.id === 'demo-respiration');
      const quizData = window.app.quizManager.extractQuizData(chat.messages[3].content);
      window.app.openQuizPanel(quizData);
      await new Promise(r => setTimeout(r, 550));
      const firstCard = document.querySelector('#quiz-panel-body .quiz-q-card');
      const choice = firstCard ? firstCard.querySelectorAll('.quiz-opt-btn')[1] : null;
      if (choice) choice.click();
      await new Promise(r => setTimeout(r, 300));
      const container = document.getElementById('messages-container');
      if (container) container.scrollTop = 0;
      return true;
    })();
  `);
  await wait(500);
  await writeCapture(win, 'grauque-chat.png', { width: 2880, height: 1762 });

  // 2. Quiz: an in-progress basic chemistry quiz with one right and one wrong answer.
  await openConversation('demo-chemistry');
  await win.webContents.executeJavaScript(`
    (async () => {
      const chat = window.app.conversations.find(c => c.id === 'demo-chemistry');
      const quizData = window.app.quizManager.extractQuizData(chat.messages[3].content);
      window.app.openQuizPanel(quizData);
      await new Promise(r => setTimeout(r, 550));
      let card = document.querySelector('#quiz-panel-body .quiz-q-card');
      if (card) card.querySelectorAll('.quiz-opt-btn')[1].click();
      await new Promise(r => setTimeout(r, 180));
      card = document.querySelector('#quiz-panel-body .quiz-q-card');
      const next = card ? card.querySelector('.quiz-step-btn.primary') : null;
      if (next) next.click();
      await new Promise(r => setTimeout(r, 180));
      card = document.querySelector('#quiz-panel-body .quiz-q-card');
      if (card) card.querySelectorAll('.quiz-opt-btn')[0].click();
      await new Promise(r => setTimeout(r, 250));
      const container = document.getElementById('messages-container');
      if (container) container.scrollTop = 0;
      return true;
    })();
  `);
  await wait(500);
  await writeCapture(win, 'grauque-quiz.png', { width: 2880, height: 1762 });

  // 3. Study: flashcard deck and narrated Audio Overview in one chat.
  await openConversation('demo-study');
  await win.webContents.executeJavaScript(`
    (async () => {
      const container = document.getElementById('messages-container');
      const deck = document.querySelector('.flashcard-deck-widget');
      // The deck is generated from a structured flashcard block; the raw block
      // is not meant to appear as a code artifact underneath the widget.
      document.querySelectorAll('.message-row.assistant .code-launcher').forEach(el => el.remove());
      // Hover toolbars are invisible until hover, but still reserve height. For
      // this still, collapse them so the deck and the player fit in one frame.
      const style = document.createElement('style');
      style.textContent = '.message-row .user-actions-bar, .message-row .assistant-actions-bar { display: none !important; }';
      document.head.appendChild(style);
      if (container && deck) {
        const offset = deck.getBoundingClientRect().top - container.getBoundingClientRect().top;
        container.scrollTop += offset - 20;
      }
      return true;
    })();
  `);
  await wait(500);
  await writeCapture(win, 'grauque-study.png', { width: 2880, height: 1762 });

  // 4. Quick prompt — double-tap Option command bar.
  const quickWin = new BrowserWindow({
    width: 760,
    height: 272,
    useContentSize: true,
    frame: false,
    show: false,
    backgroundColor: '#0b0b0c',
    webPreferences: {
      preload: path.join(rootDir, 'src/main/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  await quickWin.loadFile(path.join(rootDir, 'src/renderer/quick-prompt.html'));
  await quickWin.webContents.executeJavaScript(`
    (async () => {
      await document.fonts.ready;
      document.body.style.padding = '30px';
      const input = document.getElementById('prompt-input');
      if (input) {
        input.value = 'Quiz me on oxidative phosphorylation';
        input.blur();
      }
      return true;
    })();
  `);
  await wait(700);
  await writeCapture(quickWin, 'grauque-quick-prompt.png', { width: 1520, height: 544 });

  // 5. README banner — editorial lockup with the current app capture.
  await captureHeroBanner();

  win.destroy();
  quickWin.destroy();
}

app.whenReady()
  .then(main)
  .then(() => app.quit())
  .catch((error) => {
    console.error('[Capture] Failed:', error);
    app.exit(1);
  });
