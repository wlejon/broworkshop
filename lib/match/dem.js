// dem.js — the real landscapes: 1° tiles of Copernicus GLO-30 from
// bro-data/earth-dem, as a pyramid of float32 .npy grids (metres, row 0 at
// the north; level L at 2^L times the finest spacing), read in km.
const fs = require('fs');

export function dataDir() {
    return bro.appDir + '/../../../bro-data/earth-dem/pyramid_cache';
}

const title = (label) => label.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

// The worlds whole: global simple-cylindrical int16 rasters in
// bro-data/planet-global, row 0 the northernmost. The Moon is LOLA's LDEM_16
// (little-endian, half metres), Mars MOLA's MEGDR (big-endian, metres), both
// 16 pixels a degree from 0° E; the Earth ETOPO1's ice surface (little-endian,
// metres, the sea floor below 0), 60 a degree from 180° W, its pixels centred
// on the grid lines. (lon0, lat0) is pixel (0, 0)'s centre; `cell` a pixel's
// width at the equator, km. Read a window of rows at a time: the Earth's is
// 450 MB.
export const BODIES = {
    earth: { file: 'etopo1_ice_g_i2.bin', w: 21601, h: 10801, ppd: 60, lon0: -180, lat0: 90, big: false, scale: 0.001, sky: 'earth', radius: 6371000 },
    moon: { file: 'ldem_16.img', w: 5760, h: 2880, ppd: 16, lon0: 1 / 32, lat0: 90 - 1 / 32, big: false, scale: 0.0005, sky: 'black', radius: 1737400 },
    mars: { file: 'megt90n000eb.img', w: 5760, h: 2880, ppd: 16, lon0: 1 / 32, lat0: 90 - 1 / 32, big: true, scale: 0.001, sky: 'mars', radius: 3396200 },
};
for (const b of Object.values(BODIES)) b.cell = (2 * Math.PI * b.radius / 1000) / (360 * b.ppd);
const PLACES = [
    { label: 'moon_farside_highlands', body: 'moon', lat: 5, lon: 175, title: 'Moon: farside highlands' },
    { label: 'moon_copernicus', body: 'moon', lat: 10, lon: 340, title: 'Moon: Copernicus and the mare' },
    { label: 'moon_tycho', body: 'moon', lat: -40, lon: 349, title: 'Moon: Tycho' },
    { label: 'mars_valles_marineris', body: 'mars', lat: -8, lon: 288, title: 'Mars: Valles Marineris' },
    { label: 'mars_terra_sabaea', body: 'mars', lat: 5, lon: 40, title: 'Mars: Terra Sabaea' },
    { label: 'mars_olympus_mons', body: 'mars', lat: 18, lon: 226, title: 'Mars: Olympus Mons' },
];

/** Rows r0..r1 of a body's raster, km: {r0, rows, at(col, row)} (columns wrap round the world, rows clamp). */
function rows(body, r0, r1) {
    const b = BODIES[body];
    r0 = Math.max(0, r0); r1 = Math.min(b.h - 1, r1);
    const fd = fs.openSync(bro.appDir + '/../../../bro-data/planet-global/' + b.file);
    const bytes = new Uint8Array((r1 - r0 + 1) * b.w * 2);
    fs.readSync(fd, bytes, 0, bytes.length, r0 * b.w * 2);
    fs.closeSync(fd);
    const v = new Float32Array(bytes.length >> 1);
    for (let i = 0; i < v.length; i++) {
        const lo = bytes[2 * i + (b.big ? 1 : 0)], hi = bytes[2 * i + (b.big ? 0 : 1)];
        v[i] = ((hi << 24) >> 16 | lo) * b.scale;
    }
    const round = 360 * b.ppd;
    return { r0, at: (c, r) => v[(Math.min(r1, Math.max(r0, r)) - r0) * b.w + (((c % round) + round) % round)] };
}

/** A body's height at (lat, lon), km: the raster's nearest pixel (the Earth's sea floor below 0). */
export function heightAt(body, lat, lon) {
    const b = BODIES[body];
    const r = Math.round((b.lat0 - lat) * b.ppd);
    return rows(body, r, r).at(Math.round((lon - b.lon0) * b.ppd), r);
}

/**
 * The body's real heights laid on a flat world about (lat, lon): n by n
 * texels `metres` apart, texel (i, j) at x = (i + 0.5 - n/2) metres east and
 * z = (j + 0.5 - n/2) south (each degree of longitude cos(lat) as long as
 * one of latitude, as at the place), bilinear from the raster. Km, row-major,
 * row 0 the northernmost.
 */
export function mapAround(body, lat, lon, n, metres) {
    const b = BODIES[body];
    const perDeg = (b.radius * Math.PI) / 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const half = (n / 2) * metres / perDeg;
    const top = Math.floor((b.lat0 - (lat + half)) * b.ppd) - 1;
    const R = rows(body, top, Math.ceil((b.lat0 - (lat - half)) * b.ppd) + 2);
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
        const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
        const fy = (b.lat0 - la) * b.ppd, iy = Math.floor(fy), ty = fy - iy;
        for (let i = 0; i < n; i++) {
            const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
            const fx = (lo - b.lon0) * b.ppd, ix = Math.floor(fx), tx = fx - ix;
            out[j * n + i] = (R.at(ix, iy) * (1 - tx) + R.at(ix + 1, iy) * tx) * (1 - ty) + (R.at(ix, iy + 1) * (1 - tx) + R.at(ix + 1, iy + 1) * tx) * ty;
        }
    }
    return out;
}

