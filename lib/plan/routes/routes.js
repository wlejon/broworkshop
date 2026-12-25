// lib/plan/routes/routes.js: stops shared out among vehicles, with what each carries, hours at the
// stops, shifts, skills and one or several depots. Rounds are joined where that saves most (Clarke
// and Wright), then again and again some stops are taken out and put back where they fit best
// (large neighbourhood search). A single round without loads is lib/journey's, exact up to 12 stops.

import { bestOrder } from '/lib/journey/order.js';
import { roundsBound } from '/lib/journey/bounds.js';
import { costsOf } from '/lib/journey/common.js';
import { Budget, Findings, count, dice, hourOf, idOf, listed, many, nameOf, percent, qualityOf, round, sayHour, sayMinutes, shuffled, sum, upTo } from '../common.js';
import { GRID, INK, LINE, MUTED, PAPER, Picture, toneOf } from '../draw.js';

const LEFT = 1e4;  // minutes that a stop left out weighs
const PROBLEM = ['kind', 'name', 'depot', 'depots', 'vehicles', 'stops', 'matrix', 'speed', 'vehicleCost', 'date', 'end', 'note'];

/** What is wrong with a problem of routes, in sentences. */
export function checkRoutes(problem) {
    const f = new Findings(), depots = depotsOf(problem);
    f.only('The problem', problem, PROBLEM);
    if (!depots.length) f.bad('There is no depot.');
    const place = (at, where) => { if (problem.matrix) return; if (!Array.isArray(at) || at.length !== 2 || !(Math.abs(at[0]) <= 180) || !(Math.abs(at[1]) <= 90)) f.bad(`${where} has no place [longitude, latitude], and there is no matrix of times.`); };
    const hours = (w, where) => { if (w === undefined) return; if (!Array.isArray(w) || w.length !== 2) { f.bad(`The window of ${where} is not a pair like ['9:00', '12:00'].`); return; } if (f.hour(w[0], `The window of ${where}`, 0) > f.hour(w[1], `The window of ${where}`, 0)) f.bad(`The window of ${where} closes before it opens.`); };
    const ds = f.ids(depots, 'depot'), stops = f.ids(problem.stops, 'stop'), vehicles = f.ids(problem.vehicles, 'vehicle'), skills = new Set([...vehicles.values()].flatMap((v) => many(v.skills)));
    for (const [id, d] of ds) place(d.at, `The depot '${id}'`);
    const dims = new Set();
    for (const [id, v] of vehicles) {
        f.only(`The vehicle '${id}'`, v, ['id', 'name', 'depot', 'end', 'capacity', 'from', 'to', 'most', 'skills', 'note']);
        for (const d of [v.depot, v.end]) if (d !== undefined && !ds.has(d)) f.bad(`The vehicle '${id}' is at the depot '${d}', which there is not.`);
        for (const [k, n] of Object.entries(sized(v.capacity))) { dims.add(k); f.number(n, `The ${k} of '${id}'`, { min: 0 }); }
        if (f.hour(v.from, `The start of '${id}'`, 0) >= f.hour(v.to, `The end of '${id}'`, 1e9)) f.bad(`The shift of '${id}' ends before it begins.`);
        if (v.most !== undefined) f.number(v.most, `The most minutes of '${id}'`, { min: 1 });
    }
    for (const [id, s] of stops) {
        const q = `'${id}'`;
        f.only(q, s, ['id', 'name', 'at', 'load', 'service', 'window', 'skills', 'worth', 'note']);
        place(s.at, q); hours(s.window, q);
        if (s.service !== undefined) f.number(s.service, `The minutes at ${q}`, { min: 0 });
        for (const [k, n] of Object.entries(sized(s.load))) { f.number(n, `The ${k} of ${q}`, { min: 0 }); if (dims.size && !dims.has(k)) f.note(`${q} has a ${k}, and no vehicle says how much of that it carries.`); }
        for (const k of many(s.skills)) if (!skills.has(k)) f.bad(`${q} needs '${k}', which no vehicle has.`);
    }
    if (problem.matrix) { const m = problem.matrix.seconds || problem.matrix, n = Array.isArray(m[0]) ? m.length : Math.round(Math.sqrt(m.length)); if (n !== ds.size + stops.size) f.bad(`The matrix is ${n} wide; it needs ${ds.size + stops.size}, the depots first and then the stops.`); }
    return f.result;
}

