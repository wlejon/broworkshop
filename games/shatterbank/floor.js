// floor.js — the floor of Shatterbank and what happens on it when the bell rings:
// piles of gold, guards, cracks, and thieves who go for the tallest pile. Plain
// data and whole numbers only, so that every computer comes to the same end.
export const WIDE = 9, DEEP = 7, TILES = WIDE * DEEP;
export const xOf = (t) => t % WIDE, yOf = (t) => (t - t % WIDE) / WIDE, tileAt = (x, y) => (x < 0 || y < 0 || x >= WIDE || y >= DEEP ? -1 : y * WIDE + x);
/**
 * What lies on a tile weighs on it: more than `heavy`, and it cracks at every bell; more than `most`, and it breaks. With HOLES cracks it
 * is gone, and what was on it. Each of the three floors bears more than the one before (`f.ground`, 0 to 2): the gold has grown, and
 * is to lie in a few tall piles worth a fight, not in many small ones worth a broom.
 */
export const GROUNDS = [{ name: 'wood', heavy: 9, most: 24 }, { name: 'marble', heavy: 12, most: 30 }, { name: 'granite', heavy: 16, most: 40 }], HOLES = 3;
export const ground = (f) => GROUNDS[f.ground || 0];

/** Guards: `reach` in tiles, any way; `every` so many steps they strike; how hard at growth 0. */
export const THROWER = 0, HAMMER = 1, BELL = 2, MIRROR = 3;
export const GUARDS = [
    { name: 'Thrower', reach: 2, every: 1, hits: 1, says: 'hits the first thief within two tiles, at every step' },
    { name: 'Hammer', reach: 1, every: 2, hits: 2, all: true, twice: true, says: 'hits every thief beside it, at every second step, and grows twice as fast' },
    { name: 'Bell', reach: 2, every: 2, hits: 1, all: true, slows: true, says: 'thieves within two tiles go half as fast' },
    { name: 'Mirror', reach: 1, every: 0, hits: 0, says: 'guards beside it hit harder by all of its growth' },
];
/** Thieves: hearts, tiles a step, how much they carry, what they go for. */
export const SNEAK = 0, SWIFT = 1, BRUTE = 2, MAGPIE = 3, TOLL = 4;
export const THIEVES = [
    { name: 'Sneak', hearts: 3, pace: 1, sack: 4, drops: 2, says: 'goes for the tallest pile' },
    { name: 'Swift', hearts: 2, pace: 2, sack: 3, drops: 2, says: 'goes for the tallest pile, two tiles at a step' },
    { name: 'Brute', hearts: 8, pace: 1, sack: 9, drops: 4, cracks: true, says: 'goes for the tallest pile, and the floor cracks where it takes it' },
    { name: 'Magpie', hearts: 3, pace: 1, sack: 5, drops: 3, near: true, says: 'goes for the nearest pile' },
    { name: 'The Toll', hearts: 20, pace: 1, sack: 40, drops: 12, cracks: true, great: true, says: 'takes a whole pile at once' },
];

const apart = (a, b) => Math.max(Math.abs(xOf(a) - xOf(b)), Math.abs(yOf(a) - yOf(b)));
const BESIDE = Array.from({ length: TILES }, (_, t) => { const x = xOf(t), y = yOf(t); return [tileAt(x, y - 1), tileAt(x + 1, y), tileAt(x, y + 1), tileAt(x - 1, y)].filter((n) => n >= 0); }), beside = (t) => BESIDE[t];
export const near = apart, around = beside;

