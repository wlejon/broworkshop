// engines.js — engines heard by what they are: every firing of every cylinder
// a push of gas down its pipe, in the order its layout has them, with the
// clatter of its valves and the air it draws; and wheels, propellers, boilers,
// motors and jets. Each is a loop without a seam, at one speed and one load;
// machines.js goes from one to the next as a thing goes.
import { random } from "/lib/nature/noise.js";
import { filtered, level, white } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;

/**
 * When each cylinder fires, in its cycle of two turns: [{ at: 0 to 1, bank: which pipe it
 * goes down, far: how much farther it is to its end, 0 to 1 }].
 */
export function firings({ cylinders: n, layout }) {
    if (n === 1) return [{ at: 0, bank: 0, far: 0 }];
    // (A twin in a vee has one crank for both: it fires twice close by, and then waits.)
    if (layout === 'vee' && n === 2) return [{ at: 0, bank: 0, far: 0 }, { at: 0.4375, bank: 1, far: 0.6 }];
    // A vee of eight on a crossed crank: each bank has two of its own close by, which is its burble.
    const cross = [0, 1, 0, 0, 1, 0, 1, 1];
    return Array.from({ length: n }, (_, i) => ({ at: i / n, bank: layout === 'vee' && n === 8 ? cross[i] : layout === 'vee' || layout === 'flat' ? i % 2 : 0, far: layout === 'radial' ? 0.5 - 0.5 * Math.cos(TAU * ((i * 2) % n) / n) : layout === 'flat' ? (i % 4 < 2 ? 0 : 0.8) : ((i * 3) % n) / n * 0.4 }));
}

/** x through a pipe `s` seconds there and back that gives back `share` of it, the duller the more `dull` (0 to 1) it is. */
function piped(x, sr, s, share, dull) {
    const n = x.length, d = Math.max(1, s * sr), whole = Math.floor(d), part = d - whole, out = new Float32Array(n);
    let low = 0;
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < n; i++) {
        const a = out[(i - whole + 2 * n) % n], b = out[(i - whole - 1 + 2 * n) % n];
        low += (a + (b - a) * part - low) * (1 - dull);
        // (It comes back upside down, from an open end.)
        out[i] = x[i] - share * low;
    }
    return out;
}
const add = (to, x, k = 1) => { for (let i = 0; i < to.length; i++) to[i] += k * x[i]; return to; };
/** A knock that rings at `hz` for `s` seconds, added to the loop `to` at sample `i`. */
function knock(to, sr, i, hz, s, gain) {
    const n = Math.min(to.length, Math.ceil(5 * s * sr)), w = TAU * hz / sr, k = Math.exp(-1 / (s * sr));
    for (let j = 0, e = gain; j < n; j++, e *= k) to[(i + j) % to.length] += e * Math.sin(w * j);
}

