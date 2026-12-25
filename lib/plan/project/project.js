// lib/plan/project/project.js: a project planned, explained, put through chance, and followed.
//
//   const answer = solveProject(problem, { time: 5 });
//   chances(problem, answer).say;  slip(problem, answer, 'tiles', '3d').says;
//   progress(problem, answer, { now: '2026-03-18', done: { walls: { started: '2026-03-02T08:00', done: 0.5, cost: 900 } } });

import { Budget, Findings, count, dateOf, idOf, listed, minuteOf, percent, qualityOf, round, sayDay, stamp, sum } from '../common.js';
import { lengthOf } from '../calendar.js';
import { Random } from '/lib/model/events/random.js';
import { Network, checkProject, endOfDay, linkOf } from './network.js';
import { Placer, layOut } from './schedule.js';

const LATE = 1000;  // a minute past a deadline weighs as many minutes at the end

function networkOf(problem) {
    const found = new Findings(), r = checkProject(problem);
    found.problems.push(...r.problems);
    found.settle();
    return { net: new Network(problem), notes: r.notes };
}

/**
 * Lays a project out in time.
 * @param {Object} problem - see checkProject and README.md
 * @param {{time?: number, steps?: number, seed?: number, onProgress?: Function, keep?: Object, now?: string, stay?: (string|number)}} [options] -
 *   `keep` is an answer that was given out: what need not move stays, and what has begun by `now` stays where it is;
 *   `stay` is what moving one task is worth, as a length of time (half a day)
 */
export function solveProject(problem, options = {}) {
    const { net, notes } = networkOf(problem), budget = new Budget(options), { keep } = options;
    let lift = net.release, first = null, people = null, was = null;
    if (keep) {
        was = new Map(keep.tasks.map((t) => [t.id, t]));
        const now = options.now === undefined ? -Infinity : minuteOf(options.now);
        if (Number.isNaN(now)) throw new RangeError(`plan: now is '${options.now}', which is not a time`);
        const place = new Map(net.resources.map((r) => [r.id, r.k]));
        lift = net.release.slice(); first = new Float64Array(net.n); people = new Array(net.n).fill(null);
        net.ids.forEach((id, i) => {
            const t = was.get(id);
            first[i] = t ? minuteOf(t.start) : Infinity;
            if (t && t.people) people[i] = new Set(t.people.map((p) => place.get(p)).filter((k) => k !== undefined));
            if (t && first[i] < now) {
                const s = first[i], named = net.wants[i].map((w) => w.people.filter((k) => people[i].has(k)).slice(0, w.amount));
                net.fixed[i] = { s, f: net.finishOf(i, s), who: named.every((l, q) => l.length === net.wants[i][q].amount) ? named : null };
            } else {
                net.release[i] = Math.max(net.release[i], now);
                lift[i] = Math.max(net.release[i], t ? first[i] : -Infinity);
            }
        });
    }
    const late = (p) => sum(net.deadline, (d, i) => (p.F[i] > d ? p.F[i] - d : 0)), stay = lengthOf(options.stay ?? 0.5, net.calendar).minutes;
    const moved = (p) => (was ? sum(net.ids, (id, i) => (!net.fixed[i] && was.has(id) && Math.abs(p.S[i] - first[i]) > 1 ? 1 : 0)) : 0);
    const cost = (p) => p.end + LATE * late(p) + stay * moved(p);
    // What was given out is the first thing tried: everything where it was, or later.
    const found = layOut(net, budget, { cost, first, lift, keep: people, seed: options.seed ?? 1 });
    return answerOf(net, found, { notes, was, first, late: late(found.plan), budget });
}

