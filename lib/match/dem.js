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

// The Earth's colour: NASA's Blue Marble Next Generation (2004, a month's
// cloud-free surface), 21600 x 10800 pixels of 8-bit sRGB, 60 a degree from
// 180° W and 90° N, their centres half a pixel in; bluemarble/bm_<MM>.rgb, the
// JPEG decoded to raw rgb24 so a window of rows can be read.
const BM = { w: 21600, h: 10800, ppd: 60 };

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function oklab(r, g, b) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Whether bro-data has the Earth's colour for `month` (1 to 12). */
export function hasColour(month) {
    return fs.existsSync(`${bro.appDir}/../../../bro-data/planet-global/bluemarble/bm_${String(month).padStart(2, '0')}.rgb`);
}

/**
 * The Earth's colour about (lat, lon) in `month`, laid as mapAround lays the
 * heights (n by n texels `metres` apart, row 0 the northernmost), bilinear,
 * Oklab: n * n * 4 floats (L, a, b, 1). Its snow and water filled from the
 * land about them, or (a winter's snow covering whole ranges) taken from
 * `fallback`, another month's colour over the same grid.
 */
// Blue Marble at an eighth of its pixels a side (2700 x 1350, a pixel's 8 x 8
// mean), for maps whose texels are kilometres: bluemarble/bm_<MM>_8.rgb,
// made from the full month once (a band of rows at a time).
function smallBM(month) {
    const dir = `${bro.appDir}/../../../bro-data/planet-global/bluemarble`;
    const mm = String(month).padStart(2, '0');
    const path = `${dir}/bm_${mm}_8.rgb`;
    if (fs.existsSync(path)) return path;
    const w = BM.w / 8, h = BM.h / 8;
    const out = new Uint8Array(w * h * 3);
    const fd = fs.openSync(`${dir}/bm_${mm}.rgb`);
    const band = new Uint8Array(BM.w * 3 * 8);
    for (let r = 0; r < h; r++) {
        fs.readSync(fd, band, 0, band.length, r * band.length);
        for (let c = 0; c < w; c++) {
            for (let k = 0; k < 3; k++) {
                let s = 0;
                for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) s += band[(y * BM.w + c * 8 + x) * 3 + k];
                out[(r * w + c) * 3 + k] = Math.round(s / 64);
            }
        }
    }
    fs.closeSync(fd);
    fs.writeFileSync(path + '.part', out);
    fs.renameSync(path + '.part', path);
    return path;
}

export function colourAround(lat, lon, n, metres, month = 7, fallback = null, raw = false) {
    const perDeg = (6371000 * Math.PI) / 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const half = (n / 2) * metres / perDeg;
    // Texels of kilometres read the eighth-size month (BM.ppd a fine pixel's).
    const small = metres >= 4000;
    const BM_ = small ? { w: BM.w / 8, h: BM.h / 8, ppd: BM.ppd / 8 } : BM;
    const r0 = Math.max(0, Math.floor((90 - (lat + half)) * BM_.ppd - 0.5) - 1);
    const r1 = Math.min(BM_.h - 1, Math.ceil((90 - (lat - half)) * BM_.ppd - 0.5) + 2);
    const fd = fs.openSync(small ? smallBM(month) : `${bro.appDir}/../../../bro-data/planet-global/bluemarble/bm_${String(month).padStart(2, '0')}.rgb`);
    const bytes = new Uint8Array((r1 - r0 + 1) * BM_.w * 3);
    fs.readSync(fd, bytes, 0, bytes.length, r0 * BM_.w * 3);
    fs.closeSync(fd);
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) lin[i] = srgbToLinear(i / 255);
    const px = (c, r, k) => lin[bytes[((Math.min(r1, Math.max(r0, r)) - r0) * BM_.w + (((c % BM_.w) + BM_.w) % BM_.w)) * 3 + k]];
    const out = new Float32Array(n * n * 4);
    for (let j = 0; j < n; j++) {
        const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
        const fy = (90 - la) * BM_.ppd - 0.5, iy = Math.floor(fy), ty = fy - iy;
        for (let i = 0; i < n; i++) {
            const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
            const fx = (lo + 180) * BM_.ppd - 0.5, ix = Math.floor(fx), tx = fx - ix;
            const rgb = [0, 1, 2].map((k) => (px(ix, iy, k) * (1 - tx) + px(ix + 1, iy, k) * tx) * (1 - ty) + (px(ix, iy + 1, k) * (1 - tx) + px(ix + 1, iy + 1, k) * tx) * ty);
            out.set([...oklab(...rgb), 1], (j * n + i) * 4);
        }
    }
    // (raw: as the satellite saw it, its snow and water kept.)
    if (!raw) fillSnowAndWater(out, n, fallback);
    return out;
}

// The Earth at night: NASA's Black Marble 2016 (VIIRS's day/night band,
// composited cloud-free and moonless), grayscale, 13500 x 6750 pixels, 37.5 a
// degree from 180° W and 90° N, their centres half a pixel in. The GeoTIFF
// (blackmarble/BlackMarble_2016_3km_gray_geo.tif, from NASA Earth
// Observatory's image record 144897) is decoded once to blackmarble/lights.u8,
// a byte a pixel, so a window of rows can be read.
const NM = { w: 13500, h: 6750, ppd: 37.5 };
const NIGHT_DIR = () => `${bro.appDir}/../../../bro-data/planet-global/blackmarble`;

