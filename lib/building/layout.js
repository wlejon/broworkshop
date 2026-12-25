// layout.js: the search for a plan. A house is laid out about a hall: a band of it that carries the stair,
// with rooms along both sides, whose first and last may take in the band's ends, so that rooms and hall fill
// the rectangle without a rest. A WC may lie in the band itself, half under the stair. What changes from candidate to candidate is which room lies where, what is
// stacked behind what, how deep the sides are, how long the house is and which way the hall runs.
// Annealing from many starts improves them; `rate` is what is held against each, in points, and says why.
//
// Everything here is by the walls' middle lines, x along the street and y from the garden (0) to the street.

import { clamp, without } from './plane.js';

export const OUTER = 0.37, INNER = 0.12;     // thickness of the walls it reckons with
const ENTRY = 1.6;                           // width of a way in between two rooms
const STAIR = 0.95;                          // width of the stair
export const UNDER = 0.9;                    // of a WC, how much lies under the top of the stair
const snap = (v) => Math.round(v * 100) / 100;
/** Which rooms may be reached through which others. */
const THROUGH = { living: ['kitchen', 'dining', 'study', 'store'], dining: ['kitchen', 'living', 'store', 'utility'], kitchen: ['dining', 'living', 'utility', 'store'], 'main bedroom': ['ensuite'], utility: ['store'] };

