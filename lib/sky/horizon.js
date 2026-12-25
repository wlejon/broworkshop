// lib/sky/horizon.js: the sky above one side of the horizon as somebody standing there sees it, at dusk, at dawn or in the night.

import { DAY, DEG, clock, dateText, dayStart, instant } from './time.js';
import { compass, dot as along, fromAngles, placeOf, toAngles, cross, unit } from './coords.js';
import { observe, titled } from './bodies.js';
import { crossings } from './events.js';
import { CONSTELLATIONS, STARS, starColor } from './stars.js';
import { Labels, area, ballShapes, blend, dot, line, words } from './drawing.js';
import { bandShapes, skyOver, starSize, wayToSun } from './chart.js';

const { sin, max, min } = Math;

// The sky's colours overhead and by the horizon on the sun's side, and the faintest star, by the sun's altitude.
const LIGHT = [[5, '#4d86c4', '#c9dcec', -4], [0, '#3d6da8', '#f3c89a', -3], [-3, '#2c4f86', '#f0a870', -1.5], [-6, '#1c3462', '#d98258', 0.8], [-9, '#121f42', '#8a5a5c', 2.6], [-12, '#0c142c', '#3f3a55', 3.8], [-18, '#080c1c', '#141a30', 5.2]];
/** The light of the sky for a sun so high: { top, low, limit }. */
export function skyLight(alt) {
    if (alt >= LIGHT[0][0]) { const [, top, low, limit] = LIGHT[0]; return { top, low, limit }; }
    const k = LIGHT.findIndex(([a]) => a <= alt);
    if (k < 0) { const [, top, low, limit] = LIGHT[LIGHT.length - 1]; return { top, low, limit }; }
    const [a, t, l, m] = LIGHT[k - 1], [b, u, w, n] = LIGHT[k], f = (a - alt) / (a - b);
    return { top: blend(t, u, f), low: blend(l, w, f), limit: m + (n - m) * f };
}
/** How much fainter the air makes something at an altitude than overhead, in magnitudes. */
export const dimming = (alt) => { const h = max(alt, 0), x = 1 / (sin(h * DEG) + 0.15 * (h + 3.885) ** -1.253); return 0.2 * (x - 1); };

/** The moment of dusk or dawn of a day at a place: when the sun is `below` degrees under the horizon. Null when it is not that day. */
export function twilightAt(where, day, { dawn = false, below = 8 } = {}) {
    const place = placeOf(where), from = dayStart(place, day) + (dawn ? 0 : DAY / 2), c = crossings((t) => observe('sun', place, t).alt + below, from, from + DAY / 2 + (dawn ? 0 : DAY / 6), DAY / 72).filter((x) => x.up === dawn);
    return c.length ? c[0].t : null;
}

/**
 * The view over the horizon as a drawing in pixels: `t` is a moment, or with `at` 'dusk' or 'dawn' a day. `az` is the middle (where the bright things stand, or the sun has gone, when left out),
 * `wide` how many degrees across (100); `width` and `height` in pixels (1200 by 640); `limit` the faintest stars, by the light when left out; `lines` the figures.
 */
