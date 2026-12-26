# Daily improvement log

Each daily improvement run lists what it changed here, so later runs don't repeat work.

## 2026-12-15

1. The project form works without JavaScript: it posts straight to FormSubmit and lands on a new `thanks/` page (noindex). Before, the form was disabled when JavaScript was off.
2. Form drafts are kept in the browser tab (sessionStorage) across a reload or a visit to another page, with a "Clear the form" button. Drafts are removed once the request sends and never leave the browser.
3. The email field offers a one-tap fix for common typos (gmial.com, yaho.com, hotmial.com, outlok.com, iclod.com and similar).
4. After sending, the confirmation names the address the reply comes from (check spam), and links to pricing and the case study.
5. Each FAQ question has a stable id (`#faq-cost`, `#faq-own`, `#faq-stop` and so on). Opening `/#faq-…` opens and scrolls to that answer, so single answers can be linked from emails.
6. Windows High Contrast (forced colors): chosen chips show in the system highlight colour and the FAQ "+" icon is a real glyph.
7. The 404 page links to popular pages: pricing, the case study, SEO services, the FAQ and Manage billing.
8. Links to other pages are prefetched when a visitor hovers, focuses or touches them, so the case study and policy pages open instantly. Skipped when Save-Data is on.
9. The case study screenshots' `sizes` now match how big they really draw, and new 200px variants mean phones and desktops stop downloading screenshots about twice too large.
10. `.well-known/security.txt` (RFC 9116). `scripts/set-domain.sh` now also rewrites `llms.txt` and `security.txt`.

## 2026-12-16

