// lib/plan/output.js: an answer as pictures, a report, a workbook and a calendar.

import { localZone } from '/lib/figure/time.js';
import { DAY, PlanError, idOf, minuteOf, nameOf, percent, round, sayMinutes, stamp, sum, weekdayOf } from './common.js';
import { chanceFigure, gantt, valueFigure } from './project/gantt.js';
import { rosterPicture } from './roster/roster.js';
import { timetablePicture } from './timetable/timetable.js';
import { meetingsPicture } from './timetable/meetings.js';
import { routesPicture } from './routes/routes.js';
import { packingPicture } from './routes/pack.js';
import { toneOf } from './draw.js';

/** The picture of an answer; `options` are those of its kind's picture. */
export function draw(problem, answer, options = {}) {
    switch (answer.kind) {
        case 'project': return gantt(problem, answer, options);
        case 'roster': return rosterPicture(answer, options);
        case 'timetable': return timetablePicture(answer, options);
        case 'meetings': return meetingsPicture(problem, answer, options);
        case 'routes': case 'tour': return routesPicture(problem, answer, options);
        case 'packing': return packingPicture(answer, options);
        default: throw new PlanError([`There is no picture of the kind '${answer.kind}'.`]);
    }
}

// ---- tables -----------------------------------------------------------------------------

/** A moment of the wall clock as a workbook has it. */
const date = (text) => new Date(minuteOf(text) * 6e4), num = (v, digits = 2) => (v === null || v === undefined ? null : +v.toFixed(digits)), join = (l) => l.join(', ');

