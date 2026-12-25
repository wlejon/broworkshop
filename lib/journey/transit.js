// lib/journey/transit.js: journeys by timetable, by RAPTOR (Delling, Pajor and Werneck
// 2012) in rounds, one more ride in each, and in its range form for a span of departures.

import { clock, crow, span, timeOf } from './common.js';
import { dateOf, dayOf } from './gtfs.js';

const DAY = 86400;
const DETOUR = 1.3;  // streets to a straight line

const settings = (o) => ({
    speed: (o.walkSpeed || 4.5) / 3.6, change: o.change === undefined ? 60 : timeOf(o.change), reach: o.reach === undefined ? 1000 : o.reach,
    between: o.between === undefined ? 400 : o.between, rides: Math.max(1, o.rides || 5),
});

// From each stop, the stops that can be walked to when changing: [stop, seconds] in turn.
function walksOf(tt, { speed, change, between }) {
    const key = `${speed}|${change}|${between}`;
    if (tt.walks.has(key)) return tt.walks.get(key);
    const n = tt.stops.length, out = tt.stops.map(() => []), cells = new Map(), size = Math.max(between, 50) / 111000;
    const used = tt.stops.map((_, i) => i).filter((i) => tt.calls[i].length);
    // Cells at least `between` wide wherever they are, so that a neighbour is never two away.
    const wide = Math.max(0.01, Math.cos(used.reduce((most, i) => Math.max(most, Math.abs(tt.stops[i].at[1])), 0) * Math.PI / 180));
    const cell = (s, dx, dy) => `${Math.floor(s.at[0] * wide / size) + dx},${Math.floor(s.at[1] / size) + dy}`;
    for (const i of used) {
        const c = cell(tt.stops[i], 0, 0);
        if (!cells.has(c)) cells.set(c, []);
        cells.get(c).push(i);
    }
    for (const i of used) {
        const told = tt.between.get(i * n + i);
        out[i].push([i, told > 0 ? told : change]);
        if (told === Infinity) out[i][0][1] = Infinity;
        const near = new Map();
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of cells.get(cell(tt.stops[i], dx, dy)) || []) if (j !== i) near.set(j, crow(tt.stops[i].at, tt.stops[j].at));
        for (const [j, metres] of near) if (metres <= between && !tt.between.has(i * n + j)) out[i].push([j, Math.max(change, metres * DETOUR / speed)]);
    }
    for (const [pair, told] of tt.between) {
        const i = Math.floor(pair / n), j = pair % n;
        if (i === j || told === Infinity || !tt.calls[i].length || !tt.calls[j].length) continue;
        const walk = Math.max(change, crow(tt.stops[i].at, tt.stops[j].at) * DETOUR / speed);
        out[i].push([j, told > 0 ? told : told === 0 ? 0 : walk]);
    }
    tt.walks.set(key, out);
    return out;
}

// Seconds between a place and the stops about it.
function about(tt, place, { speed, reach }, network, back) {
    if (typeof place === 'string') {
        const i = tt.stopNumber.get(place);
        if (i === undefined) throw new RangeError(`journey: the timetable has no stop '${place}'`);
        const all = tt.stops[i].type === 1 ? tt.stops.flatMap((s, k) => (s.parent === i ? [k] : [])) : [i];
        return { at: tt.stops[i].at, stops: new Map(all.map((k) => [k, 0])) };
    }
    const near = [];
    for (let i = 0; i < tt.stops.length; i++) {
        if (!tt.calls[i].length) continue;
        const d = crow(place, tt.stops[i].at) * DETOUR;
        if (d <= reach) near.push([i, d / speed]);
    }
    if (network && near.length) {
        const there = near.map(([i]) => tt.stops[i].at), m = back ? network.matrix(there, [place]) : network.matrix([place], there);
        near.forEach((e, k) => { if (m.seconds[k] * speed <= reach * 1.5) e[1] = m.seconds[k]; });
    }
    return { at: place, stops: new Map(near) };
}

// ---- the search ---------------------------------------------------------------------------

