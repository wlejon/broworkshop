// PlanetForge native bro data ingestion (zero Python):
// - NOAA ETOPO1 global Earth topography + bathymetry (21601x10801 int16 -> 4096x2048 f32 cache)
// - NASA LRO LOLA global Lunar elevation (ldem_16.img, 5760x2880 int16 * 0.5m)
// - Copernicus GLO-30 20-region Earth DEM pyramid (.npy float32 direct binary parser)
// - Exact bro.tiles cube-sphere projection + SO(3) random rotation + coupled geological channels
// - Native bro.image PNG diagnostic visualizers (equirectangular, cube-cross, hillshade)

const fs = require('fs');

const { DATA_ROOT } = require('./paths.js');

const GLOBAL_DIR = `${DATA_ROOT}/planet-global`;
const EARTH_PYR_DIR = `${DATA_ROOT}/earth-dem/pyramid_cache`;

// Exact bro.tiles cube-sphere convention (src/tilecache/tiles.bk lines 18-55):
// face 0 +X: ( 1,  v, -u)
// face 1 -X: (-1,  v,  u)
// face 2 +Y: ( u,  1, -v)
// face 3 -Y: ( u, -1,  v)
// face 4 +Z: ( u,  v,  1)
// face 5 -Z: (-u,  v, -1)
// with u, v in [-1, 1].
function faceDir(face, u, v, out, off) {
    let x, y, z;
    if (face === 0)      { x =  1; y =  v; z = -u; }
    else if (face === 1) { x = -1; y =  v; z =  u; }
    else if (face === 2) { x =  u; y =  1; z = -v; }
    else if (face === 3) { x =  u; y = -1; z =  v; }
    else if (face === 4) { x =  u; y =  v; z =  1; }
    else                 { x = -u; y =  v; z = -1; }
    const inv = 1.0 / Math.hypot(x, y, z);
    out[off]     = x * inv;
    out[off + 1] = y * inv;
    out[off + 2] = z * inv;
}

function cubePoint(dx, dy, dz) {
    const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
    let face = 0, s = 0, q = 0;
    if (ax >= ay && ax >= az) {
        q = dy / ax;
        if (dx > 0) { face = 0; s = -dz / ax; }
        else        { face = 1; s =  dz / ax; }
    } else if (ay >= az) {
        s = dx / ay;
        if (dy > 0) { face = 2; q = -dz / ay; }
        else        { face = 3; q =  dz / ay; }
    } else {
        q = dy / az;
        if (dz > 0) { face = 4; s =  dx / az; }
        else        { face = 5; s = -dx / az; }
    }
    return { face, u: s * 0.5 + 0.5, v: q * 0.5 + 0.5 };
}

// Deterministic xorshift32 PRNG
function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >>> 17; s >>>= 0;
        s ^= s << 5; s >>>= 0;
        return (s >>> 0) / 4294967296;
    };
}

