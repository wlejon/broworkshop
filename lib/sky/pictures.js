// lib/sky/pictures.js: the planets from above, the figure of eight that the sun draws in a year, an eclipse's path on a map, and the Moon's face.

import { DAY, DEG, clock, dateText, instant, turn, zoneOffset } from './time.js';
import { cross, dot as along, fromAngles, norm, placeOf, unit } from './coords.js';
import { ZODIAC, apparent, heliocentric, observe, titled } from './bodies.js';
import { equationOfTime, moonPhase } from './events.js';
import { centralLine, obscurationMap } from './eclipses.js';
import { statesOf } from './orbits.js';
import { meanOrbit } from './series.js';
import { LAKES, WORLD, dense } from './world.js';
import { Labels, area, dot, line, litPart, textBox, words } from './drawing.js';
import { themeOf } from './chart.js';

const { sin, cos, sqrt, max, min, abs, hypot } = Math, UTC = { zone: 0, lon: 0 };
const TINT = { mercury: '#9a8f86', venus: '#d9b45b', earth: '#3f7fc4', mars: '#c4553a', jupiter: '#c99a6b', saturn: '#c9b27a', uranus: '#6fb5bd', neptune: '#4a67c0' }, GIRTH = { mercury: 1.1, venus: 1.7, earth: 1.8, mars: 1.4, jupiter: 3.2, saturn: 2.8, uranus: 2.2, neptune: 2.2 };

/**
 * The planets at a moment, seen from the north of their plane, as a drawing in millimetres. Distances are drawn by their square root, so that the inner ones have room; `planets` those that are
 * wanted, `true` the distances as they are. Around it, the constellations the planets are seen before from the sun.
 */
export function orrery(t, { size = 190, theme = 'print', planets = Object.keys(TINT), even = false, title } = {}) {
    const now = instant(t), th = themeOf(theme), k = size / 200, cx = size / 2, cy = size / 2 + 14 * k, R = size / 2 - 5 * k, room = R - 7 * k, far = max(...planets.map((p) => { const o = meanOrbit(p, now.T); return o.a * (1 + o.e); })), scale = (r) => room * (even ? r / far : sqrt(r / far));
    // The orbits are on the ecliptic of 2000; the equinox has gone on since.
    const on = (v, shift = 0) => { const r = norm(v), a = Math.atan2(v[1], v[0]) + shift * DEG, d = scale(r); return [cx + d * cos(a), cy - d * sin(a)]; }, shapes = [], labels = new Labels(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].every(([x, y]) => hypot(x - cx, y - cy) < room + 3 * k), 0.5 * k);
    shapes.push({ t: 'circle', x: cx, y: cy, r: R, stroke: th.faint, width: 0.25 * k }, { t: 'circle', x: cx, y: cy, r: R - 6 * k, stroke: th.faint, width: 0.25 * k });
    ZODIAC.forEach(([from, name], i) => {
        const to = ZODIAC[(i + 1) % ZODIAC.length][0] + (i === ZODIAC.length - 1 ? 360 : 0), at = (from + (to - from) / 2) * DEG, a = from * DEG, turned = -((from + to) / 2) + 90;
        shapes.push(line([[cx + (R - 6 * k) * cos(a), cy - (R - 6 * k) * sin(a)], [cx + R * cos(a), cy - R * sin(a)]], th.faint, 0.25 * k));
        if (to - from > 12) shapes.push(words(cx + (R - 3 * k) * cos(at), cy - (R - 3 * k) * sin(at), name, 2.8 * k, th.soft, { anchor: 'middle', angle: cos((turned) * DEG) < 0 ? turned + 180 : turned, kind: 'rim' }));
    });
    const places = planets.map((name) => {
        const o = meanOrbit(name, now.T), ring = Array.from({ length: 180 }, (_, i) => on(statesOf({ a: o.a, e: o.e, i: o.i, node: o.node, peri: o.peri, nu: i * 2 }, 1).r, 1.397 * now.T));
        shapes.push({ t: 'path', rings: [ring], closed: true, stroke: th.figure, width: 0.25 * k });
        const v = heliocentric(name, now.T), [x, y] = on(v), r = GIRTH[name] * k;
        labels.spot(x, y, r);
        return { name, x, y, r, lon: Math.atan2(v[1], v[0]) / DEG, distance: norm(v) };
    });
    shapes.push(dot(cx, cy, 2.6 * k, '#f6c343', { stroke: '#d79a16', width: 0.3 * k }));
    labels.spot(cx, cy, 2.6 * k);
    for (const p of places) {
        if (p.name === 'saturn') shapes.push(line([[p.x - 1.75 * p.r, p.y + 0.5 * p.r], [p.x + 1.75 * p.r, p.y - 0.5 * p.r]], '#a8946a', 0.6 * k));
        shapes.push(dot(p.x, p.y, p.r, TINT[p.name], { stroke: th.sky, width: 0.3 * k }));
    }
    for (const p of [...places].sort((a, b) => a.distance - b.distance)) labels.beside(p.x, p.y, p.r, { s: titled(p.name), size: 3.2 * k, fill: th.ink, halo: th.sky, bold: true, kind: 'planet' });
    const name = title ?? 'The planets about the Sun', when = dateText(UTC, now);
    return { width: size, height: size + 16 * k, unit: 'mm', background: th.paper, title: `${name}, ${when}`, shapes: [...shapes, ...labels.shapes, words(6 * k, 8 * k, name, 6 * k, th.ink, { bold: true, kind: 'title' }), words(size - 6 * k, 8 * k, when, 3.8 * k, th.soft, { anchor: 'end', kind: 'title' })], places, dropped: labels.dropped };
}

