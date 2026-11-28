// Progress: streak, mastered vs target, coverage estimate, weak areas.
import { h, norm, speakable } from './util.js';
import { ctx } from './state.js';
import * as F from './fsrs.js';
import * as plan from './plan.js';
import { bar, say } from './ui.js';
import { level } from './placement.js';

export function coverage(L, P) {
  if (!L.freq) return null;
  const words = new Set();
  for (const [id, c] of Object.entries(P.cards)) {
    const it = L.byId[id];
    if (!it || !c) continue;
    for (const t of [it.target, it.formal, it.informal, ...(it.slots || [])].filter(Boolean)) norm(t).split(' ').forEach(w => w && words.add(w));
  }
  let sum = 0;
  for (const w of words) sum += L.freq.words[w] || 0;
  return sum / L.freq.total;
}

export function progressView() {
  const { L, P } = ctx;
  const T = L.meta.targets;
  const kinds = [['chunk', 'Phrases'], ['listen', 'Survival listening'], ['word', 'Words']];
  const cards = Object.entries(P.cards).map(([id, c]) => [L.byId[id], c]).filter(([it]) => it);
  const cov = coverage(L, P);
  const total = plan.totalSessions(P);
  const tests = P.sessions.filter(s => s.type === 'test' && s.score != null);

  const root = h('div', {}, h('h1', {}, 'Progress'),
    h('div', { class: 'stat' },
      h('div', {}, h('b', {}, plan.streak(P)), 'day streak'),
      h('div', {}, h('b', {}, `${plan.thisWeekCount(P)}/${P.setup.perWeek}`), 'sessions this week'),
      h('div', {}, h('b', {}, `${P.sessions.length}/${total}`), 'sessions in plan'),
      h('div', {}, h('b', {}, cov == null ? '—' : Math.round(cov * 100) + '%'), 'coverage*')),
    h('p', { class: 'small muted' }, '*Approximate share of words in everyday spoken Dutch (subtitle corpus) that appear in what you’ve learned.'));

  const kc = h('div', { class: 'card' });
  for (const [k, label] of kinds) {
    const learned = cards.filter(([it]) => it.kind === k).length;
    const mastered = cards.filter(([it, c]) => it.kind === k && F.isMastered(c)).length;
    const target = T[k] || 1;
    kc.append(h('div', { class: 'row' }, h('b', { class: 'grow' }, label), h('span', { class: 'small muted' }, `${mastered} mastered · ${learned} learned · target ${target}`)),
      bar(learned / target), h('div', { style: 'height:6px' }));
  }
  root.append(h('h3', {}, 'Against target'), kc);

  // Weak areas: lapses and low recall, by scenario tag.
  const weakCards = cards.filter(([, c]) => !c.known && (c.lapses > 0 || F.retrievability(c) < 0.75));
  const byTag = {};
  for (const [it, c] of weakCards) for (const t of it.tags || []) byTag[t] = (byTag[t] || 0) + 1 + (c.lapses || 0);
  const topTags = Object.entries(byTag).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const worst = weakCards.sort((a, b) => (b[1].lapses - a[1].lapses) || (F.retrievability(a[1]) - F.retrievability(b[1]))).slice(0, 8);
  root.append(h('h3', {}, 'Weak areas'), h('div', { class: 'card' },
    topTags.length ? h('div', { class: 'chips' }, topTags.map(([t]) => h('span', { class: 'chip' }, L.meta.scenarios[t] || t))) : h('p', { class: 'muted' }, 'Nothing weak yet.'),
    worst.map(([it]) => h('div', { class: 'phr', onclick: () => say(speakable(it)) },
      h('div', {}, h('div', { class: 't' }, it.target), h('div', { class: 'e' }, it.en)), h('span', { class: 'ic' }, '▶')))));

  root.append(h('h3', {}, 'Placement & tests'), h('div', { class: 'card' },
    P.placement?.done && !P.placement.skipped
      ? h('p', {}, `Listening: ${level(P.placement.listen)} · Speaking: ${level(P.placement.speak)}`)
      : h('p', { class: 'muted' }, 'Placement skipped.'),
    tests.length ? h('p', {}, 'Trip tests: ' + tests.map(t => t.score + '%').join(' · ')) : h('p', { class: 'muted' }, 'First trip test at session 7.')));
  return root;
}
