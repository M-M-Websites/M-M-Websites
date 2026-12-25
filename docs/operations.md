# Operations: keeping mnmwebsitesforyou.com healthy

What runs where, what watches it, and what to do when something breaks. For how the site is built, see the README.

## What runs where

| Piece | Where | Notes |
|---|---|---|
| The website | Cloudflare Worker `mnm-websites` (Static Assets) | Every push to `main` deploys in about a minute (Workers Builds). Custom domains are declared in `wrangler.toml`, so each deploy re-attaches them. |
| Backup address | `https://mnm-websites.mnmwebsitesforyou.workers.dev` | Same Worker. Kept out of search results (`X-Robots-Tag: noindex`). Use it to tell a Worker problem from a domain problem. |
| Domain | Registered at Namecheap, DNS on Cloudflare | |
| Payments | Stripe Payment Links and the Customer Portal (Manage billing) | Links and prices are listed in `CLAUDE.md`. Don't change them from here. |
| Project form | FormSubmit, to `mnmwebsitesforyou@gmail.com` (`assets/js/config.js`) | |
| Logs | Cloudflare dashboard: Workers & Pages > mnm-websites > Logs | Requests and errors from the Worker, kept for a few days. |
| Analytics | Cloudflare Web Analytics | No cookies. |

## What watches it (GitHub Actions)

| Check | When | What it covers |
|---|---|---|
| **Tests** (`.github/workflows/test.yml`) | Every push to `main`, every pull request, and Mondays 09:17 UTC | Lint, type check, HTML validation, asset stamps, and the full Playwright + axe-core suite with the newest Chromium. A second job, *browsers*, runs the main journeys in WebKit (Safari and every iPhone) and Firefox. |
| **Live site** (`.github/workflows/live.yml`) | Every push (after the deploy lands) and every 6 hours (GitHub can delay or drop a scheduled run) | Waits until the live site serves the pushed version, then checks every page, security headers, redirects, the sitemap, `security.txt`, both Stripe Payment Links and Manage billing, FormSubmit (is it up; nothing is sent), links to other sites (such as avoad.com), and a real phone browser with no console errors. After a push it also tells IndexNow search engines which pages changed. |

A failed check shows a red ✗ on the commit in GitHub, and GitHub emails the account that owns the workflow. Open the failed run and read the last lines of the failing step: each problem is written in plain words.

You can run the same checks yourself:

```bash
cd tests
npm test              # lint, type check and the full suite against a local copy
npm run live          # the live site check (production)
npm run lighthouse    # Lighthouse on every page, phone and desktop
```

## When something breaks

### The site doesn't load

1. Open the backup address, `https://mnm-websites.mnmwebsitesforyou.workers.dev`.
2. **Backup works, domain doesn't:** the Worker is fine and the problem is the domain. In Cloudflare, check the zone is **Active** and the custom domains are still attached to `mnm-websites` (Workers & Pages > mnm-websites > Settings > Domains & Routes). At Namecheap, check the registration hasn't expired. In December 2026 the domain stopped loading because the custom domains weren't declared in `wrangler.toml`; they are now, so a deploy re-attaches them.
3. **Backup fails too:** open Workers & Pages > mnm-websites > Deployments for the last build, and Logs for errors. If static files can't be served, visitors see a short "We'll be back in a moment" page (status 503) with the public email, and the error is logged as `assets fetch failed`.

### The "Live site" check says a Stripe link isn't answering

Open the Stripe Dashboard > Payment Links and check the link is still **active**. The Live site check reads the links from the live home page, so it tests exactly what visitors click. Don't change prices or create new links without updating `CLAUDE.md`, `index.html` and the tests together. (A 403 or 429 is reported as a warning: that's usually Stripe's bot protection, so check the link by hand.)

### The "Live site" check says a link to another site doesn't load

The message names the link and the page it's on. If it's a client's site, check that site first. A warning that avoad.com "is not the version our case study describes" means `clients/avo-advertising` has changes that haven't been deployed: run `npx wrangler deploy` in that folder, or connect Workers Builds with that root directory.

### The "Live site" check says FormSubmit isn't answering

Project requests can't be delivered while FormSubmit is down. Visitors see an error with an "email us these details" link, so check the inbox for those. It normally comes back by itself; if it doesn't within a day, the form needs another delivery service. The check only notices when FormSubmit is down: its bot protection turns automated checks away, so it can't confirm that requests are accepted and delivered. Send one real test request now and then.

### Project requests aren't arriving

1. Check `assets/js/config.js` still has `formEmail: 'mnmwebsitesforyou@gmail.com'`.
2. Look in spam and promotions for FormSubmit email. The very first request after setting up needs the *Activate Form* link in FormSubmit's email clicked once (see the README *Launch checklist*).
3. Send a test request from the live site. If it fails, the form keeps the details and offers email instead; nothing is lost on the visitor's side.

### The deploy didn't happen

The Live site check fails with "the live site still does not link site.css?v=… after 10 minutes". Open Workers & Pages > mnm-websites > Deployments (or the *Workers Builds* check on the commit in GitHub) for the build log.

### `security.txt` is about to expire

The Live site check fails 45 days before the `Expires` date in `.well-known/security.txt`. Move the date forward (less than a year ahead) and push.

## Routine edits

- **Contact settings:** edit `assets/js/config.js`. Nothing else to run; browsers re-check it on every visit.
- **Styles or main script:** after editing `assets/css/site.css` or `assets/js/main.js`, run `node scripts/stamp-assets.cjs` (the Tests check fails if you forget). It also writes `asset-versions.js`, which the Worker uses to give the year-long cache only to the version it really serves.
- **A page's content:** update its `<lastmod>` in `sitemap.xml` (and, for case studies, the dates in the page); the Tests check says which.
- **New case study:** use the `case-study` skill, or follow *Adding a portfolio project* in the README.