const depotsOf = (p) => (p.depots ? p.depots : p.depot ? [{ id: 'depot', name: 'Depot', ...(Array.isArray(p.depot) ? { at: p.depot } : p.depot) }] : p.matrix ? [{ id: 'depot', name: 'Depot' }] : []);
const sized = (v) => (v === undefined ? {} : typeof v === 'number' ? { load: v } : v);

/** The problem as arrays: nodes are the depots and then the stops; times are minutes. */
class Fleet {
    constructor(problem, network) {
        const depots = depotsOf(problem), all = [...depots, ...problem.stops], { n, cost, said, given } = costsOf(problem.matrix ? null : all.map((x) => x.at), { matrix: problem.matrix, network, speed: problem.speed ?? 40 });
        this.problem = problem; this.K = depots.length; this.n = n; this.said = said; this.given = !!given;
        this.c = Float64Array.from(cost, (s) => s / 60);
        this.depots = depots; this.names = all.map(nameOf); this.ids = all.map(idOf);
        const place = new Map(depots.map((d, i) => [idOf(d), i])), dims = [...new Set([...problem.vehicles.map((v) => v.capacity), ...problem.stops.map((s) => s.load)].flatMap((x) => Object.keys(sized(x))))];
        this.dims = dims;
        this.load = all.map((x, i) => (i < this.K ? null : Float64Array.from(dims, (k) => sized(x.load)[k] || 0)));
        this.open = Float64Array.from(all, (x, i) => (i >= this.K && x.window ? hourOf(x.window[0]) : 0)); this.close = Float64Array.from(all, (x, i) => (i >= this.K && x.window ? hourOf(x.window[1]) : Infinity));
        this.stay = Float64Array.from(all, (x) => x.service || 0); this.worth = Float64Array.from(all, (x) => x.worth ?? 1);
        this.fee = problem.vehicleCost ?? 10;
        this.vehicles = problem.vehicles.map((v, k) => {
            const start = place.get(v.depot ?? idOf(depots[0])), end = v.end === undefined ? start : place.get(v.end), has = new Set(many(v.skills));
            return { k, id: idOf(v), name: nameOf(v), start, end, room: Float64Array.from(dims, (d) => sized(v.capacity)[d] ?? Infinity), from: hourOf(v.from ?? 0), to: v.to === undefined ? Infinity : hourOf(v.to), most: v.most ?? Infinity, may: Uint8Array.from(all, (x) => (many(x.skills).every((s) => has.has(s)) ? 1 : 0)) };
        });
    }
    at(i, j) { return this.c[i * this.n + j]; }
}

