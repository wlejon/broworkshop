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
// The page opens on what to begin; the tests go on from its first example, which the later ones do not wait for.
check(!desk.now && !desk.busy, 'nothing is made unasked'); clickOn([...document.querySelectorAll('#start .examples button')].find((b) => /^Shelf bracket/.test(b.textContent)));
waitFor(() => desk.now, 'the first part', LONG);
if (/^[7-9]|^\d\d/.test(require('process').env.BRO_TESTS || '')) desk.giveUp();
const reply = () => text('#answer'), title = (sel) => document.querySelector(sel)?.title || '';
/** The row of what was found that begins so, and the menu's row. */
const row = (what) => [...document.querySelectorAll('.k-found')].find((e) => e.textContent.startsWith(what)), entry = (what) => [...document.querySelectorAll('#menu .row')].find((e) => e.textContent.startsWith(what));
/** Writes a sentence into the box and sends it. */
const send = (s) => { typeInto('#words', s); press('Enter'); };
/** Says a sentence as a person does, and waits for what comes of it. */
function tell(s) { send(s); waitFor(() => !desk.busy && !document.querySelector('#note').hidden && reply(), `${s} (${text('#status')})`, LONG); frames(3); timed(); return reply(); }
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
    eq([understand('what if it were aluminium?', now), understand('what about stainless steel', now).do, understand('what if it were 6 mm thick?', now).params.thick, does('what if it had to hold 60 kg?')], [{ do: 'material', material: 'aluminium 6061-T6' }, 'material', 6, 'try']);
    eq(['is it safe?', 'is it strong enough?', 'what is it made of?', 'how big is it?', 'how strong is it?', 'where will it break?', 'describe it'].map((s) => understand(s, now).about), ['holds', 'holds', 'material', 'size', 'safety', 'weakest', 'all']); throws(() => understand('what is the weather?', now), /Not understood: “what is the weather\?”/);
    throws(() => understand('dance', now), /Not understood/); throws(() => understand('make it lighter', null), /no part yet/); throws(() => shapeIn('a shaft for 20 kg'), /turned/);
});
await test('what people say first: sawn timber, feet and pounds, people, more of a measure', () => {
    const b = shapeIn('a shelf bracket for 20 kg, 3 mm steel'), now = { material: 'S235', source: { kind: 'shape', shape: 'bracket', params: b.params, load: b.load } }, shelf = { material: 'pine', source: { kind: 'shape', shape: 'shelf', params: { long: 800, deep: 250, thick: 18 }, load: 200 } }, of = (s, n = shelf) => understand(s, n);
    const wood = of('will a 2x4 hold 100 kg?', null); eq([wood.do, wood.part.shape, wood.part.params, wood.part.material], ['part', 'beam', { long: 1000, wide: 38, high: 89, wall: 0 }, 'pine']); near(wood.part.load, 100 * G, 1e-6); check(/38 by 89/.test(wood.took), wood.took);
    eq(of('how much can a 4x4 post hold?', now).part.params, { long: 700, wide: 89, deep: 89, wall: 0 }); eq(of('how much can a 4x4 post hold?', now).then, { do: 'ask', about: 'safety' });
    eq(shapeIn('a wooden table leg 70 cm tall for 50 kg').params, { long: 700, across: 30, wall: 0 }, 'wood is solid'); eq(shapeIn('a wooden leg 40 by 40 mm').shape, 'square post'); eq(shapeIn('a steel tube 40 by 2 mm, 1 m long').params, { long: 1000, across: 40, wall: 2 });
    const feet = shapeIn('a shelf 3 feet long and 10 inches deep for 40 lb'); eq(feet.params, { long: 914.4, deep: 254, thick: 18 }); near(feet.load, 18.14 * G, 0.01); eq([shapeIn('a 1 m shelf').params.long, shapeIn('a 25 mm shelf').params.thick], [1000, 25]); near(shapeIn('a shelf for books').load, 24 * G, 1e-6);
    eq([of('will it hold a person?').do, Math.round(of('will it hold a person?').amount.force / G), of('Could you make it stronger please?').do], ['try', 100, 'hold']); throws(() => of('will it hold me?'), /How heavy are you/);
    eq(['make it longer', 'make it 5 cm longer', 'twice as long', 'it is too long', 'make it thicker', 'half the thickness', 'make it 10 mm thicker'].map((s) => { const { long, thick } = of(s).params; return [long, thick]; }), [[1000, 18], [850, 18], [1600, 18], [600, 18], [800, 20], [800, 9], [800, 28]]);
    eq([of('how thick should it be?'), of('would oak be better?'), of('make it stonger').do, of('make it of oak').do], [{ do: 'advise', of: 'thick' }, { do: 'compare', material: 'oak' }, 'hold', 'material']);
    // A shape that is not known does not become a load on the part that is there.
    throws(() => of('a trolley for 10 kg'), /Not understood/); throws(() => of('how long can it be?'), /Not understood/); throws(() => of('a table'), /One part at a time/); eq(of('a bracet for 10 kg').part.shape, 'bracket'); eq(of('make it wooden', { material: 'S235', source: { kind: 'shape', shape: 'post', params: { long: 700, across: 30, wall: 2 }, load: 9 } }).params.wall, 0);
});
await test('every shape is one closed piece with faces to hold and load', () => {
    for (const [name, s] of Object.entries(SHAPES)) { const b = s.build(s.params), c = b.solid.check(); check(c.closed && c.lumps === 1, `${name}: ${c.problems.join('; ')}`); check(b.solid.exact, `${name}: ${b.solid.why}`); for (const p of [...b.fix.map((q) => q.on || q), b.on]) check(b.solid.faces(p).length, `${name}: ${JSON.stringify(p)}`); }
    const r = SHAPES.bracket.build({ ...SHAPES.bracket.params, rib: 4 }).solid.check(); check(r.closed && r.lumps === 1, 'with a rib');
});
await test('the bracket that it opens with: its numbers are the library\'s own', () => {
    // In the page there is a GPU and in the Worker none, so the solver is said.
    const f = settled('the first part'), { solid, fix, on } = SHAPES.bracket.build(desk.now.source.params), own = study(solid, { material: 'S235', fix, loads: [{ on, force: [0, 0, -20 * G] }], solver: 'tetrahedra', check: false, buckling: false, ...sizedFor(features(solid)) });
    near(f.safety, own.safety, 1e-3 * own.safety, 'safety'); near(f.displacement.max, own.displacement.max, 1e-3 * own.displacement.max, 'movement');
    // The sheet is 3 mm thick, and that is what is said of it, by its own measure.
    check(!f.ok && f.thicken.length, f.text); check(f.thicken.some((t) => Math.abs(t.thickness - 3) < 0.1) && f.thicken.every((t) => t.thickness > 2.9), JSON.stringify(f.thicken));
    const mend = text('#mending'); check(/Make the plate 3 mm → [\d.]+ mm thick/.test(mend), mend); check(!/bracket:side/.test(text('#side')), text('#side'));
    eq(text('#verdict'), 'Too weak'); near(parseFloat(text('#times')), f.safety, 0.06, 'the number one sees first');
    near(f.reactions.reduce((s, r) => s + r.force[2], 0), 20 * G, 0.1, 'what the screws bear');
    check(!document.querySelector('#under').hidden && look.mode === 'stress', 'the stress is shown'); check(/^Bending/.test(text('#bent')), text('#bent')); check(/weakest place|buckles/.test(row('Weakest spot').title), 'the whole of it when pointed at'); shot('bracket');
});
await test('the bending is drawn as far as is said', () => {
    setValue('#stretch', 0.8); clickOn('#true'); eq(text('#bent'), 'Bending at actual size'); const { surface } = desk.now.study; eq(view.skinOf.by, 1);
    setValue('#stretch', 1); check(view.skinOf.by > 5, `${view.skinOf.by}`); check(text('#bent').includes(String(+view.skinOf.by.toPrecision(3)).slice(0, 2)), text('#bent')); check(view.skinOf.surface === surface, 'the surface that was studied');
    clickOn(row('Bends')); frames(3); eq(look.mode, 'movement'); shot('movement');
});
await test('a face is clicked, held and loaded', () => {
    // From here on with fewer elements than a person gets, as many studies follow.
    desk.quick = { elements: 1500, tries: 6 };
    clickOn('[data-mode="part"]');
    const top = clickFace((g) => g.tags.includes('bracket:side:shelf')); check(!document.querySelector('#ask').hidden, 'it is asked what of it'); eq(view.picked, [top.id]); shot('picked');
    typeInto('#amount', '10'); setValue('#way', 'down'); clickOn('#ask .main');
    const f = settled('10 kg'), [l] = desk.now.loads; eq(desk.now.loads.length, 1); near(l.force[2], -10 * G, 1e-9); check(f.safety > 0, 'a safety');
    const before = desk.at; clickOn('#undo'); eq(desk.at, before - 1); near(desk.now.loads[0].force[2], -20 * G, 1e-6); check(desk.now.study, 'what was found comes back'); clickOn('#redo'); near(desk.now.loads[0].force[2], -10 * G, 1e-9);
});
await test('measures and loads are fields, and what is no number is said', () => {
    const field = (k) => `[data-measure="${k}"]`; typeInto(field('thick'), '6 mm'); press('Enter'); settled('6 mm'); eq(desk.now.source.params.thick, 6);
    typeInto('.entry.load input', '12,5'); press('Enter'); settled('12.5 kg'); near(desk.now.loads[0].force[2], -12.5 * G, 1e-3);
    const { at } = desk; typeInto(field('thick'), 'much'); press('Enter'); frames(3); eq(desk.at, at); check(/Thickness is a number/.test(reply()), reply()); eq(document.querySelector(field('thick')).value, '6');
    typeInto(field('thick'), '3'); press('Enter'); settled('3 mm again');
});
await test('a new part from its measures', () => {
    clickOn('#new'); clickOn(entry('Beam')); typeInto('[data-field="long"]', 'far'); clickOn('#dialog .main'); check(/Length is a number/.test(text('#dialog .says')), text('#dialog .says')); typeInto('[data-field="long"]', '400'); typeInto('[data-field="load"]', '75'); shot('new-beam'); clickOn('#dialog .main');
    waitFor(() => desk.now.source.shape === 'beam', 'the beam', LONG); settled('the beam'); eq(desk.now.source.params, { long: 400, wide: 40, high: 60, wall: 0 }); near(desk.now.source.load, 75 * G, 1e-6); eq(text('#title'), 'Beam'); clickOn('#undo'); eq(desk.now.source.shape, 'bracket');
});
await test('make it hold 40 kg: ways are tried, compared, and the lightest that holds is taken', () => {
    const said = tell('make it hold 40 kg'), { tries, study: f, loads } = desk.now;
    near(loads.reduce((s, l) => s + l.force[2], 0), -40 * G, 1e-6); check(tries.ways.length > 1, said); check(tries.best >= 0, said);
    const good = tries.ways.filter((w) => w.ok && !w.material), best = tries.ways[tries.best]; check(good.every((w) => w.mass >= best.mass), 'the lightest'); check(best.safety >= 2 && f.safety >= 1.8, `${best.safety} and ${f.safety}`); near(f.mass, best.mass, 1e-6);
    check(document.querySelectorAll('#tries ~ table tr.best').length, 'the comparison'); shot('holds-40');
    const file = through(strength.save(path.join(dir, 'held.strength')), 'saved'), { source, holds } = desk.now; through(strength.open(file), 'and opened again'); eq(desk.now.source, source); eq(desk.now.holds.length, holds.length); near(desk.now.study.safety, f.safety, 1e-6 * f.safety, 'the same again');
});
await test('refined until it settles', () => {
    // A stout part, whose elements are as large as is asked.
    tell('a beam 200 mm long, 20 by 30 mm, steel, for 50 kg'); const said = tell('how sure is that?'), { settle } = desk.now; check(settle.rows.length > 1, said); check(settle.rows.every((r, i) => !i || r.size < settle.rows[i - 1].size), 'smaller and smaller'); check(!settle.settled || settle.rows[settle.rows.length - 1].change.stress < 0.03, said); shot('sure');
});
await test('it swings: the first frequency of a beam is the books\'', () => {
    tell('a beam 500 mm long, 30 by 20 mm, steel, for 50 kg'); const said = tell('how does it swing?'), { ring } = desk.now;
    // Resting on its ends, about its weaker axis: (pi / l)^2 / 2 pi * sqrt(E I / rho A), a little less for its shear.
    const f = (Math.PI / 0.5) ** 2 / (2 * Math.PI) * Math.sqrt((210e9 * 0.02 ** 2) / 12 / 7850), first = ring.modes.find((m) => !m.rigid).frequency; near(first / f, 1, 0.04, said);
    check(ring.modes.every((m) => !m.rigid), 'that it could slide along itself is no swinging');
    eq(look.mode, 'ring'); const a = view.phase; frames(20); check(view.phase !== a, 'it moves'); const most = Math.max(...ring.modes[0].move.map(Math.abs)); check(most > 0.8 && most < 1.05, `the greatest move is 1, not ${most}`); shot('swinging');
});
await test('a shelf of wood sags as the books have it, and more over the years', () => {
    const said = tell('a shelf 80 cm long and 25 cm deep for 30 kg'), f = desk.now.study || check(false, said), sag = (E) => (5 * 30 * G * 800 ** 3) / (384 * E * 250 * 18 ** 3 / 12);
    eq(desk.now.source.params, { long: 800, deep: 250, thick: 18 }); eq(desk.now.material, 'pine'); near(f.displacement.max / sag(11000), 1, 0.06, said); check(/after years/.test(text('.finds')), text('.finds')); check(/Rests at/.test(text('#side')), text('#side')); shot('shelf');
    tell('what if it were chipboard'); eq(desk.now.material, 'chipboard'); near(desk.now.study.displacement.max / sag(1600), 1, 0.06, reply());
    tell('make it hold 60 kg'); check(desk.now.study.ok && desk.now.source.params.thick > 18, reply()); shot('shelf-holds');
    // Asked how thick it should be, nothing changes until one says yes; then it holds.
    tell('a shelf 1.5 m long, 12 mm thick, for 60 kg'); const { at } = desk, how = tell('how thick should it be?'); eq(desk.at, at); check(desk.offer && desk.now.source.params.thick === 12, how); tell('yes'); check(desk.now.study.ok && desk.now.source.params.thick > 12, reply()); const other = tell('would oak be better?'); check(/of oak/i.test(other) && desk.now.material === 'pine', other);
    eq(['a shelf bracket for 20 kg', 'an oak board 1 m by 20 cm', 'a plank for 80 kg'].map((s) => shapeIn(s).shape), ['bracket', 'shelf', 'shelf']);
});
await test('a refused sentence is replaced by the next one, though the box is clicked first', () => {
    const box = document.querySelector('#words'), write = (s) => { for (const c of s) textInput(c); frames(2); };
    tell('dance'); check(/Not understood/.test(reply()), reply()); eq(box.value, 'dance');
    clickOn('#words'); write('sing'); eq(box.value, 'sing'); tell('sing');
    // Far enough apart to be two clicks and no double one, which chooses the word.
    clickOn('#words'); advanceTime(1000); clickOn('#words'); write('s'); check(/^s?i?n?g?s?/.test(box.value) && box.value.length === 5, `the second click mends it: ${box.value}`); typeInto('#words', '');
});
await test('a thin leg buckles, as Euler has it', () => {
    const said = tell('a leg 1.2 m long, 20 mm across, 2 mm wall, for 100 kg'), f = desk.now.study || check(false, said), I = Math.PI / 64 * (20 ** 4 - 16 ** 4), euler = (Math.PI ** 2 * 210000 * I) / (4 * 1200 ** 2) / (100 * G);
    near(f.buckling / euler, 1, 0.06, said); check(/buckles/.test(said), said); clickOn('[data-mode="buckle"]'); frames(5); eq(look.mode, 'buckle'); shot('buckling');
});
await test('make it lighter: cuts that hold, and the part can be written', async () => {
    tell('a beam 300 mm long, 20 by 60 mm, aluminium, for 200 kg'); const before = desk.now.study.mass, said = tell('make it lighter'), { tries, study: f } = desk.now;
    check(tries.changes.length, said); check(f.mass < before, `${f.mass} of ${before}`); check(tries.after.safety >= 2, said); near(tries.after.safety, f.safety, 0.2 * f.safety, 'the search ends on what the page then finds');
    const shown = [...document.querySelectorAll('.side tr.best td')].map((e) => e.textContent); check(shown.includes(text('#times')), `one answer: ${shown.join(' ')} and ${text('#times')}`); shot('lighter');
    const file = await strength.save(path.join(dir, 'beam.step')), names = await strength.open(file); eq(names.length, 1); near(desk.now.view.volume, f.mass / 2700e-9, 1e-3 * desk.now.view.volume, 'the same volume again'); check(/Click a face where it is fixed/.test(text('#side')), 'a file says nothing of what holds it');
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
    tell('a lever 120 mm long, 8 mm thick, for 2 kN'); const at = desk.at; send('how sure is that?'); waitFor(() => desk.busy, 'it is at work', 5000); clickOn('#working button'); frames(3); check(!desk.busy && desk.at === at && desk.now.settle === null, 'given up');
    tell('three times over'); eq(desk.now.target, 3); settled('after a new Worker'); press('Escape');
});
await test('an agent sees it, and the report is a PDF', () => {
    const said = through(strength.view(path.join(dir, 'bent.png'), { show: 'stress', from: 'front', by: 20, width: 900 }), 'a picture'); check(/shown 20×/.test(said), said); check(fs.statSync(path.join(dir, 'bent.png')).size > 3000, 'a picture');
    const f = through(strength.report(path.join(dir, 'lever.pdf')), 'the report'), bytes = fs.readFileSync(f); check(bytes.length > 10000 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-', 'a PDF'); check(through(strength.describe(), 'its description').includes('weakest place'), 'words'); check(!document.querySelector('.report'), 'nothing is left on the page');
});
done('strength app');
