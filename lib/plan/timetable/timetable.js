// lib/plan/timetable/timetable.js: a school's week. Lessons get a day, a period and a room, so that
// nobody is in two places; then classes have no gaps, subjects are spread over the week, and
// teachers wait little. Found by annealing; what cannot be is proven by counting (clash.js).

import { Budget, Findings, count, dice, idOf, listed, many, nameOf, sum, upTo } from '../common.js';
import { gridPicture, toneOf } from '../draw.js';
import { clashOf } from '../clash.js';

const HARD = 100;
export const WEIGHTS = { classGap: 8, teacherGap: 1, twice: 6, late: 0.3, room: 1, change: 3 };
const PROBLEM = ['kind', 'name', 'days', 'periods', 'times', 'classes', 'teachers', 'rooms', 'lessons', 'weights', 'start', 'note'];
const LESSON = ['id', 'subject', 'class', 'teacher', 'count', 'length', 'room', 'fixed', 'spread', 'note'];
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** What is wrong with a timetable's problem, in sentences. */
export function checkTimetable(problem) {
    const f = new Findings(), days = problem.days || WEEK, periods = (d) => (typeof problem.periods === 'object' && problem.periods ? problem.periods[d] : problem.periods);
    f.only('The timetable', problem, PROBLEM);
    for (const d of days) f.number(periods(d), `The number of periods on ${d}`, { min: 1, whole: true });
    const classes = f.ids(problem.classes, 'class'), teachers = f.ids(problem.teachers, 'teacher'), rooms = f.ids(problem.rooms || [], 'room'), kinds = new Set([...rooms.values()].flatMap((r) => many(r.kind)));
    const slots = (list, where) => { for (const s of many(list)) { const m = /^([a-z]+)(?::(\d+)(?:-(\d+))?)?$/.exec(String(s)); if (!m || !days.includes(m[1])) f.bad(`${where} has '${s}'; write mon, mon:3 or mon:3-5.`); else if (m[2] && (+m[2] < 1 || +(m[3] || m[2]) > periods(m[1]))) f.bad(`${where} has '${s}', and ${m[1]} has ${periods(m[1])} periods.`); } };
    for (const [id, c] of classes) { f.only(`The class '${id}'`, c, ['id', 'name', 'size', 'room', 'off', 'note']); slots(c.off, `The time off of '${id}'`); if (c.room !== undefined && !rooms.has(c.room)) f.bad(`The class '${id}' is at home in '${c.room}', which is no room.`); }
    for (const [id, t] of teachers) { f.only(`The teacher '${id}'`, t, ['id', 'name', 'off', 'most', 'note']); slots(t.off, `The time off of '${id}'`); if (t.most !== undefined) f.number(t.most, `The most lessons a day of '${id}'`, { min: 1, whole: true }); }
    for (const [id, r] of rooms) f.only(`The room '${id}'`, r, ['id', 'name', 'kind', 'seats', 'off', 'note']);
    if (!many(problem.lessons).length) f.bad('There are no lessons.');
    for (const l of many(problem.lessons)) {
        const where = `${l.subject || 'A lesson'} of ${many(l.class).join(' and ') || 'nobody'}`;
        f.only(where, l, LESSON);
        if (!l.subject) f.bad(`${where} has no subject.`);
        if (!many(l.class).length) f.bad(`${where} has no class.`);
        for (const c of many(l.class)) if (!classes.has(c)) f.bad(`${where}: there is no class '${c}'.`);
        for (const t of many(l.teacher)) if (!teachers.has(t)) f.bad(`${where}: there is no teacher '${t}'.`);
        f.number(l.count, `How often a week ${where} is`, { min: 1, whole: true }); f.number(l.length, `The length of ${where}`, { min: 1, whole: true, instead: 1 });
        if (l.room !== undefined && !rooms.has(l.room) && !kinds.has(l.room)) f.bad(`${where} is in '${l.room}', which is neither a room nor a kind of room.`);
        slots(l.fixed, `${where}, fixed,`);
        if (many(l.fixed).length > (l.count || 0)) f.bad(`${where} has more fixed places than lessons.`);
        const size = sum(many(l.class), (c) => (classes.get(c) || {}).size || 0), may = [...rooms].filter(([id, r]) => l.room === undefined || id === l.room || many(r.kind).includes(l.room));
        if (rooms.size && size && may.length && !may.some(([, r]) => (r.seats ?? Infinity) >= size)) f.bad(`${where} are ${size}, and no room for it has so many seats.`);
    }
    for (const id of teachers.keys()) if (!many(problem.lessons).some((l) => many(l.teacher).includes(id))) f.note(`The teacher '${id}' has no lessons.`);
    return f.result;
}

