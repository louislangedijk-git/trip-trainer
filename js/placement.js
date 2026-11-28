// Adaptive placement (~10 min). Per band (= template week): 3 right → band skipped, 2 wrong → band failed.
// Stops after 2 failed bands in a row. Listening and speaking are scored separately.
import { h, sim, keysMatch } from './util.js';
import { ctx, go, save } from './state.js';
import { say, playBtn, answerBox, mcq, bar, langName } from './ui.js';
import { syncKnown } from './plan.js';

export const level = r => (r == null ? '—' : r >= 0.8 ? 'strong' : r >= 0.5 ? 'fair' : 'building');

export function placementView() {
  const { L, P } = ctx;
  const bands = L.placement?.bands || [];
  const root = h('div', {});
  const st = { phase: 'intro', bi: 0, qi: 0, right: 0, wrong: 0, passed: [], failRun: 0, lis: [0, 0], spk: [0, 0] };

  const draw = (...kids) => { root.replaceChildren(...kids); window.scrollTo(0, 0); };

  function intro() {
    draw(
      h('h1', {}, 'Placement test'),
      h('p', {}, `About 10 minutes. It finds what you already know in ${langName()} so you can skip it.`),
      h('p', { class: 'muted small' }, 'You’ll hear phrases and pick the meaning, then say or type short phrases. Guessing is fine; “I don’t know” is better than a wild guess.'),
      h('div', { class: 'dock' },
        h('button', { class: 'btn primary', onclick: question }, 'Start'),
        h('button', { class: 'btn ghost', onclick: () => finish(true) }, 'Skip — start from week 1')));
  }

  function record(ok, kind) {
    const s = kind === 'listen' ? st.lis : st.spk;
    s[1]++; if (ok) s[0]++;
    ok ? st.right++ : st.wrong++;
    const band = bands[st.bi];
    st.qi++;
    const exhausted = st.qi >= band.qs.length;
    if (st.right >= 3 || (exhausted && st.right > st.wrong)) { st.passed.push(band.w); st.failRun = 0; nextBand(); }
    else if (st.wrong >= 2 || exhausted) { st.failRun++; nextBand(); }
    else question();
  }

  function nextBand() {
    st.bi++; st.qi = 0; st.right = 0; st.wrong = 0;
    if (st.bi >= bands.length || st.failRun >= 2) finish(false); else question();
  }

  function head() {
    const band = bands[st.bi];
    return [h('p', { class: 'kicker' }, `Level ${st.bi + 1} of ${bands.length}`), bar(st.bi / bands.length),
      h('p', { class: 'muted small' }, band.title)];
  }

  function question() {
    const q = bands[st.bi].qs[st.qi];
    if (q.type === 'listen') {
      const next = h('div', { class: 'dock' });
      draw(...head(), h('div', { class: 'card' },
        h('p', {}, 'What did you hear?'),
        h('div', { class: 'big-play' }, playBtn(q.t, { label: '▶ Play again', cls: 'lg' })),
        mcq(q.opts, q.a, ok => next.append(h('button', { class: 'btn primary', onclick: () => record(ok, 'listen') }, 'Next')))), next);
      say(q.t);
    } else {
      const card = h('div', { class: 'card' },
        h('p', {}, `Say or type in ${langName()}:`), h('div', { class: 'prompt' }, q.en),
        answerBox({ onSubmit: check, autofocus: false }),
        h('button', { class: 'btn ghost', onclick: () => reveal(null) }, 'I don’t know'));
      draw(...head(), card);
      function check(alts) {
        const best = Math.max(...alts.flatMap(a => q.nl.map(b => sim(a, b))));
        if (best >= 0.8 || alts.some(a => keysMatch(a, q.keys))) {
          card.replaceChildren(h('p', { class: 'verdict ok' }, 'Right'), model());
          card.append(h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => record(true, 'say') }, 'Next')));
        } else reveal(alts[0]);
      }
      function model() { say(q.nl[0]); return h('div', { class: 'row' }, h('div', { class: 'grow target md' }, q.nl[0]), playBtn(q.nl[0])); }
      function reveal(typed) {
        card.replaceChildren(typed ? h('div', { class: 'yours no' }, 'You: ' + typed) : null, model());
        if (typed) {
          card.append(h('p', { class: 'muted small' }, 'Was yours close enough to be understood?'),
            h('div', { class: 'dock' },
              h('button', { class: 'btn primary', onclick: () => record(true, 'say') }, 'Yes, count it'),
              h('button', { class: 'btn ghost', onclick: () => record(false, 'say') }, 'No')));
        } else card.append(h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => record(false, 'say') }, 'Next')));
      }
    }
  }

  function finish(skipped) {
    const r = ([a, n]) => (n ? a / n : null);
    P.placement = { done: true, skipped, knownWeeks: skipped ? [] : st.passed, listen: skipped ? null : r(st.lis), speak: skipped ? null : r(st.spk), at: Date.now() };
    syncKnown(L, P);
    P.current = null;
    save();
    if (skipped) { go(''); return; }
    draw(
      h('h1', {}, 'Your starting point'),
      h('div', { class: 'card' },
        h('p', {}, h('b', {}, 'Listening: '), level(P.placement.listen)),
        h('p', {}, h('b', {}, 'Speaking: '), level(P.placement.speak)),
        h('p', {}, st.passed.length ? `Skipping week${st.passed.length > 1 ? 's' : ''} ${st.passed.join(', ')} — marked as known, with light reviews later.` : 'Starting from week 1.')),
      h('p', { class: 'muted small' }, 'This tunes your sessions: weaker listening shows role-play text straight away; weaker speaking brings hints sooner. Re-run the test any time in Settings.'),
      h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => go('') }, 'See my plan')));
  }

  if (!bands.length) { finish(true); return root; }
  intro();
  return root;
}
