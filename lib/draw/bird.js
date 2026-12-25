// bird.js — a small round bird: on the wing, seen from any side; sitting far off, a few strokes; and sitting near, somebody.
//
//   import { drawFlying, drawSmall, createPercher } from '/lib/draw/bird.js';
//   drawFlying(ctx, b, { x, y, scale: 18, colors });      // b of flock.at(t): to, up, wing, fold, brake
//   drawSmall(ctx, b, { x, y, scale: 18, colors, turn });      // the same bird on its twig
//   const bird = createPercher({ colors });
//   bird.draw(ctx, { x, y, scale: 1, turn: -0.6, look: 0.4, lids: 0.3, puff: 0.5, beak: 0.2, lean: 0.1, squash: 0.1, wings: 0 }, { seed, width: 4 });
//
// `scale` is a bird's length from beak to tail on the page. On the wing it is worked out in the round and laid flat: `to`
// is the way it goes, `up` the way its back is, `wing` 1 up to -1 down, `fold` 0 open to 1 shut, `brake` 0 to 1 the body
// thrown up and the tail spread before it lands. With `line` it is drawn near, with a pen, an eye and its feathers.
// `light` is the way the light comes from: what of the wings is turned to it is lit, and so a whole flock flashes as it turns.
//
// Near, a percher sits at x, y (its feet), 200 high at scale 1: `turn` the way its body faces (radians, 0 to us, positive to the right), `look` how
// much further its head does, `nod` down, `lids` 0 open to 1 shut, -1 stared open, or [left, right], `gaze` [aside, down], `puff` its feathers up, `squash` pressed from the sides (- pressed down),
// `lean` radians, `beak` how far open, `wings` 0 shut to 1 spread, `flap` -1 down to 1 up, `ruffle` feathers on end.
import { createFigure, egg } from '/lib/draw/figure.js';
import { handLine, ink } from '/lib/draw/line.js';

