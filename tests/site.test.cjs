/* M&M Websites: regression test suite
 * Run:  cd tests && npm install && npx playwright install chromium && npm test
 * (To use a Chromium that's already installed, set CHROME_PATH=/path/to/chrome.)
 *
 * Starts a local static server for the site and checks layout, links, content
 * honesty, the "Start a project" form (with FormSubmit mocked, so no real email
 * is ever sent), accessibility (axe-core), fallbacks, the CSP and the 404 page.
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const AXE = require.resolve('axe-core/axe.min.js');
const HEADERS = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
const CSP = (HEADERS.match(/Content-Security-Policy:\s*(.+)/) || [])[1];
const PERMISSIONS = (HEADERS.match(/Permissions-Policy:\s*(.+)/) || [])[1];
const SITE = (fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
const PAGES = ['/', '/seo/', '/work/legendary-detailing/', '/work/avo-advertising/', '/terms/', '/privacy/', '/refunds/'];
const PAY_LINK = 'https://buy.stripe.com/aFa6oGcdibNs7tHbfEaEE01';
const SEO_LINK = 'https://buy.stripe.com/8x2eVc5OU8Bg9BP1F4aEE02';
const PRICES = ['$1,074.98', '$249.99', '$74.99', '$999.99'];
const PORTAL_LINK = 'https://billing.stripe.com/p/login/7sY28qcdi8Bg29nbfEaEE00';

/* ---------- tiny test runner ---------- */
const results = [];
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const eq = (a, b, msg) => assert(a === b, `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const [SHARD, SHARDS] = (process.env.SHARD || '1/1').split('/').map(Number); // run.cjs splits the suite between processes
let registered = 0;
async function test(name, fn) {
  if (registered++ % SHARDS !== SHARD - 1) return;
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true }); console.log(`  ✓ ${name} (${Date.now() - t0}ms)`); }
  catch (e) { results.push({ name, ok: false, err: e }); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').join('\n      ')}`); }
}

/* ---------- static server (serves 404.html with status 404, optional CSP) ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
function startServer(withCsp) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
      let file = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : url);
      const headers = {};
      if (withCsp && CSP) headers['Content-Security-Policy'] = CSP;
      if (withCsp && PERMISSIONS) headers['Permissions-Policy'] = PERMISSIONS;
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory() || /[\\/](tests|scripts)[\\/]/.test(file.slice(ROOT.length))) {
        res.writeHead(404, { ...headers, 'Content-Type': TYPES['.html'] });
        return res.end(fs.readFileSync(path.join(ROOT, '404.html')));
      }
      res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/* ---------- helpers ---------- */
const FULL_CONFIG = {
  formEmail: 'studio@example.com',
  businessEmail: 'hello@example.com',
  phone: '+15550100',
  phoneDisplay: '555-0100',
  bookingUrl: 'https://booking.example.com/intro',
  social: { instagram: 'https://instagram.example.com/mm', linkedin: 'https://linkedin.example.com/mm' },
};

