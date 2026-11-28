import { saveProgress } from './store.js';

// Shared runtime state: languages index, loaded language content (L) and its progress (P).
export const ctx = { langs: [], L: null, P: null };

export function go(route) {
  const target = '#/' + route;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}

export function save() { if (ctx.P) saveProgress(ctx.P.lang, ctx.P); }
