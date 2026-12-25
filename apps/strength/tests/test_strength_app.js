// The page as a person uses it: a part in words, faces clicked, what bends and where it gives, ways to hold more, a lighter part,
// refining, frequencies, buckling, files, undo, a report; and `strength`, for agents. Numbers are held against lib/strength
// itself and against the books.
//
// Run: bash scripts/validate.sh apps/strength
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { features, strength as study } from '/lib/strength/index.js';
import { sizedFor } from '/app/work.js';
import { enclosure } from '/lib/enclosure/index.js';
import { amountIn, G, SHAPES, shapeIn } from '/app/shapes.js';
import { readSTL } from '/app/sources.js';
import { understand } from '/app/words.js';

const { desk, view, look } = globalThis.__strength, { strength } = globalThis, LONG = 600000;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-strength-'));
// Run in parts (BRO_TESTS=7-), the first tests do not set this.
if (/^[5-9]|^\d\d/.test(require('process').env.BRO_TESTS || '')) desk.quick = { elements: 1500, tries: 6 };
// And the part that the page opens with is not waited for there.
if (/^[7-9]|^\d\d/.test(require('process').env.BRO_TESTS || '')) { waitFor(() => desk.now, 'the first part', LONG); desk.giveUp(); }
const reply = () => text('#log > div:first-child');
/** Says a sentence as a person does, and waits for what comes of it. */
function tell(s) { typeInto('#words', s); clickOn('#say button'); waitFor(() => !desk.busy && reply().startsWith(s) && document.querySelectorAll('#log > div:first-child p').length > 1, `${s} (${text('#status')})`, LONG); frames(3); timed(); return reply(); }
/** Each study's elements and seconds, for the log. */
let told = null;
function timed() { const f = desk.now && desk.now.study; if (f && f.took && f !== told) { told = f; console.log(`${desk.now.name}: ${f.elements} elements, ${f.took.map((t) => (t / 1000).toFixed(1)).join(' s, with buckling ')} s`); } }
const settled = (what) => { waitFor(() => !desk.busy && desk.now && desk.now.study && !desk.now.study.waits, `${what} (${text('#status')})`, LONG); frames(3); timed(); return desk.now.study; };
/** What a call of `strength` comes to, with frames going on meanwhile: an await alone is ended after 30 s of them. */
function through(call, what) {
    let end = null;
    call.then((value) => { end = { value }; }, (error) => { end = { error }; });
    waitFor(() => end, `${what} (${text('#status')})`, LONG); frames(3); timed();
    if (end.error) throw end.error;
    return end.value;
}
/** Clicks the part where a face is seen. */
function clickFace(want) {
    view.look('iso'); frames(2);
    const { mesh, faces } = desk.now.view, face = faces.find(want);
    check(face, 'there is such a face');
    for (let t = 0; t < mesh.faces.length; t++) if (mesh.faces[t] === face.id) {
        const p = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + mesh.positions[3 * mesh.indices[3 * t + c] + k], 0) / 3), [x, y] = view.pixelOf(p), r = view.canvas.getBoundingClientRect(), hit = view.faceAt(x - r.left, y - r.top);
        if (hit && hit.id === face.id) { click(x, y); frames(2); return face; }
    }
    throw new Error(`${face.label} is not in sight`);
}

