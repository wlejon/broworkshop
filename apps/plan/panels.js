// apps/plan/panels.js: what stands beside the plan: how it stands in a few numbers, what the last
// change moved, and what is chosen, a task, a person or a day, with a control for all that can be
// changed of it. Every control goes through act.edit((problem) => what was done).

import { DAY, count, dateOf, idOf, many, minuteOf, nameOf, round, sayDay } from '/lib/plan/common.js';
import { linkOf } from '/lib/plan/project/network.js';
import { clear, h } from '/lib/kit/dom.js';
import { found } from '/lib/kit/ui.js';
import { choice, helpers } from './forms.js';

const UNITS = { d: 'days', h: 'hours', w: 'weeks', min: 'minutes' }, button = (text, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, text);
const metric = (label, value, badge, tone) => h('div.metric', null, h('span', null, label), h('b', null, value), badge && h(`i.k-badge${tone ? `.${tone}` : ''}`, null, badge));
const section = (title, ...more) => h('section', null, title && h('h3', null, title), ...more);
const labelled = (label, id, el) => { el.id = id; return h('div.field', null, h('label', { for: id }, label), el); };
const day = (text) => sayDay(minuteOf(text));
const head = (title, act) => h('div.head', null, h('h2', null, title), button('×', () => act.select(null), { class: 'x', title: 'Close', 'aria-label': 'Close' }));

/** Chosen things that can each be taken out, and a list to choose another from. */
function chips(id, label, items, options, add, remove) {
    const pick = choice('', [['', '+ Add'], ...options]);
    pick.addEventListener('change', () => pick.value && add(pick.value));
    return h('div.field', null, h('label', { for: id }, label), h('div.chips', null, items.map(([key, text]) => h('span.chip', null, text, button('×', () => remove(key), { 'aria-label': `Remove ${text}`, title: 'Remove' }))), options.length > 0 && Object.assign(pick, { id })));
}
/** Days off as chips, with two dates to add some. */
function daysOff(who, start, act, find) {
    const from = h('input', { type: 'date', value: '', 'aria-label': 'First day off', id: 'off-from' }), to = h('input', { type: 'date', value: '', 'aria-label': 'Last day off', id: 'off-to' }), list = many(who.off);
    from.addEventListener('change', () => { if (!to.value || to.value < from.value) to.value = from.value; });
    return h('div.field', null, h('label', { for: 'off-from' }, 'Days off'), h('div.chips', null, list.map((o, i) => { const text = Array.isArray(o) && o[0] !== o[1] ? `${day(o[0])} – ${day(o[1])}` : day([].concat(o)[0]); return h('span.chip', null, text, button('×', () => act.edit((p) => { const w = find(p); w.off = many(w.off).filter((_, k) => k !== i); return `${nameOf(w)} works again`; }), { 'aria-label': `Remove ${text}`, title: 'Remove' })); })),
        h('div.row', null, from, to, button('Add', () => { if (from.value) act.edit((p) => { const w = find(p), end = to.value || from.value; w.off = [...many(w.off), from.value === end ? from.value : [from.value, end]]; for (const d of Object.keys(w.fixed || {})) if (d >= from.value && d <= end) delete w.fixed[d]; return `${nameOf(w)} is off`; }); }, { id: 'off-add' })));
}

// ---- a project ------------------------------------------------------------------------------

