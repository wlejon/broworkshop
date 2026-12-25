// lib/plan/roster/model.js: people, shifts and needs read into arrays; what a roster costs, rule by
// rule; and the same rules as rows of a linear program, for bounds and for finding what clashes.

import { DAY, Findings, count, dateOf, daysOf, idOf, listed, many, minuteOf, nameOf, round, sayDay, sayHour, upTo, weekdayOf } from '../common.js';
import { weekdays } from '../calendar.js';

export const HARD = 200;  // what a broken hard rule weighs; all wishes of one day weigh less
export const WEIGHTS = { hours: 2, wish: 4, weekend: 3, night: 3, alone: 2, extra: 0.5, change: 6 };
const RULES = { rest: 11, inRow: 6, hoursInWeek: 48, weekends: null, nightsInRow: 4, freeAfterNights: 0 };
const PROBLEM = ['kind', 'name', 'start', 'days', 'shifts', 'needs', 'people', 'rules', 'weights', 'within', 'note'];
const PERSON = ['id', 'name', 'skills', 'hours', 'shifts', 'off', 'wishes', 'fixed', 'before', 'rules', 'note'];

/** What is wrong with a roster's problem, in sentences. */
export function checkRoster(problem) {
    const f = new Findings();
    f.only('The roster', problem, PROBLEM);
    const start = f.time(problem.start, 'The start', NaN);
    if (problem.start === undefined) f.bad('The roster has no start; write start: \'2026-03-02\'.');
    f.number(problem.days, 'How many days it has', { min: 1, whole: true });
    const shifts = f.ids(problem.shifts, 'shift'), people = f.ids(problem.people, 'person'), skills = new Set();
    for (const [id, s] of shifts) {
        f.only(`The shift '${id}'`, s, ['id', 'name', 'short', 'from', 'to', 'hours', 'days', 'night', 'color']);
        f.hour(s.from, `The start of '${id}'`, NaN); f.hour(s.to, `The end of '${id}'`, NaN);
        if (s.from === undefined || s.to === undefined) f.bad(`The shift '${id}' needs from and to.`);
        if (s.hours !== undefined) f.number(s.hours, `The hours of '${id}'`, { min: 0 });
        if (s.days !== undefined && !weekdays(s.days)) f.bad(`The shift '${id}' is on '${s.days}'; write mon-fri.`);
    }
    const rules = (r, where) => { f.only(where, r, Object.keys(RULES)); for (const [k, v] of Object.entries(r)) if (v !== null) f.number(v, `The rule ${k} in ${where}`, { min: 0 }); };
    rules(problem.rules || {}, 'The rules');
    f.only('The weights', problem.weights || {}, Object.keys(WEIGHTS));
    const end = start + (problem.days || 0) * DAY, within = (d) => d * DAY >= start && d * DAY < end;
    for (const [id, p] of people) {
        const q = `'${id}'`;
        f.only(q, p, PERSON);
        for (const s of many(p.skills)) skills.add(s);
        if (p.hours !== undefined) f.number(p.hours, `The hours a week of ${q}`, { min: 0 });
        for (const s of many(p.shifts)) if (!shifts.has(s)) f.bad(`${q} does the shift '${s}', which there is not; there are ${listed([...shifts.keys()])}.`);
        for (const s of many(p.before)) if (s && !shifts.has(s)) f.bad(`${q} did '${s}' before, which is no shift.`);
        const off = daysOf(p.off, f, `A day off of ${q}`);
        if (p.off && off.size && ![...off].some(within)) f.note(`The days off of ${q} are all outside the roster.`);
        for (const w of many(p.wishes)) {
            f.only(`A wish of ${q}`, w, ['on', 'want', 'weight', 'note']);
            daysOf(w.on, f, `A wish of ${q}`);
            if (w.want !== 'off' && w.want !== 'work' && !shifts.has(w.want)) f.bad(`${q} wishes for '${w.want}'; it is off, work or a shift.`);
        }
        for (const [d, s] of Object.entries(p.fixed || {})) {
            const day = f.time(d, `A fixed day of ${q}`, NaN);
            if (s !== null && !shifts.has(s)) f.bad(`${q} is fixed on '${s}' on ${d}, which is no shift.`);
            if (s !== null && off.has(Math.floor(day / DAY))) f.bad(`${q} is off on ${d}, and fixed on '${s}' that day.`);
        }
        rules(p.rules || {}, `The rules of ${q}`);
    }
    if (!many(problem.needs).length) f.bad('The roster has no needs; write needs: [{ shift: \'early\', count: 2 }] or [{ from: \'10:00\', to: \'14:00\', count: 3 }].');
    for (const n of many(problem.needs)) {
        const where = `The need for ${n.count} ${n.shift ? `on '${n.shift}'` : `from ${n.from} to ${n.to}`}`;
        f.only(where, n, ['shift', 'from', 'to', 'days', 'dates', 'count', 'most', 'skill']);
        f.number(n.count, `The count of a need`, { min: 0, whole: true });
        if (n.most !== undefined && !(n.most >= n.count)) f.bad(`${where} allows ${n.most} at most.`);
        if (n.shift !== undefined) { if (!shifts.has(n.shift)) f.bad(`${where} names a shift there is not.`); } else if (!(f.hour(n.from, where, NaN) < f.hour(n.to, where, NaN))) f.bad(`${where} has no span of hours.`);
        if (n.days !== undefined && !weekdays(n.days)) f.bad(`${where} is on '${n.days}'; write mon-fri.`);
        if (n.dates !== undefined) daysOf(n.dates, f, where);
        if (n.skill !== undefined && !skills.has(n.skill)) f.bad(`${where} asks for '${n.skill}', which nobody can do.`);
    }
    return f.result;
}

