// lib/plan/routes/pack.js: boxes into boxes. Sheets are packed as boxes one unit high. Items are
// placed one after another at the corners that those before them leave; the order is what is searched.
// What comes out is only what can be loaded: everything stands on something, and what is delivered
// first is not behind or under what is delivered later.
//
// x is across, y from the back to the door, z up. Sizes are [across, along, up], or [across, along].

import { Budget, Findings, count, dice, idOf, listed, many, nameOf, percent, qualityOf, round, sum, upTo } from '../common.js';
import { GRID, INK, LINE, MUTED, Picture, toneOf } from '../draw.js';

const E = 1e-7, PROBLEM = ['kind', 'name', 'bins', 'items', 'support', 'note'];
const TURNS = { none: [[0, 1, 2]], flat: [[0, 1, 2], [1, 0, 2]], any: [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]] };

/** What is wrong with a problem of packing, in sentences. */
export function checkPacking(problem) {
    const f = new Findings();
    f.only('The problem', problem, PROBLEM);
    if (problem.support !== undefined && !(f.number(problem.support, 'The support', { min: 0 }) <= 1)) f.bad('The support is a share from 0 to 1.');
    const bins = f.ids(problem.bins, 'bin'), items = f.ids(problem.items, 'item'), lengths = new Set();
    const size = (s, q) => { if (!Array.isArray(s) || (s.length !== 2 && s.length !== 3) || !s.every((v) => v > 0 && Number.isFinite(v))) f.bad(`The size of ${q} is not [across, along] or [across, along, up].`); else lengths.add(s.length); };
    if (!bins.size) f.bad('There is nothing to pack into.');
    for (const [id, b] of bins) { f.only(`The bin '${id}'`, b, ['id', 'name', 'size', 'count', 'weight', 'cost', 'note']); size(b.size, `'${id}'`); f.number(b.count, `The number of '${id}'`, { min: 0, whole: true, instead: Infinity }); f.number(b.weight, `The weight '${id}' bears`, { min: 0, instead: Infinity }); f.number(b.cost, `The cost of '${id}'`, { min: 0, instead: 1 }); }
    for (const [id, i] of items) {
        f.only(`'${id}'`, i, ['id', 'name', 'size', 'count', 'weight', 'turn', 'fragile', 'stop', 'note']); size(i.size, `'${id}'`);
        f.number(i.count, `The number of '${id}'`, { min: 0, whole: true, instead: 1 }); f.number(i.weight, `The weight of '${id}'`, { min: 0, instead: 0 }); f.number(i.stop, `The stop of '${id}'`, { instead: 0 });
        if (i.turn !== undefined && !TURNS[i.turn]) f.bad(`'${id}' turns '${i.turn}'; it is none, flat or any.`);
    }
    if (lengths.size > 1) f.bad('Some sizes have two numbers and some three.');
    return f.result;
}

/** The problem as single boxes, each with the ways it may lie. */
class Load {
    constructor(problem) {
        this.flat = problem.bins[0].size.length === 2; this.support = this.flat ? 0 : problem.support ?? 0.75;
        const three = (s) => (s.length === 2 ? [...s, 1] : s.slice());
        this.kinds = problem.bins.map((b, k) => { const size = three(b.size); return { k, id: idOf(b), name: nameOf(b), size, volume: size[0] * size[1] * size[2], count: b.count ?? Infinity, weight: b.weight ?? Infinity, cost: b.cost ?? null }; });
        // Bins without a cost cost their size, the largest 1.
        const most = Math.max(...this.kinds.map((b) => b.volume));
        for (const b of this.kinds) b.cost ??= b.volume / most;
        this.items = [];
        problem.items.forEach((it, k) => {
            const size = three(it.size), seen = new Set(), turn = this.flat && it.turn === 'any' ? 'flat' : it.turn || 'flat';
            const ways = TURNS[turn].map((t) => t.map((a) => size[a])).filter((w) => { const key = w.join(); if (seen.has(key)) return false; seen.add(key); return true; });
            for (let n = 0; n < (it.count ?? 1); n++) this.items.push({ i: this.items.length, k, id: (it.count ?? 1) > 1 ? `${idOf(it)} #${n + 1}` : idOf(it), name: nameOf(it), ways, volume: size[0] * size[1] * size[2], weight: it.weight || 0, fragile: !!it.fragile, stop: it.stop || 0 });
        });
    }
}

