// Today screen: next session + week-by-week roadmap.
import { h, dayNum } from './util.js';
import { ctx, go } from './state.js';
import * as plan from './plan.js';
import { bar } from './ui.js';

const PLAN_LABEL = { '12w': '12-week plan', sprint: '3-week sprint', custom: 'Trip plan' };

export function homeView() {
  const { L, P } = ctx;
  const n = P.sessions.length + 1;
  const total = plan.totalSessions(P);
  const pw = plan.planWeeks(P);
  const test = plan.isTest(P, n);
  const resume = P.current && P.current.date >= dayNum() - 1;
  const due = plan.dueReviews(P).length;
  const nextNew = plan.queue(L, P).filter(i => i.srs !== false).length;
  const daysToTrip = P.setup.tripDate ? Math.ceil((new Date(P.setup.tripDate) - new Date()) / 864e5) : null;

  const root = h('div', {},
    h('p', { class: 'kicker' }, `${L.meta.english} · ${PLAN_LABEL[P.setup.plan]}`),
    h('h1', {}, n > total ? 'Plan complete' : `Week ${plan.planWeekNow(P)} of ${pw}`),
    daysToTrip != null && daysToTrip >= 0 ? h('p', { class: 'muted' }, `Trip in ${daysToTrip} day${daysToTrip === 1 ? '' : 's'}`) : null,
  );

  if (!P.placement?.done) {
    root.append(h('div', { class: 'card' }, h('p', {}, 'Take the placement test so you can skip what you know.'),
      h('button', { class: 'btn primary', onclick: () => go('placement') }, 'Placement test')));
  }

  const summary = resume ? 'In progress — pick up where you left off'
    : test ? 'Mixed scenario test · no new material'
    : [due ? `${due} review${due === 1 ? '' : 's'} due` : 'No reviews due',
      nextNew ? `${Math.min(nextNew, plan.newCount(L, P))} new` : 'no new items left in this batch'].join(' · ');

  root.append(h('div', { class: 'card' },
    h('p', { class: 'kicker' }, test ? 'Trip test' : `Session ${n}`),
    h('p', { class: 'muted' }, summary),
    !test && !nextNew ? h('p', { class: 'small muted' }, 'Generate the next content batch to continue the course. Reviews, listening and role-plays still work.') : null,
    h('button', { class: 'btn primary', onclick: () => go('session') }, resume ? 'Resume session' : test ? 'Start trip test' : 'Start session'),
    h('p', { class: 'small muted center' }, `${P.sessions.length} of ${total} sessions done · streak ${plan.streak(P)}`)));

  root.append(h('h3', {}, 'Roadmap'));
  const cw = plan.currentWeek(L, P);
  const rows = plan.roadmap(L, P);
  const curRow = rows.find(r => r.tws.includes(cw))?.pw;
  for (const r of rows) {
    const state = r.known ? 'done' : r.total && r.done >= r.total ? 'done' : r.pw === curRow ? 'cur' : '';
    const status = r.known ? 'Known (placement)' : !r.generated ? 'Content not generated yet'
      : `${r.done}/${r.total} items`;
    root.append(h('div', { class: 'week ' + state },
      h('div', { class: 'n' }, r.pw),
      h('div', { class: 'grow' },
        r.titles.map(t => h('div', { class: 't' }, t)),
        h('div', { class: 's' }, status),
        r.generated && r.total && !r.known ? bar(r.done / r.total) : null)));
  }
  return root;
}
