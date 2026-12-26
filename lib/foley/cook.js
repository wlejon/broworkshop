// cook.js — what cooking sounds like: fat that spits, water that leaves, a flame, a glass that fills, a knife that finds its pace.
//
//   import { fry, pour, flame, chop, pace } from '/lib/foley/cook.js';
//   const pan = fry([{ at: 0, add: 'butter', grams: 25 }, { at: 12, add: 'onions', grams: 300 }, { at: 70, lid: true }, { at: 95, heat: 0 }], { seconds: 110, haste: 8 });
//   pan.sound; pan.water(60); pan.hot(60); pan.ready('onions');       // how much water is left (g), how hot it is (C), when they are brown (s)
//   pour({ seconds: 5, into: { tall: 0.13, wide: 0.07 } });            // the note climbs as it fills
//   pace(14, { from: 0.8, to: 0.24 });                                 // when each stroke falls
//
// As touch.js: mono, 48 kHz, pascals at 1 m. In a pan nothing is turned up and down by hand: heat goes in, water boils out of what lies in the fat, each
// bit of steam is one small burst. Much water is a hiss of thousands; when it is nearly gone the fat grows hotter, and the few that are left spit.
import { RATE } from '/lib/sing/voice.js';
import { band } from '/lib/foley/foley.js';
import { bar, blow, dice, knock, lay, panel, rings, cup } from '/lib/foley/touch.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** What goes into a pan: the part of it that is water, how readily that comes out, how large its bursts are, how much of a pan 100 g cover. */
export const FOOD = {
    butter: { water: 0.16, gives: 2.4, burst: 0.55, covers: 1.5 }, onions: { water: 0.89, gives: 1, burst: 1, covers: 0.4 }, egg: { water: 0.75, gives: 0.7, burst: 1.25, covers: 0.6, sets: 0.2 },
    mushrooms: { water: 0.92, gives: 1.2, burst: 0.9, covers: 0.5 }, bacon: { water: 0.45, gives: 0.8, burst: 1.7, covers: 0.6 }, water: { water: 1, gives: 3, burst: 1.5, covers: 2 }, bread: { water: 0.35, gives: 0.35, burst: 0.6, covers: 1.1 },
};

/**
 * A pan on the fire. `doing`: [{ at, add, grams }, { at, heat }, { at, lid }, { at, stir }, { at, off: true }] in any order: `add` one of FOOD, `heat` 0 to 1 of the
 * flame, `lid` true or false, `stir` for so many seconds, `off` true all of it taken out, or 0 to 1 a part of it. `haste` is how many times quicker than in life the water leaves (a real pan of onions takes
 * a quarter of an hour). `iron` the pan, `watts` its fire. Gives { sound, water(t), hot(t), ready(food), bursts }.
 */
