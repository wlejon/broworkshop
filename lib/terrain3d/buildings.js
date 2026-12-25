// buildings.js: outlines of buildings raised to walls and roofs. Heights and roofs are
// the map's where it has them, else what such a building usually has.

import { Patch } from './heights.js';
import { chance, Plots } from './plots.js';

const SIZE = 420, REACH = 3800;    // metres along a plot's side, and how far they are drawn
const MANY = 4, FAR = 9000;        // squares along a far plot's side, and how far those are drawn
const CHANGE = 3050;               // as REACH, for the far ones: they are up before the near ones sink
const HELD = 6000;                 // squares whose houses are remembered
const STOREY = 3, EAVES = 0.35;

const CHURCH = /^(church|cathedral|chapel|temple|mosque|synagogue|shrine)$/, HALL = /^(industrial|warehouse|retail|supermarket|hangar|commercial|manufacture|sports_hall|train_station|farm_auxiliary|barn)$/, LARGE = /^(apartments|office|hotel|school|hospital|university|public|civic|dormitory|government)$/;
const SMALL = /^(garage|garages|shed|hut|carport|kiosk|service|roof)$/;

const metresOf = (v) => {
    const n = typeof v === 'number' ? v : parseFloat(v);
    return n > 0 ? /ft|'/.test(String(v)) ? n * 0.3048 : n : 0;
};

/** What a building is like, by its tags and its size: { kind, high (to the top of the walls), roof, rise }. */
export function shapeOf(p, area, wide, own, square) {
    const type = String(p.building || ''), kind = CHURCH.test(type) ? 3 : HALL.test(type) || area > 1400 && !LARGE.test(type) ? 2 : LARGE.test(type) || area > 420 ? 1 : 0;
    const levels = metresOf(p['building:levels']), told = metresOf(p.height);
    let roof = String(p['roof:shape'] || '');
    if (!/^(flat|gabled|hipped|pyramidal)$/.test(roof)) roof = /^(half-hipped|gambrel|saltbox|round)$/.test(roof) ? 'gabled' : /^(mansard|dome|onion|cone)$/.test(roof) ? 'hipped' : '';
    if (!roof) roof = kind === 2 || kind === 1 && (told > 16 || levels > 4 || area > 900) || SMALL.test(type) ? 'flat' : own < 0.72 ? 'gabled' : 'hipped';
    if (!square) roof = 'flat';
    // (A church's tower ends in a spire.)
    const rise = roof === 'flat' ? 0 : kind === 3 && roof === 'pyramidal' ? Math.min(32, wide * 2.2) : Math.min(kind === 3 ? 14 : 6.5, wide / 2 * (kind === 3 ? 1.5 : 0.62 + 0.3 * own));
    const usual = SMALL.test(type) ? 2.6 : [STOREY * (own < 0.35 ? 1 : 2) + 0.4, STOREY * (3 + Math.floor(own * 3)) + 0.6, 6.5 + 3 * own, 8.5][kind];
    const top = told ? Math.max(2, told - rise) : levels ? levels * STOREY + 0.5 : usual;
    return { kind, high: Math.min(top, 700), roof, rise };
}

// The rectangle about points that lies along one of their sides and is the least:
// { c, u, v, a, b }: its middle, its axes and half its sides, the longer first.
function rectangle(points) {
    let best = null;
    for (let i = 0; i < points.length; i++) {
        const p = points[i], q = points[(i + 1) % points.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l < 0.5) continue;
        const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], v = [-u[1], u[0]];
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (const r of points) {
            const a = r[0] * u[0] + r[1] * u[1], b = r[0] * v[0] + r[1] * v[1];
            a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
        }
        const area = (a1 - a0) * (b1 - b0);
        if (best && area >= best.area) continue;
        const m = (a0 + a1) / 2, n = (b0 + b1) / 2, c = [u[0] * m + v[0] * n, u[1] * m + v[1] * n];
        best = a1 - a0 >= b1 - b0 ? { area, c, u, v, a: (a1 - a0) / 2, b: (b1 - b0) / 2 } : { area, c, u: v, v: [-u[0], -u[1]], a: (b1 - b0) / 2, b: (a1 - a0) / 2 };
    }
    return best;
}

const signedArea = (r) => {
    let s = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
    return s / 2;
};

class Solid {
    constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; }
    vertex(x, y, z, nx, ny, nz, u, v, c) {
        this.p.push(x, y, z);
        this.n.push(nx, ny, nz);
        this.t.push(u, v);
        this.c.push(c[0], c[1], c[2], c[3]);
        return this.p.length / 3 - 1;
    }
    // A flat face of 3 or 4 corners [x, y, z], turned to face up or out along `out`.
    face(corners, out, uv, record, base) {
        const [a, b, c] = corners, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1, turned = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
        n = n.map((x) => (turned ? -x : x) / l);
        const at = corners.map((p, k) => this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], uv[k][0], uv[k][1], [record[0], p[1] - base, record[1], record[2]]));
        for (let k = 1; k + 1 < at.length; k++) this.i.push(at[0], turned ? at[k + 1] : at[k], turned ? at[k] : at[k + 1]);
    }
    get mesh() { return { positions: new Float32Array(this.p), normals: new Float32Array(this.n), uvs: new Float32Array(this.t), colors: new Float32Array(this.c), indices: new Uint32Array(this.i) }; }
}

