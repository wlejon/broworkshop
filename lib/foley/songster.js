// songster.js — a bird that is somebody: it owns its songs, sings them differently each time, and has neighbours it learnt some of them from.
//
//   import { KINDS, songster, throat } from '/lib/foley/songster.js';
//   const he = songster('robin', { seed: 4, dialect: 1 });
//   const s = he.sing(3, { strong: 0.6 });      // his fourth song, half asleep: { sound, seconds, name }, sound mono at RATE, in pascals at 1 m
//   he.songs                                    // how many he has; those of one dialect share some, by `he.names[k]`
//   he.call('alarm')                            // what is not a song: 'alarm' (a hawk), 'tick' (somebody on foot)
//   throat([{ at: 0, long: 0.2, hz: [3000, 5000] }], { dB: 90 })                 // any other voice
//
// A bird's throat has two sides, each with a voice of its own: notes may lie over one another. A note is nearly a pure tone, for the throat
// opens and shuts with it, so what makes a kind is how its tone is bent, how fast, in what order, and how long it waits.
import { RATE } from '/lib/sing/voice.js';
import { bar, blow, dice, lay, rings } from './touch.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/**
 * Notes as sound. Each { at, long (s), hz: [...] evenly along it, or [[part, hz], ...], loud 0 to 1 (1), soft: how much of it is spent coming (0.18) and going (0.3),
 * beats: [a second, how deep 0 to 1], shakes: [a second, share of the pitch], rich: its second partial (0.03), breath }. `dB` is the loudest it gets, at 1 m; `mouth` Hz
 * is what the beak lets out best (each note's own middle), `unsteady` how the breath behind it shakes, 0 a flute.
 */
export function throat(notes, { dB = 90, strong = 1, mouth = null, unsteady = 0.35, seed = 1 } = {}) {
    const rnd = dice(seed), end = notes.reduce((m, n) => Math.max(m, n.at + n.long), 0) + 0.03, out = new Float32Array(Math.ceil(end * RATE)); if (!notes.length) return out;
    for (const { at, long, hz, loud = 1, soft = [0.18, 0.3], beats = null, shakes = null, rich = 0.03, breath = 0.012 } of notes) {
        const way = Array.isArray(hz[0]) ? hz : hz.map((h, i) => [hz.length > 1 ? i / (hz.length - 1) : 0, h]), n = Math.max(8, Math.round(long * RATE)), from = Math.round(at * RATE), up = Math.max(soft[0], 0.0015 / long), down = Math.max(soft[1], 0.002 / long), start = rnd() * TAU, open = mouth ?? Math.exp(way.reduce((s, q) => s + Math.log(q[1]), 0) / way.length); let p = start, k = 0, w = 0, air = 0, slow = 0, push = 0, body = 1, let_ = 1;
        const ways = way.length === 1 ? [way[0], [1, way[0][1]]] : way, lg = ways.map((q) => Math.log(q[1]));
        for (let i = 0; i < n && from + i < out.length; i++) {
            const u = i / n, t = i / RATE; while (k < ways.length - 2 && u > ways[k + 1][0]) k++; const v = clamp((u - ways[k][0]) / (ways[k + 1][0] - ways[k][0] || 1)), s = v * v * (3 - 2 * v); slow += 0.004 * (rnd() * 2 - 1 - slow);
            const f = Math.exp(lg[k] + (lg[k + 1] - lg[k]) * (0.5 * s + 0.5 * v)) * (1 + 0.05 * slow + (shakes ? shakes[1] * Math.sin(TAU * shakes[0] * t) : 0)); p += TAU * f / RATE;
            let e = u < up ? Math.sin(Math.PI / 2 * u / up) ** 2 : u > 1 - down ? Math.sin(Math.PI / 2 * (1 - u) / down) ** 2 : 1; if (beats) e *= 1 - beats[1] * (0.5 + 0.5 * Math.cos(TAU * beats[0] * t + 0.4));
            // The breath behind it is not even, and the beak lets some pitches out better than others.
            if (i % 48 === 0) { push += 0.22 * ((rnd() * 2 - 1) * unsteady * 2.2 - push); const o = Math.log2(f / open); body = 1 / (1 + (0.9 * o) ** 2) * Math.exp(push); } let_ += 0.02 * (body - let_); e *= let_;
            w += 0.3 * (rnd() * 2 - 1 - w); air = 0.7 * air + 0.3 * w; out[from + i] += loud * e * (Math.sin(p) + rich * strong * Math.sin(2 * p + 0.7) + rich * 0.25 * Math.sin(3 * p) + breath * 6 * (w - air) * Math.sin(p));
        }
    }
    let top = 1e-9; for (const v of out) top = Math.max(top, Math.abs(v)); const g = 2e-5 * Math.SQRT2 * 10 ** ((dB - 14 * (1 - clamp(strong))) / 20) / top; for (let i = 0; i < out.length; i++) out[i] *= g; return out;
}

// ---- how each kind makes a song, once: a list of notes, always the same for the same dice

const from = (rnd, a, b) => a + (b - a) * rnd(), some = (rnd, a, b) => Math.floor(from(rnd, a, b + 1)), of = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];
/** A figure said `times` over, `every` s. */
const again = (figure, times, every, at, swell = () => 1) => Array.from({ length: times }, (_, i) => figure.map((n) => ({ ...n, at: at + i * every + n.at, loud: (n.loud ?? 1) * swell(i / Math.max(1, times - 1)) }))).flat();
const ends = (notes) => notes.reduce((m, n) => Math.max(m, n.at + n.long), 0);
/** A few bent tones run together: a syllable. */
function figure(rnd, { low, high, long, parts = 2, legato = 0.9 }) { const out = []; let t = 0, f = from(rnd, low, high); for (let i = 0; i < parts; i++) { const d = long * from(rnd, 0.6, 1.4) / parts, g = clamp(f * 2 ** from(rnd, -0.7, 0.7), low, high), m = clamp((f + g) / 2 * 2 ** from(rnd, -0.25, 0.25), low, high); out.push({ at: t, long: d, hz: [f, m, g], loud: from(rnd, 0.6, 1) }); t += d * legato; f = clamp(g * 2 ** from(rnd, -0.5, 0.5), low, high); } return out; }