/** Whether bro-data has the Earth at night. */
export function hasNight() {
    return fs.existsSync(`${NIGHT_DIR()}/lights.u8`) || fs.existsSync(`${NIGHT_DIR()}/BlackMarble_2016_3km_gray_geo.tif`);
}

/**
 * The Earth's lights at night about (lat, lon), laid as mapAround lays the
 * heights (n by n texels `metres` apart, row 0 the northernmost), bilinear:
 * n * n floats, the light's linear radiance from 0 (none) to 1 (a city's
 * brightest), or null when bro-data has none.
 */
export function nightAround(lat, lon, n, metres) {
    const raw = `${NIGHT_DIR()}/lights.u8`;
    if (!fs.existsSync(raw)) {
        const tif = `${NIGHT_DIR()}/BlackMarble_2016_3km_gray_geo.tif`;
        if (!fs.existsSync(tif)) return null;
        const img = bro.image.decodeGeoTiff(tif);
        const bytes = new Uint8Array(img.width * img.height);
        for (let k = 0; k < bytes.length; k++) bytes[k] = img.pixels[k * img.channels];
        fs.writeFileSync(`${raw}.part`, bytes);
        fs.renameSync(`${raw}.part`, raw);
    }
    const perDeg = (6371000 * Math.PI) / 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const half = (n / 2) * metres / perDeg;
    const r0 = Math.max(0, Math.floor((90 - (lat + half)) * NM.ppd - 0.5) - 1);
    const r1 = Math.min(NM.h - 1, Math.ceil((90 - (lat - half)) * NM.ppd - 0.5) + 2);
    const fd = fs.openSync(raw);
    const bytes = new Uint8Array((r1 - r0 + 1) * NM.w);
    fs.readSync(fd, bytes, 0, bytes.length, r0 * NM.w);
    fs.closeSync(fd);
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) lin[i] = srgbToLinear(i / 255);
    const px = (c, r) => lin[bytes[(Math.min(r1, Math.max(r0, r)) - r0) * NM.w + (((c % NM.w) + NM.w) % NM.w)]];
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
        const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
        const fy = (90 - la) * NM.ppd - 0.5, iy = Math.floor(fy), ty = fy - iy;
        for (let i = 0; i < n; i++) {
            const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
            const fx = (lo + 180) * NM.ppd - 0.5, ix = Math.floor(fx), tx = fx - ix;
            out[j * n + i] = (px(ix, iy) * (1 - tx) + px(ix + 1, iy) * tx) * (1 - ty) + (px(ix, iy + 1) * (1 - tx) + px(ix + 1, iy + 1) * tx) * ty;
        }
    }
    return out;
}

// The clouds of a day: MODIS Terra's true colour of that day (NASA GIBS, its
// WMS: the day's swaths, gaps black) over the box about (lat, lon), cached in
// bro-data/planet-global/clouds/<date>_<lat>_<lon>_<span>deg_<px>.jpg. A texel's cover is
// how far it is whiter than Blue Marble's cloud-free month there (as the
// satellite saw it, its snow kept), toward white: snow and salt flats white
// in both are no cloud, the dark sea under a cloud is all of one.
const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';
const CLOUD_DIR = () => `${bro.appDir}/../../../bro-data/planet-global/clouds`;

