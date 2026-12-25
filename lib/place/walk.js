// lib/place/walk.js: which streets can be walked, and where a wheelchair gets.

import { minutes, Answer, capital, counted, far, listed, share } from './words.js';

const YES = /^(yes|designated|permissive|official|destination|customers)$/, NO = /^(no|private|discouraged|use_sidepath)$/;
const ROUGH = /^(sett|cobblestone|unhewn_cobblestone|gravel|pebblestone|unpaved|ground|dirt|earth|grass|sand|mud|woodchips|grass_paver|fine_gravel)$/;
const BUMPY = /^(bad|very_bad|horrible|very_horrible|impassable)$/;
/** Slopes a wheelchair does with ease, and at all: 1 in 20, and 1 in 12. */
export const EASY = 0.05, STEEP = 1 / 12;

/** Gives each piece `walk` and `wheels`: { grade, why }. */
export function judge(here) {
    const { ways } = here;
    for (const s of ways.pieces) s.walk = walkOf(s, ways);
    for (const s of ways.pieces) s.wheels = wheelsOf(s);
}

function walkOf(s, ways) {
    const { p, base } = s, foot = String(p.foot || ''), allowed = YES.test(foot);
    if (NO.test(foot) && foot !== 'use_sidepath') return { grade: 'no', why: 'walking is not allowed' };
    if (/^(no|private)$/.test(String(p.access || '')) && !allowed) return { grade: 'no', why: 'it is private' };
    if (base === 'motorway' || base === 'busway' && !allowed) return { grade: 'no', why: base === 'motorway' ? 'it is a motorway' : 'it is for buses only' };
    if (!s.cars) return base === 'cycleway' && !allowed && !YES.test(String(p.segregated || '')) ? { grade: 'shared', why: 'it is shared with bicycles' } : { grade: 'good', why: s.steps ? 'steps, for those on foot' : 'a path without cars' };
    if (base === 'living_street') return { grade: 'good', why: 'cars go at walking pace' };
    const side = ['sidewalk', 'sidewalk:both', 'sidewalk:left', 'sidewalk:right'].map((k) => String(p[k] || '')).filter(Boolean);
    if (side.some((v) => !/^(no|none)$/.test(v))) return { grade: 'good', why: side.includes('separate') ? 'a path runs beside it' : 'it has a pavement' };
    // A footpath of its own along the road says the same.
    if (['trunk', 'primary', 'secondary', 'tertiary', 'unclassified'].includes(base)) {
        const beside = ways.about(s.x, s.y, 16).some((q) => !q.cars && !q.steps && Math.abs(q.dx * s.dx + q.dy * s.dy) > 0.9 && Math.hypot(q.x - s.x, q.y - s.y) < q.metres / 2 + s.metres / 2);
        if (beside) return { grade: 'good', why: 'a path runs beside it' };
    }
    const none = side.length > 0;
    if (s.speed <= 31 && s.traffic <= 1500) return { grade: 'shared', why: `one walks on the road, with few cars at ${Math.round(s.speed)} km/h` };
    if (base === 'trunk' && !allowed) return { grade: 'no', why: `cars go at ${Math.round(s.speed)} km/h and there is no pavement` };
    return { grade: 'poor', why: `${none ? 'it has no pavement' : 'no pavement is on the map'}, and cars go at ${Math.round(s.speed)} km/h` };
}

function wheelsOf(s) {
    const { p, walk } = s, said = String(p.wheelchair || ''), up = Math.abs(s.slope), pc = `${Math.round(up * 100)}%`;
    if (walk.grade === 'no') return { grade: 'no', why: walk.why };
    if (said === 'no') return { grade: 'no', why: 'the map says that it is not for wheelchairs' };
    if (s.steps && !(YES.test(String(p['ramp:wheelchair'] || '')) || said === 'yes')) return { grade: 'no', why: `${p.step_count ? `${p.step_count} ` : ''}steps without a ramp` };
    if (said === 'yes') return { grade: 'easy', why: 'the map says that it is for wheelchairs' };
    if (parseFloat(p.width) < 0.9) return { grade: 'no', why: `it is ${p.width} m wide` };
    if (BUMPY.test(p.smoothness)) return { grade: 'no', why: 'its surface is in a bad state' };
    if (up > STEEP) return { grade: 'no', why: `it rises by ${pc}` };
    if (walk.grade === 'poor') return { grade: 'hard', why: walk.why };
    if (up > EASY) return { grade: 'hard', why: `it rises by ${pc}` };
    if (ROUGH.test(p.surface)) return { grade: 'hard', why: `its surface is ${String(p.surface).replace(/_/g, ' ')}` };
    if (String(p.kerb || '') === 'raised') return { grade: 'hard', why: 'there is a raised kerb' };
    return { grade: 'easy', why: 'even, firm and nowhere steep' };
}