function taskPanel(problem, answer, id, act) {
    const t = problem.tasks.find((x) => idOf(x) === id), at = answer && answer.tasks.find((x) => x.id === id), ids = new Set(problem.tasks.map(idOf)), names = new Map(problem.tasks.map((x) => [idOf(x), nameOf(x)])), find = (p) => p.tasks.find((x) => idOf(x) === id);
    const said = String(t.guess ? t.guess[1] : t.duration ?? '0d'), [, n, u] = /^([\d.]+)\s*([a-z]+)/i.exec(said) || [null, '0', 'd'], unit = u[0] === 'm' ? 'min' : u[0].toLowerCase(), long = h('input', { type: 'number', min: 0, step: 'any', value: n }), units = choice('f-unit', Object.entries(UNITS), unit);
    const takes = () => act.edit((p) => { const x = find(p), v = `${Math.max(0, +long.value || 0)}${units.value}`, by = +long.value - +n; if (x.guess && units.value === unit && x.guess.every((g) => String(g).endsWith(u))) x.guess = x.guess.map((g) => `${Math.max(0, parseFloat(g) + by)}${u}`); else { delete x.guess; x.duration = v; } return `${nameOf(x)} takes ${long.value} ${UNITS[units.value]}`; });
    long.addEventListener('change', takes); units.addEventListener('change', takes);
    const name = h('input', { type: 'text', value: nameOf(t) }), date = (key, label) => { const e = h('input', { type: 'date', value: t[key] ? String(t[key]).slice(0, 10) : '' }); e.addEventListener('change', () => act.edit((p) => { const x = find(p); if (e.value) x[key] = e.value; else delete x[key]; return `${nameOf(x)} changed`; })); return labelled(label, `t-${key}`, e); };
    name.addEventListener('change', () => name.value.trim() && act.edit((p) => { const x = find(p); if (x.id === undefined) x.id = x.name; x.name = name.value.trim(); return `${x.name} renamed`; }));
    const links = many(t.after).map((a, i) => { const l = linkOf(a, ids), lag = l.lag ? ` ${String(l.lag).replace(/\s/g, '').replace(/e?(d|h|w)$/, ' $1').replace(' d', ' days').replace(' h', ' hours').replace(' w', ' weeks')}` : ''; return [i, `${names.get(l.task) || l.task}${lag}`, l.task]; }), needs = !t.needs ? [] : typeof t.needs === 'object' && !Array.isArray(t.needs) ? Object.entries(t.needs) : many(t.needs).map((w) => [String(w), 1]), who = helpers(problem), called = new Map(who);
    return [head(nameOf(t), act), at && h('p.dim', null, `${day(at.start)} – ${day(at.finish)}`, ' ', at.chain ? h('span.k-badge.err', { title: 'If this takes longer, the project ends later' }, 'Critical') : at.slack > 0 && h('span.k-badge', null, `${count(+round(at.slack), 'day')} spare`)),
        labelled('Name', 't-name', name), t.milestone ? null : h('div.field', null, h('label', { for: 't-long' }, 'Takes'), h('div.row', null, Object.assign(long, { id: 't-long' }), units)),
        chips('t-after', 'Starts after', links, problem.tasks.filter((x) => x !== t && !links.some((l) => l[2] === idOf(x))).map((x) => [idOf(x), nameOf(x)]), (a) => act.edit((p) => { const x = find(p); x.after = [...many(x.after), a]; return `${nameOf(x)} waits for ${names.get(a)}`; }), (i) => act.edit((p) => { const x = find(p); x.after = many(x.after).filter((_, k) => k !== i); return `${nameOf(x)} no longer waits`; })),
        chips('t-needs', 'Who', needs.map(([k, c]) => [k, `${called.get(k) || k}${c > 1 ? ` × ${c}` : ''}`]), who.filter(([k]) => !needs.some((x) => x[0] === k)), (a) => act.edit((p) => { const x = find(p); x.needs = Object.fromEntries([...needs, [a, 1]]); return `${nameOf(x)} needs ${called.get(a)}`; }), (k) => act.edit((p) => { const x = find(p); x.needs = Object.fromEntries(needs.filter((o) => o[0] !== k)); return `${nameOf(x)} changed`; })),
        date('notBefore', 'Not before'), date('deadline', 'Finish by'), button('Delete', () => act.remove(id), { class: 'danger', id: 't-delete' })];
}

const late = (d) => `${count(+round(Math.abs(d)), 'day')} ${d < 0 ? 'late' : 'to spare'}`;
function project(problem, answer, cost, act) {
    const spare = problem.deadline && answer ? Math.round((Math.floor(minuteOf(problem.deadline) / DAY) - Math.floor(minuteOf(answer.finish) / DAY))) : null, by = h('input', { type: 'date', value: problem.deadline ? problem.deadline.slice(0, 10) : '' });
    by.addEventListener('change', () => act.edit((p) => { if (by.value) p.deadline = by.value; else delete p.deadline; return 'Deadline changed'; }));
    return [answer && section(null, metric('Finished', day(answer.finish), spare === null ? null : late(spare), spare < 0 ? 'err' : 'ok'), metric('Working days', round(answer.days, 0)), answer.cost > 0 && metric('Cost', Math.round(answer.cost).toLocaleString('en'))),
        labelled('Finish by', 'p-deadline', by), moved(cost, act),
        many(problem.resources).length > 0 && section('People', many(problem.resources).map((r) => { const u = answer && answer.use.find((x) => x.id === idOf(r)); return found({ what: nameOf(r), detail: many(r.skills).join(', '), value: u ? `${Math.round(u.share * 100)} %` : '', go: () => act.select({ person: idOf(r) }) }); }))];
}
function resourcePanel(problem, answer, id, act) {
    const find = (p) => p.resources.find((x) => idOf(x) === id), r = find(problem), skills = h('input', { type: 'text', value: many(r.skills).join(', ') }), many2 = h('input', { type: 'number', min: 1, value: String(r.capacity ?? 1) }), busy = answer ? answer.tasks.filter((t) => t.people.includes(id)) : [];
    skills.addEventListener('change', () => act.edit((p) => { find(p).skills = skills.value.split(',').map((s) => s.trim()).filter(Boolean); return `${nameOf(r)} changed`; }));
    many2.addEventListener('change', () => act.edit((p) => { find(p).capacity = Math.max(1, +many2.value || 1); return `${nameOf(r)} changed`; }));
    return [head(nameOf(r), act), labelled('Can do', 'r-skills', skills), labelled('How many', 'r-capacity', many2), daysOff(r, problem.start, act, find), busy.length > 0 && section('Tasks', busy.map((t) => found({ what: t.name, detail: `${day(t.start)} – ${day(t.finish)}`, go: () => act.select({ task: t.id }) })))];
}

