// partner.js — what a computer player does: one thing at a time, as a person would, from
// what lies open. It knows who is expected tonight, and not how the night will end.
import { COLS, PLOTS, STALLS, GUESTS, CHARMS, POWER, TABLE, worth } from "./stalls.js";
import { wants, along } from "./street.js";
import { DAY, NIGHT, CHARM, OPS, PLACE, FRESH, ON_STREET, BENCH, owned, placed, lies, order, streetOf, copies, whyNot, spotOf, bunFills } from "./rules.js";

/** Chance that uses up nothing of the state's own: the same for the same moment. */
const odd = (s, p, k = 0) => { let x = Math.imul((s.night * 64 + p.think * 4 + p.i + 1) ^ s.runs * 7919 ^ k * 104729, 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
/** Frames between two things it does by day. */
const SLOW = 34;

/** How filling a stall is by itself, a second. */
const strength = (o) => { const k = STALLS[o.kind]; return k.food * POWER[o.level] * (1 + (o.grown || 0)) * 60 / k.every * (k.all ? 1.9 : 1) * (k.reach < 0.8 ? 0.6 : 0.8 + 0.12 * k.reach) + (k.helps ? 5 * POWER[o.level] : 0) + (k.slows ? 5 : 0) + (k.opens ? 5 : 0) + (k.back ? 6 * o.level : 0); };
/** How much of the night craves each taste. */
const cravings = (s) => { const c = [0, 0, 0, 0]; let all = 0; for (const g of s.tonight) { const n = GUESTS[g.kind].need; c[g.craves] += n; all += n; } return c.map((n) => n / all); };
/** What a street full of stalls is worth tonight, as far as p's own and their neighbours go. */
function value(s, p, stalls, craves) {
    let v = 0;
    for (const o of stalls) {
        const w = worth(stalls, o, s.players[o.owner].charms), k = STALLS[o.kind];
        // (What it would reach beyond the ends of the street is wasted.)
        const cols = streetOf(s, p).parts * COLS, meets = (Math.min(cols - 0.2, o.col + w.reach) - Math.max(-0.6, o.col - w.reach)) / (2 * w.reach);
        v += strength(o) * meets * (w.food / (k.food * POWER[o.level] * (1 + (o.grown || 0)))) * (k.every / w.every) * (w.table ? TABLE + (2 - TABLE) * craves[k.taste] : 1 + craves[k.taste]);
    }
    return v;
}
/** The one change of places that helps most: [from, to], or null. */
function better(s, p, wit) {
    const st = streetOf(s, p), craves = cravings(s), rest = st.stalls.filter((o) => o.owner !== p.i), mine = Array.from({ length: PLOTS }, (_, n) => lies(s, p, ON_STREET + n)), bench = p.bench, all = [...mine, ...bench];
    const as = (list) => [...rest, ...list.slice(0, PLOTS).map((o, n) => o && { ...o, owner: p.i, col: p.part * COLS + n % COLS, side: Math.floor(n / COLS) }).filter(Boolean)], now = value(s, p, as(all), craves), many = mine.filter(Boolean).length;
    let most = now * 1.01 + 0.5, best = null;
    for (let a = 0; a < all.length; a++) if (all[a]) for (let b = 0; b < PLOTS; b++) {
        if (a === b || (a >= PLOTS && !all[b] && many >= p.places) || (b > a && a < PLOTS && all[b])) continue;
        if (odd(s, p, a * 20 + b) > 0.35 + 0.65 * wit) continue;
        const list = [...all]; [list[a], list[b]] = [list[b], list[a]];
        const v = value(s, p, as(list), craves);
        if (v > most) { most = v; best = [a, b]; }
    }
    const at = (n) => (n < PLOTS ? ON_STREET + n : n - PLOTS);
    return best && best.map(at);
}
/** Which offer it would buy, or -1. */
function buys(s, p) {
    const mine = owned(s, p), low = Math.min(...placed(s, p).map(strength), 99), room = placed(s, p).length < p.places;
    let best = -1, most = 0;
    p.offers.forEach((kind, k) => {
        if (kind < 0 || whyNot(s, p, kind)) return;
        const same = mine.filter((x) => x.o.kind === kind), have = same.reduce((a, x) => a + copies(x.o.level), 0), one = strength({ kind, level: 1 });
        // (What makes a third of something is worth most, then what fills an empty place, then what is better than the worst.)
        const v = (have % 3 === 2 ? 40 : have ? 18 : 0) + (room && p.bench.every((o) => !o) ? 30 : 0) + (one > low ? 12 : 0) + one * 0.4 - (p.bench.filter(Boolean).length > 3 && !have ? 40 : 0);
        if (v > most && v > 16) { most = v; best = k; }
    });
    return best;
}
/** Sells what stands about on the bench for nothing, once it is nearly full. */
function clears(s, p) {
    if (p.bench.filter(Boolean).length < BENCH - 1) return -1;
    const mine = owned(s, p), alone = p.bench.map((o, at) => ({ o, at })).filter(({ o }) => o && o.level === 1 && mine.filter((x) => x.o.kind === o.kind).length < 2).sort((a, b) => strength(a.o) - strength(b.o))[0];
    return alone ? alone.at : -1;
}
const LIKES = ['place', 'brisk', 'twins', 'long', 'rows', 'crave', 'tables', 'purse', 'saver', 'buns', 'fresh', 'lamp'];

/** One frame of a computer player. */
export function act(s, p) {
    const wit = s.wit / 100;
    if (s.phase === CHARM) { p.pick = p.choice.map((k, n) => [LIKES.indexOf(CHARMS[k].id) + 5 * odd(s, p, n), n]).sort((a, b) => a[0] - b[0])[0]?.[1] ?? -1; return; }
    if (s.phase === NIGHT) { throws(s, p, wit); return; }
    if (s.phase !== DAY || s.t % SLOW !== (p.i * 9) % SLOW) return;
    p.think++;
    const st = streetOf(s, p), trouble = s.night > 1 && st.last && st.last.hungry > 0, late = s.night > 11, mine = placed(s, p).length;
    // It saves up to a next ten, unless somebody went hungry last night or the festival nears its end.
    const keeps = wit < 0.4 ? 0 : trouble || late ? (late ? 0 : 5) : Math.min(50, 10 * Math.floor(p.coins / 10)), may = (n) => p.coins - n >= keeps || (mine < p.places && p.bench.every((o) => !o));
    const k = buys(s, p); if (k >= 0 && (may(STALLS[p.offers[k]].cost) || p.think < 3 + wit * 3)) { order(s, p, [OPS.BUY, k]); return; }
    const cost = PLACE[p.places]; if (cost && p.coins >= cost && (p.coins - cost >= keeps - 10 || trouble) && p.bench.some(Boolean)) { order(s, p, [OPS.PLACE]); return; }
    const sell = clears(s, p); if (sell >= 0) { order(s, p, [OPS.SELL, sell]); return; }
    const go = p.think < 40 && better(s, p, wit); if (go) { order(s, p, [OPS.MOVE, ...go]); return; }
    if (p.think < 24 && (p.free || (p.coins - FRESH >= keeps && p.coins >= FRESH + 3))) { order(s, p, [OPS.FRESH]); return; }
    // For tomorrow it orders what would complete three of its best.
    if (wit > 0.4 && p.order < 0) { const mine = owned(s, p), best = mine.filter((x) => x.o.level < 3).sort((a, b) => (count(mine, b.o.kind) % 3 - count(mine, a.o.kind) % 3) * 30 + strength(b.o) - strength(a.o))[0]; if (best) order(s, p, [OPS.ORDER, best.o.kind]); }
    p.done = true;
}
const count = (mine, kind) => mine.filter((x) => x.o.kind === kind).reduce((a, x) => a + copies(x.o.level), 0);
/** By night it throws its buns at whoever is about to get to the lanterns and needs little more. */
function throws(s, p, wit) {
    if (!p.buns || (s.t + p.i * 13) % 45) return;
    const st = streetOf(s, p), end = st.parts * COLS, fills = bunFills(s, p), near = st.guests.filter((q) => !q.home && !q.gone && !q.turns && along(st, q) > end - 1.3 && wants(q) < fills * p.buns * 1.2).sort((a, b) => wants(a) - wants(b))[0];
    if (near) { if (odd(s, p, s.t) < 0.3 + 0.7 * wit) order(s, p, [OPS.BUN, near.id]); return; }
    // (Or at a great guest among others, so that the stalls serve that one first.)
    const great = wit > 0.5 && st.guests.find((q) => GUESTS[q.kind].great && !q.home && !q.gone && !(q.called > st.t) && along(st, q) > 0.5 && along(st, q) < end - 1);
    if (great && st.guests.length > 2) order(s, p, [OPS.BUN, great.id]);
}
export { spotOf };