async function openPage(browser, base, { opts = {}, route = '/', config = null, mock = null } = {}) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const problems = [];
  const formRequests = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    const prefetchCancelled = /ERR_ABORTED/.test((r.failure() || {}).errorText || '') && r.resourceType() === 'other';
    if (!r.url().includes('formsubmit.co') && !prefetchCancelled) problems.push(`requestfailed: ${r.url()}`);
  });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('formsubmit.co')) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
  if (config) {
    await page.route('**/assets/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.MM_CONFIG = ${JSON.stringify(config)};` }));
  }
  // Never let a test reach the real FormSubmit. Unmocked calls are recorded and aborted.
  await page.route('https://formsubmit.co/**', async (r) => {
    formRequests.push({ url: r.request().url(), body: r.request().postDataJSON() });
    if (mock) return mock(r);
    return r.abort();
  });
  const response = await page.goto(base + route, { waitUntil: 'networkidle' });
  return { ctx, page, problems, formRequests, response };
}
const scrollThrough = (page) => page.evaluate(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += 300) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 40)); }
  window.scrollTo({ top: 0, behavior: 'instant' });
});
async function axe(page, label) {
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { a.pause(); } }));
  await page.addScriptTag({ path: AXE });
  const r = await page.evaluate(async () => {
    const out = await axe.run(document, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return out.violations.map((v) => `${v.impact} ${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  });
  assert(r.length === 0, `axe violations (${label}):\n${r.join('\n')}`);
}
async function fillValid(page) {
  await page.fill('#f-name', 'Jordan Rivers');
  await page.fill('#f-business', 'Rivers Plumbing');
  await page.fill('#f-email', 'jordan@example.com');
  await page.fill('#f-phone', '555-0123');
  await page.fill('#f-website', 'riversplumbing.example');
  await page.locator('input[name="needs"][value="A new website"]').check();
  await page.locator('input[name="needs"][value="Booking or quote form"]').check();
  await page.locator('input[name="timeline"][value="Within a month"]').check();
  await page.fill('#f-message', 'We want more quote requests from phones.');
}
async function launch() {
  try { return await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); }
  catch (e) { throw new Error(`Could not start Chromium. Run "npx playwright install chromium" or set CHROME_PATH.\n${e.message}`); }
}

(async () => {
  const server = await startServer(false);
  const cspServer = await startServer(true);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cspBase = `http://127.0.0.1:${cspServer.address().port}`;
  const browser = await launch();
  console.log(`\nM&M Websites test suite (${base})\n`);

  /* 1. Layout at every common screen size, on every page */
  const viewports = [
    ['320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }],
    ['390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['768', { viewport: { width: 768, height: 1024 } }],
    ['1024', { viewport: { width: 1024, height: 768 } }],
    ['1440', { viewport: { width: 1440, height: 900 } }],
    ['1920', { viewport: { width: 1920, height: 1080 } }],
  ];
  for (const [name, opts] of viewports) {
    await test(`layout ${name}px: no sideways scroll, images load, no errors, tap targets >= 44px`, async () => {
      for (const route of PAGES) {
        const { ctx, page, problems } = await openPage(browser, base, { opts, route });
        await scrollThrough(page);
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        eq(overflow, 0, `${route} horizontal overflow (px)`);
        const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src));
        eq(broken.length, 0, `${route} broken images ${broken.join(', ')}`);
        eq(await page.locator('h1').count(), 1, `${route} exactly one h1`);
        const offscreen = await page.evaluate(() => [...document.querySelectorAll('a, button, input, select, textarea, summary')].filter((el) => {
          const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
          return r.width > 0 && s.visibility !== 'hidden' && !el.classList.contains('hp') && !el.classList.contains('skip') && (r.right > window.innerWidth + 1 || r.left < -1);
        }).map((el) => el.outerHTML.slice(0, 80)));
        eq(offscreen.length, 0, `${route} controls outside the viewport: ${offscreen.join(' | ')}`);
        const small = await page.evaluate(() => {
          const sel = '.btn, .nav__list a, .nav__toggle, summary, .chip span, .field input:not(.hp), .field select, .field textarea, .footer a, .crumbs a, .brand, .direct__link, .copy';
          return [...document.querySelectorAll(sel)].filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5);
          }).map((el) => `${el.className || el.tagName} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
        });
        eq(small.length, 0, `${route} tap targets under 44px: ${small.join(', ')}`);
        eq(problems.length, 0, `${route} errors: ${problems.join('; ')}`);
        await ctx.close();
      }
    });
  }

  /* 2. Links */
  await test('links: every in-page anchor has a target and every internal link loads', async () => {
    const { ctx, page } = await openPage(browser, base);
    const checked = new Set();
    for (const route of PAGES) {
      await page.goto(base + route, { waitUntil: 'networkidle' });
      const missing = await page.$$eval('a[href^="#"]', (a) => a.map((x) => x.getAttribute('href')).filter((h) => h.length > 1 && !document.getElementById(h.slice(1))));
      eq(missing.length, 0, `${route} in-page links with no target: ${missing}`);
      const internal = await page.$$eval('a[href]', (a) => a.map((x) => x.href).filter((h) => h.startsWith(location.origin)));
      for (const href of internal) {
        const [url, hash] = href.split('#');
        if (!checked.has(url)) {
          checked.add(url);
          const res = await page.request.get(url);
          eq(res.status(), 200, `link ${url} from ${route}`);
        }
        if (hash) {
          const html = await (await page.request.get(url)).text();
          assert(new RegExp(`id="${hash}"`).test(html), `link ${href} from ${route}: no element with id "${hash}"`);
        }
      }
    }
    await ctx.close();
  });

  /* 3. Honest content with the shipped settings */
  await test('content: real prices and contact emails, nothing invented, other settings stay empty', async () => {
    const cfg = fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8');
    assert(/\bformEmail: 'mnmwebsitesforyou@gmail\.com'/.test(cfg), 'config.js formEmail should be the business Gmail');
    assert(/\bbusinessEmail: 'mnmwebsitesforyou@gmail\.com'/.test(cfg), 'config.js businessEmail should be mnmwebsitesforyou@gmail.com');
    for (const key of ['phone', 'phoneDisplay', 'bookingUrl', 'instagram', 'facebook', 'linkedin', 'tiktok', 'x', 'youtube', 'googleBusiness']) {
      assert(new RegExp(`\\b${key}: ''`).test(cfg), `config.js ${key} should ship empty`);
    }

    const { ctx, page, problems } = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 } } });
    const text = await page.evaluate(() => document.body.innerText);
    const amounts = [...new Set(text.match(/\$\s?\d[\d,.]*/g) || [])].sort();
    eq(JSON.stringify(amounts), JSON.stringify(PRICES), 'only the real prices appear');
    assert(!/lorem|ipsum|TODO|FIXME|testimonial|award|years in business/i.test(text), 'placeholder or invented-claim text found');
    eq(await page.locator('a[href^="tel:"], a[href^="sms:"]').count(), 0, 'no phone links while unset');
    assert((await page.locator('a[href="mailto:mnmwebsitesforyou@gmail.com?subject=Website%20project"]').count()) >= 1, 'business email link shown, with a subject line');
    for (const sel of ['#direct', '#footer-contact']) assert(await page.locator(sel).isVisible(), `${sel} should be visible when email is set`);
    assert(!(await page.locator('#form-offline').isVisible()), 'form should show as connected');
    eq((await page.locator('#f-submit').innerText()).trim(), 'Send project details', 'submit label when connected');
    eq(JSON.stringify((await page.locator('.project__name').allInnerTexts()).map((t) => t.trim())), JSON.stringify(['Legendary Detailing', 'AVO Advertising']), 'the two real portfolio projects, in order');
    for (const a of await page.locator('.project').all()) eq((await page.locator('#' + await a.getAttribute('aria-labelledby')).count()), 1, 'each project is labelled by its own heading');
    const ld = JSON.parse(await page.locator('#org-jsonld').textContent());
    eq(ld['@type'], 'ProfessionalService', 'JSON-LD type');
    eq(ld.name, 'M&M Websites', 'JSON-LD name');
    eq(ld.email, 'mnmwebsitesforyou@gmail.com', 'JSON-LD email');
    for (const k of ['address', 'telephone', 'aggregateRating', 'review', 'priceRange', 'foundingDate', 'numberOfEmployees', 'sameAs']) assert(!(k in ld), `JSON-LD must not contain ${k} while unconfirmed`);
    const offers = ld.hasOfferCatalog.itemListElement;
    eq(offers.find((o) => o.price)?.price, '999.99', 'JSON-LD setup price');
    eq(JSON.stringify(offers.filter((o) => o.priceSpecification).map((o) => o.priceSpecification.price)), JSON.stringify(['74.99', '249.99']), 'JSON-LD monthly prices (maintenance, SEO)');
    // no unexpected personal or client contact details in published files
    const allowedEmail = /mnmwebsitesforyou@gmail\.com/g;
    const published = execFileSync('git', ['ls-files', '--others', '--cached', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
      .split('\n').filter((f) => /\.(html|js|css|txt|xml|md)$/.test(f) && !f.startsWith('tests/') && !f.startsWith('.claude/') && !f.startsWith('clients/')); // .claude/ is in .assetsignore (never published); clients/ hold client sites with their own tests and contact details
    for (const f of published) {
      const body = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const leftover = body.replace(allowedEmail, '');
      assert(!/@gmail\.com|@yahoo\.com|@outlook\.com|@hotmail\.com/i.test(leftover), `${f} contains a personal email address`);
      assert(!/\(?\d{3}\)?[ .-]\d{3}-\d{4}/.test(body.replace(/\(901\) 555-0123/g, '')), `${f} contains a phone number`);
    }
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  /* 4. SEO basics on every page */
  await test('seo: titles, descriptions, canonicals, Open Graph, headings, robots and sitemap', async () => {
    assert(/^https:\/\/[^/]+\/$/.test(SITE || ''), `canonical should be an absolute https URL, got ${SITE}`);
    const { ctx, page } = await openPage(browser, base);
    const titles = new Set();
    for (const route of PAGES) {
      await page.goto(base + route, { waitUntil: 'networkidle' });
      const m = await page.evaluate(() => ({
        title: document.title,
        desc: document.querySelector('meta[name="description"]')?.content || '',
        canonical: document.querySelector('link[rel="canonical"]')?.href || '',
        ogTitle: document.querySelector('meta[property="og:title"]')?.content || '',
        ogImage: document.querySelector('meta[property="og:image"]')?.content || '',
        ogUrl: document.querySelector('meta[property="og:url"]')?.content || '',
        lang: document.documentElement.lang,
        levels: [...document.querySelectorAll('h1, h2, h3, h4')].map((h) => +h.tagName[1]),
        ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent),
      }));
      assert(m.title.length >= 20 && m.title.length <= 70, `${route} title length ${m.title.length}`);
      assert(!titles.has(m.title), `${route} title is not unique`); titles.add(m.title);
      assert(m.desc.length >= 70 && m.desc.length <= 170, `${route} description length ${m.desc.length}`);
      eq(m.canonical, SITE.replace(/\/$/, '') + route, `${route} canonical`);
      eq(m.ogUrl, m.canonical, `${route} og:url`);
      assert(m.ogTitle && m.ogImage.startsWith(SITE.replace(/\/$/, '')), `${route} Open Graph tags`);
      const ogPath = m.ogImage.slice(SITE.length - 1);
      assert(fs.existsSync(path.join(ROOT, ogPath)), `${route} og:image file ${ogPath} exists`);
      eq(m.lang, 'en', `${route} lang`);
      eq(m.levels[0], 1, `${route} first heading is h1`);
      for (let i = 1; i < m.levels.length; i++) assert(m.levels[i] <= m.levels[i - 1] + 1, `${route} heading level skipped at #${i}: h${m.levels[i - 1]} -> h${m.levels[i]}`);
      m.ld.forEach((s) => JSON.parse(s));
    }
    const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
    assert(robots.includes(`Sitemap: ${SITE}sitemap.xml`), 'robots.txt points to the sitemap');
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]);
    eq(JSON.stringify(locs), JSON.stringify(PAGES.map((p) => SITE.replace(/\/$/, '') + p)), 'sitemap URLs');
    await ctx.close();
  });

  /* 5. The form while no form email is set */
  await test('form (not connected): says so up front and never pretends to send', async () => {
    const { ctx, page, problems, formRequests } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, config: { formEmail: '', businessEmail: '' } });
    assert(await page.locator('#form-offline').isVisible(), 'not-connected notice visible');
    assert(/isn.t connected yet/i.test(await page.locator('#form-offline').innerText()), 'notice wording');
    eq((await page.locator('#f-submit').innerText()).trim(), 'Check my details', 'button does not say "Send" while unconnected');
    assert(await page.locator('#f-submit').isEnabled(), 'button enabled with JS');
    await fillValid(page);
    await page.click('#f-submit');
    await page.waitForTimeout(300);
    const status = await page.locator('#form-status').innerText();
    assert(/not sent/i.test(status) && /isn.t connected/i.test(status), `status: ${status}`);
    eq(formRequests.length, 0, 'requests to FormSubmit');
    assert(await page.locator('#project-form').isVisible() && !(await page.locator('#form-done').isVisible()), 'no fake success screen');
    eq(await page.inputValue('#f-name'), 'Jordan Rivers', 'typed details are kept');
    await axe(page, 'not-connected form after submit');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();

    // With only a business email set, the honest fallback is a pre-filled email
    const o = await openPage(browser, base, { config: { businessEmail: 'hello@example.com' } });
    assert(await o.page.locator('#form-offline .formcard__offline-alt').isVisible(), 'notice points to other contact options');
    await fillValid(o.page);
    await o.page.click('#f-submit');
    const href = await o.page.locator('#form-status a').getAttribute('href');
    assert(href.startsWith('mailto:hello@example.com?subject=') && decodeURIComponent(href).includes('Rivers Plumbing'), `mailto fallback: ${href}`);
    eq(o.formRequests.length, 0, 'requests to FormSubmit');
    await o.ctx.close();
  });

  /* 6. Validation */
  await test('form validation: required fields, email and website checks, focus and recovery', async () => {
    const { ctx, page, formRequests } = await openPage(browser, base, { config: { formEmail: 'studio@example.com' } });
    eq((await page.locator('#f-submit').innerText()).trim(), 'Send project details', 'button label when connected');
    assert(!(await page.locator('#form-offline').isVisible()), 'no not-connected notice when connected');
    await page.click('#f-submit');
    for (const id of ['f-name', 'f-business', 'f-email']) eq(await page.getAttribute(`#${id}`, 'aria-invalid'), 'true', `${id} invalid`);
    assert(await page.locator('#f-needs-err').isVisible(), 'needs error shown');
    eq(await page.evaluate(() => document.activeElement.id), 'f-name', 'focus moves to the first problem');
    await page.fill('#f-name', 'Jordan');
    await page.fill('#f-business', 'Rivers Plumbing');
    await page.fill('#f-email', 'jordan@example');
    await page.fill('#f-website', 'not a site');
    await page.click('#f-submit');
    assert(/doesn.t look right/i.test(await page.locator('#f-email-err').innerText()), 'bad email message');
    assert(await page.locator('#f-website-err').isVisible(), 'bad website message');
    eq(await page.getAttribute('#f-name', 'aria-invalid'), 'false', 'fixed field clears');
    await axe(page, 'form with errors');
    await page.fill('#f-email', 'jordan@example.com');
    await page.fill('#f-website', '');
    await page.waitForTimeout(300); // let the debounced re-validation settle before clicking
    await page.locator('input[name="needs"][value="Not sure yet"]').check();
    assert(!(await page.locator('#f-needs-err').isVisible()), 'needs error clears when one is picked');
    assert(!(await page.locator('#f-email-err').isVisible()), 'email error clears while typing');
    eq(formRequests.length, 0, 'nothing sent while invalid');
    await ctx.close();
  });

  /* 7. Success */
  await test('form success: sends the right data to the mocked endpoint and confirms', async () => {
    const mock = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true","message":"The form was submitted successfully."}' });
    const { ctx, page, formRequests, problems } = await openPage(browser, base, { config: { formEmail: 'studio@example.com' }, mock });
    await fillValid(page);
    await page.click('#f-submit');
    await page.locator('#form-done').waitFor({ state: 'visible' });
    eq(formRequests.length, 1, 'one request');
    eq(formRequests[0].url, 'https://formsubmit.co/ajax/studio%40example.com', 'endpoint');
    const b = formRequests[0].body;
    eq(b.name, 'Jordan Rivers', 'name'); eq(b.business, 'Rivers Plumbing', 'business'); eq(b.email, 'jordan@example.com', 'email');
    eq(b.website, 'riversplumbing.example', 'website'); eq(b.needs, 'A new website, Booking or quote form', 'needs');
    assert(!('budget' in b), 'no budget field'); eq(b.timeline, 'Within a month', 'timeline');
    eq(b._replyto, 'jordan@example.com', 'reply-to'); eq(b._subject, 'New project request: Rivers Plumbing', 'subject'); eq(b._honey, '', 'honeypot empty');
    assert(!(await page.locator('#project-form').isVisible()), 'form replaced by confirmation');
    eq(await page.evaluate(() => document.activeElement.id), 'form-done', 'focus on confirmation');
    assert(/Thanks, Jordan/.test(await page.locator('#form-done').innerText()), 'personal thank-you');
    await axe(page, 'form success');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  /* 8. Failure */
  await test('form failure: server error and network error keep the details and offer other routes', async () => {
    for (const [label, mock] of [
      ['HTTP 500', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"success":"false","message":"oops"}' })],
      ['network', (r) => r.abort('failed')],
    ]) {
      const { ctx, page, formRequests } = await openPage(browser, base, { config: FULL_CONFIG, mock });
      await fillValid(page);
      await page.click('#f-submit');
      await page.locator('#form-status.is-error').waitFor({ state: 'visible' });
      eq(formRequests.length, 1, `${label}: one request`);
      const s = await page.locator('#form-status').innerText();
      assert(/didn.t send/i.test(s) && /still here/i.test(s), `${label} status: ${s}`);
      const links = await page.$$eval('#form-status a', (a) => a.map((x) => x.getAttribute('href')));
      assert(links.includes('tel:+15550100') && links.includes('mailto:hello@example.com?subject=Website%20project') && links.includes(FULL_CONFIG.bookingUrl), `${label} fallback links: ${links}`);
      eq(await page.inputValue('#f-message'), 'We want more quote requests from phones.', `${label}: message kept`);
      assert(await page.locator('#f-submit').isEnabled(), `${label}: can retry`);
      assert(!(await page.locator('#form-done').isVisible()), `${label}: no success screen`);
      await ctx.close();
    }
  });

  /* 9. Owner settings turn things on */
  await test('config: contact methods, socials and JSON-LD appear when set', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { config: FULL_CONFIG });
    assert(await page.locator('#direct').isVisible(), 'direct contact block');
    eq(await page.locator('#direct a[href="tel:+15550100"]').innerText(), 'Call 555-0100', 'phone link');
    eq(await page.locator('#direct a[href="mailto:hello@example.com?subject=Website%20project"]').count(), 1, 'email link with a subject line');
    eq(await page.locator(`#direct a[href="${FULL_CONFIG.bookingUrl}"][target="_blank"][rel="noopener"]`).count(), 1, 'booking link');
    eq(await page.locator('[data-contact="email"]').count(), 1, 'one email slot');
    const footer = await page.$$eval('#footer-links a', (a) => a.map((x) => x.textContent));
    eq(footer.join('|'), 'Book a call|Call 555-0100|hello@example.com|Instagram|LinkedIn', 'footer links (unset socials hidden)');
    const ld = JSON.parse(await page.locator('#org-jsonld').textContent());
    eq(ld.email, 'hello@example.com', 'JSON-LD email'); eq(ld.telephone, '+15550100', 'JSON-LD telephone');
    eq(JSON.stringify(ld.sameAs), JSON.stringify(['https://instagram.example.com/mm', 'https://linkedin.example.com/mm']), 'JSON-LD sameAs');
    await axe(page, 'fully configured');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();

    // Bad values are ignored rather than rendered
    const bad = await openPage(browser, base, { config: { bookingUrl: 'javascript:alert(1)', social: { instagram: 'http://insecure.example.com' } } });
    eq(await bad.page.locator('a[href^="javascript:"], a[href^="http:"]').count(), 0, 'unsafe or non-https links ignored');
    assert(!(await bad.page.locator('#direct').isVisible()), 'nothing to show');
    await bad.ctx.close();
  });

  /* 9b. Pricing and the Stripe payment link */
  await test('pricing: setup, monthly and SEO prices, the total, and working links to the Stripe payment pages', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const bill = await page.locator('#pricing').innerText();
    assert(/Website setup[\s\S]*\$999\.99[\s\S]*one time/.test(bill), `setup line: ${bill}`);
    assert(/Updates and maintenance[\s\S]*\$74\.99[\s\S]*a month/.test(bill), `maintenance line: ${bill}`);
    assert(/Due at signup[\s\S]*\$1,074\.98/.test(bill), 'total due at signup');
    const seo = await page.locator('#seo').innerText();
    assert(/SEO optimization[\s\S]*\$249\.99[\s\S]*a month/.test(seo), `SEO plan: ${seo}`);
    assert(!/guarantee(d)? (#1|first|top|rank)|\d+ ?% (more|increase)|\d+x /i.test(seo), 'SEO section must not promise rankings or invented numbers');
    eq(await page.getAttribute('#seo-pay-link', 'href'), SEO_LINK, 'SEO payment link');
    eq(await page.getAttribute('#pay-link', 'href'), PAY_LINK, 'payment link');
    const links = await page.$$eval('a[href*="buy.stripe.com"]', (a) => [...new Set(a.map((x) => x.href))]);
    eq(JSON.stringify(links.sort()), JSON.stringify([PAY_LINK, SEO_LINK].sort()), 'only the website and SEO payment links are used');
    let navigated = '';
    await page.route('https://buy.stripe.com/**', (r) => { navigated = r.request().url(); return r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }); });
    await page.click('#pay-link');
    await page.waitForLoadState();
    eq(navigated, PAY_LINK, 'Get started opens the Stripe payment page');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  /* 9b. Policy pages */
  await test('policies: terms, privacy and refund pages say the real facts and are linked from every footer', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 } } });
    const facts = {
      '/terms/': [/Georgia/, /\$999\.99/, /\$74\.99 a month/, /\$249\.99 a month/, /can’t guarantee/, /month to month/i, /cancel/i, /Stripe/],
      '/privacy/': [/FormSubmit/, /Cloudflare Web Analytics/, /Stripe/, /never sell|do not sell/i],
      '/refunds/': [/before (we begin|design work starts)/i, /non-refundable/i, /not prorated/i, /stops all future billing/i],
    };
    for (const [route, checks] of Object.entries(facts)) {
      await page.goto(base + route, { waitUntil: 'networkidle' });
      const text = await page.evaluate(() => document.querySelector('main').innerText);
      assert(/Last updated November 1[569], 2026/.test(text), `${route} shows the last-updated date`);
      assert(text.includes('mnmwebsitesforyou@gmail.com'), `${route} gives the contact email`);
      for (const re of checks) assert(re.test(text), `${route} should mention ${re}`);
      const amounts = [...new Set(text.match(/\$\s?\d[\d,.]*/g) || [])].filter((a) => !PRICES.includes(a.replace(/[.,]$/, '')));
      eq(amounts.length, 0, `${route} only real prices (${amounts})`);
    }
    for (const route of PAGES) {
      await page.goto(base + route, { waitUntil: 'networkidle' });
      const hrefs = await page.$$eval('.footer__policies a', (a) => a.map((x) => new URL(x.href).pathname));
      eq(hrefs.join('|'), '/terms/|/privacy/|/refunds/', `${route} footer policy links`);
    }
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('icons and headers: favicon.ico is a real icon, HSTS is set and the analytics beacon is allowed', async () => {
    const ico = fs.readFileSync(path.join(ROOT, 'favicon.ico'));
    eq(ico.readUInt16LE(0), 0, 'ICO reserved field'); eq(ico.readUInt16LE(2), 1, 'ICO type');
    assert(ico.readUInt16LE(4) >= 2, 'favicon.ico has several sizes');
    assert(/Strict-Transport-Security: max-age=31536000; includeSubDomains\s*$/m.test(HEADERS), 'HSTS header (no preload)');
    assert(/script-src [^;]*https:\/\/static\.cloudflareinsights\.com/.test(CSP), 'CSP allows the beacon script');
    assert(/connect-src [^;]*https:\/\/cloudflareinsights\.com/.test(CSP), 'CSP allows the beacon to report');
  });

  /* 10. Mobile menu */
  await test('mobile menu: opens, closes on link, Escape and outside tap, and restores focus', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const toggle = page.locator('.nav__toggle');
    assert(await toggle.isVisible(), 'menu button visible');
    assert(!(await page.locator('#nav-list').isVisible()), 'menu closed at start');
    await toggle.click();
    eq(await toggle.getAttribute('aria-expanded'), 'true', 'expanded');
    await page.locator('#nav-list a[href="#process"]').click();
    eq(await toggle.getAttribute('aria-expanded'), 'false', 'closes after choosing a link');
    await toggle.click();
    await page.keyboard.press('Escape');
    eq(await toggle.getAttribute('aria-expanded'), 'false', 'Escape closes');
    eq(await page.evaluate(() => document.activeElement.classList.contains('nav__toggle')), true, 'focus back on the button');
    await toggle.click();
    await page.mouse.click(200, 700);
    eq(await toggle.getAttribute('aria-expanded'), 'false', 'outside tap closes');
    await ctx.close();
  });

  /* 11. Accessibility */
  for (const route of [...PAGES, '/missing-page/']) { // one test per page, so run.cjs can share them out
    await test(`accessibility: zero axe-core violations on ${route} at phone and desktop sizes`, async () => {
      await Promise.all([{ viewport: { width: 1440, height: 900 } }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }].map(async (opts) => {
        const { ctx, page } = await openPage(browser, base, { opts, route });
        await scrollThrough(page);
        await page.waitForTimeout(3600); // let entrance animations finish
        await axe(page, `${route} @${opts.viewport.width}`);
        await ctx.close();
      }));
    });
  }

  await test('accessibility: keyboard reaches and operates the form; focus is visible', async () => {
    const { ctx, page } = await openPage(browser, base, { config: { formEmail: 'studio@example.com' } });
    await page.keyboard.press('Tab');
    eq(await page.evaluate(() => document.activeElement.className), 'skip', 'first Tab reaches the skip link');
    assert(await page.locator('.skip').isVisible(), 'skip link becomes visible');
    await page.focus('#f-website');
    await page.keyboard.press('Tab');
    eq(await page.evaluate(() => document.activeElement.value), 'A new website', 'Tab moves to the first checkbox');
    await page.keyboard.press('Space');
    assert(await page.locator('input[name="needs"][value="A new website"]').isChecked(), 'Space checks it');
    const outline = await page.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).outlineStyle);
    eq(outline, 'solid', 'visible focus ring on the chip');
    const faq = page.locator('.qa summary').first();
    await faq.focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('.qa').first().evaluate((d) => d.open), 'Enter opens a FAQ answer');
    await ctx.close();
  });

  /* 12. Fallbacks */
  await test('fallback: with JavaScript off everything shows and the form still sends, straight to FormSubmit', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { javaScriptEnabled: false, viewport: { width: 1024, height: 768 } } });
    eq(await page.evaluate(() => document.documentElement.className), 'no-js', 'html class');
    const hidden = await page.$$eval('.rise, .reveal, .proof__notes li', (n) => n.filter((x) => getComputedStyle(x).opacity !== '1').length);
    eq(hidden, 0, 'content hidden without JS');
    assert(await page.locator('#nav-list').isVisible(), 'nav visible');
    assert(await page.locator('#f-submit').isEnabled(), 'submit works without JS');
    eq(await page.locator('#project-form').getAttribute('action'), 'https://formsubmit.co/mnmwebsitesforyou@gmail.com', 'no-JS form posts to FormSubmit');
    eq(await page.locator('input[name="_next"]').getAttribute('value'), SITE + 'thanks/', 'no-JS form returns to the thank-you page');
    eq(await page.locator('input[name="_captcha"]').getAttribute('value'), 'false', 'no captcha page (it needs JavaScript)');
    assert(/sends the plain way/i.test(await page.locator('.formcard').innerText()), 'noscript explanation');
    await ctx.close();
    // a real no-JS submission: the browser posts the form itself; FormSubmit (mocked) redirects to /thanks/
    const nojs = await openPage(browser, base, { opts: { javaScriptEnabled: false, viewport: { width: 390, height: 844 } }, mock: (r) => r.fulfill({ status: 303, headers: { location: base + '/thanks/' } }) });
    await nojs.page.fill('#f-name', 'Jordan Rivers'); await nojs.page.fill('#f-business', 'Rivers Plumbing'); await nojs.page.fill('#f-email', 'jordan@example.com');
    await nojs.page.locator('input[name="needs"][value="A new website"]').check({ force: true });
    await Promise.all([nojs.page.waitForURL(/\/thanks\/$/), nojs.page.click('#f-submit')]);
    eq(nojs.formRequests.length, 1, 'one native post');
    eq(nojs.formRequests[0].url, 'https://formsubmit.co/mnmwebsitesforyou@gmail.com', 'native endpoint');
    const nb = nojs.formRequests[0].body;
    eq(nb.name, 'Jordan Rivers', 'name posted'); eq(nb.email, 'jordan@example.com', 'email posted'); eq(nb._honey, '', 'honeypot empty');
    assert(/Thanks/.test(await nojs.page.locator('h1').innerText()), 'lands on the thank-you page');
    await nojs.ctx.close();
    const small = await openPage(browser, base, { opts: { javaScriptEnabled: false, viewport: { width: 320, height: 640 } } });
    eq(await small.page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no overflow at 320px without JS');
    assert(await small.page.locator('#nav-list a[href="#faq"]').isVisible(), 'all nav links reachable without JS on phones');
    await small.ctx.close();
  });

  await test('fallback: reduced motion gives a still, complete page', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } } });
    await page.waitForTimeout(150);
    const st = await page.evaluate(() => ({
      faded: [...document.querySelectorAll('.rise, .reveal, .proof__notes li, .proof__marks circle')].filter((x) => getComputedStyle(x).opacity !== '1').length,
      undrawn: [...document.querySelectorAll('.proof__marks .pencil path, .marked__line path')].filter((p) => !['0px', '0'].includes(getComputedStyle(p).strokeDashoffset)).length,
      running: document.getAnimations().filter((a) => a.playState === 'running').length,
      smooth: getComputedStyle(document.documentElement).scrollBehavior,
    }));
    eq(st.faded, 0, 'elements still faded');
    eq(st.undrawn, 0, 'pencil marks not drawn');
    eq(st.running, 0, 'running animations');
    eq(st.smooth, 'auto', 'scroll behaviour');
    await ctx.close();
  });

  /* 12b. Polish: dark theme, typography, the phone dock, copy-to-toast, nav state */
  await test('dark theme: every page is dark, readable and passes axe', async () => {
    for (const route of [...PAGES, '/missing-page/']) {
      for (const opts of [{ viewport: { width: 1440, height: 900 } }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]) {
        const { ctx, page, problems } = await openPage(browser, base, { opts: { ...opts, colorScheme: 'dark' }, route });
        await scrollThrough(page);
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        const [r, g, b] = bg.match(/\d+/g).map(Number);
        assert(r + g + b < 120, `${route} background should be dark, got ${bg}`);
        await axe(page, `${route} dark @${opts.viewport.width}`);
        const real = route === '/missing-page/' ? problems.filter((p) => !p.includes('/missing-page/') && !/status of 404/.test(p)) : problems;
        eq(real.length, 0, `${route} errors: ${real.join('; ')}`);
        await ctx.close();
      }
    }
  });

  await test('typography: curly apostrophes and real ellipses in visible text, tabular prices', async () => {
    for (const route of [...PAGES, '/missing-page/']) {
      const { ctx, page } = await openPage(browser, base, { route });
      const bad = await page.evaluate(() => {
        const out = [];
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const n = w.currentNode;
          if (n.parentElement.closest('script, style')) continue;
          if (/[A-Za-z]'[A-Za-z]|\.\.\./.test(n.textContent)) out.push(n.textContent.trim().slice(0, 60));
        }
        document.querySelectorAll('[alt], [placeholder], [aria-label]').forEach((el) => {
          ['alt', 'placeholder', 'aria-label'].forEach((a) => { const v = el.getAttribute(a); if (v && /[A-Za-z]'[A-Za-z]|\.\.\./.test(v)) out.push(`${a}: ${v.slice(0, 60)}`); });
        });
        return out;
      });
      eq(bad.length, 0, `${route} straight apostrophes or "..." found: ${bad.join(' | ')}`);
      if (route === '/') {
        const nums = await page.$$eval('.bill__price strong, .bill__total strong', (n) => n.map((x) => getComputedStyle(x).fontVariantNumeric));
        assert(nums.every((v) => v.includes('tabular-nums')), `prices use tabular numbers: ${nums}`);
        const h2wrap = await page.$eval('h2', (h) => getComputedStyle(h).textWrap || getComputedStyle(h).textWrapStyle);
        assert(/balance/.test(h2wrap), `headings use balanced wrapping: ${h2wrap}`);
      }
      await ctx.close();
    }
  });

  await test('phone dock: appears after the hero, hides at pricing and the form, and links to checkout and the form', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const shown = () => page.evaluate(() => document.getElementById('dock').classList.contains('is-shown'));
    eq(await shown(), false, 'hidden over the hero');
    await page.evaluate(() => { const s = document.getElementById('services'); window.scrollTo({ top: s.offsetTop + 200, behavior: 'instant' }); });
    await page.waitForTimeout(400);
    eq(await shown(), true, 'shown after the hero');
    const hrefs = await page.$$eval('#dock a', (a) => a.map((x) => x.getAttribute('href')));
    eq(JSON.stringify(hrefs), JSON.stringify(['#start', PAY_LINK]), 'dock links');
    const r = await page.$eval('#dock', (d) => d.getBoundingClientRect().bottom);
    eq(Math.round(r), 844, 'sits at the bottom edge, in thumb reach');
    await page.evaluate(() => { const s = document.getElementById('start'); window.scrollTo({ top: s.offsetTop + 100, behavior: 'instant' }); });
    await page.waitForTimeout(400);
    eq(await shown(), false, 'hidden at the form');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
    const wide = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 } } });
    await wide.page.evaluate(() => window.scrollTo({ top: 2400, behavior: 'instant' }));
    await wide.page.waitForTimeout(300);
    eq(await wide.page.$eval('#dock', (d) => getComputedStyle(d).display), 'none', 'no dock on desktop');
    await wide.ctx.close();
  });

  await test('copy email: copies the address and confirms with a toast that goes away', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] } });
    await page.click('#copy-email');
    await page.locator('#toast').waitFor({ state: 'visible' });
    eq(await page.locator('#toast').innerText(), 'Email address copied', 'toast text');
    eq(await page.evaluate(() => navigator.clipboard.readText()), 'mnmwebsitesforyou@gmail.com', 'clipboard');
    eq(await page.getAttribute('#toast', 'role'), 'status', 'toast is announced politely');
    await page.waitForTimeout(5300);
    assert(!(await page.locator('#toast').isVisible()), 'toast auto-dismisses');
    await ctx.close();
    const none = await openPage(browser, base, { config: { formEmail: '', businessEmail: '' } });
    assert(!(await none.page.locator('#copy-email').isVisible()), 'no copy button without an email');
    await none.ctx.close();
  });

  await test('nav and form polish: section highlight, debounced errors, loading state on send', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 } }, config: { formEmail: 'studio@example.com' }, mock: (r) => new Promise((res) => setTimeout(() => res(r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' })), 800)) });
    await page.evaluate(() => { const s = document.getElementById('pricing'); window.scrollTo({ top: s.offsetTop, behavior: 'instant' }); });
    await page.waitForTimeout(400);
    eq(await page.getAttribute('#nav-list a[href="#pricing"]', 'aria-current'), 'true', 'nav marks the section in view');
    await page.click('#f-submit');
    eq(await page.getAttribute('#f-email', 'aria-invalid'), 'true', 'email invalid');
    await page.fill('#f-email', 'jordan@example.com');
    eq(await page.getAttribute('#f-email', 'aria-invalid'), 'true', 'error stays until typing pauses (debounced)');
    await page.waitForTimeout(350);
    eq(await page.getAttribute('#f-email', 'aria-invalid'), 'false', 'error clears after the pause');
    await fillValid(page);
    await page.click('#f-submit');
    assert(await page.locator('#f-submit.is-loading').count() === 1, 'button shows a loading state');
    assert(await page.locator('#f-submit').isDisabled(), 'button disabled while sending (no double submit)');
    await page.locator('#form-done').waitFor({ state: 'visible' });
    await ctx.close();
  });

  /* 12c. Business rule: clients do not own the site, code or domain */
  await test('ownership: no page promises clients the site, code or domain; the FAQ says what happens if they stop paying', async () => {
    const banned = /you own (the|your) (site|website|domain|code)|yours to keep|in your name|hand (it|them|the files)? ?over|hand it to someone|move it any ?time|code (is|are) yours|website and its code are yours|any (static |web )?host (can|could|will)|host(ed)? (it )?anywhere/i;
    for (const route of [...PAGES, '/missing-page/']) {
      const { ctx, page } = await openPage(browser, base, { route });
      const text = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('meta[content], [alt]')].map((m) => m.getAttribute('content') || m.getAttribute('alt')).join(' '));
      const hit = text.match(banned);
      assert(!hit, `${route} promises ownership: "${hit && hit[0]}"`);
      if (route === '/') {
        const faq = await page.$$eval('.qa', (q) => q.map((d) => d.textContent.replace(/\s+/g, ' ')));
        const own = faq.find((t) => /Do I own the website\?/.test(t));
        assert(own && /\bNo\. The website, its code, the hosting and the domain belong to M&M Websites/.test(own), `ownership FAQ: ${own}`);
        const stop = faq.find((t) => /What happens if I stop paying\?/.test(t));
        assert(stop && /taken offline/.test(stop) && /domain is paused/.test(stop) && /updates stop/.test(stop) && /no access to the code/i.test(stop), `stop-paying FAQ: ${stop}`);
      }
      await ctx.close();
    }
  });

  /* 12c2. FAQPage structured data must match the visible FAQ word for word (Google's rule) */
  await test('faq schema: FAQPage JSON-LD matches every visible question and answer exactly', async () => {
    const { ctx, page, problems } = await openPage(browser, base);
    const visible = await page.$$eval('#faq .qa', (ds) => ds.map((d) => [d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim(), d.querySelector('.qa__body').textContent.replace(/\s+/g, ' ').trim()]));
    const ld = JSON.parse(await page.locator('#faq-jsonld').textContent());
    eq(ld['@type'], 'FAQPage', 'FAQ JSON-LD type');
    const schema = ld.mainEntity.map((q) => [q['@type'] === 'Question' && q.name, q.acceptedAnswer['@type'] === 'Answer' && q.acceptedAnswer.text]);
    eq(JSON.stringify(schema), JSON.stringify(visible), 'FAQ JSON-LD questions and answers (same text, same order)');
    const banned = /you own (the|your) (site|website|domain|code)|yours to keep|in your name|hand (it|them|the files)? ?over|hand it to someone|move it any ?time|code (is|are) yours/i;
    assert(!banned.test(JSON.stringify(ld)), 'FAQ JSON-LD promises ownership');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  /* 12c3. Page-to-page cross-fade: only without a reduced-motion preference; anchors and Back still work */
  await test('view transitions: cross-fade between pages, none with reduced motion, anchors and Back unaffected', async () => {
    for (const [rm, want] of [['no-preference', 1], ['reduce', 0]]) {
      const { ctx, page, problems } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: rm } });
      await page.addInitScript(() => { window.__vt = 0; addEventListener('pagereveal', (e) => { if (e.viewTransition) window.__vt++; }); });
      await page.goto(base + '/', { waitUntil: 'networkidle' });
      await page.click('.footer a[href="#faq"]');
      await page.waitForTimeout(900);
      eq(await page.evaluate(() => location.pathname + location.hash), '/#faq', `${rm}: in-page anchor`);
      assert(await page.evaluate(() => Math.abs(document.getElementById('faq').getBoundingClientRect().top) < 120), `${rm}: anchor scrolled to the FAQ`);
      await page.click('.footer a[href="terms/"]');
      await page.waitForLoadState('networkidle');
      eq(await page.evaluate(() => window.__vt), want, `${rm}: view transition on the terms page`);
      await page.goBack({ waitUntil: 'networkidle' });
      eq(await page.evaluate(() => location.pathname + location.hash), '/#faq', `${rm}: Back returns to the FAQ`);
      eq(problems.length, 0, `errors: ${problems.join('; ')}`);
      await ctx.close();
    }
  });

  /* 12c4. Layout stability: images reserve their space; only the first (LCP) image loads eagerly */
  await test('images: width and height match each file, nothing stretched, only the hero image is eager', async () => {
    const { ctx, page, problems } = await openPage(browser, base);
    for (const route of [...PAGES, '/missing-page/']) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(base + route, { waitUntil: 'networkidle' });
        const imgs = await page.$$eval('img', (els) => Promise.all(els.map(async (i, n) => {
          const probe = new Image(); probe.src = i.currentSrc || i.src; await probe.decode();
          const r = i.getBoundingClientRect(); const cs = getComputedStyle(i);
          const px = (...k) => k.reduce((t, x) => t + parseFloat(cs[x]), 0); // content box: the frame (border, padding) isn't the image
          return { n, src: i.getAttribute('src'), w: +i.getAttribute('width'), h: +i.getAttribute('height'), nw: probe.naturalWidth, nh: probe.naturalHeight,
            rw: r.width - px('borderLeftWidth', 'borderRightWidth', 'paddingLeft', 'paddingRight'), rh: r.height - px('borderTopWidth', 'borderBottomWidth', 'paddingTop', 'paddingBottom'), loading: i.getAttribute('loading'), decoding: i.getAttribute('decoding'), fp: i.getAttribute('fetchpriority') };
        })));
        for (const i of imgs) {
          assert(i.w > 0 && i.h > 0, `${route} ${i.src}: width and height attributes`);
          assert(Math.abs(i.w / i.h - i.nw / i.nh) / (i.nw / i.nh) < 0.01, `${route} ${i.src}: ${i.w}x${i.h} does not match the file (${i.nw}x${i.nh})`);
          if (i.rw > 0) assert(Math.abs(i.rw / i.rh - i.w / i.h) / (i.w / i.h) < 0.02, `${route} ${i.src}: shown stretched at ${width}px`);
          if (i.n === 0) { eq(i.fp, 'high', `${route} first image fetchpriority`); assert(i.loading !== 'lazy', `${route} first image must not be lazy`); }
          else { eq(i.loading, 'lazy', `${route} ${i.src} loading`); eq(i.decoding, 'async', `${route} ${i.src} decoding`); }
        }
      }
    }
    // requests cut off by moving to the next page are expected here; image loading is covered by the layout tests
    const real = problems.filter((p) => !p.startsWith('requestfailed:') && !p.includes('/missing-page/') && !/status of 404/.test(p));
    eq(real.length, 0, `errors: ${real.join('; ')}`);
    await ctx.close();
  });

  /* 12d. Stripe facts: payment methods, terms at checkout, receipts, retries, Manage billing */
  await test('billing: Manage billing on every page, only the payment methods Stripe offers, terms and receipts explained', async () => {
    const otherMethods = /cash ?app|klarna|amazon pay|afterpay|clearpay|affirm|paypal|venmo|google pay|bank (transfer|debit|account)|\bach\b|sepa|ideal|bancontact|crypto|bitcoin/i;
    for (const route of PAGES) {
      const { ctx, page, problems } = await openPage(browser, base, { route });
      const footer = await page.$$eval('.footer__nav a', (a) => a.map((x) => [x.textContent.trim(), x.href]));
      assert(footer.some(([t, h]) => t === 'Manage billing' && h === PORTAL_LINK), `${route} footer links to Manage billing: ${JSON.stringify(footer)}`);
      const text = await page.evaluate(() => document.body.textContent);
      const hit = text.match(otherMethods);
      assert(!hit, `${route} mentions a payment method Stripe checkout doesn't offer: "${hit && hit[0]}"`);
      assert(!/hello@mnmwebsitesforyou/i.test(await page.content()), `${route} still uses the retired hello@ address`);
      eq(problems.length, 0, `${route} errors: ${problems.join('; ')}`);
      await ctx.close();
    }
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 } } });
    const bill = (await page.locator('#pricing .bill').innerText()).replace(/\s+/g, ' ');
    assert(/card, Apple Pay or Link/.test(bill), `pricing card names the payment methods: ${bill}`);
    assert(/accept our Terms of Service/.test(bill) && /receipt/.test(bill), 'pricing card mentions terms at checkout and receipts');
    eq(await page.getAttribute('.bill a[href$="terms/"]', 'href'), 'terms/', 'terms link in the pricing card');
    eq(await page.locator(`.bill a[href="${PORTAL_LINK}"]`).count(), 1, 'Manage billing in the pricing card');
    const faq = await page.$$eval('.qa', (q) => q.map((d) => d.textContent.replace(/\s+/g, ' ')));
    const pay = faq.find((t) => /How can I pay\?/.test(t));
    assert(pay && /card, Apple Pay or Link/.test(pay) && /receipt/.test(pay), `payment FAQ: ${pay}`);
    const manage = faq.find((t) => /How do I update my card/.test(t));
    assert(manage && /Manage billing/.test(manage) && /mnmwebsitesforyou@gmail\.com/.test(manage), `billing FAQ: ${manage}`);
    assert(/tries again/.test(faq.find((t) => /stop paying/.test(t))), 'failed payments are retried');
    eq(await page.locator(`.qa a[href="${PORTAL_LINK}"]`).count(), 2, 'Manage billing linked from the FAQ');
    const ld = JSON.parse(await page.locator('#org-jsonld').textContent());
    eq(ld.paymentAccepted, 'Credit card, debit card, Apple Pay, Link', 'JSON-LD payment methods');
    for (const route of ['/terms/', '/refunds/']) {
      await page.goto(base + route, { waitUntil: 'networkidle' });
      eq(await page.locator(`main a[href="${PORTAL_LINK}"]`).count() >= 1, true, `${route} links Manage billing in the policy text`);
      assert(/Last updated November 19, 2026/.test(await page.locator('main').innerText()), `${route} dated today`);
    }
    await ctx.close();
  });

  /* 13. CSP */
  await test('security: pages work under the exact Content-Security-Policy from _headers', async () => {
    assert(CSP && /script-src 'self' 'sha256-/.test(CSP) && !/unsafe-inline|unsafe-eval/.test(CSP), `CSP is strict: ${CSP}`);
    for (const route of [...PAGES, '/missing-page/']) {
      const mock = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' });
      const { ctx, page, problems, response } = await openPage(browser, cspBase, { route, config: route === '/' ? { formEmail: 'studio@example.com' } : null, mock });
      assert((response.headers()['content-security-policy'] || '') === CSP, 'server sent the CSP');
      const violations = await page.evaluate(() => new Promise((res) => {
        const v = []; document.addEventListener('securitypolicyviolation', (e) => v.push(`${e.violatedDirective} ${e.blockedURI}`));
        setTimeout(() => res(v), 300);
      }));
      eq(violations.length, 0, `${route} CSP violations: ${violations}`);
      const real = route === '/missing-page/' ? problems.filter((p) => !p.includes('/missing-page/') && !/status of 404/.test(p)) : problems;
      eq(real.length, 0, `${route} errors under CSP: ${real.join('; ')}`);
      if (route !== '/missing-page/') eq(await page.evaluate(() => document.documentElement.className), 'js ready', `${route} inline script allowed by its hash`);
      if (route === '/') {
        await fillValid(page);
        await page.click('#f-submit');
        await page.locator('#form-done').waitFor({ state: 'visible' });
        eq(problems.length, 0, `form under CSP: ${problems.join('; ')}`);
      }
      await ctx.close();
    }
    for (const h of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy:', 'Permissions-Policy:', '/assets/fonts/*', 'immutable']) assert(HEADERS.includes(h), `_headers has ${h}`);
  });

  /* 14. 404 */
  await test('form resilience: offline says so without sending; a hung request gives up and keeps the details', async () => {
    const off = await openPage(browser, base, { mock: (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }) });
    await fillValid(off.page);
    await off.ctx.setOffline(true);
    await off.page.click('#f-submit');
    await off.page.locator('#form-status').waitFor({ state: 'visible' });
    assert(/offline/i.test(await off.page.locator('#form-status').innerText()), 'offline message');
    eq(off.formRequests.length, 0, 'nothing sent while offline');
    eq(await off.page.inputValue('#f-name'), 'Jordan Rivers', 'details kept');
    await off.ctx.setOffline(false);
    await off.page.click('#f-submit');
    await off.page.locator('#form-done').waitFor({ state: 'visible' });
    eq(off.formRequests.length, 1, 'sends once back online');
    await off.ctx.close();

    const hang = await openPage(browser, base, { mock: () => new Promise(() => {}) }); // FormSubmit never answers
    await hang.page.evaluate(() => { window.MM_SEND_TIMEOUT_MS = 1500; });
    await fillValid(hang.page);
    await hang.page.click('#f-submit');
    await hang.page.locator('#form-status.is-error').waitFor({ state: 'visible', timeout: 8000 });
    const slowText = await hang.page.locator('#form-status').innerText();
    assert(/can.t tell whether your details arrived/i.test(slowText) && !/didn.t send/i.test(slowText), 'a timeout says it is unsure, not that nothing was sent: ' + slowText);
    assert(await hang.page.locator('#f-submit').isEnabled(), 'button usable again');
    eq(await hang.page.inputValue('#f-business'), 'Rivers Plumbing', 'details kept after a timeout');
    await hang.ctx.close();
  });

  await test('pricing: says what happens after you pay, with a working link to the process', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const steps = await page.$$eval('.after-pay__steps li', (l) => l.map((x) => x.textContent.trim()));
    eq(steps.length, 3, 'three steps');
    assert(/Stripe emails your receipt/.test(steps[0]), 'receipt step');
    assert(/preview link before anything goes live/.test(steps[2]), 'preview step');
    const box = await page.locator('.bill').filter({ has: page.locator('#pay-link') }).boundingBox();
    const after = await page.locator('.after-pay').boundingBox();
    const pay = await page.locator('#pay-link').boundingBox();
    assert(after.y > box.y && after.y < pay.y, 'shown in the pricing card, above the checkout button');
    eq(await page.locator('.after-pay a').getAttribute('href'), '#process', 'links to the process');
    await ctx.close();
  });

  await test('navigation: SEO services leads the header and footer on every page', async () => {
    for (const route of PAGES) {
      const { ctx, page } = await openPage(browser, base, { route, opts: { viewport: { width: 1440, height: 900 } } });
      const firstNav = await page.locator('#nav-list a').first();
      eq((await firstNav.innerText()).replace(/\s+/g, ' ').trim(), 'SEO services', `${route} header`);
      assert((route === '/seo/' ? /^\.\/$/ : /#seo$/).test(await firstNav.getAttribute('href')), `${route} header link`); // the SEO page marks itself
      eq(await page.locator('.footer a.nav__seo').count(), 1, `${route} footer`);
      if (route !== '/' && route !== '/seo/') {
        await firstNav.click();
        await page.waitForLoadState('networkidle');
        eq(new URL(page.url()).hash, '#seo', `${route} lands on the SEO section`);
      }
      await ctx.close();
    }
  });

  await test('policy pages: "On this page" lists every section and each link lands on it', async () => {
    for (const route of ['/terms/', '/privacy/', '/refunds/']) {
      const { ctx, page, problems } = await openPage(browser, base, { route, opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
      const heads = await page.$$eval('.legal__section h2', (h) => h.map((x) => [x.id, x.textContent.trim()]));
      const toc = await page.$$eval('.toc a', (a) => a.map((x) => [x.getAttribute('href').slice(1), x.textContent.trim()]));
      eq(JSON.stringify(toc), JSON.stringify(heads), `${route} contents match the sections`);
      const last = page.locator('.toc a').last();
      await last.click();
      const target = toc[toc.length - 1][0];
      await page.waitForFunction((id) => { const t = document.getElementById(id).getBoundingClientRect().top; return t >= 0 && t < innerHeight * 0.5; }, target, { timeout: 5000 });
      eq(problems.length, 0, `${route} errors: ${problems.join('; ')}`);
      await ctx.close();
    }
  });

  await test('print: FAQ answers print open, chrome is hidden, light colours even in dark mode, both checkout links show their address', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1024, height: 768 }, colorScheme: 'dark' } });
    eq(await page.locator('.qa[open]').count(), 0, 'answers closed on screen');
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    eq(await page.locator('.qa[open]').count(), await page.locator('.qa').count(), 'every answer open for printing');
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
    for (const sel of ['.masthead', '.footer', '.dock', '#start']) eq(await page.locator(sel).first().evaluate((e) => getComputedStyle(e).display), 'none', `${sel} hidden in print`);
    eq(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)', 'white paper');
    for (const id of ['#pay-link', '#seo-pay-link']) {
      const after = await page.locator(id).evaluate((e) => { const cs = getComputedStyle(e, '::after'); return { content: cs.content, position: cs.position }; });
      assert(after.content.includes('buy.stripe.com'), id + ' checkout address printed');
      eq(after.position, 'static', id + ' address sits under the label instead of over the button edge');
    }
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    eq(await page.locator('.qa[open]').count(), 0, 'answers closed again after printing');
    await ctx.close();
  });

  await test('more contrast: muted text and field borders get stronger when the system asks', async () => {
    const read = async (contrast) => {
      const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1024, height: 768 }, contrast } });
      const v = await page.evaluate(() => ({ muted: getComputedStyle(document.documentElement).getPropertyValue('--muted').trim(), border: getComputedStyle(document.querySelector('#f-name')).borderTopColor }));
      await ctx.close();
      return v;
    };
    const normal = await read('no-preference');
    const more = await read('more');
    assert(normal.muted !== more.muted, `muted text darker (${normal.muted} -> ${more.muted})`);
    assert(normal.border !== more.border, `field border stronger (${normal.border} -> ${more.border})`);
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1024, height: 768 }, contrast: 'more' } });
    await axe(page, 'more contrast');
    await ctx.close();
  });

  await test('sitemap: every lastmod is at least the date its page content last changed in git (asset re-stamps excluded)', async () => {
    const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const entries = [...sm.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)];
    eq(entries.length, PAGES.length, 'one entry per page');
    for (const [, loc, lastmod] of entries) {
      const rel = new URL(loc).pathname.replace(/^\//, '') + 'index.html';
      // the last commit that changed the page's content: commits that only re-stamp ?v= asset links don't count
      let changed = '';
      for (const line of execFileSync('git', ['log', '--format=%H %cs', '--', rel], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter(Boolean)) {
        const [sha, date] = line.split(' ');
        const diff = execFileSync('git', ['show', '--format=', '--unified=0', sha, '--', rel], { cwd: ROOT, encoding: 'utf8' }).split('\n');
        const norm = (sign) => diff.filter((l) => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map((l) => l.slice(1).replace(/\?v=[0-9a-f]+/g, '')).sort().join('\n');
        if (norm('-') !== norm('+') || !diff.some((l) => l.startsWith('-') && !l.startsWith('---'))) { changed = date; break; }
      }
      assert(/^\d{4}-\d{2}-\d{2}$/.test(lastmod), `${loc} lastmod format`);
      assert(!changed || lastmod >= changed, `${loc} lastmod ${lastmod} is older than its last change ${changed}: update sitemap.xml`);
    }
  });

  await test('permissions policy: sensors and devices are switched off, with no header errors', async () => {
    for (const f of ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'accelerometer', 'gyroscope', 'magnetometer', 'serial', 'hid', 'midi', 'display-capture']) {
      assert(new RegExp(`(^|[ ,])${f}=\\(\\)`).test(PERMISSIONS), `${f} disabled`);
    }
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const msgs = [];
    page.on('console', (m) => { if (/permissions.policy|feature policy/i.test(m.text())) msgs.push(m.text()); });
    await page.goto(cspBase + '/', { waitUntil: 'networkidle' });
    eq(msgs.length, 0, `header warnings: ${msgs.join('; ')}`);
    await ctx.close();
  });

  await test('case study: screenshots open full size in a dialog that closes with Escape, a tap outside or the button', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { route: '/work/legendary-detailing/', opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const zooms = page.locator('.shot-zoom');
    eq(await zooms.count(), await page.locator('.cs-figure img').count(), 'every screenshot can be enlarged');
    const first = zooms.first();
    await first.scrollIntoViewIfNeeded();
    await first.click();
    await page.locator('dialog.viewer[open]').waitFor();
    assert((await page.locator('.viewer__img').getAttribute('src')).endsWith('desktop-home-1800.webp'), 'largest file shown');
    await page.waitForFunction(() => document.querySelector('.viewer__img').complete && document.querySelector('.viewer__img').naturalWidth > 0);
    eq(await page.evaluate(() => document.activeElement.className), 'viewer__close', 'focus on Close');
    await axe(page, 'screenshot viewer');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog.viewer').open);
    eq(await page.evaluate(() => document.activeElement.classList.contains('shot-zoom')), true, 'focus back on the screenshot');
    await first.click();
    await page.locator('.viewer__close').click();
    await page.waitForFunction(() => !document.querySelector('dialog.viewer').open);
    await first.click();
    await page.mouse.click(5, 5); // the backdrop
    await page.waitForFunction(() => !document.querySelector('dialog.viewer').open);
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
    const off = await openPage(browser, base, { route: '/work/legendary-detailing/', opts: { javaScriptEnabled: false } });
    eq(await off.page.locator('.shot-zoom').count(), 0, 'without JavaScript the screenshots stay plain images');
    await off.ctx.close();
  });

  await test('case study: the Legendary Detailing test count is stated as checked (29, December 2026)', async () => {
    const body = fs.readFileSync(path.join(ROOT, 'work/legendary-detailing/index.html'), 'utf8');
    assert(body.includes('a regression suite of 29 tests (as of December 2026)'), 'current count');
    assert(!/24-test/.test(body), 'old count gone');
  });

  await test('case study: AVO Advertising states only measured, dated facts and none of AVO\'s prices', async () => {
    const body = fs.readFileSync(path.join(ROOT, 'work/avo-advertising/index.html'), 'utf8');
    assert(body.includes('a regression suite of 33 tests (as of December 2026)'), 'test count with its date');
    assert(body.includes('In our latest Lighthouse runs (December 2026)'), 'Lighthouse scores are dated');
    const text = body.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    eq(JSON.stringify([...new Set(text.match(/\$\s?\d[\d,.]*/g) || [])].sort()), JSON.stringify(['$74.99', '$999.99']), 'only M&M prices in the text');
    const ld = [...body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').match(/work\/avo-advertising\/<\/loc>\s*<lastmod>([^<]+)/)[1];
    eq(ld.find((x) => x['@type'] === 'WebPage').dateModified, sm, 'dateModified matches the sitemap');
  });

  await test('faq: each answer has a Copy link button that copies its own address', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { opts: { viewport: { width: 1024, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] } });
    eq(await page.locator('.qa__copy').count(), await page.locator('.qa').count(), 'one per answer');
    await page.locator('#faq-own summary').click();
    await page.locator('#faq-own .qa__copy').click();
    await page.locator('#toast').waitFor({ state: 'visible' });
    eq(await page.evaluate(() => navigator.clipboard.readText()), base + '/#faq-own', 'copied link');
    await axe(page, 'faq open with copy link');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('worker.js: short links go to their sections and /billing to Manage billing', async () => {
    const { pathToFileURL } = require('url');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const env = { ASSETS: { fetch: async () => new Response('page', { status: 200 }) } };
    const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const map = { work: 'work', pricing: 'pricing', services: 'services', process: 'process', faq: 'faq', contact: 'start', start: 'start' };
    for (const [p, id] of Object.entries(map)) {
      assert(home.includes(`id="${id}"`), `#${id} exists on the home page`);
      for (const path2 of ['/' + p, '/' + p + '/']) {
        const r = await worker.fetch(new Request('https://mnmwebsitesforyou.com' + path2), env);
        eq(r.status, 301, path2 + ' permanent'); eq(r.headers.get('location'), 'https://mnmwebsitesforyou.com/#' + id, path2 + ' target');
      }
    }
    const bill = await worker.fetch(new Request('https://mnmwebsitesforyou.com/billing'), env);
    eq(bill.status, 302, '/billing is temporary (the address is Stripe\'s)'); eq(bill.headers.get('location'), PORTAL_LINK, '/billing goes to Manage billing');
    for (const p of ['/pricing/extra', '/assets/css/site.css', '/terms/']) eq(await (await worker.fetch(new Request('https://mnmwebsitesforyou.com' + p), env)).text(), 'page', p + ' served as it is');
  });

  await test('form: SEO can be asked for, and links pre-tick what the visitor came for', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { route: '/?need=seo#start' });
    assert(await page.locator('input[name="needs"][value="SEO optimization"]').isChecked(), '?need=seo ticks SEO optimization');
    eq(await page.locator('input[name="needs"]:checked').count(), 1, 'nothing else ticked');
    await page.goto(base + '/?need=nope#start', { waitUntil: 'networkidle' });
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(base + '/?need=%22%5D,a#start', { waitUntil: 'networkidle' });
    eq(await page.locator('input[name="needs"]:checked').count(), 0, 'unknown or odd keys tick nothing');
    await page.locator('#seo [data-need="seo"]').click();
    await page.waitForTimeout(300);
    assert(await page.locator('input[name="needs"][data-key="seo"]').isChecked(), 'the SEO card link ticks SEO');
    await page.locator('input[name="needs"][data-key="seo"]').uncheck();
    await page.locator('input[name="needs"][value="A new website"]').check();
    await page.locator('#seo [data-need="seo"]').click();
    assert(await page.locator('input[name="needs"][value="A new website"]').isChecked(), 'a link never unticks other choices');
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    eq(await page.locator('link[rel="preconnect"][href="https://formsubmit.co"]').count(), 0, 'no early connection before the form is used');
    await page.locator('#f-name').focus();
    eq(await page.locator('link[rel="preconnect"][href="https://formsubmit.co"]').count(), 1, 'connection warmed once the form is started');
    await page.locator('#f-email').focus();
    eq(await page.locator('link[rel="preconnect"][href="https://formsubmit.co"]').count(), 1, 'only once');
    await axe(page, 'form with SEO ticked');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('home: each "Read the case study" button has its own name for screen readers', async () => {
    const { ctx, page } = await openPage(browser, base);
    const names = await page.$$eval('.project .btn', (as) => as.map((a) => a.textContent.trim()));
    eq(new Set(names).size, names.length, 'unique names: ' + names);
    for (const n of names) assert(/^Read the case study: /.test(n), 'visible words come first: ' + n);
    await ctx.close();
  });

  await test('search: indexable pages allow large image previews; policy and case study dates are machine-readable and match', async () => {
    for (const route of PAGES) {
      const html = fs.readFileSync(path.join(ROOT, route === '/' ? 'index.html' : route.slice(1) + 'index.html'), 'utf8');
      const robots = (html.match(/<meta name="robots" content="([^"]+)">/) || [])[1];
      eq(robots, 'max-image-preview:large', route + ' robots meta');
    }
    const { ctx, page } = await openPage(browser, base);
    for (const p of ['/terms/', '/privacy/', '/refunds/']) {
      await page.goto(base + p, { waitUntil: 'networkidle' });
      const t = page.locator('.legal__updated time');
      const iso = await t.getAttribute('datetime');
      eq(new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), await t.innerText(), p + ' visible date matches datetime');
      const ld = (await page.$$eval('script[type="application/ld+json"]', (ss) => ss.map((x) => JSON.parse(x.textContent)))).find((x) => x['@type'] === 'WebPage');
      eq(ld.dateModified, iso, p + ' dateModified is the Last updated date');
      eq(ld.url, SITE + p.slice(1), p + ' url');
    }
    for (const slug of fs.readdirSync(path.join(ROOT, 'work'))) {
      await page.goto(base + '/work/' + slug + '/', { waitUntil: 'networkidle' });
      const ld = (await page.$$eval('script[type="application/ld+json"]', (ss) => ss.map((x) => JSON.parse(x.textContent)))).find((x) => x['@type'] === 'WebPage');
      const times = await page.$$eval('.cs-dates time', (ts) => ts.map((x) => [x.getAttribute('datetime'), x.textContent]));
      eq(times[0][0], ld.datePublished, slug + ' visible published date');
      eq(times[times.length - 1][0], ld.dateModified, slug + ' visible updated date');
      for (const [iso, text] of times) eq(new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), text, slug + ' date text');
    }
    await ctx.close();
  });

  await test('manifest shortcuts and Workers Logs: shortcuts open real sections; logs are switched on', async () => {
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.webmanifest'), 'utf8'));
    const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(Array.isArray(m.shortcuts) && m.shortcuts.length >= 3 && m.shortcuts.length <= 4, 'three or four shortcuts');
    for (const sc of m.shortcuts) {
      assert(sc.name && sc.url.startsWith('/#'), 'same-site shortcut: ' + JSON.stringify(sc));
      assert(home.includes(`id="${sc.url.slice(2)}"`), sc.url + ' exists');
      for (const amount of (JSON.stringify(sc).match(/\$[\d,.]+/g) || [])) assert(PRICES.includes(amount), 'only real prices: ' + amount);
    }
    const toml = fs.readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8');
    assert(/\[observability\]\s*\nenabled = true/.test(toml), 'Workers Logs enabled');
  });

  await test('caching: stylesheet and main script links carry the hash of the current file; config.js is always rechecked', async () => {
    const stamp = require(path.join(ROOT, 'scripts/stamp-assets.cjs'));
    const h = stamp.hashes();
    for (const p of stamp.pages()) {
      const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
      eq(stamp.stamp(html, h), html, p + ' is stamped with the current hashes (run node scripts/stamp-assets.cjs)');
      for (const a of stamp.ASSETS) if (html.includes(a)) assert(html.includes(a + '?v=' + h[a]), p + ' links ' + a + '?v=' + h[a]);
      assert(html.includes('assets/css/site.css?v='), p + ' has the stylesheet');
      assert(!/assets\/js\/config\.js\?v=/.test(html), p + ' config.js is not stamped');
    }
    const routes = ['/'].concat(fs.readdirSync(path.join(ROOT, 'work')).map((d) => '/work/' + d + '/'));
    assert(stamp.pages().length >= PAGES.length, 'every page is stamped: ' + routes);
    const cache = (url) => { const out = []; let cur = null;
      for (const line of fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n')) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        if (!/^\s/.test(line)) cur = new RegExp('^' + line.trim().replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$');
        else if (/^\s*Cache-Control:/i.test(line) && cur.test(url)) out.push(line.split(':')[1].trim());
      }
      return out; };
    for (const a of ['/assets/css/site.css', '/assets/js/main.js']) eq(JSON.stringify(cache(a)), JSON.stringify(['public, max-age=31536000, immutable']), a + ' kept for a year, one rule only');
    eq(JSON.stringify(cache('/assets/js/config.js')), JSON.stringify(['public, max-age=0, must-revalidate']), 'config.js rechecked, one rule only');
    const { ctx, page, problems } = await openPage(browser, base);
    const res = await page.request.get(base + '/assets/css/site.css?v=' + h['assets/css/site.css']);
    eq(res.status(), 200, 'stamped address serves the file');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('worker.js: redirects carry the security headers; policy aliases and capitalised short links work', async () => {
    const { pathToFileURL } = require('url');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const env = { ASSETS: { fetch: async (req) => new URL(req.url).pathname === '/privacy' ? new Response(null, { status: 307, headers: { location: '/privacy/' } }) : new Response('page') } };
    const cases = { 'https://www.mnmwebsitesforyou.com/': 'https://mnmwebsitesforyou.com/', 'https://mnmwebsitesforyou.com/Pricing': 'https://mnmwebsitesforyou.com/#pricing',
      'https://mnmwebsitesforyou.com/privacy-policy': 'https://mnmwebsitesforyou.com/privacy/', 'https://mnmwebsitesforyou.com/tos/': 'https://mnmwebsitesforyou.com/terms/',
      'https://mnmwebsitesforyou.com/terms-and-conditions': 'https://mnmwebsitesforyou.com/terms/', 'https://mnmwebsitesforyou.com/refund-policy': 'https://mnmwebsitesforyou.com/refunds/',
      'https://mnmwebsitesforyou.com/cancellation': 'https://mnmwebsitesforyou.com/refunds/', 'https://mnmwebsitesforyou.com/privacy': 'https://mnmwebsitesforyou.com/privacy/',
      'https://mnmwebsitesforyou.com/billing': PORTAL_LINK };
    for (const [from, to] of Object.entries(cases)) {
      const r = await worker.fetch(new Request(from), env);
      assert(r.status === 301 || r.status === 302, from + ' redirects: ' + r.status);
      eq(r.headers.get('location'), to, from + ' target');
      eq(r.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains', from + ' HSTS');
      eq(r.headers.get('x-content-type-options'), 'nosniff', from + ' nosniff');
      eq(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', from + ' referrer policy');
    }
    eq(await (await worker.fetch(new Request('https://mnmwebsitesforyou.com/privacy-policy/extra'), env)).text(), 'page', 'deeper paths are left alone');
  });

  await test('home screen, print and FAQ helpers: iPhone name, print button on policies, show all answers, light reveals on phones', async () => {
    for (const p of require(path.join(ROOT, 'scripts/stamp-assets.cjs')).pages()) {
      const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
      assert(html.includes('<meta name="apple-mobile-web-app-title" content="M&amp;M Websites">'), p + ' home-screen name');
    }
    const { ctx, page, problems } = await openPage(browser, base, { route: '/terms/' });
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });
    const btn = page.getByRole('button', { name: 'Print or save as PDF' });
    assert(await btn.isVisible(), 'print button shows with JavaScript');
    await btn.click();
    eq(await page.evaluate(() => window.__printed), 1, 'it opens the print dialog');
    await page.emulateMedia({ media: 'print' });
    eq(await page.locator('.legal__print').evaluate((e) => getComputedStyle(e).display), 'none', 'not printed itself');
    await page.emulateMedia({ media: 'screen' });
    await page.goto(base + '/#faq', { waitUntil: 'networkidle' });
    const all = page.locator('#faq-all');
    const total = await page.locator('#faq-list .qa').count();
    eq(await all.getAttribute('aria-expanded'), 'false', 'starts collapsed');
    await all.click();
    eq(await page.locator('#faq-list .qa[open]').count(), total, 'every answer open');
    eq(await all.innerText(), 'Hide all answers', 'label flips');
    eq(await all.getAttribute('aria-expanded'), 'true', 'state announced');
    await page.locator('#faq-cost summary').click();
    await page.waitForFunction(() => document.querySelector('#faq-all').textContent === 'Show all answers', null, { timeout: 2000 }).catch(() => {});
    eq(await all.innerText(), 'Show all answers', 'closing one resets the button');
    await all.click(); await all.click();
    eq(await page.locator('#faq-list .qa[open]').count(), 0, 'hide all closes them');
    await axe(page, 'faq tools');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
    const off = await openPage(browser, base, { route: '/terms/', opts: { javaScriptEnabled: false } });
    assert(!(await off.page.locator('.legal__print').isVisible()), 'no print button without JavaScript');
    await off.page.goto(base + '/', { waitUntil: 'load' });
    assert(!(await off.page.locator('.faq__tools').isVisible()), 'no show-all button without JavaScript');
    await off.ctx.close();
    for (const [w, want] of [[390, 'none'], [1440, 'blur(4px)']]) {
      const v = await openPage(browser, base, { opts: { viewport: { width: w, height: 900 } } });
      eq(await v.page.locator('#faq .reveal, .reveal').last().evaluate((e) => e.classList.contains('is-in') ? 'skip' : getComputedStyle(e).filter).then((f) => (f === 'skip' ? want : f)), want, w + 'px reveal filter');
      await v.ctx.close();
    }
  });

  await test('form: Enter ("Next" on phones) moves to the next field instead of sending a half-filled form', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { route: '/#start', opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    let posts = 0;
    await page.route('https://formsubmit.co/**', (r) => { posts++; return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }); });
    const steps = [['#f-name', 'f-business'], ['#f-business', 'f-email'], ['#f-email', 'f-phone'], ['#f-phone', 'f-website']];
    await page.fill('#f-name', 'Dana Rivers');
    for (const [from, to] of steps) {
      await page.focus(from);
      await page.keyboard.press('Enter');
      eq(await page.evaluate(() => document.activeElement.id), to, `Enter in ${from} moves on`);
    }
    await page.keyboard.press('Enter');
    eq(await page.evaluate(() => document.activeElement.getAttribute('name')), 'needs', 'from the website field, Enter moves to the first choice');
    eq(await page.locator('#f-email-err').isVisible(), false, 'no errors shown for fields not reached yet');
    eq(await page.locator('#form-status').isVisible(), false, 'nothing was sent or checked');
    eq(posts, 0, 'no request');
    await page.focus('#f-message');
    await page.keyboard.type('Line one');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Line two');
    eq(await page.inputValue('#f-message'), 'Line one\nLine two', 'Enter still makes a new line in the message');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('worker.js: the workers.dev backup is noindex, and a failed asset fetch shows a friendly 503', async () => {
    const { pathToFileURL } = require('url');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const okEnv = { ASSETS: { fetch: async () => new Response('page', { status: 200, headers: { 'content-type': 'text/html' } }) } };
    const dev = await worker.fetch(new Request('https://mnm-websites.example.workers.dev/terms/'), okEnv);
    eq(dev.headers.get('x-robots-tag'), 'noindex', 'workers.dev is noindex'); eq(await dev.text(), 'page', 'and still served');
    const main = await worker.fetch(new Request('https://mnmwebsitesforyou.com/terms/'), okEnv);
    eq(main.headers.get('x-robots-tag'), null, 'the real domain is indexable');
    const errors = []; const orig = console.error; console.error = (...a) => errors.push(a.join(' '));
    const down = await worker.fetch(new Request('https://mnmwebsitesforyou.com/'), { ASSETS: { fetch: async () => { throw new Error('boom'); } } });
    console.error = orig;
    eq(down.status, 503, '503 when assets fail'); eq(down.headers.get('retry-after'), '120', 'Retry-After');
    eq(down.headers.get('cache-control'), 'no-store', 'not cached');
    const html = await down.text();
    assert(/back in a moment/.test(html) && html.includes('mailto:mnmwebsitesforyou@gmail.com') && !/hello@mnmwebsitesforyou/.test(html), 'friendly page with the public email');
    assert(errors.some((e) => /assets fetch failed/.test(e)), 'logged for Workers Logs');
  });

  await test('reduce transparency: the header and phone bar turn solid', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    await page.emulateMedia({ reducedTransparency: 'reduce' }).catch(() => {});
    const supported = await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches);
    if (supported) {
      const m = await page.locator('.masthead').evaluate((e) => ({ bf: getComputedStyle(e).backdropFilter, bg: getComputedStyle(e).backgroundColor }));
      eq(m.bf, 'none', 'no see-through blur');
      assert(!/rgba\(.*, 0\.\d+\)$/.test(m.bg), 'solid background: ' + m.bg);
    } else {
      assert(fs.readFileSync(path.join(ROOT, 'assets/css/site.css'), 'utf8').includes('@media (prefers-reduced-transparency: reduce)'), 'rule present');
    }
    await ctx.close();
  });

  await test('structured data: every JSON-LD block on every page parses, uses schema.org and names real types', async () => {
    const pages = require(path.join(ROOT, 'scripts/stamp-assets.cjs')).pages().filter((p) => !/^(404|thanks)/.test(p));
    const known = new Set(['ProfessionalService', 'WebSite', 'WebPage', 'BreadcrumbList', 'FAQPage', 'Organization', 'ListItem', 'Question', 'Answer', 'Offer', 'OfferCatalog', 'Service', 'PostalAddress', 'ContactPoint', 'ImageObject', 'UnitPriceSpecification', 'PriceSpecification', 'CreativeWork', 'AutomotiveBusiness']);
    for (const p of pages) {
      const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
      const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      assert(blocks.length >= 1, p + ' has structured data');
      for (const b of blocks) {
        let d; try { d = JSON.parse(b); } catch (e) { throw new Error(p + ': JSON-LD does not parse: ' + e.message); }
        eq(d['@context'], 'https://schema.org', p + ' context');
        const walk = (o) => { if (Array.isArray(o)) return o.forEach(walk); if (o && typeof o === 'object') { if (o['@type']) assert(known.has(o['@type']), `${p}: unexpected @type ${o['@type']}`); Object.values(o).forEach(walk); } };
        walk(d);
        const text = JSON.stringify(d);
        assert(!/aggregateRating|"review"|hello@mnmwebsitesforyou/.test(text), p + ' no ratings, reviews or the wrong email');
        for (const u of (text.match(/https?:\/\/[^"\s]+/g) || [])) assert(u.startsWith('https://'), p + ' https only: ' + u);
      }
    }
  });

  await test('indexnow: changed pages map to their sitemap URLs; the key file is live in the root', async () => {
    const ix = require(path.join(ROOT, 'scripts/indexnow.cjs'));
    const key = ix.findKey();
    assert(/^[0-9a-f]{32}$/.test(key), 'key found');
    const listed = ix.sitemapUrls(); const site = ix.site();
    eq(JSON.stringify(ix.urlsFor(['index.html', 'terms/index.html', 'assets/css/site.css', 'thanks/index.html', 'work/avo-advertising/index.html', 'README.md'], site, listed)),
      JSON.stringify([site + '/', site + '/terms/', site + '/work/avo-advertising/']), 'only changed pages that are in the sitemap');
    const { ctx, page } = await openPage(browser, base);
    const res = await page.request.get(base + '/' + key + '.txt');
    eq(res.status(), 200, 'key file served'); eq((await res.text()).trim(), key, 'key file content');
    await ctx.close();
  });

  await test('large text: with the browser text size at 150% and 200%, no page scrolls sideways', async () => {
    await Promise.all([24, 32].map(async (size) => {
      const b = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: [`--blink-settings=defaultFontSize=${size}`] });
      const ctx = await b.newContext({ reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      for (const route of [...PAGES, '/thanks/', '/missing-page/']) {
        await page.goto(base + route, { waitUntil: 'load' });
        eq(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), size + 'px', 'the setting applies');
        for (const width of [320, 390, 768, 1280]) {
          await page.setViewportSize({ width, height: 844 });
          eq(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `${route} at ${width}px with ${size}px text: sideways overflow`);
        }
      }
      await b.close();
    }));
    assert(!/@media[^{]*\d+px\)/.test(fs.readFileSync(path.join(ROOT, 'assets/css/site.css'), 'utf8')), 'breakpoints are in em, so they follow the text size');
  });

  await test('phone in landscape: every menu link can be reached', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true } });
    await page.locator('.nav__toggle').click();
    const last = page.locator('#nav-list a').last();
    await page.locator('#nav-list').evaluate((e) => { e.getAnimations().forEach((a) => a.finish()); e.scrollTop = e.scrollHeight; });
    const box = await last.boundingBox();
    assert(box.y >= 0 && box.y + box.height <= 375, 'last link fully on screen: ' + JSON.stringify(box));
    await last.click();
    assert(page.url().endsWith('#faq'), 'and it works');
    await ctx.close();
  });

  await test('phone bar: never covers what the keyboard has focused', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' } });
    const bad = [];
    for (let i = 0; i < 90; i++) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(120);
      const o = await page.evaluate(() => {
        const e = document.activeElement; const d = document.querySelector('#dock');
        if (!e || e === document.body || d.contains(e) || !d.classList.contains('is-shown')) return null;
        const q = (e.closest('.chip') || e).getBoundingClientRect();
        return q.bottom > d.getBoundingClientRect().top + 1 && q.height < 600 ? (e.id || e.textContent.trim().slice(0, 30)) : null;
      });
      if (o) bad.push(o);
    }
    eq(bad.length, 0, 'covered by the phone bar: ' + bad.join(', '));
    await ctx.close();
  });

  await test('screenshot viewer on a phone: wide screenshots are bigger than on the page and can be panned', async () => {
    for (const reducedMotion of ['no-preference', 'reduce']) {
    const { ctx, page, problems } = await openPage(browser, base, { route: '/work/avo-advertising/', opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion } });
    const inline = await page.locator('.cs-figure img').first().evaluate((e) => e.getBoundingClientRect().width);
    await page.locator('.shot-zoom').first().click();
    await page.waitForFunction(() => { const i = document.querySelector('.viewer__img'); return i && i.naturalWidth > 0 && i.classList.contains('is-wide'); });
    await page.waitForFunction(() => document.querySelector('.viewer__pan').tabIndex === 0);
    const v = await page.locator('.viewer__pan').evaluate((e) => ({ img: e.firstElementChild.getBoundingClientRect().width, scrolls: e.scrollWidth > e.clientWidth, tab: e.tabIndex, over: document.querySelector('.viewer').scrollWidth - document.querySelector('.viewer').clientWidth }));
    assert(v.img > inline * 2, `shown at ${v.img}px, page shows ${inline}px`);
    assert(v.scrolls && v.tab === 0, 'pannable by touch and keyboard'); eq(v.over, 0, 'only the picture area scrolls');
    await page.locator('.viewer__hint').waitFor({ state: 'visible', timeout: 3000 });
    await page.locator('.viewer__pan').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.viewer__pan').scrollLeft > 0);
    await axe(page, 'viewer, phone');
    await page.keyboard.press('Escape');
    const n = await page.locator('.shot-zoom').count();
    const tall = await page.$$eval('.shot-zoom img', (is) => is.findIndex((i) => i.height > i.width));
    assert(tall > 0 && tall < n, 'there is a phone screenshot');
    await page.locator('.shot-zoom').nth(tall).click();
    await page.waitForFunction(() => { const i = document.querySelector('.viewer__img'); return i.naturalHeight > i.naturalWidth && !i.classList.contains('is-wide'); });
    assert(await page.locator('.viewer__close').isVisible(), 'Close stays on screen');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
    }
    const d = await openPage(browser, base, { route: '/work/avo-advertising/', opts: { viewport: { width: 1440, height: 900 } } });
    await d.page.locator('.shot-zoom').first().click();
    await d.page.waitForFunction(() => document.querySelector('.viewer__img').naturalWidth > 0);
    assert(!(await d.page.locator('.viewer__hint').isVisible()) && (await d.page.locator('.viewer__pan').getAttribute('tabindex')) === null, 'on a desktop it fits, with no hint or extra tab stop');
    await d.ctx.close();
  });

  await test('form: if autofill touches the hidden anti-spam field, Send explains and works the next time', async () => {
    const { ctx, page, formRequests } = await openPage(browser, base, { mock: (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }) });
    await fillValid(page);
    await page.locator('input[name="_honey"]').evaluate((e) => { e.value = 'autofilled'; });
    await page.click('#f-submit');
    await page.locator('#form-status').waitFor({ state: 'visible' });
    assert(/not sent yet/i.test(await page.locator('#form-status').innerText()), 'says it was not sent and why');
    eq(formRequests.length, 0, 'nothing sent'); eq(await page.inputValue('#f-name'), 'Jordan Rivers', 'details kept');
    await page.click('#f-submit');
    await page.locator('#form-done').waitFor({ state: 'visible' });
    eq(formRequests.length, 1, 'sent on the second press'); eq(formRequests[0].body._honey, '', 'field cleared');
    await ctx.close();
  });

  await test('seo copy: describes the work and never promises rankings or results (CLAUDE.md)', async () => {
    for (const p of require(path.join(ROOT, 'scripts/stamp-assets.cjs')).pages().concat('llms.txt')) {
      const text = fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const m = /your business appears|puts your business (on|in front)|instead of a competitor|(?<!never |can’t |honestly )(promise|guarantee)d? (you )?(a |the )?(ranking|position|top|first)|rank (#|number )?(1|one|first)\b|get(s)? you found/i.exec(text);
      assert(!m, `${p} promises a result: "${m && text.slice(Math.max(0, m.index - 40), m.index + 60)}"`);
    }
  });

  await test('worker.js: only the version it really serves gets the year-long cache', async () => {
    const { pathToFileURL } = require('url');
    const stamp = require(path.join(ROOT, 'scripts/stamp-assets.cjs'));
    const h = stamp.hashes();
    eq(fs.readFileSync(path.join(ROOT, 'asset-versions.js'), 'utf8'), stamp.versionsModule(h), 'asset-versions.js is current (run node scripts/stamp-assets.cjs)');
    assert(/^asset-versions\.js$/m.test(fs.readFileSync(path.join(ROOT, '.assetsignore'), 'utf8')), 'and is not published');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const LONG = 'public, max-age=31536000, immutable';
    const env = { ASSETS: { fetch: async () => new Response('file', { headers: { 'cache-control': LONG } }) } };
    const cache = async (u) => (await worker.fetch(new Request('https://mnmwebsitesforyou.com' + u), env)).headers.get('cache-control');
    for (const a of stamp.ASSETS) {
      eq(await cache(`/${a}?v=${h[a]}`), LONG, a + ' current version');
      for (const q of ['', '?v=0000000000']) eq(await cache(`/${a}${q}`), 'public, max-age=0, must-revalidate', `${a}${q} must be rechecked`);
    }
    eq(await cache('/assets/fonts/bricolage-grotesque-latin-var.woff2'), LONG, 'other files are untouched');
  });

  await test('resilience: if main.js never loads, everything is visible and the menu and form still work', async () => {
    for (const [route, width] of [['/', 390], ['/', 1280], ['/work/avo-advertising/', 390]]) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await ctx.newPage();
      await page.route('**/main.js*', (r) => r.abort());
      await page.goto(base + route, { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.classList.contains('no-js'));
      const o = await page.evaluate(() => ({ hidden: [...document.querySelectorAll('main *')].filter((e) => +getComputedStyle(e).opacity < 0.1 && e.textContent.trim() && !e.closest('[hidden], [aria-hidden="true"]')).length, menu: [...document.querySelectorAll('#nav-list a')].every((a) => a.offsetParent), over: document.documentElement.scrollWidth - innerWidth }));
      eq(o.hidden, 0, `${route} ${width}px: invisible text`); assert(o.menu, `${route} ${width}px: menu links reachable`); eq(o.over, 0, `${route} ${width}px: overflow`);
      if (route === '/') assert(await page.locator('#project-form').evaluate((f) => f.action.startsWith('https://formsubmit.co/') && f.method === 'post'), 'the form posts the plain way');
      await ctx.close();
    }
    const { ctx, page } = await openPage(browser, base);
    eq(await page.evaluate(() => document.documentElement.className), 'js ready', 'normally the script takes over');
    await ctx.close();
  });

  await test('resilience: if config.js never loads, the form still sends to the real inbox and the email shows', async () => {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const sent = [];
    await page.route('**/config.js*', (r) => r.abort());
    await page.route('https://formsubmit.co/**', (r) => { sent.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }); });
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    assert(!(await page.locator('#form-offline').isVisible()), 'no "not connected" note');
    assert(await page.locator('#direct a[href^="mailto:mnmwebsitesforyou@gmail.com"]').isVisible(), 'email link shown');
    await fillValid(page); await page.click('#f-submit'); await page.locator('#form-done').waitFor({ state: 'visible' });
    eq(sent.join(), 'https://formsubmit.co/ajax/' + encodeURIComponent('mnmwebsitesforyou@gmail.com'), 'sent to the real inbox');
    await ctx.close();
  });

  await test('form failure: one tap emails everything already typed', async () => {
    const { ctx, page } = await openPage(browser, base, { mock: (r) => r.fulfill({ status: 500, body: 'no' }) });
    await fillValid(page); await page.fill('#f-message', 'Line one\nR&D? 100% yes ' + 'x'.repeat(2000)); await page.click('#f-submit');
    const link = page.locator('#form-status a', { hasText: 'email us these details' });
    await link.waitFor({ state: 'visible' });
    const u = new URL(await link.getAttribute('href'));
    eq(u.pathname, 'mnmwebsitesforyou@gmail.com', 'to the business inbox'); eq(u.searchParams.get('subject'), 'New project request: Rivers Plumbing', 'subject');
    const body = u.searchParams.get('body');
    for (const t of ['Name: Jordan Rivers', 'Email: jordan@example.com', 'Phone: 555-0123', 'Needs: A new website, Booking or quote form', 'Timeline: Within a month', 'Line one\nR&D? 100% yes']) assert(body.includes(t), 'email has: ' + t);
    assert(body.length < 1700, 'long messages are shortened so mail apps accept the link');
    await ctx.close();
  });

  await test('print: the moment printing starts, no text is blurred, faded or missing', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1024, height: 768 } } });
    await page.emulateMedia({ media: 'print' });
    const o = await page.evaluate(() => { // the state at the instant the print dialog takes its picture
      window.dispatchEvent(new Event('beforeprint'));
      const bad = [...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return e.offsetParent && e.textContent.trim() && !e.closest('[aria-hidden="true"]') && (+s.opacity < 1 || s.filter !== 'none'); }).map((e) => e.className || e.tagName);
      return { bad, running: document.getAnimations().length, open: document.querySelectorAll('.qa[open]').length, all: document.querySelectorAll('.qa').length };
    });
    eq(o.bad.length, 0, 'blurred or faded: ' + o.bad.slice(0, 5)); eq(o.running, 0, 'no animation running'); eq(o.open, o.all, 'every answer open');
    await ctx.close();
  });

  await test('seo page: says what is included, the real price, one payment link, and no promises', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { route: '/seo/' });
    eq(await page.locator('#seo-pay-link').getAttribute('href'), SEO_LINK, 'SEO payment link');
    const text = await page.locator('main').innerText();
    eq(JSON.stringify([...new Set(text.match(/\$[\d,.]*\d/g))]), JSON.stringify(['$249.99']), 'only the SEO price');
    for (const t of [/Search Console/, /Google Business Profile/, /report/i, /nobody can honestly promise/, /on top of your website plan/]) assert(t.test(text), 'says ' + t);
    const ld = (await page.$$eval('script[type="application/ld+json"]', (ss) => ss.map((x) => JSON.parse(x.textContent)))).find((x) => x['@type'] === 'Service');
    eq(ld.offers.price, '249.99', 'structured price');
    eq(await page.locator('#nav-list a[aria-current="page"]').innerText().then((x) => x.replace(/\s+/g, ' ')), 'SEO services', 'marked in the menu');
    await page.locator('.cs-cta .btn--red').click();
    await page.waitForLoadState('networkidle');
    assert(await page.locator('input[name="needs"][data-key="seo"]').isChecked(), 'Ask about SEO opens the form with SEO ticked');
    await page.locator('#seo .seo__more a').click(); await page.waitForLoadState('networkidle');
    assert(page.url().endsWith('/seo/'), 'and the home page links here');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('worker.js: capitals, guessed names and index.html reach the one real address', async () => {
    const { pathToFileURL } = require('url');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const real = new Set(['/', '/terms/', '/seo/', '/work/avo-advertising/']);
    const env = { ASSETS: { fetch: async (q) => { const p = new URL(q.url).pathname; if (real.has(p)) return new Response('page'); if (real.has(p + '/')) return new Response(null, { status: 307, headers: { location: p + '/' } }); if (/index\.html$/.test(p) && real.has(p.replace(/index\.html$/, ''))) return new Response(null, { status: 307, headers: { location: p.replace(/index\.html$/, '') } }); return new Response('lost', { status: 404 }); } } };
    const S = 'https://mnmwebsitesforyou.com';
    for (const [from, to] of Object.entries({ '/Terms/': '/terms/', '/TERMS?x=Y': '/terms?x=Y', '/Work/AVO-Advertising/': '/work/avo-advertising/', '/index.html': '/', '/terms/index.html': '/terms/', '/seo-services': '/seo/', '/Contact-Us': '/#start', '/portfolio/': '/#work', '/about': '/#why', '/home': '/' })) {
      const q = await worker.fetch(new Request(S + from), env);
      eq(q.status, 301, from + ' permanent'); eq(q.headers.get('location'), S + to, from + ' target');
    }
    for (const p of ['/seo/', '/terms/']) eq((await worker.fetch(new Request(S + p), env)).status, 200, p + ' served');
    for (const p of ['/nope', '/Nope']) eq((await worker.fetch(new Request(S + p), env)).status, 404, p + ' is still not found');
  });

  await test('publishing: only website files would be public', async () => {
    const rules = fs.readFileSync(path.join(ROOT, '.assetsignore'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const ignored = (f) => f.split('/').some((part) => rules.some((g) => (g.startsWith('*') ? part.endsWith(g.slice(1)) : part === g)));
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && !ignored(f));
    const web = /\.(html|css|js|webp|jpe?g|png|svg|gif|avif|ico|woff2?|webm|mp4|webmanifest|xml|pdf)$/; const text = /(^|\/)(robots|llms|OFL|three-LICENSE|[0-9a-f]{32})\.txt$|^\.well-known\/security\.txt$|^_headers$/;
    const odd = files.filter((f) => !web.test(f) && !text.test(f));
    eq(odd.length, 0, 'not website files, add them to .assetsignore: ' + odd.join(', '));
    assert(files.includes('index.html') && files.includes('seo/index.html') && !files.includes('worker.js'), 'the rules are read correctly');
  });

  await test('client previews: every page works under our own security headers', async () => {
    const pages = execFileSync('git', ['ls-files', 'clients/*.html'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && !/(^|\/)(tests|scripts|notes)\//.test(f) && !/404\.html$/.test(f));
    assert(pages.length > 10, 'previews found: ' + pages.length);
    const bad = []; const queue = pages.slice();
    await Promise.all([1, 2, 3].map(async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      for (let f = queue.shift(); f; f = queue.shift()) {
        const page = await ctx.newPage();
        page.on('console', (m) => { if (m.type() === 'error') bad.push(f + ': ' + m.text().slice(0, 140)); });
        page.on('pageerror', (e) => bad.push(f + ': ' + e.message));
        const res = await page.goto(cspBase + '/' + f.replace(/index\.html$/, ''), { waitUntil: 'load' });
        if (res.status() !== 200) bad.push(f + ': status ' + res.status());
        await page.waitForTimeout(150); await page.close();
      }
      await ctx.close();
    }));
    eq(bad.length, 0, bad.slice(0, 5).join(' | '));
  });

  await test('hero: the pencil marks have their own layer, so Safari does not redraw the photo under them', async () => {
    const { ctx, page } = await openPage(browser, base);
    eq(await page.locator('.proof__marks').evaluate((e) => getComputedStyle(e).willChange), 'transform', 'own layer');
    await ctx.close();
  });

  await test('form: clicking a choice right after typing always registers, even when a message appears or goes', async () => {
    for (const [email, after] of [['j@example.com', 'the error goes'], ['j@gmial.com', 'a suggestion appears'], ['bad', 'a new error shows']]) {
      const { ctx, page } = await openPage(browser, base, { route: '/#start', opts: { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' } });
      await page.click('#f-submit');
      await page.fill('#f-name', 'J R'); await page.fill('#f-business', 'RP');
      await page.focus('#f-email'); await page.keyboard.type(email);
      const chip = page.locator('.chip', { hasText: 'A new website' });
      await chip.scrollIntoViewIfNeeded();
      const q = await chip.boundingBox();
      await page.mouse.move(q.x + q.width / 2, q.y + 6);
      await page.mouse.down(); await page.waitForTimeout(350); // a slow click
      eq((await chip.boundingBox()).y, q.y, `${email}: nothing moves while the button is down`);
      await page.mouse.up();
      await page.waitForTimeout(100);
      assert(await chip.locator('input').isChecked(), `${email}: the choice is ticked (${after})`);
      eq(await page.locator('#f-email-err').isVisible(), email === 'bad', `${email}: the message still updates afterwards`);
      eq(await page.locator('#f-email-hint').isVisible(), email === 'j@gmial.com', `${email}: suggestion`);
      await ctx.close();
    }
  });

  await test('hero: the main paragraph is never hidden while the page opens', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
    await page.route('**/*.woff2', () => {}); // the web font never arrives
    await page.goto(base + '/', { waitUntil: 'commit' });
    await page.locator('.hero__lede').waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.styleSheets.length > 0);
    for (let i = 0; i < 5; i++) { const s = await page.locator('.hero__lede').evaluate((e) => [getComputedStyle(e).opacity, getComputedStyle(e).filter].join()); eq(s, '1,none', 'visible and sharp from the first frame'); await page.waitForTimeout(60); }
    await ctx.close();
  });

  await test('form: a request is delivered even if the visitor leaves, and another one can be sent afterwards', async () => {
    const { ctx, page, problems, formRequests } = await openPage(browser, base, { mock: (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }) });
    await page.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => { window.__keep = o && o.keepalive; return f(u, o); }; });
    await fillValid(page); await page.click('#f-submit'); await page.locator('#form-done').waitFor({ state: 'visible' });
    eq(await page.evaluate(() => window.__keep), true, 'sent with keepalive');
    await page.locator('#form-again').click();
    assert(await page.locator('#project-form').isVisible() && !(await page.locator('#form-done').isVisible()), 'the form is back');
    eq(await page.inputValue('#f-email'), 'jordan@example.com', 'contact details kept'); eq(await page.inputValue('#f-message'), '', 'message empty');
    eq(await page.locator('#project-form input:checked').count(), 0, 'choices cleared'); eq(await page.evaluate(() => document.activeElement.name), 'needs', 'focus on the first question to answer');
    await page.locator('input[data-key="seo"]').check(); await page.click('#f-submit'); await page.locator('#form-done').waitFor({ state: 'visible' });
    eq(formRequests.length, 2, 'two requests'); eq(formRequests[1].body.needs, 'SEO optimization', 'the second has its own needs');
    assert(!/Booking or quote/.test(await page.locator('#done-summary').innerText()), 'and its own summary');
    await axe(page, 'confirmation with send another'); eq(problems.length, 0, problems.join('; ')); await ctx.close();
  });

  await test('form: autofill clears errors, and screen readers hear everything that needs fixing', async () => {
    const { ctx, page } = await openPage(browser, base, { route: '/#start' });
    await page.click('#f-submit');
    eq(await page.locator('#form-summary').innerText(), 'Not sent yet. 4 fields need fixing: Your name, Business name, Email, What do you need?', 'announced');
    eq(await page.locator('#form-summary').getAttribute('role'), 'alert', 'as an alert');
    await page.evaluate(() => { for (const [id, v] of [['f-name', 'Dana'], ['f-business', 'DR'], ['f-email', 'dana@example.com']]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }); // how autofill does it
    for (const id of ['#f-name-err', '#f-business-err', '#f-email-err']) assert(!(await page.locator(id).isVisible()), id + ' gone');
    await page.click('#f-submit');
    eq(await page.locator('#form-summary').innerText(), 'Not sent yet. 1 field needs fixing: What do you need?', 'counts again');
    await ctx.close();
  });

  await test('links to the SEO page where people ask about it; full footer label on tablets', async () => {
    const { ctx, page } = await openPage(browser, base, { route: '/#faq-seo', opts: { viewport: { width: 820, height: 1180 } } });
    eq((await page.locator('.footer a.nav__seo').innerText()).replace(/\s+/g, ' ').trim(), 'SEO services', 'footer on a tablet');
    eq((await page.locator('#nav-list a.nav__seo').innerText()).trim(), 'SEO', 'the header stays short there');
    await page.locator('#faq-seo .qa__body a').click(); await page.waitForLoadState('networkidle'); assert(page.url().endsWith('/seo/'), 'from the FAQ');
    for (const p of ['/thanks/', '/missing-page/']) { await page.goto(base + p, { waitUntil: 'networkidle' }); eq(await page.locator('a[href="/seo/"]').count(), 1, p + ' links to it'); }
    const { width, height } = await page.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); return { width: i.naturalWidth, height: i.naturalHeight }; }, base + '/assets/img/og-seo.jpg');
    eq(width + 'x' + height, '1200x630', 'its own share image'); await ctx.close();
  });

  await test('header: menu links stay readable (4.5:1) over every part of the page, light and dark', async () => {
    const lum = (c) => { const f = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    for (const colorScheme of ['light', 'dark']) {
      const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1280, height: 800 }, colorScheme, reducedMotion: 'reduce' } });
      const c = await page.evaluate(() => { // the see-through header over the dark band and over the text colour, the two extremes on the page
        const px = (color) => { const k = document.createElement('canvas'); k.width = 1; k.height = 1; const g = k.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 1, 1); const d = [...g.getImageData(0, 0, 1, 1).data]; return [...d.slice(0, 3), d[3] / 255]; };
        const link = document.querySelector('#nav-list a:not(.nav__seo)'); link.setAttribute('aria-current', 'true');
        return { bar: px(getComputedStyle(document.querySelector('.masthead')).backgroundColor), ink: px(getComputedStyle(link).color), band: px(getComputedStyle(document.querySelector('.work')).backgroundColor), text: px(getComputedStyle(document.body).color) };
      });
      for (const under of [c.band, c.text]) {
        const bg = [0, 1, 2].map((i) => c.bar[i] * c.bar[3] + under[i] * (1 - c.bar[3]));
        const [a, z] = [lum(c.ink.slice(0, 3)), lum(bg)].sort((p, q) => q - p);
        assert((a + 0.05) / (z + 0.05) >= 4.5, `${colorScheme}: ${((a + 0.05) / (z + 0.05)).toFixed(2)}:1 over ${under.slice(0, 3)}`);
      }
      await ctx.close();
    }
  });

  await test('older browsers: without color-mix() the header and phone bar are solid, not missing', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const page = await ctx.newPage();
    await page.route('**/site.css*', (r) => r.fulfill({ contentType: 'text/css', body: fs.readFileSync(path.join(ROOT, 'assets/css/site.css'), 'utf8').replace(/color-mix\(/g, 'not-known-here(') })); // an unknown function behaves like a missing one
    await page.goto(base + '/', { waitUntil: 'load' });
    const bg = await page.evaluate(() => ['.masthead', '.dock'].map((q) => getComputedStyle(document.querySelector(q)).backgroundColor));
    eq(JSON.stringify(bg), JSON.stringify(['rgb(243, 239, 231)', 'rgb(243, 239, 231)']), 'solid paper colour'); await ctx.close();
    const now = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, isMobile: true } });
    assert(/0\.\d+\)$/.test(await now.page.locator('.masthead').evaluate((e) => getComputedStyle(e).backgroundColor)), 'still see-through in current browsers'); await now.ctx.close();
  });

  await test('motion: nothing moves by itself for more than five seconds (WCAG 2.2.2)', async () => {
    for (const route of PAGES) {
      const { ctx, page } = await openPage(browser, base, { route, opts: { viewport: { width: 1280, height: 800 } } });
      const long = await page.evaluate(() => document.getAnimations().map((a) => ({ n: a.animationName || 'transition', t: a.effect.getTiming() })).filter((x) => x.n !== 'shimmer') /* a loading indicator: allowed, and gone once the picture arrives */.filter((x) => x.t.iterations === Infinity || x.t.duration * x.t.iterations > 5000).map((x) => x.n));
      eq(long.length, 0, `${route}: ${long.join(', ')}`); await ctx.close();
    }
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1280, height: 800 } } });
    await page.locator('.proof__stage').hover(); await page.waitForTimeout(100);
    eq(await page.locator('.proof__stage').evaluate((e) => getComputedStyle(e).animationName), 'float-on', 'the phone still floats while the mouse is on it'); await ctx.close();
  });

  await test('phone menu: tabbing past the last link closes it, so nothing is focused behind it', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' } });
    await page.locator('.nav__toggle').focus(); await page.keyboard.press('Enter');
    const n = await page.locator('#nav-list a').count();
    for (let i = 0; i < n; i++) { await page.keyboard.press('Tab'); assert(await page.locator('#nav-list').isVisible(), 'stays open while moving through it'); }
    await page.keyboard.press('Tab');
    assert(!(await page.locator('#nav-list').isVisible()), 'closed after the last link'); eq(await page.locator('.nav__toggle').getAttribute('aria-expanded'), 'false', 'state announced');
    await ctx.close();
  });

  await test('location: every page says where we are based, the same as the Terms; the SEO page is linked from each case study', async () => {
    const terms = fs.readFileSync(path.join(ROOT, 'terms/index.html'), 'utf8'); assert(/sole proprietorship based in Georgia, USA/.test(terms), 'the source of the fact');
    for (const route of PAGES) assert(fs.readFileSync(path.join(ROOT, route.slice(1), 'index.html'), 'utf8').includes('Based in Georgia, USA.</p>'), route + ' footer');
    for (const d of fs.readdirSync(path.join(ROOT, 'work'))) { const h = fs.readFileSync(path.join(ROOT, 'work', d, 'index.html'), 'utf8'); assert(h.includes('href="../../seo/"'), d + ' links the SEO page'); assert(/Lighthouse runs \([A-Z][a-z]+ 20\d\d\)/.test(h), d + ' dates its scores'); }
  });

  await test('form: mobile keyboards get the right Enter key, capitals and spellcheck', async () => {
    const { ctx, page } = await openPage(browser, base);
    const a = (sel, k) => page.locator(sel).getAttribute(k);
    for (const id of ['#f-name', '#f-business', '#f-email', '#f-phone', '#f-website']) eq(await a(id, 'enterkeyhint'), 'next', `${id} enterkeyhint`);
    eq(await a('#f-name', 'autocapitalize'), 'words', 'name capitals'); eq(await a('#f-business', 'autocapitalize'), 'words', 'business capitals');
    eq(await a('#f-website', 'autocapitalize'), 'off', 'website no capitals'); // type=email never capitalises, so it needs no attribute
    for (const id of ['#f-email', '#f-website']) { eq(await a(id, 'spellcheck'), 'false', `${id} no spellcheck`); }
    await ctx.close();
  });

  await test('worker.js: www redirects to the bare domain with path and query kept; everything else is served as is', async () => {
    const { pathToFileURL } = require('url');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const served = [];
    const env = { ASSETS: { fetch: async (req) => { served.push(req.url); return new Response('ok'); } } };
    const r = await worker.fetch(new Request('https://www.mnmwebsitesforyou.com/terms/?utm_source=x'), env);
    eq(r.status, 301, 'permanent redirect'); eq(r.headers.get('location'), 'https://mnmwebsitesforyou.com/terms/?utm_source=x', 'target');
    const other = await worker.fetch(new Request('http://www.example-studio.com/'), env);
    eq(other.headers.get('location'), 'https://example-studio.com/', 'works for any domain and forces https');
    const ok = await worker.fetch(new Request('https://mnmwebsitesforyou.com/privacy/'), env);
    eq(await ok.text(), 'ok', 'bare domain served'); eq(served.length, 1, 'assets called once');
  });

  await test('worker.js: /work/ goes to Featured work, and slashless page URLs redirect permanently', async () => {
    const { pathToFileURL } = require('url');
    const worker = (await import(pathToFileURL(path.join(ROOT, 'worker.js')).href)).default;
    const asset = (status, location) => ({ ASSETS: { fetch: async () => new Response(null, { status, headers: location ? { location } : {} }) } });
    for (const p of ['/work', '/work/']) {
      const r = await worker.fetch(new Request('https://mnmwebsitesforyou.com' + p), asset(404));
      eq(r.status, 301, p + ' permanent'); eq(r.headers.get('location'), 'https://mnmwebsitesforyou.com/#work', p + ' target');
    }
    const slash = await worker.fetch(new Request('https://mnmwebsitesforyou.com/privacy?x=1'), asset(307, '/privacy/?x=1'));
    eq(slash.status, 301, 'adding the slash is permanent'); eq(slash.headers.get('location'), 'https://mnmwebsitesforyou.com/privacy/?x=1', 'slash target keeps the query');
    const other = await worker.fetch(new Request('https://mnmwebsitesforyou.com/a'), asset(307, 'https://elsewhere.example/b/'));
    eq(other.status, 307, 'any other temporary redirect is left alone');
    const page = await worker.fetch(new Request('https://mnmwebsitesforyou.com/work/avo-advertising/'), asset(200));
    eq(page.status, 200, 'case study pages are served as they are');
  });

  await test('portfolio: every case study is on the home page, sitemap, llms.txt and test routes, and links to the others', async () => {
    const slugs = fs.readdirSync(path.join(ROOT, 'work')).filter((d) => fs.existsSync(path.join(ROOT, 'work', d, 'index.html'))).sort();
    assert(slugs.length >= 2, 'case studies found: ' + slugs);
    const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const llms = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
    const { ctx, page, problems } = await openPage(browser, base);
    const cards = await page.$$eval('.project .btn', (as) => as.map((a) => a.getAttribute('href')));
    for (const slug of slugs) {
      const url = 'https://mnmwebsitesforyou.com/work/' + slug + '/';
      assert(PAGES.includes('/work/' + slug + '/'), slug + ' is in PAGES');
      assert(sm.includes('<loc>' + url + '</loc>'), slug + ' is in the sitemap');
      assert(llms.includes('(' + url + ')'), slug + ' is in llms.txt');
      assert(cards.includes('work/' + slug + '/'), slug + ' has a home page card');
      const html = fs.readFileSync(path.join(ROOT, 'work', slug, 'index.html'), 'utf8');
      const og = html.match(/<meta property="og:image" content="https:\/\/mnmwebsitesforyou\.com\/([^"]+)">/)[1];
      assert(fs.existsSync(path.join(ROOT, og)), slug + ' social card image exists: ' + og);
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((x) => x['@type'] === 'WebPage');
      const added = execFileSync('git', ['log', '--diff-filter=A', '--format=%cs', '--', 'work/' + slug + '/index.html'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').pop();
      if (added) eq(ld.datePublished, added, slug + ' datePublished is when the page was added');
      eq(ld.dateModified, sm.match(new RegExp('<loc>' + url.replace(/[.]/g, '\\.') + '</loc>\\s*<lastmod>([^<]+)'))[1], slug + ' dateModified matches the sitemap');
      await page.goto(base + '/work/' + slug + '/', { waitUntil: 'networkidle' });
      eq(await page.locator('meta[property="article:published_time"]').getAttribute('content'), ld.datePublished, slug + ' article:published_time');
      eq(await page.locator('meta[property="article:modified_time"]').getAttribute('content'), ld.dateModified, slug + ' article:modified_time');
      eq(await page.locator('#nav-list a[aria-current="true"]').innerText(), 'Work', slug + ' nav marks Work');
      const more = await page.$$eval('.cs-more__link', (as) => as.map((a) => a.getAttribute('href')));
      eq(JSON.stringify(more.sort()), JSON.stringify(slugs.filter((s) => s !== slug).map((s) => '../' + s + '/')), slug + ' More work links to every other case study');
      eq(await page.locator('.shot-zoom').count(), await page.locator('.cs-figure img').count(), slug + ' every screenshot opens full size');
    }
    await page.locator('.cs-more__link img').first().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll('.cs-more__link img')].every((i) => i.complete)); // leaving mid-load would cut the request off
    await page.locator('.cs-more__link').first().click();
    await page.waitForLoadState('networkidle');
    assert(/\/work\/[a-z-]+\/$/.test(page.url()), 'More work link opens a case study');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('faq: "Can I see websites you\'ve built?" names the real portfolio and links each case study', async () => {
    const { ctx, page } = await openPage(browser, base, { route: '/#faq-work' });
    eq(await page.locator('#faq-work').evaluate((d) => d.open), true, 'deep link opens it');
    const links = await page.$$eval('#faq-work .qa__body a', (as) => as.map((a) => a.getAttribute('href')));
    eq(JSON.stringify(links), JSON.stringify(['#work', 'work/legendary-detailing/', 'work/avo-advertising/']), 'links');
    const names = (await page.locator('.project__name').allInnerTexts()).map((t) => t.trim());
    const text = await page.locator('#faq-work .qa__body').innerText();
    for (const n of names) assert(text.includes(n), 'answer names ' + n);
    await ctx.close();
  });

  await test('discovery: llms.txt links every FAQ answer, the sitemap lists real case study images, JSON-LD has a contact point', async () => {
    const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const ids = [...idx.matchAll(/<details class="qa" id="(faq-[a-z-]+)">/g)].map((m) => m[1]);
    const llms = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
    for (const id of ids) assert(llms.includes(`${SITE}#${id})`), `llms.txt links #${id}`);
    const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const imgs = [...sm.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => m[1]);
    assert(imgs.length >= 5, 'case study images listed');
    for (const u of imgs) assert(fs.existsSync(path.join(ROOT, new URL(u).pathname)), `${u} exists`);
    const ld = JSON.parse(idx.match(/<script type="application\/ld\+json" id="org-jsonld">([\s\S]*?)<\/script>/)[1]);
    eq(ld.contactPoint.email, 'mnmwebsitesforyou@gmail.com', 'contact point email'); eq(ld.contactPoint.contactType, 'sales', 'contact type');
  });

  await test('policy pages: every section ends with a working Back to contents link', async () => {
    for (const route of ['/terms/', '/privacy/', '/refunds/']) {
      const { ctx, page } = await openPage(browser, base, { route, opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
      eq(await page.locator('.legal__section .legal__back a[href="#contents"]').count(), await page.locator('.legal__section').count(), `${route} one per section`);
      const last = page.locator('.legal__back a').last();
      await last.scrollIntoViewIfNeeded();
      await last.click();
      await page.waitForFunction(() => { const t = document.getElementById('contents').getBoundingClientRect().top; return t >= 0 && t < innerHeight * 0.5; }, null, { timeout: 5000 });
      await ctx.close();
    }
    assert(/^\s*Cross-Origin-Resource-Policy: same-origin$/m.test(HEADERS), 'Cross-Origin-Resource-Policy set');
  });

  await test('faq: "Can I see my site before it goes live?" answers from the process, with a link to it', async () => {
    const { ctx, page } = await openPage(browser, base, { route: '/#faq-preview' });
    eq(await page.locator('#faq-preview').evaluate((d) => d.open), true, 'deep link opens it');
    const text = await page.locator('#faq-preview .qa__body').innerText();
    assert(/review the design/.test(text) && /preview link/.test(text), 'says what the process says');
    eq(await page.locator('#faq-preview .qa__body a').getAttribute('href'), '#process', 'links to the process');
    await ctx.close();
  });

  await test('form: limits on every field, and a counter that appears near the message limit', async () => {
    const { ctx, page, problems } = await openPage(browser, base);
    const max = { '#f-name': '100', '#f-business': '120', '#f-email': '254', '#f-phone': '30', '#f-website': '200', '#f-message': '4000' };
    for (const [sel, n] of Object.entries(max)) eq(await page.locator(sel).getAttribute('maxlength'), n, `${sel} maxlength`);
    assert(!(await page.locator('#f-message-count').isVisible()), 'counter hidden for short messages');
    await page.fill('#f-message', 'x'.repeat(3500));
    assert(await page.locator('#f-message-count').isVisible(), 'counter shows near the limit');
    eq(await page.locator('#f-message-count').innerText(), '500 characters left', 'remaining');
    await page.fill('#f-message', 'y'.repeat(4100));
    eq((await page.inputValue('#f-message')).length, 4000, 'capped at 4000');
    eq(await page.locator('#f-message-count').innerText(), '0 characters left', 'at the limit');
    await axe(page, 'message counter');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('form success: the confirmation lists what was sent', async () => {
    const mock = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' });
    const { ctx, page } = await openPage(browser, base, { mock });
    await fillValid(page);
    await page.click('#f-submit');
    await page.locator('#form-done').waitFor({ state: 'visible' });
    assert(await page.locator('#done-summary').isVisible(), 'summary shown');
    const rows = await page.$$eval('#done-summary div', (d) => d.map((x) => [x.querySelector('dt').textContent, x.querySelector('dd').textContent]));
    const got = Object.fromEntries(rows);
    eq(got.Name, 'Jordan Rivers', 'name'); eq(got.Business, 'Rivers Plumbing', 'business'); eq(got.Email, 'jordan@example.com', 'email');
    eq(got['What you need'], 'A new website, Booking or quote form', 'needs'); eq(got.Timeline, 'Within a month', 'timeline');
    await axe(page, 'sent summary');
    await ctx.close();
  });

  await test('social cards: locale, image type and image alt text on every page', async () => {
    for (const route of PAGES) {
      const html = fs.readFileSync(path.join(ROOT, route === '/' ? 'index.html' : route.slice(1) + 'index.html'), 'utf8');
      const meta = (k) => (html.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)">`)) || [])[1];
      eq(meta('og:locale'), 'en_US', `${route} og:locale`);
      const img = meta('og:image');
      eq(meta('og:image:type'), img.endsWith('.jpg') ? 'image/jpeg' : 'image/png', `${route} og:image:type`);
      eq(meta('twitter:image:alt'), meta('og:image:alt'), `${route} twitter:image:alt`);
      assert(fs.existsSync(path.join(ROOT, new URL(img).pathname)), `${route} og image file exists`);
    }
  });

  await test('web app manifest: linked from every page, valid, with real icons (including maskable)', async () => {
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.webmanifest'), 'utf8'));
    eq(m.start_url, '/', 'start_url'); eq(m.name, 'M&M Websites', 'name'); assert(/^#[0-9a-f]{6}$/i.test(m.theme_color), 'theme colour');
    assert(m.icons.some((i) => i.purpose === 'maskable'), 'maskable icon');
    for (const i of m.icons) {
      const file = path.join(ROOT, i.src);
      assert(fs.existsSync(file), `${i.src} exists`);
      const png = fs.readFileSync(file);
      eq(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.sizes, `${i.src} is really ${i.sizes}`);
    }
    for (const route of [...PAGES, '/thanks/']) {
      const ctx = await browser.newContext(); const page = await ctx.newPage(); const errs = [];
      page.on('console', (x) => { if (x.type() === 'error') errs.push(x.text()); });
      await page.goto(cspBase + route, { waitUntil: 'networkidle' });
      const href = await page.locator('link[rel="manifest"]').evaluate((l) => l.href);
      const ok = await page.evaluate(async (u) => (await fetch(u)).ok, href);
      assert(ok, `${route} manifest loads under the CSP`);
      eq(errs.length, 0, `${route} errors: ${errs.join('; ')}`);
      await ctx.close();
    }
  });

  await test('csp: frames and workers are switched off, media only from this site, the manifest allowed', async () => {
    for (const d of ["frame-src 'none'", "worker-src 'none'", "media-src 'self'", "object-src 'none'", "manifest-src 'self'", "frame-ancestors 'none'"]) assert(CSP.includes(d), `CSP has ${d}`);
    // the same CSP covers the client previews under /clients/, and some of them play their own video
    const videos = execFileSync('git', ['ls-files', 'clients/*.webm', 'clients/*.mp4'], { cwd: ROOT, encoding: 'utf8' }).trim();
    if (videos) assert(!/media-src 'none'/.test(CSP), 'media-src must allow same-origin video while client previews use it');
  });

  await test('page weight budget: every page stays light (total, requests, scripts, CSS, images)', async () => {
    for (const opts of [{ viewport: { width: 390, height: 844 }, isMobile: true }, { viewport: { width: 1440, height: 900 } }]) await Promise.all(PAGES.map(async (route) => {
      const { ctx, page } = await openPage(browser, base, { route, opts });
      await scrollThrough(page);
      await page.waitForTimeout(400);
      const w = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const res = performance.getEntriesByType('resource');
        const kb = (n) => n / 1024;
        const sum = (f) => kb(res.filter(f).reduce((t, r) => t + r.decodedBodySize, 0));
        return {
          total: kb(nav.decodedBodySize + res.reduce((t, r) => t + r.decodedBodySize, 0)), requests: res.length + 1, html: kb(nav.decodedBodySize),
          js: sum((r) => /\.js(\?|$)/.test(r.name)), css: sum((r) => /\.css(\?|$)/.test(r.name)),
          maxImg: Math.max(0, ...res.filter((r) => /\.(webp|png|jpe?g|avif)(\?|$)/.test(r.name)).map((r) => kb(r.decodedBodySize))),
        };
      });
      const label = `${route} @${opts.viewport.width}px`;
      assert(w.total <= 500, `${label} total ${w.total.toFixed(0)} KB > 500 KB`);
      assert(w.requests <= 20, `${label} ${w.requests} requests > 20`);
      assert(w.html <= 70, `${label} HTML ${w.html.toFixed(0)} KB > 70 KB`);
      assert(w.js <= 40, `${label} JavaScript ${w.js.toFixed(0)} KB > 40 KB`);
      assert(w.css <= 75, `${label} CSS ${w.css.toFixed(0)} KB > 75 KB`);
      assert(w.maxImg <= 150, `${label} an image is ${w.maxImg.toFixed(0)} KB > 150 KB`);
      await ctx.close();
    }));
  });

  await test('case study: structured data dates are real and match the sitemap', async () => {
    const html = fs.readFileSync(path.join(ROOT, 'work/legendary-detailing/index.html'), 'utf8');
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((x) => x['@type'] === 'WebPage');
    assert(/^\d{4}-\d{2}-\d{2}$/.test(ld.datePublished) && /^\d{4}-\d{2}-\d{2}$/.test(ld.dateModified), 'ISO dates');
    const added = execFileSync('git', ['log', '--diff-filter=A', '--format=%cs', '--', 'work/legendary-detailing/index.html'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').pop();
    eq(ld.datePublished, added, 'datePublished is when the page was added');
    const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const lastmod = sm.match(/<loc>[^<]*\/work\/legendary-detailing\/<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/)[1];
    eq(ld.dateModified, lastmod, 'dateModified matches the sitemap');
  });

  await test('policy pages: on wide screens the contents sit beside the text and stay in view while scrolling', async () => {
    const { ctx, page } = await openPage(browser, base, { route: '/terms/', opts: { viewport: { width: 1440, height: 900 } } });
    eq(await page.locator('.toc').evaluate((t) => getComputedStyle(t).position), 'sticky', 'sticky on desktop');
    const toc = await page.locator('.toc').boundingBox(); const legal = await page.locator('.legal').boundingBox();
    assert(toc.x > legal.x + legal.width, 'contents to the right of the text');
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight * 0.6, behavior: 'instant' }));
    await page.waitForTimeout(200);
    const t = await page.locator('.toc').boundingBox();
    assert(t.y >= 0 && t.y < 900, 'contents still in view after scrolling');
    await axe(page, 'terms wide');
    await ctx.close();
    const phone = await openPage(browser, base, { route: '/terms/', opts: { viewport: { width: 390, height: 844 }, isMobile: true } });
    eq(await phone.page.locator('.toc').evaluate((t) => getComputedStyle(t).position), 'static', 'in the flow on phones');
    await phone.ctx.close();
  });

  await test('404: unknown address returns the branded page with a way home', async () => {
    const { ctx, page, response } = await openPage(browser, base, { route: '/no/such/page' });
    eq(response.status(), 404, 'status');
    eq(await page.title(), 'Page Not Found | M&M Websites', 'title');
    eq(await page.locator('h1').count(), 1, 'one h1');
    eq(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex', 'noindex');
    const broken = await page.evaluate(() => [...document.styleSheets].length);
    assert(broken >= 1, 'stylesheet loaded on a nested path');
    const popular = await page.$$eval('.lost__links a', (as) => as.map((a) => a.getAttribute('href')));
    for (const h of ['/#pricing', '/work/legendary-detailing/', '/work/avo-advertising/', '/seo/', '/#faq', PORTAL_LINK]) assert(popular.includes(h), `404 links to ${h}`);
    for (const h of popular.filter((x) => x.startsWith('/'))) eq((await page.request.get(base + h.split('#')[0])).status(), 200, `404 link ${h} loads`);
    await axe(page, '404');
    await page.click('text=Go to the home page');
    await page.waitForLoadState('networkidle');
    assert(/Hand-built websites/.test(await page.locator('h1').innerText()), 'home link works');
    await ctx.close();
  });

  await test('thank-you page: noindex, says what happens next, links home, readable on phones', async () => {
    for (const opts of [{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { viewport: { width: 1440, height: 900 } }]) {
      const { ctx, page, problems, response } = await openPage(browser, base, { opts, route: '/thanks/' });
      eq(response.status(), 200, 'status');
      eq(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex', 'noindex');
      eq(await page.locator('h1').count(), 1, 'one h1');
      assert(/mnmwebsitesforyou@gmail\.com/.test(await page.locator('main').innerText()), 'says where the reply comes from');
      eq(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no overflow');
      for (const h of await page.$$eval('main a', (as) => as.map((a) => a.getAttribute('href')))) eq((await page.request.get(base + h.split('#')[0])).status(), 200, `link ${h}`);
      await axe(page, 'thanks');
      eq(problems.length, 0, `errors: ${problems.join('; ')}`);
      await ctx.close();
    }
    const sm = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    assert(!sm.includes('/thanks/'), 'thank-you page stays out of the sitemap');
    const thanks = fs.readFileSync(path.join(ROOT, 'thanks/index.html'), 'utf8');
    for (const slug of fs.readdirSync(path.join(ROOT, 'work'))) assert(thanks.includes('href="/work/' + slug + '/"'), 'thank-you page links to ' + slug);
  });

  await test('form helpers: a typed draft survives a reload, can be cleared, and is gone after sending', async () => {
    const mock = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' });
    const { ctx, page, problems } = await openPage(browser, base, { mock });
    assert(!(await page.locator('#form-restored').isVisible()), 'no note on a fresh visit');
    await page.fill('#f-name', 'Jordan Rivers'); await page.fill('#f-business', 'Rivers Plumbing');
    await page.locator('input[name="needs"][value="A redesign of my current site"]').check();
    await page.locator('input[name="timeline"][value="Within a month"]').check();
    await page.fill('#f-message', 'Draft text');
    await page.reload({ waitUntil: 'networkidle' });
    eq(await page.inputValue('#f-name'), 'Jordan Rivers', 'name kept'); eq(await page.inputValue('#f-business'), 'Rivers Plumbing', 'business kept');
    eq(await page.inputValue('#f-message'), 'Draft text', 'message kept');
    assert(await page.locator('input[name="needs"][value="A redesign of my current site"]').isChecked(), 'needs kept');
    assert(await page.locator('input[name="timeline"][value="Within a month"]').isChecked(), 'timeline kept');
    assert(await page.locator('#form-restored').isVisible(), 'says the draft was kept');
    await page.locator('#start').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' })); // nothing half under the sticky header
    await axe(page, 'restored draft');
    await page.click('#form-clear');
    eq(await page.inputValue('#f-name'), '', 'cleared'); assert(!(await page.locator('#form-restored').isVisible()), 'note hidden after clearing');
    eq(await page.evaluate(() => sessionStorage.getItem('mm-project-draft')), null, 'storage cleared');
    await fillValid(page);
    await page.click('#f-submit');
    await page.locator('#form-done').waitFor({ state: 'visible' });
    eq(await page.evaluate(() => sessionStorage.getItem('mm-project-draft')), null, 'draft removed once sent');
    const next = await page.$$eval('.done__next a', (as) => as.map((a) => a.getAttribute('href')));
    assert(next.includes('#pricing') && next.includes('#work'), 'next steps after sending: ' + next);
    assert(/mnmwebsitesforyou@gmail\.com/.test(await page.locator('#form-done').innerText()), 'says where the reply comes from');
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('form helpers: email typo hint offers a one-tap fix and stays quiet for normal addresses', async () => {
    const { ctx, page, problems } = await openPage(browser, base);
    await page.fill('#f-email', 'jordan@gmial.com'); await page.locator('#f-email').blur();
    assert(await page.locator('#f-email-hint').isVisible(), 'hint shown');
    assert(/Did you mean jordan@gmail\.com\?/.test(await page.locator('#f-email-hint').innerText()), 'suggestion text');
    await axe(page, 'email hint');
    await page.click('#f-email-hint button');
    eq(await page.inputValue('#f-email'), 'jordan@gmail.com', 'fix applied');
    assert(!(await page.locator('#f-email-hint').isVisible()), 'hint gone after fixing');
    for (const ok of ['jordan@gmail.com', 'owner@riversplumbing.com', 'a@yahoo.com']) {
      await page.fill('#f-email', ok); await page.locator('#f-email').blur();
      assert(!(await page.locator('#f-email-hint').isVisible()), `no hint for ${ok}`);
    }
    eq(problems.length, 0, `errors: ${problems.join('; ')}`);
    await ctx.close();
  });

  await test('faq deep links open the right answer; other pages prefetch on hover', async () => {
    const { ctx, page, problems } = await openPage(browser, base, { route: '/#faq-own', opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    eq(await page.locator('.qa[open]').count(), 1, 'one answer open');
    eq(await page.locator('#faq-own').evaluate((d) => d.open), true, 'the linked answer is open');
    await page.waitForFunction(() => { const t = document.getElementById('faq-own').getBoundingClientRect().top; return t >= 0 && t < innerHeight * 0.6; }, null, { timeout: 5000 });
    await page.evaluate(() => { location.hash = 'faq-stop'; });
    await page.waitForFunction(() => document.getElementById('faq-stop').open);
    const ids = await page.$$eval('.qa', (q) => q.map((d) => d.id));
    eq(new Set(ids).size, ids.length, 'every question has its own id');
    assert(ids.length >= 13, 'all questions present');
    assert(ids.every((i) => /^faq-[a-z-]+$/.test(i)), 'ids are faq-*');
    await ctx.close();
    const d = await openPage(browser, base, { opts: { viewport: { width: 1440, height: 900 } } });
    await d.page.locator('a[href="work/legendary-detailing/"]').first().scrollIntoViewIfNeeded();
    await d.page.locator('a[href="work/legendary-detailing/"]').first().hover();
    await d.page.waitForFunction(() => !!document.querySelector('link[rel="prefetch"][href$="/work/legendary-detailing/"]'));
    eq(await d.page.locator('link[rel="prefetch"]').count(), 1, 'one prefetch, no duplicates');
    await d.page.locator('a[href="#pricing"]').first().hover();
    eq(await d.page.locator('link[rel="prefetch"]').count(), 1, 'in-page anchors are not prefetched');
    eq(d.problems.length + problems.length, 0, `errors: ${d.problems.concat(problems).join('; ')}`);
    await d.ctx.close();
  });

  await test('forced colors (Windows High Contrast): chosen chips and FAQ icons stay visible', async () => {
    const { ctx, page } = await openPage(browser, base, { opts: { viewport: { width: 1024, height: 768 }, forcedColors: 'active' } });
    const chip = page.locator('input[name="needs"][value="A new website"]');
    const before = await chip.evaluate((i) => getComputedStyle(i.nextElementSibling).backgroundColor);
    await chip.check({ force: true });
    await page.waitForTimeout(600); // let the colour transition finish
    const after = await chip.evaluate((i) => getComputedStyle(i.nextElementSibling).backgroundColor);
    assert(before !== after, `checked chip looks different in forced colors (${before} vs ${after})`);
    eq(await page.locator('.qa summary').first().evaluate((s) => getComputedStyle(s, '::after').content), '"+"', 'FAQ icon is a real glyph in forced colors');
    await ctx.close();
  });

  await test('security.txt: contact, a future expiry and the canonical address', async () => {
    const body = fs.readFileSync(path.join(ROOT, '.well-known/security.txt'), 'utf8');
    assert(/^Contact: mailto:mnmwebsitesforyou@gmail\.com$/m.test(body), 'contact');
    const exp = (body.match(/^Expires: (.+)$/m) || [])[1];
    assert(exp && new Date(exp) > new Date() && new Date(exp) - new Date() < 366 * 864e5, 'expires within the next year');
    assert(body.includes(`Canonical: ${SITE}.well-known/security.txt`), 'canonical');
    const r = await (await browser.newContext()).request.get(base + '/.well-known/security.txt');
    eq(r.status(), 200, 'served');
    assert(!fs.readFileSync(path.join(ROOT, '.assetsignore'), 'utf8').split('\n').some((l) => /well-known/.test(l)), 'not excluded from the deploy');
  });

  /* 15. Domain script */
  await test('scripts/set-domain.sh rewrites every absolute URL', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-domain-'));
    for (const f of ['index.html', '404.html', 'sitemap.xml', 'robots.txt', 'llms.txt', '.well-known/security.txt', 'thanks/index.html', 'scripts/set-domain.sh', 'work/legendary-detailing/index.html']) {
      fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    execFileSync('bash', [path.join(tmp, 'scripts/set-domain.sh'), 'https://Example-Studio.com/'], { encoding: 'utf8' });
    const old = SITE.replace(/\/$/, '');
    for (const f of ['index.html', 'sitemap.xml', 'robots.txt', 'llms.txt', '.well-known/security.txt', 'thanks/index.html', 'work/legendary-detailing/index.html']) {
      const body = fs.readFileSync(path.join(tmp, f), 'utf8');
      assert(!body.includes(old), `${f} still has ${old}`);
      assert(body.includes('https://example-studio.com/'), `${f} has the new domain`);
    }
    eq(fs.readFileSync(path.join(tmp, 'CNAME'), 'utf8').trim(), 'example-studio.com', 'CNAME');
    const again = execFileSync('bash', [path.join(tmp, 'scripts/set-domain.sh'), 'example-studio.com'], { encoding: 'utf8' });
    assert(/already points/.test(again), 'safe to run twice');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await browser.close();
  server.close();
  cspServer.close();
  const failed = results.filter((r) => !r.ok);
  if (process.env.SHARD) console.log(`SHARD-RESULT ${registered} ${results.length} ${results.length - failed.length}`);
  console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? `, ${failed.length} failed` : ''}\n`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
