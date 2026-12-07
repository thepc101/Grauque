// Local web search — no API key, no third-party search service.
// Runs from the user's Mac through a fallback chain of open endpoints:
// DuckDuckGo's HTML results, Yahoo Search organic results, then Mojeek,
// withrelevance validation so poisoned/static feeds are discarded.

const { net } = require('electron');

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const FETCH_TIMEOUT_MS = 8500;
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
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&middot;/g, '·')
    .replace(/&bull;/g, '•')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function sanitizeSearchQuery(raw) {
  let query = String(raw || '').trim();
  query = query.replace(/^(?:uh+|um+|hey|ok(?:ay)?|please)\s+/i, '');
  query = query.replace(/^(?:can\s+you\s+|could\s+you\s+|would\s+you\s+)?(?:please\s+)?(?:quickly\s+)?/i, '');
  query = query.replace(/^(?:use\s+)?(?:web\s*search|websearch|search\s+the\s+web|search\s+online|search\s+the\s+internet|web\s+research|research|google|look\s*up|browse)\s+(?:for\s+|about\s+|on\s+|into\s+|the\s+)?/i, '');
  query = query.replace(/^(?:search|searching)\s+(?:for\s+|about\s+|on\s+)?/i, '');
  query = query.replace(/[.?!]+$/, '').trim();
  return query || String(raw || '').trim();
}

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch (_) {
    return '';
  }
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

function normalizeYahooUrl(href) {
  let url = decodeEntities(href || '');
  const ru = url.match(/\/RU=([^/]+)\/RK=/);
  if (ru) {
    try { url = decodeURIComponent(ru[1]); } catch (_) { /* keep original */ }
  }
  return url;
}

function isAdOrTrackerUrl(url) {
  if (!/^https?:\/\//i.test(url)) return true;
  return /bing\.com\/aclick|duckduckgo\.com\/y\.js|yahoo\.com\/|gemini\.yahoo|doubleclick\.net|googleadservices/i.test(url);
}

function scoreResultsRelevance(query, results) {
  if (!Array.isArray(results) || results.length === 0) return 0;
  const tokens = String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 2 && !['the', 'and', 'for', 'with', 'what', 'who', 'how', 'why', 'when', 'where', 'from', 'into', 'about'].includes(t));
  if (tokens.length === 0) return 1;

  let matchedResults = 0;
  for (const r of results) {
    const hay = `${r.title || ''} ${r.url || ''} ${r.snippet || ''}`.toLowerCase();
    const hits = tokens.filter(tok => hay.includes(tok)).length;
    if (hits > 0) matchedResults += hits;
  }
  return matchedResults;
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

// Brave Search — the only one of the four that still serves plain organic
// HTML to non-browser clients. Titles come from the result title attribute,
// and the real URL is rebuilt from the <cite> breadcrumb because hrefs are
// /go/v1/ tracking redirects we deliberately never follow.
function braveUrlFromCite(citeInner) {
  const text = String(citeInner || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // "https:// developer.apple.com › documentation › macos-15-release-notes"
  const m = text.match(/^https?:\/\/\s*([a-z0-9.-]+)(?:\s*›\s*(.*))?$/i);
  if (!m) return '';
  const domain = m[1];
  const segments = String(m[2] || '')
    .split('›')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => (segment.includes('%') ? segment : encodeURIComponent(segment)));
  return `https://${domain}${segments.length ? '/' + segments.join('/') : ''}`;
}

function parseBraveResults(html, limit = 6) {
  const results = [];
  const seen = new Set();
  const blockRe = /<div class="snippet[^"]*" data-pos="\d+" data-type="web"[\s\S]*?(?=<div class="snippet |<\/main>|$)/g;
  let block;
  while ((block = blockRe.exec(html)) !== null && results.length < limit) {
    const cite = block[0].match(/<cite class="snippet-url[^"]*"[^>]*>([\s\S]*?)<\/cite>/);
    const url = cite ? braveUrlFromCite(cite[1]) : '';
    const titleTag = block[0].match(/<div[^>]*class="title search-snippet-title[^"]*"[^>]*>/);
    const titleAttr = titleTag ? titleTag[0].match(/title="([^"]*)"/) : null;
    const title = titleAttr ? decodeEntities(titleAttr[1]).trim() : '';
    const snippetMatch = block[0].match(/<div class="generic-snippet[^"]*"[^>]*>[\s\S]*?<div class="content[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]) : '';
    if (!url || !title || isAdOrTrackerUrl(url) || seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, domain: extractDomain(url), snippet });
  }
  return results;
}

async function searchBrave(query, limit) {
  const html = await fetchText(`https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`);
  if (!html.includes('data-type="web"')) return [];
  return parseBraveResults(html, limit);
}

