// dem.js — the real bodies: global elevation grids from bro-data
// (equirectangular, float32 metres, row 0 at the north), box-averaged down to
// the fitting grid, in km, row 0 at the south as planet.bk lays its cells.
import { data } from "/lib/where.js";
const fs = require('fs');

export const BODIES = {
    earth: { label: 'Earth', file: 'etopo1_4096x2048.f32', w: 4096, h: 2048, radius: 6371.0,
             note: 'ETOPO1: land and sea floor, 1 arc-minute, here 4096 x 2048' },
    mars:  { label: 'Mars', file: 'mola_2880x1440.f32', w: 2880, h: 1440, radius: 3389.5,
             note: 'MGS MOLA, 2880 x 1440' },
    moon:  { label: 'Moon', file: 'ldem_2880x1440.f32', w: 2880, h: 1440, radius: 1737.4,
             note: 'LRO LOLA LDEM, 2880 x 1440' },
};

/** Where the global grids are: bro-data's planet-global (lib/where.js). */
export function dataDir() {
    return data('planet-global');
}

/** Whether bro-data's grids are there (bro-data is a separate checkout). */
export function hasData() {
    return Object.values(BODIES).every((b) => fs.existsSync(dataDir() + '/' + b.file));
}

/** The body's heights, km, nx by ny, row 0 at the south. */
export function loadBody(id, nx, ny) {
    const b = BODIES[id];
    const raw = fs.readFileSync(dataDir() + '/' + b.file);
    const src = ArrayBuffer.isView(raw) ? new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2) : new Float32Array(raw);
    const out = new Float32Array(nx * ny);
    const fx = b.w / nx, fy = b.h / ny;
    for (let y = 0; y < ny; y++) {
        const sy0 = Math.floor((ny - 1 - y) * fy), sy1 = Math.floor((ny - y) * fy);
        for (let x = 0; x < nx; x++) {
            const sx0 = Math.floor(x * fx), sx1 = Math.floor((x + 1) * fx);
            let s = 0, n = 0;
            for (let sy = sy0; sy < sy1; sy++) {
                const row = sy * b.w;
                for (let sx = sx0; sx < sx1; sx++) {
                    const v = src[row + sx];
                    if (Number.isFinite(v) && v > -20000 && v < 30000) { s += v; n++; }
                }
            }
            out[y * nx + x] = n ? s / n / 1000 : 0;
        }
    }
    return out;
}
