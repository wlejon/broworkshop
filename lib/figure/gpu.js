// lib/figure/gpu.js — very many points counted on the GPU (bro.kernel): dots
// into pixels, rows into hexagons, and the sums a density is smoothed from.
//
// Each of these has a plain JavaScript twin where it is used, for a machine
// without a GPU and for few rows, and gives the same numbers: counts and
// weights are whole numbers, so the order the GPU adds them in changes nothing
// and a figure comes out the same every time. The GPU's numbers are 32-bit, so
// what goes to it is each value's distance from a place near it, not the value.

const WIDE = 4096, MISSING = 1e30;

const SOURCE = `
const WIDE: i32 = ${WIDE};

// The dots on each pixel; with a palette, the sums of their red, green and blue beside the count.
@kernel @grid(2)
fn k_cloud(g: grid<2>, X: read_store<f32, 1>, Y: read_store<f32, 1>, C: read_store<i32, 1>, P: read_store<i32, 1>, H: rw_store<i32, 1>,
           n: i32, w: i32, h: i32, side: i32, wide: i32, kx: f32, bx: f32, ky: f32, by: f32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    let x = X[i] * kx + bx;
    let y = Y[i] * ky + by;
    if (x < -64.0 || y < -64.0 || x > 32768.0 || y > 32768.0) { return; }
    let at = (side - 1) / 2;
    let u = (floor(x) as i32) - at;
    let v = (floor(y) as i32) - at;
    for (var b: i32 = max(v, 0); b < min(h, v + side); b += 1) {
        for (var a: i32 = max(u, 0); a < min(w, u + side); a += 1) {
            let k = (b * w + a) * wide;
            H.atomic_add(k, 1);
            if (wide > 1) {
                let c = P[C[i]];
                H.atomic_add(k + 1, c & 255);
                H.atomic_add(k + 2, (c >> 8) & 255);
                H.atomic_add(k + 3, (c >> 16) & 255);
            }
        }
    }
}

@kernel @grid(2)
fn k_peak(g: grid<2>, H: read_store<i32, 1>, M: rw_store<i32, 1>, w: i32, wide: i32) {
    let c = H[(g.y() * w + g.x()) * wide];
    if (c > 0) { M.atomic_max(0, c); }
}

fn byte(v: f32) -> u32 { return (clamp(v, 0.0, 255.0) + 0.5) as u32; }

@kernel @grid(2)
fn k_tone(g: grid<2>, H: read_store<i32, 1>, M: read_store<i32, 1>, picture: write_store<u32, 1>, w: i32, wide: i32, low: f32, one: vec3<f32>) {
    let k = g.y() * w + g.x();
    let m = H[k * wide];
    if (m <= 0) { picture[k] = 0u; return; }
    let f = m as f32;
    var c = one;
    if (wide > 1) { c = vec3<f32>(H[k * wide + 1] as f32, H[k * wide + 2] as f32, H[k * wide + 3] as f32) / f; }
    let a = 255.0 * (low + (1.0 - low) * log(1.0 + f) / log(1.0 + (M[0] as f32)));
    picture[k] = byte(c.x) | (byte(c.y) << 8u) | (byte(c.z) << 16u) | (byte(a) << 24u);
}

// The hexagon each row is in, and how many are in each. U and V are 0 to 1 over the data, below zero where there is none.
@kernel @grid(2)
fn k_hex(g: grid<2>, U: read_store<f32, 1>, V: read_store<f32, 1>, N: rw_store<i32, 1>, K: write_store<i32, 1>, n: i32, wide: f32, high: f32, dx: f32, dy: f32, cols: i32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    if (U[i] < 0.0 || V[i] < 0.0) { K[i] = -1; return; }
    let px = U[i] * wide;
    let py = V[i] * high;
    var j = floor(py / dy + 0.5) as i32;
    var c = floor(px / dx - ((j & 1) as f32) * 0.5 + 0.5) as i32;
    let ex = px - ((c as f32) + ((j & 1) as f32) * 0.5) * dx;
    let ey = py - (j as f32) * dy;
    if (abs(ey) * 3.0 > dy) {
        var j2 = j + 1;
        if (ey < 0.0) { j2 = j - 1; }
        let c2 = floor(px / dx - ((j2 & 1) as f32) * 0.5 + 0.5) as i32;
        let fx = px - ((c2 as f32) + ((j2 & 1) as f32) * 0.5) * dx;
        let fy = py - (j2 as f32) * dy;
        if (fx * fx + fy * fy < ex * ex + ey * ey) { j = j2; c = c2; }
    }
    let k = (j + 1) * (cols + 1) + c + 1;
    K[i] = k;
    N.atomic_add(k, 1);
}

// Each row shared among the grid places round it, as whole numbers that add up to unit.
@kernel @grid(2)
fn k_splat2(g: grid<2>, U: read_store<f32, 1>, V: read_store<f32, 1>, S: rw_store<i32, 1>, n: i32, w: i32, h: i32, unit: f32, ku: f32, bu: f32, kv: f32, bv: f32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    if (U[i] < 0.0 || V[i] < 0.0) { return; }
    let u = U[i] * ku + bu;
    let v = V[i] * kv + bv;
    let a = floor(u) as i32;
    let b = floor(v) as i32;
    if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) { return; }
    let f = u - floor(u);
    let q = v - floor(v);
    let k = b * w + a;
    let p = floor((1.0 - f) * (1.0 - q) * unit + 0.5) as i32;
    let r = floor(f * (1.0 - q) * unit + 0.5) as i32;
    let s = floor((1.0 - f) * q * unit + 0.5) as i32;
    S.atomic_add(k, p);
    S.atomic_add(k + 1, r);
    S.atomic_add(k + w, s);
    S.atomic_add(k + w + 1, (unit as i32) - p - r - s);
}

@kernel @grid(2)
fn k_splat1(g: grid<2>, U: read_store<f32, 1>, S: rw_store<i32, 1>, n: i32, steps: i32, unit: f32, ku: f32, bu: f32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    if (U[i] < 0.0) { return; }
    let u = U[i] * ku + bu;
    let a = floor(u) as i32;
    let p = floor((1.0 - (u - floor(u))) * unit + 0.5) as i32;
    if (a >= 0 && a < steps) { S.atomic_add(a, p); }
    if (a >= -1 && a + 1 < steps) { S.atomic_add(a + 1, (unit as i32) - p); }
}

@kernel @grid(2)
fn k_fine(g: grid<2>, U: read_store<f32, 1>, S: rw_store<i32, 1>, n: i32, bins: i32) {
    let i = g.y() * WIDE + g.x();
    if (i >= n) { return; }
    if (U[i] < 0.0) { return; }
    S.atomic_add(clamp(floor(U[i] * (bins as f32)) as i32, 0, bins - 1), 1);
}
`;

