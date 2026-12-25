// ways.js: small sums over places on the Earth.

/** Metres from the start of a line of [lon, lat] to each of its points. */
export function metresAlong(line) {
    if (line.length < 2) throw new Error('a way needs two points');
    const out = [0];
    for (let i = 1; i < line.length; i++) out.push(out[i - 1] + bro.geo.distance(line[i - 1], line[i]));
    return out;
}

/** The middle of a box in degrees, and the metres across its longer side. */
export function boxAround([w, s, e, n]) {
    const middle = [(w + e) / 2, (s + n) / 2];
    return { middle, across: Math.max(bro.geo.distance([w, middle[1]], [e, middle[1]]), bro.geo.distance([middle[0], s], [middle[0], n])) };
}

/** The lines of a layer joined end to end in their order, as [lon, lat] points. */
export function lineOf(layer) {
    const { xy, parts, kinds } = layer.arrays(), out = [];
    for (let p = 0; p + 1 < parts.length; p++) {
        if (kinds[p] !== 1) continue;
        for (let i = parts[p]; i < parts[p + 1]; i++) {
            const q = [xy[i * 2], xy[i * 2 + 1]], last = out[out.length - 1];
            if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q);
        }
    }
    return out;
}