export function horizonView(where, t, { at, az, wide = 100, width = 1200, height = 640, limit, lines = true, title } = {}) {
    const place = placeOf(where), moment = at ? twilightAt(place, t, { dawn: at === 'dawn' }) : instant(t).ms;
    if (moment === null) throw new RangeError(`sky: there is no ${at} on that day at that place`);
    const sky = skyOver(place, moment), light = skyLight(sky.sunAlt), faintest = limit ?? light.limit, k = height / 640, ground = height - 74 * k, middleAz = az ?? bestSide(sky);
    // Stereographic about a point of the horizon, which so stays a straight line.
    const f = fromAngles(-middleAz, 0), right = cross(f, [0, 0, 1]), scale = width / 2 / (2 * Math.tan(wide / 4 * DEG));
    const project = ({ az: a, alt }) => { const v = fromAngles(-a, alt), c = 1 + along(v, f); return c < 0.02 ? null : [width / 2 + scale * 2 * along(v, right) / c, ground - scale * 2 * v[2] / c]; };
    const on = (p) => p && p[0] > -20 && p[0] < width + 20 && p[1] > -20 && p[1] < ground, inner = [], glow = turnTo(sky.bodies[0].az - middleAz);
    // The sun's side is brighter by the horizon than the other.
    const side = max(0.25, Math.cos(glow * DEG / 2)), low = blend(light.top, light.low, side);
    inner.push(area([[[0, 0], [width, 0], [width, height], [0, height]]], { from: [0, 0], to: [0, ground], stops: [[0, light.top], [0.45, blend(light.top, low, 0.3)], [0.8, blend(light.top, low, 0.72)], [1, low]] }));
    if (sky.sunAlt < -14) inner.push(...bandShapes(sky, project, [blend(light.top, '#ffffff', 0.05), blend(light.top, '#ffffff', 0.09), blend(light.top, '#ffffff', 0.14)], light.top, 40 * width).map((s) => ({ ...s, opacity: 0.6 })));
    const ink = '#f3efe6', labels = new Labels(([x0, y0, x1, y1]) => x0 > 46 * k && x1 < width - 8 * k && y0 > 62 * k && y1 < ground - 6 * k, 3 * k), size = (m) => starSize(m) * 5.2 * k;
    const shown = STARS.map((s) => ({ s, h: sky.star(s) })).filter(({ s, h }) => h.alt > 0 && s.mag + dimming(h.alt) <= faintest).map((x) => ({ ...x, p: project(x.h) })).filter((x) => on(x.p)), there = new Set(shown.map((x) => x.s));
    if (lines) for (const c of CONSTELLATIONS) for (const [a, b] of c.lines) if (there.has(a) && there.has(b)) inner.push(line([project(sky.star(a)), project(sky.star(b))], '#aebfe0', 0.9 * k, { opacity: 0.35 }));
    for (const { s, h, p } of shown) { inner.push(dot(p[0], p[1], max(0.8 * k, size(s.mag + dimming(h.alt))), starColor(s.bv))); labels.spot(p[0], p[1], 2 * k); }
    const bodies = sky.bodies.filter((b) => b.alt > -0.3 && on(project(b)) && (b.name === 'moon' || b.name === 'sun' || b.look.magnitude + dimming(b.alt) < max(faintest + 0.4, 0.5))).map((b) => ({ b, p: project(b), r: b.name === 'moon' || b.name === 'sun' ? 13 * k : max(2.4 * k, size(b.look.magnitude) * 0.9) }));
    for (const { b, p: [x, y], r } of bodies) {
        labels.spot(x, y, r);
        if (b.name === 'moon') inner.push(dot(x, y, r * 2.6, '#ffffff', { opacity: 0.05 }), ...ballShapes(x, y, r, b.look.lit, wayToSun(sky, b, project), { bright: '#fbf6e6', dark: blend(light.top, '#8d97ad', 0.28) }));
        else if (b.name === 'sun') inner.push(dot(x, y, r * 2, '#ffd9a0', { opacity: 0.35 }), dot(x, y, r, '#fff1cf'));
        else inner.push(dot(x, y, r * 2.4, '#fff3dc', { opacity: 0.12 }), dot(x, y, r, b.name === 'mars' ? '#ffb48a' : '#fff6e2'));
    }
    for (const { b, p: [x, y], r } of bodies) labels.beside(x, y, r, { s: titled(b.name).replace('the ', ''), size: 17 * k, bold: true, fill: ink, kind: 'planet' });
    for (const { s, p: [x, y] } of shown.filter((v) => v.s.name && v.s.mag < 1.9)) labels.beside(x, y, 3 * k, { s: s.name, size: 14 * k, fill: '#d5dbe8', kind: 'star' });
    if (lines) for (const c of CONSTELLATIONS) { const all = c.lines.length && c.lines.every(([a, b]) => there.has(a) && there.has(b)), p = all && project(sky.at(fromAngles(c.at.ra, c.at.dec))); if (on(p)) labels.about(p[0], p[1], { s: c.name.toUpperCase(), size: 11.5 * k, fill: '#9fb0d0', spacing: 0.12, kind: 'constellation' }); }

    // Heights at the edge, then the land.
    const over = [];
    for (let a = 10; a <= 80; a += 10) { const p = project({ az: middleAz, alt: a }), y = p && p[1]; if (y > 70 * k) over.push(line([[0, y], [9 * k, y]], ink, 1.2 * k, { opacity: 0.6 }), words(13 * k, y, `${a}°`, 12 * k, ink, { opacity: 0.8, kind: 'height' })); }
    const hills = [];
    for (let x = 0; x <= width; x += 8 * k) { const u = x / width * wide / 100 + middleAz / 100; hills.push([x, ground - k * max(0, 3.4 + 2.6 * sin(9 * u) + 1.7 * sin(23 * u + 1) + 0.9 * sin(61 * u + 2))]); }
    over.push(area([[[0, height], [0, ground], ...hills, [width, ground], [width, height]]], sky.sunAlt > -6 ? '#1e241f' : '#0b0e11'));
    for (let a = 0; a < 360; a += 15) { const d = turnTo(a - middleAz), p = Math.abs(d) < wide / 2 ? project({ az: a, alt: 0 }) : null; if (!p || p[0] < 30 * k || p[0] > width - 30 * k) continue; const big = a % 45 === 0; over.push(line([[p[0], ground + 8 * k], [p[0], ground + (big ? 17 : 13) * k]], ink, 1.2 * k, { opacity: 0.7 })); if (big) over.push(words(p[0], ground + 31 * k, compass(a, { short: true }), 18 * k, ink, { anchor: 'middle', bold: true, kind: 'rim' })); }
    const name = title ?? place.name ?? `${place.lat.toFixed(1)}°, ${place.lon.toFixed(1)}°`, when = `${dateText(place, moment)}, ${clock(place, moment)}`;
    over.push(words(20 * k, 26 * k, `${name}, looking ${compass(middleAz)}`, 20 * k, ink, { bold: true, kind: 'title' }), words(20 * k, 49 * k, when, 14 * k, ink, { kind: 'title' }));
    return { width, height, unit: 'px', background: light.top, title: `${name}, looking ${compass(middleAz)}, ${when}`, shapes: [...inner, ...labels.shapes, ...over], t: moment, az: middleAz, dropped: labels.dropped, project };
}
const turnTo = (a) => ((a + 540) % 360 + 360) % 360 - 180;
/** The side where the bright planets and the Moon stand, weighed by how bright and how low; the sun's side when there are none. */
function bestSide(sky) {
    const up = sky.bodies.filter((b) => b.name !== 'sun' && b.alt > 1 && b.alt < 50 && b.look.magnitude < 1.6), sum = [0, 0, 0];
    for (const b of up) { const w = b.name === 'moon' ? 1.5 : min(4, 2.5 - b.look.magnitude), v = fromAngles(b.az, 0); for (let i = 0; i < 3; i++) sum[i] += w * v[i]; }
    return Math.hypot(...sum) > 0.6 ? toAngles(unit(sum))[0] : sky.bodies[0].az;
}
