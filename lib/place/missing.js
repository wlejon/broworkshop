// lib/place/missing.js: where a bench, a bus stop or a crossing would help most, and why.
//
// It goes by the walks that homes make: each to the nearest grocer, school, doctor, stop and
// so on. What many of them pass matters more.

import { ERRANDS, KINDS } from './kinds.js';
import { Answer, capital, counted, far, listed } from './words.js';
import { nearestTo, toNearest } from './near.js';
import { onFoot } from './walk.js';

const BUS = /^(primary|secondary|tertiary|unclassified|trunk|busway)$/;
const WALKED = 400, SEAT = 200, BUSY = 3000;     // metres to a stop, metres between seats, vehicles a day
const metresOnFoot = (s) => (s.walk.grade === 'no' ? Infinity : s.metres);

/**
 * The walks of all homes to what they need: { passing (by piece, how many homes' walks go
 * along it), walks: [{ home, kind, thing, pieces, nodes }] }: the pieces from the home to the
 * door, and the nodes between them. Kept.
 */
export function errands(here) {
    if (here.walks) return here.walks;
    const passing = new Float64Array(here.ways.pieces.length), walks = [];
    for (const kind of ERRANDS) {
        const things = here.of(kind);
        if (!things.length) continue;
        const found = toNearest(here, things, onFoot());
        for (const home of here.homes) {
            if (!home.on) continue;
            const { seconds, thing, door, node } = nearestTo(here, found, home.on);
            // Nobody walks for more than half an hour.
            if (!(seconds < 1800)) continue;
            const between = node >= 0 ? here.ways.trace(found, node).pieces : [];
            const pieces = [home.on.piece, ...between.map((s) => s.piece), ...(node >= 0 ? [door.piece] : [])], nodes = node >= 0 ? [node, ...between.map((s) => s.to)] : [];
            for (const i of new Set(pieces.map((s) => s.i))) passing[i] += home.homes;
            walks.push({ home, kind, thing, pieces, nodes });
        }
    }
    return here.walks = { passing, walks };
}

const FINDERS = { bench: benches, stop: stops, crossing: crossings };
/** Results: `places` [{ what, at, x, y, why, homes }], the most needed of each first, and how things stand by kind. */
export function missing(here, { what = ['bench', 'stop', 'crossing'], most = 3 } = {}) {
    const list = [].concat(what), places = [], sentences = [], assumed = [], stand = {};
    for (const w of list) {
        const find = FINDERS[w];
        if (!find) throw new RangeError(`place: '${w}' is not looked for; there are ${Object.keys(FINDERS).join(', ')}`);
        const r = find(here, most);
        places.push(...r.places);
        sentences.push(...r.sentences);
        assumed.push(...r.assumed);
        stand[w] = r.stand;
    }
    assumed.push('Who walks where is not counted: each home is taken to walk to the nearest grocer, school, doctor and so on by the quickest way.', 'What stands there but is not on the map is held to be missing: look before you ask for it.');
    const { passing } = errands(here), used = here.ways.pieces.filter((s) => passing[s.i] > 0);
    const color = { bench: '#8a5a2b', stop: '#1d4f91', crossing: '#a63a2b' }, there = { bench: 'Bench', stop: 'Stop', crossing: 'Crossing' };
    return new Answer(here, {
        sentences, assumed, places, stand,
        draw: () => ({
            title: `Where ${listed(list.map((w) => KINDS[w].one.replace(' or station', '')), 'or')} is missing`, subtitle: 'The wider a street, the more walks from homes go along it.',
            layers: [
                ...(used.length ? [{ data: here.lines(used, (s) => ({ passing: passing[s.i] })), as: 'route', stroke: '#9db7c9', width: (p) => Math.min(9, 1 + Math.sqrt(p.passing) / 3), casing: null, opacity: 0.8, title: 'Walks from home', detail: 0 }] : []),
                ...list.flatMap((w) => [
                    ...(here.of(w).length ? [{ data: here.points(here.of(w)), as: 'place', fill: '#ffffff', stroke: color[w], width: 1.6, radius: 3.2, title: `${there[w]} there` }] : []),
                    ...(places.some((p) => p.what === w) ? [{ data: here.points(places.filter((p) => p.what === w), (p, i) => ({ name: `${there[w]} ${i + 1}` })), as: 'place', fill: color[w], radius: 6.5, label: 'name', title: `${there[w]} missing` }] : []),
                ]),
            ],
        }),
    });
}

