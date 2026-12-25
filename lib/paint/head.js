// head.js — a head of nobody in particular, by age and build, in the round: turned any way and painted.
//
//   const h = carried(head({ age: 70, hair: 'bun', nose: 1.1 }), { turn: [0.6, 0.15, 0] });      // three quarters, looking down
//   const s = solid(h.parts, { at: [480, 420], scale: 420 });                       // 420 px from crown to chin
//   paintParts(p, s, { skin: SKIN, hair: { tones: GREY, along: s.combed({ to: h.to(h.marks.knot) }) } }, { light });
//   paintFace(p, s, h, { skin: SKIN, iris: '#5b6d6a', light });
//   paintHair(p, s, 'hair', GREY, { way: s.combed({ to: h.to(h.marks.knot) }), light });
//
// The unit is the head's own height, crown to chin, with [0, 0, 0] at its middle; the eyes of someone grown are
// about there. Names: 'skin', 'hair', 'beard'. Several heads or a whole figure go into one solid by their parts.
import { ball, carried, front, limb } from '/lib/paint/solid.js';
import { blockIn, glaze, rim } from '/lib/paint/passage.js';
import { ellipse } from '/lib/paint/plan.js';
import { sizeOf } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { chance, waver } from '/lib/draw/line.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), both = (make) => [-1, 1].flatMap(make);
export const HAIR = ['none', 'cropped', 'short', 'bob', 'long', 'bun', 'low bun', 'braid', 'curls', 'receding'];

/**
 * A head. `age` in years settles the proportions (a child's eyes are low, its jaw and nose small, its cheeks
 * full; an old face is hollow under the cheekbones, long in ear and nose). The rest are about 1, and make someone of it:
 * wide, long (the nose), nose (how far it stands out), noseWide, hook (0 to 1), jaw, chin, cheeks, brow, lips, eyes, ears, neck;
 * full 0 to 1 a fuller face. `hair` is one of HAIR, `part` -1 to 1 the side it is parted on; `beard` 0 to 1.
 * What it is doing: smile -1 to 1, open 0 to 1 the eyes, gaze [right, down] -1 to 1, lift -1 to 1 the brows, speak 0 to 1.
 */
