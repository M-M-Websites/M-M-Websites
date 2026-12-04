# AVO Advertising: website preview

Preview URL: https://mnmwebsitesforyou.com/clients/avo-advertising/

A five-page site for AVO Advertising: Home, Services, Pricing, About and Contact, plus a 404 page.

## What's on it

- **3D hero.** A live three.js scene based on the logo's orbit: chrome and neon rings, satellites
  riding them, the AV mark floating in the middle and a starfield behind.
  - It follows the cursor, spins when dragged with a mouse (with inertia) and drifts as you scroll.
  - It needs a real GPU. Reduced motion, Save-Data, slow connections and software-only WebGL keep a
    still frame of the same scene, which is also the image shown before the 3D loads.
  - Testing tip: add `?force3d` to the home page URL to run the 3D scene on a machine that has no GPU.
- **Higgsfield reel.** A looping video of the chrome humanoid behind "Where creativity meets technology".
  It plays on tablets and desktops only; phones get the still.
- **Services.** Four 3D-tilt service cards with glare, each leading to its section on the Services page.
- **Individual services ("Create More. Spend Smarter.").** One card per service with name, price,
  description and a "Request this" button that pre-fills the contact form (item, service and message).
  Shown on Home and Pricing, with price lists in the AI Video and Graphics sections of the Services page.
  - Single Graphic / Poster: $7.99. 3-Pack Graphic Bundle: $19.99.
  - Single AI Video (0–30 Seconds): $20. Single AI Video (31–60 Seconds): $35. 3-Video Pack (Any Length): $115.
  - Prices live in `MENU` in `scripts/build.py`; change them there and rebuild.
- **Bundles.** Both bundles at the exact prices AVO gave, plus a comparison table and an FAQ.
  - AVO Bundle: $350 annual fee plus $65.00 a month.
  - AVO Signature Bundle: $700 annual fee plus $89.99 a month.
- **Project form.** Name, email, business, website, services, bundle, message and consent. It
  validates inline, has a honeypot against spam bots, and the Pricing and Services buttons pre-fill it.
- **Effects.** Scroll progress bar, scroll reveals and a services marquee. All motion respects reduced motion.
- **SEO.**
  - Unique titles and descriptions, canonical URLs, and Open Graph tags with a 1200×630 share image.
  - Structured data: ProfessionalService with both bundle offers, plus Breadcrumb and FAQPage.
  - sitemap.xml, robots.txt and llms.txt. Preview mode sets noindex.

### Assets

- **From AVO:** the camera studio, chrome humanoid and billboard images, the AV mark and the robot
  mascot logo. The logos had their white backgrounds removed, and the mark was recolored white for
  the dark theme.
- **Made with Higgsfield:**
  - a humanoid key visual, animated into the reel loop
  - a design studio image
  - a web app image

## Files

- `scripts/build.py` writes every page from one set of facts. Run
  `python3 clients/avo-advertising/scripts/build.py` from the repo root.
- `assets/css/site.css` and `assets/js/main.js` handle the page behavior.
- `assets/js/hero3d.js` is the 3D hero. three.js r170 is vendored in `assets/vendor/` (MIT license).
- `assets/js/config.js` holds the form settings.
- `tests/site.test.cjs` is the end-to-end suite (31 tests). It covers:
  - every page under the production CSP
  - real WebGL rendering and cursor response
  - axe accessibility checks
  - overflow at 5 widths, links, images and tap targets
  - SEO tags and price accuracy
  - checks for invented claims
  - the form, preview mode and live mode (intercepted)

Run the tests:

```
cd clients/avo-advertising/tests && NODE_PATH=/opt/node-tools/node_modules node site.test.cjs
```

## Going live (only after AVO agrees)

1. **Form.** In `assets/js/config.js`, set `formAction: 'https://formsubmit.co/avoadvertisement@yahoo.com'`.
   The first real request makes FormSubmit email AVO an "Activate Form" link; click it once.
2. **Domain.** In `scripts/build.py`, set `SITE_URL` to the new domain and `PREVIEW = False`, then
   rebuild and submit the sitemap in Search Console.

## Still needed from AVO

- [ ] What each bundle includes. The site shows prices only, and says AVO will confirm what each
      bundle covers.
- [ ] Whether the annual fee and the monthly fee are both charged together, from the first month.
- [ ] Owner or team names and photos, if they want an About section about the people.
- [ ] Real work samples: videos, graphics, campaigns or web apps to show in a portfolio section.
- [ ] A city or state, if they want local search. Right now the site only says "United States".
- [ ] A phone number, social media links and any business hours, if they want them listed.
- [ ] A payment or checkout link for the bundles, if they want people to sign up online.
- [ ] A domain name. A custom email on that domain would look more professional than Yahoo.
