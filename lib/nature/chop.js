// chop.js — the wind's own waves on open water (chop.bk), summed afresh each
// frame on the GPU over three square patches that tile, and kept as two maps:
// `lie`, how far the surface lies from where it would be still, and `lean`,
// how it slopes and how hollow it is.
import { kernels } from "/lib/nature/build.js";

/**
 * Waves raised by a wind whose commonest are `length` m long, running to
 * `heading` (radians off +z), how full a sea `steep` says. `sides`: the
 * patches' widths, m, broadest first. Gives { blow(time) (the waves as they
 * are then), lie and lean (the maps, in kernels' buffers), N (a patch's
 * points each way), sides, maps (what setShaderTexture takes them as) }.
 */
export async function createChop({ sides, length, heading, steep = 0.8, sharp = 0.9 }) {
    const chop = await kernels('chop'), { N, PATCHES } = chop.consts, buffer = (bytes) => bro.kernel.createBuffer(bytes), k = (name) => chop.kernel(`k_${name}`);
    const sea = buffer(16 * N * N * PATCHES), lie = buffer(16 * N * N * PATCHES), lean = buffer(16 * N * N * PATCHES);
    let a = buffer(8 * 3 * N * N * PATCHES), b = buffer(8 * 3 * N * N * PATCHES);
    const move = k('move'), turn = k('turn'), weave = k('weave');
    k('raise').dispatch(N * N * PATCHES, sea, { sides, peak: length, heading, steep });
    const map = (held) => ({ buffer: held, width: N, height: N, layers: PATCHES, channels: 4, repeat: true, mipmap: true });
    return {
        N, sides, lie, lean,
        maps: { lie: map(lie), lean: map(lean) },
        blow(time) {
            move.dispatch(N * N * PATCHES, sea, a, sides, time);
            for (const down of [0, 1]) for (let done = 1; done < N; done *= 4) { turn.dispatch(3 * PATCHES * N * N / 4, a, b, done, down); [a, b] = [b, a]; }
            weave.dispatch(N * N * PATCHES, a, lie, lean, sides, sharp);
        },
    };
}
