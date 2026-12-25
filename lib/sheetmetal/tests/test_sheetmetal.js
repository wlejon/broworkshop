// Folded parts: how long a bend is, the solid, the flat pattern, and what stands in the way.
//
// Run: bash scripts/validate.sh --tests lib/sheetmetal
import { check, done, eq, near, shot, test, throws } from '/lib/kit/test.js';
import { allowanceOf, kFactor, setbackOf, sheet } from '/lib/sheetmetal/index.js';

const { cad } = bro, RAD = Math.PI / 180;
const sound = (p, what) => { const c = p.solid.check(); check(c.ok, `${what}: ${c.problems.join('; ')}`); };
// The sheet does not grow or shrink but in its bends, by how far the middle is from what keeps its length.
const volumes = (p, what) => near(p.solid.volume, p.flat().area * p.thickness + p.table().reduce((n, b) => n + b.length * b.angle * RAD * p.thickness ** 2 * (0.5 - b.k), 0), 1e-5 * p.solid.volume, what);
const box = (m) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; m.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); return hi.map((v, k) => v - lo[k]); };
const tray = () => {
    const p = sheet({ thickness: 1.5, name: 'tray' }).base(cad.rect(120, 80));
    for (const e of ['front', 'right', 'back', 'left']) p.flange(e, { height: 25 });
    return p;
};

test('the length of a bend, by the rule and by a table', () => {
    near(kFactor(2, 2), 0.325, 1e-12);
    near(kFactor(20, 1), 0.5, 1e-12);
    near(allowanceOf(90, 2, 2, 0.325), Math.PI / 2 * 2.65, 1e-12);
    near(setbackOf(90, 2, 2), 4, 1e-12);
    near(setbackOf(60, 2, 2), 4 * Math.tan(30 * RAD), 1e-12);
    const table = [{ radius: 2, angle: 90, deduction: 3.6 }, { radius: 2, angle: 45, allowance: 2 }], of = (angle) => sheet({ thickness: 2, table }).base(cad.rect(50, 30)).flange('right', { height: 20, angle }).table()[0];
    near(of(90).allowance, 4.4, 1e-9);
    near(of(90).deduction, 3.6, 1e-9);
    near(of(67.5).allowance, 3.2, 1e-9, 'half way between two rows');
    near(of(120).allowance, allowanceOf(120, 2, 2, 0.325), 1e-9, 'past the table the rule holds');
});

test('an angle: sizes over all, and what it is cut from', () => {
    const p = sheet({ thickness: 2 }).base(cad.rect(50, 30)).flange('right', { height: 20 }), { solid } = p, BA = allowanceOf(90, 2, 2, 0.325);
    sound(p, 'angle');
    [50, 30, 20].forEach((v, k) => near(solid.bounds.size[k], v, 1e-6));
    near(solid.volume, 46 * 30 * 2 + 16 * 30 * 2 + Math.PI / 4 * 12 * 30, 1e-4);
    near(p.flat().size[0], 46 + BA + 16, 1e-6);
    near(p.flat().size[1], 30, 1e-6);
    eq(p.flat().outline.rings[0].length, 4, 'a plain rectangle');
    eq(solid.faces('right:bend').filter((f) => f.type === 'cylinder').map((f) => +f.radius.toFixed(6)).sort(), [2, 4]);
    near(solid.face('right:side:end').center[2], 20, 1e-6, 'its end is up');
    near(p.mass, p.flat().area * 2 * 7.85e-3, 1e-9);
    volumes(p, 'volume');
    const below = sheet({ thickness: 2 }).base(cad.rect(50, 30)).flange('right', { height: 20, down: true });
    sound(below, 'down');
    near(below.solid.bounds.min[2], 2 - 20, 1e-6, 'from the upper face down');
    near(below.solid.volume, solid.volume, 1e-4);
});

test('a tray, with lips turned in', () => {
    const p = tray();
    for (const e of ['front', 'right', 'back', 'left']) p.flange(`${e}:end`, { height: 12, taper: 45 });
    sound(p, 'tray');
    [120, 80, 25].forEach((v, k) => near(p.solid.bounds.size[k], v, 1e-6));
    volumes(p, 'volume');
    const c = p.check();
    check(c.ok, c.problems.join('; '));
    eq(p.table().map((b) => b.on === 'base'), [false, false, false, false, true, true, true, true], 'the lips first');
    near(p.solid.face('front:top').normal[1], 1, 1e-9, 'the side that was up is inside');
});