const fits = (way, size) => way.every((v, a) => v <= size[a] + E);
const over = (a, b, i) => a.at[i] < b.at[i] + b.size[i] - E && b.at[i] < a.at[i] + a.size[i] - E;
/** Whether `a` has to be in before `b`: it is further back in the way of the same door, or under it. */
const before = (a, b) => (a.at[1] + a.size[1] <= b.at[1] + E && over(a, b, 0) && over(a, b, 2)) || (a.at[2] + a.size[2] <= b.at[2] + E && over(a, b, 0) && over(a, b, 1));

/** One bin and what is in it. */
class Bin {
    constructor(kind) { this.kind = kind; this.boxes = []; this.weight = 0; this.volume = 0; this.corners = [[0, 0, 0]]; }
    /** The best place for an item by `rule`, or null. */
    place(item, L, rule) {
        const { size } = this.kind;
        if (this.weight + item.weight > this.kind.weight + E) return null;
        let best = null;
        for (const way of item.ways) {
            if (!fits(way, size)) continue;
            for (const c of this.corners) {
                const b = { at: c, size: way, item };
                if (c[0] + way[0] > size[0] + E || c[1] + way[1] > size[1] + E || c[2] + way[2] > size[2] + E) continue;
                const v = this.worth(b, rule);
                if ((best && v >= best.v) || !this.free(b, L)) continue;
                best = { ...b, v };
            }
        }
        return best;
    }
    free(b, L) {
        let held = b.at[2] < E ? Infinity : 0;
        for (const o of this.boxes) {
            const x = over(b, o, 0), y = over(b, o, 1), z = over(b, o, 2);
            if (x && y && z) return false;
            if (x && y) {
                const under = Math.abs(o.at[2] + o.size[2] - b.at[2]) < E, above = Math.abs(b.at[2] + b.size[2] - o.at[2]) < E;
                if ((under && o.item.fragile) || (above && b.item.fragile)) return false;
                if (under) held += (Math.min(b.at[0] + b.size[0], o.at[0] + o.size[0]) - Math.max(b.at[0], o.at[0])) * (Math.min(b.at[1] + b.size[1], o.at[1] + o.size[1]) - Math.max(b.at[1], o.at[1]));
            }
            // What goes out sooner may not be behind or under what goes out later.
            if (!L.flat && ((o.item.stop > b.item.stop && before(b, o)) || (b.item.stop > o.item.stop && before(o, b)))) return false;
        }
        return held >= L.support * b.size[0] * b.size[1] - E;
    }
    worth(b, rule) {
        const [x, y, z] = b.at, [w, d, h] = b.size, [W, D, H] = this.kind.size;
        if (rule === 0) return (z / H) * 1e4 + (y / D) * 1e2 + x / W;           // low, then far back
        if (rule === 1) return ((y + d) / D) * 1e4 + ((z + h) / H) * 1e2 + x / W; // in walls from the back
        if (rule === 2) return ((x + w) / W) * 1e4 + ((y + d) / D) * 1e2 + z / H; // in rows from the side
        // Where it touches most.
        let touch = (x < E ? d * h : 0) + (y < E ? w * h : 0) + (z < E ? w * d : 0) + (x + w > W - E ? d * h : 0) + (y + d > D - E ? w * h : 0);
        for (const o of this.boxes) for (let a = 0; a < 3; a++) if (Math.abs(o.at[a] + o.size[a] - b.at[a]) < E || Math.abs(b.at[a] + b.size[a] - o.at[a]) < E) { const [i, j] = [(a + 1) % 3, (a + 2) % 3], part = (i2) => Math.max(0, Math.min(b.at[i2] + b.size[i2], o.at[i2] + o.size[i2]) - Math.max(b.at[i2], o.at[i2])); touch += part(i) * part(j); }
        return -touch / (2 * (w * d + d * h + w * h)) + ((x / W + y / D + z / H) * 1e-3);
    }
    add(b) {
        const { size } = this.kind;
        this.boxes.push(b); this.weight += b.item.weight; this.volume += b.item.volume;
        // New corners at its three far sides, each also slid towards the walls until it meets something.
        const add = (c) => { if (c.every((v, a) => v < size[a] - E) && !this.corners.some((o) => o.every((v, a) => Math.abs(v - c[a]) < E))) this.corners.push(c); };
        for (let a = 0; a < 3; a++) {
            const c = b.at.slice(); c[a] += b.size[a]; add(c);
            for (let s = 0; s < 3; s++) {
                if (s === a) continue;
                const t = 3 - a - s, q = c.slice();
                let stop = 0;
                for (const o of this.boxes) if (o !== b && o.at[s] + o.size[s] <= c[s] + E && o.at[a] <= c[a] + E && c[a] < o.at[a] + o.size[a] - E && o.at[t] <= c[t] + E && c[t] < o.at[t] + o.size[t] - E) stop = Math.max(stop, o.at[s] + o.size[s]);
                q[s] = stop; add(q);
            }
        }
        this.corners = this.corners.filter((c) => ![0, 1, 2].every((a) => b.at[a] <= c[a] + E && c[a] < b.at[a] + b.size[a] - E));
    }
}