/** The day's cover (0 to 1 a texel) on the same grid as nightAround's, or null when GIBS has none. */
export async function cloudsAround(lat, lon, n, metres, day, year = 2025) {
    const date = new Date(Date.UTC(year, 0, 1 + day)).toISOString().slice(0, 10);
    const month = Math.min(12, Math.max(1, new Date(Date.UTC(year, 0, 1 + day)).getUTCMonth() + 1));
    const bmLab = hasColour(month) ? colourAround(lat, lon, n, metres, month, null, true) : null;
    const perDeg = (6371000 * Math.PI) / 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const half = ((n / 2) * metres) / perDeg;
    const box = [lat - half, lon - half / cosLat, lat + half, lon + half / cosLat];
    const S = 1024;
    const path = `${CLOUD_DIR()}/${date}_${lat.toFixed(2)}_${lon.toFixed(2)}_${(2 * half).toFixed(2)}deg_${S}.jpg`;
    // Terra's swaths, and Aqua's (some three hours on, its gaps elsewhere)
    // for where Terra's are.
    const fetchDay = async (file, layer) => {
        if (fs.existsSync(file)) return true;
        fs.mkdirSync(CLOUD_DIR(), { recursive: true });
        const url = `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${layer}&STYLES=&CRS=EPSG:4326` +
            `&BBOX=${box.map((v) => v.toFixed(5)).join(',')}&WIDTH=${S}&HEIGHT=${S}&FORMAT=image/jpeg&TIME=${date}`;
        const res = await fetch(url);
        if (!res.ok || !(res.headers.get('content-type') || '').includes('jpeg')) return false;
        fs.writeFileSync(file + '.part', new Uint8Array(await res.arrayBuffer()));
        fs.renameSync(file + '.part', file);
        return true;
    };
    if (!(await fetchDay(path, 'MODIS_Terra_CorrectedReflectance_TrueColor'))) return null;
    const aquaPath = path.replace('.jpg', '_aqua.jpg');
    const img = bro.image.decodeOriented(path);
    const aqua = (await fetchDay(aquaPath, 'MODIS_Aqua_CorrectedReflectance_TrueColor')) ? bro.image.decodeOriented(aquaPath) : null;
    const ch = img.channels, px = img.pixels;
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) lin[i] = srgbToLinear(i / 255);
    // Oklab lightness of the image's pixel (c, r): Aqua's in Terra's gaps (black).
    const L = (c, r) => {
        const at = Math.min(S - 1, Math.max(0, r)) * S + Math.min(S - 1, Math.max(0, c));
        let p = px, q = ch, k = at * ch;
        if (aqua && px[k] + px[k + 1] + px[k + 2] < 12) { p = aqua.pixels; q = aqua.channels; k = at * q; }
        return oklab(lin[p[k]], lin[p[k + 1]], lin[p[k + 2]])[0];
    };
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
        const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
        const r = Math.round(((box[2] - la) / (box[2] - box[0])) * S - 0.5);
        for (let i = 0; i < n; i++) {
            const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
            const c = Math.round(((lo - box[1]) / (box[3] - box[1])) * S - 0.5);
            const today = L(c, r), clear = bmLab ? bmLab[4 * (j * n + i)] : 0.4;
            const w = (today - clear) / Math.max(0.97 - clear, 0.05);
            out[j * n + i] = Math.min(1, Math.max(0, (w - 0.15) / 0.7));
        }
    }
    return out;
}

// The weather every 10 minutes from the geostationary GOES satellites (East
// over the Atlantic and the eastern Americas, West over the Pacific), as
// GIBS keeps it (the last 90 days or so): ABI band 13, the clean infrared
// window, day and night alike, its brightness temperature (°C) by its colour
// map. A cloud is colder than the ground or sea about it, its top the colder
// the higher (6.5 K a km).
const GOES_MAP = 'https://gibs.earthdata.nasa.gov/colormaps/v1.3/Clean_Longwave_Infrared_Window_Band.xml';

async function irColours() {
    const path = `${CLOUD_DIR()}/clean_ir_window.xml`;
    if (!fs.existsSync(path)) {
        fs.mkdirSync(CLOUD_DIR(), { recursive: true });
        const res = await fetch(GOES_MAP);
        if (!res.ok) return null;
        fs.writeFileSync(path, await res.text());
    }
    // Greys are two ramps: -80 to -70 °C (230 down to 5) and the warm one
    // from -2 °C up (153 down to 1), the same grey in both. The table holds
    // the warm; goesAround takes the cold (GREY_COLD) where the cold is about.
    const byRgb = new Map(), entries = [];
    const re = /<ColorMapEntry rgb="(\d+),(\d+),(\d+)" transparent="false" sourceValue="\(([-\d.]+),([-+\w.]+)\]?\)?"/g;
    for (const m of fs.readFileSync(path, 'utf8').matchAll(re)) {
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]), lo = Number(m[4]);
        const v = m[5] === '+INF' ? lo + 0.5 : (lo + Number(m[5])) / 2;
        if (r === g && g === b && v < -60) continue;
        const key = (r << 16) | (g << 8) | b;
        if (!byRgb.has(key)) { byRgb.set(key, v); entries.push([r, g, b, v]); }
    }
    // Every colour's value in a table indexed by the colour (NaN until
    // wanted): a colour not in the map (GIBS's resampling blends
    // neighbours') the nearest entry's, found once.
    const lut = new Float32Array(1 << 24).fill(NaN);
    for (const [key, v] of byRgb) lut[key] = v;
    return {
        get(key) {
            let v = lut[key];
            if (v === v) return v;
            const r = key >> 16, g = (key >> 8) & 255, b = key & 255;
            let best = Infinity;
            for (const e of entries) {
                const d = (e[0] - r) ** 2 + (e[1] - g) ** 2 + (e[2] - b) ** 2;
                if (d < best) { best = d; v = e[3]; }
            }
            lut[key] = v;
            return v;
        },
    };
}
let irColoursCache = null;
// A grey's value on the cold ramp (-70.6 °C at 5, -79.6 at 230).
const GREY_COLD = (g) => -70.6 - (Math.min(230, Math.max(5, g)) - 5) * (9 / 225);

/** The GOES satellite over a longitude: West's past 105° W. */
export const goesFor = (lon) => (lon < -105 ? 'West' : 'East');

/**
 * The cloud cover (0 to 1) and tops (m, 0 with none) at a moment `iso`
 * (UTC, on a 10-minute mark, e.g. '2026-11-20T20:00:00Z') on the same grid
 * as cloudsAround's, from GOES's infrared: {cover, tops, lit}, or null when
 * GIBS has no frame then; by day (lit) the cover is the visible band's. The warm reference a texel is measured against is the
 * 90th percentile of its 32 x 32 block (bilinear between blocks): the clear
 * ground or sea there.
 */
