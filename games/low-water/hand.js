// hand.js — what a load is worth by itself: the numbers added up, and those that stand in a set twice.
//
// A set is three or more: one number in different colours, or numbers in a row in one colour. A piece stands in one set only.
const kept = new Map();
/** The best way to lay a load out: { points, inSet: [which set each piece is in, from 1; 0 for none] }. */
export function layOut(load) {
    const key = load.map((i) => i.kind * 10 + i.num).join(); let r = kept.get(key); if (r) return r;
    const n = load.length, sets = [];
    for (let m = 7; m < 1 << n; m++) { let c = 0; for (let q = m; q; q &= q - 1) c++; if (c < 3) continue; const a = load.filter((_, i) => m >> i & 1); if (isSet(a)) sets.push([m, a.reduce((s, i) => s + i.num, 0)]); }
    let best = 0, how = []; const go = (from, used, sum, list) => { if (sum > best) { best = sum; how = list; } for (let i = from; i < sets.length; i++) if (!(sets[i][0] & used)) go(i + 1, used | sets[i][0], sum + sets[i][1], [...list, sets[i][0]]); }; go(0, 0, 0, []);
    r = { points: load.reduce((s, i) => s + i.num, 0) + best, inSet: load.map((_, i) => how.findIndex((m) => m >> i & 1) + 1) }; if (kept.size > 20000) kept.clear(); kept.set(key, r); return r;
}
/** With one piece too many: which to lay down so that the best hand stays (the last one, if the new piece is no help). */
export function spare(load) { let best = -1, which = load.length - 1; for (let i = load.length - 1; i >= 0; i--) { const v = layOut(load.filter((_, k) => k !== i)).points; if (v > best) { best = v; which = i; } } return { which, points: best }; }
/** Whether a piece would stand in a set with what is carried. */
export const joins = (load, i) => { const r = layOut([...load, i]).inSet, k = r[r.length - 1]; return k > 0; };
export function isSet(a) {
    if (a.length < 3) return false; if (a.every((i) => i.num === a[0].num)) return new Set(a.map((i) => i.kind)).size === a.length;
    if (a.some((i) => i.kind !== a[0].kind)) return false; const s = a.map((i) => i.num).sort((p, q) => p - q); return s.every((v, i) => !i || v === s[i - 1] + 1);
}
/** How near a piece brings a load to a set it has not got: pairs that want one more. */
export const nearly = (load, i) => { let v = 0; for (const o of load) if (o.num === i.num && o.kind !== i.kind || o.kind === i.kind && Math.abs(o.num - i.num) <= 2 && o.num !== i.num) v += (o.num + i.num) * 0.3; return Math.min(v, i.num * 1.2); };
