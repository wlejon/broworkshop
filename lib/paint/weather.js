// weather.js — what the season and the weather do to a place: to its hour's light, to leaves and grass, to what is far away,
// and what lies on the ground or comes down before us.
//
//   const hour = airOf(HOURS.morning, { weather: 'fog', season: 'autumn' });      // an hour as places.js has them, changed
//   const at = weathered(PLACES.lane({ width, height, hour }), { hour, weather: 'fog', season: 'autumn' });
//
// An hour that has been through airOf() carries `season`, `snow`, `wind` and `fog` (the colour far things go to) with `clear` (at how many
// metres they are two thirds gone), and places take them from there.
import { between, colorOf, labOf } from '/lib/paint/palette.js';
import { box, ellipse } from '/lib/paint/plan.js';
import { blockIn } from '/lib/paint/passage.js';
import { chance } from '/lib/draw/line.js';

export const SEASONS = ['spring', 'blossom', 'summer', 'autumn', 'winter'], WEATHERS = ['fair', 'grey', 'rain', 'fog'];
/** The leaves of a tree, dark to light, by the season; in winter it has none. */
export const LEAVES = {
    spring: ['#3c5a30', '#668a3e', '#97b554', '#c6d483'], blossom: ['#a07f8c', '#cfa3ae', '#ebc9cf', '#fbefee'], summer: ['#263a24', '#46602f', '#6f843c', '#a5ab54'], autumn: ['#5e3320', '#98522a', '#c98336', '#e6b552'],
};
/** Greens as they are in a season; what is not the green of leaves or grass is left alone. */
export function seasonal(c, season) {
    if (!season || season === 'summer') return c;
    const [L, a, b] = labOf(c);
    if (a > -0.018 || b < 0.03) return c;
    return colorOf(season === 'autumn' ? [L + 0.015, a + 0.036, b + 0.008] : season === 'winter' ? [L, a * 0.35 + 0.004, b * 0.55] : [Math.min(0.97, L + 0.03), a - 0.008, b + 0.008]);
}

/** An hour in a season and a weather. */
export function airOf(hour, { weather = 'fair', season = 'summer', snow = false, wind = false } = {}) {
    if (!WEATHERS.includes(weather)) throw new TypeError(`no weather '${weather}'; there are ${WEATHERS.join(', ')}`);
    if (!SEASONS.includes(season)) throw new TypeError(`no season '${season}'; there are ${SEASONS.join(', ')}`);
    const out = { ...hour, season, snow, wind, weather };
    if (weather === 'fair') return out;
    // (At night the grey of it is a dark one.)
    const dim = (c) => between([c, hour.shade], Math.min(0.85, hour.dark * 1.5)), to = { grey: ['#8d979f', '#a9b0b3', '#c6c7c2'], rain: ['#74808c', '#929ca4', '#b3b9ba'], fog: ['#b4bcc1', '#c4cacc', '#d3d5d1'] }[weather].map(dim), much = { grey: 0.75, rain: 0.8, fog: 0.88 }[weather];
    const sky = hour.sky.map((c, i) => between([c, to[i]], much));
    return { ...out, sky, warm: between([hour.warm, sky[2]], 0.6), dark: Math.max(hour.dark, weather === 'rain' ? 0.12 : 0.05), much: hour.much * { grey: 0.45, rain: 0.35, fog: 0.25 }[weather], flat: true, ...(weather === 'grey' ? {} : { fog: weather === 'fog' ? sky[2] : sky[1], clear: weather === 'fog' ? 13 : 55 }) };
}
/** A tint (a function of a colour) as it is `z` metres away. */
export const faded = (hour, t) => (z) => (hour.fog ? Object.assign((c) => between([t(c), hour.fog], 1 - Math.exp(-Math.max(0, z - 3) / hour.clear)), { season: t.season, wind: t.wind }) : t);
/** What lies on the ground: its own colour, or that much of it that snow leaves. */
export const landOf = (hour, t) => (c) => (hour.snow ? between([t('#e6ebf0'), t(c)], 0.13) : t(c));

const body = (p, layer, brush = 'round') => p.use({ medium: 'gouache', brush, layer });
/** `n` places on the ground, evenly over the page and not over the ground: fn(x, y, px to the metre there, i). */
export function strewn(cam, [W], n, { near = 2.2, far = 16, seed = 1 }, fn) {
    for (const [z, i] of Array.from({ length: n }, (_, i) => [near * (far / near) ** chance(seed, i, 1), i]).sort((a, b) => b[0] - a[0])) fn(chance(seed, i, 2) * W, cam.at([0, 0, z])[1], cam.size(z), i);
}

