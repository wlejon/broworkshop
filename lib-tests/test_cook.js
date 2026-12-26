// Things that touch (lib/foley/touch.js), what cooking sounds like (lib/foley/cook.js), and a tune hummed (lib/sing/folk.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_cook.js
import { bar, blow, cup, disc, drop, knock, loose, panel, reach, scrape } from '/lib/foley/touch.js';
import { chop, crack, flame, fry, pace, peel, pour } from '/lib/foley/cook.js';
import { croon, person } from '/lib/sing/folk.js';
import { fft } from '/lib/orchestra/fft.js';
import { check, done, near, test, throws } from '/lib/kit/test.js';

const RATE = 48000, most = (x) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; }, rms = (x, a = 0, b = x.length / RATE) => { let s = 0; const i0 = Math.round(a * RATE), i1 = Math.min(x.length, Math.round(b * RATE)); for (let i = i0; i < i1; i++) s += x[i] * x[i]; return Math.sqrt(s / (i1 - i0)); };
/** Where the middle of its energy lies, Hz, and its strongest tone between `lo` and `hi`. */
const heard = (x, at, { n = 8192, lo = 50, hi = 20000 } = {}) => { const re = new Float32Array(n), im = new Float32Array(n), i0 = Math.round(at * RATE); for (let i = 0; i < n; i++) re[i] = (x[i0 + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)); fft(n)(re, im); let s = 0, m = 0, top = 0, peak = 0; for (let k = 1; k < n / 2; k++) { const p = re[k] ** 2 + im[k] ** 2, hz = k * RATE / n; s += p; m += p * hz; if (hz >= lo && hz <= hi && p > top) { top = p; peak = hz; } } return { middle: m / s, peak }; };
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]), sane = (x) => x.length > 0 && x.every(Number.isFinite) && most(x) > 0;
const fork = bar({ long: 0.19, wide: 0.012, thick: 0.0025 }), plate = disc({}), table = panel({ long: 1.4, wide: 0.8, thick: 0.028 }), pan = cup({ of: 'iron', wide: 0.26, tall: 0.05, thick: 0.004 });

