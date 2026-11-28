// Branching scripted role-play. The "local" speaks a random variant at natural speed;
// your reply (typed or spoken) is matched on key words, so close answers pass.
import { h, pick, keysMatch } from './util.js';
import { say, playBtn, answerBox } from './ui.js';

export function roleplayView(rp, { onDone, listenLow = false, speakLow = false }) {
  let node = null, nodeFails = 0, fails = 0;
  const log = h('div', { class: 'chat' });
  const help = h('div', { class: 'chips' });
  const ctl = h('div', { class: 'dock' });
  const root = h('div', {},
    h('h2', {}, rp.title),
    h('p', { class: 'muted small' }, rp.brief),
    log, help, ctl);

  function localBubble(v) {
    // 0 hidden, 1 target text, 2 + English
    let stage = listenLow ? 1 : 0;
    const body = h('div', {});
    const b = h('div', { class: 'bub loc', onclick: () => { stage = (stage + 1) % 3; paint(); } },
      h('div', { class: 'row' }, playBtn(v.t, { rate: node.rate }), body));
    function paint() {
      body.replaceChildren(
        stage === 0 ? h('span', { class: 'hid' }, 'Tap to show text') : h('span', {}, v.t),
        stage === 2 ? h('div', { class: 'en' }, v.en) : null);
    }
    paint();
    return b;
  }

  function enter(id) {
    const n = rp.nodes[id];
    if (!n) return finish();
    if (n.random) return enter(pick(n.random));
    node = n; nodeFails = 0;
    help.replaceChildren();
    const v = pick(n.local);
    log.append(localBubble(v));
    say(v.t, { rate: n.rate });
    if (n.end) ctl.replaceChildren(h('button', { class: 'btn primary', onclick: finish }, 'Finish role-play'));
    else if (!n.expect) ctl.replaceChildren(h('button', { class: 'btn primary', onclick: () => enter(n.next) }, 'Continue'));
    else ctl.replaceChildren(
      answerBox({ onSubmit: respond, clear: true, placeholder: 'Your reply…' }),
      h('button', { class: 'btn ghost', onclick: showHelp }, 'Help'));
    requestAnimationFrame(() => ctl.scrollIntoView({ block: 'end', behavior: 'smooth' }));
  }

  function respond(alts) {
    const match = node.expect.find(e => alts.some(a => keysMatch(a, e.keys)));
    log.append(h('div', { class: 'bub me' + (match ? '' : ' miss') }, alts[0]));
    if (match) { help.replaceChildren(); setTimeout(() => enter(match.next), 450); return; }
    fails++; nodeFails++;
    log.append(h('div', { class: 'sys' }, 'Not quite — try again, or tap Help.'));
    if (nodeFails >= (speakLow ? 1 : 2)) showHelp();
  }

  function showHelp() {
    help.replaceChildren(h('p', { class: 'small muted', style: 'width:100%;margin:0' }, 'Tap a reply to say it:'),
      ...node.expect.flatMap(e => e.say.map(s => h('button', { class: 'chip', onclick: () => { say(s); respond([s]); } }, s))));
  }

  function finish() { onDone(fails); }

  enter(rp.start);
  return root;
}
