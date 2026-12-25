// lib/place/near.js: what is within some minutes on foot, of one place or of all homes.

import { DAILY, KINDS } from './kinds.js';
import { Answer, capital, counted, listed, minutes as said, share } from './words.js';
import { onFoot, onWheels } from './walk.js';
import { cutPiece } from './ways.js';

/** Seconds from every node to the nearest of some things, as Ways.search gives them, with `things` by root. */
export function toNearest(here, things, cost, limit = Infinity) {
    const doors = [], whose = [];
    for (const t of things) for (const d of here.doors(t)) doors.push(d), whose.push(t);
    const found = here.ways.search(doors, cost, { back: true, limit });
    return { ...found, whose, doors };
}
/** The nearest of them from a point on the ways: { seconds, thing, door, node }. */
export function nearestTo(here, found, on) {
    const at = here.ways.valueAt(found, on);
    return { seconds: at.value, thing: at.root >= 0 ? found.whose[at.root] : null, door: at.root >= 0 ? found.doors[at.root] : null, node: at.node };
}
const straight = (on, speed) => on.metres * 1.2 * 3.6 / speed;   // from the door to the street, not quite straight

export function within(here, from, { minutes = 15, speed = 5, wheels = false } = {}) {
    if (from && !Array.isArray(from) && from.at === undefined) return within(here, null, from);
    const cost = wheels ? onWheels(speed) : onFoot(speed), how = wheels ? 'in a wheelchair' : 'on foot', most = minutes * 60;
    const assumed = [`Walking is reckoned at ${speed} km/h on the level, slower where it is steep; waiting at roads is not in it.`, 'What is not on the map, or lies beyond its edge, counts as not there.'];
    return from ? ofPlace(here, from, { minutes, speed, cost, how, most, assumed }) : ofHomes(here, { minutes, speed, cost, how, most, assumed });
}

function ofPlace(here, from, { minutes, speed, cost, how, most, assumed }) {
    const place = Array.isArray(from) ? from : from.at, on = here.onto(place, 'the place'), first = straight(on, speed), found = here.ways.search([on], cost), list = [], [x, y] = here.surface.xy(place);
    for (const kind of Object.keys(KINDS)) {
        if (kind === 'bench' || kind === 'crossing' || kind === 'water') continue;
        for (const thing of here.of(kind)) {
            const seconds = first + Math.min(Infinity, ...here.doors(thing).map((d) => here.ways.valueAt(found, d).value + (thing.area > 1500 ? 0 : straight(d, speed))));
            if (seconds < Infinity) list.push({ kind, thing, name: thing.name, seconds, minutes: seconds / 60 });
        }
    }
    list.sort((a, b) => a.seconds - b.seconds);
    const near = list.filter((e) => e.seconds <= most), sentences = [], call = (e) => (e.name ? e.name : KINDS[e.kind].one), firsts = [];
    for (const e of near) if (!firsts.some((f) => f.kind === e.kind)) firsts.push(e);
    const missing = DAILY.filter((k) => !firsts.some((f) => f.kind === k)), all = DAILY.length - missing.length;
    sentences.push(`Within ${minutes} minutes ${how} of ${here.spot(x, y)} there ${all === 1 ? 'is' : 'are'} ${all} of the ${DAILY.length} things for every day.`);
    if (firsts.length) sentences.push(`${capital(listed(firsts.slice(0, 7).map((e) => `${call(e)} (${Math.max(1, Math.round(e.minutes))} min)`)))}.`);
    if (missing.length) {
        const later = missing.map((k) => list.find((e) => e.kind === k)).filter(Boolean), none = missing.filter((k) => !list.some((e) => e.kind === k));
        if (later.length) sentences.push(`Further away: ${listed(later.map((e) => `${KINDS[e.kind].one}, ${said(e.seconds)}`))}.`);
        if (none.length) sentences.push(`Not on the map at all: ${listed(none.map((k) => KINDS[k].one), 'or')}.`);
    }
    // The streets that are reached, the last ones in part.
    const { pieces } = here.ways, shapes = [], rows = [], left = (n) => most - first - found.value[n];
    for (const s of pieces) {
        const there = cost(s, true), back = cost(s, false);
        if (there === Infinity && back === Infinity) continue;
        const a = Math.max(0, left(s.a)) / there, b = Math.max(0, left(s.b)) / back, time = (first + Math.min(found.value[s.a], found.value[s.b])) / 60;
        if (a + b >= 1) shapes.push(s.xy), rows.push({ minutes: time });
        else {
            if (a > 0.02) shapes.push(cutPiece(s, 0, a)), rows.push({ minutes: time });
            if (b > 0.02) shapes.push(cutPiece(s, 1 - b, 1)), rows.push({ minutes: time });
        }
    }
    const reached = shapes.length ? here.layer(1, shapes, rows) : null, area = reached ? bro.geo.union(bro.geo.buffer(reached, 35, { steps: 4 })) : null;
    const homes = here.homes.filter((h) => h.on && first + here.ways.valueAt(found, h.on).value <= most).reduce((n, h) => n + h.homes, 0);
    if (homes) sentences.push(`${capital(counted(homes, 'home'))} ${homes === 1 ? 'is' : 'are'} as near.`);
    return new Answer(here, {
        sentences, assumed, near, list, missing, homes, area, reached,
        draw: () => ({
            title: `${minutes} minutes ${how}`,
            under: area ? [{ data: area, as: 'area', fill: '#2b7a7826', stroke: '#2b7a78', width: 1.2, title: `Within ${minutes} minutes`, smallest: 0, label: false }] : [],
            layers: [
                ...(reached ? [{ data: reached, as: 'route', value: 'minutes', classes: [5, 10, 15].filter((m) => m < minutes), ramp: ['#0f4c4a', '#3f9b95', '#a9d6cf'], width: 2.6, casing: null, title: 'Minutes', detail: 0 }] : []),
                ...(firsts.length ? [{ data: here.points(firsts.map((e) => e.thing), (t, i) => ({ name: `${call(firsts[i])}, ${Math.max(1, Math.round(firsts[i].minutes))} min` })), as: 'place', fill: '#b3402a', label: 'name' }] : []),
                { data: here.points([{ x, y }], () => ({ name: 'from here' })), as: 'place', fill: '#1d2b3a', radius: 6, label: 'name' },
            ],
        }),
    });
}

