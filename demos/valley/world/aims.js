// aims.js — whether a gun shoots the way it is laid: that the place it shoots
// from is on what its levers move, and at the end of what it is on.
import { muzzleIn } from "/app/world/levers.js";

/** How far from the piece it is on that place may be, m. */
const OFF = 0.6;
const of1 = (v) => Math.round(v * 10) / 10;

/** What is wrong with the gun `recipe`, in words, or null: `made` is build()'s (make/kit.js). */
export function tellAims(recipe, { groups, spans }) {
    const name = muzzleIn(recipe), spot = recipe.spots?.[name];
    if (!spot || !recipe.levers) return null;
    const { parts } = recipe, moved = (by) => Object.keys(parts).filter((p) => parts[p].lever?.by === by), bears = [];
    for (let p = spot.part; p; p = parts[p].lever?.on) bears.push(p);
    for (const by of ['turn', 'raise']) {
        const all = moved(by);
        if (!all.length || all.some((p) => bears.includes(p))) continue;
        const [p] = all;
        if (!bears.length) return `its place '${name}', that it shoots from, is on no part, and stays where it is as '${p}' moves: tell it inside that part, as k.spot('${name}', [x, y, z from its pivot], {shoots: '${spot.shoots}'})`;
        // (What is tilted is on what goes round, and the muzzle is on that.)
        return by === 'raise' ? `'${by}' moves the part '${p}', and its place '${name}', that it shoots from, is on '${spot.part}': tell it inside '${p}', as k.spot('${name}', [x, y, z from its pivot], {shoots: '${spot.shoots}'})${parts[p].lever.on ? '' : moved('turn').length ? `; and say on: '${moved('turn')[0]}' of '${p}', made after that, or it does not turn with it` : ''}` : `'turn' moves the part '${p}', and '${bears.at(-1)}' is not on it, so that what it shoots from does not turn: say on: '${p}' of '${bears.at(-1)}', and make it after '${p}'`;
    }
    let near = Infinity, end = null;
    for (const [i, m] of recipe.makes.entries()) if ((m.part ?? undefined) === spot.part) for (const [k, from, to] of spans[i]) {
        const { at, data: { positions: p } } = groups[k];
        for (let v = 3 * from; v < 3 * to; v += 3) {
            const q = [at[0] + p[v], at[1] + p[v + 1], at[2] + p[v + 2]];
            near = Math.min(near, Math.hypot(...q.map((c, j) => c - spot.at[j])));
            if (!end || q[2] > end[2]) end = q;
        }
    }
    if (!end || near <= OFF) return null;
    const foot = spot.part ? parts[spot.part].at : [0, 0, 0];
    return `its place '${name}', that it shoots from, is ${of1(near)} m from ${spot.part ? `the part '${spot.part}'` : 'all of it'}, whose front end is about ${end.map(of1).join(', ')} of the thing's own${spot.part ? `, ${end.map((c, j) => of1(c - foot[j])).join(', ')} from its pivot` : ''}: put it there`;
}
