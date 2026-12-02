<p align="center">
  <img src="build/icon.png" width="96" height="96" alt="Grauque Logo" style="border-radius: 22px;" />
</p>

<h1 align="center">Grauque</h1>

<p align="center">
  <strong>A pristine Groq-powered assistant for your Mac.</strong><br>
  Ask anything. Skills, MCP tools, local web search, and instant study tools — all built in, none of them in a menu.
</p>

<p align="center">
  <a href="https://github.com/thepc101/Grauque/releases/latest"><img src="https://img.shields.io/github/v/release/thepc101/Grauque?style=for-the-badge&label=Latest%20Release&color=F4F4F5&logo=github" alt="Latest Release" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-black?logo=apple" alt="macOS Apple Silicon and Intel" />
  <img src="https://img.shields.io/badge/Engine-Groq%20LPU-f55036?logo=speedtest&logoColor=white" alt="Groq Inference" />
  <img src="https://img.shields.io/badge/Skills-Auto--matched-F4F4F5" alt="Skills" />
  <img src="https://img.shields.io/badge/Tools-MCP%20client-3d6fb4" alt="MCP" />
  <img src="https://img.shields.io/badge/Search-Local%2C%20key--free-10a37f" alt="Local search" />
  <img src="https://img.shields.io/badge/Math-KaTeX-3298dc" alt="KaTeX" />
  <img src="https://img.shields.io/badge/Status%20orbs-thinkingorbs.com-8b8b93" alt="Thinking Orbs" />
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License MIT" />
</p>

---

## Visual showcase

<p align="center">
  <img src="assets/screenshots/grauque-main.png" width="880" alt="Grauque chat with an interactive quiz and KaTeX formulas" style="border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,0.6);" />
</p>

<p align="center"><em>Chat on a near-black canvas. Quizzes, flashcards and audio briefings render themselves the moment Grauque answers — no menus, no setup.</em></p>

<p align="center">
  <img src="assets/screenshots/grauque-study-suite.png" width="880" alt="Flashcard deck and audio overview widgets" style="border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,0.6);" />
</p>

<p align="center"><em>Study tools that appear on their own: a flashcard runner with spaced-repetition ratings and a spoken audio briefing.</em></p>

<p align="center">
  <img src="assets/screenshots/grauque-quick-prompt.png" width="520" alt="The double-tap Option quick prompt" style="border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,0.6);" />
</p>

<p align="center"><em>Tap ⌥ twice from anywhere in macOS. A quiet command bar, an idle orb, your question.</em></p>

---

## Why Grauque

Most AI apps bury their best features behind buttons, menus and chrome. Grauque takes the opposite bet: you type what you want in plain language, and everything else happens on its own.