// ---- a roster -------------------------------------------------------------------------------

function roster(problem, answer, cost, act) {
    const wishes = answer ? answer.people.reduce((s, p) => s + p.wishes, 0) : 0, met = answer ? answer.people.reduce((s, p) => s + p.met, 0) : 0, gaps = answer ? answer.gaps : [], short = gaps.reduce((s, g) => s + g.short, 0);
    return [answer && section(null, metric('Shifts', short ? `${short} not filled` : 'All filled', short ? 'Gaps' : 'OK', short ? 'err' : 'ok'), answer.broken.length > 0 && metric('Rules', String(answer.broken.length), 'Broken', 'err'), wishes > 0 && metric('Wishes', `${met} of ${wishes}`)),
        moved(cost, act),
        section('Shifts', problem.shifts.map((s) => { const n = many(problem.needs).filter((x) => x.shift === idOf(s)); return h('div.k-found', null, h('span', null, nameOf(s), h('small', null, `${s.from} – ${/^([3-9]\d|2[4-9]):/.test(s.to) ? `${+s.to.split(':')[0] - 24}:${s.to.split(':')[1]}` : s.to}`)), n.slice(0, 2).map((x) => { const e = h('input', { type: 'number', min: 0, value: String(x.count), 'aria-label': `People on ${nameOf(s)}${x.days ? `, ${x.days}` : ''}`, title: x.days || 'Every day', style: { width: '58px' } }), at = problem.needs.indexOf(x); e.addEventListener('change', () => act.edit((p) => { const q = p.needs[at]; q.count = Math.max(0, +e.value || 0); if (q.most < q.count) q.most = q.count; return `${q.count} on ${nameOf(s)}`; })); return e; })); })),
        section('People', problem.people.map((p) => { const a = answer && answer.people.find((x) => x.id === idOf(p)); return found({ what: nameOf(p), value: a ? `${round(a.hours, 0)} h` : '', badge: a && a.target && a.hours < a.target * 0.9 ? 'Under' : '', tone: 'warn', go: () => act.select({ person: idOf(p) }) }); }))];
}
function rosterPerson(problem, answer, id, act) {
    const find = (p) => p.people.find((x) => idOf(x) === id), q = find(problem), a = answer && answer.people.find((x) => x.id === id), hours = h('input', { type: 'number', min: 0, value: q.hours === undefined ? '' : String(q.hours) }), skills = h('input', { type: 'text', value: many(q.skills).join(', ') });
    hours.addEventListener('change', () => act.edit((p) => { if (+hours.value > 0) find(p).hours = +hours.value; else delete find(p).hours; return `${nameOf(q)} changed`; }));
    skills.addEventListener('change', () => act.edit((p) => { find(p).skills = skills.value.split(',').map((s) => s.trim()).filter(Boolean); return `${nameOf(q)} changed`; }));
    return [head(nameOf(q), act), a && section(null, metric('Hours', `${round(a.hours, 0)}${a.target ? ` of ${round(a.target, 0)}` : ''}`), metric('Weekend shifts', String(a.weekend)), metric('Nights', String(a.nights)), a.wishes > 0 && metric('Wishes', `${a.met} of ${a.wishes}`)),
        labelled('Hours a week', 'r-hours', hours), labelled('Can do', 'r-skills', skills), daysOff(q, problem.start, act, find), button('Delete', () => act.edit((p) => { p.people = p.people.filter((x) => idOf(x) !== id); return `${nameOf(q)} removed`; }), { class: 'danger' })];
}
function cellPanel(problem, answer, { row, column }, act) {
    const a = answer.people[row], date = answer.dates[column], find = (p) => p.people.find((x) => idOf(x) === a.id), q = find(problem), held = (q.fixed || {})[date], wish = many(q.wishes).find((w) => w.on === date), isOff = many(q.off).some((o) => { const [x, z] = [].concat(o, o); return date >= x && date <= (Array.isArray(o) ? z : x); });
    const put = (v) => act.edit((p) => { const x = find(p), fixed = { ...x.fixed }; delete fixed[date]; if (v !== undefined) fixed[date] = v; x.fixed = fixed; return `${a.name}, ${day(date)}`; }), pick = (text, v, on) => button(text, () => put(v), { class: on ? 'active' : '', 'aria-pressed': String(on) });
    const wants = choice('', [['', 'None'], ['off', 'Free'], ['work', 'To work'], ...problem.shifts.map((s) => [idOf(s), nameOf(s)])], wish ? wish.want : '');
    wants.addEventListener('change', () => act.edit((p) => { const x = find(p); x.wishes = [...many(x.wishes).filter((w) => w.on !== date), ...(wants.value ? [{ on: date, want: wants.value }] : [])]; return `Wish of ${a.name} changed`; }));
    return [head(a.name, act), h('p.dim', null, day(date), ' ', held !== undefined ? h('span.k-badge', null, 'Set by hand') : isOff && h('span.k-badge', null, 'Day off')),
        !isOff && h('div.field', null, h('label', null, 'Shift'), h('div.choices', null, answer.shifts.map((s) => pick(s.name, s.id, a.days[column] === s.id)), pick('Free', null, a.days[column] === null), held !== undefined && button('Let the plan decide', () => put(undefined)))),
        labelled('Wish', 'c-wish', wants), button(`All of ${a.name}`, () => act.select({ person: a.id }), { class: 'k-link' })];
}