export function head({ age = 35, wide = 1, long = 1, nose = 1, noseWide = 1, hook = 0, jaw = 1, chin = 1, cheeks = 1, brow = 1, lips = 1, eyes = 1, ears = 1, neck = 1, full = 0, hair = 'short', part = 0.4, beard = 0, smile = 0.1, open = 1, gaze = [0, 0], lift = 0, speak = 0, hairWide = 1 } = {}) {
    if (!HAIR.includes(hair)) throw new TypeError(`no hair '${hair}'; there are ${HAIR.join(', ')}`);
    const young = clamp((16 - age) / 12), old = clamp((age - 45) / 35), w = wide * (1 + 0.1 * young), ex = 0.137 * w, ey = 0.015 + 0.11 * young, nb = 0.205 + 0.065 * young + 0.02 * (long - 1) * 5, my = (nb + 0.5) / 2 - 0.035, jw = w * jaw * (1 - 0.12 * young), out = nose * (1 - 0.4 * young + 0.12 * old), nw = noseWide * (1 - 0.12 * young + 0.12 * old), skin = (blend, more = {}) => ({ name: 'skin', blend, ...more });
    const face = [
        ball([0, -0.15, -0.06], [0.335 * w, 0.35, 0.42], skin(0.05)),
        ball([0, 0.1, 0.1], [0.262 * w, 0.34, 0.268], skin(0.12)),
        limb([[-0.215 * jw, 0.16, -0.02, 0.07], [-0.115 * jw, 0.38, 0.17, 0.075], [0, 0.418, 0.25, 0.07], [0.115 * jw, 0.38, 0.17, 0.075], [0.215 * jw, 0.16, -0.02, 0.07]], skin(0.08)),
        ...both((e) => ball([e * 0.158 * w, 0.125 + 0.04 * young, 0.235], [0.082, 0.07, 0.06].map((v) => v * cheeks * (1 + 0.25 * young + 0.3 * full)), skin(0.07))),
        // The cheek goes on down beside the mouth and round to the jaw, so that turned away there is still some of it past the lips.
        ...both((e) => ball([e * 0.15 * w, 0.275 + 0.02 * young, 0.185], [0.092, 0.115, 0.095].map((v) => v * cheeks * (1 + 0.22 * young + 0.3 * full - 0.3 * old)), skin(0.08))),
        limb([[-0.2 * w, ey - 0.06, 0.25, 0.035], [-0.08, ey - 0.08, 0.322, 0.038], [0, ey - 0.07, 0.335, 0.035], [0.08, ey - 0.08, 0.322, 0.038], [0.2 * w, ey - 0.06, 0.25, 0.035]].map(([x, y, z, r]) => [x, y, z, r * brow * (1 - 0.3 * young)]), skin(0.06)),
        ...both((e) => ball([e * ex, ey + 0.004, 0.42], [0.082, 0.05, 0.115], skin(0.05, { cut: true }))),
        ...(old > 0.1 ? both((e) => ball([e * 0.2 * w, 0.255, 0.3], [0.04, 0.085, 0.1].map((v) => v * (0.6 + 0.5 * old)), skin(0.09, { cut: true }))) : []),
        ...both((e) => ball([e * ex, ey + 0.004, 0.262], 0.064, skin(0.018))),
        ball([0, my, 0.27], [0.115, 0.095, 0.085], skin(0.06)),
        limb([[0, ey - 0.03, 0.325, 0.026], [0, (ey + nb) / 2 - 0.02, 0.362 + 0.035 * hook + 0.03 * (out - 0.6), 0.029 * nw], [0, nb - 0.04, 0.355 + 0.085 * out, 0.038 * nw]], skin(0.04)),
        ...both((e) => ball([e * 0.042 * nw, nb - 0.026, 0.352 + 0.02 * out], [0.029 * nw, 0.025, 0.036], skin(0.02))),
        limb([[-0.072, my + 0.002, 0.312, 0.008], [-0.022, my - 0.014, 0.353, 0.015 * lips], [0, my - 0.009, 0.357, 0.014 * lips], [0.022, my - 0.014, 0.353, 0.015 * lips], [0.072, my + 0.002, 0.312, 0.008]], skin(0.014)),
        limb([[-0.06, my + 0.012 + 0.02 * speak, 0.312, 0.009], [0, my + 0.024 + 0.03 * speak, 0.345, 0.02 * lips], [0.06, my + 0.012 + 0.02 * speak, 0.312, 0.009]], skin(0.018)),
        ball([0, 0.432, 0.262], [0.072 * chin, 0.055, 0.052 * chin], skin(0.05)),
        ...(full > 0 ? [ball([0, 0.4, 0.08], [0.2 * full, 0.1, 0.2], skin(0.1))] : []),
        ...both((e) => ball([e * 0.338 * w, ey + 0.07, -0.04], [0.024, (0.088 + 0.014 * old) * ears, 0.055], skin(0.012, { turn: [-0.45 * e, 0.1, 0.08 * e] }))),
    ];
    const throat = limb([[0, 0.26, -0.12, 0.165], [0, 0.55, -0.16, 0.175], [0, 0.76, -0.19, 0.205]].map(([x, y, z, r]) => [x, y, z, r * neck * (1 - 0.18 * young)]), skin(0.05));
    const at = front(face), marks = { ex, ey, nb, my, crown: [0.12 * part, -0.52, -0.12], parting: [0.16 * part, -0.42, 0.16], knot: hair === 'low bun' || hair === 'braid' ? [0, 0.08, -0.46] : [0, -0.3, -0.46] };
    return {
        parts: [...face, throat, ...hairOf(hair, { w: w * hairWide, part, marks }), ...(beard ? beardOf(beard, my, jw) : [])],
        /** A place of its own, to where it is now. */
        to: (q) => q.slice(0, 3),
        size: 1, marks, age, young, old, smile, open, gaze, lift, lips, eyes, speak, brow, nw,
        /** The skin's surface straight in from the front, at its own x, y. */
        on: (x, y) => [x, y, at(x, y) ?? 0.2],
    };
}