/** One vehicle's round, with the soonest and the latest that each stop can begin. */
class Round {
    constructor(F, v, stops = []) { this.F = F; this.v = v; this.stops = stops; this.lock = 0; this.update(); }
    copy() { const r = Object.create(Round.prototype); Object.assign(r, this); r.stops = this.stops.slice(); return r; }
    update() {
        const { F, v, stops } = this, m = stops.length;
        this.leave = new Float64Array(m + 1); this.last = new Float64Array(m + 2); this.load = new Float64Array(F.dims.length); this.travel = 0; this.ok = true;
        let t = v.from, at = v.start;
        this.leave[0] = t;
        for (let i = 0; i < m; i++) {
            const s = stops[i], leg = F.at(at, s), begin = Math.max(t + leg, F.open[s]);
            if (begin > F.close[s] + 1e-9 || !v.may[s]) this.ok = false;
            this.travel += leg; t = begin + F.stay[s]; at = s; this.leave[i + 1] = t;
            for (let d = 0; d < this.load.length; d++) this.load[d] += F.load[s][d];
        }
        if (m) { const leg = F.at(at, v.end); this.travel += leg; t += leg; }
        this.back = t;
        if (t > v.to + 1e-9) this.ok = false;
        for (let d = 0; d < this.load.length; d++) if (this.load[d] > v.room[d] + 1e-9) this.ok = false;
        let late = v.to, next = v.end;
        for (let i = m - 1; i >= 0; i--) { const s = stops[i]; late = Math.min(F.close[s], late - F.at(s, next) - F.stay[s]); this.last[i] = late; next = s; }
        // Out as late as the round allows without being done later.
        this.out = m ? Math.max(v.from, Math.min(this.last[0], this.slackStart())) : v.from;
        if (this.back - this.out > v.most + 1e-9) this.ok = false;
        this.cost = m ? this.travel + F.fee : 0;
        return this;
    }
    // The latest start with which it is back as soon as when it starts at once.
    slackStart() {
        const { F, v, stops } = this;
        let wait = Infinity, passed = 0, t = v.from, at = v.start;
        for (const s of stops) { const come = t + F.at(at, s), begin = Math.max(come, F.open[s]); passed += begin - come; wait = Math.min(wait, passed + F.close[s] - begin); t = begin + F.stay[s]; at = s; }
        return v.from + Math.min(wait, passed);
    }
    /** The least that s adds, and before which stop: { more, i }, or null. */
    best(s) {
        const { F, v, stops } = this, m = stops.length;
        if (!v.may[s]) return null;
        for (let d = 0; d < this.load.length; d++) if (this.load[d] + F.load[s][d] > v.room[d] + 1e-9) return null;
        let least = Infinity, place = -1;
        for (let i = this.lock; i <= m; i++) {
            const a = i ? stops[i - 1] : v.start, b = i < m ? stops[i] : v.end, more = F.at(a, s) + F.at(s, b) - (m ? F.at(a, b) : 0) + (m ? 0 : F.fee);
            if (more >= least) continue;
            const begin = Math.max(this.leave[i] + F.at(a, s), F.open[s]);
            if (begin > F.close[s] + 1e-9) break;
            if (begin + F.stay[s] + F.at(s, b) > (i < m ? this.last[i] : v.to) + 1e-9) continue;
            if (v.most < Infinity) { const r = new Round(F, v, [...stops.slice(0, i), s, ...stops.slice(i)]); if (!r.ok) continue; }
            least = more; place = i;
        }
        return place < 0 ? null : { more: least, i: place };
    }
    add(s, i) { this.stops.splice(i, 0, s); return this.update(); }
    remove(s) { this.stops.splice(this.stops.indexOf(s), 1); return this.update(); }
}

/**
 * Finds rounds.
 * @param {Object} problem - see README.md
 * @param {{time?: number, steps?: number, seed?: number, onProgress?: Function, network?: Object, keep?: Object, now?: string, stay?: number}} [options] -
 *   `network` is a GeoNetwork for the times of roads (it stays on this thread; a problem for a Worker has its `matrix`);
 *   `keep` are rounds given out: a stop that changes vehicles costs `stay` minutes (15), and what was begun by `now` stays
 */
export function solveRoutes(problem, options = {}) {
    const f = new Findings(), checked = checkRoutes(problem);
    f.problems.push(...checked.problems); f.settle();
    const F = new Fleet(problem, options.network), budget = new Budget(options), roll = dice(options.seed ?? 1), stops = upTo(F.n - F.K).map((i) => i + F.K), why = new Map();
    for (const s of stops) { const w = never(F, s); if (w) why.set(s, w); }
    const asked = stops.filter((s) => !why.has(s)), was = options.keep ? wasOf(F, options.keep) : null, stay = options.stay ?? 15;
    const other = (rounds) => (was ? sum(rounds, (r) => sum(r.stops, (s) => (was.has(s) && was.get(s) !== r.v.k ? stay : 0))) : 0), cost = (rounds, left) => sum(rounds, (r) => r.cost) + LEFT * sum(left, (s) => F.worth[s]) + other(rounds);

    let rounds = was ? kept(F, options.keep, new Set(asked), options.now) : joined(F, asked), left = asked.filter((s) => !rounds.some((r) => r.stops.includes(s)));
    left = putBack(rounds, left, 0, roll, was, stay);
    const plain = !was && F.vehicles.map((v) => new Round(F, v));
    if (plain) { const l = putBack(plain, asked, 0, roll, null, 0); if (cost(plain, l) < cost(rounds, left)) { rounds = plain; left = l; } }
    let now = cost(rounds, left), best = { rounds: rounds.map((r) => r.copy()), left: left.slice(), cost: now };
    const lone = asked.length ? sum(asked, (s) => Math.min(...F.vehicles.map((v) => F.at(v.start, s)))) / asked.length : 0, hot = Math.max(0.5, lone * 0.3);
    budget.tell({ value: best.cost, bound: null, stage: 'first rounds' }, true);
    for (let k = 0; asked.length > 1 && !budget.spend(1); k++) {
        const heat = hot * (0.02) ** (1 - budget.left), next = rounds.map((r) => r.copy()), free = next.flatMap((r) => r.stops.slice(r.lock));
        if (!free.length && !left.length) break;
        const some = 1 + Math.floor(roll() * Math.min(free.length, 3 + asked.length * 0.35)), out = takeOut(F, next, free, some, roll), l = putBack(next, [...left, ...out], roll() < 0.5 ? 1 : 0, roll, was, stay), c = cost(next, l);
        if (c < now + 1e-9 || roll() < Math.exp((now - c) / heat)) { rounds = next; left = l; now = c; }
        if (c < best.cost - 1e-7) { best = { rounds: next.map((r) => r.copy()), left: l.slice(), cost: c }; budget.tell({ value: c, bound: null, stage: l.length ? `${l.length} stops left out` : 'shorter rounds' }); }
        // From time to time back to the best there is.
        if (k % 2000 === 1999) { rounds = best.rounds.map((r) => r.copy()); left = best.left.slice(); now = best.cost; }
    }
    for (const s of best.left) why.set(s, 'no room was found for it beside the others');
    return answerOf(F, best, { why, was, notes: checked.notes, budget });
}