export async function goesAround(lat, lon, n, metres, iso) {
    const perDeg = (6371000 * Math.PI) / 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const half = ((n / 2) * metres) / perDeg;
    const box = [lat - half, lon - half / cosLat, lat + half, lon + half / cosLat];
    const S = 1024, sat = goesFor(lon);
    const stamp = iso.replace(/[-:]/g, '').slice(0, 13);
    const path = `${CLOUD_DIR()}/goes/${sat}_${stamp}_${lat.toFixed(2)}_${lon.toFixed(2)}_${(2 * half).toFixed(2)}deg_${S}.png`;
    // What was made of the frame before, kept beside it: n * n covers, n * n
    // tops and whether it was lit (float32s), for this grid; none, empty.
    const made = path.replace('.png', `_${n}_${Math.round(metres)}.f32`);
    if (fs.existsSync(made)) {
        const all = new Float32Array(new Uint8Array(fs.readFileSync(made)).buffer);
        if (all.length === 0) return null;
        if (all.length === 2 * n * n + 1) return { cover: all.slice(0, n * n), tops: all.slice(n * n, 2 * n * n), lit: all[2 * n * n] > 0.5 };
    }
    if (!irColoursCache) irColoursCache = irColours();
    const colours = await irColoursCache;
    if (!colours) return null;
    const result = await goesFrom(path, lat, lon, n, metres, iso, box, sat, stamp, half, perDeg, cosLat, S, colours);
    // (A frame with nothing in it, the satellite's disk past the box, kept as an empty file.)
    if (fs.existsSync(path)) {
        const all = new Float32Array(result ? 2 * n * n + 1 : 0);
        if (result) {
            all.set(result.cover, 0);
            all.set(result.tops, n * n);
            all[2 * n * n] = result.lit ? 1 : 0;
        }
        fs.writeFileSync(made + '.part', new Uint8Array(all.buffer));
        fs.renameSync(made + '.part', made);
    }
    return result;
}

