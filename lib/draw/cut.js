// cut.js — flat shapes as scissors leave them, as SVG path data: a closed shape through a few places, a strip that swells and thins, a face, a small person.
//
//   import { cut, strip, face, small } from '/lib/draw/cut.js';
//   cut([[0, 0], [40, -30], [80, 0, 1]])                          // round through every place, sharp where the third number is 1
//   strip([[0, 0], [30, 10], [60, 0]], 8)                          // a line 8 wide; [2, 9, 0] widths along it; (u) => width
//   face({ skin: '#d99a6c', shade: '#b87449', nose: 26, look: [0.4, 0], brow: { tilt: 0.3 }, mouth: { curve: 0.5 } }).svg
//   small({ at: [100, 400], tall: 90, coat: '#d5392b', reach: { L: [-20, -80] }, step: 12 })
//
// Nothing has an outline: a shape is told from the next by its colour, a face by the edge of its shadow, which is its own profile. x right, y down.
const f = (v) => +v.toFixed(2);

/** Path data through places [x, y] or [x, y, 1] (a corner). `open` for a line. `full` how far it bulges between them. */
export function cut(places, { open = false, full = 1 } = {}) {
    const n = places.length; if (n < 2) throw new Error(`cut() needs two places or more, and got ${n}`); const p = (i) => (open ? places[Math.min(n - 1, Math.max(0, i))] : places[(i + n) % n]);
    // (As it leaves a place it heads the way from the one before to the one after, a third of the way to the next, never further: so it does not loop between near places.)
    const heads = places.map((q, i) => { if (q[2]) return [0, 0]; const a = p(i - 1), b = p(i + 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; });
    let d = `M${f(places[0][0])} ${f(places[0][1])}`; for (let i = 0; i < (open ? n - 1 : n); i++) { const a = p(i), b = p(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.36 * full, u = heads[i], v = heads[(i + 1) % n]; d += `C${f(a[0] + u[0] * l)} ${f(a[1] + u[1] * l)} ${f(b[0] - v[0] * l)} ${f(b[1] - v[1] * l)} ${f(b[0])} ${f(b[1])}`; }
    return d + (open ? '' : 'Z');
}

/** The same way as cut() goes, as places close together. */
export function along(places, step = 4) {
    const out = [], n = places.length, p = (i) => places[Math.min(n - 1, Math.max(0, i))]; const head = (i) => { if (places[i][2]) return [0, 0]; const a = p(i - 1), b = p(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    for (let i = 0; i < n - 1; i++) { const a = p(i), b = p(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = head(i), v = head(i + 1), k = l * 0.36, m = Math.max(2, Math.ceil(l / step)); for (let j = i ? 1 : 0; j <= m; j++) { const t = j / m, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; out.push([0, 1].map((e) => w[0] * a[e] + w[1] * (a[e] + u[e] * k) + w[2] * (b[e] - v[e] * k) + w[3] * b[e])); } }
    return out;
}

/** A strip along places: `width` a number, a list of widths from end to end, or (u 0..1) => width. Ends are round unless `flat`. */
export function strip(places, width = 6, { flat = false } = {}) {
    const pts = along(places), n = pts.length, at = [0]; for (let i = 1; i < n; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const all = at[n - 1] || 1;
    const w = typeof width === 'function' ? width : Array.isArray(width) ? (u) => { const x = u * (width.length - 1), i = Math.min(width.length - 2, Math.floor(x)), t = x - i, s = t * t * (3 - 2 * t); return width[i] + (width[i + 1] - width[i]) * s; } : () => width;
    const L = [], R = [], way = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    pts.forEach(([x, y], i) => { const [dx, dy] = way(i), h = w(at[i] / all) / 2; L.push([x - dy * h, y + dx * h]); R.push([x + dy * h, y - dx * h]); }); const cap = (i, r) => (flat || r < 0.3 ? 'L' : `A${f(r)} ${f(r)} 0 0 0 `), line = (list) => list.map((q) => `${f(q[0])} ${f(q[1])}`).join('L');
    R.reverse(); return `M${line(L)}${cap(n - 1, w(1) / 2)}${line(R)}${cap(0, w(0) / 2)}${f(L[0][0])} ${f(L[0][1])}Z`;
}
export const disc = (x, y, r, ry = r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(ry)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(ry)} 0 1 0 ${f(-2 * r)} 0Z`;
/** Shapes in one colour, each a path of its own: in one path, two that overlap and go round opposite ways would cut a hole in each other. */
export const paint = (fill, ...d) => d.flat().map((one) => `<path fill="${fill}" d="${one}"/>`).join('');
export const put = (inner, { x = 0, y = 0, turn = 0, scale = 1, flip = false } = {}) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)}) scale(${flip ? -scale : scale} ${scale})">${inner}</g>`;

let clips = 0;
/** `inner` only where `d` is. */
export const within = (d, inner) => { const id = `cut${++clips}`; return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`; };

/** A face lit from one side, 0, 0 between brow and chin. `wide` and `tall` are half of it; `lit` -1 from our left, 1 from our right. The edge of the shadow is the profile: `nose` how far it comes, `hook`, `lip`, `chinOut`.
 *  `eyes` { open 0..1, big, apart, lid }, `look` [-1..1, -1..1], `brow` { up, tilt (1 angry, -1 sorry), thick, long, one: [L, R] raised apart }, `mouth` { curve, open 0..1, wide, lips, y, teeth } or null for none (a beard), `cheeks` a colour. Gives { svg, outline, at(u, v) }. */
export function face({ skin, shade, ink = '#1d2433', white = '#fbf6ea', iris = ink, wide: w = 68, tall: h = 96, jaw = 1, chin = 1, brows = ink, nose = 24, hook = 0, tip = 0.28, lip = 5, chinOut = 5, lit = -1, look = [0, 0], eyes = {}, brow = {}, mouth = {}, cheeks = null, shadow = 1 } = {}) {
    const side = [[w * 0.62, -h * 0.86], [w * 0.98, -h * 0.4], [w, h * 0.08], [w * 0.88 * jaw, h * 0.52], [w * 0.5 * chin, h * 0.9]], outline = cut([[0, -h], ...side, [0, h], ...side.map(([x, y]) => [-x, y]).reverse()]), s = -lit;
    // The profile: forehead, the notch at the eyes, the nose, the lips, the chin.
    const line = [[0, -h * 1.1], [5, -h * 0.55], [7, -h * 0.24], [1, -h * 0.1], [nose * 0.62 + hook * 9, h * (tip - 0.16)], [nose, h * tip, 1], [nose * 0.3, h * (tip + 0.075)], [3, h * (tip + 0.1)], [lip, h * 0.49], [0, h * 0.545], [lip * 1.1, h * 0.62], [-1, h * 0.7], [chinOut, h * 0.84], [0, h * 1.1]].map(([x, y, c]) => [x * s, y, c]);
    const dark = cut([...line, [w * 1.6 * s, h * 1.1, 1], [w * 1.6 * s, -h * 1.1, 1]].map((q, i, all) => (i === 0 || i === line.length - 1 ? [q[0], q[1], 1] : q))); let svg = paint(skin, outline) + (shadow ? within(outline, paint(shade, dark)) : ''); 
    // (On the side the nose comes to, the cheek is behind it.)
    if (cheeks) svg += paint(cheeks, disc(-s * w * 0.56, h * 0.3, w * 0.2)) + within(outline, within(dark, paint(cheeks, disc(s * w * 0.56, h * 0.3, w * 0.2))));
    // Eyes: an almond, what looks out of it, and the lid as one swelling line.
    const { open = 0.7, big = 1, apart = 0.46, lid = 1, y: ey = -0.06, slant = 0 } = eyes, two = (v, i) => (Array.isArray(v) ? v[i] : v), a = w * 0.25 * big;
    for (const [i, k] of [[0, -1], [1, 1]]) { const x = k * w * apart, y = h * ey, o = two(open, i), up = a * 0.95 * o, low = a * 0.62 * o, sl = slant * a * 0.4; if (o > 0.08) { const eye = cut([[x - k * a, y + sl + 2, 1], [x - k * a * 0.1, y - up], [x + k * a * 1.08, y - sl, 1], [x + k * a * 0.1, y + low]]); svg += paint(white, eye) + within(eye, paint(iris, disc(x + look[0] * a * 0.55, y - up * 0.12 + look[1] * a * 0.4, a * 0.5))); }
        svg += paint(ink, o > 0.08 ? strip([[x - k * a * 1.02, y + sl + 2], [x - k * a * 0.1, y - up - 1], [x + k * a * 1.2, y - sl - 1]], [2, 5.4 * lid, 3 * lid]) : strip([[x - k * a, y], [x, y + a * (o < 0 ? -0.34 : 0.34)], [x + k * a * 1.1, y - 1]], [2, 5 * lid, 2.5]));
        const { up: bu = 0, tilt = 0, thick = 9, long = 1.25, one = null, bend = 0.3 } = brow, r = (one ? one[i] : 0) + bu, by = y - a * 0.95 * 0.7 - 15 - r * 12; if (thick) svg += paint(brows, strip([[x - k * a * long, by + tilt * 9], [x, by - bend * 14 + tilt * 1], [x + k * a * long * 1.05, by - tilt * 8 + bend * 8]], [thick * 0.8, thick, thick * 0.3])); }
    if (mouth) { const { curve = 0.2, open: mo = 0, wide: mw = 0.4, lips = '#a8322a', y: my = 0.55, teeth = false, side: ms = 0, full = 1 } = mouth, m = w * mw, y = h * my, e = -curve * 12;
    if (mo > 0.05) { const deep = h * 0.3 * mo, hole = cut([[-m, y + e, 1], [0, y - 4 * full - deep * 0.12 + curve * 4], [m, y + e, 1], [m * 0.62, y + deep * 0.72], [0, y + deep], [-m * 0.62, y + deep * 0.72]]); svg += paint('#5a1a20', hole) + within(hole, (teeth ? paint(white, `M${-m} ${y - 30}h${2 * m}v${30 + deep * 0.16 + 3 + curve * 4}h${-2 * m}Z`) : '') + paint(lips, disc(0, y + deep * 1.05, m * 0.6, deep * 0.42))); }
    else svg += paint(lips, cut([[-m, y + e + ms * 5, 1], [-m * 0.34, y - 5 * full + curve * 3], [0, y - 2.6 * full + curve * 4], [m * 0.34, y - 5 * full + curve * 3], [m, y + e - ms * 5, 1], [0, y + 9 * full + curve * 5]])) + paint(ink, strip([[-m * 1.04, y + e + ms * 5], [0, y + 1 + curve * 5], [m * 1.04, y + e - ms * 5]], [1.6, 2.8, 1.6])); }
    return { svg, outline, wide: w, tall: h, at: (u, v) => [u * w, v * h] };
}

/** A hand, its wrist at 0, 0, fingers up, the thumb to our left (`flip` for the other): `curl` 0 flat, 1 a fist, or one for each finger from the forefinger on; `point`: the forefinger stays out. `spread` and `thumb` are 1 as they are; x, y, turn, scale as put() takes them. */
export function hand({ skin, shade, curl = 0, spread = 1, thumb = 1, point = false, ...where } = {}) {
    const bent = (i) => (point && i === 0 ? 0 : Array.isArray(curl) ? curl[i] : curl), out = [0, 1, 2, 3].filter((i) => bent(i) < 0.3);
    if (out.length === 1 && out[0] === 1) throw new Error('hand(): the middle finger alone is an insult; to point, use `point: true` (the forefinger)');
    const palm = paint(skin, cut([[-15, 8], [-20, -20], [-17, -40], [17, -40], [19, -18], [14, 8]])), thumbs = paint(skin, strip([[-13, -8], [-26 * thumb, -22], [-30 * thumb, -40]], [13, 11, 9]));
    return put(palm + [34, 40, 38, 30].map((l, i) => { const x = -14.5 + i * 9.8, c = bent(i), t = (i - 1.5) * 5 * spread * (1 - c); return paint(i % 2 ? shade : skin, strip([[x, -34], [x + t * 0.5, -40 - l * 0.5 * (1 - c * 0.8)], [x + t, -40 - l * (1 - c)]], [10.5, 10, 8.5])); }).join('') + thumbs, where);
}

/** A person as small as a thumb nail: a coat, two legs, a head. `at` the ground between the feet; `reach` { L, R } hands from `at`; `step` how far the feet are apart; `lean` px; `look` -1, 0, 1; `hat` and `hair` colours; `sits` a height to sit at. */
export function small({ at: [x, y] = [0, 0], tall: t = 80, coat = '#d5392b', legs = '#1d2433', skin = '#f0c3a0', hair = '#1d2433', hat = null, reach = {}, step = 0.1, lean = 0, look = 0, skirt = 0, feet = null, bald = false } = {}) {
    const u = t / 100, hip = [x + lean * 0.35, y - 44 * u], neck = [x + lean, y - 78 * u], head = [x + lean * 1.15 + look * 2 * u, y - 89 * u], arm = 4.6 * 2 * u; let s = ''; const F = feet ?? { L: [-step * t * 0.5, 0], R: [step * t * 0.5, 0] };
    const joint = (a, b, long, way) => { const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), long * 1.999) || 1, h = Math.sqrt(Math.max(0, long * long - d * d / 4)), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(dx, dy) || 1; return [m[0] - dy / l * h * way, m[1] + dx / l * h * way]; };
    for (const [k, i] of [['L', -1], ['R', 1]]) { const foot = [x + F[k][0], y + F[k][1] - 3 * u], from = [hip[0] + i * 4.6 * u, hip[1] - 4 * u], knee = joint(from, foot, 23 * u, look ? -look : -i); s += paint(legs, strip([from, knee, foot], [9 * u, 8 * u, 6.4 * u]), strip([foot, [foot[0] + (look || i) * 8 * u, foot[1] + 1 * u]], 6 * u)); }
    const w = (10.5 + skirt * 7) * u; const body = paint(coat, cut([[neck[0] - 6 * u, neck[1], 1], [neck[0] + 6 * u, neck[1], 1], [neck[0] + 10.5 * u, neck[1] + 7 * u], [hip[0] + w, hip[1] + (4 + 14 * skirt) * u, 1], [hip[0] - w, hip[1] + (4 + 14 * skirt) * u, 1], [neck[0] - 10.5 * u, neck[1] + 7 * u]]));
    s += body; for (const [k, i] of [['L', -1], ['R', 1]]) { const from = [neck[0] + i * 8 * u, neck[1] + 6 * u], to = reach[k] ? [x + reach[k][0], y + reach[k][1]] : [from[0] + i * 5 * u, from[1] + 34 * u], el = joint(from, to, 18.5 * u, i); s += paint(coat, strip([from, el, to], [arm, arm * 0.92, arm * 0.8])) + paint(skin, disc(to[0], to[1], 3.9 * u)); }
    s += paint(skin, strip([[neck[0], neck[1] + 2 * u], head], 6 * u), disc(head[0], head[1], 8.6 * u, 9.6 * u)); if (!bald) s += paint(hair, cut([[head[0] - 9.3 * u, head[1] + 1 * u, 1], [head[0] - 7.6 * u, head[1] - 8 * u], [head[0], head[1] - 11.4 * u], [head[0] + 7.6 * u, head[1] - 8 * u], [head[0] + 9.3 * u, head[1] + 1 * u, 1], [head[0] + look * 4 * u, head[1] - 4.5 * u]]));
    if (hat) s += paint(hat, strip([[head[0] - 13 * u, head[1] - 5 * u], [head[0] + 13 * u, head[1] - 5 * u]], 3.4 * u), cut([[head[0] - 8.6 * u, head[1] - 5 * u, 1], [head[0] - 7 * u, head[1] - 15 * u], [head[0] + 7 * u, head[1] - 15 * u], [head[0] + 8.6 * u, head[1] - 5 * u, 1]])); return s;
}
