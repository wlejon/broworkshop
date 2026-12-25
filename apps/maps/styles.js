// styles.js: how things look. A kind of thing (`as`) has a look of its own, as rules
// for bro.geo.view; what is chosen beside a layer changes it.

import { RELIEF } from './country/country.js';

const SANS = 'system-ui, "Segoe UI", sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
const WATER = '#4b83a3';

/** Colours that are told apart, for layers and for classes. */
export const COLOURS = ['#d1603d', '#2f7fb8', '#4f9a55', '#a45aa8', '#d49a26', '#2a9d94', '#c4476f', '#7a6a55', '#6a74c4', '#8aa02c'];
const RISING = ['#fbe3bd', '#f5b975', '#e58649', '#c04e33', '#7c2230'];

/** Colours for heights and other grids, by their names in the list. */
export const RAMPS = { Relief: RELIEF, Land: 'land', Gray: 'gray', Viridis: 'viridis', Heat: 'heat', Green: 'green', Diverging: 'diverging' };

// ---- roads ---------------------------------------------------------------------------

// Zooms from one to the next, and the width of each class in them; 0 is not there.
const BANDS = [0, 7.6, 9.4, 11.2, 13, 15, 30];
const ROADS = [
    { is: ['service', 'track', 'path', 'footway', 'cycleway', 'pedestrian', 'steps', 'living_street'], fill: '#ffffff', casing: '#d9d2c6', widths: [0, 0, 0, 0, 1, 3] },
    { is: ['residential', 'unclassified', 'road'], fill: '#ffffff', casing: '#cfc7ba', widths: [0, 0, 0, 1.3, 2.8, 6] },
    { is: ['tertiary', 'tertiary_link'], fill: '#ffffff', casing: '#bdb3a4', widths: [0, 0, 1.4, 2.6, 4.5, 8] },
    { is: ['secondary', 'secondary_link'], fill: '#fdf3b4', casing: '#b9a45c', widths: [0, 0.8, 2, 3.2, 5.5, 9] },
    { is: ['primary', 'primary_link'], fill: '#fbd98b', casing: '#b98e3c', widths: [0.6, 1.4, 2.6, 4, 6.5, 10] },
    { is: ['trunk', 'trunk_link'], fill: '#f6b26b', casing: '#ad6b2d', widths: [1, 2, 3.2, 4.8, 7.5, 11] },
    { is: ['motorway', 'motorway_link'], fill: '#e8805f', casing: '#9c4530', widths: [1.4, 2.4, 3.8, 5.6, 8.5, 12] },
];

function roads() {
    const out = [];
    for (let b = 0; b + 1 < BANDS.length; b++) {
        const zooms = { minZoom: BANDS[b], maxZoom: BANDS[b + 1] };
        // Every casing lies under every road, so that crossings are open.
        for (const r of ROADS) if (r.widths[b] >= 1.3) out.push({ where: { highway: r.is }, stroke: r.casing, width: r.widths[b] + 1.5, ...zooms });
        for (const r of ROADS) if (r.widths[b]) out.push({ where: { highway: r.is }, stroke: r.widths[b] < 1.3 ? r.casing : r.fill, width: r.widths[b], tint: 'stroke', ...zooms });
    }
    const number = (p) => p.ref || (/^[A-Z]{1,2}\d+$/.test(p.name || '') ? p.name : '');
    const shield = (is, back, from, priority) => ({ where: { highway: is }, label: number, minZoom: from, priority, font: `600 10px ${SANS}`, color: '#ffffff', halo: back, haloWidth: 6 });
    out.push(shield(['motorway'], '#3a6ea5', 8, 45), shield(['trunk', 'primary'], '#3f7d58', 9.4, 35), shield(['secondary'], '#8a7a4a', 11, 25));
    out.push({ where: (p) => p.name && !number(p), label: 'name', minZoom: 14, priority: 5, font: `11px ${SANS}`, color: '#5b554c' });
    return out;
}

// ---- the rest ----------------------------------------------------------------------------