/**
 * The GLO-30 tile under (lat, lon) on the Earth, if bro-data has it: its
 * finest level, the 1° tile resampled onto `n` by `n` (row 0 its north edge,
 * column 0 its west), km: {name, lat0, lon0 (its south-west corner), n,
 * heights}. Else null.
 */
export function fineTile(lat, lon) {
    const want = (v, p, q) => `${v >= 0 ? p : q}${String(Math.abs(v)).padStart(q === 'W' ? 3 : 2, '0')}`;
    const lat0 = Math.floor(lat), lon0 = Math.floor(lon);
    const key = want(lat0, 'N', 'S') + want(lon0, 'E', 'W');
    const meta = JSON.parse(fs.readFileSync(dataDir() + '/meta.json', 'utf8'));
    const region = meta.regions.find((r) => r.name.endsWith('_' + key));
    if (!region) return null;
    const [n] = region.shapes[0];
    const raw = fs.readFileSync(`${dataDir()}/${region.name}_L0.npy`);
    const bytes = ArrayBuffer.isView(raw) ? raw : new Uint8Array(raw);
    const hlen = bytes[8] | (bytes[9] << 8);
    const start = bytes.byteOffset + 10 + hlen;
    const heights = new Float32Array(bytes.buffer.slice(start, start + n * n * 4));
    for (let i = 0; i < heights.length; i++) {
        const v = heights[i];
        heights[i] = Number.isFinite(v) && v > -1000 && v < 9000 ? v / 1000 : 0;
    }
    return { name: region.name, title: title(region.label), lat0, lon0, n, heights };
}

const deg = (v, pos, neg) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? pos : neg}`;

/** Any place on a body: the region about (lat, lon), its tile 448 of the raster's pixels across. */
export function placeAt(body, lat, lon) {
    lon = ((lon + 540) % 360) - 180;
    const name = body[0].toUpperCase() + body.slice(1);
    return {
        label: `${body}_${lat.toFixed(2)}_${lon.toFixed(2)}`, name: `${body}_${lat.toFixed(2)}_${lon.toFixed(2)}`, body, lat, lon,
        title: `${name}: ${deg(lat, 'N', 'S')}, ${deg(lon, 'E', 'W')}`,
        scales_m: [0, 1, 2, 3].map((l) => BODIES[body].cell * 1000 * 2 ** (l - 3)),
    };
}

/**
 * A body's whole map, w by h (w = 2h), km, row 0 at the north, column 0 at
 * 180° W: each pixel the raster's at its centre. For a picker.
 */
export function bodyMap(body, w, h) {
    const b = BODIES[body];
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
        const lat = 90 - (y + 0.5) * 180 / h;
        const r = Math.round((b.lat0 - lat) * b.ppd);
        const R = rows(body, r, r);
        for (let x = 0; x < w; x++) out[y * w + x] = R.at(Math.round((-180 + (x + 0.5) * 360 / w - b.lon0) * b.ppd), r);
    }
    return out;
}

/** The regions: [{name, label, title, split, scales_m, shapes}]; the other worlds' with {body, lat, lon}. */
export function regions() {
    const meta = JSON.parse(fs.readFileSync(dataDir() + '/meta.json', 'utf8'));
    const earth = meta.regions.map((r) => ({ ...r, title: title(r.label), body: 'earth' }));
    return earth.concat(PLACES.map((p) => ({ ...placeAt(p.body, p.lat, p.lon), label: p.label, name: p.label, title: p.title })));
}

/** How a world looks: {name, sky: 'earth' | 'black' | 'mars', radius (m)}. */
export function bodyOf(region) {
    return { name: region.body || 'earth', sky: BODIES[region.body]?.sky || 'earth', radius: BODIES[region.body]?.radius || 6371000 };
}

// n by n square cells about (lat, lon), each 2^(level - 3) pixels wide at the
// equator (narrower in longitude by cos(lat), so square on the ground),
// bilinear. The Moon's and Mars's lifted so the lowest 1% stands at 0.2 km;
// the Earth's sea floor read as the sea, at 0.
function loadPlace(region, level, n) {
    const b = BODIES[region.body];
    const px = 2 ** (level - 3);
    const kx = px / Math.cos((region.lat * Math.PI) / 180);
    const c0 = (region.lon - b.lon0) * b.ppd, r0 = (b.lat0 - region.lat) * b.ppd;
    const top = Math.floor(r0 - (n / 2) * px) - 1;
    const R = rows(region.body, top, top + Math.ceil(n * px) + 3);
    const heights = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const fx = c0 + (x - n / 2 + 0.5) * kx, fy = r0 + (y - n / 2 + 0.5) * px;
            const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
            heights[y * n + x] = (R.at(ix, iy) * (1 - tx) + R.at(ix + 1, iy) * tx) * (1 - ty) + (R.at(ix, iy + 1) * (1 - tx) + R.at(ix + 1, iy + 1) * tx) * ty;
        }
    }
    if (region.body === 'earth') {
        for (let i = 0; i < heights.length; i++) heights[i] = Math.max(0, heights[i]);
    } else {
        const lowest = Float32Array.from(heights).sort()[Math.floor(n * n * 0.01)];
        for (let i = 0; i < heights.length; i++) heights[i] += 0.2 - lowest;
    }
    return { n, cell: region.scales_m[level] / 1000, heights };
}

/**
 * A square of n by n cells from a region: {n, cell (km), heights (km, row 0
 * north)}. From `level` when it is n across; a tile far north is half as wide
 * as it is tall (its cells still square), so then from the next finer level,
 * the middle n by n of it.
 */
export function loadRegion(region, level, n) {
    if (region.lat !== undefined) return loadPlace(region, level, n);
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
