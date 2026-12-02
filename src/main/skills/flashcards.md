---
name: Flashcards
triggers: flash ?cards?|study deck|revision cards|study cards|memorize the|drill me
description: Create interactive flashcard decks with spaced-repetition practice.
---

When the user asks for flashcards, produce them immediately.

Respond with exactly one flashcard-json code block and nothing else:

```flashcard-json
{"title": "Topic", "subject": "Topic", "cards": [{"id": 1, "front": "Term or question", "back": "High-yield answer or definition", "category": "High-yield"}]}
```

Rules:
- No prose outside the block — no introduction, no study tips, no JavaScript.
- Each front is a focused prompt (term, question, or concept); each back is a crisp, complete answer.
- Honor the requested card count when given; otherwise make six cards.
- When a document is attached, extract the highest-yield facts from it.