function ofHomes(here, { minutes, speed, cost, how, most, assumed }) {
    if (!here.homeCount) throw new RangeError('place: there are no homes on the map; give a place to start from');
    const kinds = {}, has = new Map(here.homes.map((h) => [h.i, []]));
    for (const kind of DAILY) {
        const found = toNearest(here, here.of(kind), cost);
        let some = 0;
        for (const h of here.homes) {
            if (!h.on || !found.whose.length) continue;
            const seconds = nearestTo(here, found, h.on).seconds + straight(h.on, speed);
            if (seconds <= most) has.get(h.i).push(kind), some += h.homes;
        }
        kinds[kind] = some / here.homeCount;
    }
    const full = here.homes.reduce((n, h) => n + (has.get(h.i).length === DAILY.length ? h.homes : 0), 0) / here.homeCount, order = DAILY.filter((k) => here.of(k).length).sort((a, b) => kinds[a] - kinds[b]), none = DAILY.filter((k) => !here.of(k).length), sentences = [];
    sentences.push(none.length ? `${capital(listed(none.map((k) => KINDS[k].one), 'or'))} is not on the map, so no home has everything for every day within ${minutes} minutes ${how}.` : `${share(full)} of the homes have everything for every day within ${minutes} minutes ${how}.`);
    if (order.length) {
        const poor = order.filter((k) => kinds[k] < 0.9).slice(0, 3), good = order.filter((k) => kinds[k] >= 0.9);
        if (poor.length) sentences.push(`Most often too far: ${listed(poor.map((k) => `${KINDS[k].one} (${share(kinds[k])} of homes have one near enough)`))}.`);
        if (good.length) sentences.push(`Near nearly every home: ${listed(good.map((k) => KINDS[k].one))}.`);
    }
    const worst = [...here.homes].filter((h) => h.on).sort((a, b) => has.get(a.i).length - has.get(b.i).length)[0];
    if (worst && has.get(worst.i).length < order.length) sentences.push(`Least has the house at ${here.spot(worst.x, worst.y)}: ${has.get(worst.i).length ? listed(has.get(worst.i).map((k) => KINDS[k].one)) : 'none of it'}.`);
    return new Answer(here, {
        sentences, assumed, kinds, full, homes: here.homes.map((h) => ({ ...h, has: has.get(h.i) })),
        draw: () => ({ title: `Everyday things within ${minutes} minutes ${how}`, layers: [{ data: here.points(here.homes, (h) => ({ count: has.get(h.i).length })), as: 'place', value: 'count', classes: [2, 4, 6, DAILY.length], ramp: ['#a63a2b', '#e08a2e', '#ecd9a0', '#7fbdb3', '#1f6b66'], radius: 3, width: 0.5, title: `Of ${DAILY.length} things for every day` }] }),
    });
}
