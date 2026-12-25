// lib/diagram/channel.js — the space between two layers, where edges change
// their place: each gets a level of its own to run across on, chosen so that
// none lies on another and as few as can be cross.
//
// A wire is { top: [x...], bottom: [x...] }: where it comes in from above and
// goes out below; one with two of a kind and none of the other turns back, one with
// several is a trunk, whose edges join or part on its level.

const NEAR = 5;

/**
 * Gives each wire that runs across `levels`: `[[x0, x1, level], ...]` from its
 * first end to its last, one piece as a rule. Returns how many levels there are.
 */
export function levels(wires, apart = 8) {
    const parts = [];
    for (const w of wires) {
        const ends = [...w.top, ...w.bottom];
        w.levels = [];
        if (w.top.length && w.bottom.length && Math.max(...ends) - Math.min(...ends) < 0.5) continue;
        parts.push({ w, top: w.top, bottom: w.bottom, lo: Math.min(...ends), hi: Math.max(...ends), next: null });
    }
    if (!parts.length) return 0;
    // Two that change places each need to be above the other: one crosses in two steps.
    for (let i = 0; i < parts.length; i++) for (let k = 0; k < parts.length; k++) {
        const a = parts[i], b = parts[k];
        if (i === k || a.w === b.w || a.next || a.top.length !== 1 || a.bottom.length !== 1 || !(meets(a, b) && meets(b, a))) continue;
        const x = free(a, parts), second = { w: a.w, top: [x], bottom: a.bottom, lo: Math.min(x, a.bottom[0]), hi: Math.max(x, a.bottom[0]), next: null, last: a };
        a.bottom = [x]; a.lo = Math.min(a.top[0], x); a.hi = Math.max(a.top[0], x); a.next = second;
        parts.push(second);
    }
    const n = parts.length, over = Array.from({ length: n }, () => new Map()), out = new Float64Array(n), into = new Float64Array(n);
    const above = (i, k, weight) => { over[i].set(k, weight); out[i] += weight; into[k] += weight; };
    for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) {
        const a = parts[i], b = parts[k];
        if (a.next === b) { above(i, k, 1e6); continue; }
        if (b.next === a) { above(k, i, 1e6); continue; }
        if (!shares(a, b, apart)) continue;
        if (meets(a, b)) { above(k, i, 1000); continue; }
        if (meets(b, a)) { above(i, k, 1000); continue; }
        const p = crosses(a, b), q = crosses(b, a);
        if (p < q) above(i, k, q - p); else if (q < p) above(k, i, p - q);
    }
    // In order from above, circles broken where that costs least.
    const left = new Set(parts.map((_, i) => i)), first = [], last = [];
    const take = (i, to) => {
        left.delete(i); to.push(i);
        for (const [k, w] of over[i]) into[k] -= w;
        for (const k of left) if (over[k].has(i)) out[k] -= over[k].get(i);
    };
    while (left.size) {
        let took = false;
        for (const i of [...left]) if (into[i] <= 1e-9) { take(i, first); took = true; }
        for (const i of [...left]) if (left.has(i) && out[i] <= 1e-9 && into[i] > 1e-9) { take(i, last); took = true; }
        if (took || !left.size) continue;
        let best = -1, most = -Infinity;
        for (const i of left) if (out[i] - into[i] > most) { most = out[i] - into[i]; best = i; }
        take(best, first);
    }
    const order = first.concat(last.reverse()), level = new Int32Array(n);
    let count = 0;
    order.forEach((i, at) => {
        let l = 0;
        for (let k = 0; k < at; k++) if (shares(parts[i], parts[order[k]], apart) || over[order[k]].has(i)) l = Math.max(l, level[order[k]] + 1);
        level[i] = l; count = Math.max(count, l + 1);
    });
    parts.forEach((p, i) => { p.level = level[i]; });
    for (const p of parts) {
        if (p.last) continue;
        for (let q = p; q; q = q.next) { const ends = [...q.top, ...q.bottom]; q.w.levels.push([ends[0], ends[1], q.level]); }
    }
    return count;
}

/** Whether a's way down stands where b's comes from above, so that b has to run above a. */
const meets = (a, b) => a.bottom.some((x) => b.top.some((y) => Math.abs(x - y) < NEAR));
const shares = (a, b, apart) => a.lo < b.hi + apart && b.lo < a.hi + apart;
/** Crossings of two wires when a runs above b. */
const crosses = (a, b) => a.bottom.filter((x) => x > b.lo && x < b.hi).length + b.top.filter((x) => x > a.lo && x < a.hi).length;

function free(a, parts) {
    const taken = parts.flatMap((p) => [...p.top, ...p.bottom]), lo = Math.min(a.top[0], a.bottom[0]), hi = Math.max(a.top[0], a.bottom[0]), m = (lo + hi) / 2;
    for (let d = 0; d < 400; d += 3) for (const x of [m + d, m - d]) if (taken.every((t) => Math.abs(t - x) >= NEAR + 1)) return x;
    return m;
}
