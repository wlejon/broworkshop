// Constructions, moving, loci, theorems proved, falsehoods refuted, what is found by itself, and the drawing.
import { check, eq, near, throws, test, done, frames, press, waitFor } from '/lib/kit/test.js';
import { Construction, GEOMETRY_CSS, GeometryView, describe, discover, faults, geometry, layout, prove, proveAll, shapeOf, toPixels, toSVG, verdicts, withNumbers } from '/lib/geometry/index.js';

const TRIANGLE = 'A = point(0, 0)\nB = point(6, 0)\nC = point(1.5, 4)\n';
const holds = (name, text) => test(name, () => { const g = geometry(text), all = proveAll(g); check(all.length > 0, 'there is a claim'); for (const c of all) eq(c.verdict, 'true', `${c.text}: ${c.how}`); });
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test('what is constructed is where it should be', () => {
    const at = geometry(`${TRIANGLE}M = midpoint(A, B)\nO = circumcenter(A, B, C)\nk = circle(A, B, C)\nI = incenter(A, B, C)\nF = foot(C, line(A, B))\nR = rotate(B, A, 90)\nT = divide(A, B, 1/3)\nX, Y = meet(k, line(C, M))\nV = invert(B, circle(A, 3))`).place();
    eq(at.get('M'), [3, 0]);
    for (const p of ['A', 'B', 'C', 'X', 'Y']) near(dist(at.get('O'), at.get(p)), at.get('k').r, 1e-9, p);
    check(dist(at.get('X'), at.get('Y')) > 1, 'two points');
    near(at.get('F')[0], 1.5, 1e-12); near(at.get('R')[1], 6, 1e-12); near(at.get('T')[0], 2, 1e-12); near(at.get('V')[0], 1.5, 1e-12);
    const [a, b, c] = [dist(at.get('B'), at.get('C')), dist(at.get('A'), at.get('C')), 6];
    near(at.get('I')[1], 12 * 2 / (a + b + c) / 1, 1e-9, 'the radius of the incircle is twice the area over the way round');
});

test('a second common point is the other one, and tangents touch', () => {
    const g = geometry(`${TRIANGLE}k = circle(A, B, C)\nl = line(A, midpoint(B, C))\nD = meet(k, l)\nP = point(9, 5)\ns, t = tangents(P, k)`), at = g.place();
    check(dist(at.get('D'), at.get('A')) > 1, 'not A again');
    for (const n of ['s', 't']) { const l = at.get(n), k = at.get('k'); near(Math.abs(l.a * k.o[0] + l.b * k.o[1] + l.c), k.r, 1e-9, n); }
    const both = geometry(`${TRIANGLE}k = circle(A, B, C)\nX, Y = meet(k, line(C, midpoint(A, B)))\nclaim same(Y, C)\nclaim on(X, k)`), where = both.place();
    check(dist(where.get('X'), where.get('C')) > 1 && dist(where.get('Y'), where.get('C')) < 1e-12, 'the other one first, then the known one');
    eq(proveAll(both).map((c) => c.verdict), ['true', 'true']);
});

test('mistakes say where', () => {
    throws(() => geometry('A = point(0, 0)\nM = midpoint(A, B)'), /no B before this \(line 2\)/);
    throws(() => geometry('A = point(0)'), /takes a number, a number/);
    throws(() => geometry('A = dot(0, 0)'), /no construction "dot"/);
    throws(() => geometry('A = point(0, 0)\nA = point(1, 1)'), /there already/);
    throws(() => geometry(`${TRIANGLE}claim collinear(A, B)`), /line 4/);
    throws(() => geometry(`${TRIANGLE}claim |A B|`), /no relation/);
    throws(() => geometry('what is this'), /no step/);
});