/** The problem as arrays. A slot is a day and a period in one number; an event is one lesson or double lesson. */
class School {
    constructor(problem) {
        const p = this.problem = problem;
        this.days = p.days || WEEK; this.perDay = this.days.map((d) => (typeof p.periods === 'object' ? p.periods[d] : p.periods)); this.N = Math.max(...this.perDay); this.slots = this.days.length * this.N;
        this.weights = { ...WEIGHTS, ...p.weights };
        const read = (list) => { const o = new Uint8Array(this.slots); this.days.forEach((d, i) => { for (let k = this.perDay[i]; k < this.N; k++) o[i * this.N + k] = 1; }); for (const s of many(list)) for (const q of this.slotsOf(s)) o[q] = 1; return o; };
        const items = (l) => many(l).map((x, k) => ({ k, id: idOf(x), name: nameOf(x), off: read(x.off), most: x.most ?? Infinity, x }));
        this.classes = items(p.classes); this.teachers = items(p.teachers); this.rooms = items(p.rooms);
        const at = (l) => new Map(l.map((x) => [x.id, x.k])), C = at(this.classes), T = at(this.teachers);
        this.events = []; this.lessons = many(p.lessons).map((l, k) => {
            const cs = many(l.class).map((c) => C.get(c)), size = sum(cs, (c) => this.classes[c].x.size || 0), home = l.room === undefined && cs.length === 1 && this.classes[cs[0]].x.room;
            // A lesson that asks for no room may be in its class's own, or in one of the same kind.
            const kinds = home ? many(this.rooms.find((r) => r.id === home).x.kind) : [], like = (r) => (home ? r.id === home || many(r.x.kind).some((k) => kinds.includes(k)) : l.room === undefined || r.id === l.room || many(r.x.kind).includes(l.room));
            const rooms = this.rooms.filter((r) => like(r) && (r.x.seats ?? Infinity) >= size).map((r) => r.k);
            const lesson = { k, id: l.id ?? `${l.subject} ${many(l.class).join('+')}`, subject: l.subject, classes: cs, teachers: many(l.teacher).map((t) => T.get(t)), rooms, home: home ? this.rooms.findIndex((r) => r.id === home) : -1, count: l.count, length: l.length ?? 1, spread: l.spread !== false };
            const fixed = many(l.fixed).map((s) => this.slotsOf(s)[0]);
            for (let n = 0; n < l.count; n++) this.events.push({ e: this.events.length, l: lesson, n, fixed: fixed[n] ?? -1 });
            return lesson;
        });
        for (const ev of this.events) {
            const { length: len, teachers, classes } = ev.l;
            /** Where it may begin, as far as those who are there go. */
            ev.may = upTo(this.slots).filter((s) => (s % this.N) + len <= this.perDay[Math.floor(s / this.N)] && upTo(len).every((i) => teachers.every((t) => !this.teachers[t].off[s + i]) && classes.every((c) => !this.classes[c].off[s + i])));
            if (ev.fixed >= 0) ev.may = [ev.fixed];
        }
    }
    slotsOf(text) { const m = /^([a-z]+)(?::(\d+)(?:-(\d+))?)?$/.exec(String(text)), d = this.days.indexOf(m[1]); if (!m[2]) return upTo(this.perDay[d]).map((k) => d * this.N + k); const out = []; for (let k = +m[2]; k <= +(m[3] || m[2]); k++) out.push(d * this.N + k - 1); return out; }
    say(s) { return `${this.days[Math.floor(s / this.N)]} ${s % this.N + 1}`; }
}

