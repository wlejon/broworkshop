// lib/ring: modes against the textbook's disc and ring, the air against the ball that shakes, a bell against a measured
// one, founding, blows, and changes; and lib/foley/space.js, the places it is heard in.
import { bell, disc, shape, turned } from '/lib/ring/shape.js';
import { mesh, modes, waves } from '/lib/ring/modes.js';
import { radiate } from '/lib/ring/air.js';
import { founded, partials, sized } from '/lib/ring/tune.js';
import { rung, sound, strike } from '/lib/ring/strike.js';
import { change, changes, facing, isTrue, METHODS, ringing, rounds, swing } from '/lib/ring/changes.js';
import { given, ringOf, scale } from '/lib/ring/tower.js';
import { gusts, open, response, room, through, underfoot } from '/lib/foley/space.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const energy = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < Math.min(b, x.length); i++) s += x[i] * x[i]; return s; }, dB = (r) => 10 * Math.log10(r);

await test('a free disc and a thin ring ring as the books have it', () => {
    const E = 100e9, nu = 0.33, rho = 8500, k = 0.004 / (2 * Math.PI * 0.25 ** 2) * Math.sqrt(E / (12 * rho * (1 - nu * nu))), m = modes(disc({ wide: 0.5, thick: 0.004, of: { E, nu, rho, loss: 0 } }), { upTo: 200 }).list;
    for (const [w, want] of [[2, 5.25], [0, 9.07], [3, 12.2]]) near(m.find((x) => x.m === w).hz / k, want, 0.05, `${w} waves`);
    const h = 0.01, R = 0.5, s = turned([0, 1, 2, 3].map((i) => [R + h / 2, i * 0.02 / 3, h]), { E: 200e9, nu: 0.3, rho: 7800, loss: 0 }), g = mesh(s, { bricks: 6 });
    for (const w of [2, 3]) { const f = w * (w * w - 1) / Math.sqrt(w * w + 1) * h / (2 * Math.PI * R * R) * Math.sqrt(200e9 / 12 / 7800); near(waves(s, g, w, { count: 1 })[0].hz, f, f * 0.005, `a ring in ${w} waves`); }
});

await test('a ball that shakes gives off what it should', () => {
    const a = 0.3, h = 0.03, n = 24, s = shape(Array.from({ length: n + 1 }, (_, i) => { const w = Math.PI * i / n, c = i % n ? Math.sin(w) : 0; return [a * c, -a * Math.cos(w), (a - h) * c, -(a - h) * Math.cos(w)]; }), 'steel'), grid = mesh(s), way = (m, x, y) => ({ m, n: 1, move: Float64Array.from({ length: grid.at.length * 3 }, (_, i) => [x, y, 0][i % 3]) });
    for (const hz of [60, 700]) {
        const ka = 2 * Math.PI * hz / 343 * a, want = 4 * Math.PI * a * a * 1.2 * 343 / 6 * ka ** 4 / (4 + ka ** 4), got = radiate({ shape: s, grid, list: [{ ...way(0, 0, 1), hz }, { ...way(1, 1, 0), hz }] }).list;
        for (const g of got) near(g.watts / want, 1, 0.02, `${hz} Hz, m ${g.m}`);
    }
});

const air = radiate(modes(bell({ wide: 0.7 }), { upTo: 4000 }), { exact: 1400 }), of = (m, n) => air.list.find((x) => x.m === m && x.n === n);
await test('a bell of 0.7 m rings as long as one that was measured', () => {
    // Rossing and Perrin: 52, 16, 16, 6 and 3 s to fall by 60 dB.
    const got = [[2, 1], [2, 2], [3, 1], [3, 2], [4, 1]].map(([m, n]) => of(m, n).sixty); [52, 16, 16, 6, 3].forEach((s, i) => check(got[i] > s * 0.7 && got[i] < s * 1.3, `partial ${i}: ${got[i].toFixed(1)} s for ${s}`));
    const p = of(4, 1).hz; near(of(2, 1).hz / p, 0.25, 0.002, 'hum'); near(of(3, 1).hz / p, 0.6, 0.002, 'tierce'); check(air.shape.weight > 180 && air.shape.weight < 280, `${air.shape.weight} kg`);
});