test('moving', () => {
    const text = '# a remark\nA = point(0, 0)   # here\nk = circle(A, 3)\nP = on(k, 90)\nB = point(1/2, 2)  // there', g = geometry(text);
    check(g.move('P', [10, 0]), 'moved');
    const p = g.place().get('P');
    near(p[0], 3, 1e-9); near(p[1], 0, 1e-9);
    g.move('A', [1.005, 2]);
    eq(withNumbers(text, g, 1), '# a remark\nA = point(1, 2)   # here\nk = circle(A, 3)\nP = on(k, 0)\nB = point(0.5, 2)  // there');
    throws(() => { const h = geometry(`${TRIANGLE}M = midpoint(A, B)`); h.move('M', [0, 0]); }, /follows from/);
    const t = geometry('A = point(0, 0)\nk = circle(A, 3)\nP = on(k, turn)', { turn: 180 });
    near(t.place().get('P')[0], -3, 1e-9);
    throws(() => t.move('P', [1, 1]), /elsewhere/);
});

test('what is given is kept', () => {
    const g = geometry('A = point(0, 0)\nB = point(4, 0)\nC = point(1, 3)\ngiven |A C| = |B C|');
    const same = () => { const at = g.place(); near(dist(at.get('A'), at.get('C')), dist(at.get('B'), at.get('C')), 1e-8); };
    same();
    check(g.move('C', [3, 5]), 'it moves');
    same();
    near(g.place().get('C')[1], 5, 1e-9, 'the one that is held stays under the hand');
});

test('text there and back, and by code', () => {
    const g = geometry(`${TRIANGLE}k = circle(A, B, C)\nX, Y = meet(k, line(C, midpoint(A, B)))\nclaim on(X, k)\nplain k`);
    const back = Construction.read(g.toString());
    eq(back.items.map((i) => [i.name, i.kind, i.args]), g.items.map((i) => [i.name, i.kind, i.args]));
    const c = new Construction();
    c.point(0, 0); c.point(4, 0);
    eq([c.midpoint('p_1', 'p_2'), c.add('line', ['p_1', 'p_2'], 'l')], ['p_3', 'l']);
    eq(prove(c, 'on(p_3, l)').verdict, 'true');
});

test('loci', () => {
    const g = geometry('O = point(0, 0)\nR = point(4, 0)\nk = circle(O, R)\nF = point(2, 0)\nP = on(k, 40)\nm = mediator(F, P)\nX = meet(m, line(O, P))\nM = midpoint(F, P)\np = locus(X, P)\nq = locus(M, P)');
    eq(shapeOf(g.trace('X', 'P').flat()).kind, 'ellipse');
    eq(shapeOf(g.trace('M', 'P').flat()).kind, 'circle');
    const h = geometry('A = point(0, 0)\nB = point(4, 0)\nd = line(A, B)\nF = point(1, 2)\nP = on(d, 0.3)\nX = meet(mediator(F, P), perpendicular(P, d))\np = locus(X, P)');
    eq(shapeOf(h.trace('X', 'P').flat()).kind, 'parabola');
    check(/looks like an ellipse/.test(describe(g)), describe(g));
    throws(() => g.trace('X', 'F'), /on a line or circle/);
});

// ---- Theorems ----

