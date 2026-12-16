#!/usr/bin/env node
'use strict';
/*
 * Builds the site:  posts/*.md + site.config.json + public/  ->  dist/
 *   npm run build            clean URLs, for namvuong.me
 *   node build.js --preview  relative links, writes preview/ (works from any folder)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { marked } = require('marked');

const ROOT = __dirname;
const PREVIEW = process.argv.includes('--preview');
const OUT = path.join(ROOT, PREVIEW ? 'preview' : 'dist');

const cfg = {
  name: 'Your Name', domain: '', tagline: '', bio: '', currently: [], location: '', link: '', email: '',
  avatar: '', banner: '', accent: '#ff5a36', timezone: 'UTC', repo: '', branch: 'main', postsPerPage: 30, adminPath: 'adminnam',
  ...JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')),
};
const DOMAIN = (cfg.domain || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
const SITE_URL = DOMAIN ? `https://${DOMAIN}` : '';
const REPO = /^[\w.-]+\/[\w.-]+$/.test(cfg.repo || '') && !/^your-/.test(cfg.repo) ? cfg.repo : '';
const ACCENT = /^#[0-9a-f]{3,8}$/i.test(cfg.accent) ? cfg.accent : '#ff5a36';
const PER_PAGE = Math.max(5, +cfg.postsPerPage || 30);
const ADMIN = String(cfg.adminPath || 'adminnam').toLowerCase().replace(/[^a-z0-9-]+/g, '') || 'adminnam';

marked.setOptions({ gfm: true, breaks: true });

/* ================================================================== helpers */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const decode = (s) => s
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(amp|lt|gt|quot|nbsp);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }[e]));
const stripHtml = (html) => decode(html
  .replace(/<\/?(p|div|li|ul|ol|h\d|blockquote|pre|br|hr|tr|td|th|table|img|figure)\b[^>]*>/gi, ' ')
  .replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
function excerpt(text, n) {
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s.,;:!?-]+$/, '') + '…';
}
const abs = (u) => (/^https?:/.test(u) ? u : SITE_URL + u);
const hash = (s) => crypto.createHash('md5').update(s).digest('hex').slice(0, 8);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const normTag = (t) => String(t).toLowerCase().trim().replace(/^#/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const yes = (v) => /^(true|yes|1)$/i.test(String(v || '').trim());
function seeded(seed) {
  let s = 0;
  for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
  s = s || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ================================================================== time (all in cfg.timezone) */

function zoneParts(date) {
  const p = {};
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: cfg.timezone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  for (const { type, value } of f.formatToParts(date)) p[type] = value;
  return p;
}
function zonedToDate(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = (t) => {
    const p = zoneParts(new Date(t));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}
function parseDate(str) {
  str = String(str).trim();
  if (/T.*(Z|[+-]\d\d:?\d\d)$/i.test(str)) { const d = new Date(str); return isNaN(d) ? null : d; }
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  return zonedToDate(+m[1], +m[2], +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
}
const dayKey = (date) => { const p = zoneParts(date); return `${p.year}-${p.month}-${p.day}`; };
const addDays = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const fmt = (date, opts) => new Intl.DateTimeFormat('en-US', { timeZone: cfg.timezone, ...opts }).format(date);
const NOW = new Date();
const THIS_YEAR = zoneParts(NOW).year;
const sameYear = (date) => zoneParts(date).year === THIS_YEAR;
const shortDate = (date) => fmt(date, sameYear(date) ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
const clock = (p) => (p.hasTime ? fmt(p.date, { hour: 'numeric', minute: '2-digit' }) : '');
function longDate(p) {
  const d = fmt(p.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  return p.hasTime ? `${clock(p)} · ${d}` : d;
}

/* ================================================================== posts */

function frontMatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---[ \t]*(\n|$)/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    let v = line.slice(i + 1).trim();
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    meta[line.slice(0, i).trim().toLowerCase()] = v;
  }
  return { meta, body: raw.slice(m[0].length) };
}

/* Turns #topics written in the text into links (never inside links or code). */
function linkHashtags(html, found) {
  let skip = 0;
  return html.split(/(<[^>]+>)/).map((part) => {
    if (part.startsWith('<')) {
      const m = part.match(/^<(\/?)(a|code|pre)\b/i);
      if (m) skip = Math.max(0, skip + (m[1] ? -1 : 1));
      return part;
    }
    if (skip) return part;
    return part.replace(/(^|[\s(])#([a-z][a-z0-9-]{1,40})\b/gi, (all, pre, t) => {
      const tag = normTag(t);
      found.add(tag);
      return `${pre}<a class="hashtag" href="/topics/${tag}/">#${t}</a>`;
    });
  }).join('');
}

function loadPosts() {
  const dir = path.join(ROOT, 'posts');
  if (!fs.existsSync(dir)) return [];
  const seen = new Set();
  const out = [];
  for (const file of fs.readdirSync(dir).sort()) {
    if (!/\.(md|markdown|txt)$/i.test(file) || /^[_.]/.test(file)) continue;
    const raw = fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    let { meta, body } = frontMatter(raw);
    if (yes(meta.draft)) continue;
    const stem = file.replace(/\.[^.]+$/, '');
    const dateStr = meta.date || (stem.match(/^\d{4}-\d{2}-\d{2}/) || [])[0];
    const date = dateStr && parseDate(dateStr);
    if (!date) {
      console.warn(`! Skipped ${file}: no date. Name it like 2026-12-04-something.md or add "date: 2026-12-04" at the top.`);
      continue;
    }
    let title = meta.title || '';
    const h = body.match(/^\s*#[ \t]+(.+)(\n|$)/);
    if (!title && h) { title = h[1].trim(); body = body.slice(h[0].length); }
    body = body.trim();
    if (!body && !title) continue;

    let slug = (meta.slug || stem).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'post';
    while (seen.has(slug)) slug += '-2';
    seen.add(slug);

    const tags = new Set(String(meta.tags || meta.topics || '').replace(/[[\]]/g, '').split(',').map(normTag).filter(Boolean));
    const html = body ? linkHashtags(marked.parse(body), tags) : '';
    const text = stripHtml(html);
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => ({
      src: decode((m[0].match(/\bsrc="([^"]*)"/) || [])[1] || ''),
      alt: decode((m[0].match(/\balt="([^"]*)"/) || [])[1] || ''),
    })).filter((i) => i.src);

    out.push({
      file, stem, slug, url: `/p/${slug}/`, date, day: dayKey(date), hasTime: /\d:\d\d/.test(dateStr),
      title, pinned: yes(meta.pinned), mood: (meta.mood || '').slice(0, 40), long: !!title || (text ? text.split(/\s+/).length : 0) > 250,
      tags: [...tags], topicText: stripHtml(html.replace(/<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>/gi, ' ')), html, text, words: text ? text.split(/\s+/).length : 0, images,
    });
  }
  out.sort((a, b) => b.date - a.date || b.stem.localeCompare(a.stem));
  out.forEach((p, i) => { p.num = out.length - i; });
  return out;
}

const posts = loadPosts();
const pinned = posts.filter((p) => p.pinned);
const summary = (p) => p.title || excerpt(p.text, 80) || (p.images.length ? 'A snapshot' : 'A thought');
const numLabel = (p) => `#${String(p.num).padStart(3, '0')}`;
const minutes = (p) => Math.max(1, Math.round(p.words / 230));

/* ------------------------------------------------------------------ automatic topics
   Reads every post, finds the subjects that come up across several posts (single words or two-word
   phrases like "side projects"), and gives each post up to three of them. Nothing to tag by hand. */
const STOP = new Set(`a about above across actually after again against ago ahead all almost alone along already also although always am among an and another any anybody anyone anything anyway anywhere are aren't around as ask asked asking at away back bad be became because become becomes been before began begin behind being believe below best better between big bit both but by call came can can't cannot case certain certainly change clear clearly come comes coming could couldn't day days did didn't different do does doesn't doing don't done down during each early easy either else end enough entire especially etc even ever every everybody everyone everything exactly example far feel feeling feels felt few find finally first five for found four from full fun get gets getting give given gives go goes going gone good got great had hadn't half happen happened hard has hasn't have haven't having he he'd he's head hear heard help her here hers herself high him himself his hit hold home honestly hope how however i i'd i'll i'm i've idea if important in instead into is isn't it it's its itself just keep kept kind knew know known knows last late later least less let let's life like liked likely line little long look looked looking looks lot lots made main make makes making many may maybe me mean means meant might mind minute minutes more most mostly much must my myself near need needed needs never new next nice night no nobody none nor not nothing now of off often oh ok okay old on once one ones only onto open or other others otherwise our ours ourselves out over own part past people perhaps place point pretty probably put quite rather read real really reason right said same saw say saying says second see seem seemed seems seen self sense set several she should shouldn't show simply since small so some somebody someone something sometimes somewhat soon sort start started still stuff such sure take taken takes taking talk tell than thank thanks that that's the their theirs them themselves then there there's these they they'd they're thing things think thinking thought though three through time times to today together told tomorrow too took top toward towards tried true try trying turn two under until up upon us use used using usually very via want wanted wants was wasn't watch way ways we we'd we're we've week weeks well went were weren't what what's whatever when where whether which while who whole whom whose why will with within without won't wonder word words work worked works would wouldn't wow yeah year years yes yesterday yet you you'd you'll you're you've your yours yourself sample post posts thoughts this those here there's such ago ask big bit boy did end far few get got had has her him his how its let lot man may men new now off old one our out own put ran run saw say see set she sit too top try two use via was way who why yes yet you all and any are but can for not the day dont didnt doesnt isnt cant wont im ive ill id youre theyre thats whats lets`.split(/\s+/));
const singular = (w) => {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is|ous|ics)$/.test(w)) return w.slice(0, -1);
  return w;
};
function autoTopics() {
  const N = posts.length;
  const df = new Map();
  const surface = new Map();
  for (const p of posts) {
    const words = ((p.title + ' ').repeat(3) + ' ' + p.topicText).toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/[’‘]/g, "'").match(/[a-z][a-z'-]*[a-z]/g) || [];
    const tf = new Map();
    let prev = null;
    for (const raw of words) {
      const w = raw.replace(/'s$/, '');
      if (w.length < 3 || STOP.has(w) || STOP.has(raw) || STOP.has(w.replace(/'/g, ''))) { prev = null; continue; }
      const k = singular(w.replace(/'/g, ''));
      const sf = surface.get(k) || new Map();
      sf.set(w, (sf.get(w) || 0) + 1);
      surface.set(k, sf);
      tf.set(k, (tf.get(k) || 0) + 1);
      if (prev) { const b = prev + ' ' + k; tf.set(b, (tf.get(b) || 0) + 1); }
      prev = k;
    }
    p.tf = tf;
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  }
  const label = (t) => t.split(' ').map((k) => [...(surface.get(k) || new Map([[k, 1]]))].sort((a, b) => b[1] - a[1])[0][0]).join('-');
  for (const p of posts) {
    const cands = [...p.tf].map(([t, c]) => {
      const d = df.get(t);
      return { t, c, d, s: (1 + Math.log(c)) * Math.log(1 + N / d) * (t.includes(' ') ? 1.7 : 1) };
    });
    const shared = cands.filter((x) => x.d >= 2 && (N < 8 || x.d / N <= 0.5) && (!x.t.includes(' ') || x.c >= 1))
      .sort((a, b) => b.s - a.s || b.c - a.c);
    const picked = [];
    for (const x of shared) {
      if (picked.length >= 3) break;
      if (picked.some((y) => y.t.split(' ').includes(x.t) || x.t.split(' ').includes(y.t))) continue;
      picked.push(x);
    }
    if (!picked.length) {
      const own = cands.filter((x) => !x.t.includes(' ')).sort((a, b) => b.c - a.c || b.t.length - a.t.length)[0];
      if (own) picked.push(own);
    }
    const auto = picked.map((x) => normTag(label(x.t)));
    p.tags = [...new Set([...p.tags, ...auto])].slice(0, 4);
    delete p.tf;
  }
}
autoTopics();

/* topics */
const TOPICS = new Map();
for (const p of posts) for (const t of p.tags) {
  if (!TOPICS.has(t)) TOPICS.set(t, { name: t, posts: [] });
  TOPICS.get(t).posts.push(p);
}
const topicList = [...TOPICS.values()].sort((a, b) => b.posts.length - a.posts.length || a.name.localeCompare(b.name));

/* writing activity */
const DAYS = {};
for (const p of posts) DAYS[p.day] = (DAYS[p.day] || 0) + 1;
function streakFrom(todayKey) {
  let k = DAYS[todayKey] ? todayKey : addDays(todayKey, -1);
  let n = 0;
  while (DAYS[k]) { n++; k = addDays(k, -1); }
  return n;
}
const STREAK = streakFrom(dayKey(NOW));
const STARTED = posts.length ? posts[posts.length - 1].date : NOW;

function related(p, n = 3) {
  if (!p.tags.length) return [];
  return posts.filter((q) => q !== p)
    .map((q) => ({ q, s: q.tags.filter((t) => p.tags.includes(t)).length }))
    .filter((x) => x.s)
    .sort((a, b) => b.s - a.s || Math.abs(a.q.date - p.date) - Math.abs(b.q.date - p.date))
    .slice(0, n).map((x) => x.q);
}

/* ================================================================== icons (hand-drawn, 24px stroke) */

const ICONS = {
  thought: '<path d="M12 4c4.4 0 8 2.9 8 6.5S16.4 17 12 17c-.9 0-1.8-.1-2.6-.3L5 19l1-3.6C4.8 14.2 4 12.4 4 10.5 4 6.9 7.6 4 12 4z"/>',
  essay: '<path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8.5 12.5h7M8.5 16.5h5"/>',
  brain: '<circle cx="6" cy="6.5" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="9.5" cy="18" r="2.5"/><circle cx="19" cy="18.5" r="1.6"/><path d="m8.4 7 7.2.7M7 8.8l1.6 6.9M16.4 9.9l-5.3 6.1M12 18.1l5.4.3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/>',
  rss: '<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="6" cy="18" r="1.25" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  location: '<path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  pin: '<path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/>',
  back: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
  share: '<path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  reply: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/>',
  hash: '<path d="M9.5 4 7.5 20M16.5 4l-2 16M4.5 9h15M3.5 15h15"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

/* ================================================================== components */

const themeSwitch = () => `<button class="tt" type="button" role="switch" aria-checked="false" aria-label="Dark mode" title="Light / dark" data-theme-toggle><span class="tt-knob">${icon('sun')}${icon('moon')}</span></button>`;

const INITIALS = (cfg.initials || cfg.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('')).toUpperCase();
const avatar = (cls) => cfg.avatar
  ? `<span class="avatar ${cls}"><img src="${esc(cfg.avatar)}" alt="${esc(cfg.name)}"></span>`
  : `<span class="avatar ${cls}" aria-hidden="true">${esc(INITIALS)}</span>`;
const timeTag = (p, label) => `<time datetime="${p.date.toISOString()}" title="${esc(longDate(p))}">${esc(label)}</time>`;
const tagChips = (p) => p.tags.map((t) => `<a class="chip" href="/topics/${t}/">#${esc(t)}</a>`).join('');

function actions(p, cls = 't-actions') {
  const url = SITE_URL ? SITE_URL + p.url : p.url;
  const a = [];
  if (cfg.email) a.push(`<a class="act" href="mailto:${esc(cfg.email)}?subject=${encodeURIComponent('Re: ' + summary(p))}" title="Reply by email">${icon('reply')}<span>Reply</span></a>`);
  a.push(`<button class="act" type="button" data-copy="${esc(url)}" title="Copy link">${icon('link')}<span>Copy link</span></button>`);
  a.push(`<button class="act" type="button" data-share="${esc(url)}" data-title="${esc(summary(p))}" title="Share">${icon('share')}<span>Share</span></button>`);
  a.push(`<a class="act owner-only" href="/${ADMIN}/?edit=${encodeURIComponent(p.file)}" title="Edit">${icon('pen')}<span>Edit</span></a>`);
  return `<div class="${cls}">${a.join('')}</div>`;
}

function metaLine(p, full) {
  const bits = [`<a class="t-num" href="${p.url}">${numLabel(p)}</a>`];
  const when = full ? (p.hasTime ? `${shortDate(p.date)}, ${clock(p)}` : shortDate(p.date)) : (clock(p) || shortDate(p.date));
  bits.push(`<a class="t-time" href="${p.url}">${timeTag(p, when)}</a>`);
  if (p.title) bits.push('<span class="kind kind-article">Article</span>');
  else if (p.words > 250) bits.push(`<span>${minutes(p)} min read</span>`);
  if (p.mood) bits.push(`<span class="mood">feeling ${esc(p.mood)}</span>`);
  return `<div class="t-meta">${bits.join('<span class="sep" aria-hidden="true">·</span>')}</div>`;
}

function thoughtCard(p, opt = {}) {
  let body;
  if (p.title) {
    // Articles: a preview card in the feed; the whole card opens the full article
    const cover = p.images[0];
    body = `<a class="article-card" href="${p.url}">${cover ? `<img class="a-cover" src="${esc(cover.src)}" alt="" loading="lazy">` : ''}<span class="a-in">
<span class="a-title">${esc(p.title)}</span>
<span class="a-sub">By ${esc(cfg.name)} · ${esc(fmt(p.date, { month: 'long', day: 'numeric', year: 'numeric' }))} · ${minutes(p)} min read</span>
${p.text ? `<span class="a-ex">${esc(excerpt(p.text, 240))}</span>` : ''}
<span class="a-cta">Read article <span aria-hidden="true">→</span></span>
</span></a>`;
  } else {
    const clampIt = p.text.length > 520;
    body = `${p.html ? `<div class="prose${clampIt ? ' clamp' : ''}">${p.html}</div>` : ''}${clampIt ? `<a class="more" href="${p.url}">Keep reading</a>` : ''}`;
  }
  return `<article class="thought${p.title ? ' is-article' : ''}${opt.pinned ? ' is-pinned' : ''}">
<span class="node" aria-hidden="true"></span>
<div class="t-main">
${opt.pinned ? `<div class="pin-label">${icon('pin')}Start here</div>` : ''}${metaLine(p, opt.pinned || opt.fullDate)}
${body}
<div class="t-foot"><div class="chips">${tagChips(p)}</div>${actions(p)}</div>
</div>
</article>`;
}

function dayDivider(p) {
  const date = fmt(p.date, sameYear(p.date) ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' });
  return `<div class="day" data-day="${p.day}"><span class="day-rel">${esc(fmt(p.date, { weekday: 'long' }))}</span><span class="day-date">${esc(date)}</span></div>`;
}

function timeline(list, pinnedList = []) {
  let html = '';
  if (pinnedList.length) html += `<div class="pinned-wrap">${pinnedList.map((p) => thoughtCard(p, { pinned: true })).join('')}</div>`;
  if (!list.length) return html;
  html += '<div class="timeline">';
  let day = '';
  for (const p of list) {
    if (p.day !== day) { day = p.day; html += dayDivider(p); }
    html += thoughtCard(p);
  }
  return html + '</div>';
}

function emptyState(head, sub) {
  return `<div class="empty"><h3>${esc(head)}</h3><p>${sub}</p></div>`;
}

/* ---------- generated banner: a field of "neurons" that fire */
function bannerSvg() {
  const rnd = seeded(cfg.name + 'brain');
  const W = 1500;
  const H = 500;
  const pts = [];
  for (let i = 0; i < 70; i++) pts.push({ x: rnd() * W, y: rnd() * H, r: 1.5 + rnd() * 3.5 });
  const lines = [];
  pts.forEach((a, i) => {
    pts.map((b, j) => ({ j, d: Math.hypot(a.x - b.x, a.y - b.y) }))
      .filter((o) => o.j > i && o.d < 210).sort((x, y) => x.d - y.d).slice(0, 2)
      .forEach((o) => lines.push(`<line x1="${a.x.toFixed(0)}" y1="${a.y.toFixed(0)}" x2="${pts[o.j].x.toFixed(0)}" y2="${pts[o.j].y.toFixed(0)}"/>`));
  });
  const dots = pts.map((p, i) => `<circle cx="${p.x.toFixed(0)}" cy="${p.y.toFixed(0)}" r="${p.r.toFixed(1)}"${i % 6 === 0 ? ` class="fire" style="animation-delay:${(rnd() * 6).toFixed(1)}s"` : ''}/>`).join('');
  return `<svg class="neurons" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g class="syn">${lines.join('')}</g><g class="cells">${dots}</g></svg>`;
}

/* ---------- brain map: topics as nodes, linked when they share a thought */
function brainMap() {
  if (!topicList.length) return '';
  const W = 600;
  const H = 460;
  const rnd = seeded(cfg.name + 'map');
  const idx = new Map(topicList.map((t, i) => [t.name, i]));
  const nodes = topicList.map((t) => ({
    t, x: W / 2 + (rnd() - 0.5) * W * 0.5, y: H / 2 + (rnd() - 0.5) * H * 0.5,
    r: 7 + 6 * Math.sqrt(t.posts.length),
  }));
  const linkW = new Map();
  for (const p of posts) for (let i = 0; i < p.tags.length; i++) for (let j = i + 1; j < p.tags.length; j++) {
    const k = [p.tags[i], p.tags[j]].sort().join('|');
    linkW.set(k, (linkW.get(k) || 0) + 1);
  }
  const edges = [...linkW].map(([k, w]) => { const [a, b] = k.split('|'); return { a: nodes[idx.get(a)], b: nodes[idx.get(b)], w }; });
  const PAD_X = 70;
  const PAD_Y = 40;
  for (let it = 0; it < 500; it++) {
    const alpha = 1 - it / 500;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      const d2 = Math.max(dx * dx + dy * dy, 25);
      const f = (16000 / d2) * alpha;
      const d = Math.sqrt(d2);
      dx /= d; dy /= d;
      a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
    }
    for (const e of edges) {
      const dx = e.b.x - e.a.x;
      const dy = e.b.y - e.a.y;
      const d = Math.max(Math.hypot(dx, dy), 1);
      const f = (d - 150) * 0.03 * alpha * Math.min(e.w, 3);
      e.a.x += (dx / d) * f; e.a.y += (dy / d) * f; e.b.x -= (dx / d) * f; e.b.y -= (dy / d) * f;
    }
    for (const n of nodes) {
      n.x += (W / 2 - n.x) * 0.012 * alpha;
      n.y += (H / 2 - n.y) * 0.012 * alpha;
      n.x = Math.min(W - PAD_X, Math.max(PAD_X, n.x));
      n.y = Math.min(H - PAD_Y - n.r, Math.max(PAD_Y + n.r, n.y));
    }
  }
  // stretch the settled layout so it fills the canvas
  if (nodes.length > 1) {
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const maxR = Math.max(...nodes.map((n) => n.r));
    for (const n of nodes) {
      n.x = x1 - x0 < 1 ? W / 2 : PAD_X + ((n.x - x0) / (x1 - x0)) * (W - 2 * PAD_X);
      n.y = y1 - y0 < 1 ? H / 2 : PAD_Y + maxR + ((n.y - y0) / (y1 - y0)) * (H - 2 * PAD_Y - 2 * maxR - 16);
    }
  } else nodes[0].x = W / 2, nodes[0].y = H / 2;
  const maxN = topicList[0].posts.length;
  const lines = edges.map((e) => `<line data-a="${esc(e.a.t.name)}" data-b="${esc(e.b.t.name)}" x1="${e.a.x.toFixed(1)}" y1="${e.a.y.toFixed(1)}" x2="${e.b.x.toFixed(1)}" y2="${e.b.y.toFixed(1)}" stroke-width="${(1 + e.w * 0.8).toFixed(1)}"/>`).join('');
  const cells = nodes.map((n) => `<a href="/topics/${n.t.name}/" class="bm-node" data-t="${esc(n.t.name)}"><title>#${esc(n.t.name)}: ${plural(n.t.posts.length, 'thought')}</title><circle class="halo" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${(n.r + 7).toFixed(1)}"/><circle class="core" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" style="opacity:${(0.45 + 0.55 * (n.t.posts.length / maxN)).toFixed(2)}"/><text x="${n.x.toFixed(1)}" y="${(n.y + n.r + 16).toFixed(1)}">#${esc(n.t.name)}</text></a>`).join('');
  return `<svg class="brainmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of topics I write about"><g class="bm-links">${lines}</g>${cells}</svg>`;
}

function currentlyBlock() {
  const rows = (Array.isArray(cfg.currently) ? cfg.currently : [])
    .filter((r) => Array.isArray(r) && r[0] && r[1]);
  if (!rows.length) return '';
  return `<dl class="now">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${marked.parseInline(String(v))}</dd></div>`).join('')}</dl>`;
}

function profileHeader(tab) {
  const meta = [];
  if (cfg.location) meta.push(`<li>${icon('location')}<span>${esc(cfg.location)}</span></li>`);
  if (cfg.link) meta.push(`<li>${icon('link')}<a href="${esc(cfg.link)}" rel="me">${esc(cfg.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a></li>`);
  meta.push(`<li>${icon('calendar')}<span>Thinking out loud since ${esc(fmt(STARTED, { month: 'long', year: 'numeric' }))}</span></li>`);
  const tabs = [['thoughts', '/', 'Thoughts'], ['snapshots', '/snapshots/', 'Snapshots'], ['brain', '/brain/', 'Brain map']]
    .map(([k, href, label]) => `<a href="${href}"${k === tab ? ' class="active" aria-current="page"' : ''}>${label}</a>`).join('');
  return `<div class="topbar"><div class="tb-text"><h2 class="tb-title">${esc(cfg.name)}</h2><div class="tb-sub">${plural(posts.length, 'thought')}</div></div><div class="tb-right"><button class="tb-btn" type="button" data-random title="Read a random thought">${icon('dice')}<span>Random</span></button>${themeSwitch()}</div></div>
<div class="banner">${cfg.banner ? `<img src="${esc(cfg.banner)}" alt="">` : bannerSvg()}${cfg.tagline ? `<p class="tagline">${esc(cfg.tagline)}</p>` : ''}</div>
<section class="profile">
<div class="profile-row">${avatar('avatar-xl')}<div class="profile-btns"><a class="btn owner-only" href="/${ADMIN}/#profile">Edit profile</a></div></div>
<h1 class="pname">${esc(cfg.name)}</h1>
${DOMAIN ? `<div class="pdomain">${esc(DOMAIN)}</div>` : ''}
${cfg.bio ? `<p class="bio">${marked.parseInline(cfg.bio)}</p>` : ''}
${currentlyBlock()}
<ul class="pmeta">${meta.join('')}</ul>
<div class="pstats"><span><b>${posts.length}</b> thoughts</span><span><b data-streak>${STREAK}</b> day streak</span><span><b>${topicList.length}</b> topics</span></div>
</section>
<nav class="tabs">${tabs}</nav>`;
}

function leftNav(active) {
  const item = (k, href, ic, label) => `<a class="navlink${k === active ? ' active' : ''}" href="${href}">${icon(ic)}<span>${label}</span></a>`;
  return `<header class="leftnav"><div class="leftnav-inner">
<nav>
${item('thoughts', '/', 'thought', 'Thoughts')}
${item('brain', '/brain/', 'brain', 'Brain map')}
${item('all', '/all/', 'list', 'All thoughts')}
</nav>
<a class="postbtn owner-only" href="/${ADMIN}/" aria-label="Write a new thought">${icon('pen')}<span>Write</span></a>
</div></header>`;
}

function sidebar() {
  return `<aside class="side"><div class="side-inner">
<div class="search"><label class="search-field">${icon('search')}<input type="search" placeholder="Search my brain" autocomplete="off" data-search aria-label="Search all thoughts"></label><div class="search-results" hidden></div></div>
<section class="box prompt owner-only" data-prompt hidden></section>
<section class="box box-heat"><h3>Brain activity</h3><div class="heat">
<div class="heat-top"><div><span class="streak-big" data-streak>${STREAK}</span>-day streak</div><div class="muted" data-year-count></div></div>
<div class="heat-grid" data-heat></div>
</div></section>
<footer class="side-foot">© ${THIS_YEAR} ${esc(cfg.name)} · <a href="/feed.xml">RSS</a> · <a href="/all/">All thoughts</a>${cfg.email ? ` · <a href="mailto:${esc(cfg.email)}">Email</a>` : ''}</footer>
</div></aside>`;
}

/* ================================================================== page shell */

const HEAD_SCRIPT = `(function(){try{var d=document.documentElement,s=localStorage,q=location.search,t=s.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');d.setAttribute('data-theme',t);if(/[?&]owner\\b/.test(q))s.setItem('owner','1');if(/[?&]notowner\\b/.test(q))s.removeItem('owner');if(s.getItem('owner'))d.classList.add('owner')}catch(e){}})();`;
const FONTS = 'https://fonts.googleapis.com/css2?family=Gabarito:wght@500;600;700;800;900&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&display=swap';
const ASSETS = {};
let SIDEBAR = '';

function layout({ title, description, pagePath, active = '', main, image, type = 'website', noindex = false }) {
  const depth = pagePath.split('/').filter(Boolean).length;
  const root = PREVIEW ? (depth ? '../'.repeat(depth) : './') : '/';
  const canonical = SITE_URL && !noindex ? SITE_URL + pagePath : '';
  const og = image ? abs(image) : cfg.banner ? abs(cfg.banner) : cfg.avatar ? abs(cfg.avatar) : '';
  const desc = description || cfg.tagline || stripHtml(marked.parseInline(cfg.bio || ''));
  return `<!DOCTYPE html>
<html lang="en" data-root="${root}"${PREVIEW ? ' data-preview' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}${canonical ? `<link rel="canonical" href="${canonical}">\n<meta property="og:url" content="${canonical}">\n` : ''}<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${og ? `<meta property="og:image" content="${esc(og)}">\n` : ''}<meta name="twitter:card" content="${og ? 'summary_large_image' : 'summary'}">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.name)}" href="/feed.xml">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/style.css?v=${ASSETS.css}">
<style>:root{--accent:${ACCENT}}</style>
<script>${HEAD_SCRIPT}</script>
</head>
<body>
<div class="shell">
${leftNav(active)}
<main class="main" id="main">
${main}
</main>
${SIDEBAR}
</div>
<div class="toast" role="status" aria-live="polite"></div>
<script src="/days.js?v=${ASSETS.days}"></script>
<script src="/app.js?v=${ASSETS.js}" defer></script>
</body>
</html>
`;
}

/* Preview builds make every root-relative link relative (with index.html). */
function finalize(html, depth) {
  if (!PREVIEW) return html;
  const up = depth ? '../'.repeat(depth) : './';
  return html.replace(/\b(href|src)="\/(?!\/)([^"#?]*)([^"]*)"/g, (m, attr, p, rest) => {
    if (p === '' || p.endsWith('/')) p += 'index.html';
    return `${attr}="${up}${p}${rest}"`;
  });
}
function writeFile(rel, content) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}
function writePage_(pagePath, html) {
  writeFile(path.join(pagePath, 'index.html'), finalize(html, pagePath.split('/').filter(Boolean).length));
}
const backBar = (title, sub = '') => `<div class="topbar"><a class="back" href="/" aria-label="Back to all thoughts">${icon('back')}</a><div class="tb-text"><h2 class="tb-title">${title}</h2>${sub ? `<div class="tb-sub">${sub}</div>` : ''}</div><div class="tb-right">${themeSwitch()}</div></div>`;

/* ================================================================== pages */

function listPages({ base, tab, items, empty, withPinned, label }) {
  const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
  for (let i = 0; i < pages; i++) {
    const pagePath = `/${base}${i ? `page/${i + 1}/` : ''}`;
    const slice = items.slice(i * PER_PAGE, (i + 1) * PER_PAGE);
    const feed = timeline(slice, i === 0 && withPinned ? pinned : []) || empty;
    const prev = i === 0 ? '' : i === 1 ? `/${base}` : `/${base}page/${i}/`;
    const next = i + 1 < pages ? `/${base}page/${i + 2}/` : '';
    const pager = prev || next
      ? `<nav class="pager">${prev ? `<a href="${prev}">← Newer</a>` : '<span></span>'}<span class="muted">Page ${i + 1} of ${pages}</span>${next ? `<a href="${next}">Older →</a>` : '<span></span>'}</nav>`
      : '';
    writePage_(pagePath, layout({
      title: `${cfg.name}${label ? ` · ${label}` : ''}${i ? ` · Page ${i + 1}` : ''}`,
      pagePath, active: tab, type: 'profile',
      main: profileHeader(tab) + `<div class="feed">${feed}</div>` + pager,
    }));
  }
}

function snapshotsPage() {
  const imgs = posts.flatMap((p) => p.images.map((img) => ({ ...img, p })));
  const body = imgs.length
    ? `<div class="snaps">${imgs.map((m) => `<a href="${m.p.url}" title="${esc(summary(m.p))}"><img src="${esc(m.src)}" alt="${esc(m.alt)}" loading="lazy"><span>${esc(shortDate(m.p.date))}</span></a>`).join('')}</div>`
    : emptyState('No snapshots yet', 'Any thought with a picture in it shows up here.');
  writePage_('/snapshots/', layout({ title: `${cfg.name} · Snapshots`, pagePath: '/snapshots/', active: 'thoughts', type: 'profile', main: profileHeader('snapshots') + body }));
}

function brainPage() {
  const map = brainMap();
  const list = topicList.map((t) => `<a class="topic-row" href="/topics/${t.name}/"><span class="tr-name">#${esc(t.name)}</span><span class="tr-last">${esc(summary(t.posts[0]))}</span><span class="tr-n">${t.posts.length}</span></a>`).join('');
  const body = map
    ? `<div class="bm-wrap"><p class="bm-intro">The subjects that keep coming up in my writing, found automatically. Bigger dots mean I keep coming back to it. Lines connect topics that show up in the same thought. Click one to follow it.</p>${map}</div><h3 class="sec-h">All topics</h3><div class="topic-list">${list}</div>`
    : emptyState('The map is still blank', 'Topics appear here on their own once a few thoughts share a subject. Keep writing.');
  writePage_('/brain/', layout({ title: `${cfg.name} · Brain map`, pagePath: '/brain/', active: 'brain', type: 'profile', main: profileHeader('brain') + body }));
}

function topicPages() {
  for (const t of topicList) {
    const pagePath = `/topics/${t.name}/`;
    writePage_(pagePath, layout({
      title: `#${t.name} · ${cfg.name}`, description: `Everything ${cfg.name} has written about ${t.name}.`, pagePath, active: 'brain',
      main: backBar(`#${esc(t.name)}`, plural(t.posts.length, 'thought')) + `<div class="feed">${timeline(t.posts)}</div>`,
    }));
  }
}

function postPages() {
  posts.forEach((p, i) => {
    const newer = posts[i - 1];
    const older = posts[i + 1];
    const navCard = (q, label) => `<a href="${q.url}"><small>${label} · ${numLabel(q)}</small><span>${esc(summary(q))}</span></a>`;
    const rel = related(p);
    const relHtml = rel.length
      ? `<section class="connected"><h3 class="sec-h">Connected thoughts</h3>${rel.map((q) => `<a class="conn" href="${q.url}"><span class="conn-meta">${numLabel(q)} · ${esc(shortDate(q.date))}${q.tags.filter((t) => p.tags.includes(t)).map((t) => ` · #${esc(t)}`).join('')}</span><span class="conn-text">${esc(summary(q))}</span></a>`).join('')}</section>`
      : '';
    const bits = [numLabel(p), esc(longDate(p))];
    if (p.words > 250) bits.push(`${minutes(p)} min read`);
    if (p.mood) bits.push(`feeling ${esc(p.mood)}`);
    const main = `${backBar(`Thought ${numLabel(p)}`)}
<article class="single">
<div class="byline">${avatar('avatar-md')}<div><a class="by-name" href="/">${esc(cfg.name)}</a><div class="by-meta">${bits.join(' · ')}</div></div></div>
${p.title ? `<div class="s-kind">Article</div><h1 class="s-title">${esc(p.title)}</h1>` : ''}${p.html ? `<div class="prose ${p.long ? 'prose-essay' : 'prose-lg'}">${p.html}</div>` : ''}
${p.tags.length ? `<div class="chips s-tags">${tagChips(p)}</div>` : ''}
${actions(p, 's-actions')}
</article>
${relHtml}
<nav class="pf-nav">${newer ? navCard(newer, 'Newer') : '<span></span>'}${older ? navCard(older, 'Older') : '<span></span>'}</nav>`;
    writePage_(p.url, layout({
      title: p.title ? `${p.title} · ${cfg.name}` : `${cfg.name}, thought ${numLabel(p)}: “${excerpt(p.text, 70) || 'A snapshot'}”`,
      description: excerpt(p.text, 180), pagePath: p.url, main, type: 'article', active: 'thoughts',
      image: p.images[0] && p.images[0].src,
    }));
  });
}

function archivePage() {
  let body = '';
  let year = '';
  let month = '';
  for (const p of posts) {
    const y = p.day.slice(0, 4);
    const m = p.day.slice(0, 7);
    if (y !== year) { if (year) body += '</div>'; body += `<h2 class="arch-year">${y}</h2><div>`; year = y; }
    if (m !== month) { body += `<h3 class="arch-month" id="m-${m}">${esc(fmt(p.date, { month: 'long' }))}</h3>`; month = m; }
    body += `<a class="arch-item" href="${p.url}"><span class="arch-num">${numLabel(p)}</span><time datetime="${p.date.toISOString()}">${esc(fmt(p.date, { month: 'short', day: 'numeric' }))}</time><span class="arch-text">${p.title ? `<b>${esc(p.title)}</b>` : esc(excerpt(p.text, 140) || 'A snapshot')}</span></a>`;
  }
  if (year) body += '</div>';
  writePage_('/all/', layout({
    title: `All thoughts · ${cfg.name}`, description: `Everything ${cfg.name} has written, newest first.`, pagePath: '/all/', active: 'all',
    main: backBar('All thoughts', `${plural(posts.length, 'thought')}, newest first`) + (body || emptyState('Nothing here yet', 'Every thought you write will be listed here.')),
  }));
}

/* Your private admin page. Visitors only ever see the code screen. */
function adminPage() {
  const data = {
    repo: REPO, branch: cfg.branch, tz: cfg.timezone, initials: INITIALS,
    first: cfg.name.split(/\s+/)[0] || '', topics: topicList.map((t) => t.name),
  };
  const root = PREVIEW ? '../' : '/';
  const html = `<!DOCTYPE html>
<html lang="en" data-root="${root}"${PREVIEW ? ' data-preview' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Admin · ${esc(cfg.name)}</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/style.css?v=${ASSETS.css}">
<link rel="stylesheet" href="/write.css?v=${ASSETS.wcss}">
<style>:root{--accent:${ACCENT}}</style>
<script>${HEAD_SCRIPT}</script>
<script>window.WRITE=${JSON.stringify(data).replace(/</g, '\\u003c')};</script>
</head>
<body class="writer">
<header class="w-top"><div class="w-top-in">
<a class="w-home" href="/" aria-label="Back to the site">${icon('back')}<span>Site</span></a>
<nav class="w-tabs" data-tabs hidden><button type="button" data-tab="write" class="active">Write</button><button type="button" data-tab="posts">Posts</button><button type="button" data-tab="profile">Details</button><button type="button" data-tab="settings">Settings</button></nav>
${themeSwitch()}
<button type="button" class="w-logout" data-logout hidden>Lock</button>
</div></header>
<main class="w-main" id="app"><noscript><p class="w-lede">This page needs JavaScript turned on.</p></noscript></main>
<div class="toast" role="status" aria-live="polite"></div>
<script src="https://cdn.jsdelivr.net/npm/marked@15.0.12/marked.min.js"></script>
<script src="/days.js?v=${ASSETS.days}"></script>
<script src="/write.js?v=${ASSETS.wjs}"></script>
</body>
</html>
`;
  writePage_(`/${ADMIN}/`, html);
}

function notFoundPage() {
  writeFile('404.html', finalize(layout({
    title: `Lost thought · ${cfg.name}`, pagePath: '/404.html', noindex: true,
    main: backBar('Not found') + emptyState('That thought slipped my mind', 'This page doesn’t exist. Try the search, a <button class="linklike" type="button" data-random>random thought</button>, or <a href="/">start from the top</a>.'),
  }), 0));
}

function feeds() {
  const absHtml = (html) => html.replace(/\b(src|href)="\/(?!\/)/g, `$1="${SITE_URL}/`);
  const cdata = (s) => `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
  const items = posts.slice(0, 50).map((p) => `<item>
<title>${esc(summary(p))}</title>
<link>${SITE_URL}${p.url}</link>
<guid isPermaLink="true">${SITE_URL}${p.url}</guid>
<pubDate>${p.date.toUTCString()}</pubDate>
${p.tags.map((t) => `<category>${esc(t)}</category>`).join('')}
<description>${cdata(absHtml(p.html))}</description>
</item>`).join('\n');
  writeFile('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(cfg.name)}</title>
<link>${SITE_URL}/</link>
<description>${esc(cfg.tagline || stripHtml(marked.parseInline(cfg.bio || '')) || cfg.name)}</description>
<language>en</language>
<lastBuildDate>${NOW.toUTCString()}</lastBuildDate>
<atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>
`);
  const urls = ['/', '/snapshots/', '/brain/', '/all/', ...topicList.map((t) => `/topics/${t.name}/`), ...posts.map((p) => p.url)];
  writeFile('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `<url><loc>${SITE_URL}${u}</loc></url>`).join('\n')}
</urlset>
`);
  writeFile('robots.txt', `User-agent: *\nAllow: /\n${SITE_URL ? `Sitemap: ${SITE_URL}/sitemap.xml\n` : ''}`);
}

/* ================================================================== go */

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
if (fs.existsSync(path.join(ROOT, 'public'))) fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });

const css = fs.readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
const days = `window.SITE=${JSON.stringify({ tz: cfg.timezone, repo: REPO, branch: cfg.branch, days: DAYS, admin: ADMIN, posts: posts.map((p) => p.url.slice(1)) })};\n`;
writeFile('style.css', css);
writeFile('app.js', js);
writeFile('days.js', days);
const wjs = fs.readFileSync(path.join(ROOT, 'src/write.js'), 'utf8');
const wcss = fs.readFileSync(path.join(ROOT, 'src/write.css'), 'utf8');
writeFile('write.js', wjs);
writeFile('write.css', wcss);
Object.assign(ASSETS, { css: hash(css), js: hash(js), days: hash(days), wjs: hash(wjs), wcss: hash(wcss) });

writeFile('search.json', JSON.stringify(posts.map((p) => ({
  u: p.url.slice(1), f: p.file, n: numLabel(p), d: fmt(p.date, { month: 'short', day: 'numeric', year: 'numeric' }),
  t: p.title, e: excerpt(p.text, 160), g: p.tags, s: [p.title, p.text, ...p.tags.map((t) => '#' + t), p.mood].join(' ').toLowerCase(),
}))));
if (!fs.existsSync(path.join(OUT, 'favicon.svg'))) {
  writeFile('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="${ACCENT}"/><text x="32" y="42" font-family="system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif" font-size="26" font-weight="800" fill="#fff" text-anchor="middle">${esc(INITIALS)}</text></svg>`);
}
writeFile('.nojekyll', '');
if (!PREVIEW && DOMAIN) writeFile('CNAME', DOMAIN + '\n');

SIDEBAR = sidebar();
listPages({ base: '', tab: 'thoughts', items: posts.filter((p) => !p.pinned), withPinned: true, empty: emptyState('No thoughts yet', 'Add a Markdown file to <code>posts/</code> and it shows up here.') });
snapshotsPage();
brainPage();
topicPages();
postPages();
archivePage();
notFoundPage();
adminPage();
feeds();

console.log(`Built ${plural(posts.length, 'thought')} (${plural(topicList.length, 'topic')}) → ${path.relative(ROOT, OUT)}/`);
