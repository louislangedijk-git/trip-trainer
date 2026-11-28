// Setup: language → plan length → sessions per week → regional variant.
import { h, isoToday } from './util.js';
import { ctx, go } from './state.js';
import * as store from './store.js';
import { loadMeta } from './content.js';
import { activate } from './app.js';

export function setupView() {
  const root = h('div', {});
  const st = { step: 'lang', code: null, meta: null, plan: '12w', tripDate: '', perWeek: 6, variant: null };
  const existing = store.progressLangs();

  function draw() {
    root.replaceChildren(
      ctx.P ? h('button', { class: 'x', 'aria-label': 'Back', onclick: () => go('settings') }, '←') : null,
      h('h1', {}, ctx.P ? 'Languages' : 'Trip Trainer'),
      ...views[st.step]());
  }

  const views = {
    lang: () => [
      h('p', { class: 'muted' }, 'Choose a language.'),
      ...ctx.langs.map(l => h('button', {
        class: 'choice', onclick: async () => {
          if (existing.includes(l.code)) { await activate(l.code); go(''); return; }
          st.code = l.code; st.meta = await loadMeta(l.code); st.variant = st.meta.defaultVariant; st.step = 'plan'; draw();
        },
      }, h('b', {}, l.english), ' · ', l.name,
        h('span', { class: 'sub' }, existing.includes(l.code) ? 'Continue your progress' : 'Start'))),
      h('p', { class: 'small muted' }, 'More languages appear here once their content is generated.'),
    ],
    plan: () => {
      const min = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
      const opt = (id, title, sub) => h('button', { class: 'choice' + (st.plan === id ? ' on' : ''), onclick: () => { st.plan = id; draw(); } },
        h('b', {}, title), h('span', { class: 'sub' }, sub));
      return [
        h('p', { class: 'muted' }, 'Plan length'),
        opt('12w', '12-week plan', 'Full course, adapted to your placement test'),
        opt('sprint', '3-week sprint', 'Survival phrases + listening, present tense only'),
        opt('custom', 'Trip on a date', 'Scaled to the weeks you have'),
        st.plan === 'custom' ? h('label', { class: 'field' }, h('span', {}, 'Trip date'),
          h('input', { type: 'date', min, value: st.tripDate, oninput: e => { st.tripDate = e.target.value; } })) : null,
        h('div', { class: 'dock' }, h('button', {
          class: 'btn primary', onclick: () => {
            if (st.plan === 'custom' && !st.tripDate) { alert('Pick your trip date.'); return; }
            st.step = 'pace'; draw();
          },
        }, 'Next')),
      ];
    },
    pace: () => [
      h('p', { class: 'muted' }, 'Sessions per week (15–20 min each)'),
      ...[5, 6, 7].map(n => h('button', { class: 'choice' + (st.perWeek === n ? ' on' : ''), onclick: () => { st.perWeek = n; draw(); } }, h('b', {}, `${n} per week`))),
      h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => { st.step = 'variant'; draw(); } }, 'Next')),
    ],
    variant: () => [
      h('p', { class: 'muted' }, 'Regional variant'),
      ...st.meta.variants.map(v => h('button', { class: 'choice' + (st.variant === v.id ? ' on' : ''), onclick: () => { st.variant = v.id; draw(); } },
        h('b', {}, v.label), h('span', { class: 'sub' }, v.note || v.id))),
      h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: finish }, 'Next: placement test')),
    ],
  };

  async function finish() {
    const P = {
      v: 1, lang: st.code, created: Date.now(),
      setup: { plan: st.plan, tripDate: st.plan === 'custom' ? st.tripDate : null, perWeek: st.perWeek, variant: st.variant, startDate: isoToday() },
      placement: { done: false }, cards: {}, notesSeen: [], sessions: [], seenD: [], seenR: [], current: null,
    };
    store.saveProgress(st.code, P);
    await activate(st.code);
    go('placement');
  }

  draw();
  return root;
}