function answerOf(net, { plan, bound, proven }, { notes, was, first, late, budget }) {
    const { calendar: c } = net, { S, F, who, end } = plan, cpm = net.critical(), room = new Placer(net), right = room.buildLate(F, end) ? room.S : null;
    const long = (t) => c.between(net.start, t) / c.day, days = (v) => count(v, 'working day');
    const quality = qualityOf(long(end), bound === null ? null : long(Math.min(bound, end)), { proven: proven || end <= cpm.end, what: 'plan', unit: days, tiny: 1e-4 });
    const chain = chainOf(net, plan), on = new Set(chain.map((h) => h.i));
    const tasks = net.ids.map((id, i) => {
        const used = [...net.uses[i].map((u) => u.k), ...(who[i] || []).flat()], cal = net.cal[i];
        const slack = right ? Math.max(0, cal.work(Math.max(S[i], right[i])) - cal.work(S[i])) : 0;
        return {
            id, name: net.names[i], ...(net.tasks[i].group !== undefined ? { group: net.tasks[i].group } : {}), start: stamp(S[i]), finish: stamp(F[i]), days: net.d[i] / c.day, milestone: net.d[i] === 0,
            people: used.map((k) => net.resources[k].id), critical: cpm.float[i] < 1, float: cpm.float[i] / c.day, free: cpm.free[i] / c.day, slack: on.has(i) ? 0 : slack / c.day, chain: on.has(i),
            ...(net.deadline[i] < Infinity ? { late: Math.max(0, c.between(Math.min(net.deadline[i], F[i]), F[i])) / c.day } : {}), ...(net.tasks[i].cost !== undefined ? { cost: net.tasks[i].cost } : {}),
        };
    });
    const answer = {
        kind: 'project', name: net.problem.name || 'Project', status: late > 0 ? 'late' : quality.proven ? 'best' : 'good', start: stamp(net.start), finish: stamp(end), days: long(end), quality,
        /** The end if there were enough of everybody. */
        path: { finish: stamp(cpm.end), days: long(cpm.end), tasks: net.order.filter((i) => cpm.float[i] < 1).map((i) => net.ids[i]) },
        chain: chain.map((h) => ({ task: net.ids[h.i], by: h.by, why: h.why })), tasks, use: usesOf(net, plan), cost: costOf(net, plan),
        why: whyOf(net, plan, chain, cpm), faults: faultsOf(net, plan), notes, seconds: (Date.now() - budget.begun) / 1000,
    };
    const due = endOfDay(net.problem.deadline);
    if (due < Infinity) answer.why.push(end > due ? `The project is to be done by ${net.problem.deadline}, and ends ${days(c.between(due, end) / c.day)} later.${quality.proven || bound > due ? ' No plan with these tasks and people is in time.' : ''}` : `It is in time for ${net.problem.deadline}, with ${days(c.between(end, due) / c.day)} to spare.`);
    if (due < end) answer.status = 'late';
    if (was) {
        const moved = tasks.filter((t, i) => was.has(t.id) && Math.abs(S[i] - first[i]) > 1), other = tasks.filter((t) => was.has(t.id) && !moved.includes(t) && String([...was.get(t.id).people].sort()) !== String([...t.people].sort()));
        answer.changed = {
            moved: moved.map((t) => ({ task: t.id, from: was.get(t.id).start, to: t.start })), people: other.map((t) => ({ task: t.id, from: was.get(t.id).people, to: t.people })),
            added: tasks.filter((t) => !was.has(t.id)).map((t) => t.id), gone: [...was.keys()].filter((id) => !net.at.has(id)),
        };
        answer.changed.say = `${moved.length ? `${count(moved.length, 'task')} of ${tasks.length} ${moved.length === 1 ? 'moves' : 'move'}: ${listed(moved.map((t) => `${t.name} to ${sayDay(minuteOf(t.start))}`))}.` : 'No task moves.'}${other.length ? ` Others do ${listed(other.map((t) => t.name))}.` : ''}`;
        answer.quality.sentence = `Tasks were kept where they were told to be as far as that goes. ${answer.quality.proven ? 'No plan ends sooner, even one made anew.' : answer.quality.gap === null ? '' : `The end is within ${percent(answer.quality.gap)} of the soonest that any plan could reach.`}`.trim();
    }
    return answer;
}