export function random(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** What the search has to know, from a brief and its program. */
export function specOf(brief, program, stairLength) {
    const wide = brief.wheelchair;
    return {
        brief, floors: program.floors.map((f) => f.rooms), inner: program.floors[0].inner, most: brief.width ? brief.width - 2 * OUTER : Infinity,
        stair: program.stairs ? { long: stairLength, wide: STAIR } : null,
        wc: program.stairs && !wide && program.floors[0].rooms.find((r) => r.use === 'wc') || null,
        spine: program.stairs ? STAIR + (wide ? 1.35 : 1.08) + INNER : wide ? 1.55 : 1.27, door: wide ? 1.2 : 1.05,
    };
}

// ---- From genes to rectangles ----

function strip(slots, depth, total, merged, spine) {
    const least = [], widths = slots.map((s, i) => {
        if (s.entry) { least.push(ENTRY); return ENTRY; }
        const d = depth + (merged[i] ? spine : 0), min = Math.max(...s.r.map((r) => r.width)) + 0.16;
        least.push(min);
        return Math.max(min, s.r.reduce((n, r) => n + r.target, 0) * 1.09 / Math.max(d, 1));
    });
    // Those that are as narrow as they may be stay so while the others give.
    const held = new Set(slots.map((s, i) => (s.entry ? i : -1)).filter((i) => i >= 0));
    for (let turn = 0; turn < 4; turn++) {
        const fixed = widths.reduce((n, w, i) => n + (held.has(i) ? w : 0), 0), free = widths.reduce((n, w, i) => n + (held.has(i) ? 0 : w), 0);
        if (!free) break;
        const k = (total - fixed) / free, tight = widths.map((w, i) => i).filter((i) => !held.has(i) && widths[i] * k < least[i] - 1e-6);
        if (!tight.length || tight.length === widths.length - held.size || k <= 0) { widths.forEach((w, i) => { if (!held.has(i)) widths[i] = Math.max(0.3, w * k); }); break; }
        for (const i of tight) { widths[i] = least[i]; held.add(i); }
    }
    const at = [0];
    for (const w of widths) at.push(snap(at[at.length - 1] + w));
    if (at.length > 1) at[at.length - 1] = total;
    return at;
}

/** The rectangles that genes come to. */
export function decode(g, spec) {
    const iw = Math.min(spec.most, Math.sqrt(spec.inner * g.ratio)), W = snap(iw + OUTER), D = snap(spec.inner / iw + OUTER), U = g.across ? D : W, V = g.across ? W : D, ws = snap(spec.spine);
    // A WC under the stair is on neither side of the hall.
    const tucked = g.under && spec.wc, rest = (slots) => slots.map((s) => (s.entry ? s : { r: s.r.filter((r) => r !== spec.wc) })).filter((s) => s.entry || s.r.length);
    const floors = tucked ? g.floors.map((f, i) => (i ? f : { ...f, s: rest(f.s), n: rest(f.n) })) : g.floors, ends = [];
    const none = (side) => floors.every((f) => !f[side].length), free = V - ws;
    const ys = snap(none('s') ? 0 : none('n') ? free : clamp(g.split * free, Math.min(1.8, free / 2), Math.max(free - 1.8, free / 2)));
    const plan = { W, D, across: g.across, rooms: [], halls: [], blocked: null, short: 0, genes: g }, turn = ([u0, v0, u1, v1]) => (g.across ? [v0, u0, v1, u1] : [u0, v0, u1, v1]);
    let lo = 0, hi = U;
    floors.forEach((f, floor) => {
        const merges = (side) => f[side].map((s, i) => !s.entry && s.r.length === 1 && ((i === 0 && f.west === side) || (i === f[side].length - 1 && f.east === side)));
        const ms = merges('s'), mn = merges('n'), as = strip(f.s, ys, U, ms, ws), an = strip(f.n, V - ys - ws, U, mn, ws);
        const first = (side, m, at) => (f.west === side && m[0] ? at[1] : 0), last = (side, m, at) => (f.east === side && m.length && m[m.length - 1] ? at[at.length - 2] : U);
        const x0 = Math.max(first('s', ms, as), first('n', mn, an)), x1 = Math.min(last('s', ms, as), last('n', mn, an));
        ends.push([x0, x1]);
        plan.short = Math.max(plan.short, 1.3 - (x1 - x0));
        lo = Math.max(lo, x0 + (x0 ? 1.02 : 1.15));
        hi = Math.min(hi, x1 - (x1 < U ? 1.02 : 1.15));
        const halls = [[x0, ys, x1, ys + ws]];
        const lay = (slots, at, merged, near, far) => {
            // `near` is the hall's side of the strip and `far` the outer wall.
            const up = far > near, box = (u0, u1, a, b) => [u0, Math.min(a, b), u1, Math.max(a, b)];
            slots.forEach((s, i) => {
                const u0 = at[i], u1 = at[i + 1];
                if (s.entry) { halls.push(box(u0, u1, near, far)); return; }
                if (s.r.length === 1) { plan.rooms.push({ room: s.r[0], floor, rect: turn(box(u0, u1, merged[i] ? near + (up ? -ws : ws) : near, far)) }); return; }
                const deep = Math.abs(far - near), cut = snap(near + (up ? 1 : -1) * clamp(deep * s.r[0].target / (s.r[0].target + s.r[1].target), Math.min(1.1, deep / 2), Math.max(deep - 1.1, deep / 2)));
                plan.rooms.push({ room: s.r[0], floor, rect: turn(box(u0, u1, near, cut)) }, { room: s.r[1], floor, rect: turn(box(u0, u1, cut, far)) });
            });
            // A side with nothing on it is hall.
            if (!slots.length && Math.abs(far - near) > 0.01) halls.push(box(0, U, near, far));
        };
        lay(f.s, as, ms, ys, 0);
        lay(f.n, an, mn, ys + ws, V);
        plan.halls.push(halls.map(turn));
    });
    plan.band = [plan.halls[0][0]];
    if (spec.stair) {
        const { long, wide } = spec.stair, room = hi - lo - long, u = snap(lo + Math.max(0, room) * g.stair), v = g.side === 's' ? ys + INNER / 2 : ys + ws - INNER / 2 - wide;
        plan.short = Math.max(plan.short, -room);
        plan.stair = turn([u, v, u + long, v + wide]);
        const line = g.side === 's' ? ys : ys + ws;
        plan.blocked = { along: g.across ? 'y' : 'x', at: line, from: u - 0.1, to: u + long + 0.1 };
        if (tucked && plan.short <= 0) {
            // It lies in line with the stair, partly under its top and partly beyond: as far as the hall goes, unless what is left of that is wide enough for a door.
            const [e0, e1] = ends[0], on = g.up > 0, past = on ? e1 - (u + long) : u - e0, more = past < 0.85 + 1.2 ? past : 0.85, top = ys + ws;
            const a = snap(on ? u + long - UNDER : u - more), b = snap(on ? u + long + more : u + UNDER), deep = snap(wide + INNER), [v0, v1, p0, p1] = g.side === 's' ? [ys, snap(ys + deep), snap(ys + deep), top] : [snap(top - deep), top, ys, snap(top - deep)];
            plan.rooms.push({ room: spec.wc, floor: 0, rect: turn([a, v0, b, v1]), under: true });
            plan.band = [[a, p0, b, p1], [e0, ys, a, top], [b, ys, e1, top]].filter((r) => r[2] - r[0] > 0.02).map(turn);
            plan.halls[0].splice(0, 1, ...plan.band);
            plan.under = { along: g.across ? 'x' : 'y', at: on ? a : b, up: on };
            plan.blocked.from = Math.min(plan.blocked.from, a);
            plan.blocked.to = Math.max(plan.blocked.to, b);
        } else if (tucked) plan.short = Math.max(plan.short, 0.1);
    }
    return plan;
}

// ---- Who is beside whom ----

/** The line two rectangles share: { along: 'x' | 'y', at, from, to }, or null where it is no longer than `least`. */
export function shared(a, b, least = 0.05) {
    for (const [along, k] of [['x', 1], ['y', 0]]) {
        const j = 1 - k, at = Math.abs(a[k + 2] - b[k]) < 1e-6 ? b[k] : Math.abs(a[k] - b[k + 2]) < 1e-6 ? a[k] : null;
        if (at === null) continue;
        const from = Math.max(a[j], b[j]), to = Math.min(a[j + 2], b[j + 2]);
        if (to - from > least) return { along, at, from, to };
    }
    return null;
}
/** The longest free stretch between a room and its floor's hall, a stair not in the way. */
function toHall(rect, halls, blocked) {
    let best = null;
    for (const h of halls) {
        const s = shared(rect, h);
        if (!s) continue;
        const cut = blocked && blocked.along === s.along && Math.abs(blocked.at - s.at) < 1e-6 ? [[blocked.from, blocked.to]] : [];
        for (const [from, to] of without(s.from, s.to, cut)) if (!best || to - from > best.to - best.from) best = { ...s, from, to };
    }
    return best;
}
/** How much outer wall a rectangle has to each side. */
const facades = ([x0, y0, x1, y1], { W, D }) => ({ s: y0 < 1e-6 ? x1 - x0 : 0, n: y1 > D - 1e-6 ? x1 - x0 : 0, w: x0 < 1e-6 ? y1 - y0 : 0, e: x1 > W - 1e-6 ? y1 - y0 : 0 });
export const clearOf = ([x0, y0, x1, y1], { W, D }) => {
    const t = (outer) => (outer ? OUTER : INNER) / 2;
    return [x1 - x0 - t(x0 < 1e-6) - t(x1 > W - 1e-6), y1 - y0 - t(y0 < 1e-6) - t(y1 > D - 1e-6)];
};

/** Where the front door goes: { side, rect, from, to }, toward the street if it can. */
export function wayIn(plan) {
    let best = null;
    for (const rect of plan.halls[0]) {
        const f = facades(rect, plan);
        for (const [side, cost] of [['n', 0], ['e', 4], ['w', 4], ['s', 9]]) {
            if (f[side] < 1.2 || (best && best.cost <= cost)) continue;
            const flat = side === 'n' || side === 's';
            best = { side, cost, rect, from: flat ? rect[0] : rect[1], to: flat ? rect[2] : rect[3] };
        }
    }
    return best;
}

/** How each room is reached: sets `via` (null for the hall) and `door`, the stretch a door may be on. */
export function reach(plan, spec) {
    plan.halls.forEach((halls, floor) => {
        const mine = plan.rooms.filter((r) => r.floor === floor), queue = [];
        for (const r of mine) {
            r.via = undefined; r.door = null;
            const s = toHall(r.rect, halls, plan.blocked);
            // A bath behind the parents' room belongs to it.
            if (s && s.to - s.from >= spec.door && !(r.room.use === 'ensuite' && mine.some((o) => o.room.use === 'main bedroom' && (shared(o.rect, r.rect) || { to: 0, from: 0 }).to - (shared(o.rect, r.rect) || { from: 0 }).from >= spec.door))) { r.via = null; r.door = s; queue.push(r); }
        }
        while (queue.length) {
            const r = queue.shift(), on = THROUGH[r.room.use];
            if (!on) continue;
            for (const o of mine) {
                if (o.via !== undefined || !on.includes(o.room.use)) continue;
                const s = shared(r.rect, o.rect);
                if (s && s.to - s.from >= spec.door) { o.via = r; o.door = s; queue.push(o); }
            }
        }
    });
}

// ---- What is held against it ----

const middle = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];
const apart = (a, b) => { const p = middle(a), q = middle(b); return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); };
const m2 = (v) => `${v.toFixed(1)} m2`;
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const the = (r) => (/ \d+$/.test(r.id) ? r.id : `the ${/^WC/.test(r.id) ? r.id : r.id[0].toLowerCase() + r.id.slice(1)}`);
const The = (r) => the(r).replace(/^t/, 'T');