class Search {
    constructor(tt, day, set, target) {
        Object.assign(this, { tt, set, target });
        this.walks = walksOf(tt, set);
        // Trips of the day before run on past midnight, and early ones of the day after count late at night.
        this.shifts = [-1, 0, 1].map((k) => ({ add: k * DAY, on: tt.running(day + k) }));
        const n = tt.stops.length, many = (v) => Array.from({ length: set.rides + 1 }, () => (v === Infinity ? new Float64Array(n).fill(v) : new Int32Array(n).fill(v)));
        // By rides: the soonest one is brought to a stop, and can get on there; with how.
        this.ride = many(Infinity), this.ready = many(Infinity);
        this.pattern = many(-1), this.trip = many(-1), this.shift = many(0), this.on = many(-1), this.off = many(-1), this.walked = many(-1);
        this.goal = new Float64Array(set.rides + 1).fill(Infinity);
        this.goalStop = new Int32Array(set.rides + 1).fill(-1);
    }

    // The next trip from a position at or after a time, by number; -1 for none.
    next(p, shift, pos, time) {
        // A departure less a walk and plus it again may be a hair later than it was.
        const size = p.stops.length, want = time - shift.add - 1e-6;
        let a = 0, b = p.services.length;
        while (a < b) {
            const m = (a + b) >> 1;
            if (p.depart[m * size + pos] < want) a = m + 1;
            else b = m;
        }
        while (a < p.services.length && !shift.on[p.services[a]]) a++;
        return a < p.services.length ? a : -1;
    }

    /**
     * Leaves at a time. What later departures found stays, so runs go from the latest to the soonest;
     * returns the numbers of rides with which the target is reached sooner than by any before.
     */
    run(time, access) {
        const { tt, set, target } = this, better = [];
        let marked = new Set();
        for (const [s, walk] of access) {
            const t = time + walk;
            if (t >= this.ready[0][s]) continue;
            for (let k = 0; k <= set.rides; k++) if (t < this.ready[k][s]) this.ready[k][s] = t, this.walked[k][s] = -2 - k;
            this.ready[0][s] = t;
            this.walked[0][s] = -1;
            marked.add(s);
        }
        for (let k = 1; k <= set.rides && marked.size; k++) {
            const from = new Map(), ride = this.ride[k], ready = this.ready[k - 1], brought = new Set();
            for (const s of marked) for (const [p, i] of tt.calls[s]) if (!(from.get(p) <= i)) from.set(p, i);
            for (const [number, start] of from) {
                const p = tt.patterns[number], size = p.stops.length;
                for (const shift of this.shifts) {
                    let trip = -1, got = -1;
                    for (let i = start; i < size; i++) {
                        const s = p.stops[i];
                        if (trip >= 0 && !(p.shut[i] & 2)) {
                            const t = p.arrive[trip * size + i] + shift.add;
                            if (t < ride[s] && t < this.goal[k]) {
                                for (let j = k; j <= set.rides && t < this.ride[j][s]; j++) this.ride[j][s] = t;
                                this.pattern[k][s] = number, this.trip[k][s] = trip, this.shift[k][s] = shift.add, this.on[k][s] = got, this.off[k][s] = i;
                                brought.add(s);
                                const last = target ? target.get(s) : undefined;
                                if (last !== undefined && t + last < this.goal[k]) {
                                    for (let j = k; j <= set.rides && t + last < this.goal[j]; j++) this.goal[j] = t + last;
                                    this.goalStop[k] = s;
                                    if (better[better.length - 1] !== k) better.push(k);
                                }
                            }
                        }
                        if (i === size - 1 || p.shut[i] & 1 || ready[s] === Infinity) continue;
                        if (trip >= 0 && ready[s] > p.depart[trip * size + i] + shift.add + 1e-6) continue;
                        const best = this.next(p, shift, i, ready[s]);
                        if (best >= 0 && (trip < 0 || best < trip)) trip = best, got = i;
                    }
                }
            }
            marked = new Set();
            for (const s of brought) {
                for (const [to, walk] of this.walks[s]) {
                    const t = ride[s] + walk;
                    if (t >= this.ready[k][to]) continue;
                    for (let j = k; j <= set.rides && t < this.ready[j][to]; j++) this.ready[j][to] = t;
                    this.walked[k][to] = s;
                    marked.add(to);
                }
            }
        }
        return better;
    }