/** Packs items in the order given into the bins there are and new ones. `rules` has a rule for each item. */
function fill(L, order, rules, prefer, bins = []) {
    const left = [], used = L.kinds.map((k) => bins.filter((b) => b.kind === k).length);
    for (const i of order) {
        const item = L.items[i];
        let done = false;
        for (const b of bins) { const p = b.place(item, L, rules[i]); if (p) { b.add(p); done = true; break; } }
        if (done) continue;
        const kind = prefer.find((k) => used[k] < L.kinds[k].count && item.weight <= L.kinds[k].weight + E && item.ways.some((w) => fits(w, L.kinds[k].size)));
        if (kind === undefined) { left.push(i); continue; }
        const b = new Bin(L.kinds[kind]); used[kind]++; bins.push(b); b.add(b.place(item, L, rules[i]));
    }
    // At equal cost the better one has its emptiest bin emptier: that one may go next.
    const cost = sum(bins, (b) => b.kind.cost), even = bins.length ? sum(bins, (b) => (b.volume / b.kind.volume) ** 2) / bins.length : 0;
    const costs = L.kinds.map((k) => k.cost), unit = Math.max(...costs) || 1;
    return { bins, left, cost, value: cost / unit + sum(left, (i) => 10 + L.items[i].volume / L.kinds[0].volume) - (even * 0.01 * (Math.min(...costs) || unit)) / unit };
}

/**
 * Packs items.
 * @param {Object} problem - see README.md
 * @param {{time?: number, steps?: number, seed?: number, onProgress?: Function, keep?: Object}} [options] - with `keep`, a packing
 *   that was given out, what is packed stays where it is, and what is new goes where there is room
 */
