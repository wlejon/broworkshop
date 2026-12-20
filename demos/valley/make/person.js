// person.js — the body of one on two legs (figure.js): its flesh, its hair and
// the cut of its clothes over its frame, and their colours. Each piece of it is
// of one sort (skin, hair, gown, boot...), and a place on it has the colour of
// the sort of piece it lies on; so a collar, a cuff, a hem and a hairline are
// where their own shapes end. Its mouth and its brows are strokes laid on it.
import { fleshOf } from "/lib/nature/anatomy.js";

const mix = (a, b, t) => a + (b - a) * t, lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), over = lerp;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const TAU = 2 * Math.PI;

/** Its measures, what it was not told filled in from its height. */
export function measures(b) {
    const H = b.high, st = b.stout ?? 1, limb = 0.45 + 0.55 * st, broad = b.broad ?? 1, fem = b.shape ?? 0, hh = H * (b.head?.size ?? 0.145), B = H * (b.leg ?? 0.48), S = H - hh - 0.055 * H, T = S - B, a = b.stoop ?? 0;
    // Its back, from its hips (t 0) to between its shoulders (1), bent the more the higher up.
    const bend = 0.85 * a, spine = (t, dz = 0, x = 0) => { const k = bend * t ** 0.6; return [x, B + T * t * Math.cos(k) - dz * Math.sin(k), T * t * Math.sin(k) + dz * Math.cos(k)]; };
    const top = spine(1), out = 0.25 + 1.0 * a, chin = [0, top[1] + 0.055 * H * Math.cos(out), top[2] + (0.055 * H + 0.3 * hh * a) * Math.sin(out) + 0.004 * H];
    // A place on its head: x across, y up from its chin, z forward of its neck, in heads.
    const face = (x, y, z) => [x * hh * (b.head?.wide ?? 1), chin[1] + y * hh, chin[2] + z * hh];
    const w = 0.1 * H * broad * (0.8 + 0.2 * st) * (1 - 0.08 * fem), long = b.arms ?? 1, hang = 0.24 + 0.03 * fem + 0.14 * Math.max(0, st - 1), sh = spine(0.9, 0, w), go = (p, l, o, f) => [p[0] + l * Math.sin(o), p[1] - l * Math.cos(o) * Math.cos(f), p[2] + l * Math.cos(o) * Math.sin(f)];
    const elbow = go(sh, 0.17 * H * long, hang, -0.06), wrist = go(elbow, 0.148 * H * long, hang * 0.5, 0.3), tip = go(wrist, 0.085 * H * (b.hands ?? 1), hang * 0.2, 0.3);
    const hx = 0.05 * H * (0.65 + 0.35 * st), foot = 0.14 * H * (b.feet ?? 1);
    return { H, st, limb, broad, fem, hh, B, S, T, a, spine, chin, face, w, arm: [sh, elbow, wrist, tip], leg: [[hx, B, 0], [1.08 * hx, 0.53 * B, 0.035 * B], [1.12 * hx, 0.085 * B, -0.03 * B], [1.16 * hx, 0.025 * B, -0.03 * B + 0.55 * foot], [1.2 * hx, 0, -0.03 * B + 0.8 * foot]], foot, eyeR: 0.056 * hh * (b.eyes?.size ?? 1), belly: 0.026 * H * Math.max(0, st - 1) };
}

/** How far the place `p` is out of `part`, m: less than 0 within it. */
function outOf(p, { a, b, ra, rb, flat = 1 }) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = l > 1e-12 ? clamp((d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / l, 0, 1) : 0;
    // (It is `flat` across, which is along x but for what lies along x itself.)
    const k = d[0] * d[0] < 0.5 * l ? flat : 1, r = mix(ra, rb, t);
    return (Math.hypot((q[0] - t * d[0]) / k, q[1] - t * d[1], q[2] - t * d[2]) - r) * Math.min(1, k);
}

/** Where its eyes are across and up, in heads. */
const EYE = [0.152, 0.5];
/** The sorts that lie on others. */
const ON = new Set(['trim', 'belt', 'band']);
/** Whether its mouth is one that gapes (a troll's, with its great jaw), and not drawn. */
const gapes = (b) => (b.head?.jaw ?? 0.35) > 0.55;
/** Whether it has a person's ears, round and close to its head. */
const round = (b) => (b.ears?.long ?? 0.2) < 0.36 && (b.ears?.point ?? 0) < 0.5;