    /** The rides that reach the target with so many of them, the first one first. */
    rides(k) {
        const { tt } = this, out = [];
        let s = this.goalStop[k];
        for (; k > 0; k--) {
            const p = tt.patterns[this.pattern[k][s]], size = p.stops.length, trip = this.trip[k][s], add = this.shift[k][s], on = this.on[k][s], off = this.off[k][s], route = tt.routes[p.route];
            const calls = [];
            for (let i = on; i <= off; i++) calls.push({ stop: p.stops[i], name: tt.stops[p.stops[i]].name, at: tt.stops[p.stops[i]].at, arrive: p.arrive[trip * size + i] + add, depart: p.depart[trip * size + i] + add });
            out.unshift({ kind: 'ride', line: route.name, by: route.kind, color: route.color, towards: p.signs[trip] || tt.stops[p.stops[size - 1]].name, trip: p.trips[trip], from: calls[0], to: calls[calls.length - 1], calls, depart: calls[0].depart, arrive: calls[calls.length - 1].arrive });
            const b = p.stops[on];
            s = k > 1 ? this.walked[k - 1][b] : b;
        }
        return out;
    }
}

const walkSaid = (set, network) => (network ? 'Walks to and from the stops follow the paths of the network.' : `Walks are straight lines and ${Math.round((DETOUR - 1) * 100)}% more, at ${+(set.speed * 3.6).toFixed(1)} km/h; what lies in the way is not known.`);
const daySaid = (tt, day) => [`Trips run as the timetable says for ${dateOf(day)}, on time; nothing is known of delays.`, ...(tt.zone ? [`Times are local to ${tt.zone}.`] : [])];
const outside = (tt, day) => (dateOf(day) < tt.first || dateOf(day) > tt.last ? [`The timetable is for ${tt.first} to ${tt.last}: ${dateOf(day)} is outside of it.`] : []);

/**
 * Journeys from one place to another.
 * @param {Timetable} tt
 * @param {Object} options
 *   from, to - [lon, lat], or the id of a stop or station
 *   date - '2026-03-01' or a Date; depart - '8:30'
 *   window = 3600 - departures so many seconds after `depart` are looked at too
 *   rides = 5 - at most; change = 60 - seconds to get from one to the next at a stop, where the timetable does not say
 *   reach = 1000 - metres walked to the first stop and from the last; between = 400 - from stop to stop
 *   walkSpeed = 4.5 - km/h; network - a GeoNetwork on foot, for the walks to and from the stops
 * @returns {{ journeys: [{ depart, arrive, seconds, rides, walk, legs }], direct, assumed }}
 *   Those for which none leaves later, arrives sooner and has fewer rides, by departure. Legs are
 *   { kind: 'walk', from, to, metres, depart, arrive } and { kind: 'ride', line, by, towards, calls, depart, arrive }.
 *   `direct` is the way on foot alone, when it is within 5 km.
 */
export function journeys(tt, options) {
    const set = settings(options), day = dayOf(options.date), depart = timeOf(options.depart, 0), window = options.window === undefined ? 3600 : options.window;
    const a = about(tt, options.from, set, options.network, false), b = about(tt, options.to, set, options.network, true);
    const search = new Search(tt, day, set, b.stops), out = [];
    // Every moment at which it is worth leaving in the window, the latest first; and then the
    // window's start itself, for what leaves after it.
    const times = new Set();
    const departures = (from, to) => {
        let soonest = Infinity;
        for (const [s, walk] of a.stops) {
            for (const [number, i] of tt.calls[s]) {
                const p = tt.patterns[number], size = p.stops.length;
                if (i === size - 1 || p.shut[i] & 1) continue;
                for (const shift of search.shifts) {
                    for (let t = search.next(p, shift, i, from + walk); t >= 0 && t < p.services.length; t++) {
                        if (!shift.on[p.services[t]]) continue;
                        const leave = p.depart[t * size + i] + shift.add - walk;
                        soonest = Math.min(soonest, leave);
                        if (leave > to) break;
                        times.add(leave);
                    }
                }
            }
        }
        return soonest;
    };
    let from = depart;
    const next = departures(depart, depart + window), later = !times.size && next < Infinity;
    if (later) departures(from = next, next + window);
    const direct = crow(a.at, b.at) * DETOUR, onFoot = direct <= 5000 ? { metres: direct, seconds: direct / set.speed } : null;
    for (const time of [...[...times].sort((x, y) => y - x), from]) {
        for (const k of search.run(time, a.stops)) {
            const rides = search.rides(k), first = rides[0], last = rides[rides.length - 1], access = a.stops.get(first.from.stop), egress = b.stops.get(last.to.stop);
            const leave = first.depart - access, arrive = last.arrive + egress;
            if (onFoot && onFoot.seconds <= arrive - leave) continue;
            const legs = [], walk = (from, to, at, seconds) => { if (seconds > 0) legs.push({ kind: 'walk', from, to, metres: seconds * set.speed, depart: at, arrive: at + seconds }); };
            walk({ name: '', at: a.at }, first.from, leave, access);
            rides.forEach((r, i) => {
                const before = rides[i - 1];
                if (before && before.to.stop !== r.from.stop) {
                    const metres = crow(before.to.at, r.from.at) * DETOUR;
                    if (metres > 1) walk(before.to, r.from, before.arrive, metres / set.speed);
                }
                legs.push(r);
            });
            walk(last.to, { name: '', at: b.at }, last.arrive, egress);
            out.push({ depart: leave, arrive, seconds: arrive - leave, rides: rides.length, walk: legs.reduce((s, l) => s + (l.kind === 'walk' ? l.metres : 0), 0), legs });
        }
    }
    // Nobody waits past the span for a journey when another is there before it leaves.
    const kept = out.filter((j) => !out.some((o) => o !== j && j.depart > from + window && o.arrive <= j.depart) && !out.some((o) => o !== j && o.depart >= j.depart && o.arrive <= j.arrive && o.rides <= j.rides && (o.depart > j.depart || o.arrive < j.arrive || o.rides < j.rides)));
    kept.sort((x, y) => x.depart - y.depart || x.arrive - y.arrive);
    const assumed = [...outside(tt, day), ...daySaid(tt, day), walkSaid(set, options.network), `A change takes at least ${set.change} s where the timetable does not say, with one walk between rides of up to ${set.between} m.`, `At most ${set.rides} rides, and ${set.reach} m on foot at either end.`, ...tt.assumed];
    if (later) assumed.unshift(`Nothing leaves from ${clock(depart)} to ${clock(depart + window)}; the next leaves at ${clock(next)}.`);
    if (!a.stops.size || !b.stops.size) assumed.unshift(`No stop is within ${set.reach} m of ${a.stops.size ? 'the end' : 'the start'}.`);
    return { journeys: kept, direct: onFoot, assumed };
}

