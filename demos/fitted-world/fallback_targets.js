// fallback_targets.js — Self-contained offline DEM, global map, climate, and
// Oklab geological material targets used when the external 50+ GB ../bro-data
// archive is not present on disk. When ../bro-data exists, fitted-world uses
// real Copernicus GLO-30 / ETOPO1 / LOLA / MOLA / ambientCG / GHCN files.

import {
    N as LAND_N, FS, NB, NH, NS, NC, NR, NSH, NSC, NCV, NRT, OR, OSH, PH,
    SCALES, SH_REACH, binsFor,
} from '/lib/match/terrain_fit.js';
import { BODIES } from '/lib/match/dem.js';
import { oklab } from '/lib/match/swatches.js';
import { hasData } from '/lib/where.js';
import { texturePath } from '/lib/textures.js';

const fs = require('fs');

export function hasExternalDem() {
    return hasData('earth-dem/pyramid_cache/meta.json');
}

export function hasExternalGlobal() {
    return hasData('planet-global/etopo1_ice_g_i2.bin');
}

export function hasExternalClimate() {
    return hasData('sci-atlas/noaa-ghcn.brotable');
}

export function hasExternalMaterial(sw) {
    try {
        return fs.existsSync(texturePath(sw.id, 'Color'));
    } catch {
        return false;
    }
}

// Fast deterministic 2D value noise + FBM for synthetic reference targets.
function hash2(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

function fbm(x, y, octaves, seed) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
        sum += amp * (vnoise(x * freq, y * freq, seed + o * 97) * 2 - 1);
        norm += amp;
        amp *= 0.5;
        freq *= 2.03;
    }
    return sum / norm;
}

function ridged(x, y, octaves, seed) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
        const n = 1 - Math.abs(vnoise(x * freq, y * freq, seed + o * 131) * 2 - 1);
        sum += amp * n * n;
        norm += amp;
        amp *= 0.52;
        freq *= 2.07;
    }
    return sum / norm;
}

const FALLBACK_REGIONS = [
    { label: 'grand_canyon', name: 'grand_canyon_N36W112', title: 'Grand Canyon', body: 'earth', lat: 36.1, lon: -112.1, scales_m: [30, 60, 120, 220], preset: 'canyon' },
    { label: 'alpine_ridge', name: 'alpine_ridge_N46E008', title: 'Alpine Ridge', body: 'earth', lat: 46.5, lon: 8.0, scales_m: [30, 60, 120, 220], preset: 'alpine' },
    { label: 'coastal_fjord', name: 'coastal_fjord_N61E006', title: 'Coastal Fjord', body: 'earth', lat: 61.1, lon: 6.6, scales_m: [30, 60, 120, 220], preset: 'fjord' },
    { label: 'moon_farside_highlands', name: 'moon_farside_highlands', title: 'Moon: farside highlands', body: 'moon', lat: 5, lon: 175, scales_m: [240, 480, 960, 1895], preset: 'moon' },
    { label: 'moon_copernicus', name: 'moon_copernicus', title: 'Moon: Copernicus and the mare', body: 'moon', lat: 10, lon: 340, scales_m: [240, 480, 960, 1895], preset: 'moon_mare' },
    { label: 'mars_valles_marineris', name: 'mars_valles_marineris', title: 'Mars: Valles Marineris', body: 'mars', lat: -8, lon: 288, scales_m: [460, 920, 1840, 3705], preset: 'mars' },
];

export function fallbackRegions() {
    return FALLBACK_REGIONS.map((r) => ({ ...r }));
}

function evalTerrainPreset(preset, u, v, seed) {
    const wx = u * 3.8 + 0.35 * fbm(u * 2.2, v * 2.2, 3, seed + 11);
    const wy = v * 3.8 + 0.35 * fbm(u * 2.2 + 5.1, v * 2.2 - 3.7, 3, seed + 29);
    if (preset === 'canyon') {
        const river = 0.5 + 0.16 * Math.sin(u * 6.0) + 0.08 * fbm(u * 3.0, v * 1.8, 3, seed + 41);
        const gorge = Math.min(1, Math.abs(v - river) / 0.24);
        const walls = gorge * gorge * (3 - 2 * gorge);
        const hRaw = 0.85 + 1.15 * walls + 0.32 * ridged(wx, wy, 4, seed + 7) + 0.14 * fbm(wx * 2.3, wy * 2.3, 4, seed + 19);
        const step = 0.22;
        const terr = Math.floor(hRaw / step) * step + step * Math.pow((hRaw % step) / step, 0.55);
        return 0.45 * hRaw + 0.55 * terr;
    }
    if (preset === 'alpine') {
        const r = ridged(wx * 1.15, wy * 1.15, 5, seed + 3);
        const base = fbm(wx * 0.7, wy * 0.7, 4, seed + 53);
        return Math.max(0.35, 1.35 + 2.15 * r + 0.65 * base);
    }
    if (preset === 'fjord') {
        const channel = Math.abs(u - 0.52 - 0.14 * Math.sin(v * 5.2));
        const r = ridged(wx * 1.25, wy * 1.25, 4, seed + 61);
        const h = -0.35 + 1.45 * Math.min(1, channel / 0.30) + 0.85 * r + 0.22 * fbm(wx * 2.0, wy * 2.0, 4, seed + 73);
        return Math.max(0, h);
    }
    if (preset === 'moon' || preset === 'moon_mare') {
        let h = (preset === 'moon_mare' ? 0.55 : 1.4) + 0.55 * fbm(wx, wy, 5, seed + 83);
        const craters = preset === 'moon_mare' ? 7 : 14;
        for (let c = 0; c < craters; c++) {
            const cx = hash2(c, 1, seed + 101), cy = hash2(c, 2, seed + 101);
            const rad = 0.04 + 0.11 * hash2(c, 3, seed + 101);
            const d = Math.hypot(u - cx, v - cy) / rad;
            if (d < 1.55) {
                if (d < 1.0) h -= 0.42 * rad * (1 - d * d);
                else h += 0.16 * rad * Math.exp(-(((d - 1.02) / 0.22) ** 2));
            }
        }
        return Math.max(0.15, h);
    }
    // Mars rift + plateau
    const rift = Math.min(1, Math.abs(v - 0.48 - 0.06 * Math.sin(u * 4.2)) / 0.20);
    return Math.max(0.2, 0.45 + 2.2 * (rift * rift * (3 - 2 * rift)) + 0.45 * ridged(wx, wy, 4, seed + 91));
}

