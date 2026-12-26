// lib/foley/street.js and passer.js: a street heard from a bed, and who goes by.
import { check, done, eq, test } from '/lib/kit/test.js';
import { bottles, cello, passer, rolling, steps, strideAt } from '/lib/foley/passer.js';
import { createField, leftAt } from '/lib/foley/passing.js';
import { behind } from '/lib/foley/space.js';
import { createStreet, throughWindow } from '/lib/foley/street.js';
import { RATE } from '/lib/sing/voice.js';

const BED = { up: 4.1, back: 0.6, window: { left: -0.7, right: 0.6, sill: 4, top: 5.4 } }, base = { seconds: 3, wide: 13, high: 11, ends: [-80, 80] }, click = new Float32Array(200); click[0] = 1; click[1] = -0.6;
const power = ([l, r], a = 0, b = l.length / RATE) => { const s = [0, 0]; for (let i = Math.round(a * RATE); i < b * RATE; i++) { s[0] += l[i] ** 2; s[1] += r[i] ** 2; } return s; }, all = (e, a, b) => power(e, a, b).reduce((x, y) => x + y), first = ([l]) => { let p = 0; for (const v of l) p = Math.max(p, Math.abs(v)); return l.findIndex((v) => Math.abs(v) > p * 0.05) / RATE; };
const clap = async (from, more = {}) => { const s = createStreet({ ...base, ...more }); s.knock(from, [click], [{ at: 0.1 }]); return s.hear(); };

test('through a window a sound comes straight if it can, or round its nearest edge', () => {
    const w = BED.window, e = [0, 4.1, 0.6], up = throughWindow([0.2, 9, -13], e, w), low = throughWindow([0, 0, -2], e, w), side = throughWindow([40, 0, -2], e, w);
    check(up.more < 0, 'a roof is seen', up); check(Math.abs(up.long - Math.hypot(0.2, 4.9, 13.6)) < 1e-9, 'straight'); check(low.more > 0 && Math.abs(low.d[1] + 0.1) < 1e-9, 'a step below bends over the sill', low); check(side.d[0] > 0.55 && side.more > 0, 'from the right round the right post', side);
    // No way through the opening is shorter.
    for (const s of [[0, 0, -2], [40, 0, -2], [-9, 1, -5]]) { const l = throughWindow(s, e, w).long; for (let x = w.left; x <= w.right; x += 0.05) for (let y = w.sill; y <= w.top; y += 0.05) check(Math.hypot(s[0] - x, s[1] - y, s[2]) + Math.hypot(e[0] - x, e[1] - y, e[2]) > l - 0.004, 'the shortest', [s, x, y]); }
});
test('an edge just cleared takes a little, and there is no jump at it', () => { check(Math.abs(behind(1000, 1e-6) - behind(1000, -1e-6)) < 0.03, 'no jump', [behind(1000, 1e-6), behind(1000, -1e-6)]); check(behind(1000, -2) > 0.99 && behind(4000, 0.5) < behind(250, 0.5), 'clear, and dull'); eq(behind(500, 0), 1); });
test('leftAt by a place and by a way are the same', () => { const path = (t) => [10 - 5 * t, 0, -3], ear = [0, 1.6, 0]; check(Math.abs(leftAt(1, path, ear) - leftAt(1, path, (p) => Math.hypot(p[0], p[1] - 1.6, p[2]))) < 1e-9, 'same'); });