export function fry(doing, { seconds = 60, haste = 6, watts = 1900, heat = 0.7, iron = cup({ of: 'iron', wide: 0.26, tall: 0.05, thick: 0.004 }), start = 25, seed = 1 } = {}) {
    for (const d of doing) if (d.add && !FOOD[d.add]) throw new Error(`no '${d.add}' to fry: ${Object.keys(FOOD).join(', ')}`);
    const rnd = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n), push = new Float32Array(n), every = 1 / 200, steps = Math.ceil(seconds / every), T = new Float32Array(steps + 1), W = new Float32Array(steps + 1), lids = new Uint8Array(steps + 1), list = [...doing].sort((a, b) => a.at - b.at), in_ = [], spits = [], ready = {};
    let hot = start, fire = heat, lid = false, next = 0, stir = [0, 0], bursts = 0, swell = 0.5, opened = -9;
    for (let k = 0; k <= steps; k++) {
        const t = k * every; for (; next < list.length && list[next].at <= t; next++) { const d = list[next]; if (d.add) { in_.push({ of: FOOD[d.add], name: d.add, at: t, had: d.grams * FOOD[d.add].water, left: d.grams * FOOD[d.add].water, grams: d.grams }); hot -= Math.max(0, hot - 20) * d.grams / (d.grams + 900) * 0.5; } if (d.heat !== undefined) fire = d.heat; if (d.lid !== undefined) { if (lid && !d.lid) opened = t; lid = d.lid; } if (d.stir) stir = [t, t + d.stir]; if (d.off === true) in_.length = 0; else if (d.off) for (const f of in_) { f.left *= 1 - d.off; f.had *= 1 - d.off; f.grams *= 1 - d.off; } }
        // Food that has just been moved lies with a fresh wet side in the fat; left alone, it dries where it touches.
        const stirred = t >= stir[0] && t < stir[1] + 0.6 ? 1 + 0.55 * Math.sin((t - stir[0]) * 7) ** 2 : 1; swell += (rnd() - 0.5) * 0.06 + (0.5 - swell) * 0.01; let boil = 0, water = 0, size = 0, cover = 0;
        for (const f of in_) {
            // Watts into it: by how much hotter than boiling the fat is, how much of the pan it covers, and how near the water still is to its skin.
            const wet = (f.left / f.had) ** 1.15, sets = f.of.sets ? f.of.sets + (1 - f.of.sets) * Math.exp(-(t - f.at) / 2.5) : 1, room = clamp(f.grams / 100 * f.of.covers), P = 42 * Math.max(0, hot - 101) * room * f.of.gives * wet * stirred * sets * (0.8 + 0.4 * swell), g = Math.min(f.left, P / 2260 * every * haste);
            f.left -= g; boil += g / every / haste; water += f.left; size += f.of.burst * g / every / haste; cover += room; if (!ready[f.name] && f.left < f.had * 0.12) ready[f.name] = t;
        }
        hot += (watts * fire * 0.55 - boil * 2260 * 1 - (hot - 22) * 3.6) / 1500 * every * haste * 0.7; hot = Math.min(hot, 330); T[k] = hot; W[k] = water; lids[k] = lid ? 1 : 0; if (k === steps) break;
        // Steam, in bursts: so many a second, each of the size that the heat and the food make it, and duller the more wet food lies over it.
        const burst = boil ? size / boil : 1, many = boil * 2000 / burst + (boil > 0.0005 ? 4 : 0), fierce = clamp((hot - 100) / 90, 0.1, 1.6) ** 0.35 * 0.55, alone = 1 - ease(0, 0.3, boil), deep = 1 + water / 420, damp = t - opened < 1.2 ? 1 + 1.6 * Math.exp(-(t - opened) * 3) : 1; let count = many * damp * every; count = Math.floor(count) + (rnd() < count % 1 ? 1 : 0); bursts += count;
        // One wet place spits several times in a row, evenly and ever more weakly: that stutter is what tells frying from rain.
        if (rnd() < (3 + 14 * Math.min(1, boil * 3)) * every && boil > 0.0005) spits.push({ at: t, gap: 0.0035 + 0.02 * rnd() ** 2, left: 4 + Math.floor(22 * rnd() ** 2), big: (0.5 + 1.6 * rnd() ** 3), hz: 0.6 + 0.9 * rnd() });
        const now = []; for (const s of spits) while (s.left > 0 && s.at < t + every) { now.push(s, s.at); s.left--; s.at += s.gap * (0.9 + 0.2 * rnd()); s.gap *= 1.04; s.big *= 0.93; } for (let q = spits.length - 1; q >= 0; q--) if (spits[q].left <= 0) spits.splice(q, 1);
        for (let q = 0; q < count + now.length / 2; q++) {
            const own = q >= count ? now[2 * (q - count)] : null, u = rnd(), big = own ? own.big : 0.085 / (0.035 + u) ** (0.85 + 0.15 * alone), g = 0.34 * big * burst * fierce * (1 - 0.55 * alone), hz = (1500 + 8600 * rnd() ** 1.25) / (0.75 + 0.35 * Math.min(2.5, big) * burst) / deep * (own ? own.hz : 1), long = (0.00016 + 0.0005 * rnd()) * (1 + 0.7 * Math.min(2.5, big)), i0 = Math.floor(own ? now[2 * (q - count) + 1] * RATE : (k + rnd()) * every * RATE), p = rnd() * TAU;
            const w = TAU * hz / RATE, dec = Math.exp(-1 / (long * RATE)), m = Math.min(n - i0, Math.round(long * 6 * RATE)); let e = g; for (let i = 0; i < m; i++) { out[i0 + i] += e * Math.sin(p + w * i) * Math.min(1, i / 4); e *= dec; }
            if (i0 < n) push[i0] += (rnd() < 0.5 ? -1 : 1) * g * 20;
        }
    }
    // The pan feels every one of them, but it is heavy, and full of food.
    const pan = rings(iron, push, { held: 0.05, seconds: 0.1, seed }); for (let i = 0; i < n; i++) out[i] += pan[i];
    // Under a lid: the high tones stay inside, the air between lid and food has a note of its own, and the lid is lifted a little by the steam, over and over.
    if (lids.some((v) => v)) { const note = band(410, 160), note2 = band(1130, 300); let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const x = out[i], y = note(x), z = note2(x); a += (x - a) * 0.13; b += (a - b) * 0.13; c += (lids[Math.floor(i / RATE / every)] - c) * 0.0006; out[i] = x * (1 - c) + c * (b * 0.75 + y * 1.5 + z * 0.6 + x * 0.045); } }
    const at = (A, t) => A[Math.max(0, Math.min(steps, Math.round(t / every)))];
    return { sound: out, bursts, water: (t) => at(W, t), hot: (t) => at(T, t), ready: (name) => ready[name] ?? null };
}

