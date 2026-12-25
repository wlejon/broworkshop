// What lib/draw/gait.js promises: feet that stand do not slide, no leg is longer than it is, the
// hips rise over a standing leg, a skip leaves the ground and falls as things fall, a limp is
// uneven, a stick stands where it was put, and a thing hung loose is late and comes to rest.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_gait.js
import { createGait } from '/lib/draw/gait.js';
import { createLight } from '/lib/draw/light.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), body = { leg: 200, trunk: 135, arm: 150 };
const walks = {
    plain: { stride: 120, quick: [0.4, 0.6], speed: 230 }, heavy: { stride: 90, quick: [0.55, 0.8], give: 0.05, sway: 0.8, rock: 0.13, apart: 27, speed: 140 },
    limp: { stride: 70, quick: [0.5, 0.8], uneven: { L: 1.3, R: 0.8 }, reach: { R: 0.5 }, stick: { hand: 'L', long: 190 }, speed: 90 }, skip: { stride: 170, quick: [0.5, 0.6], skip: true, lift: 50, speed: 330 },
}, made = Object.fromEntries(Object.entries(walks).map(([n, { speed, ...how }]) => [n, createGait({ body, ...how, until: 6, where: (t) => ({ x: speed * t, z: 0, yaw: Math.PI / 2 }) })]));
const at = (n, t) => { const g = made[n].at(t); return { ...g, world: (k) => [g.points[k][0] + g.x, g.points[k][1], g.points[k][2] + g.z] }; };

for (const n of Object.keys(walks)) {
    let slid = 0, long = 0, bone = 0, under = 0, jump = 0;
    for (let t = 1; t < 5; t += 1 / 60) {
        const a = at(n, t), b = at(n, t + 1 / 60);
        for (const f of ['L', 'R']) {
            // (What of a foot is on the ground is still: its ball, once it is flat.)
            if (a.stands[f] && b.stands[f] && a.points['toe' + f][1] > -1 && a.points['heel' + f][1] < -1 && b.points['heel' + f][1] < a.points['heel' + f][1]) slid = Math.max(slid, far(a.world('ball' + f), b.world('ball' + f)));
            long = Math.max(long, far(a.points['hip' + f], a.points['ankle' + f]) / 200); bone = Math.max(bone, Math.abs(far(a.points['shoulder' + f], a.points['elbow' + f]) - 75)); under = Math.max(under, a.points['heel' + f][1], a.points['ball' + f][1]);
        }
        // (How hard it is pushed about, in what things fall by: 5.4 of its height a second, each second.)
        const c = at(n, t + 2 / 60).world('pelvis'), [p, q] = [a.world('pelvis'), b.world('pelvis')]; jump = Math.max(jump, Math.hypot(...p.map((v, i) => v - 2 * q[i] + c[i])) * 3600 / (5.4 * 380));
    }
    check(slid < 0.5, `${n}: feet that stand do not slide`, slid); check(long < 1.02, `${n}: legs keep their length`, long); check(bone < 6, `${n}: and arms`, bone);
    console.log(`       ${n}: longest leg ${long.toFixed(3)}, pushed ${jump.toFixed(2)} g`);
    check(under < 1.5, `${n}: nothing goes into the ground`, under); check(jump < 3, `${n}: the hips do not jerk`, jump);
}

// Over a step the hips are highest where the other foot goes by, and lowest where both are down.
const s = made.plain.steps.filter((q) => q.from > 2)[0], low = -at('plain', s.to + 0.03).points.pelvis[1], high = -at('plain', (s.from + s.to) / 2).points.pelvis[1];
check(high > low + 4, 'the hips rise over the standing leg and come down on the next', [high, low]);
const over = at('heavy', made.heavy.steps.filter((q) => q.foot === 'R' && q.from > 2).map((q) => (q.from + q.to) / 2)[0]);
check(over.over > 0.6 && over.pose.chest.roll > 0.05, 'a heavy one goes over to the foot he stands on', [over.over, over.pose.chest.roll]);

// A skip: twice on each foot, and in the air between.
const hops = made.skip.steps.filter((q) => q.from > 1 && q.from < 4), order = hops.slice().sort((a, b) => a.to - b.to).map((q) => q.foot).join('');
check(/LLRRLLRR/.test(order), 'a skip comes down twice on each foot', order);
const flown = []; for (let t = 2; t < 4; t += 1 / 120) { const { stands } = made.skip.at(t); if (!stands.L && !stands.R) flown.push(t); }
check(flown.length > 20 && !Array.from({ length: 200 }, (_, i) => made.plain.at(2 + i / 100).stands).some((q) => !q.L && !q.R), 'it leaves the ground, and a walk does not', flown.length);

// A limp and a stick.
const times = (f) => { const q = made.limp.steps.filter((k) => k.foot === f && k.from > 1 && k.from < 5); return q.reduce((a, k) => a + k.to - k.from, 0) / q.length; };
check(times('L') > 1.4 * times('R'), 'a limp hurries over one foot', [times('L'), times('R')]);
const tap = made.limp.taps.find((q) => q.from > 2), next = made.limp.taps[made.limp.taps.indexOf(tap) + 1], tip = [0.05, 0.4, 0.95].map((u) => at('limp', tap.to + (next.from - tap.to) * u).world('tip'));
check(far(tip[0], tip[1]) < 0.01 && far(tip[1], tip[2]) < 0.01 && Math.abs(tip[0][1]) < 1e-6, 'a stick stands where it was put', tip);
const held = at('limp', tap.to + 0.1); check(Math.abs(far(held.points.handL, held.points.tip) - 190) < 3, 'and the hand is on it', far(held.points.handL, held.points.tip));

// Standing still, and something loose.
const x = (t) => 200 * Math.min(t, 2), stops = createGait({ body, stride: 110, until: 8, where: (t) => ({ x: x(t), z: 0, yaw: Math.PI / 2 }) }), hung = stops.loose({ hz: 2, damp: 0.2 });
check(far(stops.at(6).points.pelvis, stops.at(7).points.pelvis) < 0.5, 'who stands, stands', [stops.at(6).points.pelvis, stops.at(7).points.pelvis]);
check(Math.max(...Array.from({ length: 60 }, (_, i) => hung(2 + i / 60)[0])) > 4 && Math.abs(hung(7.5)[0]) < 0.3, 'what hangs goes on when they stop, and comes to rest', hung(7.5));

// Somebody lit alone goes dark, and what shines behind them does not.
const c = document.createElement('canvas'); c.width = c.height = 200; const ctx = c.getContext('2d'), light = createLight({ width: 200, height: 200 }); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 200, 200);
light.drawn(ctx, { dark: '#404040', lamps: [] }, (g) => { g.fillStyle = '#ffffff'; g.fillRect(80, 80, 40, 40); }, { alone: true });
const px = (u, v) => ctx.getImageData(u, v, 1, 1).data[0]; check(px(100, 100) < 70 && px(20, 20) === 255, 'lit alone, a thing is dark before a bright page', [px(100, 100), px(20, 20)]);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
