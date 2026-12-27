// Cloth and hair that are drawn (lib/draw/drape.js, fold.js, locks.js), and what cloth sounds like (lib/foley/cloth.js).
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { createDrape, late, reach } from '/lib/draw/drape.js';
import { drawSurface } from '/lib/draw/fold.js';
import { createHair, drawLocks, mane } from '/lib/draw/locks.js';
import { createStance } from '/lib/draw/stance.js';
import { flapping, hem } from '/lib/foley/cloth.js';

const small = { wide: 200, long: 200, cols: 24, rows: 20, until: 4 }, blow = () => [700, 0, 60], place = (s, c, r) => [0, 1, 2].map((e) => s.p[(r * s.cols + c) * 3 + e]), apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const pegs = [{ u: 0, at: () => [-95, -200, 0] }, { u: 1, at: () => [95, -200, 0] }];

test('a sheet hangs from its pegs, flies when it blows, and does not stretch', () => {
    const calm = createDrape({ ...small, holds: pegs }).at(2), windy = createDrape({ ...small, holds: pegs, wind: blow, across: [1, 0, 0] }).at(2);
    near(place(calm, 0, 0)[0], -95, 0.5, 'at its peg'); near(place(calm, 12, 19)[1], 27, 6, 'as far down as it is long, and as its edge sags with ten to spare'); check(place(windy, 12, 19)[1] < -60 && place(windy, 12, 19)[0] > 80, 'blown out sideways');
    for (const s of [calm, windy]) { const all = []; for (let r = 0; r + 1 < s.rows; r++) for (let c = 0; c < s.cols; c++) all.push(apart(place(s, c, r), place(s, c, r + 1)) / (200 / 19)); all.sort((a, b) => a - b); check(all[Math.floor(all.length * 0.95)] < 1.08 && all.at(-1) < 1.6, `no thread is much longer than it is, but where a fold begins (${all[Math.floor(all.length * 0.95)].toFixed(2)}, ${all.at(-1).toFixed(2)})`); check(s.p.every(Number.isFinite), 'every place is one'); }
});

test('what the hand does comes to the hem late', () => {
    const jerk = (t) => (t < 2 ? 0 : 80), s = createDrape({ ...small, holds: [{ u: 0, at: (t) => [-95 + jerk(t), -200, 0] }, { u: 1, at: (t) => [95 + jerk(t), -200, 0] }] }), was = s.at(1.9), now = s.at(2.04);
    near(place(now, 0, 0)[0] - place(was, 0, 0)[0], 80, 1, 'the top is there'); { const d = place(now, 12, 19)[0] - place(was, 12, 19)[0]; check(d < 45, `the hem is not (${d.toFixed(0)})`); }
    near(place(s.at(3.9), 12, 19)[0], place(was, 12, 19)[0] + 80, 14, 'and comes after');
    const again = s.at(2.04); check(again.p.every((v, i) => v === now.p[i]), 'any drawing first, and it is the same drawing');
});

test('one lets go: the far corner knows it last, and nothing jumps', () => {
    const s = createDrape({ ...small, wind: () => [0, 0, 700], holds: [pegs[0], { ...pegs[1], to: 2 }] }), a = s.at(1.999), b = s.at(2.001); let most = 0; for (let i = 0; i < a.p.length; i += 3) most = Math.max(most, Math.hypot(a.p[i] - b.p[i], a.p[i + 1] - b.p[i + 1], a.p[i + 2] - b.p[i + 2])); check(most < 8, `not in one drawing (${most.toFixed(1)})`);
    check(apart(place(s.at(3.2), 23, 0), [95, -200, 0]) > 20, 'the corner is gone');
    throws(() => createDrape({ ...small, holds: [{ ...pegs[0], to: 1 }] }), /nobody holds/); throws(() => createDrape({ ...small }), /holds, or an edge/);
});