/** The hiss and flutter of gas burning, from the click of its lighter: `clicks` sparks, the last of which takes. `heat` a number or a function of s. It catches at `lands` s. */
export function flame({ seconds = 10, heat = 0.7, clicks = 3, seed = 1 } = {}) {
    const rnd = dice(seed), gap = 0.26, lands = 0.05 + gap * (clicks - 1), n = Math.round(seconds * RATE), out = new Float32Array(n), h = typeof heat === 'function' ? heat : () => heat, iron = bar({ of: 'steel', long: 0.05, wide: 0.012, thick: 0.002 });
    for (let k = 0; k < clicks; k++) { const f = blow(iron, iron, { speed: 0.5, mass: 0.002, round: 0.001 }), c = rings(iron, f, { held: 0.12, seconds: 0.05, seed: seed + k * 0.1 }); lay(out, c, 0.05 + gap * k + 0.012 * (rnd() - 0.5), 0.5); }
    const jet = band(3300, 2600), low = band(170, 190), mid = band(620, 520); let sway = 0, g = 0;
    for (let i = Math.round(lands * RATE); i < n; i++) { const t = i / RATE, u = t - lands; if (i % 48 === 0) { sway += (rnd() - 0.5) * 0.5 - sway * 0.05; g += (h(t) - g) * 0.02; } const w = rnd() * 2 - 1, start = Math.exp(-u / 0.09) * Math.min(1, u / 0.012); out[i] += (jet(w) * 0.007 + mid(w) * 0.006 + low(w) * 0.02 * (1 + 0.6 * sway)) * g + low(w) * 0.55 * start + mid(w) * 0.16 * start; }
    return { sound: out, lands };
}

/**
 * Water running into something that fills. `into` { tall, wide, thick, of } m; `litres` a second at the full; `flow` (u) of its time. Its air column sounds, a quarter wave long, and
 * shorter all the while; so the note climbs, and one knows without looking when to stop. A thread of water (under 0.06 l/s) has not the strength to sound it: one hears it trickle,
 * its bubbles coming by handfuls, and the note only behind them. `into: null` is a sink. Gives { sound, full } , `full` 0 to 1 at the end.
 */