holds('the line of Euler', `${TRIANGLE}G = centroid(A, B, C)\nH = orthocenter(A, B, C)\nO = circumcenter(A, B, C)\nclaim collinear(G, H, O)\nclaim |G H| = 2 |G O|`);
holds('the circle of nine points', `${TRIANGLE}D = midpoint(B, C)\nE = midpoint(C, A)\nF = midpoint(A, B)\nP = foot(A, line(B, C))\nQ = foot(B, line(C, A))\nR = foot(C, line(A, B))\nclaim concyclic(D, E, F, P, Q, R)`);
holds('Thales, and the angle over a chord', 'O = point(0, 0)\nA = point(4, 0)\nk = circle(O, A)\nB = reflect(A, O)\nP = on(k, 70)\nQ = on(k, 130)\nclaim perpendicular(line(A, P), line(P, B))\nclaim angle(A, O, P) = 2 angle(A, B, P)\nclaim |A P|^2 + |P B|^2 = |A B|^2');
holds('Simson', `${TRIANGLE}k = circle(A, B, C)\nP = on(k, 250)\nclaim collinear(foot(P, line(A, B)), foot(P, line(B, C)), foot(P, line(C, A)))`);
holds('Pappus', 'A = point(0, 0)\nC = point(6, 0)\nl = line(A, C)\nB = on(l, 0.4)\nD = point(0, 4)\nF = point(7, 6)\nm = line(D, F)\nE = on(m, 0.5)\nX = meet(line(A, E), line(D, B))\nY = meet(line(A, F), line(D, C))\nZ = meet(line(B, F), line(E, C))\nclaim collinear(X, Y, Z)');
holds('the middles of four sides', 'A = point(0, 0)\nB = point(5, 1)\nC = point(6, 5)\nD = point(1, 4)\nP = midpoint(A, B)\nQ = midpoint(B, C)\nR = midpoint(C, D)\nS = midpoint(D, A)\nclaim parallel(line(P, Q), line(R, S))\nclaim |P Q| = |R S|\nclaim same(midpoint(P, R), midpoint(Q, S))');
holds('halves of the angles meet', `${TRIANGLE}a = bisector(B, A, C)\nb = bisector(A, B, C)\nc = bisector(B, C, A)\nclaim concurrent(a, b, c)`);
holds('an equal-sided triangle by the compass', 'A = point(0, 0)\nB = point(4, 0)\nC, D = meet(circle(A, B), circle(B, A))\nclaim |A B| = |A C|\nclaim |A C| = |B C|\nclaim angle(B, A, C) = 60');
holds('Napoleon', 'A = point(0, 0)\nB = point(6, 0)\nC = point(1.5, 4)\nP = rotate(B, A, 60)\nQ = rotate(C, B, 60)\nR = rotate(A, C, 60)\nX = centroid(A, B, P)\nY = centroid(B, C, Q)\nZ = centroid(C, A, R)\nclaim |X Y| = |Y Z|');
holds('Varignon in areas', `${TRIANGLE}M = midpoint(B, C)\nclaim area(A, B, M) = area(A, M, C)\nclaim 2 area(A, B, M) = area(A, B, C)`);
holds('from what is given', 'A = point(0, 0)\nB = point(4, 0)\nC = point(2, 3)\nM = midpoint(A, B)\ngiven |A C| = |B C|\nclaim perpendicular(line(C, M), line(A, B))');