1. Form resilience: when the visitor is offline the form says so and sends nothing, and a request that hangs gives up after 20 seconds with the usual error. Details are kept either way.
2. The pricing card says what happens after you pay (receipt, Discovery, design review and preview link), all taken from the Process section.
3. "SEO services" leads the header and footer on the case study, Terms, Privacy and Refunds pages, as it does on the home page.
4. Terms, Privacy and Refunds have an "On this page" list of their sections. Navigation only: no legal wording changed.
5. Print: FAQ answers print open, page chrome is hidden, it prints light in dark mode, sections are tighter and the checkout address prints.
6. sitemap.xml dates are current, and a test now fails if a page changes without its `<lastmod>`.
7. ESLint for `assets/js` and the tests (`npm run lint`, also run by `npm test`); fixed an unused import and a stale disable comment.
8. HTML validation (html-validate) of every page in `npm run lint`. The pages were already valid; checkbox groups sharing a name are allowed.
9. Stricter Permissions-Policy: sensors, serial, HID, MIDI, screen capture, wake lock, XR and ad topics are off (bluetooth left out: Chrome doesn't recognise it in this header).
10. `prefers-contrast: more`: muted text, placeholders, field borders and rules get stronger, chips and outline buttons get 2px borders.

## 2026-12-17

1. Case study accuracy: the Legendary Detailing suite was run today and has 29 tests, so "24-test regression suite" now reads "a regression suite of 29 tests (as of December 2026)".
2. Case study screenshots open full size in a native dialog (the largest file in each srcset), closable with Escape, the Close button or a tap outside; focus returns to the screenshot. Without JavaScript they stay plain images.
3. `worker.js` redirects `www.` to the bare domain for any domain (it was hard-coded to mnmwebsitesforyou.com, which `set-domain.sh` doesn't touch), forcing https and keeping path and query. Unit-tested.
4. Each FAQ answer has a "Copy link to this answer" button (uses the ids added on December 15).
5. Form fields tell phone keyboards what to do: Enter shows Next, names and business names start with capitals, email and website have capitals and spellcheck off.
6. `llms.txt` lists every FAQ question with a link to its answer, for AI assistants.
7. The sitemap lists the six case study screenshots (image sitemap), so image search can find the real work.
8. The business JSON-LD has a `contactPoint` (sales, the public email, English, the form address).
9. `Cross-Origin-Resource-Policy: same-origin` in `_headers`. (`upgrade-insecure-requests` was considered and left out: HSTS already covers it and it would break the local CSP tests.)
10. Terms, Privacy and Refunds: every section ends with a "Back to contents" link.

## 2026-12-18

1. New FAQ: "Can I see my site before it goes live?", answered from the Process section (design review, preview link), with its JSON-LD twin and an `llms.txt` link.
2. After sending, the confirmation lists what was sent (name, business, email, phone, website, needs, timeline, message).
3. Every form field has a length limit (name 100, business 120, email 254, phone 30, website 200, message 4,000), and a counter appears in the last 15% of the message limit.
4. Social cards: `og:locale`, `og:image:type` and `twitter:image:alt` on every page that has a card.
5. `site.webmanifest` with 192px, 512px and maskable icons rendered from the favicon, linked from every page.
6. CSP: `frame-src`, `worker-src` and `media-src` are `'none'`, and `manifest-src 'self'` is explicit.
7. A page-weight budget test: 500 KB, 20 requests, 70 KB HTML, 40 KB JS, 75 KB CSS and 150 KB per image, on phones and desktops.
8. Stylelint (correctness rules) runs in `npm run lint`. It found a duplicate rule in the reveal animations; merged into one with the same result.
9. The case study's JSON-LD has `datePublished` (when the page was added, from git) and `dateModified` (kept equal to the sitemap date by a test).
10. Terms, Privacy and Refunds: on screens 1100px and wider the contents sit in a sticky column beside the text (the "Back to contents" links show on phones only).


## 2026-12-19: AVO Advertising added to the portfolio

Michael confirmed AVO Advertising should be featured, and on 2026-12-19 confirmed AVO agreed to be featured. Added the case study at `work/avo-advertising/` (facts from `clients/avo-advertising` only, Lighthouse measured locally, screenshots at 2x), the second project card in Featured work, a sitemap entry with images, and the page to the test routes. Also fixed a regression from Dec 18: `media-src 'none'` in `_headers` blocked the AVO reel video on the `/clients/avo-advertising/` preview; it is now `media-src 'self'`, with a test that fails if `'none'` comes back while client previews ship video.

## 2026-12-19 (daily run)

1. `/work/` (and `/work`) returned 404; it now redirects (301) to the Featured work section. People and crawlers try it because the case study breadcrumbs say Work.
2. Slashless page URLs (`/privacy`, `/terms`, `/work/avo-advertising`) were sent to the slash URL with a temporary 307 by static assets; `worker.js` now makes it a permanent 301, so search engines keep one URL. Unit-tested.
3. Each case study ends with "More work": a screenshot and link to every other case study, before the closing call to action.
4. The 404 and thank-you pages link to both case studies (they only listed Legendary Detailing).
5. The form confirmation's "while you wait" link goes to Featured work (both projects) instead of one case study.
6. New FAQ "Can I see websites you've built?" naming the two real client sites with links to each case study, with its JSON-LD twin and an `llms.txt` link.
7. A portfolio test checks, for every folder in `work/`, the home card, sitemap, `llms.txt`, `PAGES`, the "More work" links, the social card image, the screenshot viewer and the structured-data dates. HTML validation covers `work/*/index.html` automatically. The add-a-project steps in the README and the `index.html` comment are updated.
8. On case study pages the header's "Work" link is marked as the current section (`aria-current`), with the same red underline as the home page's section highlight.
9. Case study social cards carry `article:published_time` and `article:modified_time`, matching the JSON-LD dates (tested).
10. Print check of the pricing card (the idea left from Dec 18): the checkout address printed on top of the button's edge, and the SEO checkout link printed no address. Both now print their address on its own line under the label (tested).

## 2026-12-20

1. The project form's "What do you need?" list has an "SEO optimization" choice. SEO is the lead service, but there was no way to ask for it in the form.
2. Links can pre-tick what a visitor came for: the SEO card has "Questions about SEO first? Tell us about your business", which ticks SEO, and `/?need=seo#start` (or `need=website`) does the same from emails or other pages. Links only tick, never untick, and the choice is kept in the draft.
3. Short links: `/pricing`, `/seo`, `/services`, `/process`, `/faq`, `/contact` and `/start` go to their home page section (301) instead of the 404 page, and `/billing` goes to Manage billing (302). Easy to say on a call or put in an email. Unit-tested.
4. The two "Read the case study" buttons on the home page have unique names for screen readers ("Read the case study: Legendary Detailing"); the visible words come first.
5. `max-image-preview:large` on every indexable page, so Google may show the real screenshots as large previews.
6. The first time someone clicks into the form, the browser connects to FormSubmit early, so pressing Send is quicker. Nothing is sent until they press Send.
7. Workers Logs are on (`[observability]` in `wrangler.toml`), so errors on the live site can be looked up in the Cloudflare dashboard.
8. The web app manifest has shortcuts: Start a project, Pricing, SEO services and the FAQ.
9. Terms, Privacy and Refunds: "Last updated" is a `<time>` element, and each page has WebPage structured data with that date as `dateModified`. No legal wording changed.
10. Case studies show "Published ... · Updated ..." under the introduction, matching their structured data and social card dates (tested).

## 2026-12-21

1. GitHub Actions runs the full suite (lint, HTML validation, Playwright + axe-core) and the asset-stamp check on every push to `main` and on pull requests, so a broken edit shows up as a failed *Tests* check.
2. Long-lived caching: `site.css` and `main.js` are linked with `?v=<hash of the file>` and cached for a year (`immutable`), so the render-blocking stylesheet isn't rechecked on every page view. `scripts/stamp-assets.cjs` updates the links; a test fails if any page is out of date. `config.js` stays rechecked on every visit.
3. Redirects made by `worker.js` (www, short links, trailing slash, billing) carry HSTS, `nosniff` and the referrer policy, which `_headers` doesn't add to them.
4. Policy aliases: `/privacy-policy`, `/tos`, `/terms-of-service`, `/terms-and-conditions`, `/refund-policy`, `/cancellation` and similar redirect to the real pages; short links ignore capitals (`/Pricing`).
5. `npm run lighthouse` checks every page on phone and desktop settings against the CLAUDE.md targets (100 for Accessibility, Best Practices and SEO; Performance at least 90).
6. The email link (when an email is set in `config.js`) opens with the subject "Website project", so messages from the site are easy to spot.
7. iPhones name the home-screen icon "M&M Websites" instead of the long page title (`apple-mobile-web-app-title` on every page).
8. Terms, Privacy and Refunds have a "Print or save as PDF" button (shown only with JavaScript, never printed) so clients can keep a copy. No legal wording changed. Outline buttons now have a transparent background on `<button>` elements too (the browser's grey default showed in dark mode).
9. Scroll reveals on phones and slow screens fade and rise without the blur filter, which is costly to paint on low-end devices. Desktop is unchanged.
10. The FAQ has a "Show all answers" / "Hide all answers" button (with `aria-expanded`), kept in sync when answers are opened one by one.

Follow-up the same day: the first GitHub Actions run used Chromium 159, which no longer knows `browsing-topics` (Chrome retired the Topics API) and logged "Unrecognized feature" from our Permissions-Policy on every page. Removed `browsing-topics=()` from `_headers` (the API it switched off no longer exists), as was done for `bluetooth` on December 16.

## 2026-12-22

1. On phones, the keyboard's "Next" key (Enter) moved nothing and sent the half-filled form, showing errors for fields not reached yet. Enter in a one-line field now moves to the next field; sending stays on the button, and Enter still makes new lines in the message.
2. *Live site* check (`tests/live.cjs`, `.github/workflows/live.yml`): after every push it waits until the live site serves the pushed version, then checks every page, security headers, redirects, every sitemap URL, `security.txt` expiry, both Stripe Payment Links and Manage billing, and a phone browser with no console errors. It also runs every day.
3. IndexNow: after each deploy, the pages that changed are sent to IndexNow search engines (Bing and others) with the key file already in the site root (`scripts/indexnow.cjs`).
4. The *Tests* workflow also runs every Monday, so a new Chrome version that breaks something shows up even in a week without pushes (the `browsing-topics` problem was found this way on December 21, but only because of a push).
5. Type checking: `npm run typecheck` (TypeScript, JavaScript checking) covers `worker.js`, `main.js`, `config.js` and the scripts, and runs in `npm test` and on GitHub. It found two loose spots in the new live check before it ever ran.
6. The `*.workers.dev` backup address sends `X-Robots-Tag: noindex`, so it can't compete with the real domain in search, and still works for troubleshooting.
7. If Cloudflare's static assets can't be reached, the Worker serves a short "We'll be back in a moment" page (503, Retry-After, the public email) instead of a bare error, and logs it to Workers Logs.
8. "Reduce transparency" (macOS, iOS, Windows): the header and phone bar are solid instead of see-through.
9. Structured-data test: every JSON-LD block on every page parses, uses schema.org, names known types, links only https and has no ratings, reviews or the wrong email.
10. `docs/operations.md`: what runs where, what watches it, and step-by-step fixes for a site that won't load, a Stripe link that stops answering, missing project requests, a failed deploy and an expiring `security.txt`.

## 2026-12-23

1. Large text: with the browser's text size doubled, every page scrolled sideways, by up to 580px. Breakpoints are now in `em`, so the layout steps down with the visitor's text size, and long words and buttons wrap. Tested on every page at 150% and 200%, 320px to 1280px (WCAG 1.4.4). Nothing changes at normal text size.
2. SEO copy: "Your business appears for the searches your customers really type... instead of a competitor" and similar lines promised a result, which `CLAUDE.md` rules out. The hero, the SEO section and the FAQ answer (with its JSON-LD twin) now describe the work. A test fails if such a promise comes back. No prices or terms changed.
3. "View full size" on phones showed desktop screenshots smaller than the page did (318px against 358px). They now open at 900px in an area you can swipe or scroll with the keyboard, with a hint.
4. The phone menu scrolls when it is taller than the screen, so the last links can be reached in landscape.
5. The phone bar no longer covers what the keyboard has focused (the last FAQ questions and "Add SEO to my plan" were hidden behind it; WCAG 2.4.11).
6. The form never ignores Send silently: if autofill touches the hidden anti-spam field, it says so, clears it and sends on the next press.
7. A request that times out says "we can't tell whether your details arrived" instead of claiming they didn't.
8. Fix to the December 21 caching: while a deploy spreads, a location with the old file could answer a request for the new version, and the browser would keep it for a year. The Worker now gives the year-long cache only when the version asked for is the one it serves (`asset-versions.js`, written by `scripts/stamp-assets.cjs`).
9. Live site check: every 6 hours instead of daily, because the first daily run on December 23 never started. It also checks links to other sites, warns if avoad.com isn't the version the case study describes, and shows its findings on the run's page.
10. `npm test` runs the suite in up to 4 parallel processes and fails if they don't between them run every test exactly once. The Worker is linted too.

Tried and dropped: preloading the second font. First paint came 0.15 seconds sooner, but the largest content did not, and on a case study it came slightly later.

## 2026-12-24

1. If `main.js` fails to load (a weak signal, a hiccup during a deploy), the page goes back to its no-JavaScript version. Before, 19 blocks of the home page stayed invisible and the phone menu was gone. The inline script in `<head>` does it, so its hash in `_headers` changed.
2. If `config.js` fails to load, the form sends to the address it already posts to and the email link shows. Before, it said "This form isn't connected yet" and showed no way to get in touch.
3. `tests/browsers.cjs`: every page and the main journeys (menu, form, FAQ, screenshot viewer) in WebKit, on an iPhone profile, and Firefox, on GitHub for every push and weekly. Until now everything was only tested in Chromium. Its first run found a bug in every browser: clicking a choice right after typing (while an error went away or a suggestion appeared) could miss, because the form moved by up to 53px mid-click. Messages now wait until the click is done. It also showed Safari drawing only about 46% of frames in the first four seconds of the home page on an iPhone profile; the red-pencil marks now have their own layer, which brings that to 87% (measured on GitHub, three rounds each, without a graphics card).
4. New page `/seo/`: what the SEO plan includes each month, what every website already includes, what we won't promise, the price and the same Stripe link. Facts are from the home page and `CLAUDE.md`. `/seo` used to redirect to the home page section.
5. When a request can't be sent, the message offers "email us these details": one tap opens an email with everything already typed.
6. Printing: text that hadn't scrolled into view printed blurred, and the FAQ answers printed blank, because printing caught their opening animation at the first frame. (The December 16 entry said they print open: they opened, but invisibly.)
7. Case study wording: removed "Any static host can serve it as-is" and "Easy for the owner to keep honest", which suggested a client can move or run the site. The ownership test catches that kind of wording now.
8. Addresses typed with capitals (`/Terms/`) and common guesses (`/about`, `/portfolio`, `/contact-us`...) reach the right page; `/index.html` addresses redirect permanently.
9. `.github` was being published with the site (nothing secret: the repository is public). It is now in `.assetsignore`, a test fails if any file that isn't part of a website would be published, and the live check confirms working files return 404.
10. Every page of the client previews in `clients/` is tested under our own security headers, which once broke a preview's video (December 18).

The timed live check now runs by itself: December 23 at 19:04 UTC and December 24 at 06:17 UTC, both healthy.

## 2026-12-25

1. The hero paragraph shows immediately. It used to fade in, and browsers only counted it as shown once the web font had arrived. On a slow 3G phone the main text now appears after 2.0 seconds instead of 4.5, and on 4G after 1.0 instead of 1.3 (four rounds each, 4x slower processor).
2. The live check notices if FormSubmit is down. Nothing is submitted, so no email is sent. It cannot confirm that requests are accepted: FormSubmit turns automated checks away (403), so a real test request now and then is still needed. It also fails if `config.js` and the form disagree about the address.
3. A request is delivered even if the visitor closes the tab or moves to another page while it is sending (`keepalive`). Tried with a real cross-site request: before, it never arrived.
4. "Send another request" after the confirmation. Before, the form was gone until the page was reloaded. Contact details stay; choices and message are cleared.
5. Fields filled by autofill or a password manager clear their error messages.
6. The SEO page is linked from the SEO answer in the FAQ (and its JSON-LD twin has the same words), the 404 page and the thank-you page. The menu still goes to the home page section.
7. `/seo/` has its own share image (`assets/img/og-seo.jpg`).
8. GitHub Actions use `checkout` and `setup-node` v7 (v4 ran on a retired Node version), and html-validate 11 clears the three package warnings. It also pointed out that `autocapitalize` does nothing on an email field, so that is gone.
9. After a failed Send, screen readers hear how many fields need fixing and which. "Fields marked are required" is read with the missing words "with an asterisk".
10. The footer says "SEO services" in full on tablets; a space-saving rule meant for the header had shortened it to "SEO".

Also fixed: over dark parts of the page, the highlighted menu link had a contrast of only 3.4:1 (light mode) or 4.0:1 (dark mode), because the header is see-through. The header is now 94% solid instead of 80%, and a test checks the worst case in both modes.

Tried and dropped: a slimmer main font (weights under 400 and hinting removed). It saved only 6%.

## 2026-12-26

1. Browsers without `color-mix()` (Safari before 16.2, Chrome before 111) showed no background at all behind the header and the phone bar, so over dark sections their text was unreadable. They now get solid bars. The usual "write an older line first" doesn't work when the newer line contains `var()`.
2. "Based in Georgia, USA" is in every footer, next to the form and in `llms.txt`. Until now it was only in the Terms and Privacy pages.
3. Tabbing past the last link of the phone menu closes it. Before, the next thing focused was hidden behind the open menu (WCAG 2.4.11).
4. The hero phone floats once and then rests; it goes on while the mouse is over it. Motion that starts by itself has to stop within five seconds (WCAG 2.2.2). A test checks every page.
5. Legendary Detailing's Lighthouse scores were undated. Measured again on its current code, three runs: 100 for Performance on desktop and 94 on mobile (the page said 99 and 91), 100 for the rest.
6. The AVO case study said its tests run under "the production Content-Security-Policy". They run under ours; AVO's own Worker doesn't set one. It now says "a strict Content-Security-Policy". "SEO" in both lists of what we built is now "search basics", because the monthly SEO plan is a different thing.
7. Both case studies link to the SEO page where they describe the search groundwork.
8. The red glow behind the hero stays next to the phone on screens wider than about 1500px.
9. The suite takes about 80 seconds instead of 190: the longest test is split per page, and there are two processes per processor, because the tests mostly wait.
10. The GitHub Actions we use are pinned to exact commits, so a changed tag can't bring in different code.

Tried and dropped: loading the main font without preload, or with low priority. Without it, text appears 0.15 to 0.2 seconds sooner, but in the fallback font for longer; low priority changed nothing.
