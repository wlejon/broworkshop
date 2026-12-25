// looks.js: a place and an answer's drawing as layers for bro.geo.view, which moves and
// zooms, and the key to them. lib/place gives layers as bro.geo.map takes them.

import { byZoom, roadRules } from '/lib/terrain3d/strokes.js';
import { outlineOf, treesOn } from './changes.js';

const SANS = 'system-ui, "Segoe UI", sans-serif';
// Zooms from one to the next, and how much wider than on paper lines and dots are in them.
const BANDS = [[0, 14, 0.75], [14, 15.2, 0.9], [15.2, 16.4, 1.15], [16.4, 17.6, 1.7], [17.6, 30, 2.5]];
export const LAND = '#f6f4ee';

const by = (v, k) => (typeof v === 'function' ? (p, i) => v(p, i) * k : v * k);
const near = (rule) => BANDS.map(([minZoom, maxZoom, k]) => ({ ...rule, minZoom, maxZoom, ...(rule.width === undefined ? {} : { width: by(rule.width, k) }), ...(rule.radius === undefined ? {} : { radius: by(rule.radius, Math.sqrt(k)) }) }));

// ---- the town ------------------------------------------------------------------------------

const edge = [0.8, '#c9c1b3'], street = (highway, metres, least) => ({ where: { highway: highway.flatMap((h) => [h, `${h}_link`]) }, metres, least, stroke: '#ffffff', edge });
/** Streets as wide as they are, in metres, the least first. */
export const STREETS = [
    street(['living_street', 'service', 'road'], 4.5, 1.4), street(['residential', 'unclassified', 'busway'], 6.5, 1.9), street(['tertiary'], 8, 2.3), street(['secondary'], 9, 2.6), street(['primary'], 11, 3), street(['trunk', 'motorway'], 15, 3.6),
];
const PATHS = { where: { cars: 0 }, stroke: '#bdb29c', width: 1.1 };

/** What lies under every answer: [below what an answer paints on the ground, above that, the names but for those an answer says]. */
export function groundOf(here) {
    const { parks, woods, waters, streets, named, houses } = here.base, lat = here.middle[1], below = [], above = [];
    if (parks) below.push({ layer: parks, rules: [{ fill: '#d3e3c0' }] });
    if (woods) below.push({ layer: woods, rules: [{ fill: '#bdd4a4' }] });
    if (waters) below.push({ layer: waters, rules: [{ fill: '#b5d5e6', stroke: '#7fb2cd', width: 0.8 }] });
    above.push({ layer: streets, rules: [...near(PATHS), ...roadRules(lat, STREETS)] });
    if (houses) above.push({ layer: houses, rules: [{ fill: '#a39784', stroke: '#7d705f', width: 1.2, maxZoom: 16.2 }, { fill: '#b3a794', stroke: '#7d705f', width: 0.9, minZoom: 16.2 }] });
    if (here.trees.length) above.push({ layer: here.points(here.trees), rules: byZoom(lat, (m) => (m > 6 ? [] : [{ fill: '#7da05f', opacity: 0.75, radius: Math.max(1.2, 3.6 / m) }])) });
    return [below, above, (said) => namesOf(here, named, said)];
}
// The names of streets, and of what is there from near by.
function namesOf(here, named, said = []) {
    // What an answer names is not named twice.
    const free = (t) => t.name && !said.some((s) => s.toLowerCase().startsWith(t.name.toLowerCase()));
    const out = [], things = here.things.filter((t) => free(t) && t.kinds.length), towers = here.buildings.filter((b) => free(b) && !things.some((t) => t.name === b.name));
    // Where there are many names, those of long streets come first, and those of things from close by.
    const street = { label: 'name', priority: 20, font: `500 12px ${SANS}`, color: '#4f493f', haloWidth: 3.5 }, from = (n) => (n > 150 ? 17 : n > 40 ? 16 : 15);
    if (named) {
        const metres = named.lineLength(), order = [...metres].sort((a, b) => b - a), least = order[Math.min(40, order.length) - 1], long = [], short = [];
        metres.forEach((m, i) => (m >= least ? long : short).push(i));
        out.push({ layer: named.take(long), rules: [{ ...street, minZoom: 14.4 }] });
        if (short.length) out.push({ layer: named.take(short), rules: [{ ...street, minZoom: from(short.length) - 0.4, priority: 18 }] });
    }
    if (things.length || towers.length) {
        const minZoom = from(things.length + towers.length);
        out.push({ layer: here.points([...things, ...towers], (t) => ({ name: t.name })), rules: [{ fill: '#6d6254', stroke: '#ffffff', width: 1, radius: 3, minZoom }, { fill: 'rgba(0,0,0,0)', radius: 4, label: 'name', minZoom, priority: 10, font: `12px ${SANS}`, color: '#6d6254' }] });
    }
    return out;
}

