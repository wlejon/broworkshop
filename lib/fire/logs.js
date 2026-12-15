// logs.js — sculpted firewood logs & sticks (wood.js) rendered with a shared
// subdivided unit-cylinder Mesh deformed in wood.bk into gnarled round branches
// and split-timber wedges, with per-segment burning waist thinning, directional
// charring, and dirty-checked transform/uniform updates (0 CPU on cold logs).
import { glowTexture } from "/lib/fire/glow.js";
import { MAX_SEGMENTS } from "/lib/fire/wood.js";

let text = null, table = null, unitLogMesh = null;

/** Build one shared subdivided unit cylinder (radius 1, y in [-1, 1], 14 radial x 10 axial rings). */
function getUnitLogMesh() {
    if (unitLogMesh) return unitLogMesh;
    const radial = 14, rings = 10;
    const vertsPerRing = radial + 1;
    const sideVerts = (rings + 1) * vertsPerRing;
    const capVerts = (radial + 2) * 2;
    const totalVerts = sideVerts + capVerts;
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = [];

    // Side rings
    let vi = 0;
    for (let r = 0; r <= rings; r++) {
        const v = r / rings;
        const y = v * 2 - 1;
        for (let s = 0; s <= radial; s++) {
            const u = s / radial;
            const a = u * Math.PI * 2;
            const cx = Math.cos(a), cz = Math.sin(a);
            positions[3 * vi] = cx; positions[3 * vi + 1] = y; positions[3 * vi + 2] = cz;
            normals[3 * vi] = cx; normals[3 * vi + 1] = 0; normals[3 * vi + 2] = cz;
            uvs[2 * vi] = u; uvs[2 * vi + 1] = v;
            vi++;
        }
    }
    for (let r = 0; r < rings; r++) {
        for (let s = 0; s < radial; s++) {
            const a = r * vertsPerRing + s;
            const b = a + 1;
            const c = a + vertsPerRing;
            const d = c + 1;
            indices.push(a, c, b, b, c, d);
        }
    }

    // Top (+1) and bottom (-1) end caps
    for (const sign of [1, -1]) {
        const centerIdx = vi;
        positions[3 * vi] = 0; positions[3 * vi + 1] = sign; positions[3 * vi + 2] = 0;
        normals[3 * vi] = 0; normals[3 * vi + 1] = sign; normals[3 * vi + 2] = 0;
        uvs[2 * vi] = 0.5; uvs[2 * vi + 1] = 0.5;
        vi++;
        const rimStart = vi;
        for (let s = 0; s <= radial; s++) {
            const a = (s / radial) * Math.PI * 2;
            const cx = Math.cos(a), cz = Math.sin(a);
            positions[3 * vi] = cx; positions[3 * vi + 1] = sign; positions[3 * vi + 2] = cz;
            normals[3 * vi] = 0; normals[3 * vi + 1] = sign; normals[3 * vi + 2] = 0;
            uvs[2 * vi] = 0.5 + 0.5 * cx; uvs[2 * vi + 1] = 0.5 + 0.5 * cz;
            vi++;
        }
        for (let s = 0; s < radial; s++) {
            if (sign > 0) indices.push(centerIdx, rimStart + s + 1, rimStart + s);
            else indices.push(centerIdx, rimStart + s, rimStart + s + 1);
        }
    }

    unitLogMesh = new Mesh({
        positions, normals, uvs, indices: new Uint32Array(indices),
    });
    return unitLogMesh;
}

/**
 * `piece` drawn in `scene`; place(pose) moves it, update(t, fireAt) shows its
 * state. `branch`: drawn as a dead branch (crooked, tapering, grey), not firewood.
 */
// The clock all the wood reads its embers' breathing by: one buffer bound
// once, written each frame. Its vertices depend only on its uniforms, so each
// piece is a still hook: its shadow is cached, and the ray world bakes it
// again only when a uniform changes, not every frame because time passed.
let clock = null, clockAt = NaN;
// v turned by the unit quaternion [x, y, z, w].
const rotate = ([x, y, z, w], [vx, vy, vz]) => {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};
const clockData = new Float32Array(4);
/** Sets the clock all the wood breathes by, `t` s; once a drawn frame. */
export const woodClock = (t) => {
    if (!clock || t === clockAt) return;
    clockAt = t;
    clockData[0] = t;
    clock.write(clockData);
};
// Every piece's surface state (wood.bk's `state`): 24 floats a slot.
const SLOTS = 4096, SLOT = 24;
let state = null;
const freeSlots = [];
let nextSlot = 0;

