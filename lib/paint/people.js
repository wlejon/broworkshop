// people.js — hands, arms and folds for painted people, in the round (solid.js), in heads: a grown person is about
// seven and a half high, a hand three quarters of one from wrist to finger end.
//
//   const elbow = reach(shoulder, wrist, [1.45, 1.15], [1, 0.4, 0]);
//   const right = handAt(hand({ side: 1, pose: 'hold' }), wrist, { along: [-0.5, 0.8, 0.2], back: [0.6, 0, 0.8] });
//   const s = solid([...arm(shoulder, elbow, wrist, { name: 'sleeve' }), ...right.parts], { at, scale: 90 });
//   paintParts(p, s, { sleeve: CLOTH, skin: SKIN }, { light });
//   paintHand(p, s, right, { skin: SKIN, light });
//   bendFolds(p, s, 'sleeve', [shoulder, elbow, wrist], { thick: 0.25, tones: CLOTH, light });
import { aimed, ball, block, carried, limb, reach } from '/lib/paint/solid.js';
import { between } from '/lib/paint/palette.js';
import { chance } from '/lib/draw/line.js';

/** How a hand is held: how far each finger bends (index to little, 0 straight, 1 shut) and how far the thumb stands off. */
export const HANDS = {
    open: { curl: [0.05, 0.03, 0.06, 0.1], thumb: 0.9, spread: 0.5 },
    rest: { curl: [0.22, 0.28, 0.34, 0.4], thumb: 0.3, spread: 0.02 },
    hang: { curl: [0.4, 0.48, 0.55, 0.62], thumb: 0.1, spread: 0 },
    hold: { curl: [0.55, 0.6, 0.62, 0.66], thumb: 0.25, spread: 0.05 },
    fist: { curl: [0.95, 1, 1, 1], thumb: 0, spread: 0 },
    pinch: { curl: [0.5, 0.52, 0.6, 0.7], thumb: 'index', spread: 0.1 },
    bow: { curl: [0.42, 0.5, 0.46, 0.34], thumb: 'middle', spread: 0.25 },
    point: { curl: [0.04, 0.85, 0.95, 1], thumb: 0.1, spread: 0 },
    press: { curl: [0.5, 0.36, 0.5, 0.42], thumb: 0.7, spread: 0.35 },
};

/**
 * A hand: wrist at [0, 0, 0], fingers down, its back toward us; one long from wrist to the middle finger's end. `side` 1
 * has the thumb to our right as it hangs so (a right hand), -1 a left. `slim` is how thick fingers are; `old` 0 to 1 brings out the knuckles,
 * `stub` how much of the forearm comes with it.
 */