async function goesFrom(path, lat, lon, n, metres, iso, box, sat, stamp, half, perDeg, cosLat, S, colours) {
    if (!fs.existsSync(path)) {
        fs.mkdirSync(`${CLOUD_DIR()}/goes`, { recursive: true });
        const url = `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=GOES-${sat}_ABI_Band13_Clean_Infrared&STYLES=&CRS=EPSG:4326` +
            `&BBOX=${box.map((v) => v.toFixed(5)).join(',')}&WIDTH=${S}&HEIGHT=${S}&FORMAT=image/png&TIME=${iso}`;
        const res = await fetch(url);
        if (!res.ok || !(res.headers.get('content-type') || '').includes('png')) return null;
        fs.writeFileSync(path + '.part', new Uint8Array(await res.arrayBuffer()));
        fs.renameSync(path + '.part', path);
    }
    const img = bro.image.decodeOriented(path);
    const ch = img.channels, px = img.pixels;
    const T = new Float32Array(n * n).fill(NaN);
    // Greys of either ramp (the warm's 153 and darker): which, by the cold about them, below.
    const grey = new Uint8Array(n * n);
    let seen = 0;
    for (let j = 0; j < n; j++) {
        const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
        const r = Math.min(S - 1, Math.max(0, Math.round(((box[2] - la) / (box[2] - box[0])) * S - 0.5)));
        for (let i = 0; i < n; i++) {
            const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
            const c = Math.min(S - 1, Math.max(0, Math.round(((lo - box[1]) / (box[3] - box[1])) * S - 0.5)));
            const k = (r * S + c) * ch;
            if (ch === 4 && px[k + 3] < 128) continue;
            const v = colours.get((px[k] << 16) | (px[k + 1] << 8) | px[k + 2]);
            if (v === v) { T[j * n + i] = v; seen++; }
            if (Math.abs(px[k] - px[k + 1]) < 3 && Math.abs(px[k + 1] - px[k + 2]) < 3 && px[k + 1] <= 155) grey[j * n + i] = px[k + 1];
        }
    }
    if (seen < n * n * 0.05) return null;
    // A grey is the cold ramp's where it touches cold cloud (the cold greys
    // lie between the pinks under -80 °C and the reds over -70; warm greys
    // meet cloud through its blues and greens): flooded from every texel
    // under -55 °C through the greys touching it. Which ramp a run of grey
    // is on, by what is about it: each run (its greys joined where the grey
    // runs on smoothly) is the cold ramp's when more of its edge is cold
    // colour (under -62 °C) than warmer colour, else the warm's. (A coarse
    // frame loses the colours between a cold core and the warm sea about
    // it here and there; a flood from every cold texel would pour through
    // such a gap over the whole sea.)
    {
        const label = new Int32Array(n * n).fill(-1), queue = new Int32Array(n * n);
        const coldEdge = [], warmEdge = [];
        for (let s = 0; s < n * n; s++) {
            if (!grey[s] || label[s] >= 0) continue;
            const id = coldEdge.length;
            let c = 0, w = 0, head = 0, tail = 0;
            label[s] = id;
            queue[tail++] = s;
            while (head < tail) {
                const k = queue[head++], j = (k / n) | 0, i = k - j * n;
                for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) {
                    for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) {
                        const q = b * n + a;
                        if (grey[q]) {
                            if (label[q] < 0 && Math.abs(grey[q] - grey[k]) <= 24) { label[q] = id; queue[tail++] = q; }
                        } else if (T[q] < -62) c++;
                        else if (T[q] === T[q]) w++;
                    }
                }
            }
            coldEdge.push(c);
            warmEdge.push(w);
        }
        for (let k = 0; k < n * n; k++) {
            const id = label[k];
            if (id >= 0 && coldEdge[id] > warmEdge[id]) {
                T[k] = GREY_COLD(grey[k]);
            }
        }
    }
    // A texel's the median of its 3 x 3 (a blended colour's one-texel lines
    // through a storm's cold core taken out): of the seen, by a sorting
    // network's worth of compares on at most nine.
    {
        const src = T.slice(), w = new Float32Array(9);
        for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
            let m = 0;
            for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
                const v = src[(j + b) * n + i + a];
                if (v === v) w[m++] = v;
            }
            if (m < 5) continue;
            for (let x = 1; x < m; x++) {
                const v = w[x];
                let y = x - 1;
                while (y >= 0 && w[y] > v) { w[y + 1] = w[y]; y--; }
                w[y + 1] = v;
            }
            T[j * n + i] = w[m >> 1];
        }
    }
    // The warm reference: each block's 90th percentile (its seen texels'),
    // by a histogram of half degrees from -100 °C.
    const B = 32, nb = Math.ceil(n / B), ref = new Float32Array(nb * nb).fill(NaN);
    const hist = new Int32Array(400);
    for (let bj = 0; bj < nb; bj++) for (let bi = 0; bi < nb; bi++) {
        hist.fill(0);
        let count = 0;
        for (let j = bj * B; j < Math.min(n, bj * B + B); j++) for (let i = bi * B; i < Math.min(n, bi * B + B); i++) {
            const v = T[j * n + i];
            if (v === v) { hist[Math.min(399, Math.max(0, Math.round((v + 100) * 2)))]++; count++; }
        }
        if (count <= 16) continue;
        let want = Math.floor(count * 0.9), q = 0;
        while (q < 399 && want >= hist[q]) { want -= hist[q]; q++; }
        ref[bj * nb + bi] = q / 2 - 100;
    }
    // A block with none (all cloud is not none: its 90th is a cloud's) from its neighbours'.
    let all = 0, m = 0;
    for (const v of ref) if (v === v) { all += v; m++; }
    for (let k = 0; k < ref.length; k++) if (ref[k] !== ref[k]) ref[k] = m ? all / m : 15;
    // A block all cloud has a cloud's 90th: none is taken as more than 8 °C
    // under the map's typical block (its blocks' 75th percentile).
    const typical = [...ref].sort((a, b) => a - b)[Math.floor(ref.length * 0.75)];
    for (let k = 0; k < ref.length; k++) ref[k] = Math.max(ref[k], typical - 8);
    const refAt = (j, i) => {
        const fy = Math.min(nb - 1, Math.max(0, (j + 0.5) / B - 0.5)), fx = Math.min(nb - 1, Math.max(0, (i + 0.5) / B - 0.5));
        const y0 = Math.floor(fy), x0 = Math.floor(fx), y1 = Math.min(nb - 1, y0 + 1), x1 = Math.min(nb - 1, x0 + 1);
        const ty = fy - y0, tx = fx - x0;
        return (ref[y0 * nb + x0] * (1 - tx) + ref[y0 * nb + x1] * tx) * (1 - ty) + (ref[y1 * nb + x0] * (1 - tx) + ref[y1 * nb + x1] * tx) * ty;
    };
    const cover = new Float32Array(n * n), tops = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, v = T[k];
        if (v !== v) continue;
        const d = refAt(j, i) - v;
        // (Full from 28 °C under the ground's: so by day the infrared's cover
        // is as much as the visible band's, the means of each within some
        // hundredths over a day's frames.)
        cover[k] = Math.min(1, Math.max(0, (d - 8) / 20));
        if (d > 4) tops[k] = Math.min(16000, 400 + (d / 6.5) * 1000);
    }
    // By day the cover as the visible band sees it (the infrared sees thin
    // cirrus as cold as a storm's core; the visible sees it thin): faded to
    // the infrared's as the light goes.
    const vis = await goesVisible(box, `${sat}_${stamp}_${lat.toFixed(2)}_${lon.toFixed(2)}_${(2 * half).toFixed(2)}deg_${S}`, sat, iso);
    let lit = false;
    if (vis) {
        const v = new Float32Array(n * n);
        for (let j = 0; j < n; j++) {
            const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
            const r = Math.min(S - 1, Math.max(0, Math.round(((box[2] - la) / (box[2] - box[0])) * S - 0.5)));
            for (let i = 0; i < n; i++) {
                const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
                const c = Math.min(S - 1, Math.max(0, Math.round(((lo - box[1]) / (box[3] - box[1])) * S - 0.5)));
                v[j * n + i] = vis[r * S + c];
            }
        }
        // White: the frame's 99th percentile; clear: each block's 10th
        // (bilinear between blocks), the sea or ground under no cloud.
        const pct = (lo, hi, q, step) => {
            const h = new Int32Array(256);
            let m = 0;
            for (let j = lo[0]; j < hi[0]; j += step) for (let i = lo[1]; i < hi[1]; i += step) { h[Math.round(v[j * n + i] * 255)]++; m++; }
            let want = Math.floor(m * q), b = 0;
            while (b < 255 && want >= h[b]) { want -= h[b]; b++; }
            return b / 255;
        };
        const white = pct([0, 0], [n, n], 0.99, 2);
        const day = Math.min(1, Math.max(0, (white - 0.15) / 0.25));
        lit = day > 0.5;
        if (day > 0) {
            const B = 32, nb = Math.ceil(n / B), clear = new Float32Array(nb * nb);
            for (let bj = 0; bj < nb; bj++) for (let bi = 0; bi < nb; bi++) {
                clear[bj * nb + bi] = pct([bj * B, bi * B], [Math.min(n, bj * B + B), Math.min(n, bi * B + B)], 0.1, 1);
            }
            // A block all cloud has a cloud's 10th: none is taken as more
            // than 0.08 over the frame's typical clear (its blocks' 25th).
            const typical = [...clear].sort((a, b) => a - b)[Math.floor(clear.length * 0.25)];
            for (let k = 0; k < clear.length; k++) clear[k] = Math.min(clear[k], typical + 0.08);
            for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
                const fy = Math.min(nb - 1, Math.max(0, (j + 0.5) / B - 0.5)), fx = Math.min(nb - 1, Math.max(0, (i + 0.5) / B - 0.5));
                const y0 = Math.floor(fy), x0 = Math.floor(fx), y1 = Math.min(nb - 1, y0 + 1), x1 = Math.min(nb - 1, x0 + 1);
                const ty = fy - y0, tx = fx - x0;
                const cl = (clear[y0 * nb + x0] * (1 - tx) + clear[y0 * nb + x1] * tx) * (1 - ty) + (clear[y1 * nb + x0] * (1 - tx) + clear[y1 * nb + x1] * tx) * ty;
                const k = j * n + i;
                const w = (v[k] - cl) / Math.max(white - cl, 0.1);
                const c = Math.min(1, Math.max(0, (w - 0.12) / 0.75));
                cover[k] = cover[k] + (c - cover[k]) * day;
            }
        }
    }
    return { cover, tops, lit };
}

