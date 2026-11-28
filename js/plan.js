// Plan maths: plan length, which items come next, what each session contains, roadmap rows.
import { DAY, dayNum, shuffle, pick, uniq } from './util.js';
import * as F from './fsrs.js';

export function planWeeks(P) {
  const s = P.setup;
  if (s.plan === 'sprint') return 3;
  if (s.plan === 'custom' && s.tripDate) {
    const days = (new Date(s.tripDate) - new Date(s.startDate)) / DAY;
    return Math.max(1, Math.min(12, Math.floor(days / 7)));
  }
  return 12;
}
export const totalSessions = P => planWeeks(P) * P.setup.perWeek;
// Every 7th session, plus the final session, is a trip test.
export const isTest = (P, n) => n % 7 === 0 || n === totalSessions(P);
export const planWeekNow = P => Math.min(planWeeks(P), Math.floor(P.sessions.length / P.setup.perWeek) + 1);

const knownWeeks = P => P.placement?.knownWeeks || [];

export function inScope(L, P, it) {
  if (P.setup.plan === 'sprint') return L.meta.sprintWeeks.includes(it.week) && it.sprint === true;
  return true;
}

function sessionsLeft(P) {
  let n = 0;
  for (let i = P.sessions.length + 1; i <= totalSessions(P); i++) if (!isTest(P, i)) n++;
  return Math.max(1, n);
}

// Compressed plan (short custom date): keep phrases + survival listening + the most frequent words.
function compressed(L, P) {
  const target = P.setup.plan === 'sprint' ? L.meta.targets.sprint : L.meta.targets.total;
  const introduced = Object.values(P.cards).filter(c => !c.known).length;
  return sessionsLeft(P) * 12 < target - introduced;
}

export function queue(L, P) {
  const squeeze = P.setup.plan === 'custom' && compressed(L, P);
  return L.items
    .filter(it => inScope(L, P, it) && !P.cards[it.id] && !P.notesSeen.includes(it.id) && !knownWeeks(P).includes(it.week))
    .filter(it => !squeeze || it.kind !== 'word' || it.tags?.includes('numbers') || (it.freq && it.freq <= 1500))
    .sort((a, b) => a.week - b.week || a.order - b.order);
}

export function newCount(L, P) {
  const target = P.setup.plan === 'sprint' ? L.meta.targets.sprint : L.meta.targets.total;
  const introduced = Object.values(P.cards).filter(c => !c.known).length;
  return Math.max(8, Math.min(12, Math.ceil(Math.max(0, target - introduced) / sessionsLeft(P))));
}

const rank = it => (it.srs === false ? 0 : it.kind === 'word' ? 2 : 1);