let built = null;
const kernel = (name) => (built || (built = bro.kernel.compile(SOURCE, { file: 'lib/figure/gpu.js' }))).kernel(name);
const over = (n) => [WIDE, Math.ceil(n / WIDE)];

/** Whether so many rows are counted on the GPU. A thread that is not the page's has none. */
export const large = (n) => n > 20000 && !!(globalThis.bro && bro.kernel && bro.kernel.gpu);

/** Runs `f(make)`; the buffers `make` gave it are let go of after. */
function using(f) {
    const mine = [], make = (v) => { const b = bro.kernel.createBuffer(v); mine.push(b); return b; };
    try { return f(make); } finally { for (const b of mine) b.destroy(); }
}

// --- values as the GPU takes them ---------------------------------------------------------

/**
 * Values as places from 0 to 1 over their extent, -1 where there is none:
 * `{ data, lo, hi, n, mean, sd }`, `n` how many are numbers. `extent` is that
 * of more values than these, when these are some of them.
 */
export function unit(values, fwd = null, extent = null) {
    const N = values.length, data = new Float32Array(N);
    let lo = Infinity, hi = -Infinity, n = 0, s = 0;
    for (let i = 0; i < N; i++) { const v = fwd ? fwd(values[i]) : values[i]; if (v > -Infinity && v < Infinity) { if (v < lo) lo = v; if (v > hi) hi = v; n++; s += v; } }
    if (!n) return { data: data.fill(-1), lo: 0, hi: 1, n: 0, mean: NaN, sd: 0 };
    if (extent) [lo, hi] = extent;
    const mean = s / n, k = 1 / (hi - lo || 1);
    let q = 0;
    for (let i = 0; i < N; i++) { const v = fwd ? fwd(values[i]) : values[i]; if (v > -Infinity && v < Infinity) { q += (v - mean) * (v - mean); data[i] = (v - lo) * k; } else data[i] = -1; }
    return { data, lo, hi, n, mean, sd: n > 1 ? Math.sqrt(q / (n - 1)) : 0 };
}

/** Quantiles of a `unit` column, to a 65,536th of its extent. */
export function quantiles(u, ps) {
    const bins = 65536, count = using((make) => { const S = make(4 * bins); kernel('k_fine').dispatch(over(u.data.length), { U: make(u.data), S, n: u.data.length, bins }); return S.read(new Int32Array(bins)); });
    return ps.map((p) => {
        const want = (u.n - 1) * p + 0.5;
        let sum = 0, k = 0;
        while (k < bins - 1 && sum + count[k] < want) sum += count[k++];
        return u.lo + ((u.hi - u.lo) * (k + (want - sum) / (count[k] || 1))) / bins;
    });
}

// As much of a whole number as n rows can each have without the sum running over.
const share = (n) => Math.min(1 << 20, Math.floor(2147483647 / Math.max(1, n)));

