// lib/joinery/wood.js — what boards are made of: how they swell across the grain, and how far
// they sag. The numbers are common averages from memory; one board differs from another by a fifth.

/**
 * kg/m3; `E` along the grain in N/mm2; `swells` is the share that a board gets wider for each
 * percent of moisture, sawn flat (the worst way). `sheet` comes in sheets and hardly moves.
 * `turns`: its grain is of no account, so that it may be cut either way.
 */
export const WOODS = {
    oak: { density: 720, E: 12300, swells: 0.0037 },
    ash: { density: 680, E: 12000, swells: 0.0027 },
    beech: { density: 720, E: 12600, swells: 0.0043 },
    maple: { density: 700, E: 12600, swells: 0.0035 },
    walnut: { density: 610, E: 11600, swells: 0.0027 },
    cherry: { density: 560, E: 10300, swells: 0.0025 },
    pine: { density: 510, E: 10000, swells: 0.0026 },
    spruce: { density: 450, E: 10000, swells: 0.0026 },
    'birch plywood': { density: 680, E: 8000, swells: 0.0002, sheet: true },
    'softwood plywood': { density: 500, E: 6500, swells: 0.0002, sheet: true },
    MDF: { density: 750, E: 3000, swells: 0.0003, sheet: true, turns: true },
    chipboard: { density: 650, E: 2300, swells: 0.0004, sheet: true, turns: true },
};
export function woodOf(v) {
    if (typeof v !== 'string') { if (!(v && v.E > 0 && v.density > 0)) throw new TypeError('joinery: a wood is a name, or { name, density, E, swells, sheet }'); return { name: 'own wood', swells: 0.003, ...v }; }
    if (!WOODS[v]) throw new RangeError(`joinery: '${v}' is not a wood that is known: ${Object.keys(WOODS).join(', ')}`);
    return { name: v, ...WOODS[v] };
}

/** How much wider a board of `width` mm gets across its grain as its moisture goes up by `change` percent; from a heated winter to a damp summer some 4. */
export const movement = (wood, width, change = 4) => woodOf(wood).swells * width * change;

/**
 * How far a shelf sinks in its middle: { sag, first, limit, ok, most, thickness, words }. `load` is
 * in kg for each metre of its length, spread evenly (books: 25 to 40), on top of its own weight.
 * Its ends lie on something and are not held against turning. Under a load that stays, wood sinks
 * half as much again within a year (`sag`); `first` is on the day. `limit` is where an eye sees it,
 * a 300th of the span. `lip` is a strip [height, thickness] glued on edge under the front.
 * `most` is the longest span that keeps to the limit, `thickness` what this one would need.
 */
export function sagOf({ wood = 'pine', span, depth, thickness, load = 30, lip = null, creep = 1.5 }) {
    const w = woodOf(wood), g = 9.81, sections = [{ b: depth, h: thickness, y: thickness / 2 }];
    if (!(span > 0 && depth > 0 && thickness > 0)) throw new RangeError('joinery: a shelf has a span, a depth and a thickness');
    if (lip) sections.push({ b: lip[1], h: lip[0], y: -lip[0] / 2 });
    const area = sections.reduce((n, s) => n + s.b * s.h, 0), mid = sections.reduce((n, s) => n + s.b * s.h * s.y, 0) / area;
    const I = sections.reduce((n, s) => n + s.b * s.h ** 3 / 12 + s.b * s.h * (s.y - mid) ** 2, 0);
    // N for each mm of length: the load and its own weight.
    const q = (load + area * 1e-6 * w.density) * g / 1000, first = 5 * q * span ** 4 / (384 * w.E * I), sag = first * creep, limit = span / 300, ok = sag <= limit;
    const most = Math.cbrt(384 * w.E * I / (5 * q * creep * 300)), need = Math.ceil(thickness * Math.cbrt(sag / limit)), mm = (v) => v.toFixed(1);
    const words = `Over ${Math.round(span)} mm with ${load} kg to the metre it sinks ${mm(first)} mm at once and ${mm(sag)} mm with the years${ok ? '' : `, which is seen from ${mm(limit)} mm on: make it ${need} mm thick, or no longer than ${Math.floor(most / 10) * 10} mm between its ends${lip ? '' : ', or glue a strip on edge under its front'}`}`;
    return { sag, first, limit, ok, most, thickness: need, words };
}
