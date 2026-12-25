// apps/house/words.js: a sentence turned into a new house, a change of the one there is, or an answer. It is a
// set of plain forms, matched one after another; what fits none is refused with examples, never guessed at.

import { askGarden, between, carve, compassName, furnish, GARDEN_EXAMPLES, resize, sayGarden, stepsFor, sunHours, thicknessOf, uValue, USES } from '/lib/building/index.js';
import { chords } from '/lib/building/plane.js';
import { Lost } from '/lib/kit/plainly.js';
import { cannot, counted, NEW, readied, wishes } from './wishes.js';

/** What can be said, for the field and for those who were not understood. */
export const EXAMPLES = {
    none: ['a house for four on two floors, 120 m2, kitchen to the garden, a study', 'a bungalow for a couple, 80 m2, garden to the west', 'a flat for two, 60 m2, open plan'],
    change: ['make the kitchen bigger', 'the study 12 m2', 'open the kitchen to the living room', 'a door between the hall and the study', 'a wider window in the kitchen', 'another window in the study', 'swap the study and the bedroom', 'the study is a guest room', 'move the wall between the kitchen and the hall 30 cm towards the hall', 'take out the wall between the kitchen and the living room', 'divide the living room', 'make the house 1 m longer', 'hip roof', 'rooms 2.6 m high', 'garden to the west', 'more insulation', 'mend it'],
    garden: GARDEN_EXAMPLES,
    ask: ['how big is the kitchen?', 'what does it cost?', 'what is wrong?', 'how much does it take to heat?', 'where does the sun shine in?', 'what flowers in May?', 'what is there to buy for the garden?'],
};
const N = String.raw`(\d+(?:[.,]\d+)?)`, LONG = String.raw`(\d+(?:[.,]\d+)?) ?(cm|m|metres?|meters?|centimetres?)`, SIDE = '(north-east|north-west|south-east|south-west|north|south|east|west)';
const num = (t) => Number(String(t).replace(',', '.')), metres = (n, unit_) => num(n) * (/^c/.test(unit_) ? 0.01 : 1), f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);
const plain = (t) => t.trim().toLowerCase().replace(/^(?:the|a|an|my|our) /, '');
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
const error = (says) => new Error(says);