await test('a founder gets the partials that were asked for, and leaves the rest', () => {
    const b = bell({ wide: 0.8 }), f = founded(b, { hum: 0.5, prime: 1, tierce: 1.25, quint: 1.5, nominal: 2 }, { outline: 1, weights: { quint: 0.3 } });
    for (const k of ['hum', 'prime', 'tierce', 'nominal']) check(Math.abs(f.cents[k]) < 4, `${k} ${f.cents[k].toFixed(1)} cents`);
    check(f.shape.weight / b.weight < 1.5 && f.shape.weight / b.weight > 0.6, `${f.shape.weight.toFixed(0)} kg out of ${b.weight.toFixed(0)}`);
    near(partials(sized(b, 'nominal', 1000), ['nominal']).nominal, 1000, 0.5, 'sized'); throws(() => partials(b, ['sixth']), /no partial 'sixth'/);
});

await test('a harder, a lighter and a flatter clapper', () => {
    const plain = strike(air, {}), felt = strike(air, { by: 'felt', flat: 0 }), ball = strike(air, { flat: 0 }), high = (s) => { let a = 0, b = 0; for (const e of s.list) { const v = e.cos ** 2 + e.sin ** 2; if (e.mode.hz > 2000) a += v; b += v; } return a / b; };
    check(felt.touch > 4 * plain.touch, `felt stays ${(felt.touch * 1000).toFixed(1)} ms, iron ${(plain.touch * 1000).toFixed(2)}`); check(high(plain) > high(ball) && high(ball) > high(felt), 'worn flat is brighter than round, round than felt');
    // No more comes out than went in.
    const got = plain.list.reduce((s, e) => s + (e.cos ** 2 + e.sin ** 2) / 2, 0), had = plain.weight * plain.speed ** 2 / 2; check(got < had && got > 0.02 * had, `${got.toFixed(1)} J of ${had.toFixed(1)}`);
    const free = sound(plain, { seconds: 2, from: 'all' }), under = sound(plain, { seconds: 2, from: 'all', rests: { from: 0.05, to: 2, drag: 3 * air.shape.weight } }); check(dB(energy(free, 72000) / energy(under, 72000)) > 6, 'a clapper that rests on it shortens it');
    const x = rung(bell({ wide: 0.3 }), { upTo: 6000, seconds: 0.5 }); check(x.length === 24000 && x.every(Number.isFinite) && energy(x) > 0, 'with nothing said');
});

await test('methods: every row once, no bell further than one place', () => {
    for (const [name, long] of [['Plain Bob Minimus', 24], ['Plain Bob Doubles', 40], ['Grandsire Doubles', 30], ['Plain Bob Minor', 60], ['Plain Bob Triples', 84], ['Plain Bob Major', 112]]) {
        const r = changes(name); eq(r.length, long, name); check(isTrue(r), `${name} is true`); eq(r[long - 1].join(), rounds(METHODS[name].bells)[0].join(), 'back in rounds');
        for (let i = 1; i < r.length; i++) for (const b of r[i]) check(Math.abs(r[i].indexOf(b) - r[i - 1].indexOf(b)) <= 1, `${name}, row ${i}`);
    }
    const all = changes('Plain Bob Doubles', { calls: 'pppb pppb pppb', cover: true }); eq(all.length, 120); check(isTrue(all) && all.every((r) => r[5] === 5), 'all there are, the tenor behind'); throws(() => change([0, 1, 2], 'x'), /nobody to change with/); throws(() => changes('Cambridge'), /no method/);
});

