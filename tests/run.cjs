/* Runs site.test.cjs in parallel: each worker process takes every Nth test, with its own browser and
   server, so together they run the whole suite once. Fails if any test fails, if a worker crashes, or
   if the workers didn't between them run every test exactly once.

     node run.cjs              two workers per processor, up to 8 (the tests mostly wait for pages, so the processors stay mostly idle)
     WORKERS=1 node run.cjs    one at a time
     node site.test.cjs        the plain, single-process suite */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const N = Math.max(1, Number(process.env.WORKERS) || Math.min(8, os.cpus().length * 2));

function worker(i) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(__dirname, 'site.test.cjs')], { env: { ...process.env, SHARD: `${i}/${N}` } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      const m = /^SHARD-RESULT (\d+) (\d+) (\d+)$/m.exec(out); // total in the suite, run here, passed here
      resolve({ i, code, out: out.replace(/^SHARD-RESULT .*\n?/m, ''), total: m ? +m[1] : null, ran: m ? +m[2] : 0, passed: m ? +m[3] : 0 });
    });
  });
}

(async () => {
  const t0 = Date.now();
  console.log(`Running the suite in ${N} parallel worker(s)…`);
  const done = await Promise.all(Array.from({ length: N }, (_, k) => worker(k + 1)));
  for (const r of done) console.log(r.out.split('\n').filter((l) => l.trim() && !/^\d+\/\d+ passed|^M&M Websites test suite/.test(l)).join('\n'));
  const total = Math.max(0, ...done.map((r) => r.total || 0));
  const ran = done.reduce((s, r) => s + r.ran, 0);
  const passed = done.reduce((s, r) => s + r.passed, 0);
  const crashed = done.filter((r) => r.total === null).map((r) => r.i);
  const problems = [];
  if (crashed.length) problems.push(`worker ${crashed.join(', ')} stopped before finishing (see above)`);
  if (ran !== total) problems.push(`only ${ran} of ${total} tests ran`);
  if (passed !== ran) problems.push(`${ran - passed} failed`);
  console.log(`\n${passed}/${total} passed${problems.length ? ', ' + problems.join(', ') : ''} (${Math.round((Date.now() - t0) / 1000)}s)\n`);
  process.exit(problems.length || !total || done.some((r) => r.code !== 0) ? 1 : 0);
})();
