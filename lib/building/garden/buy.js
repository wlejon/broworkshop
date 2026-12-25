// buy.js: what a garden takes: a list to buy with, when it flowers, and what is wrong with it.

import { areaOf, dist, inside, offRing } from '../plane.js';
import { nameOf } from './grounds.js';
import { lightAt, windowShade } from './light.js';
import { FLOWERS, HEDGES, northern, PLANTS, POISONOUS, TREES } from './plants.js';
import { rainGardenFor } from './rain.js';

/** Rounded guesses in euros, with what lies under it, without anybody's work: a square metre, a metre, a cubic metre. */
export const GARDEN_PRICES = { slabs: 48, brick: 55, gravel: 16, deck: 85, boards: 75, pickets: 45, wire: 22, earth: 35, soil: 45, lawn: 1.5 };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export { MONTHS };
const longOf = (line) => line.slice(1).reduce((n, p, i) => n + dist(p, line[i]), 0), The = (s) => s[0].toUpperCase() + s.slice(1);
/** How many of each plant: Map of its name to a number. */
export function countPlants(g) {
    const out = new Map(), add = (n, k) => out.set(n, (out.get(n) || 0) + k);
    for (const t of g.things) { if (t.kind === 'tree') add(t.plant, 1); if (t.kind === 'hedge') add(t.plant, Math.ceil(g.runs(t).reduce((n, [a, b]) => n + dist(a, b), 0) * HEDGES[t.plant].perMetre)); if (t.plants) for (const s of g.spots(t)) add(s.plant, 1); }
    return out;
}
/** The list to buy: { rows: [{ part, what, more, count, unit, amount }], total }. `prices` go over GARDEN_PRICES, also by a plant's name. */
export function shopping(g, { prices = {} } = {}) {
    const P = { ...GARDEN_PRICES, ...prices }, rows = [], put = (part, what, more, count, unit, price) => { if (count > 0) rows.push({ part, what, more, count, unit, amount: count * price }); }, sum = new Map(), sumUp = (k, v) => sum.set(k, (sum.get(k) || 0) + v);
    for (const [name, count] of countPlants(g)) { const p = PLANTS[name]; put({ tree: 'Trees', hedge: 'Hedges', flower: 'Perennials and bulbs' }[p.kind], The(name.replace(/ hedge$/, '')), p.latin, count, '', P[name] ?? p.price); }
    for (const t of g.things) { if (t.kind === 'terrace') sumUp(t.paving, areaOf(t.ring)); if (t.kind === 'path') sumUp(t.paving, longOf(t.line) * t.width); if (t.kind === 'fence') sumUp(t.make, g.runs(t).reduce((n, [a, b]) => n + dist(a, b), 0)); }
    for (const [k, v] of sum) { const fence = ['boards', 'pickets', 'wire'].includes(k); put(fence ? 'Fences' : 'Paving', fence ? `Fence, ${k}` : The(k), '', Math.ceil(v), fence ? 'm' : 'm²', P[k]); }
    const { cut, fill } = g.earth, beds = [...g.of('bed'), ...g.of('rain')].reduce((n, t) => n + areaOf(t.ring), 0), { lawn } = g.areas;
    put('Ground', 'Compost and soil for beds', '10 cm', Math.ceil(beds * 0.1 * 2) / 2, 'm³', P.soil);
    if (cut > 0.5 || fill > 0.5) put('Ground', 'Earth to move', `${cut.toFixed(0)} away, ${fill.toFixed(0)} put`, Math.ceil(Math.max(cut, fill)), 'm³', P.earth);
    put('Ground', 'Grass seed, for lawn', '30 g to a m²', Math.round(lawn), 'm²', P.lawn);
    const order = ['Trees', 'Hedges', 'Perennials and bulbs', 'Paving', 'Fences', 'Ground'];
    rows.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || b.amount - a.amount);
    return { rows, total: rows.reduce((n, r) => n + r.amount, 0), currency: 'EUR' };
}
/** What flowers when: { list: [{ plant, months, colour, count }], bare }, `bare` the months from March to October with nothing in flower. */
export function flowering(g) {
    const lat = g.building.site.place[1], list = [...countPlants(g)].filter(([n]) => PLANTS[n].months).map(([n, count]) => ({ plant: n, count, colour: PLANTS[n].flower, months: Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => { const [a, b] = PLANTS[n].months, k = northern(m, lat); return k >= a && k <= b; }) })).sort((a, b) => northern(a.months[0], lat) - northern(b.months[0], lat));
    return { list, bare: Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => { const k = northern(m, lat); return k >= 3 && k <= 10 && !list.some((p) => p.months.includes(m)); }) };
}

