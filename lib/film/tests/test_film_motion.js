// Moving drawings: what they work out, and that each paints the same for the same time.
import { check, done, eq, near, test, throws, waitFor } from '/lib/kit/test.js';
import { Pool, Stage, addMotion, addTrack, newFilm, place, wordsSaid } from '/lib/film/index.js';
import { breakEvenly, draw as type } from '/lib/film/motion/type.js';
import { digitsOf, draw as counter, written } from '/lib/film/motion/counter.js';
import { draw as equation, matchItems } from '/lib/film/motion/equation.js';
import { treeOf, typesetTex } from '/lib/film/motion/typeset.js';
import { equalSteps, sameThrough, workOut } from '/lib/film/motion/steps.js';
import { codeAt, draw as code, typingEnds } from '/lib/film/motion/code.js';
import { buildEnds, draw as diagram, small } from '/lib/film/motion/diagram.js';
import { draw as map } from '/lib/film/motion/map.js';

const W = 640, H = 360, canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d', { willReadFrequently: true });
function paint(draw, t, params) {
    ctx.reset();
    draw(ctx, { t, width: W, height: H, params });
    return ctx.getImageData(0, 0, W, H).data;
}
/** How many pixels are covered, and the box they are in. */
function covered(data) {
    let n = 0, x0 = W, x1 = -1, y0 = H, y1 = -1;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 60) { const p = i >> 2, x = p % W, y = (p - x) / W; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { n, x0, x1, y0, y1 };
}
const apart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) n++; return n; };

/** The same picture for the same time, whatever was painted before, and another one for another time. */
function steady(draw, params, t, other) {
    const first = paint(draw, t, params), far = paint(draw, other, params), again = paint(draw, t, params);
    eq(apart(first, again), 0, 'the same again');
    check(apart(first, far) > 100, `it moves between ${t} and ${other} s`);
    return covered(first);
}

test('digits roll: the last one always, the others as those below go round', () => {
    const now = (v, d) => digitsOf(v, d).map((x) => [x.digit, +x.turn.toFixed(3), +x.there.toFixed(3)]);
    eq(now(42), [[4, 0, 1], [2, 0, 1]]);
    eq(now(42.25), [[4, 0, 1], [2, 0.25, 1]]);
    eq(now(9.5), [[0, 0.5, 0.5], [9, 0.5, 1]], 'a ten on its way');
    eq(now(199.5), [[1, 0.5, 1], [9, 0.5, 1], [9, 0.5, 1]], 'all three on their way to 200');
    eq(now(189.5), [[1, 0, 1], [8, 0.5, 1], [9, 0.5, 1]], 'the hundreds wait for the tens');
    eq(now(0.507, 1), [[0, 0, 1], [5, 0.07, 1]]);
    eq([written(1234567.891, { decimals: 1 }), written(-3, { suffix: '%' })], ['1,234,567.9', '−3%']);
});

test('lines are broken evenly', () => {
    eq(breakEvenly([10, 10, 10, 10], 1, 2), [0, 2]);
    eq(breakEvenly([50, 10, 10, 10], 1, 2), [0, 1]);
    eq(breakEvenly([5, 5, 5], 1, 3), [0, 1, 2]);
});

test('moving type: nothing before its time, then a word after another, within its box', () => {
    const params = { words: ['Twenty', 'three', 'people'].map((text, i) => ({ text, at: 0.5 + i * 0.5 })), box: [0.1, 0.1, 0.8, 0.8] };
    eq(covered(paint(type, 0.4, params)).n, 0);
    const [one, all] = [covered(paint(type, 0.95, params)), covered(paint(type, 3, params))];
    check(one.n > 0 && all.n > one.n * 1.5, `${one.n}, then ${all.n}`);
    check(all.x0 >= 60 && all.x1 <= 580 && all.y0 >= 32 && all.y1 <= 328, `in its box: ${JSON.stringify(all)}`);
    check(all.x1 - all.x0 > 400 || all.y1 - all.y0 > 250, 'and filling it');
    steady(type, { ...params, move: 'focus' }, 0.65, 1.2);
    steady(type, { layout: 'flow', text: 'one two three four five six seven eight nine ten eleven twelve', every: 0.2, size: 0.14, now: '#ff0000', box: [0.1, 0.2, 0.8, 0.4] }, 0.5, 2.2);
});

