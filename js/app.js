import { h } from './util.js';
import { ctx } from './state.js';
import * as store from './store.js';
import { loadLanguages, loadLang } from './content.js';
import { initVoices, stop } from './speech.js';
import { syncKnown } from './plan.js';
import { setupView } from './setup.js';
import { placementView } from './placement.js';
import { homeView } from './home.js';
import { sessionView } from './session.js';
import { tripView } from './trip.js';
import { progressView } from './progress.js';
import { settingsView } from './settings.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');

export function applyTheme() {
  const t = store.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

// Load a language's content + progress into ctx. Returns false if no progress yet.
export async function activate(code) {
  ctx.L = await loadLang(code);
  ctx.P = store.loadProgress(code);
  if (!ctx.P) return false;
  // Fill fields added in later versions.
  Object.assign(ctx.P, { notesSeen: [], seenD: [], seenR: [], sessions: [], cards: {}, ...ctx.P });
  syncKnown(ctx.L, ctx.P);
  store.saveProgress(code, ctx.P);
  store.setCurrent(code);
  return true;
}

const ROUTES = {
  '': homeView, setup: setupView, placement: placementView, session: sessionView,
  trip: tripView, progress: progressView, settings: settingsView,
};
const NAV = ['', 'trip', 'progress', 'settings'];

function route() {
  stop();
  let r = location.hash.replace(/^#\/?/, '').split('?')[0];
  if (!ROUTES[r]) r = '';
  if (!ctx.P && r !== 'setup') r = 'setup';
  let view;
  try { view = ROUTES[r](); }
  catch (e) { console.error(e); view = h('div', { class: 'card' }, h('h2', {}, 'Something went wrong'), h('p', { class: 'muted small' }, String(e.message || e))); }
  app.replaceChildren(view);
  nav.hidden = !ctx.P || !NAV.includes(r);
  document.body.classList.toggle('in-session', r === 'session' || r === 'placement');
  nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.r === r));
  window.scrollTo(0, 0);
}

nav.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) location.hash = '#/' + b.dataset.r;
});
window.addEventListener('hashchange', route);

async function boot() {
  applyTheme();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  store.askPersist();
  initVoices();
  try { ctx.langs = await loadLanguages(); }
  catch { app.replaceChildren(h('p', { class: 'pad muted' }, 'Could not load content. Open this app from its web address (not as a file).')); return; }
  const cur = store.getCurrent();
  if (cur && ctx.langs.some(l => l.code === cur)) {
    try { await activate(cur); } catch (e) { console.error(e); }
  }
  route();
}
boot();