const names = (text, from, to, priority, font, color, more) => ({ label: text, minZoom: from, maxZoom: to, priority, font, color, halo: 'rgba(255,255,255,0.8)', haloWidth: 3, ...more });

function rivers() {
    const out = [];
    // More of them, and wider, as the map is nearer. A river with no size is a middling one.
    for (const [from, to, least, k] of [[0, 7.6, 600, 0.5], [7.6, 9.4, 90, 0.75], [9.4, 11.2, 0, 1], [11.2, 13, 0, 1.6], [13, 30, 0, 2.4]]) {
        out.push({
            where: (p) => !(p.km2 < least), stroke: '#76afd0', tint: 'stroke', minZoom: from, maxZoom: to,
            width: (p) => Math.round(k * Math.min(5, 0.6 + 0.085 * Math.sqrt(p.km2 || 150)) * 4) / 4,
        });
    }
    out.push(names('name', 8.6, 10, 20, `italic 11px ${SERIF}`, WATER, { where: (p) => p.name && !(p.km2 < 350) }));
    out.push(names('name', 10, 30, 12, `italic 12px ${SERIF}`, WATER, { where: (p) => !!p.name }));
    return out;
}

function towns() {
    const people = (p) => Number(p.people || p.population || p.POP_MAX || 0);
    const rank = (p) => p.rank || (people(p) > 100000 ? 1 : people(p) > 10000 ? 2 : 3);
    const name = (p) => p.name || p.NAME || p.Name || '';
    const dot = (is, radius, from, to = 30) => ({ where: (p) => rank(p) === is && !p.capital, fill: is === 3 ? '#6c655c' : '#ffffff', stroke: is === 3 ? '#ffffff' : '#3a352f', width: is === 1 ? 2 : is === 2 ? 1.5 : 0.8, radius, minZoom: from, maxZoom: to, tint: 'fill' });
    const text = (is, from, to, font) => names(name, from, to, (p) => 60 + (4 - is) * 100 + Math.log10(1 + people(p)) * 10, font, '#2b2723', {
        where: (p) => rank(p) === is, radius: 5, fill: 'rgba(0,0,0,0)', spots: ['right', 'left', 'top', 'bottom', 'topRight', 'bottomRight', 'topLeft', 'bottomLeft'], halo: 'rgba(255,255,255,0.88)', haloWidth: 3.5,
    });
    return [
        dot(3, 2, 9.4), dot(2, 3, 7.4), dot(1, 4.2, 5),
        { where: (p) => !!p.capital, fill: '#ffffff', stroke: '#2b2723', width: 1.6, radius: 6 }, { where: (p) => !!p.capital, fill: '#b3402a', radius: 3 },
        text(1, 5, 8.4, `600 13px ${SANS}`), text(1, 8.4, 30, `600 16px ${SANS}`),
        text(2, 7.6, 10, `500 12px ${SANS}`), text(2, 10, 30, `600 14px ${SANS}`),
        text(3, 9.6, 11.4, `11px ${SANS}`), text(3, 11.4, 30, `500 13px ${SANS}`),
    ];
}

