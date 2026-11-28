// Daily session engine. State lives in P.current and is saved after every answer, so it resumes.
// Normal: reviews (≤5 min) → new items → quick check → dialogue (listen → read → questions)
//         → translations → role-play.   Trip test: listening → translations → dialogue → role-play.
import { h, pick, shuffle, fill, speakable, sim, keysMatch, splitSlash, dayNum, uniq } from './util.js';
import { ctx, go, save } from './state.js';
import * as F from './fsrs.js';
import * as plan from './plan.js';
import { say, sayLines, stop, playBtn, speedToggle, answerBox, gradeBar, itemBody, mcq, langName } from './ui.js';
import { roleplayView } from './roleplay.js';

const REVIEW_CAP = 5 * 60 * 1000;
const ORDER = { normal: ['review', 'new', 'quiz', 'dialogue', 'translate', 'roleplay', 'done'], test: ['tlisten', 'translate', 'dialogue', 'roleplay', 'done'] };
const LABEL = { review: 'Reviews', new: 'New', quiz: 'Check', dialogue: 'Listening', translate: 'Translate', roleplay: 'Role-play', tlisten: 'Listening test', done: 'Done' };

function has(S, step) {
  switch (step) {
    case 'review': return S.rq.length > 0;
    case 'new': return S.newIds.length > 0;
    case 'quiz': return S.quiz.length > 0;
    case 'dialogue': return !!S.dlg;
    case 'translate': return S.tr.length > 0;
    case 'roleplay': return !!S.rp;
    case 'tlisten': return S.tl.length > 0;
    default: return true;
  }
}
function nextStep(S) {
  const o = ORDER[S.type];
  for (let i = o.indexOf(S.step) + 1; i < o.length; i++) if (has(S, o[i])) return o[i];
  return 'done';
}

function createSession(L, P) {
  const n = P.sessions.length + 1;
  const type = plan.isTest(P, n) ? 'test' : 'normal';
  const S = { n, type, date: dayNum(), step: null, started: Date.now(), reviews: 0, learned: 0, wrong: [],
    rq: [], ri: 0, rMs: 0, again: [], requeued: [], newIds: [], ni: 0, quiz: [], qi: 0, qre: [],
    dlg: null, dPhase: 'listen', dq: 0, dScore: 0, dTotal: 0, tr: [], ti: 0, tRes: [], rp: null, rpFails: null, tl: [], tli: 0, tlScore: 0 };
  if (type === 'normal') {
    S.rq = plan.dueReviews(P);
    const nw = plan.pickNew(L, P);
    S.newIds = nw.map(i => i.id);
    S.quiz = nw.filter(i => i.srs !== false).map(i => i.id);
    const wk = Math.max(plan.currentWeek(L, P), ...nw.map(i => i.week));
    S.dlg = plan.pickDialogue(L, P, wk, false);
    S.tr = plan.pickTranslations(L, P, wk, 6, S.quiz);
    S.rp = plan.pickRoleplay(L, P, wk, false);
  } else {
    const wk = plan.currentWeek(L, P);
    S.tl = plan.pickTestItems(L, P, 10);
    S.tr = plan.pickTranslations(L, P, wk, 8, [], true);
    S.dlg = plan.pickDialogue(L, P, wk, true);
    S.rp = plan.pickRoleplay(L, P, wk, true);
  }
  S.step = nextStep(S);
  return S;
}

// Move past finished steps.
function settle(S) {
  for (let guard = 0; guard < 12; guard++) {
    const st = S.step;
    if (st === 'review') {
      if (S.ri >= S.rq.length && S.again.length && S.rMs < REVIEW_CAP) { S.rq.push(...S.again); S.again = []; }
      if (S.ri < S.rq.length && S.rMs < REVIEW_CAP) return;
    } else if (st === 'new') { if (S.ni < S.newIds.length) return; }
    else if (st === 'quiz') { if (S.qi < S.quiz.length) return; }
    else if (st === 'translate') { if (S.ti < S.tr.length) return; }
    else if (st === 'tlisten') { if (S.tli < S.tl.length) return; }
    else return;
    S.step = nextStep(S);
  }
}

