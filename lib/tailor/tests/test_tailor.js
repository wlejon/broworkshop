// Patterns to measure: seams that match, corners that turn, room to move, cloth, paper, order, changes.
//
// Run: bash scripts/validate.sh --tests lib/tailor
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { body, grade, Piece, sized, tailor } from '/lib/tailor/index.js';
import { along, area, box, dist, inside, lengthOf } from '/lib/tailor/curve.js';
import { layOut, onPaper } from '/lib/tailor/lay.js';
import { CLOTHES } from '/lib/tailor/examples/clothes.js';

const WOMAN = { kind: 'woman', height: 168, chest: 88, waist: 72, hip: 96 }, MAN = { kind: 'man', height: 180, chest: 100 }, GIRL = { kind: 'child', height: 116 };
const worn = ['skirt', 'T-shirt', 'shirt', 'dress', 'trousers', 'jacket', 'apron'], things = ['tote bag', 'cushion', 'curtain'];

test('measures', () => {
    const b = body({ kind: 'woman', chest: 92 });
    eq(b.from.chest, 'given');
    check(b.from.hip === 'from the chest' && b.hip === 100 && b.estimated.includes('rise'), 'estimates are marked');
    check(b.with({ hip: 110 }).thigh > b.thigh + 5 && b.with({ hip: 110 }).chest === 92, 'what hangs on a measure follows it');
    check(body({ kind: 'woman', chest: 92, waist: 170 }).doubts.some((s) => /waist is given as 170 cm/.test(s)), 'a slip is seen');
    // A child is not a small grown body: its head and waist are large.
    const c = body({ kind: 'child', height: 104 });
    check(c.waist / c.chest > 0.9 && c.head / c.height > 0.45, `${c.waist} ${c.head}`);
    throws(() => body({ kind: 'child' }), /height is needed/);
    throws(() => body({ kind: 'man', bust: 100 }), /no measure 'bust'/);
});

test('allowances turn corners', () => {
    const q = new Piece('square', { cuts: { main: 1 } }).from(0, 0).to('hem', [20, 0], { hem: 4 }).to('side', [20, 30]).to('top', [0, 30]).to('left', [0, 0], { fold: true }).close(), { lo, hi } = box(q.cut(1));
    near(lo[0], 0, 1e-6);
    near(hi[0], 21, 1e-6);
    near(lo[1], -4, 1e-6);
    near(hi[1], 31, 1e-6);
    near(Math.abs(area(q.cut(1))), 21 * 35, 1e-6);
    near(Math.abs(area(q.whole(1))), 42 * 35, 1e-6, 'both halves');
    // The sides of a flared piece lean out; its hem, turned up, still lies on them.
    const f = new Piece('flared', {}).from(0, 0).to('hem', [30, 0], { hem: 5 }).to('side', [20, 40]).to('top', [10, 40]).to('other', [0, 0]).close(), ring = f.cut(1), low = ring.filter((p) => p[1] < -4.99), right = Math.max(...low.map((p) => p[0]));
    const at = ring.reduce((b, p, i) => { const r = ring[(i + 1) % ring.length]; return (p[1] - 5) * (r[1] - 5) < 0 && Math.max(p[0], r[0]) > 20 ? p[0] + (r[0] - p[0]) * (5 - p[1]) / (r[1] - p[1]) : b; }, 0);
    near(right, at, 1e-6, 'the end of the hem meets the side at its own height');
});

test('darts', () => {
    const q = new Piece('back', {}).from(0, 0).to('hem', [25, 0]).to('side', [25, 40]).to('waist', [0, 40]).to('middle', [0, 0]).close().take('waist', { at: 12, width: 3, depth: 10 }), [t] = q.takes;
    near(q.sewn('waist'), 22, 1e-9);
    near(dist(t.a, t.tip), dist(t.b, t.tip), 1e-9, 'its legs are as long as each other');
    check(t.tip[1] < 40 && Math.max(...q.line(q.edge('waist')).map((p) => p[1])) > 40.1, 'it goes inwards, and its mouth has cloth to reach the seam');
    throws(() => q.take('waist', { at: 13, width: 3, depth: 10 }), /two darts/);
});

test('every pattern, on grown people and children', () => {
    for (const who of [WOMAN, MAN, GIRL, { kind: 'child', height: 92 }, { kind: 'woman', height: 158, chest: 112, waist: 96, hip: 118 }]) for (const block of worn) {
        const g = tailor(block, who), c = g.checks, n = `${block} for ${who.kind} ${who.height || who.chest}`;
        eq(c.problems, [], n);
        for (const w of g.walked) if (w.how === 'even') check(Math.abs(w.ease) < 2.2, `${n}, ${w.name}: ${w.ease}`);
        for (const q of g.pattern.real) for (const p of q.cut(1)) check(Number.isFinite(p[0] + p[1]), `${n}: ${q.name}`);
        check(!/undefined|NaN/.test(g.describe()), n);
    }
    for (const block of things) eq(tailor(block).problems, [], block);
    for (const height of [62, 74, 92]) eq(tailor('baby hat', { kind: 'child', height }).problems, [], `hat ${height}`);
});

