// sets.js — the pieces and which of them make a circuit.
//
// The pieces are lib/together's table.js's: four colours, here kinds, the
// numbers 1 to 9, two of each. A circuit is what a set is there: a run (three or
// more numbers in a row, one kind) or a group (three or four of one number, all
// of different kinds).
import { PIECES, NUMBERS, numberOf, colourOf as kindOf } from "/lib/together/table.js";
export { PIECES, NUMBERS, numberOf, kindOf };

export const KINDS = 4;
/** What a kind does on its beat (rules.js). */
export const DRILL = 0, BRACE = 1, LURE = 2, COIL = 3;
export const KIND_NAMES = ['Drill', 'Brace', 'Lure', 'Coil'];
export const pieceOf = (kind, number, copy = 0) => (copy * KINDS + kind) * NUMBERS + number - 1;

/** In the order they lie on a bench: a run by number, a group by kind. */
export const sorted = (ids) => [...ids].sort((a, b) => numberOf(a) - numberOf(b) || a - b);

export function isRun(ids) {
    if (ids.length < 3) return false;
    const s = sorted(ids), kind = kindOf(s[0]);
    for (let i = 1; i < s.length; i++) if (kindOf(s[i]) !== kind || numberOf(s[i]) !== numberOf(s[i - 1]) + 1) return false;
    return true;
}

export function isGroup(ids) {
    if (ids.length < 3 || ids.length > KINDS) return false;
    let seen = 0;
    for (const id of ids) {
        const bit = 1 << kindOf(id);
        if (numberOf(id) !== numberOf(ids[0]) || seen & bit) return false;
        seen |= bit;
    }
    return true;
}

export const isCircuit = (ids) => isRun(ids) || isGroup(ids);

/**
 * Those of `ids` that keep it from being a circuit, as few as can be: what a
 * player is shown when a plan does not hold. All of them when nothing in it is.
 */
export function misfits(ids) {
    if (!ids.length || isCircuit(ids)) return [];
    let best = [];
    const s = sorted(ids);
    for (let kind = 0; kind < KINDS; kind++) {
        let run = [];
        for (let n = 1; n <= NUMBERS + 1; n++) {
            const id = s.find((x) => kindOf(x) === kind && numberOf(x) === n);
            if (id !== undefined) { run.push(id); continue; }
            if (run.length > best.length) best = run;
            run = [];
        }
    }
    for (let n = 1; n <= NUMBERS; n++) {
        const group = [];
        for (const id of s) if (numberOf(id) === n && !group.some((x) => kindOf(x) === kindOf(id))) group.push(id);
        if (group.length > best.length) best = group;
    }
    return ids.filter((id) => !best.includes(id));
}

/**
 * The most of `hand` that can go down together with all of `table`, by any
 * remaking at all, with at most `benches` circuits: { laid, circuits }, or
 * null when even the table cannot be laid. Exact, by going up the numbers and
 * keeping, for every kind, how long the up to two runs through it are (0, 1, 2
 * or 3 and more).
 */
export function best(table, hand, benches = 99) {
    const have = Array.from({ length: NUMBERS + 2 }, () => [0, 0, 0, 0]), must = have.map((r) => [...r]);
    for (const id of table) { have[numberOf(id)][kindOf(id)]++; must[numberOf(id)][kindOf(id)]++; }
    for (const id of hand) have[numberOf(id)][kindOf(id)]++;
    // A state: for each kind a pair (a >= b) of run lengths, 4 bits, and so 16 bits in all.
    let states = new Map([[0, { laid: 0, sets: 0 }]]);
    const GROUPS = [[]];
    for (let m = 1; m < 16; m++) { const g = [0, 1, 2, 3].filter((k) => m >> k & 1); if (g.length >= 3) GROUPS.push(g); }
    for (let n = 1; n <= NUMBERS; n++) {
        const next = new Map();
        for (const [state, { laid, sets }] of states) {
            for (let g1 = 0; g1 < GROUPS.length; g1++) for (let g2 = g1; g2 < GROUPS.length; g2++) {
                const used = [0, 0, 0, 0];
                for (const k of GROUPS[g1]) used[k]++;
                for (const k of GROUPS[g2]) used[k]++;
                if (used.some((u, k) => u > have[n][k])) continue;
                const groups = (g1 ? 1 : 0) + (g2 ? 1 : 0);
                // Every kind goes on with its runs by itself.
                let some = [[0, laid + used.reduce((a, b) => a + b, 0), sets + groups]];
                for (let k = 0; k < KINDS && some.length; k++) {
                    const a = state >> (4 * k) & 3, b = state >> (4 * k + 2) & 3, free = have[n][k] - used[k], more = [];
                    for (let r = 0; r <= free; r++) {
                        if (used[k] + r < must[n][k]) continue;
                        // Of r pieces: which of the two runs go on, and which are new. One that ends must be 3 long.
                        const ways = r === 0 ? [[0, 0]] : r === 1 ? [[1, 0], [0, 1]] : [[1, 1]];
                        for (const [ga, gb] of ways) {
                            if ((!ga && a > 0 && a < 3) || (!gb && b > 0 && b < 3)) continue;
                            let na = ga ? Math.min(3, a + 1) : 0, nb = gb ? Math.min(3, b + 1) : 0;
                            const fresh = (ga && a === 0 ? 1 : 0) + (gb && b === 0 ? 1 : 0);
                            if (na < nb) [na, nb] = [nb, na];
                            more.push([na | nb << 2, r, fresh]);
                        }
                    }
                    some = some.flatMap(([s, l, c]) => more.map(([bits, r, fresh]) => [s | bits << (4 * k), l + r, c + fresh]));
                }
                for (const [s, l, c] of some) {
                    if (c > benches) continue;
                    const old = next.get(s);
                    if (!old || l > old.laid || (l === old.laid && c < old.sets)) next.set(s, { laid: l, sets: c });
                }
            }
        }
        states = next;
    }
    let most = null;
    for (const [state, v] of states) {
        let open = false;
        for (let i = 0; i < 8; i++) { const l = state >> (2 * i) & 3; if (l > 0 && l < 3) open = true; }
        if (!open && (!most || v.laid > most.laid)) most = v;
    }
    return most && { laid: most.laid - table.length, circuits: most.sets };
}
