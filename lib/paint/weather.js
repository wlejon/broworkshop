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
import { blockIn, glaze, grouped, veil } from '/lib/paint/passage.js';
import { within } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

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
const FLOOR = ['quay', 'road', 'ground', 'path'], LAND = [...FLOOR, 'meadow', 'green field', 'gold field'];
/** What of a place's `shapes` is seen at x, y, or null. */
const shapeAt = (at, x, y) => { for (let i = at.shapes.length - 1; i >= 0; i--) if (at.shapes[i][1].length > 2 && within(at.shapes[i][1], x, y)) return at.shapes[i]; return null; };
const onLand = (at, x, y) => LAND.includes(shapeAt(at, x, y)?.[0]);
/** Leaves or petals `size` metres long that have come down: thick under the place's `trees` [across, away, high], thinner in drifts elsewhere, each lying its own way and most with a point. */
function litter(p, at, paints, { n, size }) {
    const { cam } = at, trees = (at.trees ?? []).filter(([, z]) => z < 30), some = grouped({ size: 130 * at.page[1] / 840, much: 0.36, seed: 8 });
    const leaf = (x, y, m, i) => {
        const r = m * size * (0.35 + 0.45 * chance(i, 6)), a = chance(i, 7) * Math.PI * 2, u = Math.cos(a) * r, v = Math.sin(a) * r * Math.min(0.6, (y - cam.horizon) / cam.focal + 0.12), paint = paints[Math.floor(chance(i, 8) * paints.length)];
        if (r < 0.7 || !onLand(at, x, y)) return;
        if (r < 2.5 || chance(i, 9) < 0.3) p.brush([[x - u * 0.5, y - v * 0.5], [x + u * 0.5, y + v * 0.5]], paint, { size: Math.max(1.3, r * 0.85), manner: 'dab' });
        else p.brush([[x - u, y - v, 0.35], [x - u * 0.2 - v * 0.3, y - v * 0.2 + u * 0.08, 1], [x + u, y + v, 0.1]], paint, { size: r * 0.8, manner: 'draw evenly' });
    };
    body(p, 'on the ground');
    p.passage('on the ground', () => {
        strewn(cam, at.page, n, { seed: 23 }, (x, y, m, i) => { if (chance(i, 5) < some(x, y * 3) * 0.9 + 0.04) leaf(x, y, m, i); });
        const each = Math.round(110 * Math.min(1, 5 / Math.max(1, trees.length)));
        trees.forEach(([x, z, high], t) => { for (let i = 0; i < each; i++) { const a = chance(t, i, 41) * Math.PI * 2, r = high * 0.42 * chance(t, i, 42) ** 0.8, u = x + Math.cos(a) * r, w = z + Math.sin(a) * r; if (w < 1.8 || (w > z && Math.abs(u - x) < 0.25)) continue; const [a1, b1] = cam.at([u, 0, w]); leaf(a1, b1, cam.size(w), 1000 * (t + 1) + i); } });
    });
}

