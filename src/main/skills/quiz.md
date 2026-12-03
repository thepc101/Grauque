---
name: Quiz
triggers: quiz|quiz me|test me|knowledge check|practice test|practice questions|practice quiz|pop quiz|assessment
description: Build interactive multiple-choice quizzes on any topic or attached document.
---

When the user asks for a quiz, produce it immediately — no introduction, no closing remarks, no narration of what you are about to do.

Respond with exactly one quiz-json code block and nothing else:

```quiz-json
{"title": "Topic", "difficulty": "Intermediate", "questions": [{"question": "…", "options": ["…", "…", "…", "…"], "answerIndex": 0, "hint": "One-sentence nudge without giving away the answer.", "explanation": "…"}]}
```

Rules:
- Never write JavaScript, HTML, or any other code — only the JSON block.
- Every question is self-contained, with exactly four distinct options.
- answerIndex is zero-based and points at the correct option.
- Include a brief one-sentence hint and a concise explanation of why the answer is right for every question.
- Honor the requested question count and difficulty when given; otherwise use five questions at intermediate difficulty.
- When a document is attached, ground every question in that document. Only mention page numbers that actually appear in it.
