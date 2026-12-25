// files.js: what is in a file, as layers for the list: { name, as, layer | raster |
// tiles } with a look to begin with. Only openAddress goes to the network.

import { isTimetable, readTimetable } from '/lib/journey/index.js';
import { kindOf } from './styles.js';

const path = require('path');

const RASTER = /\.(tiff?|gtiff)$/i, TILES = /\.(pmtiles|mbtiles)$/i, OSM = /\.osm(\.(pbf|gz))?$|\.pbf$/i, NET = /\.net$/i, NMEA = /\.(nmea|nma)$/i, TABLE = /\.(csv|tsv)$/i;
const FINE = 4096;  // pixels along a side of a raster that is held

export const FILTER = 'Maps|map;geojson;geojsonl;json;topojson;shp;zip;kml;kmz;gpx;fgb;wkt;wkb;csv;tsv;nmea;tif;tiff;pbf;osm;gz;pmtiles;mbtiles;net|All files|*';
export const SAVES = 'GeoJSON|geojson|TopoJSON|topojson|FlatGeobuf|fgb|Shapefile|shp|KML|kml|KMZ|kmz|GPX|gpx|WKT|wkt';

// One layer for each kind of shape, as each is drawn in its own way.
export function apart(layer) {
    const { kinds, features } = layer.arrays(), sorted = [[], [], []], empty = [];
    for (let i = 0; i < layer.length; i++) {
        if (features[i] === features[i + 1]) empty.push(i);
        else sorted[Math.min(2, kinds[features[i]])].push(i);
    }
    const some = sorted.map((which, k) => [which, ['points', 'lines', 'areas'][k]]).filter(([which]) => which.length);
    if (some.length === 1 && !empty.length) return [[layer, '']];
    return some.reverse().map(([which, word]) => [layer.take(which), some.length > 1 ? word : '']);
}

function items(layers, name) {
    const out = [];
    for (const l of layers) {
        const own = l.name && l.name !== name && layers.length > 1 ? `${name}, ${l.name}` : name;
        for (const [part, word] of apart(l)) out.push({ name: word ? `${own}, ${word}` : own, as: kindOf(part), layer: part });
    }
    if (!out.length) throw new Error(`there is nothing with a place in ${name}`);
    return out;
}

function rasterItem(raster, name, heights) {
    if (!raster.crs) throw new Error(`${name} does not say where on Earth it is`);
    if (raster.bands >= 3) return [{ name, as: 'raster', raster, look: { bands: [0, 1, 2] } }];
    return [{ name, as: 'raster', raster, look: { ramp: heights ? 'Land' : 'Viridis', shade: heights } }];
}

async function readTiff(source, name) {
    const file = await bro.geo.openRaster(source), k = Math.max(1, Math.max(file.width, file.height) / FINE);
    const raster = await file.read({ width: Math.round(file.width / k), height: Math.round(file.height / k) });
    let heights = raster.bands < 3;
    if (heights) {
        // Classes and pictures are whole numbers up to 255.
        const s = raster.range(0);
        heights = s.max - s.min > 20 && !(s.min >= 0 && s.max <= 255 && raster.band(0).subarray(0, 20000).every((v) => v !== v || Number.isInteger(v)));
    }
    return rasterItem(raster, name, heights);
}

async function tileItem(tiles, name) {
    let sources = [];
    if (tiles.type === 'vector') {
        let meta = tiles.metadata || {};
        if (typeof meta.json === 'string') meta = { ...meta, ...JSON.parse(meta.json) };
        sources = (meta.vector_layers || []).map((l) => l.id);
        if (!sources.length) {
            // What the tile in the middle has.
            const z = tiles.minZoom, n = 2 ** z, [lon, lat] = tiles.center || [0, 0], s = Math.sin(lat * Math.PI / 180);
            const y = Math.floor((0.5 - Math.atanh(Math.max(-0.996, Math.min(0.996, s))) / (2 * Math.PI)) * n);
            sources = (await tiles.layers(z, Math.floor((lon + 180) / 360 * n), Math.max(0, Math.min(n - 1, y)))).map((l) => l.name);
        }
    }
    return [{ name: tiles.name || name, as: 'tiles', tiles, sources }];
}

