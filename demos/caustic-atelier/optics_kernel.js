// optics_kernel.js — Physical Vulkan Snell-refraction photon tracer (.bk), 2D DCT-II Poisson solver, & light motifs.

export const GRID_N = 64;
export const CELL_COUNT = GRID_N * GRID_N; // 4096
export const ACCUM_N = 512;
export const RAYS_N = 640; // 640x640 x 3 wavelengths = 1,228,800 physical rays per frame

export const MEDIA = {
    quartz:  { label: 'Quartz',  ior: 1.46, disp: 0.022 },
    crystal: { label: 'Crystal', ior: 1.56, disp: 0.042 },
    diamond: { label: 'Diamond', ior: 2.38, disp: 0.095 },
};

const OPTICS_BK = `
@kernel @grid(1)
fn k_clear_accum(g: grid<1>, accum: rw_store<u32, 1>, total: u32) {
    let i = g.x() as u32;
    if i < total {
        accum[i] = 0u;
    }
}

fn sample_height(hMap: read_store<f32, 1>, u: f32, v: f32) -> f32 {
    let fx = clamp(u, 0.0, 1.0) * 63.0;
    let fy = clamp(v, 0.0, 1.0) * 63.0;
    let x0 = min(62, max(0, fx as i32));
    let y0 = min(62, max(0, fy as i32));
    let tx = fx - (x0 as f32);
    let ty = fy - (y0 as f32);
    let i00 = y0 * 64 + x0;
    let h00 = hMap[i00];
    let h10 = hMap[i00 + 1];
    let h01 = hMap[i00 + 64];
    let h11 = hMap[i00 + 65];
    let hx0 = h00 + (h10 - h00) * tx;
    let hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * ty;
}

fn splat_rgb(accum: rw_store<u32, 1>, ch: i32, sx: f32, sy: f32, gain: f32) {
    if sx < 0.002 || sx > 0.998 || sy < 0.002 || sy > 0.998 {
        return;
    }
    let px = clamp(sx * 511.0, 0.0, 510.999);
    let py = clamp(sy * 511.0, 0.0, 510.999);
    let ix = px as i32;
    let iy = py as i32;
    let fx = px - (ix as f32);
    let fy = py - (iy as f32);

    let w00 = ((1.0 - fx) * (1.0 - fy) * gain) as u32;
    let w10 = (fx * (1.0 - fy) * gain) as u32;
    let w01 = ((1.0 - fx) * fy * gain) as u32;
    let w11 = (fx * fy * gain) as u32;

    let stride = 512 * 512;
    let base = ch * stride;
    let i00 = (base + iy * 512 + ix) as u32;
    let i10 = (base + iy * 512 + ix + 1) as u32;
    let i01 = (base + (iy + 1) * 512 + ix) as u32;
    let i11 = (base + (iy + 1) * 512 + ix + 1) as u32;

    if w00 > 0u { accum.atomic_add(i00, w00); }
    if w10 > 0u { accum.atomic_add(i10, w10); }
    if w01 > 0u { accum.atomic_add(i01, w01); }
    if w11 > 0u { accum.atomic_add(i11, w11); }
}

@kernel @grid(2)
fn k_trace_caustic(
    g: grid<2>,
    hMap: read_store<f32, 1>,
    accum: rw_store<u32, 1>,
    raysN: i32,
    ior: f32,
    disp: f32,
    lampX: f32,
    lampY: f32,
    throwDist: f32,
    fluxGain: f32
) {
    let rx = g.x() as i32;
    let ry = g.y() as i32;
    if rx >= raysN || ry >= raysN {
        return;
    }
    let invN = 1.0 / ((raysN - 1) as f32);
    let jx = fract(sin((rx as f32) * 12.9898 + (ry as f32) * 78.233) * 43758.5453) - 0.5;
    let jy = fract(sin((rx as f32) * 39.3468 + (ry as f32) * 11.135) * 24634.6345) - 0.5;
    let u = clamp(((rx as f32) + jx) * invN, 0.0, 1.0);
    let v = clamp(((ry as f32) + jy) * invN, 0.0, 1.0);

    let eps = 1.0 / 63.0;
    let gx = (sample_height(hMap, u + eps, v) - sample_height(hMap, u - eps, v)) * 0.5;
    let gy = (sample_height(hMap, u, v + eps) - sample_height(hMap, u, v - eps)) * 0.5;

    let edge = min(min(u, 1.0 - u), min(v, 1.0 - v));
    let taper = smoothstep(0.0, 0.045, edge);
    let gain = fluxGain * taper;
    let deflScale = 2.20 * throwDist;

    let nR = ior - disp;
    let nG = ior;
    let nB = ior + disp;

    let offX = lampX * 0.045;
    let offY = lampY * 0.045;

    splat_rgb(accum, 0, u + deflScale * (nR - 1.0) * gx + offX, v + deflScale * (nR - 1.0) * gy + offY, gain);
    splat_rgb(accum, 1, u + deflScale * (nG - 1.0) * gx + offX, v + deflScale * (nG - 1.0) * gy + offY, gain);
    splat_rgb(accum, 2, u + deflScale * (nB - 1.0) * gx + offX, v + deflScale * (nB - 1.0) * gy + offY, gain);
}

@kernel @grid(2)
fn k_downsample_luma_64(g: grid<2>, accum: read_store<u32, 1>, outLuma: write_store<f32, 1>) {
    let x = g.x() as i32;
    let y = g.y() as i32;
    if x >= 64 || y >= 64 {
        return;
    }
    let stride = 512 * 512;
    var sum = 0.0;
    for (var dy = 0; dy < 8; dy = dy + 1) {
        let sy = y * 8 + dy;
        for (var dx = 0; dx < 8; dx = dx + 1) {
            let sx = x * 8 + dx;
            let pid = sy * 512 + sx;
            let r = accum[pid] as f32;
            let gr = accum[stride + pid] as f32;
            let b = accum[2 * stride + pid] as f32;
            sum += (0.28 * r + 0.58 * gr + 0.14 * b);
        }
    }
    // 1.0 / (64 * 85.9375) -> flat slab outputs exact normalized flux density = 1.0
    outLuma[y * 64 + x] = sum * 0.000181818;
}

@kernel @grid(2)
fn k_downsample_rgb_64(g: grid<2>, accum: read_store<u32, 1>, outRgb: write_store<f32, 1>) {
    let x = g.x() as i32;
    let y = g.y() as i32;
    if x >= 64 || y >= 64 {
        return;
    }
    let stride = 512 * 512;
    var sr = 0.0;
    var sg = 0.0;
    var sb = 0.0;
    for (var dy = 0; dy < 8; dy = dy + 1) {
        let sy = y * 8 + dy;
        for (var dx = 0; dx < 8; dx = dx + 1) {
            let sx = x * 8 + dx;
            let pid = sy * 512 + sx;
            sr += accum[pid] as f32;
            sg += accum[stride + pid] as f32;
            sb += accum[2 * stride + pid] as f32;
        }
    }
    let norm = 0.000181818;
    let cid = y * 64 + x;
    outRgb[cid] = sr * norm;
    outRgb[4096 + cid] = sg * norm;
    outRgb[8192 + cid] = sb * norm;
}

// The painted target (mean one) at a bench point: cell k covers accumulator pixels 8k..8k+7.
fn sample_target(target: read_store<f32, 1>, u: f32, v: f32) -> f32 {
    let fx = clamp((u * 511.0 - 3.5) / 8.0, 0.0, 63.0);
    let fy = clamp((v * 511.0 - 3.5) / 8.0, 0.0, 63.0);
    let x0 = min(62, max(0, fx as i32));
    let y0 = min(62, max(0, fy as i32));
    let tx = fx - (x0 as f32);
    let ty = fy - (y0 as f32);
    let i00 = y0 * 64 + x0;
    let gx0 = target[i00] + (target[i00 + 1] - target[i00]) * tx;
    let gx1 = target[i00 + 64] + (target[i00 + 65] - target[i00 + 64]) * tx;
    return max(0.0, gx0 + (gx1 - gx0) * ty);
}

fn aces(x: f32) -> f32 {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

@kernel @grid(2)
fn k_compose_bench(
    g: grid<2>,
    accum: read_store<u32, 1>,
    target: read_store<f32, 1>,
    outPx: write_store<u32, 2>,
    outW: i32,
    outH: i32,
    splitMode: i32,
    lampX: f32,
    lampY: f32
) {
    let px = g.x() as i32;
    let py = g.y() as i32;
    if px >= outW || py >= outH {
        return;
    }
    let fw = outW as f32;
    let fh = outH as f32;
    let pad = 28.0;
    let side = max(64.0, min(fw, fh - 56.0) - pad);
    let x0 = (fw - side) * 0.5;
    let y0 = (fh - side) * 0.5 - 12.0;

    let u = ((px as f32) - x0) / side;
    let v = ((py as f32) - y0) / side;

    let duL = ((px as f32) / fw - 0.5 - lampX * 0.18);
    let dvL = ((py as f32) / fh - 0.5 - lampY * 0.18);
    let bgRad = exp(-(duL * duL + dvL * dvL) * 2.2);
    var colR = 0.012 + 0.015 * bgRad;
    var colG = 0.015 + 0.018 * bgRad;
    var colB = 0.022 + 0.026 * bgRad;

    if u >= 0.0 && u <= 1.0 && v >= 0.0 && v <= 1.0 {
        let edgeDist = min(min(u, 1.0 - u), min(v, 1.0 - v));
        let border = 1.0 - smoothstep(0.0, 0.005, edgeDist);

        // Split: the painted target on the left through the same tone curve as the traced light
        // (a flat slab lands 85.9 counts per channel per pixel, filtered to 0.481 per unit target).
        var r = 0.0;
        var gr = 0.0;
        var b = 0.0;
        if splitMode == 1 && u < 0.5 {
            let t = sample_target(target, u, v) * 0.481;
            r = t;
            gr = t;
            b = t;
        } else {
            let apx = clamp(u * 511.0, 1.0, 509.999);
            let apy = clamp(v * 511.0, 1.0, 509.999);
            let ix = apx as i32;
            let iy = apy as i32;
            let stride = 512 * 512;
            let pC = iy * 512 + ix;

            // 9-tap Gaussian optical reconstruction filter over dense 640x640 Snell rays
            let sc = 0.0056 / 16.0;
            r = (accum[pC] as f32 * 4.0
                  + (accum[pC - 1] as f32 + accum[pC + 1] as f32 + accum[pC - 512] as f32 + accum[pC + 512] as f32) * 2.0
                  + accum[pC - 513] as f32 + accum[pC - 511] as f32 + accum[pC + 511] as f32 + accum[pC + 513] as f32) * sc;
            gr = (accum[stride + pC] as f32 * 4.0
                  + (accum[stride + pC - 1] as f32 + accum[stride + pC + 1] as f32 + accum[stride + pC - 512] as f32 + accum[stride + pC + 512] as f32) * 2.0
                  + accum[stride + pC - 513] as f32 + accum[stride + pC - 511] as f32 + accum[stride + pC + 511] as f32 + accum[stride + pC + 513] as f32) * sc;
            b = (accum[2 * stride + pC] as f32 * 4.0
                  + (accum[2 * stride + pC - 1] as f32 + accum[2 * stride + pC + 1] as f32 + accum[2 * stride + pC - 512] as f32 + accum[2 * stride + pC + 512] as f32) * 2.0
                  + accum[2 * stride + pC - 513] as f32 + accum[2 * stride + pC - 511] as f32 + accum[2 * stride + pC + 511] as f32 + accum[2 * stride + pC + 513] as f32) * sc;
        }

        // Dark floor, focused light (r = 0.481 per unit of a mean-one painting): the mean lands dim,
        // twice it mid-grey, the brightest a painting gets (4.5x) bright but short of white, so the
        // shape of the light shows, not only where it is.
        let fR = 0.25 * pow(r, 1.6);
        let fG = 0.25 * pow(gr, 1.6);
        let fB = 0.25 * pow(b, 1.6);
        colR = 0.012 + fR * 1.06 + fG * 0.10;
        colG = 0.014 + fG * 0.96 + fR * 0.08 + fB * 0.05;
        colB = 0.022 + fB * 0.92 + fG * 0.10;

        if splitMode == 1 {
            let seam = 1.0 - smoothstep(0.0, 0.0032, abs(u - 0.5));
            colR += seam * 0.45;
            colG += seam * 0.85;
            colB += seam * 1.15;
        }
        colR += border * 0.14;
        colG += border * 0.20;
        colB += border * 0.28;
    }

    let dith = (fract(sin((px as f32) * 12.9898 + (py as f32) * 78.233) * 43758.5453) - 0.5) * 0.0045;
    let rOut = (clamp(pow(aces(colR), 0.92) + dith, 0.0, 1.0) * 255.0) as u32;
    let gOut = (clamp(pow(aces(colG), 0.92) + dith, 0.0, 1.0) * 255.0) as u32;
    let bOut = (clamp(pow(aces(colB), 0.92) + dith, 0.0, 1.0) * 255.0) as u32;
    outPx[px, py] = rOut | (gOut << 8u) | (bOut << 16u) | (255u << 24u);
}
`;

