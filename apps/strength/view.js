// apps/strength/view.js: the part in space, z up and without perspective: its faces to pick, what holds and loads it, and its
// surface as it bends, buckles or swings, in colours. It draws numbers that it is given and works none out.

import { h, trackDrag } from '/lib/kit/dom.js';
import { localPoint, screenRay, worldToScreen } from '/lib/kit/viewport3d.js';
import { colour } from '/lib/strength/study.js';

const RAD = Math.PI / 180, SIDES = { iso: [-60, 28], front: [-90, 0], right: [0, 0], top: [-90, 90] };
const add = (a, b, s = 1) => a.map((v, k) => v + s * b[k]), sub = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const HELD = [0.2, 0.42, 0.9], LOADED = [0.55, 0.3, 0.85], PICKED = [0.98, 0.72, 0.2], VIOLET = '#b18cff';
/** How often a shape that swings goes to and fro on the screen, whatever its frequency. */
const SHOWN = 0.7;

export class View {
    /** `on.pick(faces, [x, y])` is called with the faces that are picked, `on.moved()` when the eye or the part was moved. */
    constructor(root, on = {}) {
        this.root = root; this.on = on;
        this.canvas = h('canvas.scene', { 'aria-label': 'The part: click a face to hold or load it' }); this.over = h('canvas.over');
        root.append(this.canvas, this.over);
        this.scene = this.canvas.getContext('scene');
        this.scene.setAmbient({ color: [0.42, 0.44, 0.48] });
        this.lights = [2.3, 0.9].map((intensity) => this.scene.createLight({ type: 'directional', direction: [0, 0, -1], color: [1, 1, 1], intensity, castsShadow: false }));
        this.cam = { target: [0, 0, 0], yaw: SIDES.iso[0], pitch: SIDES.iso[1], size: 100 };
        Object.assign(this, { nodes: [], marks: [], skin: null, body: null, picked: [], holds: [], loads: [], skinOf: null, playing: null, phase: 1, view: null });
        this.wire();
        new ResizeObserver(() => this.later()).observe(root);
    }

    // ---- What is shown ----

    /** The part as it is: { mesh, edges, faces, bounds, span } of work.js. The eye stays where it is unless it is `fresh`. */
    show(body, { holds = [], loads = [], fresh = false } = {}) {
        if (body !== this.body) {
            for (const n of this.nodes) n.destroy();
            const { positions, normals, indices } = body.mesh;
            this.nodes = [this.scene.createMesh({ positions, normals, indices, color: [0.56, 0.6, 0.66], metallic: 0, roughness: 0.62 }), ...(body.edges ? [this.scene.createMesh({ ...body.edges, color: [0.04, 0.05, 0.06], unlit: true })] : [])];
        }
        this.picked = [];
        const first = !this.body; this.body = body; this.holds = holds; this.loads = loads;
        if (first || fresh) this.look('iso');
        this.plain();
    }
    /** Back to the part as it stands. */
    plain() { this.drop(); this.playing = null; for (const n of this.nodes) n.visible = true; this.mark(); this.later(); }
    drop() { if (this.skin) { this.skin.node.destroy(); this.skin = null; } this.skinOf = null; }

    /**
     * A surface that is moved, in the part's place: { positions, normals, indices, move }, `by` how many times as far as
     * `move` says, `values` a number to each corner and `top` the one that is red. With `swing` it goes to and fro.
     */
    paint(surface, { by, values, top, swing = false }) {
        const n = values.length, colors = new Float32Array(4 * n);
        for (let i = 0; i < n; i++) { const c = colour(values[i] / top); colors[4 * i] = c[0]; colors[4 * i + 1] = c[1]; colors[4 * i + 2] = c[2]; colors[4 * i + 3] = 1; }
        this.skinOf = { surface, by, colors };
        this.playing = swing ? { from: performance.now() } : null;
        this.phase = 1;
        for (const k of this.nodes) k.visible = false;
        this.mark(); this.bend(1);
    }
    /** The painted surface at a share of its bending. */
    bend(share) {
        const { surface: { positions: P, normals, indices, move }, by, colors } = this.skinOf, positions = new Float32Array(P.length), s = by * share;
        for (let i = 0; i < P.length; i++) positions[i] = P[i] + s * move[i];
        // The same surface goes on in its mesh; another one gets its own.
        if (this.skin && this.skin.of === this.skinOf) this.skin.node.updateMesh({ positions, normals, colors, indices });
        else { if (this.skin) this.skin.node.destroy(); this.skin = { of: this.skinOf, node: this.scene.createMesh({ positions, normals, colors, indices, metallic: 0, roughness: 0.8 }) }; }
        this.phase = share;
        this.later();
    }