await test('a thing rings as its size and stuff have it', () => {
    // A steel bar 0.19 m long and 2.5 mm thick, free at both ends: 22.37 / (2 pi L^2) sqrt(E / rho) h / sqrt(12) = 360 Hz.
    near(fork.ways[0].hz, 360, 6, 'a fork by the book'); near(bar({ long: 0.38, wide: 0.012, thick: 0.0025 }).ways[0].hz, 90, 3, 'twice as long, four times as low');
    check(cup({ full: 0.9 }).ways[0].hz < cup({}).ways[0].hz * 0.9, 'a full glass is lower'); check(panel({ thick: 0.04 }).ways[0].hz > panel({ thick: 0.02 }).ways[0].hz * 1.8, 'a thick board higher'); throws(() => bar({ of: 'cheese' }), /made of 'cheese'/);
});
await test('a blow: harder is louder and brighter, softer stuff duller, and as much is given as is taken', () => {
    const sum = (f) => f.reduce((s, v) => s + v, 0) / RATE; near(sum(blow(fork, plate, { speed: 1, mass: 0.02 })), 0.02 * plate.mass / (plate.mass + 0.02) * 1.4, 1e-4, 'its push');
    check(blow(fork, plate, { speed: 1, mass: 0.05 }).length < blow(fork, table, { speed: 1, mass: 0.05 }).length, 'shorter on china than on wood');
    const soft = knock(table, fork, { speed: 0.1 }), hard = knock(table, fork, { speed: 1.5 }); check(most(hard) > 8 * most(soft) && heard(hard, 0).middle > heard(soft, 0).middle, 'loud and bright'); check(same(knock(plate, table, { seed: 4 }), knock(plate, table, { seed: 4 })) && !same(knock(plate, table, { seed: 4 }), knock(plate, table, { seed: 5 })), 'by its seed');
    check(most(knock(plate, table, { speed: 0.1 })) < 2, 'a plate put down is no gunshot'); check(rms(knock(plate, fork, { held: [0.2, 0.2] }), 0.1, 0.3) < 0.1 * rms(knock(plate, fork, { held: [0, 0.2] }), 0.1, 0.3), 'a hand stops it');
});
await test('drawn over, let go, and shaken in a drawer', () => {
    const slow = scrape(pan, { speed: 0.1, seconds: 0.5 }), quick = scrape(pan, { speed: 0.6, seconds: 0.5 }); check(sane(slow) && rms(quick) > 1.5 * rms(slow), 'quicker is louder'); check(sane(drop(plate, table, { from: 0.01 })), 'it settles');
    const pieces = Array.from({ length: 8 }, () => fork), pull = (long) => loose(pieces, { move: (t) => 0.3 * reach(t / long), seconds: 1.6, seed: 3 }); const gentle = pull(1.5), sharp = pull(0.3);
    check(gentle.hits.length < 0.3 * sharp.hits.length, 'drawn gently they hardly stir', [gentle.hits.length, sharp.hits.length]); check(sharp.hits.every((h, i, a) => !i || a[i - 1].at <= h.at), 'told in order'); check(loose(pieces, { move: () => 0, seconds: 0.3 }).hits.length === 0, 'at rest nothing sounds');
});
await test('a pan: the water leaves, the fat grows hot, and then it is ready', () => {
    const p = fry([{ at: 0.2, add: 'onions', grams: 200 }, { at: 24, off: 0.5 }], { seconds: 28, haste: 40, start: 150, heat: 1 }), w = [1, 6, 12, 20].map(p.water); check(w.every((v, i) => !i || v < w[i - 1]) && w[0] <= 178, 'less and less', w); check(p.hot(20) > p.hot(4) + 10, 'hotter as it dries', [p.hot(4), p.hot(20)]); check(p.ready('onions') > 6 && p.ready('onions') < 28, 'brown', p.ready('onions'));
    check(rms(p.sound, 20, 23) < rms(p.sound, 5, 8), 'and quieter'); near(p.water(24.1), p.water(23.9) / 2, 1.5, 'half taken out'); check(p.ready('egg') === null, 'no egg, no answer'); throws(() => fry([{ at: 0, add: 'shoes', grams: 10 }]), /'shoes'/);
    const cold = fry([{ at: 0, add: 'onions', grams: 200 }], { seconds: 3, heat: 0, start: 25 }); check(cold.bursts === 0 && most(cold.sound) === 0, 'a cold pan is silent');
    const shut = fry([{ at: 0, add: 'onions', grams: 200 }, { at: 2, lid: true }], { seconds: 6, start: 160 }).sound; check(heard(shut, 5).middle < 0.6 * heard(shut, 1).middle && rms(shut, 4, 6) < 0.7 * rms(shut, 0.5, 2), 'the lid keeps the treble');
});
await test('a glass that fills: its note climbs as the air in it gets shorter', () => {
    const { sound, full } = pour({ seconds: 5, litres: 0.085, into: { tall: 0.13, wide: 0.066 }, seed: 2 }), at = (t, hi = 2600) => heard(sound, t, { lo: 350, hi, n: 16384 }).peak; near(full, 0.92, 0.05, 'as full as so much water makes it'); check(at(4.2) > 1.7 * at(1, 1200), 'higher', [at(1, 1200), at(4.2)]); // (At first the next tone up is the stronger.)
    // Half full: a quarter wave in 65 mm and a third of the width.
    near(at(2.65) / (343 / 4 / (0.13 * (1 - full * 0.57) + 0.02)), 1, 0.15, 'where it should be'); check(sane(pour({ into: null, seconds: 1 }).sound), 'a sink');
});
await test('a thread of water has not the strength to sound the glass', () => {
    // How far the note of the air column stands over what lies between it and the next (a deep glass, so that it hardly climbs), a mean of four.
    const sings = (litres) => [4, 5, 6, 7].reduce((sum, seed) => {
        const tall = 0.3, wide = 0.12, x = pour({ seconds: 2, litres, into: { tall, wide }, seed }).sound, n = 48000, hz = 343 / 4 / (tall * 0.98 + 0.3 * wide);
        const round = (at) => { let e = 0; for (let f = at * 0.95; f < at * 1.08; f += 2) { let a = 0, b = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / 48000; a += x[24000 + i] * Math.cos(w); b += x[24000 + i] * Math.sin(w); } e += (a * a + b * b) / at; } return Math.sqrt(e); };
        return sum + round(hz) / round(hz * 1.9) / 4;
    }, 0);
    const thread = sings(0.03), full = sings(0.09); check(thread < 0.7 * full, `${thread} against ${full}`);
});
await test('a flame, an egg, a skin, and a knife that finds its pace', () => {
    const f = flame({ seconds: 3, clicks: 4 }); near(f.lands, 0.83, 0.01, 'the fourth takes'); check(rms(f.sound, f.lands, f.lands + 0.15) > 4 * rms(f.sound, 2, 3), 'it catches with a puff'); const c = crack({ taps: 2 }); check(sane(c.sound) && c.falls > 0.5, 'an egg'); check(sane(peel({})), 'a skin');
    const p = pace(24, { from: 0.8, to: 0.25, sure: 0.9, seed: 2 }), gaps = p.slice(1).map((v, i) => v - p[i]), mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, uneven = (a) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2))) / mean(a); near(mean(gaps.slice(-8)), 0.25, 0.03, 'its pace'); check(mean(gaps.slice(0, 3)) > 0.5 && uneven(gaps.slice(-8)) < 0.1, 'found', gaps);
    const cut = chop({ speed: 0.4, through: 0.04 }), t = chop.lands(0.4, 0.04); near(t, 0.1, 1e-9, 'when it meets the board'); check(rms(cut, 0.01, t - 0.01) > 0 && rms(cut, t, t + 0.02) > rms(cut, 0.01, t - 0.01), 'through, and down');
});
await test('a tune hummed keeps its notes, and can be broken off', () => {
    const who = person(12, 'woman'), tune = croon(who, [['A3', 1], ['D4', 2], [null, 0.5], ['E4', 1]], { bpm: 90 }), mid = (i) => { const n = tune.notes[i]; return tune.pitch((n.from + n.to) / 2); }; for (const [i, hz] of [[0, 220], [1, 293.7], [3, 329.6]]) check(Math.abs(1200 * Math.log2(mid(i) / hz)) < 45, 'near its note', mid(i));
    const all = croon(who, [['D4', 4]], { bpm: 90 }), off = croon(who, [['D4', 4]], { bpm: 90, stops: 1 }); check(off.effort(off.end - 0.5) === 0 && all.effort(all.end - 0.5) > 0.1, 'broken off'); throws(() => croon(who, [[null, 1]]), /no note/);
});
done();
