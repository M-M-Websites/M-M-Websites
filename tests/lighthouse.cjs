/* Lighthouse check for every page, on phone and desktop settings.
   Fails unless Accessibility, Best Practices and SEO are 100 (CLAUDE.md) and Performance is at least 90.

     cd tests && npm run lighthouse
     (CHROME_PATH=/path/to/chrome npm run lighthouse to use an installed Chromium)

   It serves the site locally with the response headers from _headers, so the scores match production
   apart from network speed. Lighthouse itself is fetched by npx the first time (pinned below). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { serve } = require('./serve.cjs');
const stamp = require('../scripts/stamp-assets.cjs');
const run = promisify(execFile); // async, so the local server below keeps answering while Lighthouse loads pages

const LIGHTHOUSE = 'lighthouse@12.8.2';
const PERF_MIN = 90;
const PAGES = stamp.pages().filter((p) => !/^(404|thanks)/.test(p)).map((p) => '/' + p.replace(/index\.html$/, ''));
(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-lh-'));
  const failures = [];
  for (const form of ['mobile', 'desktop']) {
    for (const page of PAGES) {
      const out = path.join(tmp, 'report.json');
      const args = ['--yes', LIGHTHOUSE, base + page, '--quiet', '--output=json', `--output-path=${out}`, '--chrome-flags=--headless=new --no-sandbox'];
      if (form === 'desktop') args.push('--preset=desktop');
      let err = null;
      for (let attempt = 0; attempt < 3; attempt++) { // Lighthouse sometimes fails on its own (Chrome start-up, NO_NAVSTART trace errors): retry before failing
        try { fs.rmSync(out, { force: true }); await run('npx', args, { env: process.env, maxBuffer: 1 << 26 }); err = null; break; }
        catch (e) { err = e; }
      }
      if (err) { failures.push(`${form} ${page}: Lighthouse did not finish (${String(err.stderr || err.message).trim().split('\n').pop()})`); continue; }
      const cats = JSON.parse(fs.readFileSync(out, 'utf8')).categories;
      const s = Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, Math.round(v.score * 100)]));
      console.log(`${form.padEnd(8)} ${page.padEnd(28)} perf ${s.performance}  a11y ${s.accessibility}  bp ${s['best-practices']}  seo ${s.seo}`);
      for (const k of ['accessibility', 'best-practices', 'seo']) if (s[k] < 100) failures.push(`${form} ${page}: ${k} ${s[k]}`);
      if (s.performance < PERF_MIN) failures.push(`${form} ${page}: performance ${s.performance} (under ${PERF_MIN})`);
    }
  }
  server.close();
  if (failures.length) { console.error('\nBelow target:\n- ' + failures.join('\n- ')); process.exit(1); }
  console.log('\nAll pages meet the Lighthouse targets.');
})();
