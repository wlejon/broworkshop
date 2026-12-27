// partner.js — a player played by the computer. It sees what anyone sees and
// answers with an input like anyone's: createPartner(i, { wit })(state) -> int32.
//
// It looks for remakings of one or two circuits, lands the one after which the
// coming sweep brings most, runs for what the drills throw out and out of the
// way of the warden, and goes to the way out when it dares no further. `wit`
// 0..1 is how many remakings it looks at, how soon it acts and when it dodges.
import { PIECES, numberOf, kindOf, isCircuit } from "./sets.js";
import { BENCHES, EXIT, QUIET, SWEEP, LEAD, BEAT, BLAST, OPS, FPS, TRADES, WIDE, DEEP, aimAt, onBench, handOf, forecast } from "./rules.js";
import { Outbox } from "/lib/together/commands.js";

/** A chance of its own: it is a player, not a part of the game. */
function dice(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

/** Remakings worth a look: lists of [piece, to], each leaving nothing but circuits. */
export function remakings(state, hand, limit = 400) {
    const benches = BENCHES.map((_, b) => onBench(state, b)), free = benches.map((ids, b) => (ids.length ? -1 : b)).filter((b) => b >= 0), out = [];
    const add = (moves) => { if (out.length < limit) out.push(moves); };
    // What can be taken from a bench and leave a circuit or nothing.
    const spare = [];
    benches.forEach((ids, b) => {
        if (!ids.length) return;
        for (const id of ids) { const rest = ids.filter((x) => x !== id); if (isCircuit(rest)) spare.push({ b, ids: [id] }); }
        for (let i = 2; i < ids.length; i++) { const tail = ids.slice(i), head = ids.slice(0, i); if (isCircuit(head)) spare.push({ b, ids: tail }); if (isCircuit(tail)) spare.push({ b, ids: head }); }
    });
    for (const id of hand) benches.forEach((ids, b) => { if (ids.length && isCircuit([...ids, id])) add([[id, b]]); });
    if (free.length) {
        const to = free[0], pool = [...hand.map((id) => ({ ids: [id], b: -1 })), ...spare];
        for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
            const two = [...pool[i].ids, ...pool[j].ids], any = pool[i].b < 0 || pool[j].b < 0;
            if (pool[i].b >= 0 && pool[i].b === pool[j].b) continue;
            if (any && two.length >= 3 && isCircuit(two)) add(two.map((id) => [id, to]));
            if (two.length !== 2) continue;
            const [a, b] = two, near = numberOf(a) === numberOf(b) ? kindOf(a) !== kindOf(b) : kindOf(a) === kindOf(b) && Math.abs(numberOf(a) - numberOf(b)) <= 2;
            if (!near) continue;
            for (let k = j + 1; k < pool.length; k++) {
                const three = [...two, ...pool[k].ids];
                if (pool[k].b >= 0 && (pool[k].b === pool[i].b || pool[k].b === pool[j].b)) continue;
                if ((any || pool[k].b < 0) && isCircuit(three)) add(three.map((id) => [id, to]));
            }
        }
    }
    // Of what lies there already: one circuit joined to another, a part of one moved to the next, one cut in two.
    for (const s of spare) {
        benches.forEach((ids, b) => { if (b !== s.b && ids.length && isCircuit([...ids, ...s.ids])) add(s.ids.map((id) => [id, b])); });
        if (free.length && isCircuit(s.ids)) add(s.ids.map((id) => [id, free[0]]));
    }
    benches.forEach((ids, a) => benches.forEach((other, b) => { if (a < b && ids.length && other.length && isCircuit([...ids, ...other])) add(ids.map((id) => [id, b])); }));
    return out;
}

/** What a table is worth to it: the coming sweep, what is left after it, what lies there, and benches left free. */
export function value(state, where) {
    const f = forecast(state, where);
    let down = 0, left = 0;
    for (let id = 0; id < PIECES; id++) { if (where[id] >= 0 && where[id] < 10) down++; if (f.left[id] >= 0 && f.left[id] < 10) left++; }
    const free = BENCHES.filter((_, b) => !where.includes(b)).length;
    return f.coins + 0.9 * down + 0.5 * left + (free ? 0 : -6);
}

