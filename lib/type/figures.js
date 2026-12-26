// figures.js — the ten figures of even.js, each with its joints worked out, so that they are as clean as the letters where nothing else is on the sheet: a timetable, a clock.
//
//   import { figure } from '/lib/type/figures.js';
//   const contours = figure('4', 150);          // from x 0, 700 high in 1000, the line 150 wide; holes go the other way round
//
// A stem comes into a bowl along its tangent, and what would stick out past the head or the foot is cut off level.
import { stroke } from '/lib/series/band.js';
const CAP = 700, O = 9, RAD = Math.PI / 180, area = (c) => c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0), solid = (c) => (area(c) > 0 ? c : [...c].reverse()), hole = (c) => solid(c).reverse();
/** The part of a shape on the side where f is not negative; f is linear. */
function cut(c, f) { const out = []; c.forEach((p, i) => { const q = c[(i + 1) % c.length], a = f(p), b = f(q); if (a >= 0) out.push(p); if ((a >= 0) !== (b >= 0)) { const k = a / (a - b); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } }); return out; }
const under = (y) => ([, v]) => y - v, above = (y) => ([, v]) => v - y;

export function figure(char, w) {
    const h = w / 2, N = 440 + 0.6 * w, M = CAP / 2, at = ({ x, y, a, b }, t) => [x + a * Math.cos(t * RAD), y + b * Math.sin(t * RAD)], ring = (x, y, rx, ry) => ({ x, y, a: rx - h, b: ry - h });
    const round = (e, t0, t1) => { const n = Math.max(6, Math.ceil(Math.abs(t1 - t0) / 3)); return Array.from({ length: n + 1 }, (_, i) => at(e, t0 + (t1 - t0) * i / n)); }, line = (points) => solid(stroke(points, w)[0]), whole = (e) => stroke(Array.from({ length: 120 }, (_, i) => at(e, i * 3)), w, true);
    /** Where a line from p touches the ring, degrees; `side` 1 or -1. */
    const touch = (e, [x, y], side) => { const k = e.a / e.b, u = x - e.x, v = (y - e.y) * k; return (Math.atan2(v, u) + side * Math.acos(Math.min(1, e.a / Math.hypot(u, v)))) / RAD; };
    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const six = () => { const e = ring(N / 2, 238 - O, N / 2, 238), from = [N * 0.74, CAP + 70], t = touch(e, from, 1); return [solid(cut(line([from, at(e, t), ...round(e, t + 3, t + 24)]), under(CAP))), ...whole(e)]; };
    switch (char) {
        case '0': return whole(ring(N / 2, M, N / 2, M + O));
        case '1': return [solid([[150, 0], [150 + w, 0], [150 + w, CAP], [150, CAP], [0, CAP - 120], [0, CAP - 120 - w * 1.1], [150, CAP - w * 1.1]])];
        case '2': { const r = 215 + 0.2 * w, e = ring(N / 2, CAP + O - r, N / 2, r), foot = [h * 1.3, h * 0.6], t = touch(e, foot, 1), d = [at(e, t)[0] - foot[0], at(e, t)[1] - foot[1]], long = Math.hypot(...d), past = [foot[0] - d[0] / long * w, foot[1] - d[1] / long * w]; return [solid(cut(cut(line([...round(e, 166, t > 90 ? t - 360 : t), past]), above(0)), ([x]) => x)), rect(0, 0, N, w)]; }
        case '3': { const s = M + O + h, a = s * 0.49, b = s * 0.51, u = ring(N * 0.48, CAP + O - a, N * 0.47, a), v = ring(N / 2, b - O, N / 2, b), y = v.y + v.b; return [line(round(u, 142, -90)), line(round(v, 90, -142)), rect(N * 0.36, y - h, N * 0.51, y + h)]; }
        case '4': { const s0 = N * 0.76 - h, s1 = s0 + w, foot = 150, T = foot + w * 0.95, p = s0 - 0.06 * w, slope = (CAP - T) / p, wide = w * Math.hypot(slope, 1) / slope, E = N * 1.04, list = [solid([[0, foot], [s0, foot], [s0, 0], [s1, 0], [s1, foot], [E, foot], [E, T], [s1, T], [s1, CAP], [p, CAP], [0, T]])]; if (s0 > wide + 8) list.push(hole([[wide, T], [s0, T], [s0, T + (s0 - wide) * slope]])); return list; }
        case '5': { const e = ring(N / 2 - 4, 234 - O, N / 2, 234), left = h * 0.42, right = left + w; let t = 165, inner; for (; t > 100; t -= 0.5) { const [x, y] = at(e, t), nx = Math.cos(t * RAD) / e.a, ny = Math.sin(t * RAD) / e.b, l = Math.hypot(nx, ny); inner = [x - nx / l * h, y - ny / l * h]; if (inner[0] >= right) break; } return [rect(left, inner[1], right, CAP), rect(left, CAP - w, N * 0.94, CAP), line(round(e, t, -145))]; }
        case '6': return six();
        case '7': { const x0 = N * 0.17; let q = w; for (let i = 0; i < 8; i++) q = w * Math.hypot(N - x0 - q, CAP) / CAP; return [solid([[x0, 0], [x0 + q, 0], [N, CAP], [0, CAP], [0, CAP - w], [x0 + (N - x0 - q) * (CAP - w) / CAP, CAP - w]])]; }
        case '8': { const r = (CAP + 2 * O + w) / 4; return [...whole(ring(N / 2, CAP + O - r, N * 0.46, r)), ...whole(ring(N / 2, r - O, N / 2, r))]; }
        case '9': return six().map((c) => c.map(([x, y]) => [N - x, CAP - y]));
        default: throw new Error(`'${char}' is not a figure`);
    }
}
