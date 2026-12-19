#!/usr/bin/env node
/* AVO Advertising: end-to-end tests.
 *
 * Serves the whole M&M repo with the security headers from /_headers (same CSP as
 * Cloudflare), then drives every page in Chromium (with software WebGL, so the 3D hero
 * really renders) using Playwright and axe-core.
 *
 *   cd clients/avo-advertising/tests && NODE_PATH=/opt/node-tools/node_modules node site.test.cjs
 */
const http = require('http'), fs = require('fs'), path = require('path');
const SITE = path.resolve(__dirname, '..');
const ROOT = path.resolve(SITE, '../..');
const BASE_PATH = '/clients/avo-advertising/';
const LIVE_URL = 'https://avoad.com/';
const req = (m) => { try { return require(m); } catch (e) { return require(path.join(ROOT, 'tests/node_modules', m)); } };
const { chromium } = req('playwright');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: [__dirname, path.join(ROOT, 'tests')] }), 'utf8');

const PAGES = ['', 'services/', 'pricing/', 'about/', 'contact/'];
const EMAIL = 'avoadvertisement@yahoo.com';
const WIDTHS = [320, 390, 768, 1024, 1440];
const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/* ---------- a small server that applies /_headers like Cloudflare ---------- */
const rules = []; let cur = null;
for (const l of fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n')) {
  if (!l.trim() || l.startsWith('#')) continue;
  if (!/^\s/.test(l)) { cur = { pat: l.trim(), h: {} }; rules.push(cur); } else { const i = l.indexOf(':'); cur.h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
}
const match = (p, u) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(u);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.webm': 'video/webm', '.mp4': 'video/mp4' };
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  let f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u), st = 200;
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { f = path.join(SITE, '404.html'); st = 404; }
  const h = { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' };
  for (const x of rules) if (match(x.pat, u)) Object.assign(h, x.h);
  const body = fs.readFileSync(f);
  const range = q.headers.range && /bytes=(\d*)-(\d*)/.exec(q.headers.range);
  if (range && /^video/.test(h['Content-Type'])) {
    const s = +range[1] || 0, e = range[2] ? +range[2] : body.length - 1;
    Object.assign(h, { 'Content-Range': `bytes ${s}-${e}/${body.length}`, 'Accept-Ranges': 'bytes', 'Content-Length': e - s + 1 });
    r.writeHead(206, h); return r.end(body.subarray(s, e + 1));
  }
  r.writeHead(st, h); r.end(body);
});