/** Where the sun is at the same hour of standard time through a year: [{ t, az, alt (as seen), dec, minutes (by which a sundial is ahead), month, day }], every `step` days. */
export function analemma(where, { year = new Date().getUTCFullYear(), hour = 12, step = 1 } = {}) {
    const place = placeOf(where), start = Date.UTC(year, 0, 1), zone = min(zoneOffset(place, start), zoneOffset(place, start + 182 * DAY)), out = [];
    for (let d = 0; d < 366; d += step) {
        const t = start + d * DAY + (hour - zone) * DAY / 24, s = observe('sun', place, t), date = new Date(start + d * DAY);
        if (date.getUTCFullYear() !== year) break;
        out.push({ t, az: s.az, alt: s.seen, dec: s.dec, minutes: equationOfTime(t), month: date.getUTCMonth() + 1, day: date.getUTCDate() });
    }
    return out;
}
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The same as a drawing in millimetres, as it stands in the sky there: the first of each month marked. */
export function analemmaChart(where, { size = 150, theme = 'print', hour = 12, year, title } = {}) {
    const place = placeOf(where), points = analemma(place, { hour, ...(year ? { year } : {}) }), th = themeOf(theme), k = size / 150, v = points.map((p) => fromAngles(-p.az, p.alt)), f = unit(v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]])), right = unit(cross(f, [0, 0, 1])), up = cross(right, f);
    // About its middle, height upwards.
    const project = (a, alt) => { const w = fromAngles(-a, alt), c = 1 + along(w, f); return [2 * along(w, right) / c, 2 * along(w, up) / c]; }, raw = points.map((p) => project(p.az, p.alt)), xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]), spread = max(max(...xs) - min(...xs), max(...ys) - min(...ys)), scale = (size - 50 * k) / spread, x0 = (max(...xs) + min(...xs)) / 2, y0 = (max(...ys) + min(...ys)) / 2, height = size + 16 * k;
    const at = ([x, y]) => [size / 2 + (x - x0) * scale, 16 * k + size / 2 - (y - y0) * scale], page = raw.map(at), frame = [14 * k, 18 * k, size - 20 * k, size - 14 * k], shapes = [], over = [], labels = new Labels(([a, b, c, d]) => a > frame[0] + k && b > frame[1] + k && c < frame[0] + frame[2] - k && d < frame[1] + frame[3] - k, 0.5 * k);
    // Lines of height and direction, five degrees apart.
    const middle = points[Math.floor(points.length / 4)], azs = points.map((p) => turn(p.az - middle.az)), alts = points.map((p) => p.alt), aLo = Math.floor((min(...azs) + middle.az - 25) / 5) * 5, aHi = max(...azs) + middle.az + 25, bottom = frame[1] + frame[3];
    for (let alt = max(0, Math.floor((min(...alts) - 20) / 5) * 5); alt <= min(85, max(...alts) + 20); alt += 5) { const l = []; for (let a = aLo; a <= aHi; a += 1) l.push(at(project(a, alt))); shapes.push(line(l, alt === 0 ? th.ink : th.faint, (alt === 0 ? 0.5 : 0.2) * k)); const e = l.reduce((b, p) => (abs(p[0] - frame[0]) < abs(b[0] - frame[0]) ? p : b)); if (abs(e[0] - frame[0]) < 4 * k && e[1] > frame[1] + 2 * k && e[1] < bottom - 2 * k) over.push(words(frame[0] - 1.5 * k, e[1], `${alt}°`, 2.8 * k, th.soft, { anchor: 'end', kind: 'height' })); }
    for (let a = aLo; a <= aHi; a += 5) { const l = []; for (let alt = 0; alt <= 85; alt += 1) l.push(at(project(a, alt))); shapes.push(line(l, th.faint, 0.2 * k)); const e = l.reduce((b, p) => (abs(p[1] - bottom) < abs(b[1] - bottom) ? p : b)); if (abs(e[1] - bottom) < 3 * k && e[0] > frame[0] + 4 * k && e[0] < frame[0] + frame[2] - 4 * k) over.push(words(e[0], bottom + 3 * k, `${((a % 360) + 360) % 360}°`, 2.8 * k, th.soft, { anchor: 'middle', kind: 'direction' })); }
    shapes.push({ t: 'path', rings: [page], closed: true, stroke: '#d79a16', width: 1.1 * k });
    points.forEach((p, i) => { if (p.day === 1) { shapes.push(dot(...page[i], 1.5 * k, '#f0b429', { stroke: th.ink, width: 0.25 * k })); labels.spot(...page[i], 1.5 * k); } });
    points.forEach((p, i) => { if (p.day === 1) labels.beside(...page[i], 1.5 * k, { s: `1 ${SHORT[p.month - 1]}`, size: 3 * k, fill: th.ink, halo: th.sky, kind: 'month' }); });
    const name = title ?? `The Sun at ${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round(hour % 1 * 60)).padStart(2, '0')} through the year`;
    return { width: size, height: height + 4 * k, unit: 'mm', background: th.paper, title: name, shapes: [{ t: 'group', clip: { rect: frame }, shapes: [...shapes, ...labels.shapes] }, line([[frame[0], frame[1]], [frame[0] + frame[2], frame[1]], [frame[0] + frame[2], bottom], [frame[0], bottom], [frame[0], frame[1]]], th.soft, 0.3 * k), ...over, words(frame[0], 7 * k, name, 5 * k, th.ink, { bold: true, kind: 'title' }), words(frame[0], 13 * k, `${place.name ?? `${place.lat.toFixed(1)}°, ${place.lon.toFixed(1)}°`}, standard time`, 3.2 * k, th.soft, { kind: 'title' })], points, dropped: labels.dropped };
}

