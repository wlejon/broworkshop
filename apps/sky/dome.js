// apps/sky/dome.js: the sky as one sees it who looks up: turned by dragging, nearer by the wheel. The light of the day, dusk and
// the Milky Way are painted cell by cell; stars, figures, planets and names are drawn sharp above them.
//
// Directions are unit vectors [east, north, up]. The picture is stereographic about where one looks, so that figures keep their shapes.

import { CONSTELLATIONS, FAINT, STARS, apparent, cometAt, compass, darkness, eclToEq, fromAngles, fromGalactic, fromJ2000, galilean, horizontal, milkiness, observe, look, refraction, starColor, starTitle, titled } from '/lib/sky/index.js';
import { axis } from '/lib/sky/coords.js';
import { dimming, skyLight } from '/lib/sky/horizon.js';
import { skyOver, starSize, wayToSun, THEMES } from '/lib/sky/chart.js';
import { Labels, area, ballShapes, blend, dot, line, paint, words } from '/lib/sky/drawing.js';
import { moonPicture } from '/lib/sky/pictures.js';
import { MONTHS, wallClock, wrap } from '/lib/sky/time.js';

const { sin, cos, tan, asin, atan2, sqrt, exp, hypot, max, min, abs, PI, floor } = Math, DEG = PI / 180, CELL = 5;
const clamp = (x, a, b) => max(a, min(b, x)), along = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vecOf = ({ az, alt }) => [sin(az * DEG) * cos(alt * DEG), cos(az * DEG) * cos(alt * DEG), sin(alt * DEG)];
export const anglesOf = (v) => ({ az: wrap(atan2(v[0], v[1]) / DEG), alt: asin(clamp(v[2], -1, 1)) / DEG });
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const TINT = { mars: '#ffb48a', jupiter: '#fff0d8', saturn: '#f4e3b8', venus: '#fffbea', mercury: '#f1e6da', uranus: '#c8eef0', neptune: '#b9ccff' };

const stars = [...STARS, ...FAINT].map((s) => ({ s, v: fromAngles(s.ra, s.dec), title: starTitle(s) })), index = new Map(stars.map((x, i) => [x.s, i])), figures = CONSTELLATIONS.map((c) => ({ c, v: fromAngles(c.at.ra, c.at.dec), lines: c.lines.map(([a, b]) => [index.get(a), index.get(b)]) }));

// The Milky Way about the galactic equator, half a degree to a place, with some unevenness that is only painted.
const WAY_L = 720, WAY_B = 72, way = new Float32Array(WAY_L * WAY_B);
for (let j = 0; j < WAY_B; j++) for (let i = 0; i < WAY_L; i++) {
    const l = i / 2, b = (j - WAY_B / 2) / 2, x = l * DEG, y = b * DEG, clouds = 0.5 + 0.2 * sin(7 * x + 9 * y) + 0.16 * sin(19 * x - 31 * y + 1) + 0.12 * sin(43 * x + 57 * y + 2) + 0.08 * sin(97 * x - 88 * y);
    way[j * WAY_L + i] = milkiness(l, b) * (0.62 + 0.6 * clouds) * (1 - 0.78 * darkness(l, b));
}
const GALACTIC = [[0, 0], [90, 0], [0, 90]].map(([l, b]) => { const { ra, dec } = fromGalactic(l, b); return fromAngles(ra, dec); });
/** How high the land is there, in degrees: low hills, the same everywhere. */
const hills = (az) => { const a = az * DEG; return max(0.05, 0.42 + 0.3 * sin(3 * a + 1) + 0.2 * sin(8 * a + 2) + 0.12 * sin(19 * a) + 0.05 * sin(47 * a + 1)); };

export class Dome {
    constructor() { this.off = document.createElement('canvas'); this.hits = []; this.kept = null; }

