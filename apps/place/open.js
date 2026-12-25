// open.js: what a place is made of, from files: OpenStreetMap, GeoJSON and its like, GPX, and
// GeoTIFFs of heights; or from the town made in code. Only `fetched` and `found` go to the network.

import { readParts } from '/lib/place/index.js';
import { town } from '/lib/place/examples/town.js';
import { EXACT } from './changes.js';

const path = require('path');

const OSM = /\.osm(\.(pbf|gz))?$|\.pbf$/i, RASTER = /\.(tiff?|gtiff)$/i, GPX = /\.gpx$/i;
const WIDE = 2600;          // metres across the part of a large map that is worked on
export const FILTER = 'Places|place;osm;pbf;gz;geojson;json;gpx;shp;zip;kml;kmz;fgb;topojson;tif;tiff|All files|*';

export const example = () => ({ ...town(), made: true });

const metresAcross = ([w, s, e, n]) => [bro.geo.distance([w, (s + n) / 2], [e, (s + n) / 2]), bro.geo.distance([w, s], [w, n])];
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const has = (layer, name) => layer.columns.some((c) => c.name === name);

/** A box of so many metres about a place. */
export function boxAbout(at, metres = WIDE) {
    const d = metres / 2 * Math.SQRT2;
    return [...bro.geo.destination(at, 225, d), ...bro.geo.destination(at, 45, d)];
}
/** The part of a map to begin with: all of a small one, the middle of a large one, where the most houses are. */
function partOf(parts) {
    const all = parts.streets.bounds, [wide, high] = metresAcross(all);
    if (parts.bounds || Math.max(wide, high) <= WIDE * 1.5) return parts;
    const middle = [(all[0] + all[2]) / 2, (all[1] + all[3]) / 2], from = parts.buildings && parts.buildings.length > 50 ? parts.buildings : null;
    let at = middle;
    if (from) {
        const points = from.centroid(), cells = new Map(), [dx, dy] = [(all[2] - all[0]) * WIDE / wide / 2, (all[3] - all[1]) * WIDE / high / 2];
        for (let i = 0; i < points.length; i += 2) {
            if (points[i] !== points[i]) continue;
            const k = `${Math.floor((points[i] - all[0]) / dx)},${Math.floor((points[i + 1] - all[1]) / dy)}`;
            cells.set(k, (cells.get(k) || 0) + 1);
        }
        const [c, r] = [...cells].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
        at = [all[0] + (c + 0.5) * dx, all[1] + (r + 0.5) * dy];
    }
    return { ...parts, bounds: boxAbout(at), cut: true };
}

// The clock of this computer, when the place is about where that is kept; else the sun's.
function zoneFor([w, , e]) {
    const { timeZone } = new Intl.DateTimeFormat().resolvedOptions(), hours = -new Date().getTimezoneOffset() / 60;
    return timeZone && Math.abs(hours * 15 - (w + e) / 2) < 25 ? timeZone : undefined;
}

// Streets, houses and things of a layer whose columns are OpenStreetMap's tags.
function sorted(layers) {
    const out = { streets: [], buildings: [], things: [], tracks: [] };
    for (const l of layers) {
        const kind = (t) => (/Point/.test(t || '') ? 0 : /Line/.test(t || '') ? 1 : /Polygon/.test(t || '') ? 2 : -1), kinds = Array.from({ length: l.length }, (_, i) => kind(l.type(i)));
        const some = (test) => { const which = kinds.flatMap((k, i) => (test(k, i) ? [i] : [])); return which.length ? l.take(which) : null; }, put = (to, layer) => { if (layer) out[to].push(layer); };
        const street = has(l, 'highway') ? (i) => !!l.get(i, 'highway') : () => false, house = has(l, 'building') ? (i) => !!l.get(i, 'building') && l.get(i, 'building') !== 'no' : () => false;
        put('streets', some((k, i) => k === 1 && street(i)));
        put('tracks', some((k, i) => k === 1 && !street(i) && !(has(l, 'natural') && l.get(i, 'natural'))));
        put('buildings', some((k, i) => k === 2 && house(i)));
        put('things', some((k, i) => k === 0 || k === 2 && !house(i) || k === 1 && !street(i) && has(l, 'natural') && !!l.get(i, 'natural')));
    }
    return out;
}
const one = (layers) => (layers.length < 2 ? layers[0] || null : bro.geo.from({ type: 'FeatureCollection', features: layers.flatMap((l) => l.toGeoJSON({ digits: EXACT }).features) }));

async function readHeights(file) {
    const f = await bro.geo.openRaster(file);
    if (f.bands > 2) throw new Error(`${path.basename(file)} is a picture, not a raster of heights`);
    const k = Math.max(1, Math.max(f.width, f.height) / 4096), raster = await f.read({ width: Math.round(f.width / k), height: Math.round(f.height / k) });
    if (!raster.crs) throw new Error(`${path.basename(file)} does not say where on Earth it is`);
    return raster;
}

/**
 * What is in some files, for a Place: { name, source, streets, buildings, things, heights,
 * zone, bounds, track }. What has no streets of its own goes over `open`, the place there is,
 * when it lies on it. Throws when no place comes of it.
 */
