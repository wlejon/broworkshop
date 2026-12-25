// The examples run and are sound; a dragged dimension changes its number in the text;
// a face finds its line; measuring, the section, the drawing and the files.
//
// Run: bash scripts/validate.sh --tests apps/cad
import { check, clickOn, done, eq, frames, near, setValue, shot, test, waitFor } from "/lib/kit/test.js";
import { EXAMPLES } from "/app/examples.js";
import { dimsOf } from "/app/dims.js";
import { deeds, sizesOf, withStep, words, SHAPES } from "/app/edit.js";
import { between, describe } from "/app/measure.js";
import { calls, instrumented, lever, tokens, written } from "/app/source.js";
import { Run } from "/app/trace.js";

const fs = require('fs'), os = require('os'), path = require('path');
const app = globalThis.__cad, { editor, view } = app;
const saved = JSON.stringify(localStorage.getItem('cad.v1'));
const lineWith = (text) => editor.value.split('\n').findIndex((l) => l.includes(text));
const load = (code) => { app.start(code); frames(3); check(!app.error, app.error); };
const page = (p) => { const r = view.canvas.getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; };
const dragFrom = ([x, y], dx, dy) => { mouseMove(x, y); mouseDown(x, y, 0); for (let i = 1; i <= 5; i++) { mouseMove(x + dx * i / 5, y + dy * i / 5); frames(1); } mouseUp(x + dx, y + dy, 0); frames(3); };

test('the calls of a program, past strings, comments and patterns', () => {
    const code = "// cad.box(1)\nconst t = 'cad.box(2)', r = /cad.box\\(/;\nconst s = cad.box(10, 20,\n  30).move(1, 2, 3);\nreturn s;";
    eq(calls(code).map((c) => [c.name, c.line, c.args.length]), [['box', 2, 3], ['move', 3, 3]]);
    check(instrumented(code).split('\n').length === code.split('\n').length, 'lines stay lines');
});

test('the number that an argument comes from', () => {
    const code = "const w = 80, d = -3; const p = { eye: 8 }; f.box(w / 2, 5, 2 * w - 1, -w, d + 1.5, p.eye, w * d)";
    const list = tokens(code), [c] = calls(code, list), of = (i) => { const l = lever(code, list, c.args[i]); return l && [code.slice(l.from, l.to), l.k, l.c]; };
    eq(of(0), ['80', 0.5, 0]);
    eq(of(1), ['5', 1, 0]);
    eq(of(2), null, 'two steps are too many');
    eq(of(3), ['80', -1, 0]);
    eq(of(4), ['-3', 1, 1.5]);
    eq(of(5), ['8', 1, 0]);
    eq(of(6), null, 'a product of two names');
    eq([written(12.3456, 0.05), written(0.30000000000000004, 0.1), written(7, 5)], ['12.35', '0.3', '5']);
});

test('four holes on one x and one y have each of them once', () => {
    const mount = dimsOf(new Run(EXAMPLES.find((e) => e.id === 'bracket').code)).filter((d) => /\.at\./.test(d.key)).map((d) => d.value);
    eq(mount, [-32, -17, 32, 17]);
});

for (const ex of EXAMPLES) test(`${ex.id}: sound, with dimensions that can be dragged, each face with its line`, () => {
    const run = new Run(ex.code);
    check(!run.error, run.error);
    for (const p of run.parts) { const c = p.solid.check(); check(c.ok, `${p.name}: ${c.problems.join('; ')}`); }
    const dims = dimsOf(run);
    check(dims.filter((d) => d.lever).length >= 4, `${dims.length} dimensions: ${dims.map((d) => d.key).join(', ')}`);
    for (const d of dims) check([...d.a, ...d.b, d.per].every(Number.isFinite), `${d.key} has no place`);
    const { solid } = run.parts[0], lost = solid.faces().filter((f) => run.maker(solid, f.id) < 0);
    check(!lost.length, `no line for ${lost.map((f) => `${f.type} ${f.tags}`).join(', ')}`);
});