    /** What stands where at a place and a moment; reckoned again only for another one. */
    at(place, t) {
        const key = `${place.lat} ${place.lon} ${t}`;
        if (this.kept && this.kept.key === key) return this.kept;
        const sky = skyOver(place, t), { now } = sky, turned = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => vecOf(horizontal(fromJ2000(e, now.T), place, now)));
        for (const name of ['uranus', 'neptune']) { const o = observe(name, place, now); sky.bodies.push({ name, az: o.az, alt: o.seen, v: o.v, look: look(name, now, place) }); }
        const flat = (v) => [0, 1, 2].map((i) => turned[0][i] * v[0] + turned[1][i] * v[1] + turned[2][i] * v[2]);
        // From the catalogues' frame to the one here, with the air's bending.
        const here = (v) => { const p = flat(v); if (p[2] < -0.04 || p[2] > 0.995) return p; const a = asin(p[2]) / DEG, up = (a + refraction(a)) * DEG, k = cos(up) / hypot(p[0], p[1]); return [p[0] * k, p[1] * k, sin(up)]; };
        const [sun, moon] = sky.bodies, sv = vecOf(sun), mv = vecOf(moon), apart = Math.acos(clamp(along(sv, mv), -1, 1)) / DEG, rs = sun.look.diameter / 7200, rm = moon.look.diameter / 7200;
        const covered = clamp((rs + rm - apart) / (2 * rs), 0, 1), total = apart < rm - rs;
        // In the shadow it is as late in dusk; until then the eye hardly sees it getting darker.
        const lightAt = sun.alt > -7 && covered > 0.93 ? min(sun.alt, 5) + ((total ? -7 : 1) - min(sun.alt, 5)) * (total ? 1 : (covered - 0.93) / 0.07) : sun.alt;
        const moonlight = moon.alt > 0 ? moon.look.lit ** 2 * sqrt(sin(moon.alt * DEG)) : 0, light = skyLight(lightAt), limit = light.limit - (lightAt < -6 ? 1.3 * moonlight : 0);
        this.kept = { key, place, t, sky, here, bodies: sky.bodies.map((b) => ({ ...b, dir: vecOf(b) })), stars: stars.map((x) => here(x.v)), galactic: GALACTIC.map(flat), light, limit, lightAt, moonlight, apart, covered, total, rs, rm };
        return this.kept;
    }

    /** Which way one looks: { az, alt, fov (degrees across) } on a picture w by h. */
    aim({ az, alt, fov }, w, h) {
        const a = az * DEG, b = alt * DEG;
        this.view = { w, h, az, alt, fov, S: w / 2 / (2 * tan(fov * DEG / 4)), f: [sin(a) * cos(b), cos(a) * cos(b), sin(b)], r: [cos(a), -sin(a), 0], u: [-sin(a) * sin(b), -cos(a) * sin(b), cos(b)] };
        return this.view;
    }
    /** Where a direction is on the picture: [x, y, pixels to a radian there], or null when it is behind. */
    project(v) { const { w, h, S, f, r, u } = this.view, c = 1 + along(v, f); return c < 0.03 ? null : [w / 2 + 2 * S * along(v, r) / c, h / 2 - 2 * S * along(v, u) / c, 2 * S / c]; }
    unproject(x, y) { const { w, h, S, f, r, u } = this.view, X = (x - w / 2) / (2 * S), Y = (h / 2 - y) / (2 * S), p = X * X + Y * Y; return f.map((c, i) => (2 * X * r[i] + 2 * Y * u[i] + (1 - p) * c) / (1 + p)); }

    /** Paints everything. `show` { lines, names, milkyway, ground, ecliptic }, `way` { name, points }, `comets`, `picked` a name. */
    draw(c, w, h, state) {
        const { show, red } = state, at = this.at(state.place, state.t), view = this.aim(state, w, h);
        this.hits = [];
        this.cells(c, w, h, at, show);
        const near = max(0, Math.log2(75 / view.fov)), limit = min(6.5, min(4.5, at.limit) + 1.2 * near), k = clamp(h / 640, 0.8, 1.5) * (1 + 0.12 * near), ink = '#f3efe6', shapes = [], top = [], project = (p) => { const q = this.project(vecOf(p)); return q || [-1e4, -1e4]; };
        const on = (p, m = 20) => p && p[0] > -m && p[0] < w + m && p[1] > -m && p[1] < h + m, over = (v) => !show.ground || v[2] > 0, labels = new Labels(([x0, y0, x1, y1]) => x0 > 6 && y0 > 6 && x1 < w - 6 && y1 < h - 6, 3);
        const placed = at.stars.map((v) => (over(v) ? this.project(v) : null));

        if (show.ecliptic) { const eps = axis(0).mean; for (let run = [], a = 0; a <= 360; a += 3) { const p = this.project(at.here(eclToEq(fromAngles(a, 0), eps))); if (on(p, w)) run.push([p[0], p[1]]); if ((!on(p, w) || a === 360) && run.length) { if (run.length > 1) shapes.push(line(run, '#d9a441', 1.1, { opacity: 0.55, dash: [7, 6] })); run = []; } } }
        const dark = clamp((at.limit - 1.5) / 2.5, 0, 1);
        if (show.lines && dark > 0) for (const { lines } of figures) for (const [a, b] of lines) { const p = placed[a], q = placed[b]; if (p && q && (on(p) || on(q))) shapes.push(line([[p[0], p[1]], [q[0], q[1]]], '#aebfe0', 1, { opacity: 0.34 * dark })); }
        const seen = [];
        stars.forEach(({ s, title }, i) => {
            const p = placed[i];
            if (!on(p)) return;
            const m = s.mag + (show.ground ? dimming(max(0, asin(at.stars[i][2]) / DEG)) : 0);
            if (m > limit) return;
            const r = max(0.75, starSize(m) * 4.6 * k);
            if (r > 2.6) shapes.push(dot(p[0], p[1], r * 2.3, starColor(s.bv), { opacity: 0.1 }));
            shapes.push(dot(p[0], p[1], r, red ? '#ffffff' : starColor(s.bv), { opacity: clamp((limit - m) * 1.6 + 0.25, 0.25, 1) }));
            labels.spot(p[0], p[1], min(r, 4));
            seen.push({ title, s, p, r }); this.hits.push({ kind: 'star', name: title, star: s, x: p[0], y: p[1], r, magnitude: s.mag });
        });
        if (state.way) this.wayShapes(state.way, at, shapes, labels, on, over);
        for (const comet of state.comets || []) this.cometShapes(comet, at, limit, shapes, labels, on, over);
        this.bodies(c, at, state, { shapes, labels, on, over, k, limit, project, ink, red });
        if (show.names) {
            for (const { title, s, p, r } of seen) { const named = s.name ? 1.7 + 1.25 * near : 0.3 + 1.25 * near; if (s.mag <= named || title === state.picked) labels.beside(p[0], p[1], r, { s: title, size: 13 * min(1.15, k), fill: '#ccd4e4', kind: 'star' }); }
            if (show.lines && dark > 0.3 && view.fov > 12) for (const { c: con, v } of figures) { const d = at.here(v), p = over(d) && this.project(d); if (on(p, -20)) labels.about(p[0], p[1], { s: con.name.toUpperCase(), size: 11, fill: '#93a6cb', spacing: 0.14, opacity: dark, kind: 'constellation' }); }
        }
        const picked = this.hits.find((x) => x.name === state.picked);
        if (picked) top.push({ t: 'circle', x: picked.x, y: picked.y, r: max(12, picked.r + 6), stroke: '#8fc1ff', width: 1.6 });
        paint(c, { shapes: [...shapes, ...labels.shapes, ...top] });
        if (show.ground) this.ground(c, w, h, at);
        this.rim(c, w, h, show);
        // In red all is seen by one light, which leaves the eye used to the dark.
        if (red) redden(c, w, h);
        return at;
    }

    /** The air's light, dusk about the sun, moonlight and the Milky Way, five pixels to a cell. */
    cells(c, w, h, at, show) {
        const cw = Math.ceil(w / CELL) + 1, ch = Math.ceil(h / CELL) + 1, { S, f, r, u } = this.view, { off } = this;
        if (off.width !== cw || off.height !== ch) { off.width = cw; off.height = ch; this.image = off.getContext('2d').createImageData(cw, ch); }
        const { data } = this.image, { light, lightAt, moonlight, galactic: [gx, gy, gz] } = at, [t0, t1, t2] = rgb(light.top), [l0, l1, l2] = rgb(light.low), sun = at.bodies[0].dir, moon = at.bodies[1].dir, flat = hypot(sun[0], sun[1]) || 1, sx = sun[0] / flat, sy = sun[1] / flat;
        const glow = clamp((lightAt + 13) / 14, 0, 1) * 0.55 * (at.covered > 0.93 ? 0.2 : 1), high = clamp((lightAt - 2) / 12, 0, 1), g0 = 255, g1 = 200 + 50 * high, g2 = 140 + 100 * high, milky = show.milkyway ? clamp((-11 - lightAt) / 6, 0, 1) * (1 - 0.8 * moonlight) : 0, night = clamp((-4 - lightAt) / 6, 0, 1) * moonlight;
        let o = 0;
        for (let j = 0; j < ch; j++) {
            const Y = (h / 2 - (j + 0.5) * CELL) / (2 * S);
            for (let i = 0; i < cw; i++, o += 4) {
                const X = ((i + 0.5) * CELL - w / 2) / (2 * S), p = X * X + Y * Y, n = 1 / (1 + p), m = (1 - p) * n, e = 2 * X * r[0] * n + 2 * Y * u[0] * n + m * f[0], d = 2 * X * r[1] * n + 2 * Y * u[1] * n + m * f[1], z = 2 * Y * u[2] * n + m * f[2], a = z > 0 ? z : 0;
                const flatHere = sqrt(e * e + d * d) + 1e-9, side = 0.625 + 0.375 * (e * sx + d * sy) / flatHere, mix = exp(-3.4 * a) * side;
                let R = t0 + (l0 - t0) * mix, G = t1 + (l1 - t1) * mix, B = t2 + (l2 - t2) * mix;
                if (glow > 0) { const q = glow * exp(9 * (e * sun[0] + d * sun[1] + z * sun[2] - 1)); R += (g0 - R) * q; G += (g1 - G) * q; B += (g2 - B) * q; }
                if (night > 0) { const q = night * (0.35 + 1.6 * exp(25 * (e * moon[0] + d * moon[1] + z * moon[2] - 1))); R += 17 * q; G += 22 * q; B += 34 * q; }
                if (milky > 0) {
                    const s = e * gz[0] + d * gz[1] + z * gz[2];
                    if (s < 0.29 && s > -0.29) {
                        const l = atan2(e * gy[0] + d * gy[1] + z * gy[2], e * gx[0] + d * gx[1] + z * gx[2]) * 114.59155902616465, L = l < 0 ? l + 720 : l, b = asin(s) * 114.59155902616465 + WAY_B / 2, i0 = floor(L) % WAY_L, j0 = floor(b);
                        if (j0 >= 0 && j0 < WAY_B - 1) { const x = L - floor(L), y = b - j0, i1 = (i0 + 1) % WAY_L, k = j0 * WAY_L, q = milky * (1 - exp(-7 * a - 0.12)) * ((way[k + i0] * (1 - x) + way[k + i1] * x) * (1 - y) + (way[k + WAY_L + i0] * (1 - x) + way[k + WAY_L + i1] * x) * y); R += 82 * q; G += 88 * q; B += 106 * q; }
                    }
                }
                // Less than one step of the screen's colours, so that slow changes show no edges.
                const t = ((i * 7 + j * 13) & 7) / 8;
                data[o] = R + t; data[o + 1] = G + t; data[o + 2] = B + t; data[o + 3] = 255;
            }
        }
        off.getContext('2d').putImageData(this.image, 0, 0);
        c.imageSmoothingEnabled = true;
        c.drawImage(off, 0, 0, cw * CELL, ch * CELL);
    }

    bodies(c, at, state, { shapes, labels, on, over, k, limit, project, ink, red }) {
        const { light } = at, spots = [], back = blend(light.top, light.low, 0.35);
        const drawn = at.bodies.map((b) => {
            const p = this.project(b.dir), big = b.name === 'sun' || b.name === 'moon';
            if (!p || !over([0, 0, b.dir[2] + 0.004])) return null;
            const real = b.look.diameter / 7200 * DEG * p[2], m = b.look.magnitude + (state.show.ground ? dimming(max(0, b.alt)) : 0);
            // The Sun is up by day and hides the faint ones; what is near enough to be a disc is seen anyhow.
            if (!big && m > max(limit, at.limit + 0.4) && real < 4) return null;
            return { b, x: p[0], y: p[1], r: max(real, big ? 9 * k : clamp(starSize(m) * 4.4 * k, 1.8, 7)), real, m };
        }).filter(Boolean);
        // Small pictures have the Sun and the Moon larger than they are; at an eclipse the way between them is made larger as well.
        const S = drawn.find((d) => d.b.name === 'sun'), M = drawn.find((d) => d.b.name === 'moon');
        if (S && M && at.apart < 1.5) { const grow = S.r / S.real, share = clamp((1.5 - at.apart) / 0.9, 0, 1), g = 1 + (grow - 1) * share; M.x = S.x + (M.x - S.x) * g; M.y = S.y + (M.y - S.y) * g; M.r = share > 0 ? M.real * g + M.r * (1 - share) * (1 - 1 / grow) : M.r; }
        for (const d of [...drawn].sort((a, b) => (a.b.name === 'sun' ? 0 : a.b.name === 'moon' ? 1 : 2) - (b.b.name === 'sun' ? 0 : b.b.name === 'moon' ? 1 : 2))) {
            const { b, x, y, r, real, m } = d;
            if (!on([x, y], r + 60)) continue;
            spots.push(d); this.hits.push({ kind: b.name === 'sun' || b.name === 'moon' ? b.name : 'planet', name: titled(b.name), body: b.name, x, y, r, magnitude: b.look.magnitude });
            if (on([x, y])) labels.spot(x, y, r);
            if (b.name === 'sun') {
                if (at.total) shapes.push({ t: 'paint', draw: (g) => { const glow = g.createRadialGradient(x, y, r * 0.95, x, y, r * 4.5); for (const [s, o] of [[0, 0.95], [0.12, 0.5], [0.4, 0.14], [1, 0]]) glow.addColorStop(s, `rgba(238, 243, 255, ${o})`); g.fillStyle = glow; g.beginPath(); g.arc(x, y, r * 4.5, 0, 2 * PI); g.fill(); } });
                else shapes.push(dot(x, y, r * 2.2, '#ffe2ad', { opacity: 0.25 }), dot(x, y, r * 1.45, '#ffeac4', { opacity: 0.35 }));
                shapes.push(dot(x, y, r, b.alt < 6 ? blend('#ff9a4d', '#fff4d8', clamp(b.alt / 6, 0, 1)) : '#fff8e6'));
            } else if (b.name === 'moon') this.moon(d, at, shapes, project, back); else if (real > 3) this.disc(d, at, shapes, project); else shapes.push(dot(x, y, r * 2.4, '#fff3dc', { opacity: 0.13 }), dot(x, y, r, red ? '#ffffff' : TINT[b.name]));
        }
        for (const { b, x, y, r } of spots) if (state.show.names && on([x, y])) labels.beside(x, y, r, { s: titled(b.name).replace('the ', ''), size: 15 * min(1.15, k), bold: true, fill: b.name === 'sun' && at.lightAt > 0 ? '#23364f' : ink, kind: 'planet' });    }
    /** The Moon: in its phase, with its plains when it is large, black before the Sun, red in the Earth's shadow. */
    moon({ b, x, y, r }, at, shapes, project, back) {
        const { sky } = at, { now } = sky, { eps } = axis(now.T), unit = hypot(...b.v), toward = (d) => { const a = project(sky.seen(b.v)), v = b.v.map((q, i) => q / unit + 0.004 * d[i]), e = project(sky.seen(v)); return [e[0] - a[0], e[1] - a[1]]; };
        if (at.apart < (at.rs + at.rm) * 1.02) { shapes.push(dot(x, y, r, at.total ? '#07080d' : blend(back, '#0a0c14', at.covered > 0.93 ? 0.6 : 0.12))); return; }
        if (at.lightAt < -4) shapes.push(dot(x, y, r * 2.8, '#ffffff', { opacity: 0.05 }), dot(x, y, r * 1.7, '#ffffff', { opacity: 0.06 }));
        if (r > 14) {
            const [nx, ny] = toward(eclToEq([0, 0, 1], eps)), pic = moonPicture(now.ms, { theme: { ...THEMES.night, paper: blend(back, '#000000', at.lightAt < -6 ? 0.25 : 0) } });
            shapes.push({ t: 'paint', draw: (g) => { g.save(); g.translate(x, y); g.rotate(atan2(ny, nx) + PI / 2); g.scale(r / 25.2, r / 25.2); g.translate(-30, -30); paint(g, pic); g.restore(); } });
        } else shapes.push(...ballShapes(x, y, r, b.look.lit, wayToSun(sky, b, project), { bright: '#fbf6e6', dark: blend(back, '#8d97ad', at.lightAt < -4 ? 0.25 : 0.04) }));
        // The shadow lies about the point opposite the Sun: 0.71 degrees wide to its edge, the Moon 0.26.
        const s = apparent('sun', now).v, m = apparent('moon', now).v, ls = hypot(...s), lm = hypot(...m), gap = s.map((q, i) => -q / ls - m[i] / lm), off = hypot(...gap) / DEG;
        if (off < 1) { const [dx, dy] = toward(gap.map((q) => q / (off * DEG || 1))), l = hypot(dx, dy) || 1, px = r / at.rm; shapes.push({ t: 'group', clip: { circle: [x, y, r] }, shapes: [dot(x + dx / l * off * px, y + dy / l * off * px, 0.71 * px, '#6e1f12', { opacity: 0.86 })] }); }
    }
    /** A planet near enough to be a disc: its phase, Saturn's rings, Jupiter's belts and moons. */
    disc({ b, x, y, r, real }, at, shapes, project) {
        const { sky } = at, { now } = sky, { eps } = axis(now.T), unit = hypot(...b.v), way = (d) => { const a = project(sky.seen(b.v)), e = project(sky.seen(b.v.map((q, i) => q / unit + 0.002 * d[i]))), l = hypot(e[0] - a[0], e[1] - a[1]) || 1; return [(e[0] - a[0]) / l, (e[1] - a[1]) / l]; };
        const pole = way(b.name === 'saturn' ? fromJ2000(fromAngles(40.589, 83.537), now.T) : eclToEq([0, 0, 1], eps)), side = [-pole[1], pole[0]], place = (p, q) => [x + side[0] * p * real + pole[0] * q * real, y + side[1] * p * real + pole[1] * q * real], oval = (a, q, from, to) => Array.from({ length: 49 }, (_, i) => { const w = (from + (to - from) * i / 48) * DEG; return place(a * cos(w), q * sin(w)); });
        if (b.name === 'saturn') {
            const open = b.look.rings.share, ring = (from, to) => area([[...oval(2.27, 2.27 * open, from, to), ...oval(1.24, 1.24 * open, to, from)]], '#d9c594', { opacity: 0.9 }), front = b.look.rings.tilt > 0 ? [180, 360] : [0, 180], far = b.look.rings.tilt > 0 ? [0, 180] : [180, 360];
            shapes.push(ring(...far), dot(x, y, real, TINT.saturn), ring(...front));
        } else {
            shapes.push(...ballShapes(x, y, real, b.look.lit, wayToSun(sky, b, project), { bright: TINT[b.name], dark: '#20242e' }));
            if (b.name === 'jupiter') {
                for (const q of [0.28, -0.22]) shapes.push(line([place(-sqrt(1 - q * q) * 0.98, q), place(sqrt(1 - q * q) * 0.98, q)], '#b98a63', real * 0.14, { opacity: 0.7 }));
                // Along its equator, which lies nearly in the ecliptic; west is where longitudes are less.
                const [ax, ay] = [pole[1], -pole[0]], west = way(eclToEq(fromAngles(apparent('jupiter', now).lon - 90, 0), eps)), s = ax * west[0] + ay * west[1] < 0 ? -1 : 1;
                for (const m of galilean(now)) if (!m.hidden && !m.dark) { const mx = x + (s * ax * m.x + pole[0] * m.y) * real, my = y + (s * ay * m.x + pole[1] * m.y) * real; shapes.push(dot(mx, my, max(1.4, real * 0.03), '#fff6e2')); this.hits.push({ kind: 'moon of Jupiter', name: m.name, x: mx, y: my, r: 2, magnitude: 5.5 }); shapes.push(words(mx, my + 13, m.name, 11, '#ccd4e4', { anchor: 'middle' })); }
            }
        }
    }
    cometShapes(comet, at, limit, shapes, labels, on, over) {
        const now = cometAt(comet, at.t), v = at.here(fromAngles(now.ra, now.dec)), p = over(v) && this.project(v), q = p && this.project(at.here(fromAngles(now.tail.ra, now.tail.dec)));
        if (!p || !on(p, 200) || now.magnitude > limit + 2) return;
        // Its head and a tail away from the Sun; how long it is, only a guess by its light.
        const l = q ? hypot(q[0] - p[0], q[1] - p[1]) || 1 : 1, long = clamp((5 - now.magnitude) * 1.6, 0.3, 14) * DEG * p[2] * clamp(l / (0.05 * p[2]), 0.2, 1), u = q ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l] : [0, -1], n = [-u[1], u[0]], r = clamp(5.5 - now.magnitude * 0.7, 2, 8), end = [p[0] + u[0] * long, p[1] + u[1] * long], seen = clamp((limit + 2 - now.magnitude) / 3, 0.15, 0.8);
        shapes.push({ t: 'paint', draw: (g) => { const fade = g.createLinearGradient(p[0], p[1], end[0], end[1]); fade.addColorStop(0, `rgba(220, 235, 255, ${seen})`); fade.addColorStop(1, 'rgba(220, 235, 255, 0)'); g.fillStyle = fade; g.beginPath(); g.moveTo(p[0] + n[0] * r * 0.8, p[1] + n[1] * r * 0.8); g.lineTo(end[0] + n[0] * long * 0.12, end[1] + n[1] * long * 0.12); g.lineTo(end[0] - n[0] * long * 0.12, end[1] - n[1] * long * 0.12); g.lineTo(p[0] - n[0] * r * 0.8, p[1] - n[1] * r * 0.8); g.closePath(); g.fill(); } }, dot(p[0], p[1], r * 1.8, '#dcebff', { opacity: 0.25 }), dot(p[0], p[1], r * 0.7, '#f4f9ff'));
        labels.spot(p[0], p[1], r); labels.beside(p[0], p[1], r, { s: `Comet ${comet.name}`, size: 14, bold: true, fill: '#dcebff', kind: 'comet' });
        this.hits.push({ kind: 'comet', name: `Comet ${comet.name}`, comet, x: p[0], y: p[1], r, magnitude: now.magnitude });
    }
    /** A way over months: a line with a mark at each month's first day. */
    wayShapes({ points, place }, at, shapes, labels, on, over) {
        let run = [], last = null;
        const end = () => { if (run.length > 1) shapes.push(line(run, '#ffd38a', 2, { opacity: 0.85 })); run = []; };
        points.forEach((q) => {
            const v = at.here(q.v ??= fromAngles(q.ra, q.dec)), p = over(v) ? this.project(v) : null, month = wallClock(place, q.t).month;
            if (!on(p, 400)) end(); else { run.push([p[0], p[1]]); if (last !== null && month !== last && on(p)) { shapes.push(dot(p[0], p[1], 3.4, '#ffd38a')); labels.spot(p[0], p[1], 3); labels.beside(p[0], p[1], 4, { s: MONTHS[month - 1].slice(0, 3), size: 12, fill: '#ffd38a', kind: 'month' }); } }
            last = month;
        });
        end();
    }

    ground(c, w, h, at) {
        // What lies behind one is far out on the picture, but on its right side of it.
        const { alt, az, fov, S, f, r, u } = this.view, point = (a) => { const v = vecOf({ az: a, alt: hills(a) }), k = 2 * S / max(1e-5, 1 + along(v, f)); return [clamp(w / 2 + k * along(v, r), -2e5, 2e5), clamp(h / 2 - k * along(v, u), -2e5, 2e5)]; }, color = at.lightAt > -2 ? blend('#27322a', '#4c5c43', clamp((at.lightAt + 2) / 14, 0, 1)) : blend('#0a0d10', '#27322a', clamp((at.lightAt + 12) / 10, 0, 1));
        c.fillStyle = color; c.beginPath();
        if (fov < 20) {
            // Near by, only the piece that is in the picture.
            if (alt - fov * max(1, h / w) > 2.5) return;
            const ps = Array.from({ length: 121 }, (_, i) => point(az + (i / 60 - 1) * fov * 2));
            c.moveTo(ps[0][0], h + 2e4); for (const p of ps) c.lineTo(p[0], p[1]); c.lineTo(ps[ps.length - 1][0], h + 2e4);
        } else {
            // The sky is what lies within the circle of the horizon.
            c.rect(-3e5, -3e5, 6e5, 6e5);
            for (let i = 0; i <= 480; i++) { const d = i / 480 * 2 - 1, p = point(az + 180 * Math.sign(d) * abs(d) ** 1.6); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
        }
        c.closePath(); c.fill('evenodd');
    }
    /** The directions along the horizon. */
    rim(c, w, h, show) {
        const step = this.view.fov > 50 ? 45 : this.view.fov > 14 ? 15 : 5, shapes = [];
        for (let a = 0; a < 360; a += step) {
            const p = this.project(vecOf({ az: a, alt: 0 })), q = this.project(vecOf({ az: a, alt: -1 }));
            if (!p || !q || p[0] < 24 || p[0] > w - 24 || p[1] < 0 || p[1] > h - 26) continue;
            const l = hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], big = a % 45 === 0;
            shapes.push(line([[p[0] + u[0] * 5, p[1] + u[1] * 5], [p[0] + u[0] * 12, p[1] + u[1] * 12]], '#f3efe6', 1.4, { opacity: 0.7 }), words(p[0] + u[0] * 24, p[1] + u[1] * 24, big ? compass(a, { short: true }) : `${a}°`, big ? 16 : 12, '#f3efe6', { anchor: 'middle', bold: big, opacity: show.ground ? 1 : 0.7 }));
        }
        paint(c, { shapes });
    }
    /** What is drawn at a point of the picture, the nearest first, or null. */
    pick(x, y) { const near = this.hits.map((t) => ({ t, d: hypot(t.x - x, t.y - y) - t.r - (t.kind === 'star' ? 0 : 5) })).filter((o) => o.d < 14).sort((a, b) => a.d - b.d); return near.length ? near[0].t : null; }
}
/** Leaves only red of a picture. */
export function redden(c, w, h) { c.save(); c.globalCompositeOperation = 'multiply'; c.fillStyle = '#ff2a10'; c.fillRect(0, 0, w, h); c.restore(); }