test('a counter keeps its place while it rolls', () => {
    const at = (value) => covered(paint(counter, 0, { value, size: 0.3 }));
    const a = at(20), b = at(28.5);
    near((a.x0 + a.x1) / 2, (b.x0 + b.x1) / 2, 8);
    check(a.n > 500, 'it is there');
    check(covered(paint(counter, 0, { value: 20, size: 0.3, label: 'pairs' })).n > a.n, 'with its label');
});

test('TeX is laid out: above and below, small and large', () => {
    eq(treeOf('<math><mi>x</mi><mo lspace="0">&lt;</mo></math>').kids.map((k) => [k.tag, k.text]), [['mi', 'x'], ['mo', '<']]);
    const of = (tex) => typesetTex(tex, { size: 100 }), glyph = (l, text) => l.items.find((i) => i.text === text);
    const f = of('\\frac{a}{b}'), rule = f.items.find((i) => i.kind === 'rule');
    check(glyph(f, 'a').y < rule.y && glyph(f, 'b').y > rule.y, 'a over the line, b under it');
    const p = of('x^2_i');
    check(glyph(p, '2').y < 0 && glyph(p, 'i').y > 0 && glyph(p, '2').size < glyph(p, 'x').size, 'scripts');
    check(glyph(p, 'x').italic && !glyph(p, '2').italic, 'unknowns are slanted, numbers not');
    const s = of('\\sum_{k=1}^{n} k');
    check(glyph(s, 'n').y < glyph(s, '∑').y && glyph(s, '1').y > 0, 'limits');
    check(of('\\sqrt{x+1}').items.some((i) => i.kind === 'stroke'), 'a root has its sign');
    const high = of('\\left(\\frac{a}{b}\\right)'), low = of('(a)');
    check(glyph(high, '(').sy > 1.5 && glyph(low, '(').sy === 1, 'brackets grow with what is in them');
    check(of('a = b').width > of('ab').width + 40, 'space about a relation');
    near(of('\\begin{aligned} x &= 1 \\\\ yy &= 2 \\end{aligned}').items.filter((i) => i.text === '=').reduce((a, i, k) => a + (k ? -i.x : i.x), 0), 0, 0.01, 'lines stand by their relation');
});

test('what stays in an equation is found again', () => {
    const items = (tex) => typesetTex(tex, { size: 100 }).items, a = items('2x + 3 = 11'), b = items('2x = 11 - 3'), to = matchItems(a, b);
    eq(a.map((i, k) => (to[k] < 0 ? null : b[to[k]].text)), ['2', 'x', null, '3', '=', '11'], 'the 3 goes over to the other side');
    eq(new Set(to.filter((j) => j >= 0)).size, 5, 'no two become one');
});

test('steps worked out by algebra are true', () => {
    const steps = workOut('2x + 3 = 11', ['- 3', '/ 2']), flat = steps.map((s) => s.tex.replace(/\s+/g, ''));
    eq(flat.slice(1), ['2x=8', 'x=4']);
    eq(steps[1].note, '− 3 on both sides');
    throws(() => workOut('x < 3', ['* y']), /inequality/);
    eq(sameThrough(['(x+1)^2', 'x^2+2x+1', 'x^2+1']).map((r) => r.same), [true, false]);
    throws(() => equalSteps(['1/2', '1/3']), /is not/);
});

test('an equation changes and is still between', () => {
    const params = { steps: [{ tex: '2x + 3 = 11', at: 0 }, { tex: '2x = 8', at: 2, note: 'less 3' }, { tex: 'x = 4', at: 4 }], size: 0.2 };
    steady(equation, params, 2.4, 5);
    eq(apart(paint(equation, 3.2, params), paint(equation, 3.8, params)), 0, 'it rests when it has changed');
    const stack = { ...params, mode: 'stack' };
    check(covered(paint(equation, 5.5, stack)).n > covered(paint(equation, 1.5, stack)).n * 1.4, 'in a stack the lines stay');
    const wide = covered(paint(equation, 1.8, { steps: [{ tex: 'a+b+c+d+e+f+g+h+i+j+k+l+m+n+o+p' }], size: 0.3 }));
    check(wide.x0 >= 0.08 * W - 3 && wide.x1 <= 0.92 * W + 3, 'made smaller to fit its box');
});

