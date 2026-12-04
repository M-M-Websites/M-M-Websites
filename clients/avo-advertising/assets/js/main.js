/* AVO Advertising: site behaviour. No dependencies. The 3D hero lives in hero3d.js. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.remove('no-js'); root.classList.add('js');
  var CFG = window.AVO_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  $$('[data-year]').forEach(function (el) { el.textContent = String(new Date().getFullYear()); });

  /* ---------- mobile menu ---------- */
  var toggle = $('.nav__toggle'), list = $('#nav-list');
  if (toggle && list) {
    toggle.hidden = false;
    var setOpen = function (open, focusBack) {
      toggle.setAttribute('aria-expanded', String(open));
      list.classList.toggle('is-open', open);
      $$('main, footer').forEach(function (el) { el.inert = open; });
      if (open) { var a = $('a', list); if (a) a.focus(); }
      if (!open && focusBack) toggle.focus();
    };
    toggle.addEventListener('click', function () { setOpen(toggle.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') setOpen(false, true); });
    document.addEventListener('click', function (e) { if (toggle.getAttribute('aria-expanded') === 'true' && !e.target.closest('.nav')) setOpen(false); });
    $$('a', list).forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
    window.addEventListener('resize', function () { if (window.innerWidth >= 900) setOpen(false); });
  }

  /* ---------- scroll progress bar ---------- */
  var bar = $('.progress__bar'), ticking = false;
  var onScroll = function () {
    ticking = false;
    var max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, scrollY / max) : 0).toFixed(4) + ')';
  };
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- scroll reveals ---------- */
  var reveals = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el, i) { el.style.transitionDelay = (i % 3) * 80 + 'ms'; io.observe(el); });
  } else { reveals.forEach(function (el) { el.classList.add('is-in'); }); }

  /* ---------- 3D tilt and glare on cards (mouse and trackpad only) ---------- */
  if (finePointer && !reduceMotion) {
    $$('.tilt').forEach(function (card) {
      var max = card.classList.contains('bundle') ? 6 : 8, raf = 0, ev = null;
      var apply = function () {
        raf = 0; var r = card.getBoundingClientRect();
        var x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
        card.style.setProperty('--ry', ((x - .5) * 2 * max).toFixed(2) + 'deg');
        card.style.setProperty('--rx', ((.5 - y) * 2 * max).toFixed(2) + 'deg');
        card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      };
      card.addEventListener('pointerenter', function () { card.style.transitionDelay = '0ms'; card.classList.add('is-tilting'); });
      card.addEventListener('pointermove', function (e) { ev = e; if (!raf) raf = requestAnimationFrame(apply); });
      card.addEventListener('pointerleave', function () {
        card.classList.remove('is-tilting');
        card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg');
      });
    });
  }

  /* ---------- the Higgsfield reel: tablets and desktops, when on screen, never with reduced motion or Save-Data ---------- */
  var video = $('.reel__video');
  var conn = navigator.connection || {};
  var slow = conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '');
  if (video && !reduceMotion && !slow && window.matchMedia('(min-width: 600px)').matches && 'IntersectionObserver' in window) {
    var loaded = false;
    var play = function () { var p = video.play(); if (p && p.catch) p.catch(function () {}); };
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          if (!loaded) {
            loaded = true;
            [['webm', 'video/webm'], ['mp4', 'video/mp4']].forEach(function (t) {
              var s = document.createElement('source'); s.src = video.getAttribute('data-src-' + t[0]); s.type = t[1]; video.appendChild(s);
            });
            video.addEventListener('playing', function () { video.classList.add('is-playing'); }, { once: true });
            video.load();
          }
          play();
        } else if (loaded) video.pause();
      });
    }, { rootMargin: '200px 0px' }).observe(video);
  }

  /* ---------- project form ---------- */
  var form = $('#start-form');
  if (!form) return;
  var live = typeof CFG.formAction === 'string' && /^https:\/\//.test(CFG.formAction);
  var params = new URLSearchParams(location.search);
  var bundleKey = params.get('bundle');
  if (bundleKey) { var opt = $('#f-bundle option[data-key="' + bundleKey + '"]'); if (opt) opt.selected = true; }
  var svcMap = { video: 'AI-powered video production', graphics: 'Eye-catching graphics', promo: 'Custom promotional content', web: 'Web application development' };
  var svcKey = params.get('service');
  if (svcKey && svcMap[svcKey]) { var cb = $('input[name="services"][value="' + svcMap[svcKey] + '"]', form); if (cb) cb.checked = true; }
  // a price card's "Request this" button: pick the item, tick its service and start the message
  var itemKey = params.get('item');
  var itemOpt = itemKey && $('#f-item option[data-key="' + itemKey + '"]');
  if (itemOpt) {
    itemOpt.selected = true;
    var chip = $('input[name="services"][value="' + svcMap[/^video/.test(itemKey) ? 'video' : 'graphics'] + '"]', form); if (chip) chip.checked = true;
    var msg = $('#f-msg'); if (!msg.value) msg.value = 'I’d like to order: ' + itemOpt.value + '.\n\nAbout my business: ';
  }

  var rules = {
    name: function (v) { return v.trim().length >= 2 ? '' : 'Enter your name so AVO knows who to reply to.'; },
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Enter an email address like name@example.com.'; },
    message: function (v) { return v.trim().length >= 10 ? '' : 'Tell AVO a little about your project (a sentence or two is fine).'; },
    consent: function (v, el) { return el.checked ? '' : 'Please tick the box so AVO can email you about this request.'; },
  };
  var ids = { name: 'f-name', email: 'f-email', message: 'f-msg', consent: 'f-consent' };
  var show = function (key, msg) {
    var el = $('#' + ids[key]), err = $('#' + ids[key] + '-err');
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    err.textContent = msg; err.hidden = !msg;
  };
  var check = function (key) { var el = $('#' + ids[key]); var msg = rules[key](el.value, el); show(key, msg); return !msg; };
  Object.keys(ids).forEach(function (key) {
    var el = $('#' + ids[key]);
    el.addEventListener('blur', function () { if (el.value && el.type !== 'checkbox' || el.getAttribute('aria-invalid') === 'true') check(key); });
    el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', function () { if (el.getAttribute('aria-invalid') === 'true') check(key); });
  });

  var submit = $('#f-submit'), status = $('#f-status'), sent = $('#f-sent');
  var label = submit.innerHTML;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if ($('input[name="_honey"]', form).value) return; // bots fill the hidden field
    var bad = Object.keys(ids).filter(function (k) { return !check(k); });
    if (bad.length) {
      $('#' + ids[bad[0]]).focus();
      if (!reduceMotion) { form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); }
      status.textContent = bad.length === 1 ? 'One thing needs fixing before this can be sent.' : bad.length + ' things need fixing before this can be sent.';
      status.hidden = false; return;
    }
    status.hidden = true;
    submit.disabled = true; submit.classList.add('is-loading'); submit.textContent = 'Sending…'; form.setAttribute('aria-busy', 'true');
    if (live) {
      form.action = CFG.formAction;
      var next = document.createElement('input'); next.type = 'hidden'; next.name = '_next'; next.value = location.origin + location.pathname + '?sent=1#start'; form.appendChild(next);
      HTMLFormElement.prototype.submit.call(form);
      return;
    }
    setTimeout(function () { done(true); }, 700);
  });

  var done = function (demo) {
    var fd = new FormData(form), name = (fd.get('name') || '').toString().trim();
    $('#sent-name').textContent = name ? ', ' + name.split(/\s+/)[0] : '';
    if (demo) {
      var rows = [['Name', fd.get('name')], ['Email', fd.get('email')], ['Business', fd.get('business') || '(not given)'], ['Website', fd.get('website') || '(not given)'],
        ['Services', fd.getAll('services').join(', ') || '(not chosen)'], ['Order', fd.get('order') || '(none)'], ['Bundle', fd.get('bundle') || 'Not sure yet'], ['Project', fd.get('message')], ['OK to email', 'Yes']];
      var box = $('#inbox'); box.innerHTML = '';
      var h = document.createElement('p'); h.className = 'inbox__head';
      var s1 = document.createElement('strong'); s1.textContent = 'New project request'; h.append(s1, document.createTextNode(' · to avoadvertisement@yahoo.com'));
      var dl = document.createElement('dl');
      rows.forEach(function (r) { var d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = r[0]; v.textContent = String(r[1] || ''); d.append(t, v); dl.appendChild(d); });
      box.append(h, dl);
      $('#sent-demo').hidden = false;
    }
    form.hidden = true; sent.hidden = false; sent.classList.add('pop'); sent.focus();
    sent.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };
  if (params.get('sent') === '1') done(false);

  $('#f-again').addEventListener('click', function () {
    form.reset();
    Object.keys(ids).forEach(function (k) { show(k, ''); });
    submit.disabled = false; submit.classList.remove('is-loading'); submit.innerHTML = label; form.removeAttribute('aria-busy');
    sent.hidden = true; sent.classList.remove('pop'); $('#sent-demo').hidden = true; form.hidden = false; $('#f-name').focus();
  });
})();
