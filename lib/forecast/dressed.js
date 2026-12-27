// dressed.js — somebody in flat colours, dressed for the weather, and a dog; and their clothes on a peg.
//
//   import { drawDressed, drawDog, drawPeg } from '/lib/forecast/dressed.js';
//   drawDressed(ctx, plan.wear, { x: 200, y: 600, tall: 180, take: plan.take, wind: 0.4, t: seconds });     // feet at x, y
//   drawPeg(ctx, forecast.peg(2), { x: 60, y: 20, tall: 90 });                                              // hangs from x, y
//
// `wear` is what forecast.dress() or plan() says; `take` is carried: an umbrella rolled up in the hand, a coat over the arm. What is worn has
// a colour of its own that never changes, so that after some days the colour alone is enough. `wind` 0 to 1 blows to the right. `night` 0 to 1 darkens all of it.
const TAU = 2 * Math.PI, lerp = (a, b, u) => a + (b - a) * u;
export const COLORS = { tee: '#f4ead2', shirt: '#8fb8cf', jumper: '#8d9a4c', jacket: '#2f8f83', coat: '#d8492f', winter: '#6b2f55', raincoat: '#f2c32e', gown: '#5b76a8', skin: '#e6ab84', hair: '#5a2b22', jeans: '#34465e', shorts: '#b08a58', shoe: '#2a2329', boot: '#2f5a49', wool: '#c94f3d', scarf: '#efc65a', straw: '#e8c987', brolly: '#273f63', brollyIn: '#c94f3d', ink: '#2a2027', fur: '#f0e2cb', dog: '#f3e9d8', patch: '#a5623a' };
export const mix = (a, b, u) => { const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(Math.min(255, Math.max(0, lerp(v, y[i], u)))).toString(16).padStart(2, '0')).join(''); };

const shape = (g, col, pts, curve = false) => { g.fillStyle = col; g.beginPath(); if (!curve) pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); else { const n = pts.length, m = (i) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2]; g.moveTo(...m(0)); for (let i = 1; i <= n; i++) g.quadraticCurveTo(...pts[i % n], ...m(i)); } g.closePath(); g.fill(); };
const disc = (g, col, x, y, r, ry = r, a = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r, ry, a, 0, TAU); g.fill(); };
const line = (g, col, w, pts) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(...pts[0]); if (pts.length === 3) g.quadraticCurveTo(...pts[1], ...pts[2]); else for (const p of pts.slice(1)) g.lineTo(...p); g.stroke(); };

