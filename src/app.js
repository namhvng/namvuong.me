(function () {
  'use strict';
  var doc = document.documentElement;
  var ROOT = doc.getAttribute('data-root') || '/';
  var PREVIEW = doc.hasAttribute('data-preview');
  var S = window.SITE || {};
  var TZ = S.tz || undefined;
  var DAYS = S.days || {};
  var URLS = S.posts || [];
  var OWNER = doc.classList.contains('owner');

  function $(sel, el) { return (el || document).querySelector(sel); }
  function $all(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function link(u) { return ROOT + u + (PREVIEW && /\/$/.test(u) ? 'index.html' : ''); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  /* ---------------------------------------------------- theme */
  function syncSwitch() {
    var dark = doc.getAttribute('data-theme') === 'dark';
    $all('[data-theme-toggle]').forEach(function (b) { b.setAttribute('aria-checked', dark ? 'true' : 'false'); });
  }
  $all('[data-theme-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = doc.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      doc.setAttribute('data-theme', t);
      store('theme', t);
      syncSwitch();
    });
  });
  syncSwitch();

  /* ---------------------------------------------------- toast */
  var toastEl = $('.toast');
  var toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  }

  /* ---------------------------------------------------- dates in the site's time zone */
  function zone(date) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return p;
  }
  function keyOf(date) { var p = zone(date); return p.year + '-' + p.month + '-' + p.day; }
  function addDays(key, n) { return new Date(Date.parse(key + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  var TODAY = keyOf(new Date());
  var YESTERDAY = addDays(TODAY, -1);

  $all('.day[data-day]').forEach(function (el) {
    var d = el.getAttribute('data-day');
    var rel = $('.day-rel', el);
    if (d === TODAY) { rel.textContent = 'Today'; el.classList.add('is-today'); }
    else if (d === YESTERDAY) rel.textContent = 'Yesterday';
  });

  /* ---------------------------------------------------- a whole thought is clickable */
  document.addEventListener('click', function (e) {
    var card = e.target.closest('.thought');
    if (!card || e.target.closest('a, button, input, label, summary, pre, code')) return;
    if (String(window.getSelection && window.getSelection()).length) return;
    var a = $('a.t-num', card);
    if (!a) return;
    if (e.metaKey || e.ctrlKey) window.open(a.href, '_blank');
    else location.href = a.href;
  });

  /* ---------------------------------------------------- copy link / share */
  if (!navigator.share) {
    doc.classList.add('no-share');
    $all('.share-btn span').forEach(function (el) { el.textContent = 'Copy link'; });
  }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { if (document.execCommand('copy')) resolve(); else reject(); } catch (err) { reject(err); }
      document.body.removeChild(t);
    });
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-copy]');
    if (c) {
      copy(new URL(c.getAttribute('data-copy'), location.href).href)
        .then(function () { toast('Link copied'); }, function () { toast('Couldn’t copy the link'); });
      return;
    }
    var s = e.target.closest('[data-share]');
    if (s) {
      var url = new URL(s.getAttribute('data-share'), location.href).href;
      if (navigator.share) navigator.share({ title: s.getAttribute('data-title') || document.title, url: url }).catch(function () {});
      else copy(url).then(function () { toast('Link copied. Paste it anywhere.'); }, function () { toast('Couldn’t copy the link'); });
    }
  });

  /* ---------------------------------------------------- random thought */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-random]') || !URLS.length) return;
    var here = location.pathname;
    var choices = URLS.filter(function (u) { return here.indexOf(u.replace(/\/$/, '')) === -1; });
    location.href = link(pick(choices.length ? choices : URLS));
  });

  /* ---------------------------------------------------- streak + brain activity */
  var streak = 0;
  var k = DAYS[TODAY] ? TODAY : YESTERDAY;
  while (DAYS[k]) { streak++; k = addDays(k, -1); }
  $all('[data-streak]').forEach(function (el) { el.textContent = streak; });

  var year = TODAY.slice(0, 4);
  var yearCount = 0;
  Object.keys(DAYS).forEach(function (d) { if (d.slice(0, 4) === year) yearCount += DAYS[d]; });
  $all('[data-year-count]').forEach(function (el) { el.textContent = yearCount + (yearCount === 1 ? ' thought' : ' thoughts') + ' in ' + year; });

  var grid = $('[data-heat]');
  if (grid) {
    var WEEKS = Math.max(10, Math.min(53, Math.floor((grid.clientWidth + 3) / 16)));
    var dow = new Date(Date.parse(TODAY + 'T00:00:00Z')).getUTCDay();
    var start = addDays(TODAY, -((WEEKS - 1) * 7 + dow));
    var label = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
    var cells = '';
    for (var i = 0; i < WEEKS * 7; i++) {
      var key = addDays(start, i);
      var n = DAYS[key] || 0;
      var cls = key > TODAY ? 'f' : key === TODAY ? 'today' : '';
      cells += '<i' + (cls ? ' class="' + cls + '"' : '') + ' data-l="' + Math.min(n, 3) + '" title="' +
        label.format(new Date(key + 'T00:00:00Z')) + ': ' + (n ? n + (n === 1 ? ' thought' : ' thoughts') : 'quiet') + '"></i>';
    }
    grid.innerHTML = cells;
  }

  /* ---------------------------------------------------- search index (loaded on demand) */
  var index = null;
  var loading = null;
  function loadIndex() {
    if (index) return Promise.resolve(index);
    if (!loading) loading = fetch(link('search.json')).then(function (r) { return r.json(); }).then(function (j) { index = j; return j; });
    return loading;
  }

  var input = $('[data-search]');
  if (input) {
    var box = $('.search-results');
    var render = function () {
      var q = input.value.trim().toLowerCase();
      if (!q) { box.hidden = true; return; }
      loadIndex().then(function (list) {
        var terms = q.split(/\s+/);
        var hits = list.filter(function (p) { return terms.every(function (t) { return p.s.indexOf(t) !== -1; }); }).slice(0, 8);
        box.innerHTML = hits.length
          ? hits.map(function (p) {
            return '<a href="' + link(p.u) + '"><small>' + (p.t ? 'ARTICLE' : 'NOTE') + ' · ' + esc(p.d.toUpperCase()) + '</small>' +
              (p.t ? '<strong>' + esc(p.t) + '</strong>' : esc(p.e || 'A photo')) + '</a>';
          }).join('')
          : '<div class="sr-empty">Nothing in here about “' + esc(input.value.trim()) + '” yet.</div>';
        box.hidden = false;
      }).catch(function () {
        box.innerHTML = '<div class="sr-empty">Search isn’t available right now.</div>';
        box.hidden = false;
      });
    };
    input.addEventListener('focus', function () { loadIndex().catch(function () {}); if (input.value) render(); });
    input.addEventListener('input', render);
    var ov = $('[data-search-ov]');
    var openSearch = function () {
      if (!ov) return;
      ov.hidden = false;
      document.body.style.overflow = 'hidden';
      setTimeout(function () { input.focus(); input.select(); }, 10);
    };
    var closeSearch = function () {
      if (!ov) return;
      ov.hidden = true;
      document.body.style.overflow = '';
    };
    $all('[data-search-open]').forEach(function (b) { b.addEventListener('click', openSearch); });
    $all('[data-search-close]').forEach(function (b) { b.addEventListener('click', closeSearch); });
    if (ov) ov.addEventListener('click', function (e) { if (e.target === ov) closeSearch(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSearch(); }
      if (e.key === 'Enter') { var first = $('a', box); if (first) location.href = first.href; }
    });
    document.addEventListener('keydown', function (e) {
      var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
      if (e.key === '/' && !typing) { e.preventDefault(); openSearch(); }
      if (e.key === 'Escape' && ov && !ov.hidden) closeSearch();
    });
  }

  /* ---------------------------------------------------- from the vault: a random older thought */
  var vault = $('[data-vault]');
  if (vault) {
    var showVault = function (animate) {
      loadIndex().then(function (list) {
        var here = location.pathname;
        var pool = list.filter(function (p) { return here.indexOf(p.u.replace(/\/$/, '')) === -1; });
        if (pool.length > 3) pool = pool.slice(1);
        var p = pick(pool.length ? pool : list);
        if (!p) return;
        vault.href = link(p.u);
        vault.innerHTML = '<small><b>' + esc(p.n) + '</b> · ' + esc(p.d) + '</small><span class="vault-text">' + esc(p.t || p.e || 'A snapshot') + '</span>';
        if (animate) { vault.classList.remove('swap'); void vault.offsetWidth; vault.classList.add('swap'); }
      }).catch(function () { vault.innerHTML = '<span class="muted">See all thoughts.</span>'; });
    };
    showVault(false);
    var shuffle = $('[data-vault-shuffle]');
    if (shuffle) shuffle.addEventListener('click', function () { showVault(true); });
  }

  /* ---------------------------------------------------- brain map: light up a topic's connections */
  var map = $('.brainmap');
  if (map) {
    var setHl = function (name) {
      map.classList.toggle('dim', !!name);
      $all('.bm-node', map).forEach(function (n) { n.classList.remove('hl'); });
      $all('.bm-links line', map).forEach(function (l) {
        var on = !!name && (l.getAttribute('data-a') === name || l.getAttribute('data-b') === name);
        l.classList.toggle('hl', on);
        if (on) {
          $all('.bm-node', map).forEach(function (n) {
            var t = n.getAttribute('data-t');
            if (t === l.getAttribute('data-a') || t === l.getAttribute('data-b')) n.classList.add('hl');
          });
        }
      });
      if (name) $all('.bm-node', map).forEach(function (n) { if (n.getAttribute('data-t') === name) n.classList.add('hl'); });
    };
    $all('.bm-node', map).forEach(function (n) {
      n.addEventListener('mouseenter', function () { setHl(n.getAttribute('data-t')); });
      n.addEventListener('focus', function () { setHl(n.getAttribute('data-t')); });
      n.addEventListener('mouseleave', function () { setHl(''); });
      n.addEventListener('blur', function () { setHl(''); });
    });
  }

  /* ==================================================== just for you (owner mode) */

  var PROMPTS = [
    'What’s something you changed your mind about recently?',
    'What did you notice today that nobody else probably did?',
    'Explain something you learned this week like you’re texting a friend.',
    'What are you avoiding right now, and why?',
    'Describe the best five minutes of your day.',
    'What’s a small thing you’re weirdly opinionated about?',
    'What question keeps coming back to you lately?',
    'Write about a song that’s been stuck in your head.',
    'What would you tell yourself from a year ago?',
    'What’s something you want to get better at, and what’s the first step?',
    'Who taught you something without meaning to?',
    'What’s a tiny idea that might be worth turning into something big?',
    'What are you grateful for that you usually forget?',
    'What did you read, watch or hear today that stuck with you?',
    'What’s a rule you live by? Where did it come from?',
    'What made you laugh this week?',
    'If today had a title, what would it be?',
    'What’s an unpopular opinion you actually hold?',
    'Describe a place that feels like home.',
    'What are you building right now, and why does it matter to you?',
    'What problem do you wish someone would just solve already?',
    'Write the first sentence of an essay you might never finish.',
    'What’s one thing you’d do if you knew nobody would judge it?',
    'What’s the most useful thing you know that most people don’t?',
    'Which habit is quietly shaping your life the most?',
    'What’s a memory that resurfaced today?',
    'What would a perfect ordinary Tuesday look like?',
    'What are you curious about that has nothing to do with work?',
    'Finish this: “Lately I can’t stop thinking about…”',
    'What did you get wrong this week, and what did it teach you?',
  ];

  /* "Write" buttons go to your private admin page (with today's prompt if you picked one) */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-new-post]');
    if (!b) return;
    e.preventDefault();
    var prompt = b.getAttribute('data-prompt-text') || '';
    location.href = link((S.admin || 'adminnam') + '/') + (prompt ? '?prompt=' + encodeURIComponent(prompt) : '');
  });

  var promptBox = $('[data-prompt]');
  if (promptBox && OWNER) {
    var drawPrompt = function (idx) {
      if (DAYS[TODAY]) {
        promptBox.innerHTML = '<small>Today</small><p>You’ve posted today. ' + streak + '-day streak.</p>' +
          '<div class="prompt-actions"><button class="btn btn-accent" type="button" data-new-post>Write another</button></div>';
        return;
      }
      var dayNum = Math.floor(Date.parse(TODAY + 'T00:00:00Z') / 864e5);
      var i = idx === undefined ? dayNum % PROMPTS.length : idx;
      var q = PROMPTS[i];
      promptBox.innerHTML = '<small>Writing prompt</small><p>' + esc(q) + '</p>' +
        '<div class="prompt-actions"><button class="btn btn-accent" type="button" data-new-post data-prompt-text="' + esc(q) + '">Write about this</button>' +
        '<button class="icon-btn" type="button" data-prompt-next title="Different prompt" aria-label="Show a different prompt">' +
        '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/></svg></button></div>';
      var next = $('[data-prompt-next]', promptBox);
      next.addEventListener('click', function () { drawPrompt((i + 1 + Math.floor(Math.random() * (PROMPTS.length - 1))) % PROMPTS.length); });
    };
    drawPrompt();
    promptBox.hidden = false;
  }

  /* streak milestones: a little party, once per milestone, only for you */
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var wrap = document.createElement('div');
    wrap.className = 'confetti';
    var accent = getComputedStyle(doc).getPropertyValue('--accent').trim() || '#ff5a36';
    var colors = [accent, '#ffb547', '#3bc9db', '#845ef7', '#51cf66', '#ffffff'];
    var html = '';
    for (var c = 0; c < 110; c++) {
      html += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + pick(colors) +
        ';--dx:' + ((Math.random() - 0.5) * 240).toFixed(0) + 'px;--r:' + (360 + Math.random() * 720).toFixed(0) + 'deg;--t:' +
        (2 + Math.random() * 1.8).toFixed(2) + 's;animation-delay:' + (Math.random() * 0.4).toFixed(2) + 's"></i>';
    }
    wrap.innerHTML = html;
    document.body.appendChild(wrap);
    setTimeout(function () { wrap.remove(); }, 4500);
  }
  if (OWNER) {
    var MILESTONES = [3, 7, 14, 30, 50, 75, 100, 150, 200, 250, 300, 365, 500, 730, 1000];
    var hit = MILESTONES.filter(function (m) { return streak >= m; }).pop();
    if (hit && store('party-' + hit) !== '1' && DAYS[TODAY]) {
      store('party-' + hit, '1');
      setTimeout(function () { confetti(); toast(hit + '-day streak. Your brain is on fire.'); }, 500);
    }
    var total = URLS.length;
    var big = [10, 25, 50, 100, 250, 500, 1000].filter(function (m) { return total >= m; }).pop();
    if (big && store('total-' + big) !== '1') {
      store('total-' + big, '1');
      setTimeout(function () { confetti(); toast('Thought #' + big + '. That’s a lot of brain.'); }, hit ? 3200 : 500);
    }
  }
})();