/** The answer as tables: { name: rows }, a row being an object with its columns' titles as names. */
export function tables(problem, answer) {
    const out = {}, a = answer;
    if (a.kind === 'project') {
        const by = new Map(problem.resources ? problem.resources.map((r) => [idOf(r), nameOf(r)]) : []);
        out.Tasks = a.tasks.map((t) => ({ Task: t.name, ...(t.group === undefined ? {} : { Group: t.group }), Start: date(t.start), End: date(t.finish), Days: num(t.days), Who: join(t.people.map((p) => by.get(p) || p)), 'Room to slip, days': num(t.slack), Critical: t.chain ? 'yes' : '', ...(a.cost ? { Cost: t.cost ?? null } : {}) }));
        if (a.use.length) out.People = a.use.map((u) => ({ Name: u.name, Days: num(u.days), 'Share of the time': num(u.share, 3) }));
        out.Assignments = a.use.flatMap((u) => u.spans.map((s) => ({ Name: u.name, Task: (a.tasks.find((t) => t.id === s.task) || {}).name || s.task, From: date(s.from), To: date(s.to), Amount: s.amount })));
    } else if (a.kind === 'roster') {
        const short = new Map(a.shifts.map((s) => [s.id, s.short]));
        out.Roster = a.people.map((p) => ({ Name: p.name, ...Object.fromEntries(a.dates.map((d, i) => [d, p.days[i] ? short.get(p.days[i]) : p.off.includes(d) ? '-' : ''])), Hours: num(p.hours), Contract: num(p.target) }));
        out.Fairness = a.people.map((p) => ({ Name: p.name, Hours: num(p.hours), Contract: num(p.target), 'Weekend shifts': p.weekend, 'Fair part of them': num(p.fairWeekend, 1), Nights: p.nights, 'Fair part of nights': num(p.fairNights, 1), Wishes: p.wishes, Met: p.met }));
        out.Shifts = a.shifts.map((s) => ({ Short: s.short, Shift: s.name, From: minuteText(s.from), To: minuteText(s.to), Hours: num(s.hours) }));
        if (a.gaps.length) out.Missing = a.gaps.map((g) => ({ Date: g.date, Need: g.text, There: g.got, Missing: g.short }));
    } else if (a.kind === 'timetable') {
        const name = (kind) => { const m = new Map(a[kind].map((x) => [x.id, x.name])); return (id) => m.get(id) || id || ''; }, c = name('classes'), t = name('teachers'), r = name('rooms');
        out.Lessons = a.lessons.slice().sort((x, y) => a.days.indexOf(x.day) - a.days.indexOf(y.day) || x.period - y.period).map((l) => ({ Day: l.day, Period: l.period, Length: l.length, Subject: l.subject, Class: join(l.classes.map(c)), Teacher: join(l.teachers.map(t)), Room: r(l.room) }));
        const slots = a.days.flatMap((d, i) => Array.from({ length: a.periods[i] }, (_, k) => [d, k + 1]));
        for (const [kind, title, other] of [['classes', 'Classes', (l) => join(l.teachers.map(t))], ['teachers', 'Teachers', (l) => join(l.classes.map(c))]]) out[title] = slots.map(([d, k]) => ({ When: `${d} ${k}`, ...Object.fromEntries(a[kind].map((q) => { const l = a.lessons.find((x) => x[kind].includes(q.id) && x.day === d && x.period <= k && x.period + x.length > k); return [q.name, l ? `${l.subject} ${other(l)} ${r(l.room)}`.trim() : '']; })) }));
    } else if (a.kind === 'meetings') {
        out.Meetings = a.meetings.map((m) => ({ Meeting: m.name, Start: date(m.start), End: date(m.finish), Zone: a.zone, Comes: join(m.people.filter((p) => p.comes).map((p) => p.name)), Misses: join(m.people.filter((p) => !p.comes).map((p) => p.name)) }));
        out.Clocks = a.meetings.flatMap((m) => m.people.map((p) => ({ Meeting: m.name, Person: p.name, 'Begins there at': date(p.local), Zone: p.zone, 'Minutes outside hours': p.outside, 'Minutes disliked': p.disliked })));
    } else if (a.kind === 'routes') {
        out.Rounds = a.routes.map((r) => ({ Vehicle: r.name, Out: r.leave, Back: r.back, Stops: r.visits.length, 'On the way, min': num(r.travel, 0), 'Waits, min': num(r.waits, 0), ...r.load, 'Full, %': num(r.full * 100, 0) }));
        out.Stops = a.routes.flatMap((r) => r.visits.map((v, i) => ({ Vehicle: r.name, Place: i + 1, Stop: v.name, Arrives: v.arrive, Begins: v.begin, Leaves: v.leave, ...v.load })));
        if (a.left.length) out['Not done'] = a.left.map((l) => ({ Stop: l.name, Why: l.why }));
    } else if (a.kind === 'tour') out.Stops = a.visits.map((v, i) => ({ Place: i + 1, Stop: v.name, Arrives: v.arrive, Begins: v.begin, Leaves: v.leave, 'Late, min': num(v.late, 0) }));
    else if (a.kind === 'packing') {
        out.Bins = a.bins.map((b) => ({ Bin: `${b.name} ${b.n}`, Items: b.items.length, 'Full, %': num(b.full * 100, 0), Weight: num(b.weight) }));
        out.Items = a.bins.flatMap((b) => b.items.map((i) => ({ Bin: `${b.name} ${b.n}`, Order: i.n, Item: i.id, Across: num(i.at[0]), Along: num(i.at[1]), ...(a.flat ? {} : { Up: num(i.at[2]) }), Size: i.size.map((v) => round(v, 2)).join(' x '), Stop: i.stop })));
        if (a.left.length) out['Left over'] = a.left.map((l) => ({ Item: l.id, Why: l.why }));
    }
    return Object.fromEntries(Object.entries(out).filter(([, rows]) => rows.length));
}
const minuteText = (m) => stamp(((m % DAY) + DAY) % DAY).slice(11);

// ---- workbook ---------------------------------------------------------------------------

