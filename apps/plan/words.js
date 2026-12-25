// apps/plan/words.js: a sentence turned into a change of the problem. It is a small set of plain
// forms, matched one after another; what fits none is refused with examples, never guessed at.

import { DAY, MONTHS, count, dateOf, idOf, listed, many, minuteOf, nameOf, sayDay } from '/lib/plan/common.js';
import { Lost } from '/lib/kit/plainly.js';
import { Calendar, lengthOf, weekdays } from '/lib/plan/calendar.js';

const told = (date) => sayDay(minuteOf(date));
const LONG = String.raw`\d+(?:\.\d+)?\s*(?:min|hours?|h|days?|d|weeks?|w)\b`;
export const DATE = String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}\.? [a-z]{3,9}`;
/** A form; %L is a length of time, %D a date. */
const form = (text) => new RegExp(`^${text.replaceAll('%L', `(${LONG})`).replaceAll('%D', `(${DATE})`)}$`, 'i');

/** What can be said, for the field and for those who were not understood. */
export const EXAMPLES = {
    none: ['new project Kitchen', 'new roster Ward from 2026-03-02 for 14 days'],
    project: ['paint the hall for 2 days', 'add Paint 2 days after Plaster needs Tom', 'Paint takes 1 day longer', 'move Paint to Friday', 'Paint after Floor', 'Paint not before 12 March', 'Paint by 20 March', 'done by 2026-04-17', 'Tom is off on 5 March to 7 March', 'add person Ann who can tiling', 'remove Paint'],
    roster: ['shift Early from 7:00 to 15:00', '3 on Early mon-fri', 'add Ann 36 h', 'Ann is off on 5 March', 'Ann wants off on 8 March', 'Ann works Early on 9 March', 'at most 5 days in a row', '11 hours rest', 'remove Ann'],
};

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The item somebody means: by its id or name, or by a part of the name that only one has. */
export function meant(list, words, what) {
    const l = many(list), w = words.trim().toLowerCase(), exact = l.filter((x) => same(idOf(x), w) || same(nameOf(x), w)), part = exact.length ? exact : l.filter((x) => nameOf(x).toLowerCase().includes(w));
    if (part.length === 1) return part[0];
    throw new Error(part.length ? `"${words}" may be ${listed(part.map(nameOf))}` : `There is no ${what} "${words}"${l.length ? `; there are ${listed(l.map(nameOf), 12)}` : ''}`);
}
const maybe = (list, words) => { try { return meant(list, words, ''); } catch (_) { return null; } };

/** '2026-03-05' of '5 March', the first such day from half a year before the plan's start on. */
export function dayOf(text, start) {
    if (/^\d{4}/.test(text)) { if (Number.isNaN(minuteOf(text))) throw new Error(`"${text}" is no date`); return text; }
    const [, d, name] = /^(\d+)\.? ([a-z]+)$/i.exec(text), m = MONTHS.findIndex((x) => same(x, name.slice(0, 3))), from = minuteOf(start) - 183 * DAY;
    for (let y = +dateOf(from).slice(0, 4), k = 0; m >= 0 && k < 2; k++) { const day = `${y + k}-${String(m + 1).padStart(2, '0')}-${d.padStart(2, '0')}`; if (minuteOf(day) >= from) return day; }
    throw new Error(`"${text}" is no date`);
}
const spanOf = (a, b, start) => (b ? [dayOf(a, start), dayOf(b, start)] : dayOf(a, start));
/** Adds a day or a span to days off, which may be one date, a list, or not there. */
const andOff = (off, span) => [...many(off), span];
const words = (text) => text.split(/\s*(?:,|\band\b)\s*/i).filter(Boolean);

function project(p, text) {
    const tasks = p.tasks, base = new Calendar(p.calendar, minuteOf(p.start)), task = (w) => meant(tasks, w, 'task');
    // What is waited for may have a lag: Floor+2ed.
    const link = (w) => { const m = /^(.*?)((?::\s*(?:FS|SS|FF|SF))?\s*(?:[+-]\s*\d+(?:\.\d+)?\s*[a-z]+)?)$/i.exec(w), exact = maybe(tasks, w); return exact ? idOf(exact) : idOf(task(m[1])) + m[2].replace(/\s+/g, ''); };
    const needs = (list) => list.map((w) => { const r = maybe(p.resources, w); if (r) return idOf(r); const s = many(p.resources).flatMap((x) => many(x.skills)).find((x) => same(x, w)); if (s) return s; throw new Error(`Nobody is called "${w}" or can do it; say: add person ${w}`); });
    const written = (minutes) => (minutes % base.day === 0 ? `${minutes / base.day}d` : minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}min`);
    let m;
    if ((m = form(String.raw`add (?:person|resource) (.+?)(?: who can (.+))?`).exec(text))) { p.resources = [...many(p.resources), { id: m[1].trim(), ...(m[2] ? { skills: words(m[2]) } : {}) }]; return `${m[1]} is there`; }
    if ((m = form('add (?:task )?(.+?) %L(?: after (.+?))?(?: needs? (.+?))?').exec(text))) { const t = { id: m[1].trim(), duration: m[2].replace(/\s+/g, '') }; if (m[3]) t.after = words(m[3]).map(link); if (m[4]) t.needs = needs(words(m[4])); tasks.push(t); return `${t.id} is added, for ${m[2].replace(/^(\d[\d.]*)\s*d(?:ays?)?$/i, (_, n) => count(+n, 'day'))}`; }
    if ((m = form('(.+?) takes %L (longer|more|shorter|less)').exec(text))) {
        const t = task(m[1]), by = lengthOf(m[2], base).minutes * (/longer|more/i.test(m[3]) ? 1 : -1), add = (v) => written(Math.max(0, lengthOf(v, base).minutes + by));
        if (t.guess) t.guess = t.guess.map(add); else t.duration = add(t.duration ?? 0);
        return `${nameOf(t)} takes ${t.guess ? t.guess[1] : t.duration}`;
    }
    if ((m = form('(.+?) takes %L').exec(text))) { const t = task(m[1]); delete t.guess; t.duration = m[2].replace(/\s+/g, ''); return `${nameOf(t)} takes ${t.duration}`; }
    if ((m = form('(?:all )?done by %D').exec(text))) { p.deadline = dayOf(m[1], p.start); return `the deadline is ${told(p.deadline)}`; }
    if ((m = form('(.+?) not before %D').exec(text))) { const t = task(m[1]); t.notBefore = dayOf(m[2], p.start); return `${nameOf(t)} begins on ${told(t.notBefore)} at the soonest`; }
    if ((m = form('(.+?) by %D').exec(text))) { const t = task(m[1]); t.deadline = dayOf(m[2], p.start); return `${nameOf(t)} is to be done by ${told(t.deadline)}`; }
    if ((m = form('(.+?) is off (?:on|from) %D(?: to %D)?').exec(text))) { const r = meant(p.resources, m[1], 'person'); r.off = andOff(r.off, spanOf(m[2], m[3], p.start)); return `${nameOf(r)} is off`; }
    if ((m = form('rename (.+?) to (.+)').exec(text))) { const t = task(m[1]), was = nameOf(t); t.name = m[2]; return `${was} is called ${m[2]}`; }
    if ((m = form('the project starts on %D').exec(text))) { p.start = dayOf(m[1], p.start) + String(p.start).slice(10); return `the project starts on ${told(p.start)}`; }
    if ((m = /^work ((?:mon|tue|wed|thu|fri|sat|sun)(?:-(?:mon|tue|wed|thu|fri|sat|sun))?)$/i.exec(text))) { p.calendar = { ...(typeof p.calendar === 'object' ? p.calendar : {}), days: m[1] }; return `it is worked on ${m[1]}`; }
    if ((m = form('no work on %D').exec(text))) { const day = dayOf(m[1], p.start), c = typeof p.calendar === 'object' ? p.calendar : {}; p.calendar = { ...c, holidays: [...many(c.holidays), day] }; return `there is no work on ${told(day)}`; }
    const leaves = (m = form('remove (.+)').exec(text)) && !maybe(tasks, m[1]) && maybe(p.resources, m[1]);
    if (leaves) {
        const id = idOf(leaves);
        p.resources = many(p.resources).filter((r) => r !== leaves);
        for (const t of tasks) if (t.needs) { if (typeof t.needs === 'object' && !Array.isArray(t.needs)) delete t.needs[id]; else t.needs = many(t.needs).filter((w) => w !== id); }
        return `${nameOf(leaves)} is taken out`;
    }
    if (m) {
        const t = task(m[1]), id = idOf(t), before = many(t.after);
        p.tasks = tasks.filter((x) => x !== t);
        // Those that waited for it wait for what it waited for.
        for (const x of p.tasks) if (many(x.after).some((a) => linked(a, id))) x.after = [...new Set(many(x.after).flatMap((a) => (linked(a, id) ? before : [a])))];
        for (const r of many(p.risks)) if (r.adds) delete r.adds[id];
        return `${nameOf(t)} is taken out`;
    }
    if ((m = form('(.+?) needs? (.+)').exec(text))) { const t = task(m[1]); t.needs = needs(words(m[2])); return `${nameOf(t)} needs ${m[2]}`; }
    if ((m = form('(.+?) after (.+)').exec(text))) { const t = task(m[1]); t.after = [...many(t.after), ...words(m[2]).map(link)]; return `${nameOf(t)} waits for ${m[2]}`; }
    return null;
}
const linked = (a, id) => (typeof a === 'object' ? String(a.task) === id : String(a) === id || (String(a).startsWith(id) && /^\s*(?::|[+-]\s*\d)/.test(String(a).slice(id.length))));