function hairOf(style, { w, part, marks }) {
    if (style === 'none') return [];
    const hair = (blend, more = {}) => ({ name: 'hair', blend, ...more }), thin = style === 'cropped' || style === 'receding' ? 0.6 : 1;
    // The mass round the skull, and the face let out of it: that edge is the hairline.
    const cap = [ball([0, -0.165, -0.085], [0.345 * w + 0.032 * thin, 0.352 + 0.035 * thin, 0.42 + 0.03 * thin], hair(0.05))];
    const face = [ball([0, 0.17, 0.42], [0.315 * w, 0.47 + (style === 'receding' ? 0.12 : 0), 0.36 + (style === 'receding' ? 0.16 : 0)], hair(0.03, { cut: true })), ...both((e) => ball([e * 0.36 * w, 0.16, 0.0], [0.1, 0.15, 0.085], hair(0.03, { cut: true })))];
    const nape = ball([0, 0.36, -0.3], [0.4, 0.2, 0.3], hair(0.05, { cut: true })), s = Math.sign(part) || 1;
    // Swept from the parting, over the brow, down each side: three locks and not a fringe of threads.
    const front3 = [limb([[s * 0.1, -0.4, 0.2, 0.06], [-s * 0.08, -0.36, 0.28, 0.062], [-s * 0.24, -0.23, 0.19, 0.055], [-s * 0.315 * w, -0.06, 0.05, 0.04]], hair(0.05)), limb([[s * 0.12, -0.4, 0.2, 0.05], [s * 0.24, -0.27, 0.18, 0.05], [s * 0.315 * w, -0.07, 0.05, 0.036]], hair(0.05))];
    const drawn = both((e) => limb([[e * 0.03, -0.4, 0.2, 0.045], [e * 0.24 * w, -0.24, 0.13, 0.045], [e * 0.325 * w, -0.08, -0.06, 0.045]], hair(0.05)));
    const side = (foot, r = 0.085) => both((e) => limb([[e * 0.17, -0.38, 0.08, 0.06], [e * 0.32 * w, -0.16, 0.05, r * 0.85], [e * 0.355 * w, 0.12, 0, r], ...foot.map(([x, y, z, q]) => [e * x * w, y, z, q])], hair(0.06)));
    switch (style) {
        case 'cropped': return [...cap, ...face, nape];
        case 'receding': return [...cap, ...face, nape, ...both((e) => ball([e * 0.31 * w, 0.02, -0.13], [0.05, 0.13, 0.13], hair(0.05)))];
        case 'short': return [...cap, ...face, nape, ...front3];
        case 'bob': return [...cap, ...face, ball([0, 0.14, -0.22], [0.34 * w, 0.32, 0.26], hair(0.08)), ...side([[0.33, 0.34, 0.03, 0.075]]), front3[0]];
        case 'long': return [...cap, ...face, limb([[0, -0.1, -0.24, 0.27], [0, 0.4, -0.3, 0.25], [0.03, 0.98, -0.3, 0.16]], hair(0.1)), ...side([[0.37, 0.45, 0.02, 0.095], [0.35, 0.82, 0.06, 0.07], [0.3, 1.02, 0.08, 0.02]]), front3[0]];
        case 'bun': case 'low bun': { const [x, y, z] = marks.knot; return [...cap, ...face, nape, ...drawn, ball([x, y, z - 0.03], [0.15, 0.14, 0.12], hair(0.025))]; }
        case 'braid': return [...cap, ...face, nape, ...drawn, ...Array.from({ length: 9 }, (_, i) => ball([0.05 + 0.27 * clamp(i / 4) + (i % 2 ? 0.022 : -0.022), 0.14 + i * 0.1, -0.44 + 0.62 * clamp(i / 6)], [0.075 - i * 0.004, 0.074, 0.062], hair(0.02, { turn: [0, 0, i % 2 ? 0.5 : -0.5] })))];
        case 'curls': return [...cap, ...face, ...Array.from({ length: 46 }, (_, i) => { const t = (i + 0.5) / 46, a = i * 2.39996, y = 1 - 1.45 * t, r = Math.sqrt(Math.max(0, 1 - y * y)), q = [Math.cos(a) * r, -y, Math.sin(a) * r]; return q[2] > 0.45 && q[1] > -0.62 ? null : ball([q[0] * 0.37 * w, -0.15 + q[1] * 0.38, -0.08 + q[2] * 0.42], 0.085 + 0.045 * chance(i, 3), hair(0.03)); }).filter(Boolean)];
    }
}
function beardOf(much, my, jw) {
    const o = (blend, more = {}) => ({ name: 'beard', blend, ...more }), r = 0.045 + 0.06 * much;
    return [limb([[-0.262 * jw, 0.08, 0.02, 0.035], [-0.215 * jw, 0.27, 0.11, r], [-0.08, 0.42 + 0.05 * much, 0.24, r + 0.025], [0, 0.45 + 0.08 * much, 0.27, r + 0.03], [0.08, 0.42 + 0.05 * much, 0.24, r + 0.025], [0.215 * jw, 0.27, 0.11, r], [0.262 * jw, 0.08, 0.02, 0.035]], o(0.04)),
        ball([0, my + 0.01, 0.4], [0.082, 0.036, 0.13], o(0.02, { cut: true })), limb([[-0.105, my + 0.045, 0.3, 0.022], [-0.04, my - 0.03, 0.352, 0.028], [0, my - 0.036, 0.362, 0.022], [0.04, my - 0.03, 0.352, 0.028], [0.105, my + 0.045, 0.3, 0.022]], o(0.02))];
}

