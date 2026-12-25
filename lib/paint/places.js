// places.js — where a picture happens, and at what hour: skies and clouds, house fronts, cobbles, boats, and whole
// places made of them, each with room in it for people.
//
//   const at = PLACES.harbour({ width: 1200, height: 840, hour: HOURS.dusk });
//   at.back(p);  paintGroup(p, gather(at.cam, [...], { light: at.light, page: at.page }), { ... });  at.front(p);
//
// A place gives `cam`, `page` and `light`; `shapes` for a plan, [name, outline, colour, edges]; `things` that stand in it, for
// gather(), with the colours of each; `spots` [across, away] to stand on, the first the one that is looked at first; `seat`
// what is sat on there, or a `table` with its seats. `back` paints it, and `front` what is nearer than the people; some have marks
// on the `ground` where people have been, or something at their `feet`. `lights` [across, up, away] are its lamps, `panes` its windows on the ground's side and
// `trees` what sheds leaves: weather.js gives them their light, shadows and drifts. `eye` { high, level, center, long } moves where it is seen from,
// and `framed` puts something large and near at one side, cut by the edge of the page, as its `frame`, to be painted last.
import { box, camera, ellipse } from '/lib/paint/plan.js';
import { blockIn, dabs, find, glaze, grade, grouped, lose, model, veil } from '/lib/paint/passage.js';
import { branches, form, sizeOf } from '/lib/paint/form.js';
import { between, colorOf, labOf } from '/lib/paint/palette.js';
import { LEAVES, faded, landOf, seasonal, snowFalling } from '/lib/paint/weather.js';
import { bench, chair, counter, crate, barrel, cupAndSaucer, jug, plate, shelves, table } from '/lib/paint/furniture.js';
import { clipped, ground, paintOpening, room, slab, wall } from '/lib/paint/space.js';
import { chance, waver } from '/lib/draw/line.js';

/**
 * What an hour does to a picture: its `sky` from the top down, the way to its `light`, the colours `warm` and `shade` of light and
 * shadow, how far everything goes toward the shade (`dark`), how deep a cast shadow is (`much`), and how much a low sun lights the sky about it (`glow`).
 */
export const HOURS = {
    morning: { sky: ['#86abc6', '#bcd2d4', '#f1e3c2'], light: [0.6, -0.5, 0.5], warm: '#fff0d2', shade: '#56607e', dark: 0.03, much: 0.3, glow: 0.5 },
    noon: { sky: ['#5f93bf', '#9cc0d0', '#d8e2d8'], light: [-0.35, -0.8, 0.5], warm: '#fff6e2', shade: '#4f5a7a', dark: 0, much: 0.34 },
    afternoon: { sky: ['#7fa6c4', '#b4ccd0', '#eedcb6'], light: [-0.62, -0.52, 0.45], warm: '#ffedc8', shade: '#5a5878', dark: 0.02, much: 0.34, glow: 0.2 },
    dusk: { sky: ['#4a5686', '#a88aa4', '#f0b487'], light: [0.68, -0.34, 0.36], warm: '#ffcf9c', shade: '#3c3f66', dark: 0.3, much: 0.24, glow: 0.75 },
    night: { sky: ['#18203a', '#27325a', '#434f78'], light: [-0.5, -0.55, 0.55], warm: '#d8d2c8', shade: '#1c2544', dark: 0.5, much: 0.2 },
};
/** A colour as it is at an hour, and greens as they are in its season (weather.js); it carries that `season`, and whether there is `wind`, to whatever is painted by it. */
export const tinted = (hour) => Object.assign((c) => { const own = seasonal(c, hour.season); return hour.dark ? between([own, hour.shade], hour.dark) : own; }, { season: hour.season, wind: hour.wind });
/** An eye for a page: its height in metres, how far down the page it is level, and how long its look (in widths of the page). */
export const eyeFor = ({ width, height }, { high = 1.5, level = 0.42, center = 0.5, long = 0.78 } = {}) => camera({ horizon: height * level, center: width * center, height: high, focal: width * long });

// ── skies ──
/** A cloud as a heap of rounds on a flat foot at `y`, `w` by `h`. */
export const heap = (x, y, w, h, seed, n = 7) => form(Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n, up = Math.sin(t * Math.PI) ** 0.7, r = Math.max(h * (0.2 + 0.28 * chance(seed, i)), w * 0.54 / n); return [x + (t - 0.5) * w * 0.86 + (chance(seed, i, 2) - 0.5) * w * 0.06, y - r * 0.7 - up * h * (0.38 + 0.34 * chance(seed, i, 3)), r]; }).concat([[[x - w * 0.4, y - h * 0.16, h * 0.2], [x + w * 0.4, y - h * 0.16, h * 0.2]]]), { round: h * 0.07, step: Math.max(4, h / 26), less: [[[x - w, y + 400, 400], [x + w, y + 400, 400]]] });
/** Clouds { name, at, size } from the last, which is farthest, forward: light where the sun is on them, grey under, soft at the foot. `near` and `far` are their tones, far ones having a `size` under 25. */
export function paintClouds(p, clouds, { light, far = ['#a5b0c0', '#c0c6cd', '#e0dfd9', '#f0ebdf'], near = ['#838da2', '#a7adb8', '#cfcfcd', '#ece8dd', '#fbf5e6'] }) {
    for (const c of [...clouds].reverse()) {
        const xs = c.at.map((q) => q[0]), ys = c.at.map((q) => q[1]), top = Math.min(...ys), foot = Math.max(...ys), tall = foot - top;
        model(p, c.at, c.size < 25 ? far : near, { size: c.size, light, cover: 1.9, length: 1.7, shadow: (x, y) => Math.min(1, Math.max(0, (y - top) / tall - 0.42) * 1.5), bounce: 0.2, seed: c.size, edge: false, name: c.name });
        lose(p, [[Math.min(...xs) + tall * 0.2, foot - 3], [(Math.min(...xs) + Math.max(...xs)) / 2, foot - 1], [Math.max(...xs) - tall * 0.2, foot - 3]], { much: 8 + c.size * 0.35 });
    }
}
/**
 * The whole sky of an hour down to `foot`, with `clouds` [x, y, w, h] in it, laid with a brush far broader than anything under it. It is lighter toward a
 * low sun, by the hour's `glow`. An hour with a `seed` has a sky of its own: the clouds moved about, larger or smaller.
 */
export function skyOver(p, { width: W, foot, hour, clouds = [] }) {
    const n = hour.seed ?? 0, glow = hour.flat ? 0 : hour.glow ?? 0, sun = [hour.light[0] > 0 ? W * 0.82 : W * 0.18, foot * 0.92], evening = hour.dark > 0.2 && hour.dark < 0.45 && !hour.flat;
    grade(p, box(-30, -30, W + 60, foot + 40), (x, y) => between([between(hour.sky, (y + 30) / (foot + 40)), hour.warm], glow * Math.exp(-(((x - sun[0]) / (W * 0.36)) ** 2) - ((y - sun[1]) / (foot * 0.6)) ** 2)), { size: Math.max(40, foot * 0.19), angle: n ? (chance(n, 1) - 0.5) * 0.5 : 0.06, long: 3, stray: 0.24, broken: 0.026, edge: false, seed: n + 1, name: 'sky' });
    // Of an evening clouds lie in bars, dark above and lit from under.
    if (evening) p.passage('bars of cloud', () => { for (let i = 0; i < 7; i++) { const y = foot * (0.24 + 0.64 * chance(n, i, 21)), x = W * chance(n, i, 22), l = W * (0.12 + 0.24 * chance(n, i, 23)), r = foot * (0.02 + 0.03 * chance(n, i, 24)), c = between([hour.sky[0], hour.sky[1]], 0.3 + 0.5 * y / foot); p.brush([[x - l, y + r * 0.4], [x, y - r * 0.4], [x + l, y]], c, { brush: 'filbert', size: r * 2, load: 0.7, manner: 'press and lift' }); p.brush([[x - l * 0.7, y + r], [x + l * 0.6, y + r * 0.8]], between([c, hour.warm], 0.65), { brush: 'filbert', size: r * 0.8, load: 0.6, manner: 'press and lift' }); } });
    if (hour.weather === 'fog') return;                        // (In fog there are no clouds to be seen.)
    if (n) clouds = clouds.slice(0, evening ? 1 : clouds.length - (n % 3 === 0 && clouds.length > 1 ? 1 : 0)).map(([x, y, w, h], i) => { const k = 0.7 + 0.65 * chance(n, i, 31); return [x + (chance(n, i, 32) - 0.5) * W * 0.34, y + (chance(n, i, 33) - 0.5) * foot * 0.14, w * k * (hour.weather === 'rain' ? 1.5 : 1), h * k]; });
    const t = tinted(hour), lit = between([hour.warm, hour.sky[2]], 0.3), low = between([hour.sky[1], '#7f8699'], 0.45), tones = [low, between([low, lit], 0.35), between([low, lit], 0.68), hour.dark > 0.4 ? t(lit) : lit];
    if (clouds.length) paintClouds(p, clouds.map(([x, y, w, h], i) => ({ name: 'a cloud', at: heap(x, y, w, h, 5 + i * 3 + n), size: Math.max(8, h * 0.17) })), { light: hour.light, far: tones, near: tones });
}

