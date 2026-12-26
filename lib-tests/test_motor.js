// lib/foley/motor.js: engines by their firings. Run: bro-headless lib-tests lib-tests/test_motor.js
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { RATE } from '/lib/sing/voice.js';
import { BUS, CAR, air, drive, motor, squeal, tyres } from '/lib/foley/motor.js';

const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = Math.floor(a); i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
/** How much of a tone is in it, by turning along with it. */
const tone = (x, hz) => { let a = 0, b = 0; for (let i = 0; i < x.length; i++) { a += x[i] * Math.cos(2 * Math.PI * hz * i / RATE); b += x[i] * Math.sin(2 * Math.PI * hz * i / RATE); } return Math.hypot(a, b) / x.length; };

test('it fires as often as its cylinders and turns say', () => {
    const x = motor({ seconds: 4, turns: 900, load: 0.6, cylinders: 6, diesel: 0 }), fires = 900 / 60 * 3;
    check(tone(x, fires) > 4 * tone(x, fires * 1.13), 'the firing tone stands out', [tone(x, fires), tone(x, fires * 1.13)]);
});

test('it is louder when it pulls, whole, and the same for the same seed', () => {
    const idle = motor({ seconds: 2, turns: 560, load: 0.05, seed: 3 }), pulls = motor({ seconds: 2, turns: 1400, load: 1, seed: 3 }), again = motor({ seconds: 2, turns: 560, load: 0.05, seed: 3 });
    check(rms(pulls) > 3 * rms(idle), 'louder', [rms(idle), rms(pulls)]); check(pulls.every(Number.isFinite), 'whole'); eq(again[50000], idle[50000]);
});

test('gears are changed up on the way and down again to stand', () => {
    const speed = (t) => (t < 15 ? 0.9 * t : Math.max(0, 13.5 - 1.6 * (t - 15))), d = drive({ speed, seconds: 28, ...BUS });
    check(d.gears.filter((g) => g.at < 15).length >= 2, 'up', d.gears); eq(d.gears.at(-1).gear, 0); near(d.turns(27.5), BUS.idle, 15);
    let most = 0; for (let t = 0; t < 28; t += 0.1) most = Math.max(most, d.turns(t)); check(most < BUS.most * 1.25, 'never screams', most); check(d.load(3) > 3 * d.load(18), 'pulls when it gathers speed, not when it slows', [d.load(3), d.load(18)]);
    check(drive({ speed: () => 14, seconds: 2, ...CAR }).turns(1) < 2600, 'one that comes along is in the right gear already');
});

test('tyres are as loud as they are fast; brakes and air end', () => {
    const x = tyres({ seconds: 4, speed: (t) => (t < 2 ? 4 : 14), wet: 0.5 }); check(rms(x, RATE * 2.2, RATE * 4) > 3 * rms(x, 0, RATE * 1.8), 'faster is louder');
    for (const y of [squeal({}), air({})]) { check(rms(y) > 0.005, 'heard'); check(Math.abs(y.at(-1)) < 0.004, 'ends', y.at(-1)); }
});
done('motor');
