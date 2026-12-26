// week.js — a household's week, read for what goes wrong in it: who is wanted in two places, who is fetched by nobody, who would be alone, what must be begun now.
//
//   import { every, readWeek } from '/lib/family/week.js';
//   const w = readWeek({ from: '2027-03-08',                                   // its Monday
//       people: [{ name: 'Marit', age: 41 }, { name: 'Pim', age: 6 }, { name: 'Oma', age: 70, helper: true }],
//       events: [...every('Mon Tue Wed', { what: 'School', pic: 'school', who: ['Pim'], from: '8:30', to: '14:45', takes: 'Marit', fetches: 'Oma' }),
//                { what: 'Swimming', pic: 'swim', day: 'Tue', from: '16:00', to: '16:45', at: 'the baths', who: ['Pim'], takes: 'Marit' }],
//       later: [{ what: 'Costume', pic: 'mask', on: '2027-04-02', days: 21 }] });      // `days` of work before it
//   w.faults;       // [{ kind: 'fetch', day: 1, at: 16.75, who: 'Pim', event, says: 'Tuesday at quarter to five: nobody fetches Pim from Swimming. Marit could.', could: ['Marit'] }]
//   w.stays('Marit', 1);   w.load('Marit');   w.begin;
//   w.with(event, { fetches: 'Marit' });         // the week read again with that settled
//
// In an event: `day` and `to` (or `days` and no hours: over whole days), `who` is there, `takes` and `fetches` bring a child and collect it, `travel` minutes there (15), `usual` for what is the
// same every week and needs no notice (work), `home` if it happens at home. Hours are '15:30' or 15.5. Who is under 10 goes nowhere alone and is not left alone; from 16 one can mind others;
// `alone: true` or `minds: true` on a person says otherwise. A `helper` does not live there and is only thought of where nobody who does could go.
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hour = (v) => { if (typeof v === 'number') return v; const m = /^(\d{1,2})(?::(\d\d))?$/.exec(v ?? ''); if (!m) throw new Error(`'${v}' is no time of day`); return +m[1] + (m[2] ?? 0) / 60; };
const dayOf = (v) => { if (typeof v === 'number') return v; const i = DAYS.findIndex((d) => d.toLowerCase().startsWith(String(v).toLowerCase().slice(0, 3))); if (i < 0) throw new Error(`'${v}' is no day`); return i; };
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]), and = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
/** The same event on several days: every('Mon Wed', { ... }). */
export const every = (days, event) => days.split(' ').map((day) => ({ ...event, day }));
const NUMBERS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
/** 16.75 as one says it: 'quarter to five'. */
export function clockWord(h) { const q = Math.round(h * 12), m = (q % 12) * 5, n = Math.floor(q / 12), w = NUMBERS[(m > 30 ? n + 1 : n) % 12]; if (m === 0) return n % 24 === 0 ? 'midnight' : n === 12 ? 'noon' : w; const M = { 5: 'five', 10: 'ten', 15: 'quarter', 20: 'twenty', 25: 'twenty-five', 30: 'half' }; return `${M[m > 30 ? 60 - m : m]} ${m > 30 ? 'to' : 'past'} ${w}`; }
export const clock = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

