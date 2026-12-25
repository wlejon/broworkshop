// lib/sky/chart.js: the whole sky over a place at a moment, as a round chart to print: held overhead with its north to the north,
// it is as the sky is, so east is on the left.

import { DEG, clock, dateText, instant } from './time.js';
import { add, axis, eclToEq, fromAngles, fromGalactic, fromJ2000, horizontal, placeOf, refraction, unit } from './coords.js';
import { MOVING, look, observe, titled } from './bodies.js';
import { CONSTELLATIONS, STARS, milkyWay, starColor } from './stars.js';
import { Labels, area, ballShapes, dot, line, words } from './drawing.js';

const { sin, cos, tan, min, max } = Math;

export const THEMES = {
    print: { paper: '#ffffff', sky: '#ffffff', ink: '#1b2430', soft: '#6b7686', faint: '#c3cad4', figure: '#8fa3bd', band: ['#f1f4f8', '#e6ebf2', '#dbe2ec'], star: '#10161f', ecliptic: '#c98a1b', planet: '#b0341f', moon: ['#ffffff', '#3a4350'], colors: false },
    night: { paper: '#0a1020', sky: '#0d1529', ink: '#e8edf6', soft: '#93a1ba', faint: '#2f3c58', figure: '#40587f', band: ['#141e36', '#1b2743', '#23314f'], star: '#ffffff', ecliptic: '#8a6a2a', planet: '#ffb66b', moon: ['#f4f1e6', '#39425a'], colors: true },
};
export const themeOf = (t) => { const theme = typeof t === 'string' ? THEMES[t] : t; if (!theme) throw new RangeError(`sky: there is no theme '${t}'; there are ${Object.keys(THEMES).join(', ')}`); return theme; };
/** A star's radius on a chart that is 200 across. */
export const starSize = (mag) => max(0.16, 0.17 * 1.42 ** (4.6 - mag));
const PLANET_SIZE = 1.15;

/** What stands where over a place: { star(s), at(v of 2000), body(name), sunAlt } with alt as it is seen, bent by the air. */
export function skyOver(where, t) {
    const place = placeOf(where), now = instant(t), bend = (h) => ({ az: h.az, alt: h.alt + refraction(h.alt) }), at = (v) => bend(horizontal(fromJ2000(v, now.T), place, now)), stars = new Map();
    const bodies = MOVING.filter((n) => n !== 'neptune' && n !== 'uranus').map((name) => { const o = observe(name, place, now); return { name, az: o.az, alt: o.seen, v: o.v, look: look(name, now, place) }; });
    return { place, now, at, star: (s) => { let h = stars.get(s); if (!h) stars.set(s, (h = at(fromAngles(s.ra, s.dec)))); return h; }, bodies, sunAlt: bodies[0].alt, seen: (v) => bend(horizontal(v, place, now)) };
}
/** Which way on the page the sun is from a body, for its bright side. */
export function wayToSun(sky, body, project) { const a = project(sky.seen(body.v)), b = project(sky.seen(add(unit(body.v), unit(sky.bodies[0].v), 0.01))); return a && b ? [b[0] - a[0], b[1] - a[1]] : [1, 0]; }

/**
 * A chart of the whole sky as a drawing in millimetres: `size` its width (190); `theme` 'print' or 'night'; `limit` the faintest stars (5); `names` the faintest stars with
 * names (2.2); and what to leave out: `lines`, `band`, `grid`, `ecliptic`, `constellations`, `planets`, `legend` false. `title` in place of the place's name.
 */