export const DUSK = { back: '#2c2438', wing: '#3a2f49', under: '#6d5262', breast: '#8a6468', lit: '#f0a070', beak: '#d99a4e', line: '#1d1728', eye: '#fff4df' };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const mixed = {}, mix = (a, b, k) => { const q = Math.round(k * 12), n = a + b + q; return (mixed[n] ??= '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - q / 12) + parseInt(b.slice(i, i + 2), 16) * q / 12).toString(16).padStart(2, '0')).join('')); };
const poly = (ctx, p, color) => { ctx.fillStyle = color; ctx.beginPath(); for (let i = 0; i < p.length; i++) if (i) ctx.lineTo(p[i][0], p[i][1]); else ctx.moveTo(p[i][0], p[i][1]); ctx.closePath(); ctx.fill(); };

// The body, along the way it goes [f, up], from the beak over the back to the tail and home under the belly; and a wing, [out, back] from the shoulder.
const BODY = [[0.47, 0.012], [0.445, 0.07], [0.39, 0.115], [0.31, 0.14], [0.2, 0.135], [0.02, 0.13], [-0.16, 0.08], [-0.3, 0.025], [-0.3, -0.035], [-0.14, -0.13], [0.03, -0.18], [0.19, -0.155], [0.32, -0.095], [0.41, -0.05], [0.46, -0.02]];
const ARM = [[0, 0.1], [0.2, 0.17], [0.34, 0.16]], HAND = [[0.34, 0.16], [0.56, 0.07], [0.86, -0.16]], TRAIL = [[0.86, -0.16], [0.66, -0.15], [0.5, -0.15], [0.34, -0.17], [0.16, -0.19], [0, -0.17]];

/** A bird on the wing. */
export function drawFlying(ctx, b, { x, y, scale, colors = DUSK, light = [-0.9, 0.1, 0.3], line = 0, seed = 1, haze = null, far = 0 }) {
    let f = unit(b.to), u = b.up; const d = f[0] * u[0] + f[1] * u[1] + f[2] * u[2]; u = unit([u[0] - f[0] * d, u[1] - f[1] * d, u[2] - f[2] * d]);
    if (b.brake > 0.01) { const a = 1.05 * b.brake, c = Math.cos(a), s = Math.sin(a), g = f; f = unit([g[0] * c + u[0] * s, g[1] * c + u[1] * s, g[2] * c + u[2] * s]); u = unit([u[0] * c - g[0] * s, u[1] * c - g[1] * s, u[2] * c - g[2] * s]); }
    // (y is down here and z toward us, so right is up × forward the other way about.)
    const r = cross(f, u), at = (a, q, h) => [x + (f[0] * a + r[0] * q + u[0] * h) * scale, y + (f[1] * a + r[1] * q + u[1] * h) * scale], deep = (a, q, h) => f[2] * a + r[2] * q + u[2] * h, tone = (c) => (haze ? mix(c, haze, far) : c);
    const wings = [-1, 1].map((s) => {
        // The arm goes first and the hand comes after; shut, both lie back along the body.
        const lift = 0.16 + 0.95 * b.wing, hand = lift - 0.5 * (b.wing > 0 ? 0.35 : -0.55) - 0.1, k = 1 - 0.72 * b.fold, back = 0.42 * b.fold, ca = Math.cos(lift), sa = Math.sin(lift), ch = Math.cos(hand), sh = Math.sin(hand);
        const put = ([o, a]) => { const w = Math.min(o, 0.34) * k, t = Math.max(0, o - 0.34) * k * (1 + 0.12 * b.brake); return [a * (1 - 0.35 * b.fold) + 0.05 - back * o * 1.3, s * (0.07 + w * ca + t * ch), 0.05 + w * sa + t * sh]; }, edge = [...ARM, ...HAND.slice(1), ...TRAIL.slice(1)].map(put);
        // Which side of it we see, and how it takes the light.
        const n = unit([r[0] * -s * Math.sin((lift + hand) / 2) + u[0] * Math.cos((lift + hand) / 2), r[1] * -s * Math.sin((lift + hand) / 2) + u[1] * Math.cos((lift + hand) / 2), r[2] * -s * Math.sin((lift + hand) / 2) + u[2] * Math.cos((lift + hand) / 2)]), top = n[2] > 0, side = top ? 1 : -1, lit = Math.max(0, side * (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]));
        return { s, edge: edge.map((p) => at(...p)), z: deep(...edge[4]), color: tone(mix(top ? colors.wing : colors.under, colors.lit, 0.85 * lit ** 2.2)), top, put };
    }).sort((a, b) => a.z - b.z);
    const body = BODY.map(([a, h]) => [a, h]), flat = Math.abs(u[2]), wide = 0.145;
    // The body seen from the side is its own outline, from above or below a spindle: each place as far out as the one or the other.
    const spine = (a, h) => { const c = at(a, 0, 0), v = [u[0], u[1]], q = [r[0], r[1]], hv = h * scale, hw = Math.sign(h) * Math.min(Math.abs(h) * 1.1, wide) * scale, along = [f[0], f[1]], al = Math.hypot(...along); if (al < 0.05) return [c[0] + hv * v[0], c[1] + hv * v[1]]; let nx = -along[1] / al, ny = along[0] / al; if (nx * v[0] + ny * v[1] < 0) { nx = -nx; ny = -ny; } const ext = Math.hypot(hv * (v[0] * nx + v[1] * ny), hw * (q[0] * nx + q[1] * ny)); return [c[0] + Math.sign(h) * ext * nx, c[1] + Math.sign(h) * ext * ny]; };
    const outline = body.map(([a, h]) => spine(a, h)), round = Math.hypot(f[0], f[1]) < 0.55, open = 0.06 + 0.13 * b.brake + 0.03 * (1 - b.fold), tail = [[-0.2, -0.05, 0], [-0.52, -open, -0.02], [-0.55, 0, -0.02], [-0.52, open, -0.02], [-0.2, 0.05, 0]].map((p) => at(...p)), back = tone(colors.back), pen = (p, w = 1, k = 0) => line && handLine(ctx, p, { closed: true, width: line * w, color: colors.line, seed: seed + k, reach: scale * 1.6 });
    const wing = (w, k) => {
        poly(ctx, w.edge, w.color); if (!line) return;
        // Feathers: the hand's, fanned from the wrist, and one line where the arm's end.
        const st = (a, b, l) => { const p = at(...w.put(a)), q = at(...w.put(b)); ink(ctx, [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q], { width: line * l, color: w.top ? mix(colors.wing, colors.line, 0.6) : mix(colors.under, colors.line, 0.45), seed: seed + k }); };
        for (const [i, q] of [[0.78, -0.13], [0.68, -0.12], [0.58, -0.12], [0.47, -0.12], [0.36, -0.13], [0.24, -0.15], [0.12, -0.15]].entries()) st([0.3 + 0.35 * q[0], 0.06 - 0.02 * i], q, 0.6); st([0.04, -0.03], [0.44, 0.04], 0.55); pen(w.edge, 1, 7 * k + 3);
    };
    const nose = at(0.42, 0, 0), under = u[2] < 0;
    wing(wings[0], 1); if (f[2] > 0) { poly(ctx, tail, back); pen(tail, 0.9, 4); }
    const beak = [at(0.45, -0.03, 0.02), at(0.62, 0, -0.015), at(0.45, 0.03, -0.02), at(0.45, 0, 0.035)]; if (f[2] <= 0.2) { poly(ctx, beak, tone(colors.beak)); }
    poly(ctx, outline, back);
    if (round) { ctx.beginPath(); ctx.ellipse(x + f[0] * 0.02 * scale, y + f[1] * 0.02 * scale, 0.125 * scale, 0.125 * scale, 0, 0, 7); ctx.fill(); }
    if (scale > 9 && (under || flat < 0.75)) { const low = [[0.4, -0.045], [0.31, -0.098], [0.19, -0.152], [0.03, -0.176], [-0.14, -0.127], [-0.26, -0.045], [-0.1, -0.03], [0.1, -0.035], [0.28, -0.02]]; poly(ctx, low.map(([a, h]) => spine(a, h)), tone(colors.breast)); }
    if (line) { pen(outline, 1, 9); poly(ctx, beak, colors.beak); pen(beak, 0.7, 5); }
    if (f[2] <= 0) { poly(ctx, tail, back); pen(tail, 0.9, 4); }
    if (line && f[2] > -0.75) { const s = r[2] > 0 ? 1 : -1, e = at(0.36, 0.07 * s, 0.045), k = scale * 0.024; ctx.fillStyle = colors.eye; ctx.beginPath(); ctx.arc(e[0], e[1], k * 1.25, 0, 7); ctx.fill(); ctx.fillStyle = colors.line; ctx.beginPath(); ctx.arc(e[0] + f[0] * k * 0.3, e[1], k * 0.85, 0, 7); ctx.fill(); }
    else if (scale > 40 && !line) { ctx.fillStyle = colors.eye; ctx.beginPath(); ctx.arc(nose[0], nose[1], scale * 0.02, 0, 7); ctx.fill(); }
    wing(wings[1], 2);
}

/** A bird on its twig, far off: a round body, a head sunk in it, a tail. `turn` -1 to the left to 1 to the right; `perk` 0 asleep to 1 up; feet at x, y. */
export function drawSmall(ctx, { fold = 1, wing = 0 }, { x, y, scale, colors = DUSK, turn = 1, perk = 0.4, lean = 0, light = -1, haze = null, far = 0 }) {
    const tone = (c) => (haze ? mix(c, haze, far) : c), k = scale, c = Math.cos(lean), s = Math.sin(lean), at = (a, b) => [x + (a * c - b * s) * k, y + (a * s + b * c) * k], ell = (a, b, w, h, r, color) => { const p = at(a, b); ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(p[0], p[1], w * k, h * k, r + lean, 0, 7); ctx.fill(); }, back = tone(colors.back);
    poly(ctx, [at(-turn * 0.1, -0.12), at(-turn * 0.42 - 0.05, 0.2), at(-turn * 0.42 + 0.05, 0.22), at(turn * 0.05, -0.06)], back);
    if (fold < 0.95) for (const q of [-1, 1]) { const h = -0.28 - 0.5 * wing * (1 - fold), o = q * (0.18 + 0.62 * (1 - fold)); poly(ctx, [at(q * 0.08, -0.36), at(o, h - 0.1), at(o * 0.8, h + 0.12), at(q * 0.08, -0.12)], tone(colors.wing)); }
    ell(0, -0.21, 0.2, 0.225, turn * 0.32, back); ell(turn * 0.09, -0.39 - 0.07 * perk, 0.125, 0.12, 0, back); const h = at(turn * 0.09, -0.4 - 0.07 * perk);
    if (Math.abs(turn) > 0.2) poly(ctx, [[h[0] + turn * 0.1 * k, h[1] - 0.03 * k], [h[0] + turn * 0.23 * k, h[1] + 0.02 * k], [h[0] + turn * 0.09 * k, h[1] + 0.05 * k]], tone(colors.beak));
    if (scale > 9) ell(turn * 0.08, -0.19, 0.11, 0.15, turn * 0.3, tone(colors.breast)); if (scale > 12) ell(0.13 * light, -0.27, 0.035, 0.13, 0.25 * light, tone(mix(colors.back, colors.lit, 0.75)));
}

/** A bird near enough to be somebody. */
export function createPercher({ colors = DUSK } = {}) {
    const C = colors, tall = (p) => 1 + 0.2 * (p.squash ?? 0) - 0.05 * (p.puff ?? 0), wide = (p) => (1 + 0.17 * (p.puff ?? 0)) * (1 - 0.3 * (p.squash ?? 0));
    const figure = createFigure({
        ink: C.line, width: 4, joints: { body: { at: [0, 0, 0] }, head: { of: 'body', at: [0, -128, 10] } },
        parts: [
            { name: 'tail', on: 'body', layer: (z) => (z > 0 ? 6 : -4), fill: C.back, limb: [] },
            { name: 'body', on: 'body', layer: 0, fill: C.back, rings: (p) => { const k = wide(p), h = tall(p); return [[-150, 6, 6, 4], [-142, 40, 40, 6], [-122, 58, 58, 8], [-92, 70, 73, 10], [-58, 75, 79, 6], [-28, 63, 66, 0], [-8, 36, 38, -6], [0, 8, 8, -8]].map(([y, w, d, z]) => [y * h, w * k, d * k, z]); },
                marks: (p) => { const h = tall(p); return [{ edge: [[-40, -128 * h], [0, -134 * h], [40, -128 * h], [56, -90 * h], [52, -48 * h], [30, -10 * h], [0, -4 * h], [-30, -10 * h], [-52, -48 * h], [-56, -90 * h]], fill: C.breast, line: false },
                    ...[[-22, -92], [8, -84], [30, -98], [-8, -62], [22, -58], [-34, -60], [4, -36], [-20, -34]].map(([l, y]) => ({ line: [[l - 7, y * h], [l, y * h + 6], [l + 7, y * h]], width: 2.4, color: mix(C.breast, C.line, 0.5) }))]; } },
            ...[-1, 1].map((s) => ({ name: s < 0 ? 'wingL' : 'wingR', on: 'body', layer: 2, fill: C.wing, limb: [] })), ...[-1, 1].map((s) => ({ name: s < 0 ? 'openL' : 'openR', on: 'body', layer: -1, fill: C.wing })),
            { name: 'head', on: 'head', layer: 4, fill: C.back, rings: egg(-6, 53, 48, 53, { foot: 0.96 }), open: [[0, 44, 0, 46], [30, 36, 0, 30], [-30, 36, 0, 30]],
                marks: (p) => {
                    const g = p.gaze ?? [0, 0], eyes = [];
                    eyes.push({ edge: [[-48, 6], [-26, 14], [0, 10], [26, 14], [48, 6], [44, 34], [0, 40], [-44, 34]], fill: C.breast, line: false });
                    for (const s of [-1, 1]) {
                        const lid = (Array.isArray(p.lids) ? p.lids[s < 0 ? 0 : 1] : p.lids) ?? 0, l = Math.min(1, Math.max(0, lid)), wideEyed = Math.max(0, -lid), h = 12.5 * (1 - l) * (1 + 0.3 * wideEyed), w = 11.5 * (1 + 0.15 * wideEyed);
                        if (h > 2.2) { eyes.push({ dot: [s * 43, -10 + 5 * l, w, h], fill: C.eye, cheat: 8, width: 2.6 }, { dot: [s * 42 + g[0] * 6, -9 + 6 * l + g[1] * 4, 6.4 * (1 - 0.12 * wideEyed), Math.min(7.2 * (1 - 0.12 * wideEyed), h * 0.86)], fill: C.line, line: false, cheat: 8 }); if (l < 0.4) eyes.push({ dot: [s * 42 + g[0] * 6 - 3, -13 + 6 * l + g[1] * 4, 2, 2.3], fill: '#ffffff', line: false, cheat: 8 }); }
                        else eyes.push({ line: [[s * 43 - 13, -6], [s * 43 - 5, -0.5], [s * 43 + 5, -0.5], [s * 43 + 13, -6]], width: 3.6, color: C.eye, keep: 0.5, cheat: 8 });
                    } return eyes;
                } },
            { name: 'beak', on: 'head', layer: 5, fill: C.beak, limb: [] }, { name: 'jaw', on: 'head', layer: 4.5, fill: mix(C.beak, C.line, 0.3), limb: [] }, { name: 'tuft', on: 'head', layer: 3, fill: C.back, limb: [] },
        ],
    });
    return {
        /** `scale` 1 is 200 px high; `width` its pen. */
        draw(ctx, p, { seed = 1, width = 4, paint = null } = {}) {
            const { x, y, scale = 1, turn = 0, look = 0, nod = 0, lean = 0, tilt = 0, beak = 0, wings = 0, ruffle = 0, flap = 0 } = p, h = tall(p), w = wide(p), yaw = turn + look, ry = (a) => [Math.sin(a), Math.cos(a)], [bs, bc] = ry(turn);
            // Everything of the body's is worked out in its own round, and turned with it; the head's likewise.
            const lift = (q) => { const [a, b, c] = q, c2 = Math.cos(lean), s2 = Math.sin(lean), X = a * bc + c * bs, Z = -a * bs + c * bc; return [X * c2 - b * s2, X * s2 + b * c2, Z, q[3]]; }, neck = lift([0, -128 * h, 10, 0]);
            const [hs, hc] = ry(yaw), ch = Math.cos(tilt + lean), sh = Math.sin(tilt + lean), cn = Math.cos(nod), sn = Math.sin(nod), on = ([a, b, c, r]) => { const B = b * cn + c * sn, D = -b * sn + c * cn, X = a * hc + D * hs, Z = -a * hs + D * hc; return [neck[0] + X * ch - B * sh, neck[1] + X * sh + B * ch, neck[2] + Z, r]; };
            const wing = (s) => [[60 * w * s, -104 * h, 6, 17], [70 * w * s, -74 * h, -4, 25], [62 * w * s, -42 * h, -26, 19], [38 * w * s, -14 * h, -56, 8]].map(lift);
            // Open, it is an arm, a hand, and feathers fanned from them; it goes from hung (flap -1) to thrown up (1).
            const open = (s) => {
                const a = 0.15 + 0.75 * flap, spread = 0.35 + 0.65 * wings, S = [54 * w, -100 * h], E = [S[0] + 74 * spread * Math.cos(a), S[1] - 74 * spread * Math.sin(a)], tips = Array.from({ length: 8 }, (_, i) => { const u = i / 7, b = a + 0.25 - 1.75 * u, l = (118 - 44 * u) * spread, k = Math.max(0, u - 0.35) / 0.65, c = [E[0] + (S[0] - E[0]) * k * 0.9, E[1] + (S[1] - E[1]) * k * 0.9]; return [c[0] + l * Math.cos(b), c[1] - l * Math.sin(b), c]; });
                const at = ([X, Y], z = -14) => lift([X * s, Y, z, 0]).slice(0, 3), edge = [S, [S[0] + 30 * spread * Math.cos(a + 0.3), S[1] - 30 * spread * Math.sin(a + 0.3) - 5], E]; tips.forEach((t, i) => { edge.push([t[0], t[1]]); const n = tips[i + 1]; if (n) edge.push([(t[0] + n[0]) / 2 * 0.93 + E[0] * 0.07, (t[1] + n[1]) / 2 * 0.93 + E[1] * 0.07]); }); edge.push([S[0] - 12, S[1] + 48 * h]);
                return { outline: edge.map((q) => at(q)), marks: tips.slice(1).map((t) => ({ line: [[0.35, 0], [0.62, 0], [0.88, 0]].map(([k]) => at([t[2][0] + (t[0] - t[2][0]) * k, t[2][1] + (t[1] - t[2][1]) * k])), width: 2.4, color: mix(C.wing, C.line, 0.6) })) };
            }, out = wings > 0.05;
            const pose = { body: { yaw: turn, roll: lean }, head: { yaw: look, pitch: nod, roll: tilt, move: [0, 128 - 128 * h, 0] }, puff: p.puff, squash: p.squash, lids: p.lids, gaze: p.gaze, limbs: {
                tail: [[0, -34, -46, 15], [0, -8, -78, 13], [0, 22, -112, 12], [0, 46, -138, 10]].map(lift), wingL: out ? [] : wing(-1), wingR: out ? [] : wing(1),
                beak: [[0, 5, 50, 9], [0, 9, 64, 5.5], [0, 13, 76, 2]].map(on), jaw: [[0, 11, 48, 6.5], [0, 14 + 9 * beak, 58, 4], [0, 16 + 17 * beak, 67, 1.6]].map(on),
                ...(ruffle ? { tuft: [[0, -48, -4, 12], [4, -60 - 7 * ruffle, -12, 6], [9, -66 - 13 * ruffle, -20, 2]].map(on) } : {}),
            }, sheets: out ? { openL: open(-1), openR: open(1) } : {}, layers: { beak: Math.cos(yaw) < -0.15 ? -1 : 5, jaw: Math.cos(yaw) < -0.15 ? -1 : 4.5, wingL: bs > 0.35 ? -2 : bc < 0 ? 3 : 2, wingR: -bs > 0.35 ? -2 : bc < 0 ? 3 : 2 } };
            // Its feet, round the twig.
            for (const s of [-1, 1]) { const q = lift([s * 22 * w, 0, 14, 0]); for (const d of [-7, 0, 7]) ink(ctx, [[x + (q[0] + d) * scale, y + (q[1] - 9) * scale], [x + (q[0] + d * 1.35) * scale, y + (q[1] + 4) * scale], [x + (q[0] + d * 1.3) * scale, y + (q[1] + 13) * scale]], { width: 6.5 * scale, color: C.beak, seed: seed + d, taper: 0.1 }); }
            figure.draw(ctx, pose, { x, y: y - 6 * scale, scale, seed, line: width / 4 / Math.max(scale, 0.2), ...(paint ? { paint } : {}) });
        },
        /** Where its head's middle is, for a light or a sound. */
        head: ({ x, y, scale = 1 }) => [x, y - 140 * scale],
    };
}
