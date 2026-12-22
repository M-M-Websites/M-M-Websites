#!/usr/bin/env node
/* Tells IndexNow search engines (Bing, Yandex, Seznam, Naver and others) which pages changed, so they
   recrawl them soon. Google doesn't use IndexNow; it reads sitemap.xml.

     node scripts/indexnow.cjs <before-commit> <after-commit> [--dry-run]
     node scripts/indexnow.cjs --all [--dry-run]

   GitHub runs it after each deploy (.github/workflows/live.yml). Only pages listed in sitemap.xml are
   sent. The key is the public <32 hex>.txt file in the site root whose content is its own name. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function findKey() {
  for (const f of fs.readdirSync(ROOT)) {
    const m = /^([0-9a-f]{32})\.txt$/.exec(f);
    if (m && fs.readFileSync(path.join(ROOT, f), 'utf8').trim() === m[1]) return m[1];
  }
  return null;
}

function site() {
  return fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/<link rel="canonical" href="([^"]+)"/)[1].replace(/\/$/, '');
}

function sitemapUrls() {
  return [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<url>\s*<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

/* changed repository files -> page URLs (only pages in the sitemap) */
function urlsFor(files, base, listed) {
  const out = new Set();
  for (const f of files) {
    let p = null;
    if (f === 'index.html') p = '/';
    else if (/^[a-z0-9-]+(\/[a-z0-9-]+)*\/index\.html$/.test(f)) p = '/' + f.replace(/index\.html$/, '');
    if (p && listed.includes(base + p)) out.add(base + p);
  }
  return [...out];
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const key = findKey();
  if (!key) { console.error('No IndexNow key file (a 32-hex-character .txt in the site root containing its own name).'); process.exit(1); }
  const base = site();
  const listed = sitemapUrls();
  let urls;
  if (process.argv.includes('--all') || !args[0] || /^0+$/.test(args[0])) urls = listed;
  else {
    let files;
    try { files = execFileSync('git', ['diff', '--name-only', args[0], args[1] || 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); }
    catch (e) { console.log('Could not compare those commits; sending every page.'); files = null; }
    urls = files ? urlsFor(files, base, listed) : listed;
  }
  if (!urls.length) { console.log('No pages changed: nothing to send.'); return; }
  const body = { host: new URL(base).host, key, keyLocation: `${base}/${key}.txt`, urlList: urls };
  console.log(`${dry ? 'Would send' : 'Sending'} ${urls.length} URL(s) to IndexNow:\n- ` + urls.join('\n- '));
  if (dry) return;
  const res = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
  const notes = { 200: 'accepted', 202: 'accepted (key being checked)', 400: 'bad request', 403: 'key not valid (is the key file live?)', 422: 'URLs do not belong to the host', 429: 'too many requests (try later)' };
  console.log(`IndexNow answered ${res.status}: ${notes[res.status] || ''}`);
  if (res.status !== 200 && res.status !== 202 && res.status !== 429) process.exit(1);
}

if (require.main === module) main();
module.exports = { findKey, urlsFor, sitemapUrls, site };
