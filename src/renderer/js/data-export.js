class DataExporter {
  static dateStamp(now = new Date()) {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  static slug(title) {
    const slug = String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '');
    return slug || 'chat';
  }

  static hasContent(message) {
    return message && typeof message.content === 'string' && message.content.trim().length > 0;
  }

  static chatTitle(chat) {
    const title = chat && typeof chat.title === 'string' ? chat.title.trim() : '';
    return title || 'Grauque Chat';
  }

  static messageBlocks(messages) {
    const blocks = [];
    for (const message of Array.isArray(messages) ? messages : []) {
      if (!DataExporter.hasContent(message)) continue;
      if (message.role !== 'user' && message.role !== 'assistant') continue;
      const label = message.role === 'user' ? 'User' : 'Grauque';
      blocks.push(`### ${label}\n\n${message.content.trim()}`);
    }
    return blocks;
  }

  static chatToMarkdown(chat, now = new Date()) {
    const lines = [
      `# ${DataExporter.chatTitle(chat)}`,
      '',
      `*Exported ${DataExporter.dateStamp(now)}*`,
      '',
      '---',
      ''
    ];
    for (const block of DataExporter.messageBlocks(chat && chat.messages)) {
      lines.push(block, '', '---', '');
    }
    return `${lines.join('\n').trimEnd()}\n`;
  }

  static allChatsToMarkdown(chats, now = new Date()) {
    const conversations = (Array.isArray(chats) ? chats : [])
      .filter((chat) => DataExporter.messageBlocks(chat && chat.messages).length > 0);
    const count = conversations.length;
    const lines = [
      '# Grauque chats',
      '',
      `*${count} conversation${count === 1 ? '' : 's'} · exported ${DataExporter.dateStamp(now)}*`,
      ''
    ];

    conversations.forEach((chat, index) => {
      lines.push(`## ${DataExporter.chatTitle(chat)}`, '');
      for (const block of DataExporter.messageBlocks(chat.messages)) {
        lines.push(block, '');
      }
      if (index < conversations.length - 1) lines.push('---', '');
    });

    return `${lines.join('\n').trimEnd()}\n`;
  }

  static memoriesToMarkdown(memories, now = new Date()) {
    const groups = [
      ['identity', 'Identity'],
      ['preference', 'Preference'],
      ['goal', 'Goal'],
      ['context', 'Context'],
      ['general', 'General']
    ];
    const grouped = new Map(groups.map(([key]) => [key, []]));

    for (const memory of Array.isArray(memories) ? memories : []) {
      const text = memory && typeof memory.text === 'string' ? memory.text.trim() : '';
      if (!text) continue;
      const key = grouped.has(memory.category) ? memory.category : 'general';
      grouped.get(key).push(text);
    }

    const lines = [
      '# Grauque memories',
      '',
      `*Exported ${DataExporter.dateStamp(now)}*`,
      ''
    ];

    for (const [key, label] of groups) {
      const items = grouped.get(key);
      if (items.length === 0) continue;
      lines.push(`## ${label}`, '');
      for (const text of items) lines.push(`- ${text}`);
      lines.push('');
    }

    return `${lines.join('\n').trimEnd()}\n`;
  }

  static filenameFor(kind, chat = null, now = new Date()) {
    const date = DataExporter.dateStamp(now);
    if (kind === 'all') return `grauque-chats-${date}.md`;
    if (kind === 'memories') return `grauque-memories-${date}.md`;
    return `grauque-chat-${DataExporter.slug(chat && chat.title)}-${date}.md`;
  }

  static downloadMarkdown(filename, text) {
    if (typeof document === 'undefined') return filename;
    const blob = new Blob([String(text || '')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
  }
}

window.DataExporter = DataExporter;