export function pour({ seconds = 4, litres = 0.09, into = { tall: 0.14, wide: 0.07 }, flow = (u) => Math.min(1, u * 14, (1 - u) * 18), loud = 1, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n + 4800), dry = new Float32Array(n), area = into ? Math.PI * (into.wide / 2) ** 2 : 1, tall = into?.tall ?? 0; let level = 0, acc = 0;
    const heights = new Float32Array(n), rush = Math.min(1, litres / 0.06), thin = 1 - rush, step = Math.round(0.045 * RATE), hand = Float32Array.from({ length: Math.ceil(n / step) + 2 }, () => rnd() ** 2.2 * 3.2), much = (i) => { const u = i / step, j = Math.floor(u); return 1 - 0.85 * thin + 0.85 * thin * (hand[j] + (hand[j + 1] - hand[j]) * (u - j)); };
    for (let i = 0; i < n; i++) { const q = Math.max(0, flow(i / n)); level += q * litres / 1000 / RATE / area; heights[i] = into ? Math.min(level / tall, 0.97) : 0; acc += q * 900 * litres / 0.09 / RATE; }
    // Bubbles are what water sounds with: many small ones where the stream goes in, a few large, more in deeper water.
    const count = Math.round(acc); for (let k = 0; k < count; k++) {
        const i0 = Math.floor(rnd() * n), q = Math.max(0, flow(i0 / n)); if (rnd() * (1 + 2 * thin) > q * much(i0)) continue; const mm = 0.35 + 0.5 * thin + (into ? 6.5 : 3.5) * rnd() ** (2.6 - 1.1 * thin) * (0.35 + 0.65 * Math.min(1, heights[i0] * 5)), hz = Math.min(16000, 6500 / mm), long = 0.0009 + 0.0012 * mm, g = 0.011 * (0.15 + rnd() ** 3) * mm ** 0.6, w = TAU * hz / RATE, dec = Math.exp(-1 / (long * RATE)); let e = g;
        for (let i = 0, m = Math.min(n - i0, Math.round(long * 6 * RATE)); i < m; i++) { dry[i0 + i] += e * Math.sin(w * i * (1 + 0.00004 * i)) * Math.min(1, i / 12); e *= dec; }
    }
    // The stream itself, broken by the air.
    let lp = 0, hp = 0; for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; lp += (w - lp) * 0.45; hp += (lp - hp) * 0.09; dry[i] += (lp - hp) * 0.0055 * rush ** 1.5 * Math.max(0, flow(i / n)) * much(i); }
    if (!into) { const tin = panel({ of: 'steel', long: 0.5, wide: 0.4, thick: 0.001, rests: 0.05 }), f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = dry[i] * 1.5; const s = rings(tin, f, { held: 0.05, seconds: 0.09, seed }); for (let i = 0; i < out.length; i++) out[i] = (s[i] ?? 0) + (dry[i] ?? 0); }
    else {
        const y = [[0, 0], [0, 0], [0, 0]], k = [[0, 0], [0, 0], [0, 0]];
        for (let i = 0; i < n; i++) { if (i % 64 === 0) { const L = tall * (1 - heights[i]) + 0.3 * into.wide; [1, 3, 5].forEach((m, j) => { const hz = Math.min(15000, 343 * m / 4 / L), r = Math.exp(-Math.PI * hz * (0.1 + 0.02 * j + 0.1 * thin) / RATE); k[j] = [2 * r * Math.cos(TAU * hz / RATE), -r * r]; }); } let s = dry[i] * 0.55; for (let j = 0; j < 3; j++) { const v = k[j][0] * y[j][0] + k[j][1] * y[j][1] + dry[i] * (1 + k[j][1]) * [2.6, 1.8, 1.2][j] * (0.75 - 0.5 * thin); y[j][1] = y[j][0]; y[j][0] = v; s += v; } out[i] = s; }
        for (let i = 0; i < 4800; i++) out[n - 1 + i] *= 1 - i / 4800;
    }
    for (let i = 0; i < out.length; i++) out[i] *= loud; return { sound: out, full: n ? heights[n - 1] : 0 };
}

/**
 * When each of `n` strokes of a hand falls, s from the first: it begins at `from` s apart, feeling its way, and after about `finds` strokes goes at `to`. A hand that has found its pace is even and
 * a little quick after a slow one (`sure` 0 to 1); a hand that has not is neither. Used for a knife; as good for a broom, a saw or a pen.
 */
export function pace(n, { from = 0.8, to = 0.26, finds = 5, sure = 0.8, seed = 1 } = {}) {
    const rnd = dice(seed), out = [0]; let off = 0; for (let i = 1; i < n; i++) { const known = 1 - Math.exp(-i / finds), base = from + (to - from) * known, loose = (1 - sure * known) * 0.3; const e = (rnd() + rnd() - 1) * loose; out.push(out[i - 1] + base * Math.max(0.5, 1 + e - 0.45 * off)); off = e; } return out;
}

/**
 * One cut: the edge goes in through what is cut, layer by layer, and meets the board. `through` m thick; `layers` how many skins crack on the way; `crisp` 0 a ripe tomato to 1 a raw carrot; `hard` how it comes down on
 * the board; `last` part of the stroke that rocks the point down after. It meets the board `chop.lands(speed)` s in.
 */