/** How far down each thing goes, how wide it is at the shoulder and the hem, its sleeve. */
const CUT = { tee: [0.84, 0.2, 0.205, 0.075, 0.45], shirt: [0.8, 0.2, 0.215, 0.085, 1], jumper: [0.8, 0.215, 0.225, 0.11, 1], jacket: [0.76, 0.22, 0.24, 0.115, 1], coat: [0.52, 0.225, 0.3, 0.12, 1], winter: [0.42, 0.25, 0.32, 0.15, 1], raincoat: [0.48, 0.23, 0.35, 0.125, 1], gown: [0.3, 0.22, 0.28, 0.13, 1] };
/** The piece itself, shoulders at 1.44, `blow` moves its hem. */
function garment(g, name, c, { blow = 0 } = {}) {
    const [hem, top, wide] = CUT[name], col = c(COLORS[name]), dark = c(mix(COLORS[name], '#2a1a30', 0.24)), light = c(mix(COLORS[name], '#ffffff', 0.35)), b = blow * (1.44 - hem) * 0.35;
    shape(g, col, [[-0.08, 1.47], [0.08, 1.47], [top, 1.39], [lerp(top, wide, 0.5) + b * 0.3, lerp(1.39, hem, 0.55)], [wide + b, hem], [-wide + b, hem], [-lerp(top, wide, 0.5) + b * 0.3, lerp(1.39, hem, 0.55)], [-top, 1.39]]);
    shape(g, dark, [[-0.08, 1.47], [-top, 1.39], [-lerp(top, wide, 0.5) + b * 0.3, lerp(1.39, hem, 0.55)], [-wide + b, hem], [-wide * 0.62 + b, hem], [-0.12 + b * 0.3, lerp(1.39, hem, 0.55)], [-0.1, 1.38]]);
    const at = (y) => b * ((1.44 - y) / (1.44 - hem)) ** 1.6;
    if (name === 'tee') for (const y of [1.26, 1.14, 1.02, 0.9]) line(g, c('#cf5b45'), 0.035, [[-0.19, y], [0.19, y]]);
    if (name === 'shirt') { line(g, light, 0.02, [[0.07, 1.42], [0.07, hem + 0.02]]); shape(g, light, [[-0.02, 1.5], [0.07, 1.38], [0.13, 1.49]]); }
    if (name === 'jumper') { for (const y of [1.2, 1.13]) line(g, light, 0.03, [[-0.2, y], [0.2, y]]); line(g, dark, 0.055, [[-wide + 0.02, hem + 0.02], [wide - 0.02, hem + 0.02]]); line(g, col, 0.075, [[-0.06, 1.49], [0.08, 1.49]]); }
    if (name === 'jacket') { line(g, light, 0.018, [[0.08, 1.45], [0.09, hem]]); line(g, dark, 0.03, [[0.12, 0.96], [0.19, 1.0]]); line(g, dark, 0.09, [[-0.07, 1.49], [0.08, 1.49]]); }
    if (name === 'coat' || name === 'winter') { shape(g, dark, [[0.02, 1.5], [0.17, 1.42], [0.1, 1.2]]); line(g, dark, 0.014, [[0.1, 1.2], [0.1 + at(hem), hem]]); for (const y of [1.12, 0.96, 0.8]) disc(g, c('#33202b'), 0.15 + at(y), y, 0.018); line(g, dark, 0.03, [[0.1 + at(0.86), 0.9], [0.21 + at(0.86), 0.93]]); }
    if (name === 'winter') { line(g, c(COLORS.fur), 0.13, [[-0.12, 1.47], [0.02, 1.43], [0.15, 1.46]]); line(g, c(COLORS.fur), 0.07, [[-wide + 0.03 + b, hem + 0.02], [wide - 0.03 + b, hem + 0.02]]); }
    if (name === 'raincoat') { line(g, light, 0.018, [[0.1, 1.42], [0.1 + b, hem]]); for (const y of [1.24, 1.04, 0.84]) disc(g, dark, 0.14 + at(y), y, 0.017); line(g, dark, 0.03, [[-0.02, 0.9], [-0.13, 0.92]]); }
    if (name === 'gown') { shape(g, light, [[-0.04, 1.5], [0.14, 1.46], [0.12, 0.98], [0.04, 0.98]]); line(g, light, 0.05, [[-0.22, 0.97], [0.22, 0.99]]); line(g, light, 0.03, [[0.1, 0.97], [0.14, 0.72]]); }
}
const sleeve = (g, name, c, from, elbow, hand, far = false) => { const s = CUT[name], base = COLORS[name], col = c(far ? mix(base, '#2a1a30', 0.24) : mix(base, '#ffffff', 0.06)); line(g, c(far ? mix(COLORS.skin, '#2a1a30', 0.18) : COLORS.skin), 0.07, [from, elbow, hand]); if (s[4] < 1) line(g, col, 0.12, [from, [lerp(from[0], elbow[0], 0.6), lerp(from[1], elbow[1], 0.6)]]); else line(g, col, s[3], [from, elbow, [lerp(elbow[0], hand[0], 0.82), lerp(elbow[1], hand[1], 0.82)]]); };