test('a flange within its edge, with reliefs, and two on one edge', () => {
    for (const kind of ['rect', 'round']) {
        const p = sheet({ thickness: 1, relief: { kind, width: 1.5 } }).base(cad.rect(60, 40)).flange('front', { name: 'a', width: 12, at: -15, height: 14 }).flange('front', { name: 'b', width: 12, at: 15, height: 14 });
        sound(p, kind);
        volumes(p, kind);
        near(p.solid.face('a:side:end').center[0], -15, 1e-6, 'left as seen from the front');
        near(p.solid.bounds.min[1], -20, 1e-6, 'within the outline');
        const c = p.check();
        check(c.ok, c.problems.join('; '));
    }
    const p = sheet({ thickness: 1 }).base(cad.rect(60, 40, { radius: 5 })).flange('front', { inset: 4, height: 14 });
    sound(p, 'between round corners');
    throws(() => sheet({ thickness: 1 }).base(cad.rect(60, 40, { radius: 5 })).flange('front', { height: 14 }).solid, /round/);
});

test('other angles, a hem, and a flange on a slanted edge', () => {
    for (const angle of [30, 45, 90, 120, 135]) {
        const p = sheet({ thickness: 1.5, radius: 2 }).base(cad.polygon([[0, 0], [60, 0], [50, 40], [0, 40]]));
        for (const e of ['edge 1', 'edge 2']) p.flange(e, { angle, height: 18, name: e.replace(' ', '') });
        p.flange('edge1:end', { angle: 40, height: 12, down: true });
        sound(p, `${angle} degrees`);
        volumes(p, `${angle} degrees`);
    }
    const p = sheet({ thickness: 1 }).base(cad.rect(60, 40)).hem('back', { length: 8 });
    sound(p, 'hem');
    near(p.solid.bounds.max[2], 2.2, 1e-6);
    near(p.solid.bounds.max[1], 20, 1e-6);
    volumes(p, 'hem');
    check(p.check().ok, p.check().problems.join('; '));
});

test('holes, a tab bent out of a window, and a flange with a shape', () => {
    const p = sheet({ thickness: 1 }).base(cad.rect(80, 60)).cut(cad.circle(3), { at: [-25, 0], name: 'eye' });
    p.cut(cad.rect(20, 14), { at: [15, 0], name: 'window' }).flange('window:back', { height: 10, name: 'tab' });
    p.flange('front', { name: 'ear', outline: cad.path([-15, 0]).line([15, 0]).line([15, 12]).arc([-15, 12], { radius: 15 }).close().with(cad.circle(4, { at: [0, 14] })) });
    sound(p, 'part');
    volumes(p, 'volume');
    const eye = p.solid.faces((f) => f.type === 'cylinder' && Math.abs(f.radius - 4) < 1e-6)[0], bore = p.solid.faces('eye')[0];
    check(eye && bore, 'both holes');
    near(eye.axis[1] ** 2, 1, 1e-9);
    near(eye.center[2], 14, 1e-6, 'measured from the outer face of the base');
    near(p.solid.bounds.max[2], 27, 1e-5);
    eq(p.flat().holes, 3);
    throws(() => sheet({ thickness: 1 }).base(cad.rect(80, 60)).cut(cad.circle(5), { at: [40, 0] }).solid, /not all within/);
});

test('holes that go over a bend', () => {
    const bracket = () => sheet({ thickness: 2 }).base(cad.rect(50, 30)).flange('right', { height: 40 }), BA = allowanceOf(90, 2, 2, 0.325), whole = bracket().solid.volume;
    // The bend begins at x = 21, and what is past it goes on as on the flat sheet.
    const p = bracket().cut(cad.rect(24, 10), { at: [23, 0], name: 'window' });
    sound(p, 'a rectangle');
    near(whole - p.solid.volume, 10 * (10 * 2 + 3 * Math.PI + (35 - 21 - BA) * 2), 1e-3, 'what is cut');
    eq(p.flat().holes, 1);
    near(bracket().flat().area - p.flat().area, 240, 1e-6);
    // Two are in one plane through the base, the bend and the flange; two are across.
    eq(p.solid.faces('window').length, 4, 'its walls are named');
    const c = p.check();
    check(c.ok, c.problems.join('; '));
    for (const [what, hole] of [['round', cad.circle(8)], ['askew', cad.rect(20, 8).rotate(30)], ['of lines and arcs', cad.slot(16, 4, { angle: 70 })]]) {
        const q = bracket().cut(hole, { at: [23, 0] });
        sound(q, what);
        check(q.solid.volume < whole - 100, what);
        eq(q.flat().holes, 1, what);
    }
    const small = bracket().cut(cad.circle(1.5), { at: [23, 5] });
    sound(small, 'within the bend');
    check(/ends in the bend of 'right'/.test(small.check().problems.join('; ')), 'and it is said that it is drawn out of shape');
    const both = sheet({ thickness: 1 }).base(cad.rect(30, 30)).flange('right', { height: 15 }).flange('left', { height: 15 }).cut(cad.rect(44, 6));
    sound(both, 'over two bends');
    const half = box(both.mesh(0));
    near(half[0], both.flat().size[0], 0.02, 'laid flat again');
    throws(() => bracket().cut(cad.rect(24, 40), { at: [23, 0] }).solid, /not all within/);
});