export function solvePacking(problem, options = {}) {
    const f = new Findings(), checked = checkPacking(problem);
    f.problems.push(...checked.problems); f.settle();
    const L = new Load(problem), budget = new Budget(options), roll = dice(options.seed ?? 1), n = L.items.length, bound = boundOf(L);
    const byCost = upTo(L.kinds.length).sort((a, b) => L.kinds[a].cost / L.kinds[a].volume - L.kinds[b].cost / L.kinds[b].volume || L.kinds[b].volume - L.kinds[a].volume);
    // What is delivered last goes in first; that much of the order is given.
    const sorted = (key) => upTo(n).sort((a, b) => L.items[b].stop - L.items[a].stop || key(L.items[b]) - key(L.items[a]) || a - b), side = (a) => (it) => Math.max(...it.ways.map((w) => w[a]));
    const keep = options.keep ? putAgain(L, options.keep) : null;
    let best = null;
    const starts = [sorted((it) => it.volume), sorted((it) => Math.max(...it.ways[0])), sorted((it) => it.ways[0][0] * it.ways[0][1]), sorted(side(2)), sorted(side(0))];
    for (const order of starts) for (let rule = 0; rule < 4; rule++) { const rules = new Uint8Array(n).fill(rule), r = fill(L, order, rules, byCost); if (!best || r.value < best.value - 1e-12) best = { ...r, order, rules, prefer: byCost }; }
    let now = best;
    budget.tell({ value: best.cost, bound, stage: 'first packing' }, true);
    for (let k = 0; n > 1 && (best.left.length || best.cost > bound + 1e-9) && !budget.spend(1); k++) {
        const order = now.order.slice(), rules = now.rules.slice(), u = roll();
        let { prefer } = now;
        if (u < 0.45) { const i = Math.floor(roll() * n), j = Math.floor(roll() * n); if (L.items[order[i]].stop === L.items[order[j]].stop) [order[i], order[j]] = [order[j], order[i]]; } else if (u < 0.75) {
            // One goes to the front of those of its stop, rather one from the emptiest bin.
            const b = now.bins.reduce((m, x) => (!m || x.volume / x.kind.volume < m.volume / m.kind.volume ? x : m), null), from = roll() < 0.6 && b ? b.boxes[Math.floor(roll() * b.boxes.length)].item.i : order[Math.floor(roll() * n)], at = order.indexOf(from), first = order.findIndex((i) => L.items[i].stop === L.items[from].stop);
            order.splice(at, 1); order.splice(first + Math.floor(roll() * Math.max(1, (at - first) / 2)), 0, from);
        } else if (u < 0.95 || L.kinds.length < 2) rules[Math.floor(roll() * n)] = Math.floor(roll() * 4);
        else { prefer = prefer.slice(); const i = Math.floor(roll() * prefer.length), j = Math.floor(roll() * prefer.length); [prefer[i], prefer[j]] = [prefer[j], prefer[i]]; }
        const r = { ...fill(L, order, rules, prefer), order, rules, prefer };
        if (r.value <= now.value || roll() < Math.exp((now.value - r.value) / (0.05 * budget.left + 1e-6))) now = r;
        if (r.value < best.value - 1e-12) { best = r; budget.tell({ value: best.cost, bound, stage: 'packing' }); }
    }
    let changed = null;
    if (keep) {
        const kept = new Set(keep.flatMap((b) => b.boxes.map((x) => x.item.i))), rest = starts[0].filter((i) => !kept.has(i));
        let least = null;
        for (let rule = 0; rule < 4; rule++) { const r = fill(L, rest, new Uint8Array(n).fill(rule), byCost, keep.map((b) => { const c = new Bin(b.kind); for (const x of b.boxes) c.add(x); return c; })); if (!least || r.value < least.value) least = r; }
        const fresh = best;
        best = least;
        changed = { stayed: kept.size, added: rest.filter((i) => !best.left.includes(i)).map((i) => L.items[i].id), say: `${count(kept.size, 'item')} ${kept.size === 1 ? 'stays' : 'stay'} where ${kept.size === 1 ? 'it is' : 'they are'} and ${rest.length - best.left.length} ${rest.length - best.left.length === 1 ? 'is' : 'are'} new.${!fresh.left.length && (best.left.length || fresh.cost < best.cost - 1e-9) ? ` Packed anew it would take ${count(fresh.bins.length, 'bin')} for everything, not ${best.bins.length}${best.left.length ? ` with ${best.left.length} left over` : ''}.` : ''}` };
    }
    return answerOf(L, best, { bound, checked, budget, changed, name: problem.name });
}

/** What of a packing given out still stands, bin by bin; an item whose support is gone is packed anew. */
function putAgain(L, keep) {
    const by = new Map(L.items.map((it) => [it.id, it])), used = L.kinds.map(() => 0), out = [];
    for (const b of keep.bins) {
        const kind = L.kinds.find((k) => k.id === b.kind);
        if (!kind || used[kind.k] >= kind.count) continue;
        const bin = new Bin(kind);
        for (const x of b.items) {
            const item = by.get(x.id), size = x.size.length === 2 ? [...x.size, 1] : x.size, box = { at: x.at.length === 2 ? [...x.at, 0] : x.at, size, item };
            if (item && item.ways.some((w) => w.every((v, a) => Math.abs(v - size[a]) < E)) && box.at.every((v, a) => v + size[a] <= kind.size[a] + E) && bin.weight + item.weight <= kind.weight + E && bin.free(box, L)) { bin.add(box); by.delete(x.id); }
        }
        if (bin.boxes.length) { used[kind.k]++; out.push(bin); }
    }
    return out;
}

/**
 * What no packing costs less than. Three reasons are tried: the room and the weight there is in all;
 * the room when every length is first counted by what it leaves unusable (Fekete and Schepers); and
 * items of which no two go into one bin.
 */