export function hand({ side = 1, pose = 'rest', curl = null, spread = null, thumb = null, slim = 1, old = 0, stub = 0.3, name = side > 0 ? 'skin right hand' : 'skin left hand' } = {}) {
    const held = HANDS[pose];
    if (!held) throw new TypeError(`no hand '${pose}'; there are ${Object.keys(HANDS).join(', ')}`);
    const bends = curl ?? held.curl, wide = spread ?? held.spread, off = thumb ?? held.thumb, on = (blend) => ({ name, blend });
    const fingers = [[0.15, 0.49, 0.41], [0.05, 0.52, 0.47], [-0.05, 0.505, 0.44], [-0.142, 0.465, 0.34]].map(([x, y, long], i) => {
        const pts = [[side * x, y, 0]], fan = side * (1.4 - i) * 0.17 * wide;
        let a = 0;
        for (const [part, turn] of [[0.46, 1.25], [0.3, 1.65], [0.24, 1.05]]) { a += bends[i] * turn; const q = pts[pts.length - 1], l = long * part; pts.push([q[0] + Math.sin(fan) * l * Math.cos(a * 0.5), q[1] + Math.cos(a) * l, q[2] - Math.sin(a) * l]); }
        return pts;
    });
    const root = [side * 0.13, 0.1, -0.05], touch = off === 'index' ? fingers[0][3] : off === 'middle' ? fingers[1][2] : null, out = touch ? 0.3 : off, seg = [0.21, 0.17, 0.13];
    const mid = [root[0] + side * seg[0] * (0.45 + 0.45 * out), root[1] + seg[0] * (0.85 - 0.3 * out), root[2] - 0.05];
    const tip = touch ? [touch[0] + side * 0.01, touch[1] - 0.02, touch[2] - 0.06] : [mid[0] + side * 0.29 * (0.25 + 0.6 * out - 0.7 * bends[0] * (out < 0.2 ? 1 : 0)), mid[1] + 0.29 * (0.95 - 0.35 * out), mid[2] - 0.05 - 0.12 * bends[0]];
    const knee = reach(mid, tip, [0.17, 0.14], [side, 0, 0.4]), r = [0.058, 0.061, 0.058, 0.052].map((v) => v * slim);
    const parts = [
        // (A wrist is broader than it is deep, and goes over into the palm.)
        ...[-1, 1].map((e) => limb([[e * 0.04, -stub, 0, 0.1], [e * 0.045, 0.06, 0, 0.085]], on(0.05))),
        ball([0, 0.27, 0], [0.195, 0.265, 0.078], on(0.09)),
        limb([[side * 0.15, 0.46, 0.012, 0.05], [side * 0.04, 0.485, 0.02, 0.052], [-side * 0.06, 0.47, 0.014, 0.05], [-side * 0.142, 0.43, 0, 0.045]], on(0.03)),
        ball([side * 0.115, 0.19, -0.055], [0.08, 0.16, 0.066], on(0.05)),
        ...fingers.map((f, i) => limb(f.map((q, k) => [...q, r[i] * (1 - 0.04 * k)]), on(0.012))),
        ...(old > 0 ? fingers.flatMap((f, i) => [ball(f[0], r[i] * (1.02 + 0.1 * old), on(0.04)), ball(f[1], r[i] * (1 + 0.1 * old), on(0.02))]) : []),
        limb([[...root, 0.068], [...mid, 0.057 * slim], [...knee, 0.056 * slim], [...tip, 0.053 * slim]], on(0.025)),
    ];
    return { parts, to: (q) => q.slice(0, 3), size: 1, side, fingers, thumb: [root, mid, knee, tip], r, old, name };
}
/** A hand put at a wrist: `along` the way its fingers go, `back` the way its back faces, `size` its length in heads. */
export const handAt = (h, wrist, { along = [0, 1, 0], back = [0, 0, 1], size = 0.75 } = {}) => carried(h, { way: aimed(along, back), to: wrist, scale: size });

/** An arm in three places, `thick` at the shoulder, elbow and wrist, in heads. Loose cloth is thicker and hangs a little at the elbow. */
export const arm = (shoulder, elbow, wrist, { name = 'sleeve', thick = [0.33, 0.25, 0.17], hang = 0, blend = 0.1 } = {}) => [
    limb([[...shoulder, thick[0]], [...elbow, thick[1]], [...wrist, thick[2]]], { name, blend }),
    ...(hang ? [ball([(elbow[0] + wrist[0]) / 2, (elbow[1] + wrist[1]) / 2 + hang * 0.6, (elbow[2] + wrist[2]) / 2], [thick[1] * 0.9, thick[1] * 0.8 + hang, thick[1] * 0.9], { name, blend: blend * 1.5 })] : []),
];
/**
 * A trunk from the shoulders [right, down, toward us] each to the hips, `build` about 1: the slope from the neck to each shoulder,
 * chest, waist and seat grown together. `neckline` above 0 opens it in a narrow V down to so far below the
 * shoulders, and shows the chest in it, named 'skin throat' (`skin` for another word), which is in the chin's shade.
 */
