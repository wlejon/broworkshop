// Sewn and hung in the round: the dummy has its body's measures, seams close, cloth keeps its length
// and stays out of the dummy, what is too tight is said to pull. The pictures are to be looked at.
//
// Run: bash scripts/validate.sh --tests lib/tailor
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { body, Figure, tailor } from '/lib/tailor/index.js';
import { area, inside } from '/lib/tailor/curve.js';
import { triangles } from '/lib/tailor/drape.js';
import { writePng } from '/lib/tailor/picture.js';
import { CLOTHES } from '/lib/tailor/examples/clothes.js';
import { hung, kept, SHOTS } from '/lib/tailor/tests/hung.js';

const WOMAN = { kind: 'woman', height: 168, chest: 88, waist: 72, hip: 96 };

test('a flat piece as triangles', () => {
    const ring = []; for (const [x, y, dx, dy, n] of [[0, 0, 2, 0, 10], [20, 0, 0, 2, 5], [20, 10, -2, 0, 5], [10, 10, 0, 2, 5], [10, 20, -2, 0, 5], [0, 20, 0, -2, 10]]) for (let i = 0; i < n; i++) ring.push([x + dx * i, y + dy * i]);
    const { points, triangles: list } = triangles(ring, 2), all = list.reduce((n, t) => n + Math.abs(area(t.map((i) => points[i]))), 0);
    near(all, 300, 1e-6, 'they fill it and no more');
    for (const t of list) check(inside(ring, [0, 1].map((k) => t.reduce((n, i) => n + points[i][k], 0) / 3)), 'within it');
});

test('the dummy', () => {
    const b = body(WOMAN), f = new Figure(b), round = (y) => { let n = 0, last = null; for (let i = 0; i <= 720; i++) { const p = f.round(y, i * Math.PI / 360, 0); if (last) n += Math.hypot(p[0] - last[0], p[2] - last[2]); last = p; } return n; };
    near(round(f.y.waist), b.waist, 0.8, 'waist');
    near(round(f.y.hip), b.hip, 0.8, 'hip');
    near(round(f.y.underarm - 2), b.chest, 0.8, 'chest');
    const o = [0, 0, 0, 0];
    for (const y of [f.y.hip, f.y.waist]) { near(f.sample(...f.round(y, 0.7, 5), o)[0], 5, 1.2, `5 cm away at ${y}`); check(f.sample(...f.round(y, 0.7, -3), o)[0] < 0, 'within'); }
});

test('an apron', () => { hung(CLOTHES.kitchen(), 'kitchen'); });

test('a circle skirt falls outwards all the way down', () => {
    const d = hung(CLOTHES.circle(), 'circle'), x = d.sim.x, half = d.figure.y.waist - 28;
    const far = (edge) => { const l = d.edges.get(edge).map((v) => d.at(v[0])); return l.reduce((n, p) => n + Math.hypot(p[0], p[2]), 0) / l.length; };
    let n = 0, k = 0;
    for (let i = 0; i < d.sim.n; i++) if (Math.abs(x[3 * i + 1] - half) < 3) { n += Math.hypot(x[3 * i], x[3 * i + 2]); k++; }
    check(far('front.hem') > n / k + 1 && far('back.hem') > n / k + 1, `hem ${far('front.hem')} and ${far('back.hem')}, half way ${n / k}`);
    const way = (name) => d.ways[d.pieces.findIndex((q) => q.name === name)];
    eq([way('front'), way('back')], [1, -1], 'each piece has one outer side');
});

test('a shirt hangs down in front', () => {
    const d = hung(CLOTHES.striped(), 'striped', { strain: true }), Y = d.figure.y, z = (y) => Math.max(...Array.from({ length: d.sim.n }, (_, i) => [d.sim.x[3 * i], d.sim.x[3 * i + 1], d.sim.x[3 * i + 2]]).filter((p) => p[0] < 4 && Math.abs(p[1] - y) < 3).map((p) => p[2]));
    // Its ease at the hip gathers in front, the back lying flat: shirts stand off there by 4 to 5.5 cm, not by a tent's 10.
    check(z(Y.hip) < z(Y.underarm - 3) + 6,`${z(Y.hip)} at the hip, ${z(Y.underarm - 3)} at the chest`);
});

test('too tight is seen', () => {
    // Drafted for one body, hung on another whose hips are larger.
    const g = tailor('skirt', WOMAN, { shape: 'straight', length: 45 }), easy = g.hang().report, tight = g.hang({ figure: new Figure(body({ ...WOMAN, hip: 110 }), { arms: 0 }) }).report, hip = (r) => r.levels.find((l) => l.name === 'hip').across;
    check(hip(tight) > hip(easy) + 0.02, `${hip(easy)} and ${hip(tight)}`);
    check(tight.words.some((s) => /pulls at the hip/.test(s)), JSON.stringify(tight));
    check(!easy.words.some((s) => /pulls at the hip/.test(s)), JSON.stringify(easy));
});

test('things without a body, and a hat', () => {
    const made = {};
    for (const [block, options] of [['tote bag', {}], ['cushion', {}], ['curtain', { width: 60, length: 100, panels: 1 }]]) {
        const g = tailor(block, null, options), d = made[block] = g.hang();
        kept(d, block);
        writePng(`${SHOTS}/tailor-${block.replace(' ', '-')}.png`, g.picture({ height: 420 }));
    }
    const c = made.cushion;
    check(Math.max(...Array.from({ length: c.sim.n }, (_, i) => c.sim.x[3 * i + 2])) > 4, 'it is filled');
    const h = tailor('baby hat', { kind: 'child', height: 68 });
    kept(h.hang(), 'hat');
    writePng(`${SHOTS}/tailor-baby-hat.png`, h.picture({ height: 420 }));
    eq(h.problems, []);
});

done('lib/tailor in the round');
