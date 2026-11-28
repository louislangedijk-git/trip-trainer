// Loads pre-generated content from /content/<lang>/. No runtime AI.
const cache = {};

export async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}

export const loadLanguages = () => fetchJSON('content/languages.json');
export const loadMeta = code => fetchJSON(`content/${code}/meta.json`);

export async function loadLang(code) {
  if (cache[code]) return cache[code];
  const base = `content/${code}/`;
  const meta = await fetchJSON(base + 'meta.json');
  const weeks = await Promise.all(meta.weeks.map(w => (w.file ? fetchJSON(base + w.file).catch(() => null) : null)));
  const L = { code, meta, items: [], byId: {}, dialogues: [], roleplays: [], translations: [], weeksLoaded: {} };
  weeks.forEach((wk, i) => {
    if (!wk) return;
    const w = meta.weeks[i].w;
    L.weeksLoaded[w] = true;
    wk.items.forEach((it, j) => { it.week = w; it.order = j; L.items.push(it); L.byId[it.id] = it; });
    (wk.dialogues || []).forEach(d => { d.week = w; L.dialogues.push(d); });
    (wk.roleplays || []).forEach(r => { r.week = w; L.roleplays.push(r); });
    (wk.translations || []).forEach((t, j) => { t.week = w; t.id = t.id || `w${w}.t${j}`; L.translations.push(t); });
  });
  [L.placement, L.freq] = await Promise.all([
    fetchJSON(base + 'placement.json').catch(() => null),
    fetchJSON(base + 'freq.json').catch(() => null),
  ]);
  precache(base, meta);
  cache[code] = L;
  return L;
}

// Make the active language fully available offline.
function precache(base, meta) {
  if (!('caches' in window)) return;
  const urls = ['content/languages.json', base + 'meta.json', base + 'placement.json', base + 'freq.json',
    ...meta.weeks.filter(w => w.file).map(w => base + w.file)];
  caches.open('ttt-content').then(c => c.addAll(urls)).catch(() => {});
}