function roster(p, text) {
    const person = (w) => meant(p.people, w, 'person'), shift = (w) => idOf(meant(p.shifts, w, 'shift')), rule = (k, v) => { p.rules = { ...p.rules, [k]: +v }; };
    let m;
    if ((m = form(String.raw`shift (.+?) (?:from )?(\d{1,2}:\d{2}) (?:to|until) (\d{1,2}:\d{2})`).exec(text))) { const old = p.shifts.find((s) => same(idOf(s), m[1]) || same(nameOf(s), m[1])); if (old) Object.assign(old, { from: m[2], to: m[3] }); else p.shifts.push({ id: m[1].trim(), from: m[2], to: m[3] }); return `${m[1]} is from ${m[2]} to ${m[3]}`; }
    if ((m = form(String.raw`(\d+) on (.+?)(?: (?:on )?((?:mon|tue|wed|thu|fri|sat|sun)[a-z, -]*))?`).exec(text))) {
        const id = shift(m[2]), days = m[3] && m[3].trim(), on = (d) => (d === undefined ? 'every' : [...(weekdays(d) || [])].sort().join());
        if (days && !weekdays(days)) throw new Error(`"${days}" are no days; say mon-fri`);
        const old = p.needs.find((n) => n.shift === id && n.skill === undefined && n.dates === undefined && on(n.days) === on(days || undefined));
        if (old) { old.count = +m[1]; if (old.most < old.count) old.most = old.count; } else p.needs.push({ shift: id, count: +m[1], ...(days ? { days } : {}) });
        return `${m[1]} are needed on ${id}`;
    }
    if ((m = form(String.raw`at most (\d+) days in a row`).exec(text))) { rule('inRow', m[1]); return `at most ${m[1]} days in a row`; }
    if ((m = form(String.raw`at most (\d+) nights in a row`).exec(text))) { rule('nightsInRow', m[1]); return `at most ${m[1]} nights in a row`; }
    if ((m = form(String.raw`at most (\d+) weekends`).exec(text))) { rule('weekends', m[1]); return `at most ${m[1]} weekends`; }
    if ((m = form(String.raw`(\d+) (?:h|hours) (?:of )?rest`).exec(text))) { rule('rest', m[1]); return `${m[1]} h of rest`; }
    if ((m = form(String.raw`add (.+?)(?: (\d+) (?:h|hours))?(?: who can (.+))?`).exec(text))) { p.people.push({ id: m[1].trim(), ...(m[2] ? { hours: +m[2] } : {}), ...(m[3] ? { skills: words(m[3]) } : {}) }); return `${m[1]} is there`; }
    if ((m = form('(.+?) is off (?:on|from) %D(?: to %D)?').exec(text))) {
        const q = person(m[1]), span = spanOf(m[2], m[3], p.start), [a, b] = [].concat(span, span);
        q.off = andOff(q.off, span);
        // What was held there by hand gives way.
        for (const d of Object.keys(q.fixed || {})) if (d >= a && d <= (m[3] ? b : a)) delete q.fixed[d];
        return `${nameOf(q)} is off`;
    }
    if ((m = form('(.+?) (?:wants|wishes for) (.+?) on %D').exec(text))) { const q = person(m[1]), want = /^(?:a day )?off$/i.test(m[2]) ? 'off' : /^(?:to )?work$/i.test(m[2]) ? 'work' : shift(m[2]); q.wishes = [...many(q.wishes), { on: dayOf(m[3], p.start), want }]; return `${nameOf(q)} wishes for ${want}`; }
    if ((m = form(String.raw`(.+?) works (\d+) hours`).exec(text))) { const q = person(m[1]); q.hours = +m[2]; return `${nameOf(q)} works ${m[2]} h a week`; }
    if ((m = form('(.+?) works (.+?) on %D').exec(text))) { const q = person(m[1]), s = shift(m[2]); q.fixed = { ...q.fixed, [dayOf(m[3], p.start)]: s }; return `${nameOf(q)} works ${s}`; }
    if ((m = form('remove (.+)').exec(text))) { const q = person(m[1]); p.people = p.people.filter((x) => x !== q); return `${nameOf(q)} is taken out`; }
    return null;
}