/** A loop of `engine` (make/engine.js's numbers) at `rpm`, `load` 0 to 1 of what it can. */
export function engine(sr, seed, { engine: e, rpm, load }) {
    if (e.fuel === 'electric') return motor(sr, seed, e, rpm, load);
    if (e.fuel === 'jet') return jet(sr, seed, e, rpm, load);
    if (e.fuel === 'steam') return steam(sr, seed, e, rpm, load);
    const cycle = 120 / rpm, cycles = Math.max(4, Math.round(1.7 / cycle)), n = Math.round(cycles * cycle * sr), long = n / cycles, rnd = random(seed * 977 + Math.round(rpm)), fires = firings(e), diesel = e.fuel === 'diesel', each = e.litres / e.cylinders;
    const banks = [...new Set(fires.map((f) => f.bank))].map(() => new Float32Array(n)), puffs = new Float32Array(n), ticks = new Float32Array(n), breath = new Float32Array(n);
    // Each push: up at once, down over a third of a turn, and a little under nothing after it.
    const strong = 0.22 + 0.78 * load, rough = (diesel ? 0.05 : 0.04) + 0.1 * (1 - load) * Math.max(0, 1 - rpm / (2.2 * e.idle)), rise = Math.max(3, 0.0004 * sr), fall = long * 0.055 * (1 + 0.4 * load), wait = 0.0016 * Math.cbrt(each / 0.5) * sr;
    for (let c = 0; c < cycles; c++) for (const [i, f] of fires.entries()) {
        const size = strong * (1 + rough * (2 * rnd() - 1) * 2) * (1 - 0.12 * f.far), from = (c + f.at) * long + wait * f.far * 2 + rough * 0.004 * long * (rnd() - 0.5), b = banks[f.bank], m = Math.ceil(fall * 6);
        for (let j = 0; j < m; j++) { const t = j / fall, p = size * (1 - Math.exp(-j / rise)) * (Math.exp(-t) - 0.16 * Math.exp(-((t - 3) ** 2) / 1.5)), at = (Math.floor(from) + j + n) % n; b[at] += p; puffs[at] += p; }
        // Its valves shut, one after the other; and in a diesel the charge knocks.
        for (const [q, hz] of [[0.36, 2900], [0.86, 3700]]) knock(ticks, sr, Math.floor((c + f.at + q) * long + rnd() * 0.002 * long) % n, hz * (0.92 + 0.16 * ((i * 0.618) % 1)), 0.0011, 0.05 + 0.05 * rnd());
        if (diesel) { const hard = (0.5 + 0.5 * rnd()) * (0.75 + 0.35 * (1 - load)); knock(ticks, sr, Math.floor((c + f.at) * long) % n, 1450 + 260 * ((i * 0.618) % 1), 0.0019, 0.5 * hard); knock(ticks, sr, Math.floor((c + f.at) * long) % n, 620 + 90 * (i % 3), 0.0035, 0.55 * hard); }
        // It draws its breath half a cycle on.
        const m2 = Math.ceil(0.2 * long); for (let j = 0; j < m2; j++) breath[Math.floor((c + f.at + 0.5) * long + j) % n] += Math.sin(Math.PI * j / m2) ** 2;
    }
    const out = new Float32Array(n), hiss = filtered(filtered(white(n, rnd), sr, 'high', 500), sr, 'low', 5200);
    for (const [k, b] of banks.entries()) {
        // (The gas tears as it goes, the more the harder it is pushed.)
        const torn = new Float32Array(n);
        for (let i = 0; i < n; i++) torn[i] = b[i] * (1 + (0.12 + 0.4 * load * (1 - 0.6 * e.muffled)) * hiss[i] * 1.3);
        add(out, piped(piped(torn, sr, 2 * e.pipe * (1 + 0.07 * k) / 520, 0.62 - 0.2 * e.muffled, 0.35 + 0.3 * e.muffled), sr, 2 * 0.45 * (1 + 0.1 * k) / 500, 0.35, 0.3));
    }
    // What its muffler lets out; as it leaves the pipe the quick of it goes farther than the slow.
    const opens = (420 + 5200 * (1 - e.muffled) ** 1.5) * (0.6 + 0.55 * load) * (0.8 + 0.4 * rpm / e.redline);
    let gas = filtered(filtered(out, sr, 'low', Math.min(0.4 * sr, opens), 0.8), sr, 'high', 45 + 0.12 * rpm / 60 * e.cylinders / 2);
    // (Pushed hard, each push steepens into a crack by the time it is out.)
    add(gas, filtered(piped(puffs, sr, 2 * e.pipe / 520, 0.4, 0.2), sr, 'high', 480), (0.1 + 0.5 * load * rpm / e.redline) * (1 - 0.75 * e.muffled));
    const peak = level(gas, 0.1), airy = filtered(hiss, sr, 'band', 520 + 900 * rpm / e.redline, 1.1), drawn = new Float32Array(n);
    for (let i = 0; i < n; i++) drawn[i] = airy[i] * breath[i];
    add(peak, level(drawn, 1), 0.012 + 0.03 * load);
    add(peak, level(filtered(ticks, sr, 'high', 500), 1), diesel ? 0.05 + 0.02 * (1 - load) : 0.008 + 0.012 * (1 - load));
    return level(peak, 0.1);
}

/** Its turns hum, its poles and what feeds them sing over it. */
function motor(sr, seed, e, rpm, load) {
    const f = rpm / 60, turns = Math.max(8, Math.round(1.5 * f)), n = Math.round(turns / f * sr), out = new Float32Array(n), rnd = random(seed * 31 + 7);
    for (const [order, gain] of [[1, 0.1], [4, 0.35], [8, 1], [16, 0.35], [24, 0.6 + 0.5 * load], [48, 0.25 + 0.35 * load], [72, 0.12]]) {
        if (order * f > 0.42 * sr) continue;
        const w = TAU * order * turns / n, p = TAU * rnd(), slow = 1 / (1 + (order * f / 3800) ** 2);
        for (let i = 0; i < n; i++) out[i] += gain * slow * Math.sin(w * i + p + 0.25 * Math.sin(w * i / order));
    }
    add(out, level(filtered(white(n, rnd), sr, 'band', 900 + 0.25 * rpm, 0.8), 1), 0.25);
    return level(out, 0.1);
}

