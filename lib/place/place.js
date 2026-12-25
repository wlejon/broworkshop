// lib/place/place.js: a place from map data, put in order once: streets as pieces, houses with
// their heights, trees, the ground, and what is where. The questions are in the other files.

import { shapeOf } from '/lib/terrain3d/buildings.js';
import { homesIn, kindsOf } from './kinds.js';
import { Surface } from './surface.js';
import { Ways } from './ways.js';
import { capital } from './words.js';
import { judge, walkable, wheels } from './walk.js';
import { shade, coolWay } from './shade.js';
import { noise } from './noise.js';
import { missing } from './missing.js';
import { within } from './near.js';
import { water } from './water.js';
import { sight } from './sight.js';
import { siteFor } from './site.js';

const PALE = { base: 'light', page: '#ffffff', land: '#f7f6f2', park: '#dfe9d3', built: '#d9d6cf', road: '#ffffff', casing: '#d6d2c9' };
/** Houses: dark enough to be seen between coloured streets, with a rim that makes them a little larger when all of a town is on the map. */
export const HOUSE = { fill: '#a39784', stroke: '#857866', width: 1.3, smallest: 0 };
const EVERGREEN =/^(needleleaved|evergreen)$/;

export class Place {
    /**
     * Layers of bro.geo in longitude and latitude with OpenStreetMap's tags as columns:
     * `streets` lines with `highway`; `buildings` areas; `things` points and areas, trees and
     * woods among them. `heights` is a GeoRaster in metres; `bounds` the part to look at;
     * `zone` its time ('Europe/Oslo'); `source` the credit under its maps.
     */
    constructor({ streets, buildings = null, things = null, heights = null, bounds, zone, name = '', source = '', cell }) {
        if (!streets || !streets.length) throw new TypeError('place: streets are needed, as a layer of lines with `highway`');
        // Without bounds all of the streets, and some ground around them.
        const [w, s, e, n] = streets.bounds, up = 60 / 111195, across = up / Math.cos((s + n) / 2 * Math.PI / 180), box = bounds || [w - across, s - up, e + across, n + up];
        // `box` is that made larger to whole cells: another Place on the same ground is made with `bounds`.
        Object.assign(this, { name, source, zone, heights, bounds: box, assumed: [] });
        const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
        this.middle = middle;
        this.sky = { lat: middle[1], lon: middle[0], ...(zone === undefined ? {} : { zone }) };

        // Houses, as high as their tags or their kind say.
        const inBox = (layer) => { const found = Array.from(bro.geo.search(layer, box)); return found.length === layer.length ? layer : layer.take(found.sort((a, b) => a - b)); };
        const houses = buildings && buildings.length ? inBox(buildings) : null;
        this.buildings = [];
        let guessed = 0;
        for (let i = 0; houses && i < houses.length; i++) {
            const p = houses.properties(i), area = houses.area(i), b = houses.featureBounds(i), at = houses.centroid(i);
            if (!at) { this.buildings.push({ i, p, area: 0, high: 0, homes: 0, name: '' }); continue; }
            const wide = Math.min((b[2] - b[0]) * 111195 * Math.cos(at[1] * Math.PI / 180), (b[3] - b[1]) * 111195), shape = shapeOf(p, area, wide, 0.5, true);
            if (!(parseFloat(p.height) > 0) && !(parseFloat(p['building:levels']) > 0)) guessed++;
            const storeys = parseFloat(p['building:levels']) || Math.max(1, Math.round(shape.high / 3));
            // Its shadow is that of a block up to the middle of its roof.
            this.buildings.push({ i, p, area, at, high: shape.high + shape.rise / 2, homes: homesIn(p, area, storeys), name: p.name || '' });
        }

        // Trees and woods.
        const crowns = [], crownTall = [];
        this.things = [];
        /** Trees that stand alone: { at, tall, across, evergreen, x, y }. */
        this.trees = [];
        const list = things && things.length ? inBox(things) : null;
        let leafless = 0;
        for (let i = 0; list && i < list.length; i++) {
            const p = list.properties(i), type = list.type(i) || '', at = /Point/.test(type) ? list.centroid(i) : list.labelPoint(i) || list.centroid(i);
            if (!at) continue;
            const wood = p.natural === 'wood' || p.landuse === 'forest';
            if (p.natural === 'tree' || p.natural === 'tree_row' || wood) {
                const tall = parseFloat(p.height) || (wood ? 16 : 9), across = parseFloat(p.diameter_crown) || Math.min(10, tall * 0.7), one = list.take([i]);
                crowns.push(bareOf(/Polygon/.test(type) ? one : bro.geo.buffer(one, across / 2, { steps: 4 })));
                crownTall.push(tall);
                const evergreen = EVERGREEN.test(p.leaf_type) || EVERGREEN.test(p.leaf_cycle);
                if (!evergreen) leafless++;
                if (!wood) for (const spot of /Point/.test(type) ? [at] : /Line/.test(type) ? alongRow(list.geometry(i), across) : []) this.trees.push({ at: spot, tall, across, evergreen });
                if (!wood) continue;
            }
            this.things.push({ i, p, at, area: /Polygon/.test(type) ? list.area(i) : 0, layer: list, kinds: kindsOf(p), name: p.name || '' });
        }
        this.treeCount = crowns.length;
        this.bare = crowns.length ? leafless / crowns.length : 1;

        const surface = this.surface = new Surface({ box, heights, buildings: houses, tall: this.buildings.map((b) => b.high), crowns: crowns.length ? bro.geo.merge(crowns) : null, crownTall, cell });
        this.box = surface.box;
        for (const t of [...this.buildings, ...this.things, ...this.trees]) if (t.at) [t.x, t.y] = surface.xy(t.at);
        this.houses = houses;

        const b = heights && heights.bounds;
        this.fine = heights ? (b[3] - b[1]) / heights.height * (heights.crs === 4326 ? 111195 : heights.crs === 3857 ? Math.cos(middle[1] * Math.PI / 180) : 1) : 0;
        this.ways = new Ways(streets, surface, { fine: this.fine });
        if (!this.ways.pieces.length) throw new RangeError('place: none of the lines is a street; each needs OpenStreetMap\'s `highway`');
        judge(this);

        // What is known of all of it.
        if (!heights) this.assumed.push('No heights were given: the ground is taken as level.');
        else {
            if (this.fine > 12) this.assumed.push(`The heights are ${Math.round(this.fine)} m apart: a short steep place or a kerb is not in them.`);
            if (surface.unknown > 0.001) this.assumed.push(`${Math.max(1, Math.round(surface.unknown * 100))}% of the ground has no height and is taken as level.`);
        }
        if (guessed) this.assumed.push(`${guessed === this.buildings.length ? 'All' : guessed.toLocaleString('en-US')} of the ${this.buildings.length.toLocaleString('en-US')} buildings have no height on the map; it is taken by their kind.`);
        if (!this.treeCount) this.assumed.push('There are no trees on the map.');

        /** Buildings with homes, and the point on the ways each is come to by. */
        this.homes = this.buildings.filter((h) => h.homes > 0);
        for (const h of this.homes) h.on = this.on(h.x, h.y, 200);
        this.homeCount = this.homes.reduce((n, h) => n + h.homes, 0);
    }

