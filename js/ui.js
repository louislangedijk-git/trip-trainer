// Shared UI pieces: audio buttons, answer box, grade bar, item display, multiple choice.
import { h, fill, speakable, shuffle } from './util.js';
import { speak, stop, asrSupported, listen, bestVoice, rankedVoices } from './speech.js';
import { settings, saveSettings } from './store.js';
import { ctx } from './state.js';

export const variant = () => ctx.P?.setup?.variant || ctx.L?.meta.defaultVariant || 'en-GB';
export const langName = () => ctx.L?.meta.english || 'the language';
const voice = () => bestVoice(variant(), settings.voice[ctx.P?.lang]);

export function say(text, opt = {}) {
  return speak(text, { lang: variant(), voice: voice(), ...opt, rate: settings.rate * (opt.rate || 1) });
}

// Play dialogue lines in order with two voices (or two pitches if only one voice exists).
export async function sayLines(lines) {
  const vs = rankedVoices(variant());
  const v1 = voice(), v2 = vs.find(v => v !== v1) || v1;
  for (const ln of lines) {
    const b = ln.s === 'B';
    const ok = await say(ln.t, { voice: b ? v2 : v1, pitch: b && v2 === v1 ? 0.8 : 1 });
    if (!ok) return;
    await new Promise(r => setTimeout(r, 350));
  }
}

export { stop };

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

export function playBtn(text, { label = '▶', cls = '', rate } = {}) {
  return h('button', { class: 'play ' + cls, 'aria-label': 'Play audio', onclick: e => { e.stopPropagation(); say(text, { rate }); } }, label);
}

export function speedToggle() {
  const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': 'Audio speed' });
  for (const r of [0.7, 1, 1.2]) {
    const b = h('button', {
      class: settings.rate === r ? 'on' : '',
      onclick: () => { settings.rate = r; saveSettings(); wrap.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); },
    }, r + '×');
    wrap.append(b);
  }
  return wrap;
}

export const asrOn = () => settings.asr && asrSupported();

// Typed or spoken answer. onSubmit receives an array of candidate strings.
export function answerBox({ onSubmit, placeholder, clear = false, autofocus = false }) {
  let alts = null;
  const input = h('input', {
    type: 'text', class: 'answer', placeholder: placeholder || `Type in ${langName()}…`, autocomplete: 'off',
    autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', lang: variant(), enterkeyhint: 'done',
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } },
    oninput: () => { alts = null; },
  });
  function submit() {
    const v = input.value.trim();
    if (!v) return;
    const out = alts && alts[0] === v ? alts : [v];
    alts = null;
    if (clear) input.value = '';
    onSubmit(out);
  }
  const mic = asrOn() ? h('button', {
    class: 'mic', 'aria-label': 'Speak your answer',
    onclick: async () => {
      mic.classList.add('rec');
      try { alts = await listen(variant()); input.value = alts[0] || ''; }
      catch (e) { toast(e.message); }
      mic.classList.remove('rec');
      if (input.value) submit();
    },
  }, '🎤') : null;
  if (autofocus) setTimeout(() => input.focus(), 50);
  return h('div', { class: 'answer-row' }, input, mic, h('button', { class: 'btn primary', onclick: submit }, 'Check'));
}

export function gradeBar(onGrade, suggested) {
  return h('div', { class: 'grades' },
    [['Again', 1], ['Hard', 2], ['Good', 3], ['Easy', 4]].map(([l, g]) =>
      h('button', { class: `grade g${g}${suggested === g ? ' sug' : ''}`, onclick: () => onGrade(g) }, l)));
}

const KIND = { chunk: 'Phrase', word: 'Word', listen: 'You’ll hear', sound: 'Sound', note: 'Note' };

// Full display of one item (intro cards, review answers, Trip Mode detail).
export function itemBody(item, { compact = false } = {}) {
  const audio = speakable(item);
  const frag = h('div', { class: 'item' });
  frag.append(
    h('div', {},
      h('span', { class: 'badge' }, KIND[item.kind] || item.kind),
      item.register && item.register !== 'neutral' ? h('span', { class: 'badge ' + item.register }, item.register) : null,
      item.cognate ? h('span', { class: 'badge' }, 'cognate') : null),
    h('div', { class: 'row', style: 'margin-top:8px' },
      h('div', { class: 'grow' }, h('div', { class: 'target' }, item.target)),
      item.kind !== 'note' ? playBtn(audio) : null),
    h('div', { class: 'en' }, item.en),
    item.phon ? h('div', { class: 'phon' }, '🗣 ' + item.phon) : null,
  );
  if (item.formal) frag.append(altLine('Formal', item.formal));
  if (item.informal) frag.append(altLine('Informal', item.informal));
  if (item.slots?.length) {
    frag.append(h('div', { class: 'chips' }, item.slots.map(s => {
      const t = fill(item.target, s);
      return h('button', { class: 'chip', onclick: () => say(t) }, '▶ ' + t);
    })));
  }
  if (item.variants?.length) {
    frag.append(h('p', { class: 'small muted' }, 'You may also hear:'),
      h('div', { class: 'chips' }, item.variants.map(v => {
        const t = fill(v, item.slots?.[0]);
        return h('button', { class: 'chip', onclick: () => say(t) }, '▶ ' + v);
      })));
  }
  if (item.examples?.length) {
    frag.append(h('div', { class: 'chips' }, item.examples.map(w => h('button', { class: 'chip', onclick: () => say(w) }, '▶ ' + w))));
  }
  if (item.ex && !compact) {
    frag.append(h('div', { class: 'ex', onclick: () => say(item.ex.t) },
      h('div', { class: 't' }, '▶ ' + item.ex.t), h('div', { class: 'en small' }, item.ex.en)));
  }
  if (item.cognate) {
    const c = Object.entries(item.cognate).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' · ');
    frag.append(h('div', { class: 'small muted', style: 'margin-top:6px' }, '≈ ' + c));
  }
  if (item.note) frag.append(h('div', { class: 'note' }, item.note));
  return frag;
}

function altLine(label, text) {
  return h('div', { class: 'row small', style: 'margin-top:6px' },
    h('span', { class: 'muted' }, label + ':'), h('span', { class: 'grow' }, text), playBtn(text.replace(/\s*\/\s*/g, '. ')));
}

// Multiple choice. onAnswer(correct) after a tap; caller shows its own Next.
export function mcq(options, correctIdx, onAnswer) {
  const order = shuffle(options.map((o, i) => i));
  const wrap = h('div', {});
  let done = false;
  const btns = order.map(i => h('button', {
    class: 'choice', onclick: () => {
      if (done) return; done = true;
      btns.forEach((b, k) => { if (order[k] === correctIdx) b.classList.add('right'); });
      if (i !== correctIdx) btns[order.indexOf(i)].classList.add('wrong');
      onAnswer(i === correctIdx);
    },
  }, options[i]));
  wrap.append(...btns);
  return wrap;
}

export function bar(frac) { return h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%` })); }