// ---- eclipse map ----------------------------------------------------------------------------------------------------------------------------

/** Lines of one value over a grid, as pieces [[lon, lat], [lon, lat]]. */
export function contour({ lons, lats, values }, level) {
    const w = lons.length, out = [];
    for (let r = 0; r + 1 < lats.length; r++) {
        for (let c = 0; c + 1 < w; c++) {
            const q = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]].map(([i, j]) => [lons[i], lats[j], values[j * w + i] - level]), cuts = [];
            for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; if (a[2] < 0 !== b[2] < 0) { const f = a[2] / (a[2] - b[2]); cuts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } }
            for (let i = 0; i + 1 < cuts.length; i += 2) out.push([cuts[i], cuts[i + 1]]);
        }
    }
    return out;
}

/**
 * The map of an eclipse of the sun (one of `solarEclipses`) as a drawing in millimetres: the globe seen from above its middle, or with `flat` all of the Earth. The band where it is total or annular,
 * lines of how much of the sun's width is covered elsewhere, and times (UT) along the path. `at` turns the globe to another { lat, lon }; `land` is rings of [lon, lat] in place of the coarse ones of world.js.
 */
export function eclipseMap(eclipse, { size = 170, flat = false, at, land, theme = 'print', title } = {}) {
    if (eclipse.kind !== 'solar') throw new TypeError('sky: a map is drawn for an eclipse of the sun');
    const th = themeOf(theme), k = size / 170, grid = obscurationMap(eclipse, { step: 2.5 }), path = eclipse.central ? centralLine(eclipse, { step: 2 }) : [], best = grid.values.reduce((b, v, i) => (v > grid.values[b] ? i : b), 0);
    const middle = at || eclipse.at || { lat: grid.lats[Math.floor(best / grid.lons.length)] * 0.7, lon: grid.lons[best % grid.lons.length] }, head = 18 * k, W = size, H = flat ? size / 2 : size, R = size / 2 - 5 * k, cx = W / 2, cy = head + H / 2;
    const f = fromAngles(middle.lon, middle.lat), east = unit(cross([0, 0, 1], f)), north = cross(f, east), shift = (lon) => turn(lon - (flat ? Math.round(middle.lon / 30) * 30 : 0));
    // [x, y, whether it is on this side]; what is behind the globe is laid on its rim.
    const project = flat ? (lon, lat) => [cx + shift(lon) / 180 * (W / 2 - 4 * k), cy - lat / 90 * (H / 2 - 2 * k), true]
        : (lon, lat) => { const v = fromAngles(lon, lat), x = along(v, east), y = along(v, north), z = along(v, f), d = hypot(x, y) || 1, q = z < 0 ? 1 / d : 1; return [cx + R * x * q, cy - R * y * q, z >= 0]; };
    const sea = theme === 'night' ? '#122038' : '#e9f0f6', ground = theme === 'night' ? '#2c3a4e' : '#d3d8cc', dark = theme === 'night' ? '#f2b04a' : '#7a1f3d', inner = [], over = [], labels = new Labels(([x0, y0, x1, y1]) => (flat ? x0 > 3 * k && x1 < W - 3 * k && y0 > head + 2 * k && y1 < head + H - 2 * k : [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].every(([x, y]) => hypot(x - cx, y - cy) < R - k)), 0.6 * k);
    // A ring on a flat map that goes over its edge is drawn at both edges.
    const laid = (ring) => {
        if (!flat) { const p = ring.map(([a, b]) => project(a, b)); return p.some((q) => q[2]) ? [p] : []; }
        let last = shift(ring[0][0]);
        const xs = ring.map(([lon]) => { const x = last + turn(shift(lon) - last); last = x; return x; }), out = [], put = (d) => out.push(ring.map(([, lat], i) => [cx + (xs[i] + d) / 180 * (W / 2 - 4 * k), cy - lat / 90 * (H / 2 - 2 * k)]));
        put(0); if (max(...xs) > 180) put(-360); if (min(...xs) < -180) put(360);
        return out;
    };
    const rings = (land || Object.values(WORLD)).map((r) => dense(r));
    for (const r of rings) for (const p of laid(r)) inner.push(area([p], ground));
    if (!land) for (const r of LAKES) for (const p of laid(dense(r))) inner.push(area([p], sea));
    const pieces = (list) => list.map(([a, b]) => [project(...a), project(...b)]).filter(([p, q]) => p[2] && q[2] && hypot(p[0] - q[0], p[1] - q[1]) < 0.2 * W);
    const net = [];
    for (let lon = -180; lon < 180; lon += 30) for (let lat = -90; lat < 90; lat += 3) net.push([[lon, lat], [lon, lat + 3]]);
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 3) net.push([[lon, lat], [lon + 3, lat]]);
    inner.push({ t: 'path', rings: pieces(net), closed: false, stroke: th.soft, width: 0.12 * k, opacity: 0.5 });
    const levels = [];
    for (const level of [0.01, 0.2, 0.4, 0.6, 0.8]) { const p = pieces(contour(grid, level)); if (!p.length) continue; levels.push([level, p]); inner.push({ t: 'path', rings: p, closed: false, stroke: dark, width: (level < 0.1 ? 0.45 : 0.25) * k, opacity: level < 0.1 ? 0.9 : 0.6 }); }
    if (path.length) {
        const both = path.filter((p) => p.sides);
        // Piece by piece, for the band may go round to the back or over the map's edge.
        for (let i = 1; i < both.length; i++) { const [a, b] = [both[i - 1], both[i]], q = [a.sides[0], b.sides[0], b.sides[1], a.sides[1]].map((s) => project(s.lon, s.lat)); if (q.every((p) => p[2]) && hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) < 0.3 * W) inner.push(area([q], dark, { opacity: 0.55 })); }
        const middleLine = pieces(path.slice(1).map((p, i) => [[path[i].lon, path[i].lat], [p.lon, p.lat]]));
        inner.push({ t: 'path', rings: middleLine, closed: false, stroke: dark, width: 0.45 * k });
        for (const [p, q] of middleLine) labels.spot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.8 * k);
    }
    if (eclipse.at) {
        const [x, y] = project(eclipse.at.lon, eclipse.at.lat), s = Math.round(eclipse.duration), text = { s: `${s >= 60 ? `${Math.floor(s / 60)} min ` : ''}${s % 60} s`, size: 3.6 * k, bold: true, fill: th.ink, halo: sea, kind: 'greatest' };
        inner.push(dot(x, y, 1.5 * k, dark, { stroke: '#ffffff', width: 0.35 * k }));
        labels.spot(x, y, 1.5 * k);
        labels.beside(x, y, 2 * k, text);
    }
    // The hours along it, each quarter or half.
    if (path.length) { const gap = (path[path.length - 1].t - path[0].t > 1.6 * 3600000 ? 30 : 15) * 60000; for (let t = Math.ceil(path[0].t / gap) * gap; t < path[path.length - 1].t; t += gap) { const i = path.findIndex((p) => p.t >= t), [a, b] = [path[max(0, i - 1)], path[i]], g = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0, p = project(a.lon + turn(b.lon - a.lon) * g, a.lat + (b.lat - a.lat) * g); if (!p[2]) continue; inner.push(dot(p[0], p[1], 0.8 * k, '#ffffff', { stroke: dark, width: 0.35 * k })); labels.beside(p[0], p[1], 1.6 * k, { s: clock(UTC, t), size: 2.9 * k, fill: th.ink, halo: sea, kind: 'time' }); } }
    for (const [level, p] of levels) if (level >= 0.2) for (const share of [0.5, 0.25, 0.75, 0.1, 0.9]) { const [a, b] = p[Math.floor(p.length * share)], l = { s: `${Math.round(level * 100)} %`, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, size: 2.8 * k, anchor: 'middle', fill: dark, halo: sea, kind: 'level' }; if (labels.put(l)) break; }
    over.push(flat ? line([[4 * k, head + 2 * k], [W - 4 * k, head + 2 * k], [W - 4 * k, head + H - 2 * k], [4 * k, head + H - 2 * k], [4 * k, head + 2 * k]], th.soft, 0.3 * k) : { t: 'circle', x: cx, y: cy, r: R, stroke: th.soft, width: 0.4 * k });
    const kind = { total: 'Total', annular: 'Annular', hybrid: 'Annular and total', partial: 'Partial' }[eclipse.type], name = title ?? `${kind} eclipse of the Sun, ${dateText(UTC, eclipse.t)}`, note = `Greatest at ${clock(UTC, eclipse.t)} UT. Lines: how much of the Sun's width is covered at the most.`;
    over.push(words(5 * k, 7 * k, name, 5.4 * k, th.ink, { bold: true, kind: 'title' }), words(5 * k, 13 * k, note, 3 * k, th.soft, { kind: 'title' }));
    const clip = flat ? { rect: [4 * k, head + 2 * k, W - 8 * k, H - 4 * k] } : { circle: [cx, cy, R] };
    return { width: W, height: head + H + 2 * k, unit: 'mm', background: th.paper, title: name, shapes: [flat ? area([[[4 * k, head + 2 * k], [W - 4 * k, head + 2 * k], [W - 4 * k, head + H - 2 * k], [4 * k, head + H - 2 * k]]], sea) : dot(cx, cy, R, sea), { t: 'group', clip, shapes: [...inner, ...labels.shapes] }, ...over], project, path, dropped: labels.dropped };
}