export function skyChart(where, t, { size = 190, theme = 'print', limit = 5, names = 2.2, lines = true, band = true, grid = true, ecliptic = true, constellations = true, planets = true, legend = true, title } = {}) {
    const sky = skyOver(where, t), { place, now } = sky, th = themeOf(theme), k = size / 200, head = 17 * k, R = size / 2 - 9 * k, cx = size / 2, cy = head + size / 2, height = head + size + (legend ? 13 * k : 0);
    // Stereographic about the zenith: figures keep their shapes, circles stay circles.
    const project = ({ az, alt }) => { if (alt < -89.9) return null; const r = R * tan((90 - alt) * DEG / 2); return [cx - r * sin(az * DEG), cy - r * cos(az * DEG)]; };
    const inner = [], over = [];
    if (band) inner.push(...bandShapes(sky, project, th.band, th.sky, 60 * R));
    if (grid) for (const alt of [30, 60]) inner.push({ t: 'circle', x: cx, y: cy, r: R * tan((90 - alt) * DEG / 2), stroke: th.faint, width: 0.12 * k, dash: [0.6 * k, 1.1 * k] });
    const great = (v, stroke, width, dash) => { for (let run = [], a = 0; a <= 360; a += 3) { const h = v(a), p = h.alt > -3 ? project(h) : null; if (p) run.push(p); if ((!p || a === 360) && run.length) { if (run.length > 1) inner.push(line(run, stroke, width, dash ? { dash } : {})); run = []; } } };
    const { eps } = axis(now.T);
    if (grid) great((a) => sky.seen(fromAngles(a, 0)), th.faint, 0.16 * k);
    if (ecliptic) great((a) => sky.seen(eclToEq(fromAngles(a, 0), eps)), th.ecliptic, 0.22 * k, [1.6 * k, 1.1 * k]);

    const labels = new Labels(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].every(([x, y]) => (x - cx) ** 2 + (y - cy) ** 2 < (R - 0.8 * k) ** 2), 0.35 * k);
    if (lines) {
        for (const c of CONSTELLATIONS) {
            for (const [a, b] of c.lines) {
                const [A, B] = [sky.star(a), sky.star(b)];
                if (A.alt < -25 && B.alt < -25) continue;
                // Short of the stars at both ends.
                const p = project(A), q = project(B), d = Math.hypot(q[0] - p[0], q[1] - p[1]), ga = (starSize(a.mag) + 0.55) * k, gb = (starSize(b.mag) + 0.55) * k;
                if (d > ga + gb) inner.push(line([[p[0] + (q[0] - p[0]) * ga / d, p[1] + (q[1] - p[1]) * ga / d], [q[0] + (p[0] - q[0]) * gb / d, q[1] + (p[1] - q[1]) * gb / d]], th.figure, 0.22 * k));
            }
        }
    }
    const shown = STARS.filter((s) => s.mag <= limit && sky.star(s).alt > 0);
    for (const s of shown) { const [x, y] = project(sky.star(s)), r = starSize(s.mag) * k; inner.push(dot(x, y, r, th.colors ? starColor(s.bv) : th.star, { stroke: th.sky, width: 0.18 * k })); if (s.mag < 3.2) labels.spot(x, y, r); }
    if (planets) {
        const up = sky.bodies.filter((b) => b.alt > 0), spots = up.map((b) => ({ b, p: project(b), r: (b.name === 'moon' ? 3 : b.name === 'sun' ? 3 : PLANET_SIZE) * k }));
        for (const { b, p: [x, y], r } of spots) {
            labels.spot(x, y, r);
            if (b.name === 'moon') inner.push(...ballShapes(x, y, r, b.look.lit, wayToSun(sky, b, project), { bright: th.moon[0], dark: th.moon[1], edge: th.ink, width: 0.18 * k }));
            else if (b.name === 'sun') inner.push(dot(x, y, r, '#f6c343', { stroke: th.ecliptic, width: 0.25 * k }));
            else inner.push(dot(x, y, r, th.planet, { stroke: th.sky, width: 0.3 * k }));
        }
        for (const { b, p: [x, y], r } of spots) labels.beside(x, y, r, { s: titled(b.name).replace('the ', ''), size: 3.3 * k, bold: true, fill: b.name === 'moon' || b.name === 'sun' ? th.ink : th.planet, halo: th.sky, kind: 'planet' });
    }
    for (const s of shown) if (s.name && s.mag <= names) { const [x, y] = project(sky.star(s)); labels.beside(x, y, starSize(s.mag) * k, { s: s.name, size: 2.7 * k, fill: th.ink, halo: th.sky, kind: 'star' }); }
    if (constellations) {
        // Large figures first: they are what people look for.
        const spread = (c) => c.stars.filter((s) => s.mag < 4).length;
        for (const c of [...CONSTELLATIONS].sort((a, b) => spread(b) - spread(a))) { const h = sky.at(fromAngles(c.at.ra, c.at.dec)); if (h.alt > 4) labels.about(...project(h), { s: c.name.toUpperCase(), size: 2.3 * k, fill: th.soft, halo: th.sky, spacing: 0.12, kind: 'constellation' }); }
    }

    // The rim: the horizon with its directions.
    over.push({ t: 'circle', x: cx, y: cy, r: R, stroke: th.ink, width: 0.55 * k });
    for (let az = 0; az < 360; az += 10) { const [sx, sy] = [-sin(az * DEG), -cos(az * DEG)], n = az % 90 === 0 ? 0 : az % 30 === 0 ? 1.8 : 1; if (n) over.push(line([[cx + R * sx, cy + R * sy], [cx + (R + n * k) * sx, cy + (R + n * k) * sy]], th.ink, 0.25 * k)); }
    ['N', 'E', 'S', 'W'].forEach((s, i) => over.push(words(cx - (R + 4.6 * k) * sin(i * 90 * DEG), cy - (R + 4.6 * k) * cos(i * 90 * DEG), s, 5 * k, th.ink, { anchor: 'middle', bold: true, kind: 'rim' })));
    ['NE', 'SE', 'SW', 'NW'].forEach((s, i) => over.push(words(cx - (R + 4.2 * k) * sin((45 + i * 90) * DEG), cy - (R + 4.2 * k) * cos((45 + i * 90) * DEG), s, 3 * k, th.soft, { anchor: 'middle', kind: 'rim' })));
    const name = title ?? place.name ?? `${Math.abs(place.lat).toFixed(1)}° ${place.lat < 0 ? 'S' : 'N'}, ${Math.abs(place.lon).toFixed(1)}° ${place.lon < 0 ? 'W' : 'E'}`, when = `${dateText(place, now)}, ${clock(place, now)}`;
    over.push(words(6 * k, 8 * k, `The sky over ${name}`, 6 * k, th.ink, { bold: true, kind: 'title' }), words(6 * k, 14.5 * k, when, 3.8 * k, th.soft, { kind: 'title' }));
    if (legend) {
        const y = height - 6 * k;
        let x = 8 * k;
        over.push(words(x, y, 'Magnitude', 3 * k, th.soft, { kind: 'legend' }));
        x += 20 * k;
        for (const m of [-1, 0, 1, 2, 3, 4, 5].filter((v) => v <= limit)) { over.push(dot(x, y, starSize(m) * k, th.star), words(x + 2.2 * k, y, String(m).replace('-', '\u2212'), 3 * k, th.soft, { kind: 'legend' })); x += 9.5 * k; }
        if (planets) { over.push(dot(x + 3 * k, y, PLANET_SIZE * k, th.planet), words(x + 5.4 * k, y, 'Planet', 3 * k, th.soft, { kind: 'legend' })); x += 22 * k; }
        if (ecliptic) over.push(line([[x, y], [x + 9 * k, y]], th.ecliptic, 0.3 * k, { dash: [1.6 * k, 1.1 * k] }), words(x + 11 * k, y, 'Path of the Sun', 3 * k, th.soft, { kind: 'legend' }));
    }
    return { width: size, height, unit: 'mm', background: th.paper, title: `The sky over ${name}, ${when}`, shapes: [{ t: 'circle', x: cx, y: cy, r: R, fill: th.sky }, { t: 'group', clip: { circle: [cx, cy, R] }, shapes: [...inner, ...labels.shapes] }, ...over], stars: shown.length, dropped: labels.dropped, project };
}

