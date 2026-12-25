// land.js: the ground, in square tiles of a quadtree: small ones near the eye, each
// four times as many as the one they are a part of. As a tile nears the distance where it gives
// way to that one, its vertices move onto that one's surface, so that nothing jumps.

import { APRON, KINDS, OVER } from './paint.js';

const CELLS = 64, FINE = 4;        // quads along a tile's side, and samples of the slopes to each
const NEAR = 1.8;                  // a tile is divided within so many of its sides
const HELD = 260;                  // tiles kept
const SIDE = CELLS + 1, GRID = CELLS * FINE;

// Triangles of a tile and of the skirt around it, the same for all.
const INDICES = (() => {
    const out = [], quad = (a, b, c, d) => out.push(a, c, b, b, c, d);
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const a = j * SIDE + i; quad(a, a + 1, a + SIDE, a + SIDE + 1); }
    const rim = SIDE * SIDE;
    for (let e = 0; e < 4; e++) {
        for (let i = 0; i < CELLS; i++) {
            const a = EDGE(e, i), b = EDGE(e, i + 1), c = rim + e * SIDE + i;
            if (e === 0 || e === 3) quad(c, c + 1, a, b);
            else quad(a, b, c, c + 1);
        }
    }
    return Uint32Array.from(out);
})();
// The i-th vertex of an edge: north, south, west, east; from the west or the north.
function EDGE(e, i) { return e === 0 ? i : e === 1 ? CELLS * SIDE + i : e === 2 ? i * SIDE : i * SIDE + CELLS; }
const VERTICES = SIDE * SIDE + 4 * SIDE;
const UP = Float32Array.from({ length: VERTICES * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0));

/** What a camera sees: `sees([x, y, z], radius)`. */
export function lens({ position, quaternion: [x, y, z, w], fov = 60, aspect = 16 / 9 }) {
    const right = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], up = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)];
    const ahead = [-2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y))], ty = Math.tan(fov * Math.PI / 360), tx = ty * aspect;
    const kx = Math.hypot(1, tx), ky = Math.hypot(1, ty), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return {
        eye: position, right, up, ahead, tx, ty, fov, aspect, quaternion: [x, y, z, w],
        sees(p, r) {
            const d = [p[0] - position[0], p[1] - position[1], p[2] - position[2]], f = dot(d, ahead);
            return f > -r && (Math.abs(dot(d, right)) - f * tx) / kx < r && (Math.abs(dot(d, up)) - f * ty) / ky < r;
        },
        /** Pixels from the middle of a picture so high, and how far ahead: [x, y, ahead]. */
        shows(p, height) {
            const d = [p[0] - position[0], p[1] - position[1], p[2] - position[2]], f = dot(d, ahead), k = height / 2 / ty / Math.max(f, 1e-6);
            return [dot(d, right) * k, -dot(d, up) * k, f];
        },
    };
}

export class Land {
    /** `finest`: metres along the side of the smallest tile. */
    constructor(scene, { frame, heights, paint, program, box, finest = 180 }) {
        Object.assign(this, { scene, frame, heights, paint, program, finest });
        // One square with all of it.
        const side = Math.max(box[2] - box[0], box[3] - box[1]), mx = (box[0] + box[2]) / 2, my = (box[1] + box[3]) / 2;
        this.root = this.tile(null, [mx - side / 2, my - side / 2, mx + side / 2, my + side / 2]);
        this.root.low = frame.steep * heights.low - 100;
        this.root.high = frame.steep * heights.high + 100;
        this.made = new Set();
        this.shown = new Set();
        this.jobs = [];
        this.want = [];
        this.turn = 0;
        this.steps = 0;
        this.uniforms = {};
        this.seen = null;
    }

    tile(parent, box) {
        const [x0, z0] = this.frame.fromMerc([box[0], box[3]]);
        return { parent, box, x0, z0, size: (box[2] - box[0]) * this.frame.k, low: parent ? parent.low : 0, high: parent ? parent.high : 0, kids: null, ready: false, node: null, used: 0, fresh: 0 };
    }

    // ---- which tiles ---------------------------------------------------------------------