/** What is wrong with a garden, as check() of a building gives it: [{ rule, says, remedy, id, garden: true }]. */
export function checkGarden(g, { wheelchair = false } = {}) {
    const out = [], put = (rule, says, remedy, id = null, more = {}) => out.push({ rule, ok: false, says, remedy, id, garden: true, ...more }), f1 = (v) => v.toFixed(1);
    for (const t of g.things) {
        const name = nameOf(t), clash = g.clash(t.id);
        if (clash) put('garden place', `The ${name} lies on ${clash}.`, 'Move it, or take one of the two away.', t.id);
        if (t.kind === 'tree') {
            const [high, wide] = TREES[t.plant].sizes[2], off = Math.min(...g.houses.map((h) => (inside(t.at, h) ? 0 : offRing(t.at, h)))), edge = offRing(t.at, g.plot);
            if (off < wide / 2 + 0.3) put('garden tree', `The ${name} stands ${f1(off)} m from the house; after 20 years its crown reaches ${f1(wide / 2)} m and will touch it.`, `Move it ${f1(wide / 2 + 0.8 - off)} m away, or take a smaller tree.`, t.id, { value: off, limit: wide / 2 });
            if (edge < 1.4 && high > 2) put('garden tree', `The ${name} stands ${f1(edge)} m from the edge of the plot. In most places a tree has to keep 1.5 to 4 m from it.`, 'Ask what holds there, or move it in.', t.id, { value: edge });
        }
        if (t.kind === 'path') {
            const steep = Math.max(...t.line.slice(1).map((b, i) => { const a = t.line[i], l = dist(a, b), n = Math.max(1, Math.round(l)); let most = 0; for (let k = 0; k < n; k++) { const at = (s) => a.map((v, j) => v + (b[j] - v) * s / n); most = Math.max(most, Math.abs(g.heightAt(at(k + 1)) - g.heightAt(at(k))) / (l / n)); } return most; })), limit = wheelchair ? 0.06 : 0.12;
            if (steep > limit + 0.005) put('garden path', `The path climbs by ${Math.round(steep * 100)} cm to a metre; ${wheelchair ? 'a wheelchair manages 6' : 'over 12 it needs steps'}.`, wheelchair ? 'Lead it a longer way round.' : 'Its slabs are laid level, as steps; or lead it along the slope.', t.id, { value: steep, limit });
        }
        if (t.kind === 'bed') {
            const { light, hours } = lightAt(g, t.ring), wrong = t.plants.filter((n) => FLOWERS[n] && !FLOWERS[n].light.includes(light));
            if (wrong.length) put('garden light', `The bed has ${f1(hours)} hours of sun in May; ${wrong.join(', ')} ${wrong.length > 1 ? 'want' : 'wants'} ${light === 'sun' ? 'more shade' : 'more sun'}.`, 'Say: replant the beds.', t.id);
        }
        if (t.kind === 'rain') {
            const need = rainGardenFor(g.roof, { soil: g.data.soil, depth: t.depth }), has = areaOf(t.ring);
            if (has < need.area - 0.6) put('garden rain', `The rain garden has ${f1(has)} m2; the roof of ${f1(g.roof)} m2 wants ${f1(need.area)} on ${g.data.soil}.`, 'Make it larger, or lead a part of the roof to a tank.', t.id, { value: has, limit: need.area });
            if (need.hours > 48) put('garden rain', `On ${g.data.soil} the rain garden takes ${Math.round(need.hours)} hours to empty; plants stand two days at most.`, 'Give it a bed of gravel and a drain, or lead the water elsewhere.', t.id, { value: need.hours, limit: 48 });
        }
    }
    for (const w of windowShade(g, { year: 20, month: 4 })) if (w.by && w.clear > 1.5 && w.left < w.clear * 0.5) put('garden shade', `After 20 years ${w.by} takes ${f1(w.clear - w.left)} of ${f1(w.clear)} hours of April sun from a window of ${w.room}.`, 'Take a smaller tree, or move it out of the way of the sun.', (g.things.find((t) => `the ${nameOf(t)}` === w.by) || {}).id || null, { value: w.left, limit: w.clear * 0.5 });
    return out;
}
/** Plants of a garden that are harmful when eaten. */
export const harmful = (g) => [...countPlants(g).keys()].filter((n) => POISONOUS.includes(n));