function umbrella(g, c, x, y, open, lean = 0, long = 1.04) {
    g.save(); g.translate(x, y); g.rotate(-lean); if (!open) { line(g, c('#6b4a33'), 0.028, [[0, 0.12], [0, -0.7]]); g.strokeStyle = c('#6b4a33'); g.lineWidth = 0.034; g.beginPath(); g.arc(-0.05, 0.12, 0.05, 0, Math.PI); g.stroke(); shape(g, c(COLORS.brolly), [[-0.035, 0.0], [0.035, 0.0], [0.06, -0.12], [0.015, -0.66], [-0.015, -0.66], [-0.06, -0.12]]); line(g, c(COLORS.brollyIn), 0.022, [[-0.05, -0.2], [0.05, -0.17]]); g.restore(); return; }
    const w = 0.66, top = long; line(g, c('#6b4a33'), 0.026, [[0, -0.12], [0, top + 0.08]]); g.fillStyle = c(COLORS.brollyIn); g.beginPath(); g.ellipse(0, top - 0.28, w * 0.97, 0.07, 0, 0, TAU); g.fill(); line(g, c('#6b4a33'), 0.026, [[0, top - 0.42], [0, top - 0.2]]);
    g.fillStyle = c(COLORS.brolly); g.beginPath(); g.moveTo(-w, top - 0.28); g.bezierCurveTo(-w * 0.86, top + 0.13, w * 0.86, top + 0.13, w, top - 0.28); for (let i = 3; i >= -2; i--) { const a = i / 3 * w, b = (i - 1) / 3 * w; g.quadraticCurveTo((a + b) / 2, top - 0.2, b, top - 0.28); } g.fill();
    g.fillStyle = c(mix(COLORS.brolly, '#ffffff', 0.2)); g.beginPath(); g.moveTo(0, top + 0.027); g.quadraticCurveTo(w * 0.52, top + 0.02, w * 0.66, top - 0.27); g.quadraticCurveTo(w * 0.5, top - 0.2, w / 3, top - 0.28); g.quadraticCurveTo(w * 0.3, top - 0.05, 0, top + 0.027); g.fill(); g.restore();
}

/** What an open umbrella keeps dry, as drawDressed() holds it: its middle, the height of its rim and half its width, in px; null without one. */
export function shelter(wear, { x, y, tall = 160, wind = 0 }) { if (!wear.umbrella) return null; const k = tall / 1.76, a = wind * 0.35 + 0.05, up = 1.12 + 0.76 * Math.cos(a); return { x: x + (0.2 - 0.76 * Math.sin(a) - wind * 0.16 * up) * k, y: y - up * k, r: 0.68 * k }; }

/**
 * Somebody, feet at x, y, `tall` px. `face` 1 looks to the right. `wind` 0 to 1; `walk` a phase in turns, or null: standing; `mug` in the hand; `mood` -1 to 1.
 */