const near = await clap([1, 0, -2], { bed: BED }), right = await clap([45, 0, -2], { bed: BED }), left = await clap([-45, 0, -2], { bed: BED }), round = await clap([80, 0, -40], { bed: BED });
test('a clap comes when it should, from its side, and is more street the further off it is', () => {
    check(Math.abs(first(right) - 0.1 - 45.3 / 343) < 0.006, 'late by its way', first(right)); const [rl, rr] = power(right), [ll, lr] = power(left); check(rr > 1.25 * rl && ll > 1.25 * lr, 'sides', [rr / rl, ll / lr]);
    const late = (e) => { const t = first(e); return all(e, t + 0.08) / all(e, t, t + 0.08); }; check(late(right) > 2 * late(near), 'far is mostly street', [late(near), late(right)]); check(all(near) > 5 * all(right), 'and weaker', all(near) / all(right));
});
test('round the corner it is weaker and later, and never gone', () => { check(all(round) < 0.7 * all(right) && all(round) > 1e-5 * all(near), 'weaker', all(round) / all(right)); check(first(round) > first(right) + 0.15, 'later', first(round)); let said = ''; try { createStreet({ ...base, ends: [null, null], bed: BED }).via([10, 0, 5]); } catch (e) { said = e.message; } check(/behind a front/.test(said), 'a street without a corner says so', said); });
const lane = createStreet({ ...base, bed: BED }); lane.move({ sound: Float32Array.from({ length: 3 * RATE }, (_, i) => 0.3 * Math.sin(i * 0.11) + 0.2 * Math.sin(i * 0.31)), path: (t) => [79 + 8 * Math.min(0, t - 1.5) * 0 + 3 * (t - 1.5), 1, t < 1.5 ? -5 : -5 - 12 * (t - 1.5)] }); const turned = await lane.hear();
test('what turns the corner does not click', () => { let worst = 0, mean = 0, n = 0; for (let i = RATE; i < 2.8 * RATE; i++) { const d = Math.abs(turned[0][i] - 2 * turned[0][i - 1] + turned[0][i - 2]); worst = Math.max(worst, d); mean += d; n++; } check(worst < 14 * mean / n, 'smooth', worst / (mean / n)); });

const walk = (t) => [t < 4 ? 1.35 * t : t < 6 ? 5.4 : 5.4 + 3.5 * (t - 6), 0, -2], list = steps(walk, { to: 9, seed: 2 });
test('steps follow from the way: as often as people walk, faster when they run, one more when they stand', () => {
    const w = list.filter((s) => s.at < 3.9), gap = (w.at(-1).at - w[0].at) / (w.length - 1); check(gap > 0.48 && gap < 0.64, 'walking', gap); const r = list.filter((s) => s.runs), g = (r.at(-1).at - r[0].at) / (r.length - 1); check(r.length > 5 && g < 0.42, 'running', g);
    eq(list.filter((s) => s.last).length, 1); check(!list.some((s) => s.at > 4.4 && s.at < 5.9), 'standing is quiet'); for (let i = 1; i < list.length; i++) check(list[i].foot !== list[i - 1].foot, 'one foot after the other'); check(strideAt(1.4) > 0.7 && strideAt(1.4) < 0.85, 'a step', strideAt(1.4));
});
const heard = []; const ear = { knock: (p, c, h) => heard.push({ p, c: c[0], ...h[0] }), move: (m) => heard.push(m) }, he = passer({ loose: 'L', seed: 4 });
he.go(ear, walk, { to: 4 }); const alone = heard.length; he.go(ear, walk, { to: 4, with: [bottles()] });
const bright = (x) => { let a = 0, b = 0, y = 0; const k = 1 - Math.exp(-2 * Math.PI * 2500 / RATE); for (const v of x) { y += (v - y) * k; a += (v - y) ** 2; b += v * v; } return a / b; };
test('the same person has the same shoes, and one of them clicks', () => { check(he.tread('L', 'walks', 1) === he.tread('L', 'walks', 1), 'kept'); let l = 0, r = 0; for (let k = 0; k < 5; k++) { l += bright(he.tread('L', 'walks', k)); r += bright(he.tread('R', 'walks', k)); } check(l > 1.3 * r, 'the left', [l, r]); check(heard.length > alone * 2 + 3, 'bottles are heard besides', [alone, heard.length]); check(heard.slice(alone).every((h) => h.at >= 0 && h.at < 5), 'when the steps are'); });
const roll = (v) => rolling({ seconds: 4, speed: () => v, along: (t) => v * t }), e = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
test('wheels are louder the faster, and silent when they stand; a cello rings on', () => { check(e(roll(3)) > 1.8 * e(roll(1.2)), 'faster', [e(roll(3)), e(roll(1.2))]); check(e(roll(0)) < 1e-6, 'stands', e(roll(0))); const c = cello(), a = e(c.subarray(0, 4800)), b = e(c.subarray(RATE, RATE + 9600)); check(b > 0.02 * a && b < 0.7 * a, 'rings', b / a); });
const open = createField({ seconds: 1 }); open.knock([0, 0, -3], [click], [{ at: 0.1 }]); const plain = await open.hear(); test('a field without a way round is as it was', () => check(Math.abs(first(plain) - 0.1 - 3.4 / 343) < 0.004, 'straight', first(plain)));
done('test_street');