test('what is false has a counterexample', () => {
    const g = geometry(`${TRIANGLE}H = orthocenter(A, B, C)\nI = incenter(A, B, C)\nclaim |A B| = |A C|\nclaim collinear(A, H, I)`);
    for (const c of proveAll(g)) {
        eq(c.verdict, 'false', c.text);
        const at = g.place(c.counterexample.numbers), off = g.claims.find((k) => k.text === c.text).relation.off(at);
        check(Math.max(...off.map(Math.abs)) > 1e-6, `${c.text} fails there`);
        check(/A = \(/.test(c.how), c.how);
    }
    // True as it stands, and only as it stands.
    const lucky = geometry('A = point(0, 0)\nB = point(4, 0)\nC = point(2, 3)\nclaim |A C| = |B C|');
    eq(proveAll(lucky)[0].verdict, 'false');
});

test('what cannot be decided says so', () => {
    const g = geometry(`${TRIANGLE}D = rotate(B, A, 20)\nclaim |A D| = |A B|`), [c] = proveAll(g);
    eq(c.verdict, 'not decided');
    check(/20 degrees/.test(c.how), c.how);
    // Four on one line are on no circle.
    eq(prove(geometry('A = point(0, 0)\nB = point(4, 0)\nl = line(A, B)\nC = on(l, 0.3)\nD = on(l, 0.7)'), 'concyclic(A, B, C, D)').verdict, 'not decided');
});

test('the proof can be read', () => {
    const [c] = proveAll(geometry(`${TRIANGLE}M = midpoint(A, B)\nN = midpoint(A, C)\nclaim parallel(line(M, N), line(B, C))`)), steps = c.steps();
    check(steps.length >= 3 && steps.every((s) => s.tex && s.why), JSON.stringify(steps));
    check(/u_/.test(steps[0].tex), steps[0].tex);
    eq(steps[steps.length - 1].check.status, 'proved');
});

test('a worker comes to the same verdicts', () => {
    const text = `${TRIANGLE}G = centroid(A, B, C)\nH = orthocenter(A, B, C)\nO = circumcenter(A, B, C)\nclaim collinear(G, H, O)\nclaim |A B| = |A C|`, g = geometry(text), got = verdicts(g);
    eq(got.claims.map((c) => c.verdict), ['checking', 'checking']);
    waitFor(() => got.claims.every((c) => c.verdict !== 'checking'), 'the worker', 30000);
    eq(got.claims.map((c) => [c.verdict, c.how]), proveAll(g).map((c) => [c.verdict, c.how]));
    check(got.claims[0].steps().length > 2, 'with its steps');
    g.move('C', [3, 5]);
    check(verdicts(g) === got, 'a move asks nothing again');
});

test('relations are found', () => {
    const texts = discover(geometry(`${TRIANGLE}G = centroid(A, B, C)\nH = orthocenter(A, B, C)\nO = circumcenter(A, B, C)`));
    check(texts.some((c) => /collinear\(G, H, O\)/.test(c.text) && c.verdict === 'true'), texts.map((c) => c.text).join('; '));
    check(texts.every((c) => c.verdict !== 'false'), 'nothing false is offered');
});

// ---- The drawing ----

test('names keep clear of lines', () => {
    const figures = [`${TRIANGLE}t = polygon(A, B, C)\nk = circle(A, B, C)\nG = centroid(A, B, C)\nH = orthocenter(A, B, C)\nO = circumcenter(A, B, C)\ne = line(H, O)`,
        `${TRIANGLE}t = polygon(A, B, C)\nD = midpoint(B, C)\nE = midpoint(C, A)\nF = midpoint(A, B)\nk = circle(D, E, F)\nP = foot(A, line(B, C))\nQ = foot(B, line(C, A))\nR = foot(C, line(A, B))`];
    for (const text of figures) { const f = faults(layout(geometry(text), { width: 520, height: 400 })); eq([f.stacked, f.outside], [0, 0], text); check(f.crossed < 30, `${f.crossed} pixels of line run through names`); }
    const svg = toSVG(layout(geometry(figures[0])), 'A < B');
    check(/^<svg/.test(svg) && /A &lt; B/.test(svg) && !/NaN|undefined/.test(svg), svg.slice(0, 300));
});

test('a point is dragged', () => {
    const style = document.createElement('style');
    style.textContent = GEOMETRY_CSS;
    document.head.append(style);
    const moved = [], view = new GeometryView({ g: geometry(`${TRIANGLE}t = polygon(A, B, C)\nM = midpoint(B, C)\nshow |A M|\nclaim |A B| = |A C|`), onMove: (name) => moved.push(name) });
    document.body.append(view.element);
    frames(2);
    const at = (name) => { const r = view.canvas.getBoundingClientRect(), [x, y] = toPixels(view.window, view.g.place().get(name)); return [r.left + x * r.width / view.width, r.top + y * r.height / view.height]; };
    const [x, y] = at('C'), before = view.said.textContent;
    mouseMove(x, y); mouseDown(x, y);
    mouseMove(x + 30, y + 20);
    mouseUp(x + 30, y + 20);
    frames(1);
    const [u, v] = at('C');
    near(u - x, 30, 1.5); near(v - y, 20, 1.5);
    check(moved.includes('C') && view.said.textContent !== before, 'it was heard, and the measure followed');
    press('ArrowLeft');
    check(at('C')[0] < u - 3, 'the arrows move it');
    waitFor(() => view.settled, 'the worker', 30000);
    eq(view.claims[0].verdict, 'false');
    const button = view.said.querySelector('button');
    button.click();
    check(view.shown && view.said.querySelector('button').textContent === 'back', 'the counterexample is shown');
    view.element.remove(); style.remove();
});

done('geometry');