// Orthonormal DCT-II matrix D[k][n] and the 5-point Laplacian's eigenvalues in that basis.
const DCT_64 = new Float32Array(GRID_N * GRID_N);
const EIG_64 = new Float32Array(GRID_N);
for (let k = 0; k < GRID_N; k++) {
    EIG_64[k] = 2.0 - 2.0 * Math.cos((Math.PI * k) / GRID_N);
    const s = k === 0 ? Math.sqrt(1 / GRID_N) : Math.sqrt(2 / GRID_N);
    for (let n = 0; n < GRID_N; n++) {
        DCT_64[k * GRID_N + n] = s * Math.cos((Math.PI * (n + 0.5) * k) / GRID_N);
    }
}

const _dctTmp = new Float32Array(CELL_COUNT);
const _dctFreq = new Float32Array(CELL_COUNT);

export function normalizeTargetMeanOne(src, dst = src) {
    let sum = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
        const v = src[i] > 0.04 ? src[i] : 0.04;
        dst[i] = v;
        sum += v;
    }
    const invMean = CELL_COUNT / Math.max(1e-4, sum);
    let clampedSum = 0;
    for (let i = 0; i < CELL_COUNT; i++) {
        const c = Math.max(0.08, Math.min(4.5, dst[i] * invMean));
        dst[i] = c;
        clampedSum += c;
    }
    const fix = CELL_COUNT / Math.max(1e-4, clampedSum);
    for (let i = 0; i < CELL_COUNT; i++) dst[i] *= fix;
    return dst;
}

