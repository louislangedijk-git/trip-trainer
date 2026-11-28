// Trip Mode: offline cheat sheet of learned phrases grouped by scenario, tap to play.
import { h, norm, speakable } from './util.js';
import { ctx } from './state.js';
import { say, speedToggle, itemBody } from './ui.js';

export function tripView() {
  const { L, P } = ctx;
  const st = { q: '', all: false };
  const list = h('div', {});
  const root = h('div', {},
    h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'Trip Mode'), speedToggle()),
    h('input', { class: 'search', type: 'search', placeholder: 'Search Dutch or English…', oninput: e => { st.q = norm(e.target.value); paint(); } }),
    h('label', { class: 'toggle' }, h('span', {}, 'Show items not learned yet'),
      h('input', { type: 'checkbox', onchange: e => { st.all = e.target.checked; paint(); } })),
    list);

  function row(it) {
    const detail = h('div', { hidden: true, style: 'padding:6px 0 14px' });
    const r = h('div', {},
      h('div', { class: 'phr', onclick: () => {
        say(speakable(it));
        if (detail.hidden && !detail.childNodes.length) detail.append(itemBody(it));
        detail.hidden = !detail.hidden;
      } },
        h('div', {}, h('div', { class: 't' }, it.target), h('div', { class: 'e' }, it.en)),
        h('span', { class: 'ic' }, '▶')),
      detail);
    return r;
  }

  function paint() {
    const learned = it => P.cards[it.id] || P.notesSeen.includes(it.id);
    const items = L.items.filter(it => (st.all || learned(it)) &&
      (!st.q || norm(`${it.target} ${it.en} ${(it.variants || []).join(' ')}`).includes(st.q)));
    list.replaceChildren();
    if (!items.length) {
      list.append(h('p', { class: 'muted pad center' }, st.q ? 'No matches.' : 'Phrases you learn appear here, grouped by situation.'));
      return;
    }
    const listen = items.filter(it => it.kind === 'listen');
    if (listen.length) list.append(group('What locals say to you', listen, true));
    for (const [tag, label] of Object.entries(L.meta.scenarios)) {
      const g = items.filter(it => it.kind !== 'listen' && it.srs !== false && it.tags?.includes(tag));
      if (g.length) list.append(group(label, g, !!st.q));
    }
    const notes = items.filter(it => it.srs === false);
    if (notes.length) list.append(group('Sounds & notes', notes, false));
  }

  function group(label, items, open) {
    return h('details', { open }, h('summary', {}, `${label} (${items.length})`), items.map(row));
  }

  paint();
  return root;
}