function boundOf(L) {
    if (!L.items.length) return 0;
    const cheapest = Math.min(...L.kinds.map((k) => k.cost)), size = [0, 1, 2].map((a) => Math.max(...L.kinds.map((k) => k.size[a]))), whole = size[0] * size[1] * size[2];
    // By room: each bin costs so much for its volume, or its weight.
    let bound = Math.max(cheapest, sum(L.items, (i) => i.volume) * Math.min(...L.kinds.map((k) => k.cost / k.volume)));
    const heavy = Math.max(...L.kinds.map((k) => k.weight));
    let bins = 1;
    const need = (v) => { bins = Math.max(bins, Math.ceil(v - 1e-6)); };
    need(sum(L.items, (i) => i.volume) / whole);
    if (heavy < Infinity && heavy > 0) need(sum(L.items, (i) => i.weight) / heavy);
    // A length above 1 - e counts as all of it, one below e as nothing.
    const cuts = (a) => { const s = new Set([0]); for (const it of L.items) for (const w of it.ways) { const v = w[a] / size[a]; if (v <= 0.5) s.add(v); else if (v < 1) s.add(1 - v + 1e-9); } return [...s].sort((x, y) => x - y).filter((_, i, l) => l.length <= 8 || i % Math.ceil(l.length / 8) === 0); };
    const seen = (v, e) => (e === 0 ? v : v > 1 - e + 1e-12 ? 1 : v < e - 1e-10 ? 0 : v), c = [cuts(0), cuts(1), cuts(2)], groups = new Map();
    for (const it of L.items) { const key = it.ways.map((w) => w.join()).join(';'); if (!groups.has(key)) groups.set(key, { ways: it.ways.map((w) => w.map((v, a) => v / size[a])).filter((w) => w.every((v) => v <= 1 + E)), n: 0 }); groups.get(key).n++; }
    for (const e of c[0]) for (const g of c[1]) for (const h of c[2]) need(sum([...groups.values()], (q) => (q.ways.length ? q.n * Math.min(...q.ways.map((w) => seen(w[0], e) * seen(w[1], g) * seen(w[2], h))) : 0)));
    const together = (p, q) => p.ways.some((v) => fits(v, size) && q.ways.some((w) => fits(w, size) && [0, 1, 2].some((a) => v[a] + w[a] <= size[a] + E))), alone = [];
    for (const it of L.items.slice().sort((a, b) => b.volume - a.volume)) if (it.ways.some((w) => fits(w, size)) && alone.every((o) => o.weight + it.weight > heavy + E || !together(o, it))) alone.push(it);
    need(alone.length);
    return Math.max(bound, bins * cheapest);
}

/** The order to load in: each after what is behind and under it. */
function loadingOrder(boxes, first = before) {
    const left = new Set(boxes), out = [];
    while (left.size) {
        const free = [...left].filter((b) => ![...left].some((a) => a !== b && first(a, b))), from = free.length ? free : [...left];
        const next = from.reduce((m, b) => (b.item.stop - m.item.stop || m.at[1] - b.at[1] || m.at[2] - b.at[2] || m.at[0] - b.at[0]) > 0 ? b : m);
        left.delete(next); out.push(next);
    }
    return out;
}