/** A `unit` column's rows shared between the two of `steps` places about each: how many are at each place. Place `x` is at `lo + x * d`. */
export function splat1(u, steps, lo, d) {
    const q = share(u.n), got = using((make) => { const S = make(4 * steps); kernel('k_splat1').dispatch(over(u.data.length), { U: make(u.data), S, n: u.data.length, steps, unit: q, ku: (u.hi - u.lo) / d, bu: (u.lo - lo) / d }); return S.read(new Int32Array(steps)); });
    return Float64Array.from(got, (v) => v / q);
}

/** The same in two dimensions, on a grid whose first row is at the top (`y1`). */
export function splat2(u, v, w, h, x0, dx, y1, dy) {
    const q = share(u.n), n = u.data.length, got = using((make) => { const S = make(4 * w * h); kernel('k_splat2').dispatch(over(n), { U: make(u.data), V: make(v.data), S, n, w, h, unit: q, ku: (u.hi - u.lo) / dx, bu: (u.lo - x0) / dx, kv: -(v.hi - v.lo) / dy, bv: (y1 - v.lo) / dy }); return S.read(new Int32Array(w * h)); });
    return Float64Array.from(got, (c) => c / q);
}

/** The hexagon of each row and the rows in each, of `size` hexagons: `{ codes, count }`. */
export function hexes(u, v, { wide, high, dx, dy, cols, size }) {
    const n = u.data.length;
    return using((make) => {
        const N = make(4 * size), K = make(4 * n);
        kernel('k_hex').dispatch(over(n), { U: make(u.data), V: make(v.data), N, K, n, wide, high, dx, dy, cols });
        return { codes: K.read(new Int32Array(n)), count: N.read(new Int32Array(size)) };
    });
}

// --- clouds of dots --------------------------------------------------------------------------

// A layer's columns stay on the GPU while the layer is there, so that a zoom sends only its scales.
const kept = new WeakMap();

/**
 * Dots as pixels, RGBA bytes: opacity goes with the logarithm of how many are
 * on each, colour is the mean of theirs. `x` and `y` are `{ scale, values, px }`:
 * a scale with its values when a place is only the scale's, and `px()` for the
 * places themselves. `paint` is `{ codes, rgb }` or null.
 */
export function cloud(layer, x, y, paint, { box, w, h, dot, low, one }) {
    const n = x.values.length;
    let mine = kept.get(layer);
    if (!mine) kept.set(layer, mine = {});
    return using((make) => {
        const axis = (name, a, off, s) => {
            const q = a.scale && column(mine, name, a);
            // Far zoomed in, 32 bits no longer tell neighbours apart: then the places are worked out here.
            if (q && Math.abs(a.scale.k * s) * q.reach < 1 << 20) return { b: q.buffer, k: a.scale.k * s, o: (q.from * a.scale.k + a.scale.b - off) * s };
            return { b: make(Float32Array.from(a.px(), (v) => (v === v ? v - off : -MISSING))), k: s, o: 0 };
        };
        const X = axis('x', x, box.x, w / box.w), Y = axis('y', y, box.y, h / box.h), wide = paint ? 4 : 1, H = make(4 * w * h * wide), M = make(4), picture = make(4 * w * h);
        if (paint && mine.paint !== paint) { mine.codes = bro.kernel.createBuffer(paint.codes); mine.palette = bro.kernel.createBuffer(Int32Array.from(paint.rgb, ([r, g, b]) => Math.round(r) | (Math.round(g) << 8) | (Math.round(b) << 16))); mine.paint = paint; }
        const none = paint ? null : make(4);
        kernel('k_cloud').dispatch(over(n), { X: X.b, Y: Y.b, C: paint ? mine.codes : none, P: paint ? mine.palette : none, H, n, w, h, side: dot, wide, kx: X.k, bx: X.o, ky: Y.k, by: Y.o });
        kernel('k_peak').dispatch([w, h], { H, M, w, wide });
        kernel('k_tone').dispatch([w, h], { H, M, picture, w, wide, low, one: [one[0], one[1], one[2]] });
        const out = new Uint8ClampedArray(4 * w * h);
        picture.read(new Uint8Array(out.buffer));
        return out;
    });
}

function column(mine, name, { scale, values }) {
    if (mine[name]) return mine[name];
    const n = values.length, data = new Float32Array(n);
    let from = NaN, reach = 0;
    for (let i = 0; i < n; i++) {
        const v = scale.fwd(values[i]);
        if (!(v > -Infinity && v < Infinity)) { data[i] = MISSING; continue; }
        if (from !== from) from = v;
        data[i] = v - from;
        const d = Math.abs(v - from);
        if (d > reach) reach = d;
    }
    return (mine[name] = { buffer: bro.kernel.createBuffer(data), from: from === from ? from : 0, reach });
}