export function trunk(left, right, hips, { name = 'coat', build = 1, waist = 1, blend = 0.25, neckline = 0, skin = 'skin' } = {}) {
    const mid = [0, 1, 2].map((i) => (left[i] + right[i]) / 2), at = (t, dz = 0) => [mid[0] + (hips[0] - mid[0]) * t, mid[1] + (hips[1] - mid[1]) * t, mid[2] + (hips[2] - mid[2]) * t + dz], yaw = Math.atan2(-(right[2] - left[2]), right[0] - left[0]), half = Math.hypot(right[0] - left[0], right[2] - left[2]) / 2;
    const slope = (r) => limb([[...left, r], ...[0.5, 0, 0.5].map((t, i) => { const end = i ? right : left; return [mid[0] + (end[0] - mid[0]) * t, mid[1] + (end[1] - mid[1]) * t - (t ? 0.09 : 0.17) * build, mid[2] + (end[2] - mid[2]) * t - 0.04, r * (t ? 0.93 : 0.8)]; }), [...right, r]], { name, blend: blend * 0.6 });
    // A wedge out of the cloth in front: as wide as two fingers' breadth at each side above, and nothing at its foot.
    const vee = () => ({ ...block([0, 0, 0], [1, 1, 1], { name, cut: true, blend: 0.015 }), at: Array.from({ length: 8 }, (_, i) => { const w = (i & 1 ? 1 : -1) * (i & 2 ? 0.01 : 0.14 * build), [x, z] = front(i & 4 ? 0.95 * build : 0.02); return [x + cs * w, i & 2 ? mid[1] + neckline : mid[1] - 0.42, z - sn * w]; }) });
    const cs = Math.cos(yaw), sn = Math.sin(yaw), front = (d) => [mid[0] + sn * d, mid[2] + cs * d];
    return [
        ...(neckline ? [ball(at(0.22), [0.34 * build, 0.62, 0.4 * build], { name: `${skin} throat`, blend: 0.12, turn: [yaw, 0, 0] }), limb([[mid[0], mid[1] - 0.17, mid[2] - 0.04, 0.15 * build], [mid[0], mid[1] + 0.2, mid[2], 0.17 * build]], { name: `${skin} throat`, blend: 0.12 })] : []),
        slope(0.24 * build),
        ball(at(0.32), [Math.max(0.55, half * 0.92) * build, 0.95, 0.5 * build], { name, blend, turn: [yaw, 0, 0] }),
        ball(at(0.68), [0.62 * build * waist, 0.75, 0.46 * build * waist], { name, blend, turn: [yaw, 0, 0] }),
        ball(at(1), [0.75 * build, 0.6, 0.55 * build], { name, blend, turn: [yaw, 0, 0] }),
        ...(neckline ? [vee()] : []),
    ];
}
/**
 * A collar round a neck at `neck` (its place, about 0.72 of a head under the middle of the head): 'round' a band, 'high' a rolled one,
 * 'shirt' two points that lie on the chest. `wide` is how far it stands from the neck's middle.
 */
export function collar([x, y, z], { kind = 'round', wide = 0.2, name = 'collar', turn = 0 } = {}) {
    const c = Math.cos(turn), s = Math.sin(turn), at = ([u, v, w]) => [x + c * u + s * w, y + v, z - s * u + c * w];
    if (kind === 'shirt') return [-1, 1].map((e) => limb([[0, -0.1, -wide], [e * wide * 0.85, -0.07, -wide * 0.4], [e * wide * 0.95, 0.02, wide * 0.5], [e * wide * 0.4, 0.14, wide * 1.3], [e * wide * 0.8, 0.26, wide * 1.4]].map((q, i) => [...at(q), i > 3 ? 0.03 : 0.055]), { name, blend: 0.03 }));
    const r = kind === 'high' ? 0.085 : 0.045;
    return [limb(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [...at([Math.sin(a) * wide, 0.07 * Math.cos(a), Math.cos(a) * wide * 1.05]), r]; }), { name, blend: 0.03 })];
}
export { reach };

/**
 * What modelling leaves out of a hand: the shade between its fingers, the plane of its knuckles, its nails.
 * A hand under 40 px has the shade beside its thumb, the light on its knuckles and the ends of its fingers; under 16 it is left as the mass it is.
 */