/**
 * Finds a timetable.
 * @param {Object} problem - see README.md
 * @param {{time?: number, steps?: number, seed?: number, onProgress?: Function, keep?: Object}} [options] - `keep` is a timetable that was given out
 */
export function solveTimetable(problem, options = {}) {
    const f = new Findings(), checked = checkTimetable(problem);
    f.problems.push(...checked.problems); f.settle();
    const A = new School(problem), budget = new Budget(options), nowhere = A.events.filter((e) => !e.may.length || (A.rooms.length && !e.l.rooms.length));
    const was = options.keep ? wasOf(A, options.keep) : null, best = anneal(A, budget, options.seed ?? 1, was);
    return answerOf(A, best, { was, notes: checked.notes, budget, clash: best.hard ? findClash(A, nowhere) : null });
}

function wasOf(A, keep) {
    const by = new Map(), had = new Map();
    for (const l of keep.lessons) { if (!by.has(l.lesson)) by.set(l.lesson, []); by.get(l.lesson).push(l); }
    return A.events.map((ev) => { const n = had.get(ev.l.id) || 0, l = (by.get(ev.l.id) || [])[n]; had.set(ev.l.id, n + 1); return l ? { s: A.days.indexOf(l.day) * A.N + l.period - 1, r: A.rooms.findIndex((r) => r.id === l.room) } : null; });
}