test('steps put on a hollowed box by hand stay on their faces and edges at any size', () => {
    let code = SHAPES[0][1];
    const solid = () => new Run(code).value, deed = (item, title) => { const s = solid(), d = deeds(s, item(s)).find((x) => x.title === title); ({ code } = withStep(code, d.name, d.sizes(1), d.make)); };
    const face = (looks) => (s) => { const data = s.face(looks); return { kind: 'face', data, point: data.center }; };
    deed(face('>z'), 'Hollow out');
    deed(face('<y'), 'Hole');
    deed((s) => { const [data] = s.edges({ near: [30, -20, 10] }); return { kind: 'edge', data, point: data.mid }; }, 'Round');
    check(!/near/.test(code), code);
    // The hole is in the wall it was put in, and not in the one behind it, also when the walls are made thicker.
    for (const wall of ['wall = 6', 'wall = 2']) eq(new Run(code.replace(/wall = [\d.]+/, wall)).value.faces({ type: 'cylinder', axis: 'y', inward: true }).length, 1, wall);
    for (const [w, d, high] of [[60, 40, 20], [140, 40, 20], [60, 130, 70], [35, 30, 60]]) {
        const run = new Run(code.replace('width = 60, depth = 40, height = 20', `width = ${w}, depth = ${d}, height = ${high}`)), s = run.value;
        check(!run.error && s.check().ok, run.error || 'sound');
        const [corner] = s.faces({ type: 'cylinder', axis: 'z', inward: false }), [hole] = s.faces({ type: 'cylinder', axis: 'y', inward: true });
        check(corner && Math.abs(corner.origin[0] - (w / 2 - corner.radius)) < 1e-6 && Math.abs(corner.origin[1] + (d / 2 - corner.radius)) < 1e-6, `${w} x ${d} x ${high}: the round is at its corner`);
        check(hole && Math.abs(hole.origin[0]) < 1e-6 && Math.abs(hole.origin[2] - high / 2) < 1e-6, `${w} x ${d} x ${high}: the hole is in the middle of its wall`);
    }
});

test('a call that is as it was is not made again', () => {
    const code = 'return cad.box(10, 10, 10).add(cad.cylinder(2, 20))';
    const a = new Run(code).parts[0].solid, b = new Run(code).parts[0].solid;
    check(a === b, 'the same solid');
});

test('dragging a dimension changes its number, as one step to undo', () => {
    load('const wide = 40;\nreturn cad.box(wide, 30, 20);\n');
    editor.select(editor.doc.pos(0, 0));
    app.view.look('front');
    frames(3);
    const dim = view.dims.find((d) => d.key.endsWith(':0'));
    check(dim && dim.lever && dim.at, 'the width is shown for the line of its constant');
    const before = editor.value, px = 1 / view.pixel;
    dragFrom(page(dim.at.b), 5 * px, 0);
    waitFor(() => app.run.code === editor.value, 'the part to follow');
    const wide = Number(/wide = ([\d.]+)/.exec(editor.value)[1]);
    near(wide, 50, 1, 'both ends move, so the width grows by twice the way');
    near(app.run.parts[0].solid.bounds.size[0], wide, 1e-6);
    editor.undo();
    eq(editor.value, before);
    app.go();
});

test('a click on a face goes to the line that made it', () => {
    load(EXAMPLES[0].code);
    view.look('top');
    frames(3);
    const face = app.run.parts[0].solid.face('plate:top');
    const spot = view.place([30, 0, face.center[2]]);
    click(...page(spot), 0);
    frames(2);
    eq(view.picked.map((p) => p.data.tags), [['plate:top']]);
    eq(app.line, lineWith('const plate'));
    check(/^Flat face/.test(document.querySelector('#side h2').textContent) && document.querySelector('.deeds button'), 'it says what was picked, and what can be done with it');
    app.view.look('iso');
    frames(3);
    shot('bracket');
});