/** The answer as a workbook of bro.sheet: what it says, its tables and its picture. */
export function workbook(problem, answer, { picture = true } = {}) {
    const about = [answer.quality.sentence, ...answer.why, ...(answer.changed ? [answer.changed.say] : []), ...answer.faults, ...answer.notes, ...(answer.assumed || [])].map((s) => ({ [answer.name]: s })), all = tables(problem, answer), book = bro.sheet.from({ About: about, ...all }, { formulas: false });
    const s = book.sheet('About');
    s.column('A', 110); s.style(`A2:A${about.length + 1}`, { wrap: true, valign: 'top' });
    for (const [name, rows] of Object.entries(all)) {
        const sheet = book.sheet(name), last = rows.length + 1;
        Object.keys(rows[0]).forEach((k, i) => { const c = bro.sheet.columnName(i + 1); if (rows.some((r) => r[k] instanceof Date)) { sheet.style(`${c}2:${c}${last}`, { format: 'yyyy-mm-dd hh:mm' }); sheet.column(c, 17); } });
    }
    if (answer.kind === 'roster') {
        const sheet = book.sheet('Roster'), tone = new Map(answer.shifts.map((x, i) => [x.id, toneOf(i)[0]])), first = bro.sheet.columnName(2), end = bro.sheet.columnName(answer.dates.length + 1);
        sheet.column(`${first}:${end}`, 5); sheet.freeze('B2'); sheet.style(`${first}1:${end}1`, { rotate: 90, align: 'center' });
        answer.people.forEach((p, r) => p.days.forEach((d, i) => { if (d) sheet.style(`${bro.sheet.columnName(i + 2)}${r + 2}`, { fill: tone.get(d), align: 'center' }); }));
    }
    if (picture) { const p = draw(problem, answer); book.add('Picture').image('A1', p.png(), { width: Math.round(p.width), height: Math.round(p.height), alt: `${answer.name}. ${answer.quality.sentence}` }); }
    return book;
}

// ---- calendar ---------------------------------------------------------------------------

const slug = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

/**
 * The answer as events of bro.calendar. The same item has the same uid when a plan is given out again,
 * so that a calendar moves it and does not have it twice.
 * @param {{zone?: string, who?: string, weeks?: number}} [options] - `zone` is whose clock the plan is on, the machine's
 *   by default; `who` takes only what one person, teacher, class or vehicle has to do; `weeks` is how long a timetable goes on
 */
