// orchestra.js — a score played by an orchestra, in a hall.
//
//   import { play, SEATS } from '/lib/orchestra/orchestra.js';
//   const { ears, report } = play(parse(text), { seed: 1 });     // [left, right] at 48 kHz
//   play(score, { seats: { ...SEATS, ob: [{ instrument: 'oboe', x: 1, z: 6.5 }] }, only: ['ob', 'vc'] });
//
// The score names its parts (`players: fl ob vn1 ...`, lib/score/score.js); SEATS has who may be named.
// ensemble.js settles how they play it, player.js and struck.js are their sound, hall.js where they are.
// When all of it has been played once they have heard whether the tune can be: where those who accompany
// cover it they give way, a little and slowly, as people do, and are heard so.
import { body, INSTRUMENTS, line, RATE } from './player.js';
import { STRUCK } from './struck.js';
import { rehearse } from './ensemble.js';
import { hall } from './hall.js';

const row = (instrument, n, x, z, wide, deep, more = {}) => Array.from({ length: n }, (_, i) => { const c = Math.ceil(n / 2), a = i % c, r = Math.floor(i / c); return { instrument, x: x + (c > 1 ? (a / (c - 1) - 0.5) * wide : 0), z: z + r * deep, desk: a >> (n > 6 ? 1 : 0), ...more }; });
const pair = (instrument, x, z, more) => [{ instrument, x, z, ...more }, { instrument, x: x + 0.8, z, ...more }];
/** Who sits where: x m to the right of the conductor, z m from the listener. The first of each is the principal. */
export const SEATS = {
    fl: pair('flute', -1.5, 6.2), ob: pair('oboe', 0.7, 6.2), cl: pair('clarinet', -1.5, 7.6), bn: pair('bassoon', 0.7, 7.6),
    hn: [0, 1, 2, 3].map((i) => ({ instrument: 'horn', x: -5.4 + 0.9 * i, z: 9, front: 0.5 })), tp: pair('trumpet', 2.6, 9.2), tb: [0, 1, 2].map((i) => ({ instrument: 'trombone', x: 4.4 + 0.9 * i, z: 9.2 })),
    vs: [{ instrument: 'violin', x: -1.7, z: 2.6, y: 1.5 }], vn1: row('violin', 10, -4.2, 3, 3.4, 1.1), vn2: row('violin', 8, -2.2, 4.6, 2.6, 1), va: row('viola', 6, 1.9, 4.4, 2.2, 1), vc: row('cello', 6, 4.3, 3.2, 2.4, 1.2, { y: 0.8 }), db: row('bass', 4, 6.6, 5.4, 1.8, 1.2),
    hp: [{ instrument: 'harp', x: -6.4, z: 6 }], tm: [{ instrument: 'timpani', x: 0.4, z: 10.4 }], cy: [{ instrument: 'cymbal', x: 3.4, z: 10.8, y: 1.6 }], tr: [{ instrument: 'triangle', x: 2, z: 10.6, y: 1.6 }], ce: [{ instrument: 'celesta', x: -5, z: 7.4 }],
};
/** Four, near enough to hear each other breathe, and a room for them: play(score, { seats: QUARTET, room: CHAMBER }). */
export const QUARTET = { vn1: [{ instrument: 'violin', x: -1.3, z: 2.5, y: 1.2 }], vn2: [{ instrument: 'violin', x: -0.6, z: 3.2, y: 1.2 }], va: [{ instrument: 'viola', x: 0.6, z: 3.2, y: 1.2 }], vc: [{ instrument: 'cello', x: 1.3, z: 2.5, y: 0.6 }] };
export const CHAMBER = { size: [10, 17, 6.5], seconds: 1.15, wet: 0.28 };
const seat = (s) => ({ x: s.x, z: s.z, y: s.y, front: s.front });