    // ---- questions ---------------------------------------------------------------------------

    /** Which streets can be walked. */
    walkable() { return walkable(this); }
    /** Where a wheelchair gets, or from one place to another: `{ from, to }`. */
    wheels(options) { return wheels(this, options); }
    /** Sun and shade by the hour of a day: `{ day, from, to, every }`. */
    shade(options) { return shade(this, options); }
    /** The way with the least sun between two places at a time: `{ from, to, day, hour }`. */
    coolWay(options) { return coolWay(this, options); }
    /** The noise of roads by day: `{ night, cell }`. */
    noise(options) { return noise(this, options); }
    /** Where a bench, a stop or a crossing is missing: `{ what, most }`. */
    missing(options) { return missing(this, options); }
    /** What is within some minutes on foot of a place, or of all homes without one: `within([lon, lat], { minutes, speed, wheels })`. */
    within(from, options) { return within(this, from, options); }
    /** Where rain runs and stands: `{ rain, share }`. */
    water(options) { return water(this, options); }
    /** From one place to another, all that is seen from one, or from where one is seen: `{ from, to, eye, target, reach }`. */
    sight(options) { return sight(this, options); }
    /** The best places for something: `siteFor('a playground: quiet, near a school', area, { most })`. */
    siteFor(what, area, options) { return siteFor(this, what, area, options); }

