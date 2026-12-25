// Things that pass are heard late, shifted and dulled as they should be; a train's wheels beat where its axles are; steel carries high tones first.
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { createField, leftAt } from '/lib/foley/passing.js';
import { KINDS, bogieNoise, clack, engineNoise, horn, ride, throughSteel, trainOf, wagonNoise } from '/lib/foley/train.js';

const RATE = 48000, TAU = 2 * Math.PI, rms = (x, a = 0, b = x.length) => { let s = 0; const i0 = Math.max(0, Math.round(a)), i1 = Math.min(x.length, Math.round(b)); for (let i = i0; i < i1; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, i1 - i0)); };
const tone = (hz, seconds) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => Math.sin(TAU * hz * i / RATE));
// How often it goes up through nothing in a second, between two times.
const pitch = (x, a, b) => { let first = -1, last = 0, n = 0; for (let i = Math.round(a * RATE); i < b * RATE; i++) if (x[i - 1] < 0 && x[i] >= 0) { const at = i - x[i] / (x[i] - x[i - 1]); if (first < 0) first = at; else n++; last = at; } return n * RATE / (last - first); };
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

test('a sound left when its source was where it then was', () => {
    const path = (t) => [-300 + 30 * t, 0, -40], ear = [0, 0, 0], u = leftAt(9, path, ear), p = path(u);
    near(u + Math.hypot(...p) / 343, 9, 1e-5); check(u < 9);
});

test('what comes nearer is high, what goes away is low, by as much as its speed says', async () => {
    const field = createField({ seconds: 9 }); field.move({ sound: tone(500, 9), path: (t) => [-150 + 34.3 * t, 1.5, -5] }); const [l] = await field.hear();
    // 34.3 m/s is a tenth of the speed of sound: 500 / 0.9 as it comes, 500 / 1.1 when it has gone.
    near(pitch(l, 1, 2), 555.5, 1); near(pitch(l, 7.5, 8.5), 454.6, 1);
});

test('one that stands still keeps its pitch, comes late by its distance and is weaker for it', async () => {
    const at = async (d) => { const field = createField({ seconds: 1.5, ground: 'grass' }); field.move({ sound: tone(200, 1.5), path: () => [0, 1.5, -d] }); return (await field.hear())[0]; }, a = await at(20), b = await at(80);
    near(pitch(a, 0.5, 1.4), 200, 0.2); const starts = (x) => x.findIndex((v) => Math.abs(v) > 0.002) / RATE; near(starts(b) - starts(a), 60 / 343, 0.03);
    const less = 20 * Math.log10(rms(a, 0.6 * RATE, RATE) / rms(b, 0.6 * RATE, RATE)); check(less > 11 && less < 17, `${less.toFixed(1)} dB for four times as far`);
});

test('a mouth turned away is duller than one turned to us', async () => {
    const to = async (z) => { const field = createField({ seconds: 1 }); field.move({ sound: tone(3000, 1), path: () => [0, 1.5, -30], faces: () => [0, 0, z] }); return rms((await field.hear())[0], 0.4 * RATE, 0.9 * RATE); };
    check(await to(1) > 3 * await to(-1));
});

test('a blow is heard when it should be, on the side it falls', async () => {
    const field = createField({ seconds: 2 }), x = new Float32Array(200); x[0] = 1; field.knock([34.3, 1.6, 0], [x], [{ at: 1 }, { at: 1.5, level: 0.5 }]); const [l, r] = await field.hear();
    let top = 0; for (let i = 0; i < 1.4 * RATE; i++) if (Math.abs(r[i]) > Math.abs(r[top])) top = i; near(top / RATE, 1.1, 0.002); check(rms(r, RATE, 1.4 * RATE) > 1.3 * rms(l, RATE, 1.4 * RATE)); near(rms(r, 1.59 * RATE, 1.7 * RATE) / rms(r, 1.09 * RATE, 1.2 * RATE), 0.5, 0.02);
});

test('a train is its wagons, end to end, and the same for the same seed', () => {
    const a = trainOf({ wagons: 20, seed: 3 }), b = trainOf({ wagons: 20, seed: 3 }); check(a.wagons.length === 22 && a.wagons[0].kind === 'engine' && a.wagons[0].axles.length === 6); check(JSON.stringify(a) === JSON.stringify(b)); check(JSON.stringify(a) !== JSON.stringify(trainOf({ wagons: 20, seed: 4 })));
    a.wagons.forEach((w, i) => { check(w.axles.every((x) => x > 0 && x < w.long)); if (i) check(w.from > a.wagons[i - 1].from + a.wagons[i - 1].long); }); check(new Set(a.wagons.map((w) => w.kind)).size > 4); throws(() => trainOf({ kinds: ['zeppelin'] }));
});

test('every wheel meets every joint, when its axle is over it', () => {
    const train = trainOf({ kinds: ['engine', 'box'], seed: 1 }), go = ride(train, { speed: 20, at: 10, worn: [[-200, 3]] }), j = go.joints.find((q) => q.x === 2.4), hits = go.blows(j); check(hits.length === 10); near(hits[0].at, 10 + (2.4 + train.wagons[0].axles[0]) / 20, 1e-6);
    const bad = go.joints.reduce((a, b) => (b.gap > a.gap ? b : a)); check(bad.gap === 3 && Math.abs(bad.x + 200) < 9.2); near(go.path(0)(10)[0], -train.wagons[0].long / 2, 1e-6); check(ride(train, { way: -1, at: 10 }).path(1)(10)[0] > 0);
});

test('nothing in it breaks off or runs away', () => {
    for (const kind of Object.keys(KINDS)) { const w = trainOf({ kinds: [kind], seed: 2 }).wagons[0]; for (const x of [wagonNoise(w, { seconds: 2, blows: [{ at: 0.5, hard: 1 }] }), bogieNoise(w, 0, { seconds: 1 }), bogieNoise(w, 1, { seconds: 1 })]) { const r = rms(x); check(r > 0.02 && r < 4 && x.every(Number.isFinite), `${kind} ${r}`); } }
    for (const x of [engineNoise({ seconds: 2 }), horn({ calls: [[0, 0.8]] }), clack({ weight: 1.5 })]) check(x.every(Number.isFinite) && rms(x) > 0.05 && rms(x) < 3); check(same(clack({ seed: 4 }), clack({ seed: 4 }))); check(!same(clack({ seed: 4 }), clack({ seed: 5 })));
});

test('steel is quicker than air, and brings the high tones first', () => {
    const { clip, late } = throughSteel(800), when = (hz) => { let s = 0, m = 0; const r = Math.exp(-TAU * 60 / RATE); let a = 0, b = 0; for (let i = 0; i < clip.length; i++) { const c = Math.cos(TAU * hz * i / RATE), d = Math.sin(TAU * hz * i / RATE); a = a * r + clip[i] * c; b = b * r + clip[i] * d; const e = a * a + b * b; s += e * i; m += e; } return s / m / RATE; };
    check(late < 800 / 343 / 3); check(when(3000) < when(1000) - 0.01, `${when(3000)} ${when(1000)}`); check(when(1000) < when(400) - 0.01, `${when(1000)} ${when(400)}`); check(rms(throughSteel(200).clip) > 2 * rms(throughSteel(1200).clip));
});

done('train');