/** From the last task back to the start: what holds each where it is. */
function chainOf(net, { S, F, who, end }) {
    const out = [], seen = new Set(), names = net.names;
    let i = F.findIndex((f) => f === end);
    const used = (k) => [...net.uses[k].map((u) => u.k), ...(who[k] || []).flat()];
    while (i >= 0 && !seen.has(i)) {
        seen.add(i);
        const held = {}, x = net.earliest(i, S, F, net.d[i], net.release[i], held);
        if (net.fixed[i]) { out.push({ i, by: 'begun', why: 'it has begun already' }); break; }
        if (S[i] <= x && held.arc) { out.push({ i, by: 'task', why: `it waits for ${names[held.arc.i]}` }); i = held.arc.i; continue; }
        if (S[i] <= x) { out.push({ i, by: 'date', why: S[i] <= net.startFrom(i, net.start) ? 'the project begins with it' : `it may not begin before ${sayDay(net.release[i])}` }); break; }
        // Something it needs was busy: the one freed last before it begins.
        let last = -1, on = null;
        for (let k = 0; k < net.n; k++) {
            if (k === i || seen.has(k) || !(F[k] > S[k]) || F[k] > S[i]) continue;
            const both = used(k).filter((r) => used(i).includes(r) || net.wants[i].some((w) => w.people.includes(r)));
            if (both.length && (last < 0 || F[k] > F[last])) { last = k; on = both[0]; }
        }
        if (last < 0) { out.push({ i, by: 'off', why: 'who it needs is away before' }); break; }
        out.push({ i, by: 'resource', why: `${net.resources[on].name} is busy with ${names[last]} until then` });
        i = last;
    }
    return out.reverse();
}

function whyOf(net, plan, chain, cpm) {
    const c = net.calendar, out = [], says = chain.map((h, k) => (k ? `${net.names[h.i]} (${h.why})` : net.names[h.i]));
    out.push(`The end is held by ${count(chain.length, 'task')} one after another: ${says.join(', then ')}.`);
    const extra = c.between(cpm.end, plan.end), short = new Map();
    for (const h of chain) if (h.by === 'resource') { const n = h.why.split(' is busy')[0]; short.set(n, (short.get(n) || 0) + 1); }
    if (extra > 0) out.push(`With enough of everyone it would end on ${sayDay(cpm.end)}, ${c.say(extra)} sooner${short.size ? `; what is short is ${listed([...short.keys()])}` : ''}.`);
    else out.push('More people or machines would not end it sooner: it is as long as its tasks one after another.');
    const late = net.ids.map((_, i) => i).filter((i) => plan.F[i] > net.deadline[i]);
    for (const i of late) out.push(`${net.names[i]} is done on ${sayDay(plan.F[i], true)}, after its deadline of ${net.tasks[i].deadline}${cpm.early.F[i] > net.deadline[i] ? '; what it waits for makes that sure, whoever helps' : ''}.`);
    return out;
}

/** How busy each resource is: { id, name, days, share, spans: [{ from, to, amount, task }] }. */
function usesOf(net, { S, F, who, end }) {
    const c = net.calendar, whole = Math.max(1, c.between(net.start, end));
    return net.resources.map((r) => {
        const spans = [];
        for (let i = 0; i < net.n; i++) {
            const n = sum(net.uses[i], (u) => (u.k === r.k ? u.amount : 0)) + ((who[i] || []).flat().includes(r.k) ? 1 : 0);
            if (n && F[i] > S[i]) spans.push({ from: stamp(S[i]), to: stamp(F[i]), amount: n, task: net.ids[i], work: net.d[i] * n });
        }
        spans.sort((a, b) => (a.from < b.from ? -1 : 1));
        const work = sum(spans, (s) => s.work);
        return { id: r.id, name: r.name, capacity: r.capacity, days: work / c.day, share: work / (whole * r.capacity || 1), spans };
    });
}

/** What it costs: what tasks cost, and `rate` a day for who is on them. */
function costOf(net, { who }) {
    return sum(net.ids, (_, i) => taskCost(net, i, who[i]));
}
const taskCost = (net, i, who) => (net.tasks[i].cost || 0) + (net.d[i] / net.calendar.day) * (sum(net.uses[i], (u) => net.resources[u.k].rate * u.amount) + sum((who || []).flat(), (k) => net.resources[k].rate));