/** While a bell rings no guard moves: the ways found so far on that floor, until a tile breaks. (Beside the state, as they follow from it.) */
let known = null;
/** How many steps it is from every tile to `to` over the floor, round holes and guards; -1 where no way leads. */
export function ways(f, to) {
    if (known && known.has(to)) return known.get(to);
    const far = new Array(TILES).fill(-1), next = [to], shut = f.cracks.map((c) => c >= HOLES);
    for (const g of f.guards) shut[g.at] = true;
    far[to] = 0;
    for (let k = 0; k < next.length; k++) { const from = BESIDE[next[k]], d = far[next[k]] + 1; for (let i = 0; i < from.length; i++) { const n = from[i]; if (far[n] < 0 && !shut[n]) { far[n] = d; next.push(n); } } }
    if (known) known.set(to, far);
    return far;
}
/** The pile a thief goes for from where it is, or -1. */
export function wants(f, thief) {
    const { near: nearest } = THIEVES[thief.kind], far = ways(f, thief.at);
    let best = -1;
    for (let t = 0; t < TILES; t++) {
        if (!f.gold[t] || far[t] < 0) continue;
        if (best < 0 || (nearest ? far[t] < far[best] || (far[t] === far[best] && f.gold[t] > f.gold[best]) : f.gold[t] > f.gold[best] || (f.gold[t] === f.gold[best] && far[t] < far[best]))) best = t;
    }
    return best;
}
/** What a pile bears at every bell: little when small, much when tall. */
export const interest = (n) => Math.floor(n * n / 90);
/** What a guard grows by when so much is smashed beside it at one go. */
export const growth = (n) => (n < 4 ? 0 : n < 8 ? 1 : n < 12 ? 3 : n < 16 ? 5 : 8 + 3 * Math.floor((n - 16) / 4));
/** By how much more a guard of this kind then hits. */
export const gain = (kind, n) => growth(n) * (GUARDS[kind].twice ? 2 : 1);

export const copy = (f) => ({ ...f, gold: [...f.gold], cracks: [...f.cracks], guards: f.guards.map((g) => ({ ...g })), thieves: f.thieves.map((t) => ({ ...t })) });
export const sum = (f) => f.gold.reduce((a, b) => a + b, 0);
/** What two houses wager on, a floor at a time: what counts, once the floor's last bell has rung. None of it takes anything from anybody. */
export const WAGERS = [
    { name: 'the greatest blow', says: 'most gold smashed into a guard at one go', of: (f) => f.blow || 0 },
    { name: 'the tallest pile', says: 'when this floor is over', of: (f) => Math.max(...f.gold) },
    { name: 'the fewest cracks', says: 'when this floor is over; a hole is three', of: (f) => f.cracks.reduce((a, c) => a + Math.min(HOLES, c), 0), fewer: true },
];
/** Whether a is better than b in wager `kind`. */
export const beats = (kind, a, b) => (WAGERS[kind].fewer ? a < b : a > b);
const spill = (f, t, n) => { if (f.cracks[t] < HOLES) f.gold[t] += n; else f.lost += n; };
/** A crack more; what lies on a tile that breaks falls, and a guard on it steps aside if it can. */
function crack(f, t, tell) {
    if (f.cracks[t] >= HOLES) return;
    f.cracks[t]++;
    tell({ what: 'crack', at: t, n: f.cracks[t] });
    if (f.cracks[t] < HOLES) return;
    if (known) known.clear();
    if (f.gold[t]) { f.lost += f.gold[t]; tell({ what: 'fell', at: t, n: f.gold[t] }); f.gold[t] = 0; }
}
export { crack };

/** How hard guard g hits: its own growth, and that of the mirrors beside it. */
export const force = (f, g) => GUARDS[g.kind].hits + (g.kind === MIRROR ? 0 : (g.grown + f.guards.reduce((a, m) => a + (m.kind === MIRROR && apart(m.at, g.at) <= 1 ? 1 + m.grown : 0), 0)) * (GUARDS[g.kind].twice ? 2 : 1));

/**
 * The bell: thieves come in, one step after another, take what they can and make
 * for the door they came by; guards strike after each step. Changes `f`, and
 * calls tell() with what happens, `step` by step. A thief that falls drops what it
 * has, and a little of its own, where it falls.
 */