    distance(t, eye) {
        const dx = Math.max(t.x0 - eye[0], 0, eye[0] - t.x0 - t.size), dz = Math.max(t.z0 - eye[2], 0, eye[2] - t.z0 - t.size), dy = Math.max(t.low - eye[1], 0, eye[1] - t.high);
        return Math.hypot(dx, dy, dz);
    }
    visible(t, view) {
        const h = t.size / 2, up = (t.high - t.low) / 2;
        return view.sees([t.x0 + h, t.low + up, t.z0 + h], Math.hypot(h, h, up));
    }

    // Goes down the tree: what is to be shown now, and what is to be made for it.
    choose(view) {
        const show = new Set(), want = [];
        this.turn++;
        const walk = (t) => {
            t.used = this.turn;
            const far = this.distance(t, view.eye);
            if (!t.ready) return want.push([far / t.size, t]);
            // What is behind the eye only casts its shadow into view.
            const near = far < NEAR * t.size * (this.visible(t, view) ? 1 : 0.3);
            if (near && t.size > this.finest && !t.empty && !t.sunk) {
                if (!t.kids) {
                    const [a, b, c, d] = t.box, x = (a + c) / 2, y = (b + d) / 2;
                    t.kids = [[a, y, x, d], [x, y, c, d], [a, b, x, y], [x, b, c, y]].map((k) => this.tile(t, k));
                }
                let all = true;
                for (const k of t.kids) {
                    k.used = this.turn;
                    if (k.ready) continue;
                    all = false;
                    want.push([this.distance(k, view.eye) / t.size + (this.visible(k, view) ? 0 : 5), k]);
                }
                if (all) return t.kids.forEach(walk);
            }
            show.add(t);
        };
        walk(this.root);
        this.want = want.sort((a, b) => a[0] - b[0]).map(([, t]) => t);
        return show;
    }

    show(tiles, at_once) {
        for (const t of this.shown) {
            if (tiles.has(t) || !t.node) continue;
            t.node.visible = false;
            t.shade.visible = false;
        }
        for (const t of tiles) {
            if (this.shown.has(t) || !t.node) continue;
            t.node.visible = true;
            t.shade.visible = true;
            // Out of the tile it was a part of, it takes shape from that one's.
            this.freshen(t, !at_once && t.parent && this.shown.has(t.parent) ? 1 : 0);
        }
        this.shown = tiles;
    }
    freshen(t, v) {
        if (t.fresh === v) return;
        t.fresh = v;
        t.node.setShaderUniform('fresh', v * v * (3 - 2 * v));
    }

    /** Shows what is there for this view and spends about `budget` ms on what is not. */
    update(view, dt, budget = 4) {
        this.show(this.choose(view));
        for (const t of this.shown) if (t.fresh > 0) this.freshen(t, Math.max(0, t.fresh - dt / 0.6));
        const had = this.made.size;
        this.work(budget);
        // A tile that is done may want its parts: only then is it known what is left to do.
        if (this.made.size !== had) this.show(this.choose(view));
        this.forget();
        this.scene.setPendingWork('ground', this.pending);
    }
    /** Makes all that this view wants, now. What has to be fetched is not waited for. */
    fill(view) {
        for (let round = 0; round < 40; round++) {
            const tiles = this.choose(view);
            this.show(tiles, true);
            if (!this.want.length || !this.work(Infinity)) break;
        }
        for (const t of this.shown) this.freshen(t, 0);
        this.forget();
        this.scene.setPendingWork('ground', this.pending);
    }
    get pending() { return this.want.length; }

    // Goes on with tiles under way, by one step at least; false when all of them only wait.
    // `steps` counts them.
    work(budget) {
        const end = performance.now() + budget, side = this.paint.fetched ? 5 : 1;
        let moved = false;
        do {
            for (const t of this.want) {
                if (this.jobs.length >= side) break;
                if (!this.jobs.some((j) => j.tile === t)) this.jobs.push({ tile: t, steps: this.make(t) });
            }
            let waiting = 0;
            for (const job of [...this.jobs]) {
                const s = job.steps.next();
                if (s.value === 'wait' && !s.done) {
                    waiting++;
                    continue;
                }
                moved = true;
                this.steps++;
                if (s.done) {
                    this.jobs.splice(this.jobs.indexOf(job), 1);
                    this.want = this.want.filter((t) => t !== job.tile);
                }
                if (performance.now() >= end) return moved;
            }
            if (waiting && waiting === this.jobs.length && (waiting >= side || waiting >= this.want.length)) return moved;
        } while (this.jobs.length || this.want.length);
        return moved;
    }

