// carve.js — high land, worn into spurs, gullies and crags on the GPU
// (carve.bk) as its place loads.
import { kernels } from "/lib/nature/build.js";

const STEPS = 700;

/**
 * Wear the land over +-reach m: start(x, z) gives [its height to begin with,
 * how fast it rises (m a step), below 0 where it is to stay]; `creep` is how
 * fast soil creeps level, rounding the ridges between the gullies. Gives
 * { at(x, z), worn, told }: the height, smooth between cells, the cells'
 * heights on the GPU, and carve.bk's map of what the ground there is like, as
 * setShaderTexture takes it.
 */
export async function carve(reach, start, { creep = 1 } = {}) {
    const m = await kernels('carve'), { N } = m.consts, size = [N, N];
    const cell = 2 * reach / (N - 1), first = new Float32Array(N * N), rising = new Float32Array(N * N);
    for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) [first[q], rising[q]] = start(i * cell - reach, j * cell - reach);
    const k = Object.fromEntries(['drain', 'gather', 'wear', 'tell'].map((n) => [n, m.kernel(`k_${n}`)]));
    const all = [], store = (wide = 4) => { const b = bro.kernel.createBuffer(N * N * wide); all.push(b); return b; };
    let h = store(), h2 = store(), area = store(), area2 = store();
    const rises = store(), to = store(), tells = store(16);
    h.write(first); rises.write(rising); area.write(new Float32Array(N * N).fill(cell * cell));
    for (let s = 0; s < STEPS;) {
        bro.kernel.batch(() => {
            for (const end = Math.min(STEPS, s + 50); s < end; s++) {
                k.drain.dispatch(size, h, rises, to, cell, s);
                k.gather.dispatch(size, to, area, area2, cell);
                k.wear.dispatch(size, h, rises, to, area2, h2, cell, reach, creep);
                [h, h2, area, area2] = [h2, h, area2, area];
            }
        });
    }
    k.tell.dispatch(size, h, area, tells, cell, reach);
    const land = new Float32Array(N * N), told = new Float32Array(N * N * 4);
    h.read(land);
    tells.read(told);
    for (const b of all) if (b !== h) b.destroy();

    const at = (x, z) => {
        // A quadratic B-spline: its slope has no creases at the cells.
        const u = Math.min(N - 2, Math.max(1, (x + reach) / cell)), v = Math.min(N - 2, Math.max(1, (z + reach) / cell));
        const i = Math.round(u), j = Math.round(v), a = u - i, b = v - j;
        const wa = 0.5 * (0.5 - a) ** 2, wb = 0.75 - a * a, wc = 0.5 * (0.5 + a) ** 2;
        let sum = 0;
        for (let r = -1; r <= 1; r++) {
            const q = (j + r) * N + i, w = r < 0 ? 0.5 * (0.5 - b) ** 2 : r ? 0.5 * (0.5 + b) ** 2 : 0.75 - b * b;
            sum += w * (wa * land[q - 1] + wb * land[q] + wc * land[q + 1]);
        }
        return sum;
    };
    return { at, worn: h, told: { data: told, width: N, height: N, channels: 4, format: 'unorm8', mipmap: true } };
}
