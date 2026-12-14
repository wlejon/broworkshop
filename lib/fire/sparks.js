// sparks.js — a fire's sparks (shaders/sparks.bk, drawn by spark.bk):
// specks of char its wood flings off, carried up in its gas, burning and
// cooling there, as many as `room` at once.
//   spark({ at, v, heat, r }): one more, `at` and `v` in m and m/s in the
//   world, `heat` K, `r` its radius m.
//   step(dt, eye): them dt s on, drawn about the eye.
import { glowTexture } from "/lib/fire/glow.js";

const ROOM = 512, FRESH = 64;
let compiled = null, hookText = null;

/** The sparks of the fire whose gas (gas.js) stands on `foot`. */
export async function createSparks(scene, gas, foot) {
    compiled ??= fetch('/lib/fire/shaders/sparks.bk').then((r) => r.text()).then((t) => bro.kernel.compileAsync(t, { file: 'sparks.bk' }));
    hookText ??= fetch('/lib/fire/shaders/spark.bk').then((r) => r.text());
    const m = await compiled, k = { spawn: m.kernel('k_spawn'), step: m.kernel('k_step') };
    const store = bro.kernel.createBuffer(new Float32Array(ROOM * 8)), fresh = bro.kernel.createBuffer(FRESH * 32), freshData = new Float32Array(FRESH * 8);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const rows = new Float32Array(ROOM * 16);
    for (let i = 0; i < ROOM; i++) rows.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1], 16 * i);
    const node = scene.createInstancedMesh({ name: 'sparks', mesh, capacity: ROOM, instances: rows, color: [0, 0, 0, 1], doubleSided: true, castsShadow: false, fleeting: true });
    node.cullMargin = 60;
    node.setShader({ module: await hookText, file: 'spark.bk', uniforms: { foot, shutter: 1 / 60 } });
    node.setShaderTexture('glow', glowTexture());
    node.setShaderBuffer('sparks', store);
    const { NX, NY, NZ, T0, RHO0 } = gas.consts;
    let head = 0, owed = 0, pending = [];
    return {
        node,
        /** How many have been flung, all told. */
        flung: 0,
        spark({ at, v, heat, r }) {
            if (pending.length < FRESH) pending.push([at[0] - foot[0], at[1] - foot[1], at[2] - foot[2], heat, v[0], v[1], v[2], r]);
            this.flung++;
        },
        step(dt, eye) {
            node.position = eye;
            if (pending.length) {
                pending.forEach((s, i) => freshData.set(s, 8 * i));
                fresh.write(freshData.subarray(0, 8 * pending.length));
                k.spawn.dispatch([FRESH], fresh, store, pending.length, head, ROOM);
                head = (head + pending.length) % ROOM;
                pending = [];
            }
            // (In steps no longer than the gas's.)
            owed = Math.min(owed + dt, 0.1);
            while (owed >= 1 / 240) {
                const h = Math.min(owed, 1 / 120);
                k.step.dispatch([ROOM], gas.stores.vel, gas.stores.gas, store, ROOM, NX, NY, NZ, gas.cell, RHO0 * T0, h);
                owed -= h;
            }
        },
        /** Them all, as the GPU has them now: [x, y, z (from the foot), heat, vx, vy, vz, r] each. Waits on it: for tests. */
        read() {
            const out = new Float32Array(ROOM * 8);
            store.read(out);
            return out;
        },
        destroy() { node.destroy(); },
    };
}
