// partner.js — what a partner played by the computer does with its turn: it tries
// walks and deeds on copies of the court, rings the bell there, and takes the way
// after which things stand best. choose(s, p, wit, chance) -> commands.
import { WIDE, MASKS, PUSH, TURN, SWAP, PULL, copy, ring, reach, act, walk, can, approach, stands } from "./court.js";

/** What so many lit lanterns are worth: the fewer are left, the more each. No points make up for one. */
const LANTERNS = [0, 500, 760, 920, 1040];
/** What a court is worth once the bell has rung. */
export function value(c) {
    const { court, log } = ring(c), hearts = (o) => o.masks.reduce((n, m) => n + m.hp, 0);
    let v = LANTERNS[court.lamps.filter((l) => l.lit).length];
    v += 7 * (hearts(c) - hearts(court)) - 7 * hearts(c);
    v += 14 * court.fell * court.fell + 20 * court.struck;
    v -= 40 * court.masks.filter((m) => m.stray).length;
    v -= 16 * log.filter((e) => e.what === 'reel').length;
    return v;
}

/** Every deed p can do from where they stand: [deed, mask, turn]. */
export function deeds(c, p) {
    const out = [];
    for (const m of c.masks) {
        // (What somebody else has said they will see to is theirs.)
        if (c.takes?.some((id, i) => id === m.id && i !== p.i)) continue;
        // (Nor does a partner undo what a person has just done to a mask, or make something else of one they asked something for.)
        if (c.theirs?.includes(m.id) || c.asks?.some((ask, i) => ask && ask[1] === m.id && i !== p.i)) continue;
        if (can(c, p, PUSH, m)) out.push([PUSH, m.id, 1]);
        if (can(c, p, SWAP, m)) out.push([SWAP, m.id, 1]);
        const pull = can(c, p, PULL, m);
        if (pull && pull.d > 1) out.push([PULL, m.id, 1]);
        if (!MASKS[m.kind].hurt || m.kind === 4 || m.kind === 7) continue;
        if (can(c, p, TURN, m)) for (const t of m.kind === 6 ? [1] : [1, 2, 3]) out.push([TURN, m.id, t]);
    }
    return out;
}

/** The best that can be done in one turn, looked for deed by deed with the `wide` best kept. */
export function search(c, p, wide, skip = () => false) {
    // (`cost`: a little for every step and deed of the whole way, so that of two ways to the same the shorter is taken.)
    let beam = [{ c: copy(c), words: [], cost: 0, v: value(c) }], best = beam[0];
    const looks = (from) => {
        const out = [], me = from.c.players[p.i];
        for (const [k, d] of reach(from.c, me)) {
            const x = k % WIDE, y = (k - x) / WIDE, there = copy(from.c), who = there.players[p.i], words = d ? [...from.words, [1, x, y]] : from.words, cost = from.cost + 0.2 * d;
            who.x = x; who.y = y; who.steps -= d;
            if (d && !skip()) out.push({ c: there, words, cost, v: value(there) - cost });
            for (const [deed, id, turn] of deeds(there, who)) {
                if (skip()) continue;
                const after = copy(there);
                if (act(after, after.players[p.i], deed, id, turn)) out.push({ c: after, words: [...words, [2, deed, id, turn]], cost: cost + 0.5, v: value(after) - cost - 0.5 });
            }
        }
        return out;
    };
    for (let round = 0; round <= c.players[p.i].deeds; round++) {
        const next = beam.flatMap(looks).sort((a, b) => b.v - a.v);
        if (!next.length) break;
        if (next[0].v > best.v) best = next[0];
        beam = next.filter((n) => n.words.at(-1)[0] === 2).slice(0, wide);
    }
    return best;
}

/** `wit` 0 to 1: how much it overlooks, and how far it thinks. */
export function choose(s, p, wit, chance) {
    const miss = Math.round(70 * (1 - wit)), there = copy(s), me = there.players[p.i], first = [];
    // What a person has asked for comes first, if it can still be done and nobody has done it.
    for (const ask of s.asks || []) {
        if (!ask) continue;
        const [deed, id, turn, saw, f] = ask, m = there.masks.find((o) => o.id === id && stands(o) === saw), to = m && approach(there, me, deed, m, deed === PUSH ? f : -1);
        if (!to) continue;
        if (to.steps) { walk(there, me, to.x, to.y); first.push([1, to.x, to.y]); }
        act(there, me, deed, id, turn); first.push([2, deed, id, turn]);
    }
    const wide = wit > 0.8 ? 5 : wit > 0.4 ? 2 : 1, skip = () => miss > 0 && chance(100) < miss, asked = search(there, me, wide, skip);
    if (!first.length) return asked.words;
    // (But no lantern is given up for it that would burn on if the partner did as it thinks best.)
    const own = search(copy(s), s.players[p.i], wide, skip), lit = (c) => ring(c).court.lamps.filter((l) => l.lit).length;
    return lit(own.c) > lit(asked.c) ? own.words : [...first, ...asked.words];
}