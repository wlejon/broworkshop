// changes.js: what is drawn into a place, as data: new paths, trees, closed streets,
// buildings and things. `applied` gives the layers a Place is made of with them in it.

import { KINDS } from '/lib/place/index.js';

const SNAP = 12;            // metres from which a new path joins a street
const SAME = 0.5;           // metres within which two points are one
const TREE = 8;             // metres from one new tree to the next
const RAD = Math.PI / 180, DEGREE = 111195;
/** Decimals of a degree with which nothing moves: a house that is a hair to the side can be over a limit, and look like the work of a change. */
export const EXACT = 15;

/** The tags of things that can be put somewhere. */
export const TAGS = {
    bench: { amenity: 'bench' }, park: { leisure: 'park' }, stop: { highway: 'bus_stop' }, crossing: { highway: 'crossing', crossing: 'zebra' }, playground: { leisure: 'playground' }, food: { shop: 'supermarket' }, bakery: { shop: 'bakery' }, school: { amenity: 'school' },
    kindergarten: { amenity: 'kindergarten' }, doctor: { amenity: 'doctors' }, pharmacy: { amenity: 'pharmacy' }, cafe: { amenity: 'cafe' }, library: { amenity: 'library' }, sport: { leisure: 'pitch' }, post: { amenity: 'post_office' },
};
export const oneOf = (kind) => ({ stop: 'a bus stop', cafe: 'a café', library: 'a library', post: 'a post office', sport: 'a pitch' })[kind] || KINDS[kind].one;

const said = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const lengthOf = (line) => line.reduce((m, p, i) => (i ? m + bro.geo.distance(line[i - 1], p) : 0), 0);
/** A change in a few words, for the list. */
export function titleOf(c) {
    if (c.kind === 'path') return `New path, ${said(lengthOf(c.line))}`;
    if (c.kind === 'trees') { const n = treesOn(c).length; return n === 1 ? 'A new tree' : `${n} new trees`; }
    if (c.kind === 'slow') return `${c.name || 'A street without a name'}: ${c.speed} km/h`;
    if (c.kind === 'close') return `${c.name || 'A street without a name'} closed to ${c.to === 'cars' ? 'cars' : 'all'}, ${said(c.segments.reduce((m, s) => m + bro.geo.distance(...s), 0))}`;
    if (c.kind === 'building') return `${c.name.charAt(0).toUpperCase() + c.name.slice(1)}, ${c.high} m high`;
    return `New: ${oneOf(c.what)}`;
}

// ---- metres about a place --------------------------------------------------------------------

function plane([lon, lat]) {
    const kx = DEGREE * Math.cos(lat * RAD);
    return { to: ([a, b]) => [(a - lon) * kx, (b - lat) * DEGREE], from: ([x, y]) => [lon + x / kx, lat + y / DEGREE] };
}
// The nearest point to p on a line from a to b: [how far along it (0 to 1), metres away, the point].
function onSegment(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d2 = dx * dx + dy * dy, t = d2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / d2)) : 0, q = [a[0] + dx * t, a[1] + dy * t];
    return [t, Math.hypot(q[0] - p[0], q[1] - p[1]), q];
}

/** The outline of a building: `wide` metres along `turn` (degrees clockwise from north) and `deep` across it. */
export function outlineOf({ at, wide, deep, turn = 90 }) {
    const { from } = plane(at), u = [Math.sin(turn * RAD), Math.cos(turn * RAD)], v = [u[1], -u[0]];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([s, t]) => from([(u[0] * s * wide + v[0] * t * deep) / 2, (u[1] * s * wide + v[1] * t * deep) / 2]));
}
/** Where the trees of a row stand; with `aside` on both sides of its line, so many metres off it; with `count` so many. */
export function treesOn({ line, aside = 0, count = 0 }) {
    const { to, from } = plane(line[0]), out = [];
    // So many of them are spread over all of it.
    const gap = count ? Math.max(0.5, lengthOf(line) * (aside ? 2 : 1) / count) : TREE;
    let left = gap / 2;
    for (let i = 1; i < line.length; i++) {
        const a = to(line[i - 1]), b = to(line[i]), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!long) continue;
        const dx = (b[0] - a[0]) / long, dy = (b[1] - a[1]) / long;
        for (; left <= long; left += gap) for (const s of aside ? [-aside, aside] : [0]) out.push(from([a[0] + dx * left - dy * s, a[1] + dy * left + dx * s]));
        left -= long;
    }
    return count ? out.slice(0, count) : out;
}

