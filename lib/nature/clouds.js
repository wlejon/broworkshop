// clouds.js — the sky over a place: heaps of fair weather and a veil of ice
// far over them (clouds.bk), shaped by one tiling field of noise (billow.bk),
// and the shade the heaps lay on the land as they go over (shade.bk).
import { kernels, program } from "/lib/nature/build.js";
import { smooth } from "/lib/nature/noise.js";

/** The noise, made on the GPU: four channels, as billow.bk says; `stored` for kernels, `texture` for hooks. */
export async function cloudField() {
    const m = await kernels('billow'), { N } = m.consts;
    const stored = bro.kernel.createBuffer(N * N * N * 16), data = new Float32Array(N * N * N * 4);
    m.kernel('k_billow').dispatch([N, N, N], stored);
    stored.read(data);
    // (Bytes: every node given the same ones shares one image of them on the GPU.)
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = Math.min(255, Math.max(0, Math.round(data[i] * 255)));
    return { stored, texture: { data: bytes, width: N, height: N, depth: N, channels: 4, format: 'unorm8', repeat: true, mipmap: true } };
}

/**
 * The heaps' shade as `light`'s cover: lay(eye, drift, now) keeps a map of
 * it about the eye. The map lies in the air the heaps drift with, so it is
 * only moved on with them, and made again when the light has turned or the
 * eye has gone some way.
 */
async function createShade(light, stored) {
    const m = await kernels('shade', { noise: 'noise_stored' }), k = m.kernel('k_shade');
    const { SIDE, CELL, BASE } = m.consts, map = bro.kernel.createBuffer(SIDE * SIDE * 4);
    let made = null;
    const lay = (eye, drift, { cover, closed }) => {
        const d = light.direction, l = Math.hypot(...d), sky = [...d].map((x) => -x / l);
        // A light this low comes in under them, and the lower the softer their
        // edges are: sharp, the whole land would go dark and light at a blink.
        // A closed deck it does not come in under, however low.
        const shown = Math.max(smooth(0.06, 0.4, sky[1]), closed);
        // (Traced along its own way, which the light's cover is read along,
        // only kept off the horizon: where it is so low it hardly lights.)
        const flat = Math.hypot(sky[0], sky[2]) || 1, lift = Math.max(sky[1], 0.008), across = Math.sqrt(1 - lift * lift) / flat;
        const to = [sky[0] * across, lift, sky[2] * across];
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
 * The clouds as a map of the sky (dome.bk), for `water` to mirror:
 * lay(eye, drift, now) makes one tile of it again, and all of them when the
 * light or the clouds have changed at a stroke.
 */
async function createDome(water, light, stored) {
    const m = await kernels('dome', { noise: 'noise_stored' }), k = m.kernel('k_dome'), { SIDE, WIDE, HIGH } = m.consts;
    const map = bro.kernel.createBuffer(SIDE * SIDE * 16), across = SIDE / WIDE, tiles = across * SIDE / HIGH;
    water.setShaderTexture('dome', { buffer: map, width: SIDE, height: SIDE, channels: 4, mipmap: true });
    let turn = 0, was = null;
    return {
        lay(eye, drift, { cover, ice, closed }) {
            const d = light.direction, l = Math.hypot(...d), is = [...[...d].map((x) => -x / l), cover, ice, closed];
            const all = !was || is.some((x, i) => Math.abs(x - was[i]) > 0.03), low = [eye[0] + drift[0], eye[2] + drift[1]], high = [eye[0] + drift[2], eye[2] + drift[3]];
            // (Their order is strewn over the sky, so that none is seen to go round it.)
            const make = (size, i) => k.dispatch(size, stored, map, [i % across * WIDE, Math.floor(i / across) * HIGH], low, high, is.slice(0, 3), cover, ice, closed, Math.floor(turn / tiles), all ? 0 : 0.5);
            if (all) make([SIDE, SIDE], 0);
            else make([WIDE, HIGH], turn * 13 % tiles);
            turn++;
            was = is;
        },
        map,
    };
}

/**
 * The clouds, their likeness in `water` (null, where there is none) and the shade they cast of `sun`:
 * update(dt, wind, eye) brings them on along the wind's way, set({ cover,
 * ice, closed }) says how many there are, and how far a shower's deck has
 * closed under them.
 */
export async function createClouds(scene, water, sun) {
    const { stored, texture } = await cloudField(), drift = [0, 0, 0, 0], now = { cover: 0.5, ice: 0.5, closed: 0 };
    const node = scene.createVolume({ name: 'clouds', ...await program('clouds', { drift, ...now }) });
    const shade = await createShade(sun, stored), dome = water && await createDome(water, sun, stored);
    for (const n of [node, water]) n?.setShaderTexture('field', texture);
    const clouds = {
        node,
        /** The noise they are shaped by, as setShaderTexture takes it. */
        field: texture,
        set(to) {
            Object.assign(now, to);
            for (const [k, v] of Object.entries(now)) node.setShaderUniform(k, v);
        },
        update(dt, [wx, wz], eye) {
            // Nine metres a second the way it blows down here; the veil's wind is its own.
            drift[0] -= 9 * wx * dt; drift[1] -= 9 * wz * dt;
            drift[2] -= 26 * dt; drift[3] -= 9 * dt;
            node.setShaderUniform('drift', drift);
            shade.lay(eye, drift, now);
            dome?.lay(eye, drift, now);
        },
        shade, dome,
    };
    clouds.set({});
    return clouds;
}