// GOES's visible band (ABI band 2, red, 1 km) over the box at a moment: its
// S x S values (0 to 1, as GIBS draws them), cached as <name>_vis.png, or
// null (none: the night, or a gap).
async function goesVisible(box, name, sat, iso) {
    const S = 1024, path = `${CLOUD_DIR()}/goes/${name}_vis.png`;
    if (!fs.existsSync(path)) {
        const url = `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=GOES-${sat}_ABI_Band2_Red_Visible_1km&STYLES=&CRS=EPSG:4326` +
            `&BBOX=${box.map((v) => v.toFixed(5)).join(',')}&WIDTH=${S}&HEIGHT=${S}&FORMAT=image/png&TIME=${iso}`;
        const res = await fetch(url).catch(() => null);
        if (!res || !res.ok || !(res.headers.get('content-type') || '').includes('png')) return null;
        fs.writeFileSync(path + '.part', new Uint8Array(await res.arrayBuffer()));
        fs.renameSync(path + '.part', path);
    }
    const img = bro.image.decodeOriented(path);
    const ch = img.channels, px = img.pixels, out = new Float32Array(S * S);
    for (let k = 0; k < S * S; k++) out[k] = ch === 4 && px[k * ch + 3] < 128 ? 0 : px[k * ch + 1] / 255;
    return out;
}

// MODIS's cloud-top height (Terra's, by day: m, 50 m classes, 12 km and up
// one class), as GIBS draws it: each class its own colour (neighbours a unit
// apart in one channel, so read from a PNG), the colours in its colour map.
const TOPS_LAYER = 'MODIS_Terra_Cloud_Top_Height_Day';
const TOPS_MAP = 'https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_VIIRS_Cloud_Top_Height.xml';

async function topsColours() {
    const path = `${CLOUD_DIR()}/cloud_top_height.xml`;
    if (!fs.existsSync(path)) {
        fs.mkdirSync(CLOUD_DIR(), { recursive: true });
        const res = await fetch(TOPS_MAP);
        if (!res.ok) return null;
        fs.writeFileSync(path, await res.text());
    }
    const byRgb = new Map();
    const re = /<ColorMapEntry rgb="(\d+),(\d+),(\d+)"[^>]*?sourceValue="\[([-\d.]+),([-+\w.]+)\)"/g;
    for (const m of fs.readFileSync(path, 'utf8').matchAll(re)) {
        const lo = Number(m[4]);
        if (lo < 0) continue;
        const hi = m[5] === '+INF' ? lo + 2000 : Number(m[5]);
        byRgb.set((Number(m[1]) << 16) | (Number(m[2]) << 8) | Number(m[3]), (lo + hi) / 2);
    }
    return byRgb;
}

