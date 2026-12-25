// lib/plan/project/network.js: a project's tasks and what waits for what, read into arrays, and
// the critical path through them. Dependencies are of four kinds, each with a lag:
//
//   after: ['walls', 'paint+2d', 'cable:SS+1d', { task: 'tiles', type: 'FF', lag: '2ed' }]
//
// FS: it begins once the other is finished (the plain one). SS: once the other has begun. FF: it is
// finished no sooner than the other. SF: it is finished no sooner than the other begins. A lag is
// working time of the later task's calendar; '2ed' is two days by the clock, for what dries by night too.

import { DAY, Findings, daysOf, idOf, listed, many, minuteOf, nameOf, stamp } from '../common.js';
import { Calendar, checkCalendar, lengthOf } from '../calendar.js';

const TYPES = ['FS', 'SS', 'FF', 'SF'];
const PROJECT = ['kind', 'name', 'start', 'deadline', 'calendar', 'calendars', 'tasks', 'resources', 'risks', 'together', 'note'];
const TASK = ['id', 'name', 'duration', 'guess', 'after', 'needs', 'calendar', 'notBefore', 'deadline', 'group', 'cost', 'milestone', 'note'];
const RESOURCE = ['id', 'name', 'capacity', 'skills', 'off', 'rate', 'note'];

/** { task, type, lag } of 'walls', 'walls+2d' or 'walls:SS-1d'; `ids` has the tasks there are. */
export function linkOf(text, ids) {
    if (typeof text === 'object' && text) return { task: String(text.task), type: text.type || 'FS', lag: text.lag ?? 0 };
    const s = String(text);
    if (ids.has(s)) return { task: s, type: 'FS', lag: 0 };
    const m = /^(.*?)(?::\s*(FS|SS|FF|SF))?\s*([+-]\s*\d+(?:\.\d+)?\s*[a-z]+)?$/i.exec(s);
    return { task: m[1].trim(), type: (m[2] || 'FS').toUpperCase(), lag: m[3] || 0 };
}

