// Darts moved, pockets that take a corner away, a lining, a jumper counted row by row, quilts that cover their area.
//
// Run: bash scripts/validate.sh --tests lib/tailor
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { jumper, quilt, QUILTS, tailor, YARNS } from '/lib/tailor/index.js';
import { area, box, dist, inside, lengthOf } from '/lib/tailor/curve.js';
import { moveDart } from '/lib/tailor/darts.js';
import { spread } from '/lib/tailor/knit.js';
import { Piece } from '/lib/tailor/piece.js';
import { pullover, stars } from '/lib/tailor/examples/clothes.js';

const WOMAN = { kind: 'woman', height: 168, chest: 92, waist: 75, hip: 99 }, MAN = { kind: 'man', height: 180, chest: 100 }, GIRL = { kind: 'child', height: 116 };

test('a dart moved keeps the cloth round it', () => {
    const plain = () => new Piece('front', {}).from(0, 0).to('waist', [24, 0]).to('side', [24, 24]).to('armhole', [18, 40]).to('shoulder', [7, 44]).to('neck', [0, 36]).to('middle', [0, 0], { fold: true }).close(), how = { from: 'side', at: 15, width: 3, apex: [10, 15] };
    // The paper's area less the wedge of the dart is the same wherever the dart is.
    const wedge = (q, P) => { const [t] = q.takes; return Math.abs(area([t.a, P, t.b])); }, side = Math.abs(area([[24, 13.5], [10, 15], [24, 16.5]])), all = Math.abs(area(plain().ring()));
    for (const [to, place] of [['shoulder', 5], ['armhole', 8], ['waist', 10]]) {
        const old = plain(), q = moveDart(plain(), { ...how, to, place }), [t] = q.takes;
        eq(q.takes.length, 1);
        near(Math.abs(area(q.ring())) - wedge(q, [10, 15]), all - side, 1e-6, `${to}: area`);
        for (const n of old.edges.keys()) near(q.sewn(n), lengthOf(old.edge(n).line) - (n === 'side' ? 3 : 0), 1e-6, `${to}: ${n} is as long as before`);
        near(dist(t.a, t.tip), dist(t.b, t.tip), 1e-9, 'legs');
        check(inside(q.ring(), t.tip) && dist(t.tip, [10, 15]) < 3.1, `${to}: it aims at the same point, from ${t.tip}`);
    }
    throws(() => moveDart(plain(), { ...how, to: 'side', place: 3 }), /on 'side' already/);
});

test('darts of a dress by words', () => {
    for (const [words, edge] of [['darts at the shoulder', 'shoulder'], ['the darts moved to the armholes', 'armhole'], ['gathered skirt, darts to the waist', 'waist'], ['side darts', 'side']]) {
        const g = tailor('dress', WOMAN, words);
        eq(g.problems, [], words);
        eq(g.pattern.get('front').takes.map((t) => t.edge), [edge], words);
    }
    const g = tailor('dress', WOMAN, 'no darts');
    eq(g.problems, []);
    check(!g.pattern.get('front').takes.length && lengthOf(g.pattern.get('front').edge('hem').line) > lengthOf(tailor('dress', WOMAN).pattern.get('front').edge('hem').line) + 2, 'it is width at the hem');
    throws(() => tailor('dress', WOMAN, 'darts at the waist'), /where there is a seam at the waist/);
    throws(() => tailor('dress', GIRL, 'darts at the shoulder'), /only the front of a woman/);
});

test('trousers with pockets and a fly', () => {
    for (const who of [WOMAN, MAN, { ...GIRL }]) {
        const g = tailor('trousers', who, 'waistband, with all pockets, with a fly'), p = g.pattern;
        eq(g.problems, [], who.kind);
        const q = p.get('front'), ring = q.cut(1), top = q.edge('side').line.slice(-1)[0];
        check(!inside(ring, [top[0] - 0.5, top[1] - 1]), 'the corner is gone');
        check(inside(p.get('hip piece').cut(1), [top[0] - 0.5, top[1] - 1]), 'and is on the piece below');
        check(p.pieces.has('fly facing') && p.pieces.has('pocket') && g.lays.lining.buy > 0 && /cm of lining/.test(g.shopping.join()), 'bags of lining');
        // The line of the front and the opening of the bag are one.
        near(lengthOf(q.away.line), lengthOf(p.get('pocket bag').edge('opening').line), 1e-9);
        check(!/NaN|undefined/.test(g.svg('front') + g.step('hip pockets') + g.step('fly')), 'drawn');
    }
    check(!tailor('trousers', MAN, 'patch pockets, no fly').pattern.pieces.has('hip piece'), 'patch pockets alone');
    throws(() => tailor('trousers', GIRL, 'side pockets'), /slanted pockets end in a waistband/);
    throws(() => tailor('skirt', WOMAN, 'side pockets'), /patch pockets or none/);
});