/**
 * How far one comes by timetable and on foot, leaving at one moment.
 * @param {Timetable} tt
 * @param {Object} options - as for `journeys`, with `minutes`: a list
 * @returns {{ stops: [{ stop, name, at, arrive, seconds, rides }], layer, assumed }} the stops that are
 *   reached, soonest first, and areas with `minutes`
 */
export function reachable(tt, options) {
    const set = settings(options), day = dayOf(options.date), depart = timeOf(options.depart, 0), minutes = [].concat(options.minutes || [30]).sort((x, y) => x - y), most = minutes[minutes.length - 1] * 60;
    const a = about(tt, options.from, set, options.network, false), search = new Search(tt, day, set, null);
    search.goal.fill(depart + most + 1);
    search.run(depart, a.stops);
    const stops = [];
    for (let s = 0; s < tt.stops.length; s++) {
        let arrive = Infinity, rides = 0;
        for (let k = 1; k <= set.rides; k++) if (search.ride[k][s] < arrive) arrive = search.ride[k][s], rides = k;
        if (a.stops.has(s) && depart + a.stops.get(s) <= arrive) arrive = depart + a.stops.get(s), rides = 0;
        if (arrive <= depart + most) stops.push({ stop: s, name: tt.stops[s].name, at: tt.stops[s].at, arrive, seconds: arrive - depart, rides });
    }
    stops.sort((x, y) => x.arrive - y.arrive);
    // Round each stop, as far as the time that is left goes on foot.
    const areas = minutes.map((m) => {
        const groups = new Map(), put = (at, seconds) => {
            const metres = Math.floor(Math.min(set.reach * 2, seconds * set.speed) / DETOUR / 25) * 25;
            if (metres < 25) return;
            if (!groups.has(metres)) groups.set(metres, []);
            groups.get(metres).push(at);
        };
        put(a.at, m * 60);
        for (const s of stops) put(s.at, m * 60 - s.seconds);
        const discs = [...groups].map(([metres, places]) => bro.geo.buffer(places, metres, { steps: 8 }));
        return discs.length ? bro.geo.union(discs).setColumn('minutes', [m]) : null;
    }).filter(Boolean);
    return {
        stops, layer: areas.length ? bro.geo.merge(areas) : null,
        assumed: [`It holds for leaving at ${clock(depart)}: some minutes later it may be otherwise.`, ...outside(tt, day), ...daySaid(tt, day), walkSaid(set, null), `At most ${set.rides} rides, and ${span(set.reach * 2 / set.speed)} on foot after the last one.`, ...tt.assumed],
    };
}
