// astray.js — finds the pieces of a thing that were put by the valley's
// places and not by the thing's own: they stand as far from it again as it
// stands from the valley's middle.

/** How near to where the valley's x and z would put it such a piece is, how far from all that is the thing's own, and how far out a thing must be for the two to be told apart, m. */
const ABOUT = 8, GAP = 3, OUT = 9;

/** What of `recipe`, put at `x`, `z`, is astray: [{ what: its maker, at: its middle, own x and z }]. `made` is build()'s (make/kit.js). */
export function astray(recipe, { groups, spans }, { x, z }) {
    if (Math.hypot(x, z) < OUT) return [];
    const all = recipe.makes.map((m, i) => {
        const b = [1e9, 1e9, -1e9, -1e9];
        for (const [k, from, to] of spans[i]) {
            const { at, data: { positions: p } } = groups[k];
            for (let v = 3 * from; v < 3 * to; v += 3) { const px = at[0] + p[v], pz = at[2] + p[v + 2]; b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], pz); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], pz); }
        }
        return { what: m.make, b };
    });
    for (const [what, list] of [['light', recipe.lights], ['', recipe.airs ?? []]]) for (const l of list) {
        const at = l.part ? l.at.map((v, i) => v + recipe.parts[l.part].at[i]) : l.at;
        all.push({ what: what || l.kind, b: [at[0], at[2], at[0], at[2]] });
    }
    const middle = ({ b }) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const strayed = new Set(all.filter((p) => { const [a, c] = middle(p); return Math.hypot(a - x, c - z) < ABOUT && Math.hypot(a, c) > Math.hypot(a - x, c - z); })), own = all.filter((p) => !strayed.has(p));
    // (A long thing may reach as far: then there is no gap before them.)
    const apart = ({ b }) => own.every(({ b: o }) => Math.hypot(Math.max(0, o[0] - b[2], b[0] - o[2]), Math.max(0, o[1] - b[3], b[1] - o[3])) > GAP) && Math.hypot(Math.max(0, b[0], -b[2]), Math.max(0, b[1], -b[3])) > GAP;
    return [...strayed].every(apart) ? [...strayed].map((p) => ({ what: p.what, at: middle(p) })) : [];
}

/** That in words, or null. */
export function tellAstray(found, { x, z }) {
    if (!found.length) return null;
    const kinds = [...new Set(found.map((f) => f.what))].slice(0, 5).join(', '), [a, c] = found[0].at.map((v) => Math.round(v * 10) / 10);
    return `${found.length} of its pieces (${kinds}) are far from it, about own ${a}, ${c}: they were put by the valley's x and z. In look(kit) every place, and kit.ground too, is measured from the thing itself: 0, 0 is where it is put (x ${Math.round(x * 10) / 10}, z ${Math.round(z * 10) / 10}), and its yaw turns it all. Take the valley's x and z out of their places`;
}
