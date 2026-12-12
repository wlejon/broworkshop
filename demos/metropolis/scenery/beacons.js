// The obstruction lights on the city's tall buildings: each building whose
// highest point stands BEACON_H or more over its foot carries red lamps at
// the corners of its highest box's top, and one on the tip of a spire or
// pyramid crowning it (shaders/beacons.bk draws them, flashing by night;
// gone with the mass they stand on).
//
//   const beacons = await createBeacons(scene, city.masses, buildings.masses);
//   beacons.setNight(n);

import { MASS_FLOATS } from "/lib/city/buildings.js";

const fs = require('fs');
const readApp = (p) => fs.readFileSync(bro.resolvePath('/app/' + p), 'utf-8');

/** How tall a building is (m, foot to its highest point) before it is lit. */
const BEACON_H = 90;

/** The lights' places: [x, y, z, mass + phase] each. */
function placeBeacons(masses) {
    const D = masses.data, out = [];
    for (const b of masses.buildings) {
        let foot = Infinity, best = -1, top = -Infinity;
        for (let i = b.first; i < b.first + b.count; i++) {
            const o = i * MASS_FLOATS;
            if ((D[o + 14] & 8) !== 0) continue;
            foot = Math.min(foot, D[o + 1]);
            const t = D[o + 1] + D[o + 5] + (D[o + 12] > 0 ? D[o + 13] : 0);
            if (t > top) { top = t; best = i; }
        }
        if (best < 0 || top - foot < BEACON_H) continue;
        const phase = ((b.first * 0.6180339) % 1) * 0.999;
        const o = best * MASS_FLOATS;
        const cx = D[o], y0 = D[o + 1], cz = D[o + 2], yaw = D[o + 3], hw = D[o + 4], h = D[o + 5], hd = D[o + 6];
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const at = (lx, lz, y) => out.push(cx + c * lx + s * lz, y, cz - s * lx + c * lz, best + phase);
        if (D[o + 12] > 0 && D[o + 13] > 3) {
            // A spire's or a pyramid's tip.
            at(0, 0, y0 + h + D[o + 13] + 0.3);
        } else {
            const ix = Math.max(0.3, hw - 0.4), iz = Math.max(0.3, hd - 0.4);
            for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) at(sx * ix, sz * iz, y0 + h + 0.4);
        }
    }
    return new Float32Array(out);
}

export async function createBeacons(scene, masses, massBuffer) {
    const rows = placeBeacons(masses);
    const n = rows.length / 4;
    const buf = bro.kernel.createBuffer(Math.max(16, rows.byteLength));
    if (rows.byteLength) buf.write(rows);
    const node = scene.createInstancedMesh({
        name: 'metropolis_beacons', mesh: bro.mesh.Mesh.sphere(1, 8, 6), capacity: Math.max(1, n),
        instances: new Float32Array(0), color: [0.02, 0, 0], castsShadow: false, receivesShadow: false,
    });
    node.setCullBounds([-20000, -1000, -20000], [20000, 3000, 20000]);
    await node.setShaderAsync({
        module: readApp('shaders/beacons.bk'), file: 'shaders/beacons.bk',
        uniforms: { night: 0, pad0: 0, pad1: 0, pad2: 0 },
    });
    node.setShaderBuffer('beacons', buf);
    node.setShaderBuffer('masses', massBuffer);
    node.setInstanceCount(n);
    return {
        node, count: n,
        setNight(v) { node.setShaderUniform('night', v); },
        destroy() { node.destroy?.(); buf.destroy?.(); },
    };
}
