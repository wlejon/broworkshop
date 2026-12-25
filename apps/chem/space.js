// apps/chem/space.js: the model of the molecule, balls and sticks, turning by itself until it is taken hold of.

import { trackDrag } from '/lib/kit/dom.js';
import { quatYTo } from '/lib/kit/math3d.js';
import { Camera, localPoint, sceneViewport } from '/lib/kit/viewport3d.js';

const COLORS = { H: '#e9ebee', C: '#4a5058', N: '#3558e0', O: '#d8322c', F: '#6fd06a', Cl: '#33b04a', Br: '#9a3b1f', I: '#7a35a8', S: '#e0b92c', P: '#e07b28', B: '#e6a88f', Si: '#c7a77a', Na: '#8c5bd6', K: '#8f45c9', Li: '#b58be0', Mg: '#5f9f2a' }, OTHER = '#b58aa0';
const SIZES = { H: 0.22, C: 0.33, N: 0.32, O: 0.31, F: 0.29 }, GLOW = '#ffb400', STICK = 0.085;
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Space {
    /** `hooks`: light(atoms), held() when it is turned by hand. */
    constructor(canvas, hooks) {
        Object.assign(this, { canvas, hooks, model: null, balls: [], sticks: [], turning: true, over: null, held: false });
        this.vp = sceneViewport(canvas, { orbit: { target: [0, 0, 0], dist: 12, fov: 30, near: 0.1, far: 400 }, controls: { minDist: 3, maxDist: 200 } });
        const { scene } = this.vp;
        this.scene = scene;
        scene.createLight({ type: 'directional', direction: [-0.5, -0.8, -0.6], color: [1, 0.98, 0.95], intensity: 2.6, castsShadow: false });
        scene.createLight({ type: 'directional', direction: [0.7, 0.3, -0.5], color: [0.8, 0.88, 1], intensity: 1, castsShadow: false });
        scene.setMSAA(4); scene.setToneMap({ mode: 'agx' }); scene.setAmbient({ color: [0.6, 0.65, 0.72], intensity: 0.7 });
        this.vp.onFrame((dt) => { if (this.turning && !this.held && this.model) Camera.orbitLook(this.vp.cam, -0.35 * dt / (this.vp.cam.yawSpeed || 0.005), 0); });
        canvas.addEventListener('mousedown', (e) => { if (e.button !== 0) return; e.preventDefault(); let [a, b] = [e.clientX, e.clientY]; this.held = true; trackDrag((m) => { Camera.orbitLook(this.vp.cam, m.clientX - a, m.clientY - b); a = m.clientX; b = m.clientY; }, () => { this.held = false; }); });
        canvas.addEventListener('mousemove', (e) => { if (!this.held) this.point(this.under(...localPoint(canvas, e))); });
        canvas.addEventListener('mouseleave', () => this.point(null));
        new ResizeObserver(() => { if (this.model && canvas.clientWidth) this.fit(); }).observe(canvas);
    }
    point(i) { if (i === this.over) return; this.over = i; this.hooks.light(i === null ? [] : [i]); }
    /** The molecule's own atom under a pixel (a hydrogen counts as the atom it hangs on), or null. */
    under(x, y) {
        const r = this.vp.ray(x, y);
        if (!r) return null;
        let best = null, least = Infinity;
        for (const { atom, r: size } of this.balls) { const d = atom.at.map((v, k) => v - r.origin[k]), t = d[0] * r.dir[0] + d[1] * r.dir[1] + d[2] * r.dir[2], off = Math.hypot(...d.map((v, k) => v - t * r.dir[k])); if (t > 0 && off < size * 1.1 && t < least) { least = t; best = atom.of; } }
        return best;
    }

    /** Puts up a model of lib/chem's inSpace, or null for none. */
    show(model) {
        if (model === this.model) return;
        const first = !this.model;
        for (const b of this.balls) b.node.destroy();
        for (const n of this.sticks) n.destroy();
        this.model = model; this.balls = []; this.sticks = []; this.over = null;
        if (!model) return;
        for (const atom of model.atoms) { const r = SIZES[atom.el] || 0.42, color = COLORS[atom.el] || OTHER, node = this.scene.createMesh({ mesh: 'sphere', radius: r, segments: 32, rings: 20, color, metallic: 0, roughness: 0.35 }); node.position = atom.at; this.balls.push({ node, atom, r, color, lit: false }); }
        for (const b of model.bonds) {
            const p = model.atoms[b.a].at, q = model.atoms[b.b].at, d = unit(q.map((v, k) => v - p[k])), n = b.order, half = Math.hypot(...q.map((v, k) => v - p[k])) / 2;
            // Double bonds lie in the plane of what else the atoms hold.
            const other = model.bonds.flatMap((c) => (c === b ? [] : c.a === b.a || c.b === b.a ? [[c.a === b.a ? c.b : c.a, p]] : c.a === b.b || c.b === b.b ? [[c.a === b.b ? c.b : c.a, q]] : [])).map(([i, from]) => cross(d, model.atoms[i].at.map((v, k) => v - from[k]))).find((v) => Math.hypot(...v) > 0.2), side = unit(cross(other || cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), d));
            for (let k = 0; k < n; k++) { const off = (k - (n - 1) / 2) * 0.2, node = this.scene.createMesh({ mesh: 'cylinder', radius: n > 1 ? STICK * 0.72 : STICK, halfHeight: half, segments: 16, color: '#a4abb4', metallic: 0, roughness: 0.45 }); node.position = p.map((v, i) => (v + q[i]) / 2 + off * side[i]); node.quaternion = quatYTo(...d); this.sticks.push(node); }
        }
        this.wide = Math.max(1.6, ...model.atoms.map((a) => Math.hypot(...a.at) + 0.5)); this.fit(first);
    }
    /** The whole model in sight, from where it is seen or, at the `first`, from a little above. */
    fit(first = false) {
        this.vp.reframe([0, 0, 0], 1.08 * this.wide / Math.sin(15 * Math.PI / 180) / Math.min(1, (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1)), first ? { yaw: 0.35, pitch: -0.25 } : undefined);
    }
    /** Lights atoms of the molecule, their hydrogens with them. */
    light(atoms) { for (const b of this.balls) { const on = atoms.has(b.atom.of); if (on === b.lit) continue; b.lit = on; b.node.setMaterial({ color: on ? GLOW : b.color, emissive: on ? 0.5 : 0, emissiveColor: on ? GLOW : b.color }); } }
    /** What is seen, as ImageData. */
    picture({ width = 1200, height = 900, settle = 8 } = {}) { let image = null; this.scene.setCamera({ ...Camera.orbitViewOpts(this.vp.cam, this.canvas), aspect: width / height }); for (let i = 0; i < Math.max(1, settle); i++) image = this.scene.captureFrame(width, height); return image; }
    /** The page's pixel of an atom, for the tests. */
    page(i) { const s = this.vp.toScreen(this.model.atoms[i].at), r = this.canvas.getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; }
}