/** Every rule held against a plan once more, whoever made it. */
function faultsOf(net, { S, F, who }) {
    const out = net.faults(S, F), n = net.n;
    for (const r of net.resources) {
        const steps = r.off.flatMap(([a, b]) => [[a, 0], [b, 0]]);
        for (let i = 0; i < n; i++) {
            const a = sum(net.uses[i], (u) => (u.k === r.k ? u.amount : 0)) + ((who[i] || []).flat().includes(r.k) ? 1 : 0);
            if (!a || !(F[i] > S[i])) continue;
            steps.push([S[i], a], [F[i], -a]);
            const away = !net.fixed[i] && r.off.find(([x, y]) => x < F[i] && y > S[i]);
            if (away) out.push(`${r.name} is away on ${dateOf(away[0])}, and on '${net.names[i]}'.`);
        }
        steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        let u = 0;
        for (const [t, a] of steps) { u += a; if (u > r.capacity + 1e-9) { out.push(`${r.name} is asked for ${round(u)} times over from ${stamp(t)}, and there is ${r.capacity}.`); break; } }
    }
    for (let i = 0; i < n; i++) net.wants[i].forEach((w, q) => { const l = (who[i] || [])[q] || []; if (F[i] > S[i] && (l.length !== w.amount || !l.every((k) => w.people.includes(k)))) out.push(`'${net.names[i]}' has not ${w.amount} who can do ${w.skill}.`); });
    return out;
}

// ---- chance -----------------------------------------------------------------------------

/** The times of an answer as a layout; who does what stays as it was given out. */
function layoutOf(net, answer) {
    const place = new Map(net.resources.map((r) => [r.id, r.k])), by = new Map(answer.tasks.map((t) => [t.id, t]));
    const S = Float64Array.from(net.ids, (id) => minuteOf(by.get(id).start)), named = net.ids.map((id) => new Set(by.get(id).people.map((p) => place.get(p))));
    return { S, named };
}
/** The network with nobody left to choose: who the answer names is who does it. */
function settled(net, named) {
    net.wants.forEach((l, i) => { for (const w of l) for (const k of w.people.filter((p) => named[i].has(p) && !net.uses[i].some((u) => u.k === p)).slice(0, w.amount)) net.uses[i].push({ k, amount: 1 }); net.wants[i] = []; });
    return net;
}

/**
 * When it will really be done: the plan run through many times, each task as long as chance has it.
 * The order of work and who does it stay as planned. Tasks with a `guess` are as long as PERT's curve
 * says; the others are as they are. `risks` of the problem strike by their chance.
 * @param {{runs?: number, seed?: number, together?: number}} [options] - `together`, from 0 to 1, is how
 *   much long tasks come together (0.3): for the same crew, weather and optimism they do, and leaving that out makes an end look surer than it is
 */