test('corners where bends meet', () => {
    for (const kind of ['round', 'square']) {
        const p = sheet({ thickness: 1.5, corners: kind }).base(cad.rect(120, 80)), plain = tray();
        for (const e of ['front', 'right', 'back', 'left']) p.flange(e, { height: 25 });
        sound(p, kind);
        check(p.flat().area < plain.flat().area - 10, 'something is cut away');
        const c = p.check();
        check(c.ok, c.problems.join('; '));
    }
    // A tab on the side of a flange, bent round the corner to lie beside the next flange.
    const p = sheet({ thickness: 1.5 }).base(cad.rect(60, 40)).flange('front', { height: 30 }).flange('left', { height: 30, inset: [0, 16] }).flange('front:left', { height: 15, name: 'tab' });
    sound(p, 'three bends');
    volumes(p, 'three bends');
    near(p.solid.face('tab:bottom').center[0], -30, 1e-6, 'in one plane with the next');
    check(!/runs into/.test(p.check().problems.join('; ')), p.check().problems.join('; '));
    const q = sheet({ thickness: 1.5, corners: 'round' }).base(cad.rect(60, 40)).flange('front', { height: 30, reach: ['lap', 0] }).flange('left', { height: 30 }).flange('front:left', { height: 15, name: 'tab' });
    sound(q, 'from an ear over the corner');
});

test('corners closed by reaching over', () => {
    const p = sheet({ thickness: 1.5 }).base(cad.rect(120, 80));
    for (const e of ['front', 'back']) p.flange(e, { height: 25, reach: 'lap' });
    for (const e of ['left', 'right']) p.flange(e, { height: 25, reach: 'butt' });
    const c = p.check();
    check(c.ok, c.problems.join('; '));
    volumes(p, 'volume');
    near(p.solid.face('front:side:left').center[0], -60, 1e-6, 'to the outer corner');
});

test('what is in the way is said', () => {
    const said = (p) => p.check().problems.join('; '), base = (o) => sheet({ thickness: 2, ...o }).base(cad.rect(60, 40));
    check(/cracks/.test(said(base({ material: 'aluminium 6061-T6' }).flange('front', { height: 30 }))), 'too tight');
    check(/die/.test(said(base().flange('front', { height: 7 }))), 'too short');
    check(/out of shape/.test(said(base().cut(cad.circle(3), { at: [0, -11] }).flange('front', { height: 30 }))), 'a hole beside the bend');
    check(/runs into/.test(said(base().flange('left', { height: 30 }).flange('left:end', { height: 64 }).flange('right', { height: 40 }))), 'folded through another');
    throws(() => base().flange('front', { height: 3 }), /higher than its bend/);
    throws(() => base().flange('nose', { height: 30 }), /called 'nose': front, right, back, left/);
    throws(() => base().flange('front', { width: 70, height: 30 }).solid, /no room/);
});

test('the files and the drawing', () => {
    const p = tray(), text = p.flat().encode('dxf'), r = cad.readOutlines(text);
    eq(Object.keys(r.layers), ['CUT']);
    eq(r.open.filter((o) => o.layer === 'BEND_UP').length, 4, 'a line for each bend');
    const back = cad.extrude(r.layers.CUT, 1.5);
    near(back.volume, p.flat().area * 1.5, 1e-2);
    check(/BEND_UP/.test(p.flat().encode('svg')), 'the same as a picture');
    const svg = p.drawing().svg();
    check(/90° R1.5/.test(svg) && /deduction/.test(svg), 'the table and the bend lines');
    document.body.innerHTML = `<div style="background:#fff;width:1200px">${svg.replace(/^<\?xml[^>]*>\s*/, '')}</div>`;
    shot('sheetmetal-pattern');
});

test('folding, bit by bit', () => {
    const p = tray(), flat = box(p.mesh(0)), half = box(p.mesh(0.5)), full = box(p.mesh(1));
    near(flat[0], p.flat().size[0], 0.02);
    near(flat[2], 1.5, 0.05);
    [120, 80, 25].forEach((v, k) => near(full[k], v, 0.02));
    check(half[2] > 5 && half[2] < 25 && half[0] > 120 && half[0] < flat[0], half.join(', '));
});

done('lib/sheetmetal');