// ── streets ──
/** Stones on the ground between two places across, from `near` away until they are too small to see: in patches, each row lower and smaller than the one before it. */
export function cobbles(p, cam, { from, to, near = 2.2, far = 40, paints, much = 0.55, stone = [0.24, 0.2], seed = 1, ...o }) {
    const some = grouped({ size: 210, much, seed });
    return p.passage('cobbles', () => {
        for (let z = near, r = 0; z < far; z += stone[1], r++) {
            const tall = cam.at([0, 0, z])[1] - cam.at([0, 0, z + stone[1]])[1];
            if (tall < 2.4) break;
            for (let x = from + (r % 2) * stone[0] / 2, i = 0; x < to - stone[0]; x += stone[0], i++) {
                const a = cam.at([x + stone[0] * 0.1, 0, z + stone[1] / 2]), b = cam.at([x + stone[0] * (0.78 + 0.12 * chance(seed, r, i)), 0, z + stone[1] / 2]);
                if (b[0] < 0 || a[0] > 2 * cam.center + 200 || chance(seed, r, i, 2) > some((a[0] + b[0]) / 2, a[1]) * 0.9 + 0.04) continue;
                p.brush([a, b], paints[Math.floor(chance(seed, r, i, 3) * paints.length)], { brush: 'flat', load: 0.75, ...o, size: tall * 0.74, manner: 'draw evenly' });
            }
        }
    });
}

const quadOf = (w, places) => places.map((q) => w.on(...q)), SHUTTERS = ['#4f6b5c', '#7d3f36', '#3f5670', '#8a6a3c', '#5d6a4a'];
/** From where to where along a house its shop window goes. */
const shopOf = ({ a, b }) => { const s0 = a + (b - a) * 0.12; return [s0, Math.min(s0 + 3.3, a + (b - a) * 0.76)]; };
/**
 * A house front along a wall of space.js: `h` { a, b, h, color, outline } from a to b along it and h high. Its plaster, a row of windows to each
 * storey with frames, sills and shutters, a door, a gutter and its pipe; with `shop` a wide window under a sign and a striped awning.
 */
export function houseFront(p, cam, w, h, { sun = true, seed = 1, shop = false, tint = (c) => c, lit = 0.3 } = {}) {
    // (Along a wall that runs away from us things get smaller; along one that faces us they are all as far away as it is.)
    const faces = w.side === 'back', sizeAt = (u) => cam.size(faces ? w.at : u), a0 = faces ? h.a : Math.max(h.a, 2.4), near = sizeAt((a0 + h.b) / 2), size = Math.max(5, Math.min(42, near * 0.24)), wide = h.b - h.a, dark = between([h.color, '#2f2c3a'], 0.55), pale = between([h.color, sun ? '#fff1d0' : '#c9cede'], sun ? 0.45 : 0.2);
    const frame = tint(sun ? '#f0e6cc' : '#a9a8b0'), shut = tint(SHUTTERS[seed % 5]), pane = tint(sun ? '#5f7480' : '#3d4654'), big = (q, n) => Math.abs(sizeOf(q)) > n;
    // A line along or up it gets thinner as it goes away.
    const line = (places, paint, m) => p.brush(places.map(([u, up]) => [...w.on(u, up), Math.min(1.7, Math.max(0.35, sizeAt(u) / near))]), paint, { brush: 'round', size: Math.max(1.5, near * m), manner: 'draw evenly', reach: 9000 });
    return p.passage('a house front', () => {
        grade(p, h.outline, (x, y) => between(sun ? [pale, h.color, between([h.color, '#a0684c'], 0.3)] : [h.color, between([h.color, '#4a4654'], 0.3)], 0.5 + 0.45 * waver(x / 90, seed) + (y - cam.horizon) / 1600), { size, angle: 1.5, long: 3.2, stray: 0.1, seed, name: 'plaster' });
        line([[a0, 0.16], [h.b, 0.16]], between([h.color, '#3a3540'], 0.35), 0.3);
        const door = shop ? h.a + wide * 0.82 : h.a + wide * (0.2 + 0.45 * chance(seed, 1)), at = { from: h.a + 0.3, to: h.b - 0.3, every: 2.05, seed, deep: 0.07 };
        const rows = [...(shop ? [] : w.windows({ ...at, floors: 1, first: 1, size: [0.95, 1.3], lit }).filter((q) => Math.abs(q.at[0] - door) > 1.6)), ...w.windows({ ...at, floors: Math.max(1, Math.floor((h.h - 5.4) / 2.75) + 1), first: 3.6, high: 2.75, size: [0.9, 1.4], lit })];
        for (const [i, q] of rows.entries()) {
            const [u, up, ww, hh] = q.at, glass = q.lit ? tint(sun ? '#f6dca0' : '#e0b070') : pane;
            if (!big(q.outline, 30)) continue;
            slab(p, w.rect(u - 0.08, up - 0.08, ww + 0.16, hh + 0.16), frame);
            if (big(q.outline, 900)) paintOpening(p, q, { glass: (x, y) => between([glass, between([glass, '#c8d6d8'], 0.35)], 0.5 + 0.5 * waver((x + y) / 40, i)), frame, light: pale, dark, size: Math.max(5, near * 0.09), bar: Math.max(1.5, near * 0.026), seed: seed + i });
            else slab(p, q.outline, glass);
            if (big(q.outline, 110)) for (const e of [u - 0.5, u + ww + 0.1]) { const leaf = w.rect(e, up - 0.03, 0.4, hh + 0.06); slab(p, leaf, shut); if (big(leaf, 700)) for (let k = 1; k < 7; k++) line([[e + 0.05, up + hh * k / 7], [e + 0.35, up + hh * k / 7]], between([shut, '#1d1c26'], 0.3), 0.018); }
            line([[u - 0.12, up - 0.1], [u + ww + 0.12, up - 0.1]], sun ? '#fbf0d6' : frame, 0.05);
        }
        const way = w.opening(door, 0.05, 1, 2.2, { panes: [1, 1], deep: 0.07 });
        if (big(way.outline, 60)) { slab(p, w.rect(door - 0.1, 0.02, 1.2, 2.35), frame); slab(p, way.outline, tint(['#7d3f36', '#3f5670', '#4f6b5c', '#6b4a34'][seed % 4])); }
        if (shop) {
            const [s0, s1] = shopOf(h), n = 9, out = (far) => -far, stripes = [tint('#b5483c'), tint('#efe4cc')];
            slab(p, w.rect(s0, 0.1, s1 - s0, 2.75), shut);
            const show = w.opening(s0 + 0.15, 0.75, s1 - s0 - 0.3, 1.6, { panes: [3, 1], deep: 0.07 });
            slab(p, show.outline, tint(sun ? '#7f8f8c' : '#e2b878')); for (const b of show.bars) p.brush(b, frame, { brush: 'round', size: Math.max(1.5, near * 0.03), manner: 'draw evenly' });
            // What is for sale, in boxes under the window.
            for (let k = 0; k < 4; k++) { const u = s0 + 0.2 + k * (s1 - s0 - 0.4) / 4, l = (s1 - s0 - 0.4) / 4 - 0.08, top = quadOf(w, [[u, 0.72, 0], [u + l, 0.72, 0], [u + l, 0.6, -0.5], [u, 0.6, -0.5]]); slab(p, quadOf(w, [[u, 0.6, -0.5], [u + l, 0.6, -0.5], [u + l, 0.1, -0.5], [u, 0.1, -0.5]]), tint('#8a6a44')); slab(p, top, tint('#5d4a34')); dabs(p, top, [['#c8452e', '#d9713a'], ['#e0a93a', '#e9c25a'], ['#7f9a48', '#96ad58'], ['#a84a5a', '#c46a6a']][k].map(tint), { brush: 'round', size: Math.max(2.5, near * 0.07), long: 0, gather: 0, name: 'fruit' }); }
            slab(p, w.rect(s0, 2.86, s1 - s0, 0.42), between([shut, '#1d1c26'], 0.25)); line([[s0 + (s1 - s0) * 0.25, 3.06], [s0 + (s1 - s0) * 0.75, 3.06]], frame, 0.05);
            const sheet = quadOf(w, [[s0 - 0.1, 2.8, 0], [s1 + 0.1, 2.8, 0], [s1 + 0.1, 2.25, out(1.1)], [s0 - 0.1, 2.25, out(1.1)]]);
            blockIn(p, sheet, stripes[1], { size: Math.max(4, near * 0.12), angle: 0.5, name: 'awning' });
            for (let k = 0; k < n; k++) { const [u, v] = [k, k + 1].map((t) => s0 - 0.1 + (s1 - s0 + 0.2) * t / n), c = stripes[k % 2]; slab(p, quadOf(w, [[u, 2.8, 0], [v, 2.8, 0], [v, 2.25, out(1.1)], [u, 2.25, out(1.1)]]), c); slab(p, quadOf(w, [[u, 2.25, out(1.1)], [v, 2.25, out(1.1)], [v, 2.03, out(1.1)], [u, 2.03, out(1.1)]]), between([c, dark], 0.3)); }
        }
        // Under the roof its shadow, the gutter on brackets, the pipe down at the far corner.
        line([[a0, h.h - 0.28], [h.b, h.h - 0.28]], dark, 0.3); line([[a0, h.h - 0.04], [h.b, h.h - 0.04]], sun ? tint('#a56a4c') : tint('#5c4c54'), 0.17);
        for (let u = a0 + 0.3; u < h.b; u += 0.55) if (sizeAt(u) > 60) line([[u, h.h - 0.36], [u, h.h - 0.12]], between([dark, '#241f28'], 0.4), 0.06);
        line([[h.b - 0.1, 0.1], [h.b - 0.1, h.h - 0.1]], dark, 0.08);
    });
}
/** Houses along a wall from [from, to, high, colour], those that are on the page. */
export const housesOn = (w, list) => list.map(([a, b, h, color], i) => ({ i, a, b, h, color, outline: w.rect(a, 0, b - a, h) })).filter((q) => q.outline.length > 2);

