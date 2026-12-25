// Furniture from boards: joints that fill each other, movement, sagging, cut lists and drawings.
//
// Run: bash scripts/validate.sh --tests lib/joinery
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { box, movement, nest, nestSvg, piece, sagOf, shelf, table } from '/lib/joinery/index.js';
import { FURNITURE } from '/lib/joinery/examples/furniture.js';

const volume = (p) => Object.values(p.solids).reduce((n, s) => n + s.volume, 0);
// An upright board with one lying against its right face.
const two = (join, more = {}) => piece('two', (w) => { w.board('post', { at: [0, 0, 0], size: [60, 90, 300], grain: 'z', ...more }).board('arm', { at: [60, 0, 100], size: [200, 90, 30], grain: 'x' }); join(w); }, { wood: 'oak' });

test('a groove takes what goes into it', () => {
    const p = two((w) => w.dado('post', 'arm', { depth: 10 })), { post, arm } = p.solids;
    near(post.volume, 60 * 90 * 300 - 10 * 90 * 30, 1e-3);
    near(arm.volume, 210 * 90 * 30, 1e-3);
    eq(p.work.get('arm').cut, { length: 210, width: 90, thickness: 30 });
    eq(p.work.joints[0].kind, 'dado');
    eq(p.problems, []);
    // Stopped, it is not seen from the front.
    const s = two((w) => w.dado('post', 'arm', { depth: 10, stop: 10 }));
    check(s.solids.post.contains([55, 5, 115]) && !s.solids.post.contains([55, 15, 115]), 'closed at the front');
    near(volume(s), 60 * 90 * 300 + 200 * 90 * 30, 1e-3, 'nothing is lost');
    throws(() => piece('gap', (w) => w.board('a', { size: [10, 50, 50] }).board('b', { at: [20, 0, 0], size: [50, 50, 10] }).dado('a', 'b')), /does not stand against/);
});

test('mortise and tenon', () => {
    const p = two((w) => w.tenon('post', 'arm', { depth: 30, thickness: 10, shoulder: 10 })), { post, arm } = p.solids;
    near(arm.volume, 200 * 90 * 30 + 30 * 70 * 10, 1e-3);
    near(post.volume, 60 * 90 * 300 - 32 * 70 * 10, 1e-3, '2 mm deeper for the glue');
    eq(p.checks.fit.concat(p.checks.assembly), []);
    const t = two((w) => w.tenon('post', 'arm', { through: true }));
    near(t.solids.arm.bounds.min[0], 0, 1e-9, 'its end shows');
    check(/tenon into post/.test(t.work.get('arm').marks[0]()), 'its drawing says so');
});

test('dowels and pocket screws', () => {
    const d = two((w) => w.dowels('post', 'arm', { count: 2 }));
    eq(d.problems, []);
    eq(d.hardware, [{ count: 2, what: 'dowel 12 × 60' }]);
    check(d.solids.post.volume < 60 * 90 * 300 - 1000 && d.solids.post.check().closed, 'holes in the post');
    const s = two((w) => w.pocketScrews('post', 'arm', { from: '-z' }), { size: [30, 90, 300], at: [30, 0, 0] });
    eq(s.checks.fit, []);
    check(!s.solids.arm.contains([60 + 80, 40, 100.5]) || s.solids.arm.volume < 200 * 90 * 30 - 1000, 'pockets in the arm');
    check(s.solids.post.volume > 30 * 90 * 300 - 1e-3, 'the post is whole');
});

test('dovetails fill the corner', () => {
    for (const joint of ['dovetail', 'box']) {
        const p = box({ length: 200, width: 150, height: 90, thickness: 12, joint, bottomWood: 'oak' }), { front, left, bottom } = p.solids;
        eq(p.checks.fit, [], joint);
        eq(p.checks.assembly, [], joint);
        // With the grooves of the bottom put back, the four sides are the whole frame.
        const sides = ['front', 'back', 'left', 'right'].reduce((n, k) => n + p.solids[k].volume, 0), whole = (200 * 150 - 176 * 126) * 90, reach = (176 + 14) * (126 + 14) * 6 - 176 * 126 * 6;
        near(sides, whole - reach, 1, joint);
        check(front.exact && left.exact && bottom.exact, 'exact');
        if (joint === 'dovetail') {
            // Pulled the way that it was not put in, it holds.
            check(front.interference(left.move(0, 3, 0)).volume > 10 && front.interference(left.move(-3, 0, 0)).volume < 1, 'it comes apart one way alone');
        }
    }
    throws(() => box({ length: 200, width: 150, height: 60, count: 9 }), /do not fit/);
});

test('wood moves across its grain, and what is glued across it is found', () => {
    near(movement('oak', 850), 0.0037 * 850 * 4, 1e-9);
    const top = (join) => piece('top', (w) => { w.board('top', { at: [0, 0, 40], size: [1000, 600, 25], grain: 'x' }).board('batten', { at: [100, 0, 0], size: [60, 600, 40], grain: 'y' }); join(w); }, { wood: 'oak' });
    check(top((w) => w.glue('top', 'batten')).problems.some((s) => /it splits/.test(s)), 'a glued batten');
    eq(top((w) => w.loose('top', 'batten', 'screws in slots')).problems, []);
    // A solid bottom has room in its groove.
    const b = box({ length: 300, width: 250, height: 90, thickness: 15, bottomWood: 'oak' }), { size } = b.solids.bottom.bounds;
    check(size[1] < 250 - 30 + 2 * 9 - 2 && size[1] > 250 - 30 + 2, `${size[1]} mm wide`);
});

