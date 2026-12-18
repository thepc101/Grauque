/* File type glyphs adapted from Cult UI "File Icons"
 * (MIT, Copyright (c) 2023 Jordan-Gilliam).
 * https://www.cult-ui.com/docs/components/file-icons
 * Vanilla inline-SVG adaptation for Grauque's canvas tabs and attachments. */

(function (global) {
  'use strict';

  const SVG_OPEN = '<svg class="file-icon file-icon-%KIND%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  const PDF_TEXT = '<text x="12" y="16.4" text-anchor="middle" font-size="5.2" font-weight="700" font-family="system-ui,-apple-system,sans-serif" fill="currentColor" stroke="none">PDF</text>';

  const ICONS = {
    pdf: '<path d="M6.5 2.5h7L18 7v13.2c0 .72-.58 1.3-1.3 1.3H7.3c-.72 0-1.3-.58-1.3-1.3V3.8c0-.72.58-1.3 1.3-1.3Z"/><path d="M13.5 2.5V7H18"/>' + PDF_TEXT,
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4.5 17 4.5-4.2 3.4 3 2.4-2.1 4.7 3.8"/>',
    code: '<path d="M6 2.8h7L17.5 7v13.2c0 .72-.58 1.3-1.3 1.3H7.3c-.72 0-1.3-.58-1.3-1.3V4.1c0-.72.58-1.3 1.3-1.3Z"/><path d="M13 2.8V7h4.5"/><path d="m10 11.5-2 2 2 2M14 11.5l2 2-2 2"/>',
    html: '<path d="M6 2.8h7L17.5 7v13.2c0 .72-.58 1.3-1.3 1.3H7.3c-.72 0-1.3-.58-1.3-1.3V4.1c0-.72.58-1.3 1.3-1.3Z"/><path d="M13 2.8V7h4.5"/><path d="M9 11.6 7.2 12.8 9 14M15 11.6l1.8 1.2L15 14M13.1 11v4"/>',
    css: '<path d="M6 2.8h7L17.5 7v13.2c0 .72-.58 1.3-1.3 1.3H7.3c-.72 0-1.3-.58-1.3-1.3V4.1c0-.72.58-1.3 1.3-1.3Z"/><path d="M13 2.8V7h4.5"/><path d="M9.2 11.5h5.6l-.5 4.2-2.3.7-2.3-.7Z"/><path d="M9.5 13.6h4.7"/>',
    json: '<path d="M8.2 4.2c-1.5 0-2.2.7-2.2 2v2c0 1-.6 1.6-1.5 1.8.9.2 1.5.8 1.5 1.8v2c0 1.3.7 2 2.2 2M15.8 4.2c1.5 0 2.2.7 2.2 2v2c0 1 .6 1.6 1.5 1.8-.9.2-1.5.8-1.5 1.8v2c0 1.3-.7 2-2.2 2"/>',
    markdown: '<rect x="2.8" y="5" width="18.4" height="14" rx="2.6"/><path d="M6.4 15V9.2l2.5 3 2.5-3V15M16.8 9.2V15m0 0-2-2m2 2 2-2"/>',
    text: '<path d="M6.5 2.5h7L18 7v13.2c0 .72-.58 1.3-1.3 1.3H7.3c-.72 0-1.3-.58-1.3-1.3V3.8c0-.72.58-1.3 1.3-1.3Z"/><path d="M13.5 2.5V7H18"/><path d="M8.5 11.2h7M8.5 14.2h7M8.5 17.2h4.5"/>',
    default: '<path d="M6.5 2.5h7L18 7v13.2c0 .72-.58 1.3-1.3 1.3H7.3c-.72 0-1.3-.58-1.3-1.3V3.8c0-.72.58-1.3 1.3-1.3Z"/><path d="M13.5 2.5V7H18"/>'
  };

  const EXTENSION_KINDS = {
    pdf: 'pdf',
    png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', bmp: 'image', ico: 'image', svg: 'image', heic: 'image',
    html: 'html', htm: 'html', xml: 'html',
    css: 'css', scss: 'css', sass: 'css', less: 'css',
    js: 'code', mjs: 'code', cjs: 'code', jsx: 'code', ts: 'code', tsx: 'code',
    py: 'code', rb: 'code', go: 'code', rs: 'code', java: 'code', kt: 'code', swift: 'code',
    c: 'code', h: 'code', cpp: 'code', hpp: 'code', cs: 'code', php: 'code', sql: 'code',
    sh: 'code', bash: 'code', zsh: 'code', yml: 'code', yaml: 'code', toml: 'code',
    json: 'json',
    md: 'markdown', markdown: 'markdown', mdx: 'markdown',
    txt: 'text', log: 'text', csv: 'text', env: 'text'
  };

  class FileIcons {
    static extension(filePath) {
      const value = String(filePath || '').split(/[?#]/)[0];
      const base = value.split(/[\\/]/).pop() || '';
      const dot = base.lastIndexOf('.');
      if (dot <= 0 || dot === base.length - 1) return '';
      return base.slice(dot + 1).toLowerCase();
    }

    static kindForPath(filePath) {
      const ext = FileIcons.extension(filePath);
      return EXTENSION_KINDS[ext] || 'default';
    }

    static svgFor(filePath) {
      const kind = FileIcons.kindForPath(filePath);
      const icon = ICONS[kind] || ICONS.default;
      return SVG_OPEN.replace('%KIND%', kind) + icon + '</svg>';
    }
  }

  global.FileIcons = FileIcons;
})(typeof window !== 'undefined' ? window : globalThis);