// ── light and shadow of what stands there ──
/** Lamplight on the ground: a pool under each of `lights` [across, up, away], and before each lit window of `panes` [across, away, wide, the way it looks out] a patch that spreads and is gone in three metres. */
function lightFalls(p, at) {
    const { cam } = at, gold = '#ffd894', ground = (u, v) => { const z = cam.height * cam.focal / Math.max(1, v - cam.horizon); return [(u - cam.center) / cam.size(z), z]; };
    body(p, 'light on the ground');
    for (const [x, , z] of at.lights ?? []) {
        const [u, v] = cam.at([x, 0, z]), a = 2 * cam.size(z), b = a * cam.height / z;
        if (onLand(at, u, v + 2)) veil(p, ellipse(u, v, a * 1.9, b * 2.1), gold, { much: 0.5, name: 'light under a lamp', tone: (q, r) => { const [g, w] = ground(q, r), d = Math.hypot(g - x, w - z); return Math.exp(-((d / 1.5) ** 2)); } });
    }
    for (const [x, z, wide, [dx, dz]] of at.panes ?? []) {
        const far = 3, half = wide / 2, corner = (d, e) => { const s = e * (half + 0.3 * d + 0.3); return cam.at([x + dx * d - dz * s, 0, Math.max(1.2, z + dz * d + dx * s)]); }, o = [corner(0, -1), corner(0, 1), corner(far, 1), corner(far, -1)], [u, v] = cam.at([x + dx, 0, z + dz]);
        if (onLand(at, u, v)) veil(p, o, gold, { much: 0.42, name: 'light from a window', tone: (q, r) => { const [g, w] = ground(q, r), d = (g - x) * dx + (w - z) * dz, side = Math.abs((w - z) * dx - (g - x) * dz), edge = half + 0.3 * Math.max(0, d); return d < 0 || d > far ? 0 : (1 - d / far) ** 1.2 * Math.min(1, Math.max(0, (edge + 0.2 - side) / 0.4)); } });
    }
}
/** What a lamp's post throws by day: from its own foot, and away from the light as everyone's shadow goes. */
function postShadows(p, at, hour) {
    const { cam, light } = at;
    if (light[1] > -0.12) return;
    for (const [x, up, z] of at.lights ?? []) {
        const k = Math.min(4, up / -light[1]), w = Math.max(1.2, z + light[2] * k), a = cam.at([x, 0, z]), b = cam.at([x - light[0] * k, 0, w]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], [r, s] = [z, w].map((v) => Math.max(1.6, cam.size(v) * 0.035));
        glaze(p, [[a[0] - n[0] * r, a[1] - n[1] * r], [b[0] - n[0] * s, b[1] - n[1] * s], [b[0] + n[0] * s, b[1] + n[1] * s], [a[0] + n[0] * r, a[1] + n[1] * r]], { ultramarine: 0.7, burntSienna: 0.6 }, { much: hour.much, soft: 3, ragged: 0, layer: 'on the ground' });
    }
}
const blown = (p, [W, H], paints, k) => { body(p, 'in the air'); p.passage('in the air', () => { for (let i = 0; i < 34; i++) { const x = chance(i, 11) * W, y = chance(i, 12) * H * 0.75, r = (4 + 6 * chance(i, 13)) * k; p.brush([[x, y], [x + r, y - r * (chance(i, 14) - 0.3)]], paints[i % paints.length], { size: r * 0.6, manner: 'dab' }); } }); };
/** Puddles with the sky in them, off to both sides of where people stand. */
function puddles(p, at, hour) {
    body(p, 'on the ground', 'flat');
    for (const [x, z, w] of [[-1.9, 3.4, 0.7], [1.7, 3, 0.55], [2.6, 6.4, 1], [-2.7, 7.6, 1.1], [0.6, 8.8, 0.8]]) { const [u, v] = at.cam.at([x, 0, z]); if (!onLand(at, u, v)) continue; const m = at.cam.size(z), flat = at.cam.height / z; blockIn(p, ellipse(u, v, w * m * 0.6, Math.max(3, w * m * 0.28 * flat), { points: 26 }), [hour.sky[2], between([hour.sky[2], hour.sky[1]], 0.5)], { size: Math.max(2.5, w * m * 0.12 * flat), angle: 0, name: 'a puddle' }); }
}

/**
 * Paving that is wet: under each thing, itself upside down, in strokes that hang from its foot and are broken by the stones, clearest where the ground is
 * farthest and we look along it. What stands in the place is taken from its `shapes`; `upsideDown` (x, y) tells of people, a colour or null. A lamp that is
 * lit (`lights` [across, up, away]) lies along the ground as a column of short bright strokes.
 */
function shine(p, at, hour, upsideDown) {
    const [W, H] = at.page, k = H / 840, y0 = at.cam.horizon, own = at.shapes.find(([n]) => FLOOR.includes(n))[2], feet = new Map(), some = grouped({ size: 150 * k, much: 0.62, seed: 6 });
    /** Where the ground begins under a place across the page: what is above that is mirrored about it. */
    const footAt = (x) => { const c = Math.min(W - 2, Math.max(2, Math.round(x / 12) * 12)); if (!feet.has(c)) { let y = y0 + 1; while (y < H && !FLOOR.includes(shapeAt(at, c, y)?.[0])) y += 5 * k; feet.set(c, y < H ? y : null); } return feet.get(c); };
    body(p, 'wet ground', 'filbert');
    p.passage('the ground is wet', () => {
        for (let j = 0, y = y0; y < H; j++, y += 22 * k) for (let i = 0; i * 19 * k < W; i++) {
            const x = (i + chance(i, j, 51)) * 19 * k, v = y + chance(i, j, 52) * 22 * k, foot = footAt(x);
            if (foot === null || v < foot) continue;
            const who = upsideDown?.(x, v) ?? null;
            if (chance(i, j, 53) > (who ? 0.9 : some(x, v) * 0.85 + 0.08)) continue;
            const over = 2 * foot - v, c = who ?? (over < 4 ? hour.sky[0] : shapeAt(at, x, over)?.[2]);
            if (!c) continue;
            const long = (15 + 24 * chance(i, j, 54)) * k, share = 0.64 - 0.34 * (v - foot) / Math.max(1, H - foot);
            p.brush([[x, v], [x + (chance(i, j, 55) - 0.5) * 3 * k, v + long]], between([own, c], share), { size: (7 + 7 * chance(i, j, 56)) * k, load: 0.7, manner: 'press and lift' });
        }
    });
    if (hour.dark > 0.2) for (const [x, up, z] of at.lights ?? []) p.passage('a lamp on the wet ground', () => {
        const [u, foot] = at.cam.at([x, 0, z]), end = Math.min(H, 2 * foot - at.cam.at([x, up, z])[1] + 40 * k);
        for (let y = foot + 3 * k, i = 0; y < end; i++, y += (5 + 8 * chance(i, 61)) * k) { const t = (y - foot) / (end - foot), w = (6 + 13 * chance(i, 62)) * k * (1 + t), m = u + (chance(i, 63) - 0.5) * 10 * k * (1 + t); p.brush([[m - w, y], [m + w, y + k]], between([own, '#ffd98a'], 0.4 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.25 + 0.75 * t))), { size: (3 + 3.5 * chance(i, 64)) * k, manner: 'press and lift' }); }
    });
    // Water lying in the joints takes the sky.
    p.passage('water between the stones', () => strewn(at.cam, at.page, 70, { near: 2.4, far: 14, seed: 57 }, (x, y, m, i) => { const foot = footAt(x); if (foot !== null && y > foot + 3) p.brush([[x, y], [x + m * 0.2 * (0.4 + chance(i, 58)), y + 1]], between([own, hour.sky[2]], 0.6), { size: Math.max(1.6, m * 0.018), manner: 'press and lift' }); }));
}

