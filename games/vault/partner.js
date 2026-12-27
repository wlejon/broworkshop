// partner.js — a player played by the computer. It sees what anyone sees and
// says what anyone can say: think(state, p, wit), once a frame.
//
// It looks for remakings, lays the one after which the coming sweep brings most,
// no more often than people lay something, runs for what the drills throw out and
// out of the way of the warden, and banks when it dares no further. `wit` 0..1 is
// how many remakings it looks at, how much of the sweep it foresees, how soon it
// acts and when it dodges.
import { PIECES, DRILL, COIL, numberOf, kindOf, isCircuit } from "./sets.js";
import { arrange } from "/lib/together/table.js";
import { BENCHES, QUIET, SWEEP, LEAD, BEAT, BLAST, OPS, FPS, TRADES, WIDE, DEEP, aimAt, onBench, handOf, shut, heldBy, forecast, forces, order, mayLay, ROUNDS } from "./rules.js";
import { ROOMS } from "./locks.js";

/** Remakings worth a look: lists of [piece, to], each leaving nothing but circuits. */
export function remakings(state, hand, limit = 400, last = false) {
    // (`last`: of the free benches the last, where people begin with the first.)
    const benches = BENCHES.map((_, b) => onBench(state, b)), free = benches.map((ids, b) => (ids.length || shut(state, b) ? -1 : b)).filter((b) => b >= 0), out = [];
    if (last) free.reverse();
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

/**
 * A remaking of the whole table for one long run: of `kind`, from number `a` to
 * `b`, out of the hand and whatever holds its pieces, with the rest in circuits
 * again. Moves as remakings() gives them, or null.
 */
export function longRun(state, hand, kind, a, b) {
    const benches = BENCHES.map((_, k) => onBench(state, k)), lies = benches.flat(), run = [];
    for (let n = a; n <= b; n++) {
        // (From the hand sooner than out of a circuit.)
        const id = [...hand, ...lies].find((x) => kindOf(x) === kind && numberOf(x) === n);
        if (id === undefined) return null;
        run.push(id);
    }
    const rest = lies.filter((id) => !run.includes(id)), others = rest.length ? arrange(rest, { like: benches.filter((s) => s.length), most: 8 }) : [];
    if (!others || others.length + 1 > BENCHES.filter((_, k) => !shut(state, k)).length) return null;
    // Each circuit goes to the bench that holds most of it already.
    const sets = [run, ...others], pairs = [], place = new Map(), used = new Set(), moves = [];
    sets.forEach((s, i) => benches.forEach((ids, k) => pairs.push([s.filter((id) => ids.includes(id)).length, i, k])));
    pairs.sort((p, q) => q[0] - p[0] || p[1] - q[1] || p[2] - q[2]);
    for (const [, i, k] of pairs) if (!place.has(i) && !used.has(k) && !shut(state, k)) { place.set(i, k); used.add(k); }
    sets.forEach((s, i) => { for (const id of s) if (state.where[id] !== place.get(i)) moves.push([id, place.get(i)]); });
    return moves.length ? moves : null;
}

/** What a table is worth to it: the coming sweep, what is left after it, what lies there, and benches left free. */
export function value(state, where) {
    const f = forecast(state, where);
    let down = 0, left = 0;
    for (let id = 0; id < PIECES; id++) { if (where[id] >= 0 && where[id] < 10) down++; if (f.left[id] >= 0 && f.left[id] < 10) left++; }
    const free = BENCHES.filter((_, b) => !where.includes(b) && !shut(state, b)).length;
    return f.coins + 0.9 * down + 0.5 * left + (free ? 0 : -6);
}

// (Its thoughts are part of the game's state and so must come out alike on every
// computer: chance is the mind's own seed, and distances are plain roots.)
const far = (dx, dy) => Math.sqrt(dx * dx + dy * dy);
const down = (where) => where.reduce((n, w) => n + (w >= 0 && w < 10 ? 1 : 0), 0);
function rnd(mind) { let x = mind.seed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; mind.seed = x; return x / 4294967296; }

/** The way out of every blast that is near, or null. */
function dodge(state, p, wit) {
    for (const s of state.strikes) {
        if (!s.locked || s.done || s.x < 0) continue;
        const { x, y } = s, d = far(p.x - x, p.y - y), left = LEAD + (s.beat - 1) * BEAT - state.t;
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
const danger = (state, p, x, y, wit) => state.strikes.some((s) => s.locked && !s.done && s.x >= 0 && far(s.x - x, s.y - y) < BLAST + 0.2
    && LEAD + (s.beat - 1) * BEAT - state.t < (far(p.x - x, p.y - y) + BLAST + 0.3 - far(s.x - x, s.y - y)) / 5.4 * FPS + 8 + 40 * (1 - wit));
/** At the last bell whoever does not trust the vault to open puts away what they have: it would stay behind. */
const lost = (state) => state.round === ROUNDS && (state.room < ROOMS || state.lock.got + 0.85 * forecast(state).coins < state.lock.need);
/** Each seat banks when the blow that gives the lock opens it at this bell, and it would not open without; tests/nights.js has them bank from some multiplier on instead, in halves. */
export const dares = [0, 0, 0, 0];
const wantsOut = (state, p) => {
    if (!p.haul) return false;
    if (dares[p.i]) return p.times >= dares[p.i] || lost(state);
    // (What others have said they bank strikes too; of the rest those with the most to strike with come first.)
    const { lock } = state, on = state.players.filter((o) => o.on && !o.away && o.haul), sum = (list) => list.reduce((a, o) => a + forces(state, o), 0);
    const lacks = lock.need - lock.got - 0.85 * forecast(state).coins - sum(on.filter((o) => o.banking)), free = on.filter((o) => o.computer && !o.banking).sort((a, b) => b.times - a.times || a.i - b.i);
    if (lacks <= 0) return false;
    if (sum(free) < lacks) return state.round === ROUNDS;
    let left = lacks; for (const o of free) { if (left <= 0) return false; if (o === p) return true; left -= forces(state, o); }
    return false;
};

/** The remaking after which things look best to somebody of this much wit, or null. `draw()` gives chance, 0 to 1. */
export function choose(state, p, wit, draw) {
    // While people still build the computer begins at the other end of the free benches, and leaves them the last one.
    const building = p.computer && state.players.some((o) => o.on && !o.computer && !o.away && !o.done), open = (where) => BENCHES.filter((_, b) => !shut(state, b) && !where.includes(b)).length;
    const hand = handOf(state, p.i), ways = remakings(state, hand, 400, building), bare = open(state.where);
    let best = null, most = wit * value(state, state.where) + (1 - wit) * (2 * down(state.where) + 5) + 0.8;
    // Benches at which a person is laying something out are left alone.
    const busy = new Set(state.players.filter((o) => o !== p && o.on).flatMap((o) => o.plan.flatMap(([, from, to]) => [from, to])).concat(BENCHES.flatMap((_, b) => (heldBy(state, p, b) < 0 ? [] : [b]))));
    // What a person has just laid stays where they put it.
    const theirs = new Set(state.players.filter((o) => o !== p && o.on && !o.computer).flatMap((o) => o.fresh));
    // The sharper, the more long runs of drills and coils it thinks through each time.
    for (let k = Math.round(10 * wit); k > 0; k--) {
        const a = 1 + Math.floor(draw() * 5), b = Math.min(9, a + 3 + Math.floor(draw() * 6)), w = longRun(state, hand, draw() < 0.7 ? DRILL : COIL, a, b);
        if (w) ways.push(w);
    }
    // Once people are done nothing they have seen lying there is moved: it only adds from its own hand.
    // And the great remakings are theirs: with people there it moves three pieces that lie at one go, no more.
    const most_ = !p.computer || !state.players.some((o) => o.on && !o.computer) ? 99 : state.wait > 0 ? 0 : 3;
    for (const moves of ways) {
        if (moves.filter(([id]) => state.where[id] !== 100 + p.i).length > most_) continue;
        if (draw() > 0.35 + 0.65 * wit || moves.some(([id, b]) => busy.has(b) || busy.has(state.where[id]) || theirs.has(id))) continue;
        // Nor is anything taken from a bench that a person has built at since the bell.
        if (p.computer && moves.some(([id]) => state.theirs.includes(state.where[id]))) continue;
        const where = [...state.where];
        for (const [id, b] of moves) where[id] = b;
        if (building && bare && !open(where)) continue;
        // (The less wit, the less it sees of what the sweep will do; it only gets rid of pieces.)
        const v = wit * value(state, where) + (1 - wit) * (2 * down(where) + 6 * draw()) - 0.15 * moves.length;
        if (v > most) { most = v; best = moves; }
    }
    return best;
}

/** One frame of the computer as player p: says what it has to say, and gives what it holds. */
export function think(state, p, wit) {
    const mind = p.mind ??= { seed: (state.seed ^ (p.i + 1) * 2654435761) >>> 0 || 1, next: 40 + 30 * p.i, sure: 0 }, draw = () => rnd(mind);
    if (state.phase === QUIET) {
        if (p.done || --mind.next > 0) return 0;
        mind.next = Math.floor((24 + 90 * (1 - wit)) * (0.7 + 0.6 * draw()) * (state.wait ? 0.5 : 1));
        if (!mayLay(state, p)) return 0;
        const best = p.turns < 14 ? choose(state, p, wit, draw) : null;
        if (best) {
            mind.sure = 0; p.turns++;
            for (const [piece, bench] of best) order(state, p, [OPS.STAGE, piece, bench]);
            order(state, p, [OPS.CLEAR]);
        } else if (++mind.sure === 2) {
            // What has the fewest neighbours, in the hand and on the benches, is given back.
            const hand = handOf(state, p.i), lies = hand.concat(state.where.flatMap((w, id) => (w >= 0 && w < 10 ? [id] : [])));
            const near = (id) => lies.filter((x) => x !== id && (numberOf(x) === numberOf(id) ? kindOf(x) !== kindOf(id) : kindOf(x) === kindOf(id) && Math.abs(numberOf(x) - numberOf(id)) <= 2)).length;
            for (const id of hand.filter((x) => !p.trade.includes(x)).sort((a, b) => near(a) - near(b)).slice(0, Math.min(TRADES, hand.length) - p.trade.length)) order(state, p, [OPS.TRADE, id]);
        } else if (mind.sure >= 3) {
            mind.sure = 0;
            if (wantsOut(state, p) &&!p.banking) order(state, p, [OPS.BANK]);
            order(state, p, [OPS.DONE]);
        }
        return 0;
    }
    if (state.phase !== SWEEP) return 0;
    // The sweep: out of the way first, then whatever lies nearest and is not under a blow.
    const away = dodge(state, p, wit);
    if (away) return aimAt(...away);
    // (The gold is shared out: whoever is nearest to a coin of all has it, then the next, until p has one.)
    // What lies near a person is theirs, until it is about to go; and for the first while whatever they could still run to.
    // (The more so while it has picked up more than they have: nobody comes to a vault to watch somebody else run.)
    const people = state.players.filter((o) => o.on && !o.computer && !o.away && o !== p), roomy = people.some((o) => p.did.grabbed > o.did.grabbed + 12) ? 1.7 : 1, free = state.players.filter((o) => o.on && !o.stun);
    const left = state.coins.filter((c) => !danger(state, p, c.x, c.y, wit) && (c.left < 50 || !people.some((o) => !o.stun && far(c.x - o.x, c.y - o.y) < (c.left > 130 ? 5.5 : 2.6) * roomy)));
    while (free.length && left.length) {
        let who = null, coin = null, d = 1e9;
        for (const o of free) for (const c of left) { const e = far(c.x - o.x, c.y - o.y) - 0.04 * c.v; if (e < d && e / 5.4 * FPS < c.left) { d = e; who = o; coin = c; } }
        if (!who) break;
        if (who === p) return aimAt(coin.x, coin.y);
        free.splice(free.indexOf(who), 1); left.splice(left.indexOf(coin), 1);
    }
    // Nothing for p: it waits in a quarter of the room of its own, where the next gold may fall.
    const [x, y] = [[4.5, 3.1], [11.5, 3.1], [4.5, 5.9], [11.5, 5.9]][p.i];
    return far(x - p.x, y - p.y) > 0.5 && !danger(state, p, x, y, wit) ? aimAt(x, y) : 0;
}