/** A cottage standing free, its front [left, away] toward us, `wide`, `high` to the eaves and `deep`: the outlines of its front, side and roof, its lit `panes` as weather.js throws their light, and painted. */
export function cottage(cam, page, [x, z], { wide = 5, high = 2.5, deep = 5, wall: color = '#b9a68c', roof = '#6d5a5c', lit = 0.6, snow = false, seed = 1 } = {}) {
    const b = cam.box([x, 0, z], [wide, high, deep]), w = wall(cam, { side: 'back', at: z, page }), cut = (o) => (o ? clipped(o, box(-30, -30, page[0] + 60, page[1] + 60)) : []), top = cut([[x + 0.1, high + 1.9, z + deep / 2], [x + wide - 0.1, high + 1.9, z + deep / 2], [x + wide + 0.25, high - 0.1, z - 0.3], [x - 0.25, high - 0.1, z - 0.3]].map((q) => cam.at(q))), front = cut(b.front), side = cut(b.side);
    return { front, side, roof: top, color, panes: [0.1, 0.72].filter((u, i) => chance(seed, i) < lit).map((u) => [x + wide * u + 0.45, z, 0.9, [0, -1]]), paint(p, { tint = (c) => c, glow = '#ffd27c' } = {}) {
        const near = cam.size(z), size = Math.max(4, near * 0.16), wallNow = tint(color), dim = between([wallNow, '#20223a'], 0.35);
        p.passage('a cottage', () => {
            if (side.length > 2) blockIn(p, side, dim, { size, angle: 1.5, seed });
            blockIn(p, front, [wallNow, between([wallNow, dim], 0.25)], { size, angle: 1.5, seed });
            blockIn(p, top, snow ? [tint('#eef0f2'), tint('#dfe5ec')] : [tint(roof), between([tint(roof), '#2a2430'], 0.25)], { size, angle: 0.03, seed });
            if (snow) p.brush([top[3] ?? top[0], top[2]], tint('#fbfaf6'), { brush: 'round', size: Math.max(3, near * 0.1), manner: 'draw evenly' });
            const c = cam.at([x + wide * 0.72, high + 1.5, z + deep / 2]), d = cam.size(z + deep / 2); p.brush([c, [c[0], c[1] - d * 0.9]], tint('#7d6660'), { brush: 'flat', size: Math.max(3, d * 0.45), manner: 'draw evenly' });
            const door = w.opening(x + wide * 0.44, 0.02, 0.85, 1.95, { panes: [1, 1] }); if (door.outline.length > 2) slab(p, door.outline, tint('#5a3f36'));
            for (const [i, u] of [0.1, 0.72].entries()) { const q = w.opening(x + wide * u, 0.95, 0.9, 0.95, { panes: [2, 2] }), on = chance(seed, i) < lit; if (q.outline.length < 3) continue; slab(p, q.outline, on ? glow : tint('#4a5563')); if (on) slab(p, w.rect(x + wide * u + 0.2, 1.15, 0.5, 0.5), '#fff0c0'); for (const l of q.bars) p.brush(l, tint('#6b5a50'), { brush: 'round', size: Math.max(1.5, near * 0.03), manner: 'draw evenly' }); if (snow) p.brush(w.line([x + wide * u - 0.08, 0.92], [x + wide * u + 0.98, 0.92]), tint('#f4f4f2'), { brush: 'round', size: Math.max(2, near * 0.06), manner: 'draw evenly' }); }
        });
    } };
}

// ── harbours ──
/** The line of a boat's side along its top, stern to bow: a boat is { x, y, long, hull, rail, mast, lean }, `y` its water line. */
export const sheer = ({ x, y, long: l }) => [[x - l * 0.5, y - l * 0.17], [x - l * 0.2, y - l * 0.135], [x + l * 0.2, y - l * 0.15], [x + l * 0.53, y - l * 0.24]];
export const hullOf = ({ x, y, long: l }) => [...sheer({ x, y, long: l }), [x + l * 0.44, y - l * 0.05], [x + l * 0.34, y + l * 0.01], [x - l * 0.42, y + l * 0.01], [x - l * 0.48, y - l * 0.05]];
/** A sailing boat at rest and what is under it in the water, the `i`th of several; `lit` the window of its cabin. */
export function paintBoat(p, b, i = 0, { lit = false } = {}) {
    const { x, y, long: l, mast, lean = 0 } = b, [L, A, B] = labOf(b.hull), s = l / 190;
    // What is under it in the water first, broken by ripples.
    for (let k = 0; k < 9; k++) { const v = y + 5 + k * 9 * s, w = l * (0.46 - k * 0.036) * (0.8 + 0.4 * chance(i, k)); p.brush([[x - w, v], [x, v + 2], [x + w, v]], colorOf([L + 0.04 + k * 0.012, A, B]), { size: 9 * s + 3, manner: 'press and lift' }); }
    for (let k = 0; k < 12; k++) { const v = y + 30 * s + k * mast * 0.055, u = x + Math.sin(k * 1.7) * 5 * s; p.brush([[u - 5 * s, v], [u + 6 * s, v + 1]], '#5c5674', { size: 4 * s + 1.5, manner: 'dab', brush: 'round' }); }
    blockIn(p, hullOf(b), [b.hull, colorOf([L + 0.03, A, B]), colorOf([L - 0.035, A, B])], { size: 15 * s + 4, angle: 0.03, seed: i });
    p.brush([[x - l * 0.4, y + 1], [x, y + 3], [x + l * 0.33, y + 1]], '#151a28', { brush: 'round', size: 5 * s + 2, manner: 'draw evenly' });
    p.brush(sheer(b), b.rail, { brush: 'round', size: 5 * s + 2, manner: 'draw evenly' });
    find(p, [[x + l * 0.36, y - l * 0.01], [x + l * 0.47, y - l * 0.1]], '#d99a86', { size: 5 * s + 1, side: -1 });
    // A small house on it, one side lit.
    const deck = y - l * 0.145, cab = [[x - l * 0.22, deck], [x - l * 0.2, deck - l * 0.13], [x + l * 0.02, deck - l * 0.13], [x + l * 0.05, deck]];
    blockIn(p, cab, ['#b8a8a8', '#a99ba4'], { size: 10 * s + 3, angle: 0.02, seed: 40 + i });
    p.brush([[x - l * 0.14, deck - l * 0.07], [x - l * 0.03, deck - l * 0.07]], lit ? '#ffd27c' : '#4b4a62', { size: 8 * s + 1, manner: 'draw evenly' });
    const m = [x + l * 0.1, y - l * 0.1], tip = [x + l * 0.1 + lean, y - mast];
    p.brush([m, tip], '#3c3a50', { brush: 'round', size: 5 * s + 1.5, manner: 'draw evenly', point: 0.3 });
    p.brush([[m[0] + 2, m[1] - l * 0.13], [m[0] - l * 0.38, m[1] - l * 0.2]], '#4a4258', { brush: 'round', size: 5 * s + 1.5, manner: 'draw evenly' });
    // The sail made fast along the boom.
    p.brush([[m[0] - 2, m[1] - l * 0.16], [m[0] - l * 0.18, m[1] - l * 0.2], [m[0] - l * 0.36, m[1] - l * 0.215]], '#cbb6ae', { brush: 'round', size: 9 * s + 2, manner: 'press and lift' });
    for (const end of [sheer(b)[3], sheer(b)[0]]) p.brush([tip, end], '#54506a', { medium: 'pen', brush: 'nib', size: 1.3 + s * 0.6, manner: 'draw evenly', press: 0.7 });
}

/** The outline of a tree's leaves on its foot [x, y], `q` px high; `blow` how far the wind has it over. */
export const crownOf = ([u, v], q, blow = 0) => form([[u + q * 0.1 * blow, v - q * 0.62, q * 0.3], [u - q * (0.2 - 0.06 * blow), v - q * 0.45, q * 0.2], [u + q * (0.2 + 0.06 * blow), v - q * 0.48, q * 0.22], [u + q * (0.04 + 0.16 * blow), v - q * 0.82, q * 0.18]], { round: q * 0.12, step: Math.max(2, q / 18) });
/** A tree on its foot [x, y], `q` px high, in the leaf of the season `t` carries; in winter it is bare, and `snow` lies along its limbs. */
export function tree(p, [u, v], q, t, light, seed, { snow = false } = {}) {
    if (t.season === 'winter' || snow) {
        const wood = t('#4a3f3a'), least = Math.max(0.6, q * 0.0022), limbs = branches([u, v + 2], { tall: q * 1.05, thick: q * 0.032, deep: q > 160 ? 6 : q > 60 ? 5 : 4, spread: 0.85, rise: 0.35, fine: least, lean: t.wind ? 0.08 : 0, seed });
        return p.passage('a bare tree', () => { for (const l of limbs) { const r = l[0][2]; p.brush(l.map(([x, y, w]) => [x, y, Math.max(0.3, w / r)]), wood, { brush: 'round', size: Math.max(1.2, r * 2), manner: 'draw evenly' }); if (snow && r > least * 1.6) p.brush(l.map(([x, y, w]) => [x, y - w * 0.8]), t('#eef1f5'), { brush: 'round', size: Math.max(1.2, r * 0.9), manner: 'draw evenly' }); } });
    }
    const crown = crownOf([u, v], q, t.wind ? 1 : 0), leaves = LEAVES[t.season === 'spring' && Math.round(seed) % 3 === 0 ? 'blossom' : t.season ?? 'summer'];
    p.brush([[u, v + 2], [u + 1, v - q * 0.5]], t('#4a3a2a'), { brush: 'round', size: Math.max(2, q * 0.07), manner: 'draw evenly' });
    return model(p, crown, leaves.map(t), { size: Math.max(3.5, q * 0.12), light, cover: 2.2, length: 1.4, along: (a, b) => chance(a, b, seed) * 3.1, seed, edge: false, name: 'tree' });
}