// Solves -∇²h = target (5-point Laplacian, mirrored edges, mean removed) exactly in the DCT-II basis,
// times `gain`, with an optional high-frequency roll-off. Every inner loop runs along a row.
export function solvePoissonDCT64(target, outH, gain = 0.11, hfRoll = 0.06) {
    const N = GRID_N;
    let mean = 0;
    for (let i = 0; i < CELL_COUNT; i++) mean += target[i];
    mean /= CELL_COUNT;

    // Rows: tmp[y][k] = Σx (t[y][x] - mean) D[k][x]
    for (let y = 0; y < N; y++) {
        const row = y * N;
        for (let k = 0; k < N; k++) {
            const d = k * N;
            let acc = 0;
            for (let x = 0; x < N; x++) acc += (target[row + x] - mean) * DCT_64[d + x];
            _dctTmp[row + k] = acc;
        }
    }
    // Columns: freq[ky][kx] = Σy D[ky][y] tmp[y][kx]
    _dctFreq.fill(0);
    for (let ky = 0; ky < N; ky++) {
        const f = ky * N, d = ky * N;
        for (let y = 0; y < N; y++) {
            const c = DCT_64[d + y], t = y * N;
            for (let kx = 0; kx < N; kx++) _dctFreq[f + kx] += c * _dctTmp[t + kx];
        }
    }
    for (let ky = 0; ky < N; ky++) {
        for (let kx = 0; kx < N; kx++) {
            const i = ky * N + kx;
            const lam = EIG_64[kx] + EIG_64[ky];
            const hfDamp = hfRoll > 0 ? 1.0 / (1.0 + hfRoll * lam * lam) : 1.0;
            _dctFreq[i] = i === 0 ? 0.0 : (_dctFreq[i] * gain * hfDamp) / lam;
        }
    }
    // Inverse columns: tmp[y][kx] = Σky D[ky][y] freq[ky][kx]
    _dctTmp.fill(0);
    for (let ky = 0; ky < N; ky++) {
        const f = ky * N, d = ky * N;
        for (let y = 0; y < N; y++) {
            const c = DCT_64[d + y], t = y * N;
            for (let kx = 0; kx < N; kx++) _dctTmp[t + kx] += c * _dctFreq[f + kx];
        }
    }
    // Inverse rows: h[y][x] = Σk tmp[y][k] D[k][x]
    outH.fill(0);
    for (let y = 0; y < N; y++) {
        const row = y * N;
        for (let k = 0; k < N; k++) {
            const c = _dctTmp[row + k], d = k * N;
            for (let x = 0; x < N; x++) outH[row + x] += c * DCT_64[d + x];
        }
    }
    return outH;
}

