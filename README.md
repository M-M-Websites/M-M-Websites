# M&M Websites

The studio website for **M&M Websites**, a small web design studio that designs and hand-builds fast, mobile-first websites for local service businesses: detailers, trades, salons, restaurants and similar.

- **Stack:** hand-written HTML, CSS and vanilla JavaScript. No framework, no build step. Live as a Cloudflare Worker with Static Assets (`mnm-websites`). Wrangler can deploy it; Netlify still works as an alternative.
- **Pages:** home (`index.html`), SEO services (`seo/`), the Legendary Detailing and AVO Advertising case studies (`work/legendary-detailing/`, `work/avo-advertising/`), the Terms of Service (`terms/`), Privacy Policy (`privacy/`) and Refund and Cancellation Policy (`refunds/`) pages, and a branded `404.html`.
- **Quality:** Stylelint, ESLint and HTML validation, a type check, then a 115-test Playwright + axe-core suite, all passing, run on GitHub for every push and weekly (`.github/workflows/test.yml`). The live site is checked after every deploy and every 6 hours (`.github/workflows/live.yml`). See `docs/operations.md` for what to do when something breaks. Lighthouse 100 for Accessibility, Best Practices and SEO on every page, mobile and desktop (see *Testing*).

---

## Settings still to fill in → `assets/js/config.js`

This is the only file the owner needs to edit. **`formEmail` and `businessEmail` are already set.** Anything left empty is hidden, so the site looks finished as it is. Fill a value in, save, deploy, and the matching link or section appears on its own.