/**
 * Raises one building: `rings` are its outline and holes as [x, z] in metres, `ground(x,
 * z)` the y it stands on.
 */
export function raise(out, rings, tags, own, ground) {
    rings = rings.map((r) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r)).filter((r) => r.length > 2);
    if (!rings.length) return false;
    const [outer] = rings, area = Math.abs(signedArea(outer)), box = rectangle(outer);
    if (area < 4 || !box) return false;
    const shape = shapeOf(tags, area, box.b * 2, own, rings.length === 1 && area > box.area * 0.82 && outer.length < 12);
    let low = Infinity, high = -Infinity;
    for (const [x, z] of outer) {
        const y = ground(x, z);
        if (y !== y) return false;
        low = Math.min(low, y);
        high = Math.max(high, y);
    }
    // On a slope the walls are counted from its middle, and reach down to the low side.
    const floor = (low + high) / 2, eaves = Math.max(floor + shape.high, high + 1.8), foot = low - 0.6, wall = [0, own, shape.kind];
    rings.forEach((r, k) => {
        // Outlines so that the inside is on the left, going by x and z; holes the other way.
        const ring = signedArea(r) > 0 === (k === 0) ? r : r.slice().reverse();
        let run = 0;
        for (let i = 0; i < ring.length; i++) {
            const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az);
            if (l < 0.02) continue;
            out.face([[ax, foot, az], [bx, foot, bz], [bx, eaves, bz], [ax, eaves, az]], [(bz - az) / l, 0, -(bx - ax) / l], [[run, foot - floor], [run + l, foot - floor], [run + l, eaves - floor], [run, eaves - floor]], wall, low);
            run += l;
        }
    });
    if (shape.roof === 'flat') {
        const t = bro.geo.triangulate({ rings: rings.map((r) => r.map(([x, z]) => [x, -z])) }), at = [];
        for (let i = 0; i < t.points.length; i += 2) at.push(out.vertex(t.points[i], eaves, -t.points[i + 1], 0, 1, 0, t.points[i], t.points[i + 1], [2, eaves - low, own, shape.kind]));
        for (const i of t.triangles) out.i.push(at[i]);
        return true;
    }
    // A pitched one over the rectangle: its ridge runs along the longer side.
    const { c, u, v } = box, a = box.a + EAVES, b = box.b + EAVES, top = eaves + shape.rise, sag = shape.rise * EAVES / box.b, edge = eaves - sag, record = [1, own, shape.kind];
    const p = (s, t, y) => [c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t];
    const short = shape.roof === 'gabled' ? a : shape.roof === 'pyramidal' ? 0 : Math.max(0, a - b), long = Math.hypot(b, top - edge);
    for (const side of [-1, 1]) {
        out.face([p(-a, side * b, edge), p(a, side * b, edge), p(short, 0, top), p(-short, 0, top)], [0, 1, 0], [[-a, 0], [a, 0], [short, long], [-short, long]], record, low);
        // Its ends slope too, or are walls up to the ridge.
        if (short < a) out.face([p(side * a, -b, edge), p(side * a, b, edge), p(side * short, 0, top)], [0, 1, 0], [[-b, 0], [b, 0], [0, long]], record, low);
        else out.face([p(side * box.a, -box.b, eaves), p(side * box.a, box.b, eaves), p(side * box.a, 0, top)], [u[0] * side, 0, u[1] * side], [[0, eaves - floor], [box.b * 2, eaves - floor], [box.b, top - floor]], wall, low);
    }
    return true;
}

export class Buildings {
    /** `source` is a layer of outlines, or a function from a box in degrees to one. */
    constructor(scene, { frame, heights, source, program }) {
        Object.assign(this, { scene, frame, heights, program });
        this.source = typeof source === 'function' ? source : source ? (box) => {
            const found = bro.geo.search(source, box);
            return found.length ? source.take(found) : null;
        } : null;
        this.uniforms = { snow: 9000, night: 0, glow: 0 };
        this.cells = new Map();  // what stands on each square of SIZE, once it was asked for
        const drop = (node) => node.destroy();
        this.plots = new Plots({ size: SIZE, reach: REACH, make: (x, z, s) => this.build(x, z, s, false), drop });
        this.far = new Plots({ size: SIZE * MANY, reach: FAR, make: (x, z, s) => this.build(x, z, s, true), drop });
    }

