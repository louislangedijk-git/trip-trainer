// localStorage persistence. Keys: ttt:settings, ttt:current, ttt:p:<lang>
const P = 'ttt:';

function load(k, d) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; }
}
function save(k, v) { localStorage.setItem(k, JSON.stringify(v)); }

export const settings = Object.assign({ rate: 1, asr: true, theme: 'auto', voice: {} }, load(P + 'settings', {}));
export const saveSettings = () => save(P + 'settings', settings);

export const getCurrent = () => localStorage.getItem(P + 'current');
export const setCurrent = c => localStorage.setItem(P + 'current', c);

export const loadProgress = lang => load(P + 'p:' + lang, null);
export const saveProgress = (lang, p) => save(P + 'p:' + lang, p);
export const deleteProgress = lang => localStorage.removeItem(P + 'p:' + lang);
export const progressLangs = () =>
  Object.keys(localStorage).filter(k => k.startsWith(P + 'p:')).map(k => k.slice((P + 'p:').length));

export function exportAll() {
  const data = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith(P)) data[k] = localStorage.getItem(k);
  return { app: 'trip-trainer', v: 1, exported: new Date().toISOString(), data };
}

export function importAll(obj) {
  if (!obj || obj.app !== 'trip-trainer' || typeof obj.data !== 'object') throw new Error('Not a Trip Trainer file');
  for (const [k, v] of Object.entries(obj.data)) {
    if (!k.startsWith(P) || typeof v !== 'string') continue;
    JSON.parse(v); // reject corrupt values
    localStorage.setItem(k, v);
  }
}

export function askPersist() { navigator.storage?.persist?.().catch(() => {}); }