/** Why no vehicle alone could do a stop; '' when one could. */
function never(F, s) {
    const able = F.vehicles.filter((v) => v.may[s]);
    if (!able.length) return 'no vehicle has the skills it asks for';
    if (!able.some((v) => F.at(v.start, s) < Infinity && F.at(s, v.end) < Infinity)) return 'there is no way to it, or none back';
    if (!able.some((v) => F.load[s].every((l, d) => l <= v.room[d]))) return 'it is more than any vehicle carries';
    return able.some((v) => new Round(F, v, [s]).ok) ? '' : 'no vehicle can be there in its hours and back in time';
}

/** Rounds joined end to end where that saves most, then dealt to the vehicles. */
function joined(F, asked) {
    const base = F.vehicles.slice().sort((a, b) => b.room.reduce((x, y) => x + y, 0) - a.room.reduce((x, y) => x + y, 0))[0], fits = (list) => F.vehicles.find((v) => new Round(F, v, list).ok), routes = new Map(asked.map((s) => [s, [s]])), pairs = [];
    if (!base) return [];
    for (const i of asked) for (const j of asked) if (i !== j) pairs.push([F.at(i, base.end) + F.at(base.start, j) - F.at(i, j), i, j]);
    pairs.sort((a, b) => b[0] - a[0]);
    for (const [save, i, j] of pairs) {
        if (save <= 0) break;
        const a = routes.get(i), b = routes.get(j);
        if (a === b || a[a.length - 1] !== i || b[0] !== j) continue;
        const both = [...a, ...b];
        if (!fits(both)) continue;
        for (const s of both) routes.set(s, both);
    }
    const free = new Set(F.vehicles), out = [];
    for (const list of [...new Set(routes.values())].sort((a, b) => b.length - a.length)) {
        let pick = null;
        for (const v of free) { const r = new Round(F, v, list.slice()); if (r.ok && (!pick || r.cost < pick.cost)) pick = r; }
        if (pick) { free.delete(pick.v); out.push(pick); }
    }
    for (const v of free) out.push(new Round(F, v));
    return out;
}

const wasOf = (F, keep) => { const v = new Map(F.vehicles.map((x) => [x.id, x.k])), s = new Map(F.ids.map((id, i) => [id, i]).slice(F.K)), out = new Map(); for (const r of keep.routes) for (const x of r.visits) if (s.has(x.stop) && v.has(r.vehicle)) out.set(s.get(x.stop), v.get(r.vehicle)); return out; };

/** The rounds that were given out, less what is gone and what no longer fits. */
function kept(F, keep, asked, now) {
    const at = new Map(F.ids.map((id, i) => [id, i]).slice(F.K)), when = now === undefined ? -Infinity : hourOf(now);
    if (Number.isNaN(when)) throw new RangeError(`plan: now is '${now}', which is not a time of day like 11:30`);
    return F.vehicles.map((v) => {
        const r = keep.routes.find((x) => x.vehicle === v.id), out = new Round(F, v), list = r ? r.visits.filter((x) => at.has(x.stop) && asked.has(at.get(x.stop))) : [];
        out.lock = 0;
        for (const x of list) { const s = at.get(x.stop), t = new Round(F, v, [...out.stops, s]); if (t.ok) { out.add(s, out.stops.length); if (hourOf(x.begin) < when) out.lock = out.stops.length; } }
        return out;
    });
}

