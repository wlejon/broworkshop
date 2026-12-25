// lib/plan/timetable/meetings.js: times for meetings of people in several time zones. Each person's
// hours and appointments are on their own clock; every start is tried for every meeting, and which
// go together is found by branch and bound, so that the answer is proven the best when time allows.

import { offsetAt } from '/lib/figure/time.js';
import { Budget, DAY, Findings, clockOf, count, dateOf, daysOf, hourOf, idOf, listed, many, minuteOf, nameOf, qualityOf, sayDay, sayMinutes, stamp, sum, weekdayOf } from '../common.js';
import { weekdays } from '../calendar.js';
import { Picture, GRID, LINE, MUTED, toneOf } from '../draw.js';

const BUSY = 1e5, OUT = 1e3, MISSED = 120;  // minutes a clash, being outside one's hours at all, and a missed guest weigh
const PROBLEM = ['kind', 'name', 'from', 'days', 'step', 'zone', 'people', 'meetings', 'note'];

/** What is wrong with a problem of meetings, in sentences. */
export function checkMeetings(problem) {
    const f = new Findings();
    f.only('The problem', problem, PROBLEM);
    if (problem.from === undefined) f.bad('There is no first day; write from: \'2026-03-02\'.'); else f.time(problem.from, 'The first day', NaN);
    f.number(problem.days, 'How many days there are', { min: 1, whole: true });
    if (problem.step !== undefined) f.number(problem.step, 'The step', { min: 5, whole: true });
    const zoned = (z, where) => { try { offsetAt(0, z); } catch (_) { f.bad(`${where} is in the zone '${z}', which is not known; write Europe/Oslo.`); } };
    if (problem.zone !== undefined) zoned(problem.zone, 'The problem');
    const people = f.ids(problem.people, 'person'), meetings = f.ids(problem.meetings, 'meeting');
    const hours = (list, where) => { for (const s of many(list)) if (!Array.isArray(s) || !(hourOf(s[0]) < hourOf(s[1]))) f.bad(`${where} are not a list like [['9:00', '17:00']].`); };
    for (const [id, p] of people) {
        const q = `'${id}'`;
        f.only(q, p, ['id', 'name', 'zone', 'hours', 'days', 'likes', 'busy', 'off', 'note']);
        if (p.zone === undefined) f.bad(`${q} has no zone; write Europe/Oslo.`); else zoned(p.zone, q);
        hours(p.hours, `The hours of ${q}`); hours(p.likes, `The hours ${q} likes`);
        if (p.days !== undefined && !weekdays(p.days)) f.bad(`${q} works on '${p.days}'; write mon-fri.`);
        for (const b of many(p.busy)) if (!Array.isArray(b) || !(minuteOf(b[0]) < minuteOf(b[1]))) f.bad(`An appointment of ${q} is '${b}'; write ['2026-03-02T09:00', '2026-03-02T10:00'].`);
        daysOf(p.off, f, `A day off of ${q}`);
    }
    for (const [id, m] of meetings) {
        f.only(`The meeting '${id}'`, m, ['id', 'name', 'minutes', 'people', 'guests', 'after', 'fixed', 'note']);
        f.number(m.minutes, `The minutes of '${id}'`, { min: 5 });
        if (!many(m.people).length) f.bad(`The meeting '${id}' has no people.`);
        for (const p of [...many(m.people), ...many(m.guests)]) if (!people.has(p)) f.bad(`'${p}' is asked to '${id}', and is not among the people.`);
        for (const a of many(m.after)) if (!meetings.has(a) || a === id) f.bad(`The meeting '${id}' is after '${a}', which is no other meeting.`);
        if (m.fixed !== undefined) f.time(m.fixed, `The time of '${id}'`, NaN);
    }
    return f.result;
}

