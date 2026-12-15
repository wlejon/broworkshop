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
export async function createLog(scene, piece, seed = Math.random() * 100, { branch = false } = {}) {
    text ??= fetch('/lib/fire/shaders/wood.bk').then((r) => r.text());
    table ??= glowTexture();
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
            heat0: [290, 290, 290, 290], heat1: [290, 290, 290, 290],
            char0: [0, 0, 0, 0], char1: [0, 0, 0, 0],
            ash0: [0, 0, 0, 0], ash1: [0, 0, 0, 0],
            rad0: [1, 1, 1, 1], rad1: [1, 1, 1, 1],
            fire_at: [0, 0.25, 0],
            half: halfLen, radius: origRadius, n: piece.n, seed, t: 0, branch: branch ? 1 : 0,
        },
    });
    node.setShaderTexture('glow', table);

    const lastPose = new Float32Array([NaN, NaN, NaN, 0, 0, 0, 1]);
    const h0 = [290, 290, 290, 290], h1 = [290, 290, 290, 290];
    const c0 = [0, 0, 0, 0], c1 = [0, 0, 0, 0];
    const a0 = [0, 0, 0, 0], a1 = [0, 0, 0, 0];
    const r0 = [1, 1, 1, 1], r1 = [1, 1, 1, 1];
    const lastFire = [0, 0.25, 0];
    let lastMaxH = 290, initialized = false;

    return {
        node,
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
            let dirty = !initialized;
            let maxH = 290;
            for (let i = 0; i < MAX_SEGMENTS; i++) {
                const s = i < n ? segs[i] : null;
                const hv = s ? s.Ts : 0;
                const sr = s ? Math.max(s.r, 1e-4) : origRadius;
                const cv = s ? s.char / sr : 0;
                const av = s ? s.ash : 0;
                const rv = s ? Math.max(0.08, Math.min(1.0, s.r / origRadius)) : 1.0;
                if (hv > maxH) maxH = hv;
                const ha = i < 4 ? h0 : h1;
                const ca = i < 4 ? c0 : c1;
                const aa = i < 4 ? a0 : a1;
                const ra = i < 4 ? r0 : r1;
                const j = i & 3;
                if (Math.abs(ha[j] - hv) > 1.5 || Math.abs(ca[j] - cv) > 0.004 || Math.abs(aa[j] - av) > 0.004 || Math.abs(ra[j] - rv) > 0.008) {
                    ha[j] = hv; ca[j] = cv; aa[j] = av; ra[j] = rv;
                    dirty = true;
                }
            }
            if (dirty) {
                initialized = true;
                node.setShaderUniform('heat0', h0);
                node.setShaderUniform('heat1', h1);
                node.setShaderUniform('char0', c0);
                node.setShaderUniform('char1', c1);
                node.setShaderUniform('ash0', a0);
                node.setShaderUniform('ash1', a1);
                node.setShaderUniform('rad0', r0);
                node.setShaderUniform('rad1', r1);
            }
            if (fireAt && (Math.abs(fireAt[0] - lastFire[0]) + Math.abs(fireAt[1] - lastFire[1]) + Math.abs(fireAt[2] - lastFire[2])) > 0.05) {
                lastFire[0] = fireAt[0]; lastFire[1] = fireAt[1]; lastFire[2] = fireAt[2];
                node.setShaderUniform('fire_at', lastFire);
            }
            if (maxH > 520 || lastMaxH > 520) {
                node.setShaderUniform('t', t);
            }
            lastMaxH = maxH;
        },
    };
}