/** Its fan's blades and its compressor's, in a roar that grows with what it burns. */
function jet(sr, seed, e, rpm, load) {
    const f = rpm / 60, turns = Math.round(2.4 * f), n = Math.round(turns / f * sr), rnd = random(seed * 53 + 11), share = rpm / e.redline, x = white(n, rnd);
    const out = add(level(filtered(x, sr, 'low', 260 + 500 * share), 1), level(filtered(x, sr, 'band', 1400 + 1800 * share, 0.5), 1), 0.35);
    for (const [order, gain] of [[16, 0.5], [23, 0.35], [32, 0.2]]) if (order * f < 0.42 * sr) { const w = TAU * order * turns / n; for (let i = 0; i < n; i++) out[i] += gain * (1.1 - 0.7 * share) * Math.sin(w * i + 0.6 * Math.sin(w * i / order)); }
    return level(out, 0.1 * (0.6 + 0.4 * load));
}

/** Four breaths of each turn up the chimney, the last of them a little late; its rods knock. */
function steam(sr, seed, e, rpm, load) {
    const turn = 60 / rpm, turns = Math.max(1, Math.round(2.2 / turn)), n = Math.round(turns * turn * sr), long = n / turns, beats = 2 * Math.max(1, e.cylinders), rnd = random(seed * 71 + 5), x = white(n, rnd), puff = new Float32Array(n), rods = new Float32Array(n);
    for (let c = 0; c < turns; c++) for (let k = 0; k < beats; k++) {
        const from = Math.floor((c + (k + (k % 2 ? 0.04 : 0)) / beats) * long), m = Math.min(Math.floor(0.95 * long / beats), Math.ceil((0.11 + 0.1 * load) * sr)), hard = (k === 0 ? 1 : 0.8) * (0.9 + 0.2 * rnd());
        for (let j = 0; j < m; j++) puff[(from + j) % n] += hard * Math.min(1, j / (0.006 * sr)) * Math.exp(-4.5 * j / m);
        knock(rods, sr, from, 310 + 60 * k, 0.012, 0.5);
        knock(rods, sr, from, 1240 + 90 * k, 0.006, 0.25);
    }
    const low = filtered(x, sr, 'band', 190, 0.7), high = filtered(x, sr, 'band', 1100 + 900 * load, 0.6), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = puff[i] * (5 * low[i] + (0.9 + load) * high[i]) + 0.035 * high[i];
    return level(add(level(piped(out, sr, 2 * 1.3 / 420, 0.45, 0.4), 1), level(rods, 1), 0.22), 0.1);
}

/** A propeller of `blades` at `rpm`, `r` m long: each blade slaps the air, the sharper the faster its tips go. */
export function prop(sr, seed, { blades, r, rpm }) {
    const f = rpm / 60 * blades, beats = Math.max(8, Math.round(1.6 * f / blades) * blades), n = Math.round(beats / f * sr), tip = Math.min(0.95, TAU * rpm / 60 * r / 340), out = new Float32Array(n), rnd = random(seed * 17 + 3), x = filtered(white(n, rnd), sr, 'band', 700, 0.5), long = n / beats;
    for (let h = 1; h * f < 0.4 * sr && h < 40; h++) { const w = TAU * h * beats / n, g = h ** 0.6 * (0.35 + 0.62 * tip) ** h; for (let i = 0; i < n; i++) out[i] += g * Math.sin(w * i); }
    level(out, 1);
    // (And is heard going through it. No two are quite alike.)
    const unlike = Array.from({ length: blades }, () => 0.85 + 0.3 * rnd());
    for (let i = 0; i < n; i++) { const t = i / long; out[i] = out[i] * unlike[Math.floor(t) % blades] + 1.3 * x[i] * (0.35 + 0.65 * Math.exp(-6 * (t % 1))); }
    return level(out, 0.1);
}

/**
 * What is under wheels as they go: 'tyre' on grass, 'wood' with an iron rim, over the stones in
 * it, its axle creaking once each turn; 'slide', a tyre that no longer rolls. `turns` of a wheel are in the loop.
 */
