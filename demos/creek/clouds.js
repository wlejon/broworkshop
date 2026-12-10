// clouds.js — the sky over the glen: heaps of fair weather and a veil of ice
// far over them (clouds.bk), shaped by one tiling field of noise.
import { program } from "/app/build.js";
import { random } from "/app/land.js";

const N = 64;

/** A tiling field, two channels: billows over soft noise, and the billows alone. */
function cloudField() {
    const rnd = random(3301), out = new Float32Array(N * N * N * 2);
    const soft = (cells) => {
        const at = Float32Array.from({ length: cells ** 3 }, rnd), k = cells / N;
        return (x, y, z) => {
            const X = x * k, Y = y * k, Z = z * k, i = Math.floor(X), j = Math.floor(Y), l = Math.floor(Z);
            let u = X - i, v = Y - j, w = Z - l;
            u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
            const i1 = (i + 1) % cells, j0 = j * cells, j1 = ((j + 1) % cells) * cells, l0 = l * cells * cells, l1 = ((l + 1) % cells) * cells * cells;
            const a = at[i + j0 + l0] + (at[i1 + j0 + l0] - at[i + j0 + l0]) * u, b = at[i + j1 + l0] + (at[i1 + j1 + l0] - at[i + j1 + l0]) * u;
            const c = at[i + j0 + l1] + (at[i1 + j0 + l1] - at[i + j0 + l1]) * u, d = at[i + j1 + l1] + (at[i1 + j1 + l1] - at[i + j1 + l1]) * u;
            return (a + (b - a) * v) * (1 - w) + (c + (d - c) * v) * w;
        };
    };
    // How near the nearest of one point a cell: 1 on it, falling away round.
    const billow = (cells) => {
        const at = Float32Array.from({ length: 3 * cells ** 3 }, rnd), k = cells / N;
        return (x, y, z) => {
            const X = x * k, Y = y * k, Z = z * k, i = Math.floor(X), j = Math.floor(Y), l = Math.floor(Z);
            let near = 9;
            for (let c = l - 1; c <= l + 1; c++) {
                for (let b = j - 1; b <= j + 1; b++) {
                    for (let a = i - 1; a <= i + 1; a++) {
                        const q = 3 * ((a + cells) % cells + ((b + cells) % cells) * cells + ((c + cells) % cells) * cells * cells);
                        const dx = a + at[q] - X, dy = b + at[q + 1] - Y, dz = c + at[q + 2] - Z, d = dx * dx + dy * dy + dz * dz;
                        if (d < near) near = d;
                    }
                }
            }
            return Math.max(0, 1 - Math.sqrt(near));
        };
    };
    const s1 = soft(4), s2 = soft(8), s3 = soft(16), b1 = billow(4), b2 = billow(9);
    for (let z = 0, o = 0; z < N; z++) {
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++, o += 2) {
                const b = 0.68 * b1(x, y, z) + 0.32 * b2(x, y, z), s = 0.55 * s1(x, y, z) + 0.3 * s2(x, y, z) + 0.15 * s3(x, y, z);
                out[o] = Math.min(1, Math.max(0, 0.5 + 1.5 * (0.7 * s + 0.3 * b - 0.5)));
                out[o + 1] = Math.min(1, Math.max(0, 1.25 * b));
            }
        }
    }
    return { data: out, width: N, height: N, depth: N, channels: 2, format: 'unorm8' };
}

/**
 * The clouds, and their likeness in `water`: update(dt, wind) brings them on
 * along the wind's way, set({ cover, ice }) says how many there are.
 */
export async function createClouds(scene, water) {
    const field = cloudField(), drift = [0, 0, 0, 0], now = { cover: 0.5, ice: 0.5 };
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