/** Takes `some` stops out: any, those near each other, or those that cost most. */
function takeOut(F, rounds, free, some, roll) {
    let out;
    const u = roll();
    if (u < 0.3) out = shuffled(free, roll).slice(0, some);
    else if (u < 0.75) {
        const s = free[Math.floor(roll() * free.length)], where = new Map(rounds.flatMap((r) => r.stops.map((x) => [x, r.v.k]))), far = (x) => F.at(s, x) + F.at(x, s) + 0.05 * Math.abs((F.open[s] || 0) - (F.open[x] || 0)) + (where.get(x) === where.get(s) ? 0 : 2);
        out = free.map((x) => [x, far(x) * (0.8 + roll() * 0.4)]).sort((a, b) => a[1] - b[1]).slice(0, some).map((x) => x[0]);
    } else if (u < 0.9) {
        const gain = [];
        for (const r of rounds) r.stops.forEach((s, i) => { if (i < r.lock) return; const a = i ? r.stops[i - 1] : r.v.start, b = i + 1 < r.stops.length ? r.stops[i + 1] : r.v.end; gain.push([s, (F.at(a, s) + F.at(s, b) - F.at(a, b)) * (0.7 + roll() * 0.6)]); });
        out = gain.sort((a, b) => b[1] - a[1]).slice(0, some).map((x) => x[0]);
    } else { const r = rounds.filter((x) => x.stops.length > x.lock), q = r[Math.floor(roll() * r.length)]; out = q ? q.stops.slice(q.lock) : []; }
    const set = new Set(out);
    for (const r of rounds) if (r.stops.some((s) => set.has(s))) { r.stops = r.stops.filter((s) => !set.has(s)); r.update(); }
    return out;
}

/** Puts stops in where they cost least; with `regret` first the one that loses most by waiting. Gives those that found no room. */
function putBack(rounds, list, regret, roll, was, stay) {
    const todo = new Set(list), found = new Map(), left = [];
    const look = (s, r) => { const b = r.best(s); return b && { ...b, r, more: b.more * (0.95 + roll() * 0.1) + (was && was.has(s) && was.get(s) !== r.v.k ? stay : 0) }; };
    for (const s of todo) found.set(s, rounds.map((r) => look(s, r)));
    while (todo.size) {
        let pick = null, key = -Infinity, place = null;
        for (const s of todo) {
            let a = null, b = Infinity;
            for (const p of found.get(s)) if (p) { if (!a || p.more < a.more) { b = a ? a.more : Infinity; a = p; } else if (p.more < b) b = p.more; }
            if (!a) { todo.delete(s); left.push(s); continue; }
            const k = regret ? (b === Infinity ? 1e6 : b - a.more) - a.more * 1e-3 : -a.more;
            if (k > key) { key = k; pick = s; place = a; }
        }
        if (pick === null) break;
        place.r.add(pick, place.i); todo.delete(pick);
        const at = rounds.indexOf(place.r);
        for (const s of todo) found.get(s)[at] = look(s, place.r);
    }
    return left;
}

/** Travel no rounds can do with less than; null when stops are left out. */
function boundOf(F, best, travel) {
    if (best.left.length || F.n === F.K) return null;
    // All depots as one, as near to each stop as the nearest of them is.
    const m = F.n - F.K + 1, cost = new Float64Array(m * m), starts = [...new Set(F.vehicles.map((v) => v.start))], ends = [...new Set(F.vehicles.map((v) => v.end))];
    for (let i = 1; i < m; i++) { cost[i] = Math.min(...starts.map((d) => F.at(d, i + F.K - 1))); cost[i * m] = Math.min(...ends.map((d) => F.at(i + F.K - 1, d))); for (let j = 1; j < m; j++) cost[i * m + j] = F.at(i + F.K - 1, j + F.K - 1); }
    let fewest = 1, tight = null;
    F.dims.forEach((_, d) => {
        const most = Math.max(...F.vehicles.map((v) => v.room[d])), load = F.load.slice(F.K).map((l) => l[d]);
        if (!(most < Infinity) || !(most > 0)) return;
        const k = Math.ceil(sum(load) / most - 1e-9);
        if (k >= fewest) { fewest = Math.max(1, k); tight = [0, ...load.map((l) => l / most)]; }
    });
    return { travel: Math.min(travel, roundsBound(m, cost, fewest, F.given ? null : tight, travel)), fewest };
}