/** Someone's clock and calendar. All moments are minutes since 1970 in UTC. */
class Person {
    constructor(p, k) {
        this.k = k; this.id = idOf(p); this.name = nameOf(p); this.zone = p.zone; this.memo = new Map();
        const read = (l) => l.map(([a, b]) => [hourOf(a), hourOf(b)]);
        this.hours = read(p.hours || [['9:00', '17:00']]); this.likes = p.likes ? read(p.likes) : null; this.days = weekdays(p.days ?? 'mon-fri'); this.off = daysOf(p.off, new Findings(), '');
        this.busy = many(p.busy).map(([a, b]) => [this.utc(minuteOf(a)), this.utc(minuteOf(b))]);
    }
    offset(t) { const q = Math.floor(t / 15); let o = this.memo.get(q); if (o === undefined) this.memo.set(q, o = offsetAt(q * 15 * 6e4, this.zone) / 6e4); return o; }
    local(t) { return t + this.offset(t); }
    utc(wall) { const g = wall - this.offset(wall); return wall - this.offset(g); }
    /** Minutes of [a, b) on this clock that are outside of the hours listed. */
    outside(a, b, hours) {
        const s = this.local(a), e = s + b - a;
        let inside = 0;
        for (let d = Math.floor(s / DAY) - 1; d <= Math.floor(e / DAY); d++) if (this.days.has(weekdayOf(d * DAY)) && !this.off.has(d)) for (const [x, y] of hours) inside += Math.max(0, Math.min(e, d * DAY + y) - Math.max(s, d * DAY + x));
        return Math.max(0, e - s - inside);
    }
    isBusy(a, b) { return this.busy.some(([x, y]) => x < b && y > a); }
}

/**
 * Finds times for meetings.
 * @param {Object} problem - see README.md
 * @param {{time?: number, steps?: number, onProgress?: Function, keep?: Object}} [options] - `keep` is an answer that was given out: another time costs an hour
 */
