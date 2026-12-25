// engrave.js — a form shaded as an engraver does it: by lines that follow it and swell where it is dark.
//
//   import { engrave, turned, leaf, pathOf } from '/lib/draw/engrave.js';
//   const d = engrave({ at: (u, v) => [x, y], tone: (u, v) => 0.4, lines: 60 });          // for <path d> or new Path2D(d)
//   const pear = turned({ profile: [[0, 0], [0.6, 40], [1, 0]], long: 120, light: [-0.6, -0.5, 0.6] });
//   pear.outline; engrave({ ...pear, lines: 50 });
//
// `at(u, v)` is a surface as it is seen: lines run along u, 0 to 1, and v goes from one to the next. `tone` is how much of
// the paper is covered there, 0 to 1, and is kept whatever the distance between the lines comes to, so a side
// that turns away and draws them together is no darker for it. What is lighter than a line can be drawn is left white.

const f = (v) => Math.round(v * 100) / 100;
export const pathOf = (points, close = true) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('') + (close ? 'Z' : '');

/** `lines` how many, `steps` places along each; `thin` the least width drawn and `most` the greatest share covered; `shake` px a hand strays. */
export function engrave({ at, tone, lines = 40, steps = 60, thin = 0.16, most = 0.86, shake = 0, seed = 1, from = 0, to = 1 }) {
    let d = ''; const dv = (to - from) / lines, rough = (n) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s) - 0.5; };
    for (let k = 0; k < lines; k++) {
        const v = from + (k + 0.5) * dv, sides = [[], []], stray = shake * rough(k) * 2, close = () => { if (sides[0].length > 2) d += pathOf([...sides[0], ...sides[1].reverse()]); sides[0] = []; sides[1] = []; };
        for (let i = 0; i <= steps; i++) {
            const u = i / steps, p = at(u, v), a = at(u, v - dv / 2), b = at(u, v + dv / 2), q = at(Math.min(1, u + 0.004), v), o = at(Math.max(0, u - 0.004), v), tx = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
            const room = Math.abs((b[0] - a[0]) * nx + (b[1] - a[1]) * ny), wide = Math.min(most, Math.max(0, tone(u, v))) * room;
            if (wide < thin) { if (sides[0].length) { sides[0].push(p); close(); } continue; }
            if (!sides[0].length && i) { sides[0].push(at((i - 0.6) / steps, v)); }
            const s = stray * Math.sin(u * 5 + k); sides[0].push([p[0] + nx * (wide / 2 + s), p[1] + ny * (wide / 2 + s)]); sides[1].push([p[0] - nx * (wide / 2 - s), p[1] - ny * (wide / 2 - s)]);
        }
        close();
    }
    return d;
}

/** A smooth curve through points, at 0 to 1 by their first number. */
export function through(points) {
    const n = points.length, slope = points.map((_, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
    return (t) => { let i = 0; while (i < n - 2 && t > points[i + 1][0]) i++; const [a, b] = [points[i], points[i + 1]], h = b[0] - a[0], s = Math.min(1, Math.max(0, (t - a[0]) / h)), s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * a[1] + (s3 - 2 * s2 + s) * h * slope[i] + (-2 * s3 + 3 * s2) * b[1] + (s3 - s2) * h * slope[i + 1]; };
}

/**
 * Something round about an axis: a fruit, a bottle, a chess piece. `profile` is [how far down it (0 to 1), how far out]; drawn `long` high about
 * x 0 from y 0, `lean` radians to the side, seen a little from above (`sag`). Returns { at, tone, outline }: `light` is where light comes
 * from (left, up, toward us, as signs), `dark` how dark the far side gets, `back` the light the ground throws back into the shade, `soft`
 * how soon it darkens away from the light: 0.8 leaves a wide white, 1.6 hardly any, as for something brown.
 */
export function turned({ profile, long, lean = 0, sag = 0.22, light = [-0.55, -0.55, 0.63], dark = 0.95, back = 0.25, soft = 0.8, x = 0, y = 0, scale = 1 }) {
    // Its ends are round: the profile goes by an angle, not straight down.
    const out = through(profile), radius = (t) => Math.max(0, out(t)), [ls, lc] = [Math.sin(lean), Math.cos(lean)], put = (px, py) => [x + scale * (px * lc - py * ls), y + scale * (px * ls + py * lc)];
    const L = Math.hypot(...light), to = light.map((q) => q / L), normal = (u, t) => { const a = (u - 0.5) * Math.PI, s = (radius(Math.min(1, t + 0.01)) - radius(Math.max(0, t - 0.01))) / (long * 0.02), n = [Math.sin(a), -s, Math.cos(a)], l = Math.hypot(...n); return n.map((q) => q / l); };
    const at = (u, t) => { const a = (u - 0.5) * Math.PI, r = radius(t); return put(Math.sin(a) * r, t * long + Math.cos(a) * r * sag * (0.35 + 0.65 * t)); };
    const tone = (u, t) => { const [a, b, c] = normal(u, t), lit = a * to[0] + b * to[1] + c * to[2], shade = lit > 0 ? 1 - lit ** soft : 1, thrown = Math.max(0, a * -to[0]) ** 2 * back + (1 - c) ** 3 * back * 0.5; return Math.max(0, shade * dark - thrown - 0.06); };
    // Closer together at the ends, where it turns.
    const side = (s) => Array.from({ length: 121 }, (_, i) => { const t = 0.5 - 0.5 * Math.cos(i / 120 * Math.PI); return put(s * radius(t), t * long); }); return { at, tone, outline: [...side(1), ...side(-1).reverse()], put, normal };
}

/**
 * A leaf from (x, y), `turn` radians from pointing right, `long` and `wide`, bent by `curl`. { outline, spine, halves: [two surfaces for
 * engrave(), one darker], veins: [lines as points] }.
 */
export function leaf({ x = 0, y = 0, turn = 0, long = 60, wide = 24, curl = 0.4, dark = 0.55, light = 0.22, veins = 6, teeth = 0 }) {
    const spine = (t) => { const a = turn + curl * (t - 0.3), k = long * t; return [x + Math.cos(a) * k, y + Math.sin(a) * k]; }, half = (t) => wide / 2 * Math.sin(Math.PI * Math.min(1, t) ** 0.8) ** 0.9 * (1 + (teeth ? teeth * (((t * 22) % 1) - 0.5) : 0));
    const across = (t, s) => { const a = spine(Math.max(0, t - 0.01)), b = spine(Math.min(1, t + 0.01)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, p = spine(t), w = half(t) * s; return [p[0] - (b[1] - a[1]) / l * w, p[1] + (b[0] - a[0]) / l * w]; };
    const row = (s) => Array.from({ length: 41 }, (_, i) => across(i / 40, s));
    // Its shade runs out from the spine, forward, as its veins do.
    const surface = (s, d) => ({ at: (u, v) => across(Math.min(1, v * 0.98 + u * 0.16 * (1 - v)), s * u), tone: (u, v) => d * (1.1 - 0.75 * u) * (0.55 + 0.45 * Math.abs(Math.sin(v * veins * Math.PI))) });
    return { spine: Array.from({ length: 31 }, (_, i) => spine(i / 30)), outline: [...row(1), ...row(-1).reverse()], halves: [surface(1, dark), surface(-1, light)], veins: Array.from({ length: veins }, (_, k) => [1, -1].map((s) => { const v = (k + 0.6) / (veins + 0.6); return Array.from({ length: 9 }, (_, i) => across(Math.min(1, v + i / 8 * 0.15 * (1 - v)), s * i / 8 * 0.9)); })).flat() };
}