await test('ringers: in order, a breath at handstroke, and near their time', () => {
    const rows = rounds(6, 20), b = ringing(rows, { gap: 0.3, seed: 3 }), start = (r) => b.filter((q) => q.row === r).reduce((s, q) => s + q.at - q.place * 0.3, 0) / 6; eq(b.length, 120);
    near(start(2) - start(1), 7 * 0.3, 0.03, 'before a handstroke'); near(start(3) - start(2), 6 * 0.3, 0.03, 'before a backstroke');
    const a = swing({ wide: 1, next: 2 }); near(a(0), 115, 0.5, 'struck on its way up'); check(a(1) > 140 && a(1) < 180, `and all but stands on its head, ${a(1).toFixed(0)} degrees`); near(a(2), -115, 0.5, 'the next goes the other way'); const f = facing(a, { up: -90 }); near(f.from(0), 65, 1, 'from below it shows its side');
});

await test('a ring of bells down a scale', () => {
    eq(scale(8)[0], 2); const shapes = [0.62, 0.8].map((w) => bell({ wide: w }).stations), ring = ringOf({ bells: 2, tenor: 0.8, shapes, upTo: 2500, exact: 900 }), g = given(ring, ringing(rounds(2, 2)), { seconds: 1 });
    eq(g.bells.length, 2); for (const b of g.bells) for (const x of [b.straight, b.around]) check(energy(x) > 0 && x.every(Number.isFinite), 'sounds');
});

await test('grass takes the middle, stone gives back', () => {
    near(dB(underfoot(63, 1.5, 1.5, 100, 'grass') ** 2), 6, 1.5, 'low tones twice over'); check(dB(underfoot(400, 1.5, 1.5, 100, 'grass') ** 2) < -5, 'the dip of grass'); near(dB(underfoot(400, 1.5, 1.5, 100, 'stone') ** 2), 6, 1, 'no dip over stone'); throws(() => underfoot(100, 1, 1, 9, 'lava'), /no ground 'lava'/);
});

await test('a room is as loud and as long as it should be, and a square answers from its walls', async () => {
    const r = room({ size: [6, 5, 7], from: [1, 2, -2], ear: [-1, 1.6, 2], seconds: 1.2 }), e = await response(r), click = new Float32Array(480); click[0] = 1; near(r.taps[0].at, Math.hypot(2, 0.4, 4) / 343, 1e-6, 'the straight way first');
    // Energy of a room beside that of the straight sound at 1 m: 312 T / V.
    const got = (energy(e[0]) + energy(e[1])) / 2 / energy((await response({ taps: [{ at: 0.01, turn: 0, up: 0, left: () => 1 }] }))[0]); check(Math.abs(dB(got / (312 * 1.2 / 210))) < 4, `${dB(got / (312 * 1.2 / 210)).toFixed(1)} dB off`);
    const fall = dB(energy(e[0], 9600, 14400) / energy(e[0], 28800, 33600)); near(fall, 60 * 0.4 / 1.2, 6, 'dB in 0.4 s'); throws(() => room({ size: [3, 3, 3], from: [2, 1, 0] }), /is not inside/);
    const o = open({ from: [0, 10, -40], ground: 'stone', walls: [{ a: [30, -60], b: [30, 60], high: 15 }] }); eq(o.taps.length, 2); near(o.taps[1].turn, Math.atan2(60, 40) * 180 / Math.PI, 0.5, 'its echo from the right'); const [l, q] = through(click, await response(o, { straight: false })); check(energy(q) > 1.5 * energy(l), 'and louder there');
    const x = Float32Array.from({ length: 96000 }, (_, i) => Math.sin(i * 0.2) * 0.5), y = gusts([x.slice(), x.slice()], { away: 900 }); check(y[0].every((v, i) => Math.abs(v - y[1][i]) < 1e-5), 'gusts take both ears alike'); check(Math.abs(dB(energy(y[0]) / energy(x))) < 6, 'and about as loud'); const same = gusts([x.slice(), x.slice()], { away: 900, much: 0 }); check(energy(same[0].map((v, i) => v - x[i]), 2000, 94000) < 1e-3 * energy(x), 'and nothing without wind');
});

done();