/** Points against a plan, the fewer the better; into `say` ({ good: [], bad: [] }) go the reasons. */
export function rate(plan, spec, say = null) {
    const { brief } = spec, good = say && say.good, bad = say && say.bad;
    let cost = 0;
    const against = (points, words) => { cost += points; if (say && words && points > 1.4) bad.push([points, words()]); };
    if (plan.short > 0) against(40 + 60 * plan.short, () => 'The hall is too short for its stair and landings.');
    reach(plan, spec);

    // Sizes, shapes, light.
    const garden = [], tight = [], turnedTo = { s: brief.gardenBearing };
    turnedTo.n = turnedTo.s + 180; turnedTo.w = turnedTo.s + 90; turnedTo.e = turnedTo.s - 90;
    let off = 0;
    for (const r of plan.rooms) {
        const { room } = r, [w, l] = clearOf(r.rect, plan), area = r.area = w * l, narrow = Math.min(w, l), long = Math.max(w, l), f = r.facades = facades(r.rect, plan), weight = room.small ? 0.7 : 1;
        r.clear = [w, l];
        const dev = area / room.target - 1;
        off = Math.max(off, Math.abs(dev));
        cost += 9 * weight * dev * dev;
        if (area < room.least * 0.97) { against(4 + 25 * (1 - area / room.least), () => `${The(room)} has ${m2(area)}, less than the ${room.least} it should have.`); tight.push(room.id); }
        else if (say && dev < -0.18) bad.push([1, `${The(room)} is ${Math.round(-dev * 100)}% smaller than planned, ${m2(area)}.`]);
        if (narrow < room.width - 0.01) against(3 + 14 * (room.width - narrow), () => `${The(room)} is only ${narrow.toFixed(2)} m wide.`);
        const most = room.small ? 2.6 : room.use === 'living' ? 1.9 : 1.75;
        if (long / narrow > most) against(5 * (long / narrow - most), () => `${The(room)} is long and narrow, ${narrow.toFixed(1)} by ${long.toFixed(1)} m.`);
        if (r.via === undefined) against(45, () => `${The(room)} is not reached from the hall.`);
        const best = Math.max(f.s, f.n, f.w, f.e);
        if (room.light && best < 1.6) against(best < 0.5 ? 28 : 9, () => `${The(room)} has no wall for a window.`);
        else if (room.use === 'bath' && best < 0.9) cost += 1.2;
        const to = brief.to[room.use], asked = brief.asked[room.use];
        if (to) {
            const has = f[to === 'garden' ? 's' : 'n'] >= 1.6;
            if (!has) against(asked ? 16 : 4, () => `${The(room)} does not face the ${to}.`); else if (to === 'garden') garden.push(room);
        }
        if (room.use === 'garage' && f.n < 2.6) against(f.e > 2.6 || f.w > 2.6 ? 3 : 20, () => 'The garage does not open to the street.');
        if (room.quiet && room.use !== 'study' && !f.s && !f.e && !f.w) cost += 0.8;
        // Living rooms want the sun of the afternoon, bedrooms that of the morning.
        if (room.use === 'living' || room.quiet) {
            const want = room.quiet ? 110 : 200;
            let sun = -1;
            for (const k of ['s', 'n', 'w', 'e']) if (f[k] > 1.5) sun = Math.max(sun, Math.cos((turnedTo[k] - want) * Math.PI / 180));
            cost += (1 - sun) * (room.quiet ? 0.35 : 1);
        }
    }
    if (say && garden.length) good.push(`${The(garden[0])}${garden.length > 1 ? ` and ${garden.slice(1).map(the).join(' and ')}` : ''} open${garden.length > 1 ? '' : 's'} to the garden, to the ${brief.garden}.`);
    if (say && off < 0.12) good.push('Every room is within 12% of the size planned for it.');

    // The hall.
    plan.halls.forEach((halls, floor) => {
        const area = halls.reduce((n, r) => { const [w, l] = clearOf(r, plan); return n + w * l; }, 0), share = area / spec.inner, fair = spec.stair ? 0.17 : 0.11;
        cost += 24 * share + (share > fair ? 90 * (share - fair) : 0);
        if (say && share > fair + 0.05) bad.push([3, `${Math.round(share * 100)}% of ${plan.halls.length > 1 ? `floor ${floor}` : 'the house'} is hall${spec.stair ? ' and stair' : ''}.`]);
        const band = floor ? [halls[0]] : plan.band;
        for (const e of halls) { if (band.includes(e)) continue; const cut = toHall(e, band, plan.blocked); if (!cut || cut.to - cut.from < 1) against(25, () => 'The way in is cut off by the stair.'); }
        if (say && floor === 0) good.push(`${list(plan.rooms.filter((r) => !r.floor && r.via === null).map((r) => The(r.room)))} open off the hall, which takes ${Math.round(share * 100)}% of the floor${spec.stair ? ' with the stair' : ''}.`.replace(/, The /g, ', the ').replace(/ and The /g, ' and the '));
    });
    plan.entry = wayIn(plan);
    if (!plan.entry) against(60, () => 'The hall has no outer wall for a front door.');
    else if (plan.entry.cost) against(plan.entry.cost, () => (plan.entry.side === 's' ? 'The front door is on the garden side.' : 'The front door is in the side of the house.'));
    else if (say) good.push('One comes in from the street.');
    if (plan.under) {
        if (say) good.push('The WC lies half under the stair, where it takes little from the hall.');
        // The stair is to begin toward the front door.
        if (plan.entry) { const k = plan.across ? 1 : 0, { side, from, to } = plan.entry, at = (side === 's' || side === 'n') === !k ? (from + to) / 2 : side === 's' || side === 'w' ? 0 : k ? plan.D : plan.W, [low, high] = [plan.stair[k], plan.stair[k + 2]].map((v) => Math.abs(v - at)); cost += Math.max(0, plan.under.up ? low - high : high - low) * 0.8; }
    }

    // Neighbours.
    const is = (r, name) => r.room.id.toLowerCase() === name.toLowerCase() || r.room.name.toLowerCase() === name.toLowerCase() || r.room.use === name;
    const beside = (a, b) => { const s = a.floor === b.floor && shared(a.rect, b.rect); return s ? s.to - s.from : 0; };
    const pairs = (a, b) => plan.rooms.filter((r) => is(r, a)).flatMap((p) => plan.rooms.filter((r) => r !== p && is(r, b)).map((q) => [p, q]));
    for (const [a, b] of brief.touch) {
        const all = pairs(a, b);
        if (!all.length) continue;
        if (all.some(([p, q]) => beside(p, q) >= 0.9)) { if (say) good.push(`${The(all[0][0].room)} and ${the(all[0][1].room)} touch, as asked.`); } else against(12, () => `${The(all[0][0].room)} does not touch ${the(all[0][1].room)}.`);
    }
    for (const [a, b] of brief.apart) for (const [p, q] of pairs(a, b)) if (beside(p, q) > 0.1) against(12, () => `${The(p.room)} lies against ${the(q.room)}.`); else if (say) good.push(`${The(p.room)} is kept away from ${the(q.room)}.`);
    const dines = plan.rooms.some((r) => r.room.use === 'dining') ? 'dining' : 'living', meals = pairs('kitchen', dines);
    if (meals.length && !meals.some(([p, q]) => beside(p, q) >= 1.2)) against(7, () => `The kitchen is not beside the ${dines} room.`); else if (say && meals.length) good.push(`The kitchen is beside the ${dines} room.`);
    let noise = 0;
    for (const [i, p] of plan.rooms.entries()) for (const q of plan.rooms.slice(i + 1)) if ((p.room.quiet && ['living', 'kitchen'].includes(q.room.use)) || (q.room.quiet && ['living', 'kitchen'].includes(p.room.use))) if (beside(p, q) > 0.5) noise++;
    cost += noise * 1.3;

    // Pipes: near each other on a floor, and over each other.
    const wet = plan.rooms.filter((r) => r.room.wet);
    let run = 0, drops = 0;
    for (const [i, p] of wet.entries()) {
        const same = wet.filter((q, j) => j < i && q.floor === p.floor), under = wet.filter((q) => q.floor === p.floor - 1);
        if (same.length) run += Math.min(...same.map((q) => apart(p.rect, q.rect)));
        if (under.length) { const d = Math.min(...under.map((q) => apart(p.rect, q.rect))); run += d; if (d < 2.2) drops++; }
    }
    cost += run * 0.55;
    if (say && wet.length > 1) (run / (wet.length - 1) < 3.4 ? good : bad).push(...(run / (wet.length - 1) < 3.4 ? [`The rooms with pipes lie together${drops ? ', those upstairs over those below' : ''}.`] : [[1.5, `The rooms with pipes are ${(run / (wet.length - 1)).toFixed(1)} m apart on average.`]]));
    const lean = Math.abs(Math.log(plan.W / plan.D));
    cost += Math.max(0, lean - 0.4) * 9;
    return cost;
}

