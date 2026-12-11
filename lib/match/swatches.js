// swatches.js — the real materials: photoscanned PBR sets (colour and
// displacement maps, CC0, ambientCG): the barks in assets/plants/bark, more in
// assets/materials. Read square, area-averaged to n by n, the colour into
// Oklab, the displacement 0..1.
import { asset } from "/lib/where.js";

const BARK = asset('plants/bark');
const MATS = asset('materials');
export const SWATCHES = [
    { id: 'Bark001', title: 'Oak bark', dir: BARK },
    { id: 'Bark012', title: 'Plated bark', dir: BARK },
    { id: 'Bark006', title: 'Lichen bark', dir: BARK },
    { id: 'Rock030', title: 'Slate', dir: MATS },
    { id: 'Rock035', title: 'Dark rock', dir: MATS },
    { id: 'Rock051', title: 'Bedded rock', dir: MATS },
    { id: 'Gravel022', title: 'Gravel', dir: MATS, zoom: 2.5 },
    { id: 'Ground037', title: 'Forest floor', dir: MATS },
    { id: 'Ground054', title: 'Packed earth', dir: MATS },
    { id: 'Ground068', title: 'Mossy ground', dir: MATS },
    { id: 'Moss002', title: 'Moss', dir: MATS },
    { id: 'Lava004', title: 'Lava', dir: MATS },
    { id: 'Snow006', title: 'Snow', dir: MATS },
];

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linearToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

/** Linear sRGB to Oklab. */
export function oklab(r, g, b) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Oklab to sRGB, 0..1, clamped. */
export function srgbOf(L, a, b) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    return [r, g, bb].map((v) => Math.min(1, Math.max(0, linearToSrgb(Math.max(0, v)))));
}

/** Area-average the top-left square (1/zoom of the side) of a w x h image, c channels of 16-bit samples, to n x n, 0..1. */
function squareOf(img, n, zoom = 1) {
    const { width: w, height: h, channels: c, pixels } = img;
    const side = Math.min(w, h) / zoom, f = side / n;
    const out = new Float32Array(n * n * c);
    for (let y = 0; y < n; y++) {
        const y0 = Math.floor(y * f), y1 = Math.floor((y + 1) * f);
        for (let x = 0; x < n; x++) {
            const x0 = Math.floor(x * f), x1 = Math.floor((x + 1) * f);
            for (let k = 0; k < c; k++) {
                let s = 0;
                for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) s += pixels[(sy * w + sx) * c + k];
                out[(y * n + x) * c + k] = s / ((y1 - y0) * (x1 - x0) * 65535);
            }
        }
    }
    return { c, data: out };
}

/**
 * A swatch at n by n: planes as material.bk's render writes them, height,
 * then L, a, b (Float32Array 4 n²); and its sRGB colour, for showing.
 */
export function loadSwatch(sw, n) {
    const base = `${sw.dir}/${sw.id}/${sw.id}_1K-PNG_`;
    const disp = squareOf(bro.image.decodeU16(base + 'Displacement.png'), n, sw.zoom);
    const col = squareOf(bro.image.decodeU16(base + 'Color.png'), n, sw.zoom);
    const nn = n * n, X = new Float32Array(4 * nn), rgb = new Float32Array(3 * nn);
    for (let i = 0; i < nn; i++) {
        X[i] = disp.data[i * disp.c];
        const r = col.data[i * col.c], g = col.data[i * col.c + 1], b = col.data[i * col.c + 2];
        const [L, A, B] = oklab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
        X[nn + i] = L;
        X[2 * nn + i] = A;
        X[3 * nn + i] = B;
        rgb.set([r, g, b], 3 * i);
    }
    return { n, X, rgb };
}
