// trees.js: forest where the map has forest, thinner towards its rim, and trees along the
// hedges of the fields (fields.js), on commons and in gardens. Every tree stands about the eye; farther
// out fewer do, and past them the ground is painted as their crowns look from there.

import { Soup, cross, unit } from '/lib/nature/build.js';
import { farmed, FIELD, HEDGED, noise, parcel } from './fields.js';
import { Patch } from './heights.js';
import { chance, Plots } from './plots.js';

const APART = 9.5, ROWS = 32;      // metres between the finest trees, and how many to a plot's side
const RINGS = 4;                   // each with trees twice as far apart, and twice as far out
const GIVEN = 2;                   // the ring that trees known one by one are in: seen from 4 km
const REACH = 3.6;                 // plots
const MASK = 64, RIM = 8;          // pixels of the forest's picture on a plot, and around it
const SIDE = MASK + 2 * RIM, APRON = RIM / MASK;
// How many of the places for a tree have one, ring by ring: in gardens, along hedges, in open land.
const TOWN = [0.13, 0.25], HEDGE = [0.4, 0.6, 0.8], FIELDS = [0.0016, 0.004, 0.009];

// ---- their shapes, of unit height: record 0 for wood or 1, how far out, how high, its number ----

function card(out, p, a, b, n, c) {
    const v = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, t]) => out.vertex(p.map((x, k) => x + a[k] * s + b[k] * t), n, c, (s + 1) / 2, (t + 1) / 2));
    out.i.push(v[0], v[1], v[2], v[2], v[1], v[3]);
}

/** A broad crown of `count` cards of leaves on a trunk. */
export function broadleaf(count, size, sides) {
    const out = new Soup(), r = (i, k) => chance(i, 7, k);
    out.tube([[0, -0.03, 0], [0.004, 0.18, 0.003], [-0.004, 0.4, 0.006], [0.004, 0.72, 0]], [0.024, 0.018, 0.013, 0.004], sides, 0.1, (t) => [0, 0, t * 0.7, 0.4]);
    if (sides > 3) {
        for (let b = 0; b < 7; b++) {
            const a = b * 2.4, y = 0.28 + 0.05 * b, l = 0.2 - 0.012 * b;
            out.tube([[0, y, 0], [Math.cos(a) * l * 0.6, y + l * 0.45, Math.sin(a) * l * 0.6], [Math.cos(a) * l, y + l, Math.sin(a) * l]], [0.009, 0.006, 0.002], 3, 0.1, (t) => [0, t * 0.5, y + t * l, r(b, 1)]);
        }
    }
    for (let i = 0; i < count; i++) {
        // Evenly around, more of them near the outside; the crown is fuller low down.
        const y = 1 - 2 * (i + 0.5) / count, a = i * 2.39996, out_there = 0.62 + 0.38 * Math.sqrt(r(i, 0)), w = Math.sqrt(1 - y * y);
        const lump = 1 + 0.16 * Math.sin(a * 3 + y * 5) * w, d = [w * Math.cos(a), y, w * Math.sin(a)];
        const p = [d[0] * 0.29 * out_there * lump * (1 - 0.18 * y), 0.63 + d[1] * 0.34 * out_there, d[2] * 0.29 * out_there * lump * (1 - 0.18 * y)];
        const n = unit([d[0], d[1] * 0.8 + 0.25, d[2]]), t = unit([r(i, 2) - 0.5, r(i, 3) - 0.5, r(i, 4) - 0.5]), e = unit(cross(n, t)), s = size * (0.75 + 0.5 * r(i, 5));
        const tilt = unit(cross(e, unit([n[0] + 0.7 * t[0], n[1] + 0.7 * t[1], n[2] + 0.7 * t[2]])));
        card(out, p, e.map((x) => x * s), tilt.map((x) => x * s), n, [1, Math.max(0, out_there * 0.75 + 0.25 * (y + 1) / 2), p[1], r(i, 6)]);
    }
    return out.mesh();
}