- **Skills, matched from what you type.** Say "quiz me on the French Revolution" and an interactive quiz appears — immediately, with no preamble and no code. The same goes for flashcards, study guides, audio briefings, step-by-step tutoring and plain-language explanations. Every behavior is a markdown skill file you can inspect, edit, or extend in `~/Library/Application Support/Grauque/skills/`.
- **MCP, done properly.** Drop a JSON config into Settings and Grauque connects to any Model Context Protocol server — local or remote. Their tools are discovered automatically and called for you mid-answer through Groq's tool-calling, with a live orb showing what's running.
- **Local web search, only when asked.** Ask Grauque to search and it queries open endpoints directly from your Mac — no search API, no third-party key — reads the top pages, and answers with numbered citations. If you didn't ask, it stays out of the way.
- **Answers that don't cut off.** Generous output budgets sized to the task, and a one-click Continue that finishes any response the model left short — merged back into the original answer so quizzes and JSON always render complete.
- **A premium Mac feel.** One near-black surface, hairline borders, native SF Pro type, and a single living [Thinking Orb](https://thinkingorbs.com) as the only moving element. Crisp at 60fps because there's nothing heavy in the way.

---

## The model line-up

| Name | Underlying Groq model | Best at |
| :--- | :--- | :--- |
| **Grauque Max** | `openai/gpt-oss-120b` | Reasoning, document analysis, everyday default |
| **Grauque Image** | `qwen/qwen3.8-27b` | Photos, screenshots, diagrams, handwriting |
| **Grauque Medium** | `openai/gpt-oss-20b` | Fast conversational answers and code |
| **Grauque Low** | `allam-2-7b` | Lightweight lookups |

Voice dictation runs on Groq's `whisper-large-v3-turbo`. Attach an image and Grauque switches to the vision model automatically.

---

## Installation

1. Download the latest release: **[Grauque releases](https://github.com/thepc101/Grauque/releases/latest)** — pick **Apple Silicon** (`arm64`) or **Intel** (`x64`).
2. Open the DMG and drag **Grauque** into **Applications**.
3. Launch Grauque and open **Settings** (`⌘,`) to paste your free Groq API key from [console.groq.com/keys](https://console.groq.com/keys).

> **macOS accessibility permission:** to summon Grauque from anywhere with a double-tap of `⌥`, grant access in **System Settings → Privacy & Security → Accessibility** when prompted. The `⌥Space` fallback works without it.

---

## Keyboard shortcuts

| Shortcut | Action |
| :--- | :--- |
| **`⌥ ⌥`** *(double-tap Option)* | Summon the quick prompt from anywhere in macOS |
| **`⌥ Space`** | Universal fallback shortcut |
| **`⌘ K`** | New chat |
| **`⌘ B`** | Toggle the sidebar |
| **`⌘ ,`** | Settings |
| **`Enter`** | Send · **`Shift + Enter`** new line |
| **`Space` / `←` / `→`** | Flip / navigate flashcards |

---

## Configuring MCP

Settings → **MCP servers** takes a JSON array. Local servers run a command; remote ones use a URL.

```json
[
  { "name": "filesystem", "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "~/Documents"] },
  { "name": "fetch", "url": "https://your-server.example/mcp" }
]
```

Grauque connects on launch, lists each server's tools, and can call them while answering. The Settings page shows how many servers and tools are live.

## Writing your own skills

A skill is a markdown file with a small header:

```markdown
---
name: Travel planner
triggers: plan (my )?trip|itinerary for
description: Draft day-by-day travel itineraries.
---

How to handle these requests…
```

Drop it in `~/Library/Application Support/Grauque/skills/` and it appears in Settings under **Skills** immediately — matched automatically from what you type, with your files overriding the built-ins of the same name.

---

## Building from source

Requires macOS with Xcode Command Line Tools, and Node 18+.

```bash
git clone https://github.com/thepc101/Grauque.git
cd Grauque
npm install
npm run compile-helper   # universal (x86_64 + arm64) native helpers
npm start                # run it
npm run dist             # build Apple Silicon + Intel DMGs
node scripts/generate-icon.js   # regenerate the app icon from source
```

---

## Architecture

```
Grauque/
├── build/icon.iconset/          # the orb mark, rendered by scripts/generate-icon.js
├── bin/
│   ├── opt-tap-listener         # native Cocoa event tap for ⌥⌥ detection (universal)
│   └── pdf-extract              # native Apple PDFKit extractor (universal)
├── src/
│   ├── main/
│   │   ├── main.js              # window lifecycle, IPC, shortcuts
│   │   ├── skills-manager.js     # auto-matching markdown skills
│   │   ├── skills/              # built-in skill files (quiz, flashcards, tutor…)
│   │   ├── mcp-manager.js        # MCP client — stdio & HTTP servers
│   │   ├── web-search.js         # key-free local search: Bing RSS → DDG → Mojeek
│   │   ├── pdf-parser.js         # dual-engine PDF extraction
│   │   └── preload.js            # secure contextBridge surface
│   └── renderer/
│       ├── index.html           # the whole app — no menus, no chrome
│       ├── quick-prompt.html    # the ⌥⌥ command bar
│       ├── css/claude.css       # near-black design system
│       ├── vendor/thinking-orbs.js  # MIT, © Yogesh — thinkingorbs.com
│       └── js/                  # app, groq client, quiz runner, flashcards, audio
└── scripts/
    ├── generate-icon.js         # programmatic app icon at every size
    └── capture-screenshots.js   # regenerates the README screenshots
```

---

## Credits

- Inference by [Groq](https://groq.com) · math by [KaTeX](https://katex.org) · markdown by [markdown-it](https://github.com/markdown-it/markdown-it)
- Status animations by [Thinking Orbs](https://thinkingorbs.com) by [Yogesh](https://yogesharc.com), MIT
- Tools by the [Model Context Protocol](https://modelcontextprotocol.io)

## License

This project is licensed under the [MIT License](LICENSE).
