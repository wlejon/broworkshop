// lib/plan/project/gantt.js: a project on a sheet: a row for each task with its bar on the days it
// takes, the chain that holds the end in red, how far each may slip, the days not worked in grey,
// what waits for what, the plan it is measured against, and below how busy everybody is.

import { figure, line, rule } from '/lib/figure/index.js';
import { DAY, MONTHS, count, dateOf, many, minuteOf, sayDay, weekdayOf } from '../common.js';
import { GRID, INK, LINE, MUTED, PAPER, Picture, RED, SHADE, textWidth, toneOf } from '../draw.js';
import { Calendar } from '../calendar.js';
import { linkOf } from './network.js';

const ROW = 24;

/**
 * @param {Object} problem @param {Object} answer
 * @param {{width?: number, baseline?: Object, now?: string, done?: Object, use?: boolean, arrows?: boolean, title?: string}} [options] -
 *   `width` in px (1050 fits A4 lying down with thin margins); `baseline` another answer, drawn as thin bars under these;
 *   `done` shares by task, drawn in the bars; `use: false` leaves the resources out
 */
export function gantt(problem, answer, { width = 1050, baseline = null, now = null, done = {}, use = true, arrows = true, title = answer.name } = {}) {
    const p = new Picture(width, 100, title), m = 24, tasks = answer.tasks, size = 11;
    const from = sayDay(minuteOf(answer.start)), until = sayDay(minuteOf(answer.finish)), lines = [`${from === until ? '' : `${from} to `}${until} ${answer.finish.slice(0, 4)}, ${count(+answer.days.toFixed(1), 'working day')}`];
    const top = p.head(title, lines, m), was = baseline && new Map(baseline.tasks.map((t) => [t.id, t]));
    // Groups in the order their first task comes, tasks by their start within them.
    const groups = [...new Set(tasks.map((t) => t.group))], rows = [];
    let spare = null;
    for (const g of groups) {
        if (g !== undefined) rows.push({ head: g });
        for (const t of tasks.filter((x) => x.group === g).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.finish < b.finish ? -1 : 1))) rows.push({ t });
    }
    const names = Math.min(width * 0.28, Math.max(90, ...rows.map((r) => textWidth(r.head ?? r.t.name, size, r.head ? 600 : 400))) + 14), people = new Map(answer.use.map((r) => [r.id, r.name]));
    const who = Math.min(width * 0.16, Math.max(0, ...tasks.map((t) => textWidth(t.people.map((k) => people.get(k)).join(', '), 9.5))) + 12);
    const x0 = m + names + who, x1 = width - m, times = [...tasks, ...(baseline ? baseline.tasks : [])];
    const lo = Math.floor(Math.min(...times.map((t) => minuteOf(t.start))) / DAY) * DAY, hi = Math.max(lo + DAY, Math.ceil(Math.max(...times.map((t) => minuteOf(t.finish)), now ? minuteOf(now) : 0) / DAY) * DAY), X = (t) => x0 + ((t - lo) / (hi - lo)) * (x1 - x0);
    const each = X(lo + DAY) - X(lo), calendar = new Calendar(problem.calendar, lo), head = 40, y0 = top + head, y1 = y0 + rows.length * ROW;

    // Days that are not worked, then the scale: months, and under them days or weeks.
    if (each > 1.5) for (let d = lo; d < hi; d += DAY) if (!calendar.works(d / DAY)) p.rect(X(d), y0 - 18, each, y1 - y0 + 18, SHADE);
    let last = -100;
    for (let d = lo; d < hi; d += DAY) {
        const date = new Date(d * 6e4), first = date.getUTCDate() === 1;
        if (first || d === lo) {
            p.line([[X(d), top], [X(d), y1]], first ? LINE : GRID, first ? 0.8 : 1);
            const next = Math.min(hi, Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1) / 6e4);
            p.text(X(d) + 4, top + 9, `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`, { size: 11, weight: 600, max: X(next) - X(d) - 6 });
        }
        const monday = weekdayOf(d) === 0;
        if (monday && each > 1.5) p.line([[X(d), y0 - 18], [X(d), y1]], GRID);
        const say = each >= 15 ? true : each * 7 >= 20 ? monday : first && each * 30 > 26;
        if (say && X(d) - last > 14) { p.text(each >= 15 ? X(d) + each / 2 : X(d) + 3, y0 - 9, each * 7 >= 20 ? date.getUTCDate() : '', { size: 9.5, fill: MUTED, anchor: each >= 15 ? 'middle' : 'start' }); last = X(d); }
    }
    p.line([[m, y0], [x1, y0]], LINE);

    const at = new Map();
    p.axis = { from: lo, day: each, x: x0 };
    let y = y0;
    for (const r of rows) {
        const mid = y + ROW / 2;
        if (r.head !== undefined) { p.rect(m, y + 2, x1 - m, ROW - 4, '#e9edf2'); p.text(m + 5, mid, r.head, { size, weight: 600, max: names + who }); y += ROW; continue; }
        const { t } = r, a = X(minuteOf(t.start)), b = X(minuteOf(t.finish)), tone = t.chain ? ['#f0b3ab', RED] : toneOf(groups.indexOf(t.group) >= 0 && groups.length > 1 ? groups.indexOf(t.group) : 0);
        p.text(m + 5, mid, t.name, { size, max: names - 10 });
        p.text(m + names, mid, t.people.map((k) => people.get(k)).join(', '), { size: 9.5, fill: MUTED, max: who - 8 });
        const old = was && was.get(t.id);
        if (old) p.rect(X(minuteOf(old.start)), y + ROW - 6, Math.max(2, X(minuteOf(old.finish)) - X(minuteOf(old.start))), 3, '#9aa1ad');
        const h = old ? 11 : 13, by = y + (old ? 4 : (ROW - h) / 2);
        if (t.milestone) { p.poly([[a, by - 1], [a + 7, by + h / 2], [a, by + h + 1], [a - 7, by + h / 2]], t.chain ? RED : INK); at.set(t.id, { a: a - 7, b: a + 7, y: by + h / 2, t: by, u: by + h }); } else {
            const w = Math.max(3, b - a);
            // How far it may slip without the end moving.
            if (t.slack > 0) { const f = X(new Slack(problem, t, lo).end); if (f > b + 2) spare = p.line([[b, by + h / 2], [f, by + h / 2]], tone[1], 1.2, { dash: [2, 2] }).line([[f, by + 2], [f, by + h - 2]], tone[1], 1.2); }
            p.rect(a, by, w, h, tone[0], { stroke: tone[1], r: 2 });
            const share = typeof done[t.id] === 'number' ? done[t.id] : 0;
            if (share > 0) p.rect(a + 1, by + h / 2 - 1.5, (w - 2) * Math.min(1, share), 3, tone[1]);
            at.set(t.id, { a, b: a + w, y: by + h / 2, t: by, u: by + h });
        }
        const spot = at.get(t.id);
        p.spots.push({ task: t.id, x: spot.a, y, w: spot.b - spot.a, h: ROW });
        y += ROW;
    }
    p.line([[m, y1], [x1, y1]], LINE);

    if (arrows) for (const t of problem.tasks) for (const raw of many(t.after)) {
        const id = String(t.id ?? t.name), l = linkOf(raw, at), q = at.get(id), o = at.get(l.task);
        if (!q || !o) continue;
        const out = l.type === 'FS' || l.type === 'FF' ? o.b : o.a, into = l.type === 'FS' || l.type === 'SS' ? q.a : q.b, down = q.y > o.y, red = tasks.find((x) => x.id === id).chain && tasks.find((x) => x.id === l.task).chain;
        const color = red ? RED : '#8d95a3', edge = down ? q.t : q.u;
        // Straight down onto the bar where it begins later; else round the end of the one before.
        if (l.type === 'FS' && into >= out - 0.5) p.arrow([[out, o.y], [Math.max(into + 3, out + 3), o.y], [Math.max(into + 3, out + 3), edge]], color, 0.9);
        else { const side = l.type === 'SS' || l.type === 'SF' ? Math.min(out, into) - 6 : Math.max(out, into) + 6, dir = l.type === 'SS' || l.type === 'FS' || l.type === 'SF' ? -1 : 1; p.arrow([[out, o.y], [side, o.y], [side, down ? q.t - 2 : q.u + 2], [into + dir * 5, down ? q.t - 2 : q.u + 2], [into + dir * 5, q.y], [into, q.y]].filter((c, i, all) => !i || c[0] !== all[i - 1][0] || c[1] !== all[i - 1][1]), color, 0.9); }
    }
    for (const [t, text, color] of [[now && minuteOf(now), now && `now, ${sayDay(minuteOf(now))}`, '#1f6feb'], [problem.deadline && minuteOf(problem.deadline) + (problem.deadline.length > 10 ? 0 : DAY), 'deadline', RED]]) {
        if (!t || t < lo || t > hi) continue;
        p.line([[X(t), y0 - 20], [X(t), y1]], color, 1.4, { dash: [5, 3] });
        p.text(X(t) + (X(t) > x1 - 70 ? -4 : 4), y1 + 9, text, { size: 9.5, fill: color, anchor: X(t) > x1 - 70 ? 'end' : 'start' });
    }
    y = y1 + 22;
    if (use && answer.use.length) {
        p.text(m, y, 'Workload', { size: 12, weight: 600 });
        y += 14;
        for (const r of answer.use) {
            const h = 20;
            p.text(m + 5, y + h / 2, r.name, { size, max: names + who - 70 });
            p.text(x0 - 10, y + h / 2, `${Math.round(r.share * 100)} %`, { size: 9.5, fill: MUTED, anchor: 'end' });
            const cuts = [...new Set(r.spans.flatMap((s) => [minuteOf(s.from), minuteOf(s.to)]))].sort((a, b) => a - b);
            for (let i = 1; i < cuts.length; i++) {
                const n = r.spans.reduce((s, q) => s + (minuteOf(q.from) <= cuts[i - 1] && minuteOf(q.to) >= cuts[i] ? q.amount : 0), 0), full = Math.min(1, n / (r.capacity || 1)) * (h - 5);
                if (n) p.rect(X(cuts[i - 1]), y + h - 2 - full, X(cuts[i]) - X(cuts[i - 1]), full, '#a9b8ca');
            }
            if (r.capacity > 1) p.text(x1, y + 7, `of ${r.capacity}`, { size: 8.5, fill: MUTED, anchor: 'end', halo: PAPER });
            p.line([[x0, y + h - 2], [x1, y + h - 2]], GRID);
            y += h;
        }
        y += 8;
    }
    // Only what is on the sheet is explained.
    let x = m;
    const note = (words) => { p.text(x + 19, y, words, { size: 10 }); x += 19 + textWidth(words, 10) + 22; };
    if (tasks.some((t) => t.chain) && tasks.some((t) => !t.chain)) { p.rect(x, y - 5, 14, 10, '#f0b3ab', { stroke: RED, r: 2 }); note('critical: a delay here delays the end'); }
    if (spare) { p.line([[x, y], [x + 14, y]], toneOf(0)[1], 1.2, { dash: [2, 2] }).line([[x + 14, y - 4], [x + 14, y + 4]], toneOf(0)[1], 1.2); note('spare time'); }
    if (baseline) { p.rect(x, y - 1.5, 14, 3, '#9aa1ad'); p.text(x + 19, y, 'as first planned', { size: 10 }); }
    p.height = y + 18;
    return p;
}

