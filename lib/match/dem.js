// dem.js — the real landscapes: 1° tiles of Copernicus GLO-30 from
// bro-data/earth-dem, as a pyramid of float32 .npy grids (metres, row 0 at
// the north; level L at 2^L times the finest spacing), read in km.
const fs = require('fs');

export function dataDir() {
    return bro.appDir + '/../../../bro-data/earth-dem/pyramid_cache';
}

const title = (label) => label.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

// Other worlds: global 16-pixel-a-degree rasters in bro-data/planet-global,
// simple cylindrical, row 0 at 90° N, column 0 at 0° E. The Moon is LOLA's
// LDEM_16 (int16 little-endian, half metres), Mars MOLA's MEGDR (int16
// big-endian, metres). `cell` is a pixel's width at the equator, km.
const BODIES = {
    moon: { file: 'ldem_16.img', big: false, scale: 0.0005, cell: (2 * Math.PI * 1737.4) / 5760, sky: 'black', radius: 1737400 },
    mars: { file: 'megt90n000eb.img', big: true, scale: 0.001, cell: (2 * Math.PI * 3396.2) / 5760, sky: 'mars', radius: 3396200 },
};
const PLACES = [
    { label: 'moon_farside_highlands', body: 'moon', lat: 5, lon: 175, title: 'Moon: farside highlands' },
    { label: 'moon_copernicus', body: 'moon', lat: 10, lon: 340, title: 'Moon: Copernicus and the mare' },
    { label: 'moon_tycho', body: 'moon', lat: -40, lon: 349, title: 'Moon: Tycho' },
    { label: 'mars_valles_marineris', body: 'mars', lat: -8, lon: 288, title: 'Mars: Valles Marineris' },
    { label: 'mars_terra_sabaea', body: 'mars', lat: 5, lon: 40, title: 'Mars: Terra Sabaea' },
    { label: 'mars_olympus_mons', body: 'mars', lat: 18, lon: 226, title: 'Mars: Olympus Mons' },
];
const rasters = {};

function raster(body) {
    if (rasters[body]) return rasters[body];
    const b = BODIES[body];
    const raw = fs.readFileSync(bro.appDir + '/../../../bro-data/planet-global/' + b.file);
    const bytes = ArrayBuffer.isView(raw) ? raw : new Uint8Array(raw);
    const v = new Float32Array(5760 * 2880);
    for (let i = 0; i < v.length; i++) {
        const lo = bytes[2 * i + (b.big ? 1 : 0)], hi = bytes[2 * i + (b.big ? 0 : 1)];
        v[i] = ((hi << 24) >> 16 | lo) * b.scale;
    }
    return (rasters[body] = v);
}

/** The regions: [{name, label, title, split, scales_m, shapes}]; the other worlds' with {body, lat, lon}. */
export function regions() {
    const meta = JSON.parse(fs.readFileSync(dataDir() + '/meta.json', 'utf8'));
    const earth = meta.regions.map((r) => ({ ...r, title: title(r.label), body: 'earth' }));
    return earth.concat(PLACES.map((p) => ({ ...p, name: p.label, scales_m: [0, 1, 2, 3].map((l) => BODIES[p.body].cell * 1000 * 2 ** (l - 3)) })));
}

/** How a world looks: {name, sky: 'earth' | 'black' | 'mars', radius (m)}. */
export function bodyOf(region) {
    return { name: region.body || 'earth', sky: BODIES[region.body]?.sky || 'earth', radius: BODIES[region.body]?.radius || 6371000 };
}

// n by n square cells about (lat, lon), each 2^(level - 3) pixels wide at the
// equator (narrower in longitude by cos(lat), so square on the ground),
// bilinear; lifted so the lowest 1% stands at 0.2 km.
function loadPlace(region, level, n) {
    const v = raster(region.body);
    const px = 2 ** (level - 3);
    const kx = px / Math.cos((region.lat * Math.PI) / 180);
    const c0 = region.lon * 16 - 0.5, r0 = (90 - region.lat) * 16 - 0.5;
    const heights = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const fx = c0 + (x - n / 2 + 0.5) * kx, fy = Math.min(2878.999, Math.max(0, r0 + (y - n / 2 + 0.5) * px));
            const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
            const at = (cx, cy) => v[cy * 5760 + (((cx % 5760) + 5760) % 5760)];
            heights[y * n + x] = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
        }
    }
    const lowest = Float32Array.from(heights).sort()[Math.floor(n * n * 0.01)];
    for (let i = 0; i < heights.length; i++) heights[i] += 0.2 - lowest;
    return { n, cell: region.scales_m[level] / 1000, heights };
}

/**
 * A square of n by n cells from a region: {n, cell (km), heights (km, row 0
 * north)}. From `level` when it is n across; a tile far north is half as wide
 * as it is tall (its cells still square), so then from the next finer level,
 * the middle n by n of it.
 */
export function loadRegion(region, level, n) {
    if (region.body && region.body !== 'earth') return loadPlace(region, level, n);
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
