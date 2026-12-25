// lib/plan/common.js: what every kind of plan shares: times on the wall clock, input that is
// checked in sentences, how good an answer is, and how long to look for a better one.
//
// Times are minutes on the wall clock since 1970, whatever the zone; in problems and answers
// they are written '2026-03-02T08:00'. Everything given back is plain data.

import { dice } from '/lib/journey/common.js';

export { dice };

export const DAY = 1440;
const two = (n) => String(n).padStart(2, '0');
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** A problem that cannot be planned as it is written; `problems` has a sentence for each reason. */
export class PlanError extends Error {
    constructor(problems) {
        super(problems.length > 1 ? `plan: ${problems.length} things are wrong: ${problems.join(' ')}` : `plan: ${problems[0]}`);
        this.name = 'PlanError';
        this.problems = problems;
    }
}

// ---- times ------------------------------------------------------------------------------

/** Minutes since 1970 of '2026-03-02' or '2026-03-02T08:00'; NaN for anything else. */
export function minuteOf(text) {
    if (typeof text === 'number') return text;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?$/.exec(String(text).trim());
    if (!m) return NaN;
    const day = Date.UTC(+m[1], m[2] - 1, +m[3]) / 6e4, back = new Date(day * 6e4);
    if (back.getUTCMonth() !== m[2] - 1 || back.getUTCDate() !== +m[3]) return NaN;
    return day + (+m[4] || 0) * 60 + (+m[5] || 0);
}

const parts = (minute) => { const d = new Date(minute * 6e4); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() }; };

/** '2026-03-02T08:00' */
export function stamp(minute) { return `${dateOf(minute)}T${clockOf(minute)}`; }
/** '2026-03-02' */
export function dateOf(minute) { const p = parts(minute); return `${p.y}-${two(p.m + 1)}-${two(p.d)}`; }
/** '08:00' */
export function clockOf(minute) { const p = parts(minute); return `${two(p.h)}:${two(p.min)}`; }
/** 0 for a Monday, 6 for a Sunday. */
export const weekdayOf = (minute) => ((Math.floor(minute / DAY) + 3) % 7 + 7) % 7;
/** 'Mon 2 Mar', and with `clock` 'Mon 2 Mar 08:00' */
export function sayDay(minute, clock = false) {
    const p = parts(minute), w = WEEKDAYS[weekdayOf(minute)];
    return `${w[0].toUpperCase()}${w.slice(1)} ${p.d} ${MONTHS[p.m]}${clock ? ` ${clockOf(minute)}` : ''}`;
}