export function drawDressed(ctx, wear, { x, y, tall = 160, take = [], wind = 0, t = 0, night = 0, face = 1, walk = null, mood = 0.5, mug = wear.body === 'gown', tint = '#16203a' } = {}) {
    const g = ctx, c = (h) => (night > 0 ? mix(h, tint, night) : h), k = tall / 1.76, gust = wind * (0.75 + 0.25 * Math.sin(t * 5.1) * Math.sin(t * 1.7 + 1)), breath = 0.006 * Math.sin(t * 1.9), body = wear.body, cold = body === 'winter', legs = ['tee'].includes(body) ? 'shorts' : body === 'gown' ? 'gown' : 'jeans';
    g.save(); g.translate(x, y); g.scale(k * face, -k); g.transform(1, 0, -gust * face * 0.16, 1, 0, 0);
    const s = walk === null ? 0 : Math.sin(walk * TAU) * 0.17, lift = walk === null ? 0 : 0.045 * Math.max(0, Math.cos(walk * TAU)), foot = c(wear.boots ? COLORS.boot : body === 'gown' ? '#c94f3d' : COLORS.shoe);
    for (const [hip, off, dark, up] of [[-0.07, -s, 0.22, lift], [0.07, s, 0, 0]]) { const fx = hip + off, tone = (h) => c(mix(h, '#1c1626', dark)); line(g, tone(legs === 'jeans' ? COLORS.jeans : legs === 'gown' ? '#e9dcc0' : COLORS.skin), legs === 'jeans' ? 0.135 : 0.095, [[hip * 0.9, 0.84], [hip + off * 0.35 + 0.02, 0.45], [fx, 0.1 + up]]); if (legs === 'shorts') line(g, tone(COLORS.shorts), 0.17, [[hip * 0.9, 0.86], [hip + off * 0.2 + 0.01, 0.58]]); if (wear.boots) line(g, foot, 0.14, [[fx, 0.3 + up], [fx, 0.09 + up]]); g.fillStyle = foot; g.beginPath(); g.moveTo(fx - 0.075, up); g.lineTo(fx + 0.17, up); g.quadraticCurveTo(fx + 0.17, 0.085 + up, fx + 0.06, 0.1 + up); g.lineTo(fx - 0.075, 0.12 + up); g.fill(); }
    const up = wear.umbrella, roll = take.includes('umbrella') && !up, over = take.find((q) => CUT[q] && q !== body), sh = [0.13, 1.35], far = [-0.13, 1.35];
    // The far hand: in the pocket, or holding what is taken along.
    const glove = (h, d) => disc(g, c(wear.gloves ? COLORS.scarf : d ? mix(COLORS.skin, '#2a1a30', 0.18) : COLORS.skin), h[0], h[1], wear.gloves ? 0.06 : 0.045);
    if (over) { const h = [-0.02, 1.0]; void h; } else { const h = [-0.2, 0.86]; sleeve(g, body, c, far, [-0.25, 1.1], h, true); glove(h, true); }
    g.save(); g.translate(0, breath); garment(g, body, c, { blow: gust + (walk === null ? 0 : -0.1) }); g.restore();
    // Head: neck, hair behind, face, what is on it.
    g.save(); g.translate(0.02, breath); const hair = c(COLORS.hair), skin = c(COLORS.skin); line(g, c(mix(COLORS.skin, '#2a1a30', 0.15)), 0.09, [[0, 1.42], [0.01, 1.54]]);
    const fly = gust * 0.16; if (!wear.hood && wear.hat !== 'wool') shape(g, hair, [[-0.1, 1.74], [0.08, 1.76], [0.12, 1.66], [-0.02 + fly * 0.4, 1.5], [-0.12 + fly, 1.44], [-0.17 + fly * 0.6, 1.5], [-0.16, 1.64]], true); else if (!wear.hood) shape(g, hair, [[-0.12, 1.66], [0.0, 1.66], [-0.04 + fly, 1.46], [-0.15 + fly, 1.46]], true);
    disc(g, skin, 0.02, 1.6, 0.115, 0.125); disc(g, skin, 0.135, 1.585, 0.025); disc(g, c(mix(COLORS.skin, '#d8492f', 0.4 + (cold ? 0.25 : 0))), 0.07, 1.555, 0.027); disc(g, c(mix(COLORS.skin, '#2a1a30', 0.12)), -0.055, 1.59, 0.023, 0.03);
    const wink = Math.sin(t * 0.9) > 0.995 || (t % 4.7) < 0.12; if (wear.shades) { line(g, c(COLORS.ink), 0.016, [[-0.05, 1.62], [0.09, 1.625]]); disc(g, c(COLORS.ink), 0.088, 1.617, 0.036, 0.027); } else if (wink || body === 'gown') line(g, c(COLORS.ink), 0.012, [[0.07, 1.615], [0.105, 1.613]]); else disc(g, c(COLORS.ink), 0.088, 1.617, 0.013, 0.018);
    g.strokeStyle = c('#8e3b35'); g.lineWidth = 0.013; g.beginPath(); g.moveTo(0.075, 1.525); g.quadraticCurveTo(0.1, 1.525 - 0.018 * mood, 0.122, 1.528 + 0.01 * mood); g.stroke();
    if (!wear.hood && wear.hat !== 'wool') shape(g, hair, [[-0.13, 1.6], [-0.115, 1.72], [0.02, 1.765], [0.13, 1.7], [0.125, 1.66], [0.03, 1.685], [-0.03, 1.66], [-0.05, 1.6]], true);
    if (wear.hood) { const h = c(COLORS.raincoat); g.strokeStyle = h; g.lineWidth = 0.075; g.beginPath(); g.arc(-0.005, 1.6, 0.135, 0.75, 4.9); g.stroke(); shape(g, h, [[-0.15, 1.6], [-0.1, 1.74], [0.09, 1.77], [0.12, 1.72], [-0.02, 1.7], [-0.05, 1.5], [0.05, 1.44], [-0.12, 1.42]], true); }
    if (wear.hat === 'wool') { const h = c(COLORS.wool); shape(g, h, [[-0.12, 1.64], [-0.13, 1.76], [0, 1.83], [0.12, 1.77], [0.135, 1.66]], true); line(g, c(mix(COLORS.wool, '#ffffff', 0.25)), 0.055, [[-0.1, 1.665], [0.11, 1.68]]); disc(g, c(COLORS.fur), -0.02, 1.83, 0.048); }
    if (wear.hat === 'sun') { const h = c(COLORS.straw); shape(g, h, [[-0.1, 1.69], [-0.08, 1.8], [0.08, 1.8], [0.1, 1.7]]); g.fillStyle = h; g.beginPath(); g.ellipse(0.01, 1.69, 0.25, 0.035, 0.05, 0, TAU); g.fill(); line(g, c('#cf5b45'), 0.028, [[-0.088, 1.72], [0.092, 1.73]]); }
    g.restore();
    if (wear.scarf) { const f = c(COLORS.scarf), d = c(mix(COLORS.scarf, '#8a3b2c', 0.45)), w = gust, wave = 0.03 * Math.sin(t * 7) * w; line(g, f, 0.085, [[-0.09, 1.455], [0.02, 1.415], [0.13, 1.46]]); const a = [-0.06, 1.42], m = [-0.1 + 0.3 * w, lerp(1.2, 1.44, w) + wave], e = [-0.1 + 0.56 * w, lerp(1.0, 1.4, w) - wave * 2]; line(g, f, 0.085, [a, m, e]); line(g, d, 0.03, [[lerp(m[0], e[0], 0.55) - 0.03, lerp(m[1], e[1], 0.55) + 0.03], [lerp(m[0], e[0], 0.55) + 0.03, lerp(m[1], e[1], 0.55) - 0.03]]); }
    // The near hand.
    if (up) { const h = [0.2, 1.12]; umbrella(g, c, h[0], h[1], true, -gust * 0.35 - 0.05); sleeve(g, body, c, sh, [0.17, 1.02], h); glove(h); }
    else if (mug) { const h = [0.26, 1.14]; sleeve(g, body, c, sh, [0.17, 1.0], h); shape(g, c('#f4ead2'), [[0.24, 1.25], [0.36, 1.25], [0.35, 1.11], [0.25, 1.11]]); glove(h); for (const i of [0, 1]) { const q = (t * 0.35 + i * 0.5) % 1; g.globalAlpha = 0.5 * Math.sin(q * Math.PI); line(g, c('#ffffff'), 0.02, [[0.28 + i * 0.04, 1.29 + q * 0.14], [0.31 + i * 0.04, 1.33 + q * 0.14], [0.28 + i * 0.04, 1.37 + q * 0.14]]); } g.globalAlpha = 1; }
    else if (over) { // Over the arm: it hangs from the bend, folded once, with a sleeve out of it.
        const col = COLORS[over], long = 0.36 + (1.44 - CUT[over][0]) * 0.42; const e = [0.2, 1.06], h = [0.34, 1.12]; if (roll) umbrella(g, c, 0.36, 1.0, false, -0.12); sleeve(g, body, c, sh, e, h); glove(h);
        const f = gust * 0.12; shape(g, c(mix(col, '#2a1a30', 0.24)), [[0.1, 1.09], [0.3, 1.14], [0.33 + f, 1.1 - long], [0.1 + f, 1.13 - long]]); shape(g, c(col), [[0.08, 1.1], [0.2, 1.14], [0.31, 1.14], [0.27 + f, 1.2 - long], [0.06 + f, 1.17 - long]]); line(g, c(mix(col, '#ffffff', 0.2)), 0.06, [[0.13, 1.08], [0.13 + f * 0.5, 1.0 - long * 0.4], [0.17 + f, 1.13 - long * 0.95]]); if (over === 'winter') line(g, c(COLORS.fur), 0.07, [[0.09 + f, 1.18 - long], [0.26 + f, 1.2 - long]]); }
    else { const h = roll ? [0.24, 0.83] : [0.2, 0.84]; if (roll) umbrella(g, c, h[0], h[1], false, -0.08); sleeve(g, body, c, sh, [0.24, 1.08], h); glove(h); }
    g.restore();
}