function randnScalar(rng) {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Uniform random SO(3) 3x3 rotation matrix via normalized quaternion
function randomSO3(rng) {
    let q0 = randnScalar(rng), q1 = randnScalar(rng), q2 = randnScalar(rng), q3 = randnScalar(rng);
    const inv = 1.0 / Math.hypot(q0, q1, q2, q3);
    q0 *= inv; q1 *= inv; q2 *= inv; q3 *= inv;
    return new Float32Array([
        1 - 2 * (q2 * q2 + q3 * q3), 2 * (q1 * q2 - q0 * q3),     2 * (q1 * q3 + q0 * q2),
        2 * (q1 * q2 + q0 * q3),     1 - 2 * (q1 * q1 + q3 * q3), 2 * (q2 * q3 - q0 * q1),
        2 * (q1 * q3 - q0 * q2),     2 * (q2 * q3 + q0 * q1),     1 - 2 * (q1 * q1 + q2 * q2),
    ]);
}

function identitySO3() {
    return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
}

function toBufferView(raw) {
    if (raw instanceof ArrayBuffer) return { buf: raw, off: 0, len: raw.byteLength };
    return { buf: raw.buffer, off: raw.byteOffset, len: raw.byteLength };
}

// Parse NumPy .npy float32 2D file directly in native JS (no Python)
function readNpyFloat32(filePath) {
    const { buf, off, len } = toBufferView(fs.readFileSync(filePath));
    const u8 = new Uint8Array(buf, off, len);
    if (u8[0] !== 0x93 || u8[1] !== 0x4e || u8[2] !== 0x55) {
        throw new Error('Not a .npy file: ' + filePath);
    }
    const major = u8[6];
    const dv = new DataView(buf, off, len);
    const headerLen = major === 1 ? dv.getUint16(8, true) : dv.getUint32(8, true);
    const dataOff = (major === 1 ? 10 : 12) + headerLen;
    let hdr = '';
    for (let i = (major === 1 ? 10 : 12); i < dataOff; i++) hdr += String.fromCharCode(u8[i]);
    const m = hdr.match(/'shape':\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/);
    if (!m) throw new Error('Bad .npy shape in ' + filePath + ': ' + hdr);
    const H = parseInt(m[1], 10);
    const W = parseInt(m[2], 10);
    const data = new Float32Array(buf, off + dataOff, H * W);
    return { H, W, data };
}

// Load global ETOPO1 Earth elevation+bathymetry (meters), caching a 4096x2048 f32 grid
function loadEarthGlobal() {
    const cachePath = GLOBAL_DIR + '/etopo1_4096x2048.f32';
    const W = 4096, H = 2048;
    if (fs.existsSync(cachePath)) {
        const v = toBufferView(fs.readFileSync(cachePath));
        return { W, H, data: new Float32Array(v.buf, v.off, v.len / 4), lon0: -Math.PI, name: 'earth_etopo1' };
    }
    const rawPath = GLOBAL_DIR + '/etopo1_ice_g_i2.bin';
    const srcW = 21601, srcH = 10801;
    const out = new Float32Array(W * H);
    const rowBytes = srcW * 2;
    const scaleY = (srcH - 1) / H;
    const scaleX = (srcW - 1) / W;
    for (let y = 0; y < H; y++) {
        const sy0 = Math.floor(y * scaleY);
        const sy1 = Math.min(srcH, Math.max(sy0 + 1, Math.floor((y + 1) * scaleY)));
        const nRows = sy1 - sy0;
        const v = toBufferView(fs.readFileSliceSync(rawPath, sy0 * rowBytes, nRows * rowBytes));
        const i16 = new Int16Array(v.buf, v.off, v.len / 2);
        for (let x = 0; x < W; x++) {
            const sx0 = Math.floor(x * scaleX);
            const sx1 = Math.min(srcW, Math.max(sx0 + 1, Math.floor((x + 1) * scaleX)));
            let sum = 0, cnt = 0;
            for (let r = 0; r < nRows; r++) {
                const base = r * srcW;
                for (let c = sx0; c < sx1; c++) {
                    sum += i16[base + c];
                    cnt++;
                }
            }
            out[y * W + x] = cnt > 0 ? sum / cnt : 0;
        }
        if ((y + 1) % 512 === 0) console.log(`  [etopo1] downsampled ${y + 1}/${H} rows...`);
    }
    fs.writeFileSync(cachePath, new Uint8Array(out.buffer));
    return { W, H, data: out, lon0: -Math.PI, name: 'earth_etopo1' };
}

// Load NASA LRO LOLA Lunar DEM (5760x2880 int16 * 0.5m -> Float32Array meters)
function loadMoonGlobal() {
    const cachePath = GLOBAL_DIR + '/ldem_2880x1440.f32';
    const W = 2880, H = 1440;
    if (fs.existsSync(cachePath)) {
        const v = toBufferView(fs.readFileSync(cachePath));
        return { W, H, data: new Float32Array(v.buf, v.off, v.len / 4), lon0: 0, name: 'moon_lola' };
    }
    const rawPath = GLOBAL_DIR + '/ldem_16.img';
    const srcW = 5760, srcH = 2880;
    const v = toBufferView(fs.readFileSync(rawPath));
    const i16 = new Int16Array(v.buf, v.off, v.len / 2);
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        const r0 = (2 * y) * srcW;
        const r1 = (2 * y + 1) * srcW;
        for (let x = 0; x < W; x++) {
            const c = 2 * x;
            out[y * W + x] = 0.125 * (i16[r0 + c] + i16[r0 + c + 1] + i16[r1 + c] + i16[r1 + c + 1]);
        }
    }
    fs.writeFileSync(cachePath, new Uint8Array(out.buffer));
    return { W, H, data: out, lon0: 0, name: 'moon_lola' };
}