function anneal(A, budget, seed, was) {
    const { events, N, slots, weights: W, classes, teachers, rooms } = A, roll = dice(seed), pick = (l) => l[Math.floor(roll() * l.length)], table = (l) => l.map(() => new Int16Array(slots));
    const at = { c: table(classes), t: table(teachers), r: table(rooms) }, S = new Int32Array(events.length).fill(-1), R = new Int32Array(events.length).fill(-1), per = new Int16Array(A.lessons.length * A.days.length);
    // Which events are where, to be found quickly when their place is wanted.
    const day = (s) => Math.floor(s / N), D = A.days.length;
    const twiceOf = (l, d) => { const n = per[l.k * D + d]; return l.spread && n > 1 ? (n - 1) * W.twice * (l.count > D ? 0.3 : 1) : 0; };
    // What a class's or a teacher's day costs: places taken twice, gaps, late hours, too many lessons.
    const dayCost = (o, off, d, gap, most, late) => {
        let first = -1, last = -1, n = 0, twice = 0, wait = 0;
        for (let k = 0; k < N; k++) { const v = o[d * N + k]; if (!v) continue; if (first < 0) first = k; else wait += k - last - 1; last = k; n++; twice += v - 1; if (off[d * N + k]) twice += v; }
        return HARD * (twice + Math.max(0, n - most)) + gap * wait + (late && n ? late * (first + last) : 0);
    };
    const costC = (c, d) => dayCost(at.c[c], classes[c].off, d, W.classGap, Infinity, W.late), costT = (t, d) => dayCost(at.t[t], teachers[t].off, d, W.teacherGap, teachers[t].most, 0);
    const own = (e) => { const l = events[e].l; return (l.home >= 0 && R[e] !== l.home ? W.room * l.length : 0) + (rooms.length && R[e] < 0 ? HARD * l.length : 0) + (was && was[e] && was[e].s >= 0 ? (S[e] !== was[e].s ? W.change : 0) + (R[e] !== was[e].r ? W.change / 3 : 0) : 0); };
    const set = (e, by) => { const { l } = events[e]; for (let i = 0; i < l.length; i++) { const s = S[e] + i; for (const c of l.classes) at.c[c][s] += by; for (const t of l.teachers) at.t[t][s] += by; if (R[e] >= 0) at.r[R[e]][s] += by; } per[l.k * D + day(S[e])] += by; };
    /** What an event that has its room adds to what rooms cost: one for each slot where it is not alone. */
    const roomCost = (e) => { if (R[e] < 0) return 0; let n = 0; const o = at.r[R[e]], off = rooms[R[e]].off; for (let i = 0; i < events[e].l.length; i++) n += (o[S[e] + i] > 1 ? 1 : 0) + (off[S[e] + i] ? 1 : 0); return HARD * n; };
    /** What hangs on the days given, for the events given. */
    const about = (list, days) => {
        const cs = new Set(), ts = new Set(), ls = new Set();
        for (const e of list) { const { l } = events[e]; l.classes.forEach((c) => cs.add(c)); l.teachers.forEach((t) => ts.add(t)); ls.add(l); }
        let v = 0;
        for (const d of days) { for (const c of cs) v += costC(c, d); for (const t of ts) v += costT(t, d); for (const l of ls) v += twiceOf(l, d); }
        for (const e of list) v += own(e);
        return v;
    };
    // Rooms are counted by the slots an event takes or leaves, the rest by days.
    const change = (moves, heat) => {
        const list = moves.map((m) => m[0]), old = list.map((e) => [S[e], R[e]]), days = [...new Set([...list.map((e) => day(S[e])), ...moves.map((m) => day(m[1]))])];
        let diff = -about(list, days);
        for (const e of list) { diff -= roomCost(e); set(e, -1); }
        moves.forEach(([e, s, r]) => { S[e] = s; R[e] = r; });
        for (const e of list) { set(e, 1); diff += roomCost(e); }
        diff += about(list, days);
        if (diff <= 0 || roll() < Math.exp(-diff / heat)) { cost += diff; return true; }
        for (const e of list) set(e, -1);
        list.forEach((e, i) => { [S[e], R[e]] = old[i]; });
        for (const e of list) set(e, 1);
        return false;
    };
    const roomFor = (e, s) => {
        const { l } = events[e];
        if (!rooms.length || !l.rooms.length) return -1;
        const free = (r) => upTo(l.length).every((i) => !rooms[r].off[s + i] && at.r[r][s + i] - (R[e] === r && s + i >= S[e] && s + i < S[e] + l.length ? 1 : 0) === 0);
        if (l.home >= 0 && l.rooms.includes(l.home) && free(l.home)) return l.home;
        const open = l.rooms.filter(free);
        return open.length ? pick(open) : pick(l.rooms);
    };
    const total = () => { let v = 0; for (let d = 0; d < D; d++) { classes.forEach((_, c) => { v += costC(c, d); }); teachers.forEach((_, t) => { v += costT(t, d); }); for (const l of A.lessons) v += twiceOf(l, d); } rooms.forEach((r, k) => { for (let s = 0; s < slots; s++) v += HARD * (Math.max(0, at.r[k][s] - 1) + (at.r[k][s] && r.off[s] ? at.r[k][s] : 0)); }); events.forEach((_, e) => { v += own(e); }); return v; };

    // The hardest to place first, each where it costs least.
    let cost = 0;
    const order = upTo(events.length).sort((a, b) => events[a].may.length - events[b].may.length || events[b].l.length - events[a].l.length);
    for (const e of order) {
        const { may, l } = events[e], w = was && was[e];
        let least = Infinity, place = null;
        const where = w && w.s >= 0 && may.includes(w.s) ? [w.s] : may.length ? may : upTo(slots).filter((s) => (s % N) + l.length <= N);
        for (const s of where) { S[e] = s; R[e] = -1; R[e] = w && w.s === s && l.rooms.includes(w.r) ? w.r : roomFor(e, s); const before = about([e], [day(s)]); set(e, 1); const v = about([e], [day(s)]) - before + own(e) + roomCost(e) + roll() * 0.1; set(e, -1); if (v < least) { least = v; place = [s, R[e]]; } }
        [S[e], R[e]] = place; set(e, 1);
    }
    cost = total();
    let best = { cost, S: S.slice(), R: R.slice() };
    const loose = upTo(events.length).filter((e) => events[e].may.length > 1 || events[e].l.rooms.length > 1);
    const inClass = classes.map((_, c) => loose.filter((e) => events[e].l.classes.includes(c)));
    for (let round1 = 0; round1 < 3 && loose.length && best.cost > 1e-9; round1++) {
        const part = budget.part(1 / (3 - round1)), hot = was ? 4 : [40, 12, 5][round1];
        if (round1) { events.forEach((_, e) => set(e, -1)); S.set(best.S); R.set(best.R); events.forEach((_, e) => set(e, 1)); cost = total(); }
        let heat = hot;
        for (let k = 0; !part.spend(1) && best.cost > 1e-9; k++) {
            if (k % 256 === 0) { heat = hot * (0.2 / hot) ** (1 - part.left); budget.tell({ value: best.cost, bound: 0, stage: best.cost >= HARD ? 'nobody in two places' : 'gaps and spreading' }); }
            const e = pick(loose), ev = events[e], s = pick(ev.may.length ? ev.may : [S[e]]);
            if (roll() < 0.6) change([[e, s, roomFor(e, s)]], heat);
            else {
                // Changed for what the class has there.
                const other = inClass[pick(ev.l.classes)].filter((o) => o !== e && S[o] < s + ev.l.length && S[o] + events[o].l.length > s);
                if (!other.length || !other.every((o) => events[o].l.length === ev.l.length && S[o] === s && events[o].may.includes(S[e]))) { change([[e, s, roomFor(e, s)]], heat); continue; }
                const was1 = S[e], moves = [[e, s, roomFor(e, s)], ...other.map((o) => [o, was1, roomFor(o, was1)])];
                change(moves, heat);
            }
            if (cost < best.cost - 1e-7) best = { cost, S: S.slice(), R: R.slice() };
        }
    }
    // Counted anew, hard rules by themselves.
    events.forEach((_, e) => set(e, -1)); S.set(best.S); R.set(best.R); events.forEach((_, e) => set(e, 1));
    best.cost = total(); best.hard = clashesOf(A, best).length;
    return best;
}

