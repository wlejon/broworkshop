// The noise behind viz/noise.js: each base noise type and its FBm as one CPU
// grid kernel over std::noise (bro.kernel), shared by the page (the octave
// thumbnails) and noise-worker.js (the FBm tile).

export const TYPES = ['Simplex', 'SuperSimplex', 'Perlin', 'Value', 'CellularValue', 'CellularDistance'];

const SOURCE = `
import std::noise::*;

fn base_noise(kind: i32, p: vec2<f32>, seed: i32) -> f32 {
    if (kind == 0) { return simplex2d<f32>(p, seed); }
    if (kind == 1) { return supersimplex2d<f32>(p, seed); }
    if (kind == 2) { return perlin2d<f32>(p, seed); }
    if (kind == 3) { return value2d<f32>(p, seed); }
    if (kind == 4) { return cellular_value2d<f32>(p, seed, 0, 1.0); }
    return cellular_distance2d<f32>(p, seed, 0, 0, 1.0);
}

// Cell (x, y) samples the FBm at (ox + x * step, oy + y * step): octave i is
// the base noise at lacunarity^i times the position, weighted gain^i, its
// seed the base seed + i. The sum is not normalised.
@kernel @cpu @grid(2)
fn fbm_grid(g: grid<2>, out: write_store<f32, 2>, kind: i32, ox: f32, oy: f32, step: f32,
            octaves: i32, gain: f32, lacunarity: f32, seed: i32) {
    var p: vec2<f32> = vec2<f32>(ox + (g.x() as f32) * step, oy + (g.y() as f32) * step);
    var amp: f32 = 1.0;
    var s: i32 = seed;
    var sum: f32 = base_noise(kind, p, s);
    for (var i: i32 = 1; i < octaves; i += 1) {
        s += 1;
        amp *= gain;
        p = p * lacunarity;
        sum += base_noise(kind, p, s) * amp;
    }
    out[g.x(), g.y()] = sum;
}
`;

let kernel = null;

// Fill `out` (a Float32Array of w * h) with the FBm of `type`: cell (x, y)
// at (ox + x * step, oy + y * step). One octave is the base noise alone.
export function fillNoise(out, w, h, { type, ox, oy, step, octaves = 1, gain = 0.5, lacunarity = 2.0, seed = 0 }) {
    if (!kernel) kernel = bro.kernel.compile(SOURCE, { file: 'algo-viz-noise.bk' }).kernel('fbm_grid');
    const kind = Math.max(0, TYPES.indexOf(type));
    kernel.run([w, h], out, kind, ox, oy, step, octaves | 0, gain, lacunarity, seed | 0);
}
