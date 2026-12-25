// lock.js — the lock and its key in 3D, solids made by bro.cad after plan.js and cut through the middle.
//
// params: `key`, 'right' or 'wrong'; `push`, how far in it is, 0 to 1, or -1 for no key; `turn` of the plug, in degrees;
// `body` and `plug`, 1 with their front halves on and 0 with them taken off; `alone`, the key without the
// lock; `view`, [eye x, y, z, looked at x, y, z] in millimetres.

import { CEILING, CODES, DRIVER, FLOOR, FOV, LENGTH, LOWER, OUT, PIN, PINS, PLUG, POINT, TIP, edgeOf, lifts } from './plan.js';

const UNIT = 0.1, INK = '#3a2c25', AVERAGE = 6;
const LOOKS = {
    body: { color: '#a48f7b', cut: '#75594a' }, plug: { color: '#d99f33', cut: '#f0bf5a' },
    lower: { color: '#cf3f2a' }, driver: { color: '#2f8f6b' }, key: { color: '#b9bec2' }, spring: { color: '#5e6468' },
};

/** A mesh in millimetres as the scene has it. */
function sceneMesh({ positions, normals, indices }) {
    return { positions: Float32Array.from(positions, (v) => v * UNIT), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) };
}

/** A thing that moves as one: its faces, its cut faces and its edges. */
class Piece {
    constructor(scene, solid, look, cuts = []) {
        this.nodes = [];
        const m = solid.mesh({ chord: 0.01 }), cut = new Set(cuts), sides = [[], []];
        m.faces.forEach((f, i) => sides[cut.has(f) ? 1 : 0].push(m.indices[i * 3], m.indices[i * 3 + 1], m.indices[i * 3 + 2]));
        const put = (mesh, options) => this.nodes.push(scene.createMesh({ mesh: sceneMesh(mesh), metallic: 0, roughness: 0.55, castsShadow: true, ...options }));
        if (sides[0].length) put({ ...m, indices: sides[0] }, { color: look.color });
        if (sides[1].length) put({ ...m, indices: sides[1] }, { color: look.cut, roughness: 0.9 });
        put(solid.edgeMesh({ width: 0.13, chord: 0.02 }), { color: INK, roughness: 1, castsShadow: false });
    }

    /** At a place in millimetres, turned about the plug's axis. */
    set([x, y, z], degrees = 0, visible = true) {
        const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        for (const n of this.nodes) {
            n.visible = visible;
            n.position = [x * UNIT, (y * c - z * s) * UNIT, (y * s + z * c) * UNIT];
            n.rotation = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
        }
    }
}

const alongX = (radius, from, to) => bro.cad.cylinder(radius, to - from, { at: [from, 0, 0], axis: '+x' });
const upright = (radius, x, from, to) => bro.cad.cylinder(radius, to - from, { at: [x, from, 0], axis: '+y' });
const block = (x0, x1, y0, y1, z0, z1) => bro.cad.extrude(bro.cad.rect(x1 - x0, y1 - y0, { at: [(x0 + x1) / 2, (y0 + y1) / 2] }), z1 - z0, { plane: 'xy', from: z0, to: z1 });

/** A solid cut through the middle: its half behind and its half before, each with its cut faces told. */
function halves(solid) {
    const cut = (normal) => { const { solid: half, faces } = solid.section({ origin: [0, 0, 0], normal }); return [half, faces]; };
    return { back: cut([0, 0, 1]), front: cut([0, 0, -1]) };
}

function keySolid(code) {
    const upper = [];
    for (let i = 0; i <= (POINT + 3) * 10; i++) upper.push([i / 10 - 3, edgeOf(code, Math.min(POINT, i / 10 - 3))]);
    // Only where it bends: what is straight is one face.
    const bends = upper.filter(([x, y], i) => i === 0 || i === upper.length - 1 || Math.abs((upper[i + 1][1] - y) / (upper[i + 1][0] - x) - (y - upper[i - 1][1]) / (x - upper[i - 1][0])) > 1e-6);
    const blade = bro.cad.extrude([[-3, -5.5], [28, -5.5], ...bends.reverse()], 1.4, { plane: 'xy', from: -0.7, to: 0.7 });
    const bow = bro.cad.extrude(bro.cad.circle(8.6, { at: [-13, -1.6] }).with(bro.cad.circle(2.2, { at: [-17.4, -1.6] })), 2.2, { plane: 'xy', from: -1.1, to: 1.1 });
    return blade.add(bow, block(-6, -1.8, -6.2, 3, -1.1, 1.1));
}

/** Wire wound round, AVERAGE high from y = 0; it is stretched to what room there is. */
function springMesh() {
    const TURNS = 6, AROUND = 8, STEPS = TURNS * 28, R = 0.95, W = 0.2, positions = [], normals = [], indices = [];
    for (let i = 0; i <= STEPS; i++) {
        const a = i / STEPS * TURNS * 2 * Math.PI, y = W + (AVERAGE - 2 * W) * i / STEPS;
        for (let k = 0; k < AROUND; k++) {
            const b = k / AROUND * 2 * Math.PI, n = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
            normals.push(...n);
            positions.push(Math.cos(a) * R + n[0] * W, y + n[1] * W, Math.sin(a) * R + n[2] * W);
            if (i < STEPS) { const p = i * AROUND + k, q = i * AROUND + (k + 1) % AROUND; indices.push(p, p + AROUND, q, q, p + AROUND, q + AROUND); }
        }
    }
    return sceneMesh({ positions, normals, indices });
}