/** Who is in two places, or where they cannot be, in sentences. */
function clashesOf(A, { S, R }) {
    const out = [], seen = new Map(), what = (e) => `${A.events[e].l.subject} of ${A.events[e].l.classes.map((c) => A.classes[c].name).join(' and ')}`;
    A.events.forEach(({ l }, e) => {
        for (let i = 0; i < l.length; i++) {
            const s = S[e] + i;
            for (const [kind, list, all] of [['class', l.classes, A.classes], ['teacher', l.teachers, A.teachers], ['room', R[e] >= 0 ? [R[e]] : [], A.rooms]]) for (const k of list) {
                const key = `${kind} ${k} ${s}`, had = seen.get(key);
                if (had !== undefined) out.push(`${all[k].name} has ${what(had)} and ${what(e)} on ${A.say(s)}.`); else seen.set(key, e);
                if (all[k].off[s]) out.push(`${all[k].name} cannot on ${A.say(s)}, and has ${what(e)}.`);
            }
        }
        if (A.rooms.length && R[e] < 0) out.push(`There is no room for ${what(e)}.`);
    });
    A.teachers.forEach((t) => A.days.forEach((d, i) => { const n = sum(upTo(A.N), (k) => (seen.has(`teacher ${t.k} ${i * A.N + k}`) ? 1 : 0)); if (n > t.most) out.push(`${t.name} has ${n} lessons on ${d}, over ${t.most}.`); }));
    return out;
}