    forget() {
        if (this.made.size <= HELD) return;
        const old = [...this.made].filter((t) => t.used < this.turn && !this.shown.has(t)).sort((a, b) => a.used - b.used);
        for (const t of old.slice(0, this.made.size - HELD)) this.drop(t);
    }
    drop(t) {
        if (t.node) t.node.destroy();
        if (t.shade) t.shade.destroy();
        t.node = t.shade = t.heights = null;
        t.ready = false;
        this.made.delete(t);
    }

    // ---- making one ------------------------------------------------------------------------

    * make(t) {
        const { frame, heights, scene } = this, sea = heights.sea, side = GRID + 3;
        const metres = heights.grid(t.box, GRID, 1), cell = t.size / GRID;
        // Outside of what is known there is nothing, or the sea.
        const lost = [];
        for (let i = 0; i < metres.length; i++) if (metres[i] !== metres[i]) lost.push(i);
        const known = lost.length < metres.length, gaps = lost.length;
        if (!known && !sea) {
            t.empty = t.ready = true;
            this.made.add(t);
            return;
        }
        for (const i of lost) metres[i] = sea ? -200 : heights.low;
        yield;

        // Slopes and heights, a texel between each four samples.
        const relief = new Float32Array(GRID * GRID * 4);
        for (let j = 0, o = 0; j < GRID; j++) {
            for (let i = 0; i < GRID; i++, o += 4) {
                const q = (j + 1) * side + i + 1, a = metres[q], b = metres[q + 1], c = metres[q + side], d = metres[q + side + 1];
                relief[o] = (b + d - a - c) / (2 * cell);
                relief[o + 1] = (c + d - a - b) / (2 * cell);
                relief[o + 2] = (a + b + c + d) / 4;
                relief[o + 3] = 1;
            }
        }
        if (gaps && !sea) {
            for (const q of lost) {
                const i = q % side - 1, j = Math.floor(q / side) - 1;
                if (i >= 0 && j >= 0 && i < GRID && j < GRID) relief[(j * GRID + i) * 4 + 3] = 0;
            }
        }
        yield;

        // The surface, and how high the tile this is a part of has each of its vertices.
        const p = new Float32Array(VERTICES * 3), uv = new Float32Array(VERTICES * 2), c = new Float32Array(VERTICES * 4), own = new Float32Array(SIDE * SIDE), step = t.size / CELLS;
        let low = Infinity, high = -Infinity, apart = 0;
        const up = t.parent && t.parent.heights, [cx, cz] = up ? [Math.round((t.x0 - t.parent.x0) / t.size) * CELLS / 2, Math.round((t.z0 - t.parent.z0) / t.size) * CELLS / 2] : [0, 0];
        for (let j = 0, v = 0; j < SIDE; j++) {
            for (let i = 0; i < SIDE; i++, v++) {
                const h = metres[(j * FINE + 1) * side + i * FINE + 1], y = frame.y(sea && h < 0 ? 0 : h, t.x0 + i * step, t.z0 + j * step);
                own[v] = y;
                let was = y;
                if (up) {
                    const a = (cz + (j >> 1)) * SIDE + cx + (i >> 1);
                    was = i & 1 ? (j & 1 ? (up[a + 1] + up[a + SIDE]) / 2 : (up[a] + up[a + 1]) / 2) : j & 1 ? (up[a] + up[a + SIDE]) / 2 : up[a];
                }
                p[v * 3] = i * step;
                p[v * 3 + 1] = y;
                p[v * 3 + 2] = j * step;
                uv[v * 2] = i / CELLS;
                uv[v * 2 + 1] = j / CELLS;
                c[v * 4] = was;
                c[v * 4 + 3] = 1;
                low = Math.min(low, y);
                high = Math.max(high, y);
                apart = Math.max(apart, Math.abs(was - y));
            }
        }
        const drop = Math.max(t.size * 0.02, apart);
        for (let e = 0, v = SIDE * SIDE; e < 4; e++) {
            for (let i = 0; i < SIDE; i++, v++) {
                const a = EDGE(e, i);
                p.set([p[a * 3], p[a * 3 + 1] - drop, p[a * 3 + 2]], v * 3);
                uv.set([uv[a * 2], uv[a * 2 + 1]], v * 2);
                c.set([c[a * 4] - drop, 0, 0, 1], v * 4);
            }
        }
        t.heights = own;
        t.low = low;
        t.high = high;
        t.sunk = !known;  // only open sea, which needs no smaller tiles
        yield;

        const kinds = this.paint.kinds(t.box);
        yield;
        const over = yield* this.paint.picture(t.box);
        yield;

        const open = gaps > 0 && !sea, node = scene.createMesh({
            name: 'ground', mesh: { positions: p, normals: UP, uvs: uv, colors: c, indices: INDICES }, position: [t.x0, 0, t.z0],
            vertexColorTint: false, castsShadow: false, roughness: 0.95, visible: false, ...(open ? { alphaCutoff: 0.5 } : {}),
        });
        node.cullMargin = apart + 1;
        node.drawOrder = 20;
        const last = NEAR * t.size * 2 * 0.97;
        node.setShader({ ...this.program, uniforms: { ...this.uniforms, curve: this.curve, morph: t.parent ? [last * 0.78, last] : [1e9, 2e9], fresh: 0, apron: APRON, sea: sea ? 1 : 0, gaps: open ? 1 : 0 } });
        node.setShaderTexture('kinds', { data: kinds, width: KINDS, height: KINDS, channels: 4, mipmap: true });
        node.setShaderTexture('relief', { data: relief, width: GRID, height: GRID, channels: 4, mipmap: true, format: 'float16' });
        node.setShaderTexture('over', over ? { data: over, width: OVER, height: OVER, channels: 4, mipmap: true } : { data: new Uint8Array(4), width: 1, height: 1, channels: 4 });
        if (this.seen) node.setShaderTexture('seen', this.seen);
        // Its shadow is cast by the lower of the two surfaces it moves between, a little
        // sunk, which holds still and so is kept, and shades neither.
        const s = new Float32Array(p), sink = step * 0.03 * Math.min(1, frame.steep);
        for (let v = 0; v < VERTICES; v++) s[v * 3 + 1] = Math.min(p[v * 3 + 1], c[v * 4]) - sink;
        t.shade = scene.createMesh({ name: 'ground, its shadow', mesh: { positions: s, normals: UP, indices: INDICES }, position: [t.x0, 0, t.z0], shadowOnly: true, castsShadow: true, visible: false });
        t.node = node;
        t.ready = true;
        this.made.add(t);
    }

