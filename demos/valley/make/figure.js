// figure.js — one that goes on two legs, from its proportions: a troll, a
// giant, a goblin, a scarecrow come alive, a wanderer in a long coat. Like a
// beast (beast.js) it is a frame (lib/nature/beast.js), flesh over it
// (bro.creature.flesh) and colours by the part of it they are on; and it has
// arms, poses it can take, and hands, a head and a back that carry things.
// It stands with its way +z, its feet on y 0, metres.
import { Beast, frameOf } from "/lib/nature/beast.js";
import { fleshOf } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t, lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** The places of it that can have a colour of their own, and what it can wear. */
const PLACES = ['face', 'belly', 'hands', 'feet', 'nose', 'hair', 'beard', 'horns', 'ears'], WEARS = ['coat', 'robe', 'trousers', 'boots', 'gloves', 'belt'];
/** What may be told of it: [least, most] of a number; or of an object's, by name. */
const TOLD = {
    high: [0.1, 12], stout: [0.5, 2.5], leg: [0.2, 0.6], broad: [0.6, 1.8], arms: [0.6, 1.6], stoop: [0, 1], hands: [0.6, 2], feet: [0.6, 2], fur: [0, 0.3],
    head: { size: [0.08, 0.4], wide: [0.7, 1.5], jaw: [0, 1], brow: [0, 1] }, nose: { long: [0, 1], thick: [0.2, 3] }, ears: { long: [0, 1.5], point: [0, 1], out: [0, 1] },
    hair: { long: [0, 1] }, beard: { long: [0, 1] }, horns: { long: [0.05, 2], out: [-0.5, 1], back: [-1, 1] }, tusks: { long: [0.02, 0.5] }, eyes: { size: [0.3, 3] },
};
/** The poses it can take, by me.pose. */
export const POSES = ['sit', 'wave', 'point', 'cheer', 'fold', 'hold', 'play', 'bow'];

/** `o`, what kit.figure was given, checked: each thing that is wrong said in words by `want` (kit.js). */
export function wantFigure(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`figure: give its proportions in an object, not ${say(o)}`);
    const told = { upright: true }, known = [...Object.keys(TOLD), 'tint', 'colors', 'wears'];
    const only = (v, all, what) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`figure's ${what} must be { ${all.join(', ')} }, not ${say(v)}`);
        for (const k of Object.keys(v)) if (!all.includes(k)) throw new TypeError(`figure's ${what} has no ${k}; it has ${all.join(', ')}`);
    };
    for (const k of Object.keys(o)) if (!known.includes(k)) throw new TypeError(`figure has no option ${k}; it has ${known.join(', ')}`);
    for (const [k, of] of Object.entries(TOLD)) {
        if (o[k] === undefined || o[k] === null || o[k] === false) continue;
        if (Array.isArray(of)) { told[k] = want.number(o[k], `figure's ${k}`, ...of); continue; }
        only(o[k], [...Object.keys(of), ...(k === 'eyes' ? ['color', 'glow'] : [])], k);
        told[k] = Object.fromEntries(Object.keys(of).filter((n) => o[k][n] !== undefined).map((n) => [n, want.number(o[k][n], `figure's ${k}'s ${n}`, ...of[n])]));
    }
    if (told.high === undefined) throw new TypeError('figure: say how high it is to its crown: { high: 1.75, ... }');
    for (const k of ['color', 'glow']) if (o.eyes?.[k]) told.eyes[k] = want[k === 'glow' ? 'light' : 'color'](o.eyes[k], `figure's eyes' ${k}`);
    told.tint = want.color(o.tint ?? [0.8, 0.62, 0.5], "figure's tint");
    for (const [k, all] of [['colors', PLACES], ['wears', WEARS]]) {
        if (o[k]) only(o[k], all, k);
        told[k] = Object.fromEntries(Object.entries(o[k] ?? {}).filter(([, v]) => v).map(([n, v]) => [n, want.color(v, `figure's ${n}'s color`)]));
    }
    return told;
}