export function createPartner(i, { wit = 0.7, seed = 99 } = {}) {
    const rnd = dice(seed * 131 + i * 7919 + 17);
    let out = null, next = 40 + 30 * i, aim = 0, sure = 0;
    const slow = () => Math.floor((24 + 90 * (1 - wit)) * (0.7 + 0.6 * rnd()));

    /** The way out of every blast that is near, or null. */
    function dodge(state, p) {
        for (const s of state.strikes) {
            if (!s.locked || s.done || s.x < 0) continue;
            const { x, y } = s, d = Math.hypot(p.x - x, p.y - y), left = LEAD + (s.beat - 1) * BEAT - state.t;
            // The dull look up late; the sharp know how long the way out is.
            if (d > BLAST + 0.25 || left > Math.max(14 + 20 * wit, wit * ((BLAST + 0.5 - d) / 5.4 * FPS + 10))) continue;
            const k = (BLAST + 0.7) / Math.max(0.2, d);
            let ax = x + (p.x - x || 0.1) * k, ay = y + (p.y - y || (y < 4 ? 1 : -1)) * k;
            if (ax < 0.4 || ax > WIDE - 0.4) { ax = x; ay = y + (y < DEEP / 2 ? 1 : -1) * (BLAST + 0.7); }
            if (ay < 0.4 || ay > DEEP - 0.4) { ay = y; ax = x + (x < WIDE / 2 ? 1 : -1) * (BLAST + 0.7); }
            return [ax, ay];
        }
        return null;
    }
    /** Whether a blow comes down on (x, y) before one is there and out again. The sharper, the closer it cuts it. */
    const danger = (state, p, x, y) => state.strikes.some((s) => s.locked && !s.done && s.x >= 0 && Math.hypot(s.x - x, s.y - y) < BLAST + 0.2
        && LEAD + (s.beat - 1) * BEAT - state.t < (Math.hypot(p.x - x, p.y - y) + BLAST + 0.3 - Math.hypot(s.x - x, s.y - y)) / 5.4 * FPS + 8 + 40 * (1 - wit));
    const wantsOut = (state, p) => p.haul > 0 && (p.times >= 5 + (i % 2) || p.haul * p.times > 260 + 90 * (i % 3));

    return function play(state) {
        const p = state.players[i];
        if (!p.on || state.phase > SWEEP) return 0;
        out ??= new Outbox(p.box.count);
        const now = () => out.input(p.box, aim);
        if (!out.done(p.box)) return now();
        if (state.phase === QUIET) {
            const left = state.long - state.t;
            if (p.going) return now();
            if (wantsOut(state, p) && left < 4 * FPS + 30 * Math.hypot(p.x - EXIT[0], p.y - EXIT[1])) { aim = aimAt(...EXIT); return now(); }
            if (--next > 0 || left < 90) return now();
            next = slow();
            const hand = handOf(state, i);
            let best = null, most = wit * value(state, state.where) + (1 - wit) * (2 * state.where.filter((w) => w >= 0 && w < 10).length + 5) + 0.8;
            const taken = new Set(state.players.filter((o) => o !== p && o.going).flatMap((o) => o.plan.map((m) => m[0])));
            for (const moves of remakings(state, hand)) {
                if (rnd() > 0.35 + 0.65 * wit || moves.some(([id]) => taken.has(id))) continue;
                const where = [...state.where];
                for (const [id, b] of moves) where[id] = b;
                // (The less wit, the less it sees of what the sweep will do; it only gets rid of pieces.)
                const v = wit * value(state, where) + (1 - wit) * (2 * where.filter((w) => w >= 0 && w < 10).length + 6 * rnd()) - 0.15 * moves.length;
                if (v > most) { most = v; best = moves; }
            }
            if (best) { sure = 0; out.send([OPS.CLEAR]); for (const [piece, bench] of best) out.send([OPS.STAGE, piece, bench]); out.send([OPS.LAND]); }
            else if (++sure === 2) {
                // What has the fewest neighbours, in the hand and on the benches, is given back.
                const lies = hand.concat(state.where.flatMap((w, id) => (w >= 0 && w < 10 ? [id] : [])));
                const near = (id) => lies.filter((x) => x !== id && (numberOf(x) === numberOf(id) ? kindOf(x) !== kindOf(id) : kindOf(x) === kindOf(id) && Math.abs(numberOf(x) - numberOf(id)) <= 2)).length;
                for (const id of hand.filter((x) => !p.trade.includes(x)).sort((a, b) => near(a) - near(b)).slice(0, Math.min(TRADES, hand.length) - p.trade.length)) out.send([OPS.TRADE, id]);
            } else if (sure === 3 && !p.ready && !wantsOut(state, p)) out.send([OPS.READY]);
            return now();
        }
        // The sweep: out of the way first, then whatever lies nearest and is not under a blow.
        const away = dodge(state, p);
        if (away) aim = aimAt(...away);
        else {
            let near = null, d = 1e9;
            for (const c of state.coins) {
                const e = Math.hypot(c.x - p.x, c.y - p.y), others = state.players.some((o) => o !== p && o.on && !o.stun && Math.hypot(c.x - o.x, c.y - o.y) < e * 0.6);
                if (e / 5.4 * FPS < c.left && !danger(state, p, c.x, c.y) && e + (others ? 4 : 0) < d) { d = e + (others ? 4 : 0); near = c; }
            }
            if (near) aim = aimAt(near.x, near.y);
        }
        return now();
    };
}