/** The dog. `sits`, or stands; `ears` go with the wind; `wag`; its feet at x, y, `tall` px to the top of its head. */
export function drawDog(ctx, { x, y, tall = 60, wind = 0, t = 0, night = 0, face = 1, sits = true, wag = 1, tint = '#16203a', coat = false } = {}) {
    const g = ctx, c = (h) => (night > 0 ? mix(h, tint, night) : h), k = tall / 0.56, w = c(COLORS.dog), d = c(mix(COLORS.dog, '#2a1a30', 0.16)), p = c(COLORS.patch), tail = 0.25 * wag * Math.sin(t * 9) * (Math.sin(t * 0.8) > -0.2 ? 1 : 0), ear = wind * (0.8 + 0.2 * Math.sin(t * 11)); g.save(); g.translate(x, y); g.scale(k * face, -k);
    if (sits) { line(g, w, 0.045, [[-0.17, 0.07], [-0.27, 0.12], [-0.31 + tail * 0.2, 0.24 + tail * 0.1]]); shape(g, w, [[-0.2, 0], [0.02, 0], [0.13, 0.32], [0.02, 0.38], [-0.12, 0.26], [-0.21, 0.12]], true); disc(g, w, -0.1, 0.09, 0.11, 0.09); if (coat) shape(g, c(COLORS.raincoat), [[-0.16, 0.12], [0.0, 0.1], [0.1, 0.3], [0.0, 0.37], [-0.12, 0.27]], true); line(g, d, 0.055, [[0.02, 0.28], [0.03, 0.03]]); line(g, w, 0.055, [[0.07, 0.28], [0.08, 0.03]]); disc(g, w, 0.095, 0.02, 0.04, 0.022); disc(g, w, -0.02, 0.02, 0.05, 0.022); }
    else { line(g, w, 0.045, [[-0.22, 0.28], [-0.31, 0.34], [-0.33 + tail * 0.3, 0.45]]); for (const [a, dark] of [[-0.17, d], [0.05, d], [-0.2, w], [0.09, w]]) line(g, dark, 0.05, [[a, 0.22], [a + 0.01, 0.025]]); shape(g, w, [[-0.26, 0.2], [-0.24, 0.33], [0.1, 0.36], [0.16, 0.24], [0.08, 0.16], [-0.2, 0.15]], true); disc(g, p, -0.1, 0.29, 0.08, 0.05); if (coat) shape(g, c(COLORS.raincoat), [[-0.22, 0.2], [-0.21, 0.35], [0.08, 0.37], [0.09, 0.18]]); }
    const hx = sits ? 0.09 : 0.17, hy = sits ? 0.44 : 0.43; disc(g, w, hx, hy, 0.095, 0.085); shape(g, w, [[hx + 0.02, hy + 0.06], [hx + 0.17, hy + 0.0], [hx + 0.17, hy - 0.05], [hx, hy - 0.08]], true); disc(g, c(COLORS.ink), hx + 0.15, hy - 0.005, 0.021); disc(g, c(COLORS.ink), hx + 0.045, hy + 0.025, 0.013); shape(g, p, [[hx - 0.07, hy + 0.07], [hx + 0.02, hy + 0.08], [hx - 0.01 + ear * 0.08, hy - 0.02 + ear * 0.1], [hx - 0.09 + ear * 0.14, hy - 0.09 + ear * 0.19]], true); line(g, c('#d8492f'), 0.026, [[hx - 0.075, hy - 0.07], [hx + 0.02, hy - 0.095]]);
    g.restore();
}

