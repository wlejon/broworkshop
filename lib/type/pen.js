// pen.js — letters drawn with a broad pen, as outlines a font can hold.
//
//   import { createPen } from '/lib/type/pen.js';
//   const pen = createPen({ thick: 84, thin: 44, tilt: 12 });
//   const o = pen.glyph((g) => g.ring(0, -12, 470, 502));
//   const l = pen.glyph((g) => { g.stem(0, 0, 740); g.foot(0); });
//   o.contours;                         // [[[x, y], ...], ...] dense points, y up, in units of the design
//
// A stroke is a line down its middle and the pen's width across it. The pen is an
// ellipse held at `tilt` degrees: thick going down, thin going along, which is where a
// round letter's weight comes from. A stroke's places are [x, y, way, width]: `way` the
// direction it goes through there ('u' 'd' 'l' 'r', or degrees, 0 right and 90 up), and
// `width` what the pen's own is multiplied by. Between two places it bends as a drawn
// curve does, toward where their directions meet; without a `way`, it goes straight.
import { join } from './join.js';
const RAD = Math.PI / 180, WAY = { r: 0, u: 90, l: 180, d: 270 };

const area = (c) => c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0) / 2;
export const turnTo = (c, sign) => (Math.sign(area(c)) === sign ? c : [...c].reverse());

/** The middle of a stroke, dense: [{ x, y, a (its direction), w }]. `full` 0.55 round to 0.7 square. */
export function trace(places, { closed = false, full = 0.585, step = 7 } = {}) {
    const p = places.map(([x, y, way, w = 1]) => ({ x, y, a: way === undefined || way === null ? null : (WAY[way] ?? way) * RAD, w })), out = [];
    const n = closed ? p.length : p.length - 1;
    for (let i = 0; i < n; i++) {
        const a = p[i], b = p[(i + 1) % p.length], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1e-6, straight = Math.atan2(dy, dx);
        const aa = a.a ?? straight, ba = b.a ?? straight, [ux, uy, vx, vy] = [Math.cos(aa), Math.sin(aa), Math.cos(ba), Math.sin(ba)], cross = ux * vy - uy * vx;
        // How far on from a, and back from b, the two directions meet; when they don't, a bend like an S.
        let s = (dx * vy - dy * vx) / cross, t = (ux * dy - uy * dx) / cross;
        if (Math.abs(cross) < 0.05 || s <= 0 || t <= 0 || s > 4 * l || t > 4 * l) s = t = l * 0.4 / full;
        const c1 = [a.x + ux * s * full, a.y + uy * s * full], c2 = [b.x - vx * t * full, b.y - vy * t * full], k = Math.max(2, Math.ceil(l * 1.2 / step));
        for (let j = 0; j < k + (i === n - 1 && !closed ? 1 : 0); j++) {
            const q = j / k, r = 1 - q, e = q * q * (3 - 2 * q);
            const x = r * r * r * a.x + 3 * r * r * q * c1[0] + 3 * r * q * q * c2[0] + q * q * q * b.x, y = r * r * r * a.y + 3 * r * r * q * c1[1] + 3 * r * q * q * c2[1] + q * q * q * b.y;
            const tx = 3 * r * r * (c1[0] - a.x) + 6 * r * q * (c2[0] - c1[0]) + 3 * q * q * (b.x - c2[0]), ty = 3 * r * r * (c1[1] - a.y) + 6 * r * q * (c2[1] - c1[1]) + 3 * q * q * (b.y - c2[1]);
            out.push({ x, y, a: Math.atan2(ty, tx), w: a.w + (b.w - a.w) * e });
        }
    }
    return out;
}

/** Corners rounded, `r` across: ink does not stand square. */
export function soften(contour, r) {
    if (!(r > 0)) return contour;
    const n = contour.length, out = [];
    for (let i = 0; i < n; i++) {
        const [px, py] = contour[(i + n - 1) % n], [x, y] = contour[i], [qx, qy] = contour[(i + 1) % n];
        const [ax, ay, bx, by] = [px - x, py - y, qx - x, qy - y], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
        const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb || 1))));
        if (turn < 0.5) { out.push([x, y]); continue; }
        const k = Math.min(r, la * 0.45, lb * 0.45), a = [x + ax / la * k, y + ay / la * k], b = [x + bx / lb * k, y + by / lb * k];
        for (let j = 0; j <= 4; j++) { const t = j / 4, s = 1 - t; out.push([s * s * a[0] + 2 * s * t * x + t * t * b[0], s * s * a[1] + 2 * s * t * y + t * t * b[1]]); }
    }
    return out;
}