/** A conifer of `count` boughs around a stem. */
export function conifer(count, size, sides) {
    const out = new Soup(), r = (i, k) => chance(i, 11, k);
    out.tube([[0, -0.03, 0], [0, 0.5, 0], [0, 0.99, 0]], [0.017, 0.01, 0.002], sides, 0.1, (t) => [0, 0, t, 0.3]);
    for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count, y = 0.1 + 0.88 * (1 - (1 - t) ** 1.25), a = i * 2.39996 + 0.4 * r(i, 0), long = 0.022 + 0.185 * (1 - y) ** 0.85 * (0.8 + 0.35 * r(i, 1));
        const d = unit([Math.cos(a), -0.32 - 0.25 * (1 - y) + 0.6 * y, Math.sin(a)]), side = unit(cross(d, [0, 1, 0])), n = unit([d[0] * 0.8, 0.75, d[2] * 0.8]);
        const mid = [d[0] * long / 2, y + d[1] * long / 2, d[2] * long / 2], w = Math.min(long * 0.42, 0.06) * size;
        // Folded along its middle, so that it is seen from the side too.
        for (const f of [-1, 1]) {
            const half = unit([side[0] * f, -0.45, side[2] * f]);
            const v = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, s]) => out.vertex([0, 1, 2].map((k) => mid[k] + d[k] * long * (u - 0.5) + half[k] * w * s * 1.4), unit([n[0] + side[0] * f * 0.4, n[1], n[2] + side[2] * f * 0.4]), [1, 0.35 + 0.65 * u, y, r(i, 2)], u, 0.5 + f * s / 2));
            out.i.push(v[0], v[1], v[2], v[2], v[1], v[3]);
        }
    }
    return out.mesh();
}

// ---- where they stand ------------------------------------------------------------------------------

const ease = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// How much forest is around each pixel, 0 to 1, within `r` pixels.
function softened(mask, r) {
    const across = new Float32Array(SIDE * SIDE), out = new Float32Array(SIDE * SIDE), n = SIDE - 1;
    for (let j = 0; j < SIDE; j++) {
        let sum = 0;
        const at = (i) => mask[(j * SIDE + Math.max(0, Math.min(n, i))) * 4];
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < SIDE; i++) {
            across[j * SIDE + i] = sum;
            sum += at(i + r + 1) - at(i - r);
        }
    }
    const share = 1 / (255 * (2 * r + 1) ** 2);
    for (let i = 0; i < SIDE; i++) {
        let sum = 0;
        const at = (j) => across[Math.max(0, Math.min(n, j)) * SIDE + i];
        for (let j = -r; j <= r; j++) sum += at(j);
        for (let j = 0; j < SIDE; j++) {
            out[j * SIDE + i] = sum * share;
            sum += at(j + r + 1) - at(j - r);
        }
    }
    return out;
}

export class Trees {
    /** `given`: trees that are known one by one, [{ at, tall, across, evergreen }]; then none are made up outside of forests. */
    constructor(scene, { frame, heights, paint, program, cold, buildings, given = null }) {
        Object.assign(this, { scene, frame, heights, paint, cold, buildings, given: given && given.map((t) => ({ ...t, xz: frame.xz(t.at) })) });
        this.rings = [];
        if (!paint.wooded && !(given && given.length)) return;
        const shapes = [
            { needles: 0, detail: [[230, 0.1, 6], [95, 0.155, 4], [30, 0.27, 3]].map((d) => broadleaf(...d)) },
            { needles: 1, detail: [[120, 1, 5], [54, 1.5, 3], [22, 2.3, 3]].map((d) => conifer(...d)) },
        ];
        for (let k = 0; k < RINGS; k++) {
            const apart = APART * 2 ** k, size = apart * ROWS, ring = { version: -1, waited: 0, plots: new Plots({ size, reach: size * REACH, make: (x, z, s) => this.plant(x, z, s, apart, k) }) };
            ring.nodes = shapes.map(({ needles, detail }) => {
                // Only the finest ring comes near enough for the finest shapes.
                const own = [[detail[0], 0, 70], [detail[1], 70, 260], [detail[2], 260, 0]];
                const node = scene.createInstancedMesh({
                    name: needles ? 'conifers' : 'broadleaves', mesh: detail[0], capacity: 1024, instances: new Float32Array(16), doubleSided: true, alphaCutoff: 0.5, alphaToCoverage: true, vertexColorTint: false,
                    lods: own.map(([mesh, minDistance, maxDistance], l) => ({ mesh, minDistance, maxDistance, fade: 0.2, castsShadow: l === 1 })),
                });
                node.setShader({ ...program, uniforms: { curve: [frame.bend, frame.steep], reach: size * REACH, snow: 9000, seasons: [1, 0, 0, 0], needles } });
                node.hookStill = true;
                node.cullMargin = 1;
                node.visible = false;
                return node;
            });
            this.rings.push(ring);
        }
    }

