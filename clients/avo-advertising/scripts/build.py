#!/usr/bin/env python3
"""Builds the AVO Advertising website preview.

Run:  python3 clients/avo-advertising/scripts/build.py

Every page is written from the facts below, so a change to a price or the email
happens in one place. PREVIEW = True adds noindex and a robots.txt that blocks
crawlers; set PREVIEW = False and change SITE_URL when the site gets its own domain.
"""
import json, os, html

PREVIEW = False
SITE_URL = 'https://avoad.com/'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LASTMOD = '2026-12-04'

B = {
    'name': 'AVO Advertising',
    'short': 'AVO',
    'email': 'avoadvertisement@yahoo.com',
    'country': 'United States',
    'tagline': 'Think Bigger. Create Smarter. Grow Further.',
}
BUNDLES = [  # key, name, annual, monthly, featured, line
    ('avo', 'AVO Bundle', '350', '65.00', False, 'A strong start for businesses getting their brand in front of more people.'),
    ('signature', 'AVO Signature Bundle', '700', '89.99', True, 'AVO’s signature package, for brands ready to go further.'),
]
PRICE_HEAD = 'Create More. Spend Smarter.'
PRICE_INTRO = 'AVO Advertising provides flexible digital content solutions designed to help businesses build their brand, attract customers, and strengthen their online presence.'
MENU = [  # category key, title, icon key, items: (key, name, price shown, price number, description, note)
    ('graphics', 'Graphic Design & Promotional Posters', 'graphics', [
        ('graphic-single', 'Single Graphic / Poster', '$7.99', '7.99',
         'A professionally designed graphic tailored to your brand, business, event, or promotional needs. Perfect for social media posts, advertisements, announcements, and product promotions.', ''),
        ('graphic-3pack', '3-Pack Graphic Bundle', '$19.99', '19.99',
         'Three custom-designed graphics created to help your business maintain a consistent and engaging online presence. Ideal for promotions, social media campaigns, announcements, and marketing content.', 'Works out to about $6.66 per graphic'),
    ]),
    ('video', 'AI Video Production', 'video', [
        ('video-30', 'Single AI Video (0–30 Seconds)', '$20', '20.00',
         'A short-form AI-generated promotional video designed to capture attention and communicate your message. Great for social media advertisements, product highlights, business promotions, and brand awareness.', ''),
        ('video-60', 'Single AI Video (31–60 Seconds)', '$35', '35.00',
         'A longer AI-generated video that provides additional time to showcase your products, services, or business story. Ideal for promotional campaigns, advertisements, storytelling, and detailed product or service presentations.', ''),
        ('video-3pack', '3-Video Pack (Any Length)', '$115', '115.00',
         'A package featuring three professionally produced AI-generated videos. Choose any video length between 0 and 60 seconds for each video. Perfect for businesses looking to create multiple promotional videos, maintain consistent content, and expand their digital marketing presence.', 'Mix any lengths, up to 60 seconds each'),
    ]),
]
ITEMS = [i for c in MENU for i in c[3]]
SERVICES = [  # slug, title, short, image, alt, long paragraphs, what-you-get bullets
    ('video', 'AI-powered video production', 'Video that stops the scroll, made faster with AI.', 'studio',
     'A cinema camera in a dark studio with the AVO logo glowing on the wall and an edit on screen.',
     ['Video is how most people meet a brand now. AVO uses AI-powered tools alongside real production craft to make videos that look polished and get your message across in seconds.',
      'Use them on your website, in ads and across social media, so every place people find you tells the same story.'],
     ['Promo and brand videos', 'Short videos for social media', 'Video for ads and your website']),
    ('graphics', 'Eye-catching graphics', 'Graphics that make people look twice.', 'design',
     'A design studio monitor filled with bold, colorful brand graphics and a drawing tablet on the desk.',
     ['First impressions happen fast. AVO designs graphics that look sharp, match your brand and make people stop and pay attention.',
      'From social posts to flyers and banners, your brand looks like one confident business everywhere.'],
     ['Social media graphics', 'Flyers, banners and promo art', 'Brand visuals that stay consistent']),
    ('promo', 'Custom promotional content', 'Campaigns built around your business.', 'billboard',
     'A glowing AVO Digital Solutions sign on a glass tower at dusk.',
     ['Every business has something worth promoting. AVO creates custom promotional content around your offers, launches and events so the right people hear about them.',
      'It is made for your audience and your goals, not pulled from a template.'],
     ['Launch and offer campaigns', 'Event and seasonal promotions', 'Content for ads and social media']),
    ('web', 'Web application development', 'Websites and web apps that work as hard as you do.', 'webapp',
     'A laptop and phone showing a sleek dark web app dashboard with blue and violet charts.',
     ['Your website is where interest turns into business. AVO builds websites and web applications that look modern, load fast and make it easy for customers to take the next step.',
      'Need something custom, like a booking flow or a customer portal? AVO can build that too.'],
     ['Business websites', 'Custom web applications', 'Mobile-friendly design']),
]
FAQ = [
    ('What does AVO do?', 'AVO helps businesses build a brand that gets noticed, builds trust and drives growth, with AI-powered video production, eye-catching graphics, custom promotional content and web application development.'),
    ('How much is a single graphic or AI video?', 'A single graphic or poster is $7.99, and a 3-pack of graphics is $19.99. A single AI video is $20 for up to 30 seconds or $35 for 31 to 60 seconds, and a 3-video pack of any length is $115.'),
    ('How much do the bundles cost?', 'The AVO Bundle is a $350 annual fee plus $65.00 a month. The AVO Signature Bundle is a $700 annual fee plus $89.99 a month.'),
    ('Which bundle is right for me?', 'Tell AVO about your business and what you want to achieve. AVO will recommend the bundle that fits and confirm exactly what it covers before you start.'),
    ('Where is AVO based?', 'AVO is based in the United States.'),
    ('How do I get started?', 'Send a message with the form on the contact page, or email avoadvertisement@yahoo.com, and AVO will get back to you.'),
]