/** Its measures, what it was not told filled in from its height. */
function measures(b) {
    const H = b.high, st = b.stout ?? 1, limb = 0.45 + 0.55 * st, broad = b.broad ?? 1, hh = H * (b.head?.size ?? 0.145), B = H * (b.leg ?? 0.48), S = H - hh - 0.055 * H, T = S - B, a = b.stoop ?? 0;
    // Its back, from its hips (t 0) to between its shoulders (1), bent the more the higher up.
    const bend = 0.85 * a, spine = (t, dz = 0, x = 0) => { const k = bend * t ** 0.6; return [x, B + T * t * Math.cos(k) - dz * Math.sin(k), T * t * Math.sin(k) + dz * Math.cos(k)]; };
    const top = spine(1), out = 0.25 + 1.0 * a, chin = [0, top[1] + 0.055 * H * Math.cos(out), top[2] + (0.055 * H + 0.3 * hh * a) * Math.sin(out) + 0.004 * H];
    // A place on its head: x across, y up from its chin, z forward of its neck, in heads.
    const face = (x, y, z) => [x * hh * (b.head?.wide ?? 1), chin[1] + y * hh, chin[2] + z * hh];
    const w = 0.112 * H * broad * (0.8 + 0.2 * st), long = b.arms ?? 1, hang = 0.2 + 0.12 * Math.max(0, st - 1), sh = spine(0.95, 0, w), go = (p, l, o, f) => [p[0] + l * Math.sin(o), p[1] - l * Math.cos(o) * Math.cos(f), p[2] + l * Math.cos(o) * Math.sin(f)];
    const elbow = go(sh, 0.175 * H * long, hang, 0), wrist = go(elbow, 0.15 * H * long, hang * 0.6, 0.22), tip = go(wrist, 0.09 * H * (b.hands ?? 1), hang * 0.3, 0.25);
    const hx = 0.05 * H * (0.65 + 0.35 * st), foot = 0.14 * H * (b.feet ?? 1);
    return { H, st, limb, broad, hh, B, S, T, a, spine, chin, face, w, arm: [sh, elbow, wrist, tip], leg: [[hx, B, 0], [1.08 * hx, 0.53 * B, 0.035 * B], [1.12 * hx, 0.085 * B, -0.03 * B], [1.16 * hx, 0.025 * B, -0.03 * B + 0.55 * foot], [1.2 * hx, 0, -0.03 * B + 0.8 * foot]], foot, eyeR: 0.052 * hh * (b.eyes?.size ?? 1), belly: 0.026 * H * Math.max(0, st - 1) };
}

/** Where its eyes are, in heads. */
const EYE = [0.15, 0.53, 0.375];

/** Its frame, as lib/nature/beast.js has one, its proportions `b` (wantFigure's). */
export function figureFrame(b) {
    const { H, B, spine, chin, face, arm, leg, hh } = measures(b), neck = (t) => lerp(spine(1), chin, t), m = ([x, y, z]) => [-x, y, z];
    const ear = (s) => face(0.33 * s, 0.5, 0.02);
    return frameOf({
        spine: [
            ['pelvis', [0, B + 0.02 * H, 0], -1], ['loin', spine(0.25), 0], ['chest', spine(0.6), 1],
            ['neck0', neck(0), 2], ['neck1', neck(0.35), 3], ['neck2', neck(0.7), 4], ['head', [0, chin[1] + 0.1 * hh, chin[2]], 5], ['ear+', ear(1), 6], ['ear-', ear(-1), 6],
            ['arm+', arm[0], 2], ['arm-', m(arm[0]), 2], ['fore+', arm[1], 9], ['fore-', m(arm[1]), 10],
        ],
        hind: leg,
        neck: { up: [0, 0, 0, 0], down: [0.45, 0.3, 0.15, 0.25] },
        stride: 0.95 * B,
        // (It goes on the whole of its foot, its heel lifting only as it swings.)
        step: { hind: { lean: 0.12, fold: -0.3, slide: 0.02 * B } },
        swish: [0, 0, 0],
        gaits: {
            walk: { stride: [0.95, 0.28], bob: 0.02, lift: 0.07 * B, duty: 0.62 },
            trot: { from: 2.2 * Math.sqrt(B), speed: 3 * Math.sqrt(B), stride: [1.2, 0.36], lift: 0.14 * B },
            gallop: { from: 4 * Math.sqrt(B), speed: 5.5 * Math.sqrt(B), duty: 0.32, stride: [1.3, 0.36], lift: 0.2 * B },
        },
    });
}

