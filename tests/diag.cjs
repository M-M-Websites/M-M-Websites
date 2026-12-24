const pw = require('playwright'); const { serve } = require('./serve.cjs');
(async () => {
  const server = await serve(); const base = 'http://127.0.0.1:' + server.address().port;
  const w = await pw.webkit.launch();
  const V = Object.fromEntries([["warm-up", ""], ["as is 1", ""], ["A no text blur 1", ".js .rise{filter:none!important}"], ["A+B marks layer 1", ".js .rise{filter:none!important}.proof__marks{will-change:transform}"], ["A+B+C 1", ".js .rise{filter:none!important}.proof__marks{will-change:transform}.proof__stage,.proof__notes{will-change:transform}"], ["as is 2", ""], ["A no text blur 2", ".js .rise{filter:none!important}"], ["A+B marks layer 2", ".js .rise{filter:none!important}.proof__marks{will-change:transform}"], ["A+B+C 2", ".js .rise{filter:none!important}.proof__marks{will-change:transform}.proof__stage,.proof__notes{will-change:transform}"], ["as is 3", ""], ["A+B marks layer 3", ".js .rise{filter:none!important}.proof__marks{will-change:transform}"]]);
  for (const [dev, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['iphone', pw.devices['iPhone 13']]]) for (const [name, css] of Object.entries(V)) for (const scroll of [true]) {
    if (!scroll && !name.startsWith('as is')) continue;
    const p = await (await w.newContext(opts)).newPage();
    await p.route('**/site.css*', async (r) => { const q = await r.fetch(); await r.fulfill({ response: q, body: (await q.text()) + css }); });
    await p.addInitScript(() => { window.__f = []; const f = () => { window.__f.push(performance.now()); requestAnimationFrame(f); }; requestAnimationFrame(f); addEventListener('load', () => { window.__load = performance.now(); }); });
    await p.goto(base + '/', { waitUntil: 'load' });
    const y0 = scroll ? await p.evaluate(() => { const e = document.querySelector('.reveal'); e.scrollIntoView({ block: 'center', behavior: 'instant' }); new MutationObserver(() => { window.__in = window.__in || performance.now(); }).observe(e, { attributes: true }); return Math.round(scrollY); }) : 0;
    await p.waitForTimeout(5000);
    console.log(`RES ${dev} | ${name} | scroll ${scroll} | ` + await p.evaluate((y0) => { const b = Array(10).fill(0); window.__f.forEach((t) => { const k = Math.floor((t - window.__load) / 500); if (k >= 0 && k < 10) b[k]++; }); const e = document.querySelector('.reveal'); const q = e.getBoundingClientRect(); return `first 4s drawn: ${Math.round(b.slice(0, 8).reduce((x, z) => x + z, 0) / 2.4)}% | ${b.join(' ')} | y ${y0}->${Math.round(scrollY)} block at ${Math.round(q.top)} | is-in after ${window.__in ? Math.round(window.__in - window.__load) + 'ms' : 'never'} opacity ${getComputedStyle(e).opacity}`; }, y0));
    await p.close();
  }
  await w.close(); server.close(); process.exit(0);
})();