test('code types itself, letter after letter, and is changed', () => {
    const params = { text: 'let n = 1;\nif (n) {\n    go();\n}\n', start: 0.5, speed: 20, edits: [{ find: '1', put: '23' }] };
    const seen = (t) => { const s = codeAt(params, t); return s.text.slice(0, s.hidden[0]) + s.text.slice(s.hidden[1]); };
    eq(seen(0.2), '');
    let last = 0;
    const before = params.text;
    for (let t = 0.5; !(seen(t) === before); t += 0.05) { const s = seen(t); check(before.startsWith(s) && s.length >= last, JSON.stringify(s)); last = s.length; if (t > 20) throw new Error('it does not end'); }
    eq(seen(typingEnds(params) + 1), before.replace('1', '23'));
    let chosen = false;
    for (let t = 0; t < 10; t += 0.05) if (codeAt(params, t).chosen) { chosen = true; eq(codeAt(params, t).chosen, [8, 9]); }
    check(chosen, 'what is changed is chosen first');
    throws(() => codeAt({ ...params, edits: [{ find: 'zebra' }] }, 1), /not in the code/);
    steady(code, { ...params, title: 'a.js', marks: [{ find: 'go', from: 1 }], size: 0.06 }, 1.5, 9);
});

test('a diagram builds up', () => {
    const params = { spec: { direction: 'right', nodes: [{ id: 'a', label: 'Key' }, { id: 'b', label: 'Pins' }, { id: 'c', label: 'Plug' }], edges: ['a -> b: lifts', 'b -> c'] }, every: 0.5 };
    const at = (t) => covered(paint(diagram, t, params)), one = at(0.65), all = at(buildEnds(params, W, H) + 1);
    eq(at(0.1).n, 0);
    check(one.x1 < all.x1 - 100 && all.n > one.n * 1.8, 'from the left, one after another');
    check(small(params, W, H) > 0.02, `${small(params, W, H)}`);
    steady(diagram, params, 0.9, 3);
    check(apart(paint(diagram, 5, { ...params, focus: ['a'] }), paint(diagram, 5, params)) > 200, 'and what is not looked at goes pale');
    throws(() => paint(diagram, 1, { ...params, order: ['z'] }), /called "z"/);
});

test('a map is gone over', () => {
    const square = { type: 'Feature', properties: { name: 'Squareland' }, geometry: { type: 'Polygon', coordinates: [[[0, 40], [20, 40], [20, 55], [0, 55], [0, 40]]] } };
    const params = {
        map: { theme: 'paper', bounds: [-10, 35, 30, 60], layers: [{ data: { type: 'FeatureCollection', features: [square] }, as: 'country', label: false }] },
        view: [10, 48, 1], routes: [{ through: [[2, 42], [18, 53]], from: 0.5, until: 2 }], places: [{ at: [18, 53], name: 'End', from: 2, side: 'left' }], size: 0.08,
    };
    steady(map, params, 1, 3);
    check(apart(paint(map, 3, params), paint(map, 3, { ...params, view: [18, 53, 3] })) > 5000, 'nearer');
});

test('as media of a film, with keyed params', () => {
    let film = newFilm({ fps: 25, width: W, height: H }), t, m, again;
    [film, m] = addMotion(film, 'counter');
    [film, again] = addMotion(film, 'counter');
    eq(again, m);
    [film, t] = addTrack(film, 'picture');
    [film] = place(film, t, { media: m, len: 50, params: { value: { keys: [{ t: 0, v: 0 }, { t: 40, v: 80 }] }, size: 0.4, colour: '#ffffff' } });
    const pool = new Pool(), stage = new Stage(pool, { width: W });
    let ready = null, wrong = null;
    pool.ready(film).then((r) => { ready = r; }, (e) => { wrong = e; });
    waitFor(() => ready || wrong, 'the drawing', 60000);
    if (wrong) throw wrong;
    eq(ready, []);
    stage.show(film, 10);
    const early = stage.pixels().slice();
    stage.show(film, 45);
    check(apart(early, stage.pixels()) > 500, 'it has counted on');
    pool.dispose();
    throws(() => addMotion(film, 'nothing'), /no moving nothing/);
    eq(wordsSaid({ words: [{ text: 'a', from: 2, line: 0 }, { text: 'b', from: 3, line: 1 }] }, 1, { from: 50, rate: 25 }), [{ text: 'b', at: 1 }]);
});

done('lib/film motion');