    // [broadleaves, conifers] of a plot, as rows of instances.
    plant(x0, z0, size, apart, ring) {
        const grown = this.paint.wooded ? this.grow(x0, z0, size, apart, ring) : null, own = this.given && ring === GIVEN ? this.stand(x0, z0, size) : null;
        if (!grown || !own) return grown || own;
        return grown.map((a, k) => { const both = new Float32Array(a.length + own[k].length); both.set(a); both.set(own[k], a.length); return both; });
    }
    // The ones that are known, at their places and as large as they are.
    stand(x0, z0, size) {
        const { frame, heights } = this, rows = [[], []];
        for (const { xz: [x, z], at, tall, across, evergreen } of this.given) {
            if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue;
            const h = heights.ground(at), needles = evergreen ? 1 : 0, r = (k) => chance(Math.round(x * 4), Math.round(z * 4), k);
            if (h !== h) continue;
            const broad = Math.max(0.6, Math.min(1.8, across / (tall * (needles ? 0.42 : 0.62)))), turn = r(5) * 6.283, c = Math.cos(turn) * tall * broad, s = Math.sin(turn) * tall * broad;
            rows[needles].push(c, 0, s, x, 0, tall, 0, frame.y(h, x, z), -s, 0, c, z, r(7), r(8), h, tall);
        }
        return rows[0].length || rows[1].length ? rows.map((a) => new Float32Array(a)) : null;
    }
    grow(x0, z0, size, apart, ring) {
        const { frame, heights } = this, [mx, my] = frame.toMerc(x0, z0), wide = size / frame.k, box = [mx, my - wide, mx + wide, my];
        const all = heights.box;
        if (box[0] > all[2] || box[1] > all[3] || box[2] < all[0] || box[3] < all[1]) return null;
        const mask = this.paint.kinds(box, SIDE, APRON);
        let some = ring < 3;  // the farthest ones stand in forests only
        for (let i = 0; i < mask.length && !some; i += 4) some = mask[i] > 128;
        if (!some) return null;
        const ground = new Patch(frame, heights, x0, z0, size, 32), least = heights.sea ? 0.5 : -Infinity;
        if (!ground.values.some((h) => h > least)) return null;
        const lines = this.paint.trodden(box, SIDE, APRON), dense = softened(mask, Math.max(1, Math.min(6, Math.round(26 / (size / MASK)))));
        const rows = [[], []], gx = Math.round(x0 / apart), gz = Math.round(z0 / apart);
        for (let j = 0; j < ROWS; j++) {
            for (let i = 0; i < ROWS; i++) {
                const r = (k) => chance(gx + i, gz + j, ring * 16 + k), u = i + 0.1 + 0.8 * r(0), v = j + 0.1 + 0.8 * r(1);
                const m = (Math.floor(v / ROWS * MASK) + RIM) * SIDE + Math.floor(u / ROWS * MASK) + RIM, d = dense[m], town = mask[m * 4 + 1] > 90;
                if (mask[m * 4 + 2] > 60 || lines && lines[m * 4 + 3] > 40 || town && ring > 1) continue;
                const x = x0 + u * apart, z = z0 + v * apart, luck = r(2);
                // In a forest they thin out towards its rim, in clumps, and some stand before it.
                let low = 1, alone = false;
                if (this.given && (town || d < 0.02)) continue;
                if (town) {
                    if (luck > TOWN[ring]) continue;
                    low = 0.45 + 0.3 * r(9);
                    alone = true;
                } else if (d < 0.02 || luck > ease(0.1, 0.8, d + 0.35 * (noise(x / 21, z / 21, 60) - 0.5))) {
                    if (ring > 2 || luck > HEDGE[ring]) continue;
                    low = this.single(x, z, luck, ring, r(9));
                    if (!low) continue;
                    alone = true;
                } else low = 0.6 + 0.4 * ease(0.3, 0.9, d);
                const h = ground.at(x, z);
                if (h !== h || heights.sea && h < (alone ? 2.5 : 0.5)) continue;
                const warm = this.cold - 0.0065 * h;
                if (alone && (warm < 4 || Math.hypot(ground.at(x + 8, z) - h, ground.at(x, z + 8) - h) > 2.6 || this.buildings.stands(x, z, 3.5))) continue;
                // Conifers where it is cold; lower trees the higher they stand.
                const needles = r(3) < (alone ? 0.1 : 0.12 + 0.85 * Math.max(0, Math.min(1, (9 - warm) / 5.5))) ? 1 : 0;
                const tall = low * (needles ? 17 : 14) * (0.6 + 0.65 * r(4)) * Math.max(0.35, Math.min(1, 0.55 + warm / 9)) * (1 + 0.06 * ring), turn = r(5) * 6.283, c = Math.cos(turn) * tall, s = Math.sin(turn) * tall, broad = (alone ? 1.1 : 0.85) + 0.35 * r(6);
                rows[needles].push(c * broad, 0, s * broad, x, 0, tall, 0, frame.y(h, x, z), -s * broad, 0, c * broad, z, r(7), r(8), h, tall);
            }
        }
        return rows[0].length || rows[1].length ? rows.map((a) => new Float32Array(a)) : null;
    }