// Load NASA MGS MOLA Global Mars DEM (5760x2880 big-endian int16 meters -> 2880x1440 f32 cache)
function loadMarsGlobal() {
    const cachePath = GLOBAL_DIR + '/mola_2880x1440.f32';
    const W = 2880, H = 1440;
    if (fs.existsSync(cachePath)) {
        const v = toBufferView(fs.readFileSync(cachePath));
        return { W, H, data: new Float32Array(v.buf, v.off, v.len / 4), lon0: 0, name: 'mars_mola' };
    }
    const rawPath = GLOBAL_DIR + '/megt90n000eb.img';
    const srcW = 5760, srcH = 2880;
    const v = toBufferView(fs.readFileSync(rawPath));
    const dv = new DataView(v.buf, v.off, v.len);
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        const r0 = (2 * y) * srcW;
        const r1 = (2 * y + 1) * srcW;
        for (let x = 0; x < W; x++) {
            const c = 2 * x;
            const s00 = dv.getInt16((r0 + c) * 2, false);
            const s01 = dv.getInt16((r0 + c + 1) * 2, false);
            const s10 = dv.getInt16((r1 + c) * 2, false);
            const s11 = dv.getInt16((r1 + c + 1) * 2, false);
            out[y * W + x] = 0.25 * (s00 + s01 + s10 + s11);
        }
    }
    fs.writeFileSync(cachePath, new Uint8Array(out.buffer));
    return { W, H, data: out, lon0: 0, name: 'mars_mola' };
}

