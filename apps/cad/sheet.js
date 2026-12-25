// sheet.js — a drawing of what a program made: the standard views with the sizes over
// all, and the round holes and bosses seen from above, each size once with its count.

const { cad } = bro;

/** A CadDrawing of the parts of a run, united when there are several. */
export function sheetOf(parts, { name = 'Part', sheet = 'A3' } = {}) {
    const solid = parts.length > 1 ? cad.union(...parts.map((p) => p.solid)) : parts[0].solid;
    const d = cad.drawing(solid, { sheet, title: { name } }), v = d.standard();
    const { min: a, max: b } = solid.bounds;
    d.dimension(v.front, [a[0], a[1], a[2]], [b[0], a[1], a[2]], { along: 'x', offset: 10 });
    d.dimension(v.front, [b[0], a[1], a[2]], [b[0], a[1], b[2]], { along: 'y', offset: 10 });
    d.dimension(v.top, [b[0], a[1], b[2]], [b[0], b[1], b[2]], { along: 'y', offset: 10 });
    // Whole circles that lie flat, by their size; of those above one another the highest.
    const sizes = new Map();
    for (const e of solid.edges((k) => k.type === 'circle' && k.closed && Math.abs(k.axis[2]) > 1 - 1e-6)) {
        const size = e.radius.toFixed(4), at = `${e.center[0].toFixed(3)},${e.center[1].toFixed(3)}`;
        if (!sizes.has(size)) sizes.set(size, new Map());
        const places = sizes.get(size), old = places.get(at);
        if (!old || e.center[2] > old.center[2]) places.set(at, e);
    }
    [...sizes.values()].slice(0, 8).forEach((places, i) => {
        // The one furthest to the back right, where its line has the shortest way out.
        const e = [...places.values()].reduce((m, k) => (k.center[0] + k.center[1] > m.center[0] + m.center[1] ? k : m));
        d.diameter(v.top, e, { angle: 30 + 40 * i, ...(places.size > 1 ? { count: places.size } : {}) });
    });
    return d;
}