// ---- benches --------------------------------------------------------------------------------

function benches(here, most) {
    const { ways } = here, { passing } = errands(here), usable = ways.pieces.filter((s) => s.walk.grade !== 'no' && !s.steps), seats = here.of('bench').flatMap((t) => here.doors(t)), places = [];
    const toSeat = (list) => { const found = ways.search(list, metresOnFoot, { back: true }); return (s) => ways.valueAt(found, { piece: s, t: 0.5 }).value; };
    let from = toSeat(seats);
    const walked = usable.filter((s) => passing[s.i] > 0), all = walked.reduce((m, s) => m + s.metres * passing[s.i], 0), without = walked.reduce((m, s) => m + (from(s) > SEAT ? s.metres * passing[s.i] : 0), 0) / (all || 1);
    for (let k = 0; k < most; k++) {
        let best = null;
        for (const s of walked) {
            const d = Math.min(from(s), 1000);
            if (d <= SEAT) continue;
            // Uphill one wants to sit down sooner.
            const score = passing[s.i] * (d - SEAT) * (1 + 8 * Math.min(0.1, Math.abs(s.slope)));
            if (!best || score > best.score) best = { s, d: from(s), score };
        }
        if (!best) break;
        const { s, d } = best, shaded = here.surface.crowns[here.surface.at(s.x + s.dy * 5, s.y - s.dx * 5)] > 0 || here.surface.crowns[here.surface.at(s.x - s.dy * 5, s.y + s.dx * 5)] > 0;
        const why = `${counted(passing[s.i], 'daily walk')} from homes ${Math.round(passing[s.i]) === 1 ? 'goes' : 'go'} by, and ${d === Infinity ? 'there is no bench that one can walk to' : `the nearest bench is ${far(d)} on`}${Math.abs(s.slope) > 0.04 ? `, on a rise of ${Math.round(Math.abs(s.slope) * 100)}%` : ''}${shaded ? '; trees give it shade' : ''}`;
        places.push({ what: 'bench', at: here.surface.place(s.x, s.y), x: s.x, y: s.y, homes: passing[s.i], why });
        seats.push({ piece: s, t: 0.5 });
        from = toSeat(seats);
    }
    const sentences = [];
    if (!walked.length) sentences.push('No walks from homes are known, so nothing can be said of benches.');
    else if (!places.length) sentences.push(`Benches are no more than ${far(2 * SEAT)} apart wherever people walk.`);
    else sentences.push(`${Math.round(without * 100)}% of the walks from home go where the next bench is more than ${far(SEAT)} away.`, ...places.map((p, i) => `${i ? 'Then' : 'A bench is missed most'} at ${here.spot(p.x, p.y)}: ${p.why}.`));
    return { places, sentences, stand: { without }, assumed: [`A seat every ${far(2 * SEAT)} is what older people need to walk at all; it is the measure here.`] };
}

// ---- stops ------------------------------------------------------------------------------------