export function sessionView() {
  const { L, P } = ctx;
  let S = P.current;
  if (S && S.date < dayNum() - 1) S = null; // stale (older than yesterday): start fresh
  if (!S) { S = createSession(L, P); P.current = S; save(); }
  const root = h('div', { class: 'session' });
  const listenLow = P.placement?.listen != null && P.placement.listen < 0.5;
  const speakLow = P.placement?.speak != null && P.placement.speak < 0.5;

  function draw() {
    stop();
    settle(S);
    if (S.step === 'done' && !S.recorded) record();
    save();
    root.replaceChildren(header(), body());
    window.scrollTo(0, 0);
  }
  const next = () => draw();
  const skip = () => { setTimeout(next); return h('div'); };

  function header() {
    const o = ORDER[S.type].filter(s => s !== 'done' && has(S, s));
    const cur = o.indexOf(S.step);
    return h('div', {},
      h('div', { class: 'shead' },
        h('button', { class: 'x', 'aria-label': 'Close (progress is saved)', onclick: () => go('') }, '✕'),
        h('div', { class: 'steps' }, o.map((s, i) => h('i', { class: S.step === 'done' || i < cur ? 'done' : i === cur ? 'cur' : '' }))),
        speedToggle()),
      h('p', { class: 'kicker' }, (S.type === 'test' ? 'Trip test · ' : `Session ${S.n} · `) + LABEL[S.step]));
  }

  function body() {
    switch (S.step) {
      case 'review': return reviewStep();
      case 'new': return newStep();
      case 'quiz': return quizStep();
      case 'dialogue': return dialogueStep();
      case 'translate': return translateStep();
      case 'roleplay': return roleplayStep();
      case 'tlisten': return tlistenStep();
      default: return doneStep();
    }
  }

  // ---------- recall card (reviews + new-item check) ----------
  function recallCard(item, onGrade, kicker) {
    const el = h('div', { class: 'card' });
    const slot = item.slots?.length ? pick(item.slots) : null;
    if (item.kind === 'listen') {
      const audio = fill(pick([item.target, ...(item.variants || [])]), slot);
      el.append(h('p', {}, kicker || 'What did they say? What does it mean?'),
        h('div', { class: 'big-play' }, playBtn(audio, { label: '▶ Play again', cls: 'lg' })),
        h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => reveal(null, audio) }, 'Show')));
      say(audio);
    } else {
      const useEx = !!(item.slots?.length && item.ex);
      const answers = useEx ? [item.ex.t] : [item.target, item.formal, item.informal].filter(Boolean).flatMap(splitSlash);
      const audio = useEx ? item.ex.t : speakable(item);
      el.append(h('p', {}, kicker || `Say it in ${langName()}:`),
        h('div', { class: 'prompt' }, useEx ? item.ex.en : item.en),
        useEx ? h('p', { class: 'small muted' }, 'Pattern: ' + item.en) : null,
        answerBox({ onSubmit: alts => {
          const best = Math.max(...alts.flatMap(a => answers.map(b => sim(a, b))));
          reveal(best >= 0.85 ? 3 : best >= 0.6 ? 2 : 1, audio, alts[0]);
        } }),
        h('button', { class: 'btn ghost', onclick: () => reveal(null, audio) }, 'Show answer'));
    }
    function reveal(sug, audio, typed) {
      el.replaceChildren(
        typed ? h('div', { class: 'yours ' + (sug === 3 ? 'ok' : sug === 2 ? 'meh' : 'no') }, 'You: ' + typed) : null,
        itemBody(item, { compact: true }),
        h('div', { class: 'dock' }, h('p', { class: 'small muted center', style: 'margin:0 0 8px' }, 'How well did you know it?'), gradeBar(onGrade, sug)));
      say(audio);
    }
    return el;
  }

  // ---------- a. reviews ----------
  function reviewStep() {
    const id = S.rq[S.ri], item = L.byId[id];
    if (!item || !P.cards[id]) { S.ri++; return skip(); }
    const t0 = Date.now();
    const left = S.rq.length - S.ri;
    return recallCard(item, g => {
      P.cards[id] = F.rate(P.cards[id], g);
      if (g === 1 && !S.requeued.includes(id)) { S.again.push(id); S.requeued.push(id); }
      S.rMs += Math.min(Date.now() - t0, 60000);
      S.ri++; S.reviews++;
      next();
    }, `${left} left · ${Math.max(0, Math.ceil((REVIEW_CAP - S.rMs) / 60000))} min max`);
  }

  // ---------- b. new items ----------
  function newStep() {
    const item = L.byId[S.newIds[S.ni]];
    const el = h('div', {},
      h('p', { class: 'muted small' }, `${S.ni + 1} of ${S.newIds.length}`),
      h('div', { class: 'card' }, itemBody(item)),
      h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => {
        if (item.srs === false && !P.notesSeen.includes(item.id)) P.notesSeen.push(item.id);
        S.ni++; next();
      } }, item.srs === false ? 'Got it' : 'Next')));
    if (item.kind !== 'note') say(speakable(item));
    return el;
  }

  function quizStep() {
    const id = S.quiz[S.qi], item = L.byId[id];
    return recallCard(item, g => {
      P.cards[id] = F.rate(P.cards[id] || null, g);
      if (g === 1 && !S.qre.includes(id)) { S.quiz.push(id); S.qre.push(id); }
      else S.learned++;
      S.qi++; next();
    }, `Quick check ${Math.min(S.qi + 1, S.quiz.length)} of ${S.quiz.length} · say it in ${langName()}:`);
  }

  // ---------- c. input: dialogue ----------
  function dialogueStep() {
    const d = L.dialogues.find(x => x.id === S.dlg);
    if (!d) { S.step = nextStep(S); return skip(); }
    const speakers = d.speakers || { A: 'Local', B: 'You' };
    const lineEl = ln => {
      const en = h('div', { class: 'en', hidden: true }, ln.en);
      return h('div', { class: 'line', onclick: () => { say(ln.t); en.hidden = !en.hidden; } },
        h('div', { class: 'who' }, speakers[ln.s] || ln.s),
        h('div', { class: 'grow' }, h('div', {}, ln.t), en));
    };
    if (S.dPhase === 'listen') {
      const playAll = () => sayLines(d.lines);
      setTimeout(() => { if (S.step === 'dialogue' && S.dPhase === 'listen') playAll(); }, 300);
      return h('div', {},
        h('h2', {}, d.title),
        h('p', { class: 'muted' }, 'Listen first. The text is hidden.'),
        h('div', { class: 'big-play' }, h('button', { class: 'play lg', onclick: playAll }, '▶ Play dialogue')),
        h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => { S.dPhase = 'read'; next(); } }, 'Show text')));
    }
    if (S.dPhase === 'read') {
      return h('div', {},
        h('h2', {}, d.title),
        h('p', { class: 'muted small' }, 'Tap a line to hear it and see the English.'),
        h('div', { class: 'card' }, d.lines.map(lineEl)),
        h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => { S.dPhase = d.q?.length ? 'q' : 'end'; finishIfEnd(d); next(); } }, d.q?.length ? 'Questions' : 'Next')));
    }
    if (S.dPhase === 'q' && S.dq < d.q.length) {
      const q = d.q[S.dq];
      const dock = h('div', { class: 'dock' });
      return h('div', {},
        h('p', { class: 'muted small' }, `Question ${S.dq + 1} of ${d.q.length}`),
        h('div', { class: 'prompt' }, q.q),
        mcq(q.opts, q.a, ok => {
          S.dTotal++; if (ok) S.dScore++;
          dock.append(h('button', { class: 'btn primary', onclick: () => { S.dq++; if (S.dq >= d.q.length) { S.dPhase = 'end'; finishIfEnd(d); } next(); } }, 'Next'));
        }),
        h('button', { class: 'btn ghost', onclick: () => sayLines(d.lines) }, '▶ Hear it again'),
        dock);
    }
    S.dPhase = 'end'; finishIfEnd(d);
    return skip();
  }
  function finishIfEnd(d) {
    if (S.dPhase !== 'end') return;
    if (!P.seenD.includes(d.id)) P.seenD.push(d.id);
    S.step = nextStep(S);
  }

  // ---------- d. output: translations ----------
  function translateStep() {
    const t = L.translations.find(x => x.id === S.tr[S.ti]);
    if (!t) { S.ti++; return skip(); }
    const card = h('div', { class: 'card' });
    card.append(
      h('p', { class: 'muted small' }, `${S.ti + 1} of ${S.tr.length} · say or type in ${langName()}`),
      h('div', { class: 'prompt' }, t.en),
      t.hint ? h('p', { class: 'small muted' }, 'Hint: ' + t.hint) : null,
      answerBox({ onSubmit: alts => {
        const best = Math.max(...alts.flatMap(a => t.nl.map(b => sim(a, b))));
        const res = best >= 0.85 ? 'right' : alts.some(a => keysMatch(a, t.keys)) ? 'ok' : 'wrong';
        show(res, alts[0]);
      } }),
      h('button', { class: 'btn ghost', onclick: () => show('wrong', null) }, 'Show answer'));
    function show(res, typed) {
      const label = { right: ['Right!', 'ok'], ok: ['Accepted — compare:', 'meh'], wrong: [typed ? 'Not quite' : 'Answer', 'no'] }[res];
      say(t.nl[0]);
      card.replaceChildren(
        typed ? h('div', { class: 'yours ' + label[1] }, 'You: ' + typed) : null,
        h('p', { class: 'verdict ' + label[1] }, label[0]),
        h('div', { class: 'row' }, h('div', { class: 'grow target md' }, t.nl[0]), playBtn(t.nl[0])),
        h('div', { class: 'en' }, t.en),
        t.nl.length > 1 ? h('p', { class: 'small muted' }, 'Also fine: ' + t.nl.slice(1).join(' · ')) : null,
        t.note ? h('div', { class: 'note' }, t.note) : null,
        h('div', { class: 'dock' },
          res === 'wrong' && typed ? h('button', { class: 'btn ghost', onclick: () => done('ok') }, 'I was right') : null,
          h('button', { class: 'btn primary', onclick: () => done(res) }, 'Next')));
    }
    function done(res) {
      S.tRes.push(res);
      if (res === 'wrong') for (const id of t.items || []) {
        if (P.cards[id]) { P.cards[id] = S.type === 'test' ? F.failNow(P.cards[id]) : F.rate(P.cards[id], 1); S.wrong.push(id); }
      }
      S.ti++; next();
    }
    return card;
  }

  // ---------- d. output: role-play ----------
  function roleplayStep() {
    const rp = L.roleplays.find(x => x.id === S.rp);
    if (!rp) { S.step = nextStep(S); return skip(); }
    return roleplayView(rp, { listenLow, speakLow, onDone: fails => {
      S.rpFails = fails;
      if (!P.seenR.includes(rp.id)) P.seenR.push(rp.id);
      S.step = nextStep(S); next();
    } });
  }

  // ---------- trip test: listening ----------
  function tlistenStep() {
    const id = S.tl[S.tli], item = L.byId[id];
    if (!item) { S.tli++; return skip(); }
    const audio = item.kind === 'listen' ? fill(pick([item.target, ...(item.variants || [])]), item.slots?.[0]) : speakable(item);
    const others = shuffle(L.items.filter(x => x.id !== id && x.srs !== false && x.en !== item.en && (P.cards[x.id] || x.kind === item.kind)))
      .map(x => x.en);
    const opts = [item.en, ...uniq(others).slice(0, 3)];
    const dock = h('div', { class: 'dock' });
    say(audio);
    return h('div', {},
      h('p', { class: 'muted small' }, `${S.tli + 1} of ${S.tl.length} · What does it mean?`),
      h('div', { class: 'big-play' }, playBtn(audio, { label: '▶ Play again', cls: 'lg' })),
      mcq(opts, 0, ok => {
        if (ok) S.tlScore++;
        else { P.cards[id] = F.failNow(P.cards[id]); S.wrong.push(id); }
        dock.append(h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'grow target md' }, audio), playBtn(audio)),
          h('button', { class: 'btn primary', onclick: () => { S.tli++; next(); } }, 'Next'));
      }),
      dock);
  }

  // ---------- done ----------
  function score() {
    const parts = [];
    if (S.tl.length) parts.push(S.tlScore / S.tl.length);
    if (S.tRes.length) parts.push(S.tRes.filter(r => r !== 'wrong').length / S.tRes.length);
    if (S.dTotal) parts.push(S.dScore / S.dTotal);
    if (S.rpFails != null) parts.push(S.rpFails <= 1 ? 1 : S.rpFails <= 3 ? 0.7 : 0.4);
    return parts.length ? Math.round(100 * parts.reduce((a, b) => a + b, 0) / parts.length) : null;
  }
  function record() {
    S.recorded = true;
    S.score = score();
    P.sessions.push({ n: S.n, type: S.type, date: dayNum(), at: Date.now(), mins: Math.round((Date.now() - S.started) / 60000),
      reviews: S.reviews, learned: S.learned, score: S.score });
    P.current = null;
    S.streak = plan.streak(P);
  }
  function doneStep() {
    const weak = uniq(S.wrong).map(id => L.byId[id]).filter(Boolean);
    return h('div', {},
      h('h1', {}, S.type === 'test' ? 'Trip test done' : 'Session done'),
      S.type === 'test' && S.score != null ? h('div', { class: 'card center' }, h('div', { class: 'target' }, S.score + '%'), h('p', { class: 'muted' }, 'Trip test score')) : null,
      h('div', { class: 'stat' },
        h('div', {}, h('b', {}, S.reviews), 'reviews'),
        h('div', {}, h('b', {}, S.learned), 'new learned'),
        S.dTotal ? h('div', {}, h('b', {}, `${S.dScore}/${S.dTotal}`), 'listening') : null,
        S.tRes.length ? h('div', {}, h('b', {}, `${S.tRes.filter(r => r !== 'wrong').length}/${S.tRes.length}`), 'translations') : null,
        h('div', {}, h('b', {}, S.streak), 'day streak')),
      weak.length ? h('div', { class: 'card' }, h('p', { class: 'kicker' }, 'Back into review'),
        weak.map(it => h('div', { class: 'phr', onclick: () => say(speakable(it)) },
          h('div', {}, h('div', { class: 't' }, it.target), h('div', { class: 'e' }, it.en)), h('span', { class: 'ic' }, '▶')))) : null,
      h('div', { class: 'dock' }, h('button', { class: 'btn primary', onclick: () => go('') }, 'Done')));
  }

  draw();
  return root;
}