export function chances(problem, answer, { runs = 1000, seed = 1, together = problem.together ?? 0.3 } = {}) {
    const { net } = networkOf(problem), { S, named } = layoutOf(net, answer), rnd = new Random(seed), n = net.n, c = net.calendar;
    settled(net, named);
    if (!(together >= 0 && together <= 1)) throw new RangeError(`plan: together is from 0 to 1, not ${together}`);
    const unsure = net.guess.map((g, i) => (g && g[2] > g[0] ? i : -1)).filter((i) => i >= 0), drawn = new Map(), common = Float64Array.from({ length: runs }, () => rnd.normal());
    for (const i of unsure) {
        const [a, m, b] = net.guess[i], r = rnd.stream(net.ids[i]), values = Float64Array.from({ length: runs }, () => a + (b - a) * r.beta(1 + (4 * (m - a)) / (b - a), 1 + (4 * (b - m)) / (b - a))).sort();
        // The same values, dealt out so that long ones fall into the same runs as other tasks' do.
        const score = Float64Array.from(common, (z) => Math.sqrt(together) * z + Math.sqrt(1 - together) * r.normal()), order = Array.from(score.keys()).sort((x, y) => score[x] - score[y]), out = new Float64Array(runs);
        order.forEach((run, k) => { out[run] = values[k]; });
        drawn.set(i, out);
    }
    const risks = (problem.risks || []).map((r) => ({ name: r.name, chance: r.chance, adds: Object.entries(r.adds || {}).map(([t, l]) => [net.at.get(t), lengthOf(l, c).minutes]), rnd: rnd.stream(`risk ${r.name}`), struck: new Uint8Array(runs) }));
    const placer = new Placer(net), ends = new Float64Array(runs), d = new Float64Array(n), sorted = (l) => Float64Array.from(l).sort();
    for (let run = 0; run < runs; run++) {
        for (let i = 0; i < n; i++) d[i] = drawn.has(i) ? Math.max(1, Math.round(drawn.get(i)[run])) : net.d[i];
        for (const r of risks) if (r.rnd.chance(r.chance)) { r.struck[run] = 1; for (const [t, more] of r.adds) d[t] += more; }
        placer.d = d;
        ends[run] = placer.build(S).end;
    }
    const s = sorted(ends), at = (p) => s[Math.min(runs - 1, Math.floor(p * runs))], planned = minuteOf(answer.finish), share = (t) => { let k = 0; for (const e of s) if (e <= t) k++; return k / runs; };
    // What the spread of the end comes from: how closely it goes with each task and risk.
    const work = Float64Array.from(ends, (e) => c.work(e)), drives = [
        ...unsure.map((i) => ({ what: net.names[i], task: net.ids[i], strength: likeness(drawn.get(i), work) })),
        ...risks.map((r) => ({ what: r.name, risk: true, strength: likeness(r.struck, work) })),
    ].filter((x) => x.strength > 0.05).sort((a, b) => b.strength - a.strength);
    const due = endOfDay(problem.deadline), sure = share(planned), says = [
        unsure.length || risks.length ? `The planned end, ${sayDay(planned)}, is met in ${percent(sure)} of ${runs} runs. Half of them are done by ${sayDay(at(0.5))}, 80 % by ${sayDay(at(0.8))} and 95 % by ${sayDay(at(0.95))}.` : 'No task has three guesses and there are no risks, so chance has nothing to work on: the end is always the same.',
    ];
    if (due < Infinity) says.push(`The deadline of ${problem.deadline} is met in ${percent(share(due))} of them.`);
    if (drives.length) says.push(`The end goes most with ${listed(drives.slice(0, 3).map((x) => x.what))}: a better guess or a reserve is worth most there.`);
    return {
        runs, planned: answer.finish, onTime: sure, deadline: due < Infinity ? share(due) : null, p10: stamp(at(0.1)), p50: stamp(at(0.5)), p80: stamp(at(0.8)), p95: stamp(at(0.95)),
        mean: stamp(Math.round(c.endOf(Math.max(1, sum(work) / runs)))), meanDays: sum(work, (w) => w - c.work(net.start)) / runs / c.day, ends: Array.from(s, (e) => stamp(e)), drives, say: says.join(' '), says,
        assumed: [`Lengths go together by ${round(together, 2)}, from 0 (each for itself) to 1.`, 'The order of work and who does it stay as planned.', ...(unsure.length < n ? [`${count(n - unsure.length, 'task')} of ${n} ${n - unsure.length === 1 ? 'has' : 'have'} no three guesses and always ${n - unsure.length === 1 ? 'takes' : 'take'} as long as planned.`] : [])],
    };
}

/** Pearson's correlation. */
function likeness(x, y) {
    const n = x.length, a = sum(x) / n, b = sum(y) / n;
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < n; i++) { xy += (x[i] - a) * (y[i] - b); xx += (x[i] - a) ** 2; yy += (y[i] - b) ** 2; }
    return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
}

/**
 * What if a task takes longer: the plan pushed as far as it must be, in the same order and with the same people.
 * @param {string} task @param {(string|number)} by - '3d'
 */
export function slip(problem, answer, task, by) {
    const { net } = networkOf(problem), { S, named } = layoutOf(net, answer), i = net.at.get(String(task)), more = lengthOf(by, net.calendar), c = net.calendar;
    if (i === undefined) throw new RangeError(`plan: there is no task '${task}'; there are ${listed(net.ids, 20)}`);
    if (!more || more.elapsed) throw new RangeError(`plan: '${by}' is not a length of working time like 3d`);
    settled(net, named);
    const d = net.d.slice();
    d[i] = Math.max(0, d[i] + more.minutes);
    const lift = Float64Array.from(net.release, (r, k) => Math.max(r, S[k])), p = new Placer(net, d).build(S, lift), before = minuteOf(answer.finish), end = p.end;
    const moved = net.ids.map((id, k) => ({ task: id, name: net.names[k], from: stamp(S[k]), to: stamp(p.S[k]), days: c.between(S[k], p.S[k]) / c.day })).filter((m) => m.from !== m.to);
    const cost = end - before > 0 ? c.between(before, end) : 0;
    const says = [`If ${net.names[i]} takes ${c.say(more.minutes)} longer, the project ends on ${sayDay(end)}${cost > 0 ? `, ${c.say(cost)} later` : ' as planned: there is room for it'}.`, moved.length ? `${count(moved.length, 'task')} ${moved.length === 1 ? 'moves' : 'move'}: ${listed(moved.map((m) => `${m.name} to ${sayDay(minuteOf(m.to))}`))}.` : 'No other task moves.'];
    return { task: net.ids[i], by: more.minutes / c.day, finish: stamp(end), later: cost / c.day, moved, says, say: says.join(' ') };
}