function answerOf(L, best, { bound, checked, budget, changed, name }) {
    const cut = (v) => (L.flat ? v.slice(0, 2) : v.slice()), bins = best.bins.map((b, i) => ({
        n: i + 1, kind: b.kind.id, name: b.kind.name, size: cut(b.kind.size), full: b.volume / b.kind.volume, weight: b.weight,
        items: (L.flat ? b.boxes : loadingOrder(b.boxes)).map((x, k) => ({ n: k + 1, id: x.item.id, name: x.item.name, at: cut(x.at), size: cut(x.size), stop: x.item.stop, weight: x.item.weight })),
    })), left = best.left.map((i) => { const it = L.items[i]; return { id: it.id, why: !L.kinds.some((k) => it.ways.some((w) => fits(w, k.size))) ? 'it is larger than any bin' : !L.kinds.some((k) => k.weight >= it.weight) ? 'it is heavier than any bin bears' : 'there is no room left for it' }; });
    const same = new Set(L.kinds.map((k) => k.cost)).size === 1, unit = (v) => (same ? count(Math.ceil(v / (L.kinds[0].cost || 1) - 1e-6), 'bin') : `a cost of ${round(v, 2)}`), quality = qualityOf(best.cost, left.length ? null : bound, { what: 'packing', unit });
    if (left.length) quality.sentence = `${count(left.length, 'item')} did not go in.`;
    const room = sum(L.items, (i) => i.volume), had = sum(best.bins, (b) => b.kind.volume), why = [`${count(L.items.length - left.length, 'item')} in ${count(bins.length, 'bin')}, ${had ? percent(sum(best.bins, (b) => b.volume) / had) : '0 %'} full.`];
    if (quality.proven && bins.length > 1 && !changed) why.push(room / Math.max(...L.kinds.map((k) => k.volume)) > bins.length - 1 ? 'Fewer bins have not the room, however it is packed.' : 'Fewer bins would have the room, but not in the shapes or for the weight that these items have.');
    const heavy = best.bins.filter((b) => b.kind.weight < Infinity && b.weight > 0.95 * b.kind.weight);
    if (heavy.length) why.push(`By weight ${heavy.length === 1 ? 'a bin is' : `${heavy.length} bins are`} full before the room is used.`);
    if (left.length) why.push(`Left over: ${listed(left.map((l) => `${l.id} (${l.why})`))}.`);
    return { kind: 'packing', name: name || 'Packing', status: left.length ? 'partly' : quality.proven ? 'best' : 'good', flat: L.flat, bins, left, cost: best.cost, quality, why, faults: faultsOf(L, best), notes: checked.notes, seconds: (Date.now() - budget.begun) / 1000, ...(changed ? { changed } : {}) };
}

/** Every pair and every box looked at once more. */
function faultsOf(L, best) {
    const out = [], seen = new Set(best.left);
    best.bins.forEach((b, n) => {
        const where = `in bin ${n + 1}`;
        if (sum(b.boxes, (x) => x.item.weight) > b.kind.weight + 1e-6) out.push(`There is too much weight ${where}.`);
        b.boxes.forEach((x, i) => {
            if (seen.has(x.item.i)) out.push(`${x.item.id} is packed twice.`);
            seen.add(x.item.i);
            if (x.at.some((v, a) => v < -E || v + x.size[a] > b.kind.size[a] + 1e-6)) out.push(`${x.item.id} sticks out ${where}.`);
            const rest = new Bin(b.kind); rest.boxes = b.boxes.filter((o) => o !== x);
            if (!rest.free(x, L)) out.push(`${x.item.id} overlaps another ${where}, is not held, or is in the way.`);
            if (!many(x.item.ways).some((w) => w.every((v, a) => Math.abs(v - x.size[a]) < E))) out.push(`${x.item.id} lies as it may not (${i + 1} ${where}).`);
        });
    });
    if (seen.size !== L.items.length) out.push(`${L.items.length - seen.size} items are neither packed nor left over.`);
    return out;
}