// ---- a timetable ----------------------------------------------------------------------------

function timetable({ lessons, faults, clash, gaps, twice, busiest }) {
    const waits = (list) => list.filter((g) => g.gaps).sort((a, b) => b.gaps - a.gaps), all = (list) => list.reduce((s, g) => s + g.gaps, 0), classes = waits(gaps.classes), teachers = waits(gaps.teachers);
    return [section(null, metric('Lessons', String(lessons.length), faults.length ? 'Clashes' : 'All placed', faults.length ? 'err' : 'ok'), metric('Free periods, classes', String(all(classes))), metric('Free periods, teachers', String(all(teachers))), busiest && metric('Fullest week', busiest.name, `${Math.round(100 * busiest.share)} %`, busiest.share > 0.9 ? 'warn' : '')),
        clash && section('Cannot all hold', clash.rules.map((r) => h('p.bad', null, r.text))),
        classes.length > 0 && section('Classes that wait', classes.map((g) => found({ what: g.name, value: count(g.gaps, 'period') }))),
        teachers.length > 0 && section('Teachers who wait', teachers.map((g) => found({ what: g.name, value: count(g.gaps, 'period') }))),
        twice.length > 0 && section('Twice on one day', twice.map((what) => found({ what })))];
}

// ---- all ------------------------------------------------------------------------------------

/** What the last change moved, as rows. */
const moved = (cost, act) => cost && cost.rows.length > 0 && section('Last change', cost.rows.slice(0, 8).map((r) => found({ ...r, go: r.select && (() => act.select(r.select)) })), cost.rows.length > 8 && h('p.dim', null, `and ${cost.rows.length - 8} more`));

export function drawSide(box, { problem, answer, cost, wrong, select }, act) {
    const kind = problem ? problem.kind : null, parts = [], top = box.scrollTop, key = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : '';
    if (wrong.length) parts.push(section('Cannot be planned', wrong.map((w) => h('p.bad', null, w)), answer && button('Undo this change', () => act.forget())));
    if (answer && answer.faults.length) parts.push(section('Rules broken', answer.faults.map((f) => h('p.bad', null, f))));
    if (answer && answer.broken && answer.broken.length) parts.push(section('Rules broken', answer.broken.slice(0, 8).map((b) => h('p.bad', null, b.text || String(b)))));
    if (kind === 'project') parts.push(...(select && select.task !== undefined ? taskPanel(problem, answer, select.task, act) : select && select.person !== undefined ? resourcePanel(problem, answer, select.person, act) : project(problem, answer, cost, act)));
    else if (kind === 'roster') parts.push(...(select && select.person !== undefined ? rosterPerson(problem, answer, select.person, act) : select && select.row !== undefined && answer ? cellPanel(problem, answer, select, act) : roster(problem, answer, cost, act)));
    else if (kind === 'timetable' && answer) parts.push(...timetable(answer));
    else if (kind === 'routes' && answer) parts.push(section('Rounds', answer.routes.map((r) => found({ what: r.name, detail: `${r.leave} – ${r.back}`, value: count(r.visits.length, 'stop'), badge: `${Math.round(r.full * 100)} % full`, tone: r.full > 1 ? 'err' : '' }))), answer.left.length > 0 && section('Left out', answer.left.map((l) => found({ what: l.name || String(l.stop || l), badge: 'Not visited', tone: 'err' }))));
    else if (answer) parts.push(section(null, answer.why.map((w) => h('p', null, w))));
    if (problem && !['project', 'roster'].includes(kind)) parts.push(button('Edit as text', () => act.text(true)));
    clear(box);
    for (const p of parts.flat()) if (p) box.append(p);
    box.scrollTop = top;
    if (key) document.getElementById(key)?.focus?.();
}
