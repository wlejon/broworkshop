// strokes.js: lines on the ground as wide as they are, as rules for bro.geo.view, whose
// widths are in pixels.

const FIRST = 6, LAST = 20;

/** Rules for each zoom: `rule(metres to a pixel, zoom)` gives a list of them. */
export function byZoom(lat, rule) {
    const out = [];
    for (let z = FIRST; z <= LAST; z++) {
        const metres = 156543.034 * Math.cos(lat * Math.PI / 180) / 2 ** (z + 0.5);
        for (const r of rule(metres, z)) out.push({ ...r, minZoom: z === FIRST ? 0 : z, maxZoom: z === LAST ? 30 : z + 1 });
    }
    return out;
}

/**
 * Roads with an edge on both sides. `kinds`, the least first: { where, metres, least (pixels
 * it keeps from afar), stroke, edge: [metres, colour], line: { stroke, metres, dash (metres) } }.
 * All edges lie under all roads, so that crossings are open.
 */
export function roadRules(lat, kinds) {
    return byZoom(lat, (m, z) => {
        const edges = [], roads = [], lines = [], of = (k, stroke, width, more) => ({ ...(k.where ? { where: k.where } : {}), stroke, width: Math.round(width * 10) / 10, ...more });
        for (const k of kinds) {
            const width = Math.max(k.metres / m, z > 7 ? k.least || 0 : 0);
            if (width < 0.45) continue;
            if (k.edge && k.edge[0] / m > 0.3) edges.push(of(k, k.edge[1], width + 2 * k.edge[0] / m));
            roads.push(of(k, k.stroke, width));
            if (k.line && m < 1) lines.push(of(k, k.line.stroke, Math.max(0.3, k.line.metres / m), k.line.dash ? { dash: k.line.dash.map((d) => d / m) } : {}));
        }
        return [...edges, ...roads, ...lines];
    });
}