    // ---- finding -------------------------------------------------------------------------------

    of(kind) { return this.things.filter((t) => t.kinds.includes(kind)); }
    /** Where one comes onto the ways on foot, from a point in metres. */
    on(x, y, reach = 300) { return this.ways.near(x, y, { within: reach, which: (s) => s.walk.grade !== 'no' }); }
    /** The same for a place [lon, lat], or a thing of `things`; throws when there is no way near. */
    onto(place, what = 'the place') {
        const [x, y] = Array.isArray(place) ? this.surface.xy(place) : [place.x, place.y];
        const s = this.surface.within(x, y) ? this.on(x, y, 400) : null;
        if (!s) throw new RangeError(`place: there is no way to walk on within 400 m of ${what}`);
        return s;
    }
    /** Where a thing is entered: of an area several points at its rim. */
    doors(thing) {
        if (thing.doors) return thing.doors;
        const out = [];
        if (thing.area > 1500) {
            const { coordinates, type } = thing.layer.geometry(thing.i), ring = type === 'MultiPolygon' ? coordinates[0][0] : coordinates[0], n = Math.min(12, ring.length);
            for (let k = 0; k < n; k++) {
                const s = this.on(...this.surface.xy(ring[Math.floor(k * ring.length / n)]), 60);
                if (s) out.push(s);
            }
        }
        if (!out.length) { const s = this.on(thing.x, thing.y); if (s) out.push(s); }
        return thing.doors = out;
    }

    // ---- saying ----------------------------------------------------------------------------------

    /** Where a point is, by the names of streets: 'Mill Lane by Church Street'. */
    spot(x, y) {
        const named = this.ways.near(x, y, { within: 150, which: (s) => s.name }), any = named && named.metres < 60 ? named : this.ways.near(x, y, { within: 150 }) || named;
        const kind = (s) => (s.steps ? 'the steps' : s.cars ? 'the road' : 'the path');
        const thing = this.things.filter((t) => t.name).map((t) => [Math.hypot(t.x - x, t.y - y), t.name]).sort((a, b) => a[0] - b[0])[0];
        const near = thing && thing[0] < 150 ? ` near ${thing[1]}` : '';
        if (!any) return near ? near.slice(6) : 'open ground';
        const { piece } = any;
        if (!piece.name) return `${kind(piece)}${near || (named ? ` near ${named.piece.name}` : '')}`;
        // The street it meets there, or the thing beside it.
        let other = '', least = 90;
        for (const s of this.ways.about(x, y, 90)) {
            if (!s.name || s.name === piece.name) continue;
            for (const n of [s.a, s.b]) {
                const { x: nx, y: ny, pieces } = this.ways.nodes[n], d = Math.hypot(nx - x, ny - y);
                if (d < least && pieces.some((i) => this.ways.pieces[i].name === piece.name)) least = d, other = s.name;
            }
        }
        return `${piece.name}${other ? ` by ${other}` : near}`;
    }
    /** Lengths of pieces by street, the longest first: [{ name, metres, pieces }]. Those without a name are left out. */
    byStreet(pieces) {
        const all = new Map();
        for (const s of pieces) {
            if (!s.name) continue;
            const e = all.get(s.name) || { name: s.name, metres: 0, pieces: [] };
            e.metres += s.metres;
            e.pieces.push(s);
            all.set(s.name, e);
        }
        return [...all.values()].sort((a, b) => b.metres - a.metres);
    }

