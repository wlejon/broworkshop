// lib/musicbox: a tooth against the books and against a real box's notes, a board against the books, a movement that
// slows and stops by itself, and a comb whose teeth wake each other.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_musicbox.js
import { beam, comb, hzOf, STEEL, tooth } from '/lib/musicbox/comb.js';
import { board, shutIn } from '/lib/musicbox/box.js';
import { lid, run, spring, whir, winding } from '/lib/musicbox/movement.js';
import { ring, sounded } from '/lib/musicbox/ring.js';
import { check, done, near, test, throws } from '/lib/kit/test.js';

const RATE = 48000, TAU = 2 * Math.PI;
/** How much of `hz` there is in x between two moments (s). */
const at = (x, hz, a, b) => { let c = 0, s = 0; const i0 = Math.round(a * RATE), n = Math.round((b - a) * RATE); for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(TAU * i / n); c += x[i0 + i] * w * Math.cos(TAU * hz * i / RATE); s += x[i0 + i] * w * Math.sin(TAU * hz * i / RATE); } return Math.hypot(c, s) * 4 / n; }, dB = (r) => 20 * Math.log10(r), rms = (x, a, b) => { let s = 0; for (let i = Math.round(a * RATE); i < b * RATE; i++) s += x[i] ** 2; return Math.sqrt(s / ((b - a) * RATE)); };

await test('an even bar held at one end is the textbook\'s', () => {
    const b = beam({ long: 0.03, wide: 0.002, thick: 0.0008, tip: 1, parts: 48 }), f = 0.16154 * 0.0008 / 0.03 ** 2 * Math.sqrt(STEEL.E / STEEL.rho);
    near(b.modes[0].hz / f, 1, 0.005, 'its pitch'); near(b.modes[1].hz / b.modes[0].hz, 6.267, 0.05, 'its second'); near(b.modes[2].hz / b.modes[0].hz, 17.55, 0.3, 'its third');
    near(b.stiff, 3 * STEEL.E * 0.002 * 0.0008 ** 3 / 12 / 0.03 ** 3, b.stiff * 0.01, 'its stiffness'); near(b.modes[0].tip ** 2 * b.weight, 4, 0.15, 'its end, for one of it');
});

await test('a tooth is in tune, heavy with lead if it must be, and overtoned as real ones', () => {
    for (const hz of [130, 440, 1240, 3500]) { const t = tooth({ hz }); near(1200 * Math.log2(t.modes[0].hz / hz), 0, 0.5, `${hz} Hz, cents`); check(t.lift > 0.00003 && t.lift <= 0.0006, 'a pin can lift it', t.lift); }
    check(tooth({ hz: 130 }).lead > 0 && tooth({ hz: 1240 }).lead === 0, 'only the low ones have lead');
    near(tooth({ hz: 1480 }).modes[1].hz / 1480, 5.02, 0.15, 'the second stands where a real one had it');
});

await test('a note that comes back too soon has a second tooth', () => {
    const c = comb([{ at: 0, key: 76 }, { at: 0.15, key: 76 }, { at: 0.6, key: 76 }, { at: 0.6, key: 60 }], { rest: 0.3 });
    check(c.teeth.length === 3 && c.notes[0].tooth !== c.notes[1].tooth, 'two of the one, one of the other', c.teeth.map((t) => t.key)); check(c.teeth[0].key === 60 && c.teeth[0].place === 0, 'the bass at the left');
});

await test('a board bends as the books have it, and more of a load at its middle', () => {
    const b = board({ wide: 0.3, deep: 0.2, thick: 0.005, of: { along: 7e9, across: 7e9, rho: 500, loss: 0.02 } }), D = 7e9 * 0.005 ** 3 / 11.5, low = Math.min(...b.ways.map((w) => w.hz));
    near(low, Math.PI / 2 * Math.sqrt(D / 2.5) * Math.sqrt(1 / 0.3 ** 4 + 1 / 0.2 ** 4 + 2 * 0.85 / 0.3 ** 2 / 0.2 ** 2), 1, 'its lowest way');
    const [r] = b.gives([0.15, 0.1], low), [s] = b.gives([0.02, 0.02], low); check(r > 0 && s > 0 && r > s * 5, 'it takes work, most in the middle', [r, s]);
    const e = (x) => x.reduce((q, v) => q + v * v, 0), open = b.answer([0.1, 0.1]), shut = b.answer([0.1, 0.1], { leaves: shutIn }); check(e(shut) < e(open) * 0.4, 'a shut lid keeps most of it in', e(shut) / e(open)); throws(() => b.answer([0.4, 0.1]), /not on a board/);
});