const lengthOf = (s) => { const a = 60 * +s.from.split(':')[0] + +s.from.split(':')[1]; let b = 60 * +s.to.split(':')[0] + +s.to.split(':')[1]; if (b <= a) b += DAY; return [a, b]; };

/** The problem as arrays: person p, day d from 0, shift s, -1 for a free day. */
export class Roster {
    constructor(problem) {
        this.problem = problem;
        this.d0 = Math.floor(minuteOf(problem.start) / DAY); this.D = problem.days;
        this.shifts = problem.shifts.map((s, k) => {
            const [from, to] = lengthOf(s);
            return { k, id: idOf(s), name: nameOf(s), short: s.short || nameOf(s).slice(0, 1).toUpperCase(), from, to, hours: s.hours ?? (to - from) / 60, night: s.night ?? to > DAY + 240, on: s.days === undefined ? null : weekdays(s.days) };
        });
        const S = this.S = this.shifts.length, at = this.shiftAt = new Map(this.shifts.map((s) => [s.id, s.k])), { d0, D } = this;
        this.weights = { ...WEIGHTS, ...problem.weights }; this.within = problem.within ?? 4;
        this.weekday = upTo(D).map((d) => weekdayOf((d0 + d) * DAY)); this.dates = upTo(D).map((d) => dateOf((d0 + d) * DAY));
        // Weeks from Monday on, and the weekends that lie in the roster.
        this.week = this.weekday.map((w, d) => Math.floor((d0 + d + 3) / 7) - Math.floor((d0 + 3) / 7)); this.weeks = this.week[D - 1] + 1;
        this.weekend = this.weekday.map((w, d) => (w >= 5 ? this.week[d] : -1));
        this.weekendDays = upTo(this.weeks).map((k) => upTo(D).filter((d) => this.weekend[d] === k)).filter((l) => l.length);
        // Which shift may follow which on the next day.
        const all = { ...RULES, ...problem.rules };
        this.people = problem.people.map((p, k) => {
            const rules = { ...all, ...p.rules }, off = daysOf(p.off, new Findings(), ''), may = p.shifts === undefined ? null : new Set(many(p.shifts).map((s) => at.get(s)));
            const isOff = Uint8Array.from({ length: D }, (_, d) => (off.has(d0 + d) ? 1 : 0)), there = D - isOff.reduce((a, b) => a + b, 0);
            const fixed = new Int8Array(D).fill(-2), wish = Array.from({ length: D }, () => []);
            for (const [day, s] of Object.entries(p.fixed || {})) { const d = Math.floor(minuteOf(day) / DAY) - d0; if (d >= 0 && d < D) fixed[d] = s === null ? -1 : at.get(s); }
            for (const w of many(p.wishes)) for (const day of daysOf(w.on, new Findings(), '')) { const d = day - d0; if (d >= 0 && d < D) wish[d].push({ want: w.want === 'off' ? -1 : w.want === 'work' ? -3 : at.get(w.want), weight: w.weight ?? 1 }); }
            return {
                k, id: idOf(p), name: nameOf(p), skills: new Set(many(p.skills)), rules, off: isOff, fixed, wish, contract: p.hours, may,
                // What the contract asks of the days one is there.
                target: p.hours === undefined ? null : (p.hours * there) / 7, weight: p.hours ?? 40, there,
                before: many(p.before).map((s) => (s ? at.get(s) : -1)),
                clash: this.shifts.map((a) => this.shifts.map((b) => (b.from + DAY - a.to < rules.rest * 60 - 1e-6 ? 1 : 0))),
            };
        });
        this.P = this.people.length;
        this.can = (p, d, s) => { const q = this.people[p], sh = this.shifts[s]; return !q.off[d] && (!q.may || q.may.has(s)) && (!sh.on || sh.on.has(this.weekday[d])); };
        this.needs = this.needsOf();
        /** For each day and shift, the needs it helps with. */
        this.helps = upTo(D * S).map(() => []);
        this.needs.forEach((n, i) => { for (const [d, s] of n.by) this.helps[d * S + s].push(i); });
        this.suits = this.needs.map((n) => Uint8Array.from(this.people, (p) => (n.skill === undefined || p.skills.has(n.skill) ? 1 : 0)));
        // What a fair part of weekends and nights is: by the hours of the contract and the days one is there.
        const fair = (days) => { const whole = this.people.reduce((s, p) => s + p.weight * p.there, 0) || 1; return this.people.map((p) => (days * p.weight * p.there) / whole); };
        const asked = (test) => { let n = 0; for (const q of this.needs) if (q.shift !== undefined && q.skill === undefined && test(q)) n += q.count; return n; };
        this.fairWeekend = fair(asked((q) => this.weekday[q.day] >= 5) || this.needs.filter((q) => this.weekday[q.day] >= 5).reduce((m, q) => Math.max(m, q.count), 0) * this.weekendDays.flat().length);
        const nightly = this.people.map((p) => !p.may || [...p.may].some((s) => this.shifts[s].night)), nights = asked((q) => this.shifts[q.shift].night), able = this.people.reduce((s, p, i) => s + (nightly[i] ? p.weight * p.there : 0), 0) || 1;
        this.fairNight = this.people.map((p, i) => (nightly[i] ? (nights * p.weight * p.there) / able : 0));
        // Where nobody has a contract the hours are shared evenly too, as near as half a shift allows.
        const hours = this.needs.reduce((s, q) => s + (q.shift !== undefined && q.skill === undefined ? q.count * this.shifts[q.shift].hours : 0), 0);
        this.fairHours = hours && this.people.every((p) => p.target === null) ? fair(hours) : null;
        this.near = Math.max(this.within, ...this.shifts.map((s) => s.hours / 2));
    }

