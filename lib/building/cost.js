// cost.js: about what a building costs to build, from what it is made of.
//
// PRICES are rounded guesses in euros, work included and tax not: good to compare two plans, no offer.
// Give your own as `prices`; what is not in them stays as it is here.

import { USES } from './brief.js';
import { quantities } from './checks.js';
import { thicknessOf } from './materials.js';

export const PRICES = {
    // A layer of a wall, floor or roof: for its area, and for its volume.
    layers: {
        'render': [38, 300], 'plaster': [16, 300], 'plasterboard': [24, 200], 'brick': [70, 420], 'clay block': [42, 260], 'calcium silicate': [42, 240], 'concrete': [48, 260],
        'timber': [30, 650], 'timber frame, insulated': [38, 180], 'insulation': [10, 160], 'air': [0, 0], 'screed': [14, 180], 'floor finish': [48, 0], 'tiles': [52, 300], 'gravel': [6, 60],
    },
    glass: { window: 620, french: 720 },                                                               // a square metre
    doors: { 'front door': 3200, 'door': 520, 'sliding door': 780, 'opening': 90, 'garage door': 1900 },    // each
    stair: 5200, foundation: 190,                                                                      // each; a metre under the outer walls
    rooms: { kitchen: 9500, bath: 8500, ensuite: 6500, wc: 3200, utility: 1800 },                      // what is fitted in one
    recovery: 4500, ducts: 45,                                                                         // a unit that keeps the used air's heat; its ducts, a square metre of rooms
    heating: 95, wiring: 70, painting: 28,                                                             // a square metre of rooms
    fees: 0.15, reserve: 0.08,                                                                         // of all the others
};

/** What it costs: { total, perArea, rows: [{ part, what, amount }], currency }, the last two rows being fees and a reserve. */
export function costOf(building, { prices = {} } = {}) {
    const P = { ...PRICES, ...prices };
    for (const k of ['layers', 'glass', 'doors', 'rooms']) P[k] = { ...PRICES[k], ...(prices[k] || {}) };
    const q = quantities(building), rows = [], put = (part, what, amount) => { if (amount > 0.5) rows.push({ part, what, amount }); };
    const square = (type) => type.layers.reduce((n, { material, thickness }) => { const [area, volume] = P.layers[material] || [0, 0]; return n + area + volume * thickness; }, 0), m2 = (v) => `${v.toFixed(0)} m²`;
    if (building.storeys.length && building.plan(0).outline) { const round = building.plan(0).net.edges.filter((e) => e.exterior).reduce((n, e) => n + e.length, 0); put('Foundations', `${round.toFixed(0)} m`, round * P.foundation); }
    for (const w of q.walls) put(w.name, `${m2(w.net)}, ${Math.round(thicknessOf(building.wallTypes[w.type]) * 100)} cm`, w.net * square(building.wallTypes[w.type]));
    const types = Object.values(building.slabTypes);
    for (const s of q.slabs) { const type = types.find((t) => t.name === s.name) || types.find((t) => s.name.startsWith(t.name)); if (type) put(s.name, m2(s.area), s.area * square(type)); }
    const count = (list) => list.reduce((n, o) => n + o.count, 0), panes = q.openings.filter((o) => P.glass[o.kind]), doors = q.openings.filter((o) => P.doors[o.kind]);
    put('Windows', `${count(panes)}, ${m2(panes.reduce((n, o) => n + o.area, 0))}`, panes.reduce((n, o) => n + o.area * P.glass[o.kind], 0));
    put('Doors', String(count(doors)), doors.reduce((n, o) => n + o.count * P.doors[o.kind], 0));
    const stairs = building.storeys.reduce((n, s) => n + s.stairs.length, 0);
    put('Stairs', String(stairs), stairs * P.stair);
    const fitted = building.rooms.filter((r) => P.rooms[r.use]);
    put('Kitchen and baths', fitted.map((r) => (USES[r.use] ? USES[r.use].name : r.name)).filter((n, i, l) => l.indexOf(n) === i).join(', '), fitted.reduce((n, r) => n + P.rooms[r.use], 0));
    put('Heating and ventilation', m2(building.area), building.area * P.heating);
    if (building.recovery) put('Heat recovery', '1', P.recovery + building.area * P.ducts);
    put('Wiring',m2(building.area), building.area * P.wiring);
    put('Painting', m2(building.area), building.area * P.painting);
    const works = rows.reduce((n, r) => n + r.amount, 0);
    put('Architect, engineer, permits', `${Math.round(P.fees * 100)} %`, works * P.fees);
    put('Reserve', `${Math.round(P.reserve * 100)} %`, works * P.reserve);
    const total = rows.reduce((n, r) => n + r.amount, 0);
    return { total, perArea: building.area > 0 ? total / building.area : 0, rows, currency: 'EUR' };
}