const LOOKS = {
    road: { color: '#fbd98b', rules: roads },
    river: { color: '#76afd0', rules: rivers },
    city: { color: '#ffffff', rules: towns },
    park: { color: '#bcd6a0', rules: () => [{ fill: '#bcd6a0', opacity: 0.55, tint: 'fill' }, names('name', 12, 30, 4, `italic 11px ${SANS}`, '#5f7d47')] },
    built: { color: '#e2cfc4', rules: () => [{ fill: '#e2cfc4', tint: 'fill' }, { stroke: '#c9b0a3', width: 0.7, minZoom: 9.4 }] },
    building: { color: '#cdbfb2', rules: () => [{ fill: '#cdbfb2', tint: 'fill', minZoom: 13 }, { stroke: '#ab9c8e', width: 0.6, minZoom: 15 }] },
    water: { color: '#b9d8e8', rules: () => [{ fill: '#b9d8e8', stroke: '#76afd0', width: 0.8, tint: 'fill' }, names('name', 8.6, 30, 30, `italic 12px ${SERIF}`, WATER)] },
    coast: { color: '#5f97b5', rules: () => [{ stroke: '#5f97b5', width: 1.1, tint: 'stroke' }] },
    border: { color: '#96698c', rules: () => [{ stroke: 'rgba(170,120,160,0.22)', width: 5 }, { stroke: '#96698c', width: 1.1, dash: [8, 3, 2, 3], tint: 'stroke' }] },
    rail: { color: '#6d6a68', rules: () => [{ stroke: '#6d6a68', width: 1, minZoom: 7.6, maxZoom: 9.4, tint: 'stroke' }, { stroke: '#6d6a68', width: 2.8, minZoom: 9.4, tint: 'stroke' }, { stroke: '#ffffff', width: 1.4, dash: [7, 7], minZoom: 9.4 }] },
    region: { color: '#7d5a76', rules: () => [names((p) => String(p.name || p.NAME || '').toUpperCase().split('').join('\u200a'), 7.4, 10.4, 55, `600 12px ${SERIF}`, 'rgba(110,75,102,0.85)')] },
    peak: {
        color: '#7a5a3c',
        rules: () => [names((p) => (p.metres ? `${p.name}  ${p.metres}` : p.name), 8.8, 30, 40, `italic 11px ${SANS}`, '#6b4d32', { fill: '#7a5a3c', radius: 2.4, tint: 'fill' })],
    },
    sea: { color: WATER, rules: () => [names('name', 5, 11, 65, `italic 16px ${SERIF}`, WATER, { halo: null })] },
    place: { rules: (c) => [{ fill: c, stroke: '#ffffff', width: 1.3, radius: 4.5, tint: 'fill' }] },
    line: { rules: (c) => [{ stroke: c, width: 2.2, tint: 'stroke' }] },
    area: { rules: (c) => [{ fill: c, opacity: 0.35, tint: 'fill' }, { stroke: c, width: 1.3, tint: 'stroke' }] },
};

/** What a layer is, by its columns and its shapes. */
export function kindOf(layer) {
    const has = (n) => layer.columns.some((c) => c.name === n), type = (layer.length && layer.type(0)) || '';
    if (/Point/.test(type)) return has('people') || has('population') || has('POP_MAX') ? 'city' : 'place';
    if (/Line/.test(type)) return has('highway') ? 'road' : 'line';
    return 'area';
}

export const colourOf = (item) => item.look.color || LOOKS[item.as].color || item.color;

/** The column with what places are called, or undefined. */
export const nameColumn = (layer) => (layer.columns.find((c) => /^(?:name|title|label)$/i.test(c.name)) || {}).name;
// About a point whose colour tells a value: pale ones are seen on a pale ground as well.
const RIM = '#4a3b32';