    // How high one in open land is against one in a forest: bushes and trees along hedges, a few
    // in the fields, copses on the commons. 0 for none.
    single(x, z, luck, ring, own) {
        if (farmed(x, z) > 0.5) {
            const [, edge, key] = parcel(x, z, FIELD, 0);
            if (edge < 3 && key > HEDGED) return own < 0.45 ? 0.22 + 0.2 * own : 0.45 + 0.4 * own;
            return luck < FIELDS[ring] && edge > 12 ? 0.75 + 0.35 * own : 0;
        }
        return luck < FIELDS[ring] * 3 + 0.3 * ease(0.64, 0.82, noise(x / 95, z / 95, 61)) ? 0.4 + 0.6 * own : 0;
    }

    /** `high`: metres from the eye to the ground under it. */
    update(eye, high, dt, budget) {
        const end = performance.now() + budget;
        for (const r of this.rings) r.plots.look(eye[0], eye[2], high);
        for (const r of this.rings) while (performance.now() < end && r.plots.step());
        for (const r of this.rings) {
            r.waited += dt;
            // While many are coming, not each time one has.
            if (r.version === r.plots.version || r.plots.missing.length && r.waited < 0.5) continue;
            this.gather(r);
        }
    }
    fill(eye, high) {
        for (const r of this.rings) {
            r.plots.look(eye[0], eye[2], high);
            while (r.plots.step());
            if (r.version !== r.plots.version) this.gather(r);
        }
    }
    gather(ring) {
        ring.version = ring.plots.version;
        ring.waited = 0;
        const plots = [...ring.plots];
        ring.nodes.forEach((node, k) => {
            const all = new Float32Array(plots.reduce((n, p) => n + p[k].length, 0));
            let o = 0;
            for (const p of plots) {
                all.set(p[k], o);
                o += p[k].length;
            }
            node.visible = o > 0;
            if (o) node.setInstances(all);
        });
    }

    get pending() { return this.rings.reduce((n, r) => n + r.plots.missing.length, 0); }
    /** How many stand there now. */
    get count() { return this.rings.reduce((n, r) => n + [...r.plots].reduce((m, p) => m + (p[0].length + p[1].length) / 16, 0), 0); }

    setYear(year) {
        for (const r of this.rings) {
            for (const n of r.nodes) {
                n.setShaderUniform('seasons', [year.leaf, year.turn, year.fresh, year.dry]);
                n.setShaderUniform('snow', year.snow);
            }
        }
    }
    renew(paint) {
        if (paint) this.paint = paint;
        for (const r of this.rings) {
            r.plots.clear();
            for (const n of r.nodes) {
                n.visible = false;
                n.setShaderUniform('curve', [this.frame.bend, this.frame.steep]);
            }
        }
    }
    close() {
        for (const r of this.rings) for (const n of r.nodes) n.destroy();
        this.rings = [];
    }
}