/**
 * The day's cloud-top height (m, MODIS's; 0 where it saw none) on the same
 * grid as cloudsAround's, or null when GIBS has none. A texel MODIS skipped
 * among cloud it did see is the mean of those within 3 texels.
 */
export async function cloudTopsAround(lat, lon, n, metres, day, year = 2025) {
    const date = new Date(Date.UTC(year, 0, 1 + day)).toISOString().slice(0, 10);
    const perDeg = (6371000 * Math.PI) / 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const half = ((n / 2) * metres) / perDeg;
    const box = [lat - half, lon - half / cosLat, lat + half, lon + half / cosLat];
    const S = 1024;
    const colours = await topsColours();
    if (!colours) return null;
    const path = `${CLOUD_DIR()}/tops_${date}_${lat.toFixed(2)}_${lon.toFixed(2)}_${(2 * half).toFixed(2)}deg_${S}.png`;
    if (!fs.existsSync(path)) {
        const url = `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${TOPS_LAYER}&STYLES=&CRS=EPSG:4326` +
            `&BBOX=${box.map((v) => v.toFixed(5)).join(',')}&WIDTH=${S}&HEIGHT=${S}&FORMAT=image/png&TRANSPARENT=TRUE&TIME=${date}`;
        const res = await fetch(url);
        if (!res.ok || !(res.headers.get('content-type') || '').includes('png')) return null;
        fs.writeFileSync(path + '.part', new Uint8Array(await res.arrayBuffer()));
        fs.renameSync(path + '.part', path);
    }
    const img = bro.image.decodeOriented(path);
    const ch = img.channels, px = img.pixels;
    const out = new Float32Array(n * n);
    const known = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) {
        const la = lat - ((j + 0.5 - n / 2) * metres) / perDeg;
        const r = Math.min(S - 1, Math.max(0, Math.round(((box[2] - la) / (box[2] - box[0])) * S - 0.5)));
        for (let i = 0; i < n; i++) {
            const lo = lon + ((i + 0.5 - n / 2) * metres) / (perDeg * cosLat);
            const c = Math.min(S - 1, Math.max(0, Math.round(((lo - box[1]) / (box[3] - box[1])) * S - 0.5)));
            const k = (r * S + c) * ch;
            if (ch === 4 && px[k + 3] < 128) continue;
            const v = colours.get((px[k] << 16) | (px[k + 1] << 8) | px[k + 2]);
            if (v !== undefined) { out[j * n + i] = v; known[j * n + i] = 1; }
        }
    }
    // The gaps among the known filled from them (the mean of a 7 x 7 box's).
    const R = 3, fill = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        if (known[j * n + i]) continue;
        let s = 0, m = 0;
        for (let b = Math.max(0, j - R); b <= Math.min(n - 1, j + R); b++) for (let a = Math.max(0, i - R); a <= Math.min(n - 1, i + R); a++) {
            if (known[b * n + a]) { s += out[b * n + a]; m++; }
        }
        if (m > 0) fill[j * n + i] = s / m;
    }
    for (let k = 0; k < n * n; k++) if (!known[k]) out[k] = fill[k];
    // MODIS's 5 km cells softened (a 5 x 5 box mean, twice): no steps in
    // the tops' heights at a cell's edge.
    const tmp = new Float32Array(n * n);
    for (let pass = 0; pass < 2; pass++) {
        for (const [src, dst, along, across] of [[out, tmp, 1, n], [tmp, out, n, 1]]) {
            for (let l = 0; l < n; l++) {
                for (let t = 0; t < n; t++) {
                    let s = 0, m = 0;
                    for (let d = Math.max(0, t - 2); d <= Math.min(n - 1, t + 2); d++) { s += src[l * across + d * along]; m++; }
                    dst[l * across + t * along] = s / m;
                }
            }
        }
    }
    return out;
}

