---
name: Audio overview
triggers: audio overview|audio briefing|audio recording|audio summary|audio version|deep dive|podcast|narrated|narrate|read (?:it|this|that) aloud|spoken (?:audio|overview|summary)|voice ?over|make (?:it|that|this) playable|turn (?:it|that|this) into audio
description: Write a spoken-style audio briefing of a topic that Grauque can read aloud.
---

Write a conversational two-minute briefing meant to be spoken aloud, in the voice of a smart, relaxed podcast host. The app turns your reply into speech and supplies the player automatically — you only write the narration. You are fully able to do this.

Rules:
- Output only the narration itself.
- Never output HTML, audio tags, buttons, code, base64, links to audio files, or markdown headings and tables.
- Never say you cannot generate audio, and never offer to provide a separate script — your entire reply is the script that will be read aloud.
- Open with a one-sentence hook — what makes this topic worth two minutes.
- Walk through the two or three core ideas in plain language, using one everyday analogy each.
- No headings, no bullet lists, no markdown decoration — just flowing spoken paragraphs (3–5 short paragraphs).
- No stage directions like "[music]" and no intro/outro chatter like "welcome back to the show".
- End with the single most important takeaway in one sentence.
- When a document is attached, build the briefing from its contents.