export function readWeek({ from, people, events, later = [], home = 'home' }) {
    const start = Date.parse(from + 'T00:00:00Z'); if (Number.isNaN(start)) throw new Error(`'${from}' is no date`); const by = new Map(people.map((p) => [p.name, { alone: (p.age ?? 30) >= 10, minds: (p.age ?? 30) >= 16, ...p }])), person = (n) => { const p = by.get(n); if (!p) throw new Error(`nobody here is called '${n}': ${[...by.keys()].join(', ')}`); return p; };
    const all = events.map((e, i) => { const over = e.days ? e.days.split('-').map(dayOf) : null, day = over ? over[0] : dayOf(e.day), out = { ...e, id: e.id ?? i, day, last: over ? over.at(-1) : day, from: over && e.from == null ? 0 : hour(e.from), to: over && e.to == null ? 24 : hour(e.to), who: list(e.who), takes: e.takes ?? null, fetches: e.fetches ?? null, travel: e.travel ?? 15 }; if (out.last === day && out.to <= out.from) throw new Error(`'${e.what}' ends before it begins`); [...out.who, out.takes, out.fetches].filter(Boolean).forEach(person); return out; });
    const escorted = (e) => e.who.some((n) => person(n).minds), small = (e) => e.who.filter((n) => !person(n).alone), needs = (e) => !e.home && !escorted(e) && small(e).length > 0, HAND = 1 / 12;
    /** Where somebody has to be on a day: [{ event, from, to, role: 'there' | 'takes' | 'fetches' | 'usual', lost }]. Of two at once the weightier holds, the other is `lost`. */
    function stays(name, day) {
        const out = []; for (const e of all) { if (day < e.day || day > e.last) continue; const a = day === e.day ? e.from : 0, b = day === e.last ? e.to : 24; if (e.who.includes(name)) out.push({ event: e, from: a, to: b, role: e.usual ? 'usual' : 'there' }); else { if (e.takes === name && day === e.day) out.push({ event: e, from: a - HAND, to: a, role: 'takes' }); if (e.fetches === name && day === e.last) out.push({ event: e, from: b, to: b + HAND, role: 'fetches' }); } }
        const weight = { there: 3, takes: 2, fetches: 2, usual: 1 }; out.sort((a, b) => weight[b.role] - weight[a.role] || a.from - b.from); const kept = [];
        for (const s of out) { const other = kept.find((q) => { if (q.event === s.event) return false; if (q.event.home && s.event.home) return q.from < s.to && s.from < q.to; const way = q.event.at && q.event.at === s.event.at ? 0 : Math.min(q.event.travel, s.event.travel) / 120; return q.from < s.to + way && s.from < q.to + way; }); if (other) { s.lost = true; s.other = other; } else kept.push(s); } return out.sort((a, b) => a.from - b.from);
    }
    const away = (name, day, a, b) => stays(name, day).some((s) => !s.lost && !s.event.home && s.from - s.event.travel / 60 < b && a < s.to + s.event.travel / 60), busy = (name, day, a, b) => stays(name, day).some((s) => s.from - s.event.travel / 120 < b && a < s.to + s.event.travel / 120);
    /** Who could go: those who live here, and only if none of them can, a helper. */
    const could = (day, a, b, not = []) => { const c = [...by.values()].filter((p) => p.minds && !not.includes(p.name) && !busy(p.name, day, a, b)), own = c.filter((p) => !p.helper); return (own.length ? own : c).map((p) => p.name); };
    const help = (c) => (c.length ? ` ${c.length > 1 ? and(c).replace(' and ', ' or ') : c[0]} could.` : ' Nobody is free then.'), faults = [], when = (d, h) => `${DAYS[d]} at ${clockWord(h)}`;
    for (const e of all) {
        if (needs(e)) for (const [role, h, day, word] of [['takes', e.from, e.day, 'takes'], ['fetches', e.to, e.last, 'fetches']]) { if (e[role]) continue; const c = could(day, role === 'takes' ? h - e.travel / 60 : h, role === 'takes' ? h : h + e.travel / 60); faults.push({ kind: role === 'takes' ? 'take' : 'fetch', day, at: h, who: and(small(e)), event: e, could: c, says: `${when(day, h)}: nobody ${word} ${and(small(e))} ${role === 'takes' ? 'to' : 'from'} ${e.what}.${help(c)}` }); }
    }
    for (const p of by.values()) for (let d = 0; d < 7; d++) for (const s of stays(p.name, d)) if (s.lost) { const run = s.role === 'takes' || s.role === 'fetches', c = run ? could(d, s.from, s.to, [p.name]) : [], doing = (q) => ({ takes: `taking ${and(q.event.who)} to ${q.event.what}`, fetches: `fetching ${and(q.event.who)} from ${q.event.what}` }[q.role] ?? q.event.what); faults.push({ kind: 'clash', day: d, at: Math.max(s.from, s.other.from), who: p.name, event: s.event, other: s.other.event, role: s.role, could: c, says: `${when(d, Math.max(s.from, s.other.from))}: ${p.name} is wanted twice, ${doing(s.other)} and ${doing(s)}.${run ? help(c) : ''}` }); }
    // A small one at home with nobody who can mind it.
    for (const p of by.values()) if (!p.alone && !p.helper) for (let d = 0; d < 7; d++) { let run = null; for (let h = 7; h <= 21.01; h += 0.25) { const alone = h < 21 && !away(p.name, d, h, h + 0.01) && ![...by.values()].some((q) => q.minds && (q.helper ? stays(q.name, d).some((s) => s.event.home && !s.lost && s.from <= h && h < s.to) : !away(q.name, d, h, h + 0.01))); if (alone) { run ??= h; } else if (run !== null) { if (h - run >= 0.5) { const c = could(d, run, h); faults.push({ kind: 'alone', day: d, at: run, to: h, who: p.name, could: c, says: `${when(d, run)}: ${p.name} is at home alone till ${clockWord(h)}.${help(c)}` }); } run = null; } } }
    faults.sort((a, b) => a.day - b.day || a.at - b.at);
    /** How full somebody's week is: hours a day given to what is not usual, the way there with it, and how many things. */
    const load = (name) => { const days = DAYS.map((_, d) => stays(name, d).filter((s) => s.role !== 'usual').reduce((v, s) => v + Math.min(14, Math.min(s.to, 21.5) - Math.max(s.from, 7) + (s.event.home ? 0 : 2 * s.event.travel / 60)), 0)); return { days, sum: days.reduce((a, b) => a + b, 0), things: new Set(DAYS.flatMap((_, d) => stays(name, d).filter((s) => s.role !== 'usual').map((s) => s.event.id))).size, free: DAYS.map((_, d) => d).filter((d) => days[d] === 0) }; };
    const begin = later.map((q) => { const on = (Date.parse(q.on + 'T00:00:00Z') - start) / 864e5; if (Number.isNaN(on)) throw new Error(`'${q.on}' is no date`); const at = on - (q.days ?? 0); return { ...q, days: q.days ?? 0, on, date: new Date(start + on * 864e5), at, state: q.begun ? 'begun' : at < 0 ? 'late' : at < 7 ? 'now' : 'later' }; }).filter((q) => q.on >= 7).sort((a, b) => a.on - b.on);
    return { from, home, start, people: [...by.values()], events: all, faults, begin, stays, load, could, needs, date: (d) => new Date(start + d * 864e5), with: (event, change) => readWeek({ from, people, home, later, events: events.map((e, i) => ((e.id ?? i) === (event.id ?? event) ? { ...e, ...change } : e)) }) };
}