export class PhysicalOpticsEngine {
    constructor() {
        this.mod = bro.kernel.compile(OPTICS_BK, { file: 'caustic_optics.bk' });
        this.kClear = this.mod.kernel('k_clear_accum');
        this.kTrace = this.mod.kernel('k_trace_caustic');
        this.kDownLuma = this.mod.kernel('k_downsample_luma_64');
        this.kDownRgb = this.mod.kernel('k_downsample_rgb_64');
        this.kCompose = this.mod.kernel('k_compose_bench');

        this.hBuf = bro.kernel.createBuffer(CELL_COUNT * 4);
        this.targetBuf = bro.kernel.createBuffer(CELL_COUNT * 4);
        this.accumBuf = bro.kernel.createBuffer(ACCUM_N * ACCUM_N * 3 * 4);
        this.luma64Buf = bro.kernel.createBuffer(CELL_COUNT * 4);
        this.rgb64Buf = bro.kernel.createBuffer(CELL_COUNT * 3 * 4);

        this.luma64Host = new Float32Array(CELL_COUNT);
        this.rgb64Host = new Float32Array(CELL_COUNT * 3);
        this.accumHost = new Uint32Array(ACCUM_N * ACCUM_N * 3);

        this.outPxBuf = null;
        this.outW = 0;
        this.outH = 0;
        this.targetBuf.write(new Float32Array(CELL_COUNT).fill(1));
    }

