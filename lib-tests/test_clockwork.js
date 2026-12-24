// lib/clockwork: teeth that never run into each other, an escapement that lets one tooth by, springs that keep their length.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { wheelTeeth, leaves, meshed, apart } from '/lib/clockwork/teeth.js';
import { crosses, placed } from '/lib/clockwork/touch.js';
import { lever } from '/lib/clockwork/lever.js';
import { train } from '/lib/clockwork/train.js';
import { mainspring, hairspring, long, ribbon } from '/lib/clockwork/springs.js';
import { tick, whirr } from '/lib/clockwork/sounds.js';

const TAU = 2 * Math.PI, D = 180 / Math.PI;

test('teeth drive leaves without running into them, and stay touching', () => {
    for (const [n1, n2, m] of [[72, 12, 0.15], [64, 8, 0.12], [70, 7, 0.08], [36, 12, 0.1]]) {
        const W = wheelTeeth(n1, m, n2), P = leaves(n2, m), d = apart(W, P), at = [d * Math.cos(0.7), d * Math.sin(0.7)], e = 0.02 * m / P.pitch;
        for (let i = 0; i < 24; i++) {
            const a = i / 24 * TAU / n1 * 2, b = meshed(W, a, P, 0.7), w = placed(W.line, a);
            check(!crosses(w, placed(P.line, b - e, at)), `${n1} to ${n2}: a tooth is in a leaf at ${i}`);
            let g = -e; while (g < 0.02 && !crosses(w, placed(P.line, b + g, at))) g += 0.0005;
            check(g < 0.003, `${n1} to ${n2}: ${(g * D).toFixed(2)} degrees of play on the driving side at ${i}`);
        }
    }
});

const L = lever({ radius: 2.3, swing: 3.7 });
test('the lever lets one tooth by in two beats, half at each', () => {
    for (const b of [0.5, 1.5, 7.5]) near(L.at(b + 2).wheel - L.at(b).wheel, L.gap, 0.004);
    near(L.at(1.5).wheel - L.at(0.5).wheel, L.gap / 2, 0.03);
    near(L.at(0.3).wheel, L.at(0.7).wheel, 1e-9);                         // held between beats
    let back = 0, was = L.at(0.5).wheel; for (let b = 0.5; b < 2.5; b += 0.002) { const w = L.at(b).wheel; back = Math.max(back, was - w); was = w; }
    check(back > 0 && back * D < 0.5, 'it is drawn back a hair as it is unlocked');
});
test('the jewel turns the fork and passes its horns clear', () => {
    for (let i = 0; i < 400; i++) {
        const q = L.at(i / 200), f = L.turn(L.fork, q.fork, L.forkY), a = Math.PI + q.balance;
        const jewel = Array.from({ length: 16 }, (_, k) => [L.rho * Math.sin(a) + L.jewel * Math.cos(k * Math.PI / 8), L.balanceY + L.rho * Math.cos(a) + L.jewel * Math.sin(k * Math.PI / 8)]);
        check(!crosses(f, jewel), `the jewel is in the fork at beat ${i / 200}`);
    }
    eq(Math.round(L.at(0.5).fork * D), 6); eq(Math.round(L.at(1.5).fork * D), -6);
});
test('shapes that would jam are told', () => { throws(() => lever({ lock: 8 }), /jams/); throws(() => lever({ lift: 12 }), /no room/); });

test('a train keeps its rates and says what does not fit', () => {
    const a = wheelTeeth(64, 0.12, 8), b = leaves(8, 0.12), c = wheelTeeth(60, 0.1, 10), d = leaves(10, 0.1), x = apart(a, b), y = apart(c, d);
    const T = train([{ name: 'one', at: [0, 0], wheel: a }, { name: 'two', at: [x, 0], pinion: b, wheel: c }, { name: 'three', at: [x, y], pinion: d }]);
    near(T.rate('three', 'one'), 48, 1e-9); near(T.rate('two', 'one'), -8, 1e-9);
    const p = T.angles('three', 0), q = T.angles('three', TAU); near(Math.abs(q.one - p.one), TAU / 48, 1e-9);
    throws(() => train([{ name: 'one', at: [0, 0], wheel: a }, { name: 'two', at: [x + 0.4, 0], pinion: b }]), /two/);
});

test('springs keep their length as they are wound, and their coils apart', () => {
    const M = mainspring({ arbor: 1.25, wall: 4.72, thick: 0.112, loose: 1.3 }), all = [0, 0.2, 0.5, 0.8, 1].map((w) => long(M.line(w)));
    for (const v of all) near(v / M.length, 1, 0.01);
    const l = M.line(1), n = 40; for (let k = 0; k + n < l.length * 0.8; k += 5) check(Math.abs(Math.hypot(...l[k + n]) - Math.hypot(...l[k])) > 0.111, 'coils lie on each other, not in');
    check(M.turns(1) > M.turns(0) + 3, 'winding turns it');
    const H = hairspring({ inner: 0.55, outer: 2.35, turns: 9 }); for (const t of [-3.7, 0, 3.7]) near(long(H.line(t)) / H.length, 1, 0.01);
    const r = ribbon(l, 0.1, 1); check(r && Object.values(r).every((s) => s.length > 0), 'a ribbon has a surface');
});

test('the works sound, and only those with a fly run', () => {
    check(tick(48000, 1, 'watch').every(Number.isFinite), 'a tick is whole');
    check(whirr(48000, 1, 'stone', { seconds: 0.5 }).every(Number.isFinite), 'a whirr is whole');
    throws(() => whirr(48000, 1, 'watch'), /no fly/);
});
done('clockwork');