/** Other words for what a room is used as. */
const CALLED = { 'living': /^(?:living|lounge|sitting)(?:[- ]room)?$/, 'main bedroom': /^(?:main|master|parents'?) (?:bed)?room$/, 'bedroom': /^(?:(?:child(?:ren)?'?s?|guest|kid'?s?'?) )?(?:bed)?room$/, 'bath': /^bath(?:room)?$/, 'ensuite': /^(?:shower room|en-?suite)$/, 'wc': /^(?:wc|toilet|cloakroom)$/, 'study': /^(?:study|office|home office|work ?room)$/, 'utility': /^(?:utility(?: room)?|laundry)$/, 'store': /^(?:store(?:[- ]?room)?|pantry|larder)$/, 'kitchen': /^kitchen$/, 'dining': /^dining(?:[- ]room)?$/, 'garage': /^garage$/, 'hall': /^(?:hall|landing|corridor)$/ };
export const useOf = (words) => Object.keys(CALLED).find((u) => CALLED[u].test(plain(words))) || null;
/** The room somebody means: by its name, a part of it that only one has, or its use. */
export function roomOf(building, words) {
    const w = plain(words).replace(/[?.!]$/, ''), rooms = building.rooms.filter((r) => r.name), exact = rooms.filter((r) => r.name.toLowerCase() === w || r.id === w);
    const part = exact.length ? exact : rooms.filter((r) => r.name.toLowerCase().includes(w)), found = part.length ? part : rooms.filter((r) => r.use === useOf(w));
    if (found.length === 1) return found[0];
    throw error(found.length ? `"${words}" may be the ${listed(found.map((r) => r.name))}` : `There is no room "${words}"; there are ${listed(rooms.map((r) => r.name))}`);
}
const maybe = (building, words) => { try { return roomOf(building, words); } catch (_) { return null; } };
const edgeOf = (b, x, y) => { const [e] = x.storey === y.storey ? between(b, x, y) : []; if (!e) throw error(`The ${x.name} and the ${y.name} do not touch`); return e; };
const freeOn = (b, edge, width) => {
    // The place along an edge's wall with most room about it for something so wide; the nearest to the middle of those.
    const half = edge.half + 0.12, taken = edge.wall.openings.map((o) => [o.at - o.width / 2 - 0.1, o.at + o.width / 2 + 0.1]), middle = (edge.s0 + edge.s1) / 2;
    let best = null;
    for (let s = edge.s0 + half + width / 2; s <= edge.s1 - half - width / 2 + 1e-9; s += 0.05) if (!taken.some(([p, q]) => s + width / 2 > p && s - width / 2 < q) && (best === null || Math.abs(s - middle) < Math.abs(best - middle))) best = s;
    return best;
};
/** A door in the wall between two rooms, where there is room for one. */
export function doorBetween(b, x, y, options = {}) {
    const edges = x.storey === y.storey ? between(b, x, y) : [], width = options.width || 0.85;
    if (!edges.length) throw error(`The ${x.name} and the ${y.name} do not touch`);
    for (const e of edges) { const at = freeOn(b, e, width); if (at !== null) return b.open(e.wall.id, { kind: 'door', width, at, side: (y.use === 'hall' ? e.left === x : e.left === y) ? 'left' : 'right', ...options }); }
    throw error(`There is no room for ${options.kind === 'opening' ? 'an opening' : 'a door'} ${f2(width)} m wide between the ${x.name} and the ${y.name}`);
}
const outerOf = (b, room, side) => room.sides.map((s) => s.edge).filter((e) => e.exterior && (!side || compassName(b.bearing(b.outward(e))) === side)).sort((p, q) => q.length - p.length);
const glassOf = (room) => room.openings.filter((o) => o.glass && o.exterior).sort((p, q) => q.width - p.width);