/** The parts of its flesh, on its frame, with the cut of its clothes. */
export function figureParts(b, frame) {
    const M = measures(b), { H, st, limb, broad, hh, B, T, spine, chin, face, arm, belly, foot } = M, body = fleshOf(frame), { parts, add, both, cut } = body, W = b.wears;
    const clad = W.coat || W.robe ? 0.006 * H : 0, g = 0.6 + 0.4 * st, hip = 0.09 * H * g;
    // Its trunk: each section how far up it, half its width, half its depth, and how far forward.
    const trunk = [[-0.06, 0.8 * hip, 0.062 * H * g, 0], [0.06, hip, 0.07 * H * g, 0.2 * belly], [0.22, 0.96 * hip, 0.064 * H * g + 0.5 * belly, 0.8 * belly], [0.42, 0.079 * H * (0.5 + 0.5 * st), 0.056 * H * (0.5 + 0.5 * st) + 0.6 * belly, belly + 0.004 * H],
        [0.66, 0.096 * H * broad * (0.75 + 0.25 * st), 0.066 * H * (0.65 + 0.35 * st), 0.5 * belly + 0.006 * H], [0.86, 0.104 * H * broad * (0.8 + 0.2 * st), 0.06 * H * (0.65 + 0.35 * st), 0.002 * H], [1.0, 0.062 * H * broad, 0.042 * H * (0.7 + 0.3 * st), 0]];
    const bone = (t) => (t < 0.2 ? 'pelvis' : t < 0.55 ? 'loin' : 'chest');
    for (let i = 0; i + 1 < trunk.length; i++) {
        const [ta, wa, da, za] = trunk[i], [tb, wb, db, zb] = trunk[i + 1];
        add(bone((ta + tb) / 2), spine(Math.max(0, ta), za), spine(tb, zb), da + clad, db + clad, { flat: (wa / da + wb / db) / 2, melt: 0.022 * H });
    }
    // The skirts of a coat, to its thighs; of a robe, to its ankles.
    if (clad) {
        // (Folds of cloth hung round its hips, the lower half of each going with the leg it is over.)
        const low = W.robe ? 0.07 * B : 0.62 * B, wide = W.robe ? 1.45 : 1.2, n = 22, deep = 0.066 * H * g + 0.6 * belly, half = low + 0.5 * (B - low);
        for (let k = 0; k < n; k++) {
            const a = 2 * Math.PI * (k + 0.5) / n, fold = 1 + 0.05 * (k % 2), at = (y, out) => [Math.sin(a) * hip * out, y, Math.cos(a) * deep * out + 0.5 * belly], r = 0.019 * H * g, mid = at(half, mix(1, wide, 0.5));
            add('pelvis', at(B + 0.05 * H, 0.93), mid, r, r, { melt: 0.012 * H });
            add(Math.sin(a) > 0 ? 'leg0.0' : 'leg1.0', mid, at(low + 0.6 * r, wide * fold), r, 0.6 * r, { melt: 0.01 * H });
        }
    }
    if (W.belt) add('loin', spine(0.2, 0.75 * belly), spine(0.25, 0.8 * belly), 0.064 * H * g + 0.5 * belly + 1.9 * clad + 0.004 * H, 0.063 * H * g + 0.5 * belly + 1.9 * clad + 0.004 * H, { flat: 1.36, melt: 0.002 * H });

    // Its neck and its head: its skull, its face down to its jaw, its brow, cheeks and nose.
    const jaw = b.head?.jaw ?? 0.35, brow = b.head?.brow ?? 0.3, nl = b.nose?.long ?? 0.1, nt = 0.05 * (b.nose?.thick ?? 1), wide = b.head?.wide ?? 1;
    add('neck1', lerp(spine(1), spine(0.8), 0.3), face(0, 0.28, 0.02), 0.036 * H * limb, 0.03 * H * (0.6 + 0.4 * limb), { melt: 0.014 * H });
    const f = { melt: 0.05 * hh };
    add('head', face(0, 0.65, -0.1), face(0, 0.66, 0.06), 0.35 * hh, 0.335 * hh, { flat: 0.94 * wide, ...f });
    add('head', face(0, 0.46, 0.11), face(0, 0.17 - 0.02 * jaw, 0.17 + 0.05 * jaw), 0.27 * hh, (0.135 + 0.09 * jaw) * hh, { flat: wide * (1 + 0.35 * jaw), ...f });
    add('head', face(-0.19, 0.615, 0.31), face(0.19, 0.615, 0.31), (0.05 + 0.05 * brow) * hh, (0.05 + 0.05 * brow) * hh, { melt: 0.04 * hh });
    add('head', face(0, 0.56, 0.4), face(0, 0.38 - 0.16 * Math.max(0, nl - 0.2), 0.42 + nl), 0.04 * hh, 1.25 * nt * hh, { melt: 0.035 * hh });
    // Its mouth, a line drawn back along its cheeks, and its lower lip.
    const mw = 0.12 + 0.07 * jaw, mz = 0.345 + 0.09 * jaw, my = 0.235 - 0.01 * jaw, lips = [[-1, 0.025, -0.1], [-0.5, 0, -0.02], [0, -0.004, 0], [0.5, 0, -0.02], [1, 0.025, -0.1]].map(([x, y, z]) => face(x * mw, my + y, mz + z));
    for (let i = 0; i < 4; i++) { cut(lips[i], lips[i + 1], 0.02 * hh, 0.012 * hh); add('head', lips[i].map((v, k) => v + [0, -0.045, -0.015][k] * hh), lips[i + 1].map((v, k) => v + [0, -0.045, -0.015][k] * hh), 0.032 * hh, 0.032 * hh, { melt: 0.03 * hh }); }
    both((s, m) => {
        add('head', m(face(0.185, 0.42, 0.24)), m(face(0.2, 0.4, 0.2)), 0.1 * hh, 0.1 * hh, { melt: 0.07 * hh });
        add('head', m(face(0.035 + 0.4 * nt, 0.385, 0.385 + 0.75 * nl)), m(face(0.035 + 0.4 * nt, 0.39, 0.36 + 0.6 * nl)), 0.75 * nt * hh, 0.6 * nt * hh, { melt: 0.025 * hh });
        const e = m(face(EYE[0], EYE[1], EYE[2] + 0.015));
        cut(e, e, 1.15 * M.eyeR, 0.35 * M.eyeR);
        if (b.tusks) { const t = b.tusks.long; for (let k = 0; k < 4; k++) add('head', m(face(0.62 * mw + 0.05 * t * k, my - 0.03 + t * k / 4, mz - 0.01 + 0.04 * Math.sin(k))), m(face(0.62 * mw + 0.05 * t * (k + 1), my - 0.03 + t * (k + 1) / 4, mz - 0.01 + 0.04 * Math.sin(k + 1))), 0.034 * hh * (1 - 0.2 * k), 0.034 * hh * (1 - 0.2 * (k + 1)), { melt: 0.008 * hh }); }
        if (b.horns) {
            const { long = 0.6, out = 0.5, back = 0.2 } = b.horns, on = (t) => m(face(0.2 + long * 0.75 * out * Math.sin(1.5 * t), 0.88 + long * 0.8 * Math.sin(1.35 * t), 0.06 - long * back * t * t)), r = (t) => 0.075 * hh * (1 - 0.88 * t);
            for (let k = 0; k < 6; k++) add('head', on(k / 6), on((k + 1) / 6), r(k / 6), r((k + 1) / 6), { melt: 0.012 * hh });
        }
    });
    // Its hair, over its skull and down behind; its beard, from its jaw down its breast.
    if (b.hair) {
        const l = b.hair.long ?? 0.15;
        add('head', face(0, 0.7, -0.13), face(0, 0.76, 0.02), 0.375 * hh, 0.33 * hh, { flat: 0.98 * wide, melt: 0.03 * hh });
        if (l > 0.1) { add('head', face(0, 0.6, -0.2), face(0, 0.2, -0.22), 0.32 * hh, 0.26 * hh, { flat: 1.15 * wide, melt: 0.05 * hh }); add('neck0', face(0, 0.2, -0.22), face(0, 0.2 - 1.6 * l, -0.24 - 0.3 * l), 0.26 * hh, 0.12 * hh, { flat: 1.3 * wide, melt: 0.05 * hh }); }
    }
    if (b.beard) {
        const l = b.beard.long ?? 0.3;
        add('head', face(-0.17, 0.2, 0.2), face(0.17, 0.2, 0.2), 0.14 * hh, 0.14 * hh, { melt: 0.05 * hh });
        add('head', face(0, 0.14, 0.26), face(0, 0.1 - l, 0.3 + 0.1 * l), 0.17 * hh, 0.05 * hh, { flat: 1.35, melt: 0.05 * hh });
        both((s, m) => add('head', m(face(0.02, 0.3, mz + 0.05)), m(face(0.2, 0.22, mz - 0.07)), 0.045 * hh, 0.02 * hh, { melt: 0.02 * hh }));
    }

    // Its arms: its shoulders' caps, upper arms, forearms, and hands of four fingers and a thumb.
    const R = 0.03 * H * limb, sleeve = clad;
    both((s, m) => {
        const [A, E, C, D] = arm.map(m), up = s > 0 ? 'arm+' : 'arm-', low = s > 0 ? 'fore+' : 'fore-', hand = b.hands ?? 1, hr = 0.02 * H * Math.sqrt(hand * limb);
        add('chest', m(spine(0.93, 0, 0.5 * M.w)), A, 1.25 * R, 1.2 * R, { melt: 0.016 * H });
        add(up, A, lerp(A, E, 0.4), 1.22 * R + sleeve, 1.0 * R + sleeve, { melt: 0.01 * H });
        add(up, lerp(A, E, 0.4), E, 1.0 * R + sleeve, 0.8 * R + sleeve, { melt: 0.008 * H });
        add(low, E, lerp(E, C, 0.3), 0.8 * R + sleeve, 0.86 * R + sleeve, { melt: 0.008 * H });
        add(low, lerp(E, C, 0.3), lerp(E, C, 0.94), 0.86 * R + sleeve, 0.58 * R + 1.6 * sleeve, { melt: 0.008 * H });
        // (Its palm is thin across, its back outward.)
        add(low, C, lerp(C, D, 0.5), 0.9 * hr, 1.12 * hr, { flat: 0.55, melt: 0.008 * H });
        const along = D.map((v, i) => v - C[i]);
        for (const [z, l] of [[-0.72, 0.9], [-0.24, 1.02], [0.24, 1], [0.72, 0.84]]) {
            const root = lerp(C, D, 0.48).map((v, i) => v + [0, 0, z * hr][i]), mid = root.map((v, i) => v + 0.3 * l * along[i]), end = root.map((v, i) => v + 0.52 * l * along[i] + [-0.35 * s * hr, 0, 0.1 * hr][i]);
            add(low, root, mid, 0.33 * hr, 0.3 * hr, { melt: 0.002 * H }); add(low, mid, end, 0.3 * hr, 0.24 * hr, { melt: 0.002 * H });
        }
        const th = lerp(C, D, 0.12).map((v, i) => v + [-0.2 * s * hr, 0, 0.6 * hr][i]);
        add(low, th, th.map((v, i) => v + 0.36 * along[i] + [-0.35 * s * hr, 0, 0.9 * hr][i]), 0.42 * hr, 0.27 * hr, { melt: 0.004 * H });
    });

    // Its legs, and its feet, bare with their toes or in boots.
    const thigh = 0.05 * H * limb, trous = W.trousers ? 0.005 * H : 0, boot = W.boots ? 0.005 * H : 0;
    for (const { at: [A, K, N, P, E], bone: first, side } of frame.legs) {
        add('pelvis', [0.75 * A[0], B + 0.01 * H, -0.012 * H], [0.9 * A[0], B - 0.04 * H, -0.02 * H], 0.062 * H * g, 0.055 * H * g, { melt: 0.018 * H });
        add(first, [A[0], A[1] - 0.01 * H, 0], K, thigh + trous, 0.64 * thigh + trous, { melt: 0.012 * H });
        add(first + 1, K, lerp(K, N, 0.35).map((v, i) => v + [0, 0, -0.006 * H][i]), 0.64 * thigh + trous + boot * 0.5, 0.68 * thigh + trous + boot, { melt: 0.01 * H });
        add(first + 1, lerp(K, N, 0.35).map((v, i) => v + [0, 0, -0.006 * H][i]), N, 0.68 * thigh + trous + boot, 0.38 * thigh + 1.4 * trous + 1.6 * boot, { melt: 0.01 * H });
        const r = 0.024 * H * Math.sqrt((b.feet ?? 1) * limb), heel = [N[0], 0.85 * r, N[2] - 0.12 * foot];
        add(first + 2, N, heel, 0.4 * thigh + 1.6 * boot, r, { melt: 0.01 * H });
        add(first + 2, heel, [P[0], 0.72 * r, P[2]], r + boot, 0.8 * r + boot, { flat: 1.25, melt: 0.012 * H });
        add(first + 2, N, [P[0], 0.9 * r, P[2] - 0.08 * foot], 0.4 * thigh + boot, 0.7 * r + boot, { melt: 0.014 * H });
        if (W.boots) add(first + 3, [P[0], 0.75 * r, P[2]], [E[0], 0.72 * r, E[2]], 0.8 * r + boot, 0.66 * r + boot, { flat: 1.4, melt: 0.01 * H });
        else for (const [x, l, k] of [[-0.95, 1.02, 0.52], [-0.35, 0.96, 0.38], [0.1, 0.88, 0.36], [0.52, 0.78, 0.34], [0.92, 0.64, 0.32]]) {
            const root = [P[0] + x * r * side, k * r, P[2] - 0.05 * foot];
            add(first + 3, root, [root[0] + 0.12 * x * r * side, k * r * 0.95, P[2] + (E[2] - P[2]) * l], 1.15 * k * r, k * r, { melt: 0.004 * H });
        }
    }
    return parts;
}