function stops(here, most) {
    const { ways } = here, there = here.of('stop').flatMap((t) => here.doors(t)), far_off = () => { const found = ways.search(there, metresOnFoot, { back: true }); return here.homes.filter((h) => h.on && ways.valueAt(found, h.on).value > WALKED); }, places = [];
    let left = far_off();
    const all = here.homes.filter((h) => h.on).reduce((n, h) => n + h.homes, 0), count = (list) => list.reduce((n, h) => n + h.homes, 0), without = count(left), roads = ways.pieces.filter((s) => s.cars && BUS.test(s.base) && s.walk.grade !== 'no');
    // Which homes each spot on a road for buses would serve.
    const serves = new Map();
    for (const s of roads) {
        if (!left.some((h) => Math.hypot(h.x - s.x, h.y - s.y) < WALKED)) continue;
        const found = ways.search([{ piece: s, t: 0.5 }], metresOnFoot, { back: true, limit: WALKED });
        serves.set(s, new Set(left.filter((h) => Math.hypot(h.x - s.x, h.y - s.y) < WALKED && ways.valueAt(found, h.on).value <= WALKED).map((h) => h.i)));
    }
    for (let k = 0; k < most && left.length; k++) {
        let best = null, n = 0;
        for (const [s, set] of serves) {
            const m = left.reduce((q, h) => q + (set.has(h.i) ? h.homes : 0), 0);
            if (m > n) n = m, best = s;
        }
        // One for a handful of homes is not asked for.
        if (!best || n < Math.max(3, all * 0.02)) break;
        const old = there.length ? ways.valueAt(ways.search(there, metresOnFoot, { back: true }), { piece: best, t: 0.5 }).value : Infinity;
        places.push({ what: 'stop', at: here.surface.place(best.x, best.y), x: best.x, y: best.y, homes: n, why: `${counted(n, 'home')} that ${n === 1 ? 'has' : 'have'} no stop within ${far(WALKED)} would have this one; the next is ${old === Infinity ? 'out of reach on foot' : `${far(old)} away`}` });
        there.push({ piece: best, t: 0.5 });
        left = far_off();
    }
    const sentences = [];
    if (!all) sentences.push('There are no homes on the map that a stop could be for.');
    else {
        sentences.push(`${without ? `${capital(counted(without, 'home'))} of ${all.toLocaleString('en-US')} ${without === 1 ? 'has' : 'have'} more than ${far(WALKED)} to walk to a stop.` : `Every home has a stop within ${far(WALKED)}.`}`);
        sentences.push(...places.map((p, i) => `${i ? 'Then' : 'A stop is missed most'} at ${here.spot(p.x, p.y)}: ${p.why}.`));
        if (places.length && count(left)) sentences.push(`${capital(counted(count(left), 'home'))} would still be further from one.`);
        else if (without && !places.length) sentences.push('No single place on a road for buses would serve enough of them; a call bus would do more than a stop.');
    }
    return { places, sentences, stand: { without, all }, assumed: ['Stops are only looked for on roads wide enough for a bus. Whether one runs there is not known.'] };
}

// ---- crossings ----------------------------------------------------------------------------------

// On which side of a road a point lies, seen along a piece of it: 1, -1, or 0 for on it.
const sideOf = (s, x, y, least = 4) => { const c = s.dx * (y - s.y) - s.dy * (x - s.x); return Math.abs(c) < least ? 0 : Math.sign(c); };

