// ground.js: the map's layers as a landscape for lib/terrain3d: what grows and stands
// there, what is painted on it, and the names over it.

import { byZoom, Heights, roadRules } from '/lib/terrain3d/index.js';
import { entryOf } from './styles.js';

const heights = new WeakMap();  // of each raster, with its coarser copies
const shown = (item) => item.look.visible !== false;
const WOODED = (p) => p.landuse === 'forest' || p.natural === 'wood';

// Roads as wide as they are, in metres, the pixels they keep when they are far, and their edges:
// pavements in towns, gravel and kerbs along the greater ones.
const middle = { stroke: '#dcd8cd', metres: 0.25, dash: [4, 5] };
const ROADS = [
    [['path', 'footway', 'cycleway', 'steps', 'track'], 2.2, 0, '#a39880'], [['service', 'living_street', 'pedestrian'], 4.5, 0, '#96928a', [0.5, '#b3ad9e']], [['residential', 'unclassified', 'road'], 6.5, 0, '#8b8881', [1.7, '#b8b2a5']],
    [['tertiary', 'tertiary_link'], 7.5, 0.5, '#8a8780', [1.3, '#b8b1a0']], [['secondary', 'secondary_link'], 9, 0.8, '#888580', [1.3, '#bab3a2'], middle], [['primary', 'primary_link'], 11, 1, '#85837e', [1.5, '#bcb6a7'], middle],
    [['trunk', 'trunk_link'], 15, 1.2, '#82807c', [1.6, '#beb8aa'], middle], [['motorway', 'motorway_link'], 24, 1.5, '#7f7d7a', [2, '#c0bbae'], { stroke: '#7e9166', metres: 3 }],
].map(([highway, metres, least, stroke, edge, line]) => ({ where: { highway }, metres, least, stroke, edge, line }));
const roads = (lat) => roadRules(lat, ROADS);
const rails = (lat) => byZoom(lat, (m) => (5 / m < 0.4 ? [] : [{ stroke: '#6b6259', width: 5 / m }, ...(m < 1 ? [{ stroke: '#a3a09b', width: 1.6 / m }] : [])]));
const way = (lat) => byZoom(lat, (m) => [{ stroke: '#ffffff', width: Math.max(16 / m, 4.5) }, { stroke: '#d8432b', width: Math.max(11 / m, 3) }]);

/** The way that was found on the map, by the tools that find some: a layer, or null. */
export function wayOf({ route, journey }) {
    if (route.way) return route.way.layer;
    return journey.answer && journey.answer.way ? journey.answer.way.layer : null;
}

/** What can be laid over the ground: [name, words]. */
export function groundsOf(items) {
    const photo = items.some((i) => shown(i) && (i.tiles && i.tiles.type !== 'vector' || i.raster && i.look.bands));
    return [['painted', 'As it grows'], ...(photo ? [['photo', 'Pictures']] : []), ['map', 'The map']];
}

/** { over, background } of the ground, by its name in groundsOf. */
export function overOf(app, name, lat) {
    const items = app.items.filter(shown), found = wayOf(app), last = found ? [{ layer: found, rules: way(lat) }] : [];
    if (name === 'photo') return { over: [...items.filter((i) => i.tiles && i.tiles.type !== 'vector' || i.raster && i.look.bands).map((i) => entryOf(i, true)), ...last] };
    if (name === 'map') return { over: [...items.map((i) => entryOf(i, true)).filter(Boolean), ...last], background: app.background };
    const over = [];
    for (const i of items) {
        if (i.as === 'road') over.push({ layer: i.layer, rules: roads(lat) });
        else if (i.as === 'rail') over.push({ layer: i.layer, rules: rails(lat) });
        else if (['line', 'area', 'place', 'border'].includes(i.as)) over.push(entryOf(i, true));
    }
    return { over: [...over, ...last] };
}

// Names, with what they stand on.
function labelsOf(items) {
    const out = [], places = (item, take) => {
        const { layer } = item, back = layer.crs && layer.crs !== 4326;
        for (let i = 0; i < layer.length; i++) {
            const l = take(layer.properties(i)), p = l && l.text && layer.labelPoint(i), at = p && (back ? bro.geo.transform(p, 4326, layer.crs) : p);
            if (at) out.push({ ...l, at: [at[0], at[1]] });
        }
    };
    for (const i of items) {
        if (i.look.label === '') continue;
        if (i.as === 'city') {
            places(i, (p) => {
                const people = Number(p.people || p.population || p.POP_MAX || 0), rank = p.rank || (people > 100000 ? 1 : people > 10000 ? 2 : 3);
                return { text: p.name || p.NAME || p.Name, kind: ['city', 'town', 'village'][Math.min(3, rank) - 1], rank: 4 - rank + Math.log10(1 + people) / 10 };
            });
        } else if (i.as === 'peak') places(i, (p) => ({ text: p.metres ? `${p.name}\n${p.metres} m` : p.name, kind: 'peak', rank: 1.6 }));
        else if (i.as === 'water') places(i, (p) => (p.name ? { text: p.name, kind: 'water', rank: 1.2 } : null));
    }
    return out.sort((a, b) => b.rank - a.rank).slice(0, 900);
}

/** Options for a Landscape about a place, of the item with the heights and all that is shown. */
export function landOf(app, item, { center, ground, steep, when }) {
    const items = app.items.filter(shown), of = (as) => items.filter((i) => i.as === as && i.layer);
    if (!heights.has(item.raster)) heights.set(item.raster, new Heights(item.raster));
    const osm = (i) => i.layer.columns.some((c) => c.name === 'landuse'), built = of('building')[0], layer = built && (built.layer.crs && built.layer.crs !== 4326 ? bro.geo.transform(built.layer, 4326) : built.layer);
    return {
        heights: heights.get(item.raster), center, steep, when, ...overOf(app, ground, center[1]),
        cover: {
            wood: of('park').map((i) => ({ layer: i.layer, rules: [{ fill: '#ff0000', ...(osm(i) ? { where: WOODED } : {}) }] })),
            built: of('built').map((i) => ({ layer: i.layer })), water: of('water').map((i) => ({ layer: i.layer })), rivers: of('river').map((i) => entryOf(i, true)),
        },
        buildings: layer || (items.some((i) => i.key === 'roads') ? app.houses : null), labels: labelsOf(items),
    };
}
