// Local web search — no API key, no third-party search service.
// Runs from the user's Mac through a fallback chain of open endpoints:
// Bing's RSS results, then DuckDuckGo's HTML page, then Mojeek. The top
// results are fetched and reduced to plain text for grounding.

const { net } = require('electron');

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const FETCH_TIMEOUT_MS = 9000;
const PAGE_CHAR_LIMIT = 4000;

/* ---------- text helpers ---------- */

function decodeEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => {
      try { return String.fromCodePoint(parseInt(code, 16)); } catch (_) { return ''; }
    })
    .replace(/&#(\d+);/g, (_, code) => {
      try { return String.fromCodePoint(parseInt(code, 10)); } catch (_) { return ''; }
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function unwrapBingLink(href) {
  // Bing sometimes wraps result links; the real URL lives in u=a1<base64url>.
  if (href.includes('bing.com/ck/')) {
    const encoded = href.match(/[?&]u=a1([^&]+)/);
    if (encoded) {
      try {
        const b64 = decodeURIComponent(encoded[1]).replace(/-/g, '+').replace(/_/g, '/');
        const decoded = Buffer.from(b64, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) return decoded;
      } catch (_) { /* fall through */ }
    }
  }
  return href;
}

function normalizeDuckUrl(href) {
  let url = href || '';
  if (url.startsWith('//')) url = `https:${url}`;
  const uddg = url.match(/[?&]uddg=([^&]+)/);
  if (uddg) {
    try { url = decodeURIComponent(uddg[1]); } catch (_) { /* keep original */ }
  }
  return url;
}

async function fetchText(url, { accept = 'text/html,application/xhtml+xml', asBuffer = false } = {}) {
  const response = await net.fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept': accept,
      'Accept-Language': 'en-US,en;q=0.9'
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'follow'
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return asBuffer ? response.arrayBuffer() : response.text();
}

/* ---------- engines ---------- */

async function searchBingRss(query, limit) {
  const xml = await fetchText(`https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=${Math.max(limit, 10)}`);
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  const results = [];
  const seen = new Set();
  for (const item of items) {
    if (results.length >= limit) break;
    const title = stripTags(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
    let url = decodeEntities(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim();
    url = unwrapBingLink(url);
    const snippet = stripTags(item.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '');
    if (!/^https?:\/\//i.test(url) || seen.has(url) || !title) continue;
    seen.add(url);
    results.push({ title, url, snippet });
  }
  return results;
}

async function searchDuckDuckGo(query, limit) {
  const html = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  if (!html.includes('result__a')) return []; // challenge or empty page

  const snippets = [];
  const snippetRe = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  let snippetMatch;
  while ((snippetMatch = snippetRe.exec(html)) !== null) {
    snippets.push(stripTags(snippetMatch[1]));
  }

  const results = [];
  const seen = new Set();
  const anchorRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let anchorMatch;
  let index = 0;
  while ((anchorMatch = anchorRe.exec(html)) !== null && results.length < limit) {
    const url = normalizeDuckUrl(anchorMatch[1]);
    const title = stripTags(anchorMatch[2]);
    const snippet = snippets[index] || '';
    index++;
    if (!/^https?:\/\//i.test(url) || url.includes('duckduckgo.com/y.js') || title.includes('Ad ·')) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, snippet });
  }
  return results;
}

async function searchMojeek(query, limit) {
  const html = await fetchText(`https://www.mojeek.com/search?q=${encodeURIComponent(query)}`);
  if (html.includes('challenge.js')) return []; // bot challenge

  const results = [];
  const seen = new Set();
  const blockRe = /<li class="r[0-9a-z ]*">([\s\S]*?)<\/li>/g;
  let block;
  while ((block = blockRe.exec(html)) !== null && results.length < limit) {
    const inner = block[1];
    const anchor = inner.match(/<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!anchor) continue;
    const url = anchor[1];
    const title = stripTags(anchor[2]);
    const snippet = stripTags(inner.match(/<p[^>]*class="s[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] || '');
    if (!title || seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, snippet });
  }
  return results;
}

const ENGINES = [
  searchBingRss,
  searchDuckDuckGo,
  searchMojeek
];

/* ---------- page text ---------- */

async function fetchPageText(url) {
  const html = (await fetchText(url)).slice(0, 400000);
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const text = cleaned.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return decodeEntities(text).slice(0, PAGE_CHAR_LIMIT);
}

/* ---------- public API ---------- */

/**
 * Search the web locally and pull readable text from the top pages.
 * @returns {Promise<Array<{title,url,snippet,page?}>>}
 */
async function searchWeb(query, { limit = 6, fetchPages = 3 } = {}) {
  const cleanedQuery = String(query || '').trim();
  if (!cleanedQuery) {
    throw new Error('Empty search query.');
  }

  let results = [];
  const failures = [];
  for (const engine of ENGINES) {
    try {
      results = await engine(cleanedQuery, limit);
      if (results.length > 0) break;
    } catch (err) {
      failures.push(err.message);
    }
  }

  if (results.length === 0) {
    if (failures.length > 0) {
      throw new Error(`No results (tried ${ENGINES.length} engines: ${failures[0]})`);
    }
    return [];
  }

  const toFetch = results.slice(0, Math.min(fetchPages, results.length));
  const pages = await Promise.allSettled(toFetch.map(result => fetchPageText(result.url)));
  pages.forEach((outcome, i) => {
    if (outcome.status === 'fulfilled' && outcome.value && outcome.value.length > 80) {
      toFetch[i].page = outcome.value;
    }
  });

  return results;
}

module.exports = { searchWeb, fetchPage: fetchPageText };