/** Seconds on foot, for one who walks `speed` km/h on the level. */
export const onFoot = (speed = 5) => (s, forward) => (s.walk.grade === 'no' ? Infinity : (forward ? s.there : s.back) * 5 / speed);
/** Seconds in a wheelchair; what is hard takes longer, so that ways around are taken. */
export const onWheels = (speed = 4) => (s) => (s.wheels.grade === 'no' ? Infinity : s.metres * 3.6 / speed * (s.wheels.grade === 'hard' ? 2 : 1));

const metresOf = (pieces) => pieces.reduce((m, s) => m + s.metres, 0);

export function walkable(here) {
    const { pieces } = here.ways, all = metresOf(pieces), by = {};
    for (const g of ['good', 'shared', 'poor', 'no']) by[g] = pieces.filter((s) => s.walk.grade === g);
    const at = (g) => metresOf(by[g]) / all, sentences = [];
    sentences.push(`${share(at('good') + at('shared'))} of ${far(all)} of streets and paths can be walked well${by.shared.length ? `, ${share(at('shared'))} of them on the road itself, where cars are few and slow` : ''}.`);
    for (const e of here.byStreet(by.poor).slice(0, 3)) sentences.push(`${e.name} is poor to walk for ${far(e.metres)}: ${e.pieces[0].walk.why}.`);
    const reasons = new Map();
    for (const e of here.byStreet(by.no)) reasons.set(e.pieces[0].walk.why, [...(reasons.get(e.pieces[0].walk.why) || []), e.name]);
    for (const [why, names] of [...reasons].slice(0, 3)) sentences.push(`${listed(names.slice(0, 4))} cannot be walked: ${why}.`);
    // Homes whose street has no good way on foot.
    const badly = here.homes.filter((h) => h.on && h.on.piece.walk.grade === 'poor').reduce((n, h) => n + h.homes, 0), off = here.homes.filter((h) => !h.on).reduce((n, h) => n + h.homes, 0);
    if (badly) sentences.push(`${capital(counted(badly, 'home'))} ${badly === 1 ? 'stands' : 'stand'} on such a poor street.`);
    if (off) sentences.push(`${capital(counted(off, 'home'))} ${off === 1 ? 'has' : 'have'} no way to walk on within 200 m on the map.`);
    if (!by.poor.length && !by.no.length) sentences.push('No street is closed to those on foot or without a safe place for them.');
    const layer = here.lines(pieces, (s) => ({ grade: s.walk.grade, why: s.walk.why }));
    return new Answer(here, {
        sentences, layer, shares: { good: at('good'), shared: at('shared'), poor: at('poor'), no: at('no') },
        assumed: ['Speeds and traffic that the map does not tell are taken by the class of the street.', 'A street whose pavement nobody has put on the map counts as one without.'],
        draw: () => ({ title: 'Where one can walk', layers: here.sorts(layer, 'grade', [['good', 'Pavement or path', '#2b7a78', 3.2], ['shared', 'On a quiet road', '#8cc0b8', 3.2], ['poor', 'Beside fast cars', '#e08a2e', 3.6], ['no', 'Not to be walked', '#a63a2b', 3.2]]) }),
    });
}

export function wheels(here, { from, to } = {}) {
    const { ways } = here, { pieces } = ways, layer = here.lines(pieces, (s) => ({ grade: s.wheels.grade, why: s.wheels.why, slope: s.slope }));
    const assumed = [`A slope of up to ${Math.round(EASY * 100)}% counts as easy and one over ${Math.round(STEEP * 100)}% as too steep; kerbs are only known where the map has them.`];
    const looks = here.sorts(layer, 'grade', [['easy', 'Easy', '#2b7a78', 3], ['hard', 'Hard', '#e0a02e', 3.4], ['no', 'Not in a wheelchair', '#a63a2b', 3.4]]);
    if (from || to) return wayOnWheels(here, from, to, { looks, assumed });

    const all = metresOf(pieces), at = (g) => metresOf(pieces.filter((s) => s.wheels.grade === g)) / all, sentences = [];
    sentences.push(`${share(at('easy'))} of the streets are easy in a wheelchair, ${share(at('hard'))} are hard and ${share(at('no'))} are closed to it.`);
    // Why, by street: steep ones, rough ones and steps.
    const steep = here.byStreet(pieces.filter((s) => !s.steps && s.walk.grade !== 'no' && Math.abs(s.slope) > EASY && s.wheels.grade !== 'easy')).slice(0, 3);
    if (steep.length) sentences.push(`Steep: ${listed(steep.map((e) => `${e.name} (up to ${Math.round(100 * Math.max(...e.pieces.map((s) => Math.abs(s.slope))))}%)`))}.`);
    const rough = here.byStreet(pieces.filter((s) => s.wheels.grade !== 'easy' && ROUGH.test(s.p.surface) && s.walk.grade !== 'no')).slice(0, 3);
    if (rough.length) sentences.push(`Rough underfoot: ${listed(rough.map((e) => `${e.name} (${String(e.pieces[0].p.surface).replace(/_/g, ' ')})`))}.`);
    const flights = new Map();
    for (const s of pieces) if (s.steps && s.wheels.grade === 'no') flights.set(s.p, s);
    if (flights.size) {
        const first = [...flights.values()].slice(0, 3);
        sentences.push(`${capital(counted(flights.size, 'flight'))} of steps ${flights.size === 1 ? 'has' : 'have'} no ramp: ${listed(first.map((s) => `${s.name || here.spot(s.x, s.y)}${s.p.step_count ? ` (${s.p.step_count} steps)` : ''}`))}${flights.size > 3 ? ' and others' : ''}.`);
    }
    // The largest part that hangs together, and the homes outside of it that one can walk to.
    const main = largest(ways, (s) => s.wheels.grade !== 'no');
    const cut = here.homes.filter((h) => h.on && !(h.on.piece.wheels.grade !== 'no' && main.has(h.on.piece.a))), lost = cut.reduce((n, h) => n + h.homes, 0);
    if (lost) {
        const streets = here.byStreet(cut.map((h) => h.on.piece));
        sentences.push(`${capital(counted(lost, 'home'))}${streets.length ? `, on ${listed(streets.slice(0, 3).map((e) => e.name))},` : ''} cannot be reached in a wheelchair from the rest of the place.`);
    } else if (here.homeCount) sentences.push('All homes hang together by ways that a wheelchair can take.');
    const marks = cut.length ? [{ data: here.points(cut, (h) => ({ homes: h.homes })), as: 'place', fill: '#a63a2b', radius: 2.6, width: 0.8, title: 'Home cut off' }] : [];
    return new Answer(here, { sentences, layer, assumed, shares: { easy: at('easy'), hard: at('hard'), no: at('no') }, cutOff: lost, homes: cut, draw: () => ({ title: 'In a wheelchair', layers: [...looks, ...marks] }) });
}