function answerOf(F, best, { why: reasons, was, notes, budget }) {
    const used = best.rounds.filter((r) => r.stops.length).sort((a, b) => a.v.k - b.v.k), travel = sum(used, (r) => r.travel), loads = (l) => Object.fromEntries(F.dims.map((d, i) => [d, +l[i].toFixed(6)])), binds = new Set();
    const routes = used.map((r) => {
        const { v } = r, visits = [], start = r.out;
        let t = start, at = v.start;
        for (const s of r.stops) {
            const arrive = t + F.at(at, s), begin = Math.max(arrive, F.open[s]);
            t = begin + F.stay[s]; at = s;
            visits.push({ stop: F.ids[s], name: F.names[s], arrive: sayHour(arrive), begin: sayHour(begin), leave: sayHour(t), wait: begin - arrive, minutes: [arrive, begin, t], load: loads(F.load[s]) });
            if (F.close[s] - begin < 5) binds.add(`${F.names[s]} closes at ${sayHour(F.close[s])} and is reached just before`);
        }
        const back = t + F.at(at, v.end), share = F.dims.map((_, d) => (v.room[d] < Infinity && v.room[d] > 0 ? r.load[d] / v.room[d] : 0)), full = Math.max(0, ...share);
        if (full > 0.95) binds.add(`${v.name} is full (${percent(full)})`);
        if (v.to - back < 10) binds.add(`${v.name} is back at ${sayHour(back)}, at the end of its shift`);
        return { vehicle: v.id, name: v.name, depot: F.ids[v.start], end: F.ids[v.end], leave: sayHour(start), back: sayHour(back), minutes: [start, back], travel: r.travel, waits: sum(visits, (x) => x.wait), load: loads(r.load), full, visits };
    });
    const left = [...reasons].map(([s, w]) => ({ stop: F.ids[s], name: F.names[s], why: w })), bound = boundOf(F, best, travel);
    const quality = qualityOf(travel, bound && bound.travel, { what: 'set of rounds', unit: (v) => `${sayMinutes(v)} of travel`, tiny: 1e-6 });
    const why = [`${count(sum(routes, (r) => r.visits.length), 'stop')} in ${count(routes.length, 'round')}, ${sayMinutes(travel)} on the way.${bound && bound.fewest === routes.length && bound.fewest > 1 ? ` Fewer vehicles could not carry it.` : ''}`];
    if (binds.size) why.push(`What binds: ${listed([...binds])}.`);
    const idle = F.vehicles.filter((v) => !used.some((r) => r.v === v));
    if (idle.length) why.push(`${listed(idle.map((v) => v.name))} ${idle.length > 1 ? 'stay' : 'stays'} at the depot.`);
    if (left.length) why.push(`Not done: ${listed(left.map((l) => `${l.name} (${l.why})`), 8)}.`);
    const answer = {
        kind: 'routes', name: F.problem.name || 'Rounds', status: left.length ? 'partly' : quality.proven ? 'best' : 'good', routes, left, travel, quality, why, faults: faultsOf(F, routes, left), notes,
        assumed: [F.said, 'Who comes early waits. To be in time is to begin before a stop closes.', ...(quality.proven ? [] : ['Hours and shifts are not in the bound, so the rounds may be nearer to the best than it says.'])], seconds: (Date.now() - budget.begun) / 1000,
    };
    if (was) {
        const moved = routes.flatMap((r) => r.visits.map((x) => ({ s: F.ids.indexOf(x.stop, F.K), r }))).filter(({ s, r }) => was.has(s) && F.vehicles[was.get(s)].id !== r.vehicle), fresh = routes.flatMap((r) => r.visits.filter((x) => !was.has(F.ids.indexOf(x.stop, F.K))).map((x) => x.name));
        answer.changed = { moved: moved.map(({ s, r }) => ({ stop: F.ids[s], from: F.vehicles[was.get(s)].id, to: r.vehicle })), added: fresh, say: `${count(moved.length, 'stop')} ${moved.length === 1 ? 'changes' : 'change'} vehicles${moved.length ? `: ${listed(moved.map(({ s, r }) => `${F.names[s]} to ${r.name}`))}` : ''}.${fresh.length ? ` New are ${listed(fresh)}.` : ''}` };
    }
    return answer;
}

