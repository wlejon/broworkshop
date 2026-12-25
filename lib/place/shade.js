// lib/place/shade.js: sun and shade on the streets by the hour, from houses, trees and hills.

import { observe } from '/lib/sky/bodies.js';
import { compass } from '/lib/sky/coords.js';
import { clock, dateText, dayStart, wallClock } from '/lib/sky/time.js';
import { Answer, capital, clamp, far, listed, minutes, share } from './words.js';
import { onFoot } from './walk.js';

const HOUR = 3600000, APART = 8, RAD = Math.PI / 180, LEAST = 2;   // the sun is counted from so many degrees

/** The sun at a moment: { t, az, alt, dx, dy, rise, through }, where `through` is the sun that comes through a tree. */
export function sunAt(here, t) {
    const { az, alt } = observe('sun', here.sky, t), month = wallClock(here.sky, t).month, north = here.sky.lat >= 0;
    // Leaves from May to October in the north, half a year on in the south.
    const leaves = north ? month >= 5 && month <= 10 : month >= 11 || month <= 4;
    return { t, az, alt, dx: Math.sin(az * RAD), dy: Math.cos(az * RAD), rise: Math.tan(alt * RAD), through: leaves ? 0.15 : 0.15 + 0.45 * here.bare };
}
/** How much sun a point in metres gets, 0 to 1. */
export const sunOn = (here, sun, x, y) => (sun.alt < LEAST ? 0 : here.surface.light(x, y, sun.dx, sun.dy, sun.rise, sun.through));
/** The suns of a day between two hours of its clock. */
export function sunsOf(here, day, from, to, every = 1) {
    const start = dayStart(here.sky, day), out = [];
    for (let h = from; h <= to + 1e-9; h += every) out.push(sunAt(here, start + h * HOUR));
    return out;
}
const onPiece = (here, sun, s) => {
    if (s.covered || sun.alt < LEAST) return 0;
    const n = Math.max(1, Math.round(s.metres / APART));
    let sum = 0;
    for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, last = s.xy.length - 1, u = t * last, i = Math.min(last - 1, Math.floor(u)), f = u - i;
        sum += sunOn(here, sun, s.xy[i][0] + (s.xy[i + 1][0] - s.xy[i][0]) * f, s.xy[i][1] + (s.xy[i + 1][1] - s.xy[i][1]) * f);
    }
    return sum / n;
};
const hourText = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`;
const today = () => new Date().toISOString().slice(0, 10);
const assumedOf = (here, day) => ['The sky is taken as clear, and what is in the middle of a street as true of its pavements.', here.treeCount ? `${sunAt(here, dayStart(here.sky, day) + 12 * HOUR).through < 0.2 ? 'Trees are in leaf and let a seventh of the sun through' : 'Trees are bare and let about half of the sun through'}.` : ''];

/** Sun by piece and hour. Results: `hours` [{ hour, clock, az, alt, shade }], `sun(piece)` its hours of sun, and `layer`. */
export function shade(here, { day = today(), from = 8, to = 20, every = 1 } = {}) {
    if (!(to > from) || !(every > 0)) throw new RangeError('place: shade needs hours with `from` before `to`');
    const pieces = here.ways.pieces.filter((s) => s.walk.grade !== 'no'), suns = sunsOf(here, day, from, to, every), all = pieces.reduce((m, s) => m + s.metres, 0);
    const lit = suns.map((sun) => Float32Array.from(pieces, (s) => onPiece(here, sun, s)));
    const hours = suns.map((sun, k) => ({ hour: from + k * every, clock: clock(here.sky, sun.t), az: sun.az, alt: sun.alt, up: sun.alt >= LEAST, shade: sun.alt < LEAST ? 1 : 1 - pieces.reduce((m, s, i) => m + s.metres * lit[k][i], 0) / all }));
    const up = hours.filter((h) => h.up), date = dateText(here.sky, suns[0].t), total = new Map(pieces.map((s, i) => [s.i, lit.reduce((n, l) => n + l[i], 0) * every])), sentences = [];
    if (!up.length) sentences.push(`On ${date} the sun is not up between ${hourText(from)} and ${hourText(to)}.`);
    else {
        const best = up.reduce((a, h) => (h.shade > a.shade ? h : a)), least = up.reduce((a, h) => (h.shade < a.shade ? h : a)), high = up.reduce((a, h) => (h.alt > a.alt ? h : a));
        sentences.push(`On ${date} there is least shade at ${least.clock}, when ${share(least.shade)} of the streets have it, and most at ${best.clock}, with ${share(best.shade)}.`);
        sentences.push(`The sun is highest at about ${high.clock}: ${Math.round(high.alt)}° above the horizon, in the ${compass(high.az)}.`);
        const mean = (e) => e.pieces.reduce((n, s) => n + s.metres * total.get(s.i), 0) / e.metres, streets = here.byStreet(pieces).filter((e) => e.metres > 80).map((e) => ({ name: e.name, sun: mean(e) })).sort((a, b) => a.sun - b.sun);
        if (streets.length > 1) {
            const a = streets[0], z = streets[streets.length - 1], say = (n) => (n < 0.75 ? 'under an hour' : `${Math.round(n)} ${Math.round(n) === 1 ? 'hour' : 'hours'}`);
            if (z.sun - a.sun > 0.5) sentences.push(`${a.name} is the shadiest street, with ${say(a.sun)} of sun from ${hourText(from)} to ${hourText(to)}; ${z.name} is the sunniest, with ${say(z.sun)}.`);
        }
        const bare = here.byStreet(pieces.filter((s) => total.get(s.i) > 0.85 * up.length * every)).filter((e) => e.metres > 150).slice(0, 3);
        if (bare.length) sentences.push(`Without shade nearly all day: ${listed(bare.map((e) => `${e.name} (${far(e.metres)})`))}.`);
    }
    const layer = here.lines(pieces, (s, i) => ({ sun: total.get(s.i), ...Object.fromEntries(hours.map((h, k) => [`at_${h.clock.replace(':', '')}`, lit[k][i]])) }));
    const draw = ({ hour } = {}) => {
        const known = up.length ? up : hours, h = hour === undefined ? known.reduce((a, b) => (b.alt > a.alt ? b : a)) : hours.reduce((a, b) => (Math.abs(b.hour - hour) < Math.abs(a.hour - hour) ? b : a));
        const k = hours.indexOf(h), sun = suns[k];
        return {
            title: `Shade at ${h.clock}, ${date}`, subtitle: h.up ? `The sun stands in the ${compass(h.az)}, ${Math.round(h.alt)}° up; ${share(h.shade)} of the streets are in shade.` : 'The sun is down.',
            under: h.up ? [{ raster: shadows(here, sun), ramp: [[0, 'rgba(40,52,84,0.62)'], [1, 'rgba(40,52,84,0)']], range: [0, 1] }] : [],
            layers: here.sorts(here.lines(pieces, (s, i) => { const v = lit[k][i]; return { in: v < 0.35 ? 'shade' : v < 0.7 ? 'half' : 'sun' }; }), 'in', [['sun', 'In the sun', '#e8a317', 3], ['half', 'Half and half', '#b59a6a', 3], ['shade', 'In the shade', '#3c4a75', 3]]),
        };
    };
    return new Answer(here, { sentences, assumed: assumedOf(here, day), hours, layer, day, sun: (s) => total.get(s.i) ?? 0, draw });
}

/** A raster of the sun on the ground at a moment, 0 to 1. */
export function shadows(here, sun) {
    const { surface } = here, cell = Math.max(surface.cell, Math.sqrt(surface.wide * surface.high / 500000)), width = Math.max(1, Math.floor(surface.wide / cell)), height = Math.max(1, Math.floor(surface.high / cell)), values = new Float32Array(width * height);
    const w = surface.wide / width, h = surface.high / height;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        const x = (i + 0.5) * w, y = surface.high - (j + 0.5) * h;
        values[j * width + i] = surface.building[surface.at(x, y)] >= 0 ? 1 : sunOn(here, sun, x, y);
    }
    return bro.geo.raster({ width, height, bounds: surface.box, crs: 4326, values });
}

/** Two ways between places at an hour of a day: the quickest and one with less sun, that is up to `longer` times as long. */
export function coolWay(here, { from, to, day = today(), hour = 14, longer = 1.4 } = {}) {
    if (!from || !to) throw new TypeError('place: a way needs `from` and `to`');
    const a = here.onto(from, 'the start'), b = here.onto(to, 'the end'), [sun] = sunsOf(here, day, hour, hour), walk = onFoot(), known = new Map();
    const lit = (s) => { if (!known.has(s.i)) known.set(s.i, onPiece(here, sun, s)); return known.get(s.i); };
    const quick = here.ways.route(a, b, walk);
    if (!quick) throw new RangeError('place: there is no way between them on foot');
    const inSun = (way) => way.pieces.reduce((m, s) => m + s.piece.metres * s.share * lit(s.piece), 0), secondsOf = (way) => way.pieces.reduce((n, s) => n + walk(s.piece, s.forward) * s.share, 0);
    // The more the sun weighs, the longer a way is taken around it.
    let cool = quick;
    for (const weight of [1, 2, 4, 8]) {
        const way = here.ways.route(a, b, (s, f) => walk(s, f) * (1 + weight * lit(s)));
        if (way && secondsOf(way) <= longer * quick.value && inSun(way) < inSun(cool) - 5) cool = way;
    }
    const at = `${clock(here.sky, sun.t)} on ${dateText(here.sky, sun.t)}`, saved = inSun(quick) - inSun(cool), more = secondsOf(cool) - quick.value, sentences = [];
    if (sun.alt < LEAST) sentences.push(`At ${at} the sun is down; the quickest way takes ${minutes(quick.value)}.`);
    else if (cool === quick) sentences.push(`At ${at} the quickest way, ${minutes(quick.value)}, is also the one with the least sun: ${share(inSun(quick) / quick.metres)} of it.`);
    else {
        sentences.push(`At ${at} the cool way has ${far(inSun(cool))} in the sun, against ${far(inSun(quick))} on the quickest.`);
        sentences.push(`It takes ${minutes(secondsOf(cool))}${more > 45 ? `, ${minutes(more)} longer` : ', hardly longer'}, by ${listed(here.byStreet(cool.pieces.map((s) => s.piece)).slice(0, 3).map((e) => e.name)) || 'paths without a name'}.`);
    }
    const layers = [{ data: here.layer(1, [quick.xy], [{}]), as: 'route', stroke: '#e8a317', width: 3, dash: cool === quick ? undefined : [6, 4], casing: null, title: 'Quickest', detail: 0 }, ...(cool === quick ? [] : [{ data: here.layer(1, [cool.xy], [{}]), as: 'route', stroke: '#3c4a75', width: 4, title: 'Least sun', detail: 0 }])];
    return new Answer(here, {
        sentences: sentences.map(capital), assumed: assumedOf(here, day), quick, cool, sun: { quick: inSun(quick), cool: inSun(cool) }, saved: clamp(saved, 0, Infinity),
        draw: () => ({ title: 'The cool way', under: sun.alt < LEAST ? [] : [{ raster: shadows(here, sun), ramp: [[0, 'rgba(40,52,84,0.55)'], [1, 'rgba(40,52,84,0)']], range: [0, 1] }], layers }),
    });
}