# ---------------------------------------------------------------- helpers
ARROW = '<svg class="i" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
MAIL_I = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.5 6.5h17v11h-17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'
CHECK_I = '<svg class="i" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m4.5 10.5 3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
PIN_I = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>'
SVC_ICON = {
    'video': '<path d="M3.5 7h11v10h-11z M14.5 10.5l6-3.5v10l-6-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    'graphics': '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.9 1.4-1.9-.5-1.2.3-2.3 1.6-2.3h1.7a3.8 3.8 0 0 0 3.8-3.8c0-5-3.8-9-8.5-9z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7.8" cy="11" r="1.3" fill="currentColor"/><circle cx="10.5" cy="7.3" r="1.3" fill="currentColor"/><circle cx="15" cy="7.8" r="1.3" fill="currentColor"/>',
    'promo': '<path d="M4 10v4l3 .5L9 20h2.5l-1-5 9.5 3V6L8 9.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    'web': '<path d="M3.5 5h17v11h-17z M8 20h8 M12 16v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m9.5 8.5-2 2 2 2 M14.5 8.5l2 2-2 2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
}
def icon(k): return f'<svg class="svc-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{SVC_ICON[k]}</svg>'

IMG = {  # name: (widths, w, h)
    'studio': ([614], 614, 414), 'brandart': ([632], 632, 404), 'billboard': ([632], 632, 414),
    'design': ([480, 960], 960, 645), 'webapp': ([480, 960], 960, 645), 'humanoid': ([768, 1344], 1344, 752),
}
def img(p, name, alt, sizes, eager=False, cls=''):
    ws, w, h = IMG[name]
    src = f'{p}assets/img/{name}-{ws[-1]}.webp'
    srcset = ', '.join(f'{p}assets/img/{name}-{x}.webp {x}w' for x in ws)
    lazy = ' fetchpriority="high"' if eager else ' loading="lazy" decoding="async"'
    c = f' class="{cls}"' if cls else ''
    return f'<img{c} src="{src}" srcset="{srcset}" sizes="{sizes}" width="{w}" height="{h}"{lazy} alt="{html.escape(alt)}">'

def org_ld():
    return {
        '@context': 'https://schema.org', '@type': 'ProfessionalService', '@id': SITE_URL + '#business',
        'name': B['name'], 'alternateName': 'AVO', 'url': SITE_URL, 'email': B['email'],
        'slogan': B['tagline'],
        'logo': SITE_URL + 'assets/img/logo-mascot-560.webp', 'image': SITE_URL + 'assets/img/og-image.jpg',
        'description': 'AVO helps businesses build a brand that gets noticed, builds trust and drives growth, with AI-powered video production, eye-catching graphics, custom promotional content and web application development.',
        'address': {'@type': 'PostalAddress', 'addressCountry': 'US'},
        'areaServed': {'@type': 'Country', 'name': 'United States'},
        'knowsAbout': [s[1] for s in SERVICES],
        'makesOffer': [{'@type': 'Offer', 'name': n, 'priceCurrency': 'USD', 'price': m, 'url': SITE_URL + 'pricing/',
                        'priceSpecification': [
                            {'@type': 'UnitPriceSpecification', 'price': a, 'priceCurrency': 'USD', 'name': 'Annual fee', 'billingDuration': 'P1Y', 'unitCode': 'ANN'},
                            {'@type': 'UnitPriceSpecification', 'price': m, 'priceCurrency': 'USD', 'name': 'Monthly fee', 'billingDuration': 'P1M', 'unitCode': 'MON'}]}
                       for k, n, a, m, f, l in BUNDLES] + [
                      {'@type': 'Offer', 'name': it[1], 'price': it[3], 'priceCurrency': 'USD', 'description': it[4], 'url': SITE_URL + 'pricing/#item-' + it[0]} for it in ITEMS],
    }

def crumbs_ld(name, path):
    return {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Home', 'item': SITE_URL},
        {'@type': 'ListItem', 'position': 2, 'name': name, 'item': SITE_URL + path}]}

def faq_ld(items):
    return {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in items]}

