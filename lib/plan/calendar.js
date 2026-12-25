// lib/plan/calendar.js: which minutes are worked. A calendar turns times on the wall clock into
// minutes worked and back, so that 'three days from Thursday noon' is one addition.
//
//   const c = new Calendar({ days: 'mon-fri', hours: [['8:00', '12:00'], ['13:00', '17:00']], holidays: ['2026-05-01'] }, from);
//   c.endOf(c.work(t) + 3 * c.day);

import { DAY, WEEKDAYS, daysOf, hourOf, minuteOf, sum } from './common.js';

const BEFORE = 400, YEARS = 60 * 366;
const PLAIN = [['8:00', '12:00'], ['13:00', '17:00']];

/** The weekdays of 'mon-fri', 'mon, wed, sat' or a list of such, as numbers from 0; null when it cannot be read. */
export function weekdays(text) {
    const out = new Set();
    for (const part of (Array.isArray(text) ? text.join(',') : String(text)).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)) {
        const [a, b = a] = part.split('-').map((s) => WEEKDAYS.indexOf(s.trim().slice(0, 3)));
        if (a < 0 || b < 0) return null;
        for (let d = a; ; d = (d + 1) % 7) { out.add(d); if (d === b) break; }
    }
    return out;
}

/** Holds a calendar against what can be read. */
export function checkCalendar(spec, found, where) {
    if (spec === 'always' || spec === undefined) return;
    if (typeof spec !== 'object') { found.bad(`${where} is '${spec}'; it is 'always', or has days, hours and holidays.`); return; }
    found.only(where, spec, ['days', 'hours', 'holidays', 'extra']);
    if (spec.days !== undefined && !weekdays(spec.days)) found.bad(`${where} works on '${spec.days}'; write mon-fri, or mon, wed, sat.`);
    const spans = (list, of) => {
        if (!Array.isArray(list) || !list.every((s) => Array.isArray(s) && s.length === 2)) { found.bad(`The hours of ${of} are not a list like [['8:00', '12:00'], ['13:00', '17:00']].`); return; }
        let last = 0;
        for (const [a, b] of list) {
            const from = found.hour(a, `An hour of ${of}`, NaN), to = found.hour(b, `An hour of ${of}`, NaN);
            if (from >= to) found.bad(`The hours of ${of} go from ${a} to ${b}; past midnight is written 30:00.`);
            else if (from < last) found.bad(`The hours of ${of} are not in order: ${a} is within those before.`);
            last = to;
        }
    };
    if (Array.isArray(spec.hours)) spans(spec.hours, where);
    else if (spec.hours) for (const [d, l] of Object.entries(spec.hours)) { if (!weekdays(d)) found.bad(`${where} has hours for '${d}', which is not a day.`); spans(l, `${where} on ${d}`); }
    daysOf(spec.holidays, found, `A holiday of ${where}`);
    for (const [d, l] of Object.entries(spec.extra || {})) { found.time(d, `A day of ${where}`, NaN); spans(l, `${where} on ${d}`); }
}

export class Calendar {
    /** `from` is about when it is first asked for: what is more than 400 days before cannot be told. */
    constructor(spec, from) {
        const s = spec === undefined ? {} : spec === 'always' ? { days: 'mon-sun', hours: [[0, DAY]] } : spec, silent = { time: (v) => minuteOf(v), bad() {} };
        const on = weekdays(s.days ?? (s.hours && !Array.isArray(s.hours) ? Object.keys(s.hours) : 'mon-fri')), read = (list) => list.map(([a, b]) => [hourOf(a), hourOf(b)]);
        this.week = WEEKDAYS.map((name, d) => {
            if (!on.has(d)) return [];
            if (!s.hours || Array.isArray(s.hours)) return read(s.hours || PLAIN);
            for (const [k, l] of Object.entries(s.hours)) if (weekdays(k).has(d)) return read(l);
            return [];
        });
        this.always = spec === 'always';
        this.off = daysOf(s.holidays, silent, '');
        this.extra = new Map(Object.entries(s.extra || {}).map(([d, l]) => [Math.floor(minuteOf(d) / DAY), read(l)]));
        const long = this.week.map((l) => sum(l, ([a, b]) => b - a)).filter((v) => v > 0).sort((a, b) => a - b);
        /** Minutes worked on a usual day, and in a week. */
        this.day = long.length ? long[long.length >> 1] : 480;
        this.weekly = long.length ? sum(long) : 2400;
        this.d0 = Math.floor(from / DAY) - BEFORE;
        this.a = []; this.b = []; this.sums = [0]; this.first = [];
    }