// ── what is near, and cut by the edge of the page: { name, outline, color, paint(p) } ──
/** The bow of a boat drawn up on the quay, coming in from the left. */
function bowNear(W, H, t) {
    const color = t('#33405c'), pale = t('#d9ccb4'), top = [[-20, H * 0.6], [W * 0.09, H * 0.592], [W * 0.18, H * 0.566], [W * 0.26, H * 0.52]], outline = [...top, [W * 0.243, H * 0.64], [W * 0.21, H * 0.78], [W * 0.15, H * 0.91], [W * 0.08, H + 20], [-20, H + 20]];
    return { name: 'bow', outline, color, paint(p) {
        body(p, 'near'); blockIn(p, outline, [color, between([color, '#12161f'], 0.2), between([color, pale], 0.08)], { size: W * 0.026, angle: -0.12, name: 'a bow' });
        // Its planks follow the rail and draw together at the stem.
        for (const [k, c] of [[0.1, 0.35], [0.2, 0.4], [0.31, 0.45]]) p.brush(top.map(([x, y], i) => [x - i * i * k * W * 0.012, y + H * k * (1 - i * 0.1)]), between([color, '#0f131c'], c), { brush: 'round', size: 3, manner: 'press and lift', reach: 9000 });
        p.brush(top, pale, { brush: 'round', size: H * 0.017, manner: 'draw evenly', reach: 9000 }); p.brush([top[3], [W * 0.243, H * 0.64], [W * 0.21, H * 0.78]], between([color, pale], 0.45), { brush: 'round', size: H * 0.011, manner: 'draw evenly' });
        p.brush([[W * 0.235, H * 0.57], [W * 0.2, H * 0.68], [W * 0.1, H * 0.735], [-20, H * 0.72]], t('#b59f77'), { brush: 'round', size: H * 0.009, manner: 'draw evenly', reach: 9000 });
    } };
}
/** A trunk at the left edge with one bough over the top of the page, in leaf, or bare with snow along it. */
export function treeNear(W, H, t, { snow = false, light }) {
    const bare = snow || t.season === 'winter', leaf = (t.season && t.season !== 'summer' ? LEAVES[t.season] ?? [] : ['', '#3f5a30', '#587238', '#8a9a4a']).slice(1).map(t);
    const color = t(snow ? '#3a3440' : '#4a3b2e'), outline = [[-20, -20], [W * 0.065, -20], [W * 0.078, H * 0.35], [W * 0.074, H * 0.72], [W * 0.1, H * 0.93], [W * 0.115, H + 20], [-20, H + 20]], bough = [[W * 0.05, H * 0.2, 1], [W * 0.17, H * 0.1, 0.7], [W * 0.3, H * 0.075, 0.45], [W * 0.42, H * 0.03, 0.2]], twigs = [[1, 0.24, 0.19], [2, 0.38, 0.14], [2, 0.33, -0.02]];
    return { name: 'tree', outline, color, paint(p) {
        body(p, 'near'); blockIn(p, outline, [color, between([color, '#15121a'], 0.3), between([color, '#a89a86'], 0.14)], { size: W * 0.018, angle: 1.52, name: 'a trunk' });
        if (light[0] > 0) p.brush([[W * 0.066, -10], [W * 0.071, H * 0.35], [W * 0.067, H * 0.72], [W * 0.092, H * 0.93]], between([color, snow ? '#dfe5ee' : '#d8c08c'], 0.4), { brush: 'round', size: W * 0.007, manner: 'press and lift', reach: 9000 });
        p.brush(bough, color, { brush: 'round', size: W * 0.024, manner: 'draw evenly', reach: 9000 });
        for (const [i, x, y] of twigs) p.brush([bough[i].slice(0, 2), [W * x, H * y]], color, { brush: 'round', size: W * 0.007, manner: 'press and lift' });
        if (snow) p.brush(bough.map(([x, y, k]) => [x, y - W * 0.009 * k, k]), t('#eef1f5'), { brush: 'round', size: W * 0.011, manner: 'draw evenly', reach: 9000 });
        else if (!bare) dabs(p, box(-20, -20, W * 0.5, H * 0.2), leaf, { brush: 'filbert', size: W * 0.013, long: 1.4, gather: 0.8, where: (x, y) => 1 - Math.max(x / (W * 0.48), y / (H * 0.19)) ** 2, vary: 0.5, name: 'leaves' });
    } };
}
/** The edge of a wall or a doorway one looks out of, on the `side` given, from top to bottom. */
export function jambNear(W, H, color, side = 'left', { stones = false } = {}) {
    const x = (v) => (side === 'left' ? v * W : W - v * W), outline = [[x(-0.02), -20], [x(0.085), -20], [x(0.085), H + 20], [x(-0.02), H + 20]], dark = between([color, '#17141c'], 0.4);
    return { name: 'doorway', outline, color, paint(p) {
        body(p, 'near'); blockIn(p, outline, [color, between([color, dark], 0.2)], { size: W * 0.022, angle: 1.55, name: 'a doorway' });
        p.brush([[x(0.078), -20], [x(0.078), H + 20]], between([color, '#e8d8b8'], 0.28), { brush: 'flat', size: W * 0.012, manner: 'draw evenly', reach: 9000 });
        for (let i = 1; stones && i < 7; i++) p.brush([[x(-0.01), H * (i / 7 + 0.02 * chance(i, 5))], [x(0.07), H * (i / 7 + 0.02 * chance(i, 5))]], dark, { brush: 'round', size: 3, manner: 'press and lift' });
    } };
}

// ── whole places ──
export const body = (p, layer, brush = 'flat') => p.use({ medium: 'gouache', brush, layer });
/** A street lamp's head: a cap, a pane that is lit or not. By day or at dusk that is all: nothing shines like a sun that has a sky to shine against. */
export function lantern(p, [x, y], r, metal, pane) {
    slab(p, [[x - r * 0.8, y - r * 1.1], [x + r * 0.8, y - r * 1.1], [x + r * 0.55, y + r * 1.1], [x - r * 0.55, y + r * 1.1]], pane);
    p.brush([[x - r * 1.25, y - r * 1.2], [x + r * 1.25, y - r * 1.2]], metal, { brush: 'flat', size: r * 0.6, manner: 'draw evenly' }); p.brush([[x, y - r * 1.4], [x, y - r * 2.1]], metal, { brush: 'round', size: r * 0.5, manner: 'draw evenly' });
    p.brush([[x - r * 0.7, y + r * 1.2], [x + r * 0.7, y + r * 1.2]], metal, { brush: 'flat', size: r * 0.4, manner: 'draw evenly' });
}
/** A lamp in the dark: its light in the air as a soft halo over whatever is behind it, and itself. */
export function lamp(p, [x, y], r, glow = '#ffd98a') {
    veil(p, ellipse(x, y, r * 11, r * 11), glow, { much: 0.72, name: 'the light about a lamp', tone: (u, v) => { const d = Math.hypot(u - x, v - y) / r; return Math.max(0, 0.75 * Math.exp(-((d / 2.4) ** 2)) + 0.3 * Math.exp(-((d / 5) ** 2)) - 0.004); } });
    p.brush([[x, y]], glow, { brush: 'round', size: r * 1.9, manner: 'dab' }); p.brush([[x, y]], '#fff6d4', { brush: 'round', size: r * 1.1, manner: 'dab' });
}