/** What is wrong with a project, in sentences. */
export function checkProject(problem) {
    const found = new Findings();
    found.only('The project', problem, PROJECT);
    if (problem.start === undefined) found.bad('The project has no start; write start: \'2026-03-02\'.');
    const start = found.time(problem.start, 'The start', 0);
    const by = found.ids(problem.tasks, 'task'), people = found.ids(problem.resources || [], 'resource');
    if (Array.isArray(problem.tasks) && !problem.tasks.length) found.bad('The project has no tasks.');
    checkCalendar(problem.calendar, found, 'The calendar');
    for (const [k, c] of Object.entries(problem.calendars || {})) checkCalendar(c, found, `The calendar '${k}'`);
    if (found.problems.length) return found.result;

    const calendars = new Set(['always', ...Object.keys(problem.calendars || {})]), base = new Calendar(problem.calendar, start), skills = new Map();
    for (const [id, r] of people) {
        found.only(`The resource '${id}'`, r, RESOURCE);
        const c = found.number(r.capacity, `The capacity of '${id}'`, { min: 0, instead: 1 });
        if (r.skills) {
            if (c !== 1) found.bad(`'${id}' has skills and a capacity of ${c}; who has skills is one person, so write each of them down.`);
            for (const s of many(r.skills)) skills.set(s, (skills.get(s) || 0) + 1);
        }
        daysOf(r.off, found, `A day off of '${id}'`);
    }
    for (const s of skills.keys()) if (people.has(s)) found.bad(`'${s}' is both a resource and a skill; give one of them another name.`);
    for (const [id, t] of by) {
        found.only(`The task '${id}'`, t, TASK);
        const long = (v, what) => { const l = lengthOf(v, base); if (!l || l.minutes < 0 || l.elapsed) found.bad(`The ${what} of '${id}' is '${v}'; write 3d, 4h, 30min or 2w${l && l.elapsed ? ', and give what goes on by night the calendar always' : ''}.`); return l ? l.minutes : NaN; };
        if (t.guess !== undefined) {
            if (!Array.isArray(t.guess) || t.guess.length !== 3) found.bad(`The guess of '${id}' is three lengths: at best, most likely, at worst.`);
            else { const [a, m, b] = t.guess.map((v) => long(v, 'guess')); if (!(a <= m && m <= b)) found.bad(`The guess of '${id}' does not go from the best to the worst.`); }
        } else if (t.duration === undefined && !t.milestone) found.bad(`'${id}' has no duration.`);
        if (t.duration !== undefined) long(t.duration, 'duration');
        if (t.calendar !== undefined && !calendars.has(t.calendar)) found.bad(`'${id}' is worked by the calendar '${t.calendar}', which there is not; there are ${listed([...calendars])}.`);
        const early = found.time(t.notBefore, `The earliest start of '${id}'`, -Infinity), late = found.time(t.deadline, `The deadline of '${id}'`, Infinity);
        if (early > late) found.bad(`'${id}' is not to begin before ${t.notBefore}, and to be done by ${t.deadline}.`);
        if (late < start) found.bad(`'${id}' is to be done by ${t.deadline}, before the project begins.`);
        if (t.cost !== undefined) found.number(t.cost, `The cost of '${id}'`, { min: 0 });
        for (const raw of many(t.after)) {
            const l = linkOf(raw, by);
            if (!by.has(l.task)) found.bad(`'${id}' waits for '${l.task}', which is not among the tasks.`);
            else if (l.task === id) found.bad(`'${id}' waits for itself.`);
            if (!TYPES.includes(l.type)) found.bad(`'${id}' waits for '${l.task}' by '${l.type}'; the kinds are ${listed(TYPES)}.`);
            if (!lengthOf(l.lag, base)) found.bad(`The lag '${l.lag}' between '${l.task}' and '${id}' is not a length of time like 2d or 6eh.`);
        }
        for (const [what, n] of needsOf(t)) {
            found.number(n, `What '${id}' needs of '${what}'`, { min: 0 });
            if (people.has(what)) { const c = people.get(what).capacity ?? 1; if (n > c) found.bad(`'${id}' needs ${n} of '${what}', and there ${c === 1 ? 'is' : 'are'} ${c}.`); }
            else if (!skills.has(what)) found.bad(`'${id}' needs '${what}', which is neither a resource nor anyone's skill.`);
            else if (n > skills.get(what)) found.bad(`'${id}' needs ${n} who can do '${what}', and there ${skills.get(what) === 1 ? 'is' : 'are'} ${skills.get(what)}.`);
            else if (!Number.isInteger(n)) found.bad(`'${id}' needs ${n} people for '${what}'; people come whole.`);
        }
    }
    for (const r of problem.risks || []) {
        found.only(`The risk '${r.name}'`, r, ['name', 'chance', 'adds']);
        if (!(r.chance >= 0 && r.chance <= 1)) found.bad(`The chance of the risk '${r.name}' is '${r.chance}'; it is from 0 to 1.`);
        for (const [t, l] of Object.entries(r.adds || {})) { if (!by.has(t)) found.bad(`The risk '${r.name}' adds to '${t}', which is not among the tasks.`); if (!lengthOf(l, base)) found.bad(`The risk '${r.name}' adds '${l}', which is not a length of time.`); }
    }
    if (!found.problems.length) {
        const round = circleOf([...by.keys()], (id) => many(by.get(id).after).map((a) => linkOf(a, by).task));
        if (round) found.bad(`These tasks wait for each other in a circle: ${[...round, round[0]].join(' waits for ')}.`);
        const led = new Set([...by.values()].flatMap((t) => many(t.after).map((a) => linkOf(a, by).task)));
        const alone = [...by].filter(([id, t]) => !many(t.after).length && !led.has(id)).map(([id]) => id);
        if (alone.length && by.size > 2) found.note(`${listed(alone.map((a) => `'${a}'`))} ${alone.length > 1 ? 'wait' : 'waits'} for nothing and nothing waits for ${alone.length > 1 ? 'them' : 'it'}; is a dependency missing?`);
        const idle = [...people.keys()].filter((id) => ![...by.values()].some((t) => needsOf(t).some(([w]) => w === id || many(people.get(id).skills).includes(w))));
        if (idle.length) found.note(`No task needs ${listed(idle.map((a) => `'${a}'`))}.`);
    }
    return found.result;
}

/** [[what, how many]] of 'plumber', ['plumber', 'crane'] or { plumber: 2 }. */
export const needsOf = (task) => (!task.needs ? [] : typeof task.needs === 'object' && !Array.isArray(task.needs) ? Object.entries(task.needs) : many(task.needs).map((w) => [String(w), 1])).filter(([, n]) => n !== 0);

/** The ids of some circle of `next`, or null. */
function circleOf(ids, next) {
    const state = new Map(), way = [];
    const go = (id) => {
        if (state.get(id) === 2) return null;
        if (state.get(id) === 1) return way.slice(way.indexOf(id));
        state.set(id, 1); way.push(id);
        for (const n of next(id)) { const r = go(n); if (r) return r; }
        way.pop(); state.set(id, 2);
        return null;
    };
    for (const id of ids) { const r = go(id); if (r) return r; }
    return null;
}

/** The mean of three guesses, as PERT has it. */
export const meanOf = ([a, m, b]) => (a + 4 * m + b) / 6;