    // ---- layers and maps ---------------------------------------------------------------------------

    /** Pieces as lines, with columns: `columns(piece, i)` gives a row's. */
    lines(pieces, columns = () => ({})) {
        return this.layer(1, pieces.map((s) => s.xy), pieces.map((s, i) => ({ name: s.name || null, ...columns(s, i) })));
    }
    points(list, columns = () => ({})) { return this.layer(0, list.map((p) => [[p.x, p.y]]), list.map((p, i) => columns(p, i))); }
    /** A layer of shapes in metres, one part each: kind 0 for points, 1 for lines, 2 for areas. */
    layer(kind, shapes, rows) {
        const xy = [], parts = [0], { surface } = this;
        for (const points of shapes) {
            for (const [x, y] of points) xy.push(...surface.place(x, y));
            parts.push(xy.length / 2);
        }
        const l = bro.geo.fromArrays({ xy: Float64Array.from(xy), parts: Uint32Array.from(parts), kinds: new Uint8Array(shapes.length).fill(kind), features: Uint32Array.from({ length: shapes.length + 1 }, (_, i) => i), crs: 4326 });
        for (const k of Object.keys(rows[0] || {})) l.setColumn(k, rows.map((r) => r[k] ?? null));
        return l;
    }
    /** A layer for each value of a column, with a line in the legend: `kinds` is [[value, title, colour, width]]. Without features, none. */
    sorts(layer, column, kinds, more = {}) {
        const has = new Set(layer.length ? Array.from(layer.column(column)) : []);
        return kinds.filter(([v]) => has.has(v)).map(([v, title, color, width = 3]) => ({ data: layer, where: { [column]: v }, as: 'route', stroke: color, width, casing: null, title, detail: 0, ...more }));
    }

    /** What lies under every map: { parks, woods, waters, streets, named, houses }, layers or null. Kept. */
    get base() {
        if (this.drawn) return this.drawn;
        const areas = (test) => { const some = this.things.filter((t) => t.area && test(t)); return some.length ? some[0].layer.take(some.map((t) => t.i)) : null; }, wooded = (t) => t.p.natural === 'wood' || t.p.landuse === 'forest';
        return this.drawn = {
            parks: areas((t) => !wooded(t) && (t.kinds.includes('park') || t.kinds.includes('playground'))), woods: areas(wooded), waters: areas((t) => t.kinds.includes('water')), houses: this.houses,
            streets: this.lines(this.ways.pieces, (s) => ({ highway: s.highway, cars: s.cars ? 1 : 0, metres: s.metres })), named: this.nameLines(),
        };
    }

