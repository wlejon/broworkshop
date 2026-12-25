// light.js: the sun in a garden: how long it shines on a place past the house, hedges and trees, and what trees take
// from the windows as they grow. For a clear sky, by the sun's mean time.

import { sunAt } from '/lib/terrain3d/sun.js';
import { add, centroidOf, cross, dot, edgesOf, mid, RAD, sub } from '../plane.js';
import { HEDGES, hedgeAt, lookOf, northern, sizeAt, TREES } from './plants.js';

const DAYS = new Map();
/** The sun over a building in the course of a day: [{ hour, d, rise }], d to it on the plan, `rise` metres up to a metre along. */
export function sunsOf(building, day, step = 0.5) {
    const { place, north } = building.site, key = `${day}|${place}|${north}|${step}`;
    if (!DAYS.has(key)) {
        const noon = Date.parse(`${day}T00:00:00Z`), out = [];
        for (let hour = 3 + step / 2; hour < 22; hour += step) { const { azimuth, altitude } = sunAt(noon + (hour - place[0] / 15) * 3600000, place); if (altitude > 5) { const a = (azimuth - north) * RAD; out.push({ hour, d: [Math.sin(a), Math.cos(a)], rise: Math.tan(altitude * RAD) }); } }
        if (DAYS.size > 60) DAYS.clear();
        DAYS.set(key, out);
    }
    return DAYS.get(key);
}
/** The 21st of a month. */
export const dayOf = (month) => `2026-${String(month).padStart(2, '0')}-21`;

// How far along a ray from p a line from a to b is met, or null.
function hit(p, d, a, b) { const e = sub(b, a), k = cross(d, e); if (Math.abs(k) < 1e-9) return null; const q = sub(a, p), s = cross(q, e) / k, t = cross(q, d) / k; return s > 0.05 && t >= 0 && t <= 1 ? s : null; }

/** What may stand before the sun: the house, and with `year` the trees, hedges and fences as they are then. */
export function shades(grounds, { year = null, month = 6 } = {}) {
    const { building } = grounds, top = building.storeys.length, high = building.level(top) + (building.cover ? Math.max(0, building.cover.top) * 0.5 : 0), out = [];
    const line = (rings, z, share, name, id) => out.push({ name, id, share, through: (p, h, { d, rise }) => rings.some((ring) => (ring.length === 2 ? [ring] : edgesOf(ring)).some(([a, b]) => { const s = hit(p, d, a, b); return s !== null && h + s * rise < z; })) });
    line(building.plan(top - 1).outlines, high, 1, 'the house', null);
    if (year === null) return out;
    const m = northern(month, building.site.place[1]);
    for (const t of grounds.things) {
        if (t.kind === 'hedge' || t.kind === 'fence') { const runs = grounds.runs(t); if (runs.length) line(runs, grounds.heightAt(mid(...t.line)) + (t.kind === 'hedge' ? hedgeAt(HEDGES[t.plant], t.height, year) : t.height), t.make === 'wire' ? 0.1 : 0.95, t.kind === 'hedge' ? `the ${t.plant}` : 'the fence', t.id); }
        if (t.kind !== 'tree') continue;
        // A crown is an egg over the lowest third of the tree; a bare one still takes some light.
        const plant = TREES[t.plant], [h, w] = sizeAt(plant, year), foot = grounds.heightAt(t.at), r = w / 2, half = h * 0.36, middle = foot + h - half, share = 0.3 + 0.55 * lookOf(plant, m).leaf;
        out.push({ name: `the ${t.plant}`, id: t.id, share, through: (p, z, { d, rise }) => {
            const q = sub(p, t.at), v = z - middle, a = 1 / r / r + rise * rise / half / half, b = dot(q, d) / r / r + v * rise / half / half, c = dot(q, q) / r / r + v * v / half / half - 1, k = b * b - a * c;
            return k > 0 && -b + Math.sqrt(k) > 0;
        } });
    }
    return out;
}
/** The hours of sun on a point [x, y] at a height, past `list` of shades(); `faces` is a wall's way out. */
export function hoursAt(building, p, z, day, list, faces = null) {
    let sum = 0;
    const step = 0.5, by = new Map();
    for (const sun of sunsOf(building, day, step)) {
        if (faces && dot(faces, sun.d) < 0.26) continue;
        let light = 1;
        for (const s of list) if (light > 0 && s.through(p, z, sun)) { const lost = light * s.share; light -= lost; if (s.id) by.set(s.name, (by.get(s.name) || 0) + lost * step); }
        sum += light * step;
    }
    return { hours: sum, by };
}

/** The light of a bed: { hours, light }, its sun on 21 May past the house: six hours are 'sun', three 'half', less is 'shade'. */
export function lightAt(grounds, ring) {
    const { building } = grounds, day = building.site.place[1] < 0 ? dayOf(11) : dayOf(5), list = shades(grounds), c = centroidOf(ring), points = [c, ...ring.map((p) => add(c, sub(p, c), 0.6))];
    const hours = points.reduce((n, p) => n + hoursAt(building, p, 0.1, day, list).hours, 0) / points.length;
    return { hours, light: hours >= 6 ? 'sun' : hours >= 3 ? 'half' : 'shade' };
}

/**
 * What the garden takes from the windows on the 21st of a month: [{ id, room, storey, clear, left, by }], hours without it
 * and with it as it is after `year` years, and what takes most of them.
 */
export function windowShade(grounds, { year = 20, month = 6 } = {}) {
    const { building } = grounds, house = shades(grounds), full = shades(grounds, { year, month }), day = dayOf(month), out = [];
    building.storeys.forEach((_, n) => {
        for (const o of building.plan(n).openings) {
            if (!o.glass || !o.exterior) continue;
            const way = building.outward(o.edge), p = add(o.middle, way, o.edge.half + 0.06), z = building.level(n) + o.sill + o.height / 2, clear = hoursAt(building, p, z, day, house, way).hours, { hours, by } = hoursAt(building, p, z, day, full, way), most = [...by].sort((a, b) => b[1] - a[1])[0];
            out.push({ id: o.id, room: (o.left || o.right).name, storey: n, area: o.width * o.height, clear, left: hours, by: most && most[1] > 0.2 ? most[0] : '' });
        }
    });
    return out;
}