    traceHeightfield(height64, { ior = 1.56, disp = 0.042, lampX = 0, lampY = 0, throwDist = 0.65, fluxGain = 55.0 } = {}) {
        this.hBuf.write(height64);
        this.kClear.dispatch(ACCUM_N * ACCUM_N * 3, this.accumBuf, ACCUM_N * ACCUM_N * 3);
        this.kTrace.dispatch([RAYS_N, RAYS_N], this.hBuf, this.accumBuf, RAYS_N, ior, disp, lampX, lampY, throwDist, fluxGain);
    }

    readLuma64(out = this.luma64Host) {
        this.kDownLuma.dispatch([GRID_N, GRID_N], this.accumBuf, this.luma64Buf);
        this.luma64Buf.read(out);
        return out;
    }

    readRgb64(out = this.rgb64Host) {
        this.kDownRgb.dispatch([GRID_N, GRID_N], this.accumBuf, this.rgb64Buf);
        this.rgb64Buf.read(out);
        return out;
    }

    readAccumRgb512(out = this.accumHost) {
        this.accumBuf.read(out);
        return out;
    }

    // The traced light on the bench; splitMode 1 puts the painted target (normalised, mean one) on the left.
    composeToCanvas(canvas, ctx, { target64 = null, splitMode = 0, lampX = 0, lampY = 0 } = {}) {
        const w = canvas.width;
        const h = canvas.height;
        if (!this.outPxBuf || this.outW !== w || this.outH !== h) {
            this.outPxBuf = bro.kernel.createBuffer(w * h * 4);
            this.outW = w;
            this.outH = h;
        }
        if (target64) this.targetBuf.write(target64);
        this.kCompose.dispatch([w, h], this.accumBuf, this.targetBuf, this.outPxBuf, w, h, splitMode, lampX, lampY);
        ctx.present(this.outPxBuf);
    }
}