/** The rounds as they are written, held against every rule once more. */
function faultsOf(F, routes, left) {
    const out = [], seen = new Map(F.ids.slice(F.K).map((id) => [id, 0]));
    for (const l of left) seen.set(l.stop, seen.get(l.stop) + 1);
    for (const r of routes) {
        const v = F.vehicles.find((x) => x.id === r.vehicle), load = new Float64Array(F.dims.length);
        for (const x of r.visits) {
            const s = F.ids.indexOf(x.stop, F.K), [arrive, begin] = x.minutes;
            seen.set(x.stop, seen.get(x.stop) + 1); F.load[s].forEach((l, d) => { load[d] += l; });
            if (begin > F.close[s] + 1e-6) out.push(`${v.name} comes to ${x.name} at ${x.begin}, after it closes.`);
            if (begin < F.open[s] - 1e-6 || arrive < v.from) out.push(`${v.name} begins ${x.name} before it may.`);
            if (!v.may[s]) out.push(`${v.name} has not what ${x.name} asks for.`);
        }
        load.forEach((l, d) => { if (l > v.room[d] + 1e-6) out.push(`${v.name} carries ${round(l)} of ${F.dims[d]}, over ${v.room[d]}.`); });
        if (r.minutes[1] > v.to + 1e-6) out.push(`${v.name} is back at ${r.back}, after its shift.`);
        if (r.minutes[1] - r.minutes[0] > v.most + 1e-6) out.push(`${v.name} is out for ${sayMinutes(r.minutes[1] - r.minutes[0])}, longer than it may be.`);
    }
    for (const [id, n] of seen) if (n !== 1) out.push(`'${id}' is done ${n} times.`);
    return out;
}

/**
 * One round past all stops: the travelling salesman. The first stop is the start.
 * @param {{kind: 'tour', stops: Array, matrix?: Array, speed?: number, end?: ('first'|'last'|'any')}} problem - stops have at, window and service (minutes)
 */
export function solveTour(problem, options = {}) {
    const f = new Findings();
    f.only('The tour', problem, ['kind', 'name', 'stops', 'matrix', 'speed', 'end', 'depart', 'note']);
    f.ids(problem.stops, 'stop'); f.settle();
    const begun = Date.now(), { time = 5, steps, seed = 1, network } = options, names = problem.stops.map(nameOf), sec = (v) => hourOf(v) * 60;
    const a = bestOrder(problem.stops.map((s) => ({ at: s.at, window: s.window && s.window.map(sec), service: (s.service || 0) * 60 })), { matrix: problem.matrix, network, speed: problem.speed ?? 40, end: problem.end || 'first', ...(problem.depart === undefined ? {} : { depart: sec(problem.depart) }), effort: steps ?? time * 6e6, seed });
    const quality = qualityOf(a.seconds / 60, a.exact ? a.seconds / 60 : a.bound / 60, { proven: a.exact, what: 'order', unit: sayMinutes });
    if (!a.possible) quality.sentence = 'No order was found that is in time everywhere; this one is late by the least.';
    const visits = a.visits.map((v) => ({ stop: idOf(problem.stops[v.stop]), name: names[v.stop], arrive: sayHour(v.arrive / 60), begin: sayHour(v.begin / 60), leave: sayHour(v.leave / 60), wait: (v.begin - v.arrive) / 60, late: v.late / 60 }));
    return { kind: 'tour', name: problem.name || 'Round', status: !a.possible ? 'late' : quality.proven ? 'best' : 'good', order: a.order, visits, finish: sayHour(a.finish / 60), minutes: a.seconds / 60, travel: a.travel / 60, quality, left: a.left.map((i) => ({ stop: idOf(problem.stops[i]), name: names[i], why: 'there is no way to it, or none back' })), why: [`${count(visits.length, 'stop')}, ${sayMinutes(a.travel / 60)} on the way, done at ${sayHour(a.finish / 60)}.`, ...visits.filter((v) => v.late > 0).map((v) => `${v.name} is reached ${sayMinutes(v.late)} late.`)], faults: [], notes: [], assumed: a.assumed, seconds: (Date.now() - begun) / 1000 };
}