    get curve() { return [this.frame.bend, this.frame.steep]; }

    // ---- how it looks ------------------------------------------------------------------------

    setUniforms(values) {
        Object.assign(this.uniforms, values);
        for (const t of this.made) if (t.node) for (const k in values) t.node.setShaderUniform(k, values[k]);
    }
    /** A texture over a box of the scene [x0, z0, x1, z1]: x what is seen, y where that is known. Null for none. */
    setSeen(texture, box) {
        this.seen = texture;
        if (texture) {
            for (const t of this.made) if (t.node) t.node.setShaderTexture('seen', texture);
            this.setUniforms({ seen_box: [box[0], box[1], 1 / (box[2] - box[0]), 1 / (box[3] - box[1])] });
        }
        this.setUniforms({ shown: texture ? 1 : 0 });
    }

    /** All tiles are made anew: other layers, or heights stretched otherwise. */
    renew(paint) {
        this.stop();
        if (paint) this.paint = paint;
        for (const t of [...this.made]) this.drop(t);
        this.shown = new Set();
        const { root } = this;
        root.kids = null;
        root.low = this.frame.steep * this.heights.low - 100;
        root.high = this.frame.steep * this.heights.high + 100;
    }
    // Leaves what is under way.
    stop() {
        for (const j of this.jobs) j.steps.return();
        this.jobs = [];
        this.want = [];
    }
    close() {
        this.stop();
        for (const t of [...this.made]) this.drop(t);
        this.shown = new Set();
        this.scene.setPendingWork('ground', 0);
    }
}