test('a program that fails says where, and the part stays', () => {
    load(EXAMPLES[0].code);
    const { run } = app;
    editor.value = editor.value.replace("}, 4);", "}, 400);");
    waitFor(() => app.error, 'the failure');
    check(app.run === run, 'the last part stays');
    check(editor.marks.get('problems')[0].from === editor.doc.lineStart(lineWith('400')), 'the line is marked');
});

test('between faces, edges and axes', () => {
    const s = bro.cad.box(40, 30, 20).hole({ diameter: 6, at: [10, 0] });
    const face = (q) => { const data = s.face(q); return { kind: 'face', data, point: data.center }; }, edge = (q) => { const data = s.edges(q)[0]; return { kind: 'edge', data, point: data.mid }; };
    near(between(face('>x'), face('<x')).value, 40, 1e-9);
    near(between(face('>x'), face('>z')).value, 90, 1e-9);
    near(between(face({ type: 'cylinder' }), face('>x')).value, 10, 1e-6);
    near(between(edge('|z'), face({ type: 'cylinder' })).value, Math.hypot(edge('|z').data.start[0] - 10, 15), 1e-6);
    check(describe(face({ type: 'cylinder' })).startsWith('Hole ⌀6'), describe(face({ type: 'cylinder' })));
});

test('sizes of a program, and a step more in it', () => {
    const code = "const a = 5, list = [1, 2], deepWall = 2.5; // so\nlet b = 3;\nconst c = a * 2;\nreturn cad.box(a, a, c);\n";
    eq(sizesOf(code).map((l) => l.sizes.map((s) => [words(s.name), code.slice(s.from, s.to)])), [[['A', '5'], ['Deep wall', '2.5']]]);
    const next = withStep(code, 'hole', [['', 2]], (p, [d]) => `${p}.hole({ diameter: ${d} })`);
    check(/let part = cad\.box\(a, a, c\);\n\nconst hole = 2;\npart = part\.hole\(\{ diameter: hole \}\);\n\nreturn part;\n$/.test(next.code), next.code);
    eq(withStep(next.code, 'hole', [['', 2]], (p) => p).names, ['hole2']);
    eq(withStep('cad.box(1, 1, 1)', 'hole', [], (p) => p), null);
});

for (const [title, code] of SHAPES) test(`${title}: all that can be done by hand gives a sound part`, () => {
    const { value: solid } = new Run(code), top = solid.face('>z'), edge = solid.edges({ of: '>z' }).sort((a, b) => b.length - a.length)[0];
    // Off the middle, where the tube has its hole.
    const spot = title === 'Tube' ? [17.5, 0, top.center[2]] : top.center;
    for (const item of [{ kind: 'face', data: top, point: spot }, { kind: 'edge', data: edge, point: edge.mid }]) for (const d of deeds(solid, item)) {
        if (title === 'Tube' && d.title === 'Hollow out') continue;
        const some = [1, 0.5, 0.25, 0.1].map((k) => new Run(withStep(code, d.name, d.sizes(k), d.make).code)).find((run) => !run.error && run.value.check().ok);
        check(some && Math.abs(some.value.volume - solid.volume) > 1e-3, `${d.title} does nothing`);
    }
});

test('a hole by hand: a click on a face, a button, a size, and back', () => {
    load(SHAPES[0][1]);
    view.look('top');
    frames(3);
    click(...page(view.place([10, 5, 20])), 0);
    frames(2);
    clickOn([...document.querySelectorAll('.deeds button')].find((b) => b.textContent === 'Hole'));
    frames(3);
    check(/holeX = 10, holeY = 5;/.test(editor.value) && !app.error, editor.value);
    eq(document.activeElement.getAttribute('aria-label'), 'Hole', 'its size can be typed');
    textInput('12');
    waitFor(() => app.run.code === editor.value, 'the part to follow');
    near(app.run.value.volume, 48000 - Math.PI * 36 * 20, 1);
    while (editor.doc.dirty) clickOn('#undo');
    eq(editor.value, SHAPES[0][1], 'as it was');
});

