const pw = require('playwright'); const { serve } = require('./serve.cjs');
(async () => {
  const server = await serve(); const base = 'http://127.0.0.1:' + server.address().port;
  const w = await pw.webkit.launch();
  const fps = (ms) => new Promise((done) => { let n = 0; let worst = 0; const t0 = performance.now(); let last = t0; const f = (t) => { n++; worst = Math.max(worst, t - last); last = t; if (performance.now() - t0 < ms) requestAnimationFrame(f); else done(`${(n / ((performance.now() - t0) / 1000)).toFixed(1)}fps worst ${Math.round(worst)}ms`); }; requestAnimationFrame(f); });
  const V = { 'as is': '', 'no float': '.proof__stage,.proof__notes{animation:none!important}', 'no grain': 'body::before{display:none!important}', 'no blur header': '.masthead,.dock{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}', 'no hero glow': '.hero::before{display:none!important}', 'no pencil/hero anims': '.hero *{animation:none!important}', 'no float+grain': '.proof__stage,.proof__notes{animation:none!important}body::before{display:none!important}' };
  for (const [dev, opts] of [['iphone', pw.devices['iPhone 13']], ['desktop', { viewport: { width: 1280, height: 800 } }]]) for (const [name, css] of Object.entries(V)) {
    const p = await (await w.newContext({ ...opts, bypassCSP: true })).newPage(); await p.goto(base + '/', { waitUntil: 'load' }); if (css) await p.addStyleTag({ content: css });
    await p.waitForTimeout(4500); const top = await p.evaluate(fps, 1500);
    const t0 = Date.now(); await p.evaluate(() => document.querySelector('.reveal').scrollIntoView({ block: 'center', behavior: 'instant' }));
    const shown = await p.waitForFunction(() => +getComputedStyle(document.querySelector('.reveal')).opacity > 0.99, null, { timeout: 12000 }).then(() => Date.now() - t0, () => 'never');
    const mid = await p.evaluate(fps, 1500); console.log(`RES ${dev} | ${name} | hero ${top} | services ${mid} | first block shown after ${shown}ms`); await p.close();
  }
  await w.close(); server.close(); process.exit(0);
})();
