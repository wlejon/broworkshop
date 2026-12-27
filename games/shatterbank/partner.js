// partner.js — how the computer finds what to do: it tries deeds, one after another,
// and keeps the row of them after which the bell and the nights to come look best.
import { TILES, CARRY, SHIFT, SMASH, GUARDS, HOLES, ground, reach, act, copy, ring, sum, growth, near, WAGERS, beats } from "./floor.js";
import { BELLS } from "./rules.js";
import { played } from "/lib/together/still.js";

/** Everything that can be done on a floor: [deed, from, to, half]. */
export function deeds(f) {
    const out = [];
    for (let t = 0; t < TILES; t++) if (f.gold[t]) {
        for (const to of reach(f, CARRY, t)) { out.push([CARRY, t, to, 0]); if (f.gold[t] > 7) out.push([CARRY, t, to, 1]); }
        if (growth(f.gold[t])) for (const g of f.guards) if (near(t, g.at) === 1) out.push([SMASH, t, g.at, 0]);
    }
    for (const g of f.guards) for (const to of reach(f, SHIFT, g.at)) out.push([SHIFT, g.at, to, 0]);
    return out;
}
/** What a floor is worth with `left` bells after this one: the gold after the bell, and growth for as long as it will serve. */
export function value(f, left) {
    const g = ring(copy(f)), { heavy, most } = ground(f), grown = f.guards.reduce((a, o) => a + (GUARDS[o.kind].hits ? 1 : 0.7) * o.grown, 0);
    // (What the floor's wager would bring as it stands: a blow stays, a pile and a whole floor have to last to its end.)
    const a = f.aim, bet = !a || !beats(a.kind, WAGERS[a.kind].of(g), a.rival ?? (WAGERS[a.kind].fewer ? 99 : 0)) ? 0 : 0.7 * a.prize / (a.kind ? 1 + left % 4 : 1);
    // (Gold on a tile that is nearly through, or too tall to stay, is half gone.)
    return bet + sum(g) - (sum(g) < 6 ? 12 : 0) + Math.min(3, 0.4 * left) * grown - (left ? g.gold.reduce((a, n, t) => a + (n > most ? 0.3 * n : n > heavy && g.cracks[t] === HOLES - 1 ? 0.2 * n : 0), 0) : 0);
}
/** The deeds, up to `hands` of them, that the computer would do; `wit` 0 to 1 is how many it looks at. `first`: no more than so many are worked out; `held`: tiles it leaves alone; `pick`: which deeds it looks at, 0 to 1 for each. */
export function plan(f, hands, left, wit, draw, { smashes = true, first = hands, held = [], pick = draw } = {}) {
    const out = [];
    let now = copy(f), best = value(now, left);
    for (let k = 0; k < Math.min(hands, first); k++) {
        let found = null, most = best + 0.4;
        // (No more than so many looks at a time: it thinks while a picture is drawn.)
        const all = deeds(now).filter((w) => (smashes || w[0] !== SMASH) && !held.includes(w[1]) && !held.includes(w[2])), looks = Math.round(16 + 60 * wit), ways = all.filter((w) => pick(w) * all.length < looks);
        for (const w of ways) {
            const g = copy(now);
            if (!act(g, ...w)) continue;
            const v = value(g, left);
            if (v > most) { most = v; found = w; }
        }
        // (Two that only pay together: carry, then smash.)
        if (wit > 0.4 && smashes) for (const w of ways) if (w[0] === CARRY && k + 1 < hands && now.guards.some((o) => near(o.at, w[2]) === 1)) {
            const g = copy(now); if (!act(g, ...w)) continue;
            const o = g.guards.find((q) => near(q.at, w[2]) === 1);
            if (!growth(g.gold[w[2]])) continue;
            act(g, SMASH, w[2], o.at);
            const v = value(g, left);
            if (v > most) { most = v; found = w; }
        }
        if (!found) break;
        act(now, ...found); out.push(found); best = Math.max(best, value(now, left));
    }
    return out;
}
/**
 * What computer player p will do on floor f, once people are done. It follows from
 * the floor and the night's own luck alone, so that a page can show it beforehand.
 */
export function ahead(s, f) {
    // (As rules.js has them do it: one after another, each on what the one before has left.)
    const g = copy(f), mates = s.players.filter((p) => p.on && played(p) && !p.done).map((p) => {
        const words = [];
        for (let hands = p.hands, w; hands > 0 && (w = meant(s, g, p, hands)); hands--) { const [deed, from, to] = w, n = g.gold[from]; act(g, ...w); words.push({ deed, from, to, n }); }
        return { i: p.i, words };
    });
    const show = [], before = copy(g), after = ring(g, (e) => show.push(e));
    return { mates, before, after, show };
}
/** The next thing one partner does, with so many `hands` left; nothing when it sees nothing better. */
export function meant(s, f, p, hands) {
    // (What it looks at hangs on the deed itself, so that it does not think of something else whenever a person moves a coin.)
    const pick = (w) => { let x = s.luck ^ Math.imul(p.i * 5 + hands + 1, 40503); for (const v of w) { x = Math.imul(x ^ (v + 1), 1540483477); x ^= x >>> 15; } return (x >>> 0) / 4294967296; };
    // (To give everybody's gold away for a guard is for people to decide.)
    return plan(f, hands, BELLS - s.bell, s.wit, null, { smashes: !s.players.some((o) => o.on && !o.computer), first: 1, held: s.held, pick })[0];
}