export function ring(f, tell = () => {}) {
    f.lost = 0; f.stolen = 0; f.felled = 0; known = new Map();
    for (const t of f.thieves) Object.assign(t, { sack: 0, on: false, gone: false, home: false });
    for (let step = 1; step <= 60 && f.thieves.some((t) => !t.gone); step++) {
        const say = (e) => tell({ step, ...e }), bells = f.guards.filter((g) => GUARDS[g.kind].slows);
        f.thieves.forEach((t, i) => {
            if (t.gone || step <= t.late) return;
            if (!t.on) { t.on = true; t.at = t.door; say({ what: 'in', i, at: t.at }); return; }
            if (step % 2 && bells.some((g) => apart(g.at, t.at) <= GUARDS[g.kind].reach)) return;
            for (let k = 0; k < THIEVES[t.kind].pace && !t.gone; k++) go(f, t, i, say);
        });
        for (const g of f.guards) {
            const { reach, every, all } = GUARDS[g.kind];
            if (!every || step % every) continue;
            const hit = f.thieves.filter((t) => t.on && !t.gone && apart(t.at, g.at) <= reach);
            for (const t of all ? hit : hit.slice(0, 1)) {
                const n = force(f, g);
                t.hearts -= n; say({ what: 'hit', by: g.at, i: f.thieves.indexOf(t), at: t.at, n });
                if (t.hearts > 0) continue;
                t.gone = true; f.felled++;
                const drop = t.sack + THIEVES[t.kind].drops;
                spill(f, t.at, drop); say({ what: 'down', i: f.thieves.indexOf(t), at: t.at, n: drop });
            }
        }
    }
    // What is left bears its interest, and what is too heavy cracks its tile.
    f.bears = 0; known = null; const { heavy, most } = ground(f);
    for (let t = 0; t < TILES; t++) if (f.gold[t]) {
        const had = f.gold[t], n = interest(had);
        if (had > heavy) for (let k = had > most ? HOLES : 1; k > 0; k--) crack(f, t, (e) => tell({ step: 99, ...e }));
        if (!f.gold[t] || !n) continue;
        f.bears += n; f.gold[t] += n;
        tell({ step: 99, what: 'bears', at: t, n });
    }
    f.thieves = [];
    return f;
}
function go(f, t, i, say) {
    const to = t.home ? t.door : wants(f, t);
    // (With nothing to get, or no way to it, it turns round.)
    if (to < 0) { if (t.home) { t.gone = true; return; } t.home = true; return; }
    const far = ways(f, to);
    if (t.at !== to) {
        const [n] = beside(t.at).filter((b) => far[b] >= 0 && far[b] < (far[t.at] < 0 ? 99 : far[t.at])).sort((a, b) => far[a] - far[b] || a - b);
        if (n === undefined) { t.gone = true; f.stolen += t.sack; say({ what: 'out', i, n: t.sack }); return; }
        t.at = n; say({ what: 'step', i, at: n });
    }
    if (t.at !== to) return;
    if (t.home) { t.gone = true; f.stolen += t.sack; say({ what: 'out', i, n: t.sack }); return; }
    const n = Math.min(THIEVES[t.kind].sack, f.gold[t.at]);
    t.sack += n; f.gold[t.at] -= n; t.home = true; say({ what: 'take', i, at: t.at, n });
    if (THIEVES[t.kind].cracks) crack(f, t.at, say);
}

// --- what one can do -------------------------------------------------------------------

export const CARRY = 1, SHIFT = 2, SMASH = 3;
/** How far a pile is carried and a guard goes, in steps. */
export const FAR = [0, 3, 3];
/** Every tile that a pile (CARRY) or a guard (SHIFT) at `from` can go to. */
export function reach(f, deed, from) {
    const far = ways(f, from), out = [];
    for (let t = 0; t < TILES; t++) if (t !== from && far[t] > 0 && far[t] <= FAR[deed] && !f.thieves.some((q) => q.door === t) && (deed === CARRY || !f.gold[t])) out.push(t);
    return out;
}
/** Does one thing; false, and nothing changed, when it cannot be done. `half`: only half of the pile is carried. */
export function act(f, deed, from, to, half = false) {
    if (deed === CARRY) {
        if (!f.gold[from] || !reach(f, CARRY, from).includes(to)) return false;
        const n = half ? Math.floor(f.gold[from] / 2) : f.gold[from];
        if (!n) return false;
        f.gold[from] -= n; f.gold[to] += n;
        return true;
    }
    const g = f.guards.find((o) => o.at === (deed === SHIFT ? from : to));
    if (!g) return false;
    if (deed === SHIFT) { if (!reach(f, SHIFT, from).includes(to)) return false; g.at = to; return true; }
    if (deed !== SMASH || apart(from, to) !== 1 || !growth(f.gold[from])) return false;
    // The pile bursts into the guard beside it, and the tile takes the blow: the bigger, the harder.
    const n = f.gold[from];
    g.grown += growth(n); f.gold[from] = 0; f.blow = Math.max(f.blow || 0, n);
    for (let k = n >= 12 ? HOLES : 1; k > 0; k--) crack(f, from, () => {});
    return true;
}