/**
 * Eyes, brows, nose, mouth, ear and what age has drawn, laid on a head already modelled. `skin` its five tones from dark
 * to light; `lip` the mouth's colour, `iris`, `hair` the brows'. `blush` is a clear layer on cheeks, nose and ears (null for none).
 * A child's eyes are round, large and dark, and its mouth small. Under 130 px of head it says less: an eye is a dark and a light. Under 60 there are planes and no features: brow, sockets, the nose's two sides, the far cheek, the mouth.
 */
export function paintFace(p, s, h, { skin, lip = '#a5574c', iris = '#5a4a34', hair = '#3a2a22', white = '#b5aaa0', dark = '#241a1a', light = [-0.55, -0.6, 0.6], blush = null, much = 0.09, seed = 1, ...o } = {}) {
    const H = h.size * s.scale, { ex, ey, nb, my } = h.marks, q = (r) => Math.max(1.5, r * H), small = H < 130, on = { brush: 'round', ...o };
    const seen = (x, y) => s.sees(h.to(h.on(x, y)), 0.035 * h.size), put = (x, y) => s.place(h.to(h.on(x, y))).slice(0, 2);
    /** A line over the face, as much of it as is seen. */
    const line = (pts) => pts.filter(([x, y]) => seen(x, y)).map(([x, y, ...more]) => [...put(x, y), ...more]);
    const draw = (pts, paint, size, more = {}) => { const l = line(pts); if (l.length > 1) p.brush(l, paint, { ...on, size: q(size), manner: 'press and lift', ...more }); };
    const touch = (x, y, paint, size, more = {}) => { if (seen(x, y)) p.brush([put(x, y)], paint, { ...on, size: q(size), manner: 'dab', ...more }); };
    // A light on a face is one step above its light side, and no more: `high`.
    const toLight = Math.sign(light[0]) || -1, high = between([skin[3], skin[4]], 0.4);
    if (blush) for (const [x, y, r] of [[-0.17, 0.15, 0.045], [0.17, 0.15, 0.045]]) if (seen(x, y)) { const [u, v] = put(x, y); glaze(p, ellipse(u, v, r * H, r * H * 0.8), blush, { much: much * 0.6 * (1 + 0.4 * h.young), soft: Math.max(6, r * H * 1.5), ...(o.layer ? { layer: o.layer } : {}) }); }

    // Far off a face is its planes: the brow in light, the sockets in shade under it, one side of the nose lit and the other
    // not, the cheek that turns away, the mouth. Features drawn on it there are a mask.
    if (H < 60) return p.passage('features', () => {
        // (A child's brow hides nothing: its sockets are hardly darker than its cheek, and its eyes are two dark dots, low and wide apart.)
        const away = -toLight, soft = (c, t) => between([c, skin[2]], t * h.young), half = soft(between([skin[2], skin[1]], 0.75), 0.6), deep = soft(between([skin[1], skin[0]], 0.45), 0.7), o1 = { manner: 'draw evenly', load: 0.85 };
        draw([[-0.15, ey - 0.13], [0, ey - 0.15], [0.15, ey - 0.13]], between([skin[2], skin[3]], 0.75), 0.085, o1);
        draw([[away * 0.2, ey + 0.09], [away * 0.185, (ey + my) / 2 + 0.03], [away * 0.13, my + 0.05]], half, 0.085, o1);
        for (const e of [-1, 1]) if (seen(e * ex, ey)) {
            draw([[e * (ex - 0.07), ey - 0.03], [e * ex, ey - 0.028], [e * (ex + 0.07), ey - 0.015]], e === away ? deep : between([half, deep], 0.7), 0.075, o1);
            if (h.young > 0.2 && h.open > 0.2) touch(e * ex, ey + 0.004, between([skin[0], dark], 0.6), 0.066);
            else draw([[e * ex - 0.04, ey + 0.004], [e * ex + 0.04, ey + 0.004]], between([skin[0], dark], 0.4), 0.032, o1);
        }
        draw([[away * 0.032, ey], [away * 0.045, nb - 0.05], [away * 0.045, nb - 0.01]], half, 0.05, o1);
        draw([[toLight * 0.008, ey + 0.01], [toLight * 0.016, (ey + nb) / 2], [toLight * 0.018, nb - 0.035]], high, 0.042, { load: 0.9 });
        draw([[-0.035, nb + 0.012], [0.035, nb + 0.012]], deep, 0.03, o1);
        { const a = 0.055 - 0.014 * h.young, up = (0.024 + 0.02 * h.young) * h.smile; if (h.speak > 0.15 && h.young > 0.2) touch(0, my + 0.01, between([lip, dark], 0.35), 0.045); else draw([[-a, my - up], [0, my + 0.004], [a, my - up]], between([lip, skin[1]], 0.45), 0.032 - 0.006 * h.young, o1); }
        draw([[-0.035, my + 0.055], [0.035, my + 0.055]], half, 0.034, { load: 0.7 });
    });
    return p.passage('features', () => {
        // (A child's eye is as high as it is wide, nearly, its brow thin, pale and well above it.)
        const thinBrow = between([hair, skin[1]], 0.35 * h.young);
        for (const e of [-1, 1]) {
            const cx = e * ex, aw = 0.063 * h.eyes * (1 + 0.2 * h.young), up = 0.031 * h.eyes * (1 + 0.9 * h.young) * h.open * (1 - 0.2 * h.old), down = 0.017 * h.eyes * (h.open > 0.2 ? 1 + 0.8 * h.young : 0.6);
            const tilt = (t) => -0.005 * t * e + 0.006 * h.old * Math.max(0, t * e), top = (t) => ey + tilt(t) - up * (1 - Math.abs(t) ** 2.3) + (1 - h.open) * down * 0.7 * (1 - t * t), low = (t) => ey + tilt(t) + down * (1 - t * t);
            // The brow is there even where the eye is turned from us.
            const bx = (t) => cx + e * (-0.06 + 0.165 * t), by = (t) => ey - 0.068 - 0.024 * h.young - 0.026 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.72) - 0.018 * h.lift * (1 - t * 0.6) + 0.012 * t * h.old;
            draw([0, 0.25, 0.5, 0.75, 1].map((t) => [bx(t), by(t), 1.1 - 0.55 * t]), thinBrow, 0.026 * h.brow * (1 - 0.5 * h.young));
            if (H > 260) for (let i = 0; i < 8; i++) { const t = (i + 0.5 * chance(seed, i)) / 9; draw([[bx(t), by(t) + 0.009], [bx(t) + e * 0.02, by(t) - 0.008]], hair, 0.006, { manner: 'flick' }); }
            if (!seen(cx, ey) || !seen(cx + e * aw * 0.4, ey)) continue;
            const ts = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1], lid = ts.map((t) => [cx + t * aw, top(t)]), foot = ts.map((t) => [cx + t * aw, low(t)]);
            if (h.open < 0.2) { draw(foot, dark, 0.012); draw(foot.map(([x, y]) => [x, y - 0.03]), skin[1], 0.009); continue; }
            if (small) { draw(lid, between([dark, skin[1]], 0.4 * h.young), 0.03 - 0.012 * h.young); touch(cx + h.gaze[0] * 0.02, ey, dark, 0.045 + 0.03 * h.young); touch(cx + 0.012 * toLight, ey - 0.008 - 0.008 * h.young, white, 0.018 + 0.006 * h.young); continue; }
            const shape = [...lid, ...foot.slice(1, -1).reverse()].map(([x, y]) => put(x, y));
            blockIn(p, shape, white, { ...on, size: q(0.02), angle: 0.02, name: 'white of the eye' });
            // (It hangs from the upper lid, which cuts the top of it: an iris seen whole stares.)
            const ix = cx + h.gaze[0] * 0.026, iy = ey - 0.013 + h.gaze[1] * 0.016, r = 0.0275 * h.eyes * (1 + 0.4 * h.young), round = (k) => ellipse(ix, iy, r * k, r * k, { points: 16 }).map(([x, y]) => { const t = clamp((x - cx) / aw, -0.96, 0.96); return put(clamp(x, cx - aw, cx + aw), clamp(y, top(t), low(t))); });
            blockIn(p, round(1), dark, { ...on, size: q(0.014), angle: 1.5, name: 'iris' });
            blockIn(p, round(0.8), iris, { ...on, size: q(0.011), angle: 1.5, name: 'iris' });
            draw([[ix - r * 0.5 * toLight, iy + r * 0.45], [ix - r * 0.1 * toLight, iy + r * 0.62]], skin[3], 0.006, { load: 0.6 });
            touch(ix, iy, dark, 0.024 + 0.01 * h.young);
            // The lid throws its shadow on the eye, and the eye is darkest along it.
            draw(lid.slice(1, -1).map(([x, y]) => [x, y + 0.009]), between([white, dark], 0.62), 0.013, { load: 0.8 });
            draw(lid.map(([x, y], i) => [x, y - 0.002, 0.7 + 0.5 * i / 8 * (e > 0 ? 1 : -1) + (e > 0 ? 0 : 0.5)]), dark, 0.013 * (1 - 0.2 * h.young));
            draw(foot.map(([x, y]) => [x, y + 0.003]), skin[1], 0.006);
            draw(ts.slice(1, 8).map((t) => [cx + t * aw * 1.06, top(t) - 0.017 - 0.004 * h.old]), skin[1], 0.008);
            draw(ts.slice(2, 7).map((t) => [cx + t * aw, low(t) + 0.014]), skin[3], 0.008, { load: 0.7 });
            touch(ix + r * 0.4 * toLight, iy - r * 0.42, '#ffffff', 0.011, { load: 1.2 });
        }
        // The nose is one plane in shade, from the brow down its far side to the wing; what is under it; and a light on its tip.
        const flat = (l) => l.filter(([x, y]) => seen(x, y)).map(([x, y]) => put(x, y)), far = -toLight, half = between([skin[2], skin[1]], 0.6);
        const plane = flat([[0.014, ey - 0.02], [0.03, ey + 0.02], [0.026, (ey + nb) / 2], [0.056 * h.nw, nb - 0.04], [0.05 * h.nw, nb - 0.006], [0.02 * h.nw, nb - 0.012], [0.02, nb - 0.05], [0.01, (ey + nb) / 2]].map(([x, y]) => [x * far, y]));
        if (!small && plane.length > 5) blockIn(p, plane, half, { ...on, size: q(0.016), angle: 1.5, load: 0.8, name: 'the side of the nose' });
        draw([[-0.036 * h.nw, nb - 0.004], [0, nb + 0.006], [0.036 * h.nw, nb - 0.004]], skin[1], 0.017);
        for (const e of [-1, 1]) { draw([[e * 0.013, nb - 0.003], [e * 0.021 * h.nw, nb - 0.007], [e * 0.03 * h.nw, nb - 0.006]], between([skin[1], skin[0]], 0.7), small ? 0.016 : 0.01); draw([[e * 0.05 * h.nw, nb - 0.045], [e * 0.066 * h.nw, nb - 0.025], [e * 0.055 * h.nw, nb - 0.008]], half, 0.007); }
        draw([[0.01 * toLight, (ey + nb) / 2 + 0.02], [0.012 * toLight, nb - 0.065], [0.012 * toLight, nb - 0.045]], high, 0.02, { load: 0.5 });
        // The mouth: the upper lip in shade, the lower in light, and the line between them, which says how it feels.
        const wide = 0.076 + 0.014 * h.smile - 0.022 * h.young - 0.012 * h.young * h.speak, c = my + 0.004 - 0.02 * h.smile * (1 + 0.7 * h.young), seam = between(['#4a2422', lip], 0.6 * h.young), gap = 0.03 * h.speak, mid = [[-wide, c], [-wide * 0.45, my], [0, my + 0.004], [wide * 0.45, my], [wide, c]];
        const upper = [...mid, [wide * 0.4, my - 0.021 * h.lips], [0, my - 0.016 * h.lips], [-wide * 0.4, my - 0.021 * h.lips]], lower = [[-wide * 0.9, c + 0.004 + gap * 0.4], [0, my + 0.006 + gap], [wide * 0.9, c + 0.004 + gap * 0.4], [wide * 0.5, my + 0.03 * h.lips + gap], [0, my + 0.036 * h.lips + gap], [-wide * 0.5, my + 0.03 * h.lips + gap]];
        if (seen(0, my)) {
            const over = between([lip, skin[0]], 0.42), below = my + 0.044 * h.lips + gap, shade = flat([[-0.05, below], [0, below + 0.002], [0.05, below], [0.034, below + 0.02], [0, below + 0.026], [-0.034, below + 0.02]]);
            if (!small && shade.length > 3) blockIn(p, shade, half, { ...on, size: q(0.014), angle: 0, load: 0.7, name: 'under the lip' });
            if (gap > 0.004 && !small) blockIn(p, flat([...mid, [wide * 0.6, my + gap], [0, my + 0.008 + gap], [-wide * 0.6, my + gap]]), '#3a1c1c', { ...on, size: q(0.012), angle: 0 });
            if (!small) for (const [l, paint] of [[upper, over], [lower, lip]]) { const f = flat(l); if (f.length > 3) blockIn(p, f, paint, { ...on, size: q(0.013), angle: 0, load: 0.8, name: 'lip' }); }
            draw(mid.map(([x, y], i) => [x, y, i === 2 ? 0.75 : 1]), seam, small ? 0.022 - 0.004 * h.young : 0.009);
            // (Small and open for wonder: a dark dot under the line.)
            if (small && gap > 0.004) touch(0, my + gap * 0.6, between([lip, dark], 0.45), 0.024 + gap);
            // The corners go a little way into the cheek and are gone; the lower lip has its light low down, clear of the line.
            for (const e of [-1, 1]) draw([[e * (wide - 0.012), c - 0.001], [e * (wide + 0.004), c + 0.001 - 0.004 * h.smile], [e * (wide + 0.019), c + 0.009 - 0.014 * h.smile]], half, 0.012, { manner: 'flick', load: 0.7 });
            if (!small) draw([[-0.024 + 0.014 * toLight, my + 0.023 * h.lips + gap], [0.018 + 0.014 * toLight, my + 0.023 * h.lips + gap]], between([lip, high], 0.4), 0.009, { load: 0.6 });
        }
        for (const e of [-1, 1]) {
            const ear = [[0.355, -0.005, 0], [0.368, 0.03, -0.01], [0.36, 0.09, -0.02], [0.35, 0.125, 0]].map(([x, y, z]) => h.to([e * x, ey + y, z])).filter((k) => s.sees(k, 0.05 * h.size) && s.on(...s.place(k))?.startsWith('skin')).map((k) => s.place(k).slice(0, 2));
            if (ear.length > 1) p.brush(ear, skin[1], { ...on, size: q(0.012), manner: 'press and lift' });
        }
        // Folds of age: from the nose past the mouth, under the eyes, at their corners, over the brow. Soft, each with a light beside it.
        if (h.old > 0.05 || h.smile > 0.45) {
            // (A child who smiles has a soft dent there, not a line.)
            const line = between([skin[2], skin[1]], 0.35 + 0.4 * h.old), fold = (pts, size) => draw(pts, line, size, { load: 0.7 });
            const k = Math.max(h.old, h.smile * 0.6 * (1 - 0.4 * h.young));
            for (const e of [-1, 1]) {
                fold([[e * 0.066, nb - 0.02], [e * 0.1, nb + 0.03], [e * (0.112 + 0.01 * h.smile), my - 0.005]], 0.012 * k);
                if (h.old > 0.05) {
                    fold([[e * (ex - 0.05), ey + 0.034], [e * ex, ey + 0.05], [e * (ex + 0.05), ey + 0.038]], 0.01 * k);
                    if (h.old > 0.4) { fold([[e * 0.1, my + 0.035], [e * 0.108, my + 0.075]], 0.012 * k); for (let i = 0; i < 3; i++) draw([[e * (ex + 0.07), ey + 0.002 + 0.012 * (i - 1)], [e * (ex + 0.105 + 0.012 * chance(i, seed)), ey + 0.026 * (i - 1)]], line, 0.006); }
                }
            }
            if (h.old > 0.3 && !small) for (let i = 0; i < 3; i++) { const y = ey - 0.15 - i * 0.042, l = 0.1 + 0.05 * chance(i, 9); draw([[-l, y + 0.006], [-0.03, y - 0.004], [0.04, y + 0.003], [l * 0.9, y - 0.002]], line, 0.007 * k, { load: 0.5 }); }
        }
    });
}