test('cutting lines keep their distance', () => {
    for (const block of worn) for (const q of tailor(block, WOMAN).pattern.real) {
        const ring = q.cut(1), own = q.ring(), a = Math.abs(area(ring)), b = Math.abs(area(own)), reach = own.reduce((n, p, i) => n + dist(p, own[(i + 1) % own.length]), 0);
        // Less than itself only where a corner is cut away for a pocket.
        check((a > b || q.away) && a < b + reach * 5.5, `${block}, ${q.name}: ${a} round ${b}`);
        // Nowhere does a corner run out into a spike.
        const x = box(ring), y = box(own);
        for (const i of [0, 1]) check(x.lo[i] > y.lo[i] - 6.5 && x.hi[i] < y.hi[i] + 6.5, `${block}, ${q.name} reaches ${x.lo[i]} to ${x.hi[i]}`);
    }
});

test('notches meet', () => {
    const p = tailor('shirt', WOMAN).pattern;
    for (const s of p.seams) {
        if (s.mirror || s.gather || s.stretch) continue;
        const [la, lb] = p.lengths(s);
        for (const f of s.notches) for (const [r, l] of [[s.a, la], [s.b, lb]]) { const at = r.of.laid(r.edge, r.back ? l * (1 - f) : l * f); check(r.of.notches.some((n) => n.edge === r.edge && Math.abs(n.s - at) < 1e-6), `${s.name} on ${r.piece}`); }
    }
    check(p.get('back').notches.some((n) => n.edge === 'armhole' && n.count === 2) && p.get('front').notches.some((n) => n.edge === 'armhole' && n.count === 1), 'two behind, one in front');
});

test('faults are found and said', () => {
    const said = (g, re) => check(g.problems.some((s) => re.test(s)), `${re} in ${JSON.stringify(g.problems)}`);
    said(tailor('dress', WOMAN, { zip: 0 }), /The head \(56 cm\) does not go through the neckline/);
    said(tailor('shirt', WOMAN, { alter: (p) => { p.get('sleeve').edge('front cap').line[5][1] += 6; } }), /cap of the sleeve is .* longer than the armhole/);
    said(tailor('skirt', WOMAN, { alter: (p) => { p.get('front').grain = 30; } }), /'front' lies at 30° to the grain/);
    said(tailor('skirt', WOMAN, { shape: 'circle', length: 100 }), /cm across with its allowances/);
    said(tailor('trousers', WOMAN, { alter: (p) => { const e = p.get('back').edge('side'); e.line = e.line.slice(0, -1).concat([[e.line[e.line.length - 1][0], e.line[e.line.length - 1][1] + 3]]); } }), /side seam: .* too long to be sewn/);
    const tight = tailor('shirt', WOMAN, { alter: (p) => { p.girths.find((g) => g.what === 'chest').garment = 89; } });
    said(tight, /At the chest there is 1 cm of room \(89 round, the body 88\): .* to breathe and reach/);
});

test('an order that cannot be sewn', () => {
    const order = (alter, re) => { const c = tailor('shirt', WOMAN, { alter: (p) => alter(p.steps, p) }).checks.order; check(c.some((s) => re.test(s)), `${re} in ${JSON.stringify(c)}`); };
    order((s) => s.splice(s.findIndex((k) => k.id === 'sleeves'), 1), /No step sews 'front armhole'/);
    order((s) => { const i = s.findIndex((k) => k.id === 'pockets'), [k] = s.splice(i, 1); s.push(k); }, /'pockets'\) cannot be reached: 'front' has been closed to a tube/);
    order((s) => { const [k] = s.splice(s.findIndex((q) => q.id === 'shoulders'), 1); s.push(k); }, /comes before 'shoulders', which it needs/);
    order((s) => { s[0].after = ['magic']; }, /needs a step 'magic', and there is none/);
});

test('laid on cloth', () => {
    const across = (lay) => lay.placed.forEach((q, i) => {
        const b = box(q.ring);
        check(b.lo[0] > -1e-6 && b.hi[0] < lay.use + 1e-6 && b.lo[1] > -1e-6, `${q.name} on the cloth`);
        for (const r of lay.placed.slice(0, i)) for (const [m, n] of [[q, r], [r, q]]) for (const p of m.ring) check(!inside(n.ring, p), `${m.name} and ${n.name} apart`);
    });
    const g = tailor('shirt', WOMAN), flat = layOut(g.pattern, { fold: 'flat' }), folded = layOut(g.pattern, { fold: 'folded' });
    across(flat);
    across(folded);
    eq(flat.missing.concat(folded.missing), []);
    eq(flat.placed.filter((q) => q.name === 'sleeve').map((q) => q.mirrored).sort(), [false, true]);
    check(folded.placed.some((q) => q.onFold && Math.abs(box(q.ring).lo[0]) < 1e-6), 'the back lies on the fold');
    check(g.lay.buy === Math.min(flat.buy, folded.buy) && g.lay.buy % 10 === 0 && g.lay.buy > 120 && g.lay.buy < 320, `${g.lay.buy} cm`);
    // With a nap nothing is turned round.
    check(layOut(tailor('trousers', WOMAN, { fabric: 'corduroy' }).pattern).placed.every((q) => q.turned % 360 === 0 || q.piece.grain), 'all one way');
    // Checks meet where seams do: the marked points fall on the pattern of the cloth.
    const c = tailor('skirt', WOMAN, { fabric: { name: 'cotton gingham', repeat: [4, 6] } }).lay;
    for (const q of c.placed) if (q.piece.match) { const at = q.to(q.piece.match); for (const [i, r] of [[0, 4], [1, 6]]) near(Math.abs(at[i] / r - Math.round(at[i] / r)), 0, 1e-6, `${q.name} on the checks`); }
});