/** What skinned() (lib/nature/beast.js) is given for it, besides its frame and parts. */
export function figureOpts(b, frame) {
    const M = measures(b), { H, hh, B, chin, arm, eyeR, spine, face } = M, C = b.colors, W = b.wears, wide = b.head?.wide ?? 1, fur = b.fur ?? 0, own = 0.11 * hh;
    const long = Math.max(fur, b.hair || b.beard ? own : 0), furry = long ? fur / long : 0, locks = long ? own / long : 0, hairs = C.hair ?? over(b.tint, [0.02, 0.014, 0.01], 0.75), bone = [0.62, 0.55, 0.42];
    const jaw = b.head?.jaw ?? 0.35, my = 0.235 - 0.01 * jaw, mz = 0.345 + 0.09 * jaw, nl = b.nose?.long ?? 0.1, hem = W.robe ? 0.07 * B : 0.6 * B, gown = W.robe ?? W.coat;
    // How far along its arm a place is (0 its shoulder to 3 its fingertips), and how far off its bones.
    const onArm = (p) => {
        let best = [0, 1e9];
        for (let i = 0; i < 3; i++) {
            const a = arm[i], d = arm[i + 1].map((v, k) => v - a[k]), q = p.map((v, k) => v - a[k]), t = clamp((d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1), off = Math.hypot(...q.map((v, k) => v - t * d[k]));
            if (off < best[1]) best = [i + t, off];
        }
        return best;
    };
    const coat = ([x, y, z], n) => {
        const ax = Math.abs(x), u = ax / hh / wide, v = (y - chin[1]) / hh, q = (z - chin[2]) / hh, headed = v > 0.02 && u < 0.6 && Math.abs(q) < 1.2 + nl;
        let c = b.tint, hairy = furry;
        const bare = (tint, k) => { c = over(c, tint, k); hairy *= 1 - k; };
        if (headed) {
            if (C.face) c = over(c, C.face, smooth(0.0, 0.14, q));
            // (Blood nearer the skin at its nose, its cheeks and its lips.)
            const flush = over(c, [0.62 * c[0] + 0.1, 0.4 * c[1], 0.36 * c[2]], 1);
            c = over(c, flush, 0.3 * smooth(0.12, 0.02, Math.hypot(u - 0.2, v - 0.41)) * smooth(0.1, 0.25, q));
            const nose = smooth(0.4, 0.46, q) * smooth(0.14, 0.09, u) * smooth(0.28, 0.34, v) * smooth(0.6, 0.5, v);
            c = over(c, C.nose ?? flush, (C.nose ? 1 : 0.35) * nose);
            const lip = smooth(0.06, 0.03, Math.abs(v - my + 0.015)) * smooth(mz - 0.17, mz - 0.1, q) * smooth(0.25, 0.2, u);
            c = over(c, over(flush, [0.05, 0.02, 0.02], 0.25), 0.55 * lip);
            hairy *= 1 - 0.85 * smooth(0.12, 0.26, q);
            const e = Math.hypot(u - EYE[0], v - EYE[1], q - EYE[2]) * hh / eyeR;
            c = over(c, [0.3 * c[0], 0.22 * c[1], 0.2 * c[2]], 0.6 * smooth(1.9, 1.2, e)); hairy *= smooth(1.2, 2.2, e);
            // (Its eyebrows.)
            if (b.hair || b.beard) { const k = smooth(0.045, 0.02, Math.abs(v - 0.645 + 0.15 * Math.abs(u - 0.15))) * smooth(0.05, 0.08, u) * smooth(0.27, 0.23, u) * smooth(0.28, 0.34, q); c = over(c, hairs, k); hairy = mix(hairy, 0.35 * locks, k); }
            if (b.tusks && q > mz - 0.06 && v > my + 0.02 && v < my + 0.02 + b.tusks.long && u > 0.45 * (0.12 + 0.07 * jaw) && u < 0.2 && q > mz) bare(bone, 1);
        }
        if (C.belly && !gown) c = over(c, C.belly, smooth(0.1, 0.7, n[2]) * smooth(B, B + 0.04 * H, y) * smooth(chin[1], chin[1] - 0.04 * H, y) * smooth(0.09 * H, 0.05 * H, ax));
        const [t, off] = onArm([ax, y, z]), armed = t > 0.12 && ax > 0.8 * M.w && off < (t < 1.9 ? 0.044 * H * M.limb + (gown ? 0.01 * H : 0) : 0.036 * H * Math.sqrt((b.hands ?? 1) * M.limb)), leg = y < B - 0.02 * H && !armed, skirt = gown && y > hem - 0.004 * H && y < B + 0.06 * H && !armed;
        if (leg && !skirt) {
            if (W.trousers) { c = W.trousers; hairy = 0; }
            if (W.boots && y < 0.3 * B) { c = over(W.boots, [0.02, 0.015, 0.01], y < 0.012 * H ? 0.6 : 0); hairy = 0; } else if (C.feet) c = over(c, C.feet, smooth(0.12 * B, 0.07 * B, y));
            if (y < 0.1 * B) hairy *= 0.4;
        } else if (armed) {
            if (t > 1.93) { c = W.gloves ?? (C.hands ? C.hands : c); hairy *= W.gloves ? 0 : 0.25; } else if (gown) { c = gown; hairy = 0; } else if (C.hands) c = over(c, C.hands, smooth(1.5, 1.9, t));
        } else if (!headed && gown && y > hem - 0.004 * H && (y < spine(1)[1] + 0.008 * H || ax > 0.045 * H * M.limb)) { c = gown; hairy = 0; }
        if (W.belt && !armed && !headed) { const [, lo] = spine(0.17), [, hi] = spine(0.28); if (y > lo && y < hi) { c = W.belt; hairy = 0; } }
        // Its hair and its beard, over whatever is under them; its horns bare.
        if (b.hair) {
            const l = b.hair.long ?? 0.15, k = headed || q < -0.1 ? smooth(0.19, 0.12, q - 0.25 * smooth(0.6, 0.95, v)) * smooth(l > 0.1 ? 0.12 - 1.6 * l : 0.4, l > 0.1 ? 0.2 - 1.6 * l : 0.52, v) * (v < 0.3 ? smooth(-0.12, -0.2, q) * smooth(0.5, 0.4, u) : 1) : 0;
            c = over(c, hairs, k); hairy = mix(hairy, locks, k);
        }
        if (b.beard) {
            const l = b.beard.long ?? 0.3, k = Math.max(smooth(0.31, 0.27, v + 0.1 * Math.max(0, u - 0.16)) * smooth(0.07, 0.16, q), 0) * smooth(0.02 - l, 0.1 - l, v) * smooth(0.36, 0.3, u) * smooth(0.02, 0.03, Math.abs(v - my) + 0.2 * smooth(0.1, 0.14, u));
            c = over(c, C.beard ?? hairs, k); hairy = mix(hairy, locks, k);
        }
        if (b.horns && v > 0.97 && u > 0.14) bare(over(C.horns ?? bone, [0.05, 0.04, 0.03], 0.6 * smooth(1.0, 1 + 0.8 * (b.horns.long ?? 0.6), v)), 1);
        return [...c, clamp(hairy, 0, 1)];
    };
    const el = (b.ears?.long ?? 0.2) * hh, out = b.ears?.out ?? 0.25, inner = over(C.ears ?? b.tint, [0.3, 0.12, 0.09], 0.12);
    return {
        cell: Math.max(0.002, H / 250), melt: 0.01 * H, share: 0.014 * H,
        hair: long > 0.001 ? { length: long, shells: Math.round(clamp(12 + 350 * long, 12, 30)), density: clamp(12 / Math.max(0.008, long) + 180, 220, 1400), maxDist: clamp(200 * long + 8 * H, 6, 24) } : null,
        coat,
        more: ({ ear, ball }) => {
            for (const s of [-1, 1]) {
                if (el > 0) { const a = mix(0.35, 1.45, out), w = [s * Math.sin(a), Math.cos(a) * 0.9, -0.35], l = Math.hypot(...w); ear({ side: s, way: w.map((v) => v / l), wide: [0, 0.35, 0.94], long: el, half: Math.min(0.1 * hh, 0.42 * el), cup: 0.03 * hh, point: b.ears?.point ?? 0.1, inner: () => inner, outer: C.ears ?? b.tint }); }
                ball([s * EYE[0] * hh * wide, chin[1] + EYE[1] * hh, chin[2] + (EYE[2] - 0.012) * hh], [eyeR, eyeR, 0.9 * eyeR], b.eyes?.color ?? [0.12, 0.07, 0.03], true);
            }
        },
    };
}

/** How wide, high and deep it is. */
export function figureSize(b) {
    const { H, arm, hh, chin, belly } = measures(b);
    return [2 * arm[2][0] + 0.04 * H, chin[1] + hh * (1 + 0.8 * (b.horns?.long ?? 0)), Math.max(0.25 * H, chin[2] + hh) + belly];
}

/** One on the land, as a Beast is, that can also take a pose, sit, and carry what is in its hands. */
export class Figure extends Beast {
    constructor(scene, body, b, footing, x, z, { yaw = 0 } = {}) {
        super({ createCreature: (o) => scene.createCreature({ ...o, poses: [...o.poses, ...OWN] }) }, body, figureFrame(b), footing, x, z, { yaw });
        Object.assign(this, { m: measures(b), pose: null, seat: null, sat: 0, sits: 0, atOnce: false });
    }
    step(dt) {
        // (It sits when it has a seat, whatever its arms are doing.)
        const c = this.creature, { B, H, limb } = this.m, { pose } = this, sits = (pose === 'sit' || this.seat !== null) && this.going < 0.05;
        const set = (p, w) => (this.atOnce ? c.pose(p, w, 1e4) : c.pose(p, w));
        for (const p of POSES) if (p !== 'sit') set(p, pose === p ? 1 : 0);
        // (An arm that has nothing to do lies in its lap.)
        const free = !pose || pose === 'sit' || pose === 'bow';
        set('lap-', sits && free ? 1 : 0); set('lap+', sits && (free || pose === 'wave' || pose === 'point') ? 1 : 0);
        // Seated, its hips come down to the seat and its knees are bent so that its feet come to the ground, or near it.
        this.sits += (Number(sits) - this.sits) * (this.atOnce ? 1 : Math.min(1, 3 * dt));
        if (this.sits < 0.002) this.sits = 0;
        // (Getting up, it rises from where it sat.)
        if (sits) this.sat = this.seat ?? 0;
        const under = 0.055 * H * limb, hips = (this.seat ?? this.sat) + under, lift = Math.asin(clamp((0.53 * B - hips) / (0.47 * B), -0.2, 0.93));
        set('sit', sits ? 1 : 0); set('knees', sits ? (Math.PI / 2 + lift) / 2.8 : 0);
        c.grounded(sits ? 0 : 1, undefined, this.atOnce);
        c.height -= this.sits * (B - hips);
        super.step(dt);
    }
}

/** The poses a figure has beside those of every rig: what its arms, its back and its legs do. */
const OWN = (() => {
    const turn = (bone, rot, more = {}) => ({ bone, rot, ...more }), both = (bone, [x, y, z], more) => [turn(`${bone}+`, [x, y, z], more), turn(`${bone}-`, [x, -y, -z], more)];
    return [
        { name: 'sit', ease: 3, bones: [turn('loin', [0.12, 0, 0])] },
        ...[['+', 1], ['-', -1]].map(([side, s]) => ({ name: `lap${side}`, ease: 3, bones: [turn(`arm${side}`, [-0.55, 0, 0]), turn(`fore${side}`, [-0.55, -0.25 * s, 0])] })),
        { name: 'knees', ease: 3, bones: [0, 1].flatMap((i) => [turn(`leg${i}.0`, [-2.8, 0, 0]), turn(`leg${i}.1`, [2.8, 0, 0])]) },
        { name: 'wave', ease: 5, rate: 1.5, bones: [turn('arm-', [-0.3, 0, -1.9]), turn('fore-', [-0.2, 0, -0.75], { swing: [0, 0, 0.38] })] },
        { name: 'point', ease: 4, bones: [turn('arm-', [-1.45, 0, 0]), turn('fore-', [0.15, 0, 0])] },
        { name: 'cheer', ease: 5, rate: 1.2, bones: [...both('arm', [-0.2, 0, 2.3], { swing: [0.1, 0, 0] }), ...both('fore', [-0.3, 0, 0.2])] },
        { name: 'fold', ease: 4, bones: [...both('arm', [-0.62, 0, -0.12]), ...both('fore', [-1.25, -1.0, 0])] },
        { name: 'hold', ease: 4, bones: [...both('arm', [-0.35, 0, 0]), ...both('fore', [-1.2, 0, 0])] },
        // (Its left hand up the neck of a lute, its right at the strings before its belly.)
        { name: 'play', ease: 4, rate: 2.2, bones: [turn('arm+', [-0.45, 0, 0.25]), turn('fore+', [-1.5, 0.35, 0]), turn('arm-', [-0.2, 0, -0.2]), turn('fore-', [-1.35, 0.95, 0], { swing: [0.16, 0, 0] })] },
        { name: 'bow', ease: 3, bones: [turn('loin', [0.35, 0, 0]), turn('chest', [0.35, 0, 0]), turn('head', [0.2, 0, 0])] },
    ];
})();

/** Where what it carries is: { bone, at: from the bone, as it stands, level: whether it is kept upright }, by the part's name; none of another name. */
export function figureCarries(b, name) {
    const { arm: [shoulder, , wrist, tip], face, spine, H, limb, belly } = measures(b), frame = figureFrame(b), side = name === 'right hand' ? -1 : 1;
    const at = { head: () => face(0, 0.97, -0.02), shoulder: () => [0.92 * shoulder[0], shoulder[1] + 0.034 * H * limb, shoulder[2]], back: () => spine(0.75, -0.06 * H * limb - 0.2 * belly), belly: () => spine(0.42, 0.062 * H * limb + belly), 'right hand': () => lerp(wrist, tip, 0.45), 'left hand': () => lerp(wrist, tip, 0.45) }[name]?.();
    if (!at) return null;
    const bone = { head: 'head', shoulder: 'chest', back: 'chest', belly: 'chest', 'right hand': 'fore-', 'left hand': 'fore+' }[name];
    return { bone, at: [at[0] * side, at[1], at[2]].map((v, i) => v - frame.at[frame.of[bone]][i]), level: name.endsWith('hand') };
}
