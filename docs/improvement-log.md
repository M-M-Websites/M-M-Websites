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

Ideas not done yet: add AVO Advertising (live at avoad.com) to Featured work once Michael confirms it's a paying client and the live site is current; a print stylesheet check for the pricing card.