export function paintGaussian(buf, nx, ny, radius = 0.06, strength = 1.0, erase = false) {
    const cx = nx * (GRID_N - 1);
    const cy = ny * (GRID_N - 1);
    const rPx = Math.max(1.2, radius * (GRID_N - 1));
    const r2 = rPx * rPx;
    const minY = Math.max(2, Math.floor(cy - rPx * 1.9));
    const maxY = Math.min(GRID_N - 3, Math.ceil(cy + rPx * 1.9));
    const minX = Math.max(2, Math.floor(cx - rPx * 1.9));
    const maxX = Math.min(GRID_N - 3, Math.ceil(cx + rPx * 1.9));
    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            const w = Math.exp(-d2 / (0.65 * r2)) * strength;
            const i = y * GRID_N + x;
            buf[i] = erase ? Math.max(0.06, buf[i] * (1 - Math.min(1, w))) : Math.min(2.6, buf[i] + w);
        }
    }
}

export function generateMotif(name = 'lotus', out = new Float32Array(CELL_COUNT)) {
    out.fill(0.06);
    for (let y = 0; y < GRID_N; y++) {
        const py = (y / (GRID_N - 1)) * 2 - 1;
        for (let x = 0; x < GRID_N; x++) {
            const px = (x / (GRID_N - 1)) * 2 - 1;
            const r = Math.hypot(px, py);
            const ang = Math.atan2(py, px);
            let v = 0;
            if (name === 'lotus') {
                const petal = 0.42 + 0.14 * Math.cos(ang * 6.0);
                const inner = 0.21 + 0.08 * Math.cos(ang * 6.0 + Math.PI / 6.0);
                v += 1.05 * Math.exp(-Math.pow((r - petal) / 0.055, 2));
                v += 0.90 * Math.exp(-Math.pow((r - inner) / 0.048, 2));
                v += 1.15 * Math.exp(-(r * r) / 0.012);
                const ray = Math.pow(0.5 + 0.5 * Math.cos(ang * 6.0), 8.0) * Math.exp(-Math.pow((r - 0.58) / 0.18, 2));
                v += 0.72 * ray;
            } else if (name === 'constellation') {
                const stars = [
                    [0.0, 0.0, 1.1], [-0.46, -0.34, 0.95], [0.42, -0.38, 0.95],
                    [-0.50, 0.30, 0.90], [0.48, 0.34, 1.0], [0.02, -0.58, 0.85], [0.05, 0.58, 0.85],
                ];
                for (let i = 0; i < stars.length; i++) {
                    const [sx, sy, amp] = stars[i];
                    const d2 = (px - sx) * (px - sx) + (py - sy) * (py - sy);
                    v += amp * Math.exp(-d2 / 0.0085);
                }
                v += Math.exp(-Math.pow((r - 0.54) / 0.045, 2)) * 0.45;
            } else if (name === 'wave') {
                const w1 = Math.sin(px * 9.5 + py * 4.5);
                const w2 = Math.sin(py * 10.5 - px * 5.0);
                const env = Math.exp(-(r * r) / 0.48);
                v += 1.05 * Math.pow(0.5 + 0.5 * w1 * w2, 2.2) * env;
            } else if (name === 'spiral') {
                const arm1 = Math.sin(ang * 2.0 - r * 14.0);
                const env = Math.exp(-(r * r) / 0.52) * Math.min(1.0, r * 4.0);
                v += 1.15 * Math.pow(Math.max(0, arm1), 3.0) * env + 0.9 * Math.exp(-(r * r) / 0.015);
            } else if (name === 'rings') {
                v += 1.0 * Math.exp(-Math.pow((r - 0.25) / 0.045, 2));
                v += 0.95 * Math.exp(-Math.pow((r - 0.52) / 0.045, 2));
                v += 0.85 * Math.exp(-Math.pow((r - 0.74) / 0.040, 2));
            }
            const edge = Math.min(1 - Math.abs(px), 1 - Math.abs(py));
            const mask = edge <= 0 ? 0 : Math.min(1, edge / 0.14);
            out[y * GRID_N + x] = 0.06 + v * mask;
        }
    }
    return normalizeTargetMeanOne(out);
}

export function computePearsonCorrelation(a, b) {
    let ma = 0, mb = 0;
    const n = a.length;
    for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
        const va = a[i] - ma, vb = b[i] - mb;
        num += va * vb; da += va * va; db += vb * vb;
    }
    return num / (Math.sqrt(da * db) + 1e-8);
}