test('a skirt goes round what is in it, however it blows, and folds where it has more than it needs', () => {
    const legs = [[[-18, -200, 0], [-18, 0, 0], 16], [[18, -200, 0], [18, 0, 0], 16]], ring = (u) => [Math.sin(u * 2 * Math.PI) * 38, -200, Math.cos(u * 2 * Math.PI) * 32], of = (more) => createDrape({ wide: 230, long: 160, cols: 40, rows: 16, until: 3, closed: true, flare: 2.4, stands: 0.3, wind: blow, bodies: () => legs, edge: ring, ...more }).at(2), s = of();
    let least = Infinity; for (let r = 4; r < 16; r++) for (let c = 0; c < 40; c++) least = Math.min(least, place(s, c, r)[0]); check(least < -33, `it is still before the leg the wind comes to (${least.toFixed(0)})`);
    const rough = (q) => { let m = 0; for (let c = 1; c < 39; c++) { const [a, b, d] = [c - 1, c, c + 1].map((k) => place(q, k, 12)); m += Math.hypot(...[0, 1, 2].map((e) => a[e] + d[e] - 2 * b[e])); } return m; }; check(rough(of({ wind: () => [0, 0, 0], deep: 1.5 })) > 1.3 * rough(of({ wind: () => [0, 0, 0], deep: 0 })), 'folds');
});

test('late: past it, and back', () => {
    const f = late((t) => [t < 1 ? 0 : 1, 0, 0], { until: 6, beat: 0.8, damp: 0.25 }); check(f(1.02)[0] < 0.2 && f(1.4)[0] > 1.2, 'later, and further'); near(f(5.9)[0], 1, 0.01, 'then there');
    const line = reach([0, 0, 0], () => [0, 1, 0], 100, 20, [[[0, 50, 0], [0, 50, 0], 20]]); check(line.every((p) => Math.hypot(p[0], p[1] - 50, p[2]) > 19.5), 'round what is in the way');
});

test('drawn: two sides, a tone, its lines, and behind a body or before it', () => {
    const page = () => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; return c.getContext('2d'); }, count = (g, [r, gg, b]) => { const d = g.getImageData(0, 0, 400, 300).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - gg) + Math.abs(d[i + 2] - b) < 12) n++; return n; };
    const s = createDrape({ ...small, holds: pegs }).at(2), how = { x: 200, y: 250, fill: '#ff0000', back: '#00ff00', tone: '#0000ff', light: [-1, -0.2, 0.25], line: '#000000' }, g = page(), o = drawSurface(g, s, how);
    check(count(g, [255, 0, 0]) + count(g, [0, 255, 0]) > 8000 && o.lines >= 4, 'cloth, and lines round it'); check(count(g, [0, 0, 255]) > 200, 'and shade');
    const all = page(), some = page(); drawSurface(all, s, { ...how, tone: null, lines: false }); drawSurface(some, s, { ...how, tone: null, lines: false, before: true, bodies: [[[0, -100, 60], [0, -100, 60], 40]] }); const sum = (q) => count(q, [255, 0, 0]) + count(q, [0, 255, 0]), gone = sum(all) - sum(some); near(gone, Math.PI * 1600, 900, 'what a body stands before is left out');
    throws(() => drawSurface(g, s, { fill: 'red' }), /#rrggbb/);
});

test('where it goes behind what it is round there is a line, and a brush leaves no specks', () => {
    const S = 400, page = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d'); }, flat = { cols: 24, rows: 20, p: Float64Array.from({ length: 24 * 20 * 3 }, (_, i) => { const n = Math.floor(i / 3), c = n % 24, r = Math.floor(n / 24); return [c * 10 - 115, r * 10 - 200, 0][i % 3]; }) };
    const how = { x: 200, y: 260, fill: '#ff0000', back: '#ff0000', tone: null, line: '#0000ff', width: 4 }, near_ = (o) => { const g = page(); drawSurface(g, flat, { ...how, ...o }); const d = g.getImageData(0, 0, S, S).data; let blue = 0, clear = 0; for (let y = 110; y < 215; y++) for (let x = 140; x < 260; x++) { const q = (y * S + x) * 4; if (d[q + 3] < 40) clear++; else if (d[q + 2] > 150 && d[q] < 120) blue++; } return [blue, clear]; };
    const [blue0, clear0] = near_({}), [blue, clear] = near_({ before: true, bodies: [[[0, -100, 0], [0, -100, 0], 40]] }); check(blue0 === 0 && clear0 === 0, 'whole, with nothing in its way'); near(clear, Math.PI * 38 * 38, 900, 'a round place where the ball is'); check(blue > 350, `with a line round it (${blue})`);
    // Its hem ends behind the ball: no line of it on the ball. And an elbow in the midst of it makes no hole.
    { const low = (more) => { const g = page(); drawSurface(g, flat, { ...how, before: true, ...more }); const d = g.getImageData(0, 0, S, S).data; let blue = 0; for (let y = 238; y < 262; y++) for (let x = 185; x < 215; x++) { const q = (y * S + x) * 4; if (d[q + 3] > 40 && d[q + 2] > 150 && d[q] < 120) blue++; } return blue; }; check(low({ bodies: [] }) > 60 && low({ bodies: [[[0, -10, 10], [0, -10, 10], 45]] }) === 0, 'no hem drawn over what hides it'); }
    { const g = page(); drawSurface(g, flat, { ...how, before: true, bodies: [[[0, -100, 0], [0, -100, 0], 12]] }); check(g.getImageData(200, 160, 1, 1).data[3] > 200, 'a small bump is under the cloth'); }
    const speck = { ...flat, p: flat.p.slice() }; speck.p[(10 * 24 + 12) * 3 + 2] = 9; const g = page(); drawSurface(g, speck, { ...how, tone: '#00ff00', light: [0.2, 0, 1], at: 0.9, lines: false }); const d = g.getImageData(0, 0, S, S).data; let rows = 0; for (let y = 70; y < 240; y++) { let run = 0; for (let x = 100; x < 300; x++) { const q = (y * S + x) * 4; if (d[q + 1] > 128) run++; else { if (run === 1) rows++; run = 0; } } } check(rows < 4, `no single pixels of shade (${rows})`);
});