test('a shelf sinks as the books on beams say', () => {
    // 5 q l^4 / 384 E I with the shelf's own weight.
    const s = sagOf({ wood: 'pine', span: 800, depth: 250, thickness: 18, load: 30 }), q = (30 + 0.25 * 0.018 * 510) * 9.81 / 1000;
    near(s.first, 5 * q * 800 ** 4 / (384 * 10000 * 250 * 18 ** 3 / 12), 1e-9);
    near(s.sag, 1.5 * s.first, 1e-9);
    near(sagOf({ wood: 'pine', span: s.most, depth: 250, thickness: 18, load: 30 }).sag, s.most / 300, 1e-6, 'the longest is just at the limit');
    const long = { wood: 'pine', span: 1100, depth: 250, thickness: 18, load: 30 }, plain = sagOf(long), lipped = sagOf({ ...long, lip: [40, 18] });
    check(!plain.ok && /mm thick/.test(plain.words) && lipped.sag < plain.sag / 2, `${plain.sag} and ${lipped.sag}`);
});

test('pieces on boards', () => {
    const row = (names, length, width, more = {}) => ({ names, count: names.length, length, width, thickness: 18, wood: 'birch plywood', sheet: true, turns: false, ...more });
    const n = nest([row(['a', 'b', 'c'], 1000, 600), row(['d'], 700, 300), row(['e', 'f'], 400, 300)], { kerf: 3, trim: 5 });
    eq(n.missing, []);
    eq(n.sheets.flatMap((s) => s.parts.map((p) => p.name)).sort(), ['a', 'b', 'c', 'd', 'e', 'f']);
    for (const s of n.sheets) s.parts.forEach((p, i) => {
        check(p.x >= 5 && p.y >= 5 && p.x + p.length <= s.length - 5 + 1e-6 && p.y + p.width <= s.width - 5 + 1e-6, `${p.name} on the sheet`);
        for (const q of s.parts.slice(0, i)) check(p.x >= q.x + q.length + 3 - 1e-6 || q.x >= p.x + p.length + 3 - 1e-6 || p.y >= q.y + q.width + 3 - 1e-6 || q.y >= p.y + p.width + 3 - 1e-6, `the saw goes between ${p.name} and ${q.name}`);
    });
    check(n.used > 0.5 && n.used < 1 && /<svg/.test(nestSvg(n)), `${n.used}`);
    // Grain keeps a piece from being turned; without grain it may be.
    const tall = [row(['t'], 1500, 400)], stock = [{ thickness: 18, length: 1000, width: 1600, count: 1 }];
    eq(nest(tall, { stock }).missing, ['t']);
    eq(nest([{ ...tall[0], turns: true }], { stock }).missing, []);
    // Solid wood that is wider than a board is glued up.
    const g = nest([row(['top'], 1000, 500, { wood: 'oak', sheet: false })]);
    eq(g.glued[0].strips, 3);
    eq(g.sheets.flatMap((s) => s.parts).length, 3);
});

test('a shelf from its outer sizes', () => {
    const p = shelf({ width: 800, height: 1000, depth: 250, shelves: 2 }), all = bro.cad.union(...Object.values(p.solids)).bounds;
    near(all.size[0], 800, 1e-6);
    near(all.size[1], 250, 1e-6);
    near(all.size[2], 1000, 1e-6);
    for (const joint of ['dado', 'dowels', 'pocket screws']) { const s = shelf({ width: 700, height: 900, depth: 250, shelves: 1, joint }); eq(s.checks.fit.concat(s.checks.assembly), [], joint); }
    const wide = shelf({ width: 1300, height: 900, depth: 250, shelves: 1, lip: null });
    check(wide.checks.sag.length > 0, 'too long without a strip');
    throws(() => shelf({ width: 800, height: 1000 }), /depth is undefined/);
    throws(() => shelf({ width: 800, height: 300, depth: 250, shelves: 6 }), /between them/);
});

test('the examples', () => {
    for (const [name, make] of Object.entries(FURNITURE)) {
        const p = make();
        eq(p.problems, [], name);
        const said = p.describe();
        check(/To buy: /.test(said) && /1\. /.test(said) && !/undefined|NaN/.test(said), said);
    }
    const t = table({ length: 1600, width: 800 });
    check(t.work.joints.filter((j) => j.kind === 'mortise and tenon').length === 8, 'eight tenons');
    check(/get wider and narrower by some: top 11\.8 mm/.test(t.describe()), t.describe());
});

test('drawings', () => {
    const p = FURNITURE.letters();
    for (const b of p.boards) { const { size } = b.flat.bounds, c = b.cut; [c.length, c.width, c.thickness].forEach((v, i) => near(size[i], v, 1e-6, `${b.name} laid flat`)); }
    const svg = p.drawing('left').svg();
    check(/<svg/.test(svg) && /tails/.test(svg), 'the joint is said');
    check(/<svg/.test(p.exploded().svg()), 'drawn apart');
});

done('lib/joinery');
