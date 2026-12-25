// country/shapes.js: features gathered up into a layer, and lines made smooth.

/** Gathers features of one kind (1 lines, 2 areas, 0 points) with their properties. */
export class Gather {
    constructor(kind) {
        this.kind = kind;
        this.xy = [];
        this.parts = [0];
        this.features = [0];
        this.columns = {};
        this.count = 0;
    }
    /** `points` are [lon, lat] pairs. */
    add(points, properties) {
        for (const p of points) this.xy.push(p[0], p[1]);
        this.parts.push(this.xy.length / 2);
        this.features.push(this.parts.length - 1);
        for (const k in properties) {
            if (!this.columns[k]) this.columns[k] = new Array(this.count).fill(null);
            this.columns[k].push(properties[k]);
        }
        this.count++;
        for (const k in this.columns) if (this.columns[k].length < this.count) this.columns[k].push(null);
    }
    layer(name) {
        const l = bro.geo.fromArrays({
            xy: Float64Array.from(this.xy), parts: Uint32Array.from(this.parts), features: Uint32Array.from(this.features),
            kinds: new Uint8Array(this.parts.length - 1).fill(this.kind), crs: 4326,
        });
        for (const k in this.columns) l.setColumn(k, this.columns[k]);
        l.name = name;
        return l;
    }
}

/** Each point drawn towards the middle of those beside it, `times` over; the ends stay. */
export function relax(points, times) {
    let p = points;
    for (let t = 0; t < times; t++) {
        const was = p;
        p = was.map((q, i) => (i === 0 || i === was.length - 1 ? q : [(was[i - 1][0] + 2 * q[0] + was[i + 1][0]) / 4, (was[i - 1][1] + 2 * q[1] + was[i + 1][1]) / 4]));
    }
    return p;
}

/** Corners cut off, `times` over; the ends stay. */
export function round(points, times) {
    let p = points;
    for (let t = 0; t < times && p.length > 2; t++) {
        const out = [p[0]];
        for (let i = 0; i + 1 < p.length; i++) {
            const a = p[i], b = p[i + 1];
            if (i > 0) out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
            if (i + 2 < p.length) out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
        }
        out.push(p[p.length - 1]);
        p = out;
    }
    return p;
}
