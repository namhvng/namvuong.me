#!/usr/bin/env node
'use strict';
/*
 * Create a new post with the current date and time filled in.
 *   npm run new                         -> empty post to fill in
 *   npm run new -- "Your thought here"  -> post with that text
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
const text = process.argv.slice(2).join(' ').trim();

const p = {};
new Intl.DateTimeFormat('en-US', {
  timeZone: cfg.timezone || 'UTC', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
const day = `${p.year}-${p.month}-${p.day}`;

const words = text.replace(/^#\s*/, '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').split(/\s+/).filter(Boolean).slice(0, 6).join('-');
const base = `${day}-${words || p.hour + p.minute}`;
let file = path.join(ROOT, 'posts', `${base}.md`);
for (let n = 2; fs.existsSync(file); n++) file = path.join(ROOT, 'posts', `${base}-${n}.md`);

fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, `---\ndate: ${day} ${p.hour}:${p.minute}\n---\n\n${text}\n`);
console.log(`Created ${path.relative(ROOT, file)}`);
