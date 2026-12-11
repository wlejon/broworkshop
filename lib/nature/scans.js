// scans.js — photoscanned matter (CC0, ambientCG): its colour and height in
// one RGBA map, its normal and roughness in another, and its height read
// on the CPU, for displacing geometry.

import { asset } from "/lib/where.js";

const MATS = asset('materials');
const PLANTS = asset('plants');

/** The scans there are: where each is, and how wide it is (m). */
export const SCANS = {
    gravel: { dir: MATS, id: 'Gravel022', size: 1.0 },
    litter: { dir: MATS, id: 'Ground068', size: 1.6 },
    earth: { dir: MATS, id: 'Ground054', size: 1.5 },
    grass: { dir: `${PLANTS}/grass`, id: 'Grass004', size: 1.3 },
    rock: { dir: MATS, id: 'Rock030', size: 1.0 },
    cliff: { dir: MATS, id: 'Rock051', size: 3.0 },
    moss: { dir: MATS, id: 'Moss002', size: 0.6 },
    soft: { dir: MATS, id: 'Ground093C', size: 2.0 },      // dry sand, pitted
    ripple: { dir: MATS, id: 'Ground055S', size: 2.5 },    // and rippled
    strata: { dir: MATS, id: 'Rock061', size: 4.0 },       // rock in beds
    tide: { dir: MATS, id: 'Rock050', size: 2.5 },
    bark: { dir: `${PLANTS}/bark`, id: 'Bark006', size: 1.07 },
};

function decode(sc, map) {
    const path = `${sc.dir}/${sc.id}/${sc.id}_1K-PNG_${map}.png`;
    const img = bro.image.decodeU16(path);
    if (!img) throw new Error(`cannot read ${path}`);
    return img;
}

const TEXTURE = { channels: 4, mipmap: true, repeat: true, format: 'unorm8' };

export function loadScan(name) {
    const sc = SCANS[name];
    const col = decode(sc, 'Color'), dis = decode(sc, 'Displacement');
    const nor = decode(sc, 'NormalGL'), rou = decode(sc, 'Roughness');
    const n = col.width, nn = n * n;
    const matter = new Uint8Array(nn * 4), relief = new Uint8Array(nn * 4), h = new Float32Array(nn);
    for (let i = 0; i < nn; i++) {
        const c = i * col.channels, b = i * nor.channels, d = dis.pixels[i * dis.channels];
        matter[4 * i] = col.pixels[c] >> 8;
        matter[4 * i + 1] = col.pixels[c + 1] >> 8;
        matter[4 * i + 2] = col.pixels[c + 2] >> 8;
        matter[4 * i + 3] = d >> 8;
        relief[4 * i] = nor.pixels[b] >> 8;
        relief[4 * i + 1] = nor.pixels[b + 1] >> 8;
        relief[4 * i + 2] = rou.pixels[i * rou.channels] >> 8;
        relief[4 * i + 3] = 255;
        h[i] = d / 65535 - 0.5;
    }
    const wrap = (k) => ((k % n) + n) % n;
    let coarse = null;
    return {
        size: sc.size,
        matter: { ...TEXTURE, width: n, height: n, data: matter },
        relief: { ...TEXTURE, width: n, height: n, data: relief },
        height: h,
        /** The scan's height, -0.5..0.5, at (u, v) in widths of it. */
        at(u, v) {
            const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
            const i0 = wrap(i), i1 = wrap(i + 1), j0 = wrap(j) * n, j1 = wrap(j + 1) * n;
            return (h[j0 + i0] * (1 - fx) + h[j0 + i1] * fx) * (1 - fy) + (h[j1 + i0] * (1 - fx) + h[j1 + i1] * fx) * fy;
        },
        /** The same smoothed over 1/64 of its width, as its fourth mip has it. */
        broad(u, v) {
            const m = 64, by = n / m;
            if (!coarse) {
                coarse = new Float32Array(m * m);
                for (let i = 0; i < nn; i++) coarse[Math.floor(Math.floor(i / n) / by) * m + Math.floor((i % n) / by)] += h[i] / (by * by);
            }
            const round = (k) => ((k % m) + m) % m, x = u * m - 0.5, y = v * m - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
            const a = coarse[round(j) * m + round(i)], b = coarse[round(j) * m + round(i + 1)], c = coarse[round(j + 1) * m + round(i)], d = coarse[round(j + 1) * m + round(i + 1)];
            return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
        },
    };
}

/** Several scans as one layered texture a map: { matter, relief }. */
export function layered(scans) {
    const pack = (map) => {
        const { width, height } = scans[0][map], part = width * height * 4;
        const data = new Uint8Array(part * scans.length);
        scans.forEach((s, i) => data.set(s[map].data, i * part));
        return { ...TEXTURE, width, height, layers: scans.length, data };
    };
    return { matter: pack('matter'), relief: pack('relief') };
}