const SONGS = {
    // High and thin, then low and quick, then high again; no two the same, like something remembered.
    robin(rnd) {
        const out = []; let t = 0, high = rnd() < 0.75; const n = some(rnd, 4, 6);
        for (let i = 0; i < n; i++) {
            const kind = rnd(), a = high ? [4600, 7800] : [2300, 4300];
            if (kind < 0.3) { const f = from(rnd, ...a), d = from(rnd, 0.16, 0.36); out.push({ at: t, long: d, hz: [f * from(rnd, 0.94, 1.1), f, f * from(rnd, 0.72, 0.98)], loud: high ? 0.55 : 0.8, shakes: rnd() < 0.4 ? [from(rnd, 26, 48), 0.03] : null }); t += d + from(rnd, 0.02, 0.07); }
            else if (kind < 0.72) { const f = figure(rnd, { low: a[0], high: a[1], long: from(rnd, 0.05, 0.1), parts: some(rnd, 1, 2) }), times = some(rnd, 3, 8), e = ends(f) + from(rnd, 0.012, 0.035), falls = from(rnd, 0.93, 1.01); out.push(...again(f, times, e, t, (u) => 0.55 + 0.35 * Math.sin(Math.PI * u)).map((q) => ({ ...q, hz: q.hz.map((h) => h * falls ** Math.round((q.at - t) / e)) }))); t += times * e + 0.03; }
            else { const f = figure(rnd, { low: a[0], high: a[1], long: from(rnd, 0.22, 0.42), parts: some(rnd, 3, 5), legato: 1 }); out.push(...f); t += ends(f) + 0.04; }
            high = rnd() < 0.8 ? !high : high;
        }
        return out;
    },
    // Slow and low, as if he had time: a few whistled notes that lean on one another, and a scribble he does not mean.
    blackbird(rnd) {
        const scale = [1480, 1660, 1870, 1980, 2210, 2480, 2780], out = [], n = some(rnd, 3, 6); let t = 0, k = some(rnd, 1, 5);
        // One breath holds two or three of them: it leans from note to note without a stop, dwelling on each, with a flick of the throat between.
        for (let i = 0; i < n;) { const held = Math.min(n - i, some(rnd, 1, 3)), way = []; let d = 0; for (let j = 0; j < held; j++) { const a = scale[k], dwell = from(rnd, 0.07, 0.2), flick = rnd(); if (!j) way.push([d, a * from(rnd, 0.8, 1.12)]); way.push([d + 0.035, a], [d + 0.035 + dwell, a * from(rnd, 0.975, 1.02)]); d += 0.035 + dwell; if (flick < 0.45) { way.push([d + 0.018, a * from(rnd, 1.2, 1.5)]); d += 0.03; } k = clamp(k + some(rnd, -2, 2), 0, 6); } way.push([d + 0.05, scale[k] * from(rnd, 0.82, 1.1)]); d += 0.05; out.push({ at: t, long: d, hz: way.map(([u, h]) => [u / d, h]), loud: from(rnd, 0.75, 1), rich: 0.05, soft: [0.08, 0.16], shakes: rnd() < 0.3 ? [from(rnd, 20, 36), 0.035] : null }); t += d + from(rnd, 0.01, 0.07); i += held; }
        if (rnd() < 0.72) { t += 0.02; const m = some(rnd, 4, 10); for (let i = 0; i < m; i++) { const d = from(rnd, 0.025, 0.075), f = from(rnd, 3600, 7400), v = from(rnd, 0.12, 0.3); out.push({ at: t, long: d, hz: [f, f * from(rnd, 0.7, 1.35), f * from(rnd, 0.6, 1.2)], loud: v, beats: rnd() < 0.3 ? [from(rnd, 90, 160), 0.8] : null }); if (rnd() < 0.35) out.push({ at: t + 0.004, long: d, hz: [f * 0.62, f * 0.7], loud: v * 0.7 }); t += d + from(rnd, 0.004, 0.03); } }
        return out;
    },
    // Whatever he finds he says twice, or four times, so that you believe it.
    thrush(rnd) {
        const how = rnd(), low = how < 0.6 ? 1900 : 2800, high = how < 0.6 ? 3900 : 5600, f = figure(rnd, { low, high, long: from(rnd, 0.14, 0.38), parts: some(rnd, 1, 4) }); if (rnd() < 0.35) { const q = f[f.length - 1]; f.push({ at: q.at, long: q.long, hz: q.hz.map((h) => h * from(rnd, 1.35, 1.7)), loud: 0.4 }); } if (rnd() < 0.25) for (const q of f) q.beats = [from(rnd, 60, 130), 0.75];
        const times = some(rnd, 2, 4), e = ends(f) + from(rnd, 0.04, 0.16); return again(f, times, e, 0, (u) => 0.85 + 0.15 * u);
    },
    // The smallest there is and the loudest: a hundred notes in a breath, a rattle in the middle and one to finish.
    wren(rnd) {
        const out = [], n = some(rnd, 7, 9), roll = some(rnd, 3, 4); let t = 0;
        for (let i = 0; i < n; i++) { const r = i === roll || i === n - 1, c = from(rnd, 3800, 6200), f = r ? [{ at: 0, long: 0.03, hz: [c * 1.22, c * 0.8], loud: 1 }] : figure(rnd, { low: 3200, high: 7600, long: from(rnd, 0.045, 0.1), parts: some(rnd, 1, 2) }), e = r ? from(rnd, 0.042, 0.055) : ends(f) + from(rnd, 0.018, 0.04), times = r ? some(rnd, 14, 22) : some(rnd, 3, 6); out.push(...again(f, times, e, t, (u) => (r ? 0.7 + 0.3 * Math.sin(Math.PI * u) : 0.75 + 0.2 * u))); t += times * e + from(rnd, 0.01, 0.05); }
        return out;
    },
    // Two notes on a pump that wants oil.
    tit(rnd) { const a = from(rnd, 5000, 6400), b = a * from(rnd, 0.62, 0.8), d1 = from(rnd, 0.07, 0.12), d2 = from(rnd, 0.1, 0.17), three = rnd() < 0.25, first = rnd() < 0.75, f = [{ at: 0, long: d1, hz: first ? [a * 1.03, a, a] : [b, b, b * 0.99], loud: 0.85 }, { at: d1 + 0.035, long: d2, hz: first ? [b * 1.02, b, b] : [a, a], loud: 1 }]; if (three) f.push({ at: d1 + d2 + 0.07, long: d1, hz: [b, b * 0.97], loud: 0.8 }); for (const n of f) Object.assign(n, { rich: 0.07, breath: 0.03, soft: [0.1, 0.35], hz: [n.hz[0] * 0.88, ...n.hz, n.hz.at(-1) * 0.93] }); return again(f, some(rnd, 4, 8), ends(f) + from(rnd, 0.06, 0.11), 0, (u) => 0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, u + 0.3))); },
    // He counts: two or three notes, steeply down, in no order, as even as a tap.
    chiffchaff(rnd) { const steep = [[6900, 3900, 3500], [7200, 4500, 4200], [6300, 3500, 3050]], every = from(rnd, 0.29, 0.34), n = some(rnd, 14, 30); let last = 0; return Array.from({ length: n }, (_, i) => { last = rnd() < 0.72 ? (last + 1) % 3 : last; const [a, b, c] = steep[last]; return { at: i * every * from(rnd, 0.985, 1.015), long: 0.105, hz: [[0, a], [0.3, b * 1.04], [0.55, b * 0.98], [0.75, c * 1.05], [1, c]], loud: 0.9, soft: [0.06, 0.45] }; }); },
    // Down the stairs, faster and faster, and a flourish at the door.
    finch(rnd) {
        const out = []; let t = 0, gap = from(rnd, 0.135, 0.16); for (const [top, times] of [[6200, some(rnd, 3, 5)], [5000, some(rnd, 3, 5)], [4000, some(rnd, 4, 6)]]) { const f = top * from(rnd, 0.92, 1.06), bow = rnd() < 0.5; for (let i = 0; i < times; i++) { out.push({ at: t, long: 0.055, hz: bow ? [f * 0.8, f, f * 0.62] : [f * 1.1, f * 0.6], loud: 0.45 + 0.4 * t }); t += gap; gap = Math.max(0.085, gap * 0.955); } }
        const f = from(rnd, 2700, 3400); out.push({ at: t, long: 0.07, hz: [f, f * 1.7], loud: 0.9 }, { at: t + 0.08, long: 0.15, hz: [f * 1.9, f * 1.2, f * 0.8], loud: 1, beats: [from(rnd, 100, 150), 0.5] }, { at: t + 0.24, long: 0.08, hz: [f * 0.85, f * 1.4, f * 1.1], loud: 0.75 }); return out;
    },
    // Five, the second long, over and over; the last time he only begins.
    pigeon(rnd) { const f = from(rnd, 455, 500), coo = (at, long, up, loud) => ({ at, long, hz: [f * up * 0.94, f * up, f * up, f * up * 0.93], loud, rich: 0.16, breath: 0.35, soft: [0.25, 0.35], beats: [from(rnd, 24, 30), 0.45] }), one = [coo(0, 0.24, 0.96, 0.7), coo(0.29, 0.52, 1.06, 1), coo(0.9, 0.3, 1.0, 0.8), coo(1.28, 0.19, 1.02, 0.65), coo(1.52, 0.23, 0.95, 0.7)], times = some(rnd, 3, 5); return [...again(one, times, from(rnd, 2.0, 2.2), 0), { ...one[0], at: times * 2.1 + 0.05, loud: 0.6 }]; },
    cuckoo(rnd) { const f = from(rnd, 655, 690), low = f * from(rnd, 0.79, 0.84), one = [{ at: 0, long: 0.15, hz: [f * 0.93, f * 1.03, f * 0.95], loud: 1, rich: 0.09, soft: [0.25, 0.35] }, { at: 0.36, long: 0.27, hz: [low * 0.98, low, low * 0.985], loud: 0.9, rich: 0.09, soft: [0.14, 0.3] }]; return again(one, some(rnd, 5, 11), from(rnd, 1.25, 1.45), 0); },
    // Long, a wait, a short one swallowed, and the long shiver.
    owl(rnd) { const f = from(rnd, 760, 860), h = { rich: 0.07, breath: 0.03 }, wait = from(rnd, 1.9, 2.8); return [{ at: 0, long: 0.75, hz: [f * 0.9, f * 1.02, f, f * 0.9], loud: 0.8, soft: [0.12, 0.4], ...h }, { at: 0.75 + wait, long: 0.12, hz: [f * 0.9, f * 0.94], loud: 0.3, ...h }, { at: 1.05 + wait, long: 1.75, hz: [[0, f * 0.95], [0.35, f * 0.98], [0.6, f * 1.07], [0.85, f * 1.02], [1, f * 0.86]], loud: 1, soft: [0.1, 0.25], beats: [from(rnd, 12, 14.5), 0.85], ...h }]; },
    // Not a voice at all: his beak on a dead bough, fast and then faster and gone.
    woodpecker(rnd) { const out = [], n = some(rnd, 11, 16); let t = 0, gap = 0.058; for (let i = 0; i < n; i++) { out.push({ at: t, long: 0.05, hz: [1000], loud: 0.45 + 0.55 * Math.sin(Math.PI * (0.25 + 0.72 * i / n)) }); t += gap; gap *= 0.972; } return out; },
};
/**
 * What there is to know of a kind. `dB` at 1 m; `wakes` the sun's height in degrees at which he begins; `perch` how high he sits, m; `rests` s between songs;
 * `songs` how many he has, `shared` the part his neighbours have too; `goes` how he goes through them: 'on' (never the last again), 'over' (the same for a
 * while, then another); `band` Hz where he is heard and can be drowned; `talks` how ready he is with an answer (1).
 */