/**
 * Mist lying low: veils as wide as the page, each on the ground so many metres `z` away and about as `tall`, hiding `much` of what is behind it, with no
 * edge anywhere. The farthest first, { z, paint(p) }: a place that is `misty` paints each before what stands nearer than it.
 */
const mists = (at, hour) => {
    const [W, H] = at.page, fog = hour.weather === 'fog', color = fog ? hour.fog : between([hour.sky[2], hour.warm], 0.3), list = fog ? [[34, 0.5, 1.6], [16, 0.4, 0.9], [8.5, 0.28, 0.45]] : at.leafy && (at.misty || at.open) && !hour.flat && (hour.glow ?? 0) > 0.4 ? [[34, 0.38, 1.2], [19, 0.22, 0.5]] : [];
    return list.map(([z, much, tall], i) => ({ z, paint(p) {
        const y = at.cam.at([0, 0, z])[1], h = Math.max(H * 0.02, tall * at.cam.size(z));
        body(p, 'mist');
        veil(p, box(-30, y - 3.4 * h, W + 60, 5.4 * h), color, { much, name: 'mist', tone: (x, v) => { const d = (v - y + h * (0.5 + 0.25 * waver(x / (W * 0.22), i + 1))) / h; return Math.exp(-d * d) * (0.64 + 0.36 * waver(x / (W * 0.31), i + 5)); } });
    } }));
};

/** A place of places.js or outdoors.js in its weather: what lies on its ground, mist, lamplight and the shadows of posts go on with its `back`, and what falls after its `front`. A `paved` place in the rain has `wet(p, upsideDown)` besides, to be painted before the people. A room is left as it is. */
export function weathered(at, { hour, weather = 'fair', season = 'summer', snow = false, wind = false, falls = snow } = {}) {
    if (at.indoors) return at;
    const k = at.page[1] / 840, mix = (list) => list.map((c) => between([c, hour.shade], hour.dark)), leaves = season === 'autumn' && at.leafy && !snow ? mix(LEAVES.autumn.slice(1)) : season === 'blossom' && at.leafy ? mix(LEAVES.blossom.slice(1)) : null;
    return {
        ...at,
        back(p) {
            const veils = mists(at, hour);
            at.back(p, at.misty ? { veils } : {});
            if (!at.misty) for (const q of veils) q.paint(p);
            if (weather === 'rain' && !snow && !at.paved) puddles(p, at, hour);
            if (leaves) litter(p, at, leaves, season === 'autumn' ? { n: 900, size: 0.085 } : { n: 700, size: 0.045 });
            if (hour.dark > 0.2) lightFalls(p, at); else if (!hour.flat) postShadows(p, at, hour);
        },
        ...(weather === 'rain' && !snow && at.paved ? { wet(p, upsideDown = null) { shine(p, at, hour, upsideDown); puddles(p, at, hour); } } : {}),
        front(p, o = {}) { at.front?.(p, o); if (wind && leaves) blown(p, at.page, leaves, k); if (falls) snowFalling(p, at.page, hour, o.heads); else if (weather === 'rain') rainFalling(p, at.page, hour, o.heads ?? []); },
    };
}
/** A page's own edge and a little over: what outlines are cut to. */
export const pageOf =([W, H]) => box(-30, -30, W + 60, H + 60);
