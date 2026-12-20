// hills.js — the hills as rain has worn them, N x N heights over +-REACH m: the
// same ones wherever the valley is, so that what is put on them in the world
// lies on them as they are drawn. They come from hills.gz (tests/carve_hills.js
// makes it): centimetres, each less what the three before it foretell.
const N = 1024;
let field = null, reach = 0;

/** Have the hills be `heights` (N x N, m) over +-`over` m: in a Worker, as its page had them. */
export function setHills(heights, over) { field = heights; reach = over; }
/** The heights, or null before there are any. */
export const hills = () => field;
/** How high they are at (x, z). */
export function hillsAt(x, z) {
    // A quadratic B-spline: its slope has no creases at the cells (lib/nature/carve.js has it so).
    const cell = 2 * reach / (N - 1), u = Math.min(N - 2, Math.max(1, (x + reach) / cell)), v = Math.min(N - 2, Math.max(1, (z + reach) / cell)), i = Math.round(u), j = Math.round(v), a = u - i, b = v - j;
    const wa = 0.5 * (0.5 - a) ** 2, wb = 0.75 - a * a, wc = 0.5 * (0.5 + a) ** 2;
    let sum = 0;
    for (let r = -1; r <= 1; r++) {
        const q = (j + r) * N + i, w = r < 0 ? 0.5 * (0.5 - b) ** 2 : r ? 0.5 * (0.5 + b) ** 2 : 0.75 - b * b;
        sum += w * (wa * field[q - 1] + wb * field[q] + wc * field[q + 1]);
    }
    return sum;
}

const foretold = (q, i, j, k) => (i && j ? q[k - 1] + q[k - N] - q[k - N - 1] : i ? q[k - 1] : j ? q[k - N] : 0);
/** All that comes out of `stream` for `bytes`. */
async function through(bytes, { readable, writable }) {
    const to = writable.getWriter(), from = readable.getReader(), parts = [], all1 = new Uint8Array(bytes);
    const gone = (async () => { for (let at = 0; at < all1.length; at += 65536) await to.write(all1.slice(at, at + 65536)); await to.close(); })();
    for (let r; !(r = await from.read()).done;) parts.push(r.value);
    await gone;
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
    return all;
}

/** `heights` as hills.gz has them. */
export async function packHills(heights) {
    const q = Int32Array.from(heights, (v) => Math.round(v * 100)), out = new Uint8Array(2 * N * N);
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const r = q[k] - foretold(q, i, j, k), z = (r << 1) ^ (r >> 31); out[k] = z & 255; out[k + N * N] = z >> 8; }
    return through(out, new CompressionStream('gzip'));
}

let loading = null;
/** Have the hills there, if they are not yet. */
export const loadHills = (over) => (loading ??= (async () => {
    const all = await through(await (await fetch('/app/world/hills.gz')).arrayBuffer(), new DecompressionStream('gzip')), q = new Int32Array(N * N);
    if (all.length !== 2 * N * N) throw new Error(`hills.gz holds ${all.length} bytes, not ${2 * N * N}`);
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const z = all[k] | all[k + N * N] << 8; q[k] = ((z >>> 1) ^ -(z & 1)) + foretold(q, i, j, k); }
    setHills(Float32Array.from(q, (v) => v / 100), over);
})());