// The world draws its own snow (by the day) and water (at its heights), so a
// texel the satellite sees as snow (light, grey) or water (dark, blue) is
// filled from the land about it instead (the margins of each, bilinear,
// counted with it): the mean of the known texels within 16 of it (a lake
// 50 km across is filled; the open sea, which the world draws as water
// anyway, may not be).
function fillSnowAndWater(c, n, fallback) {
    const known = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) {
        const L = c[4 * k], a = c[4 * k + 1], b = c[4 * k + 2];
        // Alpine lakes read L 0.11 to 0.16, glaciers 0.64 to 0.71 and grey,
        // forest and farmland 0.30.
        const water = L < 0.2;
        const snow = L > 0.45 && Math.hypot(a, b) < 0.03;
        known[k] = water || snow ? 0 : 1;
    }
    // A texel beside one also drops: bilinear blends its colour in.
    const core = known.slice();
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            if (core[j * n + i]) continue;
            for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) known[b * n + a] = 0;
        }
    }
    if (fallback) {
        for (let k = 0; k < n * n; k++) if (!known[k]) c.set(fallback.subarray(4 * k, 4 * k + 4), 4 * k);
        return;
    }
    // Each unknown texel the mean of the known within 16 texels (a box,
    // separable, by running sums: the known's colour and their count), kept
    // as it is where none is.
    const R = 16;
    const box = (src, dst, stride, len, lines, step) => {
        for (let l = 0; l < lines; l++) {
            const base = l * step;
            let s = 0;
            for (let t = 0; t < Math.min(R, len); t++) s += src[base + t * stride];
            for (let t = 0; t < len; t++) {
                if (t + R < len) s += src[base + (t + R) * stride];
                if (t - R - 1 >= 0) s -= src[base + (t - R - 1) * stride];
                dst[base + t * stride] = s;
            }
        }
    };
    const N = n * n, tmp = new Float32Array(N), sums = [0, 1, 2, 3].map(() => new Float32Array(N));
    for (let ch = 0; ch < 4; ch++) {
        const v = new Float32Array(N);
        for (let k = 0; k < N; k++) v[k] = known[k] ? (ch === 3 ? 1 : c[4 * k + ch]) : 0;
        box(v, tmp, 1, n, n, n);
        box(tmp, sums[ch], n, n, n, 1);
    }
    for (let k = 0; k < N; k++) {
        if (known[k] || sums[3][k] < 0.5) continue;
        const m = sums[3][k];
        c[4 * k] = sums[0][k] / m; c[4 * k + 1] = sums[1][k] / m; c[4 * k + 2] = sums[2][k] / m;
    }
}

// GLO-30 anywhere: Copernicus's 1° tiles, Cloud-Optimized GeoTIFFs of float32
// metres, fetched from the open-data bucket when first wanted and kept in
// bro-data/earth-dem/glo30. 3600 pixels a side north to south, fewer west to
// east past 50° (2400, 1800, ...); a tile of open sea is not there (a 404,
// remembered).
const GLO30 = 'https://copernicus-dem-30m.s3.amazonaws.com';
const glo30Dir = () => bro.appDir + '/../../../bro-data/earth-dem/glo30';
function glo30Name(lat0, lon0) {
    const ns = `${lat0 >= 0 ? 'N' : 'S'}${String(Math.abs(lat0)).padStart(2, '0')}_00`;
    const ew = `${lon0 >= 0 ? 'E' : 'W'}${String(Math.abs(lon0)).padStart(3, '0')}_00`;
    return `Copernicus_DSM_COG_10_${ns}_${ew}_DEM`;
}

/**
 * Fetches the GLO-30 tile under (lat, lon) into bro-data if it is not there
 * (some 40 MB): true when it is there after, false for open sea.
 */
export async function fetchGlo30(lat, lon) {
    const name = glo30Name(Math.floor(lat), Math.floor(lon));
    const path = `${glo30Dir()}/${name}.tif`;
    if (fs.existsSync(path)) return true;
    if (fs.existsSync(`${glo30Dir()}/${name}.none`)) return false;
    fs.mkdirSync(glo30Dir(), { recursive: true });
    const res = await fetch(`${GLO30}/${name}/${name}.tif`);
    if (res.status === 404 || res.status === 403) {
        fs.writeFileSync(`${glo30Dir()}/${name}.none`, '');
        return false;
    }
    if (!res.ok) throw new Error(`GLO-30 ${name}: HTTP ${res.status}`);
    fs.writeFileSync(path + '.part', new Uint8Array(await res.arrayBuffer()));
    fs.renameSync(path + '.part', path);
    return true;
}

/**
 * The GLO-30 tile under (lat, lon) on the Earth, if bro-data has it (fetched,
 * or the training pyramid's finest level: the 1° tile resampled onto 3584 x
 * 3584): row 0 its north edge, column 0 its west, km: {name, title, lat0,
 * lon0 (its south-west corner), nx, ny, heights}. Else null.
 */
export function fineTile(lat, lon) {
    const lat0 = Math.floor(lat), lon0 = Math.floor(lon);
    const cog = `${glo30Dir()}/${glo30Name(lat0, lon0)}.tif`;
    if (fs.existsSync(cog)) {
        const r = bro.image.decodeGeoTiff(cog);
        const heights = r.pixels instanceof Float32Array ? r.pixels : new Float32Array(r.pixels);
        for (let i = 0; i < heights.length; i++) {
            const v = heights[i];
            heights[i] = Number.isFinite(v) && v > -1000 && v < 9000 ? v / 1000 : 0;
        }
        return { name: glo30Name(lat0, lon0), title: `${Math.abs(lat0)}° ${lat0 >= 0 ? 'N' : 'S'} ${Math.abs(lon0)}° ${lon0 >= 0 ? 'E' : 'W'}`, lat0, lon0, nx: r.width, ny: r.height, heights };
    }
    const want = (v, p, q) => `${v >= 0 ? p : q}${String(Math.abs(v)).padStart(q === 'W' ? 3 : 2, '0')}`;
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
    return { name: region.name, title: title(region.label), lat0, lon0, nx: n, ny: n, heights };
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