export function solveMeetings(problem, options = {}) {
    const f = new Findings(), checked = checkMeetings(problem);
    f.problems.push(...checked.problems); f.settle();
    const budget = new Budget(options), people = problem.people.map((p, k) => new Person(p, k)), at = new Map(people.map((p) => [p.id, p])), step = problem.step ?? 30, zone = new Person({ id: 'zone', zone: problem.zone || people[0].zone }, -1);
    const kept = new Map(options.keep ? options.keep.meetings.map((m) => [m.id, m.utc]) : []), ids = problem.meetings.map(idOf), lo = zone.utc(minuteOf(problem.from)), hi = zone.utc(minuteOf(problem.from) + problem.days * DAY);
    const list = problem.meetings.map((m, k) => {
        const need = many(m.people).map((p) => at.get(p)), guests = many(m.guests).filter((g) => !many(m.people).includes(g)).map((p) => at.get(p)), fixed = m.fixed === undefined ? null : zone.utc(minuteOf(m.fixed)), starts = [];
        for (let t = fixed ?? lo; t + m.minutes <= (fixed === null ? hi : fixed + m.minutes); t += step) {
            const b = t + m.minutes;
            let cost = 0, bad = 0;
            for (const p of need) { if (p.isBusy(t, b)) { cost += BUSY; bad++; } const o = p.outside(t, b, p.hours); if (o) { cost += OUT + o; bad++; } if (p.likes) cost += p.outside(t, b, p.likes); }
            for (const p of guests) if (p.isBusy(t, b) || p.outside(t, b, p.hours)) cost += MISSED; else if (p.likes) cost += p.outside(t, b, p.likes) / 2;
            if (kept.has(ids[k]) && minuteOf(kept.get(ids[k]).replace('Z', '')) !== t) cost += 60;
            // Of times as good, the soonest: a thousandth of a minute for each step.
            starts.push({ t, cost: cost + (t - lo) / step / 1000, bad });
        }
        starts.sort((a, b) => a.cost - b.cost || a.t - b.t);
        return { k, id: ids[k], name: nameOf(m), minutes: m.minutes, need, guests, all: new Set([...need, ...guests].map((p) => p.k)), must: new Set(need.map((p) => p.k)), after: many(m.after).map((a) => ids.indexOf(a)), starts };
    });
    const wrong = list.filter((m) => !m.starts.length);
    if (wrong.length) { f.bad(`${listed(wrong.map((m) => m.name))} ${wrong.length > 1 ? 'do' : 'does'} not fit between the first day and the last.`); f.settle(); }

    // Who cannot be in two places: those who must be there; a guest misses one of them.
    const place = new Array(list.length).fill(null), order = list.slice().sort((a, b) => a.starts.filter((s) => !s.bad).length - b.starts.filter((s) => !s.bad).length || b.all.size - a.all.size), least = new Float64Array(order.length + 1);
    for (let i = order.length - 1; i >= 0; i--) least[i] = least[i + 1] + order[i].starts[0].cost;
    const pairs = list.map((a) => list.map((b) => ({ must: a !== b && [...a.must].some((p) => b.must.has(p)), guests: a === b ? 0 : [...a.all].filter((p) => b.all.has(p) && !(a.must.has(p) && b.must.has(p))).length })));
    let best = null, value = Infinity, whole = true;
    const go = (i, cost) => {
        if (cost + least[i] >= value - 1e-9) return;
        if (i === order.length) { best = place.slice(); value = cost; budget.tell({ value, bound: least[0], stage: 'times' }); return; }
        const m = order[i];
        for (const s of m.starts) {
            if (cost + s.cost + least[i + 1] >= value - 1e-9) return;
            if (!whole || budget.spend(1)) { whole = false; if (best) return; }
            let more = s.cost, ok = true;
            for (let k = 0; k < i && ok; k++) {
                const o = order[k], u = place[o.k], pair = pairs[m.k][o.k];
                if (m.after.includes(o.k) && s.t < u.t + o.minutes) ok = false;
                if (o.after.includes(m.k) && u.t < s.t + m.minutes) ok = false;
                if (s.t < u.t + o.minutes && u.t < s.t + m.minutes) { if (pair.must) ok = false; more += pair.guests * MISSED; }
            }
            if (!ok) continue;
            place[m.k] = s; go(i + 1, cost + more); place[m.k] = null;
        }
    };
    go(0, 0);
    if (!best) { f.bad('These meetings do not fit beside each other in the days there are: too many of them need the same people.'); f.settle(); }

    const meetings = list.map((m) => {
        const { t } = best[m.k], b = t + m.minutes, clash = list.filter((o) => o !== m && best[o.k].t < b && best[o.k].t + o.minutes > t);
        return {
            id: m.id, name: m.name, minutes: m.minutes, utc: `${stamp(t)}Z`, start: stamp(zone.local(t)), finish: stamp(zone.local(b)),
            people: [...m.need, ...m.guests].map((p) => {
                const must = m.must.has(p.k), busy = p.isBusy(t, b), out = p.outside(t, b, p.hours), elsewhere = !must && clash.some((o) => o.all.has(p.k));
                return { id: p.id, name: p.name, local: stamp(p.local(t)), zone: p.zone, must, comes: !busy && (must || (!out && !elsewhere)), busy, outside: out, disliked: p.likes ? p.outside(t, b, p.likes) : 0 };
            }),
        };
    });
    const trouble = meetings.flatMap((m) => m.people.filter((p) => p.must && (p.busy || p.outside)).map((p) => ({ m, p }))), why = [], real = (v) => Math.floor(v + 1e-6);
    for (const m of meetings) {
        const e = m.people.filter((p) => !p.comes && !p.must), d = m.people.filter((p) => p.comes && p.disliked && !p.outside).sort((a, b) => b.disliked - a.disliked);
        why.push(`${m.name}: ${sayDay(minuteOf(m.start), true)}${d.length ? `, outside the hours that ${listed(d.map((p) => `${p.name} (${clockOf(minuteOf(p.local))} there)`))} would like` : ', at an hour all are content with'}${e.length ? `, without ${listed(e.map((p) => p.name))}` : ''}.`);
    }
    for (const { m, p } of trouble) why.push(`For ${m.name} ${p.name} ${p.busy ? 'is busy' : `would be there at ${clockOf(minuteOf(p.local))}, outside working hours`}.`);
    for (const m of list) if (!m.starts.some((s) => !s.bad)) why.push(noneFor(m, lo, hi, step));
    const quality = qualityOf(real(value), whole ? real(value) : real(least[0]), { proven: whole, what: 'choice of times', unit: (v) => `${sayMinutes(v)} of discomfort` });
    if (trouble.length) quality.sentence = `No time was found at which all who must come can${whole ? '; that is proven' : ''}. These ask least of them.`;
    const answer = { kind: 'meetings', name: problem.name || 'Meetings', status: trouble.length ? (whole ? 'impossible' : 'broken') : quality.proven ? 'best' : 'good', zone: zone.zone, from: dateOf(minuteOf(problem.from)), days: problem.days, meetings, quality, why, faults: [], notes: checked.notes, seconds: (Date.now() - budget.begun) / 1000 };
    if (kept.size) { const moved = meetings.filter((m) => kept.has(m.id) && kept.get(m.id) !== m.utc); answer.changed = { moved: moved.map((m) => ({ meeting: m.id, from: kept.get(m.id), to: m.utc })), say: moved.length ? `${count(moved.length, 'meeting')} ${moved.length === 1 ? 'is' : 'are'} at another time: ${listed(moved.map((m) => m.name))}.` : 'No meeting is at another time.' }; }
    return answer;
}