// ---- progress ---------------------------------------------------------------------------

/**
 * How it goes against the plan that was given out, with earned value, and a plan of what is left.
 * @param {Object} answer - the plan given out, the baseline
 * @param {{now: string, done: Object<string, {started: string, finished?: string, done?: number, left?: (string|number), cost?: number}>}} state -
 *   for each task that has begun: `done` its share, or `left` how much longer it will take; `cost` what was spent
 * @param {Object} [options] - as for solveProject
 */
export function progress(problem, answer, { now: when, done = {} }, options = {}) {
    const { net, notes } = networkOf(problem), found = new Findings(), now = found.time(when, 'now', NaN), c = net.calendar, base = new Map(answer.tasks.map((t) => [t.id, t]));
    if (when === undefined) found.bad('Progress needs now, the time it is told at.');
    for (const [id, s] of Object.entries(done)) {
        const i = net.at.get(id), q = `'${id}'`;
        if (i === undefined) { found.bad(`${q} is said to have begun, and is not among the tasks.`); continue; }
        found.only(`The state of ${q}`, s, ['started', 'finished', 'done', 'left', 'cost']);
        if (s.started === undefined) { found.bad(`${q} has a state but not when it started.`); continue; }
        const a = found.time(s.started, `The start of ${q}`, NaN), b = found.time(s.finished, `The end of ${q}`, null);
        if (a > now || b > now) found.bad(`${q} is said to have begun or ended after now.`);
        if (b !== null && b < a) found.bad(`${q} ended before it began.`);
        if (s.done !== undefined && !(s.done >= 0 && s.done <= 1)) found.bad(`The share of ${q} that is done is '${s.done}'; it is from 0 to 1.`);
        const lasts = s.left === undefined ? null : lengthOf(s.left, c);
        if (s.left !== undefined && (!lasts || lasts.elapsed || lasts.minutes < 0)) found.bad(`What is left of ${q} is '${s.left}'; write 2d or 4h.`);
        if (found.problems.length) continue;
        const cal = net.cal[i], left = b !== null ? 0 : lasts ? lasts.minutes : Math.round(net.d[i] * (1 - (s.done || 0))), f = b !== null ? b : left ? cal.endOf(cal.work(now) + left) : now;
        const t = base.get(id), people = new Set(t ? t.people.map((p) => net.resources.findIndex((r) => r.id === p)) : []), who = net.wants[i].map((w) => w.people.filter((k) => people.has(k)).slice(0, w.amount));
        net.d[i] = Math.max(1, cal.between(a, f)) * (net.d[i] > 0 ? 1 : 0);
        net.fixed[i] = { s: a, f: Math.max(a, f), who: who.every((l, k) => l.length === net.wants[i][k].amount) ? who : null };
    }
    found.settle();
    for (let i = 0; i < net.n; i++) if (!net.fixed[i]) net.release[i] = Math.max(net.release[i], now);
    // Before it is laid out again, the shares of each task: planned by now, and done by now.
    const plain = new Network(problem), costs = answer.tasks.some((t) => t.cost) || answer.cost > 0, rows = answer.tasks.filter((t) => net.at.has(t.id)).map((t) => {
        const i = net.at.get(t.id), s = minuteOf(t.start), f = minuteOf(t.finish), cal = plain.cal[i], whole = cal.between(s, f), st = done[t.id], ks = t.people.map((p) => net.resources.findIndex((r) => r.id === p));
        // Worth is what it was to cost; where nothing costs anything, the days of work in it.
        const worth = costs ? (plain.tasks[i].cost || 0) + t.days * sum(ks, (k) => (k < 0 ? 0 : net.resources[k].rate * (sum(plain.uses[i], (u) => (u.k === k ? u.amount : 0)) || 1))) : t.days;
        const planned = now >= f ? 1 : now <= s || !whole ? 0 : cal.between(s, now) / whole;
        const got = !st ? 0 : st.finished !== undefined ? 1 : st.done !== undefined ? st.done : st.left !== undefined && plain.d[i] ? Math.max(0, 1 - lengthOf(st.left, c).minutes / plain.d[i]) : 0;
        return { task: t.id, name: t.name, worth, planned, done: got, spent: st && st.cost !== undefined ? st.cost : null, plannedStart: t.start, plannedFinish: t.finish };
    });
    const PV = sum(rows, (r) => r.worth * r.planned), EV = sum(rows, (r) => r.worth * r.done), BAC = sum(rows, (r) => r.worth), told = rows.some((r) => r.spent !== null), AC = told ? sum(rows, (r) => r.spent || 0) : null;
    const { S } = layoutOfAny(net, base), found2 = layOut(net, new Budget(options), { first: S, seed: options.seed ?? 1, cost: (p) => p.end + LATE * sum(net.deadline, (d, i) => Math.max(0, p.F[i] - d) || 0) });
    const forecast = answerOf(net, found2, { notes, was: null, first: null, late: sum(net.deadline, (d, i) => (found2.plan.F[i] > d ? 1 : 0)), budget: new Budget() });
    const late = c.between(Math.min(minuteOf(answer.finish), found2.plan.end), Math.max(minuteOf(answer.finish), found2.plan.end)) * (found2.plan.end < minuteOf(answer.finish) ? -1 : 1);
    const byId = new Map(forecast.tasks.map((t) => [t.id, t]));
    for (const r of rows) { const t = byId.get(r.task); r.start = t.start; r.finish = t.finish; r.later = (minuteOf(t.finish) >= minuteOf(r.plannedFinish) ? 1 : -1) * c.between(Math.min(minuteOf(t.finish), minuteOf(r.plannedFinish)), Math.max(minuteOf(t.finish), minuteOf(r.plannedFinish))) / c.day; }
    const CPI = AC ? EV / AC : null, unit = costs ? '' : ' days of work';
    const says = [
        `By ${sayDay(now)} ${percent(BAC ? PV / BAC : 0)} of the work was to be done, and ${percent(BAC ? EV / BAC : 0)} is: ${Math.abs(EV - PV) < 1e-9 * BAC + 1e-9 ? 'as planned' : `${round(Math.abs(EV - PV))}${unit} ${EV < PV ? 'behind' : 'ahead'}`}.`,
        late ? `As it stands the project ends on ${sayDay(found2.plan.end)}, ${c.say(Math.abs(late))} ${late > 0 ? 'later' : 'sooner'} than planned.` : `As it stands the project ends on ${sayDay(found2.plan.end)}, as planned.`,
    ];
    if (CPI !== null) says.push(`What is done was worth ${round(EV)} and cost ${round(AC)}${CPI < 1 ? `; if it goes on so, all of it will cost ${round(BAC / CPI)} instead of ${round(BAC)}` : ''}.`);
    const slowest = rows.filter((r) => r.later > 0.05 && r.done > 0).sort((a, b) => b.later - a.later);
    if (slowest.length) says.push(`Behind their dates are ${listed(slowest.map((r) => `${r.name} (${count(r.later, 'day')})`), 4)}.`);
    return { now: stamp(now), planned: PV, earned: EV, spent: AC, budget: BAC, SPI: PV ? EV / PV : null, CPI, atEnd: CPI ? BAC / CPI : null, later: late / c.day, unit: costs ? 'cost' : 'days', tasks: rows, forecast, says, say: says.join(' ') };
}

const layoutOfAny = (net, base) => ({ S: Float64Array.from(net.ids, (id) => (base.has(id) ? minuteOf(base.get(id).start) : Infinity)) });

export { checkProject, idOf, linkOf };