function harbour({ width: W, height: H, hour, eye = {}, framed = false }) {
    const cam = eyeFor({ width: W, height: H }, eye), page = [W, H], y0 = cam.horizon, edge = 6.4, [, foot] = cam.at([0, 0, edge]), k = H / 840, deep = (foot - y0) / 219, t = tinted(hour), far0 = faded(hour, t), stone = landOf(hour, t)('#a3978a'), waterAt = (y) => between([hour.sky[2], hour.sky[1], hour.sky[0]].map((c) => between([c, '#2b3b58'], 0.28)), (y - y0) / (foot - y0));
    const hill = [[0, y0 - 52 * k], [W * 0.16, y0 - 78 * k], [W * 0.34, y0 - 40 * k], [W * 0.52, y0 - 26 * k], [W * 0.72, y0 - 58 * k], [W * 0.9, y0 - 34 * k], [W, y0 - 46 * k], [W, y0 + 4], [0, y0 + 4]], far = between([far0(40)('#6f7c8c'), hour.sky[1]], 0.35), [a, b, c] = [24, 14, 10].map(far0);
    const boats = [{ x: W * 0.56, y: y0 + 44 * deep, long: W * 0.085, hull: a('#4a5a78'), rail: a('#e2d6c4'), mast: W * 0.09, lean: 3 }, { x: W * 0.14, y: y0 + 96 * deep, long: W * 0.17, hull: b('#7a3036'), rail: b('#ecdcc6'), mast: W * 0.19, lean: -4 }, { x: W * 0.86, y: y0 + 138 * deep, long: W * 0.21, hull: c('#263450'), rail: c('#e6d8c4'), mast: W * 0.24, lean: 5 }];
    const quay = ground(cam, [[-9, 0.9], [-9, edge], [9, edge], [9, 0.9]], page), px = Math.min(2.55, (W * 0.9 - cam.center) / cam.size(5.9)), post = cam.at([px, 2.45, 5.9]), dark = hour.dark > 0.2;
    return {
        cam, page, light: hour.light, paved: true, lights: [[px, 2.45, 5.9]], near: { boat: [-2, 6], water: [0, 6], lamp: [1.9, 5.9], barrel: [2.05, 5.75], crates: [-2.15, 5.6] }, frame: framed ? bowNear(W, H, t) : null, words: 'a quay with boats behind it and a hill across the water', seat: () => ({ make: crate(), looks: { crate: '#8a6c4a' } }), spots: [[-0.5, 4], [0.85, 4.35], [-1.75, 5.1], [1.75, 5.3], [-2.6, 4.6]], walk: [[-0.3, 4.1], [0.32, 4.05]],
        things: [{ called: 'crates', thing: crate({ wide: 0.8, high: 0.5 }), at: [-2.15, 5.6], face: 0.4, looks: { crate: '#7f6547' } }, { called: 'barrel', thing: barrel(), at: [2.05, 5.75], looks: { barrel: '#6d4d38' } }],
        shapes: [['sky', box(0, 0, W, y0), hour.sky[1], 'soft'], ['water', box(0, y0, W, foot - y0), waterAt((y0 + foot) / 2), 'soft'], ['hill', hill, far, 'soft'], ...boats.map((b, i) => [`boat ${i + 1}`, hullOf(b), b.hull]), ['quay', quay, stone]],
        back(p) {
            body(p, 'sky'); skyOver(p, { width: W, foot: y0, hour, clouds: [[W * 0.72, y0 * 0.62, W * 0.4, 88 * k], [W * 0.24, y0 * 0.42, W * 0.34, 66 * k], [W * 0.46, y0 * 0.84, W * 0.3, 34 * k]] });
            body(p, 'far'); blockIn(p, hill, [far, between([far, hour.sky[0]], 0.15)], { size: 22 * k, angle: 0.08, name: 'hill' });
            grade(p, box(-20, y0, W + 40, foot - y0 + 8), (x, y) => waterAt(y), { size: 15 * k, angle: 0, long: 9, stray: 0.02, broken: 0.03, edge: false, name: 'water' });
            dabs(p, box(W * 0.5, y0 + 6, W * 0.42, foot - y0 - 20), [between([hour.warm, hour.sky[2]], 0.4), hour.warm], { size: 5 * k, every: 26 * k, long: 6, lie: 0, stray: 0.04, gather: 0.9, vary: 0.6, name: 'light on the water' });
            p.passage('boats', () => boats.forEach((b, i) => paintBoat(p, b, i, { lit: dark && i === 1 })));
            body(p, 'quay'); grade(p, quay, (x, y) => between([between([stone, hour.warm], 0.12), stone, between([stone, hour.shade], 0.3)], (y - foot) / (H - foot)), { size: 40 * k, angle: 0.01, long: 4, name: 'quay' });
            cobbles(p, cam, { from: -6, to: 6, far: edge - 0.4, stone: [0.62, 0.42], much: 0.6, paints: [between([stone, hour.warm], 0.16), between([stone, hour.shade], 0.16), between([stone, hour.shade], 0.28)] });
            p.brush([cam.at([-9, 0, edge]), cam.at([9, 0, edge])], between([stone, hour.warm], 0.4), { size: 13 * k, manner: 'draw evenly', reach: 9000 }); p.brush([cam.at([-9, 0, edge - 0.32]), cam.at([9, 0, edge - 0.32])], between([stone, hour.shade], 0.5), { brush: 'round', size: 3, manner: 'draw evenly', reach: 9000 });
            p.brush([cam.at([px, 0, 5.9]), post], t('#3c3a46'), { brush: 'round', size: 8 * k, manner: 'draw evenly' }); if (dark) lamp(p, post, 9 * k); lantern(p, post, 9 * k, t('#3c3a46'), dark ? '#f6cf8c' : t('#b9c4c4'));
        },
    };
}

/** Where the street's lamp is: [across, up, away]. */
const LAMP = [-2.7, 3, 7.4];
function street({ width: W, height: H, hour, eye = {}, framed = false }) {
    const cam = eyeFor({ width: W, height: H }, { high: 1.6, center: 0.47, ...eye }), page = [W, H], t = tinted(hour), fade = faded(hour, t), sunny = hour.light[0] > 0 ? 'left' : 'right', L = wall(cam, { side: 'left', at: -3.5, page }), R = wall(cam, { side: 'right', at: 3.9, page }), E = wall(cam, { side: 'back', at: 30, page }), k = H / 840;
    const shaded = (c) => between([c, hour.shade], 0.5), side = (w, list) => housesOn(w, list.map(([a, b, h, c]) => [a, b, h, fade((a + b) / 2)(w.side === sunny || hour.flat ? c : shaded(c))])), road = landOf(hour, t)('#bda584'), shade = sunny === 'left' ? [[1.5, 1], [1.4, 30], [3.9, 30], [3.9, 1]] : [[-1.5, 1], [-1.4, 30], [-3.5, 30], [-3.5, 1]];
    const lefts = side(L, [[2.4, 6.8, 7.6, '#e0b878'], [6.8, 11.4, 8.8, '#d99a70'], [11.4, 17, 7.2, '#e6d0a0'], [17, 30, 8.6, '#cf9f7c']]), rights = side(R, [[2.4, 7, 8.4, '#c9a88a'], [7, 12.4, 7.2, '#e2c69a'], [12.4, 19, 9, '#c98f70'], [19, 30, 7.6, '#d8c09a']]), // (The street ends in gables, low enough for sky over them.)
        ends = housesOn(E, [[-6, -0.9, 4.6, fade(30)('#c9ae92')], [-0.9, 3, 5.6, fade(30)('#b08c78')], [3, 8, 4.4, fade(30)('#ab9c98')]]).map((h) => { const peak = E.on((h.a + h.b) / 2, h.h + (h.b - h.a) * 0.42), eaves = [E.on(h.a, h.h), E.on(h.b, h.h)]; return { ...h, peak, eaves, outline: clipped([eaves[0], peak, eaves[1], E.on(h.b, 0), E.on(h.a, 0)], box(-30, -30, W + 60, H + 60)) }; }), flat = ground(cam, [[-3.5, 1], [-3.5, 30], [3.9, 30], [3.9, 1]], page), shadow = ground(cam, shade, page);
    // For the plan: a front is its wall and its windows and shutters together, the shop a dark shape of its own, and of the sky only the top is seen, over the far roofs.
    const front = (c) => between([c, t('#565a58')], 0.2), gap = Math.max(0, cam.at([0, 6.4, 30])[1]), above = between(hour.sky, (gap / 2 + 30) / (cam.horizon + 40)), [s0, s1] = shopOf(rights.find((h) => h.i === 1) ?? { a: 7, b: 12.4 }), shopFront = R.rect(s0, 0.1, s1 - s0, 3.1);
    return {
        cam, page, light: hour.light, paved: true, lights: [LAMP], panes: [[3.9, (s0 + s1) / 2, s1 - s0, [-1, 0]]], near: { lamp: [-2.3, 6.9], wall: [-2.9, 5], door: [-2.8, 5.6], shop: [2.7, 8.4], window: [-2.9, 5], tree: [1.5, 24], house: [-2.8, 6] }, frame: framed ? jambNear(W, H, between([t('#7d6658'), hour.shade], 0.45), 'left', { stones: true }) : null, words: 'house fronts on both sides, a shop with an awning, washing over the street', seat: () => ({ make: bench({ wide: 1.2 }), looks: { bench: '#6d4d38' } }), spots: [[-0.55, 4.1], [1.25, 4.9], [-2.3, 5.9], [0.45, 7.2], [2.6, 6.4]], walk: [[-0.3, 4.2], [0.32, 4.15]], things: [],
        shapes: [['sky', box(0, 0, W, cam.horizon), above, 'soft'], ...[[ends, 'far'], [lefts, 'left'], [rights, 'right']].flatMap(([l, n]) => l.map((h) => [`${n} house ${h.i + 1}`, h.outline, n === 'far' ? h.color : front(h.color), n === 'far' ? 'soft' : 'hard'])), ...(shopFront.length > 2 ? [['shop', shopFront, between([t(SHUTTERS[4]), t(sunny === 'right' ? '#7f8f8c' : '#e2b878')], 0.5)]] : []), ['road', flat, road]],
        back(p) {
            body(p, 'sky'); skyOver(p, { width: W, foot: cam.horizon, hour, clouds: [[W * 0.5, cam.horizon * 0.72, W * 0.26, 74 * k], [W * 0.4, cam.horizon * 0.38, W * 0.3, 60 * k]] });
            body(p, 'houses'); for (const h of ends) { blockIn(p, h.outline, [h.color, between([h.color, hour.sky[1]], 0.25)], { size: 11 * k, angle: 1.5, name: 'a far house' }); for (const q of E.windows({ from: h.a + 0.5, to: h.b - 0.5, floors: 2, first: 0.9, high: 2.1, size: [0.8, 1.2] })) { const [u, up, w, l] = q.at; slab(p, E.rect(u - 0.12, up - 0.12, w + 0.24, l + 0.24), between([h.color, '#fff4dc'], 0.4)); slab(p, q.outline, between([h.color, '#3a4050'], 0.55), { over: 0 }); } for (const e of h.eaves) p.brush([h.peak, e], t('#8d5c48'), { brush: 'round', size: 8 * k, manner: 'draw evenly' }); }
            tree(p, cam.at([1.5, 0, 26]), 5.2 * cam.size(26), fade(26), hour.light, 7, { snow: hour.snow });
            grade(p, flat, (x, y) => between([between([road, hour.warm], 0.2), road, between([road, hour.shade], 0.2)], (y - cam.horizon) / (H - cam.horizon)), { size: 38 * k, angle: 0.01, long: 4, name: 'road' });
            for (const [w, l] of [[L, lefts], [R, rights]]) for (const h of [...l].reverse()) houseFront(p, cam, w, h, { sun: w.side === sunny && !hour.flat, seed: h.i + (w === L ? 1 : 8), shop: h.i === 1 && w === R, tint: fade((h.a + h.b) / 2), lit: hour.dark > 0.2 ? 0.6 : 0.1 });
            cobbles(p, cam, { from: -3.4, to: 3.8, paints: [between([road, hour.warm], 0.25), between([road, '#7a6656'], 0.25), between([road, hour.shade], 0.2)] });
            // A lamp on its post, once it is dark enough to be lit.
            if (hour.dark > 0.2) { const [x, up, z] = LAMP, head = cam.at(LAMP), r = Math.max(4, cam.size(z) * 0.075), c = fade(z)('#3a3a48'); body(p, 'a street lamp'); lamp(p, head, r); p.brush([cam.at([x, 0, z]), cam.at([x, up - 0.1, z])], c, { brush: 'round', size: Math.max(2, r * 0.8), manner: 'draw evenly' }); lantern(p, head, r, c, '#ffe2a4'); }
            // (With no sun there is no side in shadow.)
            if (!hour.flat) glaze(p, shadow, { ultramarine: 1, burntSienna: 0.6 }, { much: 0.34, soft: 10 });
            // Washing on a line from house to house, which sags, each piece of its own width and length. Nobody hangs it out in the wet.
            if (hour.snow || hour.weather === 'rain') return;
            body(p, 'washing'); p.passage('washing', () => {
                const far = 13, hang = (x) => 4.35 - 0.3 * (1 - ((x - 0.2) / 3.7) ** 2), m = cam.size(far); p.brush([-3.5, -1.7, 0.2, 2.1, 3.9].map((x) => cam.at([x, hang(x), far])), t('#4a4650'), { brush: 'round', size: Math.max(1.6, m * 0.02), manner: 'draw evenly', reach: 9000 });
                for (const [x, w, l, c] of [[-2.7, 0.85, 1.05, '#efe8d8'], [-1.75, 0.4, 0.62, '#6f93ad'], [-1.25, 0.42, 0.6, '#c9705a'], [-0.3, 1, 1.15, '#f3ecdc'], [0.85, 0.45, 0.8, '#d9b160'], [1.4, 0.6, 0.7, '#e6ded0']]) {
                    const blow = 0.07 + 0.08 * chance(l, w), q = [[x, hang(x)], [x + w, hang(x + w)], [x + w + blow, hang(x + w) - l], [x + blow, hang(x) - l * 0.96]].map(([u, v]) => cam.at([u, v, far])), paint = t(c), [a, b, e, d] = q;
                    slab(p, q, paint, { most: 12 }); p.brush([[a[0] + (b[0] - a[0]) * 0.35, a[1] + 2], [d[0] + (e[0] - d[0]) * 0.4, d[1] - 2]], between([paint, hour.shade], 0.28), { brush: 'round', size: Math.max(1.6, m * 0.055), manner: 'press and lift' });
                }
            });
        },
    };
}