export async function createLog(scene, piece, seed = Math.random() * 100, { branch = false } = {}) {
    text ??= fetch('/lib/fire/shaders/wood.bk').then((r) => r.text());
    table ??= glowTexture();
    clock ??= bro.kernel.createBuffer(16);
    state ??= bro.kernel.createBuffer(SLOTS * SLOT * 4);
    const slot = freeSlots.length ? freeSlots.pop() : nextSlot++;
    if (slot >= SLOTS) throw new Error(`createLog: more than ${SLOTS} pieces drawn at once`);
    const origRadius = Math.max(piece.radius, 1e-4);
    const halfLen = Math.max(piece.length * 0.5, 1e-3);
    const node = scene.createMesh({
        name: 'wood', mesh: getUnitLogMesh(),
        scale: [origRadius, halfLen, origRadius],
        color: [1, 1, 1, 1], castsShadow: true,
    });
    node.setShader({
        module: await text, file: 'wood.bk',
        uniforms: {
            slot,
            rad0: [1, 1, 1, 1], rad1: [1, 1, 1, 1],
            fire_at: [1e3, 1e3, 1e3], down: [0, -1, 0],
            half: halfLen, radius: origRadius, n: piece.n, seed, branch: branch ? 1 : 0,
        },
    });
    node.setShaderTexture('glow', table);
    node.setShaderBuffer('clock', clock);
    node.setShaderBuffer('state', state);
    node.hookStill = true;

    const lastPose = new Float32Array([NaN, NaN, NaN, 0, 0, 0, 1]);
    const r0 = [1, 1, 1, 1], r1 = [1, 1, 1, 1];
    const surf = new Float32Array(SLOT);
    surf.fill(290, 0, 8);
    state.write(surf, slot * SLOT * 4);
    const lastFire = [1e3, 1e3, 1e3], lastDown = [0, -1, 0];
    let initialized = false;

    let gone = false;
    return {
        node,
        /** Its node destroyed and its place in the shared state given back. */
        dispose() {
            if (gone) return;
            gone = true;
            node.destroy();
            freeSlots.push(slot);
        },
        place(pose) {
            const dx = Math.abs(pose[0] - lastPose[0]) + Math.abs(pose[1] - lastPose[1]) + Math.abs(pose[2] - lastPose[2]);
            const qdot = Math.abs(pose[3] * lastPose[3] + pose[4] * lastPose[4] + pose[5] * lastPose[5] + pose[6] * lastPose[6]);
            if (dx > 2e-4 || qdot < 0.999998 || !(dx === dx)) {
                node.setPosition(pose[0], pose[1], pose[2]);
                node.setRotation(pose[3], pose[4], pose[5], pose[6]);
                for (let i = 0; i < 7; i++) lastPose[i] = pose[i];
            }
        },
        update(t, fireAt = null) {
            const segs = piece.segs, n = segs.length;
            let shaped = !initialized, coloured = !initialized;
            for (let i = 0; i < MAX_SEGMENTS; i++) {
                const s = i < n ? segs[i] : null;
                const hv = s ? s.Ts : 0;
                const sr = s ? Math.max(s.r, 1e-4) : origRadius;
                const cv = s ? s.char / sr : 0;
                const av = s ? s.ash : 0;
                const rv = s ? Math.max(0.08, Math.min(1.0, s.r / origRadius)) : 1.0;
                if (Math.abs(surf[i] - hv) > 1.5 || Math.abs(surf[8 + i] - cv) > 0.004 || Math.abs(surf[16 + i] - av) > 0.004) {
                    surf[i] = hv; surf[8 + i] = cv; surf[16 + i] = av;
                    coloured = true;
                }
                const ra = i < 4 ? r0 : r1, j = i & 3;
                if (Math.abs(ra[j] - rv) > 0.008) { ra[j] = rv; shaped = true; }
            }
            initialized = true;
            // (Its colour in the shared buffer; only a change of shape is a
            // uniform, which has its shadow and ray-world bake made again.)
            if (coloured) state.write(surf, slot * SLOT * 4);
            if (shaped) {
                node.setShaderUniform('rad0', r0);
                node.setShaderUniform('rad1', r1);
            }
            if (fireAt && lastPose[0] === lastPose[0]) {
                // (The fire and the way down, in the piece's own frame: set
                // again only when it or the fire has moved enough to show.)
                const q = [-lastPose[3], -lastPose[4], -lastPose[5], lastPose[6]];
                const f = rotate(q, [fireAt[0] - lastPose[0], fireAt[1] - lastPose[1], fireAt[2] - lastPose[2]]);
                const d = rotate(q, [0, -1, 0]);
                if (Math.abs(f[0] - lastFire[0]) + Math.abs(f[1] - lastFire[1]) + Math.abs(f[2] - lastFire[2]) > 0.05
                    || Math.abs(d[0] - lastDown[0]) + Math.abs(d[1] - lastDown[1]) + Math.abs(d[2] - lastDown[2]) > 0.03) {
                    lastFire[0] = f[0]; lastFire[1] = f[1]; lastFire[2] = f[2];
                    lastDown[0] = d[0]; lastDown[1] = d[1]; lastDown[2] = d[2];
                    node.setShaderUniform('fire_at', lastFire);
                    node.setShaderUniform('down', lastDown);
                }
            }
        },
    };
}