/** The bins with what is in them: sheets from above, boxes seen from the door, with the order to load them in. */
export function packingPicture(answer, { width = 1000, title = answer.name, most = 12 } = {}) {
    const p = new Picture(width, 100, title), m = 24, shown = answer.bins.slice(0, most), kinds = [...new Set(answer.bins.flatMap((b) => b.items.map((i) => i.name)))], stops = new Set(answer.bins.flatMap((b) => b.items.map((i) => i.stop))).size > 1;
    const tone = (i) => toneOf(stops ? i.stop : kinds.indexOf(i.name)), per = answer.flat ? Math.min(3, Math.max(1, shown.length)) : 1, wide = (width - m * (per + 1)) / per;
    let y = p.head(title, [answer.why[0], answer.quality.sentence, ...(answer.bins.length > most ? [`The first ${most} of ${answer.bins.length} bins are drawn.`] : [])], m), high = 0;
    const longest = Math.max(1e-9, ...shown.map((b) => b.size[0])), tallest = Math.max(1e-9, ...shown.map((b) => b.size[1]));
    shown.forEach((b, k) => {
        const col = k % per, x = m + col * (wide + m);
        if (!col && k) { y += high + 18; high = 0; }
        p.text(x, y + 8, `${b.name} ${b.n}: ${percent(b.full)} full${b.weight ? `, ${round(b.weight)} kg` : ''}`, { size: 12, weight: 600, max: wide });
        const top = y + 22;
        if (answer.flat) {
            const z = Math.min(wide / longest, 420 / tallest);
            p.rect(x, top, b.size[0] * z, b.size[1] * z, '#f0f1f3', { stroke: INK, line: 1.4 });
            for (const i of b.items) {
                const w = i.size[0] * z, h = i.size[1] * z, u = x + i.at[0] * z, v = top + i.at[1] * z;
                p.rect(u, v, w, h, tone(i)[0], { stroke: tone(i)[1] });
                if (w > 26 && h > 12) p.text(u + w / 2, v + h / 2 - (h > 26 ? 5 : 0), i.id, { size: 9.5, anchor: 'middle', max: w - 4 });
                if (w > 40 && h > 26) p.text(u + w / 2, v + h / 2 + 7, `${round(i.size[0])} x ${round(i.size[1])}`, { size: 8.5, fill: MUTED, anchor: 'middle', max: w - 4 });
            }
            high = Math.max(high, 22 + b.size[1] * z);
            return;
        }
        // Seen from the left of the door and above: across goes up to the right, along down to the right, to the door.
        const [W, D, H] = b.size, list = 330, c = 0.866, z = Math.min((wide - list - 30) / ((W + D) * c), 380 / ((W + D) / 2 + H)), X = (q) => x + (q[0] + q[1]) * c * z, Y = (q) => top + (H - q[2]) * z + (W - q[0] + q[1]) * 0.5 * z;
        const at = (q) => [X(q), Y(q)], edge = (l, tone2 = LINE) => p.line(l.map(at), tone2, 0.8);
        p.poly([[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]].map(at), '#f0f1f3', LINE);
        // The two walls behind: the back, and the one on the right.
        edge([[0, 0, 0], [0, 0, H], [W, 0, H], [W, D, H], [W, D, 0]]); edge([[W, 0, 0], [W, 0, H]]);
        // The faces seen are the front, the top and the left side.
        const hides = (a, o) => before(a, o) || (a.at[0] >= o.at[0] + o.size[0] - E && over(a, o, 1) && over(a, o, 2));
        for (const i of loadingOrder(b.items.map((q) => ({ at: q.at, size: q.size, item: q })), hides)) {
            const [u, v, w] = i.at, [e, f, g] = i.size, [fillTone, strong] = tone(i.item);
            p.poly([[u, v, w], [u, v + f, w], [u, v + f, w + g], [u, v, w + g]].map(at), mix(fillTone, 0.86), strong, 0.8);
            p.poly([[u, v + f, w], [u + e, v + f, w], [u + e, v + f, w + g], [u, v + f, w + g]].map(at), fillTone, strong, 0.8);
            p.poly([[u, v, w + g], [u + e, v, w + g], [u + e, v + f, w + g], [u, v + f, w + g]].map(at), mix(fillTone, 1.06), strong, 0.8);
            const [s, t] = at([u + e / 2, v + f, w + g / 2]);
            if (Math.min(e * c, g) * z > 11) p.text(s, t, String(i.item.n), { size: 10, weight: 600, anchor: 'middle' });
        }
        // The order to load in, in as many columns as it takes.
        const tall = Math.max(120, ((W + D) / 2 + H) * z), rows = Math.max(1, Math.floor((tall - 14) / 13)), cols = Math.min(3, Math.ceil(b.items.length / rows)), left = x + wide - list, w = list / cols;
        p.text(left, top + 2, 'Load in this order', { size: 10.5, weight: 600 });
        const fit = Math.max(rows, Math.ceil(b.items.length / cols));
        b.items.forEach((i, j) => { const u = left + Math.floor(j / fit) * w, v = top + 18 + (j % fit) * 13; p.rect(u, v - 4, 8, 8, tone(i)[0], { stroke: tone(i)[1] }); p.text(u + 13, v, `${i.n}. ${i.id}${stops ? `, stop ${i.stop}` : ''}`, { size: 9.5, max: w - 16 }); });
        high = Math.max(tall, 18 + fit * 13) + 22;
        p.line([[m, y + high + 8], [width - m, y + high + 8]], GRID);
    });
    p.height = y + high + 20;
    return p;
}

/** A tone made darker or lighter. */
function mix(hex, k) { return `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('')}`; }