// ---- the Moon -----------------------------------------------------------------------------------------------------------------------------------

// The dark plains, from memory: longitude and latitude on the Moon, radii along both, in degrees.
const SEAS = [[-17, 34, 19, 16], [18, 27, 11, 10], [31, 8, 14, 11], [59, 17, 8, 6], [51, -6, 10, 13], [35, -15, 6, 6], [-16, -21, 13, 10], [-39, -24, 7, 7], [-58, 20, 13, 24], [-50, -3, 14, 10], [-23, -10, 8, 6], [2, 57, 32, 4], [4, 13, 7, 4]];
/** The Moon in its phase as a drawing: its north up, as from the north of the Earth; `south` turns it over. The slow nodding of its face is left out. */
export function moonPicture(t, { size = 60, south = false, theme = 'night' } = {}) {
    const th = themeOf(theme), moon = apparent('moon', t), sun = apparent('sun', t), { lit, name } = moonPhase(t), c = size / 2, r = size * 0.42, d = (sun.lon - moon.lon) * DEG, s = south ? -1 : 1;
    // The Moon stands nearly upright on the ecliptic: the way to the sun from there, east to the left.
    const x = cos(sun.lat * DEG) * sin(d), y = sin(sun.lat * DEG) * cos(moon.lat * DEG) - cos(sun.lat * DEG) * sin(moon.lat * DEG) * cos(d), way = [-x * s, -y * s];
    const seas = SEAS.map(([lon, lat, a, b]) => area([Array.from({ length: 36 }, (_, i) => { const q = i * 10 * DEG, wob = 1 + 0.08 * sin(3 * q + lon) + 0.06 * sin(5 * q + lat), v = fromAngles(lon + a * wob * cos(q) / max(0.3, cos(lat * DEG)), lat + b * wob * sin(q)); return [c + s * r * v[1], c - s * r * v[2]]; })], '#a9a79f', { opacity: 0.75 }));
    return { width: size, height: size, unit: 'mm', background: th.paper, title: name, shapes: [dot(c, c, r, '#ece8dc'), { t: 'group', clip: { circle: [c, c, r] }, shapes: [...seas, area([litPart(c, c, r * 1.01, 1 - lit, [-way[0], -way[1]])], th.paper, { opacity: 0.93 })] }], lit, name };
}
/** The box of a text, for those who add their own names to a drawing. */
export { textBox };
