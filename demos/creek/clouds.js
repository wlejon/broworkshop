// clouds.js — the sky over the glen: heaps of fair weather and a veil of ice
// far over them (clouds.bk), shaped by one tiling field of noise (billow.bk).
import { program, source } from "/app/build.js";

/** The noise, made on the GPU: four channels, as billow.bk says. */
async function cloudField() {
    const m = await bro.kernel.compileAsync(await source('billow'), { file: 'billow.bk' }), { N } = m.consts;
    const made = bro.kernel.createBuffer(N * N * N * 16), data = new Float32Array(N * N * N * 4);
    m.kernel('k_billow').dispatch([N, N, N], made);
    made.read(data);
    made.destroy();
    return { data, width: N, height: N, depth: N, channels: 4, format: 'unorm8' };
}

/**
 * The clouds, and their likeness in `water`: update(dt, wind) brings them on
 * along the wind's way, set({ cover, ice }) says how many there are.
 */
export async function createClouds(scene, water) {
    const field = await cloudField(), drift = [0, 0, 0, 0], now = { cover: 0.5, ice: 0.5 };
    const node = scene.createVolume({ name: 'clouds', ...await program('clouds', { drift, ...now }) });
    const both = [node, water];
    for (const n of both) n.setShaderTexture('field', field);
    const clouds = {
        node,
        /** The noise they are shaped by, as setShaderTexture takes it. */
        field,
        set(to) {
            Object.assign(now, to);
            for (const n of both) for (const [k, v] of Object.entries(now)) n.setShaderUniform(k, v);
        },
        update(dt, [wx, wz]) {
            // Nine metres a second the way it blows down here; the veil's wind is its own.
            drift[0] -= 9 * wx * dt; drift[1] -= 9 * wz * dt;
            drift[2] -= 26 * dt; drift[3] -= 9 * dt;
            for (const n of both) n.setShaderUniform('drift', drift);
        },
    };
    clouds.set({});
    return clouds;
}
