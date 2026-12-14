// sparks.js — incandescent char sparks (shaders/sparks.bk, drawn by spark.bk):
// up to 1280 glowing embers swirling up in a buoyant convective plume.
import { glowTexture } from "/lib/fire/glow.js";

const ROOM = 1280, FRESH = 96;
let compiled = null, hookText = null, sharedGlow = null;

/** The sparks of the fire standing on `foot`. */
export async function createSparks(scene, gas, foot) {
    compiled ??= fetch('/lib/fire/shaders/sparks.bk').then((r) => r.text()).then((t) => bro.kernel.compileAsync(t, { file: 'sparks.bk' }));
    hookText ??= fetch('/lib/fire/shaders/spark.bk').then((r) => r.text());
    sharedGlow ??= glowTexture();
    const m = await compiled, k = { spawn: m.kernel('k_spawn'), step: m.kernel('k_step') };
    const store = bro.kernel.createBuffer(new Float32Array(ROOM * 8));
    const fresh = bro.kernel.createBuffer(FRESH * 32);
    const freshData = new Float32Array(FRESH * 8);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
        indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const rows = new Float32Array(ROOM * 16);
    for (let i = 0; i < ROOM; i++) rows.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1], 16 * i);
    const node = scene.createInstancedMesh({
        name: 'sparks', mesh, capacity: ROOM, instances: rows,
        color: [0, 0, 0, 1], doubleSided: true, castsShadow: false, fleeting: true,
    });
    node.cullMargin = 60;
    node.setShader({ module: await hookText, file: 'spark.bk', uniforms: { foot, shutter: 1 / 48 } });
    node.setShaderTexture('glow', sharedGlow);
    node.setShaderBuffer('sparks', store);

    let head = 0, t = 0, pending = 0;
    return {
        node,
        flung: 0,
        spark({ at, v, heat, r }) {
            if (pending < FRESH) {
                const o = 8 * pending;
                freshData[o] = at[0] - foot[0];
                freshData[o + 1] = at[1] - foot[1];
                freshData[o + 2] = at[2] - foot[2];
                freshData[o + 3] = heat;
                freshData[o + 4] = v[0];
                freshData[o + 5] = v[1];
                freshData[o + 6] = v[2];
                freshData[o + 7] = r;
                pending++;
            }
            this.flung++;
        },
        step(dt, eye, { power = 80000, wind = [0, 0], radius = 0.5 } = {}) {
            node.position = eye;
            t += dt;
            const kW = Math.max(power / 1000, 1);
            const h = Math.min(dt, 1 / 30);
            bro.kernel.batch(() => {
                if (pending > 0) {
                    fresh.write(freshData.subarray(0, 8 * pending));
                    k.spawn.dispatch([FRESH], fresh, store, pending, head, ROOM);
                    head = (head + pending) % ROOM;
                    pending = 0;
                }
                k.step.dispatch([ROOM], store, ROOM, kW, radius, wind[0], wind[1], t, h);
            });
        },
        read() {
            const out = new Float32Array(ROOM * 8);
            store.read(out);
            return out;
        },
        destroy() { node.destroy(); },
    };
}