function crossings(here, most) {
    const { ways } = here, { walks } = errands(here), busy = (s) => s.cars && !['motorway'].includes(s.base) && (s.traffic >= BUSY || s.speed >= 45 && s.traffic >= 2000), at = new Map(), places = [];
    const there = here.of('crossing').map((t) => ways.near(t.x, t.y, { within: 25, which: busy })).filter(Boolean);
    // From a node along the road to the nearest crossing.
    let gap = null;
    const near = () => { const found = ways.search(there, (s) => (busy(s) ? s.metres : Infinity), { back: true }); gap = (n) => found.value[n]; };
    near();
    for (const { home, kind, thing, pieces, nodes } of walks) {
        // Along the road one may cross at any node: where there is a crossing, or else where one came to it.
        const cross = (along, s) => {
            const k = along.find((n) => gap(n) <= 60) ?? along[0] ?? s.a, piece = ways.nodes[k].pieces.map((i) => ways.pieces[i]).find(busy) || s, e = at.get(k) || { node: k, piece, homes: 0, kinds: new Map(), seen: new Set() };
            if (!e.seen.has(home.i)) e.seen.add(home.i), e.homes += home.homes;
            e.kinds.set(kind, (e.kinds.get(kind) || 0) + home.homes);
            at.set(k, e);
        };
        // Sides are told as seen by the walker, as pieces of one road may run either way.
        const turned = (k) => (k < nodes.length ? (pieces[k].b === nodes[k] ? 1 : -1) : k ? (pieces[k].a === nodes[k - 1] ? 1 : -1) : 1);
        let road = -1, side = 0, along = [];
        for (let k = 0; k < pieces.length; k++) {
            const piece = pieces[k], node = k ? nodes[k - 1] : -1;
            if (busy(piece)) {
                if (road < 0) side = turned(k) * sideOf(piece, ...(k ? awayFrom(pieces[k - 1], node, 20) : [home.x, home.y])), along = [];
                if (k) along.push(node);
                road = k;
                continue;
            }
            if (road >= 0) {
                // Leaves the road again, on the same side or on the other.
                const out = turned(road) * sideOf(pieces[road], ...awayFrom(piece, node, 20));
                if (out && side && out !== side) cross([...along, node], pieces[road]);
            } else if (k) {
                // Straight over a road.
                const over = ways.nodes[node].pieces.map((i) => ways.pieces[i]).find(busy);
                if (over && sideOf(over, ...awayFrom(piece, node, 20)) * sideOf(over, ...awayFrom(pieces[k - 1], node, 20)) < 0) cross([node], over);
            }
            road = -1;
        }
        if (road >= 0) {
            const last = turned(road) * sideOf(pieces[road], thing.x, thing.y);
            if (last && side && last !== side) cross(along, pieces[road]);
        }
    }
    const spots = [...at.values()].filter((e) => e.homes > 0), total = spots.reduce((n, e) => n + e.homes, 0);
    const open = spots.filter((e) => gap(e.node) > 60).reduce((n, e) => n + e.homes, 0);
    for (let k = 0; k < most; k++) {
        const best = spots.filter((e) => gap(e.node) > 60).map((e) => ({ e, score: e.homes * Math.min(400, gap(e.node)) * (e.piece.speed / 50) * Math.sqrt(e.piece.traffic / 5000) })).sort((a, b) => b.score - a.score)[0];
        if (!best || best.e.homes < 2) break;
        const { e } = best, s = e.piece, n = ways.nodes[e.node], d = gap(e.node), kinds = [...e.kinds].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([kind]) => KINDS[kind].one);
        const kind = s.traffic >= 8000 || s.speed > 50 ? 'traffic lights, or an island in the middle' : 'a zebra crossing', cars = s.traffic / 1440 * 1.7;
        const why = `${counted(e.homes, 'home')} ${e.homes === 1 ? 'crosses' : 'cross'} here on the way to ${listed(kinds)}, ${cars >= 1 ? `with ${s.counted ? '' : 'about '}${Math.round(cars)} ${Math.round(cars) === 1 ? 'car' : 'cars'} a minute by day` : 'with a car every minute or so'} at ${Math.round(s.speed)} km/h, and ${d === Infinity ? 'there is no crossing along the road' : `the next crossing is ${far(d)} away`}`;
        places.push({ what: 'crossing', at: here.surface.place(n.x, n.y), x: n.x, y: n.y, homes: e.homes, kind, why });
        there.push({ piece: s, t: s.b === e.node ? 1 : 0 });
        near();
    }
    const sentences = [];
    if (!ways.pieces.some(busy)) sentences.push('No road here is so busy that it needs a crossing.');
    else if (!total) sentences.push('None of the walks from home has to cross a busy road.');
    else if (!places.length) sentences.push('Wherever walks from home cross a busy road there is a crossing within 60 m.');
    else sentences.push(`${Math.round(open / total * 100)}% of the walks over busy roads have no crossing within 60 m.`, ...places.map((p, i) => `${i ? 'Then' : 'A crossing is missed most'} at ${here.spot(p.x, p.y)}: ${p.why}. ${capital(p.kind)} would suit it.`));
    return { places, sentences, stand: { open, total }, assumed: [`Roads with more than about ${BUSY.toLocaleString('en-US')} vehicles a day are counted as busy.`] };
}
// A point some metres along a piece from one of its nodes.
function awayFrom(s, node, metres) {
    const [x, y] = s.a === node ? s.xy[0] : s.xy[s.xy.length - 1], k = Math.min(metres, s.metres) * (s.a === node ? 1 : -1);
    return [x + s.dx * k, y + s.dy * k];
}
