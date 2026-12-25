// view.js — the part in space: a scene canvas seen without perspective, z up, and over
// it the dimensions, what is picked and what is measured.

import { h, trackDrag } from '/lib/kit/dom.js';
import { Emitter } from '/lib/code/document.js';
import { localPoint, screenRay, worldToScreen } from '/lib/kit/viewport3d.js';
import { pull } from './dims.js';
import { written } from './source.js';
import { mm, pointsOf } from './measure.js';
import { add, dot, len, meshOf, sub, unit } from './trace.js';

const { cad } = bro;
const RAD = Math.PI / 180;
const VIEWS = { iso: [-60, 30], front: [-90, 0], right: [0, 0], top: [-90, 90] };
const OFFSET = 26;   // how far a dimension's line is off the part, in pixels
const STEPS = [0.01, 0.05, 0.1, 0.5, 1, 5, 10, 50, 100];

export class View extends Emitter {
    constructor(root) {
        super();
        this.root = root;
        this.canvas = h('canvas.scene');
        this.over = h('canvas.over');
        this.labels = h('div.labels');
        root.append(this.canvas, this.over, this.labels);
        this.scene = this.canvas.getContext('scene');
        if (!this.scene) throw new Error('There is no 3D here');
        this.scene.setAmbient({ color: [0.34, 0.36, 0.4] });
        this.lights = [2.6, 0.9].map((intensity) => this.scene.createLight({ type: 'directional', direction: [0, 0, -1], color: [1, 1, 1], intensity, castsShadow: false }));
        this.cam = { target: [0, 0, 0], yaw: VIEWS.iso[0], pitch: VIEWS.iso[1], size: 100 };
        this.reach = 100;
        this.shown = [];
        this.nodes = [];
        this.marks = [];
        this.dims = [];
        this.labelOf = new Map();
        this.picked = [];
        this.plane = null;
        this.colors = { accent: '#6ea3ff', text: '#d7dae0', muted: '#8b919e', back: '#16181d' };
        this.view = this.options;
        this.wire();
        new ResizeObserver(() => this.later()).observe(root);
        this.later();
    }

    // ── What is shown ───────────────────────────────────────────────────────

    /** Show parts: [{ name, solid, color }]. */
    show(parts) {
        const first = !this.parts || !this.parts.length, was = this.reach;
        this.parts = parts;
        this.build();
        // One that has become much larger or smaller is seen whole again.
        if (first) this.look('iso'); else if (!this.dragging && Math.abs(Math.log(this.reach / was)) > 0.3) this.look('');
    }

    /** Cut what is shown by a plane { origin, normal }, taking away what is before it; null for all of it. */
    cut(plane) {
        this.plane = plane;
        this.build();
    }