// Bilinear equirectangular lookup at unit 3D direction (x, y, z)
// lon0 = -PI for ETOPO1 ([-180, 180]), lon0 = 0 for LOLA ([0, 360])
function sampleEquirect(grid, dx, dy, dz) {
    const lat = Math.asin(Math.max(-1, Math.min(1, dy))); // [-PI/2, PI/2]
    let lon = Math.atan2(dz, dx);                         // [-PI, PI]
    let u = (lon - grid.lon0) / (2 * Math.PI);
    u = u - Math.floor(u);
    const v = (0.5 * Math.PI - lat) / Math.PI;            // 0 at +90N, 1 at -90S
    const fx = u * grid.W;
    const fy = Math.max(0, Math.min(grid.H - 1.0001, v * (grid.H - 1)));
    const x0 = Math.floor(fx) % grid.W;
    const x1 = (x0 + 1) % grid.W;
    const y0 = Math.floor(fy);
    const y1 = Math.min(grid.H - 1, y0 + 1);
    const tx = fx - Math.floor(fx);
    const ty = fy - y0;
    const d = grid.data;
    const W = grid.W;
    const a = d[y0 * W + x0], b = d[y0 * W + x1];
    const c = d[y1 * W + x0], e = d[y1 * W + x1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
}

// Project a global equirectangular DEM onto a 6-face cube-map of size SxS
// with optional SO(3) rotation matrix R (9 floats) and optional longitudinal mirror.
// Returns Float32Array of shape (6, S, S) in meters.
function sampleGlobalCubeMap(grid, S, R, flipX = false) {
    const out = new Float32Array(6 * S * S);
    const dir = new Float32Array(3);
    const r0 = R[0], r1 = R[1], r2 = R[2];
    const r3 = R[3], r4 = R[4], r5 = R[5];
    const r6 = R[6], r7 = R[7], r8 = R[8];
    const fxSign = flipX ? -1 : 1;
    for (let f = 0; f < 6; f++) {
        const fOff = f * S * S;
        for (let j = 0; j < S; j++) {
            const v = ((j + 0.5) / S) * 2 - 1;
            const rowOff = fOff + j * S;
            for (let i = 0; i < S; i++) {
                const u = ((i + 0.5) / S) * 2 - 1;
                faceDir(f, u, v, dir, 0);
                const x = dir[0] * fxSign, y = dir[1], z = dir[2];
                const rx = r0 * x + r1 * y + r2 * z;
                const ry = r3 * x + r4 * y + r5 * z;
                const rz = r6 * x + r7 * y + r8 * z;
                out[rowOff + i] = sampleEquirect(grid, rx, ry, rz);
            }
        }
    }
    return out;
}

// Compute 4 coupled physical geological channels on a 6-face cube-map (6, 4, S, S) NCHW:
//   ch0: elevation_norm = h_meters / hScale
//   ch1: tectonic_stress = local gradient / relief magnitude (ridges, trenches, fault scarps)
//   ch2: drainage_potential = concave local valley depth (smooth(h) - h) / reliefScale
//   ch3: lithology_roughness = local curvature / variance texture (alluvial flats vs rugged rock)
function buildCubeGeoTargets(hCube, S, hScale = 6000.0) {
    const out = new Float32Array(6 * 4 * S * S);
    const SS = S * S;
    const blur = new Float32Array(SS);
    const tmp = new Float32Array(SS);
    for (let f = 0; f < 6; f++) {
        const hOff = f * SS;
        // 2-pass separable box blur (radius 3) for local ridge/basin envelope
        for (let y = 0; y < S; y++) {
            const row = y * S;
            for (let x = 0; x < S; x++) {
                let acc = 0;
                for (let k = -3; k <= 3; k++) {
                    const xx = x + k < 0 ? 0 : (x + k >= S ? S - 1 : x + k);
                    acc += hCube[hOff + row + xx];
                }
                tmp[row + x] = acc / 7;
            }
        }
        for (let y = 0; y < S; y++) {
            const row = y * S;
            for (let x = 0; x < S; x++) {
                let acc = 0;
                for (let k = -3; k <= 3; k++) {
                    const yy = y + k < 0 ? 0 : (y + k >= S ? S - 1 : y + k);
                    acc += tmp[yy * S + x];
                }
                blur[row + x] = acc / 7;
            }
        }
        const dstBase = f * 4 * SS;
        for (let y = 0; y < S; y++) {
            const ym = y > 0 ? y - 1 : 0;
            const yp = y + 1 < S ? y + 1 : S - 1;
            for (let x = 0; x < S; x++) {
                const xm = x > 0 ? x - 1 : 0;
                const xp = x + 1 < S ? x + 1 : S - 1;
                const idx = y * S + x;
                const hc = hCube[hOff + idx];
                const gx = 0.5 * (hCube[hOff + y * S + xp] - hCube[hOff + y * S + xm]);
                const gy = 0.5 * (hCube[hOff + yp * S + x] - hCube[hOff + ym * S + x]);
                const grad = Math.hypot(gx, gy);
                const lap = 0.25 * (
                    hCube[hOff + y * S + xp] + hCube[hOff + y * S + xm] +
                    hCube[hOff + yp * S + x] + hCube[hOff + ym * S + x]
                ) - hc;
                const valley = blur[idx] - hc; // positive in valleys/trenches/craters
                out[dstBase + 0 * SS + idx] = hc / hScale;
                out[dstBase + 1 * SS + idx] = Math.tanh(grad / 800.0);
                out[dstBase + 2 * SS + idx] = Math.tanh(valley / 1200.0);
                out[dstBase + 3 * SS + idx] = Math.tanh(Math.abs(lap) / 350.0);
            }
        }
    }
    return out;
}

// Load Copernicus GLO-30 20-region Earth DEM pyramid natively in JS
function loadEarthPyramid(split = 'train') {
    const meta = JSON.parse(fs.readFileSync(EARTH_PYR_DIR + '/meta.json', 'utf-8'));
    const list = (meta.regions || []).filter(r => r.split === split);
    const regions = [];
    for (const info of list) {
        const levels = [];
        for (let L = 0; L < info.shapes.length; L++) {
            const p = `${EARTH_PYR_DIR}/${info.name}_L${L}.npy`;
            levels.push(readNpyFloat32(p));
        }
        regions.push({ name: info.label, fullName: info.name, split, scales_m: info.scales_m, levels });
    }
    return regions;
}

// Hypsometric + bathymetric Earth colormap + directional hillshade PNG visualizer
function heightToEarthRgb(hMeters, shade) {
    let r, g, b;
    if (hMeters < 0) {
        const d = Math.min(1, -hMeters / 6000);
        // Shallow shelf cyan-blue -> abyssal deep navy
        r = 14 + (1 - d) * 32;
        g = 48 + (1 - d) * 86;
        b = 98 + (1 - d) * 88;
        const sh = 0.72 + 0.36 * shade;
        return [r * sh, g * sh, b * sh];
    }
    const e = hMeters;
    if (e < 250) {
        const t = e / 250;
        r = 56 + t * 44; g = 112 + t * 30; b = 52 + t * 14;
    } else if (e < 1400) {
        const t = (e - 250) / 1150;
        r = 100 + t * 62; g = 142 - t * 22; b = 66 - t * 10;
    } else if (e < 3200) {
        const t = (e - 1400) / 1800;
        r = 162 - t * 24; g = 120 - t * 20; b = 56 + t * 32;
    } else if (e < 4800) {
        const t = (e - 3200) / 1600;
        r = 138 + t * 88; g = 100 + t * 126; b = 88 + t * 142;
    } else {
        r = 236; g = 240; b = 246;
    }
    const sh = 0.32 + 0.92 * shade;
    return [r * sh, g * sh, b * sh];
}

function heightToMoonRgb(hMeters, shade) {
    const t = Math.max(0, Math.min(1, (hMeters + 6000) / 12000));
    const base = 75 + t * 145;
    const sh = 0.25 + 1.05 * shade;
    return [base * sh, base * 0.99 * sh, base * 0.96 * sh];
}

function heightToMarsRgb(hMeters, shade) {
    const t = Math.max(0, Math.min(1, (hMeters + 6000) / 15000));
    const r = 102 + t * 138;
    const g = 58 + t * 88;
    const b = 38 + t * 52;
    const sh = 0.28 + 1.02 * shade;
    return [r * sh, g * sh, b * sh];
}

// Render a 6-face cube-map (6*S*S meters) as an equirectangular PNG (W x H) with hillshade
function saveCubeEquirectPng(hCube, S, outPath, { W = 1024, H = 512, mode = 'earth', reliefGain = 2.0 } = {}) {
    const rgba = new Uint8Array(W * H * 4);
    const dirTmp = new Float32Array(3);
    const fetchTap = (face, ix, iy) => {
        if (ix >= 0 && ix < S && iy >= 0 && iy < S) return hCube[face * S * S + iy * S + ix];
        const u = ((ix + 0.5) / S) * 2 - 1;
        const v = ((iy + 0.5) / S) * 2 - 1;
        faceDir(face, u, v, dirTmp, 0);
        const q = cubePoint(dirTmp[0], dirTmp[1], dirTmp[2]);
        const sx = Math.max(0, Math.min(S - 1, Math.floor(q.u * S)));
        const sy = Math.max(0, Math.min(S - 1, Math.floor(q.v * S)));
        return hCube[q.face * S * S + sy * S + sx];
    };
    const sampleCube = (dx, dy, dz) => {
        const pt = cubePoint(dx, dy, dz);
        const fx = pt.u * S - 0.5;
        const fy = pt.v * S - 0.5;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0;
        const a = fetchTap(pt.face, x0, y0),     b = fetchTap(pt.face, x0 + 1, y0);
        const c = fetchTap(pt.face, x0, y0 + 1), d = fetchTap(pt.face, x0 + 1, y0 + 1);
        return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    };
    const hGrid = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
        const lat = 0.5 * Math.PI - ((j + 0.5) / H) * Math.PI;
        const cl = Math.cos(lat), sl = Math.sin(lat);
        for (let i = 0; i < W; i++) {
            const lon = ((i + 0.5) / W) * 2 * Math.PI - Math.PI;
            hGrid[j * W + i] = sampleCube(cl * Math.cos(lon), sl, cl * Math.sin(lon));
        }
    }
    const mpp = (2 * Math.PI * 6371000) / W;
    const lx = -0.58, ly = -0.58, lz = 0.57;
    for (let j = 0; j < H; j++) {
        const jm = j > 0 ? j - 1 : 0, jp = j + 1 < H ? j + 1 : H - 1;
        const cosLat = Math.max(0.25, Math.cos(0.5 * Math.PI - ((j + 0.5) / H) * Math.PI));
        for (let i = 0; i < W; i++) {
            const im = (i - 1 + W) % W, ip = (i + 1) % W;
            const dhx = (hGrid[j * W + ip] - hGrid[j * W + im]) / (2 * mpp * cosLat) * reliefGain * 22.0;
            const dhy = (hGrid[jp * W + i] - hGrid[jm * W + i]) / (2 * mpp) * reliefGain * 22.0;
            const nx = -dhx, ny = -dhy, nz = 1.0;
            const inv = 1.0 / Math.hypot(nx, ny, nz);
            const shade = Math.max(0, Math.min(1, (nx * lx + ny * ly + nz * lz) * inv));
            const h = hGrid[j * W + i];
            const rgb = mode === 'moon'
                ? heightToMoonRgb(h, shade)
                : (mode === 'mars' ? heightToMarsRgb(h, shade) : heightToEarthRgb(h, shade));
            const p = (j * W + i) * 4;
            rgba[p]     = Math.max(0, Math.min(255, rgb[0] | 0));
            rgba[p + 1] = Math.max(0, Math.min(255, rgb[1] | 0));
            rgba[p + 2] = Math.max(0, Math.min(255, rgb[2] | 0));
            rgba[p + 3] = 255;
        }
    }
    bro.image.encodePngFile(outPath, rgba, W, H, 4);
}