/** Whose lessons cannot be laid out at all: one teacher's, one class's or one kind of room's, then all together where they are few. */
function findClash(A, nowhere) {
    if (nowhere.length) { const l = nowhere[0].l; return { proven: true, say: `${l.subject} of ${l.classes.map((c) => A.classes[c].name).join(' and ')} can be nowhere: ${l.rooms.length || !A.rooms.length ? 'there is no time at which all who belong to it can' : 'no room is right for it'}.`, rules: [], options: [] }; }
    const rowsFor = (lessons) => {
        const rows = {}, about = new Map(), x = (l, s) => `x ${l.k} ${s}`, mine = new Set(lessons), add = (name, row, text) => { if (Object.keys(row[0]).length) { rows[name] = row; about.set(name, text); } };
        const free = (l) => upTo(A.slots).filter((s) => s % A.N < A.perDay[Math.floor(s / A.N)] && l.teachers.every((t) => !A.teachers[t].off[s]) && l.classes.every((c) => !A.classes[c].off[s]));
        const slots = new Map(lessons.map((l) => [l, new Set(free(l))]));
        for (const l of lessons) add(`all ${l.k}`, [Object.fromEntries([...slots.get(l)].map((s) => [x(l, s), 1])), '>=', l.count * l.length], `${l.count * l.length} periods of ${l.subject} for ${l.classes.map((c) => A.classes[c].name).join(' and ')}, at one of ${slots.get(l).size} times`);
        const kinds = new Map();
        for (const l of lessons) if (A.rooms.length) { const key = l.rooms.join(); if (!kinds.has(key)) kinds.set(key, l.rooms); }
        for (let s = 0; s < A.slots; s++) {
            for (const [kind, all] of [['classes', A.classes], ['teachers', A.teachers]]) for (const q of all) { const l = A.lessons.filter((v) => mine.has(v) && v[kind].includes(q.k) && slots.get(v).has(s)); if (l.length > 1) add(`${kind} ${q.k} ${s}`, [Object.fromEntries(l.map((v) => [x(v, s), 1])), '<=', 1], `${q.name} has one lesson at a time`); }
            for (const [key, set] of kinds) { const l = lessons.filter((v) => slots.get(v).has(s) && v.rooms.every((r) => set.includes(r))), open = set.filter((r) => !A.rooms[r].off[s]).length; if (l.length > open) add(`rooms ${key} ${s}`, [Object.fromEntries(l.map((v) => [x(v, s), 1])), '<=', open], `${listed(set.map((r) => A.rooms[r].name))} ${set.length > 1 ? 'are' : 'is'} all the room there is for it`); }
        }
        for (const t of A.teachers) if (t.most < Infinity) A.days.forEach((d, i) => { const o = {}; for (const l of lessons) if (l.teachers.includes(t.k)) for (const s of slots.get(l)) if (Math.floor(s / A.N) === i) o[x(l, s)] = 1; add(`most ${t.k} ${i}`, [o, '<=', t.most], `${t.name} has ${t.most} lessons a day at most`); });
        return { rows, about };
    };
    const groups = [...A.teachers.map((t) => A.lessons.filter((l) => l.teachers.includes(t.k))), ...A.classes.map((c) => A.lessons.filter((l) => l.classes.includes(c.k)))], kinds = new Map(A.lessons.map((l) => [l.rooms.join(), l.rooms]));
    if (A.rooms.length) for (const set of kinds.values()) groups.push(A.lessons.filter((l) => l.rooms.every((r) => set.includes(r))));
    groups.push(A.lessons);
    for (const g of groups) {
        if (!g.length || g.length * A.slots > 1500) continue;
        const { rows, about } = rowsFor(g), names = clashOf(rows, { first: (n) => (n.startsWith('all') ? 1 : 0) });
        if (!names) continue;
        const rules = [...new Set(names.map((n) => about.get(n)))], options = [...new Set(names.map((n) => (n.startsWith('all') ? 'fewer lessons, or another teacher for some' : n.startsWith('rooms') ? 'one more room of that kind' : n.startsWith('most') ? 'one lesson more a day' : 'more times at which they can')))];
        return { proven: true, rules: rules.map((text) => ({ text })), options, say: `These cannot all hold together: ${rules.join('; ')}. To give up, one of: ${options.join('; ')}.` };
    }
    return null;
}