export async function readFiles(files, open = null) {
    const got = { streets: [], buildings: [], things: [], tracks: [] }, from = [], name = path.basename(files[0]).replace(/\.(osm\.pbf|osm\.gz|[^.]+)$/i, '');
    let heights = null, source = '';
    for (const file of files) {
        if (RASTER.test(file)) { heights = await readHeights(file); continue; }
        if (OSM.test(file)) {
            const p = readParts(file);
            source = p.source;
            for (const k of ['streets', 'buildings', 'things']) if (p[k].length) got[k].push(p[k]);
        } else {
            const parts = sorted(bro.geo.readAll(file).filter((l) => l.length));
            if (GPX.test(file)) parts.things = [];
            for (const k of Object.keys(got)) got[k].push(...parts[k]);
        }
        from.push(path.basename(file));
    }
    const parts = { name, source: source || from.join(', '), streets: one(got.streets), buildings: one(got.buildings), things: one(got.things), heights, track: one(got.tracks) };
    if (parts.streets) return partOf({ ...parts, zone: zoneFor(parts.streets.bounds) });

    // Over the place that is open, when it lies there.
    const boxOf = (l) => l && l.bounds, box = boxOf(parts.track) || boxOf(parts.buildings) || boxOf(parts.things) || heights && bro.geo.warp(heights, { crs: 4326, width: 2, height: 2 }).bounds;
    if (!box) throw new Error(`there is nothing with a place in ${from.join(', ') || path.basename(files[0])}`);
    if (open && meet(box, open.box)) {
        const old = open.parts, both = (a, b) => one([a, b].filter(Boolean));
        return { ...old, bounds: old.bounds, buildings: both(old.buildings, parts.buildings), things: both(old.things, parts.things), heights: heights || old.heights, track: parts.track || old.track, over: true };
    }
    // A track alone is a path to be asked about.
    if (!parts.track) throw new Error(`${from.join(', ') || path.basename(files[0])} has no streets (lines with "highway") and does not lie on the place that is open`);
    const lines = parts.track.toGeoJSON({ digits: 7 }).features.map((f) => ({ ...f, properties: { name: f.properties.name || name, highway: 'path' } }));
    return partOf({ ...parts, streets: bro.geo.from({ type: 'FeatureCollection', features: lines }), zone: zoneFor(parts.track.bounds) });
}

/** The first and last place of a track, and the track as a layer. */
export function endsOf(track) {
    const { xy, parts } = track.arrays(), at = (i) => [xy[i * 2], xy[i * 2 + 1]];
    return [at(0), at(parts[parts.length - 1] - 1)];
}

// ---- from OpenStreetMap's server ------------------------------------------------------------------

const SERVER = 'https://overpass-api.de/api/interpreter';
/** The address that would be asked for a box about a place, shown before it is. */
export function addressFor(at, metres) {
    const [w, s, e, n] = boxAbout(at, metres).map((v) => v.toFixed(5)), box = `(${s},${w},${n},${e})`, want = ['highway', 'building', 'amenity', 'shop', 'leisure', 'natural', 'healthcare', 'public_transport', 'railway'];
    return `${SERVER}?data=${encodeURIComponent(`[out:xml][timeout:60];(${want.map((k) => `nwr["${k}"]${box};`).join('')}way["landuse"="forest"]${box};);(._;>;);out;`)}`;
}
/** Two numbers, latitude first, as maps give them, or the address of a map in a browser. */
export function placeFrom(text) {
    const link = /#map=[\d.]+\/(-?[\d.]+)\/(-?[\d.]+)|@(-?\d+\.\d+),(-?\d+\.\d+)|[?&]mlat=(-?[\d.]+)&mlon=(-?[\d.]+)|^geo:(-?[\d.]+),(-?[\d.]+)/.exec(text);
    if (link) return placeFrom(link.slice(1).filter((v) => v !== undefined).join(', '));
    const m =/^\s*(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?\s*$/i.exec(text);
    if (!m) throw new Error('Give a latitude and longitude, as in 59.913, 10.739');
    const lat = Number(m[1]) * (/s/i.test(m[2] || '') ? -1 : 1), lon = Number(m[3]) * (/w/i.test(m[4] || '') ? -1 : 1);
    if (Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Latitude goes to 85 and longitude to 180');
    return [lon, lat];
}
/** Asks where something is, by its name: [{ at, name, rest, all }]. */
export async function found(text) {
    const answer = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(text)}`, { headers: { 'User-Agent': 'bro-place/1.0' } });
    if (!answer.ok) throw new Error(answer.status === 429 ? 'The server is busy; try again in a minute' : `The server says ${answer.status}`);
    return (await answer.json()).map((f) => { const [name, ...rest] = f.display_name.split(', '); return { at: [Number(f.lon), Number(f.lat)], name: f.name || name, rest: rest.join(', '), all: f.display_name }; });
}
/** Asks the server for the streets, houses and things about a place. */
export async function fetched(at, metres, { signal, name = '' } = {}) {
    const answer = await fetch(addressFor(at, metres), { signal, headers: { 'User-Agent': 'bro-place/1.0' } });
    if (!answer.ok) throw new Error([429, 502, 503, 504].includes(answer.status) ? 'the server is busy; try again in a minute' : `the server says ${answer.status}`);
    const parts = readParts(new Uint8Array(await answer.arrayBuffer()));
    if (!parts.streets.length) throw new Error('there are no streets there');
    const bounds = boxAbout(at, metres);
    return { ...parts, name: name || `${Math.abs(at[1]).toFixed(3)}° ${at[1] < 0 ? 'S' : 'N'}, ${Math.abs(at[0]).toFixed(3)}° ${at[0] < 0 ? 'W' : 'E'}`, bounds, zone: zoneFor(bounds) };
}