// Next new items: count SRS items (notes ride along free), phrases first, words second.
export function pickNew(L, P) {
  const q = queue(L, P), want = newCount(L, P), out = [];
  let n = 0, notes = 0;
  for (const it of q) {
    if (it.srs === false) { if (notes < 3) { out.push(it); notes++; } continue; }
    if (n >= want) break;
    out.push(it); n++;
  }
  return out.map((it, i) => [it, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
}

export function currentWeek(L, P) {
  const weeks = Object.keys(P.cards).map(id => L.byId[id]).filter(it => it && !P.cards[it.id].known).map(it => it.week);
  return weeks.length ? Math.max(...weeks) : (queue(L, P)[0]?.week || 1);
}

export function dueReviews(P, today = dayNum()) {
  return Object.entries(P.cards).filter(([, c]) => F.isDue(c, today))
    .sort((a, b) => a[1].due - b[1].due || F.retrievability(a[1]) - F.retrievability(b[1]))
    .map(([id]) => id);
}

function pickUnseen(list, seen, wk, seenOnly) {
  const ok = list.filter(x => x.week <= wk);
  if (seenOnly) { const s = ok.filter(x => seen.includes(x.id)); return (s.length ? pick(s) : ok.length ? pick(ok) : null)?.id || null; }
  return (ok.find(x => !seen.includes(x.id)) || (ok.length ? pick(ok) : null))?.id || null;
}
export const pickDialogue = (L, P, wk, test) => pickUnseen(L.dialogues, P.seenD, wk, test);
export const pickRoleplay = (L, P, wk, test) => pickUnseen(L.roleplays, P.seenR, wk, test);

// Translations whose items you know (or are learning this session); weakest first.
export function pickTranslations(L, P, wk, n, learningNow = [], strict = false) {
  const have = id => P.cards[id] || learningNow.includes(id);
  const pool = L.translations.filter(t => t.week <= wk);
  const frac = t => (t.items?.length ? t.items.filter(have).length / t.items.length : 1);
  const lapses = t => (t.items || []).reduce((s, id) => s + (P.cards[id]?.lapses || 0), 0);
  const recent = t => (t.items || []).some(id => learningNow.includes(id)) ? 1 : 0;
  const sorted = shuffle(pool).sort((a, b) => recent(b) - recent(a) || lapses(b) - lapses(a));
  // Fully known first, then half known; top up to at least 5 with previews of this week's phrases.
  const full = sorted.filter(t => frac(t) === 1), half = sorted.filter(t => frac(t) >= 0.5 && frac(t) < 1);
  let chosen = [...full, ...half].slice(0, n);
  if (strict) chosen = full.slice(0, n);
  else if (chosen.length < 5) chosen = [...chosen, ...sorted.filter(t => !chosen.includes(t)).sort((a, b) => frac(b) - frac(a))].slice(0, 5);
  return chosen.map(t => t.id);
}

export function pickTestItems(L, P, n) {
  const ids = Object.keys(P.cards).filter(id => L.byId[id] && L.byId[id].srs !== false);
  const weak = ids.filter(id => P.cards[id].lapses > 0 || F.retrievability(P.cards[id]) < 0.8);
  return uniq([...shuffle(weak).slice(0, Math.ceil(n / 2)), ...shuffle(ids)]).slice(0, n);
}

// Placement-passed weeks: create "known" cards for their items (also for batches generated later).
export function syncKnown(L, P) {
  for (const it of L.items) {
    if (!knownWeeks(P).includes(it.week) || !inScope(L, P, it)) continue;
    if (it.srs === false) { if (!P.notesSeen.includes(it.id)) P.notesSeen.push(it.id); }
    else if (!P.cards[it.id]) P.cards[it.id] = F.knownCard();
  }
}

export function roadmap(L, P) {
  const pw = planWeeks(P);
  const rows = Array.from({ length: pw }, (_, i) => ({ pw: i + 1, tws: [] }));
  const tws = P.setup.plan === 'sprint' ? L.meta.sprintWeeks : L.meta.weeks.map(w => w.w);
  tws.forEach((w, i) => {
    const p = P.setup.plan === 'sprint' ? Math.floor(i * pw / tws.length) + 1 : Math.ceil(w * pw / 12);
    rows[Math.min(pw, p) - 1].tws.push(w);
  });
  return rows.map(r => {
    const items = L.items.filter(it => r.tws.includes(it.week) && it.srs !== false && inScope(L, P, it));
    return {
      ...r,
      titles: r.tws.map(w => L.meta.weeks.find(x => x.w === w)?.title || `Week ${w}`),
      total: items.length,
      done: items.filter(it => P.cards[it.id]).length,
      generated: r.tws.every(w => L.weeksLoaded[w]),
      known: r.tws.length > 0 && r.tws.every(w => knownWeeks(P).includes(w)),
    };
  });
}

export function streak(P) {
  const days = uniq(P.sessions.map(s => s.date)).sort((a, b) => b - a);
  if (!days.length) return 0;
  const gap = P.setup.perWeek >= 7 ? 1 : 2;
  if (dayNum() - days[0] > gap) return 0;
  let n = 1;
  for (let i = 1; i < days.length && days[i - 1] - days[i] <= gap; i++) n++;
  return n;
}

export function thisWeekCount(P) {
  const today = dayNum(), dow = (new Date().getDay() + 6) % 7; // Monday = 0
  return P.sessions.filter(s => s.date > today - dow - 1).length;
}
