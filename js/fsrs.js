// FSRS-5 scheduler (default weights), day-granular. Grades: 1 Again, 2 Hard, 3 Good, 4 Easy.
// Card: { s: stability (days), d: difficulty 1..10, due: dayNum, last: ms, reps, lapses, known? }
import { DAY, dayNum } from './util.js';

const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81, RETENTION = 0.9, MAX_IVL = 365;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const D0 = g => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);

export function retrievability(c, now = Date.now()) {
  if (!c || !c.last) return 0;
  const t = Math.max(0, (now - c.last) / DAY);
  return Math.pow(1 + FACTOR * t / c.s, DECAY);
}

function nextD(d, g) {
  const d1 = d + -W[6] * (g - 3) * (10 - d) / 9;
  return clamp(W[7] * D0(4) + (1 - W[7]) * d1, 1, 10);
}

const interval = s => clamp(Math.round(s / FACTOR * (Math.pow(RETENTION, 1 / DECAY) - 1)), 1, MAX_IVL);

export function rate(c, g, now = Date.now()) {
  let s, d;
  if (!c || !c.reps) {
    s = W[g - 1]; d = D0(g);
  } else {
    const elapsed = (now - c.last) / DAY;
    if (elapsed < 1) {
      s = c.s * Math.exp(W[17] * (g - 3 + W[18])); // same-day review
    } else {
      const R = retrievability(c, now);
      if (g === 1) {
        s = Math.min(c.s, W[11] * Math.pow(c.d, -W[12]) * (Math.pow(c.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R)));
      } else {
        s = c.s * (1 + Math.exp(W[8]) * (11 - c.d) * Math.pow(c.s, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1)
          * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
      }
    }
    d = nextD(c.d, g);
  }
  s = clamp(s, 0.1, 36500);
  const ivl = g === 1 ? 1 : interval(s);
  return {
    s, d, due: dayNum(now) + ivl, last: now,
    reps: (c?.reps || 0) + 1,
    lapses: (c?.lapses || 0) + (g === 1 && c?.reps ? 1 : 0),
  };
}

// Placement-skipped item: treat as well known, light review in 2–6 weeks.
export function knownCard(now = Date.now()) {
  return { s: 30, d: 3, due: dayNum(now) + 14 + Math.floor(Math.random() * 30), last: now, reps: 1, lapses: 0, known: true };
}

// Push a card back into review today (trip-test misses).
export function failNow(c, now = Date.now()) {
  const n = rate(c, 1, now);
  n.due = dayNum(now);
  return n;
}

export const isMastered = c => !!c && (c.known || c.s >= 21);
export const isDue = (c, today = dayNum()) => !!c && c.due <= today;
