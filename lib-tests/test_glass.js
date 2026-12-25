// lib/glass: a drawing cut into pieces a glazier could make, the glass baked, and the light it throws where it should fall.
import { band, cartoon, circle, curve, light } from '/lib/glass/cartoon.js';
import { SHEETS, sheet } from '/lib/glass/sheets.js';
import { bake } from '/lib/glass/bake.js';
import { bench, daylight, room } from '/lib/glass/room.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(s / 2); };

await test('lines: smooth, with corners where they are asked for', () => {
    const c = curve([[0, 0], [10, 0, 1], [10, 10]]); check(c.some(([x, y]) => Math.hypot(x - 10, y) < 1e-9), 'goes through its points'); check(c.every(([x, y]) => x > -0.01 && x < 10.01 && y > -0.01), 'a corner does not swing out');
    near(area(circle(0, 0, 5)), Math.PI * 25, 0.3); near(area(band([[0, 0], [20, 0]], [2, 2])), 40, 0.1); near(area(band([[0, 0], [20, 0]], [2, 2], { from: 0 })), 20, 0.1, 'half a band');
    near(area(light(60, 200, 'pointed')), 60 * (200 - 60 * Math.sqrt(3) / 2) + 3600 * (Math.PI / 3 - Math.sqrt(3) / 4), 6, 'two arcs of a sixth'); throws(() => light(60, 200, 'ogee'), /no arch 'ogee'/);
});

await test('what is seen of the shapes is leaded, and the pieces fill the light', () => {
    const c = cartoon({ wide: 30, high: 30, arch: 'square' }); c.shape([[-1, 15], [31, 15], [31, 31], [-1, 31]], 'river').shape([[10, 10], [20, 10], [20, 20], [10, 20]], 'ruby');
    const w = c.leaded({ mend: false }); eq(w.pieces.map((p) => p.glass).sort().join(), 'clear,river,ruby'); near(w.pieces.find((p) => p.glass === 'ruby').area, 100, 12);
    const long = w.leads.reduce((s, l) => { for (let i = 1; i < l.points.length; i++) s += Math.hypot(l.points[i][0] - l.points[i - 1][0], l.points[i][1] - l.points[i - 1][1]); return s; }, 0); near(long, 40 + 20, 1.5, 'no lead under a shape that covers it'); check(w.label.every((v) => v >= 0), 'every cell belongs to a piece');
    throws(() => c.cut([[0, 0], [1, 1]], { of: 'nobody' }), /no shape named/); throws(() => c.shape([[0, 0], [1, 1]], 'ruby'), /three points/);
});

await test('a piece nobody could cut is told, and cut again', () => {
    const c = cartoon({ wide: 50, high: 50, arch: 'square', ground: 'sky' }).shape(circle(25, 25, 9), 'sun'), told = c.leaded({ mend: false }); check(told.faults.some((f) => /a hole in it/.test(f)), told.faults.join('; ')); check(told.faults.some((f) => /too large/.test(f)) || told.faults.length, 'and more');
    const made = c.leaded(); eq(made.faults.join('; '), ''); check(made.added.length >= 2 && made.added.length < 12, `${made.added.length} leads added`); check(made.pieces.every((p) => p.area <= 600 && p.long <= 42), 'none too large');
    const hook = cartoon({ wide: 40, high: 40, arch: 'square', ground: 'sky' }).shape([[8, 8], [14, 8], [14, 26], [26, 26], [26, 8], [32, 8], [32, 32], [8, 32]], 'ruby'); check(hook.leaded({ mend: false }).faults.some((f) => /hollow/.test(f)), 'a U cannot be cut'); eq(hook.leaded().faults.join('; '), '');
});

await test('glasses: what they let through', () => {
    for (const [k, s] of Object.entries(SHEETS)) check([...s.t, ...(s.to ?? s.t)].every((v) => v > 0 && v < 1), k); throws(() => sheet('nonsense'), /no glass 'nonsense'/); eq(sheet({ t: [0.5, 0.5, 0.5] }).haze, 0.1);
});

