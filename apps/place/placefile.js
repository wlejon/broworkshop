// placefile.js: a place kept as a file (.place): its streets, houses and things, its heights,
// what was changed, and what was looked at. All of it is in the one file, as text.

import { EXACT } from './changes.js';

const fs = require('fs');
const LAYERS = ['streets', 'buildings', 'things', 'track'], WORDS = ['name', 'source', 'zone', 'bounds', 'cut', 'made'];

export const isPlace = (file) => /\.place$/i.test(file);

const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const bytesOf = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

function heightsOf(raster) {
    const { width, height, bounds, crs } = raster, values = Float32Array.from(raster.band(0));
    return { width, height, bounds, crs, values: base64(new Uint8Array(values.buffer)) };
}

/** Writes what is open: `desk`, with `view` { key, settings, said } and `at` { center, zoom }. */
export function writePlace(file, desk, { view, at }) {
    const { parts, changes, marks, day, hour } = desk, out = { place: 1 };
    for (const k of WORDS) if (parts[k] !== undefined) out[k] = parts[k];
    for (const k of LAYERS) if (parts[k] && parts[k].length) out[k] = parts[k].toGeoJSON({ digits: EXACT });
    if (parts.heights) out.heights = heightsOf(parts.heights);
    // Beside the old one first, so that a full disk does not cost both.
    fs.writeFileSync(`${file}.part`, JSON.stringify({ ...out, changes, marks, day, hour, view, at }));
    fs.renameSync(`${file}.part`, file);
}

/** What such a file holds: { parts, changes, marks, day, hour, view, at }. */
export function readPlaceFile(file) {
    const from = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (from.place !== 1 || !from.streets) throw new Error('it is not a place from here');
    const parts = {}, { changes, marks, day, hour, view, at, heights } = from;
    for (const k of WORDS) if (from[k] !== undefined) parts[k] = from[k];
    for (const k of LAYERS) parts[k] = from[k] ? bro.geo.from(from[k]) : null;
    parts.heights = heights ? bro.geo.raster({ ...heights, values: new Float32Array(bytesOf(heights.values).buffer) }) : null;
    return { parts, changes, marks, day, hour, view, at };
}
