// plans.js — laying out and remaking. Whatever somebody lays out is seen by all,
// and every part of it that leaves nothing but circuits counts at once, by
// itself; the rest stays laid out, with a word on what it lacks, until it is
// finished or taken back.
import { PIECES, KIND_NAMES, kindOf, numberOf, sorted, isCircuit, misfits } from "./sets.js";
import { houseOf } from "./houses.js";

const BENCHES = 10, HOME = 15;
/** Whether bench b is one that nobody can use in this house. */
export const shut = (state, b) => !!houseOf(state).shut?.includes(b);
export const onBench = (state, b) => { const ids = []; for (let id = 0; id < PIECES; id++) if (state.where[id] === b) ids.push(id); return sorted(ids); };
export const handOf = (state, p) => { const ids = []; for (let id = 0; id < PIECES; id++) if (state.where[id] === 100 + p) ids.push(id); return ids; };
/** Which other than p is at work on bench b, or -1. Who is done, away or gone holds nothing. */
export function heldBy(state, p, b) {
    const h = b >= 0 && b < BENCHES ? state.holds[b] : null, o = h && state.players[h[0]];
    return o && o !== p && o.i !== p.i && state.frame < h[1] && o.on && !o.computer && !o.done && !o.away ? o.i : -1;
}
/** Whether piece `id` is a help on bench b, where `o` has laid out something that is not whole yet: it goes with all that lies there. */
export function helps(state, o, b, id) {
    if (!o.plan.some((m) => m[1] === b || m[2] === b)) return false;
    const all = [...(laidOut(state, o).get(b) || []), id], kinds = new Set(all.map(kindOf)).size, numbers = new Set(all.map(numberOf)).size;
    return (kinds === 1 && numbers === all.length) || (numbers === 1 && kinds === all.length);
}

/**
 * The benches as they would stand with what p has laid out, in the parts that
 * hang together: [{ benches: Map(b -> ids), moves: [[piece, from, to]], ok }].
 */
export function parts(state, p) {
    const head = Array.from({ length: BENCHES }, (_, b) => b), root = (b) => { while (head[b] !== b) b = head[b]; return b; };
    for (const [, from, to] of p.plan) if (from < 100 && to < 100) head[root(from)] = root(to);
    const out = new Map(), read = (part, b) => { if (!part.benches.has(b)) part.benches.set(b, onBench(state, b)); return part.benches.get(b); };
    for (const m of p.plan) {
        const [id, from, to] = m, r = root(from < 100 ? from : to);
        if (!out.has(r)) out.set(r, { benches: new Map(), moves: [], ok: true });
        const part = out.get(r);
        part.moves.push(m);
        if (from < 100) part.benches.set(from, read(part, from).filter((x) => x !== id));
        if (to < 100) read(part, to).push(id);
    }
    for (const part of out.values()) for (const [b, ids] of part.benches) { part.benches.set(b, sorted(ids)); if (ids.length && !isCircuit(ids)) part.ok = false; }
    return [...out.values()];
}

/** All of it in one: Map(b -> ids) of the benches that would be others. */
export const laidOut = (state, p) => new Map(parts(state, p).flatMap((part) => [...part.benches]));

/**
 * What several have laid out, taken together: parts as above, each with `by`, the players it is
 * made of. A piece that two have laid on different benches keeps its part from standing, and lies
 * where the first of `who` has it.
 */
export function jointly(state, who) {
    const plan = [], owner = new Map(), clash = new Set();
    for (const o of who) for (const m of o.plan) {
        if (!owner.has(m[0])) { owner.set(m[0], o); plan.push(m); } else if (plan.find((x) => x[0] === m[0])[2] !== m[2]) clash.add(m[0]);
    }
    return parts(state, { plan }).map((part) => ({ ...part, ok: part.ok && !part.moves.some((m) => clash.has(m[0])), by: who.filter((o) => part.moves.some((m) => owner.get(m[0]) === o)) }));
}
/** Where every piece would be with all that anybody has laid out, counting on each of those benches only what is a circuit already. */
export function asLaidOut(state) {
    const where = [...state.where];
    for (const { benches, moves } of jointly(state, state.players.filter((p) => p.on && p.plan.length))) {
        for (const [id, , to] of moves) where[id] = to;
        for (const ids of benches.values()) { const odd = misfits(ids), whole = isCircuit(ids.filter((id) => !odd.includes(id))); for (const id of whole ? odd : ids) where[id] = -1; }
    }
    return where;
}