function wayOnWheels(here, from, to, { looks, assumed }) {
    if (!from || !to) throw new TypeError('place: a way on wheels needs `from` and `to`');
    const { ways } = here, a = here.onto(from, 'the start'), b = here.onto(to, 'the end'), feet = ways.route(a, b, onFoot());
    const chair = (s) => { const w = ways.near(s.x, s.y, { within: 60, which: (q) => q.wheels.grade !== 'no' }); return w; }, c = chair(a), d = chair(b), way = c && d ? ways.route(c, d, onWheels()) : null, sentences = [];
    if (!feet) sentences.push('There is no way between them, on foot or on wheels.');
    else if (!way) {
        // What on the way on foot is in the way.
        const stop = feet.pieces.find((s) => s.piece.wheels.grade === 'no');
        sentences.push(`There is no way in a wheelchair, though it is ${far(feet.metres)} on foot.`);
        if (stop) sentences.push(`${capital(here.spot(stop.piece.x, stop.piece.y))} is in the way: ${stop.piece.wheels.why}.`);
    } else {
        const more = way.metres - feet.metres, hard = way.pieces.filter((s) => s.piece.wheels.grade === 'hard'), stop = feet.pieces.find((s) => s.piece.wheels.grade === 'no');
        sentences.push(`In a wheelchair it is ${far(way.metres)}, about ${minutes(way.metres * 3.6 / 4)}${more > 20 ? `, ${far(more)} more than on foot` : ', as short as on foot'}.`);
        if (stop && more > 20) sentences.push(`The shorter way is closed at ${here.spot(stop.piece.x, stop.piece.y)}: ${stop.piece.wheels.why}.`);
        if (hard.length) sentences.push(`${capital(far(hard.reduce((m, s) => m + s.piece.metres * s.share, 0)))} of it are hard: ${[...new Set(hard.map((s) => s.piece.wheels.why))].slice(0, 2).join('; ')}.`);
        else sentences.push('None of it is steep or rough.');
    }
    const layers = [...looks.map((l) => ({ ...l, opacity: 0.45, width: 2 }))];
    if (feet) layers.push({ data: here.layer(1, [feet.xy], [{}]), as: 'route', stroke: '#5a6470', width: 2.4, dash: [5, 4], casing: null, title: 'On foot', detail: 0 });
    if (way) layers.push({ data: here.layer(1, [way.xy], [{}]), as: 'route', stroke: '#1d4f91', width: 4, title: 'In a wheelchair', detail: 0 });
    return new Answer(here, { sentences, assumed, way, feet, draw: () => ({ title: 'The way in a wheelchair', layers }) });
}

/** The nodes of the largest part whose pieces are all allowed. */
export function largest(ways, allowed) {
    const seen = new Uint8Array(ways.nodes.length);
    let best = new Set(), most = 0;
    for (const { i } of ways.nodes) {
        if (seen[i]) continue;
        const part = new Set([i]), todo = [i];
        let metres = 0;
        seen[i] = 1;
        while (todo.length) {
            const n = todo.pop();
            for (const k of ways.nodes[n].pieces) {
                const s = ways.pieces[k];
                if (!allowed(s)) continue;
                metres += s.metres / 2;
                for (const m of [s.a, s.b]) if (!seen[m]) seen[m] = 1, part.add(m), todo.push(m);
            }
        }
        if (metres > most) most = metres, best = part;
    }
    return best;
}