function answerOf(A, best, { was, notes, budget, clash }) {
    const { S, R } = best, faults = clashesOf(A, best), lessons = A.events.map(({ l, n }, e) => ({
        lesson: l.id, n, subject: l.subject, classes: l.classes.map((c) => A.classes[c].id), teachers: l.teachers.map((t) => A.teachers[t].id), room: R[e] >= 0 ? A.rooms[R[e]].id : null, day: A.days[Math.floor(S[e] / A.N)], period: (S[e] % A.N) + 1, length: l.length,
    }));
    const gaps = (list, kind) => list.map((q) => { let wait = 0; A.days.forEach((_, d) => { const p = []; A.events.forEach(({ l }, e) => { if (l[kind].includes(q.k) && Math.floor(S[e] / A.N) === d) for (let i = 0; i < l.length; i++) p.push(S[e] % A.N + i); }); const u = new Set(p); if (u.size) wait += Math.max(...u) - Math.min(...u) + 1 - u.size; }); return { id: q.id, name: q.name, gaps: wait }; });
    const classGaps = gaps(A.classes, 'classes'), teacherGaps = gaps(A.teachers, 'teachers'), cg = sum(classGaps, (g) => g.gaps), tg = sum(teacherGaps, (g) => g.gaps), twice = [];
    for (const l of A.lessons) if (l.spread) A.days.forEach((d, i) => { const n = A.events.filter((ev) => ev.l === l && Math.floor(S[ev.e] / A.N) === i).length; if (n > 1) twice.push(`${l.subject} of ${l.classes.map((c) => A.classes[c].name).join(' and ')} on ${dayName(d)}`); });
    const why = [], free = !faults.length;
    why.push(free ? `All ${lessons.length} lessons have a place, and nobody is in two.` : faults.slice(0, 8).join(' '));
    if (clash) why.push(clash.say);
    why.push(cg ? `Classes have ${count(cg, 'gap')}: ${listed(classGaps.filter((g) => g.gaps).map((g) => `${g.name} ${g.gaps}`))}.` : 'No class has a gap.', tg ? `Teachers wait ${count(tg, 'period')} between lessons in all, most of them ${teacherGaps.reduce((m, g) => (g.gaps > m.gaps ? g : m)).name}.` : 'No teacher waits between lessons.');
    if (twice.length) why.push(`More than once a day: ${listed(twice)}.`);
    const full = A.teachers.map((t) => ({ name: t.name, share: sum(A.lessons, (l) => (l.teachers.includes(t.k) ? l.count * l.length : 0)) / Math.max(1, t.off.length - sum(Array.from(t.off))) })).sort((a, b) => b.share - a.share)[0];
    if (full && full.share > 0.75) why.push(`What binds most is ${full.name}, who teaches at ${Math.round(full.share * 100)} % of the times there are.`);
    const plain = free && !cg && !tg && !twice.length;
    const answer = {
        kind: 'timetable', name: A.problem.name || 'Timetable', status: free ? (plain ? 'best' : 'good') : clash ? 'impossible' : 'broken', days: A.days, periods: A.perDay, times: A.problem.times || null, lessons,
        classes: A.classes.map(({ id, name }) => ({ id, name })), teachers: A.teachers.map(({ id, name }) => ({ id, name })), rooms: A.rooms.map(({ id, name }) => ({ id, name })), gaps: { classes: classGaps, teachers: teacherGaps }, twice, clash, busiest: full ? { name: full.name, share: full.share } : null,
        quality: { value: best.cost, bound: free ? 0 : null, gap: null, proven: plain, sentence: free ? (plain ? 'No class or teacher waits and every subject is spread over the week: nothing that is asked for is missing.' : `Every rule holds. ${count(cg, 'gap')} of classes, ${tg} of teachers and ${count(twice.length, 'subject')} twice a day are left; whether fewer are possible is not known.`) : clash ? 'No timetable keeps all the rules; that is proven. This one breaks as few as could be found.' : 'No timetable was found that keeps all the rules. That there is none is not proven: more time may find one.' },
        why, faults, notes, seconds: (Date.now() - budget.begun) / 1000,
    };
    if (was) {
        const moved = lessons.filter((l, e) => was[e] && was[e].s !== S[e]), rooms = lessons.filter((l, e) => was[e] && was[e].s === S[e] && was[e].r !== R[e]);
        answer.changed = { moved: moved.map((l) => ({ lesson: l.lesson, to: `${l.day} ${l.period}` })), rooms: rooms.map((l) => ({ lesson: l.lesson, room: l.room })), say: `${count(moved.length, 'lesson')} of ${lessons.length} ${moved.length === 1 ? 'is' : 'are'} at another time${rooms.length ? ` and ${rooms.length} in another room` : ''}${moved.length ? `: ${listed(moved.map((l) => `${l.lesson} to ${l.day} ${l.period}`))}` : ''}.` };
    }
    return answer;
}

