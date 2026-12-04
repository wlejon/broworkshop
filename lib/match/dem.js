// dem.js — the real landscapes: 1° tiles of Copernicus GLO-30 from
// bro-data/earth-dem, as a pyramid of float32 .npy grids (metres, row 0 at
// the north; level L at 2^L times the finest spacing), read in km.
const fs = require('fs');

export function dataDir() {
    return bro.appDir + '/../../../bro-data/earth-dem/pyramid_cache';
}

const title = (label) => label.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** The regions: [{name, label, title, split, scales_m, shapes}]. */
export function regions() {
    const meta = JSON.parse(fs.readFileSync(dataDir() + '/meta.json', 'utf8'));
    return meta.regions.map((r) => ({ ...r, title: title(r.label) }));
}

/**
 * A square of n by n cells from a region: {n, cell (km), heights (km, row 0
 * north)}. From `level` when it is n across; a tile far north is half as wide
 * as it is tall (its cells still square), so then from the next finer level,
 * the middle n by n of it.
 */
export function loadRegion(region, level, n) {
    let [rows, cols] = region.shapes[level];
    while (Math.min(rows, cols) < n && level > 0) [rows, cols] = region.shapes[--level];
    const raw = fs.readFileSync(`${dataDir()}/${region.name}_L${level}.npy`);
    const bytes = ArrayBuffer.isView(raw) ? raw : new Uint8Array(raw);
    // .npy v1: magic (6), version (2), header length (2, little-endian), header; C order.
    const hlen = bytes[8] | (bytes[9] << 8);
    const start = bytes.byteOffset + 10 + hlen;
    const src = new Float32Array(bytes.buffer.slice(start, start + rows * cols * 4));
    const y0 = (rows - n) >> 1, x0 = (cols - n) >> 1;
    const heights = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const v = src[(y0 + y) * cols + x0 + x];
            heights[y * n + x] = Number.isFinite(v) && v > -1000 && v < 9000 ? v / 1000 : 0;
        }
    }
    return { n, cell: region.scales_m[level] / 1000, heights };
}
