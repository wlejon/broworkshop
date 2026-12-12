// lib/city/building_render.js — every mass of a city as two instanced draws
// (walls box, roof prism) through building.bk, and a third for the walls of
// the few buildings open to their rooms (their windows cut). The mass
// records are the instance data; nothing per building lives on the CPU side
// of a frame.

import { MASS_FLOATS } from "./buildings.js";

/** The most masses drawn open at once (setOpen). */
export const MAX_OPEN = 64;

/** The g0*, g1* uniforms of a node whose shader takes facade.bk's blown_at for two impacts
 *  (building.bk): `g` up to two { x, z, age, r }. */
export function glassUniforms(node, g = []) {
    for (let k = 0; k < 2; k++) {
        const b = g[k];
        node.setShaderUniform(`g${k}x`, b ? b.x : 0);
        node.setShaderUniform(`g${k}z`, b ? b.z : 0);
        node.setShaderUniform(`g${k}age`, b ? b.age : 0);
        node.setShaderUniform(`g${k}r`, b ? b.r : 0);
    }
}

// building.bk's rise, off: every mass stands.
const STILL = { rise_t: 0, rise_x: 0, rise_z: 0, rise_speed: 0 };
const RISE_S = 1.1, RISE_JITTER = 0.6;   // (building.bk's)

/** facade.bk's source: the surface of a mass, which building.bk and destruction.bk import. */
export function facadeSource() {
    return require('fs').readFileSync(bro.resolvePath('/lib/city/facade.bk'), 'utf8');
}

/** rooms.bk's source: the room behind a window, which facade.bk imports. */
export function roomsSource() {
    return require('fs').readFileSync(bro.resolvePath('/lib/city/rooms.bk'), 'utf8');
}

/** entry.bk's source: a front door, a garage door and the lamp by a home's door, which facade.bk imports. */
export function entrySource() {
    return require('fs').readFileSync(bro.resolvePath('/lib/city/entry.bk'), 'utf8');
}

/** signs.bk's source: a shop's fascia and its name, which facade.bk imports. */
export function signsSource() {
    return require('fs').readFileSync(bro.resolvePath('/lib/city/signs.bk'), 'utf8');
}

/** pattern.bk's source: filtered steps, pulses and noise, which facade.bk and piece.bk import. */
export function patternSource() {
    return require('fs').readFileSync(bro.resolvePath('/lib/city/pattern.bk'), 'utf8');
}

/** piece.bk's source: how a piece of a building is drawn, which destruction.bk imports (with facade). */
export function pieceSource() {
    return require('fs').readFileSync(bro.resolvePath('/lib/city/piece.bk'), 'utf8');
}