/** A project as arrays, a place for each task. */
export class Network {
    /** @param {Object} problem - already checked */
    constructor(problem) {
        const start = minuteOf(problem.start), cals = new Map([['always', new Calendar('always', start)], ['', new Calendar(problem.calendar, start)]]);
        for (const [k, c] of Object.entries(problem.calendars || {})) cals.set(k, new Calendar(c, start));
        this.problem = problem;
        this.calendar = cals.get('');
        this.tasks = problem.tasks;
        const n = this.n = this.tasks.length;
        this.ids = this.tasks.map(idOf); this.names = this.tasks.map(nameOf);
        this.at = new Map(this.ids.map((id, i) => [id, i]));
        this.start = this.calendar.next(start);
        this.cal = this.tasks.map((t) => cals.get(t.calendar ?? ''));
        const long = (v) => lengthOf(v, this.calendar).minutes;
        this.guess = this.tasks.map((t) => (t.guess ? t.guess.map(long) : null));
        // What it is planned with: its own duration, else the mean of the guesses.
        this.d = Float64Array.from(this.tasks, (t, i) => (t.duration !== undefined ? long(t.duration) : this.guess[i] ? Math.round(meanOf(this.guess[i])) : 0));
        this.release = Float64Array.from(this.tasks, (t) => Math.max(this.start, t.notBefore === undefined ? -Infinity : minuteOf(t.notBefore)));
        this.deadline = Float64Array.from(this.tasks, (t) => endOfDay(t.deadline));
        this.arcs = []; this.into = Array.from({ length: n }, () => []); this.outOf = Array.from({ length: n }, () => []);
        this.tasks.forEach((t, j) => {
            for (const raw of many(t.after)) {
                const l = linkOf(raw, this.at), { minutes, elapsed } = lengthOf(l.lag, this.calendar), arc = { i: this.at.get(l.task), j, type: l.type, lag: minutes, elapsed };
                this.arcs.push(arc); this.into[j].push(arc); this.outOf[arc.i].push(arc);
            }
        });
        this.order = this.sorted();
        /** What has begun already, or is told to be where it is: null, or { s, f }. */
        this.fixed = new Array(n).fill(null);
        // While tasks wait only for what is behind them, a plan can be built from the first start to the last.
        this.forwards = this.arcs.every((a) => (a.type === 'FS' || a.type === 'SS') && a.lag >= 0);
        const all = many(problem.resources);
        this.resources = all.map((r, k) => ({ k, id: idOf(r), name: nameOf(r), capacity: r.capacity ?? 1, skills: many(r.skills), rate: r.rate || 0, off: [...daysOf(r.off, { time: minuteOf, bad() {} }, '')].map((d) => [d * DAY, (d + 1) * DAY]) }));
        const place = new Map(this.resources.map((r) => [r.id, r.k]));
        /** For each task [{ k, amount }], and [{ skill, people, amount }] where several may do it. */
        this.uses = []; this.wants = [];
        for (const t of this.tasks) {
            const uses = [], wants = [];
            for (const [what, amount] of needsOf(t)) {
                if (place.has(what)) { uses.push({ k: place.get(what), amount }); continue; }
                const people = this.resources.filter((r) => r.skills.includes(what)).map((r) => r.k);
                if (people.length === amount) for (const k of people) uses.push({ k, amount: 1 }); else wants.push({ skill: what, people, amount });
            }
            this.uses.push(uses); this.wants.push(wants);
        }
        /** Whether someone is to be chosen for a task. */
        this.choice = this.wants.some((w) => w.length > 0);
    }

    sorted() {
        const left = Int32Array.from(this.into, (l) => l.length), out = [];
        for (let i = 0; i < this.n; i++) if (!left[i]) out.push(i);
        for (let k = 0; k < out.length; k++) for (const a of this.outOf[out[k]]) if (--left[a.j] === 0) out.push(a.j);
        return out;
    }

    // ---- one task on its calendar ----
    /** When j is done that begins at s, a time it is worked at. */
    finishOf(j, s, d = this.d[j]) { return d ? this.cal[j].endOf(this.cal[j].work(s) + d) : s; }
    /** The first start at x or later. */
    startFrom(j, x, d = this.d[j]) { return d ? this.cal[j].next(x) : x; }
    /** The first start with which it is done no sooner than y. */
    startToEnd(j, y, d = this.d[j]) { return d ? this.cal[j].startOf(Math.max(0, this.cal[j].work(y) - d)) : y; }
    /** The last start with which it is done by y. */
    lastStart(j, y, d = this.d[j]) { return d ? this.cal[j].startOf(Math.max(0, this.cal[j].work(y) - d)) : y; }

