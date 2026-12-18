const assert = require('assert');
const { parseBraveResults, fetchPage } = require('../src/main/web-search');

// A faithful slice of search.brave.com's current markup: two web results,
// one video cluster that must be ignored, and cite breadcrumbs whose hrefs
// are /go/v1/ tracking redirects (never used).
const braveHtml = `
<main id="search-page">
<div class="snippet svelte-jmfu5f" data-pos="0" data-type="web" data-keynav="true"><div class="result-body svelte-1rq4ngz"><div class="result-wrapper svelte-1rq4ngz"><div class="result-content svelte-1rq4ngz"><a href="/go/v1/AVI8Ktoken" target="_self" class="svelte-14r20fy l1"><div class="site-name-wrapper svelte-on1hvy"><div class="url-wrapper svelte-on1hvy"><cite class="snippet-url desktop-small-regular t-tertiary svelte-on1hvy"><!--[0-->https://<!--]-->developer.apple.com <span class="text-ellipsis">› documentation  › macos-release-notes  › macos-15-release-notes</span></cite> <!--[-1--><!--]--></div></div> <!--[-1--><!--]--></div><!----> <div class="title search-snippet-title line-clamp-1 svelte-14r20fy" title="macOS Sequoia 15 Release Notes &amp; Changes | Apple Developer Documentation">macOS Sequoia 15 Release Notes &amp; Changes | Apple Developer Documentation</div></a><!----> <!--[0--><div class="generic-snippet svelte-1cwdgg3"><div class="content desktop-default-regular t-primary line-clamp-dynamic svelte-1cwdgg3"><!--[-1--><!--]--> <!---->Fixed: For apps linked on <strong>macOS</strong> 15 / iOS 18 or newer, the default User-Agent request header field value<!----></div> <!--[-1--><!--]--></div></div></div></div>
<div class="snippet svelte-jmfu5f" data-pos="1" data-type="web" data-keynav="true"><div class="result-body svelte-1rq4ngz"><div class="result-content svelte-1rq4ngz"><a href="/go/v1/AVI8token2" target="_self" class="svelte-14r20fy l1"><div class="url-wrapper svelte-on1hvy"><cite class="snippet-url desktop-small-regular t-tertiary svelte-on1hvy"><!--[0-->https://<!--]-->en.wikipedia.org <span class="text-ellipsis">› wiki  › MacOS_Sequoia</span></cite></div> <div class="title search-snippet-title line-clamp-1 svelte-14r20fy" title="macOS Sequoia - Wikipedia">macOS Sequoia - Wikipedia</div></a><!----> <div class="generic-snippet svelte-1cwdgg3"><div class="content desktop-default-regular t-primary line-clamp-dynamic svelte-1cwdgg3"><strong>See Apple's official release notes</strong>, and official security update contents.</div></div></div></div>
<div class="snippet svelte-jmfu5f" data-pos="2" data-type="videos" data-keynav="true"><a href="https://www.youtube.com/watch?v=ePR6Uke69cM"><div class="enrichment-card-site svelte-kobgr0"><span>YouTube</span></div><div class="desktop-small-semibold t-secondary line-clamp-2">Everything NEW for Mac in MacOS 15.6.1 Sequoia.</div></a></div>
<div class="snippet svelte-1ajsqxo" data-pos="3" data-type="cluster"><a href="https://developer.apple.com/xcode/" class="title desktop-default-regular">Xcode</a><div class="description">Cluster result to ignore.</div></div>
</main>`;

const results = parseBraveResults(braveHtml, 6);
assert.strictEqual(results.length, 2, 'only data-type="web" results are kept');
assert.strictEqual(results[0].title, 'macOS Sequoia 15 Release Notes & Changes | Apple Developer Documentation', 'title comes from the title attribute, entities decoded');
assert.strictEqual(
  results[0].url,
  'https://developer.apple.com/documentation/macos-release-notes/macos-15-release-notes',
  'url is reconstructed from the cite breadcrumb, not the /go/v1 redirect'
);
assert.strictEqual(results[0].domain, 'developer.apple.com');
assert(results[0].snippet.includes('Fixed: For apps linked on macOS 15'), 'snippet text is extracted and stripped: ' + results[0].snippet);
assert.strictEqual(results[1].url, 'https://en.wikipedia.org/wiki/MacOS_Sequoia');
assert(results[1].snippet.includes("See Apple's official release notes"), 'bold tags are stripped from snippets');

// No web blocks (captcha/challenge page) → empty, never a throw.
assert.deepStrictEqual(parseBraveResults('<html><title>Captcha</title></html>', 6), []);
// Limit is honored.
assert.strictEqual(parseBraveResults(braveHtml, 1).length, 1);
// A web block without a usable cite is skipped, not half-added.
const citeless = braveHtml.replace(/<cite[\s\S]*?<\/cite>/, '');
assert.deepStrictEqual(parseBraveResults(citeless, 6), [results[1]]);

console.log('web-search brave: ok');

(async () => {
  await assert.rejects(
    fetchPage('http://127.0.0.1/private'),
    (error) => error && error.code === 'UNSAFE_URL',
    'page reads must reject private hosts before any network request'
  );
  console.log('web-search fetch safety: ok');
})().catch((error) => { console.error(error); process.exit(1); });