    /** The town in quiet colours, `layers` over it, and `under` beneath its streets and houses. */
    map({ layers = [], under = [], names = true, buildings, ...spec } = {}) {
        const { parks, woods, waters, streets, named, houses } = this.base, base = [[parks, 'park'], [woods, 'park'], [waters, 'water']].filter(([data]) => data).map(([data, as]) => ({ data, as, label: false }));
        return bro.geo.map({
            theme: PALE, background: PALE.land, source: this.source || undefined, bounds: this.box, width: 1000, height: Math.round(Math.min(1300, Math.max(560, 960 * this.surface.high / this.surface.wide + 90))), ...spec,
            layers: [
                ...base, ...under,
                { data: streets, where: { cars: 1 }, as: 'road', label: false, stroke: '#ffffff', casing: '#d6d2c9' },
                { data: streets, where: { cars: 0 }, as: 'route', stroke: '#c9c2b4', width: 1, casing: null },
                ...(houses ? [{ data: houses, as: 'built', ...HOUSE, ...buildings }] : []),
                ...layers,
                ...(names && named ? [{ data: named, as: 'road', stroke: 'rgba(0,0,0,0)', casing: null, width: 0.1, label: 'name', color: '#5c574d', repeat: 0 }] : []),
            ],
        });
    }
    // Each street's longest run as one line, so that it has its name once. Null without names.
    nameLines() {
        const runs = [];
        for (const { name, pieces } of this.byStreet(this.ways.pieces)) {
            const left = new Set(pieces.map((s) => s.i));
            let best = null;
            for (const s of pieces) {
                if (!left.delete(s.i)) continue;
                const run = [...s.xy];
                let metres = s.metres;
                for (const end of [s.b, s.a]) {
                    for (let node = end, was = s; ;) {
                        const next = this.ways.nodes[node].pieces.map((i) => this.ways.pieces[i]).filter((q) => left.has(q.i)).sort((q, r) => bend(was, q, node) - bend(was, r, node))[0];
                        if (!next || bend(was, next, node) > -0.5) break;
                        left.delete(next.i);
                        const on = next.a === node ? next.xy : [...next.xy].reverse();
                        if (end === s.b) run.push(...on.slice(1));
                        else run.unshift(...on.slice(1).reverse());
                        metres += next.metres;
                        node = next.a === node ? next.b : next.a;
                        was = next;
                    }
                }
                if (!best || metres > best.metres) best = { name, metres, run };
            }
            if (best) runs.push(best);
        }
        return runs.length ? this.layer(1, runs.map((r) => r.run), runs.map((r) => ({ name: capital(r.name) }))) : null;
    }
}

// The cosine between two pieces as they leave a node: -1 when one goes straight on from the other.
function bend(s, q, node) {
    const away = (p) => (p.a === node ? [p.dx, p.dy] : [-p.dx, -p.dy]), [ax, ay] = away(s), [bx, by] = away(q);
    return ax * bx + ay * by;
}
// Places for the trees of a row, about as far apart as their crowns are wide.
function alongRow({ type, coordinates }, apart) {
    const out = [];
    for (const line of type === 'LineString' ? [coordinates] : coordinates) {
        for (let i = 1; i < line.length; i++) {
            const n = Math.max(1, Math.round(bro.geo.distance(line[i - 1], line[i]) / Math.max(4, apart)));
            for (let k = 0; k < n; k++) out.push(bro.geo.between(line[i - 1], line[i], (k + 0.5) / n));
        }
    }
    return out;
}
// Only the shape, so that layers with other columns can be put together.
const bareOf = (layer) => { const { xy, parts, kinds, features } = layer.arrays(); return bro.geo.fromArrays({ xy, parts, kinds, features, crs: 4326 }); };

/** The layers of an OpenStreetMap file (.osm.pbf, .osm, .osm.gz) that a Place is made of: { source, streets, buildings, things, bounds }. */
export function readParts(source, bounds) {
    const box = bounds ? { bounds } : {}, geo = bro.geo;
    const things = geo.readOsm(source, {
        ...box, kinds: ['points', 'areas'], where: {
            amenity: true, shop: true, leisure: true, healthcare: true, tourism: true, public_transport: true, highway: ['bus_stop', 'crossing', 'traffic_signals'],
            railway: ['station', 'halt', 'tram_stop'], natural: ['tree', 'wood', 'water'], landuse: 'forest', waterway: ['riverbank', 'dock'],
        },
    });
    return { source: '© OpenStreetMap contributors', bounds, things, streets: geo.readOsm(source, { ...box, where: { highway: true }, kinds: ['lines'] }), buildings: geo.readOsm(source, { ...box, where: { building: true }, kinds: ['areas'] }) };
}
/** A place from such a file. `options` are those of `Place`, without its layers. */
export const readPlace = (source, { bounds, ...options } = {}) => new Place({ ...readParts(source, bounds), ...options });