// A map of OpenStreetMap's things, each kind as what it is.
function osmItems(file, name) {
    const is = (key, ...values) => (p) => (values.length ? values.includes(p[key]) : !!p[key]), any = (...tests) => (p) => tests.some((t) => t(p));
    const all = bro.geo.readOsm(file, {
        where: { highway: true, building: true, natural: true, waterway: true, landuse: true, leisure: true, railway: true, place: true, amenity: true, shop: true, tourism: true },
        tags: ['name', 'ref', 'highway', 'building', 'height', 'building:levels', 'roof:shape', 'natural', 'waterway', 'water', 'landuse', 'leisure', 'railway', 'place', 'population', 'amenity', 'shop', 'tourism'],
    });
    const parts = new Map(apart(all).map(([l, word]) => [word || (/Point/.test(l.type(0)) ? 'points' : /Line/.test(l.type(0)) ? 'lines' : 'areas'), l]));
    const out = [], put = (shapes, title, as, test, more) => {
        const l = parts.get(shapes) && parts.get(shapes).filter(test);
        if (l && l.length) out.push({ name: title, as, layer: l, ...more });
    };
    put('areas', 'Built-up land', 'built', is('landuse', 'residential', 'commercial', 'industrial', 'retail'));
    put('areas', 'Green', 'park', any(is('landuse', 'forest', 'grass', 'meadow', 'recreation_ground', 'cemetery', 'orchard', 'vineyard'), is('leisure', 'park', 'garden', 'nature_reserve', 'golf_course'), is('natural', 'wood', 'scrub', 'heath', 'grassland')));
    put('areas', 'Water', 'water', any(is('natural', 'water', 'bay'), is('waterway', 'riverbank', 'dock'), is('landuse', 'reservoir', 'basin')));
    put('lines', 'Coast', 'coast', is('natural', 'coastline'));
    put('lines', 'Rivers and streams', 'river', is('waterway', 'river', 'canal', 'stream'));
    put('areas', 'Buildings', 'building', is('building'));
    put('lines', 'Railways', 'rail', is('railway', 'rail', 'light_rail', 'subway', 'tram', 'narrow_gauge'));
    put('lines', 'Roads', 'road', is('highway'), { osm: file });
    put('points', 'Shops and services', 'place', any(is('amenity'), is('shop'), is('tourism')), { look: { visible: false } });
    put('points', 'Towns', 'city', is('place', 'city', 'town', 'village', 'suburb', 'hamlet'));
    if (!out.length) throw new Error(`there is nothing to draw in ${name}`);
    return out;
}

// A zip with a GTFS timetable in it: its stops, and the timetable to travel by.
function timetableItem(source) {
    const timetable = readTimetable(source);
    return [{ name: `${timetable.name}, stops`, as: 'place', layer: timetable.layer(), timetable }];
}

/** The layers of a file, the lowest first. */
export async function openFile(file) {
    const name = path.basename(file).replace(/\.(osm\.pbf|osm\.gz|geojson\.gz|[^.]+)$/i, ''), geo = bro.geo;
    if (RASTER.test(file)) return readTiff(file, name);
    if (TILES.test(file)) return tileItem(await geo.openTiles(file), name);
    if (OSM.test(file)) return osmItems(file, name);
    if (NET.test(file)) {
        const net = geo.openNetwork(file), layer = net.layer();
        return [{ name, as: kindOf(layer), layer, net }];
    }
    if (NMEA.test(file)) {
        const fixes = geo.readNmea(file);
        return items([geo.trackOf(fixes, name)], name);
    }
    if (TABLE.test(file)) return items([geo.fromTable(bro.table.fromCSVFile(file, /\.tsv$/i.test(file) ? { delimiter: '\t' } : {}))], name);
    if (/\.zip$/i.test(file) && isTimetable(file)) return timetableItem(file);
    return items(geo.readAll(file), name);
}

/** The layers at an address the user typed. */
export async function openAddress(url) {
    const bare = url.replace(/[?#].*$/, ''), name = /\{z\}/.test(url) ? new URL(url.replace(/\{[^}]*\}/g, '0')).hostname : path.basename(bare).replace(/\.[^.]+$/, '') || url;
    if (/\{z\}/.test(url)) return tileItem(await bro.geo.openTiles(url, { name, type: /\.(mvt|pbf)$/i.test(bare) ? 'vector' : 'raster', maxZoom: /\.(mvt|pbf)$/i.test(bare) ? 14 : 19 }), name);
    if (/\.pmtiles$/i.test(bare)) return tileItem(await bro.geo.openTiles(url), name);
    if (RASTER.test(bare)) return readTiff(url, name);
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`the server says ${answer.status}`);
    const bytes = new Uint8Array(await answer.arrayBuffer());
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && isTimetable(bytes)) return timetableItem(bytes);
    return items(bro.geo.readAll(bytes), name);
}