/** The rounds on a plain map: straight lines between stops in their order, with a list of each round beside. */
export function routesPicture(problem, answer, { width = 1050, height = 640, title = answer.name } = {}) {
    const tour = answer.kind === 'tour', p = new Picture(width, height, title), m = 24, top = p.head(title, [answer.why[0], answer.quality.sentence], m), side = 300, depots = tour ? [] : depotsOf(problem), places = [...depots, ...problem.stops].filter((x) => x.at), at = new Map(places.map((x) => [idOf(x), x.at]));
    const list = tour ? [{ vehicle: '', name: answer.name, visits: answer.visits, leave: answer.visits[0].leave, back: answer.finish, travel: answer.travel, full: 0 }] : answer.routes;
    if (places.length) {
        const k = Math.cos((sum(places, (x) => x.at[1]) / places.length) * (Math.PI / 180)), xs = places.map((x) => x.at[0] * k), ys = places.map((x) => x.at[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
        const w = width - side - 3 * m, h = height - top - 2 * m, z = Math.min((w - 40) / (b - a || 1e-6), (h - 40) / (d - c || 1e-6)), X = (q) => m + w / 2 + (q[0] * k - (a + b) / 2) * z, Y = (q) => top + h / 2 - (q[1] - (c + d) / 2) * z;
        p.rect(m, top, w, h, '#f7f8fa', { stroke: GRID });
        list.forEach((r, i) => {
            const pts = [...(tour ? [] : [at.get(r.depot)]), ...r.visits.map((v) => at.get(v.stop)), ...(tour ? (problem.end === 'any' || problem.end === 'last' ? [] : [at.get(r.visits[0].stop)]) : [at.get(r.end)])];
            p.line(pts.map((q) => [X(q), Y(q)]), toneOf(i)[1], 2);
        });
        list.forEach((r, i) => r.visits.forEach((v, n) => { const q = at.get(v.stop); p.dot(X(q), Y(q), 8.5, toneOf(i)[0], toneOf(i)[1]); p.text(X(q), Y(q), String(n + 1), { size: 9, weight: 600, anchor: 'middle' }); }));
        for (const l of answer.left) { const q = at.get(l.stop); if (q) { p.dot(X(q), Y(q), 6, PAPER, '#c0392b'); p.text(X(q) + 9, Y(q), l.name, { size: 9.5, fill: '#c0392b', halo: PAPER }); } }
        for (const x of depots) { const u = X(x.at), v = Y(x.at); p.rect(u - 7, v - 7, 14, 14, INK); p.text(u + 11, v, nameOf(x), { size: 11, weight: 600, halo: '#f7f8fa' }); }
        // A length to go by, for those who know the town.
        const metre = z / 111195, nice = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].find((v) => v * metre > 50) || 100000;
        p.line([[m + 12, top + h - 12], [m + 12 + nice * metre, top + h - 12]], INK, 2); p.text(m + 12, top + h - 22, nice < 1000 ? `${nice} m` : `${nice / 1000} km`, { size: 9.5, halo: '#f7f8fa' });
    }
    let y = top + 8;
    const x = width - side - m, line = 13;
    list.forEach((r, i) => {
        p.rect(x, y - 6, 12, 12, toneOf(i)[0], { stroke: toneOf(i)[1], r: 2 });
        p.text(x + 18, y, `${r.name}: ${r.leave} to ${r.back}${r.full ? `, ${Math.round(r.full * 100)} % full` : ''}`, { size: 11.5, weight: 600, max: side - 18 });
        y += line + 3;
        r.visits.forEach((v, n) => { p.text(x + 18, y, `${n + 1}`, { size: 10, fill: MUTED, anchor: 'middle' }).text(x + 30, y, v.begin, { size: 10 }).text(x + 66, y, v.name, { size: 10, max: side - 70 }); y += line; });
        y += 8;
    });
    if (answer.left.length) { p.text(x, y, `Not done: ${answer.left.map((l) => l.name).join(', ')}`, { size: 10, fill: '#c0392b', max: side }); y += 16; }
    p.height = Math.max(height, y + 12);
    p.line([[x - 12, top], [x - 12, p.height - m]], LINE, 0.6);
    return p;
}