function lockSolids() {
    const chambers = (from, to) => PINS.map((x) => upright(PIN + 0.15, x, from, to));
    const cap = alongX(7.6, -1.6, 0), plug = alongX(PLUG, 0, LENGTH).add(cap).subtract(block(-3, 31, -6, 2.6, -0.9, 0.9), ...chambers(FLOOR, 8));
    const body = alongX(10, 0, LENGTH).add(block(0, LENGTH, 0, 20, -4.6, 4.6)).subtract(alongX(PLUG + 0.05, -1, LENGTH + 1), ...chambers(4, CEILING));
    const lower = LOWER.map((long, i) => bro.cad.cone(TIP, PIN, PIN - TIP, { axis: '+y' }).add(upright(PIN, 0, PIN - TIP, long + 0.5))
        // Its upper end is a piece of the plug's own edge.
        .intersect(bro.cad.cylinder(PLUG, 8, { at: [-4, long - PLUG, 0], axis: '+x' })));
    const driver = upright(PIN, 0, -0.4, DRIVER).subtract(bro.cad.cylinder(PLUG, 8, { at: [-4, -PLUG, 0], axis: '+x' }));
    return { plug: halves(plug), body: halves(body), lower, driver, cam: block(LENGTH, LENGTH + 2, -3, 13, -2.6, 2.6) };
}

export function create(scene, { width, height }) {
    scene.setTemporalAA(false);
    scene.setMSAA(4);
    scene.setBounce(false);
    // As printed: colours are to come out as they are, on paper that is not lit at all.
    scene.setToneMap({ mode: 'linear' });
    const pixels = new Float32Array(16 * 8 * 3);
    for (let i = 0; i < pixels.length; i += 3) pixels.set(i < pixels.length / 2 ? [1, 0.98, 0.94] : [0.62, 0.55, 0.46], i);
    scene.setEnvironment({ panorama: { pixels, width: 16, height: 8 }, intensity: 0.62, background: false });
    scene.createLight({ type: 'directional', direction: [0.45, -0.8, -0.75], color: [1, 0.97, 0.9], intensity: 1.9, castsShadow: true });

    const solids = lockSolids(), half = (name, side) => new Piece(scene, solids[name][side][0], LOOKS[name], solids[name][side][1]);
    const body = { back: half('body', 'back'), front: half('body', 'front') }, plug = { back: half('plug', 'back'), front: half('plug', 'front') };
    const cam = new Piece(scene, solids.cam, LOOKS.plug), lower = solids.lower.map((s) => new Piece(scene, s, LOOKS.lower)), drivers = PINS.map(() => new Piece(scene, solids.driver, LOOKS.driver));
    const keys = Object.fromEntries(Object.entries(CODES).map(([name, code]) => [name, new Piece(scene, keySolid(code), LOOKS.key)]));
    const coil = springMesh(), springs = PINS.map(() => scene.createMesh({ mesh: coil, color: LOOKS.spring.color, metallic: 0, roughness: 0.5, castsShadow: true }));

    const seek = (t, { params: { key = 'right', push = -1, turn = 0, body: shut = 0, plug: whole = 0, alone = false, view = [15, 9, 70, 16, 2, 0] } }) => {
        const up = lifts(key, Math.max(0, push)), shown = !alone;
        // A front half comes off towards the eye, and then goes down out of the picture.
        const off = (on) => [0, -60 * Math.max(0, 1 - on - 0.25) / 0.75, 14 * Math.min(1, (1 - on) / 0.25)];
        body.back.set([0, 0, 0], 0, shown);
        body.front.set(off(shut), 0, shown && shut > 0);
        plug.back.set([0, 0, 0], turn, shown);
        plug.front.set(off(whole), turn, shown && whole > 0);
        cam.set([0, 0, 0], turn, shown);
        for (const [name, piece] of Object.entries(keys)) piece.set([alone ? 0 : -(1 - push) * OUT, 0, 0], turn, name === key && (alone || push >= 0));
        PINS.forEach((x, i) => {
            // Where the lower pin has turned away, the edge of the plug bears the upper one.
            const cut = up[i] + LOWER[i], bottom = Math.abs(turn) > 5 ? PLUG : cut;
            lower[i].set([x, up[i], 0], turn, shown);
            drivers[i].set([x, bottom, 0], 0, shown);
            springs[i].visible = shown;
            springs[i].position = [x * UNIT, (bottom + DRIVER) * UNIT, 0];
            springs[i].scale = [1, (CEILING - bottom - DRIVER) / AVERAGE, 1];
        });
        scene.setCamera({ fov: FOV, position: view.slice(0, 3).map((v) => v * UNIT), target: view.slice(3).map((v) => v * UNIT), near: 0.5, far: 40, aspect: width / height });
    };
    return { seek };
}
