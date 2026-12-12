// The night sky over a city: not the black of the country's, but the glow of
// the city's own light scattered back down by the air and the haze, warm and
// brightest along the horizon (the light of the streets beyond it, seen
// through the most air), dimming to a grey-blue overhead where a few of the
// brightest stars still show; under the horizon the lit city's own glow. Made
// once as an equirectangular HDR panorama in the app's cache
// (bro.app.cacheDir) and set as the scene's environment by night, so the sky
// seen and the light it gives the walls are the same.
//
//   const path = nightSkyPath();   // scene.setEnvironment({ hdr: path, intensity })

const fs = require('fs');

const W = 1024, H = 512;
/** Bumped when the sky's look changes, so a cached one is made again. */
const VERSION = 2;

// The glow's colour at the horizon and overhead (relative radiance, linear).
const HORIZON = [1.0, 0.56, 0.30];
const ZENITH = [0.085, 0.085, 0.12];
const BELOW = [0.30, 0.20, 0.13];

/** mulberry32: a seeded stream in [0, 1). */
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A float RGB as Radiance RGBE. */
function rgbe(r, g, b, out, o) {
    const m = Math.max(r, g, b);
    if (m < 1e-32) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; return; }
    const e = Math.ceil(Math.log2(m) + 1e-9);
    const s = 256 / Math.pow(2, e);
    out[o] = Math.min(255, Math.floor(r * s));
    out[o + 1] = Math.min(255, Math.floor(g * s));
    out[o + 2] = Math.min(255, Math.floor(b * s));
    out[o + 3] = e + 128;
}

function makeSky() {
    const img = new Float32Array(W * H * 3);
    const rand = rng(91731);
    // Low cloud and haze over the city, lit from under: a soft mottle on the
    // glow, stronger toward the horizon.
    const cells = 24, noise = new Float32Array((cells + 1) * (cells + 1));
    for (let i = 0; i < noise.length; i++) noise[i] = rand();
    const mottle = (u, v) => {
        const x = u * cells, y = v * cells, ix = Math.floor(x) % cells, iy = Math.min(cells - 1, Math.floor(y));
        const fx = x - Math.floor(x), fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        const n = (i, j) => noise[j * (cells + 1) + i];
        const a = n(ix, iy) + (n(ix + 1, iy) - n(ix, iy)) * sx, b = n(ix, iy + 1) + (n(ix + 1, iy + 1) - n(ix, iy + 1)) * sx;
        return a + (b - a) * sy;
    };
    for (let y = 0; y < H; y++) {
        const el = (0.5 - (y + 0.5) / H) * Math.PI;   // +pi/2 overhead .. -pi/2 under foot
        for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 3;
            let c;
            if (el >= 0) {
                const k = Math.exp(-el / 0.13), m = 0.75 + 0.5 * mottle(x / W, (0.5 - el / Math.PI));
                c = [0, 1, 2].map((i) => (ZENITH[i] + (HORIZON[i] - ZENITH[i]) * k) * (1 + (m - 1) * (0.4 + 0.6 * k)));
            } else {
                const k = Math.exp(el / 0.08);
                c = [0, 1, 2].map((i) => BELOW[i] + (HORIZON[i] - BELOW[i]) * k);
            }
            img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2];
        }
    }
    // The few stars the glow leaves: the brightest, high up.
    for (let s = 0; s < 260; s++) {
        const u = rand(), z = rand();
        const el = Math.asin(z);                       // uniform over the upper sphere
        if (el < 0.35) continue;
        const x = Math.floor(u * W), y = Math.floor((0.5 - el / Math.PI) * H);
        const b = 0.4 + 6 * Math.pow(rand(), 6), tint = rand();
        const o = (y * W + x) * 3;
        img[o] += b * (0.9 + 0.2 * tint); img[o + 1] += b * 0.95; img[o + 2] += b * (1.1 - 0.2 * tint);
    }
    const header = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`;
    const head = new TextEncoder().encode(header);
    const out = new Uint8Array(head.length + W * H * 4);
    out.set(head, 0);
    for (let i = 0; i < W * H; i++) rgbe(img[i * 3], img[i * 3 + 1], img[i * 3 + 2], out, head.length + i * 4);
    return out;
}

/** The night sky's panorama on disk (made the first time it is asked for). */
export function nightSkyPath() {
    const dir = bro.app.cacheDir;
    const path = `${dir}/metropolis_night_sky_v${VERSION}.hdr`;
    if (!fs.existsSync(path)) {
        fs.mkdirSync?.(dir, { recursive: true });
        fs.writeFileSync(path, makeSky());
    }
    return path;
}
