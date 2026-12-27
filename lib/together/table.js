// table.js — pieces on a table that belong to everybody.
//
// A piece has a number, 1 to 9, and one of four colours; there are two of each.
// A set is a run (three or more numbers in a row, one colour) or a group (three
// or four of one number, all of different colours). Whoever wants to lay
// something down may take any sets apart and make others of them, as long as
// everything they touched is in a set again afterwards. A plan lands whole or
// not at all, so the table is never broken.
//
// No clock, no chance, no DOM: the same calls give the same table everywhere.

export const NUMBERS = 9, COLOURS = 4, COPIES = 2, PIECES = NUMBERS * COLOURS * COPIES;
export const numberOf = (id) => id % NUMBERS + 1;
export const colourOf = (id) => Math.floor(id / NUMBERS) % COLOURS;
const kindIndex = (id) => id % (NUMBERS * COLOURS);

const byNumber = (a, b) => numberOf(a) - numberOf(b) || colourOf(a) - colourOf(b) || a - b;
export const sorted = (ids) => [...ids].sort(byNumber);

/** 'run', 'group' or '' for what is no set. */
export function kindOf(ids) {
    if (ids.length < 3) return '';
    const s = sorted(ids), n = numberOf(s[0]), c = colourOf(s[0]);
    if (s.every((id, i) => colourOf(id) === c && numberOf(id) === n + i)) return 'run';
    if (s.length <= COLOURS && s.every((id) => numberOf(id) === n) && new Set(s.map(colourOf)).size === s.length) return 'group';
    return '';
}

/** The pieces without which the rest would be a set: what to point at when it is none. */
export function strays(ids) {
    if (kindOf(ids) || ids.length < 4) return [];
    const one = ids.filter((id) => kindOf(ids.filter((o) => o !== id)));
    return one.length ? [one[0]] : [];
}

/** What is left of a set when pieces are taken out: a run falls into its stretches. */
export function remains(ids, without) {
    const left = sorted(ids.filter((id) => !without.has(id)));
    if (left.length === ids.length || kindOf(ids) !== 'run') return left.length ? [left] : [];
    const out = [];
    for (const id of left) {
        const last = out.at(-1);
        if (last && numberOf(last.at(-1)) + 1 === numberOf(id)) last.push(id); else out.push([id]);
    }
    return out;
}

/**
 * The table as it would be with a plan: the plan's sets, and what those leave of the others.
 * @param {number[][]} table
 * @param {number[][]} plan sets of pieces from the table or a hand
 * @returns {{ ids: number[], from: 'plan'|'left'|'table' }[]}
 */
export function withPlan(table, plan) {
    const claimed = new Set(plan.flat()), out = plan.filter((s) => s.length).map((s) => ({ ids: sorted(s), from: 'plan' }));
    for (const s of table) {
        const rest = remains(s, claimed);
        for (const ids of rest) out.push({ ids, from: ids.length === s.length ? 'table' : 'left' });
    }
    return out;
}

/**
 * Lays a plan down.
 * @param {number[][]} table
 * @param {number[]} hand whose pieces may be used besides the table's
 * @param {number[][]} plan
 * @returns {{ ok: boolean, why?: 'nothing'|'pieces'|'sets', bad?: number[][], table?: number[][], hand?: number[], laid?: number[], moved?: number }}
 *   `bad` are the sets that are none; `laid` came from the hand; `moved` is how many of the table's pieces changed company
 */
export function land(table, hand, plan) {
    const own = new Set(hand), there = new Set(table.flat()), used = plan.flat();
    if (new Set(used).size !== used.length || used.some((id) => !own.has(id) && !there.has(id))) return { ok: false, why: 'pieces' };
    const laid = used.filter((id) => own.has(id));
    if (!laid.length) return { ok: false, why: 'nothing' };
    const after = withPlan(table, plan), bad = after.filter((s) => !kindOf(s.ids)).map((s) => s.ids);
    if (bad.length) return { ok: false, why: 'sets', bad };
    const next = after.map((s) => s.ids);
    return { ok: true, table: next, hand: hand.filter((id) => !laid.includes(id)), laid, moved: moved(table, next) };
}