// ---- The search ----

function begin(spec, rnd) {
    const floors = spec.floors.map((rooms) => {
        const f = { s: [], n: [], west: ['', 's', 'n'][Math.floor(rnd() * 3)], east: ['', 's', 'n'][Math.floor(rnd() * 3)] };
        for (const r of rooms.slice().sort(() => rnd() - 0.5)) f[spec.brief.to[r.use] === 'garden' ? (rnd() < 0.8 ? 's' : 'n') : rnd() < 0.4 ? 's' : 'n'].push({ r: [r] });
        if (rooms.length > 1) for (const [a, b] of [['s', 'n'], ['n', 's']]) if (!f[a].length) f[a].push(f[b].pop());
        return f;
    });
    if (rnd() < 0.5) floors[0].n.splice(Math.floor(rnd() * (floors[0].n.length + 1)), 0, { entry: true });
    return { ratio: Math.exp((rnd() - 0.5) * 0.8), split: 0.3 + rnd() * 0.4, across: rnd() < 0.5, stair: rnd(), side: rnd() < 0.5 ? 's' : 'n', under: rnd() < 0.6, up: rnd() < 0.5 ? 1 : -1, floors };
}

function mutate(g, rnd) {
    const h = { ...g, floors: g.floors.map((f) => ({ ...f, s: f.s.slice(), n: f.n.slice() })) }, any = (l) => l[Math.floor(rnd() * l.length)];
    const k = rnd(), f = any(h.floors), all = ['s', 'n'].flatMap((side) => f[side].map((_, i) => [side, i]));
    if (!all.length) return h;
    if (k < 0.26) {
        const [a, i] = any(all), [b, j] = any(all), s = f[a][i];
        f[a][i] = f[b][j];
        f[b][j] = s;
    } else if (k < 0.46) {
        const [a, i] = any(all), [s] = f[a].splice(i, 1), to = rnd() < 0.5 ? 's' : 'n';
        f[to].splice(Math.floor(rnd() * (f[to].length + 1)), 0, s);
    } else if (k < 0.58) {
        const [a, i] = any(all), s = f[a][i];
        if (s.entry) return h;
        if (s.r.length === 2) { if (rnd() < 0.5) f[a][i] = { r: [s.r[1], s.r[0]] }; else f[a].splice(i, 1, { r: [s.r[0]] }, { r: [s.r[1]] }); } else if (s.r[0].small) {
            const mates = all.filter(([b, j]) => f[b][j] !== s && f[b][j].r && f[b][j].r.length === 1 && f[b][j].r[0].small);
            if (!mates.length) return h;
            const [b, j] = any(mates), o = f[b][j];
            f[b][j] = { r: rnd() < 0.5 ? [o.r[0], s.r[0]] : [s.r[0], o.r[0]] };
            f[a].splice(f[a].indexOf(s), 1);
        }
    } else if (k < 0.68) f[rnd() < 0.5 ? 'west' : 'east'] = any(['', 's', 'n']);
    else if (k < 0.79) h.split = clamp(h.split + (rnd() - 0.5) * 0.3, 0.05, 0.95);
    else if (k < 0.87) h.ratio = clamp(h.ratio * Math.exp((rnd() - 0.5) * 0.4), 0.35, 2.9);
    else if (k < 0.89) h.under = !h.under;
    else if (k < 0.9) h.up = -h.up;
    else if (k < 0.94) { if (rnd() < 0.7) h.stair = clamp(h.stair + (rnd() - 0.5) * 0.6, 0, 1); else h.side = h.side === 's' ? 'n' : 's'; } else if (k < 0.96) h.across = !h.across;
    else {
        const g0 = h.floors[0], side = ['s', 'n'].find((q) => g0[q].some((s) => s.entry));
        if (side) g0[side] = g0[side].filter((s) => !s.entry);
        else { const to = rnd() < 0.7 ? 'n' : 's'; g0[to].splice(Math.floor(rnd() * (g0[to].length + 1)), 0, { entry: true }); }
    }
    return h;
}

