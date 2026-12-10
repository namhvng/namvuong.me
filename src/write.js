/*
 * The /write page: a private editor that commits straight to the site's GitHub repo.
 * The access key is kept in this browser's localStorage only and is sent to api.github.com, nowhere else.
 */
(function () {
  'use strict';
  const W = window.WRITE || {};
  const SITE = window.SITE || {};
  const doc = document.documentElement;
  const ROOT = doc.getAttribute('data-root') || '/';
  const PREVIEW = doc.hasAttribute('data-preview');
  const API = 'https://api.github.com';
  const app = document.getElementById('app');
  const tabsEl = document.querySelector('[data-tabs]');
  const logoutEl = document.querySelector('[data-logout]');
  const toastEl = document.querySelector('.toast');

  /* ------------------------------------------------------------ small helpers */
  const $ = (s, el) => (el || document).querySelector(s);
  const $all = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const link = (u) => ROOT + u + (PREVIEW && /\/$/.test(u) ? 'index.html' : '');
  const yes = (v) => /^(true|yes|1)$/i.test(String(v || '').trim());
  const norm = (t) => String(t).toLowerCase().trim().replace(/^#/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) { /* storage blocked */ }
    return null;
  }
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  /* time in the site's zone */
  function zone(date) {
    const p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: W.tz || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date).forEach((x) => { p[x.type] = x.value; });
    return p;
  }
  const nowParts = () => zone(new Date());
  const todayKey = () => { const p = nowParts(); return `${p.year}-${p.month}-${p.day}`; };
  const stamp = () => { const p = nowParts(); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };

  /* UTF-8 safe base64 */
  function bytesToB64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  const textToB64 = (s) => bytesToB64(new TextEncoder().encode(s));
  function b64ToText(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ------------------------------------------------------------ state */
  const state = {
    token: (function () { try { return sessionStorage.getItem('gh-token') || localStorage.getItem('gh-token') || ''; } catch (e) { return ''; } })(),
    repo: W.repo || store('gh-repo') || '',
    branch: W.branch || store('gh-branch') || 'main',
    topics: W.topics || [],
    previews: {},
  };

  /* ------------------------------------------------------------ GitHub API */
  async function gh(method, path, body) {
    const res = await fetch(API + path, {
      method,
      cache: 'no-store',
      headers: Object.assign({
        Authorization: 'Bearer ' + state.token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(j.message || `GitHub answered ${res.status}`);
      e.status = res.status;
      throw e;
    }
    return j;
  }
  const cpath = (p) => `/repos/${state.repo}/contents/${p.split('/').map(encodeURIComponent).join('/')}`;
  const getFile = (p) => gh('GET', `${cpath(p)}?ref=${encodeURIComponent(state.branch)}`);
  const putFile = (p, b64, message, sha) => gh('PUT', cpath(p), { message, content: b64, branch: state.branch, sha: sha || undefined });
  const delFile = (p, sha, message) => gh('DELETE', cpath(p), { message, sha, branch: state.branch });
  async function exists(p) {
    try { await getFile(p); return true; } catch (e) { if (e.status === 404) return false; throw e; }
  }
  function friendly(e) {
    if (e.status === 401) return 'GitHub didn’t accept the key. It may have expired. Make a new one and use Settings → Replace GitHub key.';
    if (e.status === 403) return 'Your key isn’t allowed to do that. Check that Contents is set to “Read and write”.';
    if (e.status === 404) return 'GitHub couldn’t find that. Check the repo name and that your key includes this repo.';
    if (e.status === 409 || e.status === 422) return 'That file changed somewhere else in the meantime. Reload the page and try again.';
    if (e instanceof TypeError) return 'Couldn’t reach GitHub. Check your connection and try again.';
    return e.message || 'Something went wrong.';
  }

  /* watches the deploy for a commit and reports progress into el */
  async function watchBuild(sha, el, onLive) {
    el.className = 'w-status';
    el.textContent = 'Saved. Publishing to your site…';
    for (let i = 0; i < 45; i++) {
      await sleep(i ? 5000 : 3000);
      let j;
      try { j = await gh('GET', `/repos/${state.repo}/actions/runs?branch=${encodeURIComponent(state.branch)}&per_page=10`); } catch (e) {
        el.textContent = 'Saved. It’ll be live on your site in about a minute.';
        return;
      }
      const run = (j.workflow_runs || []).find((r) => r.head_sha === sha);
      if (!run) { el.textContent = 'Saved. Waiting for the build to start…'; continue; }
      if (run.status !== 'completed') { el.textContent = 'Building your site…'; continue; }
      if (run.conclusion === 'success') {
        el.className = 'w-status ok';
        el.textContent = 'Live on your site.';
        if (onLive) onLive();
        return;
      }
      if (run.conclusion === 'cancelled') { el.textContent = 'A newer change is being published instead. It’ll include this one.'; return; }
      el.className = 'w-status bad';
      el.innerHTML = `The site build failed. <a href="${esc(run.html_url)}" target="_blank" rel="noopener">See what went wrong</a>.`;
      return;
    }
    el.textContent = 'Still publishing. Check back in a minute.';
  }

  /* ------------------------------------------------------------ posts: parse + write Markdown files */
  function parsePost(raw) {
    raw = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const meta = {};
    let body = raw;
    const m = raw.match(/^---\n([\s\S]*?)\n---[ \t]*(\n|$)/);
    if (m) {
      m[1].split('\n').forEach((line) => {
        const i = line.indexOf(':');
        if (i < 0) return;
        let v = line.slice(i + 1).trim();
        if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
        meta[line.slice(0, i).trim().toLowerCase()] = v;
      });
      body = raw.slice(m[0].length);
    }
    let title = meta.title || '';
    const h = body.match(/^\s*#[ \t]+(.+)(\n|$)/);
    if (h) { title = title || h[1].trim(); body = body.slice(h[0].length); }
    return {
      meta, title, body: body.replace(/^\n+/, '').replace(/\s+$/, ''),
      tags: String(meta.tags || meta.topics || '').replace(/[[\]]/g, '').split(',').map(norm).filter(Boolean),
      mood: meta.mood || '', pinned: yes(meta.pinned), draft: yes(meta.draft), date: meta.date || '',
    };
  }
  function serialize(d) {
    const fixed = ['date', 'tags', 'mood', 'pinned', 'draft'];
    const meta = Object.assign({}, d.meta || {});
    delete meta.title; delete meta.topics;
    Object.assign(meta, { date: d.date, tags: d.tags.join(', '), mood: d.mood.trim(), pinned: d.pinned ? 'true' : '', draft: d.draft ? 'true' : '' });
    const keys = fixed.concat(Object.keys(meta).filter((k) => !fixed.includes(k)));
    const lines = keys.filter((k) => meta[k]).map((k) => `${k}: ${meta[k]}`);
    return `---\n${lines.join('\n')}\n---\n\n${d.title.trim() ? `# ${d.title.trim()}\n\n` : ''}${d.body.trim()}\n`;
  }
  const slugify = (s) => s.toLowerCase().replace(/[`*_>#[\]()!]/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/[^a-z0-9\s-]/g, '').split(/\s+/).filter(Boolean).slice(0, 6).join('-');
  const urlFor = (file) => `p/${file.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')}/`;

  /* ------------------------------------------------------------ images */
  async function shrink(file, max) {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no blob'))), 'image/jpeg', 0.86));
  }
  async function uploadImage(file, folder, prefix, max) {
    let blob = file;
    let ext = ((file.name || '').split('.').pop() || 'jpg').toLowerCase();
    if (!/gif|svg/.test(file.type)) {
      try { blob = await shrink(file, max); ext = 'jpg'; } catch (e) { /* keep the original */ }
    }
    if (blob.size > 20 * 1024 * 1024) throw new Error('That picture is too big. Try one under 20 MB.');
    const p = nowParts();
    const name = `${prefix}${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const repoPath = `${folder}/${name}`;
    const res = await putFile(repoPath, bytesToB64(new Uint8Array(await blob.arrayBuffer())), `Add ${name}`);
    const sitePath = '/' + repoPath.replace(/^public\//, '');
    state.previews[sitePath] = URL.createObjectURL(blob);
    return { sitePath, sha: res && res.commit && res.commit.sha };
  }

  /* ------------------------------------------------------------ prompts (same list as the site) */
  const PROMPTS = [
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
  const MOODS = ['curious', 'excited', 'calm', 'inspired', 'grateful', 'tired', 'caffeinated', 'reflective', 'restless', 'happy'];

  function streakInfo() {
    const days = SITE.days || {};
    const today = todayKey();
    const add = (k, n) => new Date(Date.parse(k + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    let k = days[today] ? today : add(today, -1);
    let n = 0;
    while (days[k]) { n++; k = add(k, -1); }
    return { streak: n, today: !!days[today] };
  }

  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const wrap = document.createElement('div');
    wrap.className = 'confetti';
    const accent = getComputedStyle(doc).getPropertyValue('--accent').trim() || '#ff5a36';
    const colors = [accent, '#ffb547', '#3bc9db', '#845ef7', '#51cf66'];
    let html = '';
    for (let i = 0; i < 90; i++) {
      html += `<i style="left:${(Math.random() * 100).toFixed(1)}%;background:${colors[i % colors.length]};--dx:${((Math.random() - 0.5) * 240).toFixed(0)}px;--r:${(360 + Math.random() * 720).toFixed(0)}deg;--t:${(2 + Math.random() * 1.6).toFixed(2)}s;animation-delay:${(Math.random() * 0.3).toFixed(2)}s"></i>`;
    }
    wrap.innerHTML = html;
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 4200);
  }

  /* ------------------------------------------------------------ code lock
     Your GitHub key is encrypted with your code (PBKDF2 + AES-GCM, in this browser) and the locked
     copy is saved to the site as /admin-lock.json. Typing the right code unlocks it on any device.
     The locked file is public, so the code must be long enough that it can't be guessed. */
  const MIN_CODE = 10;
  const ITER = 600000;
  const LOCK_PATH = 'public/admin-lock.json';
  const bytesFromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  async function keyFrom(code, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function lock(secret, code) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFrom(code, salt, ITER);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(secret))));
    return { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: bytesToB64(salt), iv: bytesToB64(iv), ct: bytesToB64(ct) };
  }
  async function unlock(box, code) {
    const key = await keyFrom(code, bytesFromB64(box.salt), box.iter || ITER);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytesFromB64(box.iv) }, key, bytesFromB64(box.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  async function fetchLock() {
    try {
      const r = await fetch(link('admin-lock.json'), { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      return j && j.ct ? j : null;
    } catch (e) { return null; }
  }
  function codeProblem(code, again) {
    if (code.length < MIN_CODE) return `Make your code at least ${MIN_CODE} characters. A short phrase like purple-noodle-bridge-42 is easy to remember and hard to guess.`;
    if (/^(.)\1+$/.test(code) || /^(0123456789|1234567890|password|qwerty)/i.test(code)) return 'That code is too easy to guess. Try a short phrase only you would think of.';
    if (again !== undefined && code !== again) return 'The two codes don’t match.';
    return '';
  }
  /* where the unlocked key lives: this tab only, or this device if you tick "keep me logged in" */
  function sess(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) { /* storage blocked */ }
    return null;
  }
  function remember(keep) {
    sess('gh-token', state.token);
    store('gh-token', keep ? state.token : null);
    store('gh-repo', state.repo);
    store('gh-branch', state.branch);
    store('owner', '1');
    doc.classList.add('owner');
  }
  function forget() {
    state.token = '';
    sess('gh-token', null);
    store('gh-token', null);
  }
  async function checkKey(token, repo) {
    state.token = token;
    state.repo = repo;
    const r = await gh('GET', `/repos/${repo}`);
    if (!r.permissions || !r.permissions.push) throw Object.assign(new Error(), { status: 403 });
    if (!W.branch) state.branch = r.default_branch || 'main';
  }
  async function saveLock(code) {
    const box = await lock({ token: state.token, repo: state.repo, branch: state.branch }, code);
    let sha;
    try { sha = (await getFile(LOCK_PATH)).sha; } catch (e) { if (e.status !== 404) throw e; }
    return putFile(LOCK_PATH, textToB64(JSON.stringify(box, null, 2) + '\n'), sha ? 'Update admin lock' : 'Set up admin lock', sha);
  }
  const cleanRepo = (v) => String(v || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  const KEY_STEPS = `<ol>
<li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub’s “new fine-grained token” page</a> and sign in.</li>
<li>Name it something like <b>namvuong.me admin</b> and pick an expiration. A year is fine. When it runs out, make a new one and use <b>Settings → Replace GitHub key</b>.</li>
<li>Under <b>Repository access</b>, choose <b>Only select repositories</b> and pick your site’s repo.</li>
<li>Under <b>Permissions</b>, add <b>Contents</b> and set it to <b>Read and write</b>. Optional: add <b>Actions</b> as <b>Read-only</b> so this page can tell you when a change is live.</li>
<li>Click <b>Generate token</b>, copy it (it starts with <code>github_pat_</code>), and paste it below.</li>
</ol>`;

  /* ------------------------------------------------------------ router */
  function setTab(name) {
    $all('[data-tab]', tabsEl).forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === name));
  }
  function go(view, arg) {
    window.scrollTo(0, 0);
    app.onclick = null;
    app.onkeydown = null;
    if (!state.token || !state.repo) return viewGate();
    tabsEl.hidden = false;
    logoutEl.hidden = false;
    if (view === 'posts') { setTab('posts'); history.replaceState(null, '', location.pathname + '#posts'); return viewPosts(); }
    if (view === 'profile' || view === 'details') { setTab('profile'); history.replaceState(null, '', location.pathname + '#details'); return viewProfile(); }
    if (view === 'settings') { setTab('settings'); history.replaceState(null, '', location.pathname + '#settings'); return viewSettings(); }
    setTab('write');
    history.replaceState(null, '', location.pathname + (arg && arg.edit ? '?edit=' + encodeURIComponent(arg.edit) : ''));
    return viewCompose(arg || {});
  }
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) go(b.getAttribute('data-tab'));
  });
  logoutEl.addEventListener('click', () => {
    if (logoutEl.dataset.armed !== '1') {
      logoutEl.dataset.armed = '1';
      logoutEl.textContent = 'Tap again to lock';
      setTimeout(() => { logoutEl.dataset.armed = ''; logoutEl.textContent = 'Lock'; }, 3000);
      return;
    }
    forget();
    logoutEl.dataset.armed = '';
    logoutEl.textContent = 'Lock';
    toast('Locked');
    viewGate();
  });

  /* ------------------------------------------------------------ view: the gate (code, or first-time setup) */
  async function viewGate(forceSetup) {
    tabsEl.hidden = true;
    logoutEl.hidden = true;
    app.innerHTML = '<div class="w-loading">One sec…</div>';
    const box = forceSetup ? null : await fetchLock();
    if (box) return viewUnlock(box);
    return viewSetup();
  }

  function viewUnlock(box) {
    app.innerHTML = `<section class="w-card w-login">
<div class="w-mark">${esc(W.initials || '')}</div>
<h1>Hi${W.first ? ' ' + esc(W.first) : ''}.</h1>
<p class="w-lede">Enter your code to post and make changes.</p>
<form class="w-form" data-unlock novalidate>
<label class="w-label">Your code<input class="w-input w-code" name="code" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required autofocus></label>
<label class="w-switch"><input type="checkbox" name="keep"><span>Keep me logged in on this device</span></label>
<p class="w-err" hidden></p>
<button class="btn btn-accent w-big" type="submit">Unlock</button>
</form>
<p class="w-small">Forgot your code or your GitHub key expired? <button type="button" class="linklike" data-resetup>Set it up again</button> with a new GitHub key.</p>
</section>`;
    const form = $('[data-unlock]', app);
    const err = $('.w-err', form);
    const btn = $('button[type=submit]', form);
    $('[data-resetup]', app).addEventListener('click', () => viewGate(true));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const code = form.code.value;
      if (!code) { form.code.focus(); return; }
      btn.disabled = true;
      btn.textContent = 'Unlocking…';
      let secret;
      try { secret = await unlock(box, code); } catch (ex) {
        await sleep(600);
        err.textContent = 'That code isn’t right.';
        err.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Unlock';
        form.code.select();
        return;
      }
      try {
        await checkKey(secret.token, secret.repo);
        if (secret.branch) state.branch = secret.branch;
        remember(form.keep.checked);
        toast('Welcome back');
        go(startView(), initialArgs());
      } catch (ex) {
        state.token = '';
        err.innerHTML = ex.status === 401
          ? 'Your code is right, but the GitHub key inside has expired. <button type="button" class="linklike" data-resetup2>Set up a new key</button>.'
          : esc(friendly(ex));
        err.hidden = false;
        const again = $('[data-resetup2]', err);
        if (again) again.addEventListener('click', () => viewGate(true));
        btn.disabled = false;
        btn.textContent = 'Unlock';
      }
    });
  }

  function viewSetup() {
    app.innerHTML = `<section class="w-card w-login">
<div class="w-mark">${esc(W.initials || '')}</div>
<h1>Set up your admin page</h1>
<p class="w-lede">You do this once. Connect a GitHub key and choose a code. After that, your code is all you need, on any device.</p>
<details class="w-how" open><summary>Step 1: get a GitHub key (2 minutes)</summary>${KEY_STEPS}</details>
<form class="w-form" data-setup novalidate>
${W.repo ? '' : `<label class="w-label">Your site’s repo<input class="w-input" name="repo" placeholder="your-username/namvuong.me" value="${esc(state.repo)}" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>`}
<label class="w-label">GitHub key<input class="w-input" name="token" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
<label class="w-label">Step 2: choose a code<small>At least ${MIN_CODE} characters. A short phrase works well, like purple-noodle-bridge-42. Anyone can find this page, so your code is what keeps it yours.</small><input class="w-input w-code" name="code" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" required></label>
<label class="w-label">Type it again<input class="w-input w-code" name="code2" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" required></label>
<label class="w-switch"><input type="checkbox" name="keep"><span>Keep me logged in on this device</span></label>
<p class="w-err" hidden></p>
<button class="btn btn-accent w-big" type="submit">Lock it in</button>
</form>
</section>`;
    const form = $('[data-setup]', app);
    const err = $('.w-err', form);
    const btn = $('button[type=submit]', form);
    const fail = (msg) => { err.textContent = msg; err.hidden = false; btn.disabled = false; btn.textContent = 'Lock it in'; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const repo = cleanRepo(form.repo ? form.repo.value : state.repo);
      const token = form.token.value.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return fail('The repo should look like username/namvuong.me.');
      if (!token) return fail('Paste your GitHub key first.');
      const problem = codeProblem(form.code.value, form.code2.value);
      if (problem) return fail(problem);
      btn.disabled = true;
      btn.textContent = 'Checking your key…';
      try {
        await checkKey(token, repo);
        btn.textContent = 'Locking…';
        await saveLock(form.code.value);
        remember(form.keep.checked);
        toast('All set. Your code now works on any device in about a minute.');
        go('write', initialArgs());
      } catch (ex) {
        state.token = '';
        fail(friendly(ex));
      }
    });
  }

  /* ------------------------------------------------------------ view: settings */
  function viewSettings() {
    app.innerHTML = `<section class="w-profile">
<h1>Settings</h1>
<p class="w-lede">Your code unlocks this page on any device.</p>
<fieldset><legend>Change your code</legend>
<form class="w-form" data-newcode novalidate>
<label class="w-label">New code<small>At least ${MIN_CODE} characters</small><input class="w-input w-code" name="code" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
<label class="w-label">Type it again<input class="w-input w-code" name="code2" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
<p class="w-err" hidden></p>
<button class="btn btn-accent" type="submit">Save new code</button>
</form></fieldset>
<fieldset><legend>Replace GitHub key</legend>
<p class="w-help">When your key expires, make a new one and paste it here. Your code stays the same unless you change it.</p>
<details class="w-how"><summary>How to make a key</summary>${KEY_STEPS}</details>
<form class="w-form" data-newkey novalidate>
<label class="w-label">New GitHub key<input class="w-input" name="token" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
<label class="w-label">Your code<input class="w-input w-code" name="code" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false"></label>
<p class="w-err" hidden></p>
<button class="btn btn-accent" type="submit">Save new key</button>
</form></fieldset>
<fieldset><legend>This device</legend>
<p class="w-help">${store('gh-token') ? 'You stay logged in here until you tap Lock.' : 'You’re logged in until you close this tab.'}</p>
<div><button type="button" class="btn" data-lock-now>Lock now</button></div>
</fieldset>
</section>`;
    const setErr = (form, msg) => { const el = $('.w-err', form); el.textContent = msg; el.hidden = !msg; };
    const codeForm = $('[data-newcode]', app);
    codeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const problem = codeProblem(codeForm.code.value, codeForm.code2.value);
      if (problem) return setErr(codeForm, problem);
      setErr(codeForm, '');
      const b = $('button', codeForm);
      b.disabled = true; b.textContent = 'Saving…';
      try {
        await saveLock(codeForm.code.value);
        codeForm.reset();
        toast('New code saved. The old one stops working in about a minute.');
      } catch (ex) { setErr(codeForm, friendly(ex)); }
      b.disabled = false; b.textContent = 'Save new code';
    });
    const keyForm = $('[data-newkey]', app);
    keyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = keyForm.token.value.trim();
      const code = keyForm.code.value;
      if (!token) return setErr(keyForm, 'Paste the new key first.');
      const problem = codeProblem(code);
      if (problem) return setErr(keyForm, 'Enter your code (or a new one of at least ' + MIN_CODE + ' characters).');
      setErr(keyForm, '');
      const b = $('button', keyForm);
      b.disabled = true; b.textContent = 'Checking…';
      const old = state.token;
      try {
        await checkKey(token, state.repo);
        await saveLock(code);
        remember(!!store('gh-token'));
        keyForm.reset();
        toast('New key saved');
      } catch (ex) { state.token = old; setErr(keyForm, friendly(ex)); }
      b.disabled = false; b.textContent = 'Save new key';
    });
    $('[data-lock-now]', app).addEventListener('click', () => { forget(); toast('Locked'); viewGate(); });
  }

  /* ------------------------------------------------------------ view: compose / edit */
  function greeting() {
    const h = +nowParts().hour;
    const part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    return `${part}${W.first ? ', ' + esc(W.first) : ''}`;
  }

  async function viewCompose(arg) {
    const editing = arg.edit || '';
    let d;
    let sha = '';
    if (editing) {
      app.innerHTML = '<div class="w-loading">Opening your post…</div>';
      try {
        const f = await getFile('posts/' + editing);
        sha = f.sha;
        d = parsePost(b64ToText(f.content));
      } catch (e) {
        app.innerHTML = `<div class="w-card"><h2>Couldn’t open that post</h2><p class="w-lede">${esc(friendly(e))}</p><button class="btn" type="button" data-to-posts>See all posts</button></div>`;
        $('[data-to-posts]', app).addEventListener('click', () => go('posts'));
        return;
      }
    } else {
      let saved = null;
      try { saved = JSON.parse(store('writer-draft') || 'null'); } catch (e) { saved = null; }
      d = saved || { title: '', body: '', tags: [], mood: '', pinned: false, draft: false, meta: {} };
      if (arg.prompt && !d.body.trim()) d.body = `> ${arg.prompt}\n\n`;
    }
    const st = streakInfo();
    const dayNum = Math.floor(Date.now() / 864e5);
    let promptIdx = dayNum % PROMPTS.length;

    const nudge = editing
      ? `<div class="w-hello"><span class="w-hi">Editing</span><span class="w-sub">${esc(editing)}</span></div>`
      : `<div class="w-hello"><span class="w-hi">${greeting()}</span><span class="w-sub">${st.today ? `You’ve written today. ${st.streak}-day streak.` : st.streak ? `Write today to make it ${st.streak + 1} days in a row.` : 'Start a streak today.'}</span></div>
<div class="w-prompt"><span class="w-prompt-k">Need a nudge?</span><button type="button" class="w-prompt-q" data-use-prompt title="Use this prompt">${esc(PROMPTS[promptIdx])}</button><button type="button" class="icon-btn" data-next-prompt aria-label="Another prompt" title="Another prompt"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/></svg></button></div>`;

    app.innerHTML = `<section class="w-compose">
${nudge}
<input class="w-title" data-title placeholder="Title (optional)" value="${esc(d.title)}" autocomplete="off">
<div class="w-modes" role="tablist"><button type="button" class="active" data-mode="write" role="tab">Write</button><button type="button" data-mode="preview" role="tab">Preview</button><span class="w-count" data-count></span></div>
<div class="w-editor">
<div class="w-tools" role="toolbar" aria-label="Formatting">
<label class="w-tool" title="Add a photo"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10.5" r="1.8"/><path d="m21 16-5-5-9 8"/></svg><span>Photo</span><input type="file" accept="image/*" data-image hidden></label>
<button type="button" class="w-tool" data-wrap="**" title="Bold"><b>B</b></button>
<button type="button" class="w-tool" data-wrap="*" title="Italic"><i>I</i></button>
<button type="button" class="w-tool" data-link title="Link"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/></svg></button>
<button type="button" class="w-tool" data-line="> " title="Quote">“ ”</button>
<button type="button" class="w-tool" data-line="- " title="List">• List</button>
</div>
<textarea class="w-body" data-body placeholder="What’s on your mind?" rows="8">${esc(d.body)}</textarea>
<div class="w-preview prose prose-lg" data-preview hidden></div>
</div>
<div class="w-field"><div class="w-field-k">Mood <span class="w-opt">optional</span></div>
<input class="w-input" data-mood placeholder="feeling…" value="${esc(d.mood)}" maxlength="40" autocomplete="off">
<div class="w-suggest">${MOODS.map((m) => `<button type="button" class="chip-btn" data-mood-pick="${m}">${m}</button>`).join('')}</div></div>
<div class="w-switches">
<label class="w-switch"><input type="checkbox" data-pinned${d.pinned ? ' checked' : ''}><span>Pin to the top</span></label>
<label class="w-switch"><input type="checkbox" data-draft${d.draft ? ' checked' : ''}><span>Draft (saved, not published)</span></label>
</div>
<div class="w-status" data-status hidden></div>
</section>
<div class="w-bar"><div class="w-bar-in">
${editing ? '<button type="button" class="btn w-danger" data-delete>Delete</button>' : '<button type="button" class="btn" data-clear>Clear</button>'}
<span class="w-hint">${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} + Enter to ${editing ? 'save' : 'post'}</span>
<button type="button" class="btn btn-accent w-big" data-publish>${editing ? 'Save changes' : 'Post'}</button>
</div></div>`;

    const body = $('[data-body]', app);
    const title = $('[data-title]', app);
    const mood = $('[data-mood]', app);
    const pinnedEl = $('[data-pinned]', app);
    const draftEl = $('[data-draft]', app);
    const preview = $('[data-preview]', app);
    const count = $('[data-count]', app);
    const status = $('[data-status]', app);
    const publishBtn = $('[data-publish]', app);
    const tags = (d.tags || []).slice(); // only kept if an old post had them; topics are automatic

    const grow = () => { body.style.height = 'auto'; body.style.height = Math.max(body.scrollHeight, 220) + 'px'; };
    const words = () => (body.value.trim() ? body.value.trim().split(/\s+/).length : 0);
    const current = () => ({ title: title.value, body: body.value, tags: tags.slice(), mood: mood.value, pinned: pinnedEl.checked, draft: draftEl.checked, meta: d.meta || {} });
    const save = () => {
      count.textContent = `${words()} ${words() === 1 ? 'word' : 'words'}`;
      if (!editing) {
        const c = current();
        if (c.title.trim() || c.body.trim() || c.mood.trim()) store('writer-draft', JSON.stringify(c)); else store('writer-draft', null);
      }
    };
    const markMood = () => $all('[data-mood-pick]', app).forEach((b) => b.classList.toggle('on', b.getAttribute('data-mood-pick') === mood.value.trim().toLowerCase()));
    $all('[data-mood-pick]', app).forEach((b) => b.addEventListener('click', () => { mood.value = mood.value === b.getAttribute('data-mood-pick') ? '' : b.getAttribute('data-mood-pick'); markMood(); save(); }));
    mood.addEventListener('input', markMood);
    markMood();
    [title, mood, pinnedEl, draftEl].forEach((el) => el.addEventListener('input', save));
    [pinnedEl, draftEl].forEach((el) => el.addEventListener('change', save));
    body.addEventListener('input', () => { grow(); save(); });
    grow();
    save();

    /* prompt nudge */
    const usePrompt = $('[data-use-prompt]', app);
    if (usePrompt) {
      usePrompt.addEventListener('click', () => {
        const q = PROMPTS[promptIdx];
        body.value = `> ${q}\n\n` + body.value.replace(/^> .*\n\n/, '');
        grow(); save(); body.focus();
        body.setSelectionRange(body.value.length, body.value.length);
      });
      $('[data-next-prompt]', app).addEventListener('click', () => {
        promptIdx = (promptIdx + 1 + Math.floor(Math.random() * (PROMPTS.length - 1))) % PROMPTS.length;
        usePrompt.textContent = PROMPTS[promptIdx];
      });
    }

    /* toolbar */
    function insert(text) {
      const s = body.selectionStart;
      const e = body.selectionEnd;
      body.setRangeText(text, s, e, 'end');
      body.focus();
      grow(); save();
    }
    $all('[data-wrap]', app).forEach((b) => b.addEventListener('click', () => {
      const w = b.getAttribute('data-wrap');
      const s = body.selectionStart;
      const e = body.selectionEnd;
      const sel = body.value.slice(s, e) || 'text';
      body.setRangeText(w + sel + w, s, e, 'select');
      body.setSelectionRange(s + w.length, s + w.length + sel.length);
      body.focus(); grow(); save();
    }));
    $('[data-link]', app).addEventListener('click', () => {
      const s = body.selectionStart;
      const e = body.selectionEnd;
      const sel = body.value.slice(s, e) || 'link text';
      body.setRangeText(`[${sel}](https://)`, s, e, 'end');
      const pos = s + sel.length + 3;
      body.setSelectionRange(pos, pos + 8);
      body.focus(); grow(); save();
    });
    $all('[data-line]', app).forEach((b) => b.addEventListener('click', () => {
      const pre = b.getAttribute('data-line');
      const s = body.value.lastIndexOf('\n', body.selectionStart - 1) + 1;
      body.setRangeText(pre, s, s, 'end');
      body.focus(); grow(); save();
    }));
    $('[data-image]', app).addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const marker = `![Uploading ${file.name || 'photo'}…]()`;
      insert(`\n${marker}\n`);
      try {
        const up = await uploadImage(file, 'public/images', '', 1800);
        body.value = body.value.replace(marker, `![](${up.sitePath})`);
        grow(); save();
        toast('Photo added. Describe it inside the [ ] if you like.');
      } catch (ex) {
        body.value = body.value.replace(`\n${marker}\n`, '\n');
        grow(); save();
        toast(friendly(ex));
      }
    });

    /* preview */
    $all('[data-mode]', app).forEach((b) => b.addEventListener('click', () => {
      const mode = b.getAttribute('data-mode');
      $all('[data-mode]', app).forEach((x) => x.classList.toggle('active', x === b));
      const showPrev = mode === 'preview';
      if (showPrev) {
        const md = (title.value.trim() ? `# ${title.value.trim()}\n\n` : '') + body.value;
        let html = window.marked ? window.marked.parse(md, { gfm: true, breaks: true }) : `<p>${esc(md).replace(/\n/g, '<br>')}</p>`;
        html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
        html = html.replace(/src="(\/[^"]+)"/g, (m, p) => `src="${state.previews[p] || (PREVIEW ? link(p.slice(1)) : p)}"`);
        preview.innerHTML = html || '<p class="muted">Nothing to preview yet.</p>';
      }
      preview.hidden = !showPrev;
      body.hidden = showPrev;
      $('.w-tools', app).hidden = showPrev;
    }));

    /* clear / delete */
    const clearBtn = $('[data-clear]', app);
    if (clearBtn) clearBtn.addEventListener('click', () => {
      if (clearBtn.dataset.armed !== '1') { clearBtn.dataset.armed = '1'; clearBtn.textContent = 'Sure?'; setTimeout(() => { clearBtn.dataset.armed = ''; clearBtn.textContent = 'Clear'; }, 2500); return; }
      store('writer-draft', null);
      go('write');
    });
    const delBtn = $('[data-delete]', app);
    if (delBtn) delBtn.addEventListener('click', async () => {
      if (delBtn.dataset.armed !== '1') { delBtn.dataset.armed = '1'; delBtn.textContent = 'Tap again to delete'; setTimeout(() => { delBtn.dataset.armed = ''; delBtn.textContent = 'Delete'; }, 3000); return; }
      delBtn.disabled = true;
      try {
        const r = await delFile('posts/' + editing, sha, `Delete ${editing}`);
        toast('Deleted. It’ll disappear from your site in a minute.');
        go('posts');
        void r;
      } catch (ex) { toast(friendly(ex)); delBtn.disabled = false; delBtn.textContent = 'Delete'; }
    });

    /* publish */
    async function publish() {
      const c = current();
      if (!c.body.trim() && !c.title.trim()) { toast('Write something first'); body.focus(); return; }
      if (/!\[Uploading /.test(c.body)) { toast('Hang on, a photo is still uploading'); return; }
      publishBtn.disabled = true;
      publishBtn.textContent = editing ? 'Saving…' : 'Posting…';
      try {
        let file = editing;
        if (!editing) {
          const p = nowParts();
          const day = `${p.year}-${p.month}-${p.day}`;
          const base = `${day}-${slugify(c.title || c.body) || p.hour + p.minute}`;
          file = `${base}.md`;
          for (let n = 2; await exists('posts/' + file); n++) file = `${base}-${n}.md`;
          c.date = stamp();
        } else {
          c.date = d.date || stamp();
        }
        const res = await putFile('posts/' + file, textToB64(serialize(c)), editing ? `Edit ${file}` : `New thought: ${(c.title || c.body).trim().slice(0, 50)}`, sha || undefined);
        if (!editing) store('writer-draft', null);
        viewDone({ file, draft: c.draft, edited: !!editing, commit: res && res.commit && res.commit.sha });
      } catch (ex) {
        toast(friendly(ex));
        publishBtn.disabled = false;
        publishBtn.textContent = editing ? 'Save changes' : 'Post';
        status.hidden = false;
        status.className = 'w-status bad';
        status.textContent = friendly(ex) + ' Your words are still here.';
      }
    }
    publishBtn.addEventListener('click', publish);
    app.onkeydown = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); publish(); } };
    if (!editing && !body.value) body.focus();
  }

  /* ------------------------------------------------------------ view: done */
  function viewDone({ file, draft, edited, commit }) {
    const st = streakInfo();
    const firstToday = !edited && !draft && !st.today;
    const url = link(urlFor(file));
    app.innerHTML = `<section class="w-card w-done">
<div class="w-burst" aria-hidden="true">${edited ? '✓' : '✦'}</div>
<h1>${draft ? 'Draft saved.' : edited ? 'Changes saved.' : 'Out of your head and onto the page.'}</h1>
<p class="w-lede">${draft ? 'It’s in your repo but won’t show on the site until you turn off Draft.' : firstToday ? `That’s ${st.streak + 1} ${st.streak + 1 === 1 ? 'day' : 'days in a row'}. Nice.` : 'Your site is updating now.'}</p>
<div class="w-status" data-status></div>
${draft ? '' : '<p class="w-note">Topics get picked from what you wrote when the site rebuilds.</p>'}
<div class="w-done-actions">
<button type="button" class="btn btn-accent" data-again>Write another</button>
${draft ? '' : `<a class="btn" href="${esc(url)}" data-view>View it</a>`}
<button type="button" class="btn" data-edit-again>Edit it</button>
</div></section>`;
    if (!edited && !draft) confetti();
    $('[data-again]', app).addEventListener('click', () => go('write'));
    $('[data-edit-again]', app).addEventListener('click', () => go('write', { edit: file }));
    const status = $('[data-status]', app);
    if (commit && !draft) watchBuild(commit, status); else status.hidden = true;
  }

  /* ------------------------------------------------------------ view: posts */
  async function viewPosts() {
    app.innerHTML = '<div class="w-loading">Loading your posts…</div>';
    let list;
    try { list = await gh('GET', `/repos/${state.repo}/contents/posts?ref=${encodeURIComponent(state.branch)}`); } catch (e) {
      if (e.status === 404) list = [];
      else { app.innerHTML = `<div class="w-card"><h2>Couldn’t load your posts</h2><p class="w-lede">${esc(friendly(e))}</p></div>`; return; }
    }
    let info = {};
    try {
      const idx = await fetch(link('search.json'), { cache: 'no-store' }).then((r) => r.json());
      idx.forEach((p) => { if (p.f) info[p.f] = p; });
    } catch (e) { info = {}; }
    const files = (Array.isArray(list) ? list : []).filter((f) => f.type === 'file' && /\.(md|markdown|txt)$/i.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
    const row = (f) => {
      const p = info[f.name];
      const label = p ? (p.t || p.e || 'A snapshot') : f.name.replace(/\.[^.]+$/, '').replace(/^(\d{4}-\d{2}-\d{2})-?/, '').replace(/-/g, ' ') || f.name;
      const when = p ? p.d : (f.name.match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];
      return `<li class="w-post" data-file="${esc(f.name)}" data-sha="${esc(f.sha)}" data-search="${esc((label + ' ' + f.name + ' ' + (p ? p.s : '')).toLowerCase())}">
<button type="button" class="w-post-main" data-open>
<span class="w-post-meta">${p ? `<b>${esc(p.n)}</b> · ` : ''}${esc(when)}${p ? '' : ' · <em>not on the site yet</em>'}</span>
<span class="w-post-text">${p && p.t ? `<strong>${esc(p.t)}</strong>` : esc(label)}</span>
</button>
<div class="w-post-acts">${p ? `<a class="icon-btn" href="${esc(link(p.u))}" title="View on site" aria-label="View on site"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></a>` : ''}
<button type="button" class="icon-btn w-del" data-del title="Delete" aria-label="Delete"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button></div>
</li>`;
    };
    app.innerHTML = `<section class="w-list">
<div class="w-list-head"><h1>Your posts</h1><span class="muted">${files.length}</span></div>
<label class="search-field w-filter"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" placeholder="Find a post" data-filter autocomplete="off"></label>
${files.length ? `<ul class="w-posts">${files.map(row).join('')}</ul>` : '<p class="w-lede">Nothing yet. Your first post will show up here.</p>'}
</section>`;
    const filter = $('[data-filter]', app);
    filter.addEventListener('input', () => {
      const q = filter.value.trim().toLowerCase();
      $all('.w-post', app).forEach((li) => { li.hidden = !!q && li.getAttribute('data-search').indexOf(q) === -1; });
    });
    app.onclick = async (e) => {
      const li = e.target.closest('.w-post');
      if (!li) return;
      if (e.target.closest('[data-open]')) { go('write', { edit: li.getAttribute('data-file') }); return; }
      const del = e.target.closest('[data-del]');
      if (!del) return;
      if (del.dataset.armed !== '1') {
        del.dataset.armed = '1';
        del.classList.add('armed');
        toast('Tap delete again to remove it for good');
        setTimeout(() => { del.dataset.armed = ''; del.classList.remove('armed'); }, 3000);
        return;
      }
      del.disabled = true;
      try {
        await delFile('posts/' + li.getAttribute('data-file'), li.getAttribute('data-sha'), `Delete ${li.getAttribute('data-file')}`);
        li.remove();
        toast('Deleted. It’ll disappear from your site in a minute.');
      } catch (ex) { toast(friendly(ex)); del.disabled = false; }
    };
  }

  /* ------------------------------------------------------------ view: profile */
  async function viewProfile() {
    app.onclick = null;
    app.innerHTML = '<div class="w-loading">Loading your profile…</div>';
    let cfg;
    let sha;
    try {
      const f = await getFile('site.config.json');
      sha = f.sha;
      cfg = JSON.parse(b64ToText(f.content));
    } catch (e) {
      app.innerHTML = `<div class="w-card"><h2>Couldn’t load your profile</h2><p class="w-lede">${esc(friendly(e))}</p></div>`;
      return;
    }
    const cur = Array.isArray(cfg.currently) ? cfg.currently : [];
    const field = (k, label, opts = {}) => `<label class="w-label">${label}${opts.help ? `<small>${opts.help}</small>` : ''}${opts.area
      ? `<textarea class="w-input" name="${k}" rows="${opts.rows || 3}">${esc(cfg[k] || '')}</textarea>`
      : `<input class="w-input" name="${k}" value="${esc(cfg[k] || '')}" placeholder="${esc(opts.ph || '')}" autocomplete="off">`}</label>`;
    const curRow = (r) => `<div class="w-cur"><input class="w-input" data-ck value="${esc(r[0] || '')}" placeholder="Label, e.g. Reading"><input class="w-input" data-cv value="${esc(r[1] || '')}" placeholder="Leave empty to hide"><button type="button" class="icon-btn" data-cur-del aria-label="Remove row" title="Remove">×</button></div>`;
    const imgField = (k, label, help) => `<div class="w-label">${label}<small>${help}</small><div class="w-img"><span class="w-img-prev ${k}" data-prev="${k}">${cfg[k] ? `<img src="${esc(state.previews[cfg[k]] || (PREVIEW ? link(cfg[k].slice(1)) : cfg[k]))}" alt="">` : ''}</span>
<label class="btn">Upload<input type="file" accept="image/*" data-upload="${k}" hidden></label>${cfg[k] ? `<button type="button" class="btn" data-img-clear="${k}">Remove</button>` : ''}</div></div>`;
    app.innerHTML = `<section class="w-profile"><form data-profile novalidate>
<h1>Your profile</h1>
<p class="w-lede">Changes show up on your site about a minute after you save.</p>
<fieldset><legend>The basics</legend>
${field('name', 'Name')}
${field('tagline', 'Tagline', { help: 'The line on your banner', area: true, rows: 2 })}
${field('bio', 'Bio', { help: 'Markdown links work: [text](https://…)', area: true, rows: 3 })}
</fieldset>
<fieldset><legend>Currently</legend><p class="w-help">Little cards under your bio. Update them whenever. Empty ones are hidden.</p>
<div data-cur-list>${(cur.length ? cur : [['On my mind', '']]).map(curRow).join('')}</div>
<button type="button" class="btn" data-cur-add>+ Add a card</button></fieldset>
<fieldset><legend>Pictures</legend>
${imgField('avatar', 'Avatar', 'Square works best')}
${imgField('banner', 'Banner', 'Wide, about 1500 × 500. Without one you get the neuron banner.')}
</fieldset>
<fieldset><legend>Details</legend>
${field('location', 'Location', { ph: 'Optional' })}
${field('link', 'Link', { ph: 'https://…' })}
${field('email', 'Email', { ph: 'Adds a Reply button to posts', help: 'Shown publicly' })}
<label class="w-label">Accent color<span class="w-color"><input type="color" name="accent" value="${esc(/^#[0-9a-f]{6}$/i.test(cfg.accent || '') ? cfg.accent : '#ff5a36')}"><span data-accent-hex>${esc(cfg.accent || '#ff5a36')}</span></span></label>
</fieldset>
<div class="w-status" data-status hidden></div>
</form></section>
<div class="w-bar"><div class="w-bar-in"><span class="w-hint">Saved to site.config.json</span><button type="button" class="btn btn-accent w-big" data-save>Save profile</button></div></div>`;
    const form = $('[data-profile]', app);
    const list = $('[data-cur-list]', app);
    const status = $('[data-status]', app);
    $('[data-cur-add]', app).addEventListener('click', () => { list.insertAdjacentHTML('beforeend', curRow(['', ''])); $all('[data-ck]', list).pop().focus(); });
    list.addEventListener('click', (e) => { const b = e.target.closest('[data-cur-del]'); if (b) b.closest('.w-cur').remove(); });
    form.accent.addEventListener('input', () => { $('[data-accent-hex]', app).textContent = form.accent.value; doc.style.setProperty('--accent', form.accent.value); });
    $all('[data-upload]', app).forEach((inp) => inp.addEventListener('change', async () => {
      const k = inp.getAttribute('data-upload');
      const file = inp.files && inp.files[0];
      inp.value = '';
      if (!file) return;
      const prev = $(`[data-prev="${k}"]`, app);
      prev.classList.add('busy');
      try {
        const up = await uploadImage(file, 'public/images', k + '-', k === 'banner' ? 1800 : 600);
        cfg[k] = up.sitePath;
        prev.innerHTML = `<img src="${esc(state.previews[up.sitePath])}" alt="">`;
        toast(`${k === 'banner' ? 'Banner' : 'Avatar'} uploaded. Hit Save profile to use it.`);
      } catch (ex) { toast(friendly(ex)); }
      prev.classList.remove('busy');
    }));
    $all('[data-img-clear]', app).forEach((b) => b.addEventListener('click', () => {
      const k = b.getAttribute('data-img-clear');
      cfg[k] = '';
      $(`[data-prev="${k}"]`, app).innerHTML = '';
      b.remove();
      toast('Removed. Hit Save profile to confirm.');
    }));
    const saveBtn = $('[data-save]', app);
    saveBtn.addEventListener('click', async () => {
      ['name', 'tagline', 'bio', 'location', 'link', 'email'].forEach((k) => { cfg[k] = form[k].value.trim(); });
      if (!cfg.name) { toast('Your name can’t be empty'); form.name.focus(); return; }
      if (cfg.link && !/^https?:\/\//.test(cfg.link)) cfg.link = 'https://' + cfg.link;
      cfg.accent = form.accent.value;
      cfg.currently = $all('.w-cur', list).map((r) => [$('[data-ck]', r).value.trim(), $('[data-cv]', r).value.trim()]).filter((r) => r[0]);
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      try {
        const res = await putFile('site.config.json', textToB64(JSON.stringify(cfg, null, 2) + '\n'), 'Update profile', sha);
        sha = res.content.sha;
        status.hidden = false;
        watchBuild(res.commit.sha, status);
        toast('Profile saved');
      } catch (ex) { toast(friendly(ex)); }
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save profile';
    });
  }

  /* light / dark switch in the header */
  const syncSwitch = () => $all('[data-theme-toggle]').forEach((b) => b.setAttribute('aria-checked', doc.getAttribute('data-theme') === 'dark' ? 'true' : 'false'));
  $all('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => {
    const t = doc.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    doc.setAttribute('data-theme', t);
    store('theme', t);
    syncSwitch();
  }));
  syncSwitch();

  /* ------------------------------------------------------------ start */
  function initialArgs() {
    const q = new URLSearchParams(location.search);
    return { edit: q.get('edit') || '', prompt: q.get('prompt') || '' };
  }
  function startView() {
    const h = location.hash.replace('#', '');
    return ['posts', 'profile', 'details', 'settings'].includes(h) ? h : 'write';
  }
  go(startView(), initialArgs());
})();
