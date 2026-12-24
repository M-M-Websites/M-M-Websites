const pw = require('playwright'); const { serve } = require('./serve.cjs');
(async () => {
  const server = await serve(); const base = 'http://127.0.0.1:' + server.address().port;
  const w = await pw.webkit.launch();
  const V = { 'as is': '', 'as is again': '', 'no hero anims': '.hero *{animation:none!important;opacity:1!important;filter:none!important;transform:none}', 'no blur in rise': '.js .rise{filter:none!important}', 'no pencil': '.proof svg *{animation:none!important}', 'no float': '.proof__stage,.proof__notes{animation:none!important}', 'no hero glow': '.hero::before{display:none!important}', 'no header blur': '.masthead{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' };
  for (const [dev, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['iphone', pw.devices['iPhone 13']]]) for (const [name, css] of Object.entries(V)) for (const scroll of [true, false]) {
    if (!scroll && !name.startsWith('as is')) continue;
    const p = await (await w.newContext(opts)).newPage();
    await p.route('**/site.css*', async (r) => { const q = await r.fetch(); await r.fulfill({ response: q, body: (await q.text()) + css }); });
    await p.addInitScript(() => { window.__f = []; const f = () => { window.__f.push(performance.now()); requestAnimationFrame(f); }; requestAnimationFrame(f); addEventListener('load', () => { window.__load = performance.now(); }); });
    await p.goto(base + '/', { waitUntil: 'load' });
    const y0 = scroll ? await p.evaluate(() => { const e = document.querySelector('.reveal'); e.scrollIntoView({ block: 'center', behavior: 'instant' }); new MutationObserver(() => { window.__in = window.__in || performance.now(); }).observe(e, { attributes: true }); return Math.round(scrollY); }) : 0;
    await p.waitForTimeout(6500);
    console.log(`RES ${dev} | ${name} | scroll ${scroll} | ` + await p.evaluate((y0) => { const b = Array(13).fill(0); window.__f.forEach((t) => { const k = Math.floor((t - window.__load) / 500); if (k >= 0 && k < 13) b[k]++; }); const e = document.querySelector('.reveal'); const q = e.getBoundingClientRect(); return `frames per half second after load: ${b.join(' ')} | y ${y0}->${Math.round(scrollY)} block at ${Math.round(q.top)} | is-in after ${window.__in ? Math.round(window.__in - window.__load) + 'ms' : 'never'} opacity ${getComputedStyle(e).opacity}`; }, y0));
    await p.close();
  }
  await w.close(); server.close(); process.exit(0);
})();
