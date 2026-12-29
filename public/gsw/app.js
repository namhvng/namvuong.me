'use strict';
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const store = { get(k) { try { return localStorage.getItem(k) } catch { return null } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { } } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = u => btoa(String.fromCharCode(...u)), ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let D, P, T, G, CUR, SKI = {};

/* ---------- unlock ---------- */
let BIN;
const gunzip = async u => JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
async function deriveBits(pw) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: BIN.slice(4, 20), iterations: 600000 }, k, 256));
}
async function open_(bits) {
  const k = await crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['decrypt']);
  return gunzip(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: BIN.slice(20, 32), additionalData: BIN.slice(0, 4) }, k, BIN.slice(32)));
}
async function boot() {
  const r = await fetch('data.bin', { cache: 'no-cache' });
  if (!r.ok) { $('#lock').hidden = false; $('#err').textContent = 'The data file could not be loaded. Refresh to try again.'; return }
  BIN = new Uint8Array(await r.arrayBuffer());
  if (new TextDecoder().decode(BIN.slice(0, 4)) === 'GSW0') return start(await gunzip(BIN.slice(4)), true);
  const saved = store.get('gsw-key');
  if (saved) try { return start(await open_(ub64(saved))) } catch { store.set('gsw-key', null) }
  $('#lock').hidden = false; $('#pw').focus();
}
$('#lf').onsubmit = async e => {
  e.preventDefault(); const go = $('#go'); go.disabled = true; go.textContent = 'Opening…'; $('#err').textContent = '';
  try { const bits = await deriveBits($('#pw').value.trim()); const d = await open_(bits); if ($('#keep').checked) store.set('gsw-key', b64(bits)); $('#pw').value = ''; start(d) }
  catch { $('#err').textContent = 'That password didn’t work.'; $('#pw').select() }
  go.disabled = false; go.textContent = 'Open';
};
$('#out').onclick = () => { store.set('gsw-key', null); location.reload() };
const thm = () => $('#theme').textContent = document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark'; thm();
$('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('theme', t); thm(); route() };

/* ---------- helpers ---------- */
const VIEWS = [['warriors', 'Warriors'], ['players', 'Players'], ['stats', 'Stats'], ['compare', 'Compare'], ['lineups', 'Lineups'], ['targets', 'Targets'], ['cap', 'Cap'], ['scout', 'Scouting'], ['changes', 'Changes'], ['data', 'Data']];
function start(d, local) {
  D = d; P = d.players; T = d.teams; G = d.meta.gsw; CUR = d.meta.season; d.skills.forEach((s, i) => SKI[s[0]] = i); d.adv?.defs.forEach((s, i) => AX[s[0]] = i);
  $('#lock').hidden = true; $('#app').hidden = false; if (local) $('#out').hidden = true;
  const old = (Date.now() - new Date(d.meta.built)) / 864e5; if (old > 9) { $('#stale').hidden = false; $('#stale').textContent = `Last updated ${Math.floor(old)} days ago. Updates have stopped.` }
  $('#nav').innerHTML = VIEWS.map(v => `<a href="#${v[0]}">${v[1]}</a>`).join(''); addEventListener('hashchange', route); route();
}
const fx = (v, d = 1) => v == null ? '–' : (+v).toFixed(d), sg = (v, d = 1) => { if (v == null) return '–'; const a = Math.abs(v).toFixed(d); return (+a === 0 ? '' : v > 0 ? '+' : '−') + a };
const tone = (v, t = .5) => v > t ? 'good' : v < -t ? 'bad' : '', sgc = (v, d = 1, t) => `<span class="${tone(v, t)}">${sg(v, d)}</span>`;
const nm = i => P[i]?.n || D.names[i] || '#' + i, last = i => { const n = nm(i).split(' '); return n.length > 1 ? n.slice(1).join(' ') : n[0] };
const pl = i => P[i] ? `<a href="#player/${i}">${esc(nm(i))}</a>` : esc(nm(i)), ab = t => T[t]?.abbr || '–', seas = s => `${s - 1}–${String(s).slice(2)}`;
const dt = s => new Date(s + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const mix = (a, b, t) => { const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)), p = h(a), q = h(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('') };
const diverge = v => mix(css('--mid'), v > 0 ? css('--blue') : css('--red'), Math.min(1, Math.abs(v)));
const pcell = v => v == null ? '<span class="m">–</span>' : `<span class="pc" style="background:color-mix(in srgb,${v >= 50 ? 'var(--blue)' : 'var(--red)'} ${Math.round(Math.abs(v - 50) * .72)}%,transparent)">${v}</span>`;
const tip = $('#tip'); let tipFor;
function tipAt(e, t) { tip.textContent = t; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(6, Math.min(e.clientX + 12, innerWidth - w - 6)) + 'px'; tip.style.top = Math.max(6, e.clientY - h - 12 < 6 ? e.clientY + 16 : e.clientY - h - 12) + 'px' }
addEventListener('pointermove', e => { const t = e.target.closest?.('[data-tip]'); if (t) tipAt(e, t.dataset.tip); else tip.hidden = true });
addEventListener('pointerdown', e => { const t = e.target.closest?.('[data-tip]'); if (t) tipAt(e, t.dataset.tip) });
const minutes = i => { const s = P[i].s?.at(-1); return s && s[0] === CUR ? s : null };
const mpg = i => minutes(i)?.[2] ?? 0, roster = t => Object.keys(P).filter(i => P[i].t === t).sort((a, b) => mpg(b) * (minutes(b)?.[1] || 0) - mpg(a) * (minutes(a)?.[1] || 0));
const status = i => P[i].inj ? `<span data-tip="${esc(P[i].inj[1])}">${esc(P[i].inj[0])}</span>` : '';
const isOut = i => P[i].inj && ['Out', 'Doubtful'].includes(P[i].inj[0]);

/* cols: [label, cell html, sort value, class, tooltip] */
function table(el, rows, cols, o = {}) {
  let k = o.sort ?? null, dir = o.dir ?? -1, lim = o.limit || 1e9;
  const draw = () => {
    let r = rows; if (k != null) { const f = cols[k][2]; r = [...rows].sort((a, b) => { const x = f(a), y = f(b); if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir }) }
    el.innerHTML = `<div class="tw"><table class="${o.cls ?? 'stick'}"><thead><tr>${cols.map((c, i) => `<th class="${c[3] || ''} ${c[2] ? 's' : ''}"${i === k ? ` aria-sort="${dir < 0 ? 'descending' : 'ascending'}"` : ''}${c[4] ? ` data-tip="${esc(c[4])}"` : ''}>${c[2] ? `<button data-k="${i}">${c[0]}${i === k ? (dir < 0 ? ' ↓' : ' ↑') : ''}</button>` : c[0]}</th>`).join('')}</tr></thead><tbody>${r.slice(0, lim).map(x => `<tr>${cols.map(c => `<td class="${c[3] || ''}">${c[1](x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${r.length > lim ? `<button class="btn more" style="margin-top:10px">Show all ${r.length}</button>` : ''}${r.length ? '' : '<p class="m" style="padding:10px 4px">Nothing matches.</p>'}`;
    $$('th button', el).forEach(b => b.onclick = () => { const n = +b.dataset.k; if (n === k) dir = -dir; else { k = n; dir = typeof cols[n][2](rows[0] ?? {}) === 'string' ? 1 : -1 } draw() });
    const m = $('.more', el); if (m) m.onclick = () => { lim = 1e9; draw() };
  }; draw();
}
const seg = (id, opts, v) => `<span class="seg" id="${id}" role="group">${opts.map(o => `<button data-v="${o[0]}" aria-pressed="${o[0] == v}">${o[1]}</button>`).join('')}</span>`;
const onseg = (id, f) => $$('#' + id + ' button').forEach(b => b.onclick = () => { $$('#' + id + ' button').forEach(x => x.setAttribute('aria-pressed', x === b)); f(b.dataset.v) });

/* ---------- charts ---------- */
function shotChart(i, s) {
  const a = P[i].sh?.[s]; if (!a) return '<p class="m">No shots in this season.</p>';
  const H = D.meta.hex, W = 500, sq = Math.sqrt(3); let max = 1, c = [];
  for (let j = 0; j < a.length; j += 4) { const [q, r, n, m] = a.slice(j, j + 4), e = D.hex[q + ',' + r]; if (!e) continue; c.push([H * sq * (q + r / 2), H * 1.5 * r, n, m, e]) }
  // Each cell borrows from its neighbors, so one lucky make doesn't light up.
  c.forEach(x => { let n = 0, d = 0; c.forEach(y => { const w = Math.hypot(x[0] - y[0], x[1] - y[1]); if (w < 48 && x[4][1] === y[4][1]) { n += y[2]; d += (y[3] - y[2] * y[4][0]) * y[4][1] } }); x[5] = d / (n + 18); max = Math.max(max, x[2]) });
  const ref = Math.min(max, 12), hex = (x, y, r) => [...Array(6)].map((_, k) => (x + r * Math.sin(k * Math.PI / 3)).toFixed(1) + ',' + (y + r * Math.cos(k * Math.PI / 3)).toFixed(1)).join(' ');
  const cells = c.map(([x, y, n, m, e, v]) => `<polygon points="${hex(250 + x, 60 + y, H * (.36 + .6 * Math.sqrt(Math.min(n, ref) / ref)))}" fill="${diverge(v / .22)}" data-tip="${m} of ${n} here\nArea: ${sg(v, 2)} points per shot vs league"/>`).join('');
  const line = `fill="none" stroke="${css('--court')}" stroke-width="2"`;
  return `<svg viewBox="-14 -2 528 402" role="img" aria-label="Shot chart for ${esc(nm(i))}, ${seas(s)}"><g ${line}><path d="M0 1H500M170 1V200H330V1M30 1V148A237.5 237.5 0 0 0 470 148V1M210 60A40 40 0 0 0 290 60"/><circle cx="250" cy="200" r="60"/><circle cx="250" cy="60" r="7.5"/><path d="M220 48H280"/></g>${cells}</svg>
  <div style="margin-top:6px"><span class="key"><i style="background:${diverge(1)}"></i>Better than league</span><span class="key"><i style="background:${diverge(0)}"></i>Average</span><span class="key"><i style="background:${diverge(-1)}"></i>Worse</span><span class="m">Bigger means more shots</span></div>`;
}
function trend(i) {
  const h = P[i].h || []; if (h.length < 2) return ''; const W = 520, Hh = 210, L = 34, B = 24, xs = h.map(r => r[0]), lo = Math.min(-2, ...h.map(r => r[3] - 1.3 * r[4])), hi = Math.max(2, ...h.map(r => r[3] + 1.3 * r[4]));
  const x = s => L + (s - xs[0]) / (xs.at(-1) - xs[0]) * (W - L - 34), y = v => 10 + (hi - v) / (hi - lo) * (Hh - B - 14), step = hi - lo > 12 ? 4 : 2;
  let g = ''; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g += `<path d="M${L} ${y(v)}H${W - 20}" stroke="${css(v ? '--line' : '--line2')}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${sg(v, 0)}</text>`;
  const band = h.map(r => `${x(r[0])},${y(r[3] + 1.28 * r[4])}`).concat([...h].reverse().map(r => `${x(r[0])},${y(r[3] - 1.28 * r[4])}`)).join(' ');
  return `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Net rating by season">${g}<polygon points="${band}" fill="${css('--blue')}" opacity=".13"/><polyline points="${h.map(r => x(r[0]) + ',' + y(r[3])).join(' ')}" fill="none" stroke="${css('--blue')}" stroke-width="2" stroke-linejoin="round"/>${h.map((r, n) => `<circle cx="${x(r[0])}" cy="${y(r[3])}" r="4" fill="${css('--blue')}" stroke="${css('--bg')}" stroke-width="2"/><circle cx="${x(r[0])}" cy="${y(r[3])}" r="16" fill="transparent" data-tip="${seas(r[0])}\nNet ${sg(r[3])}, offense ${sg(r[1])}, defense ${sg(r[2])}\n80% range ${sg(r[3] - 1.28 * r[4])} to ${sg(r[3] + 1.28 * r[4])}"/><text x="${x(r[0])}" y="${Hh - 6}" text-anchor="middle">${n % 2 && h.length > 7 ? '' : seas(r[0]).slice(2)}</text>`).join('')}</svg>`;
}
function skillBars(i, off) { const p = P[i]; return `<div class="sk">${D.skills.map((s, k) => s[2] === off && p.k ? `<span>${s[1]}</span><span class="t" data-tip="${s[1]}: ${ord(p.k[k] ?? 0)} percentile"><i style="left:0;width:${p.k[k] ?? 0}%"></i></span><span class="num">${p.k[k] ?? '–'}</span>` : '').join('')}</div>` }
function resultsChart(log) {
  const W = 1100, Hh = 200, n = log.length, bw = (W - 40) / n, M = Math.max(20, ...log.map(g => Math.abs(g[3] - g[4]))), y = v => 92 - v / M * 82;
  return `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Margin by game">${[-20, 0, 20].map(v => `<path d="M34 ${y(v)}H${W}" stroke="${css(v ? '--line' : '--line2')}"/><text x="28" y="${y(v) + 4}" text-anchor="end">${sg(v, 0)}</text>`).join('')}${log.map((g, i) => {
    const m = g[3] - g[4], x = 38 + i * bw, w = Math.min(24, bw - 3), c = x + bw / 2; return `<g data-tip="${dt(g[0])} ${g[2] ? 'vs' : 'at'} ${ab(g[1])}: ${g[3]}–${g[4]}${g[5] == null ? '' : `\nExpected ${sg(g[5])}`}"><rect x="${x}" y="0" width="${bw}" height="${Hh}" fill="transparent"/><rect x="${c - w / 2}" y="${Math.min(y(m), y(0))}" width="${w}" height="${Math.max(2, Math.abs(y(m) - y(0)))}" rx="3" fill="${css(m > 0 ? '--blue' : '--red')}"/>${g[5] == null ? '' : `<circle cx="${c}" cy="${y(g[5])}" r="4.5" fill="${css('--gold')}" stroke="${css('--bg')}" stroke-width="2"/>`}${n < 45 && (i % (innerWidth < 700 ? 6 : 2) === 0) ? `<text x="${c}" y="${Hh - 4}" text-anchor="middle">${ab(g[1])}</text>` : ''}</g>`
  }).join('')}</svg>`;
}

/* ---------- lineup model ---------- */
const S2 = 14500;
function project(ids) {
  const L = D.meta.lineup, r = ids.map(i => P[i]?.r || [0, 0, D.meta.unseen, 1.5, 1.5, 2]), sum = r.reduce((a, x) => a + x[2], 0), v = r.reduce((a, x) => a + x[5] ** 2, 0);
  return { net: L.a + L.b * sum, sd: Math.sqrt(L.tau ** 2 + L.b ** 2 * v), o: r.reduce((a, x) => a + x[0], 0), d: r.reduce((a, x) => a + x[1], 0) };
}
function blend(l) { // projection plus what the lineup has actually done, weighted by certainty
  const p = project(l[0]), n = S2 * (1 / Math.max(1, l[3]) + 1 / Math.max(1, l[5])), raw = 100 * l[2] / Math.max(1, l[3]) - 100 * l[4] / Math.max(1, l[5]), w = p.sd ** 2 / (p.sd ** 2 + n);
  return { raw, net: p.net + w * (raw - p.net), sd: Math.sqrt((1 - w)) * p.sd, w };
}
const isBig = i => (P[i]?.ht || 78) >= 81 || /C/.test(P[i]?.pos || '');
function fives(pool, need) { const out = []; const rec = (s, c) => { if (c.length === 5) { if (need.every(n => c.includes(n)) && c.some(isBig) && c.filter(isBig).length < 3 && c.some(i => (P[i].ht || 78) <= 77)) out.push(c); return } for (let i = s; i <= pool.length - (5 - c.length); i++)rec(i + 1, [...c, pool[i]]) }; rec(0, []); return out }

/* ---------- team profile language ---------- */
const PT = { prballhandler: 'Pick-and-roll, ball handler', prrollman: 'Pick-and-roll, roll man', isolation: 'Isolation', handoff: 'Handoffs', offscreen: 'Off screens', postup: 'Post-ups', spotup: 'Spot-ups', cut: 'Cuts', transition: 'Transition', offrebound: 'Putbacks', misc: 'Other' };
const ZN = { rim: 'At the rim', paint_mid: 'Short mid-range', long2: 'Long twos', corner3: 'Corner threes', above3: 'Above-the-break threes' };
const FN = { rating: 'Points per 100', efg: 'Effective FG%', tov: 'Turnover rate', oreb: 'Offensive rebound rate', ftr: 'Free throws per shot', three_rate: 'Three-point rate', transition_share: 'Transition share', transition_ppp: 'Early offense' };
const pf = (t, s, g, k, st) => T[t].prof[`${s}|${g}|${k}|${st}`];
const ATT = { prballhandler: 'Run more pick-and-roll and let the ball handler attack.', prrollman: 'Hit the screener on the roll and in the short roll.', isolation: 'Hunt the matchup and clear a side.', handoff: 'Flow into dribble handoffs.', offscreen: 'Run pindowns and flare screens.', postup: 'Seal mismatches and post early.', spotup: 'Drive and kick; expect clean spot-up looks.', transition: 'Push after misses and live-ball turnovers.', rim: 'Get to the rim before settling.', paint_mid: 'Take the floater and short pull-up when it’s there.', corner3: 'Lift the help and find the corners.', above3: 'Let threes go above the break.', oreb: 'Send an extra player to the offensive glass.', tov: 'Protecting the ball should be easier than usual.', ftr: 'Attack bodies; this defense fouls.' };
const DEF = { prballhandler: 'Meet the ball higher and keep a second defender ready on pick-and-roll.', prrollman: 'Tag the roller early and rotate behind it.', isolation: 'Shade help toward isolations and avoid switches that expose weak defenders.', handoff: 'Go under or blow up handoffs early.', offscreen: 'Top-lock shooters and switch away from the ball.', postup: 'Front the post and dig from the weak side.', spotup: 'Close out under control and run shooters off the line.', transition: 'Send fewer to the offensive glass and get back.', rim: 'Load the paint and make them shoot over the top.', paint_mid: 'Contest floaters from behind.', corner3: 'Stay home in the corners.', above3: 'Pick up shooters above the break.', oreb: 'Box out with all five.', tov: 'Pressure is unlikely to pay; stay solid.', ftr: 'Defend without reaching.' };
function edges(off, def) { // expected gain in points per 100 possessions against an average matchup, after shrinkage
  const out = [], add = (g, k, stat, w, label) => { const a = pf(off, 'off', g, k, stat), b = pf(def, 'def', g, k, stat); if (!a || !b) return; const vol = w(a, b); out.push({ k, g, label, a, b, own: a[5] * vol, opp: b[5] * vol, v: (a[5] + b[5]) * vol }) };
  const share = (g, k) => (pf(off, 'off', g, k, 'share')?.[1] || 0) + (pf(off, 'off', g, k, 'share')?.[5] || 0);
  for (const k of ['prballhandler', 'prrollman', 'isolation', 'handoff', 'offscreen', 'postup', 'spotup']) add('play', k, 'ppp', () => 100 * share('play', k), PT[k]);
  add('factor', 'transition_ppp', 'rate', () => 100 * (pf(off, 'off', 'factor', 'transition_share', 'rate')?.[0] || .16), 'Early offense'); if (out.at(-1)?.k === 'transition_ppp') out.at(-1).k = 'transition';
  for (const k of ['rim', 'paint_mid', 'corner3', 'above3']) add('zone', k, 'fg', () => 88 * share('zone', k) * (/3/.test(k) ? 3 : 2), ZN[k]);
  add('factor', 'oreb', 'rate', () => 48 * 1.1, FN.oreb); add('factor', 'tov', 'rate', () => -100 * 1.1, FN.tov); add('factor', 'ftr', 'rate', () => 88 * .5, FN.ftr);
  return out.sort((x, y) => y.v - x.v);
}
const best = (t, k) => { const m = { transition: 'transition' }[k] || k; return roster(t).filter(i => !isOut(i)).map(i => { const r = P[i].pt?.filter(x => x[1] === m && x[2] === 'off'); if (!r?.length) return null; const n = r.reduce((a, x) => a + x[3], 0), s = r.reduce((a, x) => a + x[3] * x[4], 0); return n >= 25 ? [i, (s + 40 * .98) / (n + 40), s / n, n] : null }).filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 2) };

/* ---------- views ---------- */
const V = {};
V.warriors = m => {
  const t = T[G], r = roster(G), o = pf(G, 'off', 'factor', 'rating', 'rate'), d = pf(G, 'def', 'factor', 'rating', 'rate'), nx = t.next?.[0];
  m.innerHTML = `<div class="top"><div><h1>Golden State Warriors</h1></div><span class="m">Through ${dt(D.meta.through)}</span></div>
  <div class="stats"><div><b>${t.w}–${t.l}</b><span>Record</span></div><div><b>${fx(o[0])}</b><span>Offense, ${ord(o[3])}</span></div><div><b>${fx(d[0])}</b><span>Defense, ${ord(d[3])}</span></div><div><b>${sgc(o[0] - d[0])}</b><span>Net rating</span></div>
  ${nx ? `<div><b>${nx[2] ? 'vs' : 'at'} ${ab(nx[1])}</b><span>${dt(nx[0])}, projected ${sg(nx[3])}</span></div><div style="align-self:center"><a class="btn" href="#scout/${nx[1]}">Scouting report</a></div>` : ''}</div>
  <h2>Roster</h2><div id="ros"></div>
  <h2>Results against expectation</h2><div class="tw"><div style="min-width:720px">${resultsChart(t.log)}</div></div><div><span class="key"><i style="background:var(--blue)"></i>Win</span><span class="key"><i style="background:var(--red)"></i>Loss</span><span class="key"><i style="background:var(--gold)"></i>Expected margin, from preseason ratings and recent minutes</span></div>
  <div class="g2"><section><h2>What works</h2><div id="wk"></div></section><section><h2>What doesn’t</h2><div id="wd"></div></section></div>
  <h2>Schedule</h2><div id="nx"></div>`;
  table($('#ros'), r, [['Player', pl, i => nm(i), 'tl'], ['Role', i => P[i].role || '–', i => P[i].role || '', 'tl'], ['Age', i => fx(P[i].age, 0), i => P[i].age], ['Min', i => fx(mpg(i)), mpg], ['Offense', i => sgc(P[i].r[0]), i => P[i].r[0]], ['Defense', i => sgc(P[i].r[1]), i => P[i].r[1]],
  ['Net', i => `<b>${sgc(P[i].r[2])}</b> <span class="m">±${fx(1.28 * P[i].r[5])}</span>`, i => P[i].r[2], '', 'Points per 100 possessions against an average player, with an 80% range'], ['On court', i => sg(P[i].oo?.[1]), i => P[i].oo?.[1], '', 'Team net rating with the player on the floor'], ['Off court', i => sg(P[i].oo?.[2]), i => P[i].oo?.[2]], ['Status', i => status(i), null, 'tl']], { sort: 6 });
  const all = Object.entries(t.prof).filter(([k, v]) => v[2] && !/share|three_rate|rating/.test(k)).map(([k, v]) => { const [s, g, x] = k.split('|'); return { n: ({ play: PT, zone: ZN, factor: FN }[g][x]), s: s === 'off' ? 'Offense' : 'Defense', v } }).sort((a, b) => b.v[2] - a.v[2]);
  const c = [['', x => esc(x.n), null, 'tl'], ['Side', x => x.s, null, 'tl'], ['Warriors', x => fx(x.v[0], x.v[0] > 5 ? 1 : 3)], ['League', x => fx(x.v[1], x.v[1] > 5 ? 1 : 3)], ['Rank', x => ord(x.v[3])]];
  table($('#wk'), all.slice(0, 7), c, { cls: '' }); table($('#wd'), all.slice(-7).reverse(), c, { cls: '' });
  table($('#nx'), t.next || [], [['Date', g => dt(g[0]), null, 'tl'], ['Opponent', g => `${g[2] ? 'vs' : 'at'} <a class="l" href="#scout/${g[1]}">${esc(T[g[1]].name)}</a>`, null, 'tl'], ['Record', g => `${T[g[1]].w}–${T[g[1]].l}`], ['Projected margin', g => sgc(g[3])], ['Win chance', g => Math.round(100 * cdf(g[3] / D.meta.sd)) + '%']], { cls: '' });
};
const cdf = z => { const t = 1 / (1 + .2316419 * Math.abs(z)), p = .3989423 * Math.exp(-z * z / 2) * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p };

const PF = { q: '', team: '', role: '', min: 12, x: 'off_ball', y: 'three_accuracy' };
V.players = m => {
  const roles = [...new Set(Object.values(P).map(p => p.role).filter(Boolean))].sort(), axes = [['net', 'Net rating'], ['o', 'Offense rating'], ['d', 'Defense rating'], ['age', 'Age'], ['min', 'Minutes'], ['usg', 'Usage'], ...D.skills.map(s => [s[0], s[1]])], opt = (a, v) => a.map(a => `<option value="${a[0]}"${a[0] === v ? ' selected' : ''}>${a[1]}</option>`).join(''), op = v => `<optgroup label="Ratings and skills">${opt(axes, v)}</optgroup>` + (D.adv ? agroups().map(g => `<optgroup label="${g}">${opt(D.adv.defs.filter(d => d[1] === g).map(d => ['a:' + d[0], d[2]]), v)}</optgroup>`).join('') : '');
  m.innerHTML = `<h1 style="margin-bottom:16px">Players</h1><div class="bar"><input type="search" id="q" placeholder="Search players" aria-label="Search players" value="${esc(PF.q)}"><select id="tm" aria-label="Team"><option value="">All teams</option>${Object.entries(T).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, t]) => `<option value="${k}"${k === PF.team ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select><select id="ro" aria-label="Role"><option value="">All roles</option>${roles.map(r => `<option${r === PF.role ? ' selected' : ''}>${r}</option>`).join('')}</select><label>Minutes at least <input type="number" id="mn" min="0" max="40" value="${PF.min}" style="width:64px"></label></div>
  <div class="bar"><label>Across <select id="ax">${op(PF.x)}</select></label><label>Up <select id="ay">${op(PF.y)}</select></label></div><div id="sc"></div><div id="tb" style="margin-top:20px"></div>`;
  const val = (i, k) => k.startsWith('a:') ? adv(i, k.slice(2))[0] : ({ net: P[i].r[2], o: P[i].r[0], d: P[i].r[1], age: P[i].age, min: mpg(i), usg: P[i].usg })[k] ?? P[i].v?.[SKI[k]];
  const draw = () => {
    PF.q = $('#q').value; PF.team = $('#tm').value; PF.role = $('#ro').value; PF.min = +$('#mn').value || 0; PF.x = $('#ax').value; PF.y = $('#ay').value; const f = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const r = Object.keys(P).filter(i => (!PF.q || f(nm(i)).includes(f(PF.q))) && (!PF.team || P[i].t == PF.team) && (!PF.role || P[i].role === PF.role) && mpg(i) >= PF.min);
    const pts = r.map(i => [i, val(i, PF.x), val(i, PF.y)]).filter(p => p[1] != null && p[2] != null), W = 1100, H = 420, L = 48, B = 40;
    if (pts.length > 2) {
      const ex = k => { const v = pts.map(p => p[k]), a = Math.min(...v), b = Math.max(...v), g = (b - a || 1) * .05; return [a - g, b + g] }, [x0, x1] = ex(1), [y0, y1] = ex(2), x = v => L + (v - x0) / (x1 - x0) * (W - L - 12), y = v => H - B - (v - y0) / (y1 - y0) * (H - B - 12), md = k => pts.map(p => p[k]).sort((a, b) => a - b)[pts.length >> 1];
      const mx = pts.reduce((a, p) => a + p[1], 0) / pts.length, my = pts.reduce((a, p) => a + p[2], 0) / pts.length, r_ = pts.reduce((a, p) => a + (p[1] - mx) * (p[2] - my), 0) / Math.sqrt(pts.reduce((a, p) => a + (p[1] - mx) ** 2, 0) * pts.reduce((a, p) => a + (p[2] - my) ** 2, 0)), tk = (a, b) => { const raw = (b - a) / 6, e = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * e).find(k => k >= raw), o = []; for (let v = Math.ceil(a / st) * st; v <= b; v += st)o.push(+v.toFixed(6)); return o }, dg = t => t.some(v => v % 1) ? 1 : 0, tx = tk(x0, x1), ty = tk(y0, y1);
      const far = new Set([...pts].sort((a, b) => Math.abs((b[1] - mx) / (x1 - x0)) + Math.abs((b[2] - my) / (y1 - y0)) - Math.abs((a[1] - mx) / (x1 - x0)) - Math.abs((a[2] - my) / (y1 - y0))).slice(0, 14).map(p => p[0])), used = [];
      const lab = p => { if (!far.has(p[0]) && P[p[0]].t !== G) return ''; const X = x(p[1]), Y = y(p[2]); if (used.some(u => Math.abs(u[0] - X) < 92 && Math.abs(u[1] - Y) < 15)) return ''; used.push([X, Y]); const e = X > W - 110; return `<text class="ink" x="${X + (e ? -9 : 9)}" y="${Y + 4}" text-anchor="${e ? 'end' : 'start'}">${esc(last(p[0]))}</text>` };
      const nam = k => k.startsWith('a:') ? D.adv.defs[AX[k.slice(2)]][2] : axes.find(a => a[0] === k)[1], nmx = nam(PF.x), nmy = nam(PF.y), sorted = [...pts].sort((a, b) => (P[a[0]].t === G) - (P[b[0]].t === G));
      $('#sc').innerHTML = `<div class="tw"><svg viewBox="0 0 ${W} ${H}" style="min-width:640px" role="img" aria-label="${nmx} against ${nmy}"><path d="M${x(md(1))} 0V${H - B}M${L} ${y(md(2))}H${W}" stroke="${css('--line2')}" stroke-dasharray="3 4"/>${tx.map(v => `<text x="${x(v)}" y="${H - B + 17}" text-anchor="middle">${fx(v, dg(tx))}</text>`).join('')}${ty.map(v => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fx(v, dg(ty))}</text>`).join('')}<text class="ink" x="${W - 12}" y="${H - 4}" text-anchor="end">${nmx} →</text><text class="ink" x="${L}" y="12">↑ ${nmy}</text>${sorted.map(p => `<a href="#player/${p[0]}"><circle cx="${x(p[1])}" cy="${y(p[2])}" r="${P[p[0]].t === G ? 6.5 : 4.5}" fill="${css(P[p[0]].t === G ? '--gold' : '--blue')}" fill-opacity="${P[p[0]].t === G ? 1 : .55}" stroke="${css('--bg')}" stroke-width="1.5" data-tip="${esc(nm(p[0]))}, ${ab(P[p[0]].t)}\n${nmx}: ${fx(p[1])}\n${nmy}: ${fx(p[2])}"/></a>`).join('')}${[...sorted].reverse().map(lab).join('')}</svg></div><div><span class="key"><i style="background:var(--gold)"></i>Warriors</span><span class="key"><i style="background:var(--blue)"></i>Everyone else</span><span class="m">Correlation ${fx(r_, 2)} across ${pts.length} players. Dashed lines are medians.</span></div>`;
    } else $('#sc').innerHTML = '';
    const s = (n, k) => [n, i => fx(minutes(i)?.[k]), i => minutes(i)?.[k]];
    table($('#tb'), r, [['Player', pl, nm, 'tl'], ['Team', i => ab(P[i].t), i => ab(P[i].t), 'tl'], ['Role', i => P[i].role || '–', i => P[i].role || '', 'tl'], ['Age', i => fx(P[i].age, 0), i => P[i].age], ['Offense', i => sgc(P[i].r[0]), i => P[i].r[0]], ['Defense', i => sgc(P[i].r[1]), i => P[i].r[1]], ['Net', i => `<b>${sgc(P[i].r[2])}</b>`, i => P[i].r[2], '', 'Points per 100 possessions against an average player'], ['±', i => fx(1.28 * P[i].r[5]), i => P[i].r[5], '', '80% range on the net rating'], s('Min', 2), s('Pts', 3), s('Reb', 4), s('Ast', 5), s('3P%', 9), s('TS%', 11), ['Usage', i => fx(P[i].usg), i => P[i].usg]], { sort: 6, limit: 50 });
  };
  $$('#q,#mn', m).forEach(e => e.oninput = draw); $$('select', m).forEach(e => e.onchange = draw); draw();
};
V.player = (m, id) => {
  const p = P[id]; if (!p) return V.players(m); const c = minutes(id), sy = Object.keys(p.sh || {}).sort().reverse(); let ss = sy.find(y => p.sh[y].filter((_, i) => i % 4 === 2).reduce((a, b) => a + b, 0) > 120) || sy[0];
  const facts = [ab(p.t) !== '–' ? T[p.t].name : 'Not on a roster', p.role, p.age && fx(p.age, 0) + ' years old', p.ht && `${Math.floor(p.ht / 12)}′${p.ht % 12}″`, p.wt && p.wt + ' lb', p.acq].filter(Boolean);
  m.innerHTML = `<div class="top"><div><h1>${esc(p.n)}</h1><p class="m" style="margin:6px 0 0">${facts.map(esc).join(' · ')}</p>${p.inj ? `<p style="margin:4px 0 0">${esc(p.inj[0])}: ${esc(p.inj[1])}</p>` : ''}</div><a class="btn" href="#compare/${id}">Compare</a></div>
  <div class="stats"><div><b>${sgc(p.r[2])}</b><span>Net, ±${fx(1.28 * p.r[5])}</span></div><div><b>${sgc(p.r[0])}</b><span>Offense</span></div><div><b>${sgc(p.r[1])}</b><span>Defense</span></div>${c ? [[2, 'Minutes'], [3, 'Points'], [4, 'Rebounds'], [5, 'Assists'], [11, 'True shooting %']].map(x => `<div><b>${fx(c[x[0]])}</b><span>${x[1]}</span></div>`).join('') : ''}${D.cap && p.c && !p.c.two ? `<div><b>${M(p.c.s[0])}</b><span>Salary</span></div>${p.w ? `<div data-tip="What his season is worth at the league’s going rate, marked down for games he misses. 80% range ${M(p.w[1], 0)} to ${M(p.w[2], 0)}. Wins added over a minimum-salary player: ${fx(p.w[5])}"><b>${M(p.w[0])}</b><span>Worth</span></div>${p.w[3] > p.w[0] * 1.05 ? `<div><b>${M(p.w[3])}</b><span>Worth if healthy</span></div>` : ''}` : ''}` : ''}${p.g ? `<div data-tip="NBA.com gravity: how much attention defenders pay. Off the ball: ${fx(p.g[1])}"><b>${fx(p.g[0])}</b><span>Gravity</span></div>` : ''}</div>
  <div class="g2"><section><h2>Impact by season</h2>${trend(id) || '<p class="m">First season in the ratings.</p>'}</section><section><h2>Shots</h2>${sy.length ? `<div class="bar">${seg('sy', sy.map(y => [y, seas(+y)]), ss)}</div><div id="shc"></div>` : '<p class="m">No shots yet.</p>'}</section></div>
  ${p.k ? `<div class="g2"><section><h2>Offensive skills</h2>${skillBars(id, 1)}</section><section><h2>Defensive skills</h2>${skillBars(id, 0)}<h2>Most similar players</h2><p>${(p.sim || []).map(s => pl(s[0])).join(', ') || '–'}</p></section></div><p class="m" style="margin-top:12px">Percentiles among rotation players. Small samples are pulled toward average.</p>` : ''}
  <h2>Play types</h2><div id="pt"></div>
  <div class="g2">${p.md ? `<section><h2>Guarded most this season</h2><div id="md"></div></section>` : ''}${p.gd ? `<section><h2>Guarded by the Warriors</h2><div id="gd"></div></section>` : ''}</div>
  ${D.cap && p.c ? `<h2>Contract</h2>${p.c.two ? '<p>Two-way contract.</p>' : `<div class="tw"><table><thead><tr>${D.cap.years.map(y => `<th style="text-align:left">${seas(y)}</th>`).join('')}</tr></thead><tbody><tr>${D.cap.years.map((y, j) => `<td style="text-align:left">${p.c.s[j] ? M(p.c.s[j], 2) : ''}${p.c.o[j] && OPT[p.c.o[j]] ? ` <span class="m">${OPT[p.c.o[j]]}</span>` : ''}</td>`).join('')}</tr></tbody></table></div>`}` : ''}
  ${advCards(id)}<h2>Season by season</h2><div id="se"></div>${p.gl ? '<h2>Last ten games</h2><div id="gl"></div>' : ''}`;
  if (sy.length) { const f = y => $('#shc').innerHTML = shotChart(id, +y); f(ss); onseg('sy', f) }
  table($('#pt'), [...(p.pt || [])], [['Play type', r => PT[r[1]], r => PT[r[1]], 'tl'], ['Season', r => seas(r[0]), r => r[0]], ['Side', r => r[2] === 'off' ? 'Offense' : 'Defense', r => r[2], 'tl'], ['Possessions', r => r[3], r => r[3]], ['Points per possession', r => fx(r[4], 2), r => r[4]], ['Percentile', r => pcell(r[5]), r => r[5]]], { sort: 3, limit: 10 });
  const mu = [['Player', r => pl(r[0]), null, 'tl'], ['Possessions', r => r[1], r => r[1]], ['Points', r => fx(r[2], 0), r => r[2]], ['Usual points', r => fx(r[3], 0), r => r[3], '', 'What the scorer averages over that many possessions']];
  if (p.md) table($('#md'), p.md, mu, { cls: '' }); if (p.gd) table($('#gd'), p.gd.slice(0, 8), mu, { cls: '' });
  table($('#se'), [...(p.s || [])].reverse(), [['Season', r => seas(r[0]), null, 'tl'], ...[['Games', 1, 0], ['Min', 2], ['Pts', 3], ['Reb', 4], ['Ast', 5], ['Stl', 6], ['Blk', 7], ['TO', 8], ['3P%', 9], ['3PA', 10], ['TS%', 11], ['FT%', 12]].map(x => [x[0], r => fx(r[x[1]], x[2] ?? 1)])], { cls: '' });
  if (p.gl) table($('#gl'), p.gl.slice(-10).reverse(), [['Date', g => dt(g[0]), null, 'tl'], ['Opponent', g => ab(g[1]), null, 'tl'], ['Min', g => g[2]], ['Pts', g => g[3]], ['Reb', g => g[4]], ['Ast', g => g[5]], ['Threes', g => `${g[6]}–${g[7]}`], ['+/−', g => sg(g[8], 0)]], { cls: '' });
};
/* ---------- deep stats ---------- */
const AX = {}, SF = { g: 'Efficiency', s: '', team: '', min: 12, q: '', k: '' };
const adv = (i, k, s = CUR) => { const r = D.adv?.seasons[s]?.[i]; return r ? [r[0][AX[k]], r[1][AX[k]]] : [null, null] };
const aval = (d, v) => v == null ? '–' : d[3] === '+' ? sg(v, d[4]) : fx(v, d[4]) + (d[3] === '%' ? '%' : '');
const acell = (d, v, p) => v == null ? '<span class="m">–</span>' : `<span class="pc"${p == null ? '' : ` style="background:color-mix(in srgb,${d[5] === 0 ? 'var(--muted)' : p >= 50 ? 'var(--blue)' : 'var(--red)'} ${Math.round(Math.abs(p - 50) * (d[5] === 0 ? .45 : .72))}%,transparent)"`}>${aval(d, v)}</span>`;
const agroups = () => [...new Set(D.adv.defs.map(d => d[1]))];
const mins = (i, s) => P[i].s?.find(x => x[0] === +s)?.[2] ?? 0;
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
V.stats = m => {
  if (!D.adv) { m.innerHTML = '<h1 style="margin-bottom:16px">Stats</h1><p>These stats aren’t available right now. They will return after a successful update.</p>'; return }
  const gs = agroups(), ss = Object.keys(D.adv.seasons).sort().reverse(); if (!SF.s) SF.s = ss[0];
  m.innerHTML = `<h1 style="margin-bottom:16px">Stats</h1><div class="bar"><select id="fk" aria-label="Find a stat"><option value="">Find a stat</option>${gs.map(g => `<optgroup label="${g}">${D.adv.defs.filter(d => d[1] === g).map(d => `<option value="${d[0]}">${d[2]}</option>`).join('')}</optgroup>`).join('')}</select><input type="search" id="sq" placeholder="Search players" aria-label="Search players" value="${esc(SF.q)}"><select id="st" aria-label="Team"><option value="">All teams</option>${Object.entries(T).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, t]) => `<option value="${k}"${k === SF.team ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select><label>Minutes at least <input type="number" id="sm" min="0" max="40" value="${SF.min}" style="width:64px"></label>${seg('sy', ss.map(s => [s, seas(+s)]), SF.s)}</div>
  <div class="bar" style="overflow-x:auto;flex-wrap:nowrap">${seg('sg', gs.map(g => [g, g]), SF.g)}</div><div id="sd" class="m" style="margin-bottom:8px"></div><div id="sb"></div><p class="m" style="margin-top:14px">Raw numbers, not adjusted for small samples. A dash means he hasn’t reached the minimum. Color shows where he ranks among everyone who has: blue is good, red is bad, gray is just more or less of something.</p>`;
  const draw = () => {
    const ds = D.adv.defs.filter(d => d[1] === SF.g), at = ds.findIndex(d => d[0] === SF.k), d0 = ds[at];
    const r = Object.keys(D.adv.seasons[SF.s]).filter(i => P[i] && (!SF.q || plain(nm(i)).includes(plain(SF.q))) && (!SF.team || P[i].t == SF.team) && mins(i, SF.s) >= SF.min);
    $('#sd').textContent = d0 ? `${d0[2]}. ${d0[6]}` : '';
    table($('#sb'), r, [['Player', pl, nm, 'tl'], ['Team', i => ab(P[i].t), i => ab(P[i].t), 'tl'], ['Min', i => fx(mins(i, SF.s)), i => mins(i, SF.s)], ...ds.map(d => [d[2], i => acell(d, ...adv(i, d[0], SF.s)), i => adv(i, d[0], SF.s)[0], 'hw', d[6] || d[2]])], { sort: at < 0 ? 3 : at + 3, dir: d0?.[5] === -1 ? 1 : -1, limit: 50 });
    if (at > 6) { const w = $('#sb .tw'), h = $$('#sb th')[at + 3]; w.scrollLeft = h.offsetLeft - w.clientWidth / 2 }
  };
  $('#fk').onchange = e => { if (!e.target.value) return; SF.k = e.target.value; SF.g = D.adv.defs[AX[SF.k]][1]; $$('#sg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === SF.g)); draw() };
  $('#sq').oninput = e => { SF.q = e.target.value; draw() }; $('#st').onchange = e => { SF.team = e.target.value; draw() }; $('#sm').oninput = e => { SF.min = +e.target.value || 0; draw() };
  onseg('sy', v => { SF.s = v; draw() }); onseg('sg', v => { SF.g = v; SF.k = ''; $('#fk').value = ''; draw() }); draw();
};
const advCards = i => { const ss = Object.keys(D.adv?.seasons || {}).sort().reverse().filter(s => D.adv.seasons[s][i]); if (!ss.length) return '';
  return `<h2>Deep stats</h2><div class="deep">${agroups().map(g => { const ds = D.adv.defs.filter(d => d[1] === g && ss.some(s => adv(i, d[0], s)[0] != null)); return ds.length ? `<section><h3>${g}</h3><table><thead><tr><th></th>${ss.map(s => `<th>${seas(+s)}</th>`).join('')}</tr></thead><tbody>${ds.map(d => `<tr><td data-tip="${esc(d[6] || d[2])}">${d[2]}</td>${ss.map(s => `<td>${acell(d, ...adv(i, d[0], s))}</td>`).join('')}</tr>`).join('')}</tbody></table></section>` : '' }).join('')}</div>` };
const COL = ['--blue', '--gold', '--red'];
let CMP = [];
const picker = (id, v, none) => `<select id="${id}" aria-label="Player">${none ? '<option value="">None</option>' : ''}${Object.keys(P).sort((a, b) => nm(a).localeCompare(nm(b))).map(i => `<option value="${i}"${i == v ? ' selected' : ''}>${esc(nm(i))} (${ab(P[i].t)})</option>`).join('')}</select>`;
V.compare = (m, id) => {
  if (id && P[id] && !CMP.includes(id)) CMP = [id, ...CMP].slice(0, 3); if (!CMP.length) CMP = roster(G).slice(0, 2);
  m.innerHTML = `<h1 style="margin-bottom:16px">Compare</h1><div class="slots">${[0, 1, 2].map(i => picker('c' + i, CMP[i], i > 0)).join('')}</div><div id="cb"></div>`;
  $$('.slots select').forEach(s => s.onchange = () => { CMP = $$('.slots select').map(x => x.value).filter((x, i, a) => x && a.indexOf(x) === i); V.compare(m) });
  const dots = off => `<div class="sk cmp" style="row-gap:7px">${D.skills.map((s, k) => s[2] !== off ? '' : `<span>${s[1]}</span><span class="t" data-tip="${s[1]}\n${CMP.map(i => nm(i) + ': ' + (P[i].k?.[k] ?? '–')).join('\n')}">${CMP.map((i, n) => P[i].k?.[k] == null ? '' : `<span class="d" style="left:${P[i].k[k]}%;background:var(${COL[n]})"></span>`).join('')}</span><span></span>`).join('')}</div>`;
  $('#cb').innerHTML = `<div>${CMP.map((i, n) => `<span class="key"><i style="background:var(${COL[n]})"></i>${pl(i)}</span>`).join('')}</div><div id="ct" style="margin:12px 0"></div><div class="g2"><section><h2>Offensive skills</h2>${dots(1)}</section><section><h2>Defensive skills</h2>${dots(0)}</section></div><h2>Shots, ${seas(CUR - 1)}</h2><div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">${CMP.map(i => `<section><h3>${esc(nm(i))}</h3>${shotChart(i, CUR - 1)}</section>`).join('')}</div>`;
  const q = (n, f) => ({ n, f }); table($('#ct'), [q('Net rating', i => `<b>${sgc(P[i].r[2])}</b> <span class="m">±${fx(1.28 * P[i].r[5])}</span>`), q('Offense', i => sgc(P[i].r[0])), q('Defense', i => sgc(P[i].r[1])), q('Role', i => P[i].role), q('Age', i => fx(P[i].age, 0)), ...[['Minutes', 2], ['Points', 3], ['Rebounds', 4], ['Assists', 5], ['Three-point %', 9], ['True shooting %', 11]].map(x => q(x[0], i => fx(minutes(i)?.[x[1]]))), q('Curry fit', i => pcell(fitPct(i)))], [['', r => r.n, null, 'tl'], ...CMP.map(i => [esc(nm(i)), r => r.f(i)])], { cls: '' });
  if (D.adv) $('#cb').insertAdjacentHTML('beforeend', `<h2>Deep stats, ${seas(CUR)}</h2><div class="deep">${agroups().map(g => `<section><h3>${g}</h3><table><thead><tr><th></th>${CMP.map(i => `<th>${esc(last(i))}</th>`).join('')}</tr></thead><tbody>${D.adv.defs.filter(d => d[1] === g && CMP.some(i => adv(i, d[0])[0] != null)).map(d => `<tr><td data-tip="${esc(d[6] || d[2])}">${d[2]}</td>${CMP.map(i => `<td>${acell(d, ...adv(i, d[0]))}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`).join('')}</div>`);
};

let FW, FITC;
const fitRaw = i => P[i].z ? Object.entries(FW).reduce((a, [k, w]) => a + w * P[i].z[SKI[k]], 0) : null;
const fitPct = i => { FW ??= { ...D.fitw }; if (!FITC) FITC = Object.keys(P).filter(j => P[j].q && P[j].z && j != 201939).map(fitRaw).sort((a, b) => a - b); const v = fitRaw(i); return v == null || i == 201939 ? null : Math.round(100 * FITC.filter(x => x <= v).length / FITC.length) };

let LU, LN = 5, LS;
V.lineups = m => {
  const r = roster(G), h = r.filter(i => !isOut(i)); LS ??= String(CUR);
  if (!LU) { const c = h.includes('201939') ? ['201939'] : []; LU = fives(h, c).sort((a, b) => project(b).net - project(a).net)[0] || r.slice(0, 5) }
  m.innerHTML = `<h1 style="margin-bottom:16px">Lineups</h1><div class="slots">${LU.map((v, i) => picker('l' + i, v)).join('')}</div><div id="lp"></div>
  <div class="g2"><section><h2>Best one-man changes</h2><div id="sw"></div></section><section><h2>Best healthy fives with Curry</h2><div id="bf"></div></section></div>
  <h2>What the Warriors have used</h2><div class="bar">${seg('ln', [[5, 'Fives'], [4, 'Fours'], [3, 'Threes'], [2, 'Pairs']], LN)}${seg('ls', Object.keys(D.lineups).sort().reverse().map(s => [s, seas(+s)]), LS)}</div><div id="ob"></div>`;
  const draw = () => {
    const p = project(LU), lo = p.net - 1.28 * p.sd, hi = p.net + 1.28 * p.sd, dup = new Set(LU).size < 5, out = LU.filter(isOut), X = v => Math.max(0, Math.min(100, (v + 20) / 45 * 100));
    const z = (k, f) => f(LU.map(i => P[i].k?.[SKI[k]] ?? 50)), mx = a => Math.max(...a), av = a => Math.round(a.reduce((x, y) => x + y) / 5), top2 = a => Math.round([...a].sort((x, y) => y - x).slice(0, 2).reduce((x, y) => x + y) / 2), sp = LU.map(i => ((P[i].k?.[SKI.three_volume] ?? 50) + (P[i].k?.[SKI.three_accuracy] ?? 50)) / 2);
    const rows = [['Spacing, average', av(sp)], ['Spacing, weakest shooter', Math.round(Math.min(...sp))], ['Shot creation, best two', z('playmaking', top2)], ['Rim pressure, best two', z('rim_pressure', top2)], ['Screening, best', z('screening', mx)], ['Rim protection, best', z('rim_protection', mx)], ['Matchup defense, average', z('matchup_defense', av)], ['Defensive rebounding, best two', z('def_rebounding', top2)]];
    const lk = [...LU].map(Number).sort((a, b) => a - b).join(), seen = Object.entries(D.lineups).map(([s, l]) => [s, l[5].find(x => [...x[0]].sort((a, b) => a - b).join() === lk)]).filter(x => x[1]);
    $('#lp').innerHTML = dup ? '<p>Pick five different players.</p>' : `<div class="g2"><section><div class="stats"><div><b>${sgc(p.net)}</b><span>Projected net rating</span></div><div><b>${sg(lo)} to ${sg(hi)}</b><span>80% range</span></div><div><b>${sgc(p.o)}</b><span>Offense, sum of ratings</span></div><div><b>${sgc(p.d)}</b><span>Defense, sum of ratings</span></div></div>
    <svg viewBox="0 0 400 44" role="img" aria-label="Projected range"><path d="M0 16H400" stroke="${css('--line2')}"/><path d="M${4 * X(0)} 6V26" stroke="${css('--muted')}"/><text x="${4 * X(0)}" y="41" text-anchor="middle">Average</text><rect x="${4 * X(lo)}" y="11" width="${4 * (X(hi) - X(lo))}" height="10" rx="5" fill="${css('--blue')}" opacity=".3"/><circle cx="${4 * X(p.net)}" cy="16" r="6" fill="${css('--blue')}" stroke="${css('--bg')}" stroke-width="2"/></svg>
    ${out.length ? `<p style="margin-top:8px">Unavailable now: ${out.map(i => esc(nm(i)) + ' (' + esc(P[i].inj[1]) + ')').join(', ')}.</p>` : ''}${seen.length ? seen.map(([s, l]) => { const b = blend(l); return `<p style="margin-top:8px">Played ${l[1]} minutes together in ${seas(+s)}: ${sg(b.raw)} per 100, which moves the estimate to ${sg(b.net)}.</p>` }).join('') : '<p class="m" style="margin-top:8px">These five have little or no recorded time together.</p>'}</section>
    <section><div class="sk">${rows.map(x => `<span>${x[0]}</span><span class="t"><i style="left:0;width:${x[1]}%"></i></span><span class="num">${x[1]}</span>`).join('')}</div><p class="m" style="margin-top:10px">Percentiles. These describe the group; they don’t change the projection, because adding them made it worse in testing.</p></section></div>`;
    const base = p.net, sw = []; LU.forEach((o, k) => h.forEach(n => { if (LU.includes(n)) return; const L = [...LU]; L[k] = n; if (!L.some(isBig)) return; sw.push([o, n, project(L).net - base, L]) }));
    const up = sw.filter(x => x[2] > .05); if (!up.length) $('#sw').innerHTML = '<p class="m">No healthy Warrior improves this group’s projection.</p>'; else table($('#sw'), up.sort((a, b) => b[2] - a[2]).slice(0, 6), [['Out', x => esc(nm(x[0])), null, 'tl'], ['In', x => esc(nm(x[1])), null, 'tl'], ['Change', x => sgc(x[2], 1, .1)], ['', (x) => `<button class="btn" data-l="${x[3].join()}">Try</button>`]], { cls: '' });
    $$('#sw [data-l]').forEach(b => b.onclick = () => { LU = b.dataset.l.split(','); V.lineups(m) });
  };
  $$('.slots select').forEach((s, i) => s.onchange = () => { LU[i] = s.value; draw() }); draw();
  const bf = fives(h, h.includes('201939') ? ['201939'] : []).map(l => [l, project(l)]).sort((a, b) => b[1].net - a[1].net).slice(0, 6), used = l => { const k = [...l].map(Number).sort((a, b) => a - b).join(); return D.lineups[CUR][5].find(x => [...x[0]].sort((a, b) => a - b).join() === k)?.[1] };
  table($('#bf'), bf, [['Lineup', x => x[0].map(last).join(', '), null, 'tl w'], ['Projected', x => sgc(x[1].net)], ['Minutes used', x => used(x[0]) ?? 'Under 12']], { cls: '' });
  const ob = () => { const n = +LN, L = D.lineups[LS][n] || []; table($('#ob'), L, [['Players', l => l[0].map(i => P[i] ? `<a href="#player/${i}">${esc(last(i))}</a>` : esc(last(i))).join(', '), null, 'tl w'], ['Minutes', l => l[1], l => l[1]], ['Offense', l => fx(100 * l[2] / l[3]), l => l[2] / l[3]], ['Defense', l => fx(100 * l[4] / l[5]), l => l[4] / l[5]], ['Net', l => sgc(blend(l).raw), l => blend(l).raw], ...(n === 5 ? [['Best estimate', l => { const b = blend(l); return `<b>${sgc(b.net)}</b> <span class="m">±${fx(1.28 * b.sd)}</span>` }, l => blend(l).net, '', 'The projection updated with what this lineup has done, weighted by minutes']] : [['Noise', l => '±' + fx(1.28 * Math.sqrt(S2 * (1 / l[3] + 1 / l[5]))), l => l[3], '', '80% range from chance alone']])], { sort: 1, limit: 15 }) };
  ob(); onseg('ln', v => { LN = v; ob() }); onseg('ls', v => { LS = v; ob() });
};

const TW = { value: 42, fit: 28, need: 12, deal: 18, avail: 35, age: 40, pay: '', kind: '' };
const M = (v, d = 1) => v == null ? '–' : '$' + (+v).toFixed(d) + 'M', now$ = i => P[i]?.c?.s[0] || 0, OPT = { P: 'player option', T: 'team option', NG: 'not guaranteed', UFA: 'free agent', RFA: 'restricted free agent' };
const ends = i => { const c = P[i]?.c; if (!c) return ''; if (c.two) return 'Two-way'; const k = c.o.findIndex(o => o === 'UFA' || o === 'RFA'), n = c.s.filter(v => v > 0).length, y = D.cap.years[Math.max(0, n - 1)], o = c.o.findIndex((x, j) => j > 0 && (x === 'P' || x === 'T')); return `${seas(y)}` + (o > 0 ? `, ${OPT[c.o[o]]}${D.cap.years[o] === y ? '' : ' ' + seas(D.cap.years[o])}` : '') };
const freeNext = i => { const o = P[i]?.c?.o[1]; return ['UFA', 'RFA', 'P', 'T'].includes(o) ? o : null };
V.targets = m => {
  FW ??= { ...D.fitw }; const hasPay = !!D.cap, sl = (id, l, v, max = 100, step = 1) => `<label>${l}<input type="range" data-w="${id}" min="0" max="${max}" step="${step}" value="${v}"><span class="num">${v}</span></label>`;
  m.innerHTML = `<h1 style="margin-bottom:16px">Trade and free-agent targets</h1><div class="bar"><label>Trade chance at least <input type="number" id="av" min="0" max="100" value="${TW.avail}" style="width:68px"></label>${hasPay ? `<label>Salary up to <input type="number" id="py" min="0" max="70" step="0.5" value="${TW.pay}" placeholder="any" style="width:76px"> million</label><select id="kd" aria-label="Contract"><option value="">All contracts</option><option value="fa">Could be free agents next summer</option><option value="uc">Under contract next year</option></select>` : ''}<label>Age at most <input type="number" id="ag" min="19" max="45" value="${TW.age}" style="width:64px"></label><select id="tr" aria-label="Role"><option value="">All roles</option>${[...new Set(D.targets.map(t => P[t[0]]?.role))].filter(Boolean).sort().map(r => `<option>${r}</option>`).join('')}</select></div>
  <details><summary>Change what matters</summary><h3>Overall score</h3><div class="sl">${sl('value', 'Projected impact', TW.value)}${sl('fit', 'Fit with Curry', TW.fit)}${sl('need', 'Fills a Warriors weakness', TW.need)}${hasPay ? sl('deal', 'Good value for his salary', TW.deal) : ''}</div><h3 style="margin-top:16px">Fit with Curry</h3><div class="sl">${Object.entries(FW).map(([k, v]) => sl('f:' + k, D.skills[SKI[k]][1], v, 1.5, .1)).join('')}</div></details>
  <div id="tt"></div>${hasPay ? '' : '<p class="m" style="margin-top:12px">Contract data isn’t available right now, so cost isn’t part of the score.</p>'}
  <h2>Where the Warriors trail the league</h2><div id="nd"></div>
`;
  const draw = () => {
    FITC = null; const dw = hasPay ? TW.deal : 0, n = TW.value + TW.fit + TW.need + dw || 1;
    const rows = D.targets.filter(t => P[t[0]] && t[3] >= TW.avail && (P[t[0]].age || 25) <= TW.age && (!$('#tr').value || P[t[0]].role === $('#tr').value) && (!hasPay || ((TW.pay === '' || now$(t[0]) <= +TW.pay) && (!TW.kind || (TW.kind === 'fa') === !!freeNext(t[0]))))).map(t => { const f = fitPct(t[0]) ?? 50; return { i: t[0], v: t[1], f, n: t[2], a: t[3], rk: t[4], from: t[5], nx: t[6], h: P[t[0]].w?.[4], s: (TW.value * t[1] + TW.fit * f + TW.need * t[2] + dw * (t[7] ?? 50)) / n * (.35 + .65 * t[3] / 100) * (t[8] ?? 1) } });
    table($('#tt'), rows, [['Player', r => pl(r.i), r => nm(r.i), 'tl'], ['Team', r => ab(P[r.i].t), r => ab(P[r.i].t), 'tl'], ['Role', r => P[r.i].role, r => P[r.i].role || '', 'tl'], ['Age', r => fx(P[r.i].age, 0), r => P[r.i].age], ['Score', r => `<b>${fx(r.s, 0)}</b>`, r => r.s], ...(hasPay ? [['Salary', r => P[r.i].c?.two ? 'Two-way' : M(now$(r.i)), r => now$(r.i)], ['Worth', r => M(P[r.i].w?.[0]), r => P[r.i].w?.[0], '', 'What his season is worth at the league’s going rate, marked down for games he misses'], ['Signed through', r => ends(r.i), r => ends(r.i), 'tl wr']] : []), ['Net', r => sgc(P[r.i].r[2]), r => P[r.i].r[2], '', 'Points per 100 possessions against an average player'], ...(hasPay ? [] : [['Next year', r => sgc(r.nx), r => r.nx]]), ['Impact', r => pcell(Math.round(r.v)), r => r.v], ['Curry fit', r => pcell(r.f), r => r.f], ['Need', r => pcell(Math.round(r.n)), r => r.n, '', 'How well he covers what the Warriors lack'], ['Health', r => pcell(r.h), r => r.h, '', 'Share of remaining games he should be healthy for, from injury reports. Lowers the score of players who are hurt'], ['Trade chance', r => pcell(Math.round(r.a)), r => r.a, '', 'Rule of thumb from team record, role, age and quality'], ['Notes', r => [!hasPay && r.rk && 'Likely rookie deal', r.from && r.from > new Date().toISOString().slice(0, 10) && `Tradable from ${dt(r.from)} at the earliest`, P[r.i].inj && P[r.i].inj[0] + ': ' + P[r.i].inj[1]].filter(Boolean).map(esc).join('. '), null, 'tl w']], { sort: 4, limit: 25 });
  };
  $$('[data-w]').forEach(e => e.oninput = () => { e.nextElementSibling.textContent = e.value; const k = e.dataset.w; if (k.startsWith('f:')) FW[k.slice(2)] = +e.value; else TW[k] = +e.value; draw() });
  $('#av').oninput = e => { TW.avail = +e.target.value || 0; draw() }; $('#ag').oninput = e => { TW.age = +e.target.value || 45; draw() }; $('#tr').onchange = draw; if (hasPay) { $('#py').oninput = e => { TW.pay = e.target.value; draw() }; $('#kd').value = TW.kind; $('#kd').onchange = e => { TW.kind = e.target.value; draw() } } draw();
  table($('#nd'), Object.entries(D.need).filter(x => x[1] < 0).sort((a, b) => a[1] - b[1]).slice(0, 8), [['Skill', x => D.skills[SKI[x[0]]][1], null, 'tl'], ['Against other teams', x => sg(x[1], 1) + ' SD'], ['Targets who help most', x => D.targets.filter(t => P[t[0]]?.k && t[3] >= TW.avail).sort((a, b) => P[b[0]].k[SKI[x[0]]] * P[b[0]].r[2] ** 0 - P[a[0]].k[SKI[x[0]]]).slice(0, 4).map(t => pl(t[0])).join(', '), null, 'tl w']], { cls: '' });

};

/* ---------- salary cap ---------- */
const TX = [[1, 3], [1.25, 3.25], [3.5, 5.5], [4.75, 6.75]];
function taxBill(over, rep) { if (over <= 0) return 0; const w = 5 * D.cap.lines[CUR][0] / 136.021; let t = 0, k = 0; while (over > 1e-9) { const x = Math.min(w, over), r = k < 4 ? TX[k][rep ? 1 : 0] : TX[3][rep ? 1 : 0] + .5 * (k - 3); t += x * r; over -= x; k++ } return t }
const setOf = t => D.cap.set[t] || {}, extra = t => (setOf(t).apron_extra || 0) / 1e6, payOf = (t, j = 0) => D.cap.team[t]?.[j] || 0;
const poison = i => { const p = P[i], c = p.c; if (!c || !p.dy || p.dp > 30 || CUR - p.dy > 4 || !(c.s[1] > 1.5 * c.s[0]) || c.o[1]) return null; const v = c.s.filter(x => x > 0); return v.reduce((a, b) => a + b, 0) / v.length };
function side(team, out, inn, nOut) { // can this team make this trade?
  const [cap, tax, a1, a2] = D.cap.lines[CUR], pay = payOf(team), ap = pay + extra(team), post = pay - out + inn, pa = ap - out + inn, idx = 7.5 * cap / 136.021, bad = [], note = [];
  const wide = Math.max(Math.min(2 * out + .25, out + idx), 1.25 * out + .25), up = inn > out + 1e-6;
  if (pa > a2 && nOut > 1 && inn > 0) bad.push(`would end above the second apron, where salaries can’t be combined`);
  if (post > cap) { if (up && pa > a1) bad.push(`would end above the first apron, so it can’t take back more than the ${M(out)} it sends`); else if (inn > wide + 1e-6) bad.push(`can take back at most ${M(wide)} for ${M(out)}`); else if (up) note.push('They would be hard-capped at the first apron for the season') }
  const hc = setOf(team).hard_cap, lim = hc === 'apron2' ? a2 : hc === 'apron1' ? a1 : null; if (lim && pa > lim) bad.push(`is hard-capped at the ${hc === 'apron2' ? 'second' : 'first'} apron and would be ${M(pa - lim, 2)} over it`);
  return { bad, note, post, pa, tax: taxBill(post - tax, setOf(team).repeater), before: taxBill(pay - tax, setOf(team).repeater), room: a2 - pa };
}
const TM = { to: '', out: [], inn: [] };
V.cap = m => {
  if (!D.cap) { m.innerHTML = '<h1 style="margin-bottom:16px">Salary cap</h1><p>Contract data isn’t available right now. It will return after a successful update.</p>'; return }
  const C = D.cap, L = C.lines[CUR], pay = payOf('GSW'), ap = pay + extra('GSW'), hc = setOf('GSW').hard_cap, rep = setOf('GSW').repeater, bill = taxBill(pay - L[1], rep), names = ['Salary cap', 'Luxury tax', 'First apron', 'Second apron'], lo = 140, hi = Math.max(L[3], ap) + 9, X = v => (v - lo) / (hi - lo) * 1000;
  const ros = roster(G).filter(i => P[i].c), paid = ros.filter(i => !P[i].c.two), dead = C.dead.filter(d => d[0] === 'GSW'), y = C.years;
  m.innerHTML = `<div class="top"><h1>Salary cap</h1><span class="m">Contracts as of ${dt(C.asof)}</span></div>
  <div class="stats"><div><b>${M(pay)}</b><span>Warriors payroll</span></div><div><b>${M(L[3] - ap, 2)}</b><span>Room under the second apron</span></div><div><b>${M(ap - L[2])}</b><span>Over the first apron</span></div><div><b>${M(bill)}</b><span>Estimated tax bill</span></div></div>
  <svg viewBox="0 0 1000 96" role="img" aria-label="Payroll against the cap lines" style="margin-top:10px"><rect x="0" y="34" width="1000" height="16" rx="4" fill="${css('--field')}"/><rect x="0" y="34" width="${X(ap)}" height="16" rx="4" fill="${css('--gold')}"/>${names.map((n, k) => { const x = X(L[k]), e = k === 3, up = k === 2; return `<path d="M${x} ${up ? 22 : 28}V${up ? 56 : 62}" stroke="${css('--fg')}" stroke-width="1.5"/><text class="ink" x="${x}" y="${up ? 14 : 78}" text-anchor="${e ? 'end' : 'middle'}">${n} ${M(L[k])}</text>` }).join('')}</svg>
  <h2>What the Warriors can do</h2><ol class="plan">
  ${hc ? `<li><b>Hard cap.</b> They can’t go above ${M(L[hc === 'apron2' ? 3 : 2], 2)} at any point this season. Every move has to fit in ${M(L[hc === 'apron2' ? 3 : 2] - ap, 2)} of room.</li>` : ''}
  ${ap > L[2] ? `<li><b>Trades.</b> They can combine players to match a bigger salary, but can’t take back more than they send${ap > L[3] ? ', and can’t combine salaries at all above the second apron' : ''}.</li><li><b>Buyouts.</b> They can’t sign a player waived this season whose salary was above ${M(L[5], 1)}.</li>` : ''}
  <li><b>Tax.</b> Each extra dollar of salary now costs about ${fx(taxBill(pay - L[1] + .1, rep) * 10 - bill * 10, 2)} dollars in tax${rep ? ' at the repeater rate' : ''}. Sending out $5M more than they take back would save ${M(bill - taxBill(pay - 5 - L[1], rep))}.</li></ol>
  <h2>Trade checker</h2><div class="bar"><label>Trade with <select id="tp"><option value="">Choose a team</option>${Object.entries(T).filter(t => +t[0] !== G).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, t]) => `<option value="${k}"${k === TM.to ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label></div><div id="tc"></div>
  <h2>Contracts</h2><div id="ct"></div>${dead.length ? `<p class="m">Also paying: ${dead.map(d => `${esc(d[1])} ${M(d[2])}`).join(', ')}.</p>` : ''}
  <h2>Coming years</h2><div id="cy"></div>
  <h2>Draft picks</h2><div id="pk"></div>
  <h2>Every team</h2><div id="lg"></div>`;
  const cell = (c, j) => c.s[j] || c.o[j] ? `${c.s[j] ? M(c.s[j]) : ''}${c.o[j] && OPT[c.o[j]] ? `<br><span class="m">${OPT[c.o[j]]}</span>` : ''}` : '';
  table($('#ct'), [...ros].sort((a, b) => now$(b) - now$(a)), [['Player', pl, nm, 'tl'], ['Age', i => fx(P[i].age, 0), i => P[i].age], ...y.slice(0, 5).map((s, j) => [seas(s), i => j === 0 && P[i].c.two ? 'Two-way' : cell(P[i].c, j), i => P[i].c.s[j]]), ['Worth', i => P[i].w && !P[i].c.two ? `${M(P[i].w[0])}<br><span class="m">${M(P[i].w[1], 0)} to ${M(P[i].w[2], 0)}</span>` : '', i => P[i].w?.[0], '', 'What his season is worth at the league’s going rate, marked down for games he misses, with an 80% range'], ['If healthy', i => P[i].w && !P[i].c.two && P[i].w[3] > P[i].w[0] * 1.05 ? M(P[i].w[3]) : '', i => P[i].w?.[3], '', 'Worth with an average number of missed games'], ['Value', i => P[i].w && !P[i].c.two ? sgc(P[i].w[0] - P[i].c.s[0], 1, 2) : '', i => P[i].c.two ? null : P[i].w?.[0] - P[i].c.s[0], '', 'Worth minus salary, in millions'], ['Status', i => status(i), null, 'tl']]);
  table($('#cy'), y.slice(0, 5).filter(s => C.lines[s]), [['Season', s => seas(s), null, 'tl'], ['Players signed', s => paid.filter(i => P[i].c.s[y.indexOf(s)] > 0).length], ['Committed', s => M(payOf('GSW', y.indexOf(s)))], ['Of that, options', s => M(paid.reduce((a, i) => a + (['P', 'T', 'NG'].includes(P[i].c.o[y.indexOf(s)]) ? P[i].c.s[y.indexOf(s)] : 0), 0))], ['Salary cap', s => M(C.lines[s][0])], ['Below the tax by', s => sgc(C.lines[s][1] - payOf('GSW', y.indexOf(s)), 1, 0)]], { cls: '' });
  const own = r => C.picks.filter(p => p[3] === 'own' && p[2] === r), risky = new Set(own(1).filter(p => p[4] !== 'kept').map(p => p[1])), who = w => (w || '').replace(/\|/g, ' or ');
  const pk = p => p[4] === 'kept' ? 'Warriors keep it' : p[4] === 'owed' ? `Owed to ${who(p[5])}` : p[4] === 'owed_prot' ? `Goes to ${who(p[5])} unless it lands ${p[7]}–${p[8]}` : p[4] === 'owed_either' ? `Owed to ${who(p[5])}` : esc(p[9] || p[4]);
  table($('#pk'), [...new Set(C.picks.map(p => p[1]))], [['Year', s => s, null, 'tl'], ['First round', s => own(1).filter(p => p[1] === s).map(pk).join('; '), null, 'tl w'], ['Can it be traded now?', s => { const f = own(1).find(p => p[1] === s); return !f ? '' : f[4] !== 'kept' ? 'Only if it isn’t owed' : risky.has(s - 1) || risky.has(s + 1) ? 'No. Teams can’t risk missing firsts two years in a row; swaps are fine' : 'Yes, but not two years in a row' }, null, 'tl w'], ['Second round', s => own(2).filter(p => p[1] === s).map(pk).join('; '), null, 'tl w']], { cls: '' });
  const lv = v => v > L[3] ? 'Above second apron' : v > L[2] ? 'Above first apron' : v > L[1] ? 'Paying tax' : v > L[0] ? 'Over the cap' : 'Under the cap';
  table($('#lg'), Object.entries(T).map(([k, t]) => ({ k, t, v: payOf(t.abbr), w: Object.values(P).reduce((a, p) => a + (p.t == k && p.w && p.c && !p.c.two ? p.w[0] - p.c.s[0] : 0), 0) })), [['Team', x => +x.k === G ? `<b>${esc(x.t.name)}</b>` : `<a href="#scout/${x.k}">${esc(x.t.name)}</a>`, x => x.t.name, 'tl'], ['Record', x => `${x.t.w}–${x.t.l}`, x => x.t.w / (x.t.w + x.t.l)], ['Payroll', x => M(x.v), x => x.v], ['Position', x => lv(x.v), null, 'tl'], ['Below first apron by', x => sgc(L[2] - x.v, 1, 0), x => L[2] - x.v], ['Contract value', x => sgc(x.w, 0, 5), x => x.w, '', 'Total worth minus salary for the roster, in millions'], [`Committed ${seas(y[1])}`, x => M(payOf(x.t.abbr, 1)), x => payOf(x.t.abbr, 1)]], { sort: 2, limit: 30 });
  $('#tp').onchange = e => { TM.to = e.target.value; TM.inn = []; tc() };
  const tc = () => {
    if (!TM.to) { $('#tc').innerHTML = '<p class="m">Choose a team, then tick the players going each way.</p>'; return }
    const o = T[TM.to], list = (t, k) => `<div class="pick">${roster(+t).filter(i => P[i].c).sort((a, b) => now$(b) - now$(a)).map(i => `<label><input type="checkbox" data-k="${k}" value="${i}"${TM[k].includes(i) ? ' checked' : ''}><span>${esc(nm(i))}</span><span class="num">${P[i].c.two ? 'Two-way' : M(now$(i))}</span><span class="num">${sgc(P[i].r[2])}</span></label>`).join('')}</div>`;
    $('#tc').innerHTML = `<div class="g2"><section><h3>Warriors send</h3>${list(G, 'out')}</section><section><h3>${esc(o.name)} send</h3>${list(TM.to, 'inn')}</section></div><div id="tr_"></div>`;
    $$('#tc input').forEach(e => e.onchange = () => { const a = TM[e.dataset.k]; e.checked ? a.push(e.value) : a.splice(a.indexOf(e.value), 1); res() });
    const res = () => {
      const { out, inn } = TM; if (!out.length && !inn.length) { $('#tr_').innerHTML = ''; return }
      const sum = a => a.reduce((t, i) => t + now$(i), 0), cnt = a => a.filter(i => !P[i].c.two).length, so = sum(out), si = sum(inn), soT = out.reduce((t, i) => t + (poison(i) || now$(i)), 0), siG = inn.reduce((t, i) => t + (poison(i) || now$(i)), 0);
      const g = side('GSW', so, siG, cnt(out)), t = side(o.abbr, si, soT, cnt(inn)), w = [...out, ...inn], warn = [], n0 = paid.length - cnt(out) + cnt(inn), n1 = roster(+TM.to).filter(i => P[i].c && !P[i].c.two).length - cnt(inn) + cnt(out);
      if (!out.length || !inn.length) warn.push('Pick at least one player from each side.');
      w.forEach(i => { if (P[i].tf) warn.push(`${nm(i)} signed recently and can’t be traded before ${dt(P[i].tf)}.`); if (poison(i)) warn.push(`${nm(i)} signed an extension, so he counts as ${M(poison(i))} for the team getting him.`); if (isOut(i)) warn.push(`${nm(i)} is out: ${P[i].inj[1]}.`) });
      if (n0 > 15) warn.push(`The Warriors would have ${n0} players and need to waive ${n0 - 15}.`); if (n1 > 15) warn.push(`${o.name} would have ${n1} players and need to waive ${n1 - 15}.`);
      const line = (name, s) => `<li>${s.bad.length ? '✕' : '✓'} <b>${name}</b> ${s.bad.length ? `<span class="bad">${s.bad.join('; ')}.</span>` : `<span class="good">can do this.</span>`} ${s.note.length ? `<span class="m">${s.note.join('; ')}.</span>` : ''}</li>`;
      const imp = a => a.reduce((x, i) => x + (P[i].r[2] + 1.2) * Math.min(36, mpg(i) || P[i].s?.at(-1)?.[2] || 0) / 48, 0), wo = a => a.reduce((x, i) => x + (P[i].w && !P[i].c.two ? P[i].w[0] - now$(i) : 0), 0), nx = a => a.reduce((x, i) => x + (P[i].c.s[1] || 0), 0);
      $('#tr_').innerHTML = `<ol class="plan" style="margin-top:14px">${line('Warriors', g)}${line(esc(o.name), t)}</ol><div class="stats" style="margin-top:14px"><div><b>${M(so)}</b><span>Out</span></div><div><b>${M(si)}</b><span>In</span></div><div><b>${M(g.room, 2)}</b><span>Left under the second apron</span></div><div><b>${sgc((g.tax - g.before) * -1, 1, .05)}</b><span>Tax saved, millions</span></div><div data-tip="Points per game, from ratings and usual minutes when healthy, against minimum-salary replacements"><b>${sgc(imp(inn) - imp(out), 1, .2)}</b><span>Change in strength</span></div><div><b>${sgc(wo(inn) - wo(out), 1, 1)}</b><span>Contract value, millions</span></div><div><b>${sg(nx(inn) - nx(out))}</b><span>${seas(y[1])} salary, millions</span></div></div>${warn.length ? `<ul style="margin:12px 0 0;padding-left:18px">${warn.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<p class="m" style="margin-top:12px">Checks salary matching, aprons, roster size and signing dates. It can’t see the other team’s hard cap, trade exceptions, bonuses or no-trade clauses.</p>`;
    }; res();
  }; tc();
};

let SC;
V.scout = (m, id) => {
  SC = +(id || SC || T[G].next?.[0]?.[1]); const o = T[SC], nx = T[G].next?.find(g => g[1] === SC), at = edges(G, SC), df = edges(SC, G), met = T[G].log.filter(g => g[1] === SC);
  const rk = (t, s) => pf(t, s, 'factor', 'rating', 'rate');
  m.innerHTML = `<div class="top"><h1>${esc(o.name)}</h1><select id="op" aria-label="Opponent">${Object.entries(T).filter(x => +x[0] !== G).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, t]) => `<option value="${k}"${+k === SC ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
  <div class="stats"><div><b>${o.w}–${o.l}</b><span>Record</span></div><div><b>${fx(rk(SC, 'off')[0])}</b><span>Offense, ${ord(rk(SC, 'off')[3])}</span></div><div><b>${fx(rk(SC, 'def')[0])}</b><span>Defense, ${ord(rk(SC, 'def')[3])}</span></div><div><b>${fx(o.pace)}</b><span>Pace</span></div>${nx ? `<div><b>${sgc(nx[3])}</b><span>Warriors, projected ${nx[2] ? 'home' : 'away'} ${dt(nx[0])}</span></div>` : ''}${met.map(g => `<div><b>${g[3]}–${g[4]}</b><span>${dt(g[0])}, ${g[2] ? 'home' : 'away'}</span></div>`).join('')}</div>
  <div class="g2"><section><h2>Attack</h2><ol class="plan">${at.filter(e => e.opp > 0 || e.v > .3).slice(0, 5).map(e => { const b = e.g === 'play' || e.k === 'transition' ? best(G, e.k) : []; return `<li><b>${e.label}.</b> ${ATT[e.k]} <span class="m">They rank ${ord(e.b[3])} defending it; the Warriors rank ${ord(e.a[3])}.${b.length ? ' Best options: ' + b.map(x => `${esc(last(x[0]))} (${fx(x[2], 2)} on ${x[3]})`).join(', ') + '.' : ''}</span></li>` }).join('')}</ol></section>
  <section><h2>Take away</h2><ol class="plan">${df.filter(e => e.own > 0 || e.v > .3).slice(0, 5).map(e => `<li><b>${e.label}.</b> ${DEF[e.k]} <span class="m">They rank ${ord(e.a[3])} at it; the Warriors rank ${ord(e.b[3])} defending it.</span></li>`).join('')}</ol></section></div>
  <h2>Matchup by category</h2><div class="bar">${seg('sd', [['a', 'Warriors on offense'], ['d', 'Warriors on defense']], 'a')}</div><div id="mt"></div>
  <h2>Who should guard them</h2><div id="gu"></div>
  <h2>Their rotation</h2><div id="rt"></div><h2>Most-used lineups</h2><div id="fv"></div>`;
  $('#op').onchange = e => location.hash = 'scout/' + e.target.value;
  const mt = v => { const E = v === 'a' ? at : df; table($('#mt'), E, [['Category', e => e.label, e => e.label, 'tl'], [v === 'a' ? 'Warriors' : ab(SC), e => `${fx(e.a[0], 3)} <span class="m">${ord(e.a[3])}</span>`, e => -e.a[3]], [v === 'a' ? ab(SC) + ' allows' : 'Warriors allow', e => `${fx(e.b[0], 3)} <span class="m">${ord(e.b[3])}</span>`, e => -e.b[3]], ['League', e => fx(e.a[1], 3)], ['Edge for the offense', e => `<span class="${tone(v === 'a' ? e.v : -e.v, .3)}">${sg(e.v)}</span>`, e => e.v, '', 'Estimated points per 100 possessions against an average matchup. Categories overlap, so don’t add them up.']], { sort: 4, cls: '' }) }; mt('a'); onseg('sd', mt);
  const top = roster(SC).filter(i => !isOut(i)).sort((a, b) => (minutes(b)?.[3] || 0) - (minutes(a)?.[3] || 0)).slice(0, 5);
  table($('#gu'), top, [['Scorer', pl, null, 'tl'], ['Points', i => fx(minutes(i)?.[3])], ['Go-to plays', i => (P[i].pt || []).filter(r => r[0] === CUR && r[2] === 'off' && r[1] !== 'misc').sort((a, b) => b[3] - a[3]).slice(0, 2).map(r => `${PT[r[1]]} (${fx(r[4], 2)})`).join(', '), null, 'tl w'], ['Best record against him', i => { const g = (P[i].gd || []).filter(r => !isOut(r[0]) && r[1] >= 20).map(r => [r, (r[2] - r[3]) / (r[1] + 60)]).sort((a, b) => a[1] - b[1]).slice(0, 2); return g.length ? g.map(([r]) => `${esc(last(r[0]))}: ${fx(r[2], 0)} pts on ${r[1]} poss, usually ${fx(r[3], 0)}`).join('<br>') : '<span class="m">Too few possessions</span>' }, null, 'tl w'], ['On paper', i => { const tall = P[i].ht || 78; return roster(G).filter(j => !isOut(j) && mpg(j) > 8 && P[j].k && Math.abs((P[j].ht || 78) - tall) <= 4).map(j => [j, P[j].k[SKI.matchup_defense] + .5 * P[j].k[SKI.matchup_difficulty] - 4 * Math.abs((P[j].ht || 78) - tall)]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => esc(last(x[0]))).join(', ') || '–' }, null, 'tl', 'From size and matchup-defense skill']], { cls: '' });
  table($('#rt'), roster(SC).filter(i => mpg(i) > 0), [['Player', pl, nm, 'tl'], ['Role', i => P[i].role || '–', i => P[i].role || '', 'tl'], ['Min', i => fx(mpg(i)), mpg], ['Pts', i => fx(minutes(i)[3]), i => minutes(i)[3]], ['3P%', i => fx(minutes(i)[9]), i => minutes(i)[9]], ['Offense', i => sgc(P[i].r[0]), i => P[i].r[0]], ['Defense', i => sgc(P[i].r[1]), i => P[i].r[1]], ['Net', i => `<b>${sgc(P[i].r[2])}</b>`, i => P[i].r[2]], ['Status', status, null, 'tl']], { sort: 2, limit: 12 });
  table($('#fv'), o.five, [['Lineup', l => l[0].map(last).map(esc).join(', '), null, 'tl w'], ['Minutes', l => l[1]], ['Net', l => sgc(blend(l).raw)], ['Best estimate', l => { const b = blend(l); return `<b>${sgc(b.net)}</b> <span class="m">±${fx(1.28 * b.sd)}</span>` }]], { cls: '' });
};

let HX;
V.changes = m => {
  const h = D.hist, ds = h?.dates || [];
  if (ds.length < 2) { m.innerHTML = `<h1 style="margin-bottom:16px">Changes</h1><p>${ds.length ? `The first saved results are from ${dt(ds[0])}. ` : ''}Changes appear here after the next weekly update.</p>`; return }
  const z = ds.length - 1; if (HX == null || HX >= z) HX = z - 1;
  m.innerHTML = `<div class="top"><h1>Changes</h1><label>Compare ${dt(ds[z])} with <select id="hx">${ds.slice(0, -1).map((d, i) => `<option value="${i}"${i === HX ? ' selected' : ''}>${dt(d)}</option>`).join('')}</select></label></div><div class="g2"><section><h2>Ratings up</h2><div id="u"></div></section><section><h2>Ratings down</h2><div id="d"></div></section></div><h2>Warriors</h2><div id="w"></div><h2>Target list</h2><div id="t"></div>`;
  $('#hx').onchange = e => { HX = +e.target.value; V.changes(m) };
  const g = (o, i) => { const v = o[i]; return v && v[z] != null && v[HX] != null ? [i, v[HX], v[z], v[z] - v[HX]] : null }, all = Object.keys(h.net).filter(i => P[i] && mpg(i) >= 10).map(i => g(h.net, i)).filter(Boolean).sort((a, b) => b[3] - a[3]);
  const c = [['Player', x => pl(x[0]), null, 'tl'], ['Team', x => ab(P[x[0]].t), null, 'tl'], ['Before', x => sg(x[1])], ['Now', x => sg(x[2])], ['Change', x => sgc(x[3], 2, .005)]];
  table($('#u'), all.filter(x => x[3] > 0).slice(0, 10), c, { cls: '' }); table($('#d'), all.filter(x => x[3] < 0).slice(-10).reverse(), c, { cls: '' });
  table($('#w'), roster(G).map(i => g(h.net, i)).filter(Boolean), [c[0], c[2], c[3], [c[4][0], c[4][1], x => x[3]]], { cls: '', sort: 3 });
  const r = Object.keys(h.rank).filter(i => P[i]).map(i => { const v = h.rank[i]; return v[z] == null ? null : [i, v[HX], v[z], v[HX] == null ? null : v[HX] - v[z]] }).filter(Boolean).sort((a, b) => a[2] - b[2]).slice(0, 25);
  table($('#t'), r, [['Player', x => pl(x[0]), null, 'tl'], ['Team', x => ab(P[x[0]].t), null, 'tl'], ['Rank', x => x[2]], ['Before', x => x[1] ?? 'New'], ['Moved', x => x[3] ? `<span class="${x[3] > 0 ? 'good' : 'bad'}">${x[3] > 0 ? '↑' : '↓'} ${Math.abs(x[3])}</span>` : '–']], { cls: '' });
};

V.data = m => {
  const t = D.tests, ys = [...new Set(D.datasets.flatMap(d => Object.keys(d[4])))].sort(), kd = { event: 'Event', aggregate: 'Aggregate', third_party: 'Calculated by others', validation: 'Checking only' }, nmM = { ours: 'This dashboard', plain: 'Without box-score information', sdv_rapm: 'SportsDataverse RAPM', sdv_bpm: 'SportsDataverse BPM', last_year_team: 'Last year’s team rating', home_only: 'Home court only' };
  const mods = Object.keys(nmM).map(k => { const r = t.rating.filter(x => x[0] === k), a = j => r.reduce((s, x) => s + x[j], 0) / r.length; return [nmM[k], a(2), a(3), a(4)] }), st = ['Matches', 'Small differences', 'Problem'], sc = { rim: 'Shots at the rim', three_rate: 'Three-point rate', efg: 'Effective FG%', tov: 'Turnovers', oreb: 'Offensive rebounds', ftr: 'Free throws' };
  m.innerHTML = `<div class="top"><h1>Data and testing</h1><span class="m">Built ${new Date(D.meta.built).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></div>
  <h2>How well the ratings predict</h2><p>Ratings built from earlier seasons, tested on 2022–23 through 2025–26. Lower error is better. The test knows who played, so it measures the ratings, not injury luck.</p><div id="d1"></div>
  <div class="g2"><section><h2>Games this season</h2><p>Over ${t.game[0]} games, projections made with preseason ratings missed by ${fx(t.game[1])} points on average; assuming only home court missed by ${fx(t.game[2])}. They picked ${Math.round(100 * t.game[3])}% of winners.</p>${D.graded.length ? '<div id="gr"></div>' : '<p class="m">Projections saved before tip-off will be graded here.</p>'}</section><section><h2>Does scouting the opponent help?</h2><p>Correlation with what happened in ${seas(CUR - 1)} games.</p><div id="d3"></div></section></div>
  <h2>Lineup projections</h2><p>Average error in points per 100 on lineups from later seasons. Adjusting for spacing, creators and size did not beat a simple recalibration, so the projection leaves them out. Lineups coaches lean on run about ${fx(D.meta.lineup.a)} points better than their ratings add up to, and the projection includes that.</p><div id="d2"></div>
  <h2>Checks</h2><div id="d4"></div><h2>Coverage</h2><div id="d5"></div><h2>Not available</h2><div id="d6"></div><h2>Sources</h2><div id="d7"></div>`;
  table($('#d1'), mods, [['Method', r => r[0], null, 'tl'], ['Error per game', r => fx(r[1], 2), r => r[1]], ['Correlation', r => fx(r[2], 2), r => r[2]], ['Right side', r => Math.round(100 * r[3]) + '%', r => r[3]]], { sort: 1, dir: 1, cls: '' });
  table($('#d2'), t.lineup, [['Season', r => seas(r[0]), null, 'tl'], ['Lineups', r => r[1]], ['Assume average', r => fx(r[2], 2)], ['Sum of ratings', r => fx(r[3], 2)], ['Recalibrated (used)', r => `<b>${fx(r[4], 2)}</b>`], ['With make-up', r => fx(r[5], 2)]], { cls: '' });
  table($('#d3'), t.scout, [['', r => sc[r[0]], null, 'tl'], ['Own average only', r => fx(r[1], 2)], ['With opponent', r => fx(r[2], 2)]], { cls: '' });
  table($('#d4'), D.checks.filter(c => c[0] !== 'Duplicates'), [['Check', c => esc(c[1]), null, 'tl w'], ['Compared', c => c[2].toLocaleString()], ['Differ', c => c[3].toLocaleString()], ['Worst season', c => c[3] ? `${fx(100 * c[4], 2)}% (${seas(c[5])})` : '–'], ['Result', c => `<span class="${['good', '', 'bad'][c[6]]}">${st[c[6]]}</span>`, null, 'tl']], { cls: '' });
  const k = n => n == null ? '<span class="m">–</span>' : n > 9999 ? Math.round(n / 1000) + 'k' : n.toLocaleString();
  table($('#d5'), D.datasets, [['Data', d => `${esc(d[0])}`, null, 'tl'], ['Kind', d => kd[d[2]], null, 'tl'], ...ys.map(y => [seas(+y).slice(2), d => k(d[4][y])])]);
  table($('#d6'), D.gaps, [['Data', g => esc(g[0]), null, 'tl w'], ['', g => esc(g[2]), null, 'tl w']], { cls: '' });
  table($('#d7'), D.sources, [['Source', s => `<a class="l" href="${esc(s[1])}" rel="noreferrer">${esc(s[0])}</a>`, null, 'tl w'], ['Origin', s => esc(s[2]), null, 'tl w'], ['Terms', s => esc(s[3]), null, 'tl w']], { cls: '' });
  if (D.graded.length) table($('#gr'), D.graded.slice(-15).reverse(), [['Date', g => dt(g[0].slice(0, 10)), null, 'tl'], ['Game', g => `${g[2]} at ${g[1]}`, null, 'tl'], ['Projected', g => sg(g[3])], ['Actual', g => sg(g[4] - g[5], 0)]], { cls: '' });
};
function route() {
  const [v, a] = (location.hash.slice(1) || 'warriors').split('/'), k = V[v] ? v : 'warriors', at = k === 'player' ? 'players' : k; $$('#nav a').forEach(x => x.getAttribute('href') === '#' + at ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  $('#nav [aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); tip.hidden = true; V[k]($('#main'), a); document.title = (k === 'player' && P[a] ? nm(a) : k === 'scout' ? T[SC].name + ' scouting' : VIEWS.find(x => x[0] === at)[1]) + ' · Warriors research';
  if (route.last !== location.hash) scrollTo(0, 0); route.last = location.hash;
}
boot();