test('on paper', () => {
    const g = tailor('apron', GIRL), t = g.tiles(), p = g.pattern;
    check(t.pages.length === t.tiles.length + 1 && t.tiles.length <= t.across * t.down, `${t.pages.length} pages`);
    check(/5 cm × 5 cm/.test(t.pages[0]) && /A1-B1/.test(t.pages.join('')) && /width="210mm"/.test(t.pages[0]), 'a square to measure, and signs that meet');
    const lay = onPaper(p, { width: 82, page: 100 });
    for (const q of lay.placed) { const b = box(q.ring); check(Math.floor(b.lo[1] / 100 + 1e-6) === Math.floor(b.hi[1] / 100 - 1e-6), `${q.name} on one sheet`); }
    const dxf = g.dxf(), lines = dxf.split('\r\n');
    eq(lines.filter((s) => s === 'POLYLINE').length, lines.filter((s) => s === 'SEQEND').length);
    check(/CUT/.test(dxf) && lines[lines.length - 2] === 'EOF' && !/NaN|undefined/.test(dxf), 'DXF');
    check(!/NaN|undefined/.test(g.svg() + g.svg('apron') + g.laySvg() + t.pages.join('')), 'SVG');
    for (const paper of ['A4', 'A0']) { const f = bro.pdf.print ? g.pdf({ paper }) : null; check(!f || (f.length > 3000 && String.fromCharCode(...f.slice(0, 5)) === '%PDF-'), paper); }
});

test('changed by words and numbers', () => {
    const s = tailor('skirt', WOMAN), t = s.change('5 cm longer, looser, with pockets, in linen');
    near(t.plan.options.length, s.plan.options.length + 5, 1e-9);
    check(t.plan.fit === 'loose' && t.pattern.fabric.name === 'linen' && t.pattern.pieces.has('pocket') && !s.pattern.pieces.has('pocket'), 'the first stays as it was');
    eq(t.problems, []);
    const shirt = tailor('T-shirt', WOMAN, 'long sleeves, v-neck');
    check(shirt.plan.options.sleeves === 'long' && shirt.plan.options.neckline === 'v', shirt.summary);
    eq(tailor('dress', WOMAN, 'gathered skirt, short sleeves, midi').problems, []);
    eq(tailor('skirt', WOMAN, 'gathered').problems, []);
    throws(() => s.change('with long sleeves'), /not something that a skirt has/);
    throws(() => s.change('more purple'), /'more purple' is not understood/);
    throws(() => tailor('skirt', WOMAN, { sleeves: 'long' }), /no option 'sleeves'/);
});

test('sizes', () => {
    const g = grade(tailor('dress', WOMAN), [36, 40, 44, 48]);
    eq(g.sizes.map(([n]) => n), ['size 36', 'size 40', 'size 44', 'size 48']);
    eq(g.problems, []);
    const w = g.sizes.map(([, d]) => d.pattern.girths.find((k) => k.what === 'chest').garment);
    for (let i = 1; i < w.length; i++) near(w[i] - w[i - 1], 8, 1e-6, 'a chest of 8 cm more takes 8 cm more');
    check(/size 48/.test(g.svg), 'nested');
    eq(sized('child', 104).height, 104);
});

test('steps with drawings', () => {
    for (const make of Object.values(CLOTHES)) {
        const g = make();
        eq(g.problems, [], g.name);
        g.pattern.steps.forEach((s, i) => { const svg = g.step(i + 1); check(/<path/.test(svg) && !/NaN|undefined/.test(svg), `${g.name}, ${s.id}`); });
        const html = g.booklet();
        check(/To buy/.test(html) && !/NaN|undefined/.test(html), g.name);
    }
    // Pinned on each other, the two edges of a seam lie on each other.
    const p = tailor('skirt', WOMAN).pattern, line = p.get('front').edge('side').line;
    near(lengthOf(line), lengthOf(p.get('back').edge('side').line), 1e-6);
    check(dist(along(line, 0).p, line[0]) < 1e-9, 'a line begins at its beginning');
});

done('lib/tailor');