// ---- an answer --------------------------------------------------------------------------------

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mixed(ramp, t) {
    const u = t * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(u)), f = u - i, a = hex(ramp[i]), b = hex(ramp[i + 1]);
    return `#${a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('')}`;
}
const coloursOf = ({ classes, ramp }) => Array.from({ length: classes.length + 1 }, (_, k) => (classes.length ? mixed(ramp, k / classes.length) : ramp[0]));
const isPoint = (l) => /Point/.test(l.data.type(0) || ''), isLine = (l) => /Line/.test(l.data.type(0) || '');

/** One layer of a drawing as a layer of the view. `metres` as a function from a layer's width to metres makes lines as wide on the ground. */
export function entryOf(l, { lat, metres } = {}) {
    if (l.raster) return { raster: l.raster, ramp: l.ramp, range: l.range, steps: l.steps, opacity: l.opacity };
    let paint = null;
    if (l.value) {
        const colours = coloursOf(l), { classes, value } = l;
        paint = (p) => colours[classes.filter((c) => p[value] >= c).length];
    }
    const base = { ...(l.where ? { where: l.where } : {}), ...(l.opacity === undefined ? {} : { opacity: l.opacity }) };
    if (isPoint(l) && metres) {
        // On the ground in 3D: wide enough to be seen around a house.
        return { layer: l.data, rules: byZoom(lat, (m) => (m > 8 ? [] : [{ ...base, fill: paint || l.fill || '#b3402a', stroke: '#ffffff', width: 1 / m, radius: 9 / m }])) };
    }
    if (isPoint(l)) {
        const rules = near({ ...base, fill: paint || l.fill || '#b3402a', stroke: l.stroke === undefined ? '#ffffff' : l.stroke || undefined, width: l.width ?? 1.2, radius: l.radius ?? 4.5 });
        if (l.label) rules.push({ ...base, fill: 'rgba(0,0,0,0)', radius: (typeof l.radius === 'number' ? l.radius : 4.5) + 2, label: l.label, priority: 60, font: `600 ${l.textSize || 13}px ${SANS}`, color: '#1f1b17', haloWidth: 4 });
        return { layer: l.data, rules };
    }
    if (isLine(l)) {
        const stroke = paint || l.stroke || '#b3402a', width = l.width ?? 3;
        if (metres) return { layer: l.data, rules: byZoom(lat, (m) => [{ ...base, stroke, width: (p, i) => Math.max(2.2, metres(typeof width === 'function' ? width(p, i) : width) / m), ...(l.dash ? { dash: l.dash.map((d) => d * 1.5 / m) } : {}) }]) };
        return { layer: l.data, rules: [...(l.casing === null || l.casing === undefined && l.dash ? [] : near({ ...base, stroke: '#ffffff', width: by(width, 1.6) })), ...near({ ...base, stroke, width, ...(l.dash ? { dash: l.dash } : {}) })] };
    }
    return { layer: l.data, rules: [{ ...base, fill: paint || l.fill || undefined, stroke: l.stroke || undefined, width: l.width ?? 1 }] };
}