await test('sentences are taken apart, or refused', () => {
    const b = shapeIn('a shelf bracket for 20 kg, 3 mm steel'); eq([b.shape, b.params.thick, b.material], ['bracket', 3, 'S235']); near(b.load, 20 * G, 1e-9);
    const m = shapeIn('a beam 1 m long, 40 by 60 mm, aluminium, for 3 t'); eq(m.params, { long: 1000, wide: 40, high: 60, wall: 0 }); eq(m.material, 'aluminium 6061-T6'); near(m.load, 3000 * G, 1e-6);
    eq(shapeIn('a leg 700 mm long, 20 mm across, 1 mm wall, for 300 kg').params, { long: 700, across: 20, wall: 1 }); eq(amountIn('80 Nm').torque, 80000); eq(amountIn('2 kN').force, 2000); eq(shapeIn('a cloud'), null);
    const now = { source: { kind: 'shape', shape: 'bracket', params: b.params } }, does = (t) => understand(t, now).do;
    eq(['make it hold 40 kg', 'it must hold 40 kg', 'will it hold 40 kg?', 'make it lighter', '40 kg down on the top', 'held at the bottom', 'made of aluminium', 'three times over', 'how sure is that?', 'how does it swing?', 'undo', 'how much can it hold?'].map(does), ['hold', 'hold', 'try', 'lighter', 'how', 'how', 'material', 'target', 'settle', 'ring', 'undo', 'ask']);
    eq(understand('make it 5 mm thick', now).params.thick, 5); eq(understand('with a rib', now).params.rib, 3); eq(understand('a force of 500 N down on the beam', now).do, 'how');
    throws(() => understand('dance', now), /Not understood/); throws(() => understand('make it lighter', null), /no part yet/); throws(() => shapeIn('a shaft for 20 kg'), /turned/);
});
await test('every shape is one closed piece with faces to hold and load', () => {
    for (const [name, s] of Object.entries(SHAPES)) { const b = s.build(s.params), c = b.solid.check(); check(c.closed && c.lumps === 1, `${name}: ${c.problems.join('; ')}`); check(b.solid.exact, `${name}: ${b.solid.why}`); for (const p of [...b.fix, b.on]) check(b.solid.faces(p).length, `${name}: ${JSON.stringify(p)}`); }
    const r = SHAPES.bracket.build({ ...SHAPES.bracket.params, rib: 4 }).solid.check(); check(r.closed && r.lumps === 1, 'with a rib');
});
await test('the bracket that it opens with: its numbers are the library\'s own', () => {
    // In the page there is a GPU and in the Worker none, so the solver is said.
    const f = settled('the first part'), { solid, fix, on } = SHAPES.bracket.build(desk.now.source.params), own = study(solid, { material: 'S235', fix, loads: [{ on, force: [0, 0, -20 * G] }], solver: 'tetrahedra', check: false, buckling: false, ...sizedFor(features(solid)) });
    near(f.safety, own.safety, 1e-3 * own.safety, 'safety'); near(f.displacement.max, own.displacement.max, 1e-3 * own.displacement.max, 'movement');
    // The sheet is 3 mm thick, and that is what is said of it, by its own measure.
    check(!f.ok && f.thicken.length, f.text); check(f.thicken.some((t) => Math.abs(t.thickness - 3) < 0.1) && f.thicken.every((t) => t.thickness > 2.9), JSON.stringify(f.thicken));
    const mend = text('#mending'), said = reply(); check(/make the plate 3 mm → [\d.]+ mm thick/.test(mend), mend); check(!/bracket:side/.test(text('#side')), text('#side'));
    check(said.includes('make the plate 3 mm →') && !/weakest place|It moves/.test(said), said);
    near(f.reactions.reduce((s, r) => s + r.force[2], 0), 20 * G, 0.1, 'what the screws bear');
    check(!document.querySelector('#under').hidden && look.mode === 'stress', 'the stress is shown'); check(/Drawn bent .*as far as it bends/.test(text('#bent')), text('#bent')); check(/weakest place|buckles/.test(text('#weakest')), text('#weakest')); shot('bracket');
});
await test('the bending is drawn as far as is said', () => {
    clickOn('#true'); eq(text('#bent'), 'Drawn bent as far as it bends'); const { surface } = desk.now.study; eq(view.skinOf.by, 1);
    setValue('#stretch', 1); check(view.skinOf.by > 5, `${view.skinOf.by}`); check(text('#bent').includes(String(+view.skinOf.by.toPrecision(3)).slice(0, 2)), text('#bent')); check(view.skinOf.surface === surface, 'the surface that was studied');
    clickOn('[data-mode="movement"]'); frames(3); shot('movement');
});
await test('a face is clicked, held and loaded', () => {
    // From here on with fewer elements than a person gets, as many studies follow.
    desk.quick = { elements: 1500, tries: 6 };
    clickOn('[data-mode="part"]');
    const top = clickFace((g) => g.tags.includes('bracket:side:shelf')); check(!document.querySelector('#ask').hidden, 'it is asked what of it'); eq(view.picked, [top.id]); shot('picked');
    typeInto('#amount', '10'); setValue('#way', 'down'); clickOn('#ask > div:last-child button');
    const f = settled('10 kg'), [l] = desk.now.loads; eq(desk.now.loads.length, 1); near(l.force[2], -10 * G, 1e-9); check(f.safety > 0, 'a safety');
    const before = desk.at; clickOn('#undo'); eq(desk.at, before - 1); near(desk.now.loads[0].force[2], -20 * G, 1e-6); check(desk.now.study, 'what was found comes back'); clickOn('#redo'); near(desk.now.loads[0].force[2], -10 * G, 1e-9);
});
await test('make it hold 40 kg: ways are tried, compared, and the lightest that holds is taken', () => {
    const said = tell('make it hold 40 kg'), { tries, study: f, loads } = desk.now;
    near(loads.reduce((s, l) => s + l.force[2], 0), -40 * G, 1e-6); check(tries.ways.length > 1, said); check(tries.best >= 0, said);
    const good = tries.ways.filter((w) => w.ok && !w.material), best = tries.ways[tries.best]; check(good.every((w) => w.mass >= best.mass), 'the lightest'); check(best.safety >= 2 && f.safety >= 1.8, `${best.safety} and ${f.safety}`); near(f.mass, best.mass, 1e-6);
    check(document.querySelectorAll('#tries ~ table tr.best').length, 'the comparison'); shot('holds-40');
});
await test('refined until it settles', () => {
    // A stout part, whose elements are as large as is asked.
    tell('a beam 200 mm long, 20 by 30 mm, steel, for 50 kg'); const said = tell('how sure is that?'), { settle } = desk.now; check(settle.rows.length > 1, said); check(settle.rows.every((r, i) => !i || r.size < settle.rows[i - 1].size), 'smaller and smaller'); check(!settle.settled || settle.rows[settle.rows.length - 1].change.stress < 0.03, said); shot('sure');
});
await test('it swings: the first frequency of a beam is the books\'', () => {
    tell('a beam 500 mm long, 30 by 20 mm, steel, for 50 kg'); const said = tell('how does it swing?'), { ring } = desk.now;
    // Held at both ends, about its weaker axis: (4.730 / l)^2 / 2 pi * sqrt(E I / rho A), a little less for its shear.
    const f = (4.73004 / 0.5) ** 2 / (2 * Math.PI) * Math.sqrt((210e9 * 0.02 ** 2) / 12 / 7850), first = ring.modes.find((m) => !m.rigid).frequency; near(first / f, 1, 0.04, said);
    eq(look.mode, 'ring'); const a = view.phase; frames(20); check(view.phase !== a, 'it moves'); const most = Math.max(...ring.modes[0].move.map(Math.abs)); check(most > 0.8 && most < 1.05, `the greatest move is 1, not ${most}`); shot('swinging');
});
await test('a thin leg buckles, as Euler has it', () => {
    const said = tell('a leg 1.2 m long, 20 mm across, 2 mm wall, for 100 kg'), f = desk.now.study || check(false, said), I = Math.PI / 64 * (20 ** 4 - 16 ** 4), euler = (Math.PI ** 2 * 210000 * I) / (4 * 1200 ** 2) / (100 * G);
    near(f.buckling / euler, 1, 0.06, said); check(/buckles/.test(said), said); clickOn('[data-mode="buckle"]'); frames(5); eq(look.mode, 'buckle'); shot('buckling');
});
await test('make it lighter: cuts that hold, and the part can be written', async () => {
    tell('a beam 300 mm long, 20 by 60 mm, aluminium, for 200 kg'); const before = desk.now.study.mass, said = tell('make it lighter'), { tries, study: f } = desk.now;
    check(tries.changes.length, said); check(f.mass < before, `${f.mass} of ${before}`); check(tries.after.safety >= 2, said); shot('lighter');
    const file = await strength.save(path.join(dir, 'beam.step')), names = await strength.open(file); eq(names.length, 1); near(desk.now.view.volume, f.mass / 2700e-9, 1e-3 * desk.now.view.volume, 'the same volume again'); check(/Nothing holds it yet/.test(text('#side')), 'a file says nothing of what holds it');
    await strength.hold((g) => g.kind === 'flat' && Math.abs(g.normal[0]) > 0.99 && Math.abs(Math.abs(g.center[0]) - 150) < 0.1); const s = await strength.load((g) => g.kind === 'flat' && g.normal[2] > 0.99 && Math.abs(g.center[2] - 60) < 0.1, { force: [0, 0, -200 * G] }); check(s && s.safety > 1, 'it is studied');
});
await test('an STL is studied, and not cut', async () => {
    const file = path.join(dir, 'block.stl'); fs.writeFileSync(file, bro.cad.encode(bro.cad.box(20, 10, 100), 'stl')); eq(readSTL(new Uint8Array(fs.readFileSync(file))).indices.length, 36);
    await strength.open(file); eq(desk.size(), '20 by 10 by 100 mm'); await strength.say('made of steel, held at the bottom'); await strength.say('20 kN up on the top'); near(desk.now.study.displacement.max, 20000 * 100 / (200 * 210000), 0.0006,'a pulled bar');
    let refused = ''; try { await strength.makeLighter(); } catch (e) { refused = e.message; } check(/mesh cannot be cut/.test(refused), refused); try { await strength.say('hold it at the moon'); refused = ''; } catch (e) { refused = e.message; } check(refused, 'a place that is not there is refused');
});
await test('parts of the other libraries', () => {
    desk.quick = { elements: 800, tries: 6 };
    for (const id of strength.samples) { through(strength.sample(id), id); const f = desk.now.study; check(f && f.safety > 0, `${id}: ${text('#status')}`); shot(id); }
    const names = through(strength.take(enclosure('Pico', { name: 'Case', lid: 'snaps' }), { name: 'Case', material: 'PLA' }), 'a case'); eq(names, ['base', 'lid']); check(!document.querySelector('#parts').hidden, 'the parts to choose from'); eq(through(strength.choose(1), 'its lid'), 'lid');
    desk.quick = { elements: 1500, tries: 6 };
});
await test('what is given up leaves the page as it was', () => {
    tell('a lever 120 mm long, 8 mm thick, for 2 kN'); const at = desk.at; typeInto('#words', 'how sure is that?'); clickOn('#say button'); waitFor(() => desk.busy, 'it is at work', 5000); clickOn('#working button'); frames(3); check(!desk.busy && desk.at === at && desk.now.settle === null, 'given up');
    tell('three times over'); eq(desk.now.target, 3); settled('after a new Worker'); press('Escape');
});
await test('an agent sees it, and the report is a PDF', () => {
    const said = through(strength.view(path.join(dir, 'bent.png'), { show: 'stress', from: 'front', by: 20, width: 900 }), 'a picture'); check(/20 times as far/.test(said), said); check(fs.statSync(path.join(dir, 'bent.png')).size > 3000, 'a picture');
    const f = through(strength.report(path.join(dir, 'lever.pdf')), 'the report'), bytes = fs.readFileSync(f); check(bytes.length > 10000 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-', 'a PDF'); check(through(strength.describe(), 'its description').includes('weakest place'), 'words'); check(!document.querySelector('.report'), 'nothing is left on the page');
});
done('strength app');
