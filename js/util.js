// Small DOM + text helpers shared by every view.
export const $ = (s, r = document) => r.querySelector(s);

// Let views pass optional children (cond ? el : null) to append/replaceChildren.
for (const m of ['append', 'replaceChildren']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...kids) { return orig.apply(this, kids.filter(k => k != null && k !== false)); };
}

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export function norm(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lev(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Similarity 0..1, tolerant of spacing ("dankjewel" vs "dank je wel").
export function sim(a, b) {
  a = norm(a); b = norm(b);
  if (!a && !b) return 1;
  const r1 = 1 - lev(a, b) / Math.max(a.length, b.length, 1);
  const a2 = a.replace(/ /g, ''), b2 = b.replace(/ /g, '');
  const r2 = 1 - lev(a2, b2) / Math.max(a2.length, b2.length, 1);
  return Math.max(r1, r2);
}

// keys: ["koffie|thee", "graag"] — every key must match (any alternative), whole words.
export function keysMatch(text, keys) {
  const t = ' ' + norm(text) + ' ';
  return (keys || []).every(k => k === '*' || k.split('|').some(alt => t.includes(' ' + norm(alt) + ' ')));
}

export const shuffle = arr => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const uniq = a => [...new Set(a)];

export const DAY = 864e5;
export function dayNum(ts = Date.now()) {
  return Math.floor((ts - new Date(ts).getTimezoneOffset() * 6e4) / DAY);
}
export function isoToday() {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

export const fill = (text, slot) => text.replace(/_{2,}/g, slot ?? '…');

// What to send to text-to-speech for an item.
export function speakable(item) {
  let t = item.slots?.length ? fill(item.target, item.slots[0]) : item.target.replace(/_{2,}/g, '').trim();
  if (item.kind === 'sound' && item.examples?.length) t = item.examples.join(', ');
  return t.replace(/\s*\/\s*/g, '. ');
}

// "Hallo / Hoi" -> ["Hallo / Hoi", "Hallo", "Hoi"]
export const splitSlash = s => (s.includes('/') ? [s, ...s.split('/').map(x => x.trim())] : [s]);