/** Snow as it falls: far flakes small and dim, near ones few, large and soft; none over a face (`heads` are [x, y, r]). */
export function snowFalling(p, [W, H], hour, heads = []) {
    const k = H / 840, free = (x, y, more) => heads.every(([a, b, r]) => Math.hypot(x - a, y - b) > r * more), pale = '#eef1f6';
    body(p, 'snow falling');
    for (const [n, size, tone, load, over] of [[260, 2.8, 0.66, 0.8, 1.1], [130, 4.8, 0.84, 0.9, 1.5], [38, 10.5, 0.94, 0.8, 2.4]]) p.passage('snow falling', () => { for (let i = 0; i < n; i++) { const x = chance(i, n, 1) * W, y = chance(i, n, 2) * H, r = size * k * (0.6 + 0.8 * chance(i, n, 3)); if (free(x, y, over)) p.brush([[x, y], [x - r * 0.35, y + r * 0.6]], between([hour.sky[1], pale], tone), { size: r, soft: size > 5 ? 4 : 2, load, manner: 'dab' }); } });
}
function rainFalling(p, [W, H], hour, heads) {
    const k = H / 840, slant = hour.wind ? 0.42 : 0.14, free = (x, y) => heads.every(([a, b, r]) => Math.hypot(x - a, y - b) > r * 1.7);
    body(p, 'rain');
    p.passage('rain', () => { for (let i = 0; i < 230; i++) { const x = chance(i, 1) * W * 1.1, y = chance(i, 2) * H, l = (16 + 38 * chance(i, 3) ** 2) * k; if (free(x, y) && free(x - l * slant, y + l)) p.brush([[x, y], [x - l * slant, y + l]], between([hour.sky[1], '#e8edf0'], 0.35 + 0.4 * chance(i, 4)), { size: (1.1 + 0.9 * chance(i, 5)) * k, load: 0.6, manner: 'flick' }); } });
}
/** Leaves or petals lying about, and small ones in the air when the wind blows. */
function litter(p, at, paints, { n, size }) {
    body(p, 'on the ground');
    p.passage('on the ground', () => strewn(at.cam, at.page, n, { seed: 23 }, (x, y, m, i) => {
        // (They gather: a place that has none has none near it either.)
        if (chance(Math.floor(x / 90), Math.floor(y / 26), 4) < 0.4) return;
        const r = m * size * (0.6 + 0.8 * chance(i, 6)); if (r > 1.2) p.brush([[x - r * 0.5, y], [x + r * 0.5, y + r * 0.2 * (chance(i, 7) - 0.5)]], paints[Math.floor(chance(i, 8) * paints.length)], { size: r * 0.6, manner: 'dab' });
    }));
}
const blown = (p, [W, H], paints, k) => { body(p, 'in the air'); p.passage('in the air', () => { for (let i = 0; i < 34; i++) { const x = chance(i, 11) * W, y = chance(i, 12) * H * 0.75, r = (4 + 6 * chance(i, 13)) * k; p.brush([[x, y], [x + r, y - r * (chance(i, 14) - 0.3)]], paints[i % paints.length], { size: r * 0.6, manner: 'dab' }); } }); };
/** Puddles with the sky in them, off to both sides of where people stand. */
function puddles(p, at, hour) {
    body(p, 'on the ground', 'flat');
    for (const [x, z, w] of [[-1.9, 3.4, 0.7], [1.7, 3, 0.55], [2.6, 6.4, 1], [-2.7, 7.6, 1.1], [0.6, 8.8, 0.8]]) { const [u, v] = at.cam.at([x, 0, z]), m = at.cam.size(z), flat = at.cam.height / z; blockIn(p, ellipse(u, v, w * m * 0.6, Math.max(3, w * m * 0.28 * flat), { points: 26 }), [hour.sky[2], between([hour.sky[2], hour.sky[1]], 0.5)], { size: Math.max(2.5, w * m * 0.12 * flat), angle: 0, name: 'a puddle' }); }
}

/** A place of places.js or outdoors.js in its weather: what lies on its ground goes on after its `back`, and what falls after its `front`. A room is left as it is. */
export function weathered(at, { hour, weather = 'fair', season = 'summer', snow = false, wind = false, falls = snow } = {}) {
    if (at.indoors) return at;
    const k = at.page[1] / 840, mix = (list) => list.map((c) => between([c, hour.shade], hour.dark)), leaves = season === 'autumn' && at.leafy && !snow ? mix(LEAVES.autumn.slice(1)) : season === 'blossom' && at.leafy ? mix(LEAVES.blossom.slice(1)) : null;
    return {
        ...at,
        back(p) { at.back(p); if (weather === 'rain' && !snow) puddles(p, at, hour); if (leaves) litter(p, at, leaves, season === 'autumn' ? { n: 420, size: 0.1 } : { n: 320, size: 0.05 }); },
        front(p, o = {}) { at.front?.(p, o); if (wind && leaves) blown(p, at.page, leaves, k); if (falls) snowFalling(p, at.page, hour, o.heads); else if (weather === 'rain') rainFalling(p, at.page, hour, o.heads ?? []); },
    };
}
/** A page's own edge and a little over: what outlines are cut to. */
export const pageOf =([W, H]) => box(-30, -30, W + 60, H + 60);