/** The parts of its flesh, on its frame, with the cut of its clothes; each with the sort of thing it is, `sort`. */
export function figureParts(b, frame) {
    const M = measures(b), { H, st, limb, broad, fem, hh, B, spine, chin, face, arm, belly, foot } = M, body = fleshOf(frame), { parts, both, cut } = body, W = b.wears;
    const add = (sort, bone, p, q, ra, rb, more = {}) => body.add(bone, p, q, ra, rb, { ...more, sort });
    const clad = W.coat || W.robe ? 0.005 * H : 0, g = 0.6 + 0.4 * st, hip = (0.084 + 0.01 * fem) * H * g, gown = clad ? 'gown' : 'skin', hips = W.trousers && !clad ? 'leg' : gown;
    // Its trunk: each section how far up it, half its width, half its depth, and how far forward.
    const trunk = [[-0.06, 0.84 * hip, 0.062 * H * g, 0], [0.06, hip, 0.067 * H * g, 0.2 * belly], [0.22, 0.95 * hip, 0.061 * H * g + 0.5 * belly, 0.8 * belly], [0.42, (0.074 - 0.012 * fem) * H * (0.5 + 0.5 * st), (0.053 - 0.005 * fem) * H * (0.5 + 0.5 * st) + 0.6 * belly, belly + 0.004 * H],
        [0.66, (0.08 - 0.008 * fem) * H * broad * (0.75 + 0.25 * st), 0.06 * H * (0.65 + 0.35 * st), 0.5 * belly + 0.006 * H], [0.86, (0.083 - 0.007 * fem) * H * broad * (0.8 + 0.2 * st), 0.052 * H * (0.65 + 0.35 * st), 0.001 * H], [0.99, 0.05 * H * broad, 0.037 * H * (0.7 + 0.3 * st), 0]];
    const bone = (t) => (t < 0.2 ? 'pelvis' : t < 0.55 ? 'loin' : 'chest');
    for (let i = 0; i + 1 < trunk.length; i++) {
        const [ta, wa, da, za] = trunk[i], [tb, wb, db, zb] = trunk[i + 1];
        add(i > 1 ? gown : hips, bone((ta + tb) / 2), spine(Math.max(0, ta), za), spine(tb, zb), da + clad, db + clad, { flat: (wa / da + wb / db) / 2, melt: 0.022 * H });
    }
    if (fem > 0.2) both((s, m) => add(gown, 'chest', m(spine(0.69, 0.034 * H, 0.037 * H)), m(spine(0.66, 0.04 * H, 0.036 * H)), 0.034 * H * fem * g + clad, 0.034 * H * fem * g + clad, { melt: 0.03 * H }));
    // The skirts of a coat, to its thighs; of a robe, to its ankles.
    if (clad) {
        // (Folds of cloth hung round its hips, the lower half of each going with the leg it is over.)
        const low = W.robe ? 0.07 * B : 0.62 * B, wide = W.robe ? 1.6 : 1.2, n = 22, trail = W.robe ? 0.018 * H : 0, deep = 0.066 * H * g + 0.6 * belly, half = low + 0.5 * (B - low);
        for (let k = 0; k < n; k++) {
            const a = TAU * (k + 0.5) / n, fold = 1 + 0.06 * (k % 2), at = (y, out) => [Math.sin(a) * hip * out, y, Math.cos(a) * deep * out + 0.5 * belly - trail * Math.max(0, out - 1) / (wide - 1)], r = 0.019 * H * g, mid = at(half, mix(1, wide, 0.5));
            add('gown', 'pelvis', at(B + 0.05 * H, 0.93), mid, r, r, { melt: 0.012 * H });
            add('gown', Math.sin(a) > 0 ? 'leg0.0' : 'leg1.0', mid, at(low + 0.6 * r, wide * fold), r, 0.6 * r, { melt: 0.01 * H });
        }
    }
    if (W.cloak) {
        // It hangs from its shoulders behind, in folds, to its calves.
        const y0 = spine(0.97)[1], low = 0.16 * B, n = 15, lean = spine(0.9)[2];
        for (let k = 0; k < n; k++) {
            const a = Math.PI + 2.9 * ((k + 0.5) / n - 0.5), fold = 1 + 0.07 * (k % 2), at = (y, out, back) => [Math.sin(a) * (M.w + 0.018 * H) * out, y, Math.cos(a) * (0.07 * H * g) * out + back], r = 0.017 * H, mid = at(B + 0.02 * H, 1.1 * fold, 0.35 * lean - 0.01 * H);
            add('cloak', 'chest', at(y0 - 0.022 * H * Math.abs(Math.sin(a)), 0.86, lean), mid, r, r, { melt: 0.012 * H });
            add('cloak', 'pelvis', mid, at(low, 1.32 * fold, -0.03 * H), r, 0.6 * r, { melt: 0.01 * H });
        }
    }

    // Its neck and its head: its skull, its face down to its chin, its brow, cheeks and nose.
    const jaw = b.head?.jaw ?? (0.3 - 0.2 * fem), brow = b.head?.brow ?? (0.2 - 0.2 * fem), nl = b.nose?.long ?? 0.06, nt = 0.042 * (b.nose?.thick ?? 1 - 0.15 * fem), wide = b.head?.wide ?? 1;
    add('head', 'neck1', lerp(spine(1), spine(0.8), 0.3), face(0, 0.28, 0.02), (0.031 - 0.004 * fem) * H * limb, (0.028 - 0.003 * fem) * H * (0.6 + 0.4 * limb), { melt: 0.012 * H });
    const f = { melt: 0.06 * hh };
    add('head', 'head', face(0, 0.64, -0.1), face(0, 0.65, 0.05), 0.355 * hh, 0.34 * hh, { flat: 0.96 * wide, ...f });
    add('head', 'head', face(0, 0.46, 0.1), face(0, 0.2 - 0.02 * jaw, 0.16 + 0.05 * jaw), 0.285 * hh, (0.135 + 0.1 * jaw) * hh, { flat: wide * (1 + 0.35 * jaw), ...f });
    add('head', 'head', face(-0.03, 0.15, 0.235 + 0.05 * jaw), face(0.03, 0.15, 0.235 + 0.05 * jaw), 0.075 * hh, 0.075 * hh, { melt: 0.06 * hh });
    if (brow > 0.1) add('head', 'head', face(-0.18, 0.61, 0.3), face(0.18, 0.61, 0.3), (0.035 + 0.065 * brow) * hh, (0.035 + 0.065 * brow) * hh, { melt: 0.05 * hh });
    both((s, m) => add('head', 'head', m(face(0.165, 0.36, 0.215)), m(face(0.19, 0.4, 0.17)), 0.115 * hh, 0.115 * hh, { melt: 0.08 * hh }));
    // (How far forward its face is, so far across and up it, as it is without its nose.)
    const flesh = parts.filter((p) => p.sort === 'head'), before = (x, y) => { for (let z = 0.75; z > -0.2; z -= 0.006) { const at = face(x, y, z); if (flesh.some((p) => outOf(at, p) < 0.004 * hh)) return z; } return 0.3; };
    const eye = [...EYE, before(...EYE) - 0.5 * M.eyeR / hh];
    parts.eye = eye;
    add('head', 'head', face(0, 0.52, before(0, 0.52) - 0.03), face(0, 0.385 - 0.16 * Math.max(0, nl - 0.2), before(0, 0.385) + nl), 0.03 * hh, 1.2 * nt * hh, { melt: 0.035 * hh });
    // The mouth of one with a great jaw: a line drawn back along its cheeks, and its lower lip.
    const mw = 0.12 + 0.07 * jaw, mz = 0.345 + 0.09 * jaw, my = 0.235 - 0.01 * jaw;
    if (gapes(b)) {
        const lips = [[-1, 0.025, -0.1], [-0.5, 0, -0.02], [0, -0.004, 0], [0.5, 0, -0.02], [1, 0.025, -0.1]].map(([x, y, z]) => face(x * mw, my + y, mz + z));
        for (let i = 0; i < 4; i++) { cut(lips[i], lips[i + 1], 0.02 * hh, 0.012 * hh); add('head', 'head', lips[i].map((v, k) => v + [0, -0.045, -0.015][k] * hh), lips[i + 1].map((v, k) => v + [0, -0.045, -0.015][k] * hh), 0.032 * hh, 0.032 * hh, { melt: 0.03 * hh }); }
    }
    both((s, m) => {
        add('head', 'head', m(face(0.8 * nt, 0.39, before(0, 0.39) + 0.65 * nl)), m(face(0.8 * nt, 0.395, before(0, 0.39) + 0.5 * nl - 0.02)), 0.7 * nt * hh, 0.55 * nt * hh, { melt: 0.025 * hh });
        const e = m(face(...eye));
        // (Its socket open before it, whatever of its brow and cheek has run together there.)
        cut(e, [e[0], e[1], e[2] + 3 * M.eyeR], 1.04 * M.eyeR, 0.25 * M.eyeR);
        if (round(b) && (b.ears?.long ?? 0.2) > 0) { const l = (b.ears?.long ?? 0.2) / 0.2; add('ear', 'head', m(face(0.365, 0.53 + 0.03 * l, -0.02)), m(face(0.35, 0.41, 0.02)), 0.07 * hh * l, 0.045 * hh * l, { flat: 0.5, melt: 0.02 * hh }); }
        if (b.tusks) { const t = b.tusks.long; for (let k = 0; k < 4; k++) add('tusk', 'head', m(face(0.62 * mw + 0.05 * t * k, my - 0.03 + t * k / 4, mz - 0.01 + 0.04 * Math.sin(k))), m(face(0.62 * mw + 0.05 * t * (k + 1), my - 0.03 + t * (k + 1) / 4, mz - 0.01 + 0.04 * Math.sin(k + 1))), 0.034 * hh * (1 - 0.2 * k), 0.034 * hh * (1 - 0.2 * (k + 1)), { melt: 0.008 * hh }); }
        if (b.horns) {
            const { long = 0.6, out = 0.5, back = 0.2 } = b.horns, on = (t) => m(face(0.2 + long * 0.75 * out * Math.sin(1.5 * t), 0.88 + long * 0.8 * Math.sin(1.35 * t), 0.06 - long * back * t * t)), r = (t) => 0.075 * hh * (1 - 0.88 * t);
            for (let k = 0; k < 6; k++) add('horn', 'head', on(k / 6), on((k + 1) / 6), r(k / 6), r((k + 1) / 6), { melt: 0.012 * hh });
        }
    });
    // Its hair: over its skull, swept aside over its brow, before its ears, and as long as it is down behind and over its shoulders.
    if (b.hair) {
        const l = b.hair.long ?? 0.15, bun = b.hair.bun ?? 0, h = { melt: 0.035 * hh };
        add('hair', 'head', face(0, 0.7, -0.13), face(0, b.hat ? 0.7 : 0.75, -0.02), (b.hat ? 0.365 : 0.385) * hh, 0.35 * hh, { flat: 0.98 * wide, ...h });
        add('hair', 'head', face(0, 0.6, -0.17), face(0, 0.34, -0.17), 0.33 * hh, 0.23 * hh, { flat: 1.04 * wide, ...h });
        // (Under a hat what is over its brow is pressed flat.)
        if (l > 0.08 && b.hat) both((s, m) => add('hair', 'head', m(face(0.28, 0.7, 0.1)), m(face(0.345, 0.54, 0.06)), 0.06 * hh, 0.04 * hh, h));
        else if (l > 0.08) {
            add('hair', 'head', face(-0.15, 0.93, 0.13), face(0.17, 0.9, 0.18), 0.12 * hh, 0.1 * hh, h);
            add('hair', 'head', face(-0.15, 0.93, 0.13), face(-0.29, 0.77, 0.14), 0.12 * hh, 0.07 * hh, h);
            add('hair', 'head', face(0.17, 0.9, 0.18), face(0.3, 0.74, 0.13), 0.1 * hh, 0.065 * hh, h);
            both((s, m) => add('hair', 'head', m(face(0.3, 0.75, 0.12)), m(face(0.345, 0.56, 0.06)), 0.07 * hh, 0.04 * hh, h));
        }
        if (l > 0.3) {
            const end = 0.3 - 1.4 * l, y1 = Math.max(end, -0.1);
            add('hair', 'neck0', face(0, 0.34, -0.2), face(0, y1, -0.27), 0.27 * hh, 0.23 * hh, { flat: 1.35 * wide, melt: 0.05 * hh });
            if (end < y1) add('hair', 'chest', face(0, y1, -0.27), face(0, end, -0.27 - 0.1 * l - 0.35 * M.a), 0.23 * hh, 0.1 * hh, { flat: 1.4 * wide, melt: 0.05 * hh });
            both((s, m) => {
                add('hair', 'head', m(face(0.31, 0.62, 0.0)), m(face(0.35, 0.16, -0.06)), 0.12 * hh, 0.11 * hh, h);
                if (l > 0.5) add('hair', 'chest', m(face(0.35, 0.16, -0.06)), m(face(0.33, 0.2 - 0.95 * l, 0.14)), 0.11 * hh, 0.05 * hh, h);
            });
        }
        if (bun) add('hair', 'head', face(0, 0.86, -0.43), face(0, 0.9, -0.46), 0.19 * bun * hh, 0.17 * bun * hh, { melt: 0.02 * hh });
    }
    // Its beard, along its jaw and down its breast, and what is over its lip.
    if (b.beard) {
        const l = b.beard.long ?? 0.3, h = { melt: 0.04 * hh };
        add('beard', 'head', face(-0.1, 0.13, 0.265 + 0.04 * jaw), face(0.1, 0.13, 0.265 + 0.04 * jaw), 0.115 * hh, 0.115 * hh, h);
        add('beard', 'head', face(0, 0.12, 0.27), face(0, 0.08 - l, 0.27 + 0.1 * l + 0.1 * M.a), 0.15 * hh, 0.045 * hh, { flat: 1.4, ...h });
        both((s, m) => {
            add('beard', 'head', m(face(0.33, 0.45, 0.07)), m(face(0.25, 0.19, 0.19)), 0.045 * hh, 0.1 * hh, h);
            add('beard', 'head', m(face(0.02, 0.31, before(0.02, 0.31) + 0.005)), m(face(0.19, 0.235, before(0.19, 0.235))), 0.04 * hh, 0.02 * hh, { melt: 0.02 * hh });
        });
    }

    // Its arms: its shoulders' caps, upper arms, forearms, and hands of four fingers and a thumb.
    const R = 0.0265 * H * limb * (1 - 0.12 * fem), sleeve = clad, bell = W.robe ? 0.013 * H : 0.003 * H;
    both((s, m) => {
        const [A, E, C, D] = arm.map(m), up = s > 0 ? 'arm+' : 'arm-', low = s > 0 ? 'fore+' : 'fore-', hand = b.hands ?? 1, hr = 0.0195 * H * Math.sqrt(hand * limb) * (1 - 0.08 * fem);
        add(gown, 'chest', m(spine(0.9, 0, 0.5 * M.w)), A, 1.2 * R, 1.12 * R, { melt: 0.018 * H });
        // (From its neck down to its shoulder.)
        add(gown, 'chest', m(spine(1.03, -0.006 * H, 0.2 * M.w)), m(spine(0.97, -0.004 * H, 0.78 * M.w)), 0.026 * H * limb, 0.02 * H * limb, { melt: 0.03 * H });
        add(gown, up, A, lerp(A, E, 0.4), 1.14 * R + sleeve, 0.98 * R + sleeve, { melt: 0.01 * H });
        add(gown, up, lerp(A, E, 0.4), E, 0.98 * R + sleeve, 0.8 * R + sleeve, { melt: 0.004 * H });
        add(gown, low, E, lerp(E, C, 0.3), 0.8 * R + sleeve, 0.84 * R + sleeve + 0.3 * (clad && bell), { melt: 0.008 * H });
        add(gown, low, lerp(E, C, 0.3), lerp(E, C, 0.9), 0.84 * R + sleeve + 0.3 * (clad && bell), 0.58 * R + sleeve + (clad && bell), { melt: 0.008 * H });
        if (clad) add('trim', low, lerp(E, C, 0.89), lerp(E, C, 0.97), 0.58 * R + sleeve + bell + 0.003 * H, 0.58 * R + sleeve + bell + 0.003 * H, { melt: 0.002 * H });
        // (Its palm is thin across, its back outward.)
        add('hand', low, lerp(E, C, 0.9), lerp(C, D, 0.5), 0.85 * hr, 1.12 * hr, { flat: 0.6, melt: 0.008 * H });
        const along = D.map((v, i) => v - C[i]);
        for (const [z, l] of [[-0.72, 0.9], [-0.24, 1.02], [0.24, 1], [0.72, 0.84]]) {
            const root = lerp(C, D, 0.48).map((v, i) => v + [0, 0, z * hr][i]), mid = root.map((v, i) => v + 0.3 * l * along[i] + [-0.12 * s * hr, 0, 0][i]), end = root.map((v, i) => v + 0.5 * l * along[i] + [-0.55 * s * hr, 0, 0.1 * hr][i]);
            add('hand', low, root, mid, 0.34 * hr, 0.31 * hr, { melt: 0.002 * H }); add('hand', low, mid, end, 0.31 * hr, 0.25 * hr, { melt: 0.002 * H });
        }
        const th = lerp(C, D, 0.12).map((v, i) => v + [-0.2 * s * hr, 0, 0.6 * hr][i]);
        add('hand', low, th, th.map((v, i) => v + 0.36 * along[i] + [-0.35 * s * hr, 0, 0.9 * hr][i]), 0.42 * hr, 0.27 * hr, { melt: 0.004 * H });
    });

    // Its legs, and its feet, bare with their toes or in boots.
    const thigh = 0.05 * H * limb, trous = W.trousers ? 0.005 * H : 0, boot = W.boots ? 0.006 * H : 0, shod = W.boots ? 'boot' : 'foot';
    for (const { at: [A, K, N, P, E], bone: first, side } of frame.legs) {
        const calf = lerp(K, N, 0.35).map((v, i) => v + [0, 0, -0.006 * H][i]), bootTop = lerp(K, N, 0.42);
        add(hips === 'leg' ? 'leg' : gown, 'pelvis', [0.75 * A[0], B + 0.01 * H, -0.012 * H], [0.9 * A[0], B - 0.04 * H, -0.02 * H], 0.06 * H * g, 0.054 * H * g, { melt: 0.018 * H });
        add('leg', first, [A[0], A[1] - 0.01 * H, 0], K, thigh + trous, 0.64 * thigh + trous, { melt: 0.012 * H });
        add('leg', first + 1, K, calf, 0.64 * thigh + trous, 0.68 * thigh + trous, { melt: 0.01 * H });
        add('leg', first + 1, calf, N, 0.68 * thigh + trous, 0.38 * thigh + trous, { melt: 0.01 * H });
        if (W.boots) {
            add('boot', first + 1, bootTop, N, 0.64 * thigh + trous + boot, 0.4 * thigh + trous + boot, { melt: 0.004 * H });
            add('boot', first + 1, lerp(K, N, 0.4), lerp(K, N, 0.47), 0.68 * thigh + trous + 1.5 * boot, 0.66 * thigh + trous + 1.5 * boot, { melt: 0.002 * H });
        }
        const r = 0.024 * H * Math.sqrt((b.feet ?? 1) * limb), heel = [N[0], 0.85 * r, N[2] - 0.12 * foot];
        add(shod, first + 2, N, heel, 0.4 * thigh + 1.6 * boot, r, { melt: 0.01 * H });
        add(shod, first + 2, heel, [P[0], 0.72 * r, P[2]], r + boot, 0.8 * r + boot, { flat: 1.25, melt: 0.012 * H });
        add(shod, first + 2, N, [P[0], 0.9 * r, P[2] - 0.08 * foot], 0.4 * thigh + boot, 0.7 * r + boot, { melt: 0.014 * H });
        if (W.boots) add('boot', first + 3, [P[0], 0.75 * r, P[2]], [E[0], 0.72 * r, E[2]], 0.8 * r + boot, 0.66 * r + boot, { flat: 1.4, melt: 0.01 * H });
        else for (const [x, l, k] of [[-0.95, 1.02, 0.52], [-0.35, 0.96, 0.38], [0.1, 0.88, 0.36], [0.52, 0.78, 0.34], [0.92, 0.64, 0.32]]) {
            const root = [P[0] + x * r * side, k * r, P[2] - 0.05 * foot];
            add('foot', first + 3, root, [root[0] + 0.12 * x * r * side, k * r * 0.95, P[2] + (E[2] - P[2]) * l], 1.15 * k * r, k * r, { melt: 0.004 * H });
        }
    }

    // What goes round it, close over whatever it wears there: a place `off` m out from all of `under`, up its back by t and round it by a (0 before it).
    const limbs = new Set(['arm+', 'arm-', 'fore+', 'fore-'].map((n) => frame.of[n])), about = (under, t, a, off) => { const on = parts.filter((p) => under.includes(p.sort) && !limbs.has(p.bone)); for (let r = 0.02 * H; ; r += 0.0015 * H) { const at = spine(t, r * Math.cos(a) + 0.5 * belly, r * Math.sin(a)); if (r > 0.3 * H || !on.some((p) => outOf(at, p) < off)) return at; } };
    const band = (sort, bone, at, r) => { for (let i = 0; i + 1 < at.length; i++) add(sort, bone, at[i], at[i + 1], r, r, { melt: 0.002 * H }); };
    if (W.belt) {
        const on = Array.from({ length: 25 }, (_, i) => about(['gown', 'skin', 'leg'], 0.31, TAU * i / 24, 0.0135 * H));
        band('belt', 'loin', on, 0.0115 * H);
        band('trim', 'loin', [-0.011, 0.011].map((x) => [x * H, on[0][1], on[0][2] + 0.005 * H]), 0.0115 * H);
    }
    if (clad) band('trim', 'chest', Array.from({ length: 17 }, (_, i) => about(['head'], 1.1 - 0.06 * Math.cos(TAU * i / 16), TAU * i / 16, 0.009 * H)), 0.0125 * H);
    if (W.cloak) band('band', 'chest', Array.from({ length: 13 }, (_, i) => { const a = 1.8 * (i / 6 - 1); return about(['gown'], 0.92 + 0.13 * (a / 1.8) ** 2, a, 0.013 * H); }), 0.013 * H);
    return parts;
}

