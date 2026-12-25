// apps/plan/moves.js: something dragged turned into a changed problem and the plan to keep, and what
// a change cost, by the plan before and the plan after it.

import { DAY, count, idOf, listed, minuteOf, round, sayDay, stamp } from '/lib/plan/common.js';
import { Calendar } from '/lib/plan/calendar.js';

/**
 * A task taken `days` along: { problem, keep, said }. Later, it may not begin before that day; earlier, what
 * held it back by date is let go, and it begins as near to that day as what it waits for allows.
 */
export function moveTask(problem, answer, id, days) {
    const next = structuredClone(problem), keep = structuredClone(answer), task = next.tasks.find((t) => idOf(t) === id), at = keep.tasks.find((t) => t.id === id);
    const own = task.calendar === undefined ? next.calendar : task.calendar === 'always' ? 'always' : next.calendars[task.calendar], start = minuteOf(at.start), first = minuteOf(next.start);
    const wanted = new Calendar(own, first).next(Math.max(first, start + days * DAY));
    if (days > 0) task.notBefore = stamp(wanted); else if (task.notBefore !== undefined && minuteOf(task.notBefore) > wanted) delete task.notBefore;
    at.start = stamp(wanted);
    return { problem: next, keep, said: `${at.name} to ${sayDay(wanted)}` };
}

/** A shift taken from one place to another, { person, day } both by number; on the same day the two people change places. */
export function moveShift(problem, answer, from, to) {
    const next = structuredClone(problem), keep = structuredClone(answer), a = keep.people[from.person], b = keep.people[to.person], shift = a.days[from.day], other = b.days[to.day];
    const fix = (who, day, s) => { const p = next.people.find((x) => idOf(x) === who.id); p.fixed = { ...p.fixed, [keep.dates[day]]: s }; who.days[day] = s; };
    fix(a, from.day, from.day === to.day || a === b ? other : null);
    fix(b, to.day, shift);
    const name = keep.shifts.find((s) => s.id === shift).name;
    return { problem: next, keep, said: `${name} of ${a.name} on ${keep.dates[from.day]} to ${a === b ? '' : `${b.name}, `}${keep.dates[to.day]}` };
}

/** What a change cost: { say: [sentences], rows: what moved, for kit's found(), worse }. */
export function costOf(before, after) {
    if (!before || before.kind !== after.kind) return { say: [], rows: [], worse: false };
    const say = [], rows = [], days = (n) => `${n > 0 ? '+' : '−'}${count(Math.abs(n), 'day')}`;
    let worse = 0;
    if (after.kind === 'project') {
        const a = minuteOf(before.finish), b = minuteOf(after.finish), long = after.days - before.days, was = new Map(before.tasks.map((t) => [t.id, t])), moved = after.tasks.filter((t) => was.has(t.id) && was.get(t.id).start !== t.start), other = after.tasks.filter((t) => was.has(t.id) && String(was.get(t.id).people) !== String(t.people));
        say.push(a === b ? `The end stays on ${sayDay(b)}.` : `The end goes from ${sayDay(a)} to ${sayDay(b)}, ${count(+Math.abs(long).toFixed(1), 'working day')} ${b > a ? 'later' : 'sooner'}.`);
        if (Math.abs(after.cost - before.cost) > 0.5) say.push(`It costs ${round(Math.abs(after.cost - before.cost), 0)} ${after.cost > before.cost ? 'more' : 'less'}.`);
        say.push(moved.length ? `${count(moved.length, 'task')} moved: ${listed(moved.map((t) => `${t.name} to ${sayDay(minuteOf(t.start))}`), 8)}.` : 'No task moved.');
        if (other.length) say.push(`Others do ${listed(other.map((t) => t.name))}.`);
        const end = Math.round(b / DAY) - Math.round(a / DAY);
        if (end) rows.push({ what: 'Finished', detail: `${sayDay(a)} → ${sayDay(b)}`, badge: days(end), tone: end > 0 ? 'err' : 'ok' });
        for (const t of moved) { const x = minuteOf(was.get(t.id).start), z = minuteOf(t.start), n = Math.floor(z / DAY) - Math.floor(x / DAY); rows.push({ what: t.name, detail: `${sayDay(x)} → ${sayDay(z)}`, badge: n ? days(n) : 'Same day', tone: n > 0 ? 'warn' : '', select: { task: t.id } }); }
        worse = b - a || after.cost - before.cost;
    } else if (after.kind === 'roster') {
        const broken = (r) => r.broken.length + r.gaps.reduce((s, g) => s + g.short, 0), was = new Map(before.people.map((p) => [p.id, p])), day = new Map(before.dates.map((d, i) => [d, i])), changes = [], met = (r) => r.people.reduce((s, p) => s + p.met, 0), wishes = (r) => r.people.reduce((s, p) => s + p.wishes, 0);
        for (const p of after.people) { const o = was.get(p.id); if (o) p.days.forEach((s, i) => { const k = day.get(after.dates[i]); if (k !== undefined && o.days[k] !== s) { changes.push(`${p.name} on ${after.dates[i]}: ${s || 'free'}`); const name = (id) => (id ? after.shifts.find((x) => x.id === id)?.name || id : 'Free'); rows.push({ what: p.name, detail: sayDay(minuteOf(after.dates[i])), badge: name(s), why: `${name(o.days[k])} → ${name(s)}`, select: { row: after.people.indexOf(p), column: i } }); } }); }
        say.push(changes.length ? `${count(changes.length, 'day')} changed: ${listed(changes, 9)}.` : 'No day changed.');
        if (broken(after) !== broken(before)) say.push(`${broken(after)} hard ${broken(after) === 1 ? 'rule is' : 'rules are'} broken, before it ${broken(before) === 1 ? 'was' : 'were'} ${broken(before)}.`);
        if (wishes(after) === wishes(before) && met(after) !== met(before)) say.push(`${count(Math.abs(met(after) - met(before)), 'wish', 'wishes')} ${met(after) > met(before) ? 'more' : 'fewer'} met.`);
        // Hard rules are told by themselves; the points are of the soft ones.
        const soft = (r) => r.soft.filter((x) => x.rule !== 'change').reduce((s, x) => s + x.weight, 0), d = soft(after) - soft(before);
        if (Math.abs(d) > 0.05) say.push(`In wishes, fair shares and hours it is ${round(Math.abs(d))} points ${d > 0 ? 'worse' : 'better'}.`);
        worse = broken(after) - broken(before) || d;
    } else if (after.kind === 'routes') { worse = after.travel - before.travel; say.push(`${round(Math.abs(worse), 0)} min ${worse > 0 ? 'more' : 'less'} on the way.`); if (after.changed) say.push(after.changed.say); }
    else if (after.changed) say.push(after.changed.say);
    return { say, rows, worse: worse > 1e-6 };
}

/** What stands in a cell or a bar, for the line at the foot. */
export function about(answer, spot) {
    if (answer.kind === 'project') { const t = answer.tasks.find((x) => x.id === spot.task); return `${t.name}: ${sayDay(minuteOf(t.start), true)} to ${sayDay(minuteOf(t.finish), true)}${t.chain ? ', critical' : t.slack > 0 ? `, ${round(t.slack)} days spare` : ''}`; }
    const p = answer.people[spot.row], s = p.days[spot.column];
    return `${p.name}, ${sayDay(minuteOf(answer.dates[spot.column]))}: ${s ? answer.shifts.find((x) => x.id === s).name : 'free'}`;
}
