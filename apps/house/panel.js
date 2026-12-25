// apps/house/panel.js: what can be chosen of a house, its rooms and its garden, as controls. They show the house as it
// is; each change goes out as the sentence that makes it (words.js), so that hand and words do the same.

import { clear, h } from '/lib/kit/dom.js';
import { form } from '/lib/kit/float.js';
import { found } from '/lib/kit/ui.js';
import { compassName, Grounds } from '/lib/building/index.js';
import { boxOf } from '/lib/building/plane.js';

const SIDES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], upper = (s) => s[0].toUpperCase() + s.slice(1);
const ROOFS = [['gable', 'Gabled'], ['hip', 'Hipped'], ['shed', 'Shed'], ['flat', 'Flat']];
const WALLS = [['exterior', 'Plastered', 'plastered walls'], ['brick cavity', 'Brick', 'brick walls'], ['timber exterior', 'Timber', 'timber walls']];
const PLANTED = [['Tree', 'an apple tree'], ['Terrace', 'a terrace of 20 m2'], ['Hedge', 'a hedge along the street'], ['Path', 'a path from the front door to the street'], ['Flower bed', 'a bed along the terrace with lavender'], ['Rain garden', 'a rain garden'], ['Fence', 'a fence round the garden']];

const pick = (label, value, list, take) => { const s = h('select', { 'aria-label': label, onchange: () => take(s.value) }, ...list.map(([v, t]) => h('option', { value: v }, t))); if (!list.some(([v]) => v === value)) s.append(h('option', { value: '' }, 'Mixed')); s.value = list.some(([v]) => v === value) ? value : ''; return h('label.pick', null, h('span', null, label), s); };
const number = (label, value, unit, { step = 1, digits = 0, min = 0, name = label, title = '' }, take) => { const i = h('input', { type: 'number', step: String(step), min: String(min), value: value.toFixed(digits), 'aria-label': name, onchange: () => { const v = Number(i.value); if (v > 0) take(v); else i.value = value.toFixed(digits); } }); return h('label', { title }, h('span', null, label), i, h('i', null, unit)); };
const tick = (label, on, take, title = '') => h('label.tick', { title }, h('input', { type: 'checkbox', checked: on, 'aria-label': label, onchange: (e) => take(e.target.checked) }), ` ${label}`);

/** The house itself. `say(sentence)` makes a change. */
export function houseControls(box, building, { people, wheelchair }, say) {
    const outer = building.plan(0).net.edges.filter((e) => e.exterior), types = [...new Set(outer.map((e) => e.wall.type))], wall = building.wallTypes[types[0]], filled = wall && wall.layers.find((l) => l.material === 'insulation'), { roof } = building;
    clear(box).append(h('h2', null, 'House'),
        pick('Roof', roof.kind, ROOFS, (v) => v && say(`${v} roof`)),
        pick('Walls', types.length === 1 ? types[0] : null, WALLS.map(([v, t]) => [v, t]), (v) => v && say(WALLS.find(([k]) => k === v)[2])),
        pick('Garden side', compassName(building.site.north + 180), SIDES.map((s) => [s, upper(s.replace('-', ' '))]), (v) => v && say(`garden to the ${v}`)),
        h('div.fields', null,
            roof.kind === 'flat' ? null : number('Roof pitch', roof.pitch, '°', { min: 5 }, (v) => say(`roof ${v} degrees`)),
            filled ? number('Insulation', filled.thickness * 100, 'cm', { title: 'In the outer walls' }, (v) => say(`insulation ${v} cm`)) : null,
            number('Room height', building.plan(0).clear, 'm', { step: 0.05, digits: 2, min: 2 }, (v) => say(`rooms ${v} m high`)),
            number('People', people, '', { min: 1 }, (v) => say(`for ${Math.round(v)} people`))),
        tick('Heat recovery', !!building.recovery, (on) => say(on ? 'heat recovery' : 'no heat recovery'), 'A ventilation unit warms the fresh air with the used'),
        tick('Wheelchair', wheelchair, (on) => say(on ? 'wheelchair' : 'no wheelchair')));
}

/** The rooms with their sizes; `show(room)` finds one on the plan. */
export function roomControls(box, building, say, show) {
    clear(box).append(h('h2', null, 'Rooms', h('small', null, `${building.area.toFixed(0)} m²`)));
    building.storeys.forEach((s, n) => {
        const rooms = building.plan(n).rooms.filter((r) => r.id);
        if (building.storeys.length > 1 && rooms.length) box.append(h('h3', null, s.name));
        box.append(h('div.fields', null, ...rooms.map((r) => { const row = number(r.name, r.area, 'm²', { step: 0.5, digits: 1, min: 1, name: `${r.name}, size` }, (v) => say(`the ${r.name} ${v} m2`)); row.firstChild.replaceWith(h('button.link', { type: 'button', title: 'Show it on the plan', onclick: (e) => { e.preventDefault(); show(r); } }, r.name)); return row; })));
    });
}