// ---- streets as lines ---------------------------------------------------------------------------

const known = new WeakMap();
/** The streets of a layer as [{ tags, line }]. Kept. */
export function linesOf(layer) {
    if (!known.has(layer)) {
        known.set(layer, layer.toGeoJSON({ digits: EXACT }).features.flatMap(({ geometry: g, properties }) => {
            if (!g || !properties || !properties.highway) return [];
            const tags = Object.fromEntries(Object.entries(properties).filter(([, v]) => v !== null));
            return (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []).filter((l) => l.length > 1).map((l) => ({ tags, line: l.map(([a, b]) => [a, b]) }));
        }));
    }
    return known.get(layer);
}
const keyOf = ([a, b]) => `${Math.round(a * 1e7)},${Math.round(b * 1e7)}`;
const layerOf = (features) => bro.geo.from({ type: 'FeatureCollection', features });
const feature = (type, coordinates, properties) => ({ type: 'Feature', properties, geometry: { type, coordinates } });

const crossed = new WeakMap();
// Every segment of the lines, and by each point the segments that end there. Kept.
function crossingsOf(lines) {
    if (!crossed.has(lines)) {
        const meet = new Map(), segs = [];
        lines.forEach(({ line }, f) => {
            for (let i = 1; i < line.length; i++) {
                const seg = { f, i };
                segs.push(seg);
                for (const p of [line[i - 1], line[i]]) { const k = keyOf(p); if (meet.has(k)) meet.get(k).push(seg); else meet.set(k, [seg]); }
            }
        });
        crossed.set(lines, { meet, segs });
    }
    return crossed.get(lines);
}

/**
 * The stretch of street at a place, from one crossing to the next, or all of a street by its
 * name: { segments: [[from, to]], name }, or null when there is none within 25 m.
 */
export function stretch(layer, at, name) {
    const lines = linesOf(layer);
    if (name) {
        const segments = lines.filter((l) => l.tags.name === name).flatMap((l) => l.line.slice(1).map((p, i) => [l.line[i], p]));
        return segments.length ? { segments, name } : null;
    }
    const { to } = plane(at), { meet, segs } = crossingsOf(lines);
    let best = null;
    for (const seg of segs) {
        const { line } = lines[seg.f], a = line[seg.i - 1], b = line[seg.i];
        // Farther off than some 100 m to one side, both ends: not worth a sum.
        if ((a[1] - at[1] > 1e-3 && b[1] - at[1] > 1e-3) || (at[1] - a[1] > 1e-3 && at[1] - b[1] > 1e-3)) continue;
        const [, away] = onSegment([0, 0], to(a), to(b));
        if (away < 25 && (!best || away < best.away)) best = { ...seg, away, seg };
    }
    if (!best) return null;
    const ends = ({ f, i }) => [lines[f].line[i - 1], lines[f].line[i]], out = new Set([best.seg]), street = lines[best.f].tags.name || '';
    for (const end of ends(best.seg)) {
        for (let k = keyOf(end), was = best.seg; ;) {
            const here = meet.get(k), next = here.length === 2 ? here.find((s) => s !== was) : null;
            if (!next || out.has(next) || (lines[next.f].tags.name || '') !== street) break;
            out.add(next);
            k = ends(next).map(keyOf).find((q) => q !== k) || k;
            was = next;
        }
    }
    return { segments: [...out].map(ends), name: street };
}

/** Whether changes close all of a stretch already, to cars or to all. */
export function isClosed(changes, { segments }, to) {
    const key = (s) => s.map(keyOf).sort().join(), shut = new Set(changes.filter((c) => c.kind === 'close' && (c.to === 'all' || c.to === to)).flatMap((c) => c.segments.map(key)));
    return segments.every((s) => shut.has(key(s)));
}