/** What skinned() (lib/nature/beast.js) is given for it, besides its frame and parts. */
export function figureOpts(b, frame) {
    const M = measures(b), { H, hh, B, chin, eyeR, face, fem } = M, C = b.colors, W = b.wears, wide = b.head?.wide ?? 1, fur = b.fur ?? 0, own = 0.07 * hh, parts = figureParts(b, frame), eye = parts.eye;
    const long = Math.max(fur, b.hair || b.beard ? own : 0), furry = long ? fur / long : 0, locks = long ? own / long : 0, hairs = C.hair ?? over(b.tint, [0.02, 0.014, 0.01], 0.75), bone = [0.62, 0.55, 0.42], jaw = b.head?.jaw ?? 0.3 - 0.2 * fem, nl = b.nose?.long ?? 0.06;
    const gown = W.robe ?? W.coat ?? b.tint, hand = W.gloves ?? C.hands ?? b.tint, sides = { skin: b.tint, head: b.tint, ear: C.ears ?? b.tint, hair: hairs, beard: C.beard ?? hairs, horn: C.horns ?? bone, tusk: bone, gown, trim: W.trim ?? over(gown, [0.75, 0.68, 0.5], 0.32), belt: W.belt, cloak: W.cloak, band: W.cloak, hand, leg: W.trousers ?? b.tint, boot: W.boots, foot: C.feet ?? b.tint };
    const hairy = { skin: furry, head: furry, ear: 0.4 * furry, leg: W.trousers ? 0 : furry, foot: 0.4 * furry, hand: W.gloves ? 0 : 0.25 * furry, hair: locks, beard: locks };
    // The parts of each sort, with how low and high each comes: only those near a place are asked how near.
    const sorts = Object.entries(Object.groupBy(parts.filter((p) => !p.cut), (p) => p.sort)).map(([sort, of]) => [sort, of.map((p) => { const r = Math.max(p.ra, p.rb) + 0.03 * H; return [Math.min(p.a[1], p.b[1]) - r, Math.max(p.a[1], p.b[1]) + r, p]; })]);
    const flush = [Math.min(1, 1.05 * b.tint[0]), 0.62 * b.tint[1], 0.58 * b.tint[2]];
    // (Ears held up have their backs outward; held out to the side they are open to the front.)
    const turned = (out) => { const y = mix(0.35, -0.95, out), z = mix(0.94, 0.3, out), l = Math.hypot(y, z); return [0, y / l, z / l]; };
    let seen = [];
    const coat = (p, n) => {
        let best = 1e9, next = 1e9, is = 'skin', other = 'skin';
        for (const [sort, of] of sorts) {
            let d = 1e9;
            for (const [low, high, part] of of) if (p[1] > low && p[1] < high) d = Math.min(d, outOf(p, part));
            // (What lies on its clothes ends soon after its own edge; a cloak covers all it is near.)
            if (ON.has(sort)) d += 4 * Math.max(0, d - 0.005 * H) - 0.002 * H;
            if (sort === 'cloak') d -= 0.014 * H;
            if (d < best) { next = best; other = is; best = d; is = sort; } else if (d < next) { next = d; other = sort; }
        }
        const t = 0.5 * smooth(0.002 * H, 0, next - best);
        let c = over(sides[is], sides[other], t), hair = mix(hairy[is] ?? 0, hairy[other] ?? 0, t);
        const u = Math.abs(p[0]) / hh / wide, v = (p[1] - chin[1]) / hh, q = (p[2] - chin[2]) / hh;
        if (v > -0.05 && q > 0.05 && u < 0.5) seen.push(p[0], p[1], p[2]);
        if (is === 'head' && v > 0) {
            if (C.face) c = over(c, C.face, smooth(0.0, 0.14, q));
            // (Blood nearer the skin at its cheeks and its nose.)
            c = over(c, flush, 0.28 * smooth(0.14, 0.02, Math.hypot(u - 0.205, v - 0.34)) * smooth(0.1, 0.25, q));
            const nose = smooth(0.09, 0.03, u) * smooth(0.33, 0.37, v) * smooth(0.5, 0.42, v) * smooth(0.3, 0.42, q);
            c = over(c, C.nose ?? flush, (C.nose ? 1 : 0.4) * nose);
            hair *= 1 - 0.9 * smooth(0.05, 0.2, q);
            c = over(c, c.map((x) => 0.5 * x), 0.5 * smooth(1.35, 1.0, Math.hypot(u - eye[0], v - eye[1]) * hh / eyeR) * smooth(0.1, 0.2, q));
        }
        if (is === 'skin' && C.belly) c = over(c, C.belly, smooth(0.1, 0.7, n[2]) * smooth(B, B + 0.04 * H, p[1]) * smooth(0.09 * H, 0.05 * H, Math.abs(p[0])));
        if (is === 'boot' && p[1] < 0.012 * H) c = over(c, [0.02, 0.015, 0.01], 0.6);
        if (is === 'horn') c = over(c, [0.05, 0.04, 0.03], 0.6 * smooth(1.0, 1 + 0.8 * (b.horns.long ?? 0.6), v));
        return [...c, clamp(hair, 0, 1)];
    };
    const el = (b.ears?.long ?? 0.2) * hh, out = b.ears?.out ?? 0.25, inner = over(C.ears ?? b.tint, [0.3, 0.12, 0.09], 0.12);
    return {
        cell: Math.max(0.002, H / 260), melt: 0.01 * H, share: 0.014 * H,
        hair: long > 0.001 ? { length: long, shells: Math.round(clamp(12 + 350 * long, 12, 30)), density: clamp(12 / Math.max(0.008, long) + 180, 220, 1400), maxDist: clamp(200 * long + 8 * H, 6, 24) } : null,
        coat,
        more: ({ ear, ball, vertex, sheet }) => {
            const front = seen;
            seen = [];
            /** How far forward it is there, as it was made: the foremost of the nearest of it. */
            const at = (x, y) => { let z = -1e9; for (let r = 0.02 * hh; z < -1e8 && r < hh; r *= 1.6) for (let i = 0; i < front.length; i += 3) if (Math.abs(front[i] - x) < r && Math.abs(front[i + 1] - y) < r) z = Math.max(z, front[i + 2]); return z; };
            // A stroke over its face through [across, up, how thick], in heads.
            const stroke = (points, color) => {
                const on = points.map(([u, v]) => [u * hh * wide, chin[1] + v * hh]), rows = on.map(([x, y], i) => {
                    const a = on[Math.max(0, i - 1)], c = on[Math.min(on.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]), r = points[i][2] * hh, nx = -(c[1] - a[1]) / l, ny = (c[0] - a[0]) / l;
                    return [-1, 0, 1].map((k) => { const px = x + k * r * nx, py = y + k * r * ny, e = 0.04 * hh, n = [at(px - e, py) - at(px + e, py), at(px, py - e) - at(px, py + e), 2 * e], s = Math.hypot(...n); return vertex([px, py, at(px, py) + (k ? 0.004 : 0.012) * hh], n.map((v) => v / s), color, 0, frame.of.head); });
                });
                sheet(rows, false); sheet(rows, true);
            };
            if (!gapes(b) && !b.beard) { const w = 0.1 + 0.07 * jaw; stroke(Array.from({ length: 9 }, (_, i) => { const s = i / 4 - 1; return [s * w, 0.232 + 0.03 * s * s, 0.004 + (0.008 + 0.005 * fem) * (1 - s * s)]; }), fem > 0.5 ? over(flush, [0.45, 0.05, 0.06], 0.6) : over(flush, [0.12, 0.03, 0.025], 0.6)); }
            for (const s of [-1, 1]) {
                if (b.hair || b.beard) stroke(Array.from({ length: 6 }, (_, i) => { const t = i / 5; return [s * (0.075 + 0.16 * t), 0.625 + 0.035 * Math.sin(2.2 * t) - 0.012 * t - 0.02 * (b.head?.brow ?? 0), (0.017 - 0.005 * fem) * (1 - 0.65 * t)]; }), over(hairs, [0.02, 0.014, 0.01], 0.25));
                if (el > 0 && !round(b)) { const a = mix(0.35, 1.45, out), w = [s * Math.sin(a), Math.cos(a) * 0.9, -0.35], l = Math.hypot(...w); ear({ side: s, way: w.map((v) => v / l), wide: turned(out), long: el, half: Math.min(0.15 * hh, 0.42 * el), cup: 0.03 * hh, point: b.ears?.point ?? 0.1, inner: () => inner, outer: C.ears ?? b.tint }); }
                ball(face(s * eye[0], eye[1], eye[2]), [eyeR, 1.12 * eyeR, 0.95 * eyeR], b.eyes?.color ?? [0.05, 0.025, 0.012], true);
            }
        },
    };
}