/** The Milky Way under any projection that takes { az, alt } and is one plane about its middle; `far` is a length beyond the picture. */
export function bandShapes(sky, project, colors, dark, far) {
    const { levels, rift } = milkyWay({ step: 2 }), ring = (points) => points.map(({ ra, dec }) => project(sky.at(fromAngles(ra, dec)))).filter(Boolean), pole = [90, -90].map((b) => { const { ra, dec } = fromGalactic(0, b); return sky.at(fromAngles(ra, dec)); }).sort((a, b) => b.alt - a.alt)[0], out = project(pole);
    const shapes = levels.map(({ sides }, n) => {
        const rings = sides.map(ring);
        // Far from the band is outside of it. Where the drawing has it the other way round, the point opposite its middle is in the band: one more ring turns it over.
        if (rings.filter((r) => insideRing(out, r)).length % 2) rings.push([[-far, -far], [far, -far], [far, far], [-far, far]]);
        return area(rings, colors[min(n, colors.length - 1)]);
    });
    // The dark lane is left out where it goes far below the horizon.
    const lane = ring(rift);
    if (lane.every(([x, y]) => Math.abs(x) < far && Math.abs(y) < far)) shapes.push(area([lane], dark, { opacity: 0.55 }));
    return shapes;
}
function insideRing([x, y], ring) {
    let is = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) is = !is; }
    return is;
}