export function events(problem, answer, { zone = localZone(), who = null, weeks = null } = {}) {
    const a = answer, out = [], add = (id, summary, from, to, more = {}) => out.push(bro.calendar.event({ uid: `plan-${slug(a.name)}-${slug(id)}`, summary, start: stamp(from), end: stamp(to), zone, ...more }));
    if (a.kind === 'project') {
        const names = new Map((problem.resources || []).map((r) => [idOf(r), nameOf(r)]));
        for (const t of a.tasks) { if (who !== null && !t.people.includes(who)) continue; const s = minuteOf(t.start), f = minuteOf(t.finish); add(t.id, t.name, s, Math.max(f, s + (t.milestone ? 15 : 1)), { description: [t.people.length ? `With ${t.people.map((p) => names.get(p) || p).join(', ')}.` : '', t.chain ? 'The end hangs on this.' : `Room to slip: ${round(t.slack)} days.`].filter(Boolean).join(' '), ...(t.group === undefined ? {} : { categories: [String(t.group)] }) }); }
    } else if (a.kind === 'roster') {
        const shifts = new Map(a.shifts.map((s) => [s.id, s]));
        for (const p of a.people) if (who === null || p.id === who) p.days.forEach((d, i) => { if (!d) return; const s = shifts.get(d), day = minuteOf(a.dates[i]); add(`${p.id}-${a.dates[i]}`, who === null ? `${s.name}: ${p.name}` : s.name, day + s.from, day + s.to); });
    } else if (a.kind === 'timetable') {
        if (!problem.start || !a.times || !a.times.every((t) => Array.isArray(t) && t.length === 2)) throw new PlanError(['A timetable goes into a calendar when the problem has a start (a date in its first week) and times, a pair like [\'8:00\', \'8:45\'] for each period.']);
        const monday = minuteOf(problem.start) - weekdayOf(minuteOf(problem.start)) * DAY, at = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; }, days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
        for (const l of a.lessons) {
            if (who !== null && !l.classes.includes(who) && !l.teachers.includes(who) && l.room !== who) continue;
            const day = monday + days.indexOf(l.day) * DAY;
            if (day < monday) throw new PlanError([`The day '${l.day}' is no day of the week.`]);
            // What falls before the first day of school begins a week later.
            const first = day < Math.floor(minuteOf(problem.start) / DAY) * DAY ? day + 7 * DAY : day;
            add(`${l.lesson}-${l.n}`, `${l.subject} ${l.classes.join(', ')}`, first + at(a.times[l.period - 1][0]), first + at(a.times[l.period + l.length - 2][1]), { rule: `FREQ=WEEKLY${weeks ? `;COUNT=${weeks}` : ''}`, ...(l.room ? { location: l.room } : {}), description: l.teachers.join(', ') });
        }
    } else if (a.kind === 'meetings') {
        for (const m of a.meetings) if (who === null || m.people.some((p) => p.id === who)) add(m.id, m.name, minuteOf(m.start), minuteOf(m.finish), { zone: a.zone, description: m.people.map((p) => `${p.name}: ${p.local.replace('T', ' ')} (${p.zone})`).join('\n') });
    } else if (a.kind === 'routes') {
        if (!problem.date) throw new PlanError(['Rounds go into a calendar when the problem has a date, like \'2026-03-02\'.']);
        const day = minuteOf(problem.date);
        for (const r of a.routes) if (who === null || r.vehicle === who) add(r.vehicle, `${r.name}: ${r.visits.length} stops`, day + Math.floor(r.minutes[0]), day + Math.ceil(r.minutes[1]), { description: r.visits.map((v, i) => `${i + 1}. ${v.begin} ${v.name}`).join('\n') });
    } else throw new PlanError([`An answer of the kind '${a.kind}' has no dates for a calendar.`]);
    return out;
}