/** `seed` another evening; `to` [[bar, seconds], ...] where they are to be when, for a picture (rehearse()); `only` parts to be heard alone, played as they are with all; `wet` how much hall, `room` another than the big one (hall()'s size and seconds; CHAMBER); `stems` true for each part's own two ears as well. */
export function play(score, { seed = 1, seats = SEATS, only = null, room = {}, wet = room.wet ?? 0.7, stems = false, tail = 3, to = null, log = null } = {}) {
    const r = rehearse(score, seats, { seed, to }), n = Math.ceil((r.seconds + 1) * RATE), groups = [];
    for (const p of only ?? []) if (!score.parts.includes(p)) throw new Error(`no part '${p}' in this score; there are ${score.parts.join(' ')}`);
    // Two at a desk are one place in the hall, and one wood for the sound to go through.
    r.players.forEach((p, i) => {
        if (!p.notes.length) return; const bowed = p.notes.filter((q) => !q.pizz), desk = p.seat.desk === undefined ? `${p.part}.${p.chair}` : `${p.part}.${p.seat.desk}`; let g = groups.find((q) => q.desk === desk); if (!g) groups.push(g = { desk, part: p.part, seat: p.seat, instrument: p.instrument, x: new Float32Array(n) });
        const s = seed * 1000 + i * 13 + 1; if (STRUCK[p.instrument]) hits(g.x, STRUCK[p.instrument], p.notes, s); else { if (bowed.length) mix(g.x, line(p.instrument, bowed, { seconds: n / RATE, seed: s })); hits(g.x, STRUCK[`${p.instrument} pizz`], p.notes.filter((q) => q.pizz), s); }
        log?.(p, i, r.players.length);
    });
    const heard = balance(groups, r, score); r.players.forEach((p) => { if (p.chair === 0 && r.phrases.some((q) => q.part === p.part && q.leads) && !STRUCK[p.instrument]) { const g = groups.find((q) => q.part === p.part); if (g && !g.desk.startsWith('v')) inhale(g.x, r.breaths.filter((b) => b.part === p.part && b.seat === 0), seed); } });
    const make = (some) => { const h = hall({ ...room, wet }); for (const g of some) h.play(g.x, { ...seat(g.seat), ...(INSTRUMENTS[g.instrument]?.body ? { wood: g.desk, through: (x) => body(g.instrument, x, groups.indexOf(g) + 1) } : {}) }); const e = h.sound(), long = Math.min(e[0].length, Math.round((r.seconds + tail) * RATE)); return e.map((x) => fade(x.subarray(0, long))); };
    const parts = only ?? score.parts, out = { ears: make(groups.filter((g) => parts.includes(g.part))), report: { seconds: r.seconds, players: r.players.length, notes: r.players.reduce((s, p) => s + p.notes.length, 0), phrases: r.phrases, breaths: r.breaths, bars: r.bars, balance: heard }, time: r.time };
    if (stems) out.stems = Object.fromEntries(parts.map((p) => [p, make(groups.filter((g) => g.part === p))])); return out;
}
function mix(into, x) { for (let i = 0, n = Math.min(into.length, x.length); i < n; i++) into[i] += x[i]; }
function lay(into, x, at) { for (let i = 0, n = Math.min(into.length - at, x.length); i < n; i++) into[at + i] += x[i]; }
const hits = (into, make, notes, seed) => notes.forEach((q, i) => lay(into, make({ ...q, seed: seed + i }), Math.round(q.at * RATE)));
function fade(x) { const n = Math.min(x.length, RATE); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; }
// Air going in, before a phrase that matters: hardly there, and missed if it is not.
function inhale(x, breaths, seed) { let s = seed * 48271 | 1, a = 0, b = 0; for (const q of breaths) { const n = Math.round(0.34 * RATE), i0 = Math.round((q.at - 0.05) * RATE); for (let i = Math.max(0, -i0); i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; a += (s / 2147483648 - a) * 0.24; b += (a - b) * 0.05; const u = i / n; x[i0 + i] += (a - b) * 0.0042 * Math.sin(Math.PI * u) * u; } } }

// ---- Whether the tune is heard. Every 50 ms, in ten bands, how much of who leads stands clear of the rest.
const STEP = 2400, EDGES = [90, 180, 300, 450, 700, 1000, 1500, 2300, 3500, 6000];
function levels(all) { const x = thirds(all); return EDGES.map((hz) => { const w = 2 * Math.PI * hz * 3 / RATE, al = Math.sin(w) * 0.45, out = new Float64Array(Math.ceil(all.length / STEP) + 1); energy(x, al / (1 + al), 2 * Math.cos(w) / (1 + al), (1 - al) / (1 + al), out); return out; }); }
function energy(x, g, a, b, out) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = g * (v - x2) + a * y1 - b * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; out[i * 3 / STEP | 0] += y * y; } }
function thirds(x) { const out = new Float32Array(Math.floor(x.length / 3)); for (let i = 0; i < out.length; i++) out[i] = (x[3 * i] + x[3 * i + 1] + x[3 * i + 2]) / 3; return out; }
function balance(groups, r, score) {
    const parts = {}, n = Math.ceil(groups[0].x.length / STEP), near = (s) => (s.front ?? 1) / Math.max(1, Math.hypot(s.x, s.z)); for (const g of groups) { const e = levels(g.x), w = near(g.seat) ** 2; parts[g.part] ??= EDGES.map(() => new Float64Array(n)); e.forEach((b, k) => { for (let i = 0; i < n; i++) parts[g.part][k][i] += b[i] * w; }); }
    const leads = Array.from({ length: n }, () => new Set()); for (const p of r.phrases) if (p.leads) for (let i = Math.max(0, r.time(p.from) * RATE / STEP | 0); i < Math.min(n, r.time(p.to) * RATE / STEP); i++) leads[i].add(p.part);
    const names = Object.keys(parts), clear = (i, back) => { let c = 0, all = 0; for (let k = 0; k < EDGES.length; k++) { let a = 0, b = 1e-9; for (const p of names) { let e = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) e += parts[p][k][j]; if (leads[i].has(p)) a += e; else b += e * back; } const w = a ** 0.3; c += w * a / (a + b); all += w; } return all ? c / all : 1; };
    const give = new Float64Array(n), before = [], after = []; let g = 0;
    for (let i = 0; i < n; i++) { let want = 0; if (leads[i].size && leads[i].size < names.length) { const c = clear(i, 1); before.push(c); while (want < 6 && clear(i, 10 ** (-want * 1.35 / 10)) < 0.56) want += 0.5; } g += (want - g) * 0.05; give[i] = g; if (leads[i].size) after.push(clear(i, 10 ** (-g * 1.35 / 10))); }
    // Those who lead come up by a third of what the others go down.
    for (const q of groups) { let v = 1; for (let i = 0; i < n; i++) { const to = 10 ** ((leads[i].has(q.part) ? give[i] * 0.35 : -give[i]) / 20); ramp(q.x, i * STEP, v, to); v = to; } }
    const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 1), low = (a) => (a.length ? [...a].sort((p, q) => p - q)[Math.floor(a.length * 0.1)] : 1); return { before: [mean(before), low(before)], after: [mean(after), low(after)], most: Math.max(...give) };
}
function ramp(x, at, a, b) { const n = Math.min(STEP, x.length - at); for (let i = 0; i < n; i++) x[at + i] *= a + (b - a) * i / STEP; }