/** What a day asks for, on a peg: the piece with its sleeves down, scarf and hat above it, the umbrella beside it. Hangs from x, y and is `tall` px from the peg to the hem of the longest. */
export function drawPeg(ctx, what, { x, y, tall = 100, night = 0, tint = '#16203a', sway = 0 } = {}) {
    const g = ctx, c = (h) => (night > 0 ? mix(h, tint, night) : h), k = tall / 1.12, n = what.body; g.save(); g.translate(x, y); g.scale(k, -k); g.rotate(sway); g.translate(0, -1.52);
    if (what.umbrella) { g.save(); g.translate(0.35, 1.4); umbrella(g, c, 0, 0, false, 0.03); g.restore(); }
    const far = c(mix(COLORS[n], '#2a1a30', 0.24)), s = CUT[n]; if (s[4] < 1) { line(g, far, 0.12, [[-0.14, 1.37], [-0.25, 1.2]]); line(g, c(COLORS[n]), 0.12, [[0.14, 1.37], [0.25, 1.2]]); } else line(g, far, s[3], [[-0.16, 1.35], [-0.25, 1.1], [-0.24, 0.84]]);
    garment(g, n, c); if (s[4] === 1) line(g, c(mix(COLORS[n], '#ffffff', 0.06)), s[3], [[0.17, 1.35], [0.26, 1.1], [0.25, 0.84]]);
    if (what.scarf) { line(g, c(COLORS.scarf), 0.08, [[-0.07, 1.48], [-0.12, 1.2], [-0.1, 0.95]]); line(g, c(COLORS.scarf), 0.08, [[0.05, 1.48], [0.0, 1.25], [0.02, 1.08]]); }
    if (what.hat === 'wool') { shape(g, c(COLORS.wool), [[-0.13, 1.46], [-0.13, 1.6], [0, 1.67], [0.13, 1.6], [0.13, 1.46]], true); line(g, c(mix(COLORS.wool, '#ffffff', 0.25)), 0.055, [[-0.1, 1.47], [0.1, 1.47]]); disc(g, c(COLORS.fur), 0, 1.67, 0.045); }
    if (what.hat === 'sun') { g.save(); g.translate(0, 1.44); g.rotate(-0.12); disc(g, c(COLORS.straw), 0, 0.02, 0.24, 0.2); disc(g, c(mix(COLORS.straw, '#8a5a2c', 0.3)), 0, 0.02, 0.12, 0.1); disc(g, c(COLORS.straw), 0, 0.03, 0.1, 0.085); g.restore(); }
    // Boots for snow, hung before it by their laces.
    if (what.snow) { line(g, c(COLORS.fur), 0.022, [[0.06, 1.46], [0.24, 0.86]]); for (const [x, y] of [[0.29, 0.6], [0.17, 0.52]]) { const b = c(mix(COLORS.boot, y < 0.55 ? '#9fd8a8' : '#ffffff', y < 0.55 ? 0.42 : 0.1)); line(g, b, 0.13, [[x, y + 0.3], [x, y + 0.08]]); shape(g, b, [[x - 0.065, y], [x + 0.18, y], [x + 0.17, y + 0.09], [x + 0.05, y + 0.13], [x - 0.065, y + 0.13]]); line(g, c(COLORS.fur), 0.05, [[x - 0.05, y + 0.33], [x + 0.05, y + 0.33]]); } }
    g.restore();
}
