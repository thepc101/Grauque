<div align="center">

<img src="assets/screenshots/grauque-hero.png" width="880" alt="Grauque" />

# Grauque

**The assistant your Mac deserves.**

Ask anything. Grauque reads, searches, quizzes, and explains —
with the calm of ChatGPT and the polish of a native Mac app.

`macOS 11+` · `Apple Silicon & Intel` · `Built with Groq`

[![Download](https://img.shields.io/badge/⬇_Download-Latest_Release-f4f4f5?style=for-the-badge&logo=github&labelColor=212121)](https://github.com/thepc101/Grauque/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-11%2B-f4f4f5?style=for-the-badge&labelColor=212121)](#install)
[![Groq](https://img.shields.io/badge/Inference-Groq-f4f4f5?style=for-the-badge&labelColor=212121)](https://groq.com)
[![License](https://img.shields.io/badge/License-MIT-f4f4f5?style=for-the-badge&labelColor=2b2b2b)](LICENSE)

</div>

---

## What it does

Grauque reads what you type and does the right thing — automatically.

| | |
|---|---|
| **Agent** | Pick a folder — or a **Project** with **branches** — from the message bar. Grauque reads the files, answers with them in context, and writes only after you approve a diff. Every permission request docks above the composer, never buried in the transcript. No shell, no terminals: reads and approved writes only, all on your Mac. |
| **Projects & branches** | The sidebar's Projects tab gives coding work a home: each project is a folder with its own chats. Branches are folders inside the project — switch from the message bar, create one in a click. |
| **Documents** | Drop in any PDF — typed or scanned. Questions are answered from the document itself: name a page and it reads that page, ask for a summary and it samples the whole thing. Attach a photo and the vision model takes over on its own. |
| **Skills** | Quiz, flashcards, study guides, audio briefings, tutoring, plain-language explains. Every behavior is a markdown file you can edit or extend. Say *"quiz me on the French Revolution"* — a popup asks how many questions and how hard, then the quiz opens in a panel beside your chat. |
| **Local web search** | Ask Grauque to search and it queries the web straight from your Mac. No search API key, no middleman. Top pages get read, answers arrive with inline citations and a Sources panel. |
| **Smart memory** | Grauque learns about you the way ChatGPT does — quietly, from normal conversation. Durable facts stick; say *"remember…"* or *"forget…"* to steer it; the toggle lives in Settings → Data. |
| **Slash commands** | Type `/` in the composer: `/quiz`, `/flashcards`, `/audio`, `/search`, `/folder`, `/browse`, `/new`. |
| **Living home** | A flock of ASCII animals drifts behind the home screen — seven species, a fresh one each launch. Pick **Calm**, **Balanced**, or **Lively** in Settings → Home, or switch it off for a still background. |
| **Voice** | Tap the mic and talk. Groq Whisper transcribes it in real time. |
| **⌥⌥ anywhere** | Tap Option twice, anywhere in macOS. A glass command bar drops down. |

---

## The look

A near-black canvas, hairline strokes, glass panels that pick up what's behind them, SF Pro everywhere, and a living field of ASCII animals — seven species drawn character by character behind the home screen. ChatGPT's calm, Apple's materials, and a little wildlife.

<p align="center">
  <img src="assets/screenshots/grauque-chat.png" width="860" alt="A PDF chat — the document chip, a question, and an answer grounded in it" style="border-radius: 14px;" /><br>
  <sub>Drop a PDF in and ask anything — even "what's on page 17."</sub>
</p>

<p align="center">
  <img src="assets/screenshots/grauque-quiz.png" width="860" alt="An interactive quiz running beside the chat" style="border-radius: 14px;" /><br>
  <sub>Quizzes open in a panel beside your chat and score as you go.</sub>
</p>

<p align="center">
  <img src="assets/screenshots/grauque-study.png" width="860" alt="Flashcards and an audio overview in one study session" style="border-radius: 14px;" /><br>
  <sub>Flashcard decks and narrated Audio Overviews, generated from a single sentence.</sub>
</p>

<p align="center">
  <img src="assets/screenshots/grauque-quick-prompt.png" width="500" alt="The double-tap Option command bar" style="border-radius: 14px;" /><br>
  <sub>The ⌥⌥ command bar — Grauque from anywhere in macOS.</sub>
</p>

---

## The models

| Name | Underlying Groq model | Best at |
| :--- | :--- | :--- |
| **Grauque Max** | `openai/gpt-oss-120b` | Reasoning, documents, the everyday default |
| **Grauque Image** | `qwen/qwen3.8-27b` | Photos, screenshots, diagrams, handwriting |
| **Grauque Medium** | `openai/gpt-oss-20b` | Fast answers and code |
| **Grauque Low** | `allam-2-7b` | Lightweight lookups |

Voice runs on Groq's `whisper-large-v3-turbo`. Audio Overviews are spoken locally with macOS voices and play in a real player with scrubbing, speed, and download.

---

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
| `/` | Slash commands in the composer |
| `Enter` | Send · `Shift + Enter` new line |
| `Space` `←` `→` | Flip / move through flashcards |

---

## Install

1. Download from **[releases](https://github.com/thepc101/Grauque/releases/latest)** — pick your chip:
   - **Apple Silicon** (M1/M2/M3/M4): `Grauque-…-arm64.dmg`
   - **Intel**: `Grauque-….dmg`
2. Open the DMG, drag **Grauque** into **Applications**, launch it.
3. Open Settings (`⌘,`) and paste your free Groq API key — **[console.groq.com/keys](https://console.groq.com/keys)**.

### "Grauque can't be opened" — one-time fix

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
status animations by [Thinking Orbs](https://thinkingorbs.com) © [Yogesh](https://yogesharc.com), MIT

MIT — see [LICENSE](LICENSE).
