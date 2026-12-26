// lib/draw/stand.js: a body that stays somewhere. Run: bro-headless lib-tests lib-tests/test_stand.js
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { createGait } from '/lib/draw/gait.js';
import { createStander } from '/lib/draw/stand.js';

const BODY = { leg: 165, trunk: 150, arm: 150 }, far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const every = (from, to, step, f) => { for (let t = from; t <= to; t += step) f(t); };

test('a foot that stands does not slide, and none is lifted with the weight on it', () => {
    const s = createStander({ until: 60, body: BODY, seed: 4, who: { restless: 1 }, steps: [[10, 'L', [40, 20]], [11, 'R', [4, 20]], [30, 'R', [-20, -5]]], weight: [[9.6, 1], [40, -1]] });
    check(s.steps.length > 5, 'steps of its own too', s.steps.length);
    every(0, 59, 1 / 24, (t) => { const a = s.at(t), b = s.at(t + 1 / 24); for (const f of ['L', 'R']) { const up = s.steps.some((q) => q.foot === f && q.to > t && q.from < t + 1 / 24); if (!up) check(far(a.points['ball' + f], b.points['ball' + f]) < 0.6, `${f} slides at ${t.toFixed(2)}`, far(a.points['ball' + f], b.points['ball' + f])); } });
    for (const q of s.steps) check(s.at(q.from + 0.02).weight * (q.foot === 'L' ? 1 : -1) < -0.3, `the weight is off ${q.foot} at ${q.from.toFixed(2)}`, s.at(q.from + 0.02).weight);
});

test('legs and arms keep their length, and the body does not jump', () => {
    const s = createStander({ until: 40, body: BODY, seed: 2, who: { restless: 0.8 }, turns: [[12, 0.6]], steps: [[12, 'L', [30, 0], { yaw: 0.7 }], [12.6, 'R', [-2, 14], { yaw: 0.4 }]], looks: [[5, [900, -300, 100]], [8, null]], hands: { places: { nose: (t, side, g) => [g.points.head[0], g.points.head[1], g.points.head[2] + 40] }, R: [[0, 'hang'], [20, 'nose'], [22, 'hang']] } });
    every(0, 39, 1 / 24, (t) => { const p = s.at(t).points, q = s.at(t + 1 / 24).points; for (const f of ['L', 'R']) { near(far(p['hip' + f], p['knee' + f]) + far(p['knee' + f], p['ankle' + f]), 165, 3, `leg ${f} at ${t.toFixed(2)}`); near(far(p['shoulder' + f], p['elbow' + f]) + far(p['elbow' + f], p['hand' + f]), 150, 3, `arm ${f} at ${t.toFixed(2)}`); } for (const k of ['pelvis', 'chest', 'head']) check(far(p[k], q[k]) < 9, `${k} jumps at ${t.toFixed(2)}`, far(p[k], q[k])); });
});

test('the hips go over the foot stood on, the other side drops and that knee is loose', () => {
    const s = createStander({ until: 9, body: BODY, who: { restless: 0, sways: 0 }, weight: [[2, 1]] }), p = s.at(5).points;
    check(p.pelvis[0] > 9, 'over the left foot', p.pelvis[0]); check(p.hipL[1] < p.hipR[1] - 3, 'the right side is lower', [p.hipL[1], p.hipR[1]]);
    const bent = (f) => far(p['hip' + f], p['ankle' + f]); check(bent('R') < bent('L') - 1, 'the right knee is bent more', [bent('L'), bent('R')]);
});

test('eyes, then head; and asked of nothing it still lives', () => {
    const s = createStander({ until: 60, body: BODY, seed: 7, looks: [[4, [900, -300, 200]]], about: [[-600, 0, 300]] }), g = s.at(4.12);
    check(g.eyes[0] > 0.6 && g.pose.head.yaw < 0.35, 'the eyes are there first', [g.eyes[0], g.pose.head.yaw]); check(s.at(5.4).pose.head.yaw > 0.8, 'and then the head', s.at(5.4).pose.head.yaw);
    check(s.shifts.length >= 3, 'it goes from foot to foot', s.shifts.length); check(s.looks.some((q) => q.own), 'and looks about');
    let least = 9; every(1, 58, 0.5, (t) => { least = Math.min(least, far(s.at(t).points.head, s.at(t + 0.5).points.head)); }); check(least > 0.01, 'never quite still', least);
});

test('the back sags with waiting and is gathered', () => {
    const s = createStander({ until: 60, body: BODY, who: { restless: 0, sags: 1, sways: 0 }, gathers: [40] }), high = (t) => -s.at(t).points.head[1] + 0;
    check(high(38) < high(1) - 4, 'lower after a while', [high(1), high(38)]); check(high(41) > high(38) + 4, 'and up again', [high(38), high(41)]);
});

test('it walks in and stands, without a jump', () => {
    const x = (t) => -400 + 400 * Math.min(1, t / 5), gait = createGait({ where: (t) => ({ x: x(t), z: 0, yaw: 0.8 }), until: 9, body: BODY, stride: 50 }), s = createStander({ until: 20, body: BODY, at: [0, 0], yaw: 0.8, arrives: { gait, at: 6 } });
    every(5, 9, 1 / 48, (t) => { const p = s.at(t).points, q = s.at(t + 1 / 48).points; for (const k of ['pelvis', 'head', 'ballL', 'ballR', 'shoulderL']) check(far(p[k], q[k]) < 5, `${k} at ${t.toFixed(2)}`, far(p[k], q[k])); });
});

test('what is carried with care is steadier than who carries it', () => {
    const s = createStander({ until: 40, body: BODY, seed: 5, who: { restless: 1 }, sighs: [20] }), of = (g) => g.points.chest, box = s.carried(of, { care: 0.95 }); let a = 0, b = 0;
    // (By how suddenly it goes: that is what tips a cake.)
    const jerk = (p, t) => { const [u, v, w] = [p(t - 1 / 12), p(t), p(t + 1 / 12)]; return Math.hypot(...v.map((x, i) => u[i] - 2 * x + w[i])); };
    every(3, 38, 1 / 12, (t) => { a += jerk((q) => of(s.base(q)), t); b += jerk(box, t); }); check(b < a * 0.5, 'half as sudden', [a, b]);
});

test('names that are not there are refused', () => {
    throws(() => createStander({ until: 5, leen: [[0, 1]] }), /leen/); throws(() => createStander({ until: 5, looks: [[0, 'moon']] }), /moon/);
});
done('stand');