    /** Faces in colour: what holds, what loads and what is picked. */
    mark() {
        for (const n of this.marks) n.destroy();
        this.marks = [];
        if (!this.body || this.skinOf) return;
        const { positions, normals, indices, faces } = this.body.mesh, busy = new Set(this.picked), layer = (ids, color) => {
            const own = [];
            for (let t = 0; t < faces.length; t++) if (ids.has(faces[t])) own.push(indices[3 * t], indices[3 * t + 1], indices[3 * t + 2]);
            if (own.length) this.marks.push(this.scene.createMesh({ positions, normals, indices: Uint32Array.from(own), color, metallic: 0, roughness: 0.7, depthBias: [-1, -1] }));
        }, idsOf = (list) => new Set(list.flatMap((e) => (e.faces || []).map((g) => g.id)).filter((id) => !busy.has(id)));
        layer(idsOf(this.holds), HELD); layer(idsOf(this.loads), LOADED); layer(busy, PICKED);
        this.later();
    }
    pick(ids, at = null) { this.picked = ids; this.mark(); if (this.on.pick) this.on.pick(ids.map((id) => this.body.faces.find((f) => f.id === id)), at); }

    // ---- The eye ----

    get back() { const { yaw, pitch } = this.cam, c = Math.cos(pitch * RAD); return [c * Math.cos(yaw * RAD), c * Math.sin(yaw * RAD), Math.sin(pitch * RAD)]; }
    get up() { const { yaw, pitch } = this.cam, s = Math.sin(pitch * RAD); return [-s * Math.cos(yaw * RAD), -s * Math.sin(yaw * RAD), Math.cos(pitch * RAD)]; }
    get options() { const { target, size } = this.cam, far = 4 * (this.body ? this.body.span : 100) + size; return { mode: 'orthographic', size, near: 0.01 * far, far: 2 * far, position: add(target, this.back, far), target: target.slice(), up: this.up }; }
    get width() { return this.root.clientWidth; }
    get height() { return this.root.clientHeight; }
    get pixel() { return this.cam.size / Math.max(1, this.height); }
    place(p) { return worldToScreen(p, this.view || this.options, this.width, this.height); }
    /** From a side, 'iso', 'front', 'right' or 'top', or from { yaw, pitch } in degrees, with all of it in sight. */
    look(from) {
        const [yaw, pitch] = SIDES[from] || [from.yaw, from.pitch], { min, max } = this.body.bounds;
        Object.assign(this.cam, { yaw, pitch, target: min.map((v, k) => (v + max[k]) / 2) });
        const wide = (d) => [0, 1, 2].reduce((s, k) => s + Math.abs(d[k]) * (max[k] - min[k]), 0), { up } = this;
        this.cam.size = 1.4 * Math.max(wide(up), wide(cross(up, this.back)) * this.height / Math.max(1, this.width), 0.05 * this.body.span);
        this.later();
    }
    later() { if (this.waiting) return; this.waiting = true; requestAnimationFrame(() => { this.waiting = false; this.draw(); }); }

