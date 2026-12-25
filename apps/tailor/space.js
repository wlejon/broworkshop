// apps/tailor/space.js: the figure wearing it, turning slowly; the left button (or the right) turns the view, the wheel goes nearer.

import { trackDrag } from '/lib/kit/dom.js';
import { Camera, sceneViewport } from '/lib/kit/viewport3d.js';
import { DUMMY_COLOUR } from '/lib/tailor/picture.js';
import { lookOf, mix, tileOf } from './prints.js';

export class Space {
    constructor(canvas) {
        this.canvas = canvas;
        this.vp = sceneViewport(canvas, { orbit: { target: [0, 0.9, 0], dist: 3, fov: 30, near: 0.05, far: 60 }, controls: { minDist: 0.4, maxDist: 12 } });
        const scene = this.scene = this.vp.scene;
        scene.createLight({ type: 'directional', direction: [-0.55, -1, -0.8], color: [1, 0.97, 0.92], intensity: 3.4, castsShadow: true });
        // The side away from it is lit well enough that the cloth has its own colour there too.
        scene.createLight({ type: 'directional', direction: [0.85, -0.3, -0.45], color: [0.92, 0.95, 1], intensity: 1.3, castsShadow: false });
        scene.setMSAA(4);
        scene.setToneMap({ mode: 'agx' });
        scene.setAmbient({ color: [0.6, 0.61, 0.63], intensity: 1 });
        this.stage = scene.createMesh({ mesh: 'cylinder', radius: 0.75, halfHeight: 0.02, segments: 96, color: '#8d9094', roughness: 0.95 });
        this.group = scene.createNode();
        Object.assign(this, { nodes: [], solid: null, fabric: null, strain: false, turning: true, turn: 0.45, framed: '' });
        canvas.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            this.held = true;
            let a = e.clientX, b = e.clientY;
            trackDrag((m) => { Camera.orbitLook(this.vp.cam, m.clientX - a, m.clientY - b); a = m.clientX; b = m.clientY; }, () => { this.held = false; });
        });
        this.vp.onFrame((dt) => { if (this.turning && !this.held) this.face(this.turn + dt * 0.35); });
    }
    /** Turns the figure: 0 faces the eye, in radians. */
    face(angle) { this.turn = angle; this.group.setRotation(0, Math.sin(angle / 2), 0, Math.cos(angle / 2)); }

    /** Puts up what was hung. `kind`: another one is looked at anew, the same from where one looks. */
    show(solid, fabric, kind) {
        this.solid = solid;
        this.fabric = lookOf(fabric);
        this.dress();
        const P = solid.cloth.positions;
        let lo = Infinity, hi = -Infinity, wide = 0;
        for (let i = 0; i < P.length; i += 3) { lo = Math.min(lo, P[i + 1]); hi = Math.max(hi, P[i + 1]); wide = Math.max(wide, Math.abs(P[i]), Math.abs(P[i + 2])); }
        this.stage.setPosition(0, solid.dummy ? -0.02 : lo - 0.05, 0);
        this.reach = { mid: (lo + hi) / 2, high: hi - lo, wide };
        if (kind !== this.framed) { this.framed = kind; this.frame(); }
    }
    /** The whole garment in view, from a little above. */
    frame() {
        if (!this.reach) return;
        const { mid, high, wide } = this.reach, aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight), half = Math.max(high / 2 + 0.14, (wide + 0.08) / Math.max(0.3, aspect));
        this.vp.reframe([0, mid, 0], half / Math.tan(15 * Math.PI / 180) + wide * 0.6, { yaw: 0, pitch: -0.12 });
    }
    setStrain(on) { this.strain = on; this.dress(); }
    // The nodes for what there is, in its cloth or coloured by strain.
    dress() {
        for (const n of this.nodes) n.destroy();
        this.nodes = [];
        const { solid, fabric, strain } = this;
        if (!solid) return;
        const add = (options) => { const n = this.scene.createMesh(options); this.group.addChild(n); this.nodes.push(n); return n; }, { positions, normals, indices, uvs } = solid.cloth, tile = strain ? null : tileOf(fabric);
        const g = { positions, normals, indices };
        if (strain) g.colors = solid.cloth.strain;
        if (tile) { g.uvs = new Float32Array(uvs.length); for (let i = 0; i < uvs.length; i += 2) { g.uvs[i] = uvs[i] / tile.size[0]; g.uvs[i + 1] = -uvs[i + 1] / tile.size[1]; } }
        const { width, height } = tile ? tile.canvas : {}, image = tile ? tile.pixels || (tile.pixels = new Uint8Array(tile.canvas.getContext('2d').getImageData(0, 0, width, height).data)) : null;
        add({ mesh: new Mesh(g), color: strain || tile ? '#ffffff' : fabric.color, roughness: 0.92, twoSided: true, castsShadow: true, ...(tile ? { texture: { width, height, data: image } } : {}) });
        if (solid.dummy) add({ mesh: new Mesh(solid.dummy), color: Array.from(DUMMY_COLOUR), roughness: 0.75, castsShadow: true });
        const L = solid.lines;
        if (L.length) {
            const up = new Float32Array(L.length);
            for (let i = 1; i < up.length; i += 3) up[i] = 1;
            add({ mesh: { positions: L, normals: up, indices: Uint32Array.from({ length: L.length / 3 }, (_, i) => i) }, drawMode: 'lines', lineWidth: 1, color: strain ? '#4a4a4a' : mix(fabric.color, '#101216', 0.6), roughness: 1, castsShadow: false });
        }
        for (const p of solid.buttons) add({ mesh: 'sphere', radius: 0.0055, segments: 12, rings: 8, position: p, color: '#ece6d8', roughness: 0.4 });
    }

    /** What is seen, as ImageData. */
    picture({ width = 900, height = 1100, settle = 12 } = {}) {
        let image = null;
        this.scene.setCamera({ ...Camera.orbitViewOpts(this.vp.cam, this.canvas), aspect: width / height });
        for (let i = 0; i < Math.max(1, settle); i++) image = this.scene.captureFrame(width, height);
        return image;
    }
}