const plain = (glass, o = {}) => bake(cartoon({ wide: 40, high: 80, arch: 'square', ground: { t: glass, streak: 0, ream: 0, haze: 0, seed: 0, ...o } }), { per: 6, mend: false });
await test('a plain sheet lets through what it says, and paint holds it back', () => {
    const p = plain([0.8, 0.4, 0.1]), all = new Float32Array(p.W * p.H * 4); p.through.read(all); const at = (x, y) => all.slice((Math.round(y * 6) * p.W + Math.round(x * 6)) * 4).slice(0, 3); const m = at(20, 40); near(m[0], 0.8, 0.02); near(m[1], 0.4, 0.02); near(m[2], 0.1, 0.02); check(at(0.2, 40)[0] < 0.01, 'dark at the lead');
    const q = bake(cartoon({ wide: 40, high: 80, arch: 'square', ground: 'clear' }), { per: 6, mend: false, paint(g) { g.fillStyle = '#000'; g.fillRect(10, 10, 20, 20); }, stain(g) { g.fillStyle = '#000'; g.fillRect(10, 50, 20, 20); } }), b = new Float32Array(q.W * q.H * 4); q.through.read(b); const of = (x, y) => b.slice((y * 6 * q.W + x * 6) * 4).slice(0, 3); check(of(20, 20)[1] < 0.03, 'dense paint is black'); const s = of(20, 60); check(s[0] > 0.7 && s[2] < 0.3 * s[0], 'stain is yellow'); p.destroy(); q.destroy();
});

await test('the sun falls where it must, in the glass’s colour, and nothing falls at night', () => {
    const p = plain([0.9, 0.05, 0.05]), r = room([p], { wide: 6, high: 5, deep: 8, foot: 1.2, bars: 0, walls: 'stone' }), sun = daylight({ altitude: 40, turn: 0, cloud: 0 }), size = { width: 160, height: 160, samples: 2 };
    // Straight down on the floor from 3 m: 2.4 m of floor from edge to edge.
    const down = (o) => { const { pixels } = r.see({ eye: [0, 3, 2.2], at: [0, 0, 2.1999], fov: 60, ...sun, glow: 0, dust: 0, within: 0.0001, open: 3, ...o }, size); let x = 0, y = 0, n = 0, red = 0, other = 0; for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) { const k = (j * 160 + i) * 4; if (pixels[k] > 110) { x += i; y += j; n++; red += pixels[k]; other += pixels[k + 2]; } } return { x: n ? (x / n / 80 - 1) * 1.732 : 0, z: n ? 2.2 + (y / n / 80 - 1) * 1.732 : 0, n, red: red / n, other: other / n }; };
    const a = down({}); check(a.n > 200, `${a.n} lit`); near(a.x, 0, 0.05); near(a.z, 1.6 / Math.tan(40 * Math.PI / 180) - 0.42, 0.12, 'as far in as the sun is low'); check(a.other < a.red * 0.6, 'red');
    const b = down(daylight({ altitude: 40, turn: 20, cloud: 0 })); check(b.x < -0.3, `with the sun on the right it falls to the left (${b.x.toFixed(2)})`); eq(down(daylight({ altitude: -12 })).n, 0, 'night');
    const c = room([p], { wide: 6, high: 5, deep: 8, foot: 1.2, bars: 0, things: [[[-1, 0, 1], [1, 0.9, 1.1]]] }), l = r.light(); check(l.every(Number.isFinite) && l.some((v) => v > 0), 'the room is lit'); c.destroy(); eq(bench(0, 3).length, 7);
    throws(() => room([], {}), /one light or more/); throws(() => room([p], { splay: 0.4 }), /leaves nothing/); r.destroy(); p.destroy();
});

done();