/**
 * Hair over its modelled mass: some broad locks, dark between and light where they turn to the light, no two of a width,
 * then a few loose at its edge. `way` (x, y) is how it lies (solid.combed()), `n` how many, `size` the brush's, `wisps` how
 * many come loose, `wave` 0 to 1 how much they bend. It is the masses that say hair; the threads only finish it.
 */
export function paintHair(p, s, name, tones, { way, light = [-0.55, -0.6, 0.6], n = 70, size = null, length = 1, wisps = 5, wave = 0.2, seed = 1, edge = true, ...o } = {}) {
    const pieces = s.outlines(name), all = Math.sqrt(pieces.reduce((a, q) => a + Math.abs(sizeOf(q)), 0)), wide = size ?? Math.max(2.5, all / 24), face = s.facing(name), L = Math.hypot(...light), step = Math.max(2, wide * 0.7);
    if (!pieces.length) return null;
    const lit = (x, y) => { const f = face(x, y); return f ? (f[0] * light[0] + f[1] * light[1] + f[2] * light[2]) / L : 0; };
    /** Along the way it lies, for as long as a lock of this width stays on the mass: its sides and its end too. */
    const holds = (x, y, a, r) => [[r, 0], [0, r], [0, -r]].every(([u, v]) => s.on(x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v) === name);
    const trace = (x, y, far, sign, inside = true, r = 0) => { const out = []; let turn = null; for (let gone = 0; gone < far; gone += step) { let a = way(x, y) + (sign < 0 ? Math.PI : 0) + wave * 0.9 * waver(gone / (wide * 5) + x / 60, seed); if (turn !== null && Math.cos(a - turn) < 0) break; turn = a; x += Math.cos(a) * step; y += Math.sin(a) * step; if (inside && !holds(x, y, a, r)) break; out.push([x, y]); } return out; };
    return p.passage(name, () => {
        const marks = [], xs = pieces.flat().map((q) => q[0]), ys = pieces.flat().map((q) => q[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        for (let i = 0, k = 0; i < n * 12 && k < n; i++) { const x = x0 + (x1 - x0) * chance(seed, i, 1), y = y0 + (y1 - y0) * chance(seed, i, 2); if (s.on(x, y) === name) { marks.push([x, y, lit(x, y), i]); k++; } }
        // Darks first: the locks in light lie over the gaps between them.
        marks.sort((a, b) => a[2] + 0.5 * chance(a[3], 7) - b[2] - 0.5 * chance(b[3], 7)).forEach(([x, y, d, i], k) => {
            const thick = wide * (0.35 + 1.1 * chance(seed, i, 5) ** 2), far = all * (0.12 + 0.3 * chance(seed, i, 3)) * length, l = [...trace(x, y, far, -1, true, thick * 0.5).reverse(), [x, y], ...trace(x, y, far, 1, true, thick * 0.5)], t = Math.round(clamp((d + 0.25) / 1.15, 0, 0.99) * 3.4 + (chance(seed, i, 4) - 0.6) * 1.6);
            if (l.length > 2) p.brush(l, tones[Math.min(4, Math.max(0, k < n * 0.3 ? t - 1 : t))], { brush: 'round', manner: 'press and lift', ...o, size: thick });
        });
        if (edge) for (const q of pieces.slice(0, 2)) rim(p, q, tones[4], { light, size: Math.max(2, wide * 0.5), least: 0.75, seed, ...o });
        for (let i = 0; i < wisps; i++) { const q = pieces[0], at = q[Math.floor(chance(seed, i, 8) * q.length)], l = [at, ...trace(at[0], at[1], all * (0.05 + 0.14 * chance(seed, i, 9)) * length, 1, false)]; if (l.length > 2) p.brush(l, tones[lit(...at) > 0.3 ? 4 : 1], { brush: 'rigger', manner: 'flick', ...o, size: Math.max(1.4, wide * 0.2) }); }
    });
}

/** A head put where it is wanted: turned about its own middle, and that middle `at` a place in the figure's unit. */
export const headAt = (h, at, turn = [0, 0, 0], size = 1) => carried(h, { turn, to: at, scale: size });
