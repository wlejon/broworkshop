// lib/robot/show.js — arms, carts, boxes and maps in a bro.scene. A robot's z is
// up, the scene's is y: [x, y, z] stands at [x, z, -y] there.
//
//   const model = new ArmModel(scene, arm);   model.set(q);
//   const box = showBox(scene, [0.1, 0.1, 0.08], '#d1a054');   box.place(pose([0.4, 0, 0.04]));
//   showGrid(scene, map, { height: 0.4 });    new CartModel(scene, cart).set(cart.at);
//   scene.setCamera(cameraOn([0.3, 0, 0.3], 1.8));

import { quatYTo } from '/lib/kit/math3d.js';
import { moveShape } from './arm.js';
import { add, compose, dist, placeOf, pose, quaternion, sub, times, turn } from './common.js';

export const toScene = (p) => [p[0], p[2], -p[1]];
/** A pose's turn for a node whose mesh was made in the scene's axes. */
const turned = (T) => { const [x, y, z, w] = quaternion(T); return [x, z, -y, w]; };
const put = (node, p, q) => { node.position = toScene(p); node.quaternion = q; };

/** A box by its whole sizes, to be placed by a pose of its middle: { node, place(T), destroy() }. */
export function showBox(scene, size, color = '#c9a36a', more = {}) {
    const node = scene.createMesh({ mesh: 'box', width: size[0], height: size[2], depth: size[1], color, metallic: 0, roughness: 0.7, ...more });
    return { node, place(T) { put(node, placeOf(T), turned(T)); return this; }, destroy() { node.destroy(); } };
}

export class ArmModel {
    /** `color` of the links, `joint` of the joints' drums. */
    constructor(scene, arm, { color = '#e8752b', joint = '#33383d', foot = '#4a5056' } = {}) {
        this.arm = arm; this.parts = [];
        const rod = (s, i, c) => {
            const long = dist(s.a, s.b);
            this.parts.push({ i, s, node: scene.createMesh({ mesh: long > 1e-6 ? 'capsule' : 'sphere', radius: s.r, ...(long > 1e-6 ? { halfHeight: long / 2 } : {}), segments: 32, rings: 16, color: c, metallic: 0.1, roughness: 0.42 }) });
        };
        const shape = (s, i, c) => { if (s.kind === 'rod') rod(s, i, c); else this.parts.push({ i, s, node: scene.createMesh({ mesh: 'box', width: 2 * s.half[0], height: 2 * s.half[2], depth: 2 * s.half[1], color: c, metallic: 0.1, roughness: 0.5 }) }); };
        arm.foot.forEach((s) => shape(s, -1, foot));
        arm.joints.forEach((j, i) => {
            j.link.shapes.forEach((s) => shape(s, i, color));
            // A drum about the axis, a little wider than the link it turns.
            const r = Math.max(0.015, ...j.link.shapes.filter((s) => s.kind === 'rod').map((s) => s.r));
            this.parts.push({ i, s: { kind: 'drum', along: j.axis, r }, node: scene.createMesh({ mesh: 'cylinder', radius: r * 1.06, halfHeight: r * 1.05, segments: 40, color: joint, metallic: 0.4, roughness: 0.4 }) });
        });
        this.set(arm.home);
    }
    /** Stands the arm as its joints say. */
    set(q) {
        const F = this.arm.frames(q);
        for (const { i, s, node } of this.parts) {
            const T = i < 0 ? this.arm.base : F[i];
            if (s.kind === 'drum') { const d = turn(T, s.along); put(node, placeOf(T), quatYTo(...toScene(d))); continue; }
            const m = moveShape(T, s);
            if (m.kind === 'box') put(node, placeOf(m.pose), turned(m.pose)); else put(node, times(add(m.a, m.b), 0.5), quatYTo(...toScene(sub(m.b, m.a))));
        }
        return this;
    }
    destroy() { for (const p of this.parts) p.node.destroy(); this.parts = []; }
}

