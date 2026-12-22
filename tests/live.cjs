/* Checks the LIVE site (production), not a local copy. GitHub runs it after every push and once a day
   (.github/workflows/live.yml); run it yourself with:  cd tests && npm run live

   --wait-for-deploy  first waits (up to 10 minutes) until the live home page links the current
                      site.css version, which proves Cloudflare deployed this commit
   --base <url>       check another address (default: the canonical address in index.html)

   Fails on: a page that isn't 200, missing security headers, a redirect that changed, a sitemap URL
   that doesn't load, an expiring security.txt, a Stripe payment or billing link that doesn't answer,
   or console errors / failed same-site requests in a real browser. */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const stamp = require('../scripts/stamp-assets.cjs');

const ROOT = path.resolve(__dirname, '..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null; };
const CANON = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/<link rel="canonical" href="([^"]+)"/)[1].replace(/\/$/, '');
const BASE = (arg('--base') || CANON).replace(/\/$/, '');
const failures = [];
const warnings = [];
const fail = (msg) => { failures.push(msg); console.log('  ✗ ' + msg); };
const ok = (msg) => console.log('  ✓ ' + msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url, opts = {}) => fetch(url, { redirect: 'manual', headers: { 'user-agent': 'mm-websites-live-check' }, ...opts });

async function waitForDeploy() {
  const want = 'site.css?v=' + stamp.hashes()['assets/css/site.css'];
  const until = Date.now() + 10 * 60 * 1000;
  while (Date.now() < until) {
    try { if ((await (await get(BASE + '/?deploy-check=' + Date.now())).text()).includes(want)) return ok('deploy is live (' + want + ')'); } catch (e) { /* retry */ }
    await sleep(20000);
  }
  fail('the live site still does not link ' + want + ' after 10 minutes: the Cloudflare deploy may have failed (check Workers Builds)');
}

async function pages() {
  const routes = ['/', '/terms/', '/privacy/', '/refunds/'].concat(stamp.pages().filter((p) => p.startsWith('work/')).map((p) => '/' + p.replace(/index\.html$/, '')));
  for (const r of routes) {
    const res = await get(BASE + r);
    const html = await res.text();
    const missing = ['strict-transport-security', 'content-security-policy', 'x-content-type-options', 'permissions-policy'].filter((h) => !res.headers.get(h));
    if (res.status !== 200) fail(`${r}: status ${res.status}`);
    else if (missing.length) fail(`${r}: missing headers ${missing.join(', ')}`);
    else if (!/<title>[^<]+<\/title>/.test(html)) fail(`${r}: no title`);
    else ok(`${r} 200 with security headers`);
  }
  const lost = await get(BASE + '/this-page-does-not-exist/');
  if (lost.status === 404) ok('unknown address returns 404'); else fail('unknown address returned ' + lost.status);
}

async function redirects() {
  const host = new URL(BASE).host;
  /** @type {Array<[string, string, number]>} */
  const cases = [['/pricing', BASE + '/#pricing', 301], ['/privacy-policy', BASE + '/privacy/', 301], ['/privacy', BASE + '/privacy/', 301], ['/work/', BASE + '/#work', 301]];
  if (!host.startsWith('www.') && !/localhost|127\.0\.0\.1/.test(host)) cases.push(['https://www.' + host + '/terms/', BASE + '/terms/', 301]);
  const home = await (await get(BASE + '/')).text();
  const portal = (home.match(/href="(https:\/\/billing\.stripe\.com\/[^"]+)"/) || [])[1];
  if (portal) cases.push(['/billing', portal, 302]);
  for (const [from, to, status] of cases) {
    const res = await get(from.startsWith('http') ? from : BASE + from);
    if (res.status === status && res.headers.get('location') === to) ok(`${from} → ${to} (${status})`);
    else fail(`${from}: expected ${status} to ${to}, got ${res.status} ${res.headers.get('location')}`);
  }
}

async function sitemapAndSecurityTxt() {
  const sm = await (await get(BASE + '/sitemap.xml')).text();
  const locs = [...sm.matchAll(/<(?:image:)?loc>([^<]+)<\/(?:image:)?loc>/g)].map((m) => m[1].replace(CANON, BASE)); // pages and the case study screenshots
  const bad = [];
  for (const u of locs) { const s = (await get(u)).status; if (s !== 200) bad.push(`${u} (${s})`); }
  if (bad.length) fail('sitemap URLs not loading: ' + bad.join(', ')); else ok(`all ${locs.length} sitemap URLs (pages and images) load`);
  const txt = await (await get(BASE + '/.well-known/security.txt')).text();
  const exp = new Date((txt.match(/^Expires: (.+)$/m) || [])[1]);
  const days = (exp.getTime() - Date.now()) / 864e5;
  if (!(days > 0)) fail('security.txt has expired or has no Expires line');
  else if (days < 45) fail(`security.txt expires in ${Math.floor(days)} days: update Expires in .well-known/security.txt`);
  else ok(`security.txt valid for ${Math.floor(days)} more days`);
}

async function stripeLinks() {
  const home = await (await get(BASE + '/')).text();
  const links = [...new Set([...home.matchAll(/href="(https:\/\/(?:buy|billing)\.stripe\.com\/[^"]+)"/g)].map((m) => m[1]))];
  if (links.length < 3) fail(`expected the two payment links and Manage billing on the home page, found ${links.length}`);
  for (const u of links) {
    let s = 0;
    try { s = (await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (mm-websites-live-check)' } })).status; } catch (e) { s = 0; }
    if (s >= 200 && s < 400) ok(`Stripe link answers ${s}: ${u}`);
    else if (s === 403 || s === 429) { warnings.push(`Stripe link ${u} answered ${s} (bot protection?): check it by hand`); console.log(`  ! ${u}: ${s}`); }
    else fail(`Stripe link not answering (${s || 'no response'}): ${u}. Check the Payment Link is still active in Stripe`);
  }
}

async function browser() {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const origin = new URL(BASE).origin;
  for (const r of ['/', '/work/legendary-detailing/', '/terms/']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location().url || '')); });
    page.on('pageerror', (e) => problems.push('page error: ' + e.message));
    page.on('requestfailed', (q) => { if (q.url().startsWith(origin)) problems.push('failed: ' + q.url()); });
    page.on('response', (s) => { if (s.url().startsWith(origin) && s.status() >= 400) problems.push(`${s.status()}: ${s.url()}`); });
    await page.goto(BASE + r, { waitUntil: 'networkidle' });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((f) => setTimeout(f, 60)); } });
    await page.waitForLoadState('networkidle');
    const real = problems.filter((p) => !/cloudflareinsights/.test(p)); // the analytics beacon can be blocked by the network; it isn't the site
    if (real.length) fail(`${r} in a browser: ${real.join(' | ')}`); else ok(`${r} renders on a phone with no errors`);
    await ctx.close();
  }
  await b.close();
}

(async () => {
  console.log('Live check of ' + BASE);
  if (process.argv.includes('--wait-for-deploy')) await waitForDeploy();
  if (!failures.length) {
    for (const step of [pages, redirects, sitemapAndSecurityTxt, stripeLinks, browser]) {
      try { await step(); } catch (e) { fail(`${step.name}: ${e.message}`); }
    }
  }
  if (warnings.length) console.log('\nWarnings:\n- ' + warnings.join('\n- '));
  if (failures.length) { console.error(`\n${failures.length} problem(s) on the live site:\n- ` + failures.join('\n- ')); process.exit(1); }
  console.log('\nThe live site is healthy.');
})();