/* ---------- tiny test runner ---------- */
let passed = 0; const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failures.push(name); console.log('  FAIL ' + name + '\n       ' + String(e && e.message || e).split('\n').slice(0, 12).join('\n       ')); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => assert(a === b, (m || 'expected equal') + `: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');

(async () => {
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const URL0 = ORIGIN + BASE_PATH;
  const browser = await chromium.launch({ args: GL_ARGS });

  async function open(route, opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage(); const problems = []; const requests = [];
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message/.test(m.text())) problems.push('console ' + m.type() + ': ' + m.text()); }); // GPU driver performance notes from software WebGL are not page errors
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('requestfailed', (r) => { const f = r.failure() && r.failure().errorText; if (!/ERR_ABORTED/.test(f || '')) problems.push('failed: ' + r.url() + ' ' + f); });
    page.on('response', (r) => { if (r.status() >= 400 && !(opts.allow404 && r.url().split('?')[0] === URL0 + route)) problems.push(r.status() + ' ' + r.url()); });
    page.on('request', (r) => requests.push(r.url()));
    const resp = await page.goto(URL0 + route, { waitUntil: 'networkidle' });
    return { ctx, page, problems, requests, resp };
  }
  const html = (route) => fs.readFileSync(path.join(SITE, route, 'index.html'), 'utf8');
  const lds = (s) => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

  console.log('AVO Advertising site tests');

  /* ---------- static content ---------- */
  await test('every page has one h1, lang, viewport, charset and no noindex (live)', async () => {
    for (const p of PAGES) {
      const s = html(p);
      eq((s.match(/<h1[\s>]/g) || []).length, 1, p + ' h1 count');
      assert(/<html lang="en(-US)?"/.test(s), p + ' lang');
      assert(/<meta name="viewport"/.test(s) && /<meta charset="utf-8">/i.test(s), p + ' meta');
      assert(!/<meta name="robots" content="noindex/.test(s), p + ' must not be noindex when live');
    }
  });

  await test('titles and meta descriptions are unique and the right length', async () => {
    const titles = new Set(), descs = new Set();
    for (const p of PAGES) {
      const s = html(p);
      const t = decode((s.match(/<title>([^<]+)<\/title>/) || [])[1] || ''), d = decode((s.match(/<meta name="description" content="([^"]+)"/) || [])[1] || '');
      assert(t && d, p + ' missing title/description');
      assert(t.length <= 65, `${p} title is ${t.length} chars: ${t}`); assert(d.length >= 70 && d.length <= 165, `${p} description is ${d.length} chars`);
      assert(!titles.has(t) && !descs.has(d), p + ' duplicate title/description'); titles.add(t); descs.add(d);
    }
  });

  await test('canonical, Open Graph and Twitter tags point at the page itself', async () => {
    for (const p of PAGES) {
      const s = html(p);
      const canon = (s.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
      eq(canon, LIVE_URL + p, p + ' canonical');
      eq((s.match(/<meta property="og:url" content="([^"]+)"/) || [])[1], canon, p + ' og:url');
      for (const tag of ['og:title', 'og:description', 'og:image', 'og:type']) assert(s.includes(`property="${tag}"`), p + ' ' + tag);
      assert(s.includes('name="twitter:card" content="summary_large_image"'), p + ' twitter card');
    }
    assert(fs.existsSync(path.join(SITE, 'assets/img/og-image.jpg')), 'og image file');
  });

  await test('structured data parses and carries the verified email, country and both bundle prices', async () => {
    for (const p of PAGES) {
      const blocks = lds(html(p)); assert(blocks.length, p + ' has JSON-LD');
      const all = JSON.stringify(blocks);
      assert(!/aggregateRating|"review"|foundingDate|founder|telephone|streetAddress/i.test(all), p + ' JSON-LD has an unverified field');
      const biz = blocks.find((b) => b['@type'] === 'ProfessionalService');
      assert(biz, p + ' business block');
      eq(biz.email, EMAIL, 'email'); eq(biz.address.addressCountry, 'US', 'country');
      const offers = biz.makesOffer.map((o) => o.name + ' ' + (o.priceSpecification ? o.priceSpecification.map((x) => x.price).join('/') : o.price));
      for (const o of ['AVO Bundle 350/65.00', 'AVO Signature Bundle 700/89.99', 'Single Graphic / Poster 7.99', '3-Pack Graphic Bundle 19.99', 'Single AI Video (0–30 Seconds) 20.00', 'Single AI Video (31–60 Seconds) 35.00', '3-Video Pack (Any Length) 115.00']) assert(offers.includes(o), 'offer ' + o + ' in ' + offers);
    }
  });

  await test('FAQ structured data matches the visible questions word for word', async () => {
    const s = html('pricing/');
    const faq = lds(s).find((b) => b['@type'] === 'FAQPage'); assert(faq, 'FAQPage on pricing');
    const visible = [...s.matchAll(/<summary>([\s\S]*?)<\/summary>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, '')).trim());
    eq(faq.mainEntity.length, visible.length, 'FAQ count');
    const plain = decode(s.replace(/<[^>]+>/g, ''));
    faq.mainEntity.forEach((q, i) => { eq(q.name, visible[i], 'question ' + (i + 1)); assert(plain.includes(q.acceptedAnswer.text), 'answer not visible: ' + q.name); });
  });

  await test('prices are exactly the ones AVO gave, everywhere they appear', async () => {
    for (const p of PAGES) {
      const text = decode(html(p).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' '));
      const money = text.match(/\$\s?[\d,.]+/g) || [];
      assert(money.every((m) => ['$350', '$700', '$65.00', '$89.99', '$7.99', '$19.99', '$20', '$35', '$115', '$6.66'].includes(m.replace(/\s/g, '').replace(/[.,]+$/, ''))), p + ' unexpected price: ' + money);
    }
    const pr = decode(html('pricing/').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
    for (const s of ['AVO Bundle', 'AVO Signature Bundle', '$350', '$65.00', '$700', '$89.99', 'Create More. Spend Smarter.', 'Single Graphic / Poster $7.99', '3-Pack Graphic Bundle $19.99', 'Single AI Video (0–30 Seconds) $20', 'Single AI Video (31–60 Seconds) $35', '3-Video Pack (Any Length) $115']) assert(pr.includes(s), 'pricing shows ' + s);
  });

  await test('no invented claims: testimonials, ratings, client counts, years, awards, guarantees, phone numbers', async () => {
    const banned = [/testimonial/i, /\breviews?\b/i, /★|⭐|\b\d(\.\d)? stars?\b/i, /\b\d+\+? (clients|businesses|brands|projects|customers)\b/i, /\byears? (of )?experience\b/i, /since (19|20)\d\d/i, /\baward/i, /guarantee/i, /\btrusted by\b/i, /#1\b|number one/i, /\bfree\b/i, /\(\d{3}\)\s?\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b/, /hello@|mnmwebsitesforyou@/i, /—/];
    const files = [...PAGES.map((p) => path.join(p, 'index.html')), '404.html', 'llms.txt'];
    for (const f of files) {
      const text = fs.readFileSync(path.join(SITE, f), 'utf8');
      for (const b of banned) assert(!b.test(text), `${f} contains ${b}`);
    }
  });

  await test('sitemap lists all 5 pages and robots.txt allows crawling (live)', async () => {
    const locs = [...fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    eq(locs.length, PAGES.length, 'sitemap URL count');
    for (const p of PAGES) assert(locs.includes(LIVE_URL + p), 'sitemap has ' + p);
    const rb = fs.readFileSync(path.join(SITE, 'robots.txt'), 'utf8');
    assert(/Allow: \/\s/.test(rb) && !/Disallow: \/\s/.test(rb) && /Sitemap: https:\/\/avoad\.com\/sitemap\.xml/.test(rb), 'robots live rules');
  });

  /* ---------- browser ---------- */
  await test('every page loads under the production CSP with no errors or failed requests (desktop and phone)', async () => {
    for (const p of PAGES) for (const o of [{}, { w: 390, h: 844, mobile: true }]) {
      const { ctx, page, problems, resp } = await open(p, o);
      eq(resp.status(), 200, p + ' status');
      assert(/script-src 'self'/.test(resp.headers()['content-security-policy'] || ''), 'CSP header served');
      await page.evaluate(async () => { document.documentElement.style.scrollBehavior = 'auto'; for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); } });
      await page.waitForTimeout(600);
      assert(!problems.length, p + ' ' + (o.mobile ? 'phone' : 'desktop') + ':\n' + problems.join('\n'));
      await ctx.close();
    }
  });

  await test('without a real GPU (software WebGL) the hero keeps the still frame and skips three.js', async () => {
    const { ctx, page, requests } = await open('');
    await page.waitForTimeout(1500);
    assert(!(await page.$('.hero.is-3d')), 'no 3D on software rendering');
    assert(await page.locator('.hero__still').isVisible(), 'still frame shown');
    assert(!requests.some((u) => /three\.module/.test(u)), 'three.js not downloaded');
    await ctx.close();
  });

  await test('the 3D hero renders with WebGL, draws real pixels and reacts to the cursor', async () => {
    const { ctx, page, problems } = await open('?force3d');
    await page.waitForSelector('.hero.is-3d', { timeout: 15000 });
    const before = await page.$eval('#hero-canvas', (c) => c.width * c.height);
    assert(before > 100000, 'canvas sized ' + before);
    // read real pixels from screenshots of the scene's area (a WebGL canvas can't be read back directly)
    const box = await page.locator('#hero-canvas').boundingBox();
    const clip = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.15, width: box.width * 0.45, height: box.height * 0.7 };
    const pixels = async () => { const png = (await page.screenshot({ clip })).toString('base64'); return page.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const o = document.createElement('canvas'); o.width = 64; o.height = 48; const g = o.getContext('2d'); g.drawImage(im, 0, 0, 64, 48); const d = g.getImageData(0, 0, 64, 48).data; const out = []; for (let i = 0; i < d.length; i += 4) out.push((d[i] + d[i + 1] + d[i + 2]) / 3); return out; }, png); };
    await page.mouse.move(200, 200); await page.waitForTimeout(400);
    const a = await pixels();
    const lit = a.filter((v) => v > 90).length;
    assert(lit > 60, 'scene has bright chrome and neon (' + lit + ' bright pixels)');
    await page.mouse.move(1350, 820); await page.waitForTimeout(1000);
    const b = await pixels();
    const diff = a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 25 ? 1 : 0), 0);
    assert(diff > 40, 'scene moved with the cursor (' + diff + ' changed pixels)');
    assert(await page.locator('.hero__title').isVisible(), 'headline visible over the scene');
    assert(!problems.length, problems.join('\n'));
    await ctx.close();
  });

  await test('reduced motion keeps the still image and never downloads three.js or the video', async () => {
    const { ctx, page, requests } = await open('', { reduced: true });
    await page.waitForTimeout(1500);
    assert(!(await page.$('.hero.is-3d')), 'no 3D with reduced motion');
    assert(await page.locator('.hero__still').isVisible(), 'still visible');
    assert(!requests.some((u) => /three\.module|\.webm|\.mp4/.test(u)), 'heavy files skipped');
    eq(await page.$eval('.reveal', (e) => getComputedStyle(e).opacity), '1', 'content visible without animation');
    await ctx.close();
  });

  await test('the Higgsfield reel plays muted and inline on desktop, and is skipped on phones', async () => {
    const a = await open('');
    await a.page.locator('.reel').scrollIntoViewIfNeeded();
    await a.page.waitForFunction(() => { const v = document.querySelector('.reel__video'); return v && v.currentSrc && !v.paused; }, null, { timeout: 10000 });
    const v = await a.page.$eval('.reel__video', (v) => ({ muted: v.muted, inline: v.playsInline, loop: v.loop }));
    assert(v.muted && v.inline && v.loop, 'video attrs ' + JSON.stringify(v));
    await a.ctx.close();
    const b = await open('', { w: 390, h: 844, mobile: true });
    await b.page.locator('.reel').scrollIntoViewIfNeeded(); await b.page.waitForTimeout(1500);
    assert(!b.requests.some((u) => /\.(webm|mp4)$/.test(u)), 'phones keep the poster');
    assert(await b.page.locator('.reel__poster').isVisible(), 'poster shown');
    await b.ctx.close();
  });

  await test('no horizontal scrolling at 320, 390, 768, 1024 and 1440 px', async () => {
    for (const p of [...PAGES, '404.html']) {
      const { ctx, page } = await open(p, { allow404: true });
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(wide <= 0, `${p || 'home'} overflows by ${wide}px at ${w}px`);
      }
      await ctx.close();
    }
  });

  await test('axe-core finds no accessibility violations (desktop and phone)', async () => {
    for (const p of [...PAGES, '404.html']) for (const o of [{}, { w: 390, h: 844, mobile: true }]) {
      const { ctx, page } = await open(p, { ...o, reduced: true, allow404: true });
      await page.evaluate(AXE);
      const v = await page.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => x.id + ': ' + x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')));
      assert(!v.length, `${p || 'home'} ${o.mobile ? 'phone' : 'desktop'}:\n` + v.join('\n'));
      await ctx.close();
    }
  });

  await test('internal links and in-page anchors all resolve', async () => {
    const seen = new Set();
    for (const p of [...PAGES, '404.html']) {
      const { ctx, page } = await open(p, { allow404: true });
      for (const l of await page.$$eval('a[href]', (as) => as.map((a) => a.href))) {
        const u = new URL(l);
        if (u.origin !== ORIGIN) continue;
        const key = u.pathname + u.hash; if (seen.has(key)) continue; seen.add(key);
        assert(u.pathname.startsWith(BASE_PATH), 'link leaves the client folder: ' + l);
        const r = await page.request.get(ORIGIN + u.pathname);
        eq(r.status(), 200, 'link ' + u.pathname + ' on ' + (p || 'home'));
        if (u.hash.length > 1) assert((await r.text()).includes(`id="${decodeURIComponent(u.hash.slice(1))}"`), 'missing anchor ' + key);
      }
      await ctx.close();
    }
  });

  await test('email links use the verified address everywhere', async () => {
    for (const p of PAGES) {
      const mails = [...html(p).matchAll(/href="mailto:([^"?]+)/g)].map((m) => m[1]);
      assert(mails.length >= 1 && mails.every((m) => m === EMAIL), p + ' mailto ' + mails);
    }
  });

  await test('every image loads, has alt text and the width/height it is drawn at', async () => {
    for (const p of PAGES) {
      const { ctx, page } = await open(p, { reduced: true });
      await page.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } });
      await page.waitForLoadState('networkidle');
      const bad = await page.$$eval('img', (is) => is.filter((i) => !i.complete || !i.naturalWidth || !i.hasAttribute('alt') || !i.getAttribute('width') || !i.getAttribute('height') || (Math.abs(i.naturalWidth / i.naturalHeight - (+i.getAttribute('width')) / (+i.getAttribute('height'))) > 0.03 * (i.naturalWidth / i.naturalHeight))).map((i) => i.currentSrc || i.src));
      assert(!bad.length, (p || 'home') + ' bad images: ' + bad.join(', '));
      await ctx.close();
    }
  });

  await test('buttons, links and controls are at least 44 px tall on a phone', async () => {
    for (const p of PAGES) {
      const { ctx, page } = await open(p, { w: 390, h: 844, mobile: true });
      const small = await page.$$eval('a.btn, button, .nav__list a, .foot__list a, .jump a, .crumbs a, input:not([type=hidden]):not(.hp), select, textarea, .chip span, .consent, summary', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden], .nav__list:not(.is-open)') && !['checkbox', 'radio'].includes(e.type) && r.height < 44; }).map((e) => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().height)));
      assert(!small.length, (p || 'home') + ' small targets: ' + small.join(', '));
      await ctx.close();
    }
  });

  await test('mobile menu opens, makes the page behind it inert and closes with Escape', async () => {
    const { ctx, page } = await open('', { w: 390, h: 844, mobile: true });
    const t = page.locator('.nav__toggle');
    assert(await t.isVisible(), 'menu button visible');
    await t.click(); eq(await t.getAttribute('aria-expanded'), 'true', 'expanded');
    assert(await page.locator('#nav-list a', { hasText: 'Pricing' }).isVisible(), 'links visible');
    assert(await page.evaluate(() => document.querySelector('main').inert === true), 'main inert');
    await page.keyboard.press('Escape');
    eq(await t.getAttribute('aria-expanded'), 'false', 'closed by Escape');
    assert(await page.evaluate(() => document.activeElement.classList.contains('nav__toggle')), 'focus back on the button');
    await t.click(); await page.locator('#nav-list a', { hasText: 'Pricing' }).click();
    await page.waitForURL(/pricing\/$/);
    await ctx.close();
  });

  await test('desktop nav marks the current page', async () => {
    for (const [p, label] of [['services/', 'Services'], ['pricing/', 'Pricing'], ['about/', 'About'], ['contact/', 'Contact']]) {
      const { ctx, page } = await open(p);
      eq(await page.locator('#nav-list [aria-current="page"]').innerText(), label, p);
      await ctx.close();
    }
  });

  await test('cards tilt in 3D under the mouse and settle back when it leaves', async () => {
    const { ctx, page } = await open('pricing/');
    const card = page.locator('#bundle-signature');
    await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(900);
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.1); await page.waitForTimeout(250);
    const t = await card.evaluate((e) => ({ rx: e.style.getPropertyValue('--rx'), ry: e.style.getPropertyValue('--ry'), cls: e.classList.contains('is-tilting') }));
    assert(t.cls && parseFloat(t.ry) > 2 && parseFloat(t.rx) > 2, 'tilted ' + JSON.stringify(t));
    await page.mouse.move(5, 5); await page.waitForTimeout(250);
    eq(await card.evaluate((e) => e.style.getPropertyValue('--ry')), '0deg', 'settles back');
    await ctx.close();
  });

  await test('bundle and service buttons carry the choice into the contact form', async () => {
    const { ctx, page } = await open('pricing/');
    await page.click('#bundle-signature a'); await page.waitForURL(/contact\/\?bundle=signature/);
    eq(await page.inputValue('#f-bundle'), 'AVO Signature Bundle', 'bundle preselected');
    await page.goto(URL0 + 'services/'); await page.click('#graphics a.btn'); await page.waitForURL(/service=graphics/);
    assert(await page.locator('input[name="services"][value="Eye-catching graphics"]').isChecked(), 'service preselected');
    await ctx.close();
  });

  await test('the form shows clear errors, focuses the first problem and checks the email', async () => {
    const { ctx, page } = await open('contact/');
    await page.click('#f-submit');
    for (const id of ['f-name', 'f-email', 'f-msg', 'f-consent']) {
      assert(await page.locator('#' + id + '-err').isVisible(), id + ' error visible');
      eq(await page.getAttribute('#' + id, 'aria-invalid'), 'true', id + ' aria-invalid');
    }
    eq(await page.evaluate(() => document.activeElement.id), 'f-name', 'focus on first problem');
    assert(/4 things need fixing/.test(await page.textContent('#f-status')), 'status message');
    await page.fill('#f-email', 'nope@'); await page.locator('#f-email').blur();
    assert(/name@example\.com/.test(await page.textContent('#f-email-err')), 'email message');
    await page.fill('#f-email', 'sam@example.com'); eq(await page.getAttribute('#f-email', 'aria-invalid'), 'false', 'fixed while typing');
    assert(!(await page.locator('.err:visible').filter({ hasText: /business|website/i }).count()), 'optional fields stay quiet');
    await ctx.close();
  });

  await test('a valid request in preview mode shows AVO’s copy and sends nothing anywhere', async () => {
    const { ctx, page, requests, problems } = await open('contact/?bundle=avo');
    await page.fill('#f-name', 'Sam Rivera'); await page.fill('#f-email', 'sam@example.com'); await page.fill('#f-biz', 'Rivera Fitness');
    await page.check('input[name="services"][value="AI-powered video production"]', { force: true });
    await page.check('input[name="services"][value="Web application development"]', { force: true });
    await page.fill('#f-msg', 'We need a launch video and a new website for our gym.');
    await page.check('#f-consent', { force: true });
    const before = requests.length;
    await page.click('#f-submit'); await page.waitForSelector('#f-sent:not([hidden])');
    assert(await page.locator('#start-form').isHidden(), 'form hidden');
    assert(/Thanks, Sam/.test(await page.textContent('.sent__title')), 'first name in thanks');
    const inbox = await page.textContent('#inbox');
    for (const s of ['to avoadvertisement@yahoo.com', 'Sam Rivera', 'sam@example.com', 'Rivera Fitness', 'AI-powered video production, Web application development', 'AVO Bundle', 'launch video']) assert(inbox.includes(s), 'inbox shows ' + s);
    const out = requests.slice(before).filter((u) => !u.startsWith('data:') && !u.startsWith(ORIGIN));
    assert(!out.length, 'preview sent requests: ' + out);
    await page.click('#f-again');
    assert(await page.locator('#start-form').isVisible(), 'form back'); eq(await page.inputValue('#f-name'), '', 'form reset');
    assert(!problems.length, problems.join('\n'));
    await ctx.close();
  });

  await test('the honeypot silently drops bot submissions', async () => {
    const { ctx, page } = await open('contact/');
    await page.fill('#f-name', 'Bot'); await page.fill('#f-email', 'bot@example.com'); await page.fill('#f-msg', 'spam spam spam spam'); await page.check('#f-consent', { force: true });
    await page.$eval('input[name="_honey"]', (i) => { i.value = 'http://spam.example'; });
    await page.click('#f-submit'); await page.waitForTimeout(1000);
    assert(await page.locator('#f-sent').isHidden(), 'bot request not accepted');
    await ctx.close();
  });

  await test('live mode posts to FormSubmit over HTTPS (intercepted, nothing really sent)', async () => {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); let post = null;
    await page.route('**/assets/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.AVO_CONFIG={formAction:'https://formsubmit.co/avoadvertisement@yahoo.com'};" }));
    await page.route('https://formsubmit.co/**', (r) => { post = { url: r.request().url(), method: r.request().method(), body: r.request().postData() || '' }; r.fulfill({ status: 200, contentType: 'text/html', body: '<p>ok</p>' }); });
    await page.goto(URL0 + 'contact/', { waitUntil: 'networkidle' });
    await page.fill('#f-name', 'Sam Rivera'); await page.fill('#f-email', 'sam@example.com'); await page.fill('#f-msg', 'We need a launch video.'); await page.check('#f-consent', { force: true });
    await Promise.all([page.waitForRequest('https://formsubmit.co/**'), page.click('#f-submit')]);
    await page.waitForTimeout(300);
    assert(post, 'posted'); eq(post.method, 'POST', 'method'); eq(post.url, 'https://formsubmit.co/avoadvertisement@yahoo.com', 'endpoint');
    for (const s of ['name=Sam+Rivera', 'email=sam%40example.com', '_next=', 'sent%3D1']) assert(post.body.includes(s), 'post has ' + s);
    await ctx.close();
  });

  await test('returning from FormSubmit with ?sent=1 shows the thank-you message', async () => {
    const { ctx, page } = await open('contact/?sent=1');
    assert(await page.locator('#f-sent').isVisible() && await page.locator('#sent-demo').isHidden(), 'thanks without preview');
    await ctx.close();
  });

  await test('FAQ answers open and close', async () => {
    const { ctx, page } = await open('pricing/');
    const q = page.locator('.qa').nth(2);
    await q.locator('summary').click(); assert(await q.locator('.qa__body').isVisible(), 'opens');
    assert(/\$350 annual fee plus \$65\.00 a month/.test(await q.locator('.qa__body').innerText()), 'price answer');
    await q.locator('summary').click(); assert(!(await q.evaluate((d) => d.open)), 'closes');
    await ctx.close();
  });

  await test('every individual service has its own card (name, price, description, request button) on home and pricing', async () => {
    const want = [['graphic-single', 'Single Graphic / Poster', '$7.99'], ['graphic-3pack', '3-Pack Graphic Bundle', '$19.99'], ['video-30', 'Single AI Video (0–30 Seconds)', '$20'], ['video-60', 'Single AI Video (31–60 Seconds)', '$35'], ['video-3pack', '3-Video Pack (Any Length)', '$115']];
    for (const p of ['', 'pricing/']) {
      const { ctx, page } = await open(p, { reduced: true });
      eq(await page.locator('#prices-title').innerText(), 'Create More. Spend Smarter.', p + ' heading');
      for (const [k, n, pr] of want) {
        const card = page.locator('#item-' + k);
        eq(await card.locator('.price__name').innerText(), n, k + ' name');
        eq(await card.locator('.price__amt').innerText(), pr, k + ' price');
        assert((await card.locator('.price__desc').innerText()).length > 60, k + ' description');
        const a = card.locator('a.btn');
        assert(/contact\/\?item=/.test(await a.getAttribute('href')), k + ' request link');
        assert((await a.innerText()).trim().startsWith('Request this'), k + ' button text');
      }
      await ctx.close();
    }
  });

  await test('a price card’s request button pre-fills the item, service and message in the form', async () => {
    const { ctx, page } = await open('pricing/', { reduced: true });
    await page.click('#item-video-60 a.btn'); await page.waitForURL(/contact\/\?item=video-60/);
    eq(await page.inputValue('#f-item'), 'Single AI Video (31–60 Seconds) ($35)', 'item preselected');
    assert(await page.locator('input[name="services"][value="AI-powered video production"]').isChecked(), 'video service ticked');
    assert((await page.inputValue('#f-msg')).includes('Single AI Video (31–60 Seconds) ($35)'), 'message started');
    await page.fill('#f-name', 'Sam Rivera'); await page.fill('#f-email', 'sam@example.com'); await page.check('#f-consent', { force: true });
    await page.click('#f-submit'); await page.waitForSelector('#f-sent:not([hidden])');
    assert((await page.textContent('#inbox')).includes('Single AI Video (31–60 Seconds) ($35)'), 'order in the request');
    await page.goto(URL0 + 'services/'); await page.click('#graphics .mini a'); await page.waitForURL(/pricing\/#graphics-prices/);
    eq((await page.locator('#graphics .mini, #graphics-prices').count()) > 0, true, 'services link to the price cards');
    await ctx.close();
  });

  await test('the 404 page returns 404 and links home', async () => {
    const { ctx, page, resp } = await open('no-such-page/', { allow404: true });
    eq(resp.status(), 404, 'status');
    assert(await page.locator('a', { hasText: 'Back to home' }).count() === 1, 'link home');
    await ctx.close();
  });

  await test('keyboard users get a skip link and a visible focus ring', async () => {
    const { ctx, page } = await open('');
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { text: a.textContent.trim(), href: a.getAttribute('href'), outline: cs.outlineStyle }; });
    assert(/skip/i.test(f.text) && f.href === '#main', 'skip link first: ' + JSON.stringify(f));
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    const o = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    assert(o !== 'none', 'focus ring visible');
    await ctx.close();
  });

  await browser.close(); server.close();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log('Failed:\n  ' + failures.join('\n  ')); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