    hoursOn(day) {
        if (this.extra.has(day)) return this.extra.get(day);
        return this.off.has(day) ? [] : this.week[((day + 3) % 7 + 7) % 7];
    }
    /** Whether anything is worked on this day since 1970. */
    works(day) { return this.hoursOn(day).length > 0; }

    grow(day) {
        if (day - this.d0 > YEARS) throw new Error('plan: a calendar has no more working time within sixty years');
        const { a, b, sums, first } = this;
        for (let d = this.d0 + first.length; d <= day; d++) {
            let i = a.length;
            while (i > 0 && b[i - 1] > d * DAY) i--;
            first.push(i);
            for (const [from, to] of this.hoursOn(d)) {
                // Night hours of the day before may reach into this one's.
                const s = Math.max(d * DAY + from, b.length ? b[b.length - 1] : -Infinity), e = d * DAY + to;
                if (e > s) { a.push(s); b.push(e); sums.push(sums[sums.length - 1] + e - s); }
            }
        }
    }

    /** Minutes worked before t, since the calendar's beginning. */
    work(t) {
        const day = Math.floor(t / DAY);
        if (day < this.d0) throw new Error('plan: a time is more than a year before the plan begins');
        if (day - this.d0 + 1 >= this.first.length) this.grow(day + 1);
        const { a, b, sums } = this, n = a.length;
        let i = this.first[day - this.d0];
        while (i < n && b[i] <= t) i++;
        return sums[i] + (i < n && a[i] < t ? t - a[i] : 0);
    }

    // The first stretch whose sum at its end is past w (or reaches it).
    find(w, reach) {
        const { sums } = this;
        while (reach ? sums[sums.length - 1] < w : sums[sums.length - 1] <= w) this.grow(this.d0 + this.first.length + 30);
        let lo = 0, hi = sums.length - 2;
        while (lo < hi) { const m = (lo + hi) >> 1; if (reach ? sums[m + 1] >= w : sums[m + 1] > w) hi = m; else lo = m + 1; }
        return lo;
    }
    /** When `w` minutes are done: the end of a day, not the morning after. */
    endOf(w) { if (w <= 0) throw new Error('plan: a time is more than a year before the plan begins'); const i = this.find(w, true); return this.a[i] + w - this.sums[i]; }
    /** When the minute after `w` worked ones begins: the morning after, not the end of the day. */
    startOf(w) { if (w < 0) throw new Error('plan: a time is more than a year before the plan begins'); const i = this.find(w, false); return this.a[i] + w - this.sums[i]; }
    /** t, or the next time that is worked. */
    next(t) { return this.startOf(this.work(t)); }
    /** Minutes worked between two times. */
    between(from, to) { return this.work(to) - this.work(from); }

    /** '3 days', '4 h' of minutes worked. */
    say(minutes) {
        const d = Math.abs(minutes) / this.day;
        if (d >= 0.95) { const n = +(minutes / this.day).toFixed(1); return `${n} ${n === 1 ? 'day' : 'days'}`; }
        return `${+(minutes / 60).toFixed(1)} h`;
    }
}

const UNITS = { min: 'min', m: 'min', h: 'h', hour: 'h', hours: 'h', d: 'd', day: 'd', days: 'd', w: 'w', week: 'w', weeks: 'w' };

/**
 * A length of time as { minutes, elapsed }: '3d', '4h', '30min' and '2w' of the calendar's own days,
 * a number for days, and '2ed' or '6eh' by the clock, whatever is worked. Null when it cannot be read.
 */
export function lengthOf(text, calendar) {
    if (typeof text === 'number') return Number.isFinite(text) ? { minutes: Math.round(text * calendar.day), elapsed: false } : null;
    const m = /^\s*([+-]?)\s*(\d+(?:\.\d+)?)\s*(e?)([a-z]+)\s*$/i.exec(String(text)), unit = m && UNITS[m[4].toLowerCase()];
    if (!unit) return null;
    const elapsed = !!m[3], each = elapsed ? { min: 1, h: 60, d: DAY, w: 7 * DAY } : { min: 1, h: 60, d: calendar.day, w: calendar.weekly };
    return { minutes: Math.round(+m[2] * each[unit]) * (m[1] === '-' ? -1 : 1), elapsed };
}