test('a lined jacket', () => {
    for (const collar of ['stand', 'none']) {
        const g = tailor('jacket', WOMAN, { collar }), p = g.pattern;
        eq(g.problems, [], collar);
        eq(Object.keys(g.lays), ['main', 'lining', 'interfacing']);
        const own = (n) => Math.abs(area(p.get(n).ring()));
        near(own('front facing') + own('front lining'), own('front'), 0.5, 'facing and lining are the front again');
        check(own('back lining') > own('back') - own('back facing') + 50, 'a pleat to move in');
        check(!/NaN|undefined/.test(g.booklet()), 'booklet');
    }
    throws(() => tailor('jacket', WOMAN, 'round collar'), /stand or none/);
});

test('shapings spread over rows', () => {
    eq(spread(5, 20), [[4, 5]]);
    eq(spread(8, 20), [[4, 2], [2, 6]]);
    eq(spread(0, 20), []);
    throws(() => spread(11, 20), /do not go into/);
    for (let n = 1; n < 30; n++) { const g = spread(n, 60); eq(g.reduce((s, [, k]) => s + k, 0), n); check(g.reduce((s, [e, k]) => s + e * k, 0) <= 60, `${n}`); }
});

test('a jumper', () => {
    for (const who of [WOMAN, MAN, GIRL, { kind: 'child', height: 80 }]) for (const yarn of Object.keys(YARNS)) {
        const j = jumper(who, { yarn }), n = `${who.kind} ${who.height}, ${yarn}`, { Nb, Ns, u } = j.numbers;
        for (const s of j.seams) eq(s.rows[0], s.rows[1], `${n}: ${s.name}`);
        for (const q of j.pieces) {
            // Row for row no more changes than one at each end, but where stitches are cast off and at the neck.
            let last = q.castOn, jumps = 0;
            for (const [v] of q.rows) { check(Number.isInteger(v) && v > 0 && v % 2 === 0, `${n}, ${q.name}: ${v}`); if (Math.abs(v - last) > 4) jumps++; last = v; }
            check(jumps <= 2, `${n}, ${q.name}: ${jumps} jumps`);
        }
        const end = (k) => j.pieces[k].rows.slice(-1)[0];
        eq([end(0)[0], end(1)[0], end(1)[0] + end(1)[1], end(2)[0]], [Nb, 4, Nb, Ns], n);
        near(j.wide.chest, j.body.chest + (who.kind === 'child' ? 6 : 8), 6, n);
        check(u >= 2 && !/NaN|undefined/.test(j.describe() + j.svg()), n);
    }
    // What the words say is what was counted.
    const j = pullover(), t = j.pieces[0].text.join(' '), slope = /on (every[^:]*):/.exec(t)[1], dec = [...slope.matchAll(/row (once|twice|(\d+) times)/g)].reduce((s, m) => s + (m[1] === 'once' ? 1 : m[1] === 'twice' ? 2 : +m[2]), 0);
    eq(j.pieces[0].castOn - 2 * j.numbers.u - 2 * dec, j.numbers.Nb);
    eq(j.checks, []);
    check(j.balls > 5 && j.balls < 20, `${j.balls} balls`);
    throws(() => jumper(WOMAN, { yarn: 'string' }), /no yarn 'string'/);
});

test('quilts', () => {
    for (const block of QUILTS) {
        const q = quilt({ block, size: 36, sashing: 4, borders: [{ width: 5, colour: 'C' }, { width: 10, colour: 'D' }] });
        eq(q.problems, [], block);
        near(q.block.patches.reduce((n, p) => n + Math.abs(area(p.ring)), 0), 36 * 36, 1e-6, block);
        const b = box(q.patches.flatMap((p) => p.ring));
        near(b.lo[0], 0, 1e-9);
        near(b.hi[1], q.outer[1], 1e-9);
        // Each triangle has its half of a square.
        const tri = q.patches.filter((p) => p.kind === 'triangle').length, squares = Object.values(q.cuts).flat().filter((c) => /triangles/.test(c.what)).reduce((n, c) => n + c.count, 0);
        check(squares >= tri / 2 && squares <= tri / 2 + 3, `${block}: ${squares} squares for ${tri} triangles`);
        check(!/NaN|undefined/.test(q.describe() + q.svg() + q.svg({ block: true })), block);
    }
    const s = stars(), nine = quilt({ block: 'nine patch', size: 30, across: 2, down: 2, binding: 'C' });
    check(Math.abs(s.outer[0] - 150) < 20 && Math.abs(s.outer[1] - 220) < 20, `${s.outer} for a single bed`);
    // 4 blocks with 5 patches of A and 4 of B, 10 cm and two seams.
    eq(nine.cuts.A.map((c) => [c.count, +c.w.toFixed(2)]), [[20, 11.3]]);
    eq(nine.cuts.B.map((c) => c.count), [16]);
    check(quilt({ block: 'sawtooth star', size: 8 }).problems.some((p) => /hardly more than its seams/.test(p)), 'too small to sew');
    throws(() => quilt({ block: 'moon' }), /no block 'moon'/);
});

done('lib/tailor, more');
