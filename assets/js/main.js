/* M&M Websites: interactions
   - applies the owner's settings from config.js (contact links and socials)
   - mobile menu, sticky header state, scroll reveals
   - "Start a project" form: validation and sending through FormSubmit,
     or an honest "not connected yet" state when no form email is set. */
(function () {
  'use strict';

  // The inline script in <head> goes back to the no-JavaScript page if this file doesn't get as far as "ready" (below).
  var root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');

  // config.js didn't load (a dropped connection)? Use the address the form itself posts to, so requests still reach us.
  var formAction = document.querySelector('#project-form');
  var formTo = formAction && /^https:\/\/formsubmit\.co\/([^\s/?#@]+@[^\s/?#]+)$/.exec(formAction.getAttribute('action') || '');
  var raw = window.MM_CONFIG || (formTo ? { formEmail: formTo[1], businessEmail: formTo[1] } : {});
  var str = function (v) { return typeof v === 'string' ? v.trim() : ''; };
  var CFG = {
    formEmail: str(raw.formEmail),
    businessEmail: str(raw.businessEmail),
    phone: str(raw.phone).replace(/[^\d+]/g, ''),
    phoneDisplay: str(raw.phoneDisplay),
    bookingUrl: /^https:\/\//i.test(str(raw.bookingUrl)) ? str(raw.bookingUrl) : '',
    social: raw.social && typeof raw.social === 'object' ? raw.social : {},
  };
  if (!CFG.phoneDisplay) CFG.phoneDisplay = CFG.phone;

  var SOCIAL_NAMES = { instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', tiktok: 'TikTok', x: 'X', youtube: 'YouTube', googleBusiness: 'Google Business Profile' };
  var socials = Object.keys(SOCIAL_NAMES).map(function (k) {
    var url = str(CFG.social[k]);
    return /^https:\/\//i.test(url) ? { name: SOCIAL_NAMES[k], url: url } : null;
  }).filter(Boolean);

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var el = function (tag, attrs, text) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text) n.textContent = text;
    return n;
  };

  /* ---------- contact methods: only the ones that are set ---------- */
  /** @type {Array<{ key?: string, label: string, href: string, external?: boolean }>} */
  var contacts = [];
  if (CFG.bookingUrl) contacts.push({ key: 'booking', label: 'Book a call', href: CFG.bookingUrl, external: true });
  if (CFG.phone) contacts.push({ key: 'phone', label: 'Call ' + CFG.phoneDisplay, href: 'tel:' + CFG.phone });
  if (CFG.businessEmail) contacts.push({ key: 'email', label: CFG.businessEmail, href: 'mailto:' + CFG.businessEmail + '?subject=' + encodeURIComponent('Website project') });

  contacts.forEach(function (c) {
    var li = $('[data-contact="' + c.key + '"]');
    if (!li) return;
    var a = $('a', li);
    a.href = c.href;
    a.textContent = c.label;
    if (c.external) { a.target = '_blank'; a.rel = 'noopener'; }
    li.hidden = false;
  });
  if (contacts.length && $('#direct')) $('#direct').hidden = false;

  var footerLinks = $('#footer-links');
  if (footerLinks && (contacts.length || socials.length)) {
    contacts.concat(socials.map(function (s) { return { label: s.name, href: s.url, external: true }; })).forEach(function (c) {
      var li = el('li');
      var a = el('a', { href: c.href }, c.label);
      if (c.external) { a.target = '_blank'; a.rel = 'noopener'; }
      li.appendChild(a);
      footerLinks.appendChild(li);
    });
    $('#footer-contact').hidden = false;
  }

  /* Add confirmed details to the structured data, never invented ones */
  var ld = $('#org-jsonld');
  if (ld && (CFG.businessEmail || CFG.phone || socials.length)) {
    try {
      var data = JSON.parse(ld.textContent);
      if (CFG.businessEmail) data.email = CFG.businessEmail;
      if (CFG.phone) data.telephone = CFG.phone;
      if (socials.length) data.sameAs = socials.map(function (s) { return s.url; });
      ld.textContent = JSON.stringify(data);
    } catch (e) { /* leave the static data as it is */ }
  }

  /* ---------- case study screenshots: tap to see full size (a native <dialog>; without JavaScript they stay as they are) ---------- */
  var shots = $$('.cs-figure img');
  if (shots.length && typeof HTMLDialogElement === 'function') {
    var viewer = el('dialog', { 'class': 'viewer', 'aria-label': 'Screenshot, full size' });
    var vImg = el('img', { 'class': 'viewer__img', alt: '' });
    var vCap = el('p', { 'class': 'viewer__cap' });
    var vClose = el('button', { type: 'button', 'class': 'viewer__close' }, 'Close');
    var vPan = el('div', { 'class': 'viewer__pan' });
    var vHint = el('p', { 'class': 'viewer__hint' }, 'Swipe the picture to look around.');
    viewer.append(vClose, vPan, vHint, vCap);
    // bigger than the screen: say so, and let the keyboard scroll it
    var fitPan = function () {
      var scrolls = vPan.scrollWidth > vPan.clientWidth + 1 || vPan.scrollHeight > vPan.clientHeight + 1;
      vHint.hidden = !scrolls;
      if (scrolls) { vPan.tabIndex = 0; vPan.setAttribute('role', 'region'); vPan.setAttribute('aria-label', 'Screenshot, scroll to look around'); }
      else { vPan.removeAttribute('tabindex'); vPan.removeAttribute('role'); vPan.removeAttribute('aria-label'); }
    };
    vImg.addEventListener('load', function () { vImg.classList.toggle('is-wide', vImg.naturalWidth > vImg.naturalHeight); fitPan(); });
    // sizes can settle a frame later (or change when the phone is turned), so watch them instead of measuring once
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { if (viewer.open) fitPan(); }); ro.observe(vPan); ro.observe(vImg); }
    document.body.appendChild(viewer);
    var lastTrigger = null;
    var largest = function (img) {
      var best = { w: 0, url: img.currentSrc || img.src };
      (img.getAttribute('srcset') || '').split(',').forEach(function (part) {
        var m = /^\s*(\S+)\s+(\d+)w\s*$/.exec(part);
        if (m && +m[2] > best.w) best = { w: +m[2], url: m[1] };
      });
      return new URL(best.url, location.href).href;
    };
    shots.forEach(function (img) {
      var btn = el('button', { type: 'button', 'class': 'shot-zoom' });
      btn.setAttribute('aria-label', 'View full size: ' + img.alt);
      img.parentNode.insertBefore(btn, img);
      btn.appendChild(img);
      btn.addEventListener('click', function () {
        lastTrigger = btn;
        vImg.src = largest(img);
        vImg.alt = img.alt;
        vHint.hidden = true;
        vPan.appendChild(vImg);
        var cap = img.closest('figure') && $('figcaption', img.closest('figure'));
        vCap.textContent = cap ? cap.textContent.trim() : '';
        vCap.hidden = !vCap.textContent;
        viewer.showModal();
        vPan.scrollTop = 0; vPan.scrollLeft = 0;
        vClose.focus();
      });
    });
    vClose.addEventListener('click', function () { viewer.close(); });
    viewer.addEventListener('click', function (e) { if (e.target === viewer) viewer.close(); }); // tap outside the picture
    viewer.addEventListener('close', function () { vImg.remove(); vImg.removeAttribute('src'); if (lastTrigger) lastTrigger.focus(); });
  }

  /* ---------- FAQ: "Copy link" on each answer, for sharing one answer by text or email ---------- */
  $$('.qa[id]').forEach(function (item) {
    var body = $('.qa__body', item);
    if (!body) return;
    var b = el('button', { type: 'button', 'class': 'linkbtn qa__copy' }, 'Copy link to this answer');
    b.addEventListener('click', function () {
      var url = location.origin + location.pathname + '#' + item.id;
      var ok = function () { toast('Link copied'); };
      var fail = function () { toast('Couldn\u2019t copy. The link is ' + url); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, fail);
      else fail();
    });
    body.after(b);
  });

  /* ---------- printing: every FAQ answer prints open, then goes back to how it was ---------- */
  var printOpened = [];
  window.addEventListener('beforeprint', function () {
    printOpened = $$('details:not([open])');
    printOpened.forEach(function (d) { d.open = true; });
  });
  window.addEventListener('afterprint', function () {
    printOpened.forEach(function (d) { d.open = false; });
    printOpened = [];
  });

  /* ---------- year ---------- */
  var year = $('#year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ---------- header ---------- */
  var masthead = $('.masthead');
  var onScroll = function () { if (masthead) masthead.classList.toggle('is-stuck', window.scrollY > 8); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var toggle = $('.nav__toggle');
  var navList = $('#nav-list');
  if (toggle && navList) {
    toggle.hidden = false;
    var setOpen = function (open, returnFocus) {
      toggle.setAttribute('aria-expanded', String(open));
      navList.classList.toggle('is-open', open);
      if (!open && returnFocus) toggle.focus();
    };
    toggle.addEventListener('click', function () { setOpen(toggle.getAttribute('aria-expanded') !== 'true'); });
    $$('a', navList).forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') setOpen(false, true);
    });
    document.addEventListener('click', function (e) {
      if (toggle.getAttribute('aria-expanded') === 'true' && !e.target.closest('.nav')) setOpen(false);
    });
    // tabbing past the last link: close, or what is focused next sits hidden behind the open menu
    navList.parentNode.addEventListener('focusout', function (e) {
      if (toggle.getAttribute('aria-expanded') === 'true' && e.relatedTarget && !navList.parentNode.contains(e.relatedTarget)) setOpen(false);
    });
  }

  /* ---------- reveals ---------- */
  var revealables = $$('.reveal, .steps');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    revealables.forEach(function (n) { io.observe(n); });
  } else {
    revealables.forEach(function (n) { n.classList.add('is-in'); });
  }
  root.classList.add('ready'); // the menu and hidden-until-scrolled content are in this script's hands now

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- screenshots: drop the loading shimmer once each image arrives ---------- */
  $$('.shot img, .cs-figure img').forEach(function (img) {
    var done = function () { img.classList.add('is-loaded'); };
    if (img.complete && img.naturalWidth) done();
    else { img.addEventListener('load', done); img.addEventListener('error', done); }
  });

  /* ---------- policy pages: print or save as PDF (the button only shows when JavaScript can print) ---------- */
  $$('[data-print]').forEach(function (b) {
    if (typeof window.print !== 'function') return;
    var box = b.closest('[hidden]'); if (box) box.hidden = false;
    b.addEventListener('click', function () { window.print(); });
  });

  /* ---------- FAQ: show or hide every answer at once ---------- */
  var faqAll = $('#faq-all');
  if (faqAll) {
    var qas = $$('#faq-list .qa');
    var syncAll = function () {
      var allOpen = qas.every(function (d) { return d.open; });
      faqAll.setAttribute('aria-expanded', String(allOpen));
      faqAll.textContent = allOpen ? 'Hide all answers' : 'Show all answers';
    };
    faqAll.parentNode.hidden = false;
    faqAll.addEventListener('click', function () {
      var open = faqAll.getAttribute('aria-expanded') !== 'true';
      qas.forEach(function (d) { d.open = open; });
      syncAll();
    });
    qas.forEach(function (d) { d.addEventListener('toggle', syncAll); });
  }

  /* ---------- nav: mark the section in view ---------- */
  var navLinks = $$('#nav-list a[href^="#"]');
  if (navLinks.length && 'IntersectionObserver' in window) {
    var byId = {};
    navLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var link = byId[en.target.id];
        if (!link) return;
        if (en.isIntersecting) {
          navLinks.forEach(function (a) { a.removeAttribute('aria-current'); });
          link.setAttribute('aria-current', 'true');
        } else if (link.getAttribute('aria-current')) {
          link.removeAttribute('aria-current');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(byId).forEach(function (id) { var sec = document.getElementById(id); if (sec) spy.observe(sec); });
  }

  /* ---------- phone action dock: after the hero, out of the way of pricing, the form and the footer ---------- */
  var dock = $('#dock');
  var hero = $('.hero');
  if (dock && hero && 'IntersectionObserver' in window) {
    var state = { pastHero: false, blocked: {} };
    var update = function () {
      var blocked = Object.keys(state.blocked).some(function (k) { return state.blocked[k]; });
      dock.classList.toggle('is-shown', state.pastHero && !blocked);
    };
    new IntersectionObserver(function (entries) {
      state.pastHero = !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0;
      update();
    }).observe(hero);
    var bo = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { state.blocked[en.target.id || 'footer'] = en.isIntersecting; });
      update();
    });
    ['#pricing', '#start', '.footer'].forEach(function (sel) { var b = $(sel); if (b) bo.observe(b); });
  }

  /* ---------- toast: short confirmations; pauses while hovered ---------- */
  var toastEl = $('#toast');
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    var arm = function () { clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.hidden = true; }, 5000); };
    toastEl.onmouseenter = function () { clearTimeout(toastTimer); };
    toastEl.onmouseleave = arm;
    arm();
  }
  var copyBtn = $('#copy-email');
  if (copyBtn && CFG.businessEmail) {
    copyBtn.addEventListener('click', function () {
      var ok = function () { toast('Email address copied'); };
      var fail = function () { toast('Couldn\u2019t copy. The address is ' + CFG.businessEmail); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CFG.businessEmail).then(ok, fail);
      else fail();
    });
  } else if (copyBtn) {
    copyBtn.hidden = true;
  }

  /* ---------- FAQ deep links: /#faq-own opens that answer, so one question can be shared ---------- */
  function openFaqFromHash() {
    var id = decodeURIComponent((location.hash || '').slice(1));
    if (!/^faq-[a-z-]+$/.test(id)) return;
    var item = /** @type {HTMLDetailsElement | null} */ (document.getElementById(id));
    if (!item || !item.classList.contains('qa')) return;
    item.open = true;
    item.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    var sum = $('summary', item); if (sum) sum.focus({ preventScroll: true });
  }
  openFaqFromHash();
  window.addEventListener('hashchange', openFaqFromHash);

  /* ---------- prefetch other pages when a visitor shows intent (hover or touch), so they open instantly ---------- */
  var saveData = navigator.connection && navigator.connection.saveData;
  if (!saveData) {
    var prefetched = {};
    var prefetch = function (a) {
      if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return;
      var u;
      try { u = new URL(a.href, location.href); } catch (e) { return; }
      if (u.origin !== location.origin || u.pathname === location.pathname || /\.[a-z0-9]+$/i.test(u.pathname)) return;
      var key = u.origin + u.pathname;
      if (prefetched[key]) return;
      prefetched[key] = true;
      var l = document.createElement('link');
      l.rel = 'prefetch'; l.href = key;
      document.head.appendChild(l);
    };
    document.addEventListener('pointerover', function (e) { if (e.pointerType !== 'touch') prefetch(e.target.closest && e.target.closest('a[href]')); }, { passive: true });
    document.addEventListener('touchstart', function (e) { prefetch(e.target.closest && e.target.closest('a[href]')); }, { passive: true });
    document.addEventListener('focusin', function (e) { prefetch(e.target.closest && e.target.closest('a[href]')); });
  }

  /* ---------- Start a project form ---------- */
  var form = $('#project-form');
  if (!form) return;

  form.noValidate = true;
  var submit = $('#f-submit');
  var status = $('#form-status');
  var connected = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(CFG.formEmail) || /^[a-z0-9]{16,}$/i.test(CFG.formEmail);
  form.setAttribute('data-connected', String(connected));
  submit.disabled = false;

  if (!connected) {
    var offline = $('#form-offline');
    offline.hidden = false;
    if (contacts.length) $('.formcard__offline-alt', offline).hidden = false;
    submit.textContent = 'Check my details';
    submit.setAttribute('aria-describedby', 'form-offline');
  }

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var fields = {
    name: { input: $('#f-name'), err: $('#f-name-err'), check: function (v) { return v ? '' : 'Please enter your name.'; } },
    business: { input: $('#f-business'), err: $('#f-business-err'), check: function (v) { return v ? '' : 'Please enter your business name.'; } },
    email: { input: $('#f-email'), err: $('#f-email-err'), check: function (v) {
      if (!v) return 'Please enter your email so we can reply.';
      return EMAIL_RE.test(v) ? '' : 'That email doesn’t look right. Check for a typo, like a missing @ or dot.';
    } },
    website: { input: $('#f-website'), err: $('#f-website-err'), check: function (v) {
      if (!v) return '';
      return /^(https?:\/\/)?[^\s/$.?#]+\.[^\s]{2,}$/i.test(v) ? '' : 'Enter a web address like yourbusiness.com, or leave this empty.';
    } },
  };
  var needsSet = $('.choices', form);
  var needsErr = $('#f-needs-err');

  function showError(f, msg) {
    f.input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    f.err.textContent = msg;
    f.err.hidden = !msg;
  }
  function validateField(key) {
    var f = fields[key];
    var msg = f.check(f.input.value.trim());
    showError(f, msg);
    return !msg;
  }
  function validateNeeds() {
    var ok = $$('input[name="needs"]:checked', form).length > 0;
    needsSet.setAttribute('aria-invalid', ok ? 'false' : 'true');
    needsErr.textContent = ok ? '' : 'Pick at least one, or choose “Not sure yet”.';
    needsErr.hidden = ok;
    return ok;
  }

  /* Leaving a field can show or hide a message, which moves everything below it. When the visitor leaves by
     clicking something, that must wait until the click is done, or it lands on whatever moved into its place. */
  var pressing = false;
  var afterPress = [];
  document.addEventListener('pointerdown', function () { pressing = true; }, true);
  ['pointerup', 'pointercancel'].forEach(function (type) {
    window.addEventListener(type, function () {
      setTimeout(function () { pressing = false; afterPress.splice(0).forEach(function (fn) { fn(); }); }, 0); // after the click event
    }, true);
  });
  function whenStill(fn) { if (pressing) afterPress.push(fn); else fn(); }

  Object.keys(fields).forEach(function (key) {
    var f = fields[key];
    f.input.addEventListener('blur', function () { whenStill(function () { if (f.input.value.trim() || f.input.getAttribute('aria-invalid') === 'true') validateField(key); }); });
    // autofill and password managers can fill a field without any typing: the error goes as soon as the value is right
    f.input.addEventListener('change', function () { whenStill(function () { if (f.input.getAttribute('aria-invalid') === 'true') validateField(key); }); });
    var timer = null;
    f.input.addEventListener('input', function () {
      if (f.input.getAttribute('aria-invalid') !== 'true') return;
      clearTimeout(timer);
      timer = setTimeout(function () { whenStill(function () { validateField(key); }); }, 250); // debounced, so errors don't flicker per keystroke
    });
  });
  $$('input[name="needs"]', form).forEach(function (c) {
    c.addEventListener('change', function () { if (needsSet.getAttribute('aria-invalid') === 'true') validateNeeds(); });
  });

  /* Message length: a quiet counter that appears near the limit */
  var msgInput = $('#f-message');
  var msgCount = $('#f-message-count');
  function updateCount() {
    if (!msgInput || !msgCount) return;
    var max = Number(msgInput.getAttribute('maxlength')) || 4000;
    var left = max - msgInput.value.length;
    msgCount.hidden = left > max * 0.15;
    msgCount.textContent = left === 1 ? '1 character left' : left + ' characters left';
    msgCount.classList.toggle('is-out', left <= 0);
  }
  if (msgInput) { msgInput.addEventListener('input', updateCount); updateCount(); }

  /* Email typo hint: offers the likely intended address (a common provider) with a one-tap fix, so replies don't bounce */
  var TYPO_DOMAINS = {
    'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com',
    'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmali.com': 'gmail.com',
    'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yhoo.com': 'yahoo.com',
    'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com',
    'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com', 'outlook.con': 'outlook.com',
    'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'icoud.com': 'icloud.com', 'icloud.con': 'icloud.com',
    'aol.co': 'aol.com', 'aol.con': 'aol.com',
  };
  var emailHint = $('#f-email-hint');
  function emailSuggestion(v) {
    var m = /^([^\s@]+)@([^\s@]+)$/.exec(v.trim().toLowerCase());
    return m && TYPO_DOMAINS[m[2]] ? m[1] + '@' + TYPO_DOMAINS[m[2]] : '';
  }
  function updateEmailHint() {
    if (!emailHint) return;
    var fix = emailSuggestion(fields.email.input.value);
    emailHint.textContent = '';
    emailHint.hidden = !fix;
    if (!fix) return;
    var b = el('button', { type: 'button', 'class': 'linkbtn' }, 'Use ' + fix);
    b.addEventListener('click', function () {
      fields.email.input.value = fix;
      updateEmailHint();
      validateField('email');
      saveDraft();
      fields.email.input.focus();
    });
    emailHint.append('Did you mean ' + fix + '? ', b);
  }
  fields.email.input.addEventListener('blur', function () { whenStill(updateEmailHint); });
  fields.email.input.addEventListener('input', function () { if (emailHint && !emailHint.hidden) updateEmailHint(); });

  /* Saved draft: what a visitor types survives a reload or a trip to another page in the same tab.
     It stays in this browser tab only (sessionStorage), is never sent anywhere, and is cleared once sent. */
  var DRAFT_KEY = 'mm-project-draft';
  var DRAFT_FIELDS = ['name', 'business', 'email', 'phone', 'website', 'message'];
  var store = null;
  try { store = window.sessionStorage; store.setItem('mm-test', '1'); store.removeItem('mm-test'); } catch (e) { store = null; }
  function saveDraft() {
    if (!store) return;
    var d = {};
    DRAFT_FIELDS.forEach(function (n) { var i = form.elements[n]; if (i && i.value.trim()) d[n] = i.value; });
    var needs = $$('input[name="needs"]:checked', form).map(function (c) { return c.value; });
    if (needs.length) d.needs = needs;
    var t = $('input[name="timeline"]:checked', form); if (t) d.timeline = t.value;
    try { if (Object.keys(d).length) store.setItem(DRAFT_KEY, JSON.stringify(d)); else store.removeItem(DRAFT_KEY); } catch (e) { /* storage full or blocked: nothing to do */ }
  }
  function clearDraft() { if (store) { try { store.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ } } }
  var restoredNote = $('#form-restored');
  (function restoreDraft() {
    if (!store) return;
    var d;
    try { d = JSON.parse(store.getItem(DRAFT_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') return;
    var any = false;
    DRAFT_FIELDS.forEach(function (n) { var i = form.elements[n]; if (i && typeof d[n] === 'string' && !i.value) { i.value = d[n]; any = true; } });
    if (Array.isArray(d.needs)) $$('input[name="needs"]', form).forEach(function (c) { if (d.needs.indexOf(c.value) > -1) { c.checked = true; any = true; } });
    if (typeof d.timeline === 'string') $$('input[name="timeline"]', form).forEach(function (r) { if (r.value === d.timeline) { r.checked = true; any = true; } });
    if (any && restoredNote) restoredNote.hidden = false;
  })();
  form.addEventListener('input', saveDraft);
  form.addEventListener('change', saveDraft);

  /* Phone keyboards show "Next" on the one-line fields (enterkeyhint). Make Enter do that: move to the
     next field instead of sending a half-filled form. Sending stays on the button. */
  form.addEventListener('keydown', function (e) {
    var t = /** @type {HTMLInputElement} */ (e.target);
    if (e.key !== 'Enter' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (t.tagName !== 'INPUT' || !/^(text|email|tel|url)$/.test(t.type) || t.classList.contains('hp')) return;
    var order = $$('input, select, textarea, button', form).filter(function (n) {
      return n.type !== 'hidden' && !n.classList.contains('hp') && !n.disabled && n.offsetParent !== null;
    });
    var next = order[order.indexOf(t) + 1];
    if (!next) return;
    e.preventDefault();
    next.focus();
  });

  /* A link can say what the visitor came for: links with data-need tick that choice, and ?need=<key>
     (from another page or an email, like /?need=seo#start) does the same on arrival. Only ticks, never unticks. */
  function tickNeed(key) {
    var c = typeof key === 'string' && /^[a-z-]{1,20}$/.test(key) && $('input[name="needs"][data-key="' + key + '"]', form);
    if (!c || c.checked) return;
    c.checked = true;
    saveDraft();
    if (needsSet.getAttribute('aria-invalid') === 'true') validateNeeds();
  }
  try { tickNeed(new URLSearchParams(location.search).get('need')); } catch (e) { /* old browser: nothing to tick */ }
  $$('a[data-need]').forEach(function (a) { a.addEventListener('click', function () { tickNeed(a.getAttribute('data-need')); }); });

  /* Warm up the connection to the form service the first time someone starts the form, so sending is quicker */
  if (connected) {
    form.addEventListener('focusin', function warm() {
      form.removeEventListener('focusin', warm);
      if ($('link[rel="preconnect"][href="https://formsubmit.co"]')) return;
      var l = document.createElement('link'); l.rel = 'preconnect'; l.href = 'https://formsubmit.co'; l.crossOrigin = 'anonymous';
      document.head.appendChild(l);
    });
  }
  var clearBtn = $('#form-clear');
  if (clearBtn) clearBtn.addEventListener('click', function () {
    form.reset();
    clearDraft();
    Object.keys(fields).forEach(function (k) { showError(fields[k], ''); });
    needsSet.setAttribute('aria-invalid', 'false'); needsErr.hidden = true;
    if (emailHint) emailHint.hidden = true;
    restoredNote.hidden = true;
    updateCount();
    fields.name.input.focus();
  });

  function setStatus(kind, nodes) {
    status.className = 'form__status is-' + kind;
    status.textContent = '';
    nodes.forEach(function (n) { status.appendChild(typeof n === 'string' ? document.createTextNode(n) : n); });
    status.hidden = false;
    status.focus();
  }
  function fallbackNodes() {
    if (!contacts.length) return [];
    var nodes = [' You can also reach us directly: '];
    contacts.forEach(function (c, i) {
      var a = el('a', { href: c.href }, c.label);
      if (c.external) { a.target = '_blank'; a.rel = 'noopener'; }
      if (i) nodes.push(i === contacts.length - 1 ? ' or ' : ', ');
      nodes.push(a);
    });
    nodes.push('.');
    return nodes;
  }
  /* an email with everything typed so far, for when the form can't send */
  function emailLink(data, text) {
    var msg = data.message.length > 1200 ? data.message.slice(0, 1200) + '\u2026' : data.message; // some mail apps cut very long links
    var body = 'Name: ' + data.name + '\nBusiness: ' + data.business + '\nEmail: ' + data.email +
      (data.phone ? '\nPhone: ' + data.phone : '') + (data.website ? '\nWebsite: ' + data.website : '') +
      '\nNeeds: ' + data.needs +
      (data.timeline ? '\nTimeline: ' + data.timeline : '') + (msg ? '\n\n' + msg : '');
    return el('a', { href: 'mailto:' + CFG.businessEmail + '?subject=' + encodeURIComponent(data._subject) + '&body=' + encodeURIComponent(body) }, text);
  }
  function payload() {
    var get = function (n) { var i = form.elements[n]; return i ? String(i.value || '').trim() : ''; };
    return {
      name: get('name'),
      business: get('business'),
      email: get('email'),
      phone: get('phone'),
      website: get('website'),
      needs: $$('input[name="needs"]:checked', form).map(function (c) { return c.value; }).join(', '),
      timeline: get('timeline'),
      message: get('message'),
      _subject: 'New project request: ' + get('business'),
      _replyto: get('email'),
      _template: 'table',
      _captcha: 'false',
      _honey: get('_honey'),
    };
  }

  var sending = false;
  var SEND_TIMEOUT_MS = 20000;
  /* after sending: another request, with the contact details kept and the project part empty */
  var again = $('#form-again');
  if (again) again.addEventListener('click', function () {
    $$('input[name="needs"], input[name="timeline"]', form).forEach(function (i) { i.checked = false; });
    form.elements.message.value = '';
    updateCount();
    status.hidden = true;
    $('#form-done').hidden = true;
    form.hidden = false;
    $('input[name="needs"]', form).focus();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return;

    var firstBad = null;
    Object.keys(fields).forEach(function (key) { if (!validateField(key) && !firstBad) firstBad = fields[key].input; });
    if (!validateNeeds() && !firstBad) firstBad = $('input[name="needs"]', form);
    var summary = $('#form-summary'); // for screen readers: how much there is to fix, not only the first field
    if (summary) {
      var toFix = Object.keys(fields).filter(function (k) { return fields[k].input.getAttribute('aria-invalid') === 'true'; }).map(function (k) { return $('label[for="' + fields[k].input.id + '"]', form).firstChild.textContent.trim(); });
      if (needsSet.getAttribute('aria-invalid') === 'true') toFix.push('What do you need?');
      summary.textContent = toFix.length ? 'Not sent yet. ' + toFix.length + (toFix.length === 1 ? ' field needs' : ' fields need') + ' fixing: ' + toFix.join(', ') : '';
    }
    if (firstBad) {
      status.hidden = true;
      firstBad.focus();
      var target = firstBad.closest('.field') || firstBad;
      if (!reduceMotion) {
        target.classList.toggle('shake', false);
        void target.offsetWidth; // restart the animation
        target.classList.add('shake');
      }
      return;
    }

    var data = payload();
    if (data._honey) { // the hidden anti-spam field: usually a bot, but a browser's autofill can touch it too
      form.elements._honey.value = '';
      setStatus('warn', ['Not sent yet: something, often a browser’s autofill, filled in a hidden anti-spam field. We’ve cleared it, so please press Send again.'].concat(fallbackNodes()));
      return;
    }

    if (!connected) {
      var nodes = ['Not sent. This form isn’t connected to an inbox yet, so your details stayed on this page and nothing was sent.'];
      if (CFG.businessEmail) {
        nodes.push(' ', emailLink(data, 'Send these details by email instead'), '.');
      } else {
        nodes = nodes.concat(fallbackNodes());
      }
      setStatus('warn', nodes);
      return;
    }

    if (navigator.onLine === false) {
      setStatus('warn', ['You seem to be offline, so nothing was sent. Your details are still here: press Send again once you\u2019re connected.'].concat(fallbackNodes()));
      return;
    }

    sending = true;
    var label = submit.textContent;
    submit.disabled = true;
    submit.classList.add('is-loading');
    submit.textContent = 'Sending\u2026';
    form.setAttribute('aria-busy', 'true');
    var slow = setTimeout(function () { submit.textContent = 'Still sending\u2026'; }, 4000);

    var ctrl = window.AbortController ? new AbortController() : null;
    var giveUp = setTimeout(function () { if (ctrl) ctrl.abort(); }, Number(window.MM_SEND_TIMEOUT_MS) || SEND_TIMEOUT_MS); // tests shorten it
    fetch('https://formsubmit.co/ajax/' + encodeURIComponent(CFG.formEmail), {
      signal: ctrl ? ctrl.signal : undefined,
      method: 'POST',
      keepalive: true, // still delivered if the visitor closes the tab or moves on while it's sending
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(data),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok || String(json.success) !== 'true') throw new Error(json.message || 'HTTP ' + res.status);
      });
    }).then(function () {
      clearDraft();
      if (restoredNote) restoredNote.hidden = true;
      var sent = $('#done-summary');
      if (sent) {
        sent.textContent = '';
        [['Name', data.name], ['Business', data.business], ['Email', data.email], ['Phone', data.phone], ['Website', data.website],
          ['What you need', data.needs], ['Timeline', data.timeline],
          ['Message', data.message.length > 280 ? data.message.slice(0, 280) + '…' : data.message]].forEach(function (row) {
          if (!row[1]) return;
          var wrap = el('div');
          wrap.append(el('dt', {}, row[0]), el('dd', {}, row[1]));
          sent.appendChild(wrap);
        });
        sent.hidden = !sent.children.length;
        var sumLabel = $('#done-summary-label'); if (sumLabel) sumLabel.hidden = sent.hidden;
      }
      var done = $('#form-done');
      $('#done-name').textContent = data.name ? ', ' + data.name.split(/\s+/)[0] : '';
      form.hidden = true;
      done.hidden = false;
      done.focus();
    }).catch(function (err) {
      var byEmail = CFG.businessEmail ? [' Or ', emailLink(data, 'email us these details'), ' in one tap.'] : [];
      if (err && err.name === 'AbortError') { // no answer in time: it may or may not have arrived
        setStatus('error', ['This is taking too long, so we can’t tell whether your details arrived. Everything you typed is still here: please press Send again. If we get it twice, that’s fine.'].concat(byEmail, fallbackNodes()));
        return;
      }
      setStatus('error', ['Sorry, your details didn’t send. Nothing is lost: everything you typed is still here, so please try again in a moment.'].concat(byEmail, fallbackNodes()));
    }).then(function () {
      sending = false;
      clearTimeout(slow);
      clearTimeout(giveUp);
      submit.classList.toggle('is-loading', false);
      submit.disabled = false;
      submit.textContent = label;
      form.removeAttribute('aria-busy');
    });
  });
})();