| Setting | What it does while empty | What it does once set |
|---|---|---|
| `formEmail` | The *Start a project* form says plainly **"This form isn't connected yet"**, the button reads *Check my details*, and submitting shows *Not sent* (it never pretends to send) | Set to `mnmwebsitesforyou@gmail.com`. Requests go to that inbox through [FormSubmit](https://formsubmit.co). See *Launch checklist* step 4 |
| `businessEmail` | No email link anywhere | Set to `mnmwebsitesforyou@gmail.com`. Email link in *Prefer to talk first?* and the footer; added to structured data. |
| `phone` + `phoneDisplay` | No phone link anywhere | Tap-to-call link; `phone` (like `+19015550123`) is added to structured data |
| `bookingUrl` | No booking link | *Book a call* link (Calendly, Cal.com, etc.). Must start with `https://` |
| `social.instagram`, `social.facebook`, `social.linkedin`, `social.tiktok`, `social.x`, `social.youtube`, `social.googleBusiness` | Hidden | Footer links, plus `sameAs` in structured data. Must start with `https://` |

Also still placeholder, outside `config.js`:

- **The domain** is set: every absolute URL uses `https://mnmwebsitesforyou.com` (the bare domain; `www` should redirect to it, see *Hosting on Cloudflare*).
- **A live link to the Legendary Detailing site.** The case study doesn't link to the live site yet. Once it has its permanent domain, add a link in `work/legendary-detailing/index.html` and in the project block in `index.html`.

Nothing on the site states client counts, years in business, testimonials, addresses or awards. Keep it that way unless they're real.

## Ownership (business rule)

Clients **do not** own the website, its code, the hosting or the domain: M&M Websites provides them as a service while the $74.99 monthly plan is active, and they can't be transferred or handed to anyone else. If a client stops paying or cancels, the site goes offline, the domain is paused, updates stop and there's no access to the code. Clients keep the rights to their own logo, photos and words. The home page FAQ, `terms/` and `refunds/` all say this, and the *ownership* test fails if any page promises otherwise. See `CLAUDE.md` for the full list of content rules.

## Pricing and payments (Stripe)

The *Pricing* section on the home page shows the real prices. Every client pays setup and the monthly plan; SEO is optional:

| Stripe product | Price | Stripe price ID |
|---|---|---|
| Website setup | $999.99, one time | `price_1UdeObAhdcfBYyxamiO7ppAo` |
| Website updates and maintenance | $74.99 a month | `price_1UdeOeAhdcfBYyxab3g8U55o` |
| SEO optimization (optional) | $249.99 a month | `price_1UdeOiAhdcfBYyxa6HqRkE0K` |

The old $600 setup + $45/month link (`https://buy.stripe.com/7sY28qcdi8Bg29nbfEaEE00`, $645 at signup) stays active in Stripe for clients Michael sends it to directly; the website uses only the new links. Existing subscriptions keep their price.

**Start my website** (in the Pricing section and the phone action bar) opens a Stripe Payment Link (`https://buy.stripe.com/aFa6oGcdibNs7tHbfEaEE01`) that charges $1,074.98 at signup (setup plus the first month), then $74.99 every month. **Add SEO** opens a separate link (`https://buy.stripe.com/8x2eVc5OU8Bg9BP1F4aEE02`) for the $249.99 monthly SEO plan. It also asks for the client's business name and phone number. No API keys or server code are involved.

**To change a price:** create a new Price in Stripe and a new Payment Link (prices can't be edited in place), then update the `PRICING` block in `index.html`, the FAQ answer *How much does a website cost?*, the hero note, the JSON-LD offers in the `<head>`, the case study's closing paragraph, and `PAY_LINK` in `tests/site.test.cjs`. The tests check that the amounts on the page are exactly $999.99, $74.99, $1,074.98 and $249.99, so they'll flag anything you miss.

**Checkout** accepts cards, Apple Pay and Link only, asks the client to accept the Terms of Service, and Stripe emails a receipt for every payment. Failed monthly payments are retried automatically (Smart Retries). The site says exactly this; don't mention other payment methods unless they're turned on in Stripe.

**Manage billing:** clients manage their subscription in Stripe's Customer Portal: `https://billing.stripe.com/p/login/7sY28qcdi8Bg29nbfEaEE00`. It's linked in every footer, the pricing card, the FAQ and the Terms and Refunds pages. The tests check it's there (`PORTAL_LINK` in `tests/site.test.cjs`).

**Not handled by the site:** sales tax (no Stripe Tax yet; check with an accountant).

---

## Policy pages (Terms, Privacy, Refunds)

`terms/`, `privacy/` and `refunds/` hold plain-language Terms of Service, Privacy Policy and Refund and Cancellation Policy pages (last updated November 15, 2026). They are linked in every footer, listed in `sitemap.xml` and covered by the tests. The Terms page URL is also the one to set as the Stripe account's Terms of Service link.

> **Have a lawyer review these pages.** They were written from the business facts (Georgia sole proprietor, $999.99 setup plus $74.99 a month, and optional $249.99 a month SEO, through Stripe, month to month, FormSubmit form, Cloudflare analytics, the refund rules) as a sensible starting point, not as legal advice. If any of those facts change, update the pages and their "Last updated" date.

## Hosting on Cloudflare (mnmwebsitesforyou.com)

The site is a Cloudflare Worker named `mnm-websites` with Static Assets. The Worker serves the pages and redirects `www` to the bare domain. Live addresses:

- `https://mnmwebsitesforyou.com`
- `https://www.mnmwebsitesforyou.com` (301 to the bare domain, handled in `worker.js`)
- Policy aliases: `/privacy-policy`, `/tos`, `/terms-of-service`, `/terms-and-conditions`, `/refund-policy`, `/cancellation` and similar (301 to the real page). Short links and aliases ignore capitals.
- Guessed names: `/home`, `/about`, `/portfolio`, `/prices`, `/faqs`, `/contact-us`, `/quote`, `/seo-services` (301), and any page address typed with capitals (`/Terms/`)
- Short links: `/pricing`, `/services`, `/process`, `/faq`, `/contact` and `/start` (301 to their home page section), and `/billing` (302 to Manage billing, the Stripe Customer Portal)
- `/work/` (301 to `/#work`, the Featured work section) and slashless page URLs such as `/privacy` (301 to `/privacy/`; static assets alone would send a temporary 307)
- Preview: `https://mnm-websites.mnmwebsitesforyou.workers.dev` (sent with `X-Robots-Tag: noindex`, so it stays out of search results)

Config is in `wrangler.toml` and `worker.js`. `.assetsignore` keeps `tests/`, `scripts/`, the README, Wrangler files and similar off the live site. `_headers` is applied as the Worker's asset headers (HSTS, CSP and caching). The CSP allows the Cloudflare Web Analytics beacon (`static.cloudflareinsights.com` script, `cloudflareinsights.com` reporting). HSTS is `max-age=31536000; includeSubDomains` without `preload`. `CNAME` is only for GitHub Pages and is ignored here.

Cloudflare Workers Builds is connected to this repo, so every push to `main` builds and deploys the Worker in about a minute. Both custom domains are declared in `wrangler.toml` (`routes` with `custom_domain = true`), so each deploy re-attaches them. If the domain ever stops loading while `https://mnm-websites.mnmwebsitesforyou.workers.dev` still works, the Worker is fine and the problem is the domain: check the zone is Active in Cloudflare and the registration is current at Namecheap.

One-time setup already done:

1. The domain is on Cloudflare (Free plan). Namecheap nameservers are Cloudflare's: `mimi.ns.cloudflare.com` and `sterling.ns.cloudflare.com`.
2. The Worker was created with Static Assets, `not_found_handling = "404-page"`, `html_handling = "auto-trailing-slash"`, and `run_worker_first = true` so `worker.js` can see `www` requests.
3. Both custom domains were attached to the Worker. Cloudflare created the proxied DNS records and issues HTTPS.

**Check it:** open `https://mnmwebsitesforyou.com`, `https://www.mnmwebsitesforyou.com` (should land on the bare domain) and a made-up address like `/nope` (should show the branded 404).

## Launch checklist

1. **Host it.** This site is already live as the `mnm-websites` Cloudflare Worker (see *Hosting on Cloudflare*). To start over or deploy a copy:
   - **Cloudflare Workers:** `npx wrangler deploy` from this repo (uses `wrangler.toml`).
   - **Netlify:** *Add new site → Import from Git →* this repo. Build command: empty. Publish directory: `/`.

   Both read `_headers` (caching and security headers, including the Content-Security-Policy). GitHub Pages also works but ignores `_headers`, and its terms say Pages isn't meant for running a business's website.
2. **Connect the domain** in the host's domain settings (already done for `mnmwebsitesforyou.com`).
3. **Point the site at the domain:**
   ```bash
   bash scripts/set-domain.sh yourdomain.com
   ```
   This rewrites every absolute URL (canonical, Open Graph, structured data, the form's no-JavaScript return address) in every page, plus `sitemap.xml`, `robots.txt`, `llms.txt` and `.well-known/security.txt`, refreshes the sitemap dates and writes `CNAME`. Safe to run again. Commit and push. Then redeploy the Worker.
4. **Connect the form.** `formEmail` is already set to `mnmwebsitesforyou@gmail.com`. After a deploy, submit one real test request on the live site. FormSubmit emails that inbox an *Activate Form* link: click it once. Mark the first FormSubmit email *Not spam*. Optional: after activation FormSubmit offers a random alias; put that in `formEmail` instead to keep the address away from spam bots, and use it in the form's `action` in `index.html` too (that address is what visitors with JavaScript off post to; they then land on `thanks/`).
5. **Fill in the rest of `config.js`** (phone, booking link, socials) as each is ready.
6. **Submit the sitemap** in Google Search Console: `https://yourdomain.com/sitemap.xml`.

---

## Adding a portfolio project

1. **Screenshots:** take them with Playwright at `deviceScaleFactor: 2` (desktop 1440×900, phone 390×844), convert to WebP at a few widths (the Legendary ones are 720/1200/1800 for desktop, 390/780 for phone) and put them in `assets/img/work/<slug>/`.
2. **Home page card:** in `index.html`, find the `PORTFOLIO PROJECT` comment inside `#work`. Copy the whole `<article class="project">` down to `END PROJECT`, paste it below, and change the name, kind, summary, facts, images, alt text and link. Give its heading a new `id` and update `aria-labelledby` to match.
3. **Case study page:** copy `work/legendary-detailing/` to `work/<slug>/` and rewrite it. Update the `<title>`, description, canonical, `og:*` tags and breadcrumb data.
4. **Sitemap and tests:** add the new URL to `sitemap.xml` and `llms.txt`, and the route to `PAGES` at the top of `tests/site.test.cjs`. Every `work/*/index.html` is HTML-validated automatically.
5. **More work:** add a link to the new case study in the "More work" section of every other case study, and give the new page links to all the others. The portfolio test checks the home card, sitemap, `llms.txt`, `PAGES`, the "More work" links, the social card image and the screenshot viewer for every folder in `work/`.
6. Describe only what the site actually contains. No invented results.

---

## Design notes

The identity is a **printer's proof**: warm paper (`--paper`), near-black ink (`--ink`) and one red pencil (`--red`) used for markup. The signature element is the hero's *proof*: a real screenshot of client work on a phone, with crop marks and red-pencil annotations that draw themselves in. The same red pencil underlines the headline, numbers the process steps and marks list items.

- **Type:** Bricolage Grotesque (variable, optical sizes) for everything, JetBrains Mono for annotations and captions. Both are self-hosted in `assets/fonts/` under the SIL Open Font License (`OFL.txt`).
- **Light and dark themes** follow the visitor's system setting. Dark is designed, not inverted: lower saturation, a lighter red for text (`--red-ink`), and the same contrast targets.
- **Motion:** headline rise with a blur-in, pencil marks drawing, staggered scroll reveals, a slow float on the proof phone, red rules drawing under the service rows and the process ruler. Small UI feedback runs 120–300ms; buttons lift on hover and press in slightly. All of it is skipped for `prefers-reduced-motion`, and without JavaScript the page is complete and still.
- **Details:** paper grain behind the content, a perforated receipt edge on the pricing card, arrow icons that nudge on hover, a nav that marks the section in view, a phone-only action bar (*Ask a question* / *Start my website*) that appears after the hero and gets out of the way at pricing and the form, a copy button for the email address with a short confirmation toast, a shimmer on screenshots until they load, error messages with an icon and a subtle shake, debounced re-validation, and a loading spinner plus a "Still sending…" message on slow sends.
- **Tokens** at the top of `assets/css/site.css`: the colour palette (light and dark), a 4px spacing scale, a radius scale, a three-level layered shadow scale, three control heights (44/48/56px) and motion timings. Text colours meet WCAG AA contrast in both themes.
- **Typography:** curly apostrophes and real ellipses (the tests check), balanced headline wrapping, tabular numbers for prices and step numbers.

---

## Testing

```bash
cd tests
npm install
npx playwright install chromium   # or set CHROME_PATH to an existing Chrome/Chromium
npm test
npm run typecheck    # TypeScript checks the Worker, main.js and the tooling (also part of npm test)
npm run live         # checks the LIVE site: pages, headers, redirects, Stripe, FormSubmit and outside links, a real browser
npm run browsers     # the main journeys in Safari's engine (WebKit) and Firefox; GitHub runs it on every push
npm run lighthouse   # every page, phone and desktop: fails under 100 for Accessibility, Best Practices or SEO, or under 90 Performance
```

GitHub Actions runs the same suite on every push to `main` and on pull requests (the *Tests* check).

**After editing `assets/css/site.css` or `assets/js/main.js`, run `node scripts/stamp-assets.cjs`.** Pages link those two files as `site.css?v=<hash>` and `main.js?v=<hash>`, and `_headers` lets browsers keep each version for a year, so the address must change when the file does. The tests and the GitHub check fail if a page is out of date. `config.js` (contact settings) is not stamped and is rechecked on every visit, so it can be edited without running anything.

`npm test` splits the suite between up to 8 processes (`tests/run.cjs`), which takes about a minute and a half; `node site.test.cjs` runs it in one.

The suite starts its own static server and checks:

- **Layout** at 320, 390, 768, 1024, 1440 and 1920px on every page: no sideways scrolling, every image loads, one H1, no console errors or failed requests, and tap targets at least 44×44px.
- **Links:** every in-page anchor has a target and every internal link loads.
- **Honest content:** `formEmail` and `businessEmail` are the real inboxes, other `config.js` values stay empty, the only dollar amounts are the real prices, one portfolio project, JSON-LD has no unconfirmed fields, and published files don't contain unexpected personal email addresses or phone numbers.
- **SEO:** unique titles, description lengths, absolute canonicals, Open Graph, heading order, valid JSON-LD, robots.txt and sitemap.
- **The form, not connected:** the notice shows, nothing is sent, typed details are kept, and the email fallback works when only `businessEmail` is set.
- **The form, connected** (FormSubmit is always mocked, so tests never send real email): validation and recovery, the exact payload on success, and both server-error and network-error failures with call/email/booking fallbacks.
- **Settings:** contact links, socials and JSON-LD appear when set; unsafe or non-https links are ignored.
- **Pricing:** both prices and the total show, and *Start my website* opens the Stripe payment link (stubbed in tests).
- **Polish:** every page passes axe in the dark theme too; typography (curly apostrophes, ellipses, tabular prices, balanced headings); the phone action bar's show/hide rules; copy-email and its toast; the nav's section highlight, debounced errors and the loading state while sending.
- **Mobile menu**, **keyboard use** and **visible focus**.
- **axe-core:** zero violations (WCAG 2.0–2.2 A/AA plus best practices) on every page, at phone and desktop sizes, and in each form state.
- **Form resilience:** offline says so and sends nothing; a request that hangs gives up after 20 seconds with the details kept.
- **Pricing:** "What happens after you pay" sits in the pricing card above checkout.
- **Navigation:** SEO services leads the header and footer on every page.
- **Policy pages:** the "On this page" contents match every section and each link lands on it.
- **Print:** FAQ answers print open, the header, footer, form and phone bar are hidden, it prints light even in dark mode, and the checkout address prints.
- **More contrast:** with the system's "increase contrast" setting, muted text and field borders get stronger (and still pass axe).
- **Sitemap dates:** every `<lastmod>` is at least the date its page last changed in git, so update `sitemap.xml` when you change a page.
- **Permissions policy:** sensors and devices are switched off, and Chrome reports no header errors (features Chrome no longer knows, like `browsing-topics`, are left out).
- **Case study:** every screenshot opens full size in a dialog (Escape, Close or a tap outside closes it, focus returns); the Legendary Detailing test count is the checked one.
- **FAQ:** each answer has a *Copy link to this answer* button.
- **Form keyboards:** Enter shows *Next*, names get capitals, email and website get no capitals or spellcheck.
- **worker.js:** `www` redirects to the bare domain for any domain, keeping the path and query; `/work/` and the short links (`/pricing`, `/contact`...) go to their sections and `/billing` to Manage billing; the trailing-slash redirect is permanent (unit-tested with a mock of the assets binding).
- **Discovery:** `llms.txt` links every FAQ answer, the sitemap lists the case study screenshots, and the business JSON-LD has a contact point.
- **Policy pages:** every section ends with *Back to contents*; `Cross-Origin-Resource-Policy: same-origin` is set.
- **Form extras:** every field has a sensible length limit, a counter appears near the message limit, and the confirmation lists what was sent.
- **Social cards and app icons:** every page has `og:locale`, `og:image:type` and `twitter:image:alt`; `site.webmanifest` is linked from every page with real 192px, 512px and maskable icons, and loads under the CSP.
- **CSP:** frames, workers and media are off; the manifest is allowed.
- **Page weight budget:** each page stays under 500 KB, 20 requests, 70 KB of HTML, 40 KB of JavaScript, 75 KB of CSS and 150 KB per image.
- **Case study dates:** the JSON-LD `datePublished` is the day the page was added and `dateModified` matches the sitemap.
- **Policy pages on wide screens:** the contents sit beside the text and stay in view.
- **Fallbacks:** JavaScript off (the form still sends, straight to FormSubmit, and lands on the `thanks/` page) and reduced motion.
- **Form helpers:** a typed draft survives a reload in the same tab and can be cleared, the email typo hint (gmial.com → gmail.com and similar) and its one-tap fix, and the next steps shown after sending.
- **FAQ deep links** (`/#faq-own` opens that answer), **prefetch on hover** for other pages, **Windows High Contrast** (forced colors), **`.well-known/security.txt`**, and the **thank-you page**.
- **Security:** every page under the exact CSP from `_headers`, with no violations.
- **404 page** and **`scripts/set-domain.sh`**.

### Lighthouse (12.8, local server applying `_headers`, gzip on; re-run with `npm run lighthouse`)

| Page | Device | Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|---|---|
| Home | Mobile | 99 | 100 | 100 | 100 |
| Home | Desktop | 100 | 100 | 100 | 100 |
| Legendary Detailing case study | Mobile | 99 | 100 | 100 | 100 |
| Legendary Detailing case study | Desktop | 100 | 100 | 100 | 100 |

Mobile uses Lighthouse's simulated slow 4G. Real-world numbers depend on the host.

---

## Files

```
index.html                      home page
work/legendary-detailing/       case study
work/avo-advertising/           case study
terms/, privacy/, refunds/      Terms of Service, Privacy Policy, Refund and Cancellation Policy
favicon.ico                     16/32/48px icon made from assets/img/favicon.svg
404.html                        branded not-found page with links to popular pages (root-relative paths)
thanks/                         thank-you page for visitors who send the form with JavaScript off (noindex)
.well-known/security.txt        where to report a security problem (renew Expires every year, next by 2027-12-15)
assets/css/site.css             all styles and design tokens
assets/js/config.js             owner settings (form and business email are set)
assets/js/main.js               settings, menu, reveals, the project form
assets/fonts/                   self-hosted fonts + OFL.txt
assets/img/                     favicon, touch icon, Open Graph image, case study screenshots
_headers                        caching + security headers (Netlify, Cloudflare Workers)
wrangler.toml                   Cloudflare Worker + Static Assets config
worker.js                       www → bare-domain, /work/ and trailing-slash redirects, then static assets
.assetsignore                   keeps tests, scripts, README and similar off the live site
robots.txt, sitemap.xml
scripts/set-domain.sh           switches every absolute URL to the real domain
tests/                          Playwright + axe-core suite
```

If you change the one-line inline script in a page's `<head>`, update its `sha256-` hash in `_headers`. The CSP test will fail until you do.

## Credits

- **Case study screenshots:** taken from the Legendary Detailing site; photography is Legendary Detailing's own.
- **Typefaces:** Bricolage Grotesque (The Bricolage Grotesque Project Authors) and JetBrains Mono (The JetBrains Mono Project Authors), both SIL OFL 1.1.