/** How many pieces of `before` have left the set most of their company stayed in. */
export function moved(before, after) {
    const was = new Map(), taken = new Set();
    before.forEach((s, i) => { for (const id of s) was.set(id, i); });
    const pairs = [];
    after.forEach((s, j) => {
        const n = new Map();
        for (const id of s) if (was.has(id)) n.set(was.get(id), (n.get(was.get(id)) || 0) + 1);
        for (const [i, k] of n) pairs.push([k, i, j]);
    });
    pairs.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
    let stayed = 0;
    const home = new Set();
    for (const [k, i, j] of pairs) if (!taken.has(i) && !home.has(j)) { taken.add(i); home.add(j); stayed += k; }
    return was.size - stayed;
}

/**
 * Every piece in a set, or null when that cannot be. Of several ways, one that
 * leaves the most of `like` as it is, among the first `most` found.
 * @param {number[]} ids
 * @param {{ like?: number[][], most?: number, score?: (sets: number[][]) => number }} [o]
 *   `score`: takes the one with the highest instead
 */
export function arrange(ids, { like = [], most = 24, score = null } = {}) {
    const left = Array.from({ length: NUMBERS * COLOURS }, () => []);
    for (const id of sorted(ids).reverse()) left[kindIndex(id)].push(id);
    const dead = new Set(), sets = [], found = [];
    const key = () => { let k = ''; for (const l of left) k += l.length; return k; };
    const at = (n, c) => left[c * NUMBERS + n];
    function go() {
        let n = 0, c = 0;
        search: for (n = 0; n < NUMBERS; n++) for (c = 0; c < COLOURS; c++) if (at(n, c).length) break search;
        if (n === NUMBERS) { found.push(sets.map((s) => [...s])); return true; }
        const k = key();
        if (dead.has(k)) return false;
        let any = false;
        const with_ = (piles) => {
            const set = piles.map((p) => p.pop());
            sets.push(set);
            if (go()) any = true;
            sets.pop();
            piles.forEach((p, i) => p.push(set[i]));
        };
        for (const long of [5, 4, 3]) {
            const piles = [];
            for (let i = 0; i < long && n + i < NUMBERS && at(n + i, c).length; i++) piles.push(at(n + i, c));
            if (piles.length === long) with_(piles);
            if (found.length >= most) return true;
        }
        const others = [];
        for (let o = c + 1; o < COLOURS; o++) if (at(n, o).length) others.push(at(n, o));
        if (others.length === 3) with_([at(n, c), ...others]);
        for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) {
            if (found.length >= most) return true;
            with_([at(n, c), others[a], others[b]]);
        }
        if (!any) dead.add(k);
        return any;
    }
    go();
    let best = null, least = Infinity;
    for (const f of found) { const m = score ? -score(f) : like.length ? moved(like, f) : 0; if (m < least) { least = m; best = f; } }
    return best && best.map(sorted);
}

/** Whether two pieces can ever stand in one set. */
const near = (a, b) => (numberOf(a) === numberOf(b) ? colourOf(a) !== colourOf(b) : colourOf(a) === colourOf(b) && Math.abs(numberOf(a) - numberOf(b)) <= 2);

/**
 * A plan that gets pieces out of a hand, taking no more than `deep` sets apart; the
 * easiest first. Null when there is none.
 * @param {number[][]} table
 * @param {number[]} hand
 * @param {{ deep?: number, tries?: number }} [o] `tries`: the most arrangements looked at
 * @returns {{ plan: number[][], laid: number[], deep: number, moved: number }|null}
 */