    /** The face under a pixel: { id, point }, or null. */
    faceAt(x, y) {
        const { origin: o, dir: d } = screenRay(this.options, this.width, this.height, x, y), { positions: P, indices: I, faces } = this.body.mesh, at = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
        let best = Infinity, id = null;
        for (let t = 0; t < faces.length; t++) {
            const a = at(I[3 * t]), u = sub(at(I[3 * t + 1]), a), v = sub(at(I[3 * t + 2]), a), p = cross(d, v), det = dot(u, p);
            if (!(det > 1e-14)) continue;
            const s = sub(o, a), b = dot(s, p) / det, q = cross(s, u), c = dot(d, q) / det, far = dot(v, q) / det;
            if (b < 0 || c < 0 || b + c > 1 || far <= 0 || far >= best) continue;
            best = far; id = faces[t];
        }
        return id === null ? null : { id, point: add(o, d, best) };
    }
    wire() {
        const { canvas, cam } = this;
        this.root.addEventListener('contextmenu', (e) => e.preventDefault());
        canvas.addEventListener('mousedown', (e) => {
            if (!this.body) return;
            e.preventDefault();
            const at = localPoint(canvas, e), pan = e.button !== 0;
            let x = e.clientX, y = e.clientY, moved = 0;
            trackDrag((m) => {
                const dx = m.clientX - x, dy = m.clientY - y;
                x = m.clientX; y = m.clientY; moved += Math.abs(dx) + Math.abs(dy);
                if (moved < 4) return;
                if (pan) cam.target = add(add(cam.target, cross(this.up, this.back), -dx * this.pixel), this.up, dy * this.pixel);
                else { cam.yaw -= dx * 0.4; cam.pitch = Math.max(-90, Math.min(90, cam.pitch + dy * 0.4)); }
                if (this.on.moved) this.on.moved();
                this.later();
            }, () => {
                if (moved >= 4 || e.button !== 0) return;
                // A bent surface is only looked at; a click brings the part back, to be picked from.
                if (this.skinOf) { if (this.on.plain) this.on.plain(); return; }
                const hit = this.faceAt(...at), has = hit && this.picked.includes(hit.id);
                this.pick(!hit ? [] : e.shiftKey ? (has ? this.picked.filter((id) => id !== hit.id) : [...this.picked, hit.id]) : [hit.id], hit ? at : null);
            });
        });
        canvas.addEventListener('wheel', (e) => {
            if (!this.body) return;
            e.preventDefault();
            const [x, y] = localPoint(canvas, e), before = screenRay(this.options, this.width, this.height, x, y).origin;
            cam.size = Math.max(this.body.span / 500, Math.min(this.body.span * 10, cam.size * Math.exp(e.deltaY * 0.001)));
            const shift = sub(before, screenRay(this.options, this.width, this.height, x, y).origin);
            cam.target = add(add(cam.target, shift), this.back, -dot(shift, this.back));
            if (this.on.moved) this.on.moved();
            this.later();
        }, { passive: false });
    }

    /** What is seen, with the arrows and words over it, as ImageData. */
    picture({ width = 1280, settle = 6 } = {}) {
        this.draw();
        const height = Math.round((width * this.height) / this.width), c = new OffscreenCanvas(width, height), g = c.getContext('2d');
        let image = null;
        for (let i = 0; i < Math.max(1, settle); i++) image = this.scene.captureFrame(width, height);
        g.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
        g.drawImage(this.over, 0, 0, width, height);
        return g.getImageData(0, 0, width, height);
    }
    /** The page's pixel of a place of the part, for the tests. */
    pixelOf(p) { this.view = this.options; const s = this.place(p), r = this.canvas.getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; }

    // ---- Drawing ----

