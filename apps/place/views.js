// views.js: what can be shown of a place, one button each, and the questions they put to
// lib/place. A question is its kind and its options, which are plain data: a button, a
// sentence (ask.js) and a file (placefile.js) all come to it by `asking`.

import { USUAL } from '/lib/place/index.js';
import { listed } from '/lib/place/words.js';

export const VIEWS = [
    ['walk', 'Walking', 'Which streets are good to walk'], ['wheels', 'Wheelchair', 'Where a wheelchair can and cannot go'],
    ['shade', 'Shade', 'Which streets are in the shade, hour by hour'], ['noise', 'Noise', 'How loud the roads are'],
    ['reach', 'In reach', 'What is near enough to walk to'], ['way', 'Way', 'The way from one place to another'],
    ['sight', 'In sight', 'What one sees from a spot, and from where a thing is seen'], ['missing', 'Missing', 'Where a bench, a stop or a crossing is missing'],
    ['water', 'Heavy rain', 'Where the water goes and stands'], ['site', 'Best spot', 'The best place for something new'],
];

const streetOf = (p, name) => (name ? p.ways.pieces.filter((s) => s.name === name) : []);
const RUNS = {
    walkable: () => (p) => p.walkable(),
    wheels: ({ from, to }) => (p) => p.wheels(to ? { from, to } : {}),
    shade: ({ day, street }) => (p) => {
        const a = p.shade({ day }), pieces = streetOf(p, street), sum = pieces.reduce((m, s) => m + s.metres, 0);
        if (sum) a.sentences.unshift(`${street} has about ${(pieces.reduce((m, s) => m + s.metres * a.sun(s), 0) / sum).toFixed(1)} hours of sun from 8 to 20 o'clock.`);
        return a;
    },
    coolWay: (way) => (p) => p.coolWay(way),
    noise: ({ night, street, quiet }) => (p) => {
        const a = p.noise({ night: !!night }), e = street && a.loudest.find((l) => l.name === street), least = a.loudest.slice(-3).reverse();
        if (quiet && least.length) a.sentences.unshift(`The quietest streets are ${listed(least.map((l) => l.name))}, with ${Math.round(least[0].level)} to ${Math.round(least[least.length - 1].level)} dB(A).`);
        if (e) a.sentences.unshift(`${street} has ${Math.round(e.level)} dB(A) 25 m beside it, number ${a.loudest.indexOf(e) + 1} of ${a.loudest.length} streets.`);
        return a;
    },
    missing: ({ what }) => (p) => p.missing(what ? { what } : {}),
    within: ({ from, minutes, wheels }) => (p) => {
        const how = { minutes, ...(wheels ? { wheels: true, speed: 4 } : {}) };
        return from ? p.within(from, how) : p.within(how);
    },
    water: ({ rain }) => (p) => p.water({ rain }),
    // What stands on the ground is looked for at the height of a person.
    sight: ({ from, to }) => (p) => p.sight(from ? { from, ...(to ? { to } : {}) } : { to, ...(p.surface.building[p.surface.at(...p.surface.xy(to))] >= 0 ? {} : { target: 2 }) }),
    // Without heights nothing is known of slopes and of water.
    site: ({ what }) => (p) => {
        if (p.heights) return p.siteFor(what);
        const [head, tail = ''] = what.split(':'), all = (tail.trim() || USUAL[head.trim()] || '').split(',').map((w) => w.trim()).filter(Boolean), left = all.filter((w) => !BY_HEIGHTS.includes(w));
        if (!left.length) throw new RangeError(`Whether a place is ${all.join(' and ')} is told by heights, and there are none here`);
        const a = p.siteFor(left.length ? `${head}: ${left.join(', ')}` : what);
        if (left.length < all.length) a.assumed.push(`Whether it is ${all.filter((w) => !left.includes(w)).join(' and ')} is not known: there are no heights here.`);
        return a;
    },
};
/** Wishes that only heights can tell of. */
export const BY_HEIGHTS = ['level', 'dry'];