export const KINDS = {
    robin: { dB: 88, wakes: -8.6, perch: [2, 7], rests: [2, 5], songs: 60, shared: 0.1, goes: 'on', band: [2300, 7800] }, blackbird: { dB: 92, wakes: -7.6, perch: [6, 15], rests: [2.2, 5.5], songs: 26, shared: 0.3, goes: 'on', band: [1450, 3000] },
    thrush: { dB: 98, wakes: -7, perch: [10, 20], rests: [0.35, 1.2], songs: 70, shared: 0.25, goes: 'on', band: [1900, 5600] }, wren: { dB: 94, wakes: -5, perch: [0.4, 2], rests: [4, 10], songs: 6, shared: 0.6, goes: 'over', band: [3200, 7600] },
    tit: { dB: 88, wakes: -4, perch: [5, 14], rests: [2, 4.5], songs: 4, shared: 0.8, goes: 'over', band: [3300, 6400] }, chiffchaff: { dB: 86, wakes: -3.4, perch: [10, 18], rests: [4, 10], songs: 5, shared: 0, goes: 'on', band: [3000, 7200] },
    finch: { dB: 89, wakes: -1.6, perch: [6, 14], rests: [6, 10], songs: 3, shared: 0.7, goes: 'over', band: [2400, 6200] }, pigeon: { dB: 86, wakes: -5.6, perch: [12, 20], rests: [12, 40], songs: 1, shared: 0, goes: 'over', band: [430, 540] },
    cuckoo: { dB: 95, wakes: -6.2, perch: [14, 22], rests: [6, 25], songs: 1, shared: 0, goes: 'over', band: [520, 720] }, owl: { dB: 92, wakes: -30, perch: [8, 14], rests: [14, 30], songs: 1, shared: 0, goes: 'over', band: [700, 920] },
    woodpecker: { dB: 96, wakes: 0.4, perch: [10, 18], rests: [14, 35], songs: 1, shared: 0, goes: 'over', band: [400, 3000], talks: 0.25 },
};
/** A beak on a dry bough, blow by blow: `notes` say when and how hard. The bough is the bird's own, and always the same one. */
function drummed(notes, { dB, strong, seed, own }) {
    const r = dice(own), bough = bar({ of: { stiff: 9e9, skin: 7e8, rho: 420, loss: 0.022 }, long: 0.5 + 0.35 * r(), wide: 0.09 + 0.05 * r(), thick: 0.05 + 0.03 * r() }), beak = bar({ of: 'shell', long: 0.03, wide: 0.008, thick: 0.006 }), out = new Float32Array(Math.ceil((ends(notes) + 0.3) * RATE)), rnd = dice(seed);
    for (const n of notes) { const x = rings(bough, blow(beak, bough, { speed: (2 + 4 * n.loud) * (0.92 + 0.16 * rnd()), mass: 0.02, round: 0.0015 }), { held: 0.03, seconds: 0.25, seed: own }); lay(out, x, n.at); }
    let top = 1e-9; for (const v of out) top = Math.max(top, Math.abs(v)); const g = 2e-5 * Math.SQRT2 * 10 ** ((dB - 14 * (1 - clamp(strong))) / 20) / top; for (let i = 0; i < out.length; i++) out[i] *= g; return out;
}