export class CartModel {
    constructor(scene, cart, { color = '#2f7d8c', dark = '#2a2d31' } = {}) {
        const r = cart.radius, w = cart.wheel, mesh = (o) => scene.createMesh({ metallic: 0.1, roughness: 0.5, segments: 40, ...o });
        this.parts = [
            { node: mesh({ mesh: 'cylinder', radius: r, halfHeight: 0.045, color }), at: [0, 0, w + 0.05] },
            { node: mesh({ mesh: 'cylinder', radius: r * 0.3, halfHeight: 0.025, color: dark }), at: [0, 0, w + 0.12] },
            { node: mesh({ mesh: 'box', width: 0.03, height: 0.03, depth: 0.08, color: '#f2c14e' }), at: [r * 0.92, 0, w + 0.06] },
            ...[-1, 1].map((s) => ({ node: mesh({ mesh: 'cylinder', radius: w, halfHeight: 0.012, color: dark }), at: [0, (s * cart.track) / 2, w], along: [0, 1, 0] })),
        ];
        this.set(cart.at);
    }
    /** Stands it at [x, y, heading]. */
    set([x, y, a]) {
        const c = Math.cos(a), s = Math.sin(a), T = pose([x, y, 0], [c, -s, 0, s, c, 0, 0, 0, 1]);
        for (const p of this.parts) { const U = compose(T, pose(p.at)); put(p.node, placeOf(U), p.along ? quatYTo(...toScene(turn(T, p.along))) : turned(U)); }
        return this;
    }
    destroy() { for (const p of this.parts) p.node.destroy(); this.parts = []; }
}

/** The taken squares of a map as walls `height` metres tall, one mesh of as few boxes as rows allow; its node. */
export function showGrid(scene, map, { height = 0.4, color = '#8d9399', from = 0.4, more = {} } = {}) {
    const P = [], N = [], I = [], { w, h, cell, lo, odds } = map;
    const face = (a, b, c, d, n) => { const k = P.length / 3; for (const p of [a, b, c, d]) { P.push(...toScene(p)); N.push(...toScene(n)); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const box = (x0, x1, y0, y1) => {
        const z = height, q = (x, y, u) => [x, y, u];
        face(q(x0, y0, z), q(x1, y0, z), q(x1, y1, z), q(x0, y1, z), [0, 0, 1]); face(q(x0, y0, 0), q(x1, y0, 0), q(x1, y0, z), q(x0, y0, z), [0, -1, 0]); face(q(x1, y1, 0), q(x0, y1, 0), q(x0, y1, z), q(x1, y1, z), [0, 1, 0]);
        face(q(x1, y0, 0), q(x1, y1, 0), q(x1, y1, z), q(x1, y0, z), [1, 0, 0]); face(q(x0, y1, 0), q(x0, y0, 0), q(x0, y0, z), q(x0, y1, z), [-1, 0, 0]);
    };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (!(odds[j * w + i] > from)) continue;
        const i0 = i;
        while (i + 1 < w && odds[j * w + i + 1] > from) i++;
        box(lo[0] + i0 * cell, lo[0] + (i + 1) * cell, lo[1] + j * cell, lo[1] + (j + 1) * cell);
    }
    if (!P.length) return null;
    return scene.createMesh({ positions: Float32Array.from(P), normals: Float32Array.from(N), indices: Uint32Array.from(I), color, metallic: 0, roughness: 0.8, ...more });
}

/** A camera on a place of the robot's world, for scene.setCamera: `far` metres off, from `turnTo` radians round and `up` radians up. */
export function cameraOn(target, far, { turnTo = -0.9, up = 0.45, fov = 38 } = {}) {
    const c = Math.cos(up) * far;
    return { fov, near: 0.02, far: 200, target: toScene(target), eye: toScene([target[0] + c * Math.cos(turnTo), target[1] + c * Math.sin(turnTo), target[2] + Math.sin(up) * far]) };
}
/** A lamp, a sky and a floor to see robots by; gives what puts them away again. */
export function studio(scene, { floor = '#b9bcc0', size = 6, middle = [0, 0], level = 0 } = {}) {
    const lamp = scene.createLight({ type: 'directional', direction: [-0.45, -1, -0.35], color: [1, 0.97, 0.92], intensity: 3, castsShadow: true }), fill = scene.createLight({ type: 'directional', direction: [0.6, -0.5, 0.7], color: [0.8, 0.88, 1], intensity: 0.9, castsShadow: false });
    const ground = showBox(scene, [size, size, 0.02], floor, { roughness: 0.9 }).place(pose([middle[0], middle[1], level - 0.01]));
    scene.setMSAA(4); scene.setToneMap({ mode: 'agx' }); scene.setAmbient({ color: [0.5, 0.56, 0.64], intensity: 0.5 });
    return () => { lamp.destroy(); fill.destroy(); ground.destroy(); };
}