// ---- report -----------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fluid = (svg) => `<div class="fig">${svg.replace(/<svg ([^>]*?)width="[^"]*" height="[^"]*"/, '<svg $1width="100%"')}</div>`;
const cell = (v) => (v === null || v === undefined ? '' : v instanceof Date ? stamp(v.getTime() / 6e4).replace('T', ' ') : typeof v === 'number' ? round(v, 2) : esc(v));
const tableOf = (rows) => { const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))], right = keys.map((k) => rows.some((r) => typeof r[k] === 'number')), cls = (i) => (right[i] ? ' class="n"' : ''); return `<table><thead><tr>${keys.map((k, i) => `<th${cls(i)}>${esc(k)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${keys.map((k, i) => `<td${cls(i)}>${cell(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`; };
const STYLE = `.plan{font:11pt/1.45 system-ui,sans-serif;color:#16181d;background:#fff;max-width:1050px}
.plan h1{font-size:20pt;margin:0 0 4pt}.plan h2{font-size:13pt;margin:18pt 0 5pt;break-after:avoid}
.plan .lead{font-size:12.5pt;margin:0 0 8pt}.plan .bad{color:#a4281c;font-weight:600}.plan .fig{margin:8pt 0;break-inside:avoid}
.plan table{border-collapse:collapse;font-size:9pt;width:100%}.plan th{text-align:left;border-bottom:1px solid #8a8f9a;padding:3px 6px}
.plan td{border-bottom:1px solid #e4e6ea;padding:2px 6px;vertical-align:top}.plan .n{text-align:right}.plan tr{break-inside:avoid}.plan small{color:#565b66}`;
// Tables that are wide by nature: the picture shows the same.
const DRAWN = new Set(['Roster', 'Classes', 'Teachers']);

/**
 * A report as HTML: how good the plan is, why it is so, its picture and its tables.
 * @param {{chance?: Object, progress?: Object, title?: string, each?: boolean}} [options] - for a project what `chances` and `progress`
 *   gave; `each` adds the week of every class and teacher to a timetable's report
 * @returns {string} what goes into a page's body
 */
export function report(problem, answer, { chance = null, progress = null, title = answer.name, each = false } = {}) {
    const a = answer, out = [`<h1>${esc(title)}</h1>`, `<p class="lead">${esc(a.quality.sentence)}</p>`], list = (l) => `<ul>${l.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`, part = (h, body) => out.push(`<h2>${esc(h)}</h2>${body}`);
    if (a.faults.length) out.push(`<p class="bad">This plan breaks rules:</p>${list(a.faults)}`);
    out.push(fluid(draw(problem, a, a.kind === 'project' && progress ? { now: progress.now } : {}).svg()));
    part('Why this plan', list(a.why));
    if (a.changed) part('What changed', `<p>${esc(a.changed.say)}</p>`);
    if (progress) part('How it goes', list(progress.says) + fluid(valueFigure(progress, a).svg()) + tableOf(progress.tasks.map((t) => ({ Task: t.name, 'Planned, %': +(t.planned * 100).toFixed(0), 'Done, %': +(t.done * 100).toFixed(0), 'Planned end': date(t.plannedFinish), 'End now': date(t.finish), 'Days later': +t.later.toFixed(1) }))));
    if (chance) part('When it will really be done', list(chance.says) + fluid(chanceFigure(chance).svg()) + `<p><small>${esc(chance.assumed.join(' '))}</small></p>`);
    if (each && a.kind === 'timetable') for (const q of [...a.classes, ...a.teachers]) out.push(fluid(timetablePicture(a, { of: q.id }).svg()));
    for (const [name, rows] of Object.entries(tables(problem, a))) if (!DRAWN.has(name)) part(name, tableOf(rows));
    const notes = [...a.notes, ...(a.assumed || [])];
    if (notes.length) part('To know', list(notes));
    return `<style>${STYLE}</style><div class="plan">${out.join('\n')}</div>`;
}

/**
 * Writes an answer to a file by its ending: .html and .pdf the report, .xlsx (or .ods) the workbook, .ics the
 * calendar, .svg and .png the picture, .json the answer. `options` are those of what is written.
 */
export function save(path, problem, answer, options = {}) {
    const kind = path.split('.').pop().toLowerCase(), fs = require('fs');
    if (kind === 'svg' || kind === 'png') draw(problem, answer, options).save(path);
    else if (kind === 'xlsx' || kind === 'ods') workbook(problem, answer, options).save(path);
    else if (kind === 'ics') bro.calendar.save(path, events(problem, answer, options), { name: answer.name });
    else if (kind === 'json') fs.writeFileSync(path, JSON.stringify(answer, null, 1));
    else if (kind === 'html') fs.writeFileSync(path, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(options.title || answer.name)}</title><body>${report(problem, answer, options)}</body></html>`);
    else if (kind === 'pdf') {
        // Laid out in the page, where nobody sees it, for as long as it takes to print.
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-20000px;top:0;width:1050px';
        host.innerHTML = report(problem, answer, options);
        document.body.append(host);
        try { bro.pdf.print(host, { path, size: 'A4', landscape: true, margins: '14mm', title: options.title || answer.name }); } finally { host.remove(); }
    } else throw new PlanError([`Save as .html, .pdf, .xlsx, .ods, .ics, .svg, .png or .json, not .${kind}.`]);
    return path;
}

/** An answer in a few lines of text, for a terminal or a chat. */
export function say(answer) {
    const hours = answer.kind === 'routes' ? [`${answer.routes.map((r) => `${r.name}: ${r.visits.length} stops, ${r.leave} to ${r.back}, ${sayMinutes(r.travel)} on the way`).join('\n')}`] : answer.kind === 'packing' && answer.bins.length ? [`On average ${percent(sum(answer.bins, (b) => b.full) / answer.bins.length)} full.`] : [];
    return [`${answer.name}: ${answer.quality.sentence}`, ...answer.why, ...hours, ...(answer.changed ? [answer.changed.say] : []), ...answer.faults].join('\n');
}