// Render a 2D float32 height patch (H x W meters) with crisp hillshade to PNG
function saveHeightPatchPng(hArr, H, W, outPath, { pixelMeters = 30.0, mode = 'earth', reliefGain = 1.2 } = {}) {
    const rgba = new Uint8Array(W * H * 4);
    const lx = -0.58, ly = -0.58, lz = 0.57;
    for (let j = 0; j < H; j++) {
        const jm = j > 0 ? j - 1 : 0, jp = j + 1 < H ? j + 1 : H - 1;
        for (let i = 0; i < W; i++) {
            const im = i > 0 ? i - 1 : 0, ip = i + 1 < W ? i + 1 : W - 1;
            const dhx = (hArr[j * W + ip] - hArr[j * W + im]) / (2 * pixelMeters) * reliefGain;
            const dhy = (hArr[jp * W + i] - hArr[jm * W + i]) / (2 * pixelMeters) * reliefGain;
            const nx = -dhx, ny = -dhy, nz = 1.0;
            const inv = 1.0 / Math.hypot(nx, ny, nz);
            const shade = Math.max(0, Math.min(1, (nx * lx + ny * ly + nz * lz) * inv));
            const rgb = mode === 'moon'
                ? heightToMoonRgb(hArr[j * W + i], shade)
                : (mode === 'mars' ? heightToMarsRgb(hArr[j * W + i], shade) : heightToEarthRgb(hArr[j * W + i], shade));
            const p = (j * W + i) * 4;
            rgba[p]     = Math.max(0, Math.min(255, rgb[0] | 0));
            rgba[p + 1] = Math.max(0, Math.min(255, rgb[1] | 0));
            rgba[p + 2] = Math.max(0, Math.min(255, rgb[2] | 0));
            rgba[p + 3] = 255;
        }
    }
    bro.image.encodePngFile(outPath, rgba, W, H, 4);
}

module.exports = {
    GLOBAL_DIR, EARTH_PYR_DIR,
    faceDir, cubePoint, makeRng, randnScalar, randomSO3, identitySO3,
    readNpyFloat32, loadEarthGlobal, loadMoonGlobal, loadMarsGlobal, loadEarthPyramid,
    sampleEquirect, sampleGlobalCubeMap, buildCubeGeoTargets,
    saveCubeEquirectPng, saveHeightPatchPng,
};