export function loadFallbackRegion(region, level = 3, n = LAND_N) {
    const preset = region.preset || (region.body === 'moon' ? 'moon' : region.body === 'mars' ? 'mars' : 'canyon');
    const seed = Math.round(((region.lat ?? 36) + 90) * 37 + ((region.lon ?? -112) + 180) * 17);
    const heights = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
        const v = y / Math.max(1, n - 1);
        for (let x = 0; x < n; x++) {
            heights[y * n + x] = evalTerrainPreset(preset, x / Math.max(1, n - 1), v, seed);
        }
    }
    const cell = (region.scales_m?.[level] ?? 220) / 1000;
    return { n, cell, heights };
}

export function prepareFallbackRegion(terrain, region) {
    const { cell, heights } = loadFallbackRegion(region, 3, LAND_N);
    const cells = LAND_N * LAND_N;
    const counted = (LAND_N - 32) * (LAND_N - 32);
    const H = bro.kernel.createBuffer(cells * 4);
    const F = bro.kernel.createBuffer(cells * FS * 4);
    const hist = bro.kernel.createBuffer((NB + 3) * 4);
    const P = bro.kernel.createBuffer((PH + NB) * 4);
    H.write(heights);
    terrain.features.dispatch(cells, H, LAND_N, cell, F);
    const field = F.read(new Float32Array(cells * FS));
    const bins = binsFor(field);
    const pHost = new Float32Array(PH + NB);
    pHost.set([bins.h0, bins.dh, bins.l0, bins.dl, bins.c0, bins.dc, bins.cs, bins.r0, 0, 0, 0, bins.dr]);
    P.write(pHost);
    hist.write(new Float32Array(NB + 3));
    terrain.histogram.dispatch(cells, H, F, P, LAND_N, cell, 1 / counted, hist);
    const all = hist.read(new Float32Array(NB + 3));
    const c0 = NH + NSC * NS;
    const stats = {
        H: all.slice(0, NH),
        S: SCALES.map((_, k) => all.slice(NH + k * NS, NH + (k + 1) * NS)),
        C: [0, 1].map((k) => all.slice(c0 + k * NC, c0 + (k + 1) * NC)),
        R: [0, 1].map((k) => all.slice(OR + k * NR, OR + (k + 1) * NR)),
        Sh: SH_REACH.map((_, k) => all.slice(OSH + k * NSH, OSH + (k + 1) * NSH)),
        J: Array.from(all.slice(NB, NB + 3)),
    };
    H.destroy(); F.destroy(); hist.destroy(); P.destroy();
    return { region, cell, heights, field, bins, stats };
}

export function fallbackBodyMap(body, w, h) {
    const out = new Float32Array(w * h);
    const seed = body === 'moon' ? 211 : body === 'mars' ? 307 : 103;
    for (let y = 0; y < h; y++) {
        const v = (y + 0.5) / h;
        for (let x = 0; x < w; x++) {
            const u = (x + 0.5) / w;
            const n = fbm(u * 5.0, v * 3.0, 5, seed);
            const r = ridged(u * 8.0, v * 4.5, 4, seed + 17);
            out[y * w + x] = body === 'earth' ? (n * 4.2 + (r - 0.45) * 2.6 - 0.25)
                : body === 'mars' ? (n * 5.0 + r * 3.0)
                : (n * 3.2 + r * 2.2);
        }
    }
    return out;
}

export function fallbackMapAround(body, lat, lon, n, metres) {
    const preset = body === 'moon' ? 'moon' : body === 'mars' ? 'mars' : 'canyon';
    const r = loadFallbackRegion({ lat, lon, preset, scales_m: [metres, metres, metres, metres] }, 3, n);
    return r.heights;
}