/** The fewest people who by themselves have no time in common. */
function noneFor(m, lo, hi, step) {
    const free = (l) => { for (let t = lo; t + m.minutes <= hi; t += step) if (l.every((p) => !p.isBusy(t, t + m.minutes) && !p.outside(t, t + m.minutes, p.hours))) return true; return false; };
    let left = m.need;
    for (const p of m.need) { const rest = left.filter((q) => q !== p); if (rest.length && !free(rest)) left = rest; }
    return `${listed(left.map((p) => p.name))} ${left.length > 1 ? 'have' : 'has'} no ${sayMinutes(m.minutes)} ${left.length > 1 ? 'in common' : 'free'} for ${m.name}. ${left.length > 2 ? 'Without any one of them there is a time.' : 'One of them comes outside working hours, or the meeting is done in two.'}`;
}

/** Each meeting as a strip of everyone's day about it, on their own clocks. */
export function meetingsPicture(problem, answer, { width = 900, title = answer.name } = {}) {
    const p = new Picture(width, 100, title), m = 24, x0 = m + 150, w = width - m - x0, people = new Map(problem.people.map((q, k) => [idOf(q), new Person(q, k)]));
    let y = p.head(title, [answer.quality.sentence], m);
    for (const [i, g] of answer.meetings.entries()) {
        const t = minuteOf(g.utc.replace('Z', '')), from = t + g.minutes / 2 - 720, X = (v) => x0 + ((v - from) / DAY) * w;
        p.text(m, y + 8, `${g.name}, ${sayDay(minuteOf(g.start), true)} to ${clockOf(minuteOf(g.finish))} (${answer.zone})`, { size: 12.5, weight: 600, max: width - 2 * m });
        y += 22;
        for (const q of g.people) {
            const who = people.get(q.id);
            p.text(m, y + 9, `${q.name}${q.must ? '' : ' (guest)'}`, { size: 11, max: 142, fill: q.comes ? undefined : MUTED });
            p.rect(x0, y + 1, w, 16, '#eceff3');
            // The hours one works, and lighter those one would rather not.
            const s = 15, runs = [];
            for (let v = Math.ceil(from / s) * s; v < from + DAY; v += s) { const c = who.isBusy(v, v + s) ? '#9aa1ad' : who.outside(v, v + s, who.hours) ? null : who.likes && who.outside(v, v + s, who.likes) ? '#f3e3a0' : '#bfe0c0', l = runs[runs.length - 1]; if (l && l.c === c) l.b = v + s; else runs.push({ a: v, b: v + s, c }); }
            for (const r of runs) if (r.c) p.rect(X(r.a), y + 1, X(Math.min(r.b, from + DAY)) - X(r.a), 16, r.c);
            for (let v = Math.ceil(from / 60) * 60; v < from + DAY; v += 60) { const h = Math.floor(who.local(v) / 60) % 24; if (h % 3 === 0 && who.local(v) % 60 === 0) p.text(X(v) + 2, y + 9, String(h), { size: 8.5, fill: MUTED }).line([[X(v), y + 1], [X(v), y + 17]], GRID); }
            y += 20;
        }
        p.rect(X(t), y - g.people.length * 20 - 2, X(t + g.minutes) - X(t), g.people.length * 20 + 2, null, { stroke: toneOf(i)[1], line: 2 });
        y += 16;
    }
    let x = m;
    for (const [c, words] of [['#bfe0c0', 'works'], ['#f3e3a0', 'works, would rather not'], ['#9aa1ad', 'busy'], ['#eceff3', 'off']]) { p.rect(x, y - 5, 12, 10, c, { stroke: LINE }); p.text(x + 17, y, words, { size: 10 }); x += 32 + words.length * 6; }
    p.height = y + 18;
    return p;
}
