// partner.js — what a computer does next: the set from the ground, or the piece onto a set,
// that lets the most stand in the gust that comes.
import { kindOf } from '/lib/together/table.js';
import { goes, stand } from './tower.js';

/** All sets of three or four that lie on the ground. */
function sets(yard) {
    const out = [];
    for (let a = 0; a < yard.length; a++) for (let b = a + 1; b < yard.length; b++) {
        if (!goes([yard[a]], yard[b])) continue;
        for (let c = b + 1; c < yard.length; c++) if (kindOf([yard[a], yard[b], yard[c]])) {
            out.push([yard[a], yard[b], yard[c]]);
            for (let d = c + 1; d < yard.length; d++) if (kindOf([yard[a], yard[b], yard[c], yard[d]])) out.push([yard[a], yard[b], yard[c], yard[d]]);
        } else for (let d = c + 1; d < yard.length; d++) if (kindOf([yard[a], yard[b], yard[c], yard[d]])) out.push([yard[a], yard[b], yard[c], yard[d]]);
    }
    return out;
}
/** @returns {{ ids: number[], to: number, above: boolean }|null} as put() in rules.js takes it */
export function think(s, chance = () => 0, care = 1) {
    const plain = s.storeys.map((o) => o.ids), good = (list) => { const g = stand(list, s.wind / 200); return { g, worth: g.high - g.falls.length * 4 * care + slack(g) * 0.4 * care }; };
    let best = null, most = good(plain).worth + 0.05;
    const tryIt = (list, does) => { const { worth } = good(list), v = worth + chance() * 0.2; if (v > most) { most = v; best = does; } };
    for (const ids of sets(s.yard)) for (let k = 0; k <= plain.length; k++) tryIt([...plain.slice(0, k), ids, ...plain.slice(k)], { ids, to: k ? s.storeys[k - 1].n : 0, above: true });
    s.storeys.forEach((o, k) => { for (const id of s.yard) if (kindOf([...o.ids, id])) tryIt(plain.map((ids, i) => (i === k ? [...ids, id] : ids)), { ids: [id], to: o.n, above: false }); });
    return best;
}
/** How near to falling the nearest place is, 0 to 0.5. */
const slack = (g) => Math.min(0.5, ...g.joints.map((j) => Math.min(j.load - j.from, j.to - j.load)));