function boxMesh() {
    // Unit box, 4 vertices a face so normals are flat.
    const P = [], N = [], I = [];
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    for (const [n, a, b] of faces) {
        const base = P.length / 3;
        for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            P.push(0.5 * (n[0] + sa * a[0] + sb * b[0]), 0.5 * (n[1] + sa * a[1] + sb * b[1]), 0.5 * (n[2] + sa * a[2] + sb * b[2]));
            N.push(...n);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return { P, N, I };
}

function roofMesh() {
    // Prism: base rectangle x,z in [-0.5,0.5] at y 0, ridge along x at y 1, z 0.
    // Normals only carry which face it is; the vertex stage computes real ones.
    const P = [], N = [], I = [];
    const quad = (v, n) => { const b = P.length / 3; for (const p of v) { P.push(...p); N.push(...n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const tri = (v, n) => { const b = P.length / 3; for (const p of v) { P.push(...p); N.push(...n); } I.push(b, b + 1, b + 2); };
    quad([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0], [-0.5, 1, 0]], [0, 0.7, 0.7]);
    quad([[0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, 0], [0.5, 1, 0]], [0, 0.7, -0.7]);
    // Ends: quads so a hip can pull the ridge in (the two top vertices coincide for a gable).
    quad([[0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, 0], [0.5, 1, 0]], [1, 0, 0]);
    quad([[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [-0.5, 1, 0]], [-1, 0, 0]);
    return { P, N, I };
}

// `sunk`: made with every mass under the ground, for rise() to bring up.
export async function createBuildingRenderer(scene, masses, src, { sunk = false } = {}) {
    const STILL0 = sunk ? { ...STILL, rise_t: -1e6, rise_speed: 1 } : STILL;
    const { Mesh } = bro.mesh;
    const mk = ({ P, N, I }) => new Mesh({ positions: new Float32Array(P), normals: new Float32Array(N), indices: new Uint32Array(I) });
    const D = masses.data, count = masses.count;
    const massBuf = bro.kernel.createBuffer(D.byteLength);
    massBuf.write(D);

    // Each part's instances: every mass's walls, the pitched masses' roofs.
    // An instance names its mass (`ids`), and carries a sphere the GPU culls
    // it by in every view.
    const parts = [];
    for (const part of [0, 1]) {
        const ids = [];
        for (let i = 0; i < count; i++) if (part === 0 || D[i * MASS_FLOATS + 12] > 0.5) ids.push(i);
        const spheres = new Float32Array(ids.length * 4);
        ids.forEach((i, k) => {
            const o = i * MASS_FLOATS;
            const hw = D[o + 4], h = D[o + 5], hd = D[o + 6], plinth = D[o + 9], roofH = D[o + 13];
            const top = h + (part ? roofH : 0), bot = part ? h : -plinth;
            spheres[4 * k] = D[o]; spheres[4 * k + 1] = D[o + 1] + (top + bot) * 0.5; spheres[4 * k + 2] = D[o + 2];
            spheres[4 * k + 3] = Math.hypot(hw + 0.5, hd + 0.5, (top - bot) * 0.5);
        });
        parts.push({ part, ids: new Int32Array(ids), spheres });
    }

    const nodes = [];
    // (Where the masses changed since they were last bound: each one's box, so a building
    // taken down redraws its own shadow's pages, not the whole city's.)
    let boxes = [];
    const changed = (i) => {
        const o = i * MASS_FLOATS, r = Math.hypot(D[o + 4], D[o + 6]) + 0.5;
        boxes.push(D[o] - r, D[o + 1] - D[o + 9], D[o + 2] - r, D[o] + r, D[o + 1] + D[o + 5], D[o + 2] + r);
    };
    const bind = () => {
        for (const nd of nodes) { if (boxes.length) nd.editBoxes(boxes); nd.setShaderBuffer('masses', massBuf); }
        boxes = [];
    };
    for (const { part, ids, spheres } of parts) {
        const node = scene.createInstancedMesh({
            name: part ? 'city_roofs' : 'city_walls',
            mesh: mk(part ? roofMesh() : boxMesh()),
            capacity: ids.length,
            instances: new Float32Array(0),
            color: [1, 1, 1],
            castsShadow: true,
            receivesShadow: true,
        });
        node.setCullBounds([-20000, -1000, -20000], [20000, 2000, 20000]);
        await node.setShaderAsync({ module: src, file: 'lib/city/building.bk', modules: { facade: facadeSource(), rooms: roomsSource(), pattern: patternSource(), entry: entrySource(), signs: signsSource() }, uniforms: { night: 0, room_day: 60, room_night: 5, part, cut: 0, ...STILL0 } });
        node.setShaderBuffer('masses', massBuf);
        node.setShaderBuffer('ids', bro.kernel.createBuffer(ids));
        node.setInstanceCount(ids.length);
        node.setInstanceCullSpheres(bro.kernel.createBuffer(spheres));
        // The hook places every vertex from the records alone: a still caster
        // (but for while it rises).
        node.hookStill = !sunk;
        nodes.push(node);
    }
    // The open buildings' walls (setOpen): the few whose windows are cut to
    // their rooms, drawn apart with the alpha cutoff, so the city's walls
    // keep their early depth test.
    const openWalls = scene.createInstancedMesh({
        name: 'city_walls_open',
        mesh: mk(boxMesh()),
        capacity: MAX_OPEN,
        instances: new Float32Array(0),
        color: [1, 1, 1],
        castsShadow: true,
        receivesShadow: true,
    });
    openWalls.setCullBounds([-20000, -1000, -20000], [20000, 2000, 20000]);
    await openWalls.setShaderAsync({ module: src, file: 'lib/city/building.bk', modules: { facade: facadeSource(), rooms: roomsSource(), pattern: patternSource(), entry: entrySource(), signs: signsSource() }, uniforms: { night: 0, room_day: 60, room_night: 5, part: 0, cut: 1, ...STILL0 } });
    openWalls.setShaderBuffer('masses', massBuf);
    const openIds = new Int32Array(MAX_OPEN + 1);
    const openBuf = bro.kernel.createBuffer(openIds.byteLength);
    openBuf.write(openIds);
    openWalls.setShaderBuffer('ids', openBuf);
    openWalls.setInstanceCount(0);
    openWalls.visible = false;
    openWalls.alphaCutoff = 0.5;
    // Drawn first: a cut is tested for depth after it shades, so whatever is
    // drawn before it shades under it too; drawn first, it shades only
    // itself (a few near buildings), and everything behind it is rejected
    // early against its depth.
    openWalls.drawOrder = 0;
    nodes.push(openWalls);
    let open = [];
    let rising = null;
    const setRise = (u) => { for (const nd of nodes) for (const [k, v] of Object.entries(u)) nd.setShaderUniform(k, v); };
    return {
        /**
         * Raise the city out of the ground: a front from `from` ([x, z]) out
         * at `speed` m/s, each mass coming up once it is reached. Resolves
         * when the last stands. (Its shadows are drawn every frame meanwhile:
         * the hook is not still while it moves.)
         */
        rise({ from, speed }) {
            let far = 0;
            for (let i = 0; i < count; i++) far = Math.max(far, Math.hypot(D[i * MASS_FLOATS] - from[0], D[i * MASS_FLOATS + 2] - from[1]));
            return new Promise((resolve) => {
                rising = { t: 0, end: far / speed + RISE_JITTER + RISE_S, resolve };
                for (const nd of nodes) nd.hookStill = false;
                setRise({ rise_t: 0, rise_x: from[0], rise_z: from[1], rise_speed: speed });
            });
        },
        get rising() { return rising != null; },
        /** Each frame: the rise's clock. */
        update(dt) {
            if (!rising) return;
            rising.t += dt;
            if (rising.t < rising.end) { setRise({ rise_t: rising.t }); return; }
            setRise(STILL);
            for (const nd of nodes) nd.hookStill = nd !== openWalls;
            const done = rising.resolve; rising = null; done();
        },
        nodes,
        walls: nodes[0],
        openWalls,
        masses: massBuf,   // the masses as the shaders read them (tests rewrite one)
        /** Draw masses `ids` (at most MAX_OPEN) apart, their windows cut
         *  through to their rooms by building.bk's `open_state`. */
        setOpen(ids) {
            const next = ids.slice(0, MAX_OPEN);
            if (next.length === open.length && next.every((v, k) => v === open[k])) return;
            const flip = (i, on) => {
                const o = i * MASS_FLOATS;
                D[o + 14] = on ? Math.round(D[o + 14]) | 16 : Math.round(D[o + 14]) & ~16;
                massBuf.write(D.subarray(o, o + MASS_FLOATS), o * 4);
            };
            for (const i of open) flip(i, false);
            for (const i of next) flip(i, true);
            open = next;
            openIds.fill(0); openIds[0] = next.length; openIds.set(next, 1);
            openBuf.write(openIds);
            openWalls.setInstanceCount(next.length);
            openWalls.visible = next.length > 0;
            // Where it draws: the open masses' walls. Its hook is not still
            // (the cut fades in place), so its shadow is drawn every frame
            // into the overlays of the pages this box touches; the city's
            // box would be every page the view needs.
            if (next.length) {
                const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
                for (const i of next) {
                    const o = i * MASS_FLOATS, r = Math.hypot(D[o + 4], D[o + 6]) + 0.5;
                    lo[0] = Math.min(lo[0], D[o] - r); hi[0] = Math.max(hi[0], D[o] + r);
                    lo[1] = Math.min(lo[1], D[o + 1] - D[o + 9]); hi[1] = Math.max(hi[1], D[o + 1] + D[o + 5]);
                    lo[2] = Math.min(lo[2], D[o + 2] - r); hi[2] = Math.max(hi[2], D[o + 2] + r);
                }
                openWalls.setCullBounds(lo, hi);
            }
            // (Not bound again: the walls' cached shadows may keep the open
            // masses, which the open node casts the same.)
        },
        /** Stop drawing masses `ids`: taken down (flag 4: destruction draws
         *  them as their pieces, and they are gone to everything else), or,
         *  with `view`, out of sight only (flag 8: a camera's cutaway; they
         *  still stand and break, and their pieces are out of sight too). */
        hide(ids, { view = false } = {}) {
            const bit = view ? 8 : 4;
            for (const i of ids) {
                const o = i * MASS_FLOATS;
                D[o + 14] = Math.round(D[o + 14]) | bit;
                massBuf.write(D.subarray(o, o + MASS_FLOATS), o * 4);
                changed(i);
            }
            // (Bound again: the still walls' cached shadows are redrawn where they changed.)
            bind();
        },
        /** Masses `ids` taken down on the GPU already (a kernel set their flag 4): the same
         *  set here, so what writes a record back (setOpen, hide) keeps it, and what reads
         *  them here (the interiors) sees it; their shadows go at the next rebind(). */
        taken(ids) {
            for (let k = 0; k < ids.length; k++) { const o = ids[k] * MASS_FLOATS + 14; D[o] = Math.round(D[o]) | 4; changed(ids[k]); }
        },
        /** The masses' records changed on the GPU (a kernel set their flags): the still
         *  walls' cached shadows drawn again where taken() said. */
        rebind() { bind(); },
        /** Masses `ids`, taken down by `hide`, stand and draw again. */
        show(ids) {
            for (const i of ids) {
                const o = i * MASS_FLOATS;
                D[o + 14] = Math.round(D[o + 14]) & ~4;
                massBuf.write(D.subarray(o, o + MASS_FLOATS), o * 4);
                changed(i);
            }
            bind();
        },
        // (A lit room at night, 5 cd/m^2 per unit albedo: bright against the
        // night's fixed exposure, short of white, so its room and tint show.)
        /** The last two impacts' air blasts breaking the windows (facade.bk's blown_at): each
         *  { x, z, age (s since it struck), r (how far it wrecked) }, or none. */
        setGlass(g) { for (const nd of nodes) glassUniforms(nd, g); },
        setNight(n, dayK = 60, nightK = 5) { for (const nd of nodes) { nd.setShaderUniform('night', n); nd.setShaderUniform('room_day', dayK); nd.setShaderUniform('room_night', nightK); } },
    };
}
