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

const WOMAN = { kind: 'woman', height: 168, chest: 88, waist: 72, hip: 96 }, SHOTS = 'tests/out/shots';
require('fs').mkdirSync(SHOTS, { recursive: true });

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

const kept = (d, n) => {
    check(d.gap < 1.5, `${n}: seams close to ${d.gap}`);
    const x = d.sim.x, o = [0, 0, 0, 0];
    check(x.every(Number.isFinite), `${n}: finite`);
    if (d.figure) { let deep = 0; for (let i = 0; i < d.sim.n; i++) deep = Math.min(deep, d.figure.sample(x[3 * i], x[3 * i + 1], x[3 * i + 2], o)[0]); check(deep > -0.8, `${n}: ${deep} cm within the dummy`); }
    const s = d.strain.flat().map(Math.abs).sort((a, b) => a - b);
    check(s[Math.floor(s.length / 2)] < 0.05, `${n}: half of it is stretched less than ${s[Math.floor(s.length / 2)]}`);
};

test('the examples hang', () => {
    for (const [key, make] of Object.entries(CLOTHES)) {
        const g = make(), t = Date.now(), d = g.hang();
        console.log(`    ${g.name}: ${d.sim.n} points, ${d.steps} steps, ${Date.now() - t} ms; ${g.hanging}`);
        console.log(`    ${d.report.levels.map((l) => `${l.name} ${(l.across * 100).toFixed(1)} % across, ${(l.along * 100).toFixed(1)} % along, ${l.off.toFixed(1)} cm off`).join('; ')}`);
        writePng(`${SHOTS}/tailor-${key}.png`, g.picture());
        writePng(`${SHOTS}/tailor-${key}-strain.png`, g.picture({ strain: true }));
        kept(d, g.name);
    }
});

test('a circle skirt stands out, a straight one hangs close', () => {
    const wide = (shape) => { const d = tailor('skirt', WOMAN, { shape, length: 55 }).hang(); return Math.max(...d.edges.get('front.hem').map((l) => Math.hypot(d.at(l[0])[0], d.at(l[0])[2]))); };
    const [a, b] = [wide('circle'), wide('straight')];
    check(a > b + 6, `${a} and ${b}`);
    // It falls outwards all the way down: no balloon that is drawn in at the hem.
    const d = tailor('skirt', WOMAN, { shape: 'circle', length: 55, fabric: { name: 'viscose', width: 160 } }).hang(), far = (edge) => { const l = d.edges.get(edge).map((v) => d.at(v[0])); return l.reduce((n, p) => n + Math.hypot(p[0], p[2]), 0) / l.length; }, x = d.sim.x, level = (y) => { let n = 0, k = 0; for (let i = 0; i < d.sim.n; i++) if (Math.abs(x[3 * i + 1] - y) < 3) { n += Math.hypot(x[3 * i], x[3 * i + 2]); k++; } return n / k; };
    check(far('front.hem') > level(d.figure.y.waist - 25) + 1 && far('back.hem') > level(d.figure.y.waist - 25) + 1, `hem ${far('front.hem')} and ${far('back.hem')}, half way ${level(d.figure.y.waist - 25)}`);
});

test('each piece has one outer side', () => {
    // Taken for each triangle by itself, some between the legs were lit from within.
    for (const [block, options] of [['skirt', { shape: 'circle', length: 55 }], ['apron', {}]]) { const d = tailor(block, WOMAN, options).hang(); check(d.ways.length === d.pieces.length && d.ways.every((w) => w === 1 || w === -1), block); }
    const d = tailor('skirt', WOMAN).hang(), way = (n) => d.ways[d.pieces.findIndex((q) => q.name === n)];
    eq([way('front'), way('back')], [1, -1], 'a back is laid the other way round');
});

test('a shirt hangs down in front', () => {
    const d = CLOTHES.striped().hang(), z = (y) => Math.max(...Array.from({ length: d.sim.n }, (_, i) => [d.sim.x[3 * i], d.sim.x[3 * i + 1], d.sim.x[3 * i + 2]]).filter((p) => p[0] < 4 && Math.abs(p[1] - y) < 3).map((p) => p[2])), Y = d.figure.y;
    check(z(Y.hip) < z(Y.underarm - 3) + 5, `${z(Y.hip)} at the hip, ${z(Y.underarm - 3)} at the chest`);
});

test('too tight is seen', () => {
    // Drafted for one body, hung on another whose hips are larger.
    const g = tailor('skirt', WOMAN, { shape: 'straight' }), easy = g.hang().report, tight = g.hang({ figure: new Figure(body({ ...WOMAN, hip: 110 })) }).report, hip = (r) => r.levels.find((l) => l.name === 'hip').across;
    check(hip(tight) > hip(easy) + 0.02, `${hip(easy)} and ${hip(tight)}`);
    check(tight.words.some((s) => /pulls at the hip/.test(s)), JSON.stringify(tight));
    check(!easy.words.some((s) => /pulls at the hip/.test(s)), JSON.stringify(easy));
});

test('things without a body', () => {
    for (const [block, options] of [['tote bag', {}], ['cushion', {}], ['curtain', { width: 120, length: 140 }]]) {
        const g = tailor(block, null, options), d = g.hang();
        kept(d, block);
        writePng(`${SHOTS}/tailor-${block.replace(' ', '-')}.png`, g.picture({ height: 420 }));
    }
    const c = tailor('cushion').hang();
    check(Math.max(...Array.from({ length: c.sim.n }, (_, i) => c.sim.x[3 * i + 2])) > 4, 'it is filled');
    const h = tailor('baby hat', { kind: 'child', height: 68 });
    kept(h.hang(), 'hat');
    writePng(`${SHOTS}/tailor-baby-hat.png`, h.picture({ height: 420 }));
    eq(h.problems, []);
});

done('lib/tailor in the round');
