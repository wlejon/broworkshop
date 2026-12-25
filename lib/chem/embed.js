// lib/chem/embed.js: one graph laid on another, atom on atom and bond on bond.

/**
 * Every way to lay graph `a` on graph `b`, both given as lists of neighbours by node: `take(map)` gets map[node of a] = node of b,
 * and ends the search by returning true. `fits(i, j)` says whether node i may lie on node j, `joined(i, k, j, l)` whether the
 * bond i-k may lie on j-l. Returns whether `take` ended it.
 */
export function embed(a, b, { fits = () => true, joined = () => true } = {}, take) {
    const n = a.length;
    if (n !== b.length || !n) return false;
    const order = [], from = [], seen = new Set();
    for (let r = 0; r < n; r++) {
        if (seen.has(r)) continue;
        seen.add(r); order.push(r); from.push(-1);
        for (let k = order.length - 1; k < order.length; k++) for (const j of a[order[k]]) if (!seen.has(j)) { seen.add(j); order.push(j); from.push(order[k]); }
    }
    const map = new Array(n).fill(-1), used = new Array(n).fill(false), all = b.map((_, i) => i);
    let effort = 200000;
    const go = (k) => {
        if (k === n) return take(map.slice()) === true;
        const p = order[k];
        for (const c of from[k] < 0 ? all : b[map[from[k]]]) {
            if (used[c] || a[p].length !== b[c].length || !fits(p, c)) continue;
            if (!a[p].every((q) => map[q] < 0 || (b[c].includes(map[q]) && joined(p, q, c, map[q])))) continue;
            if (effort-- <= 0) return false;
            map[p] = c; used[c] = true;
            if (go(k + 1)) return true;
            map[p] = -1; used[c] = false;
        }
        return false;
    };
    return go(0);
}

/** Whether the order of q is an odd number of swaps away from that of p; both hold the same things. */
export function odd(p, q) {
    const l = q.slice();
    let swaps = 0;
    p.forEach((x, i) => { if (l[i] === x) return; const j = l.indexOf(x, i); [l[i], l[j]] = [l[j], l[i]]; swaps++; });
    return swaps % 2 === 1;
}