/** A question: { act: 'ask', kind, options, notes, day, hour, run(place), draw, of }; `of` is the place that is looked at. */
export function asking(kind, options, { day, hour, notes = [] }) {
    const o = kind === 'shade' ? { ...options, day } : kind === 'coolWay' ? { ...options, day, hour } : options;
    return { act: 'ask', kind, options: o, notes, day, hour, run: RUNS[kind](o), draw: kind === 'shade' ? { hour } : {}, ...(kind === 'sight' && o.to ? { of: o.to } : {}) };
}

// ---- what a view is set to --------------------------------------------------------------------

/** The view that shows a question, and its settings: [key, settings]. Ends of ways and the like are the pins on the map, not settings. */
export function settingsOf({ kind, options: o }) {
    if (kind === 'walkable') return ['walk', {}];
    if (kind === 'wheels') return o.to ? ['way', { wheels: true }] : ['wheels', {}];
    if (kind === 'coolWay') return ['way', { wheels: false }];
    if (kind === 'shade') return ['shade', { street: o.street }];
    if (kind === 'noise') return ['noise', { night: !!o.night, street: o.street }];
    if (kind === 'missing') return ['missing', { what: o.what || ['bench', 'stop', 'crossing'] }];
    if (kind === 'within') return ['reach', { minutes: o.minutes, wheels: !!o.wheels, homes: !o.from }];
    if (kind === 'water') return ['water', { rain: o.rain }];
    if (kind === 'sight') return ['sight', { mode: o.from ? (o.to ? 'line' : 'from') : 'to', to: o.to || null }];
    return ['site', { what: o.what }];
}
export const FIRST = {
    walk: {}, wheels: {}, shade: {}, noise: { night: false }, reach: { minutes: 15, wheels: false, homes: false }, way: { wheels: false },
    sight: { mode: 'to', to: null }, missing: { what: ['bench', 'stop', 'crossing'] }, water: { rain: 50 }, site: { what: `playground: ${USUAL.playground}` },
};

/** The tallest building with a name, or the tallest: what is looked at when nothing was chosen. */
export function landmark(here) {
    const tall = (list) => list.reduce((a, b) => (!a || b.high > a.high ? b : a), null), all = here.buildings.filter((b) => b.at);
    return tall(all.filter((b) => b.name)) || tall(all);
}

/** The question that a view puts with its settings and the pins: [kind, options], or null while something is still to be chosen. */
export function questionOf(key, s, { here, marks }) {
    if (key === 'walk') return ['walkable', {}];
    if (key === 'wheels') return ['wheels', {}];
    if (key === 'shade') return ['shade', { street: s.street }];
    if (key === 'noise') return ['noise', { night: s.night, street: s.street }];
    if (key === 'reach') return ['within', { from: s.homes ? null : marks.a || here.middle, minutes: s.minutes, wheels: s.wheels }];
    if (key === 'way') return marks.a && marks.b ? [s.wheels ? 'wheels' : 'coolWay', { from: marks.a, to: marks.b }] : null;
    if (key === 'missing') return s.what.length ? ['missing', { what: s.what }] : null;
    if (key === 'water') return here.heights ? ['water', { rain: s.rain }] : null;
    if (key === 'site') return ['site', { what: s.what }];
    const known = landmark(here), to = s.to || known && known.at;
    if (s.mode === 'from' || !to) return ['sight', { from: marks.a || here.middle }];
    return ['sight', s.mode === 'line' ? { from: marks.a || here.middle, to } : { to }];
}

/** The pins that a view goes by. */
export const pinsOf = (key, s) => (key === 'way' ? ['a', 'b'] : key === 'reach' && !s.homes || key === 'sight' && s.mode !== 'to' ? ['a'] : key ? [] : ['a', 'b']);