/** All layers for the view: the town, and an answer's drawing in it. */
export function layersOf(here, drawing) {
    const [below, above, names] = here.looks || (here.looks = groundOf(here)), { under = [], layers = [] } = drawing || {};
    const said = layers.filter((l) => l.label).flatMap((l) => Array.from({ length: l.data.length }, (_, i) => String(l.data.get(i, l.label))));
    // Where it is reckoned from there is a pin.
    const own = layers.filter((l) => !(l.label && l.data.length === 1 && l.data.get(0, l.label) === 'from here'));
    return [...below, ...under.map((l) => entryOf(l)), ...above, ...own.map((l) => entryOf(l)), ...names(said)];
}

// ---- what was changed ----------------------------------------------------------------------------------

const collected = (type, shapes) => bro.geo.from({ type: 'FeatureCollection', features: shapes.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type, coordinates } })) });
/** What changes put into a place, as layers of a drawing. */
export function changeLayers(changes) {
    const of = (kind) => changes.filter((c) => c.kind === kind), out = [], put = (type, shapes, look) => { if (shapes.length) out.push({ data: collected(type, shapes), label: false, detail: 0, ...look }); };
    put('LineString', of('close').flatMap((c) => c.segments), { as: 'route', stroke: '#8a2233', width: 2.6, dash: [2, 5], casing: null, title: 'Closed' });
    put('LineString', of('slow').flatMap((c) => c.segments), { as: 'route', stroke: '#b0701c', width: 2.6, dash: [2, 5], casing: null, title: 'Slower' });
    put('LineString', of('path').map((c) => c.line), { as: 'route', stroke: '#b3402a', width: 2.6, dash: [7, 4], casing: null, title: 'New path' });
    put('Polygon', of('building').map((c) => [outlineOf(c)]), { as: 'area', fill: '#b3402a', stroke: '#7a2417', width: 1, smallest: 0, title: 'New building' });
    put('Point', of('trees').flatMap((c) => treesOn(c)), { as: 'place', fill: '#4f8a3a', stroke: '#ffffff', width: 0.6, radius: 2.6, title: 'New tree' });
    put('Point', of('thing').map((c) => c.at), { as: 'place', fill: '#b3402a', radius: 5, title: 'New here' });
    return out;
}

// ---- the key ----------------------------------------------------------------------------------------

const round = (v) => (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10);
/** What the colours mean: [{ title, kind: 'line' | 'dot' | 'area', color, dash }], or for numbers { title, steps: [[colour, words]] }. */
export function keyOf(drawing) {
    const out = [];
    for (const l of [...(drawing.under || []), ...(drawing.layers || [])]) {
        if (!l.title) continue;
        if (l.raster) {
            const [low, high] = l.range, stepped = l.steps, ramp = Array.isArray(l.ramp[0]) ? l.ramp : l.ramp.map((c, i) => [low + (high - low) * i / (l.ramp.length - 1), c]);
            out.push({ title: l.unit ? `${l.title}, ${l.unit}` : l.title, kind: 'area', steps: ramp.map(([v, c], i) => [c, stepped ? (i + 1 < ramp.length ? `${v} to ${ramp[i + 1][0]}` : `over ${v}`) : String(round(v))]).filter(([c]) => !/^#.{6}00$/.test(c)) });
        } else if (l.value) {
            const c = l.classes, words = (k) => (!c.length ? '' : k === 0 ? `under ${c[0]}` : k === c.length ? `${c[k - 1]} and more` : `${c[k - 1]} to ${c[k]}`);
            out.push({ title: l.title, kind: isPoint(l) ? 'dot' : 'line', steps: coloursOf(l).map((v, k) => [v, words(k)]) });
        } else {
            out.push({ title: l.title, kind: isPoint(l) ? 'dot' : isLine(l) ? 'line' : 'area', color: (isPoint(l) || !isLine(l)) && l.fill || l.stroke, rim: isPoint(l) ? l.stroke : isLine(l) ? null : l.stroke, dash: !!l.dash });
        }
    }
    return out;
}