/** The garden, while it is shown. */
export function gardenControls(box, building, say) {
    const g = Grounds.of(building);
    clear(box).append(h('h2', null, 'Garden'));
    if (!g) { box.append(h('button.main', { type: 'button', onclick: () => say('a garden') }, 'Lay one out')); return; }
    const { size: [wide, deep] } = boxOf(g.plot), plot = (w, d) => say(`the plot is ${w.toFixed(1)} by ${d.toFixed(1)} m`);
    box.append(h('div.fields', null, number('Plot width', wide, 'm', { digits: 1 }, (v) => plot(v, deep)), number('Plot depth', deep, 'm', { digits: 1 }, (v) => plot(wide, v))),
        h('h3', null, 'Add'), h('div.adds', null, ...PLANTED.map(([name, sentence]) => h('button', { type: 'button', onclick: () => say(sentence) }, name))));
}

/** Asks for a new house: the sentence that describes it, or null. */
export function askHouse() {
    const id = (n, el) => { el.id = `ask-${n}`; return el; }, choice = (n, list, value) => { const s = id(n, h('select', null, ...list.map(([v, t]) => h('option', { value: v }, t)))); s.value = value; return s; };
    const people = id('people', h('input', { type: 'number', min: '1', max: '8', value: '4' })), floors = choice('floors', [['1', 'One'], ['2', 'Two'], ['3', 'Three']], '2'), area = id('area', h('input', { type: 'number', min: '25', step: '5', placeholder: 'any', 'aria-label': 'Size in m²' })), side = choice('side', SIDES.map((s) => [s, upper(s.replace('-', ' '))]), 'south');
    const extras = [['Study', 'a study'], ['Guest room', 'a guest room'], ['Utility room', 'a utility room'], ['Garage', 'a garage'], ['Open kitchen', 'open plan'], ['Wheelchair', 'wheelchair accessible']].map(([t, words]) => { const c = h('input', { type: 'checkbox' }); return { c, words, el: h('label.tick', null, c, ` ${t}`) }; });
    return form('New house', 'Find plans', [['People', people], ['Floors', floors], ['Size, m²', area], ['Garden to the', side], ['With', h('div.extras', { id: 'ask-extras' }, ...extras.map((e) => e.el))]], () => {
        const n = Math.round(Number(people.value)), size = Number(area.value);
        if (!(n >= 1 && n <= 8)) throw new Error('One to eight people');
        if (area.value && !(size >= 25)) throw new Error('At least 25 m²');
        return [`a house for ${n} people on ${floors.value} floor${floors.value === '1' ? '' : 's'}`, size ? `${size} m2` : '', `garden to the ${side.value}`, ...extras.filter((e) => e.c.checked).map((e) => e.words)].filter(Boolean).join(', ');
    });
}

// What a rule finds, in two or three words; its numbers with their unit, and whether the limit is the least or the most.
const RULES = {
    rooms: ['Without a name'], area: ['Too small', 'm²', 1, 'least'], width: ['Too narrow', 'm', 2, 'least'], daylight: ['Too little window'], height: ['Ceiling too low', 'm', 2, 'least'], corridor: ['Too narrow to pass', 'm', 2, 'least'],
    opening: ['Runs into a wall'], door: ['Too narrow a door', 'm', 2, 'least'], swing: ['The door hits something'], stair: ['Stair not comfortable'], escape: ['Too far to a way out', 'm', 1, 'most'], insulation: ['Insulated too little', 'W/m²K', 2, 'most'],
    heat: ['Takes much to heat', 'kWh/m²', 0, 'most'], wheelchair: ['Not for a wheelchair'], 'garden place': ['Lies on something'], 'garden tree': ['Stands too close'], 'garden path': ['Too steep'], 'garden light': ['Wrong light for its plants'], 'garden rain': ['Rain garden'], 'garden shade': ['Trees will shade a window'],
};
/** A finding as a row; `where` is the thing or room it is about. */
export function findingRow(f, where, go) {
    const [detail, unit, digits, limit] = RULES[f.rule] || [f.says], sized = unit && Number.isFinite(f.value) && Number.isFinite(f.limit);
    return found({ what: where, detail, value: sized ? `${f.value.toFixed(digits)} ${unit}` : '', badge: sized ? `${f.limit.toFixed(digits)} at ${limit}` : '', tone: 'warn', why: `${f.says} ${f.remedy}`, go });
}