/** What pieces lack to be a circuit, in a few words; '' when they are one. */
export function lacks(ids) {
    if (!ids.length || isCircuit(ids)) return '';
    const s = sorted(ids), kinds = new Set(s.map(kindOf)), numbers = new Set(s.map(numberOf));
    if (s.length === 1) return 'needs two more';
    if (kinds.size === 1) {
        for (let k = 1; k < s.length; k++) {
            const a = numberOf(s[k - 1]), b = numberOf(s[k]);
            if (a === b) return `the ${a} is there twice`;
            if (b > a + 1) return b === a + 2 ? `the ${a + 1} is missing` : `${a + 1} to ${b - 1} are missing`;
        }
        return 'needs one more';
    }
    if (numbers.size === 1) {
        if (kinds.size < s.length) { const twice = s.find((id, k) => s.some((o, j) => j !== k && kindOf(o) === kindOf(id))); return `${KIND_NAMES[kindOf(twice)]} is there twice`; }
        return 'needs one more';
    }
    return 'one kind in a row, or one number';
}

/**
 * p lays piece `id` on bench `to`, or takes it back with HOME. From a bench a
 * piece goes to another; into the hand only what came from it since the last bell.
 */
export function stage(state, p, id, to) {
    if (!(id < PIECES)) return false;
    const at = p.plan.findIndex((m) => m[0] === id), from = state.where[id], mine = 100 + p.i;
    if (at >= 0) p.plan.splice(at, 1);
    p.trade = p.trade.filter((x) => x !== id);
    if (from !== mine && (from < 0 || from >= BENCHES)) return false;
    if (to === HOME) {
        // (Out of what is laid out, or back into the hand for good.)
        if (from === mine || !p.fresh.includes(id)) return at >= 0;
        p.plan.push([id, from, mine]);
    } else if (to >= BENCHES || shut(state, to)) return false;
    else if (to !== from) p.plan.push([id, from, to]);
    if (from < 100) cut(state, p, from);
    return true;
}

/** A run that has lost a piece from its middle stands as two: the second goes to a free bench by itself. */
function cut(state, p, b) {
    const now = laidOut(state, p), ids = now.get(b) || [], at = ids.findIndex((id, k) => k && numberOf(id) > numberOf(ids[k - 1]) + 1);
    if (at < 0 || !isCircuit(ids.slice(0, at)) || !isCircuit(ids.slice(at))) return;
    const free = Array.from({ length: BENCHES }, (_, k) => k).find((k) => !shut(state, k) && heldBy(state, p, k) < 0 && !(now.get(k) || onBench(state, k)).length && !state.players.some((o) => o.plan.some((m) => m[2] === k)));
    if (free === undefined) return;
    for (const id of ids.slice(at)) { p.plan = p.plan.filter((m) => m[0] !== id); if (state.where[id] !== free) p.plan.push([id, state.where[id], free]); }
}

/**
 * Every part of what those of `who` have laid out, taken together, that is whole now stands. Gives
 * { laid, moved, back, benches, by } or null, `by` being whoever had a piece in it; and takes out
 * of the others' what is no longer there.
 */
export function settle(state, who) {
    let laid = 0, moved = 0, back = 0;
    const benches = [], by = new Set();
    for (const part of jointly(state, who)) {
        if (!part.ok) continue;
        for (const o of part.by) by.add(o);
        for (const [id, from, to] of part.moves) {
            state.where[id] = to;
            // (Whoever's piece it was may take it back.)
            const o = state.players[(to >= 100 ? to : from) - 100];
            if (to >= 100) { back++; o.did.laid--; o.fresh = o.fresh.filter((x) => x !== id); } else if (from >= 100) { laid++; o.did.laid++; o.fresh.push(id); } else moved++;
        }
        for (const b of part.benches.keys()) { state.touched[b] = state.frame; benches.push(b); }
        const gone = new Set(part.moves.map((m) => m[0]));
        for (const o of who) o.plan = o.plan.filter((m) => !gone.has(m[0]));
    }
    if (!benches.length) return null;
    const lost = [];
    for (const o of state.players) if (!by.has(o)) o.plan = o.plan.filter(([id, from]) => { if (state.where[id] === from) return true; lost.push([o.i, id]); return false; });
    return { laid, moved, back, benches, lost, by: [...by] };
}
