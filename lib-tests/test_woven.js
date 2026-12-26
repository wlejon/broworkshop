// Cloth moved by the air (lib/draw/woven.js) and the air that moves it (lib/draw/breeze.js).
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { createBreeze } from '/lib/draw/breeze.js';
import { CLOTHS, createWoven } from '/lib/draw/woven.js';
import { hem } from '/lib/foley/cloth.js';

const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
// It blows for two seconds and is then still.
const puff = createBreeze({ blows: (t) => (t > 0 && t < 2 ? 6 : 0), way: [0.7, 0, 0.7], carry: 50, seed: 4 });
const sheet = { ...CLOTHS.cotton, wide: 0.6, high: 0.6, cell: 0.1, until: 8, lies: (u, v) => [0.6 * u, 0.6 * v, 0], hold: (u, v) => v === 0 };
const speed = (s, t) => apart(s.place(1, 1, t + 0.05), s.place(1, 1, t - 0.05)) / 0.1;

test('a gust comes to one place after another, as fast as it is carried', () => {
    const air = createBreeze({ blows: (t) => (t > 1 ? 5 : 0), way: [2, 0, 0], carry: 2, rough: 0 });
    near(air.reaches([4, 0, 0]), 2, 1e-9); near(air.at([4, 0, 0], 2.9)[0], 0, 1e-9, 'not there yet'); near(air.at([4, 0, 0], 3.1)[0], 5, 1e-9, 'there'); near(air.hard([0, 0, 0], 1.1), 5, 1e-9);
    throws(() => createBreeze({ carry: 0 }), /go somewhere/);
});

test('its eddies are the wind\'s own: none in still air, as strong as they are said to be, and the same each time', () => {
    const o = { blows: () => 4, rough: 0.25, seed: 3 }, a = createBreeze(o), b = createBreeze(o); let sum = 0, n = 0;
    for (let i = 0; i < 4000; i++) { const p = [i * 0.37 % 9, i * 0.71 % 5, i * 0.13 % 7], w = a.at(p, i * 0.29); sum += (w[0] - 4) ** 2 + w[1] ** 2 + w[2] ** 2; n += 3; }
    near(Math.sqrt(sum / n), 1, 0.25, 'a quarter of the wind, each way'); check(apart(a.at([1, 2, 3], 4), b.at([1, 2, 3], 4)) === 0, 'the same air');
    check(createBreeze({ blows: () => 0 }).at([1, 2, 3], 4).every((v) => v === 0), 'still');
});

test('cloth is moved by a wind, stays where it is held, does not stretch, and comes to rest after it', () => {
    const s = createWoven({ ...sheet, air: puff });
    check(Math.max(...[0.5, 1, 1.5, 2].map((t) => apart(s.place(1, 1, t), s.place(1, 1, 0)))) > 0.15, 'blown'); near(apart(s.place(0.5, 0, 1.5), [0.3, 0, 0]), 0, 1e-6, 'held');
    check(s.stretched < 1.15, `no thread is much longer than it is: ${s.stretched}`); check(speed(s, 7.5) < 0.12, `at rest: ${speed(s, 7.5)}`); near(s.place(0.5, 1, 7.5)[1], 0.6, 0.03, 'hanging');
});

test('still air gives a swinging cloth nothing', () => {
    const s = createWoven({ ...sheet, rest: 0, until: 6, lies: (u, v) => [0.6 * u, 0.42 * v, 0.42 * v] }), most = (a, b) => { let m = 0; for (let t = a; t < b; t += 0.05) m = Math.max(m, speed(s, t)); return m; };
    check(most(0.1, 1.5) > 1, 'it swings'); check(most(4.5, 5.9) < 0.35 * most(0.1, 1.5), 'and less and less');
});

test('what is heavy is moved less than what is light', () => {
    const lift = (cloth) => { const s = createWoven({ ...sheet, ...CLOTHS[cloth], until: 2, air: puff }); let m = 0; for (let t = 0; t < 2; t += 0.1) m += 0.6 - s.place(0.5, 1, t)[1]; return m / 20; };
    const light = lift('voile'), heavy = lift('coat'); check(light > 2 * heavy, `${light} and ${heavy}`);
});

test('any time, in any order, and the same each time it is made', () => {
    const a = createWoven({ ...sheet, until: 2, air: puff }), b = createWoven({ ...sheet, until: 2, air: puff }), late = a.at(1.7).p; a.at(0.2);
    check(a.at(1.7).p.every((v, i) => v === late[i]) && b.at(1.7).p.every((v, i) => v === late[i]), 'one drawing'); near(a.place(1, 1, 1.7)[0] * a.per, late.at(-3), 1e-3, 'place() and at() say the same');
    const h = hem(a, { from: 0, to: 2, metres: 1 / a.per }); check(h.speed.length === 49 && Math.max(...h.speed) > 0.5, 'and its hem can be heard');
});

test('on a hook it swings as one stiff thing, and with a twist it turns back to face as it did', () => {
    const coat = (twist) => createWoven({ ...CLOTHS.coat, closed: true, wide: 0.8, high: 0.6, cell: 0.1, until: 10, air: puff, hook: [0, 0, 0], twist, lies: (u, v) => [0.2 * Math.cos(u * 2 * Math.PI), 0.1 + 0.6 * v, 0.06 * Math.sin(u * 2 * Math.PI)], hold: (u, v) => v === 0 });
    const s = coat(0.7), wide = [0, 1, 2, 5, 9].map((t) => apart(s.place(0, 0, t), s.place(0.5, 0, t))); check(wide.every((w) => Math.abs(w - wide[0]) < 1e-3), 'its shoulders stay as wide'); check(apart(s.place(0, 0, 1.5), s.place(0, 0, 0)) > 0.01, 'and it goes');
    const [x, , z] = s.place(0, 0, 9.5).map((v, i) => v - s.place(0.5, 0, 9.5)[i]); check(Math.abs(Math.atan2(z, x)) < 0.35, `facing us again: ${Math.atan2(z, x)}`);
});

test('what cannot be is said', () => {
    throws(() => createWoven({ ...sheet, weight: 0 }), /has a weight/); throws(() => createWoven({ ...sheet, hold: () => false }), /nothing holds/);
});
done('test_woven');