    needsOf() {
        const out = [], { D, S, shifts } = this;
        for (const n of many(this.problem.needs)) {
            const on = n.days === undefined ? null : weekdays(n.days), dates = n.dates === undefined ? null : daysOf(n.dates, new Findings(), '');
            for (let d = 0; d < D; d++) {
                if ((on && !on.has(this.weekday[d])) || (dates && !dates.has(this.d0 + d))) continue;
                const base = { day: d, count: n.count, most: n.most ?? Infinity, skill: n.skill }, skill = n.skill === undefined ? '' : ` who can do ${n.skill}`;
                if (n.shift !== undefined) { const s = this.shiftAt.get(n.shift); out.push({ ...base, shift: s, by: [[d, s]], text: `${n.count}${skill} on ${shifts[s].name}` }); continue; }
                // By the hour: between two changes of shift the same people are there.
                const [a, b] = lengthOf(n), cuts = new Set([a, b]);
                for (let s = 0; s < S; s++) for (const o of [-DAY, 0, DAY]) for (const t of [shifts[s].from + o, shifts[s].to + o]) if (t > a && t < b) cuts.add(t);
                const list = [...cuts].sort((x, y) => x - y), had = new Set();
                for (let i = 1; i < list.length; i++) {
                    const by = [];
                    for (let s = 0; s < S; s++) for (const o of [-1, 0, 1]) if (d + o >= 0 && d + o < D && shifts[s].from + o * DAY <= list[i - 1] && shifts[s].to + o * DAY >= list[i]) by.push([d + o, s]);
                    const key = by.join(';');
                    // On the first morning those of the night before are not in this roster.
                    if (had.has(key) || (d === 0 && !by.length)) continue;
                    had.add(key); out.push({ ...base, by, text: `${n.count}${skill} from ${sayHour(list[i - 1])} to ${sayHour(list[i])}` });
                }
            }
        }
        return out;
    }