    build() {
        for (const n of this.nodes) n.destroy();
        this.nodes = [];
        this.shown = [];
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const part of this.parts || []) {
            const { min, max } = part.solid.bounds;
            for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], min[k]); hi[k] = Math.max(hi[k], max[k]); }
            const c = this.plane && part.solid.section(this.plane), drawn = c ? c.solid : part.solid;
            if (!drawn) continue;
            const cuts = new Set(c ? c.faces : []), m = meshOf(drawn);
            const nodes = cad.show(this.scene, drawn, { color: part.color || [0.5, 0.55, 0.61], metallic: 0, roughness: 0.62, chord: m.chord, edges: false });
            const own = [nodes.faces, ...(cuts.size ? [this.faceMesh(drawn, cuts, [0.62, 0.3, 0.12], false)] : [])];
            this.shown.push({ ...part, drawn, cuts, nodes: own });
            this.nodes.push(...own);
        }
        if (this.shown.length || (this.parts || []).length) { this.lo = lo; this.hi = hi; this.reach = Math.max(1e-3, len(sub(hi, lo))); }
        this.lined = 0;
        this.repick();
        this.later();
    }

    // The edges as bars about as wide as a pen's line, made again when the eye has come much nearer or gone.
    outline() {
        const wide = 1.7 * this.pixel;
        if (this.lined && Math.abs(Math.log(wide / this.lined)) < 0.2) return;
        this.lined = wide;
        for (const s of this.shown) {
            const e = s.drawn.edgeMesh({ width: wide, chord: meshOf(s.drawn).chord }), [faces] = s.nodes, had = s.pen;
            s.pen = e.indices.length ? this.scene.createMesh({ positions: e.positions, normals: e.normals, indices: e.indices, color: [0.03, 0.035, 0.045], unlit: true }) : null;
            if (s.pen) { s.pen.position = faces.position; s.pen.quaternion = faces.quaternion; s.pen.visible = faces.visible; }
            s.nodes = [...s.nodes.filter((n) => n !== had), ...(s.pen ? [s.pen] : [])];
            this.nodes = [...this.nodes.filter((n) => n !== had), ...(s.pen ? [s.pen] : [])];
            if (had) had.destroy();
        }
    }

    /** Parts moved from where they are built, by name: { p, q }; null for all back in their places. */
    pose(moves) {
        this.away = !!moves;     // nothing is picked while parts are not where they are built
        for (const s of this.shown) {
            const m = (moves && moves[s.name]) || { p: [0, 0, 0], q: [0, 0, 0, 1] };
            for (const n of s.nodes) { n.position = m.p; n.quaternion = m.q; }
        }
        this.later();
    }

    /** A coloured mesh in the place of the parts, at { p, q }; null for the parts again. */
    paint(mesh, at = null) {
        this.away = !!mesh;
        if (this.painted) { this.painted.destroy(); this.painted = null; }
        for (const n of this.nodes) n.visible = !mesh;
        if (mesh) {
            const { positions, normals, colors, indices } = mesh;
            this.painted = this.scene.createMesh({ positions, normals, colors, indices, metallic: 0, roughness: 0.8 });
            if (at) { this.painted.position = at.p; this.painted.quaternion = at.q; }
        }
        this.later();
    }

    // Some faces of a solid again, a little nearer to the eye, in a colour.
    faceMesh(solid, faces, color, unlit) {
        const m = meshOf(solid), indices = [];
        for (const f of faces) for (const t of m.of[f] || []) indices.push(m.indices[3 * t], m.indices[3 * t + 1], m.indices[3 * t + 2]);
        return this.scene.createMesh({ positions: m.positions, normals: m.normals, indices: new Uint32Array(indices), color, unlit, metallic: 0, roughness: 0.7, depthBias: [-1, -1] });
    }

    /** Faces to point out: [{ part, face }] of what is shown. */
    point(list) {
        for (const n of this.marks) n.destroy();
        this.marks = [];
        for (const s of this.shown) {
            const soft = list.filter((k) => k.part === s && !this.picked.some((p) => p.part === s && p.kind === 'face' && p.data.id === k.face)).map((k) => k.face);
            if (soft.length) this.marks.push(this.faceMesh(s.drawn, soft, [0.2, 0.32, 0.55], false));
            const hard = this.picked.filter((p) => p.part === s && p.kind === 'face').map((p) => p.data.id);
            if (hard.length) this.marks.push(this.faceMesh(s.drawn, hard, [0.16, 0.42, 0.9], false));
        }
        this.pointed = list;
        this.later();
    }

    // ── The eye ─────────────────────────────────────────────────────────────

    get back() {
        const { yaw, pitch } = this.cam, c = Math.cos(pitch * RAD);
        return [c * Math.cos(yaw * RAD), c * Math.sin(yaw * RAD), Math.sin(pitch * RAD)];
    }
    get options() {
        const { target, yaw, pitch, size } = this.cam, s = Math.sin(pitch * RAD), far = 4 * this.reach + size;
        // Up is square to the way of looking, so that straight down is a way like any other.
        const up = [-s * Math.cos(yaw * RAD), -s * Math.sin(yaw * RAD), Math.cos(pitch * RAD)];
        return { mode: 'orthographic', size, near: 0.01 * far, far: 2 * far, position: add(target, this.back, far), target: target.slice(), up };
    }
    get width() { return this.root.clientWidth; }
    get height() { return this.root.clientHeight; }
    /** Millimetres to a pixel. */
    get pixel() { return this.cam.size / Math.max(1, this.height); }
    place(p) { return worldToScreen(p, this.view, this.width, this.height); }
    ray(x, y) { return screenRay(this.view, this.width, this.height, x, y); }

    /** From a side: 'iso', 'front', 'right' or 'top', with all of the part in sight. */
    look(name) {
        if (VIEWS[name]) [this.cam.yaw, this.cam.pitch] = VIEWS[name];
        if (!this.lo) return;
        this.cam.target = [0, 1, 2].map((k) => (this.lo[k] + this.hi[k]) / 2);
        const { up } = this.options, right = [up[1] * this.back[2] - up[2] * this.back[1], up[2] * this.back[0] - up[0] * this.back[2], up[0] * this.back[1] - up[1] * this.back[0]];
        const wide = (d) => [0, 1, 2].reduce((s, k) => s + Math.abs(d[k]) * (this.hi[k] - this.lo[k]), 0);
        this.cam.size = Math.max(1e-3, 1.45 * Math.max(wide(up), wide(right) * this.height / Math.max(1, this.width)));
        this.later();
    }

    later() {
        if (this.waiting) return;
        this.waiting = true;
        requestAnimationFrame(() => { this.waiting = false; this.draw(); });
    }

    // ── Picking ─────────────────────────────────────────────────────────────

    /** The nearest face under a pixel: { part, face, point, t }, or null. */
    faceAt(x, y) {
        const { origin: o, dir: d } = this.ray(x, y);
        let best = null;
        for (const part of this.shown) {
            const m = meshOf(part.drawn), { positions: P, indices: I } = m;
            for (let i = 0; i < I.length; i += 3) {
                const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2];
                const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
                const px = d[1] * vz - d[2] * vy, py = d[2] * vx - d[0] * vz, pz = d[0] * vy - d[1] * vx, det = ux * px + uy * py + uz * pz;
                if (!(det > 1e-14)) continue;   // from behind, or along it
                const sx = o[0] - P[a], sy = o[1] - P[a + 1], sz = o[2] - P[a + 2], u = (sx * px + sy * py + sz * pz) / det;
                if (u < 0 || u > 1) continue;
                const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
                if (v < 0 || u + v > 1) continue;
                const t = (vx * qx + vy * qy + vz * qz) / det;
                if (t > 0 && (!best || t < best.t)) best = { part, face: m.faces[i / 3], t };
            }
        }
        return best && { ...best, point: add(o, d, best.t) };
    }

    /** The edge near a pixel that is in sight, or null. */
    edgeAt(x, y, hit) {
        const { origin, dir } = this.ray(x, y);
        let best = null, near = 6;
        for (const part of this.shown) for (const e of this.edgesOf(part)) {
            const pts = e.points.map((p) => this.place(p));
            for (let i = 0; i + 1 < pts.length; i++) {
                const a = pts[i], b = pts[i + 1], w = [b.x - a.x, b.y - a.y], l = w[0] * w[0] + w[1] * w[1];
                const t = l > 0 ? Math.max(0, Math.min(1, ((x - a.x) * w[0] + (y - a.y) * w[1]) / l)) : 0, far = Math.hypot(a.x + w[0] * t - x, a.y + w[1] * t - y);
                if (!(far < near)) continue;
                const p = add(e.points[i], sub(e.points[i + 1], e.points[i]), t);
                // Hidden behind the face that is under the pointer?
                if (hit && dot(sub(p, origin), dir) > hit.t + 8 * this.pixel) continue;
                near = far;
                best = { kind: 'edge', part, data: e.edge, points: e.points, point: p };
            }
        }
        return best;
    }

    edgesOf(part) { return part.edges || (part.edges = part.drawn.edges().map((edge) => ({ edge, points: pointsOf(edge) }))); }

    /** What is under a pixel: an item for measure.js, with its part. */
    itemAt(x, y) {
        const hit = this.faceAt(x, y), edge = this.edgeAt(x, y, hit);
        return edge || (hit && { kind: 'face', part: hit.part, data: hit.part.drawn.faces(hit.face)[0], point: hit.point });
    }

    pick(list) {
        this.picked = list;
        this.point(this.pointed || []);
        this.emit('pick', list);
    }

    // After a change, the same faces and edges again: those that are most alike.
    repick() {
        const next = [];
        for (const p of this.picked) {
            const part = this.shown.find((s) => s.name === p.part.name);
            if (!part) continue;
            const tags = (f) => JSON.stringify([f.type, f.tags]);
            const list = p.kind === 'face' ? part.drawn.faces((f) => tags(f) === tags(p.data)) : this.edgesOf(part).map((e) => e.edge).filter((e) => e.type === p.data.type && e.closed === p.data.closed);
            if (!list.length) continue;
            const at = (d) => (p.kind === 'face' ? d.center : d.mid), data = list.reduce((b, d) => (len(sub(at(d), at(p.data))) < len(sub(at(b), at(p.data))) ? d : b));
            next.push({ ...p, part, data, point: add(p.point, sub(at(data), at(p.data))), points: p.kind === 'edge' ? pointsOf(data) : undefined });
        }
        this.picked = next;
        this.point([]);
        this.emit('repick', next);
    }

    // ── The pointer ─────────────────────────────────────────────────────────

    wire() {
        const { canvas, cam } = this;
        this.root.addEventListener('contextmenu', (e) => e.preventDefault());
        canvas.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const at = localPoint(canvas, e), dim = e.button === 0 && this.handleAt(...at);
            if (dim) { this.drag(dim, e); return; }
            const pan = e.button === 1 || e.shiftKey;
            let x = e.clientX, y = e.clientY, moved = 0;
            trackDrag((m) => {
                const dx = m.clientX - x, dy = m.clientY - y;
                x = m.clientX; y = m.clientY;
                moved += Math.abs(dx) + Math.abs(dy);
                if (moved < 4) return;
                if (pan) {
                    const { up } = this.options, b = this.back, right = [up[1] * b[2] - up[2] * b[1], up[2] * b[0] - up[0] * b[2], up[0] * b[1] - up[1] * b[0]];
                    cam.target = add(add(cam.target, right, -dx * this.pixel), up, dy * this.pixel);
                } else {
                    cam.yaw -= dx * 0.4;
                    cam.pitch = Math.max(-90, Math.min(90, cam.pitch + dy * 0.4));
                }
                this.later();
            }, () => {
                if (moved >= 4 || e.button !== 0 || this.away) return;
                const item = this.itemAt(...at);
                this.pick(!item ? [] : e.shiftKey && this.picked.length ? [this.picked[0], item] : [item]);
            });
        });
        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const [x, y] = localPoint(canvas, e), before = this.ray(x, y).origin, k = Math.exp(e.deltaY * 0.001);
            cam.size = Math.max(this.reach / 1000, Math.min(this.reach * 20, cam.size * k));
            this.view = this.options;
            const after = this.ray(x, y).origin, shift = sub(before, after);
            // Only across the view: how far off the eye stands goes with the size.
            cam.target = add(add(cam.target, shift), this.back, -dot(shift, this.back));
            this.later();
        }, { passive: false });
        canvas.addEventListener('mousemove', (e) => { if (!e.buttons) canvas.style.cursor = this.handleAt(...localPoint(canvas, e)) ? 'move' : 'default'; });
    }

    // ── Dimensions ──────────────────────────────────────────────────────────

    /** The dimensions to show, from dims.js. */
    setDims(dims) {
        this.dims = dims;
        this.later();
    }

    handleAt(x, y) { return this.dims.find((d) => d.lever && d.at && Math.hypot(d.at.b.x - x, d.at.b.y - y) < 8) || null; }

    /** Drag the end of a dimension: 'drag' says what its number is to be, in the program's own terms. */
    drag(dim, e) {
        const g = pull(dim), a = this.place(dim.b), b = this.place(add(dim.b, g)), s = [b.x - a.x, b.y - a.y], per = s[0] * s[0] + s[1] * s[1];
        const { k, at } = dim.lever, x = e.clientX, y = e.clientY;
        if (!(per > 1e-12)) return;
        this.dragging = dim.key;
        this.emit('dragstart', dim);
        let last = '';
        trackDrag((m) => {
            const fine = m.ctrlKey ? 0.1 : 1, wide = Math.sqrt(per) * Math.abs(k), step = (STEPS.find((v) => v * wide >= 3) || 100) * fine;
            let v = at + ((m.clientX - x) * s[0] + (m.clientY - y) * s[1]) / per / k;
            // A size stays a size.
            if (at > 0) v = Math.max(step, v);
            const text = written(v, step);
            if (text === last) return;
            last = text;
            this.emit('drag', { dim, text });
        }, () => { this.dragging = null; this.emit('dragend', dim); });
    }

    label(d) {
        let el = this.labelOf.get(d.key);
        if (!el) {
            el = h('div.dim', { dataset: { key: d.key } });
            el.addEventListener('mousedown', (e) => {
                const dim = this.dims.find((k) => k.key === d.key);
                if (e.button !== 0 || !dim || el.querySelector('input')) return;
                e.preventDefault();
                e.stopPropagation();
                if (dim.lever) this.drag(dim, e);
            });
            el.addEventListener('dblclick', () => this.typeIn(el, d.key));
            this.labels.append(el);
            this.labelOf.set(d.key, el);
        }
        return el;
    }

    // Type the value itself.
    typeIn(el, key) {
        const dim = this.dims.find((k) => k.key === key);
        if (!dim || !dim.lever || el.querySelector('input')) return;
        const input = h('input', { value: mm(dim.value) });
        const end = (take) => {
            if (!input.isConnected) return;
            const v = Number(input.value), now = this.dims.find((k) => k.key === key);
            input.remove();
            el.textContent = '';
            this.later();
            if (take && now && now.lever && input.value.trim() && Number.isFinite(v) && v !== now.value) this.emit('typed', { dim: now, text: written((v - now.lever.c) / now.lever.k, 1e-6) });
        };
        el.textContent = '';
        el.append(input);
        input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
        input.addEventListener('blur', () => end(true));
        input.focus();
        input.select();
    }

    // ── Drawing over it ─────────────────────────────────────────────────────

    draw() {
        const w = this.width, H = this.height, k = devicePixelRatio || 1, { over } = this;
        if (!w || !H) return;
        this.outline();
        this.view = this.options;
        this.scene.setCamera(this.view);
        // Lit from over the reader's left shoulder, whichever way the part is turned.
        const { up } = this.view, b = this.back, right = [up[1] * b[2] - up[2] * b[1], up[2] * b[0] - up[0] * b[2], up[0] * b[1] - up[1] * b[0]];
        this.lights[0].direction = unit(add(add(b.map((v) => -v), up, -0.7), right, 0.5));
        this.lights[1].direction = unit(add(add(b.map((v) => -v), up, 0.3), right, -0.9));
        if (over.width !== Math.round(w * k) || over.height !== Math.round(H * k)) { over.width = Math.round(w * k); over.height = Math.round(H * k); }
        const c = over.getContext('2d');
        c.setTransform(k, 0, 0, k, 0, 0);
        c.clearRect(0, 0, w, H);
        for (const p of this.picked) if (p.kind === 'edge') this.line(c, p.points.map((q) => this.place(q)), this.colors.accent, 3);
        const { gap } = this;
        if (gap && gap.a) {
            const ends = [gap.a, gap.b].map((p) => this.place(p));
            this.line(c, ends, this.colors.accent, 1.5);
            for (const p of ends) { c.fillStyle = this.colors.accent; c.beginPath(); c.arc(p.x, p.y, 3, 0, 7); c.fill(); }
        }
        this.drawDims(c);
        this.emit('drawn');
    }

    line(c, pts, color, width) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath();
        pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
        c.stroke();
    }

    drawDims(c) {
        const used = new Set(), taken = [];
        for (const d of this.dims) {
            const off = d.side ? unit(sub(d.side, d.a)).map((v) => v * OFFSET * this.pixel) : [0, 0, 0];
            const p = this.place(d.a), q = this.place(d.b), a = this.place(add(d.a, off)), b = this.place(add(d.b, off)), l = Math.hypot(b.x - a.x, b.y - a.y);
            d.at = null;
            // Seen end on there is nothing to read or to pull.
            if (l < 5 && this.dragging !== d.key) continue;
            d.at = { a, b };
            const color = d.lever ? this.colors.accent : this.colors.muted;
            if (d.side) { c.globalAlpha = 0.45; this.line(c, [p, a], color, 1); this.line(c, [q, b], color, 1); c.globalAlpha = 1; }
            this.line(c, [a, b], color, 1);
            const u = [(b.x - a.x) / (l || 1), (b.y - a.y) / (l || 1)];
            for (const [e, s] of d.kind === 'R' || d.kind === 'C' ? [[b, -1]] : [[a, 1], [b, -1]]) {
                c.fillStyle = color;
                c.beginPath();
                c.moveTo(e.x, e.y);
                c.lineTo(e.x + s * u[0] * 8 - u[1] * 2.5, e.y + s * u[1] * 8 + u[0] * 2.5);
                c.lineTo(e.x + s * u[0] * 8 + u[1] * 2.5, e.y + s * u[1] * 8 - u[0] * 2.5);
                c.fill();
            }
            if (d.lever) { c.beginPath(); c.arc(b.x, b.y, 3.5, 0, 7); c.fillStyle = this.colors.back; c.fill(); c.lineWidth = 1.5; c.stroke(); }
            const el = this.label(d), text = (d.kind === 'C' ? '' : d.kind) + mm(d.value);
            used.add(d.key);
            if (!el.querySelector('input') && el.textContent !== text) el.textContent = text;
            el.classList.toggle('still', !d.lever);
            const wide = el.offsetWidth || 24, tall = el.offsetHeight || 18;
            // On a short line it would cover what is measured: there it stands beyond the end.
            const mid = d.kind === 'R' || d.kind === 'C' || l < Math.abs(u[0]) * wide + Math.abs(u[1]) * tall + 20 ? { x: b.x + u[0] * (wide / 2 + 8), y: b.y + u[1] * (tall / 2 + 8) } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            // Below the ones that are there already.
            for (let i = 0; i < 12 && taken.some((r) => Math.abs(r.x - mid.x) < (r.w + wide) / 2 && Math.abs(r.y - mid.y) < (r.h + tall) / 2); i++) mid.y += tall * 0.6;
            taken.push({ ...mid, w: wide, h: tall });
            el.style.left = `${Math.round(mid.x - wide / 2)}px`;
            el.style.top = `${Math.round(mid.y - tall / 2)}px`;
            el.style.visibility = 'visible';
        }
        for (const [key, el] of this.labelOf) if (!used.has(key)) { el.remove(); this.labelOf.delete(key); }
    }
}