// Which quarter of the house each room is in: two plans are another when enough rooms have moved, mirrored or not.
function placesOf(plan, flip) {
    return new Map(plan.rooms.map((r) => { const [x, y] = middle(r.rect); return [r.room.id, `${(x < plan.W / 2) !== flip ? 'w' : 'e'}${y < plan.D / 2 ? 's' : 'n'}`]; }));
}
export function unlike(a, b) {
    const p = placesOf(a, false);
    return Math.min(...[false, true].map((flip) => { const q = placesOf(b, flip); return [...p].filter(([id, at]) => q.get(id) !== at).length; })) / Math.max(1, a.rooms.length) + (a.across !== b.across ? 0.15 : 0);
}

// What a start found, with its rooms by name, so that it can go from one Worker to another; and back.
const withRooms = (genes, of) => ({ ...genes, floors: genes.floors.map((f) => ({ ...f, ...Object.fromEntries(['s', 'n'].map((side) => [side, f[side].map((s) => (s.r ? { r: s.r.map(of) } : s))])) })) });

/** How many starts the search has; with an `effort` of 1 it looks at some forty thousand plans in all. */
export const startsOf = (effort) => Math.max(6, Math.round(18 * Math.sqrt(effort)));

/** The search from one start: { start, genes, cost, looked }, plain data. Each start has random numbers of its own, so the same seed gives the same plans in whatever order they are climbed. */
export function climb(spec, { seed = 1, effort = 1, start = 0 } = {}) {
    const steps = Math.max(300, Math.round(2300 * Math.sqrt(effort))), rnd = random(seed * 7919 + start * 104729);
    let g = begin(spec, rnd), cost = rate(decode(g, spec), spec), best = g, least = cost;
    for (let i = 0; i < steps; i++) {
        const heat = 14 * (0.012 ** (i / steps)), h = mutate(g, rnd), c = rate(decode(h, spec), spec);
        if (c < cost || rnd() < Math.exp((cost - c) / heat)) { g = h; cost = c; if (c < least) { least = c; best = h; } }
    }
    return { start, genes: withRooms(best, (r) => r.id), cost: least, looked: steps };
}

/** The plan that a climb found. */
export function planOf(spec, { genes }) {
    const rooms = new Map(spec.floors.flat().map((r) => [r.id, r]));
    return decode(withRooms(genes, (id) => rooms.get(id)), spec);
}

/** The best of what the climbs found, best first, no two alike. */
export function choose(spec, found, keep = 8) {
    const out = [], plans = [];
    for (const f of found.slice().sort((a, b) => a.cost - b.cost || a.start - b.start)) {
        const plan = planOf(spec, f);
        if (plans.some((p) => unlike(p, plan) <= 0.24)) continue;
        out.push(f);
        plans.push(plan);
        if (out.length === keep) break;
    }
    return out;
}