function fields({ width: W, height: H, hour, wind, eye = {}, framed = false }) {
    const cam = eyeFor({ width: W, height: H }, { level: 0.5, high: 1.4, ...eye }), page = [W, H], t = tinted(hour), y0 = cam.horizon, k = H / 840, line = (y, by, seed) => Array.from({ length: 13 }, (_, i) => [W * i / 12, y + by * waver(i / 3.1, seed)]), down = (top, foot) => [...top, [W, foot], [0, foot]];
    const fade = faded(hour, t), land = landOf(hour, t), snowy = (z) => (c) => (hour.snow ? land(c) : fade(z)(c)), far = between([fade(60)('#8799a4'), hour.sky[1]], 0.3), bands = [[y0 - 6 * k, 5 * k, '#a9ae74', 2], [y0 + 14 * k, 7 * k, '#cfb863', 5], [y0 + 44 * k, 9 * k, '#86a052', 7], [y0 + 92 * k, 8 * k, '#7b9648', 9]].map(([y, by, c, s], i, all) => ({ top: line(y, by, s), color: snowy([34, 22, 13, 5][i])(c), foot: i < 3 ? all[i + 1][0] + 14 * k : H + 20 }));
    return {
        cam, page, light: hour.light, leafy: true, open: true, near: { tree: [-3.4, 9], hedge: [0, 12], field: [0, 9] }, frame: framed ? treeNear(W, H, t, { light: hour.light, snow: hour.snow }) : null, words: 'a meadow, gold fields and hedges, a big sky', seat: () => ({ make: crate(), looks: { crate: '#8a6c4a' } }), spots: [[-0.75, 4.2], [0.15, 4.9], [-1.75, 5.5], [1.85, 4.7], [2.9, 6.2]], walk: [[-0.3, 4.2], [0.32, 4.15]], things: [],
        shapes: [['sky', box(0, 0, W, y0), hour.sky[1], 'soft'], ['far hills', down(line(y0 - 30 * k, 16 * k, 4), y0 + 6), far, 'soft'], ...bands.map((b, i) => [['far field', 'gold field', 'green field', 'meadow'][i], down(b.top, b.foot), b.color, 'soft'])],
        back(p) {
            body(p, 'sky'); skyOver(p, { width: W, foot: y0, hour, clouds: [[W * 0.66, y0 * 0.7, W * 0.5, 150 * k], [W * 0.17, y0 * 0.55, W * 0.36, 104 * k], [W * 0.36, y0 * 0.88, W * 0.34, 44 * k]] });
            body(p, 'land'); blockIn(p, down(line(y0 - 30 * k, 16 * k, 4), y0 + 8), [far, between([far, hour.sky[1]], 0.2)], { size: 15 * k, angle: 0.03, name: 'far hills' });
            bands.forEach((b, i) => blockIn(p, down(b.top, b.foot), [b.color, between([b.color, hour.warm], 0.14), between([b.color, hour.shade], 0.12)], { size: [9, 14, 25, 46][i] * k, angle: 0.03, bleed: 3, seed: i + 3, name: 'a field' }));
            // Hedges where one field meets the next, and a few trees grown out of them.
            const green = t('#40582f'); bands.slice(1).forEach((b, i) => dabs(p, down(b.top.map(([x, y]) => [x, y - (5 + 5 * i) * k]), b.top[0][1] + 6 * k), [green, between([green, far], 0.35 - 0.1 * i), t('#5c7240')], { brush: 'filbert', size: (7 + 5 * i) * k, long: 0.8, lie: -1.4, gather: 0.7, vary: 0.6, name: 'a hedge' }));
            for (const [x, i, h] of [[0.09, 2, 118], [0.15, 2, 86], [0.93, 1, 74], [0.62, 1, 46]]) { tree(p, [W * x, bands[i].top[Math.round(x * 12)][1]], h * k, fade([34, 22, 13][i]), hour.light, h, { snow: hour.snow }); }
            dabs(p, down(bands[3].top, H + 10), [land('#92aa58'), land('#6a853e'), land('#b3b766')], { brush: 'rigger', size: 4.5 * k, every: 24 * k, long: 5, lie: -1.35 + (wind ? 0.45 : 0), stray: 0.3, gather: 0.7, manner: 'flick', name: 'grass' });
        },
        // Grass grown up round what stands in it, or it stands on nothing.
        feet(p, places) { body(p, 'grass at their feet', 'rigger'); p.passage('grass at their feet', () => places.forEach(([x, y, m], i) => { for (let g = 0; g < 14; g++) { const u = x + (chance(i, g, 1) - 0.5) * m * 0.62, v = y + (chance(i, g, 2) - 0.15) * m * 0.07, l = m * (0.05 + 0.09 * chance(i, g, 3)), b = (wind ? 0.5 : 0.1) * l + (chance(i, g, 4) - 0.5) * l * 0.5; p.brush([[u, v], [u + b * 0.35, v - l * 0.6], [u + b, v - l]], [land('#5d773a'), land('#6f8a44'), land('#93a656')][g % 3], { size: Math.max(2.5, m * 0.016), manner: 'flick' }); } })); },
        front(p) { body(p, 'near', 'rigger'); p.passage('grass before them', () => { for (let i = 0; i < 90; i++) { const x = chance(i, 1) * W, y = H - 4 + chance(i, 2) * 14, l = (24 + chance(i, 3) * 44) * k, b = (wind ? 0.55 : 0.1) * l + (chance(i, 4) - 0.5) * l * 0.4; p.brush([[x, y], [x + b * 0.35, y - l * 0.6], [x + b, y - l]], [land('#5a7436'), land('#a3b05c'), land('#d6c574')][Math.floor(chance(i, 5) * 3)], { size: (3.5 + chance(i, 6) * 3) * k, manner: 'flick' }); } }); },
    };
}