/**
 * `thick` and `thin` the pen's two widths, `tilt` how it is held (degrees), `soft` how round
 * its corners are; `serif`: { out, high, bracket }, how far a foot reaches, its height, and
 * how far up the stem it is led.
 */
export function createPen({ thick = 84, thin = 44, tilt = 12, soft = 7, serif = { out: 44, high: 32, bracket: 46 } } = {}) {
    const raw = (a) => Math.hypot(thick * Math.sin(a - tilt * RAD), thin * Math.cos(a - tilt * RAD));
    // Straight down it is `thick` to the unit, and straight along `thin`, so that a stroke runs on from a stem or a bar.
    const wide = (a) => { const v = Math.sin(a) ** 2, h = 1 - v; return raw(a) * (thick * v + thin * h) / (raw(Math.PI / 2) * v + raw(0) * h); };
    function glyph(draw) {
        const contours = [], solid = (c, r = soft) => { contours.push(turnTo(soften(c, r), -1)); };
        // Each side of a stroke is a drawn curve of its own, through where the pen's edge is at
        // each place and going the same way: an edge set off from the middle kinks where it bends hard.
        const sides = (places, { width, full, closed } = {}) => {
            const p = places.map(([x, y, way, w = 1], i) => {
                const [q, r] = [places[i ? i - 1 : 0], places[i < places.length - 1 ? i + 1 : i]], a = way === undefined || way === null ? Math.atan2(r[1] - q[1], r[0] - q[0]) : (WAY[way] ?? way) * RAD;
                return { x, y, a, h: (width ?? wide(a)) * w / 2 };
            });
            return [1, -1].map((k) => trace(p.map(({ x, y, a, h }) => [x - Math.sin(a) * h * k, y + Math.cos(a) * h * k, a / RAD]), { closed, full }).map((q) => [q.x, q.y])).concat([p]);
        };
        const g = {
            thick, thin, serif,
            /** A closed shape as it stands. */
            shape(points, { hole = false, round = soft } = {}) { if (hole) contours.push(turnTo(soften(points, round), 1)); else solid(points, round); },
            /**
             * A stroke through places. `width`: a set one, in place of the pen's own. `cut` [from, to]: the
             * direction its ends are cut in, degrees. `ball` [from, to]: end in a drop of that radius, on the inside of the bend.
             */
            stroke(places, { width, full, cut = [], ball = [] } = {}) {
                const [l, r, p] = sides(places, { width, full });
                [[p[0], p[1]], [p[p.length - 1], p[p.length - 2]]].forEach(([end, next], i) => {
                    if (ball[i]) {
                        const side = Math.sign((next.x - end.x) * -Math.sin(end.a) + (next.y - end.y) * Math.cos(end.a)) || 1, k = ball[i] - end.h;
                        g.dot(end.x - Math.sin(end.a) * k * side, end.y + Math.cos(end.a) * k * side, ball[i]);
                    }
                    if (cut[i] === undefined || cut[i] === null) return;
                    // Both sides run on, or stop short, to the line of the cut through the middle of the end.
                    const [cx, cy] = [Math.cos(cut[i] * RAD), Math.sin(cut[i] * RAD)];
                    for (const s of [l, r]) { const E = i ? s.length - 1 : 0, B = i ? s.length - 2 : 1, d = [s[E][0] - s[B][0], s[E][1] - s[B][1]], den = d[0] * cy - d[1] * cx; if (Math.abs(den) > 1e-6) { const t = ((end.x - s[E][0]) * cy - (end.y - s[E][1]) * cx) / den; s[E] = [s[E][0] + d[0] * t, s[E][1] + d[1] * t]; } }
                });
                solid([...l, ...r.reverse()]);
            },
            /** A round letter within its outer edges. */
            ring(x0, y0, x1, y1, { full = 0.585, width = 1 } = {}) {
                const [a, b, c, d] = [x0 + thick * width / 2, y0 + thin * width / 2, x1 - thick * width / 2, y1 - thin * width / 2], mx = (a + c) / 2, my = (b + d) / 2;
                const [l, r] = sides([[mx, d, 'l', width], [a, my, 'd', width], [mx, b, 'r', width], [c, my, 'u', width]], { closed: true, full });
                contours.push(turnTo(Math.abs(area(l)) > Math.abs(area(r)) ? l : r, -1), turnTo(Math.abs(area(l)) > Math.abs(area(r)) ? r : l, 1));
            },
            stem(x, y0, y1, width = thick) { solid([[x, y0], [x + width, y0], [x + width, y1], [x, y1]], 0); },
            /** A foot under a stem whose left is at x (`up`: a head on top of one). `left`, `right` how much of each side; `lean` the stem's, across per up. */
            foot(x, y = 0, { width = thick, left = 1, right = 1, up = false, lean = 0 } = {}) {
                const s = up ? -1 : 1, { out, high, bracket } = serif, top = high + bracket, L = x - out * left, R = x + width + out * right, c = [[L, y], [R, y]], off = lean * s;
                const lead = (from, to) => Array.from({ length: 9 }, (_, i) => { const t = i / 8, q = 1 - t, m = [to[0] - off * (bracket - 6), from[1] + s * 6]; return [q * q * from[0] + 2 * q * t * m[0] + t * t * to[0], q * q * from[1] + 2 * q * t * m[1] + t * t * to[1]]; });
                if (right > 0) c.push(...lead([R, y + s * high], [x + width + off * top, y + s * top])); else c.push([x + width + off * top, y + s * top]);
                if (left > 0) c.push(...lead([L, y + s * high], [x + off * top, y + s * top]).reverse()); else c.push([x + off * top, y + s * top]);
                solid(c);
            },
            /** The flag at the top left of a small letter's stem. */
            flag(x, y, { width = thick, out = serif.out } = {}) {
                const L = x - out, drop = serif.high * 0.9 + out * 0.42;
                const under = Array.from({ length: 9 }, (_, i) => { const t = i / 8, q = 1 - t, a = [L, y - drop - serif.high * 0.55], b = [x, y - drop - serif.bracket * 1.35], m = [x, y - drop - serif.high * 0.45]; return [q * q * a[0] + 2 * q * t * m[0] + t * t * b[0], q * q * a[1] + 2 * q * t * m[1] + t * t * b[1]]; });
                solid([[x + width, y + 6], [L, y - drop], ...under, [x + width, y - drop - serif.bracket * 1.35]]);
            },
            /** A slanting stem, cut level at both ends. `width` is across it. */
            slant(x0, y0, x1, y1, width = thick) { const h = width / Math.sin(Math.atan2(Math.abs(y1 - y0), Math.abs(x1 - x0))) / 2; solid([[x0 - h, y0], [x0 + h, y0], [x1 + h, y1], [x1 - h, y1]], 0); return h; },
            bar(x0, x1, y, width = thin) { solid([[x0, y - width / 2], [x1, y - width / 2], [x1, y + width / 2], [x0, y + width / 2]]); },
            dot(x, y, r, tall = r) { contours.push(turnTo(Array.from({ length: 32 }, (_, i) => [x + r * Math.cos(i * Math.PI / 16), y + tall * Math.sin(i * Math.PI / 16)]), -1)); },
            /** Another glyph's shapes, moved, and turned half round if asked. */
            add(other, dx = 0, dy = 0, { half = false, mirror = false, scale = 1 } = {}) { for (const c of other.contours ?? other) { const m = c.map(([x, y]) => [(half || mirror ? -x : x) * scale + dx, (half ? -y : y) * scale + dy]); contours.push(mirror ? m.reverse() : m); } },
        };
        draw(g);
        return { contours: join(contours) };
    }
    return { glyph, wide, thick, thin, serif };
}

/** The furthest a glyph reaches: [left, bottom, right, top]. */
export function bounds({ contours }) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of contours) for (const [x, y] of c) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    return b;
}