    say(d) { return sayDay((this.d0 + d) * DAY); }

    /**
     * What a person's days cost. `row` has a shift for each day. With `tell` each thing that costs is
     * told: tell(rule, weight, sentence, day, hard).
     */
    costOf(p, row, tell = null, was = null) {
        const q = this.people[p], { shifts, D, weights: W, weekday } = this, { rules, before } = q, B = before.length, at = (d) => (d >= 0 ? row[d] : d >= -B ? before[B + d] : -1);
        let cost = 0, hours = 0, week = 0, weekNow = 0, run = 0, nights = 0, allNights = 0, weekendShifts = 0, weekends = 0, lastWeekend = -1;
        const hard = (rule, text, d, n = 1) => { cost += HARD * n; if (tell) tell(rule, HARD * n, text, d, true); }, soft = (rule, w, text, d) => { cost += w; if (tell) tell(rule, w, text, d, false); };
        for (let d = -B; d < 0; d++) { const s = at(d); run = s >= 0 ? run + 1 : 0; nights = s >= 0 && shifts[s].night ? nights + 1 : 0; }
        for (let d = 0; d < D; d++) {
            const s = row[d], y = at(d - 1);
            if (this.week[d] !== weekNow) { if (rules.hoursInWeek !== null && week > rules.hoursInWeek + 1e-9) hard('hoursInWeek', tell && `${q.name} works ${round(week)} h in the week to ${this.say(d - 1)}, over ${rules.hoursInWeek}`, d - 1); week = 0; weekNow = this.week[d]; }
            for (const w of q.wish[d]) if (w.want === -3 ? s < 0 : w.want !== s) soft('wish', W.wish * w.weight, tell && `${q.name} wished for ${w.want === -1 ? 'a day off' : w.want === -3 ? 'work' : shifts[w.want].name} on ${this.say(d)}`, d);
            if (was && was[d] > -2 && was[d] !== s) soft('change', W.change, tell && `${q.name} has another day on ${this.say(d)} than was given out`, d);
            if (s < 0) {
                run = 0; nights = 0;
                // One day off between two worked ones is hardly one.
                if (d > 0 && d < D - 1 && y >= 0 && row[d + 1] >= 0) soft('alone', W.alone, tell && `${q.name} has a single day off on ${this.say(d)}`, d);
                continue;
            }
            const sh = shifts[s];
            hours += sh.hours; week += sh.hours; run++;
            if (y >= 0 && q.clash[y][s]) hard('rest', tell && `${q.name} has less than ${rules.rest} h of rest before ${this.say(d)}`, d);
            if (rules.inRow !== null && run > rules.inRow) hard('inRow', tell && `${q.name} works ${run} days in a row by ${this.say(d)}`, d);
            if (sh.night) { nights++; allNights++; if (rules.nightsInRow !== null && nights > rules.nightsInRow) hard('nightsInRow', tell && `${q.name} has ${nights} nights in a row by ${this.say(d)}`, d); } else {
                for (let k = 1; k <= rules.freeAfterNights; k++) { const o = at(d - k); if (o >= 0 && shifts[o].night) { hard('freeAfterNights', tell && `${q.name} works on ${this.say(d)}, within ${count(rules.freeAfterNights, 'day')} of a night`, d); break; } }
                nights = 0;
            }
            if (y < 0 && d > 0 && d < D - 1 && row[d + 1] < 0) soft('alone', W.alone, tell && `${q.name} works a single day on ${this.say(d)}`, d);
            if (weekday[d] >= 5) { weekendShifts++; if (this.weekend[d] !== lastWeekend) { weekends++; lastWeekend = this.weekend[d]; } }
        }
        if (rules.hoursInWeek !== null && week > rules.hoursInWeek + 1e-9) hard('hoursInWeek', tell && `${q.name} works ${round(week)} h in the last week, over ${rules.hoursInWeek}`, D - 1);
        if (rules.weekends !== null && weekends > rules.weekends) hard('weekends', tell && `${q.name} works on ${weekends} weekends, over ${rules.weekends}`, D - 1, weekends - rules.weekends);
        if (q.target !== null) { const off = Math.abs(hours - q.target) - this.within; if (off > 1e-9) soft('hours', W.hours * off, tell && `${q.name} works ${round(hours)} h, and the contract is ${round(q.target)} h`, -1); }
        else if (this.fairHours) { const off = Math.abs(hours - this.fairHours[p]) - this.near; if (off > 1e-9) soft('hours', W.hours * off, tell && `${q.name} works ${round(hours)} h, and a fair part is ${round(this.fairHours[p])} h`, -1); }
        const far = (n, fair) => Math.max(0, Math.abs(n - fair) - 1);
        const a = far(weekendShifts, this.fairWeekend[p]), b = far(allNights, this.fairNight[p]);
        if (a > 1e-9) soft('weekend', W.weekend * a, tell && `${q.name} has ${count(weekendShifts, 'weekend shift')}, and a fair part is ${round(this.fairWeekend[p])}`, -1);
        if (b > 1e-9) soft('night', W.night * b, tell && `${q.name} has ${count(allNights, 'night')}, and a fair part is ${round(this.fairNight[p])}`, -1);
        return cost;
    }
    /** What a need costs that `n` answer. */
    needCost(i, n) { const q = this.needs[i]; return n < q.count ? HARD * (q.count - n) : n > q.most ? HARD * (n - q.most) : (n - q.count) * this.weights.extra * (q.shift === undefined ? 0.2 : 1); }

