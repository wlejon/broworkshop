// The hunch, fitted to bro.dynamics, gets more of its hits right than as
// written, on scenes like those it was fitted to and on bigger ones; and the
// speed it aims at tips the box in the simulation where a slower ball does not.
import { check, test, done } from "/lib/kit/test.js";
import { gather, simulate, RANGES } from "/app/hits.js";
import { loadRule, compileRule, accuracy, fitRule, aimSpeed } from "/app/hunch.js";

const src = await loadRule();
const rule = compileRule(src);
let fitted = null;

test('fitting the hunch to the simulation', () => {
    const t0 = Date.now();
    const train = gather(2000, RANGES.usual, 1);
    const test_ = gather(2000, RANGES.usual, 2);
    const big = gather(2000, RANGES.big, 3);
    console.log('gathered 6000 hits in ' + (Date.now() - t0) + ' ms');
    const t1 = Date.now();
    fitted = fitRule(rule, train);
    console.log('fitted in ' + (Date.now() - t1) + ' ms: ' + JSON.stringify(Object.fromEntries(Object.entries(fitted).map(([k, v]) => [k, +v.toFixed(3)]))));
    const a = (k, d) => (100 * accuracy(rule, k, d)).toFixed(1);
    console.log(`as written: ${a(rule.hand, test_)}% usual, ${a(rule.hand, big)}% big`);
    console.log(`fitted:     ${a(fitted, test_)}% usual, ${a(fitted, big)}% big`);
    check(accuracy(rule, fitted, test_) > accuracy(rule, rule.hand, test_) + 0.05, 'fitting helps on usual scenes');
    check(accuracy(rule, fitted, big) > accuracy(rule, rule.hand, big) + 0.03, 'and on bigger ones');
});

test('aiming: the speed that just tips a box', () => {
    const scene = { w: 0.5, h: 1.2, m: 20, mu: 0.7, mb: 3, vb: 4, y: 1.0 };
    const aim = aimSpeed(src, fitted, scene);
    check(aim !== null, 'the rule has a tipping speed for a high blow');
    console.log('aimed speed ' + aim.speed.toFixed(2) + ' m/s');
    const out = simulate([0.7, 1.0, 1.4].map((k) => ({ ...scene, vb: aim.speed * k })));
    console.log('the simulation at 0.7x, 1x, 1.4x: ' + out.join(' '));
    check(out[0] === 0 && out[2] === 1, 'slower stands, faster tips');
    const low = aimSpeed(src, fitted, { ...scene, mu: 0.2, y: 0.15 });
    check(low === null, 'a low blow on a slippery floor never tips it');
});

done('hunch-lab');