const CALLS = {
    // Thin, high, coming from nowhere: a hawk.
    alarm: (rnd) => Array.from({ length: some(rnd, 2, 4) }, (_, i) => ({ at: i * 0.55, long: 0.38, hz: [7900, 7500, 7200], loud: 0.8, soft: [0.4, 0.5] })),
    // Two stones: somebody on foot.
    tick: (rnd) => Array.from({ length: some(rnd, 3, 9) }, (_, i) => ({ at: i * from(rnd, 0.12, 0.3), long: 0.014, hz: [5200, 3400], loud: from(rnd, 0.6, 1), soft: [0.05, 0.8], breath: 0.2 })),
    // An owl's wife.
    kewick: (rnd) => { const f = from(rnd, 1150, 1300); return [{ at: 0, long: 0.09, hz: [f, f * 1.25], loud: 0.5, rich: 0.3, breath: 0.08 }, { at: 0.1, long: 0.2, hz: [f * 1.2, f * 1.75, f * 1.1], loud: 1, rich: 0.35, breath: 0.1, soft: [0.1, 0.4] }]; },
};

/** Somebody of a kind. `dialect`: those who share it learnt from the same birds. */
export function songster(kind, { seed = 1, dialect = 1 } = {}) {
    const k = KINDS[kind]; if (!k) throw new Error(`no such bird '${kind}': ${Object.keys(KINDS).join(', ')}`);
    // The place's songs, and which of them he took up; the rest are his alone.
    const own = dice(seed * 17 + 3), at = Object.keys(KINDS).indexOf(kind) * 1000, common = Math.ceil(k.songs * 1.5), learnt = Math.round(k.songs * k.shared), taken = new Set(); while (taken.size < learnt) taken.add(Math.floor(own() * common));
    const names = [...[...taken].map((i) => `${dialect}.${i}`), ...Array.from({ length: k.songs - learnt }, (_, i) => `${seed}/${i}`)], pitch = 1 + 0.03 * (own() - 0.5), haste = 1 + 0.05 * (own() - 0.5), dB = k.dB + 3 * (own() - 0.5), made = names.map((n, i) => (i < learnt ? dice(at + 7919 * dialect + [...taken][i] * 13) : dice(at + seed * 104.729 + i * 31 + 500))).map((d) => SONGS[kind](d));
    let sung = 0; const say = (notes, strong, how) => { const rnd = dice(seed * 5 + 0.37 * ++sung + how), part = strong < 0.45 && notes.length > 6 && rnd() < 0.6 ? notes.filter((n) => n.at < ends(notes) * from(rnd, 0.45, 0.8)) : notes, q = part.map((n) => { const f = pitch * (1 + 0.006 * (rnd() - 0.5)); return { ...n, at: n.at * haste, long: n.long * haste * (1 + 0.04 * (rnd() - 0.5)), loud: (n.loud ?? 1) * (0.9 + 0.2 * rnd()), hz: n.hz.map((h) => (Array.isArray(h) ? [h[0], h[1] * f] : h * f)) }; }), sound = kind === 'woodpecker' ? drummed(q, { dB, strong, seed: seed + sung, own: seed }) : throat(q, { dB, strong, mouth: Math.sqrt(k.band[0] * k.band[1]), seed: seed + sung }); return { sound, seconds: sound.length / RATE }; };
    return {
        kind, seed, dialect, songs: names.length, names, dB, about: k,
        /** His song `i`; `strong` 0 to 1: weak it is softer, plainer, and may be left unfinished. */
        sing: (i, { strong = 1 } = {}) => ({ ...say(made[i % made.length], strong, i), name: names[i % names.length] }),
        lasts: (i) => ends(made[i % made.length]) * haste, notes: (i) => made[i % made.length],
        call: (what = 'alarm', { strong = 1 } = {}) => { const c = CALLS[what]; if (!c) throw new Error(`no call '${what}': ${Object.keys(CALLS).join(', ')}`); const s = throat(c(dice(seed + 0.61 * ++sung)), { dB: { alarm: 72, tick: 78, kewick: 88 }[what], strong, seed: seed + sung }); return { sound: s, seconds: s.length / RATE, name: what }; },
    };
}