/** Minutes after midnight of '8:30', '25:10' (the next day) or a number of minutes; NaN for anything else. */
export function hourOf(text) {
    if (typeof text === 'number') return text;
    const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(text));
    return m && +m[2] < 60 ? +m[1] * 60 + +m[2] : NaN;
}
/** '08:30' of 510, '00:20 (+1)' of 1460. */
export function sayHour(minute) {
    const day = Math.floor(minute / DAY), m = Math.round(minute - day * DAY);
    return `${two(Math.floor(m / 60))}:${two(m % 60)}${day ? ` (${day > 0 ? '+' : ''}${day})` : ''}`;
}
/** '45 min', '2 h', '2 h 05' */
export function sayMinutes(minutes) {
    const m = Math.round(Math.abs(minutes)), sign = minutes < 0 && m ? '-' : '';
    return sign + (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${two(m % 60)}` : `${m / 60} h`);
}

// ---- words ------------------------------------------------------------------------------

/** 'a, b and c'; of a long list the first `most`, and how many more. */
export function listed(items, most = 6) {
    const l = items.length > most ? [...items.slice(0, most - 1), `${items.length - most + 1} more`] : items;
    return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
}
/** '1 day', '2 days' */
export const count = (n, one, many = `${one}s`) => `${round(n)} ${n === 1 ? one : many}`;
/** A number for a sentence, at most `digits` after the point. */
export const round = (v, digits = 1) => String(+v.toFixed(digits));
export const percent = (share) => { const p = share * 100; return `${p > 0 && p < 0.1 ? 'under 0.1' : round(p, p < 10 ? 1 : 0)} %`; };
export const sum = (list, f = (v) => v) => list.reduce((s, v, i) => s + f(v, i), 0);
/** One, a list, or nothing, as a list. */
export const many = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

// ---- input ------------------------------------------------------------------------------

/** What is wrong with a problem, collected in sentences. `problems` keep it from being planned, `notes` do not. */
export class Findings {
    constructor() { this.problems = []; this.notes = []; }
    bad(sentence) { this.problems.push(sentence); return this; }
    note(sentence) { this.notes.push(sentence); return this; }
    /** Names that nothing reads, most often misspelt. */
    only(where, given, known) {
        for (const k of Object.keys(given)) if (!known.includes(k)) this.bad(`${where} has '${k}', which is not read; there are ${listed(known, 30)}.`);
    }
    /** Items by their id. An item without an id takes its name. */
    ids(list, what) {
        const by = new Map();
        if (!Array.isArray(list)) { this.bad(`There is no list of ${what}s.`); return by; }
        list.forEach((it, i) => {
            const id = it && (it.id ?? it.name);
            if (id === undefined || id === '') this.bad(`The ${what} at place ${i + 1} has neither an id nor a name.`);
            else if (by.has(String(id))) this.bad(`Two ${what}s are called '${id}'.`);
            else by.set(String(id), it);
        });
        return by;
    }
    time(value, where, instead) {
        if (value === undefined || value === null) return instead;
        const t = minuteOf(value);
        if (!Number.isFinite(t)) this.bad(`${where} is '${value}', which is not a date; write 2026-03-02 or 2026-03-02T08:00.`);
        return t;
    }
    hour(value, where, instead) {
        if (value === undefined || value === null) return instead;
        const t = hourOf(value);
        if (!Number.isFinite(t)) this.bad(`${where} is '${value}', which is not a time of day; write 8:30.`);
        return t;
    }
    number(value, where, { min = -Infinity, instead, whole = false } = {}) {
        if (value === undefined && instead !== undefined) return instead;
        if (typeof value !== 'number' || !(value >= min) || (whole && !Number.isInteger(value))) this.bad(`${where} is ${value === undefined ? 'missing' : `'${value}'`}; it is a ${whole ? 'whole ' : ''}number${min > -Infinity ? ` of ${min} or more` : ''}.`);
        return value;
    }
    get result() { return { ok: !this.problems.length, problems: this.problems, notes: this.notes }; }
    /** Throws when it cannot be planned. */
    settle() { if (this.problems.length) throw new PlanError(this.problems); return this; }
}

export const nameOf = (it) => String(it.name ?? it.id);
export const idOf = (it) => String(it.id ?? it.name);

/** The dates of '2026-12-24', ['2026-12-24', '2027-01-01'] or a list of either, as numbers of days since 1970. */
export function daysOf(list, found, where) {
    const out = new Set();
    for (const item of many(list)) {
        const [a, b] = Array.isArray(item) ? item : [item, item], from = found.time(a, where, NaN), to = found.time(b, where, NaN);
        if (from > to) found.bad(`${where} runs from ${a} back to ${b}.`);
        for (let d = Math.floor(from / DAY); d <= Math.floor(to / DAY); d++) out.add(d);
    }
    return out;
}

// ---- how good ---------------------------------------------------------------------------

/**
 * How good a value is that was made small, beside a bound that no plan goes under:
 * { value, bound, gap, proven, sentence }. `gap` is how far above the bound it is, as a share, or null.
 */
export function qualityOf(value, bound, { proven = false, what = 'plan', unit = (v) => round(v), tiny = 1e-6 } = {}) {
    if (bound !== null && !(bound <= value)) bound = value;
    const closed = proven || (bound !== null && value - bound <= tiny);
    if (closed) return { value, bound: value, gap: 0, proven: true, sentence: `This is the best possible: no ${what} is under ${unit(value)}.` };
    if (bound === null) return { value, bound: null, gap: null, proven: false, sentence: `It was searched for; how far it is from the best possible is not known.` };
    if (!(bound > 0)) return { value, bound, gap: null, proven: false, sentence: `It was searched for. That no ${what} is under ${unit(Math.max(0, bound))} is all that is proven.` };
    const gap = value / bound - 1;
    return { value, bound, gap, proven: false, sentence: `It is within ${percent(gap)} of the best possible: no ${what} is under ${unit(bound)}, and this one is at ${unit(value)}.` };
}

/** How long to look: `time` seconds of the wall clock, or at most `steps`. The same steps and seed give the same plan. */
export class Budget {
    constructor({ time = 5, steps = Infinity, onProgress = null } = {}) {
        this.begun = Date.now(); this.end = this.begun + time * 1000; this.steps = steps; this.used = 0; this.onProgress = onProgress; this.told = 0; this.done = false;
    }
    /** Counts `n` steps; true when there is no more time or no more steps. */
    spend(n = 1) {
        this.used += n;
        if (this.used >= this.steps) this.done = true;
        if ((this.ticks = (this.ticks || 0) + 1) % 16 === 0 && Date.now() > this.end) this.done = true;
        return this.done;
    }
    get left() { return this.done ? 0 : Math.max(0, Math.min(1, (this.end - Date.now()) / (this.end - this.begun), this.steps === Infinity ? 1 : 1 - this.used / this.steps)); }
    /** A budget within this one that ends once `share` of what is left is used. */
    part(share) {
        const p = new Budget({ time: 0, steps: this.steps === Infinity ? Infinity : Math.max(1, Math.floor((this.steps - this.used) * share)) });
        p.end = Date.now() + Math.max(0, this.end - Date.now()) * share;
        const spend = p.spend.bind(p);
        p.spend = (n = 1) => { this.spend(n); return spend(n); };
        return p;
    }
    /** Tells who listens, some ten times a second; `now` tells at once. */
    tell(state, now = false) {
        const t = Date.now();
        if (!this.onProgress || (!now && t - this.told < 100)) return;
        this.told = t;
        this.onProgress({ seconds: (t - this.begun) / 1000, share: 1 - this.left, ...state });
    }
}

/** Whole numbers from 0 to n - 1. */
export const upTo = (n) => Array.from({ length: n }, (_, i) => i);
/** Changes the order of a list, by numbers from `roll`. */
export function shuffled(list, roll) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
}
