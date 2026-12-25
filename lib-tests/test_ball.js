// lib/draw/ball.js, lib/draw/tether.js and lib/foley/ball.js: a ball that weighs something and means what it does, a balloon that is
// pulled down by its string and lost, and what both sound like.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { createBall, drawBall, drawShadow, skinOf } from '/lib/draw/ball.js';
import { createTether } from '/lib/draw/tether.js';
import { rolling, squeeze, thump } from '/lib/foley/ball.js';

const R = 95, RATE = 48000, over = (a, b, f, step = 1 / 120) => { const out = []; for (let t = a; t < b; t += step) out.push(f(t)); return out; }, most = (l) => l.reduce((m, v) => Math.max(m, v), -Infinity), least = (l) => l.reduce((m, v) => Math.min(m, v), Infinity);

await test('a jump is gathered for, falls as things fall, and is heavy where it lands', () => {
    const b = createBall({ x: 100, acts: [{ do: 'wait', for: 0.5 }, { do: 'jump', high: 300, to: 260, name: 'up' }, { do: 'wait', for: 2 }] }), m = b.marks.up, up = over(m.leaves, m.lands, (t) => b.at(t).up);
    near(most(up), 300, 12, 'as high as it was asked'); near(b.at(b.until).x, 260, 14, 'where it was asked'); near(m.lands - m.leaves, 2 * Math.sqrt(2 * 300 / 2600), 0.06, 'as long as a fall takes'); check(most(up.map((_, i) => i)) > 0 && Math.abs(m.top - (m.leaves + m.lands) / 2) < 0.04, 'the top is in the middle');
    check(b.at(m.leaves - 0.08).tall < -0.15, 'it was low before'); eq(b.lands.length, 1); const after = over(m.lands, m.lands + 0.3, (t) => b.at(t).tall); check(least(after) < -0.25 && least(after) > -0.53, `driven in: ${least(after)}`); near(b.at(b.until).tall, 0, 0.03, 'and at rest again');
    const deep = (high) => { const q = createBall({ acts: [{ do: 'jump', high, name: 'j' }, { do: 'wait', for: 0.5 }] }); return [least(over(0, q.marks.j.leaves, (t) => q.at(t).tall)), least(over(q.marks.j.lands, q.until, (t) => q.at(t).tall)), q.marks.j.leaves]; }, small = deep(40), big = deep(450); check(big[0] < small[0] && big[1] < small[1] && big[2] > small[2] + 0.1, 'the higher, the deeper and the longer it gathers');
});
await test('out of a landing it goes up again without gathering', () => { const b = createBall({ acts: [{ do: 'jump', high: 300, name: 'one' }, { do: 'bounce', high: 120, name: 'two' }, { do: 'wait', for: 0.4 }] }); check(b.marks.two.leaves - b.marks.one.lands < 0.25, `${b.marks.two.leaves - b.marks.one.lands}`); near(most(over(b.marks.two.leaves, b.marks.two.lands, (t) => b.at(t).up)), 120, 10); });
await test('it turns by what it rolls, takes itself back first, and rocks to rest', () => {
    const b = createBall({ x: 0, breath: [0, 1], acts: [{ do: 'roll', to: 600, in: 1.4, back: 1, rock: 1, for: 3 }] }), x = over(0, b.until, (t) => b.at(t).x); check(least(x) < -15, 'back first'); check(most(x) > 604, 'past it'); near(x[x.length - 1], 600, 2);
    let turn = 0; for (let i = 1, a = b.at(0).turn; i < x.length; i++) { const c = b.at(i / 120).turn; turn += Math.asin(Math.max(-1, Math.min(1, a[0] * c[3] + a[1] * c[4] + a[2] * c[5]))); a = c; } near(turn * R, 600, 25, 'as far round as along'); check(x.every((v, i) => !i || Math.abs(v - x[i - 1]) < 12), 'nowhere at once');
});
await test('the spot looks', () => {
    const at = [900, -500], b = createBall({ acts: [{ do: 'look', at, for: 1.2 }, { do: 'look', way: [-1, 0, 0.3], for: 1.2 }] }), a = skinOf(b.at(1.15)).turned([0, 0, 1]), c = skinOf(b.at(2.35)).turned([0, 0, 1]); check(a[0] > 0.4 && a[1] < -0.15 && a[2] > 0.3, `${a}`); check(c[0] < -0.9, `${c}`); throws(() => createBall({ acts: [{ do: 'fly' }] }), /cannot 'fly'; it can wait/);
});
await test('what it loses in height it gains in width, and it stands on the floor', () => {
    const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - y * u; }, 0) / 2), b = createBall({ acts: [{ do: 'pose', tall: -0.3, over: 0.6, for: 1 }] }), low = skinOf(b.at(1.5)).outline(180), round = skinOf(b.at(0)).outline(180), size = (p, e) => most(p.map((q) => q[e])) - least(p.map((q) => q[e]));
    check(size(low, 1) < 0.76 * size(round, 1) && size(low, 0) > 1.12 * size(round, 0)); const depth = size(low, 0) / size(round, 0); near(area(low) * depth / area(round), 1, 0.06, 'as much of it as before'); check(most(low.map((p) => p[1])) < 3 && low.filter((p) => p[1] > -3).length > 12, 'on a flat foot');
});
await test('it is drawn', () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.translate(200, 250); const b = createBall({ acts: [{ do: 'look', way: [0, 0, 1], for: 0.5 }] }).at(0.4), out = drawBall(g, b, { skin: '#c80000' }); eq(out.length, 72); const at = (x, y) => [...g.getImageData(200 + x, 250 + y, 1, 1).data]; const eye = at(0, -95), white = at(0, -95 + 25); check(eye[0] < 120 && white[0] > 200 && white[1] > 180, `${eye} ${white}`); eq(at(120, -95)[3], 0, 'nothing beside it');
    const dark = (up) => { g.clearRect(-200, -250, 400, 300); drawShadow(g, { ...b, up }); return at(12, 3)[3]; }; check(dark(0) > dark(400) + 20, 'its shadow is darkest under it');
});
const root = [0, -60], free = { root, length: 400, size: 80, until: 5 };
await test('a balloon stands on its string, and comes down when that is stood on', () => {
    const t = createTether(free), q = t.at(4.9); near(q.x, 0, 8); near(q.y, -60 - 400 - 80 * 1.16, 8); const held = createTether({ ...free, hold: () => ({ at: [250, 0], out: 260 }) }).at(4.9); near(held.y, -(140 + 80 * 1.16), 12, 'what is left of the string'); near(held.x, 250, 12);
    const long = q.string.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - q.string[i][0], p[1] - q.string[i][1]), 0); near(long, 400, 12, 'the string is as long as it is');
    // Rolled along, it comes down without a jerk.
    const roll = createTether({ ...free, hold: (s) => ({ at: [60 * s, 0], out: 60 + 55 * s }) }), y = over(1, 4.9, (s) => roll.at(s).y, 1 / 24); check(y.every((v, i) => i < 2 || Math.abs(v - 2 * y[i - 1] + y[i - 2]) < 2.5), 'evenly');
});
await test('let go it comes tight, and a knot that slips lets it go for good', () => {
    const hold = (t) => t < 1.5 ? { at: [250, 0], out: 300 } : null, t = createTether({ ...free, until: 8, hold }); eq(t.freed, null); check(t.tugs.length > 0 && t.tugs[0].at > 1.5 && t.tugs[0].hard > 60, JSON.stringify(t.tugs)); const s = createTether({ ...free, until: 8, hold, slips: 1.5 }); near(s.freed, t.tugs[0].at, 1e-9); check(s.at(7.9).free && s.at(7.9).y < -1000 && !s.at(1).free, `${s.at(7.9).y}`);
    const by = createTether({ ...free, bodies: (u) => [{ x: -400 + 100 * u, y: -540, r: 95 }] }); check(over(0, 4.9, (u) => Math.hypot(by.at(u).x + 400 - 100 * u, by.at(u).y + 540)).every((d) => d > 150), 'nothing goes through it');
});
await test('heard: the harder the louder and brighter, and no rolling when it stands', () => {
    const power = (x, a = 0, b = x.length / RATE) => { let s = 0; for (let i = Math.round(a * RATE); i < Math.min(x.length, b * RATE); i++) s += x[i] ** 2; return s; }, edge = (x) => { let s = 0; for (let i = 1; i < x.length; i++) s += (x[i] - x[i - 1]) ** 2; return s / power(x); }, soft = thump({ hard: 0.2 }), hard = thump({ hard: 1 }); check(power(hard) > 8 * power(soft) && edge(hard) > 1.5 * edge(soft), `${power(hard) / power(soft)} ${edge(hard) / edge(soft)}`); const top = most([...hard].map(Math.abs)); check(top > 0.5 && top < 1.6, `peak ${top}`); check(thump({ seed: 4 }).every((v, i, a) => Number.isFinite(v)) && thump({ seed: 4 })[900] === thump({ seed: 4 })[900]);
    const r = rolling({ seconds: 3, speed: (t) => t < 1 ? 0 : t < 2 ? 4 : 0 }); const [before, on, after] = [power(r, 0, 0.9), power(r, 1.2, 1.5), power(r, 2.7, 3)]; check(on > 1000 * (before + 1e-12) && after < 0.001 * on, `${before} ${on} ${after}`); check(power(squeeze({ hard: 1 })) > 0 && squeeze({ thin: 1 }).every(Number.isFinite), 'a squeeze');
});
done('ball');