export function chop({ knife = bar({ of: 'steel', long: 0.2, wide: 0.045, thick: 0.002 }), board = panel({ of: 'wood', long: 0.4, wide: 0.28, thick: 0.03, rests: 0.12 }), through = 0.05, layers = 7, crisp = 0.6, speed = 0.7, hard = 0.6, seed = 1 } = {}) {
    const rnd = dice(seed), t0 = chop.lands(speed, through), out = new Float32Array(Math.round((t0 + 0.7) * RATE));
    // Each layer bends and gives: a few snaps of its cells, close together, wetter than wood and higher than the hand.
    for (let k = 0; k < layers; k++) { const at = t0 * (0.06 + 0.9 * (k + rnd() * 0.7) / layers); for (let j = 0, m = 5 + Math.round(26 * crisp); j < m; j++) { const hz = 500 + 11000 * crisp * rnd() ** 1.7 + 500 * rnd(), long = (0.0004 + 0.0016 * rnd()) * (hz > 4000 ? 0.6 : 1), g = 0.13 * (0.3 + crisp) * (0.2 + rnd() ** 2) * Math.sqrt(speed), i0 = Math.round((at + 0.8 * t0 / layers * rnd() * rnd()) * RATE), p = rnd() * TAU; for (let i = 0; i < long * 6 * RATE && i0 + i < out.length; i++) out[i0 + i] += g * Math.sin(TAU * hz * i / RATE + p) * Math.exp(-i / RATE / long) * Math.min(1, i / 8); } }
    lay(out, knock(knife, board, { speed: 0.12 + 0.55 * hard * speed, mass: 0.04 + 0.08 * hard, round: 0.02, held: [0.12, 0.03], seconds: 0.4, seed }), t0); if (hard > 0.3) lay(out, knock(knife, board, { speed: 0.12 * hard, mass: 0.03, round: 0.01, held: [0.12, 0.04], seconds: 0.25, seed: seed + 0.3 }), t0 + 0.012 + 0.02 * rnd());
    return out;
}
chop.lands = (speed = 0.7, through = 0.05) => through / speed;

/** An egg met with the edge of a pan, and opened: `taps` tries, the last of which goes in, then the shell parting under two thumbs. The egg falls out `crack.falls` s after the last. */
export function crack({ taps = 2, on = cup({ of: 'iron', wide: 0.26, tall: 0.05, thick: 0.004 }), gap = 0.24, seed = 1 } = {}) {
    const rnd = dice(seed), egg = cup({ of: 'shell', wide: 0.044, tall: 0.055, thick: 0.00036, full: 1 }), last = 0.02 + gap * (taps - 1), out = new Float32Array(Math.round((last + 1.1) * RATE));
    for (let k = 0; k < taps; k++) lay(out, knock(on, egg, { speed: 0.35 + 0.3 * k / taps, mass: 0.03, round: 0.003, held: [0.06, 0.2], seconds: 0.3, seed: seed + k * 0.1 }), 0.02 + gap * k);
    const snap = (at, g) => { const f = blow(egg, egg, { speed: 0.4 * g, mass: 0.002, round: 0.0008 }); lay(out, rings(egg, f, { held: 0.15, seconds: 0.05, seed: seed + at }), at); };
    for (let k = 0; k < 9; k++) snap(last + 0.03 * rnd() ** 2, 0.5 + rnd()); for (let k = 0; k < 16; k++) snap(last + 0.34 + 0.3 * rnd() ** 1.4, 0.2 + 0.7 * rnd() ** 2);
    return { sound: out, falls: last + 0.52 };
}

/** The dry skin of an onion coming off, or paper being picked at: a few pulls of `each` s, every one a run of small tears that grow and stop. */
export function peel({ pulls = 4, each = 0.35, seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round((pulls * (each + 0.55) + 0.4) * RATE)); let t = 0.02;
    for (let k = 0; k < pulls; k++) { const long = each * (0.5 + rnd()), many = Math.round(260 * long); for (let j = 0; j < many; j++) { const u = rnd() ** 0.8, hz = 1400 + 8500 * rnd() ** 1.3, fade = 0.0003 + 0.0009 * rnd(), g = 0.035 * rnd() ** 4 * (0.3 + u), i0 = Math.round((t + long * u) * RATE), p = rnd() * TAU; for (let i = 0; i < fade * 6 * RATE && i0 + i < out.length; i++) out[i0 + i] += g * Math.sin(TAU * hz * i / RATE + p) * Math.exp(-i / RATE / fade) * Math.min(1, i / 4); } t += long + 0.15 + 0.5 * rnd(); }
    return out;
}
