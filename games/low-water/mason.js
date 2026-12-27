// mason.js — a computer player at the wall: looks for the landing that makes the next weak stretch hold with the least it can spend.
import { colourOf, find, numberOf } from '/lib/together/table.js';
import { SLOTS, STRETCHES, holdsOf, mayLand, stretchOf } from './wall.js';

/** Every set that these pieces can make, one of each sort. */
export function setsOf(ids) {
    const have = Array.from({ length: 4 }, () => Array(10).fill(-1)); for (const id of ids) have[colourOf(id)][numberOf(id)] = id; const out = [];
    for (let c = 0; c < 4; c++) for (let a = 1; a <= 7; a++) for (let b = a, run = []; b <= 9 && have[c][b] >= 0; b++) { run = [...run, have[c][b]]; if (run.length >= 3) out.push(run); }
    for (let n = 1; n <= 9; n++) { const g = [0, 1, 2, 3].map((c) => have[c][n]).filter((id) => id >= 0); if (g.length >= 3) { out.push(g); if (g.length === 4) for (const x of g) out.push(g.filter((id) => id !== x)); } }
    return out;
}
/** About the most that three sets out of these pieces can come to. */
export function heaviest(ids, sets = SLOTS) { if (!sets) return 0; const sum = (o) => o.reduce((v, id) => v + numberOf(id), 0); return setsOf(ids).sort((a, b) => sum(b) - sum(a)).slice(0, 10).reduce((v, o) => Math.max(v, sum(o) + heaviest(ids.filter((id) => !o.includes(id)), sets - 1)), 0); }
/** Up to `slots` sets that together withstand `need`, spending the least; or, when that cannot be, the strongest found. */
function choose(ids, strike, need, slots, tries) {
    let best = null; const look = (left, sum, spent, list) => {
        if (list.length) { const ok = sum >= need, score = ok ? 1e4 - spent - list.length * 3 : sum; if (!best || score > best.score) best = { score, ok, sum, sets: list }; if (ok) return; }
        if (list.length === slots || tries.n <= 0) return;
        const sets = setsOf(left).map((s) => [holdsOf(s, strike), s]).filter(([v]) => v).sort((a, b) => b[0] - a[0]); const near = sets.filter(([v]) => sum + v >= need).slice(-6), some = [...near.reverse(), ...sets.slice(0, 7)];
        for (const [v, s] of some) { if (tries.n-- <= 0) return; look(left.filter((id) => !s.includes(id)), sum + v, spent + s.reduce((a, id) => a + numberOf(id), 0), [...list, s]); }
    }; look(ids, 0, 0, []); return best;
}
/** Whole sets that change places, one with another or into an empty slot, so that more stretches hold than did: it costs nothing. Up to `steps` changes. */
function shuffle(w, from, steps, keep) {
    const at = new Map(w.spots.filter((s) => stretchOf(s.place) >= from).map((s) => [s.place, s.ids])), value = () => { let n = 0; for (let i = from; i < STRETCHES; i++) { let v = 0; for (let r = 0; r < SLOTS; r++) { const ids = at.get(i * SLOTS + r); if (ids) v += holdsOf(ids, w.strikes[i]); } n += v >= w.strikes[i].weight ? 4 : v / w.strikes[i].weight; } return n; };
    const first = value(); let now = first; const swap = (a, b) => { const x = at.get(a), y = at.get(b); if (y) at.set(a, y); else at.delete(a); if (x) at.set(b, x); else at.delete(b); };
    for (let n = 0; n < steps; n++) { let best = null, most = now + 0.01; for (const a of [...at.keys()].sort((x, y) => x - y)) for (let b = from * SLOTS; b < STRETCHES * SLOTS; b++) { if (stretchOf(a) === stretchOf(b) || (at.has(b) && b < a) || keep.includes(a) || keep.includes(b)) continue; swap(a, b); const v = value(); swap(a, b); if (v > most) { most = v; best = [a, b]; } } if (!best) break; swap(...best); now = most; }
    // Nothing that held may fall by it.
    const holds = (sets) => Array.from({ length: STRETCHES }, (_, i) => i < from || sets.reduce((v, [p, ids]) => v + (stretchOf(p) === i ? holdsOf(ids, w.strikes[i]) : 0), 0) >= w.strikes[i].weight), after = holds([...at]); if (holds(w.spots.map((s) => [s.place, s.ids])).some((ok, i) => ok && !after[i])) return null;
    if (now < first + 2) return null; const plan = [...at].filter(([p, ids]) => w.spots.find((s) => s.place === p)?.ids !== ids).map(([place, ids]) => ({ place, ids })).sort((a, b) => a.place - b.place); return plan.length ? plan : null;
}
/** A landing for this seat: [{ place, ids }], or null when there is nothing it would better. The sets on the places in `keep` stay as they are; `rest`: once
 * every stretch holds, what is left over is laid too. `lent`: it only adds, from loose pieces up to `upTo`; what stands is not moved. */