/** A change that was given as data, made whole; `layer` are the streets there are. Throws when something in it is missing. */
export function changeOf(c, layer) {
    const spot = (p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite), need = (ok, words) => { if (!ok) throw new TypeError(`A change of the kind '${c.kind}' needs ${words}`); };
    if (c.kind === 'path' || c.kind === 'trees') need(Array.isArray(c.line) && c.line.length > 1 && c.line.every(spot), '`line`, two places [lon, lat] or more');
    else if (c.kind === 'close') {
        if (c.segments) return { to: 'cars', name: '', ...c };
        need(spot(c.at) || c.name, '`at`, a place [lon, lat] on a street, or its `name`');
        const run = stretch(layer, c.at || [0, 0], c.name);
        if (!run) throw new RangeError(c.name ? `There is no street named ${c.name}` : 'There is no street within 25 m of there');
        return { kind: 'close', to: c.to === 'all' ? 'all' : 'cars', ...run };
    } else if (c.kind === 'slow') {
        need(c.speed > 0, '`speed`, km/h');
        if (c.segments) return { name: '', ...c };
        need(spot(c.at) || c.name, '`at`, a place [lon, lat] on a street, or its `name`');
        const run = stretch(layer, c.at || [0, 0], c.name);
        if (!run) throw new RangeError(c.name ? `There is no street named ${c.name}` : 'There is no street within 25 m of there');
        return { kind: 'slow', speed: c.speed, ...run };
    } else if (c.kind === 'building') {
        need(spot(c.at) && c.high > 0, '`at`, a place [lon, lat], and `high`, its metres');
        return { wide: 18, deep: 18, turn: 90, name: 'the new building', ...c };
    } else if (c.kind === 'thing') need(spot(c.at) && TAGS[c.what], `\`at\`, a place [lon, lat], and \`what\`, one of ${Object.keys(TAGS).join(', ')}`);
    else throw new TypeError(`'${c.kind}' is no kind of change; there are path, trees, close, slow, building and thing`);
    return { ...c };
}

// ---- putting them in --------------------------------------------------------------------------------

