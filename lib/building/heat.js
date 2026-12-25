// heat.js: what a building loses to the cold and takes from the sun, month by month, after the monthly
// method of EN ISO 13790: enough to compare designs, not a certificate.

import { DOOR_U, GLASS, uValue } from './materials.js';
import { areaOf } from './plane.js';

const months = (t, south, side, north) => t.map((v, i) => ({ t: v, south: south[i], side: side[i], north: north[i] }));
/**
 * Climates: for each month the mean temperature outside, and the sun on a square metre of wall in kWh
 * that month, to the south, to the east or west, and to the north. Rounded figures for a region; a
 * table for the place itself goes the same way.
 */
export const CLIMATES = {
    'central europe': { name: 'Central Europe', months: months([0.5, 1.3, 4.9, 9, 13.6, 16.7, 18.5, 18.1, 14.1, 9.4, 4.4, 1.5], [35, 50, 75, 85, 88, 82, 88, 92, 85, 65, 38, 28], [15, 28, 50, 72, 90, 92, 92, 78, 55, 33, 17, 11], [9, 15, 28, 40, 55, 62, 60, 47, 32, 19, 10, 7]) },
    'northern europe': { name: 'Northern Europe', months: months([-3, -3.2, -0.5, 4.5, 10.5, 15, 17.2, 16, 11.5, 6.5, 2, -1.2], [15, 38, 78, 95, 105, 100, 102, 95, 72, 42, 17, 9], [5, 16, 45, 72, 98, 105, 100, 76, 43, 18, 6, 3], [4, 9, 22, 36, 55, 68, 64, 45, 25, 12, 4, 2]) },
    'mediterranean': { name: 'Mediterranean', months: months([8.5, 9.3, 11.5, 14, 18, 22.3, 25, 25, 21.8, 17.5, 12.8, 9.7], [85, 88, 98, 85, 72, 65, 72, 88, 102, 108, 88, 78], [38, 48, 75, 88, 105, 110, 115, 102, 80, 58, 40, 33], [18, 23, 36, 45, 58, 63, 62, 50, 38, 28, 19, 16]) },
};
const HOURS = [744, 672, 744, 720, 744, 720, 744, 744, 720, 744, 720, 744];

/** The sun on a wall that looks along a compass bearing, from a month's figures. */
export function sunOn(month, bearing) {
    const c = Math.cos((bearing - 180) * Math.PI / 180), s = 1 - Math.abs(c), east = month.east ?? month.side, west = month.west ?? month.side, side = Math.sin(bearing * Math.PI / 180) >= 0 ? east : west;
    return (c >= 0 ? month.south * c : month.north * -c) + side * s;
}

/** The parts that heat goes through: [{ part, area, u, factor, loss, bearing }], loss in W/K. */
export function envelope(building) {
    const parts = [], put = (part, area, u, factor = 1, more = {}) => { if (area > 1e-6) parts.push({ part, area, u, factor, loss: area * u * factor, ...more }); };
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n);
        for (const e of plan.net.edges) {
            if (!e.exterior) continue;
            // Up to the top ceiling: a gable over it is in the cold.
            const [s0, s1] = building.faceOf(e), bearing = building.bearing(building.outward(e)), mine = plan.openings.filter((o) => o.edge === e);
            let area = (s1 - s0) * storey.height;
            for (const o of mine) {
                const a = o.width * o.height;
                area -= a;
                if (o.glass) put(o.kind === 'french' ? 'French windows' : 'Windows', a, GLASS.u, 1, { glass: true, bearing, id: o.id }); else put('Doors', a, DOOR_U, 1, { bearing, id: o.id });
            }
            put(building.wallTypes[e.wall.type].name, area, uValue(building.wallTypes[e.wall.type]), 1, { bearing });
        }
        const own = plan.outline ? areaOf(plan.outline) : 0;
        if (!n) put('Ground slab', own, uValue(building.slabTypes.ground, 'ground'), 0.6);
        if (n === building.storeys.length - 1) { if (plan.over) put('Top ceiling', own, uValue(plan.over, 'ceiling')); else put('Flat roof', own, uValue(building.slabTypes['flat roof'], 'roof')); }
    });
    return parts;
}

/**
 * The heat a building needs in a year, in a climate by name or as { months: [{ t, south, east, west, north }] }:
 * { demand (kWh), perArea (kWh/m2), transmission, ventilation, sun, people, months, parts, rows }.
 * `air` is how often an hour the air changes, `recovery` the share of its heat that is kept, the building's own if not said.
 */
export function heatDemand(building, { climate = 'central europe', inside = 20, air = 0.5, recovery = building.recovery, bridges = 0.05 } = {}) {
    const table = typeof climate === 'string' ? CLIMATES[climate] : climate;
    if (!table || !table.months || table.months.length !== 12) throw new RangeError(`building: a climate has twelve months, or is one of ${Object.keys(CLIMATES).join(', ')}`);
    const parts = envelope(building), area = building.area, skin = parts.reduce((n, p) => n + p.area, 0), volume = building.storeys.reduce((n, _, i) => { const p = building.plan(i); return n + p.rooms.reduce((s, r) => s + r.area, 0) * p.clear; }, 0);
    const through = parts.reduce((n, p) => n + p.loss, 0) + bridges * skin, vent = 0.34 * air * (1 - recovery) * volume, all = through + vent;
    const a = 1 + 60 * area / all / 15;   // how well a building of middling weight keeps what it gains
    let demand = 0, transmission = 0, ventilation = 0, sun = 0, people = 0;
    const list = table.months.map((m, i) => {
        const k = Math.max(0, inside - m.t) * HOURS[i] / 1000, lost = all * k;
        const shine = parts.filter((p) => p.glass).reduce((n, p) => n + p.area * GLASS.g * GLASS.frame * 0.85 * sunOn(m, p.bearing), 0), own = 3 * area * HOURS[i] / 1000, gain = shine + own;
        const g = lost ? gain / lost : Infinity, used = !lost ? 0 : Math.abs(g - 1) < 1e-6 ? a / (a + 1) : (1 - g ** a) / (1 - g ** (a + 1)), need = lost ? Math.max(0, lost - used * gain) : 0;
        if (need > 0) { transmission += through * k; ventilation += vent * k; sun += used * shine; people += used * own; }
        demand += need;
        return { month: i + 1, lost, gained: gain, used, need };
    });
    const rows = new Map();
    for (const p of parts) { const r = rows.get(p.part) || { part: p.part, area: 0, u: p.u, loss: 0 }; r.area += p.area; r.loss += p.loss; rows.set(p.part, r); }
    return { climate: table.name || 'the climate given', demand, perArea: demand / area, transmission, ventilation, sun, people, volume, skin, months: list, parts, rows: [...rows.values(), { part: 'Joints', area: skin, u: bridges, loss: bridges * skin }, { part: 'Fresh air', area: null, u: null, loss: vent }] };
}
