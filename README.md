<div align="center">

<img src="build/icon.png" width="112" height="112" alt="Grauque" style="border-radius: 26px;" />

# Grauque

**The assistant your Mac deserves.**

Ask anything. Skills, MCP tools, local web search, and study tools that just work —
no menus, no setup, no nonsense.

`macOS 11+` · `Apple Silicon & Intel` · `Built with Groq`

[![Download](https://img.shields.io/badge/⬇_Download-Latest_Release-f4f4f5?style=for-the-badge&logo=github&labelColor=212121)](https://github.com/thepc101/Grauque/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-212121?style=for-the-badge&labelColor=2b2b2b)](LICENSE)

</div>

---

## What it does

Grauque reads what you type and does the right thing — automatically.

| | |
|---|---|
| **Skills** | Quiz, flashcards, study guides, audio briefings, tutoring, plain-language explains. Every behavior is a markdown file you can edit or extend. Say *"quiz me on the French Revolution"* — a popup asks how many questions and how hard, then the quiz opens in a panel beside your chat, minimizable with one click. |
| **MCP** | Connect any Model Context Protocol server — local command or remote URL. Grauque discovers its tools and uses them mid-answer through Groq tool-calling. |
| **Local web search** | Ask Grauque to search and it queries the web straight from your Mac. No search API key, no middleman. Top pages get read, answers arrive with citations. |
| **Documents & images** | Drop a PDF in, get answers grounded in it — the context sticks around for follow-up questions. Attach a photo and it switches to the vision model by itself. |
| **Voice** | Tap the mic and talk. Groq Whisper transcribes it in real time. |
| **Memory** | Grauque quietly remembers your courses and preferences across every chat. |
| **⌥⌥ anywhere** | Tap Option twice, anywhere in macOS. A glass command bar drops down. |

---

## Install

1. Download from **[releases](https://github.com/thepc101/Grauque/releases/latest)** — pick your chip:
   - **Apple Silicon** (M1/M2/M3/M4): `Grauque-…-arm64.dmg`
   - **Intel**: `Grauque-….dmg`
2. Open the DMG, drag **Grauque** into **Applications**, launch it.
3. Open Settings (`⌘,`) and paste your free Groq API key — **[console.groq.com/keys](https://console.groq.com/keys)**.

### ⚠️ "Grauque can't be opened" — one-time fix

Grauque is a free open-source app and isn't paying Apple for a code-signing certificate, so macOS Gatekeeper flags the first launch. The app is completely safe — here's how to let it through:

**The fast way:**
1. In **Finder**, go to **Applications**.
2. **Right-click (or ⌃-click) Grauque** → **Open**.
3. A dialog appears — click **Open** again. Done forever.

**If that option doesn't show:**
1. Try to launch Grauque once (it will show a warning).
2. Open **System Settings → Privacy & Security**.
3. Scroll down until you see **"Grauque was blocked from use because it is not from an identified developer"**.
4. Click **Open Anyway** → **Open**.

After the first launch, macOS remembers your choice and Grauque opens like any other app. For a deeper look at why unsigned apps work this way, see [Apple's own note on Gatekeeper](https://support.apple.com/en-us/HT202491).

### The ⌥⌥ popup

To summon Grauque from anywhere with a double-tap of **Option**, grant **Accessibility** permission when prompted (**System Settings → Privacy & Security → Accessibility**). The `⌥Space` fallback works without it.

---

## The look

A near-black canvas, hairline strokes, glass panels that pick up what's behind them, SF Pro everywhere, and a single living orb — [Thinking Orbs](https://thinkingorbs.com) — as the only moving element. ChatGPT's calm, Apple's materials.

<p align="center">
  <img src="assets/screenshots/grauque-main.png" width="860" alt="Grauque chat with an interactive quiz" style="border-radius: 14px;" />
</p>

<p align="center">
  <img src="assets/screenshots/grauque-study-suite.png" width="860" alt="Flashcards and an audio overview" style="border-radius: 14px;" />
</p>

<p align="center">
  <img src="assets/screenshots/grauque-quick-prompt.png" width="500" alt="The double-tap Option command bar" style="border-radius: 14px;" />
</p>

---

## The models

| Name | Underlying Groq model | Best at |
| :--- | :--- | :--- |
| **Grauque Max** | `openai/gpt-oss-120b` | Reasoning, documents, the everyday default |
| **Grauque Image** | `qwen/qwen3.8-27b` | Photos, screenshots, diagrams, handwriting |
| **Grauque Medium** | `openai/gpt-oss-20b` | Fast answers and code |
| **Grauque Low** | `allam-2-7b` | Lightweight lookups |

Voice runs on Groq's `whisper-large-v3-turbo`.

---

## MCP config

Settings → **MCP servers** takes a JSON array:

```json
[
  { "name": "filesystem", "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "~/Documents"] },
  { "name": "fetch", "url": "https://your-server.example/mcp" }
]
```

Grauque connects on launch, lists each server's tools, and can call them while answering.

## Write your own skills

```markdown
---
name: Travel planner
triggers: plan (my )?trip|itinerary for
description: Draft day-by-day travel itineraries.
---

How you want these requests handled…
```

Drop it in `~/Library/Application Support/Grauque/skills/` — it shows up in Settings immediately, matched automatically from what you type. Your files override the built-ins.

---

## Shortcuts

| Key | Action |
| :--- | :--- |
| `⌥ ⌥` | Summon Grauque from anywhere |
| `⌥ Space` | Universal fallback |
| `⌘ K` | New chat · `⌘ B` toggle sidebar · `⌘ ,` settings |
| `Enter` | Send · `Shift + Enter` new line |
| `Space` `←` `→` | Flip / move through flashcards |

---

## Build from source

```bash
git clone https://github.com/thepc101/Grauque.git
cd Grauque
npm install
npm run compile-helper        # universal native helpers (x86_64 + arm64)
npm start                      # run it
npm run dist                   # build Apple Silicon + Intel DMGs
node scripts/generate-icon.js  # regenerate the app icon from source
```

Requires macOS with Xcode Command Line Tools and Node 18+.

---

## Credits

Inference by [Groq](https://groq.com) · math by [KaTeX](https://katex.org) · markdown by [markdown-it](https://github.com/markdown-it/markdown-it) ·
status animations by [Thinking Orbs](https://thinkingorbs.com) © [Yogesh](https://yogesharc.com), MIT · tools by [Model Context Protocol](https://modelcontextprotocol.io)

MIT — see [LICENSE](LICENSE).
