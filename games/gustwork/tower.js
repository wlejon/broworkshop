// tower.js — what stands. A tower is a list of storeys from the ground up, each some
// pieces of table.js. A run lies flat: as wide as it has numbers, one high. A group is a
// pillar in the column of its number, as high as it has pieces. A storey that is no set
// yet is scaffolding: it bears nothing and weighs nothing.
//
// What stands above any place has its middle of weight over what bears it there, or it
// falls. The wind moves that middle to one side, more the higher the wind takes hold.
import { colourOf, kindOf, numberOf } from '/lib/together/table.js';

/** Where a storey is: from column edge to column edge, and how high. Null for scaffolding. */
export function shape(ids) {
    const kind = kindOf(ids);
    if (!kind) return null;
    const numbers = ids.map(numberOf), low = Math.min(...numbers), high = Math.max(...numbers);
    return { kind, from: low - 0.5, to: high + 0.5, middle: (low + high) / 2, high: kind === 'run' ? 1 : ids.length, weight: ids.length };
}
/** Whether two pieces, and so any storey and a piece, can be in one set some day. */
export function goes(ids, id) {
    const n = numberOf(id), c = colourOf(id);
    return ids.every((o) => numberOf(o) === n && colourOf(o) !== c) || ids.every((o) => colourOf(o) === c && numberOf(o) !== n);
}
/** Whether something has a gap or too few pieces: what is still missing for a set. */
export const missing = (ids) => {
    if (kindOf(ids)) return 0;
    const numbers = [...new Set(ids.map(numberOf))];
    if (ids.length > 1 && numbers.length === 1) return 3 - ids.length;
    const wide = Math.max(...numbers) - Math.min(...numbers) + 1;
    return Math.max(3, wide) - ids.length;
};
/**
 * How the tower takes a wind: `wind` is how far each unit of height moves the middle, to the
 * right when above 0.
 * @returns {{ stands: number[], falls: number[], side: number, broken: Object|null, high: number, joints: { at: number, from: number, to: number, load: number, ok: boolean }[] }}
 *   indices of storeys, to which side the lowest that falls goes over (-1 or 1), that place as it gives way (`broken`), how high what stands is, and for each storey that bears or is borne: where the load comes down on what is below it
 */
export function stand(storeys, wind = 0) {
    let up = storeys.map((ids, i) => ({ i, ...shape(ids) })).filter((o) => o.kind);
    const falls = [];
    let joints = [], side = 0, broken = null;
    for (;;) {
        let base = 0;
        for (const o of up) { o.base = base; base += o.high; }
        joints = up.map((o, k) => {
            const below = up[k - 1], from = below ? Math.max(o.from, below.from) : o.from, to = below ? Math.min(o.to, below.to) : o.to;
            let weight = 0, sum = 0;
            for (const a of up.slice(k)) { weight += a.weight; sum += a.middle * a.weight + wind * a.high * (a.base + a.high / 2 - o.base); }
            const load = sum / weight;
            return { at: o.i, base: o.base, from, to, load, ok: to - from > 1e-6 && load >= from - 1e-6 && load <= to + 1e-6 };
        });
        // The highest place that gives way first: what is under it may then hold.
        let k = joints.length - 1;
        while (k >= 0 && joints[k].ok) k--;
        if (k < 0) break;
        broken = joints[k];
        side = joints[k].load < (joints[k].from + joints[k].to) / 2 ? -1 : 1;
        falls.push(...up.slice(k).map((o) => o.i));
        up = up.slice(0, k);
    }
    return { stands: up.map((o) => o.i), falls: falls.sort((a, b) => a - b), side, broken, high: up.reduce((n, o) => n + o.high, 0), joints };
}
