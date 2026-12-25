// apps/plan/forms.js: something new, filled in: a project or a roster to begin, a task, a person, a
// shift. Each gives a new problem or a change of one, (problem) => what was done, or null.

import { idOf, many, nameOf } from '/lib/plan/common.js';
import { h } from '/lib/kit/dom.js';
import { form } from '/lib/kit/float.js';

const field = (id, props = {}) => h('input', { id, type: 'text', ...props });
const number = (id, value, props = {}) => h('input', { id, type: 'number', value: String(value), min: 0, ...props });
export function choice(id, list, value) { const s = h('select', { id }, list.map(([v, t]) => h('option', { value: v }, t))); if (value !== undefined && value !== null) s.value = value; return s; }
const need = (el, what) => { const s = el.value.trim(); if (!s) { el.focus(); throw new Error(`Fill in ${what}`); } return s; };
const above = (el, what) => { if (!(+el.value > 0)) { el.focus(); throw new Error(`Fill in ${what}`); } return +el.value; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The names in a text, by line or comma. */
const namesIn = (text) => [...new Set(text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean))];
const free = (list, name) => { if (many(list).some((x) => idOf(x).toLowerCase() === name.toLowerCase() || nameOf(x).toLowerCase() === name.toLowerCase())) throw new Error(`${name} is there already`); return name; };

export function projectForm() {
    const name = field('f-name', { placeholder: 'New kitchen' }), start = h('input', { id: 'f-start', type: 'date', value: today() }), end = h('input', { id: 'f-end', type: 'date' }), people = field('f-people', { placeholder: 'Ann, Tom' });
    return form('New project', 'Create', [['Name', name], ['Start', start], ['Finish by', end], ['People', people]], () => {
        const p = { kind: 'project', name: need(name, 'the name'), start: need(start, 'the start') };
        if (end.value) { if (end.value < p.start) throw new Error('It ends before it starts'); p.deadline = end.value; }
        return { ...p, resources: namesIn(people.value).map((id) => ({ id })), tasks: [] };
    });
}

const EARLY = { id: 'Early', from: '7:00', to: '15:00' }, LATE = { id: 'Late', from: '15:00', to: '23:00' }, NIGHT = { id: 'Night', from: '23:00', to: '31:00' }, DAY = { id: 'Day', from: '9:00', to: '17:00' };
const SHIFTS = { day: [DAY], two: [EARLY, LATE], three: [EARLY, LATE, NIGHT] };
export function rosterForm() {
    const name = field('f-name', { placeholder: 'Ward 3, March' }), start = h('input', { id: 'f-start', type: 'date', value: today() }), weeks = number('f-weeks', 2, { min: 1, max: 12 }), shifts = choice('f-shifts', [['day', 'Day'], ['two', 'Early, late'], ['three', 'Early, late, night']], 'two');
    const people = h('textarea', { id: 'f-people', rows: 6, placeholder: 'One name a line' }), count = number('f-count', 1, { min: 1 }), days = choice('f-days', [['', 'Every day'], ['mon-fri', 'Monday to Friday'], ['mon-sat', 'Monday to Saturday']]);
    return form('New roster', 'Create', [['Name', name], ['Start', start], ['Weeks', weeks], ['Shifts', shifts], ['Open', days], ['People per shift', count], ['Names', people]], () => {
        const called = need(name, 'the name'), who = namesIn(need(people, 'the names')), n = above(count, 'how many');
        return { kind: 'roster', name: called, start: need(start, 'the start'), days: Math.round(above(weeks, 'the weeks')) * 7, shifts: SHIFTS[shifts.value].map((s) => ({ ...s })), needs: SHIFTS[shifts.value].map((s) => ({ shift: s.id, count: n, ...(days.value ? { days: days.value } : {}) })), people: who.map((id) => ({ id })) };
    });
}

/** Who may be asked for: each person, and each skill as anyone who has it. */
export function helpers(problem) {
    const skills = [...new Set(many(problem.resources).flatMap((r) => many(r.skills)))], ids = new Set(many(problem.resources).map(idOf));
    return [...many(problem.resources).map((r) => [idOf(r), nameOf(r)]), ...skills.filter((s) => !ids.has(s)).map((s) => [s, `Anyone for ${s}`])];
}
export function taskForm(problem) {
    const tasks = problem.tasks, name = field('f-name', { placeholder: 'Paint' }), long = number('f-long', 1, { min: 0, step: 'any' }), unit = choice('f-unit', [['d', 'days'], ['h', 'hours'], ['w', 'weeks']]), after = choice('f-after', [['', 'Nothing'], ...tasks.map((t) => [idOf(t), nameOf(t)])], tasks.length ? idOf(tasks[tasks.length - 1]) : ''), who = choice('f-who', [['', 'Nobody'], ...helpers(problem)]);
    const groups = [...new Set(tasks.map((t) => t.group).filter(Boolean))], group = field('f-group', { list: 'f-groups' });
    return form('New task', 'Add', [['Name', name], ['Takes', h('div.row', { id: 'f-takes' }, long, unit)], ['Starts after', after], ['Who', who], ['Group', group], [null, h('datalist', { id: 'f-groups' }, groups.map((g) => h('option', { value: g })))]], () => {
        const id = free(tasks, need(name, 'the name')), t = { id, duration: `${above(long, 'how long')}${unit.value}`, ...(after.value ? { after: [after.value] } : {}), ...(who.value ? { needs: [who.value] } : {}), ...(group.value.trim() ? { group: group.value.trim() } : {}) };
        return (p) => { p.tasks.push(t); return `${id} added`; };
    });
}
export function personForm(problem) {
    const project = problem.kind === 'project', name = field('f-name'), skills = field('f-skills', { placeholder: project ? 'tiling, painting' : 'lead' }), hours = number('f-hours', 36);
    return form('New person', 'Add', [['Name', name], ['Can do', skills], ...(project ? [] : [['Hours a week', hours]])], () => {
        const list = project ? 'resources' : 'people', id = free(problem[list], need(name, 'the name')), can = namesIn(skills.value);
        return (p) => { p[list] = [...many(p[list]), { id, ...(can.length ? { skills: can } : {}), ...(!project && +hours.value > 0 ? { hours: +hours.value } : {}) }]; return `${id} added`; };
    });
}
export function shiftForm(problem) {
    const name = field('f-name', { placeholder: 'Early' }), from = h('input', { id: 'f-from', type: 'time', value: '07:00' }), to = h('input', { id: 'f-to', type: 'time', value: '15:00' }), count = number('f-count', 1, { min: 1 }), days = choice('f-days', [['', 'Every day'], ['mon-fri', 'Monday to Friday'], ['sat, sun', 'Weekend']]);
    return form('New shift', 'Add', [['Name', name], ['From', from], ['To', to], ['People', count], ['Days', days]], () => {
        const id = free(problem.shifts, need(name, 'the name')), n = above(count, 'how many'), a = need(from, 'the start'), z = need(to, 'the end');
        return (p) => { p.shifts.push({ id, from: a, to: z }); p.needs.push({ shift: id, count: n, ...(days.value ? { days: days.value } : {}) }); return `${id} added`; };
    });
}
