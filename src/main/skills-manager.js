// Skills — markdown instruction files, shipped built-in and user-extendable.
// A skill is picked up automatically when what the user types matches it.

const { app } = require('electron');
const path = require('path');
const fs = require('fs');

const STOPWORDS = new Set([
  'a', 'an', 'the', 'me', 'my', 'for', 'on', 'in', 'of', 'to', 'and', 'or', 'with',
  'about', 'please', 'can', 'you', 'i', 'is', 'are', 'this', 'that', 'it', 'make',
  'create', 'give', 'some', 'new', 'what', 'how', 'why', 'do', 'does', 'at', 'be'
]);

class SkillsManager {
  constructor() {
    this.cache = null;
    this.cacheKey = '';
  }

  builtinDir() {
    return path.join(__dirname, 'skills');
  }

  userDir() {
    return path.join(app.getPath('userData'), 'skills');
  }

  dirSignature(dir) {
    try {
      const entries = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.md'));
      return entries.map(f => {
        const full = path.join(dir, f);
        return `${f}:${fs.statSync(full).mtimeMs}`;
      }).join(',');
    } catch (_) {
      return '';
    }
  }

  loadDir(dir, source) {
    const skills = [];
    let files = [];
    try {
      files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.md'));
    } catch (_) {
      return skills;
    }
    for (const file of files) {
      const skill = this.parseFile(path.join(dir, file), source);
      if (skill) skills.push(skill);
    }
    return skills;
  }

  parseFile(filePath, source) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
      if (!match) return null;

      const frontMatter = match[1];
      const content = match[2].trim();
      let name = '';
      let description = '';
      let triggers = '';

      for (const line of frontMatter.split('\n')) {
        const kv = line.match(/^([a-zA-Z]+)\s*:\s*(.*)$/);
        if (!kv) continue;
        const key = kv[1].toLowerCase();
        if (key === 'name') name = kv[2].trim();
        else if (key === 'description') description = kv[2].trim();
        else if (key === 'triggers') triggers = kv[2].trim();
      }

      if (!name || !content) return null;

      let triggerRegex = null;
      if (triggers) {
        try {
          triggerRegex = new RegExp(`(?:^|\\b)(?:${triggers})(?:\\b|$)`, 'i');
        } catch (_) {
          triggerRegex = null;
        }
      }

      return { name, description, triggers, triggerRegex, content, source };
    } catch (_) {
      return null;
    }
  }

  loadSkills() {
    const key = `${this.dirSignature(this.builtinDir())}|${this.dirSignature(this.userDir())}`;
    if (this.cache && key === this.cacheKey) return this.cache;

    const byName = new Map();
    // User skills override built-ins with the same name.
    const sources = [
      [this.builtinDir(), 'built-in'],
      [this.userDir(), 'yours']
    ];
    for (const [dir, source] of sources) {
      for (const skill of this.loadDir(dir, source)) {
        byName.set(skill.name.toLowerCase(), skill);
      }
    }

    this.cache = [...byName.values()];
    this.cacheKey = key;
    return this.cache;
  }

  tokenize(text) {
    return new Set(
      String(text || '')
        .toLowerCase()
        .split(/[^a-z0-9']+/)
        .filter(token => token.length >= 3 && !STOPWORDS.has(token))
    );
  }

  // Best-matching skill for a prompt, or null when nothing matches well.
  match(prompt) {
    const text = String(prompt || '');
    if (!text.trim()) return null;

    const skills = this.loadSkills();
    const promptTokens = this.tokenize(text);

    let best = null;
    let bestScore = 0;

    for (const skill of skills) {
      let score = 0;
      if (skill.triggerRegex && skill.triggerRegex.test(text)) score += 3;
      for (const token of this.tokenize(`${skill.name} ${skill.description}`)) {
        if (promptTokens.has(token)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = skill;
      }
    }

    // A trigger hit alone qualifies; otherwise require strong token overlap.
    return bestScore >= 3 ? best : null;
  }

  list() {
    return this.loadSkills().map(skill => ({
      name: skill.name,
      description: skill.description,
      source: skill.source
    }));
  }
}

module.exports = new SkillsManager();
