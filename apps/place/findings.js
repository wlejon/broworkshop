// findings.js: what an answer found, as short rows with a place each, the most telling first.

import { DAILY, KINDS } from '/lib/place/index.js';
import { capital, counted, far, share } from '/lib/place/words.js';

const MOST = 9,SUN = '#e8a317', SHADE = '#3c4a75';
const count = (n) => Math.round(n).toLocaleString('en-US'), minutesOf = (seconds) => `${Math.max(1, Math.round(seconds / 60))} min`;
const oneOf = (k) => capital(KINDS[k].one.replace(/^an? /, ''));

/** The pieces of a street as lines in longitude and latitude, to be shown on the map. */
const linesOf = (here, pieces) => pieces.map((s) => s.xy.map(([x, y]) => here.surface.place(x, y)));
const onStreet = (here, e, more) => ({ what: capital(e.name), lines: linesOf(here, e.pieces), ...more });
const spotAt = (here, x, y) => ({ what: capital(here.spot(x, y)), at: here.surface.place(x, y) });

// Streets by a grade: one row each, with the reason of most of it.
function graded(here, grades, gradeOf) {
    return grades.flatMap(([grade, badge, tone]) => here.byStreet(here.ways.pieces.filter((s) => gradeOf(s).grade === grade)).map((e) => {
        const by = new Map();
        for (const s of e.pieces) by.set(gradeOf(s).why, (by.get(gradeOf(s).why) || 0) + s.metres);
        const why = [...by].sort((a, b) => b[1] - a[1])[0][0];
        return onStreet(here, e, { detail: capital(why), value: far(e.metres), badge, tone });
    }));
}

