/* The main journeys in the browser engines our visitors use besides Chrome: WebKit (Safari, and every
   browser on an iPhone) and Firefox. The full suite (site.test.cjs) runs in Chromium; this makes sure
   the site works, not just there.

     node browsers.cjs webkit firefox     (GitHub runs this; needs: npx playwright install webkit firefox)
     node browsers.cjs chromium           (checks the script itself with the installed Chromium) */
'use strict';
const playwright = require('playwright');
const { serve } = require('./serve.cjs');
const stamp = require('../scripts/stamp-assets.cjs');

const names = process.argv.slice(2).length ? process.argv.slice(2) : ['webkit', 'firefox'];
const PAGES = stamp.pages().map((p) => (p === '404.html' ? '/no-such-page/' : '/' + p.replace(/index\.html$/, '')));
const failures = [];
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

async function check(name, label, fn) {
  const t0 = Date.now();
  try { await fn(); console.log(`  ✓ ${name}: ${label} (${Date.now() - t0}ms)`); }
  catch (e) { const m = `${name}: ${label}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`; failures.push(m); console.log('  ✗ ' + m); if (process.env.GITHUB_ACTIONS) console.log('::error title=Browsers::' + m); }
}

async function run(name, base) {
  const browser = await playwright[name].launch(name === 'chromium' && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const phone = name === 'firefox' ? { viewport: { width: 390, height: 844 }, hasTouch: true } : playwright.devices['iPhone 13']; // Firefox has no phone emulation
  const open = async (opts, route) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/no-such-page|404/.test(m.text() + m.location().url)) problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    /** @type {any[]} */
    const sent = [];
    await page.route('https://formsubmit.co/**', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":"true"}' }); });
    await page.goto(base + route, { waitUntil: 'load' });
    return { ctx, page, problems, sent };
  };

  for (const [device, opts] of /** @type {Array<[string, any]>} */ ([['phone', phone], ['desktop', { viewport: { width: 1280, height: 800 } }]])) {
    await check(name, `every page on a ${device}: no errors, nothing sideways, all text visible after scrolling`, async () => {
      for (const route of PAGES) {
        const { ctx, page, problems } = await open(opts, route);
        // look at each block the way a visitor does: bring it on screen, then it has to appear
        const blocks = page.locator('main .reveal');
        for (let i = 0; i < await blocks.count(); i++) {
          await blocks.nth(i).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await page.waitForFunction((n) => +getComputedStyle(document.querySelectorAll('main .reveal')[n]).opacity > 0.99, i, { timeout: 20000 }).catch(() => { throw new Error(`${route}: block ${i + 1} on screen for 20 seconds without appearing`); }); // the first page on a cold machine without a graphics card is slow
        }
        const o = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - window.innerWidth, faint: [...document.querySelectorAll('main .reveal, main .rise')].filter((e) => +getComputedStyle(e).opacity < 0.99).length, h1: document.querySelectorAll('h1').length, font: document.fonts.check('16px Bricolage') }));
        assert(o.over <= 0, `${route} scrolls sideways by ${o.over}px`); assert(o.faint === 0, `${route}: ${o.faint} blocks never appeared`); assert(o.h1 === 1, `${route}: ${o.h1} h1`); assert(o.font, `${route}: web font missing`);
        assert(!problems.length, `${route}: ${problems.join(' | ')}`);
        await ctx.close();
      }
    });
  }

  await check(name, 'phone menu opens, goes to a section and closes', async () => {
    const { ctx, page } = await open(phone, '/');
    await page.locator('.nav__toggle').click();
    await page.locator('#nav-list a[href="#pricing"]').click();
    await page.waitForFunction(() => { const t = document.querySelector('#pricing').getBoundingClientRect().top; return t > -20 && t < 200; });
    assert(!(await page.locator('#nav-list').isVisible()), 'menu still open');
    await ctx.close();
  });

  await check(name, 'project form: errors, SEO link, sending and confirmation', async () => {
    const { ctx, page, problems, sent } = await open(phone, '/?need=seo#start');
    assert(await page.locator('input[data-key="seo"]').isChecked(), 'SEO not ticked from the link');
    await page.locator('#f-submit').click();
    await page.locator('#f-name-err').waitFor({ state: 'visible' });
    await page.fill('#f-name', 'Jordan Rivers'); await page.fill('#f-business', 'Rivers Plumbing'); await page.fill('#f-email', 'jordan@example.com');
    await page.locator('.chip', { hasText: 'A new website' }).click();
    await page.locator('#f-submit').click();
    await page.locator('#form-done').waitFor({ state: 'visible' });
    assert(sent.length === 1 && sent[0].needs === 'A new website, SEO optimization', 'sent ' + JSON.stringify(sent));
    assert(!problems.length, problems.join(' | '));
    await ctx.close();
  });

  await check(name, 'FAQ: one answer, a direct link, and show all', async () => {
    const { ctx, page } = await open(phone, '/#faq-own');
    await page.waitForFunction(() => document.querySelector('#faq-own').hasAttribute('open'));
    await page.locator('#faq-all').click();
    await page.waitForFunction(() => [...document.querySelectorAll('.qa')].every((d) => d.hasAttribute('open')));
    await ctx.close();
  });

  await check(name, 'screenshot viewer opens large, says how to look around, and closes', async () => {
    const { ctx, page } = await open(phone, '/work/avo-advertising/');
    await page.locator('.shot-zoom').first().click();
    await page.locator('.viewer__hint').waitFor({ state: 'visible' });
    assert(await page.locator('.viewer__img').evaluate((e) => e.getBoundingClientRect().width) > 700, 'picture not large');
    await page.locator('.viewer__close').click();
    await page.locator('.viewer').waitFor({ state: 'hidden' });
    await ctx.close();
  });
  await browser.close();
}

(async () => {
  const server = await serve();
  const address = server.address();
  const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : ''}`;
  await Promise.all(names.map((n) => run(n, base).catch((e) => { failures.push(`${n}: ${e.message}`); console.log(`  ✗ ${n}: ${e.message}`); })));
  server.close();
  console.log(failures.length ? `\n${failures.length} problem(s)` : `\nWorks in ${names.join(' and ')}.`);
  process.exit(failures.length ? 1 : 0);
})();
