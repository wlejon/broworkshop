// service.js — the trains of one small station: which one is next, how long the wait is, and whether to run for it.
//
//   import { createAdvice, createService, clock } from '/lib/timetable/service.js';
//   const s = createService({
//       station: 'thistle halt',
//       ways: [{ key: 'city', name: 'the city', platform: 1, run: 0.5 }, { key: 'sea', name: 'the sea', platform: 2, run: 1.5 }],   // run: minutes from the sheet on the wall
//       days: [{ key: 'week', name: 'monday to saturday', on: [1, 2, 3, 4, 5, 6], city: '5:52 6:22 7:12', sea: '6:27 24:08', through: { city: '7:04' } },
//              { key: 'sunday', name: 'sunday', on: [0], city: '9:42', sea: '9:12' }],
//       holidays: { '2026-12-25': 'sunday' } });
//   const now = s.when(new Date());            // { day: 'week', minute: 1024.5, date }: after midnight it is still yesterday until `turns` (3:00)
//   s.next('city', now)                        // { at, wait, last, first, tomorrow, day, through }: `through` is one that comes sooner and does not stop
//   s.waits('week', 'city')                    // [{ from, to, last, through: [..] }]: the day as waits, each up to its train
//   const a = createAdvice(s, 'city');
//   a.look(now, { walk: 4 })                   // { word: 'run', line: 'It goes in 2 minutes. After it 7:12.', tag: null, train, left, after }; walk: minutes on foot from where one is
//
// Times are minutes from midnight; one that leaves after midnight belongs to the evening before, '24:08'. `s.faults` says in sentences what nobody could print or read.
export const clock = (m) => { const t = ((Math.round(m) % 1440) + 1440) % 1440; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const read = (s = '') => s.trim().split(/\s+/).filter(Boolean).map((w) => { const m = /^(\d{1,2}):([0-5]\d)$/.exec(w); if (!m) throw new Error(`'${w}' is not a time`); return +m[1] * 60 + +m[2]; });
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, later = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

export function createService({ station = '', ways, days: said, holidays = {}, turns = 180 }) {
    const faults = [], days = said.map((d) => ({ key: d.key, name: d.name, on: d.on, trains: Object.fromEntries(ways.map((w) => [w.key, read(d[w.key])])), through: Object.fromEntries(ways.map((w) => [w.key, read(d.through?.[w.key])])) })), dayBy = (k) => { const d = days.find((q) => q.key === k); if (!d) throw new Error(`no day '${k}'`); return d; };
    for (let n = 0; n < 7; n++) { const c = days.filter((d) => d.on.includes(n)).length; if (c !== 1) faults.push(`weekday ${n} has ${c} timetables`); }
    for (const k of Object.values(holidays)) dayBy(k);
    for (const d of days) for (const w of ways) {
        const t = d.trains[w.key]; if (!t.length) faults.push(`${d.name}: nothing goes to ${w.name}`);
        t.forEach((m, i) => { if (i && m - t[i - 1] < 4) faults.push(`${d.name}, to ${w.name}: ${clock(t[i - 1])} and ${clock(m)} are ${m - t[i - 1]} minutes apart`); if (m % 60 > 57) faults.push(`${d.name}, to ${w.name}: ${clock(m)} has no room before the hour is over`); });
        for (const p of d.through[w.key]) { const near = t.find((m) => Math.abs(m - p) < 3); if (near !== undefined) faults.push(`${d.name}, to ${w.name}: ${clock(p)} goes through and ${clock(near)} stops, too near to tell which is coming`); if (p > t.at(-1)) faults.push(`${d.name}, to ${w.name}: ${clock(p)} goes through after the last one, and somebody will wait for it`); }
    }
    const kind = (date) => holidays[iso(date)] ?? days.find((d) => d.on.includes(date.getDay())).key;
    function when(date) { const m = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60, night = m < turns, of = later(date, night ? -1 : 0); return { day: kind(of), minute: night ? m + 1440 : m, date: of }; }
    /** The same day of the week that `day` first is, for a sheet or a film that has no date: a Monday, or a Sunday. */
    function on(day, time, date = null) { const d = date ?? later(new Date(2026, 5, 1), (dayBy(day).on[0] + 6) % 7); return { day, minute: typeof time === 'string' ? read(time)[0] : time, date: d }; }
    function next(way, now, after = 0) {
        const d = dayBy(now.day), t = d.trains[way], i = t.findIndex((m) => m > now.minute) + 0, k = i < 0 ? Infinity : i + after, tell = (at, wait, more) => ({ at, wait, last: false, first: false, tomorrow: false, day: now.day, through: null, ...more });
        if (k < t.length) { const p = after ? undefined : d.through[way].find((m) => m > now.minute && m < t[k]); return tell(t[k], t[k] - now.minute, { last: k === t.length - 1, first: k === 0, through: p === undefined ? null : { at: p, wait: p - now.minute } }); }
        let left = i < 0 ? after : after - (t.length - i); for (let n = 1; n < 9; n++) { const key = kind(later(now.date, n)), u = dayBy(key).trains[way]; if (left < u.length) return tell(u[left], u[left] + 1440 * n - now.minute, { first: left === 0, last: left === u.length - 1, tomorrow: true, day: key }); left -= u.length; } return null;
    }
    const waits = (day, way) => { const d = dayBy(day), t = d.trains[way], from = Math.floor(Math.min(...ways.map((w) => d.trains[w.key][0])) / 60) * 60; return t.map((m, i) => ({ from: i ? t[i - 1] : from, to: m, last: i === t.length - 1, through: d.through[way].filter((p) => p > (i ? t[i - 1] : from) && p < m) })); };
    /** The hours a day has rows for: [first, last], 24 and over after midnight. */
    const hours = (day) => { const all = ways.flatMap((w) => dayBy(day).trains[w.key]); return [Math.floor(Math.min(...all) / 60), Math.floor(Math.max(...all) / 60)]; };
    return { station, ways, days, faults, when, on, next, waits, hours, wayOf: (k) => ways.find((w) => w.key === k), dayOf: dayBy };
}

const minutes = (m) => { const n = Math.floor(m); return n >= 90 ? `${Math.floor(n / 60)} hours${n % 60 ? ` ${n % 60}` : ''}` : n === 1 ? '1 minute' : n < 1 ? 'less than a minute' : `${n} minutes`; };
/** One word for somebody on the way to a platform. It does not change its mind back and forth: who was told to run is told to walk only when well ahead, and who was told to let a train go is not sent after it again.
 *  It says run only for a train that can be caught, and only if that saves `worth` minutes: with another right behind it nobody needs to. */
export function createAdvice(service, way, { worth = 8, spare = 0.4 } = {}) {
    let running = null, gone = null, easy = false;
    return { look(now, { walk = 3, run = walk * 0.45 } = {}) {
        const morrow = now.minute >= 1440 ? 'this morning' : 'tomorrow', calm = easy ? 5 : 6; easy = false;
        let t = service.next(way, now), k = 0; const key = (q) => `${q.tomorrow ? 'then' : now.day}${q.at}`, there = walk < 0.05, own = t;
        if (!there && (gone === key(t) || t.wait < run + (t.last ? 0.1 : spare))) { gone = key(t); running = null; k = 1; t = service.next(way, now, 1); }
        const after = service.next(way, now, k + 1), left = t.wait, ahead = left - walk, say = (word, line, tag = t.last ? 'the last' : t.tomorrow ? morrow : null) => ({ word, line, tag, train: t, left, after, missed: k ? own : null }), then = t.last ? (after ? `Then none until ${clock(after.at)} ${morrow}.` : 'Then none.') : after.tomorrow ? '' : `After it ${clock(after.at)}.`;
        // The one that comes sooner is somebody else's: said while it can be seen or heard coming.
        const p = service.next(way, now).through; if (p && p.wait < 2.5 && walk < 1) return say('let it pass', `The ${clock(p.at)} goes through. Yours is ${clock(t.at)}.`, 'yours');
        // (One that still goes, but not for you, is named: the sheet on the wall has it.)
        if (t.tomorrow) return k && own.at !== t.at ? say('too late', `The ${clock(own.at)} is too far. Next ${clock(t.at)} ${morrow}.`) : say('no more', `The next is ${clock(t.at)} ${morrow}.`);
        if (there) return say(left < 1.5 ? 'here it comes' : 'wait', `It goes in ${minutes(left)}. ${then}`.trim());
        if (ahead < (running === key(t) ? 1.8 : spare)) { if (!t.last && after && after.at - t.at <= worth && !after.tomorrow) { running = null; return say('walk', `${clock(after.at)} is right behind it.`); } running = key(t); return say('run', `It goes in ${minutes(left)}. ${then}`.trim()); }
        running = null; if (k && ahead > 3) return say('let it go', `The next is ${clock(t.at)}, in ${minutes(left)}.${t.last ? ' It is the last.' : ''}`);
        // (In so many minutes, not at a time: a time is taken for a train's.)
        easy = ahead > calm; return easy ? say('no hurry', `Set off in ${minutes(ahead - 1)}. ${then}`.trim()) : say('walk', `It goes in ${minutes(left)}. ${then}`.trim());
    } };
}