function lane({ width: W, height: H, hour, snow = true, eye = {}, framed = false }) {
    const cam = eyeFor({ width: W, height: H }, eye), page = [W, H], t = tinted(hour), y0 = cam.horizon, k = H / 840, white = t(snow ? '#e6ebf0' : '#8f9a5c'), dark = hour.dark > 0.2, post = [1.75, 5.4], head = cam.at([post[0], 2.7, post[1]]), path = ground(cam, [[-1.2, 0.9], [-0.9, 9], [0.4, 22], [0.9, 22], [1, 9], [1.3, 0.9]], page), trod = between([white, t(snow ? '#8d93a6' : '#b39a74')], 0.55);
    const homes = [cottage(cam, page, [-1.6, 21], { wide: 6, wall: '#a79c98', lit: dark ? 1 : 0, snow, seed: 3 }), cottage(cam, page, [3.6, 13], { wide: 6, wall: '#b59d84', lit: dark ? 0.8 : 0, snow, seed: 9 }), cottage(cam, page, [-8.2, 11], { wide: 5.6, wall: '#a98e80', lit: dark ? 0.9 : 0, snow, seed: 6 })], woods = [[0, y0 - 70 * k], [W * 0.2, y0 - 96 * k], [W * 0.42, y0 - 60 * k], [W * 0.6, y0 - 84 * k], [W * 0.82, y0 - 62 * k], [W, y0 - 90 * k], [W, y0 + 8], [0, y0 + 8]], wood = between([t('#5a6474'), hour.sky[1]], 0.4), land = box(0, y0, W, H - y0);
    // How much of the lamp's light a footprint has: most under it, and gone by three metres or so. (That on the ground itself is weather.js's.)
    const [fx, fy] = cam.at([post[0], 0, post[1]]), m = cam.size(post[1]), under = (x, y) => (dark ? Math.exp(-(((x - fx) / (m * 1.5)) ** 2) - ((y - fy) / (m * 0.42)) ** 2) : 0), lit = (c, x, y) => between([c, '#ffdca0'], 0.62 * under(x, y));
    return {
        cam, page, leafy: true, lights: [[post[0], 2.7, post[1]]], panes: homes.flatMap((h) => h.panes), near: { lamp: [1.75, 5.4], post: [1.3, 5.1], door: [3.4, 10], house: [3.2, 10], cottage: [3.2, 10] }, light: dark ? [0.55, -0.6, 0.5] : hour.light, frame: framed ? treeNear(W, H, t, { snow, light: dark ? [0.55, -0.6, 0.5] : hour.light }) : null, words: snow ? 'a lane between cottages, deep snow, a lamp' : 'a lane between cottages', seat: () => ({ make: bench({ wide: 1.2 }), looks: { bench: '#6d4d38' } }), spots: [[-0.35, 4.2], [0.8, 4.9], [-1.6, 5.6], [2.4, 5], [-2.4, 4.6]], walk: [[-0.32, 4.2], [0.3, 4.15]], things: [], warm: dark ? '#ffdca6' : hour.warm,
        shapes: [['sky', box(0, 0, W, y0), hour.sky[1], 'soft'], ['woods', woods, wood, 'soft'], ['ground', land, white], ['path', path, trod, 'soft'], ...homes.flatMap((h, i) => [[`cottage ${i + 1}`, h.front, t(h.color)], [`roof ${i + 1}`, h.roof, snow ? t('#e6eaef') : t('#6d5a5c')]]).filter((s) => s[1].length > 2)],
        back(p) {
            body(p, 'sky'); skyOver(p, { width: W, foot: y0, hour }); body(p, 'far'); blockIn(p, woods, [wood, between([wood, hour.sky[0]], 0.25)], { size: 18 * k, angle: 1.4, bleed: 3, name: 'woods' });
            grade(p, box(-20, y0, W + 40, H - y0 + 20), (x, y) => between([between([white, hour.sky[1]], 0.35), white, between([white, hour.warm], 0.12)], (y - y0) / (H - y0)), { size: 42 * k, angle: 0.03, long: 3.4, edge: false, name: 'ground' });
            grade(p, path, (x, y) => between([trod, white], 0.42 + 0.3 * waver(x / (60 * k) + y / 25, 6)), { size: 17 * k, angle: 0.03, long: 3, bleed: 9 * k, name: 'path' });
            for (const h of homes) h.paint(p, { tint: t });
            p.brush([[fx, fy], head], t('#3a3a48'), { brush: 'round', size: 9 * k, manner: 'draw evenly' }); if (dark) lamp(p, head, 9 * k); lantern(p, head, 9 * k, t('#3a3a48'), dark ? '#ffe2a4' : t('#b9c4c4'));
        },
        /** Prints behind whoever comes toward us: left and right in turn, closing up as they go away, each a dent with light on its far lip. They come round from the left, or whoever made them would hide them. */
        ground(p, places) {
            if (!snow) return;
            body(p, 'footprints', 'round');
            p.passage('footprints', () => places.forEach(([x, z], i) => { for (let s = 1, away = z + 0.45; away < 13; s++, away += 0.52) { const side = x + (s % 2 ? 0.1 : -0.1) + 0.05 * waver(s / 3, i) - 0.34 * (away - z) + 0.012 * (away - z) ** 2, [u, v] = cam.at([side, 0, away]), w = 0.17 * cam.size(away), c = between([trod, between([hour.shade, '#1c2238'], 0.3)], 0.66); p.brush([[u - w * 0.4, v], [u + w * 0.4, v]], lit(c, u, v), { size: w * 0.95, manner: 'draw evenly' }); p.brush([[u - w * 0.5, v - w * 0.52], [u + w * 0.5, v - w * 0.52]], lit(between([white, hour.warm], 0.3), u, v), { size: Math.max(1.6, w * 0.22), manner: 'draw evenly' }); } }));
        },
        /** Snow as it falls, always lighter than what is behind it: far flakes small and dim, near ones few, large and soft; in the lamplight they are bright, and closer together. None over a face: `heads` are [x, y, r]. */
        front(p, { heads = [] } = {}) {
            if (!snow) return;
            const free = (x, y, more = 1.5) => heads.every(([a, b, r]) => Math.hypot(x - a, y - b) > r * more);
            snowFalling(p, page, hour, heads);
            if (dark) p.passage('snow in the light', () => { for (let i = 0; i < 30; i++) { const a = chance(i, 1) * Math.PI * 2, r = (24 + 90 * chance(i, 2)) * k, x = head[0] + Math.cos(a) * r, y = head[1] + Math.sin(a) * r * 0.9 + 14 * k, l = (2.4 + 2.2 * chance(i, 3)) * k; if (free(x, y)) p.brush([[x, y], [x - l * 0.2, y + l * 0.4]], between([hour.sky[1], '#ffeec4'], 0.95 - r / (190 * k)), { size: l, soft: 2, load: 0.8, manner: 'dab' }); } });
        },
    };
}