export function wheels(sr, seed, { kind, turns = 2, seconds = 2.6 }) {
    const n = Math.round(seconds * sr), rnd = random(seed * 29 + 1), x = white(n, rnd), out = new Float32Array(n);
    if (kind === 'slide') {
        const tears = filtered(x, sr, 'band', 1150, 0.9), low = filtered(x, sr, 'band', 260, 0.8), w = filtered(white(n, rnd), sr, 'low', 18);
        level(w, 1);
        for (let i = 0; i < n; i++) out[i] = (tears[i] + 1.4 * low[i]) * Math.max(0.15, 1 + 0.55 * w[i]);
        return level(out, 0.1);
    }
    const wood = kind === 'wood', low = filtered(x, sr, 'band', wood ? 150 : 95, 0.7), high = filtered(x, sr, 'band', wood ? 900 : 1900, 0.5);
    for (let i = 0; i < n; i++) out[i] = (wood ? 2.4 : 3.2) * low[i] + (wood ? 0.35 : 0.5) * high[i];
    level(out, 1);
    // What lies in its way: stalks and clods under a tyre, stones under iron.
    for (let k = 0; k < (wood ? 26 : 34) * seconds; k++) { const at = Math.floor(rnd() * n), hard = rnd() ** 3; knock(out, sr, at, (wood ? 240 : 120) * (0.8 + 0.6 * rnd()), wood ? 0.014 : 0.009, 4.5 * hard); if (wood) knock(out, sr, at, 1700 * (0.7 + 0.8 * rnd()), 0.003, 2.2 * hard); }
    if (wood) for (let t = 0; t < turns; t++) {
        // (Wood stuck on wood, and slipping: a string of small clicks that rises and falls.)
        const from = (t + 0.3) / turns * n, m = Math.floor(0.2 * n / turns), y = new Float32Array(n);
        for (let j = 0; j < m;) { const u = j / m; y[Math.floor(from + j) % n] += Math.sin(Math.PI * u); j += sr / (170 + 130 * Math.sin(Math.PI * u) + 25 * rnd()); }
        add(out, level(add(filtered(y, sr, 'band', 1080, 9), filtered(y, sr, 'band', 2350, 8), 0.5), 1), 0.5 / Math.sqrt(turns));
    }
    return level(out, 0.1);
}

/** What is heard once: 'shift', a gear going in; 'start', an engine being turned over; 'thud', it comes down on its springs; 'crash'. */
export function clank(sr, seed, kind) {
    const long = { shift: 0.16, start: 0.75, thud: 0.5, crash: 1.1 }[kind], n = Math.round(long * sr), rnd = random(seed * 41 + 9), out = new Float32Array(n), x = white(n, rnd);
    const one = (s, hz, ring, gain) => knock(out.subarray(Math.floor(s * sr)), sr, 0, hz, ring, gain);
    if (kind === 'shift') { one(0, 170, 0.014, 1); one(0.002, 720, 0.005, 0.45); one(0.045, 240, 0.01, 0.55); one(0.047, 1650, 0.003, 0.25); }
    if (kind === 'start') for (let i = 0, t = 0; t < 0.62; i++) { one(t, 96, 0.03, 0.6); for (let j = 0; j < 9; j++) one(Math.min(0.72, t + j * 0.0105), 1350 + 60 * (j % 3), 0.0022, 0.16 + 0.05 * rnd()); t += 0.1 - 0.004 * i; }
    if (kind === 'thud') { one(0, 62, 0.07, 1.2); one(0.004, 118, 0.04, 0.6); one(0.06, 410, 0.012, 0.22); one(0.09, 1900, 0.004, 0.07); }
    if (kind === 'crash') { one(0, 74, 0.08, 1.2); for (let i = 0; i < 22; i++) one(rnd() ** 2 * 0.5, 240 + 2600 * rnd() ** 2, 0.008 + 0.05 * rnd(), 0.35 * rnd()); const b = filtered(x, sr, 'band', 1500, 0.4); for (let i = 0; i < n; i++) out[i] += 1.2 * b[i] * Math.exp(-9 * i / sr); }
    // (It has died away by its end.)
    let peak = 0;
    for (let i = 0; i < n; i++) { out[i] *= Math.min(1, (n - i) / (0.03 * sr)); peak = Math.max(peak, Math.abs(out[i])); }
    for (let i = 0; i < n; i++) out[i] *= 0.7 / peak;
    return out;
}