/**
 * What a sentence does to a problem: { problem, said, fresh }, the problem being a new one; `fresh` when it is
 * another problem altogether. Throws an Error that says what was not understood.
 */
export function understand(sentence, problem) {
    const text = sentence.trim().replace(/[.!]$/, '').replace(/\s+/g, ' ');
    let m;
    if (!text) throw new Error('Nothing was said');
    if ((m = form('new project (.+?) from %D').exec(text))) return { fresh: true, said: `a new project, ${m[1]}`, problem: { kind: 'project', name: m[1], start: dayOf(m[2], '2026-07-01'), resources: [], tasks: [] } };
    if ((m = form(String.raw`new roster (.+?) from %D for (\d+) (days|weeks?)`).exec(text))) return { fresh: true, said: `a new roster, ${m[1]}`, problem: { kind: 'roster', name: m[1], start: dayOf(m[2], '2026-07-01'), days: +m[3] * (/^w/i.test(m[4]) ? 7 : 1), shifts: [], needs: [], people: [] } };
    const kind = problem ? problem.kind : 'none', next = problem && structuredClone(problem), said = kind === 'project' ? project(next, text) : kind === 'roster' ? roster(next, text) : null;
    if (said) return { problem: next, said, fresh: false };
    const hint = { none: 'Begin with “new project Kitchen”', project: 'Say what is to be done, as in “paint the hall for 2 days”', roster: 'Say who works or is off, as in “Ann is off on Friday”' }[kind];
    throw hint ? new Lost(sentence, hint) : new Error(`A ${kind} is changed in its text below; sentences are for projects and rosters`);
}