const SWATCH_PROFILES = {
    Rock051:   { rgb: [0.56, 0.34, 0.24], dark: [0.34, 0.20, 0.15], grain: 2.2, strata: 0.42, rough: 0.35, seed: 11 },
    Rock030:   { rgb: [0.36, 0.38, 0.41], dark: [0.20, 0.22, 0.25], grain: 2.6, strata: 0.50, rough: 0.30, seed: 23 },
    Rock035:   { rgb: [0.27, 0.27, 0.29], dark: [0.14, 0.14, 0.16], grain: 1.5, strata: 0.22, rough: 0.42, seed: 37 },
    Ground054: { rgb: [0.52, 0.39, 0.27], dark: [0.32, 0.23, 0.16], grain: 1.1, strata: 0.08, rough: 0.46, seed: 47 },
    Ground037: { rgb: [0.34, 0.28, 0.20], dark: [0.19, 0.15, 0.10], grain: 1.2, strata: 0.06, rough: 0.52, seed: 59 },
    Ground068: { rgb: [0.36, 0.38, 0.24], dark: [0.22, 0.23, 0.14], grain: 1.3, strata: 0.05, rough: 0.48, seed: 71 },
    Moss002:   { rgb: [0.26, 0.42, 0.18], dark: [0.14, 0.25, 0.10], grain: 1.0, strata: 0.04, rough: 0.58, seed: 83 },
    Gravel022: { rgb: [0.46, 0.44, 0.40], dark: [0.28, 0.26, 0.24], grain: 1.0, strata: 0.02, rough: 0.72, seed: 97 },
    Snow006:   { rgb: [0.88, 0.90, 0.94], dark: [0.74, 0.78, 0.84], grain: 1.4, strata: 0.12, rough: 0.22, seed: 109 },
    Lava004:   { rgb: [0.20, 0.18, 0.19], dark: [0.10, 0.09, 0.10], grain: 1.3, strata: 0.15, rough: 0.65, seed: 127 },
    Bark001:   { rgb: [0.38, 0.30, 0.22], dark: [0.20, 0.15, 0.11], grain: 3.4, strata: 0.48, rough: 0.54, seed: 139 },
    Bark012:   { rgb: [0.42, 0.33, 0.24], dark: [0.22, 0.17, 0.12], grain: 3.0, strata: 0.42, rough: 0.50, seed: 151 },
    Bark006:   { rgb: [0.40, 0.42, 0.34], dark: [0.22, 0.24, 0.19], grain: 2.8, strata: 0.35, rough: 0.52, seed: 163 },
};

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

export function loadFallbackSwatch(sw, n) {
    const p = SWATCH_PROFILES[sw.id] || SWATCH_PROFILES.Ground054;
    const nn = n * n;
    const X = new Float32Array(4 * nn);
    const rgb = new Float32Array(3 * nn);
    for (let y = 0; y < n; y++) {
        const v = y / n;
        for (let x = 0; x < n; x++) {
            const u = x / n;
            const i = y * n + x;
            const nLo = fbm(u * 6 * p.grain, v * 6, 4, p.seed);
            const nHi = ridged(u * 14 * p.grain, v * 14, 3, p.seed + 19);
            const band = Math.sin((v * 18 + nLo * 2.4) * Math.PI) * 0.5 + 0.5;
            const h = Math.max(0.02, Math.min(0.98, 0.5 + 0.28 * nLo + 0.24 * p.rough * (nHi - 0.5) + p.strata * (band - 0.5) * 0.35));
            const tint = Math.max(0, Math.min(1, 0.5 + 0.55 * (h - 0.5) + 0.18 * fbm(u * 11, v * 11, 3, p.seed + 31)));
            const r = p.dark[0] + (p.rgb[0] - p.dark[0]) * tint;
            const g = p.dark[1] + (p.rgb[1] - p.dark[1]) * tint;
            const b = p.dark[2] + (p.rgb[2] - p.dark[2]) * tint;
            const [L, A, B] = oklab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
            X[i] = h;
            X[nn + i] = L;
            X[2 * nn + i] = A;
            X[3 * nn + i] = B;
            rgb[3 * i] = r; rgb[3 * i + 1] = g; rgb[3 * i + 2] = b;
        }
    }
    return { n, X, rgb };
}

export function fallbackClimate(lat = 36) {
    const absLat = Math.abs(lat);
    const baseSnow = Math.max(900, 4900 - absLat * 58);
    const snowline = new Array(365);
    for (let d = 0; d < 365; d++) {
        const season = Math.cos(((d - 200) / 365) * 2 * Math.PI) * (lat >= 0 ? 1 : -1);
        snowline[d] = Math.round(Math.max(400, baseSnow + 750 * season));
    }
    return {
        stations: 12,
        snowline,
        treeline: Math.round(Math.max(700, baseSnow - 950)),
        dryness: absLat < 38 ? 13.8 : 11.2,
    };
}