    draw() {
        const w = this.width, H = this.height, k = devicePixelRatio || 1, { over } = this;
        if (!w || !H || !this.body) return;
        if (this.playing && this.skinOf) { const t = (performance.now() - this.playing.from) / 1000; this.bend(Math.sin(2 * Math.PI * SHOWN * t)); }
        this.view = this.options;
        this.scene.setCamera(this.view);
        const { up, back } = this, right = cross(up, back), eye = back.map((v) => -v);
        this.lights[0].direction = unit(add(add(eye, up, -0.7), right, 0.5)); this.lights[1].direction = unit(add(add(eye, up, 0.3), right, -0.9));
        if (over.width !== Math.round(w * k) || over.height !== Math.round(H * k)) { over.width = Math.round(w * k); over.height = Math.round(H * k); }
        const c = over.getContext('2d');
        c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, H);
        c.font = '13px system-ui, "Segoe UI", sans-serif'; c.textBaseline = 'middle';
        if (!this.playing) for (const l of this.loads) this.arrow(c, l);
        if (this.spot && this.skinOf && !this.playing) this.point(c, this.spot);
    }
    words(c, text, x, y, color) { const w = c.measureText(text).width, a = Math.max(6, Math.min(this.width - w - 6, x)), b = Math.max(12, Math.min(this.height - 12, y)); c.fillStyle = 'rgba(18, 21, 26, 0.82)'; c.fillRect(a - 4, b - 10, w + 8, 20); c.fillStyle = color; c.fillText(text, a, b); }
    /** Where the surface is drawn at a place of the part. */
    drawnAt(p) {
        if (!this.skinOf) return p;
        const { surface: { positions: P, move }, by } = this.skinOf;
        let best = Infinity, at = 0;
        for (let i = 0; i < P.length; i += 3) { const d = (P[i] - p[0]) ** 2 + (P[i + 1] - p[1]) ** 2 + (P[i + 2] - p[2]) ** 2; if (d < best) { best = d; at = i; } }
        return p.map((v, k) => v + by * this.phase * move[at + k]);
    }
    arrow(c, l) {
        if (!l.faces || !l.faces.length) return;
        const whole = l.faces.reduce((a, g) => a + g.area, 0), [g] = l.faces, middle = [0, 1, 2].map((k) => l.faces.reduce((a, f) => a + f.area * f.center[k], 0) / whole);
        // The middle of a round face's area lies within it: the arrow is drawn to its rim.
        const way = l.force ? unit(l.force) : l.pressure !== undefined ? g.normal.map((v) => -v * Math.sign(l.pressure)) : null, at = g.kind === 'round' && l.faces.every((f) => f.kind === 'round') && way ? add(g.origin, way, g.inward ? g.radius : -g.radius) : middle, p = this.place(this.drawnAt(at));
        c.strokeStyle = c.fillStyle = VIOLET; c.lineWidth = 3;
        const turn = (r) => { c.beginPath(); c.arc(p.x, p.y, r, 0.5, 5.3); c.stroke(); };
        if (!way) { turn(20); this.words(c, l.label || '', p.x + 28, p.y, VIOLET); return; }
        const q = this.place(add(this.drawnAt(at), way, this.pixel * 100)), d = [q.x - p.x, q.y - p.y], long = Math.hypot(...d);
        if (long < 12) { turn(9); this.words(c, l.label || '', p.x + 16, p.y, VIOLET); return; }
        const u = d.map((v) => v / long), into = dot(way, g.normal) <= 0 || g.kind !== 'flat', reach = Math.max(26, 0.68 * long), tip = into ? [p.x, p.y] : [p.x + u[0] * reach, p.y + u[1] * reach], tail = [tip[0] - u[0] * reach, tip[1] - u[1] * reach];
        c.beginPath(); c.moveTo(...tail); c.lineTo(tip[0] - 9 * u[0], tip[1] - 9 * u[1]); c.stroke();
        c.beginPath(); c.moveTo(...tip); c.lineTo(tip[0] - 14 * u[0] - 6 * u[1], tip[1] - 14 * u[1] + 6 * u[0]); c.lineTo(tip[0] - 14 * u[0] + 6 * u[1], tip[1] - 14 * u[1] - 6 * u[0]); c.fill();
        this.words(c, l.label || '', (into ? tail : tip)[0] + 10, (into ? tail : tip)[1], VIOLET);
    }
    /** A ring round the weakest place, with words beside it; broken where the place is on the far side. */
    point(c, { point, text, normal }) {
        const p = this.place(this.drawnAt(point)), hidden = normal && dot(normal, this.back) < -0.05, side = p.x < this.width / 2 ? 1 : -1;
        c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.setLineDash(hidden ? [4, 4] : []);
        c.beginPath(); c.arc(p.x, p.y, 13, 0, 2 * Math.PI); c.stroke(); c.setLineDash([]);
        c.beginPath(); c.moveTo(p.x + 9 * side, p.y + 9); c.lineTo(p.x + 30 * side, p.y + 30); c.stroke();
        const said = hidden ? `${text} (on the far side)` : text;
        this.words(c, said, p.x + 34 * side - (side < 0 ? c.measureText(said).width : 0), p.y + 38, '#ffffff');
    }
}
