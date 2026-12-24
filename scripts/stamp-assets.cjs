#!/usr/bin/env node
/* Stamps the stylesheet and main script links in every page with a short hash of the file,
   like site.css?v=1a2b3c4d5e. _headers lets browsers keep those files for a year, so the
   address has to change whenever the file does.

   Run after editing assets/css/site.css or assets/js/main.js:
     node scripts/stamp-assets.cjs           rewrite the links
     node scripts/stamp-assets.cjs --check   only report pages that are out of date (exit 1)

   config.js is not stamped: it holds the contact settings, stays revalidated on every visit,
   and can be edited without running anything. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const ASSETS = ['assets/css/site.css', 'assets/js/main.js'];

function pages() {
  const list = ['index.html', '404.html', 'thanks/index.html', 'seo/index.html', 'terms/index.html', 'privacy/index.html', 'refunds/index.html'];
  for (const d of fs.readdirSync(path.join(ROOT, 'work'))) {
    if (fs.existsSync(path.join(ROOT, 'work', d, 'index.html'))) list.push(`work/${d}/index.html`);
  }
  return list;
}

function hashes() {
  const out = {};
  for (const a of ASSETS) out[a] = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, a))).digest('hex').slice(0, 10);
  return out;
}

function stamp(html, h) {
  let out = html;
  for (const a of ASSETS) {
    const re = new RegExp('(["/])(' + a.replace(/[.]/g, '\\.') + ')(\\?v=[0-9a-f]*)?"', 'g');
    out = out.replace(re, (m, pre, file) => `${pre}${file}?v=${h[a]}"`);
  }
  return out;
}

/* worker.js reads these, to give the year-long cache only to the version it really serves */
const VERSIONS_FILE = path.join(ROOT, 'asset-versions.js');
function versionsModule(h) {
  return '// Written by scripts/stamp-assets.cjs. Do not edit.\nexport const VERSIONS = ' + JSON.stringify(Object.fromEntries(ASSETS.map((a) => ['/' + a, h[a]])), null, 2) + ';\n';
}

function main() {
  const check = process.argv.includes('--check');
  const h = hashes();
  const stale = [];
  for (const p of pages()) {
    const file = path.join(ROOT, p);
    const html = fs.readFileSync(file, 'utf8');
    const next = stamp(html, h);
    if (next !== html) {
      stale.push(p);
      if (!check) fs.writeFileSync(file, next);
    }
  }
  const mod = versionsModule(h);
  if (!fs.existsSync(VERSIONS_FILE) || fs.readFileSync(VERSIONS_FILE, 'utf8') !== mod) {
    stale.push('asset-versions.js');
    if (!check) fs.writeFileSync(VERSIONS_FILE, mod);
  }
  if (check && stale.length) {
    console.error('Out of date asset links in: ' + stale.join(', ') + '\nRun: node scripts/stamp-assets.cjs');
    process.exit(1);
  }
  if (!check) console.log(stale.length ? 'Stamped: ' + stale.join(', ') : 'All pages already up to date.');
}

if (require.main === module) main();
module.exports = { pages, hashes, stamp, versionsModule, ASSETS };