/** A layer's classes when it is coloured by a column: `of(properties)`, and a `key` of [colour, words]. */
export function classesOf(layer, column) {
    const values = layer.column(column), type = (layer.columns.find((c) => c.name === column) || {}).type;
    if (!values) return null;
    const short = (v) => (Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1000)}k` : String(+v.toPrecision(3)));
    if (type === 'number') {
        const sorted = Array.from(values).filter((v) => v === v).sort((a, b) => a - b);
        if (!sorted.length) return null;
        const cuts = [...new Set([0.2, 0.4, 0.6, 0.8].map((q) => sorted[Math.floor(q * (sorted.length - 1))]))].filter((v) => v > sorted[0]);
        const colour = (k) => RISING[cuts.length ? Math.round(k * (RISING.length - 1) / cuts.length) : 2];
        const edges = [sorted[0], ...cuts, sorted[sorted.length - 1]];
        return {
            of: (p) => (typeof p[column] === 'number' ? colour(cuts.filter((c) => p[column] >= c).length) : '#b5b0a8'),
            key: edges.slice(1).map((v, k) => [colour(k), `${short(edges[k])} – ${short(v)}`]),
        };
    }
    const count = new Map();
    for (const v of values) if (v !== null && v !== undefined) count.set(String(v), (count.get(String(v)) || 0) + 1);
    const top = [...count.keys()].sort((a, b) => count.get(b) - count.get(a)).slice(0, COLOURS.length), colour = new Map(top.map((v, i) => [v, COLOURS[i]]));
    return { of: (p) => colour.get(String(p[column])) || '#b5b0a8', key: [...top.map((v) => [colour.get(v), v]), ...(count.size > top.length ? [['#b5b0a8', 'the rest']] : [])] };
}

// Rules for a tileset: known names get their look, the rest thin lines.
function tileRules(item) {
    const by = [
        [/water_?way|river|stream/i, { stroke: '#76afd0', width: 1.2 }], [/water|ocean|sea|lake/i, { fill: '#b9d8e8' }], [/land_?use|park|wood|forest|green|land_?cover|nature/i, { fill: '#cfe0b8', opacity: 0.6 }],
        [/^earth$|^land$/i, { fill: '#f6f2e8' }], [/build/i, { fill: '#cdbfb2', minZoom: 13 }], [/bound|admin/i, { stroke: '#96698c', width: 1, dash: [6, 3] }],
        [/label|_name|poi|place|town|city/i, null], [/road|street|transport|highway/i, { stroke: '#c9a25c', width: 1.6 }],
    ];
    const rank = (n) => by.findIndex(([re]) => re.test(n)), out = [];
    const order = { 3: 0, 2: 1, 1: 2, 0: 3, 4: 4, 5: 5, 7: 6, '-1': 7, 6: 8 };
    for (const source of item.sources.slice().sort((a, b) => order[rank(a)] - order[rank(b)])) {
        const k = rank(source), look = k < 0 ? { stroke: item.color, width: 1, radius: 2.5 } : by[k][1];
        if (look) out.push({ source, ...look });
        if (k === 6) out.push({ source, label: (p) => p.name || p['name:en'] || '', priority: (p) => Number(p.population || p.population_rank || 0) || 0, font: `12px ${SANS}`, color: '#2b2723' });
    }
    return out;
}

/** An item as an entry for bro.geo.view. `plain` is for a drape: no names and no shading. */
export function entryOf(item, plain) {
    const { look } = item, visible = look.visible !== false;
    if (item.tiles) return { tiles: item.tiles, rules: item.tiles.type === 'vector' ? tileRules(item) : [], opacity: look.opacity, visible };
    if (item.raster) {
        const color = look.bands ? { bands: look.bands } : look.ramp ? { ramp: RAMPS[look.ramp] } : {};
        if (plain && !look.bands && !look.ramp) return null;
        return { raster: item.raster, ...color, hillshade: look.shade && !plain ? true : undefined, opacity: look.opacity, visible };
    }
    const classes = item.classes = look.by ? classesOf(item.layer, look.by) : null, paint = classes ? classes.of : look.color, grow = look.width;
    const rules = [];
    for (const given of LOOKS[item.as].rules(item.color)) {
        const { tint, ...r } = given;
        if (r.label && (look.label !== undefined || plain)) {
            if (!r.fill || plain && item.as !== 'peak') continue;
            delete r.label;
        }
        if (tint && paint) r[tint] = paint;
        if (classes && item.as === 'place') r.stroke = RIM;
        if (grow !== 1) for (const k of ['width', 'radius']) if (r[k]) r[k] = typeof r[k] === 'function' ? ((f) => (p, i) => f(p, i) * grow)(r[k]) : r[k] * grow;
        if (look.opacity !== 1) r.opacity = (r.opacity === undefined ? 1 : r.opacity) * look.opacity;
        rules.push(r);
    }
    const label = look.label === undefined && item.as === 'place' ? nameColumn(item.layer) : look.label;
    if (label && !plain) {
        const point = /Point/.test(item.layer.type(0) || '');
        rules.push(names(label, 0, 30, 50, `12px ${SANS}`, '#2b2723', point ? { fill: 'rgba(0,0,0,0)', radius: 5 } : {}));
    }
    return { layer: item.layer, rules, visible };
}

/**
 * An item as layers of a printed map (bro.geo.map) at a scale, none for what that does not show. One that is coloured by a column
 * is a layer for each class, so that the sheet's key has them; `named` puts its name there otherwise.
 */
export function printed(item, scale, named = false) {
    const one = sheetLayer(item, scale), classes = one && item.layer && item.look.by && classesOf(item.layer, item.look.by);
    if (!one) return [];
    if (!classes || one.where) return [named && item.layer ? { ...one, title: item.name } : one];
    const colours = new Set(classes.key.map(([c]) => c)), tint = one.as === 'route' ? 'stroke' : 'fill';
    return [
        ...(item.layer.length ? [{ ...one, [tint]: '#b5b0a8', where: (p) => !colours.has(classes.of(p)) }] : []),
        ...classes.key.map(([c, words]) => ({ ...one, [tint]: c, title: `${item.look.by} ${words}`, where: (p) => classes.of(p) === c })),
    ];
}
function sheetLayer(item, scale) {
    const { look } = item, { layer } = item;
    if (look.visible === false || item.tiles) return null;
    if (item.raster) return { raster: item.raster, ...(look.bands ? { bands: look.bands } : look.ramp ? { ramp: RAMPS[look.ramp] } : {}), hillshade: look.shade || undefined, opacity: look.opacity };
    const paint = look.by ? (classesOf(layer, look.by) || {}).of : look.color, line = /Line/.test(layer.type(0) || '');
    const out = { data: layer, opacity: look.opacity };
    if (paint) out[line ? 'stroke' : 'fill'] = paint;
    if (look.label !== undefined) out.label = look.label || false;
    const more = {
        road: () => ({ as: 'road', where: { highway: ROADS.filter((r, k) => k > (scale > 3e6 ? 3 : scale > 1.2e6 ? 2 : scale > 120000 ? 1 : scale > 40000 ? 0 : -1)).flatMap((r) => r.is) } }),
        river: () => ({ as: 'river', where: (p) => !(p.km2 < scale / 12000), width: (p) => Math.round(Math.min(3.5, 0.5 + 0.06 * Math.sqrt(p.km2 || 150)) * look.width * 4) / 4 }),
        city: () => ({ as: 'city', where: (p) => !p.rank || p.rank <= (scale > 3e6 ? 1 : scale > 1.3e6 ? 2 : 3), priority: layer.columns.some((c) => c.name === 'people') ? 'people' : layer.columns.some((c) => c.name === 'population') ? 'population' : 0 }),
        building: () => (scale > 40000 ? null : { as: 'built', fill: paint || '#cdbfb2' }),
        region: () => ({ as: 'region', stroke: undefined, width: 0 }),
        peak: () => ({ as: 'place', fill: paint || '#7a5a3c', radius: 1.8, label: look.label === undefined ? (p) => `${p.name}${p.metres ? ` ${p.metres}` : ''}` : look.label, textSize: 9, rank: 1 }),
        sea: () => ({ as: 'place', fill: 'rgba(0,0,0,0)', stroke: undefined, radius: 0.1, label: look.label === undefined ? 'name' : look.label, color: WATER, halo: null, textSize: 14, rank: 4 }),
        place: () => ({ as: 'place', fill: paint || item.color, radius: 3 * look.width, stroke: look.by ? RIM : '#ffffff', label: look.label === undefined ? nameColumn(layer) || false : look.label }),
        line: () => ({ as: 'route', stroke: paint || item.color, width: 1.8 * look.width }),
        area: () => ({ as: 'area', fill: paint || `${item.color}55`, stroke: look.color || item.color }),
    }[item.as];
    const special = more ? more() : { as: item.as };
    return special && { ...out, ...special };
}