export function planFor(w, hand, { skill = 0.7, seat = 0, keep = [], rest = true, lent = false, upTo = 9 } = {}) {
    if (!mayLand(w, seat)) return null;
    const from = Math.max(0, w.at), // Nothing else matters once the grey one stays before one stretch.
        behind = w.spots.filter((s) => (w.aim >= 0 ? stretchOf(s.place) !== w.aim : stretchOf(s.place) < from) && !keep.includes(s.place)), free = [...hand, ...w.foot, ...behind.flatMap((s) => s.ids)].filter((id) => numberOf(id) <= upTo);
    if (w.at < STRETCHES && !lent) { const moved = shuffle(w, from, w.aim >= 0 ? SLOTS : skill < 0.4 ? 0 : skill < 0.8 ? 1 : 6, keep); if (moved) return moved; }
    // What can't hold is brought to half at least: then it costs one lamp and not two.
    for (const part of w.storm ? [1] : [1, 0.5]) for (let i = from; i < STRETCHES; i++) {
        const mine = w.spots.filter((s) => stretchOf(s.place) === i), now = mine.reduce((v, s) => v + holdsOf(s.ids, w.strikes[i]), 0), need = Math.ceil(w.strikes[i].weight * part); if (now >= need) continue;
        // First what can be set beside it; then the whole stretch made anew.
        const free1 = choose(free, w.strikes[i], need - now, SLOTS - mine.length, { n: 60 + 400 * skill }), anew = free1?.ok || lent || skill < 0.4 || mine.some((s) => keep.includes(s.place)) ? null : choose([...free, ...mine.flatMap((s) => s.ids)], w.strikes[i], need, SLOTS, { n: 100 + 700 * skill });
        const add = free1?.ok ? free1 : null, pick = add ?? (anew?.ok ? anew : null), whole = carry(w, i, need - now, behind, mine); if (!pick) { if (whole) return whole; continue; }
        const used = new Set(pick.sets.flat()), taken = add ? mine.map((s) => s.place) : []; let slot = i * SLOTS; const plan = pick.sets.map((ids) => { while (taken.includes(slot)) slot++; return { place: slot++, ids }; });
        // What a used set behind the wave leaves over has to stay a set, or come along: otherwise look at the next stretch.
        if (settleRest(w, plan, used)) return plan; if (whole) return whole;
    }
    return rest && (w.at < 0 || w.at >= STRETCHES) ? placeRest(w, [...hand, ...w.foot], skill, keep) : null;
}
/** The heaviest set that loose pieces make with one of them, or null. */
export function gather(id, loose) { const sum = (l) => l.reduce((v, o) => v + numberOf(o), 0); return setsOf([...loose.filter((o) => o !== id), id]).filter((l) => l.includes(id)).sort((a, b) => sum(b) - sum(a))[0] ?? null; }
/** One or two whole sets from behind the wave, carried on to a stretch that lacks `need`: nothing is taken apart, so nothing is left over. */
function carry(w, i, need, behind, mine) {
    const open = Array.from({ length: SLOTS }, (_, r) => i * SLOTS + r).filter((p) => !mine.some((s) => s.place === p)), sets = behind.map((s) => [holdsOf(s.ids, w.strikes[i]), s.ids]).filter(([v]) => v).sort((a, b) => a[0] - b[0]);
    const one = sets.find(([v]) => v >= need); if (one && open.length) return [{ place: open[0], ids: one[1] }]; if (open.length < 2) return null;
    for (const a of sets) for (const b of sets) if (a !== b && a[0] + b[0] >= need) return [{ place: open[0], ids: a[1] }, { place: open[1], ids: b[1] }]; return null;
}
/** Every stretch holds, or cannot be made to: then what is left over finds a place, for what has none the sea takes. */
function placeRest(w, loose, skill, keep) {
    if (!loose.length) return null; const spots = w.spots.filter((s) => !keep.includes(s.place)), got = find(spots.map((s) => s.ids), loose, { deep: skill > 0.8 ? 3 : skill > 0.4 ? 2 : 1, tries: 200 + 1200 * skill }); if (!got) return null;
    const used = new Set(got.plan.flat()), touched = spots.filter((s) => s.ids.some((id) => used.has(id))), free = touched.map((s) => s.place); for (let p = STRETCHES * SLOTS - 1; p >= 0; p--) if (!w.spots.some((s) => s.place === p)) free.push(p);
    if (got.plan.length > free.length) return null; const plan = [], sets = [...got.plan];
    for (const s of touched) { let best = -1, most = -1; sets.forEach((o, i) => { const n = o.filter((id) => s.ids.includes(id)).length; if (n > most) { most = n; best = i; } }); if (best >= 0) plan.push({ place: s.place, ids: sets.splice(best, 1)[0] }); }
    const rest = free.filter((p) => !plan.some((s) => s.place === p)); for (const ids of sets) plan.push({ place: rest.shift(), ids }); return plan;
}
/** Adds to a plan what becomes of the sets it took from: a rest that is no set is looked for a place for; false if there is none. */
function settleRest(w, plan, used) {
    const named = new Set(plan.map((s) => s.place)); for (const s of w.spots) { const left = s.ids.filter((id) => !used.has(id)); if (left.length === s.ids.length || !left.length) { if (left.length && named.has(s.place)) return false; continue; } const sets = setsOf(left).filter((o) => o.length === left.length); if (!sets.length || named.has(s.place)) return false; }
    return true;
}
