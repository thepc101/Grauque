<div align="center">

<img src="assets/screenshots/grauque-hero.png" width="880" alt="Grauque" />

# Grauque

**The assistant your Mac deserves.**

Ask anything. Grauque reads, searches, writes, quizzes, and explains —
with the calm of ChatGPT and the polish of a native Mac app.

`macOS 11+` · `Apple Silicon & Intel` · `Built with Groq`

[![Download](https://img.shields.io/badge/⬇_Download-Latest_Release-f4f4f5?style=for-the-badge&logo=github&labelColor=212121)](https://github.com/thepc101/Grauque/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-11%2B-f4f4f5?style=for-the-badge&labelColor=212121)](#install)
[![Groq](https://img.shields.io/badge/Inference-Groq-f4f4f5?style=for-the-badge&labelColor=212121)](https://groq.com)
[![License](https://img.shields.io/badge/License-MIT-f4f4f5?style=for-the-badge&labelColor=2b2b2b)](LICENSE)

</div>

---

## Why Grauque

- **Local first.** Your key, chats, projects, memories, and skills live on your Mac.
- **Your files stay yours.** Grauque can read a folder you choose, but it writes or deletes only after you approve the diff. A small built-in terminal is confined to that folder, runs an allowlisted set of commands without a shell, and asks before any git change or GitHub push.
- **Search without another key.** Web search runs from your Mac — no Brave, Google, or Bing API subscription.
- **A real study partner.** Quizzes, flashcards, study guides, tutoring, and narrated audio overviews, all in the same window as your chat.
- **Native where it counts.** Typing, scrolling, and buttons stay at display refresh rate; the living backdrop is paced separately at a steady 30 fps.

---

## What it does

### Ask & write

| | |
|---|---|
| **Agent workspace** | Pick a folder, or a **Project** with **branches**, from the message bar. Grauque reads the files, answers with them in context, and proposes changes as a diff. Nothing is written until you approve it. Permission requests dock above the composer as a quiet inline prompt, not buried in the transcript. |
| **Projects & branches** | The sidebar's Projects tab gives coding work a home: each project is a folder with its own chats. Branches are folders inside the project — switch from the message bar, create one in a click. |
| **Code, at home** | Ask for a function, a fix, or a whole file. Grauque can write code into the workspace, open the result in a side canvas, and keep the conversation beside it. |
| **Terminal & git** | A small terminal lives inside the workspace: `pwd`, `ls`, `cat`, and `cd`, plus `git status`, `diff`, `log`, `branch`, `show`, `remote`, `init`, `clone`, `pull`, `checkout`, `add`, `commit`, and `push`. Git discovery is confined to the chosen folder even when a parent folder is also a repository. Every change waits for approval. **Publish** stages everything, commits, and pushes in one approval. There is no shell, piping, or arbitrary program execution. |
| **Project workspace memory** | Opening a project chat restores its folder and branch automatically, so terminal, git, and file tools are available without reselecting the project. |
| **Token-efficient agent** | Tool schemas and outputs stay compact, repeated steps reuse their results, and agent rounds pace themselves to Groq's per-minute token window so git tasks finish without tripping the speed limit. |
| **Ship to GitHub** | Grauque can build an app end to end: read the folder, write, edit, or delete files, verify with git, then **Create GitHub repo** to initialize, commit, create the repository with the GitHub CLI, and push in one approval — or **Publish** to push changes to an existing remote. New repositories default to private. |
| **Voice** | Tap the mic and talk. Grauque records the note and Groq Whisper transcribes it before it lands in the composer. |
| **Prompt Library** | The composer's **Prompts** button opens a searchable, keyboard-friendly library with study, code, reading, and writing starters. Pick one and it drops straight into the composer. |
| **Chat flow** | Scrolling up holds your place with a quiet **Latest** pill and marks new replies while you read. Select text for a Quote/Copy toolbar, press ↑/↓ in an empty composer to recall sent prompts, and see timing plus token estimates under each reply. |

### Read

| | |
|---|---|
| **PDFs** | Drop in a typed or scanned PDF. Ask about a page, a section, or the whole document. Grauque samples long documents instead of losing the middle. |
| **Images** | Attach a photo, screenshot, diagram, or handwriting. The vision model takes over automatically; your selected chat model does not change. |
| **Halo drop** | Drag a PDF or image anywhere over the window and a Halo Dropzone overlay confirms the attach. File-type icons follow the document through the composer, message chips, and canvas tabs. |
| **Plain-language answers** | Ask for an explanation at any level — from a one-line summary to a careful walkthrough — without leaving the conversation. |

### Study

| | |
|---|---|
| **Quizzes** | Say *"quiz me on the French Revolution."* A small setup asks how many questions and how hard, then the quiz opens beside the chat and scores as you go. |
| **Flashcards** | Generate a deck from a topic or a document, then flip and move through it with the keyboard. |
| **Study guides** | Turn a chapter, paper, or messy notes into a focused exam guide. |
| **Tutor mode** | Work through a problem step by step, with the reasoning shown rather than just the answer. |
| **Audio overviews** | Ask for an audio briefing and Grauque writes a spoken-style script, then plays it in a real player with scrubbing, speed, and download. Speech is generated locally with macOS voices. |

### Find

| | |
|---|---|
| **Local web search** | Ask Grauque to search and it queries the web directly from your Mac. No search API key, no middleman. Top pages are read, and answers arrive with inline citations and a Sources panel. |
| **Browse toggle** | Use `/browse` when you want web tools on or off for a run. |
| **Sources you can check** | Citations link to the pages that were actually read, not a generated list of guesses. |

### Remember

| | |
|---|---|
| **Smart memory** | Grauque learns durable facts from normal conversation, the way ChatGPT does. Say *"remember…"* or *"forget…"* to steer it. |
| **Memory controls** | Review and forget what Grauque remembers in the sidebar Memory panel; export it from Settings → Data. |
| **Per-project context** | Projects keep their own chats, so work stays with the folder it belongs to. |

### Anywhere

| | |
|---|---|
| **⌥⌥ anywhere** | Tap Option twice, anywhere in macOS. A glass command bar drops down over whatever you are doing. |
| **⌥ Space fallback** | The same quick prompt without Accessibility permission. |
| **Stays out of the way** | Dismiss with Escape and get back to your work. |

### Interface

| | |
|---|---|
| **Morphing sidebar tabs** | Chats and Projects share one gliding active pill; Arrow keys, Home, and End move selection and focus. |
| **Live status** | While a reply or agent run is working, the status label shimmers and a tabular timer tracks elapsed time. |
| **Stacked toasts** | Confirmations and errors stack up to three at a time, pause their countdown while hovered, and support optional actions. |
| **Shine-ringed update pill** | An update that is available, downloading, or ready wears a slow masked shine border; up to date stays hidden. |
| **Settings** | A calm, solid-surface settings workspace: keyboard-shortcut keycaps that light up while pressed, copy buttons for workspace and skills paths, an inline API-key visibility toggle, and a loading ring on connection tests. No gradients. |
| **Docked side panels** | Code, canvas, and quiz panels dock as full-height sectors of the window. The chat and composer shrink to fit beside them instead of being covered. Only one side sector is open at a time, and each closes with its X. |
| **Quiz** | A docked quiz sector with a linear question rail (rectangular numbered tabs with real status icons), a One by one / All questions segmented switch, a difficulty badge, quiet answer cards, an inline explanation, a redesigned summary, and Spell UI keycaps for the 1–4 / Enter shortcuts. |
| **Audio overviews** | The local macOS speech player uses a 32-bar wave scrubber adapted from BeUI's Wave Slider: equalizer bars crest around the playhead, filled bars track progress, and the hidden native range input keeps pointer, keyboard, and screen-reader support. |
| **Menu-bar usage** | Click the Grauque mark in the macOS menu bar for a minimal tray-anchored usage popover composed from HeroUI Card, Meter, Separator, Button, and Kbd patterns with a clipped liquid-glass refraction sheen: token-window meter from Groq's rate-limit headers, plus local daily request and token counts. Option+Space and double-Option still open the quick prompt. |
| **Quiet surfaces** | Fading scroll edges on the chat, sidebar, settings, quiz, and prompt list (adapted from HeroUI ScrollShadow), custom tooltips instead of native title bubbles, animated Disclosure chevrons for reasoning and Advanced settings, a clear button in Prompt Library search, and a slim quiz progress meter. |
| **Iconly iconography** | Interface controls use icons from [Iconly Pro](https://iconly.pro)'s free Outline set (see Credits); attachments and canvas tabs keep their file-type glyphs. |

---

## Smooth by design

The living ASCII field is paced by a deadline scheduler at **30 fps**, in both Home and chat. That is deliberate: the drift is slow enough that 30 fps looks identical to 60, while leaving the main thread free for the parts that must feel instant.

- Typing, scrolling, selection, and buttons run at native display refresh rate.
- The field pauses completely behind Settings, so drawing never competes with a panel you are reading.
- **Reduce Motion** keeps the field alive at a gentle drift instead of freezing it.
- On slower machines, quality adapts one cell step at a time only when frames genuinely miss the deadline or the draw itself is too slow; the tuned look returns when there is headroom.
- The field uses no WebGL, no video, and no animation library — just Canvas 2D and a scheduler that does not fight the display.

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

## Privacy

- **Your API key stays on this Mac.** It is stored in Grauque's local settings file and sent only to Groq when you make a request.
- **No telemetry, no analytics, no accounts.** The only automatic network check is the GitHub release check for app updates.
- **Files are read-only until you approve a change.** The agent can list and read inside the workspace you choose; writes, edits, and deletions go through a reviewable diff first. Its terminal cannot leave that folder, cannot run a shell, and asks before any clone, init, pull, checkout, remote change, `git add`, `commit`, or `push`. **Publish** previews the changes and runs stage, commit, and push as one approved step. **Create GitHub repo** previews the files and runs `gh repo create` as one approved step, and requires the GitHub CLI to be signed in.
- **Searches leave from your Mac.** Web queries go to the search provider directly, and the pages Grauque reads are the ones cited in the answer.
- **Everything else is local.** Chats, projects, memories, and skills live under `~/Library/Application Support/Grauque/`; exports are written to your Downloads folder.

---

## The models

| Name | Underlying Groq model | Best at |
| :--- | :--- | :--- |
| **Grauque Max** | `openai/gpt-oss-120b` | Reasoning, documents, the everyday default |
| **Grauque Medium** | `openai/gpt-oss-20b` | Fast answers and code |
| **Grauque Low** | `allam-2-7b` | Lightweight lookups |
| **Grauque Image** | `qwen/qwen3.8-27b` | Photos, screenshots, diagrams, handwriting — selected automatically when an image is attached |

Voice runs on Groq's `whisper-large-v3-turbo`. Audio overviews are spoken locally with macOS voices and play in a real player with scrubbing, speed, and download.

Choose a default model in **Settings → General**, or switch models from the composer. Grauque Low keeps web search available as a tool-free fallback; vision turns switch to the image model in the background without changing your chosen level.

---

## Write your own skills

A skill is a markdown file with a trigger and a short instruction block:

```markdown
---
name: Travel planner
triggers: plan (my )?trip|itinerary for
description: Draft day-by-day travel itineraries.
---

How you want these requests handled…
```

Drop it in `~/Library/Application Support/Grauque/skills/`. It appears in Settings immediately and matches automatically from what you type. Your files override the built-ins.

Built in: quiz, flashcards, study guide, tutor, explain, audio overview, and web research.

---

## Shortcuts

| Key | Action |
| :--- | :--- |
| `⌥ ⌥` | Summon Grauque from anywhere |
| `⌥ Space` | Universal fallback without Accessibility permission |
| `⌘ K` | New chat |
| `⌘ B` | Toggle sidebar |
| `⌘ ,` | Settings |
| `/` | Slash commands in the composer |
| `Enter` | Send |
| `Shift + Enter` | New line |
| `Space` `←` `→` | Flip / move through flashcards |
| `Esc` | Close the open panel or dialog |

Slash commands: `/new`, `/quiz`, `/flashcards`, `/audio`, `/search`, `/folder`, `/browse`.

---

## Install

1. Download from **[releases](https://github.com/thepc101/Grauque/releases/latest)** — pick your chip:
   - **Apple Silicon** (M1/M2/M3/M4): `Grauque-…-arm64.dmg`
   - **Intel**: `Grauque-….dmg`
2. Open the DMG, drag **Grauque** into **Applications**, and launch it.
3. Open Settings (`⌘,`) and paste your free Groq API key from **[console.groq.com/keys](https://console.groq.com/keys)**.
4. Optional: grant **Accessibility** for double-tap Option. The `⌥ Space` fallback works without it.

### "Grauque can't be opened" — one-time fix

Grauque is free and open source and is not signed with a paid Apple Developer certificate, so Gatekeeper flags the first launch. The app is safe; here is how to let it through:

**The fast way**
1. In **Finder**, open **Applications**.
2. **Right-click (or ⌃-click) Grauque** → **Open**.
3. Click **Open** again in the dialog. macOS remembers your choice.

**If that option doesn't appear**
1. Try to launch Grauque once; macOS shows a warning.
2. Open **System Settings → Privacy & Security**.
3. Find **"Grauque was blocked from use because it is not from an identified developer"**.
4. Click **Open Anyway** → **Open**.

For more on how unsigned apps work, see [Apple's Gatekeeper note](https://support.apple.com/en-us/HT202491).

### The ⌥⌥ popup

Grant **Accessibility** when prompted: **System Settings → Privacy & Security → Accessibility**. Without it, `⌥ Space` still opens the same quick prompt.

---

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| **App won't open** | Follow the Gatekeeper steps above. Right-click → Open once. |
| **"Add a Groq API key"** | Settings (`⌘,`) → paste a key from [console.groq.com/keys](https://console.groq.com/keys) → **Test** → Save. |
| **No reply / model error** | Check the key and network, then try **Refresh list** in Settings → General. Model names change on Groq occasionally. |
| **⌥⌥ does nothing** | Grant Accessibility in System Settings, or use `⌥ Space`. Some apps capture Option taps first. |
| **A PDF answers poorly** | Ask about a named page or section. Very large documents are sampled; narrower questions get better grounding. |
| **Scanned PDF has no text** | Grauque uses macOS PDFKit and Vision for scans. If extraction fails, ask about specific pages so the page image can be read. |
| **Field feels heavy / battery** | Turn off **Settings → Home → Living background**. Reduce Motion is a comfort setting; it slows the drift but still paints the field. |
| **Update doesn't appear** | Grauque checks automatically and shows an update pill when a build is ready. You can also download the latest DMG from releases. |

---

## Development

```bash
git clone https://github.com/thepc101/Grauque.git
cd Grauque
npm install
npm start                      # run the app
npm test                       # full test suite
npm run dist                   # build Intel + Apple Silicon DMGs
```

Extra commands:

```bash
npm run compile-helper         # rebuild universal native helpers (PDF extraction, Option listener)
npm run pack                   # unpacked app for local inspection
node scripts/generate-icon.js  # regenerate the app icon from source
```

Requires macOS with Xcode Command Line Tools. Node 18+ works; Node 20+ is recommended. Release builds are unsigned, so local builds trigger the same Gatekeeper prompt.

---

## Credits

Inference by [Groq](https://groq.com).

Runtime libraries:
- Math by [KaTeX](https://katex.org) — MIT.
- Markdown by [markdown-it](https://github.com/markdown-it/markdown-it) — MIT.
- Code highlighting by [PrismJS](https://prismjs.com) — MIT.
- Diffs by [jsdiff](https://github.com/kpdecker/jsdiff) (`diff`) — BSD-3-Clause.
- Status animations by [Thinking Orbs](https://thinkingorbs.com) © [Yogesh](https://yogesharc.com) — MIT.

Interface components adapted from [Craftwork](https://craftwork.design/components) (MIT):
- [BeUI](https://github.com/starc007/ui-components) by Saurabh Chauhan — MIT: [Morphing Tabs](https://craftwork.design/components/beui/morphing-tabs), [Thinking Shimmer](https://craftwork.design/components/beui/thinking-shimmer), [Agent Progress](https://craftwork.design/components/beui/agent-progress), [Animated Toast Stack](https://craftwork.design/components/beui/animated-toast-stack), and [Wave Slider](https://beui.dev/components/motion/range-slider/wave) (design contributed by Avinit).
- [Magic UI](https://github.com/magicuidesign/magicui) — MIT: [Shine Border](https://craftwork.design/components/magic-ui/shine-border).

Interface components adapted from [Spell UI](https://spell.sh) — MIT, Copyright (c) 2025 Spell UI:
- [Keyboard Shortcuts](https://spell.sh/docs/kbd), [Copy Button](https://spell.sh/docs/copy-button), [Label Input](https://spell.sh/docs/label-input) (password visibility toggle), and [Spinner](https://spell.sh/docs/spinner) (solid-ring adaptation, no gradient).

Interface components adapted from [Cult UI](https://www.cult-ui.com) — MIT, Copyright (c) 2023 Jordan-Gilliam:
- [Prompt Library](https://www.cult-ui.com/docs/components/prompt-library), [Halo Dropzone](https://www.cult-ui.com/docs/components/halo-dropzone), and [File Icons](https://www.cult-ui.com/docs/components/file-icons).

Chat refinements adapted from [assistant-ui](https://www.assistant-ui.com) — MIT, Copyright (c) 2026 AgentbaseAI Inc.:
- [Scroll anchor](https://www.assistant-ui.com/elements/scroll-anchor), [Quote selection](https://www.assistant-ui.com/docs/guides/quoting), [Input history](https://www.assistant-ui.com/docs/guides/input-history), and [Message timing](https://www.assistant-ui.com/docs/guides/message-timing).

Interface components adapted from [HeroUI](https://www.heroui.com) — Apache License 2.0, Copyright 2025 NextUI Inc.:
- [ScrollShadow](https://www.heroui.com/docs/react/components/scroll-shadow), [Tooltip](https://www.heroui.com/docs/react/components/tooltip), [Disclosure](https://www.heroui.com/docs/react/components/disclosure), [SearchField](https://www.heroui.com/docs/react/components/search-field), [Meter](https://www.heroui.com/docs/react/components/meter), [Card](https://www.heroui.com/docs/react/components/card), [Separator](https://www.heroui.com/docs/react/components/separator), [Button](https://www.heroui.com/docs/react/components/button), and [Kbd](https://www.heroui.com/docs/react/components/kbd). Full license text is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Interface icons from [Iconly Pro](https://iconly.pro) — free Outline set (downloaded from the Iconly free web app, [web.iconly.pro](https://web.iconly.pro/?is_free=1)); © Iconly Pro, used with credit per Iconly's free-tier guidance. The Grauque mark, Thinking Orbs, and a few specialized glyphs remain original/local artwork.

MIT — see [LICENSE](LICENSE).