// A tune of sixteen notes and a chord, its turn forty seconds. (Turned in eight, its own swing carries it over any chord.)
const NOTES = [...Array.from({ length: 16 }, (_, i) => ({ at: 1.5 + i * 2, key: 72 + [0, 4, 7, 12][i % 4] })), ...[55, 60, 64, 67, 72, 76].map((key) => ({ at: 35, key }))], box = comb(NOTES, { seed: 2 });
await test('it slows by itself, more and more, and stops with what it could not lift', () => {
    const how = { turn: 40, wound: 3.06, full: 4, torque: 0.3, seconds: 300 }, r = run(box, how), first = (k) => r.notes.find((n) => n.turn === k).at, long = [0, 1].map((k) => first(k + 1) - first(k));
    near(long[0], 40, 3, 'the first turn is as long as it was pinned for'); check(long[1] > long[0], 'the next is longer', long); check(r.stopped && r.stopped.under.length > 0 && r.stopped.lifted.every((v) => v >= 0 && v < 1), `it stops under pins: ${JSON.stringify(r.stopped)}`);
    const load = r.stopped.under.length; check(r.held.length === load && r.notes.every((n) => n.at < r.stopped.at + 0.01), 'and those are not heard', r.held.length);
    const again = run(box, { ...how, knocks: [{ at: r.stopped.at + 2, long: 0.3 }], caught: r.stopped.at + 3 }); check(again.notes.length > r.notes.length, 'a knock lets some go', [r.notes.length, again.notes.length]);
    check(spring(1) === 1 && spring(0) === 0 && spring(0.5) > 0.7, 'a spring gives nearly as much half run down'); throws(() => run(box, { turn: 40, torque: 0.05 }), /cannot turn this/); throws(() => run(box, { turn: 30 }), /past the 30 s/);
});

await test('the teeth ring at their notes, wake each other, and are still before they are plucked again', () => {
    const c = comb([{ at: 0.4, key: 84 }, { at: 2.2, key: 84 }, { at: 3.5, key: 85 }], { off: 0 }), r = run(c, { turn: 30, wound: 3, seconds: 3.2, unsure: 0 }), f = ring(c, r, { seconds: 3.2 }), x = f[0].map((v, i) => v + f[1][i]), a = r.notes[0].at, b = r.notes[1].at, hz = hzOf(84);
    const loud = at(x, hz, a + 0.05, a + 0.25), later = at(x, hz, a + 0.85, a + 1.05); near(dB(loud / later) / 0.8, 60 / 2.2, 10, 'dB it falls in a second, as real ones'); const other = dB(at(x, hzOf(85), a + 0.3, a + 0.6) / at(x, hz, a + 0.3, a + 0.6)); check(other < -20 && other > -60, 'its neighbour wakes, a little', other);
    check(rms(x, b - 0.03, b - 0.005) < rms(x, b - 0.35, b - 0.3) * 0.2, 'a pin under it makes it still', [rms(x, b - 0.03, b - 0.005), rms(x, b - 0.35, b - 0.3)]);
    const y = ring(c, r, { seconds: 3.2, damper: 0 }), z = y[0].map((v, i) => v + y[1][i]), touch = r.notes[1].touch; check(rms(z, touch, touch + 0.03) > rms(x, touch, touch + 0.03) * 2, 'and without its damper it buzzes on the pin');
    const [l, q] = sounded(f, board({ wide: 0.24, deep: 0.15, thick: 0.008, bed: 0.3 })); let top = 0; for (let i = 0; i < l.length; i++) top = Math.max(top, Math.abs(l[i] + q[i])); check(top > 0.002 && top < 0.3, 'as loud as a music box, Pa at a metre', top);
});

await test('its other noises: the fly sinks with it, the key clicks, the lid is one blow', () => {
    const r = run(box, { turn: 40, wound: 1.2, full: 4, torque: 0.3, seconds: 90 }), w = whir(r), end = r.stopped.at; check(rms(w, 1, 2) > rms(w, end - 1.5, end - 0.5) * 1.5 && rms(w, end + 0.2, end + 1) === 0, 'loud, less, nothing', [rms(w, 1, 2), rms(w, end - 1.5, end - 0.5)]);
    const k = winding({ turns: 2 }); check(k.hands.length === 4 && k.force.length === Math.round(k.seconds * RATE), 'four half turns'); const d = lid({ weight: 1, speed: 0.1 }); let push = 0; for (let i = 0; i < 0.02 * RATE; i++) push += d[i] / RATE; near(push, 0.13, 0.04, 'Ns');
});
done();
