// sheet.js — a drawing of what a program made: the standard views with the sizes over
// all, and in each view the round holes and bosses that are seen as circles there, each
// size once with its count, and each place from the left and the front or the floor.

const { cad } = bro;

/** A CadDrawing of the parts of a run, united when there are several. */
export function sheetOf(parts, { name = 'Part', sheet = 'A3' } = {}) {
    const solid = parts.length > 1 ? cad.union(...parts.map((p) => p.solid)) : parts[0].solid;
    const d = cad.drawing(solid, { sheet, title: { name } }), v = d.standard();
    const { min: a, max: b } = solid.bounds, side = v.left || v.right;
    d.dimension(v.front, [a[0], a[1], a[2]], [b[0], a[1], a[2]], { along: 'x', offset: 10 });
    d.dimension(v.front, [b[0], a[1], a[2]], [b[0], a[1], b[2]], { along: 'y', offset: 10 });
    d.dimension(v.top, [b[0], a[1], b[2]], [b[0], b[1], b[2]], { along: 'y', offset: 20 });
    // `axis` goes to the eye, from `near`; `across` and `up` are the sheet's. Places are measured from the edge at `from`, where there is room.
    const right = side.place([a[0], b[1], a[2]])[0] > side.place([a[0], a[1], a[2]])[0] ? b[1] : a[1];
    circles(d, solid, v.top, { axis: 2, near: b[2], across: 0, up: 1, below: a[1], step: 8, beside: a[0], out: -8 });
    circles(d, solid, v.front, { axis: 1, near: a[1], across: 0, up: 2, below: b[2], step: -8, beside: a[0], out: -8 });
    circles(d, solid, side, { axis: 0, near: v.left ? a[0] : b[0], across: 1, up: 2, below: a[2], step: 8, beside: right, out: 8 });
    return d;
}

function circles(d, solid, view, { axis, near, across, up, below, step, beside, out }) {
    const { min: a, max: b } = solid.bounds, spot = (u, w) => { const p = [0, 0, 0]; p[axis] = near; p[across] = u; p[up] = w; return p; };
    // Whole circles that lie flat to the eye, by their size; of those behind one another the nearest.
    const sizes = new Map(), nearer = (p, q) => Math.abs(p.center[axis] - near) < Math.abs(q.center[axis] - near);
    for (const e of solid.edges((k) => k.type === 'circle' && k.closed && Math.abs(k.axis[axis]) > 1 - 1e-6)) {
        const size = e.radius.toFixed(4), at = `${e.center[across].toFixed(3)},${e.center[up].toFixed(3)}`;
        if (!sizes.has(size)) sizes.set(size, new Map());
        const places = sizes.get(size), old = places.get(at);
        if (!old || nearer(e, old)) places.set(at, e);
    }
    for (const places of [...sizes.values()].slice(0, 8)) {
        // The one furthest to the back right, where its line has the shortest way out.
        const e = [...places.values()].reduce((m, k) => (k.center[across] + k.center[up] > m.center[across] + m.center[up] ? k : m));
        d.diameter(view, e, places.size > 1 ? { count: places.size } : {});
    }
    // Where they are, nearest first; what lies in the middle needs no place.
    const at = [...sizes.values()].flatMap((places) => [...places.values()]);
    for (const k of [across, up]) {
        const middle = (a[k] + b[k]) / 2, apart = at.filter((e) => Math.abs(e.center[k] - middle) > 1e-3), seen = new Map(apart.map((e) => [e.center[k].toFixed(3), e]));
        [...seen.values()].sort((p, q) => p.center[k] - q.center[k]).slice(0, 6).forEach((e, i) => {
            const to = e.center[k];
            if (k === up) d.dimension(view, spot(beside, a[up]), spot(beside, to), { along: 'y', offset: out * (i + 1) });
            else d.dimension(view, spot(a[across], below), spot(to, below), { along: 'x', offset: step * (i + 1) });
        });
    }
}