test('a section, its slider, and the drawing', () => {
    load(EXAMPLES[1].code);
    app.section(1);
    frames(2);
    check(view.shown[0].cuts.size > 0, 'cut faces');
    near(view.shown[0].drawn.bounds.min[1], 0, 1e-6, 'cut in the middle');
    setValue('#cut-at', 0.25);
    waitFor(() => view.shown[0].drawn.bounds.min[1] < -1, 'the cut to move');
    shot('section');
    app.section(-1);
    frames(2);
    check(view.shown[0].drawn === app.run.parts[0].solid, 'whole again');
    clickOn('#sheet');
    check(document.querySelector('#paper svg'), 'a drawing');
    frames(2);
    shot('drawing');
    clickOn('#sheet');
});

test('undo from a field, and past an opening', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bro-cad-')), one = path.join(dir, 'one.js'), two = path.join(dir, 'two.js');
    const key = (k) => { keyDown(k, { ctrlKey: true }); keyUp(k, { ctrlKey: true }); frames(2); };
    try {
        fs.writeFileSync(one, SHAPES[0][1]);
        fs.writeFileSync(two, 'return 3;');
        app.load(one);
        const input = document.querySelector('#side input'), was = input.value;
        clickOn(input); textInput('33');
        waitFor(() => app.run.code === editor.value, 'the part to follow');
        key('z');
        eq([editor.value, input.value], [SHAPES[0][1], was], 'the size as it was');
        app.load(two);
        check(app.error && !app.run && !view.shown.length, 'nothing of the part before is shown');
        key('z');
        eq([app.file, editor.value, view.shown.length], [one, SHAPES[0][1], 1], 'the part before, in its own file');
        key('y');
        eq([app.file, editor.value], [two, 'return 3;']);
        key('z');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('files', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bro-cad-'));
    try {
        for (const as of ['step', 'stl', '3mf', 'gcode', 'pdf']) {
            const file = path.join(dir, 'part.' + as);
            app.exportTo(file, as);
            check(fs.existsSync(file) && fs.statSync(file).size > 500, `${as}: ${document.querySelector('#note').textContent}`);
        }
        const { parts } = bro.cad.read(path.join(dir, 'part.step'));
        near(parts[0].solid.volume, app.run.parts[0].solid.volume, 1e-3 * parts[0].solid.volume);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const start = (id) => { load(EXAMPLES.find((e) => e.id === id).code); return app.run.value; };

test('the tray folds, and is cut from its flat pattern', () => {
    const p = start('tray'), c = p.check();
    check(c.ok, c.problems.join('; '));
    [140, 90, 30].forEach((v, k) => near(p.solid.bounds.size[k], v, 1e-6));
    eq(app.kinds.map(([as]) => as), ['pdf', 'step', 'stl', '3mf', 'dxf']);
    clickOn('#fold');
    check(/Flat [\d.]+ × [\d.]+ mm/.test(document.querySelector('#said').textContent), document.querySelector('#note').textContent);
    setValue('#motion-at', 40);
    eq(document.querySelector('#motion-says').textContent, '67 %');
    frames(3);
    shot('folding');
    clickOn('#fold');
    check(!app.machine.busy && document.querySelector('#motion').hidden, 'and is whole again');
    const file = path.join(os.tmpdir(), `bro-tray-${Date.now()}.dxf`);
    try {
        app.exportTo(file, 'dxf');
        const { layers } = bro.cad.readOutlines(file);
        near(bro.cad.extrude(layers.CUT, 1.5).volume, p.flat().area * 1.5, 0.05);
    } finally { fs.rmSync(file, { force: true }); }
    clickOn('#sheet');
    check(/deduction/.test(document.querySelector('#paper').textContent), document.querySelector('#paper').textContent);
    frames(2);
    shot('pattern');
    clickOn('#sheet');
});

test('a flange\'s height is dragged like any other number', () => {
    start('tray');
    editor.select(editor.doc.pos(lineWith("flange('back:end'"), 0));
    frames(3);
    const dim = view.dims.find((d) => d.key.endsWith(':1.height'));
    check(dim && dim.lever, 'the height of the lip');
    near(Math.hypot(...dim.a.map((v, k) => v - dim.b[k])), 12, 1e-6);
});

test('the hook is laid bead by bead', () => {
    start('hook');
    clickOn('#print');
    waitFor(() => app.machine.printed, 'the beads', 60000);
    const { printed } = app.machine;
    check(printed, document.querySelector('#note').textContent);
    check(/g of PETG/.test(document.querySelector('#said').textContent), document.querySelector('#said').textContent);
    near(printed.solid.bounds.size[2], 18, 1e-6, 'on its side: its layers along the load');
    setValue('#motion-at', Math.floor(printed.layers / 2));
    frames(3);
    shot('printing');
    clickOn('#print');
    check(!app.machine.busy, 'and is a part again');
});

test('the press runs, clear of itself, and says its torque', () => {
    const m = start('press'), run = m.motion(), crank = run.effort('crank'), ram = run.curve('ram');
    eq(run.stuck, null);
    near(Math.min(...ram.map((r) => r.value)), -40, 1e-3, 'twice the throw');
    check(crank.peak.effort > 30000 && crank.peak.effort < 80000 && crank.peak.value > 120 && crank.peak.value < 180, `${crank.peak.effort} N mm at ${crank.peak.value}`);
    eq(m.motion({ steps: 24 }).clashes({ volume: 1 }).map((h) => [h.a, h.b]), []);
    clickOn('#run');
    waitFor(() => app.machine.frame > 5, 'the machine to run');
    check(/N m at most/.test(document.querySelector('#said').textContent), 'it says what it needs');
    clickOn('#play');
    app.machine.show(18);
    frames(2);
    shot('press');
    clickOn('#run');
    check(document.querySelector('#motion').hidden, 'and stops');
});

test('the gearbox turns at both speeds', () => {
    const m = start('gearbox'), at = (v) => new Run(EXAMPLES.find((e) => e.id === 'gearbox').code.replace('speed = 1;', `speed = ${v};`)).value;
    for (const [v, ratio] of [[1, 0.5], [2, 1]]) {
        const run = at(v).motion({ to: 0.1, steps: 6 }), out = run.curve('output');
        near(out[6].value, -36 * ratio, 1e-5);
        near(run.effort('input').mean, 5000 * ratio, 5);
        eq(run.clashes({ volume: 1 }).map((h) => [h.a, h.b, h.worst.volume]), []);
    }
    check(m.parts.size === 12, 'all its parts');
    frames(2);
    shot('gearbox');
});

test('the bracket folds, and its arm holds', () => {
    const m = start('folding'), run = m.motion();
    near(run.curve('fold').at(-1).value, 90, 1e-6);
    check(run.pose(36, 'arm').q && m.solid('arm', run.frame(36).state).bounds.max[2] > 140, 'up at the wall');
    eq(run.clashes({ volume: 1 }).map((h) => [h.a, h.b]), []);
    clickOn('#strain');
    waitFor(() => app.machine.study, 'the study', 60000);
    const { study } = app.machine;
    check(study, document.querySelector('#note').textContent);
    check(study.safety > 1.5 && study.safety < 30, study.describe());
    near(study.reactions.reduce((s, r) => s + r.force[2], 0), 300, 1, 'the pin carries the load');
    frames(3);
    shot('strength');
    clickOn('#strain');
    clickOn('#sheet');
    check(document.querySelector('#paper svg'), document.querySelector('#paper').textContent);
    frames(2);
    shot('exploded');
    clickOn('#sheet');
});

test('an example is called what it was chosen as, until it is another part', () => {
    const called = () => document.querySelector('#file').textContent;
    const press = EXAMPLES.find((e) => e.id === 'press');
    app.start(press.code, '', press.title);
    eq(called(), 'Crank press');
    app.start(EXAMPLES[0].code);
    eq(called(), 'New part');
    app.back('undo');
    eq(called(), 'Crank press', 'and again when that is undone');
});

const was = JSON.parse(saved);
clearTimeout(app.keeping);
if (was === null) localStorage.removeItem('cad.v1'); else localStorage.setItem('cad.v1', was);
done('apps/cad');