// Each form: what it matches, and what it does to a copy of the house: words for what was done, or { building, said }.
const FORMS = [
    [`(?:make )?(?:the )?house ${LONG} (longer|wider|deeper|shorter|narrower)`, (b, [, n, u, how]) => {
        const out = b.plan(0).net.edges.filter((e) => e.exterior), want = how === 'deeper' ? [0, -1] : [1, 0], sign = /short|narrow/.test(how) ? -1 : 1;
        const e = out.filter((k) => { const d = b.outward(k); return d[0] * want[0] + d[1] * want[1] > 0.9; }).sort((p, q) => q.length - p.length)[0];
        if (!e) throw error('No outer wall looks that way');
        return { wall: e.wall.id, by: metres(n, u) * sign * (e.outside > 0 ? 1 : -1), said: `the house is ${f2(metres(n, u))} m ${how}` };
    }],
    [`(?:call|name) (?:the house |it )["“]?(.+?)["”]?`, (b, [, name]) => { b.name = name; return `the house is called ${name}`; }],
    [`(?:open|join) (?:up )?(?:the )?(.+?) (?:to|with|and) (?:the )?(.+)`, (b, [, p, q]) => opened(b, roomOf(b, p), roomOf(b, q))],
    [`(?:take out|remove|no|knock down) (?:the )?wall between (?:the )?(.+?) and (?:the )?(.+)`, (b, [, p, q]) => {
        const x = roomOf(b, p), y = roomOf(b, q), edges = x.storey === y.storey ? between(b, x, y) : [];
        if (!edges.length) throw error(`The ${x.name} and the ${y.name} do not touch`);
        // Its stretches one by one, for the wall may go on between others.
        for (let e = edges[0], guard = 9; e && guard-- > 0;) { b.remove(carve(b, e)); const [r, s] = [b.rooms.find((k) => k.id === x.id), b.rooms.find((k) => k.id === y.id)]; e = r && s ? between(b, r, s)[0] : null; }
        return `the ${x.name} and the ${y.name} are one room`;
    }],
    [`(?:move|shift|pull|push) (?:the )?wall between (?:the )?(.+?) and (?:the )?(.+?) (?:by )?${LONG} (?:towards?|to|into) (?:the )?(.+)`, (b, [, p, q, n, u, to]) => {
        const x = roomOf(b, p), y = roomOf(b, q), z = roomOf(b, to), e = edgeOf(b, x, y);
        if (z.id !== x.id && z.id !== y.id) throw error(`The ${z.name} is not on either side of that wall`);
        return { wall: e.wall.id, by: metres(n, u) * (e.left.id === z.id ? 1 : -1), said: `the wall is moved ${f2(metres(n, u))} m towards the ${z.name}` };
    }],
    [`(?:divide|split|halve) (?:the )?(.+)`, (b, [, name]) => {
        const r = roomOf(b, name), { lo, hi, size } = r.box, flat = size[0] >= size[1], ways = glassOf(r).map((o) => [o.middle[flat ? 0 : 1] - o.width / 2 - 0.1, o.middle[flat ? 0 : 1] + o.width / 2 + 0.1]);
        const doors = r.openings.filter((o) => o.way && !o.glass).map((o) => [o.middle[flat ? 0 : 1] - o.width / 2 - 0.1, o.middle[flat ? 0 : 1] + o.width / 2 + 0.1]), middle = (lo[flat ? 0 : 1] + hi[flat ? 0 : 1]) / 2, half = size[flat ? 0 : 1] / 2;
        let at = null;
        for (let k = 0; k < half - 1.2 && at === null; k += 0.05) for (const s of [middle + k, middle - k]) if (at === null && ![...ways, ...doors].some(([a, c]) => s > a && s < c)) at = s;
        if (at === null) throw error(`The ${r.name} has windows and doors wherever a wall could stand`);
        const [[from, to]] = chords([r.axis], flat ? [at, 0] : [0, at], flat ? [0, 1] : [1, 0]).sort((p, q) => q[1] - q[0] - p[1] + p[0]), wall = b.wall(r.storey, flat ? [at, from] : [from, at], flat ? [at, to] : [to, at]);
        for (const k of b.plan(r.storey).rooms.filter((p) => !p.label && p.sides.some((s) => s.edge.wall.id === wall))) b.room(r.storey, k.middle, { name: named(b, 'Room'), use: k.area >= USES.bedroom.least ? 'bedroom' : 'study' });
        const [e] = b.plan(r.storey).net.edges.filter((k) => k.wall.id === wall), spot = e ? freeOn(b, e, 0.85) : null;
        if (spot !== null) b.open(wall, { kind: 'door', at: spot });
        return `the ${r.name} is divided${spot !== null ? ', with a door between' : ''}`;
    }],
    [`(?:swap|exchange) (?:the )?(.+?) (?:and|with|for) (?:the )?(.+)`, (b, [, p, q]) => {
        const x = roomOf(b, p), y = roomOf(b, q), [k, l] = [{ name: x.name, use: x.use }, { name: y.name, use: y.use }];
        b.set(x.id, l); b.set(y.id, k);
        return `the ${x.name} and the ${y.name} have changed places`;
    }],
    [`(?:a |an |add a |add an |put a |put an )?(sliding door|opening|door) (?:between|from) (?:the )?(.+?) (?:and|to|into) (?:the )?(.+)`, (b, [, kind, p, q]) => {
        const x = roomOf(b, p);
        if (/^(?:garden|outside|out)$/.test(plain(q))) { const [e] = outerOf(b, x, compassName(b.site.north + 180)).concat(outerOf(b, x)), at = e && freeOn(b, e, 1.8); if (!e || at === null) throw error(`The ${x.name} has no outer wall with room for it`); b.open(e.wall.id, { kind: 'french', at }); return `the ${x.name} has a garden door`; }
        const y = roomOf(b, q);
        doorBetween(b, x, y, kind === 'door' ? {} : kind === 'opening' ? { kind, width: 1.4 } : { kind, width: 0.9 });
        return `there is ${kind === 'opening' ? 'an' : 'a'} ${kind} between the ${x.name} and the ${y.name}`;
    }],
    [`(?:take out|remove|close|no) (?:the )?(?:door|opening) (?:between|from) (?:the )?(.+?) (?:and|to) (?:the )?(.+)`, (b, [, p, q]) => { const [x, y, list] = doorsBetween(b, p, q); for (const o of list) b.remove(o.id); return `there is no door between the ${x.name} and the ${y.name} any more`; }],
    [`(?:make )?(?:the )?(?:door|opening) between (?:the )?(.+?) and (?:the )?(.+?) (?:is |to )?(?:${LONG} wide|(wider|narrower))`, (b, [, p, q, n, u, more]) => { const [x, y, [o]] = doorsBetween(b, p, q), width = n ? metres(n, u) : Math.max(0.6, o.width + (more === 'wider' ? 0.1 : -0.1)); b.set(o.id, { width: Math.round(width * 1000) / 1000 }); return `the door between the ${x.name} and the ${y.name} is ${f2(width)} m wide`; }],
    [`(?:a |make the |the )?(wider|bigger|larger|smaller|narrower) windows? (?:in|of|for|to) (?:the )?(.+)`, (b, [, how, name]) => { const r = roomOf(b, name), [o] = glassOf(r); if (!o) throw error(`The ${r.name} has no window; say: a window in the ${r.name}`); const less = /small|narrow/.test(how), width = Math.max(0.5, Math.round((o.width + (less ? -0.4 : 0.4)) * 20) / 20); b.set(o.id, { width }); return `a window of the ${r.name} is ${f2(width)} m wide`; }],
    [`(?:make )?(?:the )?windows? (?:in|of) (?:the )?(.+?) (wider|bigger|larger|smaller|narrower)`, (b, [, name, how]) => { const r = roomOf(b, name), [o] = glassOf(r); if (!o) throw error(`The ${r.name} has no window`); const width = Math.max(0.5, Math.round((o.width + (/small|narrow/.test(how) ? -0.4 : 0.4)) * 20) / 20); b.set(o.id, { width }); return `a window of the ${r.name} is ${f2(width)} m wide`; }],
    [`(?:make )?(?:the )?windows? (?:in|of) (?:the )?(.+?) (?:is |to )?${LONG} wide`, (b, [, name, n, u]) => { const r = roomOf(b, name), [o] = glassOf(r); if (!o) throw error(`The ${r.name} has no window`); b.set(o.id, { width: metres(n, u) }); return `the window of the ${r.name} is ${f2(metres(n, u))} m wide`; }],
    [`(?:a |an |add a |add an |another |one more |add another )(?:(?:new|small|large) )?window (?:in|to|for|of) (?:the )?(.+?)(?: (?:to|on|in) the ${SIDE}(?: side)?)?`, (b, [, name, side]) => {
        const r = roomOf(b, name), small = USES[r.use]?.small, width = small ? 0.8 : 1.4, edges = outerOf(b, r, side);
        if (!edges.length) throw error(side ? `The ${r.name} has no outer wall to the ${side}` : `The ${r.name} has no outer wall`);
        for (const w of [width, width * 0.6]) for (const e of edges) { const at = freeOn(b, e, w); if (at !== null) { b.open(e.wall.id, { kind: 'window', at, width: Math.round(w * 20) / 20, ...(small ? { sill: 1.2, height: 1 } : {}) }); return `the ${r.name} has another window, to the ${compassName(b.bearing(b.outward(e)))}`; } }
        throw error(`There is no room for another window in the ${r.name}`);
    }],
    [`(?:take out|remove|no) (?:the )?windows? (?:in|of|from) (?:the )?(.+)`, (b, [, name]) => { const r = roomOf(b, name), [o] = glassOf(r).reverse(); if (!o) throw error(`The ${r.name} has no window`); b.remove(o.id); return `a window of the ${r.name} is taken out`; }],
    [`(?:make )?(?:the )?(.+?) (?:bigger|larger|wider|roomier)(?: by ${N} ?(?:m2|m²|sqm))?`, (b, [, name, by]) => sized(b, name, (r) => r.area + (by ? num(by) : Math.max(1.5, r.area * 0.15)))],
    [`(?:make )?(?:the )?(.+?) smaller(?: by ${N} ?(?:m2|m²|sqm))?`, (b, [, name, by]) => sized(b, name, (r) => r.area - (by ? num(by) : Math.max(1, r.area * 0.12)))],
    [`(?:make )?(?:the )?(.+?) (?:is |to |of |has |with )?${N} ?(?:m2|m²|sqm)(?: large| big)?`, (b, [, name, area]) => sized(b, name, () => num(area))],
    [`(?:call|name|rename) (?:the )?(.+?) (?:as |to )?["“](.+?)["”]`, (b, [, name, to]) => { const r = roomOf(b, name); b.set(r.id, { name: to }); return `the ${r.name} is called ${to}`; }],
    [`(?:make |turn )?(?:the )?(.+?) (?:is|becomes|into|be) (?:a |an |the )?(.+)`, (b, [, name, to]) => {
        const r = maybe(b, name), use = useOf(to);
        if (!r || !use) return null;
        const title = named(b, plain(to)[0].toUpperCase() + plain(to).slice(1), r.id);
        b.set(r.id, { use, name: title });
        return `the ${r.name} is the ${title} now`;
    }],
    [`(?:a )?(flat|gabled?|hip(?:ped)?|shed|mono-?pitch(?:ed)?)[- ]roof(?: (?:of|with|at) ${N} ?(?:degrees|°))?`, (b, [, kind, pitch]) => { const k = { fl: 'flat', ga: 'gable', hi: 'hip', sh: 'shed', mo: 'shed' }[kind.slice(0, 2).toLowerCase()]; b.roof = { ...b.roof, kind: k, pitch: pitch ? num(pitch) : { gable: 38, hip: 28, shed: 12, flat: 0 }[k] }; b.touch(); return `it has a ${k} roof${b.roof.pitch ? ` of ${b.roof.pitch} degrees` : ''}`; }],
    [`(?:the )?(?:roof|pitch)(?: pitch)? (?:of |to |is |at )?${N} ?(?:degrees|°)`, (b, [, pitch]) => { if (b.roof.kind === 'flat') throw error('A flat roof has no pitch; say: gable roof'); if (!(num(pitch) >= 5 && num(pitch) <= 60)) throw error('A roof has 5 to 60 degrees'); b.roof = { ...b.roof, pitch: num(pitch) }; b.touch(); return `the roof has ${num(pitch)} degrees`; }],
    [`(?:the |make the )?(?:rooms|ceilings?|floors?) (?:are |is |be )?(?:${LONG} high|(higher|lower)(?: by ${LONG})?)`, (b, [, n, u, how, m, v]) => {
        b.storeys.forEach((s, i) => { const { clear } = b.plan(i), to = n ? metres(n, u) : clear + (how === 'lower' ? -1 : 1) * (m ? metres(m, v) : 0.1); if (!(to >= 2 && to <= 5)) throw error('Rooms are 2 to 5 m high'); s.height = Math.round((s.height + to - clear) * 1000) / 1000; });
        b.touch();
        return `the rooms are ${f2(b.plan(0).clear)} m high${b.storeys.length > 1 ? `, the stair ${stepsFor(b.storeys[0].height).risers} steps` : ''}`;
    }],
    [`(?:the )?garden (?:is |lies )?(?:to |on |in |at )?(?:the )?${SIDE}`, (b, [, side]) => { const at = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'].indexOf(side.toLowerCase()) * 45; b.site = { ...b.site, north: (at + 180) % 360 }; b.touch(); return `the garden lies to the ${side}`; }],
    [`turn (?:the |it |the house )?(?:by )?${N} ?(?:degrees|°)`, (b, [, by]) => { b.site = { ...b.site, north: (((b.site.north + num(by)) % 360) + 360) % 360 }; b.touch(); return `the house is turned by ${num(by)} degrees`; }],
    [`(?:(more|better|less) insulation|insulation (?:of )?${LONG})`, (b, [, how, n, u]) => {
        const by = (l) => (n ? metres(n, u) : Math.max(0.02, l.thickness + (how === 'less' ? -0.04 : 0.04))), change = (t) => ({ ...t, layers: t.layers.map((l) => (l.material === 'insulation' ? { ...l, thickness: Math.round(by(l) * 1000) / 1000 } : l)) });
        for (const k of new Set(b.storeys.flatMap((s) => s.walls.map((w) => w.type)))) if (!b.wallTypes[k].inner) b.wallTypes[k] = change(b.wallTypes[k]);
        if (!n) for (const k of ['ground', 'ceiling', 'flat roof']) b.slabTypes[k] = change(b.slabTypes[k]);
        b.touch();
        const k = b.plan(0).net.edges.find((e) => e.exterior).wall.type;
        return `the outer walls are ${Math.round(thicknessOf(b.wallTypes[k]) * 100)} cm thick, U ${f2(uValue(b.wallTypes[k]))}`;
    }],
    ['(?:(with|without|no) )?(?:a )?(?:heat recovery|ventilation unit)', (b, [, how]) => { const on = !/no|out/i.test(how || ''); b.recovery = on ? 0.8 : 0; b.touch(); return on ? 'a ventilation unit keeps the heat of the used air' : 'it has no ventilation unit'; }],
    ['(timber|wooden|brick|plastered|rendered) (?:outer )?walls', (b, [, what]) => { const type = /timber|wood/i.test(what) ? 'timber exterior' : /brick/i.test(what) ? 'brick cavity' : 'exterior'; for (const s of b.storeys) for (const w of s.walls) if (!b.wallTypes[w.type].inner) w.type = type; b.touch(); return `the outer walls are of ${what.toLowerCase()}, ${Math.round(thicknessOf(b.wallTypes[type]) * 100)} cm thick`; }],
    ['(?:furnish(?: it)?(?: anew| again)?|new furniture)', (b, _, options) => { const missing = furnish(b, options); return missing.length ? `it is furnished anew; there is no place for ${listed(missing.map((m) => `${m.what} (${m.room})`))}` : 'it is furnished anew'; }],
].map(([form, act]) => [new RegExp(`^${form}$`, 'i'), act]);

function named(b, name, id) { const taken = new Set(b.rooms.filter((r) => r.id !== id).map((r) => r.name)); for (let k = 1; ; k++) { const n = k > 1 ? `${name} ${k}` : name; if (!taken.has(n)) return n; } }
function sized(b, name, to) { const r = roomOf(b, name), area = to(r); if (!(area >= 1)) throw error('A room has at least 1 m²'); const { building, area: now, stopped } = resize(b, r.id, area); return { building, said: `the ${r.name.toLowerCase()} is ${now > r.area ? 'larger' : 'smaller'}${stopped ? `, and goes no further: ${stopped}` : ''}` }; }
function doorsBetween(b, p, q) { const x = roomOf(b, p), y = roomOf(b, q), list = x.openings.filter((o) => o.way && (o.left?.id === y.id || o.right?.id === y.id)); if (!list.length) throw error(`There is no door between the ${x.name} and the ${y.name}`); return [x, y, list]; }

/** Opens two rooms to each other. */
function opened(b, x, y) {
    const e = edgeOf(b, x, y), had = e.wall.openings.filter((o) => o.at > e.s0 && o.at < e.s1), width = Math.min(2.6, Math.floor((e.length - 2 * e.half - 0.35) * 10) / 10);
    if (width < 0.9) throw error(`Only ${f2(e.length)} m of wall lies between them`);
    if (had.some((o) => o.kind === 'opening' && o.width >= width - 0.05)) throw error(`The ${x.name} and the ${y.name} are open to each other already`);
    for (const o of had) b.remove(o.id);
    b.open(e.wall.id, { kind: 'opening', at: (e.s0 + e.s1) / 2, width });
    return `the ${x.name} opens to the ${y.name}, ${f1(width)} m wide`;
}
const WISHES = wishes({ roomOf, useOf, glassOf, outerOf, freeOn, doorBetween, named, sized, opened });
/** "It" is the room that was spoken of last where a room is meant, else the house. */
const pointed = (text, topic) => (/^(?:make |turn )?it (?:(?:a (?:bit|little) |much )?(?:bigger|larger|smaller|brighter|lighter|roomier)\b|(?:is )?\d)/i.test(text) || /\b(?:windows?|doors?|light|wall)\b.* (?:to|in|into|for|from|of) it\b/i.test(text) || /^how (?:big|large) is it\b/i.test(text) ? text.replace(/\bit\b/i, topic ? `the ${topic}` : 'the house') : text);

/**
 * What a sentence asks for: { kind: 'design', brief }, { kind: 'more' }, { kind: 'undo' | 'redo' | 'mend' },
 * { kind: 'people', people?, wheelchair? }, { kind: 'ask' } or { kind: 'change', act }, where act(copy, options) gives
 * { building, said } or { wall, by, said } for a wall to be pulled. Throws an Error that says what was not understood.
 */
export function understand(sentence, building, topic = '') {
    const text = pointed(readied(String(sentence).trim().replace(/\s+/g, ' ')), topic), bare = text.replace(/[.!]+$/, '');
    if (!bare) throw error('Nothing was said');
    if (/^undo$|^(?:go )?back$/i.test(bare)) return { kind: 'undo' };
    if (/^redo$/i.test(bare)) return { kind: 'redo' };
    if (/\?$/.test(text) || /^(?:how|what|which|where|is|are|does|do|why|describe)\b/i.test(bare)) return { kind: 'ask', question: text };
    if (NEW.test(bare) && !/ roof(?: of .*)?$/i.test(bare.split(',')[0])) return { kind: 'design', brief: bare };
    if (!building) throw new Lost(sentence, 'There is no house yet; begin with one, as in “a 3 bedroom house” or “a bungalow for two”');
    if (/^(?:show (?:me )?)?(?:another|other|more|new|different) (?:plans?|ones?|designs?|houses?)$|^something else$|^another$|^try again$/i.test(bare)) return { kind: 'more' };
    if (/^(?:mend|fix|repair)(?: (?:it|this|that|all|everything|what is wrong|the (?:faults?|findings?)))?$/i.test(bare)) return { kind: 'mend' };
    const m = /^(?:it is |there are |we are |for )(\d+|one|two|three|four|five|six|seven|eight)(?: (?:people|persons|of us))?$/i.exec(bare);
    if (m) return { kind: 'people', people: Number(m[1]) || ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].indexOf(m[1].toLowerCase()) + 1 };
    if (/^(?:for a |with a |in a )?wheelchair(?: accessible)?$/i.test(bare)) return { kind: 'people', wheelchair: true };
    if (/^(?:no|without a?) ?wheelchair$/i.test(bare)) return { kind: 'people', wheelchair: false };
    return { kind: 'change', act: (copy, options) => {
        const never = cannot(bare, copy);
        if (never) throw error(never);
        const garden = sayGarden(copy, bare);
        if (garden) return { building: copy, said: garden };
        for (const [form, act] of [...WISHES, ...FORMS]) {
            const found = form.exec(bare), done = found && act(copy, found, options);
            if (done) return typeof done === 'string' ? { building: copy, said: done } : { building: copy, ...done };
        }
        throw new Lost(sentence, 'Say what is to be changed, as in “make the kitchen bigger”, “add a garage” or “hip roof”');
    } };
}

// ---- Questions ----

const money = (v) => `${(Math.round(v / 1000) * 1000).toLocaleString('en-US')} EUR`;
/** The answer to a question about a house. `state` has building, checked and cost. */
export function answer(question, { building, checked, cost }) {
    const q = question.toLowerCase().replace(/[?.!]+$/, '').trim();
    if (!building) throw new Lost(question, 'There is no house yet to ask about; begin with one, as in “a 3 bedroom house”');
    const whole = counted(building, q);
    if (whole) return whole;
    const garden = askGarden(building, question);
    if (garden) return garden;
    if (/cost|price|expensive|euro|money/.test(q)) { const top = cost.rows.slice().sort((a, b) => b.amount - a.amount).slice(0, 4); return `About ${money(cost.total)}, ${Math.round(cost.perArea).toLocaleString('en-US')} EUR a square metre of rooms, without the land and tax. Most of it: ${listed(top.map((r) => `${r.part} ${money(r.amount)}`))}. The prices are rounded guesses.`; }
    if (/wrong|fault|finding|problem|check|rules?|ok\b|mend/.test(q)) return checked.ok ? 'It passes every check.' : checked.faults.map((f, i) => `${i + 1}. ${f.says} ${f.remedy}`).join('\n');
    if (/heat|energy|warm|kwh/.test(q)) return checked.heat ? `About ${Math.round(checked.heat.demand)} kWh a year, ${Math.round(checked.heat.perArea)} to a square metre, in a climate of ${checked.heat.climate}. Most is lost by ${listed(checked.heat.rows.slice().sort((a, b) => b.loss - a.loss).slice(0, 3).map((r) => r.part.toLowerCase()))}.` : 'There is nothing to heat yet.';
    const room = building.rooms.filter((r) => r.name).sort((a, b) => b.name.length - a.name.length).find((r) => q.includes(r.name.toLowerCase())) || q.split(' ').map((w) => useOf(w)).filter(Boolean).map((u) => building.rooms.find((r) => r.use === u)).find(Boolean);
    if (/\bsun\b|sunny|light/.test(q)) { const list = sunHours(building, '2026-03-21').filter((r) => (room ? r.id === room.id : r.hours > 0)); return `On 21 March, under a clear sky: ${list.map((r) => `${r.room} ${f1(r.hours)} h${r.hours ? ` (${r.from.toFixed(0)} to ${r.to.toFixed(0)})` : ''}`).join(', ') || 'none'}.`; }
    if (room) return aboutRoom(building, room);
    if (/window/.test(q)) return `${building.rooms.reduce((n, r) => n + glassOf(r).length, 0)} windows: ${building.rooms.filter((r) => glassOf(r).length).map((r) => `${r.name} ${glassOf(r).map((o) => `${f2(o.width)} m`).join(' and ')}`).join(', ')}.`;
    const other = /^(?:how (?:big|large|wide|long|high) is|where is|what is|is there) (?:the |an? |my )?(.+)$/.exec(q);
    if (other && !/^(?:it|this|that|house|home|flat|bungalow|area|size|whole|total|living area|floor (?:area|space)|there)\b/.test(other[1])) throw new Lost(question, `There is no room of that name; there are ${listed(building.rooms.filter((r) => r.name).map((r) => r.name))}`);
    if (/big|large|area|size|m2|square/.test(q)) return `${f1(building.area)} m² of rooms, ${f1(building.gross)} m² over all floors: ${building.rooms.map((r) => `${r.name} ${f1(r.area)}`).join(', ')}.`;
    if (/^describe|\brooms?\b|^what (?:is|does|do|have) (?:it|this|that|there|i|we)\b|look like|tell me about/.test(q)) return building.describe();
    throw new Lost(question, 'Ask what it costs, how big a room is, where the sun shines in, or what is wrong');
}
function aboutRoom(b, r) {
    const doors = r.openings.filter((o) => o.way).map((o) => { const other = o.left === r ? o.right : o.left; return other ? other.name : 'outside'; }), glass = glassOf(r);
    return `${r.name}: ${f1(r.area)} m², ${f2(r.width)} by ${f2(r.length)} m, ${f2(b.plan(r.storey).clear)} m high, on the ${b.storeys[r.storey].name.toLowerCase()}. ${doors.length ? `Doors to ${listed([...new Set(doors)])}. ` : 'No door. '}${glass.length ? `${glass.length} window${glass.length > 1 ? 's' : ''} to the ${listed([...new Set(glass.map((o) => compassName(b.bearing(b.outward(o.edge)))))])}.` : 'No window.'}`;
}