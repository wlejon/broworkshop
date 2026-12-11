// clouds.js — the sky over the glen: heaps of fair weather and a veil of ice
// far over them (clouds.bk), shaped by one tiling field of noise (billow.bk),
// and the shade the heaps lay on the land as they go over (shade.bk).
import { program, source } from "/app/build.js";
import { smooth } from "/app/land.js";

/** The noise, made on the GPU: four channels, as billow.bk says. */
async function cloudField() {
    const m = await bro.kernel.compileAsync(await source('billow'), { file: 'billow.bk' }), { N } = m.consts;
    const stored = bro.kernel.createBuffer(N * N * N * 16), data = new Float32Array(N * N * N * 4);
    m.kernel('k_billow').dispatch([N, N, N], stored);
    stored.read(data);
    return { stored, texture: { data, width: N, height: N, depth: N, channels: 4, format: 'unorm8' } };
}

/**
 * The heaps' shade as `light`'s cover: lay(eye, drift, now) keeps a map of
 * it about the eye. The map lies in the air the heaps drift with, so it is
 * only moved on with them, and made again when the light has turned or the
 * eye has gone some way.
 */
async function createShade(light, stored) {
    const modules = { noise: await source('noise_stored'), heaven: await source('heaven') };
    const m = await bro.kernel.compileAsync(await source('shade'), { file: 'shade.bk', modules }), k = m.kernel('k_shade');
    const { SIDE, CELL, BASE } = m.consts, map = bro.kernel.createBuffer(SIDE * SIDE * 4);
    let made = null;
    const lay = (eye, drift, { cover, closed }) => {
        const d = light.direction, l = Math.hypot(...d), to = [...d].map((x) => -x / l);
        // A light this low comes in under them, and the lower the softer their
        // edges are: sharp, the whole glen would go dark and light at a blink.
        const shown = smooth(0.06, 0.4, to[1]);
        if (shown <= 0) {
            if (made) light.setLightCover(null);
            made = null;
            return;
        }
        // Where the eye's light comes through their base, in cells.
        const out = (BASE - eye[1]) / to[1];
        const here = [eye[0] + to[0] * out + drift[0], eye[2] + to[2] * out + drift[1]].map((x) => x / CELL - SIDE / 2);
        if (!made || Math.hypot(here[0] - made.corner[0], here[1] - made.corner[1]) > 60
            || Math.hypot(...to.map((x, i) => x - made.to[i])) > 2e-4 || Math.abs(cover - made.cover) + Math.abs(closed - made.closed) > 1e-3) {
            made = { corner: here.map(Math.round), to, cover, closed };
            k.dispatch([SIDE, SIDE], stored, map, made.corner, to, cover, closed, shown);
        }
        light.setLightCover({ buffer: map, width: SIDE, height: SIDE, cell: CELL, altitude: BASE, origin: made.corner.map((c, i) => c * CELL - drift[i]) });
    };
    return { lay, /** The share of the light let down, SIDE x SIDE of them. */ read: () => map.read(new Float32Array(SIDE * SIDE)) };
}

/**
 * The clouds, their likeness in `water` and the shade they cast of `sun`:
 * update(dt, wind, eye) brings them on along the wind's way, set({ cover,
 * ice, closed }) says how many there are, and how far a shower's deck has
 * closed under them.
 */
export async function createClouds(scene, water, sun) {
    const { stored, texture } = await cloudField(), drift = [0, 0, 0, 0], now = { cover: 0.5, ice: 0.5, closed: 0 };
    const node = scene.createVolume({ name: 'clouds', ...await program('clouds', { drift, ...now }) });
    const both = [node, water], shade = await createShade(sun, stored);
    for (const n of both) n.setShaderTexture('field', texture);
    const clouds = {
        node,
        /** The noise they are shaped by, as setShaderTexture takes it. */
        field: texture,
        set(to) {
            Object.assign(now, to);
            for (const n of both) for (const [k, v] of Object.entries(now)) n.setShaderUniform(k, v);
        },
        update(dt, [wx, wz], eye) {
            // Nine metres a second the way it blows down here; the veil's wind is its own.
            drift[0] -= 9 * wx * dt; drift[1] -= 9 * wz * dt;
            drift[2] -= 26 * dt; drift[3] -= 9 * dt;
            for (const n of both) n.setShaderUniform('drift', drift);
            shade.lay(eye, drift, now);
        },
        shade,
    };
    clouds.set({});
    return clouds;
}