async function searchDuckDuckGo(query, limit) {
  const html = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  if (!html.includes('result__a')) return [];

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
    if (isAdOrTrackerUrl(url) || title.includes('Ad ·') || !title) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, domain: extractDomain(url), snippet });
  }
  return results;
}

async function searchYahoo(query, limit) {
  const html = await fetchText(`https://search.yahoo.com/search?p=${encodeURIComponent(query)}`);
  const results = [];
  const seen = new Set();

  const blockRe = /<div[^>]*class="[^"]*\balgo\b[^"]*"[\s\S]*?<h3[^>]*class="[^"]*title[^"]*"[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]{0,1800}?(?:<div[^>]*class="[^"]*compText[^"]*"[^>]*>([\s\S]*?)<\/div>|<p[^>]*class="[^"]*s-desc[^"]*"[^>]*>([\s\S]*?)<\/p>)/gi;
  let match;
  while ((match = blockRe.exec(html)) !== null && results.length < limit) {
    const url = normalizeYahooUrl(match[1]);
    let title = stripTags(match[2]);
    // Clean Yahoo breadcrumb prefixes like "domain.com https://domain.com › path "
    title = title.replace(/^[a-z0-9.-]+\s+https?:\/\/[^\s]+(?:\s+›\s+[^\s]+)*\s+/i, '').trim();
    const snippet = stripTags(match[3] || match[4] || '');
    if (isAdOrTrackerUrl(url) || !title || title.length > 180) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, domain: extractDomain(url), snippet });
  }
  return results;
}

async function searchMojeek(query, limit) {
  const html = await fetchText(`https://www.mojeek.com/search?q=${encodeURIComponent(query)}`);
  if (html.includes('challenge.js')) return [];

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
    if (!title || isAdOrTrackerUrl(url) || seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, domain: extractDomain(url), snippet });
  }
  return results;
}

async function searchDomainDirect(query) {
  const trimmed = String(query || '').trim();
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/?$/i.test(trimmed)) return [];
  const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const html = (await fetchText(url)).slice(0, 200000);
    const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || trimmed);
    const metaDesc = stripTags(
      html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
      ''
    );
    const page = cleanHtmlToText(html);
    if (title || page.length > 60) {
      return [{
        title: title || trimmed,
        url,
        domain: extractDomain(url),
        snippet: metaDesc || page.slice(0, 280),
        page
      }];
    }
  } catch (_) {
    // Domain may not resolve directly; search engines will handle it.
  }
  return [];
}

const ENGINES = [
  searchBrave,
  searchDuckDuckGo,
  searchYahoo,
  searchMojeek
];

/* ---------- page text ---------- */

function cleanHtmlToText(html, limit = PAGE_CHAR_LIMIT) {
  const cleaned = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const text = cleaned.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return decodeEntities(text).slice(0, limit);
}

async function fetchPageText(url) {
  const html = (await fetchText(url)).slice(0, 400000);
  return cleanHtmlToText(html);
}

/* ---------- public API ---------- */

/**
 * Search the web locally and pull readable text from the top pages.
 * @returns {Promise<Array<{title,url,domain,snippet,page?}>>}
 */
async function searchWeb(query, { limit = 6, fetchPages = 2 } = {}) {
  const cleanedQuery = sanitizeSearchQuery(query);
  if (!cleanedQuery) {
    throw new Error('Empty search query.');
  }

  // If the query looks like a domain (e.g. "codestarters.org"), also probe the domain directly.
  const directPromise = searchDomainDirect(cleanedQuery);

  let results = [];
  const failures = [];
  for (const engine of ENGINES) {
    try {
      const candidate = await engine(cleanedQuery, limit);
      if (candidate.length > 0 && scoreResultsRelevance(cleanedQuery, candidate) > 0) {
        results = candidate;
        break;
      }
    } catch (err) {
      failures.push(err.message);
    }
  }

  const directResults = await directPromise;
  if (directResults.length > 0) {
    const existingUrls = new Set(directResults.map(r => r.url));
    results = [...directResults, ...results.filter(r => !existingUrls.has(r.url))].slice(0, limit);
  }

  if (results.length === 0) {
    if (failures.length > 0) {
      throw new Error(`No results (tried ${ENGINES.length} engines: ${failures[0]})`);
    }
    return [];
  }

  const toFetch = results.filter(r => !r.page).slice(0, Math.min(fetchPages, results.length));
  const pages = await Promise.allSettled(toFetch.map(result => fetchPageText(result.url)));
  pages.forEach((outcome, i) => {
    if (outcome.status === 'fulfilled' && outcome.value && outcome.value.length > 80) {
      toFetch[i].page = outcome.value;
    }
  });

  return results;
}

module.exports = {
  searchWeb,
  fetchPage: fetchPageText,
  cleanHtmlToText,
  parseBraveResults,
  sanitizeSearchQuery,
  scoreResultsRelevance
};