def head(p, path, title, desc, ld, module=False, preload_img=None):
    lds = '\n'.join(f'  <script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in ld)
    robots = '  <meta name="robots" content="noindex, nofollow">\n' if PREVIEW else ''
    mod = f'\n  <script type="module" src="{p}assets/js/hero3d.js"></script>' if module else ''
    pre = f'\n  <link rel="preload" as="image" href="{p}assets/img/{preload_img}" fetchpriority="high">' if preload_img else ''
    return f'''<!doctype html>
<html lang="en-US" class="no-js">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{html.escape(title)}</title>
  <meta name="description" content="{html.escape(desc)}">
{robots}  <link rel="canonical" href="{SITE_URL}{path}">
  <meta name="theme-color" content="#05070F">
  <meta name="color-scheme" content="dark">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{B['name']}">
  <meta property="og:title" content="{html.escape(title)}">
  <meta property="og:description" content="{html.escape(desc)}">
  <meta property="og:url" content="{SITE_URL}{path}">
  <meta property="og:image" content="{SITE_URL}assets/img/og-image.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="AVO Advertising. Think Bigger. Create Smarter. Grow Further.">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="{p}assets/img/favicon-48.png" sizes="48x48" type="image/png">
  <link rel="apple-touch-icon" href="{p}assets/img/apple-touch-icon.png">
  <link rel="preload" href="{p}assets/fonts/unbounded-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="{p}assets/fonts/instrument-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>{pre}
  <link rel="stylesheet" href="{p}assets/css/site.css">
  <script src="{p}assets/js/config.js" defer></script>
  <script src="{p}assets/js/main.js" defer></script>{mod}
{lds}
</head>'''

NAV = [('services/', 'Services'), ('pricing/', 'Pricing'), ('about/', 'About'), ('contact/', 'Contact')]
def header(p, current):
    links = ''.join(f'<li><a href="{p}{h}"{" aria-current=\"page\"" if h == current else ""}>{t}</a></li>' for h, t in NAV)
    return f'''<body>
  <a class="skip" href="#main">Skip to content</a>
  <div class="progress" aria-hidden="true"><span class="progress__bar"></span></div>
  <header class="top">
    <div class="wrap top__bar">
      <a class="brand" href="{p}" aria-label="AVO Advertising, home"><img class="brand__mark" src="{p}assets/img/mark-light-160.png" width="80" height="50" alt=""><span class="brand__name">AVO<span> Advertising</span></span></a>
      <nav class="nav" aria-label="Main">
        <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="nav-list" hidden><span class="nav__bars" aria-hidden="true"></span><span class="nav__word">Menu</span></button>
        <ul class="nav__list" id="nav-list">{links}</ul>
      </nav>
      <a class="btn btn--glow btn--sm top__cta" href="{p}contact/">Start a project</a>
    </div>
  </header>
  <main id="main">'''

def footer(p):
    svc = ''.join(f'<li><a href="{p}services/#{s[0]}">{s[1]}</a></li>' for s in SERVICES)
    return f'''  </main>
  <footer class="foot">
    <div class="wrap foot__grid">
      <div class="foot__brand">
        <a class="brand" href="{p}" aria-label="AVO Advertising, home"><img class="brand__mark" src="{p}assets/img/mark-light-160.png" width="80" height="50" alt="" loading="lazy"><span class="brand__name">AVO<span> Advertising</span></span></a>
        <p class="foot__tag">Think Bigger. Create Smarter. Grow Further.</p>
      </div>
      <div>
        <h2 class="foot__h">Services</h2>
        <ul class="foot__list">{svc}</ul>
      </div>
      <div>
        <h2 class="foot__h">AVO</h2>
        <ul class="foot__list"><li><a href="{p}pricing/">Bundles and pricing</a></li><li><a href="{p}about/">About AVO</a></li><li><a href="{p}contact/">Contact</a></li><li><a href="mailto:{B['email']}">{B['email']}</a></li><li class="foot__muted">Based in the United States</li></ul>
      </div>
    </div>
    <div class="wrap foot__base">
      <p>© <span data-year>2026</span> AVO Advertising. All rights reserved.</p>
      <p>Website by <a href="https://mnmwebsitesforyou.com/">M&amp;M Websites</a>.</p>
    </div>
  </footer>
</body>
</html>
'''

def cta_band(p, title='Ready to stand out?', text='Tell AVO what you’re building. You’ll hear back with ideas and the bundle that fits.'):
    return f'''
    <section class="band" aria-labelledby="band-title">
      <div class="band__orbit" aria-hidden="true"><span></span><span></span></div>
      <div class="wrap band__in reveal">
        <h2 id="band-title">{title}</h2>
        <p>{text}</p>
        <div class="band__actions"><a class="btn btn--glow btn--lg" href="{p}contact/">Start a project{ARROW}</a><a class="btn btn--line btn--lg" href="mailto:{B['email']}">{MAIL_I}Email AVO</a></div>
      </div>
    </section>'''

def bundle_cards(p, h='h3'):
    out = []
    for k, n, a, m, f, l in BUNDLES:
        badge = '<p class="bundle__badge">Signature</p>' if f else ''
        out.append(f'''<article class="bundle tilt{' bundle--feat' if f else ''} reveal" id="bundle-{k}">
          <div class="bundle__glare" aria-hidden="true"></div>
          {badge}<{h} class="bundle__name">{n}</{h}>
          <p class="bundle__line">{l}</p>
          <p class="bundle__price"><span class="bundle__cur">$</span><strong>{m}</strong><span class="bundle__per">a month</span></p>
          <p class="bundle__annual">plus a <strong>${a}</strong> annual fee</p>
          <a class="btn {'btn--glow' if f else 'btn--line'} btn--wide" href="{p}contact/?bundle={k}#start">Get the {n.replace('AVO Signature', 'Signature')}{ARROW}</a>
        </article>''')
    return '\n        '.join(out)

def price_menu(p):
    cats = []
    for ck, ct, ic, items in MENU:
        cards = ''.join(f'''
            <li class="price tilt reveal" id="item-{k}">
              <span class="bundle__glare" aria-hidden="true"></span>
              <h4 class="price__name">{html.escape(n)}</h4>
              <p class="price__amt">{pr}</p>
              {f'<p class="price__note">{note}</p>' if note else ''}
              <p class="price__desc">{html.escape(d)}</p>
              <a class="btn {'btn--glow' if 'pack' in k else 'btn--line'} btn--wide" href="{p}contact/?item={k}#start">Request this<span class="vh">: {html.escape(n)}, {pr}</span>{ARROW}</a>
            </li>''' for k, n, pr, num, d, note in items)
        cats.append(f'''
        <div class="menu-cat" id="{ck}-prices">
          <h3 class="menu-cat__title reveal">{icon(ic)}{ct}</h3>
          <ul class="menu-grid menu-grid--{len(items)}">{cards}
          </ul>
        </div>''')
    return f'''
    <section class="section section--menu" id="prices" aria-labelledby="prices-title">
      <div class="wrap">
        <div class="head head--center reveal">
          <p class="kicker">Individual services</p>
          <h2 id="prices-title">{PRICE_HEAD}</h2>
          <p>{PRICE_INTRO}</p>
        </div>{''.join(cats)}
        <p class="menu__more reveal">Want something bigger, like a campaign or a website? <a class="link" href="{p}contact/">Tell AVO about it{ARROW}</a></p>
      </div>
    </section>'''

def faq_block(items):
    qs = ''.join(f'<details class="qa"><summary>{html.escape(q)}</summary><div class="qa__body"><p>{html.escape(a)}</p></div></details>' for q, a in items)
    return f'''
    <section class="section" id="faq" aria-labelledby="faq-title">
      <div class="wrap faq">
        <h2 id="faq-title" class="reveal">Questions</h2>
        <div class="faq__list reveal">{qs}</div>
      </div>
    </section>'''

def form(p):
    svc_opts = ''.join(f'<label class="chip"><input type="checkbox" name="services" value="{s[1]}"><span>{s[1]}</span></label>' for s in SERVICES)
    item_opts = ''.join(f'<optgroup label="{ct}">' + ''.join(f'<option value="{n} ({pr})" data-key="{k}">{n} · {pr}</option>' for k, n, pr, num, d, note in items) + '</optgroup>' for ck, ct, ic, items in MENU)
    bun_opts = ''.join(f'<option value="{n}" data-key="{k}">{n} (${m}/mo + ${a}/yr)</option>' for k, n, a, m, f, l in BUNDLES)
    return f'''
        <form class="qform" id="start-form" method="post" novalidate aria-labelledby="start-title">
          <p class="qform__fine">Fields marked <span class="req" aria-hidden="true">*</span> are required.</p>
          <input type="text" name="_honey" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
          <input type="hidden" name="_subject" value="New project request from the AVO website">
          <input type="hidden" name="_template" value="table">
          <div class="row row--2">
            <div class="field"><label for="f-name">Your name <span class="req" aria-hidden="true">*</span></label>
              <input id="f-name" name="name" type="text" autocomplete="name" required aria-describedby="f-name-err"><p class="err" id="f-name-err" hidden></p></div>
            <div class="field"><label for="f-email">Email <span class="req" aria-hidden="true">*</span></label>
              <input id="f-email" name="email" type="email" autocomplete="email" spellcheck="false" required aria-describedby="f-email-err"><p class="err" id="f-email-err" hidden></p></div>
          </div>
          <div class="row row--2">
            <div class="field"><label for="f-biz">Business name <span class="opt">(optional)</span></label>
              <input id="f-biz" name="business" type="text" autocomplete="organization"></div>
            <div class="field"><label for="f-web">Current website <span class="opt">(optional)</span></label>
              <input id="f-web" name="website" type="text" inputmode="url" autocomplete="url" spellcheck="false" placeholder="yourbusiness.com"></div>
          </div>
          <fieldset class="field chips"><legend>What can AVO help with? <span class="opt">(pick any)</span></legend><div class="chips__grid">{svc_opts}</div></fieldset>
          <div class="field"><label for="f-bundle">Bundle <span class="opt">(optional)</span></label>
            <select id="f-bundle" name="bundle"><option value="">Not sure yet</option>{bun_opts}</select></div>
          <div class="field"><label for="f-item">Individual service <span class="opt">(optional)</span></label>
            <select id="f-item" name="order"><option value="">None</option>{item_opts}</select></div>
          <div class="field"><label for="f-msg">Tell AVO about your project <span class="req" aria-hidden="true">*</span></label>
            <textarea id="f-msg" name="message" rows="5" required aria-describedby="f-msg-err" placeholder="What does your business do, and what would you like to create?"></textarea><p class="err" id="f-msg-err" hidden></p></div>
          <label class="consent"><input type="checkbox" name="consent" id="f-consent" value="Yes" required aria-describedby="f-consent-err"><span>It’s OK for AVO to email me about this request. <span class="req" aria-hidden="true">*</span></span></label>
          <p class="err" id="f-consent-err" hidden></p>
          <button class="btn btn--glow btn--wide btn--lg" type="submit" id="f-submit">Send my project request{ARROW}</button>
          <p class="qform__status" id="f-status" role="status" aria-live="polite" tabindex="-1" hidden></p>
          <noscript><p class="qform__fine">This form needs JavaScript. Email <a href="mailto:{B['email']}">{B['email']}</a> instead.</p></noscript>
        </form>
        <div class="sent" id="f-sent" tabindex="-1" hidden>
          <p class="sent__badge">{CHECK_I}Request received</p>
          <h3 class="sent__title">Thanks<span id="sent-name"></span>. AVO will be in touch.</h3>
          <p>You’ll get a reply at the email address you gave. Can’t wait? Email <a href="mailto:{B['email']}">{B['email']}</a>.</p>
          <div class="sent__demo" id="sent-demo" hidden>
            <p class="sent__demo-label">Preview mode · this is the request AVO receives</p>
            <div class="inbox" id="inbox"></div>
          </div>
          <button class="btn btn--line" type="button" id="f-again">Send another request</button>
        </div>'''

# ---------------------------------------------------------------- pages
def write(rel, s):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f: f.write(s)

def home():
    p = ''
    svc_cards = '\n'.join(f'''          <li class="svc tilt reveal">
            <a class="svc__link" href="services/#{s[0]}">
              <span class="svc__media">{img(p, s[3], s[4], "(min-width: 1100px) 290px, (min-width: 700px) 45vw, 92vw")}</span>
              <span class="svc__body">{icon(s[0])}<span class="svc__title">{s[1]}</span><span class="svc__text">{s[2]}</span><span class="svc__more">Explore{ARROW}</span></span>
              <span class="svc__glare" aria-hidden="true"></span>
            </a>
          </li>''' for s in SERVICES)
    words = ''.join(f'<span>{w}</span>' for w in ['AI video', 'Graphics', 'Promotional content', 'Web apps', 'Brand growth', 'AI video', 'Graphics', 'Promotional content', 'Web apps', 'Brand growth'])
    s = head(p, '', 'AVO Advertising | AI Video, Graphics, Promo Content & Web Apps',
             'AVO turns bold ideas into digital experiences: AI-powered video, eye-catching graphics, custom promotional content and web apps that help businesses grow.',
             [org_ld()], module=True) + header(p, '') + f'''

    <section class="hero" aria-labelledby="hero-title">
      <div class="hero__stage" aria-hidden="true">
        <div class="hero__glow"></div>
        <img class="hero__still" src="assets/img/hero-still-1200.webp" srcset="assets/img/hero-still-700.webp 700w, assets/img/hero-still-1200.webp 1200w" sizes="(min-width: 960px) 60vw, 100vw" width="1200" height="900" alt="" fetchpriority="high">
        <canvas class="hero__canvas" id="hero-canvas"></canvas>
      </div>
      <div class="wrap hero__in">
        <p class="hero__eyebrow"><span class="dot" aria-hidden="true"></span>AI video · Graphics · Promo content · Web apps</p>
        <h1 class="hero__title" id="hero-title"><span class="hero__line">Think bigger.</span> <span class="hero__line">Create smarter.</span> <span class="hero__line hero__line--grad">Grow further.</span></h1>
        <p class="hero__sub">AVO is where bold ideas become powerful digital experiences. We help businesses build a brand that gets noticed, builds trust and drives growth.</p>
        <div class="hero__actions">
          <a class="btn btn--glow btn--lg" href="contact/">Start a project{ARROW}</a>
          <a class="btn btn--line btn--lg" href="pricing/">See the bundles</a>
        </div>
        <p class="hero__hint" aria-hidden="true">Move your cursor to steer the orbit</p>
      </div>
    </section>

    <div class="marquee" aria-hidden="true"><div class="marquee__track">{words}</div></div>

    <section class="reel" aria-labelledby="reel-title">
      <div class="reel__media" aria-hidden="true">
        <video class="reel__video" muted loop playsinline preload="none" width="1280" height="720" data-src-webm="assets/video/reel.webm" data-src-mp4="assets/video/reel.mp4"></video>
        {img(p, 'humanoid', '', '100vw', cls='reel__poster')}
        <div class="reel__shade"></div>
      </div>
      <div class="wrap reel__in">
        <p class="kicker reveal">About AVO</p>
        <h2 class="reel__title reveal" id="reel-title">Where creativity meets technology</h2>
        <p class="reel__text reveal">Through innovative technology and creative solutions, AVO makes it easier for businesses to stand out, compete and thrive in today’s fast-moving digital world.</p>
        <p class="reel__text reveal">We’re not just creating digital content. We’re helping brands unlock their potential, connect with their audiences and turn possibilities into progress.</p>
        <a class="btn btn--line reveal" href="about/">More about AVO{ARROW}</a>
      </div>
    </section>

    <section class="section" id="services" aria-labelledby="svc-title">
      <div class="wrap">
        <div class="head reveal">
          <p class="kicker">What we make</p>
          <h2 id="svc-title">Everything your brand needs to make a lasting impression</h2>
        </div>
        <ul class="svc-grid">
{svc_cards}
        </ul>
      </div>
    </section>

{price_menu(p)}

    <section class="section section--steps" aria-labelledby="steps-title">
      <div class="wrap">
        <div class="head reveal">
          <p class="kicker">How it works</p>
          <h2 id="steps-title">From bold idea to real progress</h2>
        </div>
        <ol class="steps">
          <li class="step reveal"><span class="step__n">01</span><h3>Share your vision</h3><p>Tell AVO about your business, your audience and what you want people to feel.</p></li>
          <li class="step reveal"><span class="step__n">02</span><h3>AVO creates</h3><p>Video, graphics, promotions or a web app, built around your brand and goals.</p></li>
          <li class="step reveal"><span class="step__n">03</span><h3>You stand out</h3><p>Launch it everywhere your customers are, and keep growing with a bundle that fits.</p></li>
        </ol>
      </div>
    </section>

    <section class="section section--bundles" id="bundles" aria-labelledby="bundles-title">
      <div class="wrap">
        <div class="head head--center reveal">
          <p class="kicker">Monthly bundles</p>
          <h2 id="bundles-title">Or grow with a bundle</h2>
          <p>Each bundle is an annual fee plus a monthly fee. Tell AVO what you need and it will confirm exactly what your bundle covers.</p>
        </div>
        <div class="bundles">
        {bundle_cards(p)}
        </div>
        <p class="bundles__more reveal"><a class="link" href="pricing/">Compare the bundles and read the FAQ{ARROW}</a></p>
      </div>
    </section>

    <section class="section" aria-labelledby="mascot-title">
      <div class="wrap meet">
        <div class="meet__card tilt reveal"><img src="assets/img/logo-mascot-560.webp" width="553" height="402" alt="The AVO Advertising logo: a smiling robot mascot with headphones peeking over a blue orbit around the letters AV." loading="lazy"></div>
        <div class="meet__copy reveal">
          <p class="kicker">Meet AVO</p>
          <h2 id="mascot-title">Bold ideas, made into powerful digital experiences</h2>
          <p>We help businesses turn their vision into a brand that gets noticed, builds trust and drives growth. From AI-powered video production and eye-catching graphics to custom promotional content and web application development, AVO delivers the tools businesses need to make a lasting impression.</p>
          <p class="meet__tag">AVO | Think Bigger. Create Smarter. Grow Further.</p>
        </div>
      </div>
    </section>
''' + cta_band(p) + '\n' + footer(p)
    write('index.html', s)

def mini_prices(slug):
    cat = next((c for c in MENU if c[0] == slug), None)
    if not cat: return ''
    rows = ''.join(f'<li><span>{html.escape(n)}</span><strong>{pr}</strong></li>' for k, n, pr, num, d, note in cat[3])
    return f'<div class="mini"><p class="mini__h">Pricing</p><ul class="mini__list">{rows}</ul><a class="link" href="../pricing/#{slug}-prices">See details and request{ARROW}</a></div>'

def services():
    p = '../'
    blocks = '\n'.join(f'''
    <section class="feature{' feature--flip' if i % 2 else ''}" id="{s[0]}" aria-labelledby="{s[0]}-title">
      <div class="wrap feature__in">
        <div class="feature__media tilt reveal">{img(p, s[3], s[4], "(min-width: 960px) 560px, 92vw")}<span class="svc__glare" aria-hidden="true"></span></div>
        <div class="feature__copy reveal">
          <p class="kicker">{icon(s[0])}0{i+1}</p>
          <h2 id="{s[0]}-title">{s[1]}</h2>
          {''.join(f"<p>{x}</p>" for x in s[5])}
          <ul class="ticks">{''.join(f"<li>{CHECK_I}{x}</li>" for x in s[6])}</ul>
          {mini_prices(s[0])}
          <a class="btn btn--line" href="../contact/?service={s[0]}#start">Ask about {s[1].lower().replace('ai-', 'AI-')}{ARROW}</a>
        </div>
      </div>
    </section>''' for i, s in enumerate(SERVICES))
    s = head(p, 'services/', 'Services | AI Video, Graphics, Promotions & Web Apps | AVO',
             'AI-powered video production, eye-catching graphics, custom promotional content and web application development from AVO Advertising.',
             [org_ld(), crumbs_ld('Services', 'services/')]) + header(p, 'services/') + f'''
    <section class="phero" aria-labelledby="page-title">
      <div class="phero__orbit" aria-hidden="true"><span></span><span></span></div>
      <div class="wrap phero__in">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="../">Home</a><span aria-hidden="true">/</span><span aria-current="page">Services</span></nav>
        <h1 id="page-title">Services built to get you noticed</h1>
        <p class="phero__sub">Four ways AVO helps your business stand out, compete and grow.</p>
        <ul class="jump">{''.join(f'<li><a href="#{x[0]}">{icon(x[0])}{x[1]}</a></li>' for x in SERVICES)}</ul>
      </div>
    </section>
{blocks}
''' + cta_band(p, 'Not sure where to start?', 'Tell AVO about your business and get a recommendation for the services and bundle that fit.') + '\n' + footer(p)
    write('services/index.html', s)

def pricing():
    p = '../'
    rows = [('Annual fee', '$350', '$700'), ('Monthly fee', '$65.00', '$89.99')]
    table = ''.join(f'<tr><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>' for a, b, c in rows)
    s = head(p, 'pricing/', 'Pricing | Graphics, AI Videos & Bundles | AVO Advertising',
             'AVO Advertising pricing: graphics from $7.99, AI videos from $20, and monthly bundles from $65.00 a month plus an annual fee.',
             [org_ld(), crumbs_ld('Pricing', 'pricing/'), faq_ld(FAQ)]) + header(p, 'pricing/') + f'''
    <section class="phero" aria-labelledby="page-title">
      <div class="phero__orbit" aria-hidden="true"><span></span><span></span></div>
      <div class="wrap phero__in">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="../">Home</a><span aria-hidden="true">/</span><span aria-current="page">Pricing</span></nav>
        <h1 id="page-title">Pricing</h1>
        <p class="phero__sub">Order a single graphic or AI video, or grow with a monthly bundle. Every price is right here.</p>
        <ul class="jump"><li><a href="#graphics-prices">{icon('graphics')}Graphics</a></li><li><a href="#video-prices">{icon('video')}AI videos</a></li><li><a href="#bundles">{icon('promo')}Monthly bundles</a></li></ul>
      </div>
    </section>
{price_menu(p)}

    <section class="section section--bundles" id="bundles" aria-labelledby="b-title">
      <div class="wrap">
        <div class="head head--center reveal">
          <p class="kicker">Monthly bundles</p>
          <h2 id="b-title">Grow with a bundle</h2>
          <p>Each bundle is an annual fee plus a monthly fee. Tell AVO what you need and it will confirm exactly what your bundle covers.</p>
        </div>
        <div class="bundles">
        {bundle_cards(p)}
        </div>
        <div class="compare reveal">
          <table class="compare__table">
            <caption>Bundle prices at a glance</caption>
            <thead><tr><th scope="col"><span class="vh">Fee</span></th><th scope="col">AVO Bundle</th><th scope="col">AVO Signature Bundle</th></tr></thead>
            <tbody>{table}</tbody>
          </table>
          <p class="compare__note">Every bundle is built around AVO’s services: AI-powered video, graphics, promotional content and web applications. Tell AVO what you need and it will confirm exactly what your bundle covers before you start.</p>
        </div>
      </div>
    </section>
''' + faq_block(FAQ) + cta_band(p, 'Not sure what to pick?', 'Send a quick message and AVO will help you choose the right service or bundle.') + '\n' + footer(p)
    write('pricing/index.html', s)

def about():
    p = '../'
    s = head(p, 'about/', 'About AVO | Where Creativity Meets Technology',
             'AVO is where bold ideas become powerful digital experiences, helping businesses build a brand that gets noticed, builds trust and drives growth.',
             [org_ld(), crumbs_ld('About', 'about/')]) + header(p, 'about/') + f'''
    <section class="phero phero--art" aria-labelledby="page-title">
      <div class="phero__art" aria-hidden="true">{img(p, 'brandart', '', '100vw', eager=True)}</div>
      <div class="wrap phero__in">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="../">Home</a><span aria-hidden="true">/</span><span aria-current="page">About</span></nav>
        <h1 id="page-title">About AVO</h1>
        <p class="phero__sub">Where bold ideas become powerful digital experiences.</p>
      </div>
    </section>

    <section class="section" aria-labelledby="story-title">
      <div class="wrap story">
        <div class="story__copy reveal">
          <h2 id="story-title">Helping brands turn possibilities into progress</h2>
          <p>AVO helps businesses turn their vision into a brand that gets noticed, builds trust and drives growth. Through innovative technology and creative solutions, we make it easier for businesses to stand out, compete and thrive in today’s fast-moving digital world.</p>
          <p>From AI-powered video production and eye-catching graphics to custom promotional content and web application development, AVO delivers the tools businesses need to make a lasting impression.</p>
          <p>We’re not just creating digital content. We’re helping brands unlock their potential, connect with their audiences and turn possibilities into progress.</p>
        </div>
        <aside class="story__card tilt reveal" aria-label="AVO at a glance">
          <img src="../assets/img/logo-mascot-560.webp" width="553" height="402" alt="The AVO Advertising logo with its robot mascot." loading="lazy">
          <dl class="facts">
            <div><dt>Name</dt><dd>AVO Advertising</dd></div>
            <div><dt>Based in</dt><dd>{PIN_I}United States</dd></div>
            <div><dt>Email</dt><dd><a href="mailto:{B['email']}">{B['email']}</a></dd></div>
          </dl>
        </aside>
      </div>
    </section>

    <section class="section section--steps" aria-labelledby="motto-title">
      <div class="wrap">
        <h2 id="motto-title" class="head reveal">Think bigger. Create smarter. Grow further.</h2>
        <ol class="steps">
          <li class="step reveal"><span class="step__n">01</span><h3>Think bigger</h3><p>Bold ideas are where every great brand starts. AVO helps you see what your business could be.</p></li>
          <li class="step reveal"><span class="step__n">02</span><h3>Create smarter</h3><p>Innovative technology and creative craft, working together, so your content looks great and gets made faster.</p></li>
          <li class="step reveal"><span class="step__n">03</span><h3>Grow further</h3><p>Content and websites made to connect with your audience and keep your business moving forward.</p></li>
        </ol>
      </div>
    </section>
''' + cta_band(p) + '\n' + footer(p)
    write('about/index.html', s)

def contact():
    p = '../'
    s = head(p, 'contact/', 'Contact AVO | Start Your Project',
             'Tell AVO about your business and project. Order a graphic or AI video, ask about a bundle or a project, or email avoadvertisement@yahoo.com.',
             [org_ld(), crumbs_ld('Contact', 'contact/')]) + header(p, 'contact/') + f'''
    <section class="phero phero--short" aria-labelledby="page-title">
      <div class="phero__orbit" aria-hidden="true"><span></span><span></span></div>
      <div class="wrap phero__in">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="../">Home</a><span aria-hidden="true">/</span><span aria-current="page">Contact</span></nav>
        <h1 id="page-title">Let’s build something bold</h1>
        <p class="phero__sub">Tell AVO what you have in mind. You’ll hear back by email.</p>
      </div>
    </section>

    <section class="section section--form" id="start" aria-labelledby="start-title">
      <div class="wrap contact">
        <div class="contact__side reveal">
          <h2 id="start-title">Start a project</h2>
          <p>Share a few details and AVO will reply with ideas and the bundle that fits your goals.</p>
          <ul class="ways">
            <li><span class="ways__i">{MAIL_I}</span><span><strong>Email</strong><a href="mailto:{B['email']}">{B['email']}</a></span></li>
            <li><span class="ways__i">{PIN_I}</span><span><strong>Based in</strong>United States</span></li>
          </ul>
          <div class="contact__bundles">
            <p class="contact__h">Individual services</p>
            <ul>{''.join(f'<li><span>{n}</span><span>{pr}</span></li>' for k, n, pr, num, d, note in ITEMS)}</ul>
            <p class="contact__h">Bundles</p>
            <ul>{''.join(f'<li><span>{n}</span><span>${m}/mo + ${a}/yr</span></li>' for k, n, a, m, f, l in BUNDLES)}</ul>
          </div>
        </div>
        <div class="contact__form reveal">{form(p)}
        </div>
      </div>
    </section>
''' + footer(p)
    write('contact/index.html', s)

def notfound():
    p = './'
    s = head(p, '404.html', 'Page not found | AVO Advertising', 'This page could not be found. Head back to the AVO Advertising home page.', [org_ld()]).replace(
        f'<link rel="canonical" href="{SITE_URL}404.html">\n', '') + header(p, '') + f'''
    <section class="nf">
      <div class="phero__orbit" aria-hidden="true"><span></span><span></span></div>
      <div class="wrap nf__in">
        <p class="nf__code" aria-hidden="true">404</p>
        <h1>This page drifted out of orbit</h1>
        <p>The page you’re looking for isn’t here. Try one of these instead.</p>
        <div class="hero__actions"><a class="btn btn--glow" href="./">Back to home{ARROW}</a><a class="btn btn--line" href="./contact/">Start a project</a></div>
      </div>
    </section>
''' + footer(p)
    write('404.html', s)

def seo_files():
    pages = ['', 'services/', 'pricing/', 'about/', 'contact/']
    urls = ''.join(f'  <url>\n    <loc>{SITE_URL}{x}</loc>\n    <lastmod>{LASTMOD}</lastmod>\n  </url>\n' for x in pages)
    write('sitemap.xml', f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n')
    if PREVIEW:
        rb = f'# Preview: keep crawlers out until launch. At launch set PREVIEW = False in scripts/build.py.\nUser-agent: *\nDisallow: /\n\nSitemap: {SITE_URL}sitemap.xml\n'
    else:
        rb = f'User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n'
    write('robots.txt', rb)
    svc = '\n'.join(f'- {s[1]}: {SITE_URL}services/#{s[0]}' for s in SERVICES)
    items = '\n'.join(f'- {n}: {pr}. {d}' for k, n, pr, num, d, note in ITEMS)
    bun = '\n'.join(f'- {n}: ${a} annual fee plus ${m} a month' for k, n, a, m, f, l in BUNDLES)
    write('llms.txt', f'''# AVO Advertising

> AVO is where bold ideas become powerful digital experiences. AVO helps businesses build a brand that gets noticed, builds trust and drives growth. Based in the United States. Email: {B['email']}.

## Services
{svc}

## Individual services
{items}

## Bundles
{bun}

## Pages
- Home: {SITE_URL}
- Services: {SITE_URL}services/
- Bundles and pricing: {SITE_URL}pricing/
- About: {SITE_URL}about/
- Contact: {SITE_URL}contact/
''')

if __name__ == '__main__':
    home(); services(); pricing(); about(); contact(); notfound(); seo_files()
    print('built 5 pages + 404, sitemap, robots, llms')
