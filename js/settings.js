// Settings: voice, speed, speech check, theme, plan, export/import, languages, credits.
import { h, isoToday } from './util.js';
import { ctx, go, save } from './state.js';
import * as store from './store.js';
import { rankedVoices, asrSupported, initVoices } from './speech.js';
import { say, speedToggle, toast, variant } from './ui.js';
import { applyTheme } from './app.js';

export function settingsView() {
  const { L, P } = ctx;
  const s = store.settings;
  const root = h('div', {}, h('h1', {}, 'Settings'));

  // Voice
  const sel = h('select', { onchange: e => { s.voice[P.lang] = e.target.value; store.saveSettings(); say(L.meta.sample || 'Hallo'); } });
  const fillVoices = () => {
    const vs = rankedVoices(variant());
    sel.replaceChildren(...(vs.length ? vs.map(v => h('option', { value: v.name, selected: v.name === s.voice[P.lang] }, `${v.name} (${v.lang})`))
      : [h('option', {}, `No ${L.meta.english} voice found on this device`)]));
  };
  fillVoices(); initVoices().then(fillVoices);
  root.append(h('div', { class: 'card' },
    h('label', { class: 'field' }, h('span', {}, 'Voice'), sel),
    h('p', { class: 'small muted' }, 'Best voice is picked automatically. On iPhone you can download better voices: Settings → Accessibility → Spoken Content → Voices.'),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Speed'), speedToggle()),
    h('button', { class: 'btn ghost', style: 'margin-top:12px', onclick: () => say(L.meta.sample || 'Hallo') }, '▶ Test voice')));

  // Speech check
  root.append(h('div', { class: 'card' },
    h('label', { class: 'toggle' }, h('span', {}, 'Speaking check (microphone)'),
      h('input', { type: 'checkbox', checked: s.asr, disabled: !asrSupported(), onchange: e => { s.asr = e.target.checked; store.saveSettings(); } })),
    h('p', { class: 'small muted' }, asrSupported()
      ? 'Uses your browser’s speech recognition. On Chrome/Android your audio is sent to Google to transcribe (free). Turn off to type and self-grade only.'
      : 'Not supported in this browser — type answers or self-grade.')));

  // Theme
  const themeSel = h('select', { onchange: e => { s.theme = e.target.value; store.saveSettings(); applyTheme(); } },
    ['auto', 'dark', 'light'].map(t => h('option', { value: t, selected: s.theme === t }, t === 'auto' ? 'Match device' : t[0].toUpperCase() + t.slice(1))));
  root.append(h('div', { class: 'card' }, h('label', { class: 'field' }, h('span', {}, 'Theme'), themeSel)));

  // Plan
  const per = h('select', { onchange: e => { P.setup.perWeek = +e.target.value; save(); toast('Saved'); } },
    [5, 6, 7].map(n => h('option', { value: n, selected: P.setup.perWeek === n }, `${n} sessions per week`)));
  const varSel = h('select', { onchange: e => { P.setup.variant = e.target.value; save(); fillVoices(); toast('Saved'); } },
    L.meta.variants.map(v => h('option', { value: v.id, selected: P.setup.variant === v.id }, v.label)));
  const trip = h('input', { type: 'date', value: P.setup.tripDate || '', min: isoToday(), onchange: e => {
    P.setup.tripDate = e.target.value || null;
    if (P.setup.plan === 'custom' && !P.setup.tripDate) P.setup.plan = '12w';
    save(); toast('Saved');
  } });
  root.append(h('div', { class: 'card' },
    h('p', { class: 'kicker' }, `${L.meta.english} plan`),
    h('label', { class: 'field' }, h('span', {}, 'Pace'), per),
    h('label', { class: 'field' }, h('span', {}, 'Regional variant'), varSel),
    h('label', { class: 'field' }, h('span', {}, P.setup.plan === 'custom' ? 'Trip date (sets plan length)' : 'Trip date (optional countdown)'), trip),
    h('button', { class: 'btn ghost', onclick: () => go('placement') }, 'Re-run placement test')));

  // Data
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (!confirm('Replace progress on this device with the file’s progress?')) return;
      store.importAll(obj); location.reload();
    } catch (err) { alert('Import failed: ' + err.message); }
  } });
  root.append(h('div', { class: 'card' },
    h('p', { class: 'kicker' }, 'Progress file'),
    h('p', { class: 'small muted' }, 'Progress is stored on this device. Export it to move to another phone or as a backup.'),
    h('button', { class: 'btn', onclick: () => {
      const blob = new Blob([JSON.stringify(store.exportAll())], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `trip-trainer-progress-${isoToday()}.json` });
      document.body.append(a); a.click(); a.remove();
    } }, 'Export progress'),
    h('button', { class: 'btn', onclick: () => file.click() }, 'Import progress'), file));

  // Languages
  root.append(h('div', { class: 'card' },
    h('p', { class: 'kicker' }, 'Languages'),
    h('button', { class: 'btn', onclick: () => go('setup') }, 'Switch or add language'),
    h('button', { class: 'btn danger', onclick: () => {
      if (!confirm(`Delete all ${L.meta.english} progress on this device? This can’t be undone (export first if unsure).`)) return;
      store.deleteProgress(P.lang); localStorage.removeItem('ttt:current'); location.hash = ''; location.reload();
    } }, `Reset ${L.meta.english} progress`)));

  // Credits
  root.append(h('div', { class: 'card small' },
    h('p', { class: 'kicker' }, 'Credits'),
    h('p', {}, 'Word frequencies: ', h('a', { href: 'https://github.com/hermitdave/FrequencyWords', target: '_blank', rel: 'noopener' }, 'FrequencyWords'),
      ' by Hermit Dave (MIT licence; content CC BY-SA 4.0), built from ', h('a', { href: 'https://www.opensubtitles.org', target: '_blank', rel: 'noopener' }, 'OpenSubtitles'), ' data.'),
    h('p', { class: 'muted' }, 'Audio uses your device’s built-in voices. No accounts, no tracking, no paid services.')));
  return root;
}