/** When a task would end that uses all the room it has. */
class Slack {
    constructor(problem, t, from) {
        const own = (problem.tasks.find((q) => String(q.id ?? q.name) === t.id) || {}).calendar, base = new Calendar(problem.calendar, from), cal = own === undefined ? base : new Calendar(own === 'always' ? 'always' : problem.calendars[own], from);
        this.end = cal.endOf(cal.work(minuteOf(t.finish)) + t.slack * base.day);
    }
}

/** The chance of being done by each day, from what `chances` gives. */
export function chanceFigure(chance, options = {}) {
    const n = chance.ends.length, rows = chance.ends.map((e, i) => ({ day: new Date(minuteOf(e) * 6e4), share: (i + 1) / n })), at = (s) => new Date(minuteOf(s) * 6e4);
    return figure(rows, {
        title: 'When it is done', x: { value: 'day', label: 'Finished by', zone: 'UTC' }, y: { value: 'share', label: 'Chance', format: '%', domain: [0, 1] }, size: 'page', ...options,
        marks: [line({ x: 'day', y: 'share', curve: 'step-after' }), rule({ x: at(chance.planned), label: 'planned' }), rule({ x: at(chance.p80), label: '80 %' })],
    });
}

/** Planned, earned and spent, by day, of what `progress` gives. */
export function valueFigure(progress, answer, options = {}) {
    const by = new Map(progress.tasks.map((t) => [t.task, t])), rows = [], lo = Math.floor(minuteOf(answer.start) / DAY), hi = Math.ceil(minuteOf(answer.finish) / DAY);
    for (let d = lo; d <= hi; d++) {
        let v = 0;
        for (const t of answer.tasks) { const a = minuteOf(t.start), b = minuteOf(t.finish); if (by.has(t.id)) v += by.get(t.id).worth * (b > a ? Math.max(0, Math.min(1, (d * DAY - a) / (b - a))) : d * DAY >= a ? 1 : 0); }
        rows.push({ day: new Date(d * DAY * 6e4), value: v });
    }
    const now = new Date(minuteOf(progress.now) * 6e4), marks = [line({ x: 'day', y: 'value' }), rule({ x: now, label: 'now' }), rule({ y: progress.earned, label: 'earned' })];
    if (progress.spent !== null) marks.push(rule({ y: progress.spent, label: 'spent' }));
    return figure(rows, { title: `Planned work, and where it stands on ${dateOf(minuteOf(progress.now))}`, x: { value: 'day', label: 'Day', zone: 'UTC' }, y: { value: 'value', label: progress.unit === 'cost' ? 'Worth' : 'Days of work' }, size: 'page', marks, ...options });
}