export function paintHand(p, s, h, { skin, light = [-0.55, -0.6, 0.6], nails = null, ...o } = {}) {
    const H = h.size * s.scale, on = { brush: 'round', manner: 'press and lift', ...o }, L = Math.hypot(...light);
    if (H < 16) return null;
    const place = (q) => s.place(h.to(q)).slice(0, 2), seen = (q, slack) => s.sees(h.to(q), slack * h.size) && s.on(...place(q)) === h.name, z = h.to([0, 0, 1])[2] - h.to([0, 0, 0])[2] > 0 ? 1 : -1;
    if (H < 40) return p.passage('hand', () => {
        const put = (l, paint, size) => { const q = l.filter((v) => seen(v, 0.14)).map(place); if (q.length > 1) p.brush(q, paint, { ...on, manner: 'draw evenly', size: Math.max(1.6, size * H), load: 0.8 }); }, off = ([x, y, d], r) => [x, y, d + r * z];
        put([h.thumb[0], h.thumb[1], h.thumb[2]].map((q, i) => off([q[0] - h.side * 0.06, q[1] + 0.03 * i, q[2]], 0.05)), skin[1], 0.075);
        for (const k of [1, 2]) put(h.fingers.map((f, i) => off(f[k], h.r[i])), k === 1 ? between([skin[2], skin[3]], 0.7) : between([skin[2], skin[1]], 0.8), 0.09);
        put([h.fingers[1][1], h.fingers[1][2], h.fingers[1][3]].map((q) => off(q, 0.05)), skin[1], 0.05);
    });
    return p.passage('hand', () => {
        for (let i = 0; i < 3; i++) {
            // (Between the fingers only, never up the back of the hand.)
            const a = h.fingers[i], b = h.fingers[i + 1], gap = a.map((q, k) => q.map((v, e) => (v + b[k][e]) / 2 + (e === 2 ? h.r[i] * 0.4 * z : 0))), l = [gap[1], gap[2], gap[3]].filter((q) => seen(q, 0.12)).map(place);
            if (l.length > 1) p.brush(l, skin[1], { ...on, size: Math.max(1.2, 0.02 * H) });
        }
        const root = h.thumb, crease = [[root[1][0] - h.side * 0.05, root[1][1] + 0.02, 0.02 * z], [root[1][0] - h.side * 0.035, root[1][1] + 0.11, 0]].filter((q) => seen(q, 0.12)).map(place);
        if (crease.length > 1) p.brush(crease, skin[1], { ...on, size: Math.max(1.5, 0.035 * H) });
        // The knuckles are one plane that has the light, from the first finger to the last, and not four beads.
        const row = z > 0 ? h.fingers.map((f, i) => [f[0][0], f[0][1], f[0][2] + h.r[i]]).filter((q) => seen(q, 0.06)).map(place) : [], n = row.length > 2 ? s.facing(h.name)(...row[1]) : null;
        if (n && (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / L > 0.45) p.brush(row, between([skin[2], skin[3]], 0.85), { ...on, size: Math.max(2, 0.08 * H), load: 0.45 });
        h.fingers.forEach((f, i) => {
            const t = f[3], a = f[2], tip = [t[0] * 0.75 + a[0] * 0.25, t[1] * 0.75 + a[1] * 0.25, t[2] * 0.75 + a[2] * 0.25 + h.r[i] * 0.6 * z];
            if (H > 90 && z > 0 && seen(tip, 0.04)) p.brush([place(tip), place([t[0], t[1], t[2] + h.r[i] * 0.4])], nails ?? between([skin[2], skin[3]], 0.8), { ...on, size: 0.045 * H, load: 0.6 });
        });
    });
}

/**
 * One fold along a line: a soft half tone, its shade side, and its lit side. Each is a step from the tone the cloth has just
 * there, in its own light or shadow, and so never a black line on a light sleeve.
 */
function crease(p, s, name, run, w, { tones, light, manner, deep = 1, ...o }) {
    if (run.length < 3) return;
    const mid = run[run.length >> 1], n = s.facing(name)(...mid);
    if (!n) return;
    const L = Math.hypot(...light), t = Math.min(1, Math.max(0, (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / L * 0.62 + 0.38)) * (1 - 0.75 * s.shadow(light)(...mid)), shade = (by) => between(tones, Math.max(Math.min(t, 0.24), t - by * deep));
    const a = run[0], b = run[run.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, side = Math.sign(nx * light[0] + ny * light[1]) || 1;
    const beside = (by, share) => run.slice(0, Math.max(3, Math.ceil(run.length * share))).map(([u, v, k = 1]) => [u + nx * side * w * by, v + ny * side * w * by, k]).filter(([u, v]) => s.on(u, v) === name), put = (line, paint, more) => { if (line.length > 2) p.brush(line, paint, { brush: 'round', manner, ...o, ...more }); };
    // (The wall of a fold that is toward the light is the one in shade: there it is hard, and the other way it goes off softly.)
    put(beside(-0.25, 1), shade(0.1), { size: w * 1.6, load: 0.6 });
    put(beside(0.2, 0.8), shade(0.21), { size: w * 0.7, load: 0.8 });
    put(beside(-1.05, 0.75), between(tones, Math.min(0.92, t + 0.09)), { size: w * 0.8, load: 0.5 });
}

/**
 * Folds of cloth, which go from where it is held (`from`, a place, or a line of them where it is gathered) `toward` a way
 * (radians on the page), opening by `spread` and hanging as they go: no two of a length, nor evenly apart. Each runs out to
 * nothing, or with `widen` grows from where it is gathered to the hem, as a skirt's do. `tones` are the cloth's five. On a chest
 * or a back, where nothing bends, two or three are enough: from the armpit toward the other hip.
 */
export function folds(p, s, name, from, { toward = 1.57, spread = 0.4, n = 3, length = 90, size = 10, hang = 0.15, widen = false, tones, light = [-0.55, -0.6, 0.6], seed = 1, ...o } = {}) {
    const line = Array.isArray(from[0]) ? from : [from, from], first = line[0], last = line[line.length - 1], manner = widen ? { like: 'stroke', press: [0.3, 0.65, 0.8], land: 0.5, leave: 0.06 } : { like: 'stroke', press: [0.45, 0.8, 0.05], land: 0.25, leave: 0.6 };
    // From a line they open outward, whichever way it was drawn; from one place they begin side by side, not all at a point.
    const across = [last[0] - first[0], last[1] - first[1]], gathered = Math.hypot(...across) > size, open = gathered && Math.cos(toward) * across[1] - Math.sin(toward) * across[0] < 0 ? -1 : 1, by = gathered ? 0 : size * 2.2;
    return p.passage('folds', () => {
        for (let i = 0; i < n; i++) {
            const t = clampHalf(n < 2 ? 0.5 : i / (n - 1) + (chance(seed, i, 1) - 0.5) * 1.1 / n), far = length * (0.5 + 0.8 * chance(seed, i, 2)), step = Math.max(3, far / 12), run = [], late = (gathered ? 0.05 : 0.3) * length * chance(seed, i, 5);
            let a = toward + (t - 0.5) * spread * open + (chance(seed, i, 3) - 0.5) * 0.15, x = first[0] + across[0] * t + Math.cos(toward) * late - Math.sin(toward) * by * (t - 0.5) * n, y = first[1] + across[1] * t + Math.sin(toward) * late + Math.cos(toward) * by * (t - 0.5) * n;
            for (let gone = 0; gone < far; gone += step) { if (s.on(x, y) === name) run.push([x, y]); else if (run.length) break; a += Math.atan2(Math.sin(1.57 - a), Math.cos(1.57 - a)) * hang * step / far * 1.6; x += Math.cos(a) * step; y += Math.sin(a) * step; }
            crease(p, s, name, run, size * (0.6 + 0.7 * chance(seed, i, 4)), { tones, light, manner, ...o });
        }
    });
}
/**
 * The folds of a sleeve or a trouser leg that bends: two or three short ones that begin inside the bend, where the cloth is
 * pressed, and go across it, round the form. [a, b, c] are its three places in the solid's own unit, `thick` how thick it is there.
 */
export function bendFolds(p, s, name, [a, b, c], { thick = 0.25, n = 3, seed = 1, tones, light = [-0.55, -0.6, 0.6], ...o } = {}) {
    const to = (q) => { const l = Math.hypot(...q.map((v, i) => v - b[i])) || 1; return q.map((v, i) => (v - b[i]) / l); }, u = to(a), v = to(c), sum = u.map((q, i) => q + v[i]), bent = Math.hypot(...sum);
    if (bent < 0.35) return null;
    const at = s.place(b), R = thick * s.scale, inside = sum.map((q) => q / bent);
    return p.passage('folds of a bend', () => {
        for (let i = 0; i < (bent < 0.7 ? Math.min(2, n) : n); i++) {
            // Turn about up it and down it, each further from the bend than the last, and shorter.
            const [ax, ay] = i % 2 ? v : u, l = Math.hypot(ax, ay);
            if (l < 0.25) continue;
            const x = ax / l, y = ay / l, d = inside[0] * -y + inside[1] * x, m = d < 0 ? -1 : 1, off = R * (0.35 + 0.42 * i + 0.25 * chance(seed, i, 1)), far = 1.45 - 0.28 * i - 0.25 * chance(seed, i, 2);
            const run = Array.from({ length: 9 }, (_, k) => { const t = k / 8, side = (0.85 - far * t) * R * m, on = off + R * 0.32 * Math.sin(t * Math.PI * 0.8) - R * 0.25 * t; return [at[0] + x * on - y * side, at[1] + y * on + x * side]; }).filter(([e, f]) => s.on(e, f) === name);
            crease(p, s, name, run, R * (0.15 + 0.07 * chance(seed, i, 3)), { tones, light, manner: { like: 'stroke', press: [0.8, 0.7, 0.03], land: 0.08, leave: 0.7 }, ...o });
        }
    });
}
const clampHalf = (t) => Math.min(1, Math.max(0, t));