/** A day as it is headed: Monday for mon, and one with a name of its own as it is. */
const dayName = (d) => ({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' })[d] || d;

/** The week of one class, teacher or room; without `of`, all classes under each other. */
export function timetablePicture(answer, { of = null, title } = {}) {
    const subjects = [...new Set(answer.lessons.map((l) => l.subject))].sort(), tone = (s) => toneOf(subjects.indexOf(s)), N = Math.max(...answer.periods), name = (kind, id) => (answer[kind].find((x) => x.id === id) || { name: id }).name;
    const is = (l, id) => l.classes.includes(id) || l.teachers.includes(id) || l.room === id;
    const cellOf = (l, id) => (!l ? null : { text: `${l.subject}\n${[...(l.classes.includes(id) ? l.teachers.map((t) => name('teachers', t)) : l.classes.map((c) => name('classes', c))), l.room && l.room !== id ? name('rooms', l.room) : ''].filter(Boolean).join(' ')}`, fill: tone(l.subject)[0], edge: tone(l.subject)[1] });
    const when = (k) => (answer.times && answer.times[k] ? [answer.times[k]].flat().join('-') : '');
    if (of !== null) {
        const mine = answer.lessons.filter((l) => is(l, of)), who = [...answer.classes, ...answer.teachers, ...answer.rooms].find((x) => x.id === of);
        return gridPicture({ title: title || `${answer.name}: ${who ? who.name : of}`, columns: answer.days.map((d) => ({ text: dayName(d) })), side: 90, cell: 118, high: 38, rows: upTo(N).map((k) => ({ text: `${k + 1}   ${when(k)}`, cells: answer.days.map((d) => cellOf(mine.find((l) => l.day === d && l.period <= k + 1 && l.period + l.length > k + 1), of)) })) });
    }
    const columns = answer.days.flatMap((d, i) => upTo(answer.periods[i]).map((k) => ({ text: String(k + 1), day: d, k, shade: i % 2 === 1 })));
    return gridPicture({ title: title || answer.name, lines: [], groups: answer.days.map((d, i) => ({ text: dayName(d), count: answer.periods[i] })), columns, side: 70, cell: 44, high: 34, rows: answer.classes.map((c) => ({ text: c.name, weight: 600, cells: columns.map((q) => cellOf(answer.lessons.find((l) => l.classes.includes(c.id) && l.day === q.day && l.period <= q.k + 1 && l.period + l.length > q.k + 1), c.id)) })) });
}