export function find(table, hand, { deep = 3, tries = 1500 } = {}) {
    const bunches = [];
    const h = sorted(hand).reverse();
    for (let a = 0; a < h.length; a++) for (let b = a + 1; b < h.length; b++) for (let c = b + 1; c < h.length; c++)
        if (kindOf([h[a], h[b], h[c]])) bunches.push([h[a], h[b], h[c]]);
    if (bunches.length) return { plan: [bunches[0]], laid: bunches[0], deep: 0, moved: 0 };
    const few = h.map((id) => [id]);
    for (let a = 0; a < h.length; a++) for (let b = a + 1; b < h.length; b++) if (near(h[a], h[b])) few.push([h[a], h[b]]);
    for (let d = 1; d <= deep; d++) {
        for (const some of few) {
            const touch = table.map((s, i) => i).filter((i) => table[i].some((t) => some.some((id) => near(t, id))));
            const pick = (chosen, from, list) => {
                if (chosen.length === d) {
                    if (tries-- <= 0) return null;
                    const sets = chosen.map((i) => table[i]), done = arrange([...some, ...sets.flat()], { like: sets });
                    return done && { plan: done, laid: some, deep: d, moved: moved(sets, done) };
                }
                for (let k = from; k < list.length; k++) {
                    const next = [...chosen, list[k]];
                    // What is chosen besides has to have to do with what is chosen already.
                    const wider = chosen.length + 1 < d ? table.map((s, i) => i).filter((i) => !next.includes(i) && table[i].some((t) => next.some((j) => table[j].some((o) => near(o, t))))) : list;
                    const got = pick(next, chosen.length + 1 < d ? 0 : k + 1, wider);
                    if (got || tries <= 0) return got;
                }
                return null;
            };
            const got = pick([], 0, touch);
            if (got) return got;
            if (tries <= 0) return null;
        }
    }
    return null;
}

// --- sets that stand somewhere ---------------------------------------------------------------
//
// Where a set stands can matter: which stretch of a wall it holds up, say. There a
// table is a list of `{ place, ids }`, a place being any whole number from 0 to 254
// and holding one set at the most.

/**
 * land() for sets with places. A plan is a list of `{ place, ids }` too, and says
 * what shall stand there afterwards; what it takes elsewhere is taken away there.
 * Nothing of the hand has to be laid: a set may just be moved or remade.
 * @returns {{ ok: boolean, why?: 'nothing'|'pieces'|'sets'|'place', bad?: { place: number, ids: number[] }[],
 *   spots?: { place: number, ids: number[] }[], hand?: number[], laid?: number[], moved?: number }}
 *   `moved`: how many pieces of the table stand in another place than before
 */
export function landAt(spots, hand, plan) {
    const own = new Set(hand), was = new Map(spots.flatMap((s) => s.ids.map((id) => [id, s.place])));
    const used = plan.flatMap((s) => s.ids), named = new Set(plan.map((s) => s.place));
    if (new Set(used).size !== used.length || used.some((id) => !own.has(id) && !was.has(id))) return { ok: false, why: 'pieces' };
    if (named.size !== plan.length) return { ok: false, why: 'place' };
    const claimed = new Set(used), after = plan.map((s) => ({ place: s.place, ids: sorted(s.ids) })), lost = [];
    for (const s of spots) {
        const left = s.ids.filter((id) => !claimed.has(id));
        if (!left.length) continue;
        // A piece nobody speaks for, in a place where something else shall stand.
        if (named.has(s.place)) lost.push({ place: s.place, ids: left }); else after.push({ place: s.place, ids: sorted(left) });
    }
    if (lost.length) return { ok: false, why: 'place', bad: lost };
    const bad = after.filter((s) => s.ids.length && !kindOf(s.ids));
    if (bad.length) return { ok: false, why: 'sets', bad };
    const next = after.filter((s) => s.ids.length).sort((a, b) => a.place - b.place), laid = used.filter((id) => own.has(id));
    const away = next.reduce((n, s) => n + s.ids.filter((id) => was.has(id) && was.get(id) !== s.place).length, 0);
    if (!laid.length && !away) return { ok: false, why: 'nothing' };
    return { ok: true, spots: next, hand: hand.filter((id) => !laid.includes(id)), laid, moved: away };
}
