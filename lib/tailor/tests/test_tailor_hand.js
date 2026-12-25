// A pattern changed by hand: what is sewn to a moved edge follows, the numbers follow, and what hangs is cut otherwise in place.
//
// Run: bash scripts/validate.sh --tests lib/tailor
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { box, cross, dist, sub } from '/lib/tailor/curve.js';
import { outOf } from '/lib/tailor/hand.js';
import { Drape, Garment, solid, tailor } from '/lib/tailor/index.js';
import { onCloth } from '/lib/tailor/picture.js';

const WOMAN = { kind: 'woman', height: 170, chest: 92, waist: 74, hip: 98 }, MAN = { kind: 'man', height: 182, chest: 102, waist: 90, neck: 40 };
const out = (g, piece, edge, by) => g.pull({ piece, edge }, outOf(g.pattern.get(piece), edge).map((v) => v * by));
const seams = (g) => g.checks.seams;
const lengthOfSeam = (g, name) => g.walked.find((w) => w.name === name);

test('a hem changes the length, a sleeve its own, and the number is said', () => {
    const s = tailor('skirt', WOMAN), t = out(s, 'front', 'hem', 5);
    near(t.garment.plan.options.length, s.plan.options.length + 5, 0.06); check(/length is/.test(t.said), t.said); eq(t.garment.plan.moves, []);
    const r = tailor('T-shirt', WOMAN), l = r.pattern.get('sleeve'), u = out(r, 'sleeve', 'hem', 6);
    near(box(u.garment.pattern.get('sleeve').ring()).size[1], box(l.ring()).size[1] + 6, 0.6);
});
test('a side let out: the back and the waistband follow, and so does the room', () => {
    const s = tailor('skirt', WOMAN), was = (w) => s.pattern.girths.find((k) => k.where === w), { garment: g, said } = out(s, 'front', 'side', 1.5);
    check(/side of the front is let out/.test(said), said);
    eq(seams(g), []);
    const now = (w) => g.pattern.girths.find((k) => k.where === w);
    check(now('hip').garment > was('hip').garment + 4 && now('hip').garment < was('hip').garment + 8, `hip ${was('hip').garment} to ${now('hip').garment}`);
    check(now('waist').garment > was('waist').garment + 2, `waist ${was('waist').garment} to ${now('waist').garment}`);
    check(lengthOfSeam(g, 'waistband, first half').b > lengthOfSeam(s, 'waistband, first half').b + 0.5, 'the band is longer');
    near(g.pattern.get('front').ring().filter((p) => Math.abs(p[0]) < 1e-6).length, s.pattern.get('front').ring().filter((p) => Math.abs(p[0]) < 1e-6).length, 0, 'the fold stays');
});
test('every edge of the front of a shirt can be moved and still be sewn', () => {
    const s = tailor('shirt', MAN);
    for (const edge of ['side', 'armhole', 'shoulder']) { const { garment } = out(s, 'front', edge, 0.6); eq(seams(garment), [], edge); }
});
test('trousers and a dress', () => {
    eq(seams(out(tailor('trousers', MAN), 'front', 'side', 1).garment), []);
    eq(seams(out(tailor('dress', WOMAN), 'front', 'side', 1).garment), []);
});
test('a dart and a pocket', () => {
    const s = tailor('skirt', WOMAN, 'with pockets'), i = s.grips.find((g) => g.dart !== undefined && g.piece === 'back'), t = s.pattern.get('back').takes[i.dart], deep = s.pull(i, t.axis.map((v) => v * 2)).garment.pattern.get('back').takes[i.dart];
    near(deep.depth, t.depth + 2, 0.05); near(dist(deep.a, deep.tip), dist(deep.b, deep.tip), 1e-6, 'its legs');
    const p = s.pull({ piece: 'front', pocket: true }, [1, -3]).garment;
    near(box(p.pattern.pockets.ring).lo[1], box(s.pattern.pockets.ring).lo[1] - 3, 1e-9); near(box(p.pattern.get('front').prints[0]).lo[0], box(s.pattern.get('front').prints[0]).lo[0] + 1, 1e-9);
});
test('moves are data: added up, kept through other changes and for another body, and left out where there is no place', () => {
    const one = out(tailor('skirt', WOMAN), 'front', 'side', 1).garment, two = out(one, 'front', 'side', 1).garment;
    eq(two.plan.moves.length, 1); near(Math.hypot(...two.plan.moves[0].by), 2, 0.02);
    const again = new Garment(JSON.parse(JSON.stringify({ ...two.plan, body: { kind: 'woman', ...two.body.given } })));
    eq(again.pattern.get('front').ring(), two.pattern.get('front').ring());
    eq(two.change('5 cm longer').plan.moves.length, 1); eq(two.for({ ...WOMAN, hip: 104 }).lost, []);
    eq(tailor('skirt', WOMAN, { moves: [{ piece: 'sleeve', edge: 'hem', by: [0, 1] }] }).lost.length, 1);
    throws(() => tailor('skirt', WOMAN).pull({ piece: 'front', edge: 'middle' }, [2, 0]), /fold/);
    throws(() => tailor('skirt', WOMAN).pull({ piece: 'front', edge: 'side' }, [-60, 0]), /tailor:/);
});
test('what hangs is cut otherwise in place: as wide and long as one hung anew, and sooner', () => {
    const s = tailor('skirt', WOMAN), g = out(out(s, 'front', 'side', 1.5).garment, 'front', 'hem', 6).garment, a = Date.now(), d = new Drape(s.pattern), b = Date.now();
    check(d.recut(g.pattern), 'it is the same garment'); const c = Date.now(), anew = new Drape(g.pattern);
    console.log(`    hung in ${b - a} ms, cut otherwise in ${c - b} ms`);
    for (const t of d.tris) { const [p, q, r] = t.map((i) => d.uv[i]); check(Math.abs(cross(sub(q, p), sub(r, p))) > 0.01, 'no triangle is flat'); }
    near(d.report.hem.low, anew.report.hem.low, 1.5, 'the hem'); check(c - b < (b - a) * 0.6, `${c - b} of ${b - a} ms`);
    check(!d.recut(tailor('skirt', WOMAN, 'half circle').pattern), 'another shape is another garment'); check(!d.recut(tailor('skirt', { ...WOMAN, waist: 80 }).pattern), 'and so is another body');
});
test('as plain arrays, the print on the cloth where a piece is cut', () => {
    const s = tailor('skirt', WOMAN), { cloth, dummy, lines } = solid(s.hang()), n = cloth.positions.length / 3;
    eq([cloth.normals.length, cloth.uvs.length, cloth.strain.length], [3 * n, 2 * n, 4 * n]); check(dummy.positions.length > 300 && lines.length > 60);
    check([...cloth.positions, ...cloth.uvs, ...cloth.strain, ...lines].every(Number.isFinite)); check(cloth.indices.every((i) => i < n));
    // Every triangle goes round as its points are lit, and no point is without a side it looks to.
    const point = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]], less = (p, q) => p.map((v, k) => v - q[k]), times = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    for (let i = 0; i < n; i++) if (cloth.indices.includes(i)) near(Math.hypot(...point(cloth.normals, i)), 1, 1e-3, 'a normal');
    let against = 0;
    for (let t = 0; t < cloth.indices.length; t += 3) { const v = [0, 1, 2].map((k) => cloth.indices[t + k]), [p, q, r] = v.map((i) => point(cloth.positions, i)), a = less(q, p), b = less(r, p), g = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (v.reduce((m, i) => m + times(g, point(cloth.normals, i)), 0) < 0) against++; }
    check(against < cloth.indices.length / 3 * 0.02, `${against} triangles go round the wrong way`);
    // A piece laid as lib/tailor/lay.js lays it lies on the cloth's pattern as `uvs` say, but for whole repeats.
    const f = tailor('shirt', MAN, { fabric: { name: 'cotton poplin', repeat: [8, 5] }, fold: 'flat' });
    for (const q of f.lay.placed) { if (!q.piece.match || q.turned % 360) continue; const to = onCloth(q.piece, q.mirrored), p = q.piece.ring()[3], a = q.to(p), b = to(p); for (const [k, r] of [[0, 8], [1, 5]]) { const off = (a[k] - b[k]) / r; near(off - Math.round(off), 0, 1e-6, q.name); } }
});

done('lib/tailor, by hand');