    /** The houses of a square, [{ rings, tags, own, box }], each in the one that its first corner is on. */
    cell(i, j) {
        const key = `${i},${j}`;
        let found = this.cells.get(key);
        if (found) return found;
        found = this.read(i * SIZE, j * SIZE);
        if (this.cells.size >= HELD) for (const old of [...this.cells.keys()].slice(0, HELD / 4)) this.cells.delete(old);
        this.cells.set(key, found);
        return found;
    }
    read(x0, z0) {
        const { frame } = this, houses = [], layer = this.source(frame.box(x0, z0, x0 + SIZE, z0 + SIZE));
        if (!layer || !layer.length) return houses;
        const { xy, parts, kinds, features } = layer.arrays();
        const columns = ['building', 'height', 'building:levels', 'roof:shape'].map((name) => [name, layer.columns.some((c) => c.name === name) ? layer.column(name) : null]);
        for (let f = 0; f < layer.length; f++) {
            const tags = {};
            for (const [name, values] of columns) if (values) tags[name] = values[f];
            // Several outlines are several buildings, each with the holes that follow it.
            const each = [];
            for (let q = features[f]; q < features[f + 1]; q++) {
                if (kinds[q] < 2) continue;
                const ring = [];
                for (let i = parts[q]; i < parts[q + 1]; i++) ring.push(frame.xz([xy[i * 2], xy[i * 2 + 1]]));
                if (kinds[q] === 2) each.push([ring]);
                else if (each.length) each[each.length - 1].push(ring);
            }
            for (const rings of each) {
                const [x, z] = rings[0][0];
                if (x < x0 || z < z0 || x >= x0 + SIZE || z >= z0 + SIZE) continue;
                houses.push({ rings, tags, own: chance(Math.round(x * 4), Math.round(z * 4), 3), box: rectangle(rings[0]) });
            }
        }
        return houses;
    }

    /** Whether a house stands within `clear` metres of a point. */
    stands(x, z, clear) {
        if (!this.source) return false;
        const seen = new Set();
        for (const [dx, dz] of [[-25, -25], [25, -25], [-25, 25], [25, 25]]) {
            const i = Math.floor((x + dx) / SIZE), j = Math.floor((z + dz) / SIZE), key = `${i},${j}`;
            if (seen.has(key)) continue;
            seen.add(key);
            for (const { box } of this.cell(i, j)) {
                if (!box) continue;
                const px = x - box.c[0], pz = z - box.c[1];
                if (Math.abs(px * box.u[0] + pz * box.u[1]) < box.a + clear && Math.abs(px * box.v[0] + pz * box.v[1]) < box.b + clear) return true;
            }
        }
        return false;
    }

    // The houses of a plot as one mesh. Those far off are the same ones, many squares to a
    // mesh; they rise where the near ones sink, so that none goes while it can be seen.
    build(x0, z0, size, far) {
        const { frame, heights } = this, n = Math.round(size / SIZE), i0 = Math.round(x0 / SIZE), j0 = Math.round(z0 / SIZE), houses = [];
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) houses.push(...this.cell(i0 + i, j0 + j));
        if (!houses.length) return null;
        const out = new Solid(), around = size + 120, patch = new Patch(frame, heights, x0 - 60, z0 - 60, around, Math.round(around / 11.25));
        const ground = (x, z) => frame.y(heights.sea ? Math.max(0, patch.at(x, z)) : patch.at(x, z), x, z);
        for (const { rings, tags, own } of houses) raise(out, rings, tags, own, ground);
        if (!out.i.length) return null;
        const mesh = out.mesh;
        for (let i = 0; i < mesh.positions.length; i += 3) {
            mesh.positions[i] -= x0;
            mesh.positions[i + 2] -= z0;
        }
        const node = this.scene.createMesh({ name: far ? 'buildings far off' : 'buildings', mesh, position: [x0, 0, z0], vertexColorTint: false, castsShadow: !far, roughness: 0.9 });
        node.setShader({ ...this.program, uniforms: { ...this.uniforms, curve: [frame.bend, frame.steep], reach: far ? FAR : REACH, nearest: far ? CHANGE : 0 } });
        node.hookStill = true;
        return node;
    }

    // One small piece of what is missing: a near plot, a square for a far one, or a far one whose squares are there.
    step() {
        if (this.plots.step()) return true;
        const [next] = this.far.missing;
        if (!next) return false;
        for (let j = 0; j < MANY; j++) {
            for (let i = 0; i < MANY; i++) {
                const a = next[1] * MANY + i, b = next[2] * MANY + j;
                if (this.cells.has(`${a},${b}`)) continue;
                this.cell(a, b);
                return true;
            }
        }
        return this.far.step();
    }
    look(eye, high) {
        this.plots.look(eye[0], eye[2], high);
        this.far.look(eye[0], eye[2], high);
    }

    update(eye, high, budget) {
        if (!this.source) return;
        const end = performance.now() + budget;
        this.look(eye, high);
        while (performance.now() < end && this.step());
    }
    fill(eye, high) {
        if (!this.source) return;
        this.look(eye, high);
        while (this.step());
    }
    get pending() { return this.plots.missing.length + this.far.missing.length; }

    setUniforms(values) {
        Object.assign(this.uniforms, values);
        for (const plots of [this.plots, this.far]) for (const node of plots) for (const k in values) node.setShaderUniform(k, values[k]);
    }
    renew() {
        this.plots.clear();
        this.far.clear();
    }
    close() { this.renew(); }
}