test('hair: each lock from the head, out with the wind, down when it drops, the light ones first', () => {
    const wind = (t) => (t < 2 ? [900, -100, 0] : [0, 0, 0]), head = () => ({ at: [0, -300, 0], yaw: 0, pitch: 0, roll: 0 }), hair = createHair({ until: 6, head, wind, locks: mane({ long: 180, many: 11, seed: 3 }) }), end = (t) => hair.at(t).reduce((s, l) => s + l.points.at(-1)[0], 0) / hair.at(t).length;
    check(end(1.9) > 90, 'out'); check(end(2.05) > 60, 'still'); check(Math.abs(end(5.5)) < 25, 'down'); check(hair.at(5.5).every((l) => l.points.every((p) => Math.hypot(p[0] / 36, (p[1] + 300) / 42, p[2] / 38) > 0.8)), 'none through the head');
    // Before her ear and then behind her head: she has no beard. One that hangs before the near ear stays in front.
    const lock = { out: 0.6, long: 180, wide: 24, beat: 0.8, weight: 1, curl: 0 }, side = (wind) => createHair({ until: 3, wind, clear: 1, head: () => ({ at: [0, -300, 0], yaw: 1, pitch: 0, roll: 0 }), locks: [{ ...lock, root: [-60, 25] }, { ...lock, root: [-80, 25] }] }).at(2.5); check(side(() => [900, 0, -200]).every((l) => l.behind), 'blown past the back of the head: behind it'); check(side(() => [0, 0, 0]).every((l) => !l.behind), 'hanging down the near side: before it');
    const c = document.createElement('canvas'); c.width = c.height = 400; drawLocks(c.getContext('2d'), hair.at(1), { x: 150, y: 380, tone: '#402030' }); check(c.getContext('2d').getImageData(0, 0, 400, 400).data.some((v) => v > 0), 'drawn');
});

test('off the ground with both feet, a body is still somewhere', () => { const g = createStance({})({ feet: { L: [14, 60, { up: 30 }], R: [14, -50, { up: 44, toe: -0.5 }] } }); check(Object.values(g.points).every((p) => p.every(Number.isFinite)) && g.points.pelvis[1] < -150, 'its hips are over its feet'); });

test('heard: still cloth is silent, quick cloth hisses, and it cracks when it is stopped', () => {
    const still = createDrape({ ...small, holds: pegs, until: 3 }), windy = createDrape({ ...small, holds: [pegs[0]], until: 3, wind: (t) => [900 + 500 * Math.sin(t * 9), 0, 0] }), sum = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), a = hem(still, { from: 0.5, to: 2.5, metres: 0.01 }), b = hem(windy, { from: 0.5, to: 2.5, metres: 0.01 });
    check(b.speed.every(Number.isFinite), 'it goes somewhere'); check(sum(flapping(b)) > 20 * sum(flapping(a)), `the one ${sum(flapping(b))} and the other ${sum(flapping(a))}, ${b.speed[20]} and ${a.speed[20]} m/s`);
    const flat = { hz: 24, speed: new Float32Array(48).fill(4), stop: new Float32Array(48) }, crack = { ...flat, stop: Float32Array.from({ length: 48 }, (_, i) => (i === 24 ? 120 : 0)) }, p = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); check(p(flapping(crack)) > 4 * p(flapping(flat)), 'a crack');
});

done('drape');