    /**
     * The rules as rows for lib/model's `linear`, between two days; `about` says of each row what it is.
     * With `soft` also what the soft rules cost, as `goal`; then the program's least is no more than any roster's cost.
     */
    program({ from = 0, to = this.D, soft = false } = {}) {
        const rows = {}, about = new Map(), goal = {}, { S, shifts, weights: W } = this, x = (p, d, s) => `x ${p} ${d} ${s}`, usable = [];
        const add = (name, row, what) => { rows[name] = row; about.set(name, what); }, cost = (name, v) => { goal[name] = (goal[name] || 0) + v; }, put = (o, name, v) => { o[name] = (o[name] || 0) + v; };
        // A day off is a row, so that it can be named among what clashes.
        const may = (p, d, s) => { const q = this.people[p], sh = shifts[s]; return (!q.may || q.may.has(s)) && (!sh.on || sh.on.has(this.weekday[d])); };
        for (let p = 0; p < this.P; p++) {
            const q = this.people[p], { rules } = q, on = (d) => { const o = {}; for (const s of usable[p][d]) o[x(p, d, s)] = 1; return o; }, sumOf = (days, v, test = () => true) => { const o = {}; for (const d of days) for (const s of usable[p][d]) if (test(s)) put(o, x(p, d, s), v(s)); return o; }, one = () => 1;
            usable[p] = upTo(this.D).map((d) => upTo(S).filter((s) => may(p, d, s)));
            const days = upTo(to - from).map((i) => from + i), some = (o) => Object.keys(o).length > 0, w = (rule, more) => ({ rule, p, ...more });
            for (const d of days) {
                const o = on(d);
                if (!some(o)) continue;
                add(`one ${p} ${d}`, [o, '<=', 1], w('one', { d }));
                if (q.off[d]) add(`off ${p} ${d}`, [o, '<=', 0], w('off', { d }));
                if (q.fixed[d] === -1) add(`fix ${p} ${d}`, [o, '<=', 0], w('fixed', { d })); else if (q.fixed[d] >= 0 && usable[p][d].includes(q.fixed[d])) add(`fix ${p} ${d}`, [{ [x(p, d, q.fixed[d])]: 1 }, '>=', 1], w('fixed', { d }));
                const back = (k) => (d - k >= from ? null : d - k < 0 && from === 0 && -(d - k) <= q.before.length ? q.before[q.before.length + d - k] : -1);
                for (const s of usable[p][d]) {
                    // Those of the day before after which this one comes too soon: at most one of them all.
                    if (back(1) === null) { const c = usable[p][d - 1].filter((y) => q.clash[y][s]); if (c.length) add(`rest ${p} ${d} ${s}`, [{ [x(p, d, s)]: 1, ...Object.fromEntries(c.map((y) => [x(p, d - 1, y), 1])) }, '<=', 1], w('rest', { d })); }
                    else if (back(1) >= 0 && q.clash[back(1)][s]) add(`rest ${p} ${d} ${s}`, [{ [x(p, d, s)]: 1 }, '<=', 0], w('rest', { d }));
                    if (!shifts[s].night) for (let k = 1; k <= rules.freeAfterNights; k++) {
                        if (back(k) === null) { const c = usable[p][d - k].filter((y) => shifts[y].night); if (c.length) add(`after ${p} ${d} ${s} ${k}`, [{ [x(p, d, s)]: 1, ...Object.fromEntries(c.map((y) => [x(p, d - k, y), 1])) }, '<=', 1], w('freeAfterNights', { d })); }
                        else if (back(k) >= 0 && shifts[back(k)].night) add(`after ${p} ${d} ${s} ${k}`, [{ [x(p, d, s)]: 1 }, '<=', 0], w('freeAfterNights', { d }));
                    }
                }
                for (const [rule, most, test] of [['inRow', rules.inRow, () => true], ['nightsInRow', rules.nightsInRow, (s) => shifts[s].night]]) {
                    if (most === null) continue;
                    let had = 0, first = d - most;
                    if (first < from) { if (from > 0) continue; for (let k = first; k < 0; k++) { const s = -k <= q.before.length ? q.before[q.before.length + k] : -1; if (s >= 0 && test(s)) had++; else had = -Infinity; } first = 0; }
                    if (had < 0) continue;
                    const o2 = sumOf(upTo(d - first + 1).map((i) => first + i), one, test);
                    if (some(o2)) add(`${rule} ${p} ${d}`, [o2, '<=', most - had], w(rule, { d }));
                }
            }
            if (rules.hoursInWeek !== null) for (let k = this.week[from]; k <= this.week[to - 1]; k++) { const o = sumOf(days.filter((d) => this.week[d] === k), (s) => shifts[s].hours); if (some(o)) add(`week ${p} ${k}`, [o, '<=', rules.hoursInWeek], w('hoursInWeek', { d: days.find((d) => this.week[d] === k) })); }
            if (rules.weekends !== null) {
                const o = {};
                this.weekendDays.forEach((l, k) => { const mine = l.filter((d) => d >= from && d < to); if (!mine.length) return; o[`w ${p} ${k}`] = 1; for (const d of mine) if (some(on(d))) add(`weekend ${p} ${d}`, [{ ...on(d), [`w ${p} ${k}`]: -1 }, '<=', 0], w('weekend', { d })); });
                if (some(o)) add(`weekends ${p}`, [o, '<=', rules.weekends], w('weekends', {}));
            }
            if (!soft) continue;
            const all = days;
            const part = q.target ?? (this.fairHours ? this.fairHours[p] : null), room = q.target !== null ? this.within : this.near;
            if (part !== null) { const h = sumOf(all, (s) => shifts[s].hours), v = `over ${p}`; add(`more ${p}`, [{ ...h, [v]: -1 }, '<=', part + room], w('soft')); add(`less ${p}`, [{ ...h, [v]: 1 }, '>=', part - room], w('soft')); cost(v, W.hours); }
            for (const [name, fair, o] of [['weekend', this.fairWeekend[p], sumOf(all.filter((d) => this.weekday[d] >= 5), one)], ['night', this.fairNight[p], sumOf(all, one, (s) => shifts[s].night)]]) { const v = `${name} far ${p}`; add(`${name} high ${p}`, [{ ...o, [v]: -1 }, '<=', fair + 1], w('soft')); add(`${name} low ${p}`, [{ ...o, [v]: 1 }, '>=', fair - 1], w('soft')); cost(v, W[name]); }
            for (const d of days) {
                for (const wish of q.wish[d]) {
                    // A wish that is not met costs its weight; the part that does not hang on the roster is `sure`.
                    const v = W.wish * wish.weight;
                    if (wish.want === -1) for (const s of usable[p][d]) cost(x(p, d, s), v);
                    else { this.sure += v; for (const s of usable[p][d]) if (wish.want === -3 || wish.want === s) cost(x(p, d, s), -v); }
                }
                if (d > 0 && d < this.D - 1) {
                    const a = `lone ${p} ${d}`, b = `gap ${p} ${d}`, neg = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, -v]));
                    add(a, [{ ...on(d), ...neg(on(d - 1)), ...neg(on(d + 1)), [a]: -1 }, '<=', 0], w('soft')); cost(a, W.alone);
                    add(b, [{ ...neg(on(d)), ...on(d - 1), ...on(d + 1), [b]: -1 }, '<=', 1], w('soft')); cost(b, W.alone);
                }
            }
        }
        this.needs.forEach((n, i) => {
            if (n.by.some(([d]) => d < from || d >= to)) return;
            const o = {};
            for (const [d, s] of n.by) for (let p = 0; p < this.P; p++) if (this.suits[i][p] && usable[p][d].includes(s)) o[x(p, d, s)] = 1;
            if (n.count > 0) add(`need ${i}`, [Object.keys(o).length ? o : { nobody: 0 }, '>=', n.count], { rule: 'need', i, d: n.day });
            if (n.most < Infinity && Object.keys(o).length) add(`most ${i}`, [o, '<=', n.most], { rule: 'most', i, d: n.day });
            if (soft) { const v = W.extra * (n.shift === undefined ? 0.2 : 1); this.sure -= n.count * v; for (const k in o) cost(k, v); }
        });
        return { rows, about, goal };
    }
    /** What of the soft cost no roster can change, counted while `program` is made. */
    sure = 0;
}