/** A room with a window on the left, a counter and shelves at the back, and a table; `lamplit` it has the lamp's light only. */
const inside = (kind) => ({ width: W, height: H, hour, lamplit = hour.dark > 0.2, laid = 2, eye = {}, framed = false }) => {
    // (Not so near that the window goes off the page, nor so low that a table is only its edge. The window is on the left: what is near comes in from the right.)
    const cam = eyeFor({ width: W, height: H }, { center: 0.48, ...eye, ...(eye.long ? { long: Math.min(0.84, eye.long), high: Math.max(1.12, eye.high ?? 1.5), level: Math.min(0.5, eye.level) } : {}), ...(framed ? { center: 0.45 } : {}) }), page = [W, H], k = H / 840, cafe = kind === 'cafe', shop = kind === 'workshop', study = kind === 'library', eats = cafe || kind === 'kitchen', hall = room(cam, { left: -2.7, right: 2.7, back: 6, high: 2.75, page }), o = hall.outlines, light = lamplit ? [0.12, -0.72, 0.6] : [-Math.abs(hour.light[0]), -0.55, 0.26], over = cam.at([0.05, 2, 3.5]);
    const tone = lamplit ? { warm: '#ffdc9c', shade: '#2c2436' } : hour, dim = lamplit ? 0.2 : 0, day = (c) => (dim ? between([c, tone.shade], dim) : c), walls = { cafe: '#bfa87e', kitchen: '#a3ae98', workshop: '#b09b80', library: '#a99a7c' }[kind], by = (c, x, y) => (lamplit ? between([between([c, '#ffd48c'], 0.3), day(c), between([c, tone.shade], 0.62)], Math.hypot(x - over[0], (y - over[1] - 60 * k) * 1.1) / (W * 0.56)) : between([between([c, tone.shade], 0.24), c, between([c, tone.warm], 0.22)], x / W)), laidAt = 0.755;
    const pane = hall.wall('left').opening(3.95, 0.95, 1.35, 1.4, { panes: [2, 3] }), falls = lamplit || hour.flat ? [] : clipped(pane.sun(light) ?? [], o.floor), at = [0.05, 3.5];
    const laidOut = Array.from({ length: eats ? laid : 0 }, (_, i) => ({ called: `cup${i + 1}`, thing: cupAndSaucer(), at: [at[0] + (i ? 0.2 : -0.2), at[1] + (i ? 0.04 : -0.06)], up: laidAt, set: 'table', looks: { cup: '#f0e8d8', saucer: '#e4dac6', coffee: '#4a3024' } }));
    return {
        cam, page, light, hour: { ...hour, ...tone, dark: dim, much: 0.28 }, frame: framed ? jambNear(W, H, between(['#6b5240', tone.shade], lamplit ? 0.6 : 0.4), 'right') : null, indoors: true, deep: 6, near: { window: [-1.9, 4.3], table: [at[0], at[1]], counter: [cafe ? 0.7 : -0.6, 5], bench: [-0.6, 5], shelf: [0.7, 5.3], wall: [0, 5.4] }, words: { cafe: 'a counter with shelves behind it, a round table, a window', kitchen: 'a kitchen with its shelves, a table, a window', workshop: 'a workbench under a wall of tools, a table, a window', library: 'walls of books, a table, a window' }[kind], seat: () => ({ make: chair(), looks: { chair: '#7d5030' } }), spots: [[-0.6, 4.1], [1.05, 4.6], [-1.7, 5], [1.95, 5], [-1.9, 4.2]], walk: [[-0.3, 4.2], [0.32, 4.15]],
        table: { at, seats: [[-0.72, 3.62, 1], [0.84, 3.7, -0.95], [0.1, 4.3, 0.05]] },
        things: [...(study ? [] : [{ called: 'bar', thing: counter({ wide: cafe || shop ? 2.4 : 2, deep: 0.5 }), at: [cafe ? 0.7 : -0.6, 5.5], set: 'bar', looks: { counter: cafe ? '#6d4a36' : shop ? '#7d6248' : '#7f8f86', top: '#b58c5e' } }]), ...(eats ? [{ called: 'shelves', thing: shelves({ wide: cafe ? 2 : 1.5, seed: cafe ? 4 : 11 }), at: [cafe ? 0.7 : -0.6, 5.88], set: 'bar', looks: { shelf: '#6b4a34', bottle: '#4f6b58', jar: '#c08a4a', tin: '#a4483c' } }, { called: 'jug', thing: jug(), at: [cafe ? 1.45 : -1.2, 5.45], up: 1.02, set: 'bar', looks: { jug: '#e8dfca' } }] : []),
            { called: 'table', thing: table({ round: cafe, wide: cafe ? 0.86 : 1.05, deep: 0.8 }), at, set: 'table', looks: { table: '#b98a5a' } }, ...laidOut, ...(!eats ? [] : [{ called: 'plate', thing: plate(), at: [at[0] + 0.02, at[1] - 0.2], up: laidAt, set: 'table', looks: { plate: '#ece4d2', bread: '#c98f4a' } }])],
        shapes: [['back wall', o.back, by(walls, W * 0.5, H * 0.35)], ['ceiling', o.ceiling, by('#c2b698', W * 0.5, 0)], ['left wall', o.left, by(walls, 0, H * 0.4)], ['right wall', o.right, by(walls, W, H * 0.4)], ['floor', o.floor, by('#94694a', W * 0.5, H * 0.8)], ...(falls.length > 2 ? [['sun on the floor', falls, '#e6b877', 'soft']] : []), ...(study ? [['books', hall.wall('back').rect(-2.3, 0.1, 4.8, 2.5), by('#7c5f4a', W * 0.5, H * 0.35)]] : []), ['window', pane.outline, lamplit ? '#2f3b5c' : hour.sky[2]]],
        back(p) {
            body(p, 'room');
            // The ceiling, which nobody looks at, is nearly one tone. It and the floor are laid first and past their edges, and the walls over them have the clean
            // ones: level strokes that stop at a slanting edge are a stair.
            const still = by('#c2b698', W * 0.3, H * 0.2), [sx, sy] = lamplit ? over : [pane.outline[1]?.[0] ?? 0, H * 0.4];
            grade(p, o.ceiling, (x, y) => between([by('#c2b698', x, y), still], 0.6), { size: 44 * k, angle: 0.01, long: 2, stray: 0.02, broken: 0.002, bleed: 30 * k, name: 'ceiling' });
            grade(p, o.floor, (x, y) => by('#94694a', x, y), { size: 34 * k, angle: 0.01, stray: 0.06, broken: 0.012, long: 4, bleed: 20 * k, name: 'floor' });
            // The walls go quietly from light to dark; only about what lights them is the brush seen, each stroke a very small step from the next.
            const lively = (x, y) => 0.09 * chance(Math.round(x), Math.round(y)) * Math.exp(-(((x - sx) / (W * 0.2)) ** 2) - ((y - sy) / (H * 0.3)) ** 2);
            for (const n of ['back', 'left', 'right']) grade(p, o[n], (x, y) => between([by(walls, x, y), tone.warm], lively(x, y)), { size: 38 * k, angle: 1.55, long: 2, stray: 0.025, broken: 0.002, name: n });
            p.passage('boards', () => hall.boards({ wide: 0.24 }).forEach((l, i) => { if (chance(i, 3) > 0.25) p.brush(l, day('#5c3f30'), { brush: 'round', size: 2 + 1.5 * chance(i, 1), manner: 'press and lift', reach: 9000 }); }));
            for (const l of [hall.wall('back').line([-2.7, 0], [-2.7, 2.75]), hall.wall('back').line([2.7, 0], [2.7, 2.75]), hall.wall('back').line([-2.7, 2.75], [2.7, 2.75])]) p.brush(l, day(between([walls, '#4a4038'], 0.5)), { brush: 'round', size: 3.5, manner: 'draw evenly' });
            slab(p, hall.wall('back').rect(-2.7, 0, 5.4, 0.13), day('#5a4636'));
            if (falls.length > 2) blockIn(p, falls, ['#e6b877', '#dcab6a', '#eec488'], { size: 16 * k, angle: 0.02, name: 'sun on the floor' });
            const sky = lamplit ? ['#27325a', '#3b4870'] : [hour.sky[2], between([hour.sky[2], '#9fb48c'], 0.4)]; slab(p, hall.wall('left').rect(3.87, 0.87, 1.51, 1.56), day('#d8ccb0'));
            paintOpening(p, pane, { glass: (x, y) => between(sky, (y - H * 0.3) / (H * 0.3)), light: lamplit ? day('#b8a688') : '#f4e4bc', dark: day('#8d866e'), frame: day('#e0d6be'), size: 12 * k, bar: 5 * k });
            const B = hall.wall('back'), far = cam.size(6), here = (c, u, up) => by(c, ...B.on(u, up)), bar = (from, to, c, size) => p.brush(B.line(from, to), here(c, ...from), { brush: 'round', size: Math.max(1.6, size * far), manner: 'draw evenly' });
            // Books by the shelf: each row dark, and the backs of its books in it, some leaning, with a gap here and there.
            if (study) p.passage('books', () => { slab(p, B.rect(-2.3, 0.1, 4.8, 2.5), here('#5a4230', 0, 1.4)); for (let r = 0; r < 6; r++) { const up = 0.24 + r * 0.39; for (let u = -2.22, i = 0; u < 2.4; i++) { const w = 0.045 + 0.05 * chance(r, i), tall = 0.23 + 0.09 * chance(r, i, 2); if (chance(r, i, 3) > 0.09) bar([u, up], [u + (chance(r, i, 4) > 0.9 ? 0.07 : 0), up + tall], ['#8a3f36', '#46607a', '#5c7050', '#b58a48', '#6d4a5c', '#d0c09a'][Math.floor(chance(r, i, 5) * 6)], w * 0.95); u += w + 0.008; } bar([-2.28, up - 0.03], [2.48, up - 0.03], '#8a6748', 0.045); } });
            // Tools on their wall, each by its haft and its iron.
            if (shop) p.passage('tools', () => { slab(p, B.rect(-1.9, 1.2, 2.7, 1.05), here('#8d7455', -0.5, 1.7)); for (let i = 0; i < 9; i++) { const u = -1.7 + i * 0.29, l = 0.3 + 0.3 * chance(i, 2); bar([u, 2.1], [u, 2.1 - l], '#6b4629', 0.035); if (i % 3 === 0) bar([u - 0.08, 2.08], [u + 0.08, 2.08], '#4a4e56', 0.06); else if (i % 3 === 1) bar([u, 2.1 - l], [u + 0.03, 2.1 - l - 0.2], '#8d959b', 0.07); else bar([u - 0.05, 2.1 - l], [u + 0.05, 2.1 - l], '#5a5f68', 0.09); } });
            const picture = hall.wall('back').rect(-2.15, 1.5, 0.75, 0.6); if (cafe) { slab(p, picture, day('#5e7f86')); p.brush([...picture, picture[0]], day('#4a382a'), { size: 6 * k, manner: 'draw evenly', corners: true }); }
            if (lamplit) { const s = cam.size(3.5), [x, y] = over; lamp(p, [x, y + 0.05 * s], 0.055 * s); p.brush([cam.at([0.05, 2.75, 3.5]), [x, y - 0.16 * s]], '#2c2428', { brush: 'round', size: 3, manner: 'draw evenly' }); blockIn(p, [[x - 0.05 * s, y - 0.17 * s], [x + 0.05 * s, y - 0.17 * s], [x + 0.21 * s, y], [x - 0.21 * s, y]], ['#4f6b5c', '#5d7a68'], { size: 0.06 * s, angle: 0.02, name: 'lampshade' }); }
        },
    };
};

/** Every place there is, by a word: ({ width, height, hour, ... }) => the place. */
export const PLACES = { harbour, street, fields, lane, cafe: inside('cafe'), kitchen: inside('kitchen'), workshop: inside('workshop'), library: inside('library') };