// A new path joins the streets it begins, ends or bends at, and those that it crosses.
function joined(lines, given) {
    const { to, from } = plane(given[0]), box = given.map(to), reach = Math.max(...box.map((p) => Math.hypot(...p))) + 100, put = new Map(), flat = lines.map(({ line }) => line.map(to));
    // A point on a street gets a vertex there, or is moved to the one beside it.
    const join = (f, i, t) => {
        const a = flat[f][i - 1], b = flat[f][i], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (t * long < SAME) return lines[f].line[i - 1];
        if ((1 - t) * long < SAME) return lines[f].line[i];
        const p = from([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        if (!put.has(f)) put.set(f, []);
        put.get(f).push({ i, t, p });
        return p;
    };
    const near = [];
    flat.forEach((line, f) => {
        if (/^motorway/.test(lines[f].tags.highway)) return;
        for (let i = 1; i < line.length; i++) if (onSegment([0, 0], line[i - 1], line[i])[1] < reach) near.push([f, i, line[i - 1], line[i]]);
    });
    let meets = 0;
    const points = given.map((g) => {
        const p = to(g);
        let best = null;
        for (const [f, i, a, b] of near) {
            const [t, away] = onSegment(p, a, b);
            if (away < SNAP && (!best || away < best.away)) best = { f, i, t, away };
        }
        if (!best) return g;
        meets++;
        return join(best.f, best.i, best.t);
    });
    const out = [points[0]];
    for (let k = 1; k < points.length; k++) {
        const a = to(points[k - 1]), b = to(points[k]), dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy), over = [];
        for (const [f, i, c, d] of near) {
            const { tags } = lines[f];
            if (tags.bridge && tags.bridge !== 'no' || tags.tunnel && tags.tunnel !== 'no') continue;
            const ex = d[0] - c[0], ey = d[1] - c[1], cross = dx * ey - dy * ex;
            if (Math.abs(cross) < 1e-9) continue;
            const u = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / cross, t = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / cross;
            if (u * long < SAME || (1 - u) * long < SAME || t < 0 || t > 1) continue;
            over.push([u, join(f, i, t)]);
        }
        meets += over.length;
        for (const [, p] of over.sort((p, q) => p[0] - q[0])) out.push(p);
        out.push(points[k]);
    }
    const next = lines.map((l, f) => {
        if (!put.has(f)) return l;
        const line = [];
        l.line.forEach((p, i) => {
            for (const e of put.get(f).filter((q) => q.i === i).sort((q, r) => q.t - r.t)) line.push(e.p);
            line.push(p);
        });
        return { tags: l.tags, line };
    });
    return { lines: next, path: out.filter((p, i) => !i || keyOf(p) !== keyOf(out[i - 1])), meets };
}

const CARS = ['maxspeed', 'traffic', 'aadt', 'AADT', 'dtv', 'lorries', 'lanes', 'sidewalk', 'sidewalk:both', 'sidewalk:left', 'sidewalk:right'];
function closedTags(tags, to) {
    if (to !== 'cars') return { ...tags, access: 'no', foot: 'no', traffic: 0 };
    return { ...Object.fromEntries(Object.entries(tags).filter(([k]) => !CARS.includes(k))), highway: 'pedestrian', foot: 'yes' };
}
// A street with other tags on some of its segments, as `tagsOf(tags)` gives them, in pieces that are alike all along.
function retagged(lines, segments, tagsOf) {
    const { to } = plane(segments[0][0]), shut = segments.map((s) => s.map(to));
    return lines.flatMap((l) => {
        const at = l.line.map(to), is = [];
        for (let i = 1; i < at.length; i++) {
            const m = [(at[i - 1][0] + at[i][0]) / 2, (at[i - 1][1] + at[i][1]) / 2];
            is.push(shut.some(([a, b]) => onSegment(m, a, b)[1] < 0.3));
        }
        if (!is.includes(true)) return [l];
        const out = [];
        for (let i = 0, start = 0; i < is.length; i++) {
            if (i + 1 < is.length && is[i + 1] === is[i]) continue;
            out.push({ tags: is[i] ? tagsOf(l.tags) : l.tags, line: l.line.slice(start, i + 2) });
            start = i + 1;
        }
        return out;
    });
}

/** The layers of `parts` with the changes in them, and `notes` on what they leave open. */
export function applied(parts, changes) {
    const out = { ...parts, notes: [] }, buildings = [], things = [];
    let lines = null;
    const streets = () => lines || (lines = linesOf(parts.streets));
    for (const c of changes) {
        if (c.kind === 'path') {
            const { lines: next, path, meets } = joined(streets(), c.line);
            lines = [...next, { tags: { highway: 'footway', surface: 'paving_stones', name: c.name || '', added: c.id }, line: path }];
            if (!meets) out.notes.push('The new path meets no street, so nobody comes to it.');
            else if (meets < 2) out.notes.push('The new path meets a street at one end only, so it leads nowhere.');
            out.notes.push('A new path is taken as firm, and as steep as the ground is there.');
        } else if (c.kind === 'trees') {
            const stand = treesOn(c), free = parts.buildings ? stand.filter((p) => !bro.geo.at(parts.buildings, p).length) : stand;
            things.push(...free.map((p) => feature('Point', p, { natural: 'tree', height: 10, diameter_crown: 8, added: c.id })));
            out.notes.push(`New trees are taken as full grown, 10 m high; that is 20 to 40 years after planting.${free.length < stand.length ? ` ${stand.length - free.length} would stand in a house and are left out.` : ''}`);
        } else if (c.kind === 'building') buildings.push(feature('Polygon', [outlineOf(c)], { building: 'commercial', height: c.high, name: c.name, 'roof:shape': 'flat', added: c.id }));
        else if (c.kind === 'thing') things.push(feature('Point', c.at, { ...TAGS[c.what], name: c.name || '', added: c.id }));
    }
    const shut = changes.filter((c) => c.kind === 'close');
    for (const c of changes) if (c.kind === 'slow') lines = retagged(streets(), c.segments, (tags) => ({ ...tags, maxspeed: String(c.speed) }));
    if (changes.some((c) => c.kind === 'slow')) out.notes.push('Cars are taken to keep to the new speed, and to be as many as before.');
    for (const c of shut) lines = retagged(streets(), c.segments, (tags) => closedTags(tags, c.to));
    if (shut.length) out.notes.push('Where the cars of a closed street go instead is not reckoned; other streets may become louder.');
    if (lines) out.streets = layerOf(lines.map((l) => feature('LineString', l.line, l.tags)));
    if (buildings.length) out.buildings = added(parts.buildings, buildings);
    if (things.length) out.things = added(parts.things, things);
    out.notes = [...new Set(out.notes)];
    return out;
}
const added = (layer, features) => layerOf([...(layer ? layer.toGeoJSON({ digits: EXACT }).features : []),...features]);