    // ---- lags, there and back ----
    later(a, x) { if (!a.lag) return x; if (a.elapsed) return x + a.lag; const c = this.cal[a.j]; return c.endOf(c.work(x) + a.lag); }
    sooner(a, y) { if (!a.lag) return y; if (a.elapsed) return y - a.lag; const c = this.cal[a.j]; return c.startOf(Math.max(0, c.work(y) - a.lag)); }

    /** The first start of j that what it waits for allows; `held` is told which arc says so. */
    earliest(j, S, F, d = this.d[j], from = this.release[j], held = null) {
        let x = this.startFrom(j, from, d);
        for (const a of this.into[j]) {
            const v = a.type === 'FS' ? this.startFrom(j, this.later(a, F[a.i]), d) : a.type === 'SS' ? this.startFrom(j, this.later(a, S[a.i]), d) : this.startToEnd(j, this.later(a, a.type === 'FF' ? F[a.i] : S[a.i]), d);
            if (v > x) { x = v; if (held) held.arc = a; } else if (v === x && held && !held.arc) held.arc = a;
        }
        return x;
    }
    /** The last start of i that what waits for it allows, when all is to be done by `end`. */
    latest(i, S, F, end, d = this.d[i]) {
        let x = this.lastStart(i, end, d);
        for (const a of this.outOf[i]) {
            // What has begun already did not wait for it.
            if (this.fixed[a.j]) continue;
            const c = this.cal[a.j], y = a.type === 'FS' || a.type === 'SS' ? this.sooner(a, S[a.j]) : this.sooner(a, this.d[a.j] ? c.startOf(c.work(F[a.j])) : F[a.j]);
            x = Math.min(x, a.type === 'FS' || a.type === 'FF' ? this.lastStart(i, y, d) : y);
        }
        return x;
    }

    /** The earliest times, as if there were enough of everything: { S, F, end }. `lift` holds starts back. */
    forward(d = this.d, lift = this.release) {
        const S = new Float64Array(this.n), F = new Float64Array(this.n);
        let end = this.start;
        for (const j of this.order) {
            const fix = this.fixed[j];
            S[j] = fix ? fix.s : this.earliest(j, S, F, d[j], lift[j]);
            F[j] = fix ? fix.f : this.finishOf(j, S[j], d[j]);
            end = Math.max(end, F[j]);
        }
        return { S, F, end };
    }
    /** The latest times with which all is done by `end`. */
    backward(end, cap = null) {
        const S = new Float64Array(this.n), F = new Float64Array(this.n);
        for (let k = this.n - 1; k >= 0; k--) {
            const i = this.order[k], fix = this.fixed[i];
            S[i] = fix ? fix.s : this.latest(i, S, F, cap ? Math.min(end, cap[i]) : end);
            F[i] = fix ? fix.f : this.d[i] ? this.finishOf(i, Math.max(S[i], this.start - DAY * 300)) : S[i];
        }
        return { S, F };
    }

    /**
     * The critical path: for each task its earliest and latest times, its total float (how far it
     * may slip before the end does) and free float (before anything else does), in working minutes.
     */
    critical() {
        const early = this.forward(), late = this.backward(early.end), { S, F } = early;
        const float = Float64Array.from(S, (s, i) => this.cal[i].work(Math.max(s, late.S[i])) - this.cal[i].work(s));
        const free = Float64Array.from(S, (s, i) => Math.max(0, this.cal[i].work(Math.max(s, this.latest(i, S, F, early.end))) - this.cal[i].work(s)));
        return { early, late, float, free, end: early.end };
    }

    /** Rules between tasks that times break, in sentences. */
    faults(S, F) {
        const out = [], q = (i) => `'${this.names[i]}'`;
        for (const a of this.arcs) {
            if (this.fixed[a.j]) continue;
            const c = this.cal[a.j], from = this.later(a, a.type === 'FS' || a.type === 'FF' ? F[a.i] : S[a.i]), starts = a.type === 'FS' || a.type === 'SS';
            const broken = starts ? S[a.j] < from : this.d[a.j] ? c.work(F[a.j]) < c.work(from) : F[a.j] < from;
            if (broken) out.push(`${q(a.j)} ${starts ? 'begins' : 'is done'} at ${stamp(starts ? S[a.j] : F[a.j])}, before ${q(a.i)} allows it (${a.type}).`);
        }
        for (let i = 0; i < this.n; i++) if (!this.fixed[i] && S[i] < this.release[i]) out.push(`${q(i)} begins at ${stamp(S[i])}, before it may.`);
        return out;
    }
}

/** A deadline without an hour is the end of that day. */
export const endOfDay = (text) => (text === undefined || text === null ? Infinity : minuteOf(text) + (typeof text === 'string' && !/\d[T ]\d/.test(text) ? DAY : 0));