const ROWS = {
    walkable: (here) => graded(here, [['no', 'Closed', 'bad'], ['poor', 'Poor', 'so']], (s) => s.walk),
    wheels(here, a) {
        if (!a.shares) return onWheels(here, a);
        return graded({ byStreet: (p) => here.byStreet(p), surface: here.surface, ways: { pieces: here.ways.pieces.filter((s) => s.walk.grade !== 'no') } }, [['no', 'Closed', 'bad'], ['hard', 'Hard', 'so']], (s) => s.wheels);
    },
    shade(here, a, { street }) {
        const mean = (e) => e.pieces.reduce((n, s) => n + s.metres * a.sun(s), 0) / e.metres, most = Math.max(1, a.hours.filter((h) => h.up).length);
        const rows = here.byStreet(here.ways.pieces.filter((s) => s.walk.grade !== 'no')).filter((e) => e.metres > 80 || e.name === street).map((e) => ({ e, sun: mean(e) })).sort((p, q) => (q.e.name === street) - (p.e.name === street) || p.sun - q.sun);
        return rows.map(({ e, sun }) => onStreet(here, e, { value: `${Math.round(sun)} h sun`, bar: sun / most, color: SUN, why: `${sun.toFixed(1)} hours of sun from 8 to 20 o'clock` }));
    },
    coolWay(here, a) {
        const seconds = (way) => way.pieces.reduce((n, s) => n + (s.forward ? s.piece.there : s.piece.back) * s.share, 0), row = (what, way, sun, color) => ({ what, value: minutesOf(seconds(way)), detail: `${far(way.metres)}, ${sun < 5 ? 'none of it' : far(sun)} in the sun`, bar: sun / way.metres, color, lines: [way.xy.map(([x, y]) => here.surface.place(x, y))] });
        if (a.cool === a.quick) return [row('Quickest, and least sun', a.quick, a.sun.quick, SUN)];
        return [row('Least sun', a.cool, a.sun.cool, SHADE), row('Quickest', a.quick, a.sun.quick, SUN)];
    },
    noise(here, a, { street }) {
        const loud = [...a.loudest].sort((p, q) => (q.name === street) - (p.name === street)).map((e) => ({
            what: capital(e.name), detail: `${e.piece.counted ? '' : 'About '}${count(e.piece.traffic)} vehicles a day, ${Math.round(e.piece.speed)} km/h`, value: `${Math.round(e.level)} dB`, bar: (e.level - 35) / 45, color: e.level > 65 ? '#a8345a' : e.level > 55 ? '#d8653c' : '#e5b25a',
            lines: linesOf(here, here.ways.pieces.filter((s) => s.name === e.name)), why: `${Math.round(e.level)} dB(A) 25 m beside it`,
        }));
        const parks = [...here.of('park'), ...here.of('playground')].filter((t) => t.name).slice(0, 3).map((t) => ({ what: capital(t.name), detail: 'In its middle', at: t.at, value: `${Math.round(a.at(t.at))} dB`, bar: (a.at(t.at) - 35) / 45, color: '#7da05f' }));
        return [...loud.slice(0, MOST - parks.length), ...parks];
    },
    missing(here, a) {
        const rank = {};
        return a.places.map((p) => ({ ...spotAt(here, p.x, p.y), what: `${{ bench: 'Bench', stop: 'Stop', crossing: 'Crossing' }[p.what]} ${rank[p.what] = (rank[p.what] || 0) + 1}`, detail: capital(here.spot(p.x, p.y)), value: p.what === 'bench' ? `${count(p.homes)} walks a day` : counted(p.homes, 'home'), why: `${capital(p.why)}.` }));
    },
    within(here, a) {
        if (a.kinds) return DAILY.map((k) => ({ what: oneOf(k), value: here.of(k).length ? share(a.kinds[k]) : '', bar: here.of(k).length ? a.kinds[k] : undefined, color: a.kinds[k] < 0.5 ? '#e08a2e' : '#3f9b95', badge: here.of(k).length ? '' : 'None', tone: 'bad', order: a.kinds[k], why: 'Homes that have one near enough' })).sort((p, q) => p.order - q.order);
        const first = (list, k) => list.find((e) => e.kind === k), row = (k, e, far_off) => ({ what: e.name ? capital(e.name) : oneOf(k), detail: e.name ? oneOf(k) : '', value: minutesOf(e.seconds), at: e.thing.at, badge: far_off ? 'Too far' : '', tone: 'so' });
        const near = Object.keys(KINDS).filter((k) => first(a.near, k)).map((k) => [first(a.near, k).seconds, row(k, first(a.near, k))]).sort((p, q) => p[0] - q[0]).map(([, r]) => r);
        const later = a.missing.map((k) => (first(a.list, k) ? row(k, first(a.list, k), true) : { what: oneOf(k), badge: 'None', tone: 'bad', why: 'There is none on the map' }));
        return [...later, ...near];
    },
    water(here, a) {
        // Those with a name one by one, houses by their street.
        const by = new Map();
        for (const h of a.wet) { const key = h.name || `${here.spot(h.x, h.y).split(' by ')[0]}|${h.why}`; by.set(key, [...(by.get(key) || []), h]); }
        const wet = [...by].map(([key, list]) => ({ name: list[0].name, street: key.split('|')[0], list, depth: Math.max(...list.map((h) => h.depth)) })).sort((p, q) => !!q.name - !!p.name || q.depth - p.depth || q.list.length - p.list.length);
        return [
            ...a.pools.slice(0, 4).map((p) => ({ ...spotAt(here, p.x, p.y), detail: p.full >= 1 ? 'A hollow that runs over' : 'A hollow', value: `${p.depth.toFixed(1)} m`, badge: p.depth > 0.5 ? 'Deep' : '', tone: 'bad' })),
            ...wet.map((h) => ({ what: h.name || `${capital(counted(h.list.length, 'building'))}, ${h.street}`, detail: h.depth ? 'In standing water' : 'In the path of the water', at: h.list.reduce((p, q) => (q.depth > p.depth ? q : p)).at, value: h.depth ? `${h.depth.toFixed(1)} m` : '' })),
        ];
    },
    sight(here, a) {
        if (a.streets) return a.streets.map((e) => ({ what: capital(e.name), lines: linesOf(here, here.ways.pieces.filter((s) => s.name === e.name)), value: far(e.metres), bar: e.metres / a.streets[0].metres, color: '#d08a10' }));
        if (a.seen !== undefined) return a.seen ? [] : [{ what: 'What is in the way', detail: a.sentences[0].replace(/^.*?: /, ''), at: a.blocker.place, value: far(a.blocker.metres), badge: 'Hidden', tone: 'bad' }];
        return a.buildings.map((b) => here.buildings[b]).filter((b) => b.name).map((b) => ({ what: capital(b.name), at: b.at, badge: 'In sight', tone: 'good' }));
    },
    site: (here, a) => a.sites.map((s) => ({
        ...spotAt(here, s.x, s.y), what: `${s.rank}  ${capital(here.spot(s.x, s.y))}`, value: String(Math.round(s.score)), why: `Points of 100. ${s.marks.map((m) => capital(m.said)).join('. ')}.`,
        // What speaks against it is said, and the best that speaks for it.
        chips: [...s.marks].sort((p, q) => q.score * q.weight - p.score * p.weight).filter((m, i) => i < 2 || m.score < 0.6).map((m) => [capital(m.said), m.score >= 0.6 ? 'good' : m.score < 0.45 ? 'bad' : 'so']),
    })),
};

function onWheels(here, a) {
    const drawn = (way) => [way.xy.map(([x, y]) => here.surface.place(x, y))], out = [];
    if (a.way) out.push({ what: 'In a wheelchair', detail: far(a.way.metres), value: minutesOf(a.way.metres * 3.6 / 4), lines: drawn(a.way) });
    else out.push({ what: 'In a wheelchair', badge: 'No way', tone: 'bad' });
    if (a.feet) out.push({ what: 'On foot', detail: far(a.feet.metres), value: minutesOf(a.feet.value), lines: drawn(a.feet) });
    const pieces = [...(a.feet ? a.feet.pieces.filter((s) => s.piece.wheels.grade === 'no').map((s) => [s.piece, 'Closed', 'bad']) : []), ...(a.way ? a.way.pieces.filter((s) => s.piece.wheels.grade === 'hard').map((s) => [s.piece, 'Hard', 'so']) : [])], seen = new Set();
    for (const [s, badge, tone] of pieces) {
        const key = `${s.name}|${s.wheels.why}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ what: capital(s.name || here.spot(s.x, s.y)), detail: capital(s.wheels.why), badge, tone, lines: linesOf(here, [s]) });
    }
    return out;
}

/**
 * The rows of what was asked: [{ what, detail, value, badge, tone: 'good' | 'so' | 'bad', bar (0 to 1),
 * color, chips: [[words, tone]], why, at | lines }], at most nine.
 */
export const rowsOf = (here, { hearing, answer }) => ROWS[hearing.kind](here, answer, hearing.options).slice(0, MOST);
