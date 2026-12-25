// Painting: a stroke from a pointer, colours mixed, layers, undo, a painting saved, and every painting
// of the gallery made whole. Run: scripts/validate.sh apps/painting
import { check, eq, near, test, done, frames, q, text, clickOn, setValue, press, shot, skip, waitFor, QUICK } from '/lib/kit/test.js';
import { state, openText, onPage, photo } from '/app/main.js';
import { GALLERY } from '/app/gallery/index.js';
import { createPainting } from '/lib/paint/painting.js';
import { looker } from '/lib/paint/look.js';
import { repaint, tryPlan } from '/lib/paint/commission.js';

if (!bro.kernel?.gpu) skip('no GPU for the kernels');
frames(5);
waitFor(() => state.painting && !state.busy, 'a page');
frames(3);

const most = (a, b) => { let m = 0; for (let i = 0; i < a.data.length; i++) m = Math.max(m, Math.abs(a.data[i] - b.data[i])); return m; };
/** Client coordinates of a place on the page. */
const at = (x, y) => { const r = q('#page').getBoundingClientRect(), p = state.painting; return [r.left + x / p.width * r.width, r.top + y / p.height * r.height]; };
/** A drag over the page through these places. */
function drag(points) {
    mouseMove(...at(...points[0])); mouseDown(...at(...points[0])); frames(1);
    for (const p of points.slice(1)) { mouseMove(...at(...p)); frames(1); }
    mouseUp(...at(...points[points.length - 1])); frames(2);
}
const line = (y, n = 12) => Array.from({ length: n }, (_, i) => [200 + i * 60, y + 30 * Math.sin(i / 2)]);

test('a drag paints a stroke where the pointer goes', () => {
    const blank = state.painting.image();
    drag(line(300));
    eq(state.painting.ops.length, 1, 'one stroke');
    const box = state.painting.last;
    check(box[0] < 210 && box[0] > 150 && box[0] + box[2] > 840, 'as long as the drag: ' + box);
    check(most(blank, state.painting.image()) > 40, 'and it shows');
    const [x, y] = onPage({ clientX: at(600, 450)[0], clientY: at(600, 450)[1] });
    check(Math.abs(x - 600) < 0.5 && Math.abs(y - 450) < 0.5, 'page places go there and back');
});

test('a finger\'s pressure is kept', () => {
    const [x, y] = at(300, 600), [u, v] = at(500, 600);
    touchDown(1, x, y, 0.2); frames(1);
    for (let i = 1; i <= 8; i++) { touchMove(1, x + (u - x) * i / 8, y + (v - y) * i / 8, 0.2 + i * 0.08); frames(1); }
    touchUp(1, u, v, 0); frames(2);
    const op = state.painting.ops[state.painting.ops.length - 1], ps = op.line.map((l) => l[2]);
    check(op.live && ps[ps.length - 1] > ps[0] + 0.25, 'pressed harder as it went: ' + ps.slice(0, 3) + ' ... ' + ps.slice(-2));
});

test('undo and redo, by button and by key', () => {
    const full = state.painting.image(), n = state.painting.ops.length;
    clickOn('#undo'); frames(1);
    eq(state.painting.ops.length, n - 1, 'one taken back');
    check(most(full, state.painting.image()) > 20, 'it is gone');
    clickOn('#redo'); frames(1);
    eq(most(full, state.painting.image()), 0, 'and back as it was');
    check(text('#where').startsWith(`${n} stroke`), 'the clock says so: ' + text('#where'));
});

test('a colour is taken from the painting', () => {
    const was = state.painting.ops.length, [x, y] = at(...state.painting.ops[0].line[Math.floor(state.painting.ops[0].line.length / 2)]);
    setValue('#p-ultramarine', 1.2); frames(1);
    clickOn('#dropper'); click(x, y); frames(2);
    check(!state.dropper && state.painting.ops.length === was, 'and nothing is painted');
    check((state.paint.ochre ?? 0) + (state.paint.burntSienna ?? 0) + (state.paint.vermilion ?? 0) > 0.2 && !(state.paint.ultramarine > 0.3), 'it is the stroke\'s: ' + JSON.stringify(state.paint));
});

test('nothing is lost without asking', () => {
    const n = state.painting.ops.length;
    setDialogAnswer(false);
    try {
        press('n', 0x40); frames(3);
        check(!document.querySelector('#dialog') && state.painting.ops.length === n, 'a new page is refused');
        check(!requestClose(), 'and so is closing');
    } finally { setDialogAnswer(true); }
});

test('nearer by the buttons, and the ring is as large as the brush', () => {
    const wide = q('#page').getBoundingClientRect().width;
    mouseMove(...at(600, 450)); frames(1);
    const ring = q('#ring').getBoundingClientRect().width;
    check(!q('#ring').hidden && Math.abs(ring - state.size * wide / state.painting.width) < 3, 'the ring: ' + ring);
    clickOn('#zoom [data-by="1"]'); frames(1);
    check(q('#page').getBoundingClientRect().width > wide * 1.4, 'larger');
    clickOn('#fit'); frames(1);
    near(q('#page').getBoundingClientRect().width, wide, 1, 'and as it was');
});

test('a colour is mixed, and its recipe told', () => {
    setValue('#want', '#4f7a4a'); frames(1);
    check(/sap green|ultramarine|phthalo/.test(text('#recipe')), text('#recipe'));
    check(+q('#p-lemon').value > 0 || +q('#p-sap').value > 0, 'the sliders follow');
    // Leaves, a purple, a pink, a sky: what comes of each is the colour that was chosen.
    for (const want of ['#5d7f3a', '#7a3fa0', '#d86a9a', '#8fb6d8', '#4f7a4a']) {
        setValue('#want', want); frames(1);
        const parts = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), got = parts(q('#want').value);
        check(parts(want).every((v, i) => Math.abs(v - got[i]) < 28), `${want} is mixed as ${q('#want').value}`);
    }
    drag(line(420));
    check(q('#used').children.length >= 1, 'and it is there to take up again');
});

test('watercolour goes on running, and undo takes that back too', () => {
    const before = state.painting.image();
    clickOn('#media [data-medium=watercolour]');
    drag(line(720, 6));
    const ops = state.painting.ops;
    eq(ops[ops.length - 1].do, 'flow', 'time passed after the stroke');
    press('z', 0x40); frames(2);
    eq(most(before, state.painting.image()), 0, 'the page is as before it');
    clickOn('#media [data-medium=oil]');
});

test('layers are made and hidden', () => {
    const before = state.painting.image();
    clickOn('#layer'); frames(2);
    drag(line(540));
    eq(document.querySelectorAll('#layers .item').length, 2, 'two layers');
    clickOn('#layers .item.on button'); frames(2);
    eq(most(before, state.painting.image()), 0, 'hidden, it is as if it was never painted');
    clickOn('#layers .item.on button'); frames(2);
    check(most(before, state.painting.image()) > 20, 'shown again');
});

test('views do not change the painting', () => {
    const n = state.painting.ops.length;
    for (const v of ['values', 'squint', 'flipped']) { clickOn(`#views [data-value=${v}]`); frames(2); check(!q('#seen').hidden, v + ' is shown'); }
    shot('flipped');
    clickOn('#views [data-value=painting]'); frames(1);
    check(q('#seen').hidden && state.painting.ops.length === n, 'and back');
});

test('a photo beside the page gives its colours, and comes back with the painting', () => {
    const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-painting-')), picture = `${dir}/two.png`, file = `${dir}/after.json`;
    const px = new Uint8Array(400 * 300 * 4).map((_, i) => (i % 4 === 3 ? 255 : (Math.floor(i / 4) % 400 < 200 ? [200, 150, 60] : [60, 80, 160])[i % 4]));
    bro.image.encodePngFile(picture, px, 400, 300, 4);
    const before = q('#page').getBoundingClientRect().width;
    setPickedFiles(picture); clickOn('#from-photo'); frames(3);
    const canvas = q('#photo canvas').getBoundingClientRect(), n = state.painting.ops.length, at = (u) => { click(canvas.left + u * canvas.width, canvas.top + canvas.height / 2); frames(2); return q('#want').value.match(/\w\w/g).map((s) => parseInt(s, 16)); };
    near(canvas.width / canvas.height, 4 / 3, 0.02); check(q('#page').getBoundingClientRect().width < before && canvas.right < q('#page').getBoundingClientRect().left, 'beside it');
    const [gold, blue] = [at(0.25), at(0.75)];
    check(gold[0] > gold[2] + 60 && blue[2] > blue[0] + 40, `${gold} and ${blue}`); eq(state.painting.ops.length, n, 'nothing is painted');
    clickOn('#views [data-value=flipped]'); frames(2); check(at(0.25)[2] > 100, 'mirrored as the page is'); clickOn('#views [data-value=painting]'); shot('photo');
    setPickedFiles(file); press('s', 0x40); waitFor(() => fs.existsSync(file), 'saved'); frames(2);
    clickOn('#from-photo'); frames(2); check(q('#photo').hidden && !photo.path, 'put away');
    openText(String(fs.readFileSync(file, 'utf8')), file); waitFor(() => !state.busy && photo.path, 'both again');
    eq([photo.path, state.painting.ops.length], [picture, n]);
    clickOn('#photo header button'); frames(2);
    fs.rmSync(dir, { recursive: true, force: true });
});

{
    const full = state.painting.image(), saved = state.painting.save({ title: 'Trial' });
    openText(saved);
    waitFor(() => !state.busy && state.painting.ops.length > 0, 'it to open');
    frames(2);
    test('a painting that was saved opens the same', () => { eq(most(full, state.painting.image()), 0, 'every px'); eq(text('#title'), 'Trial', 'its name'); });
}

test('watching: from the first stroke to the last', () => {
    clickOn('#play');
    check(state.playing && state.painting.at < state.painting.ops.length, 'begun again');
    waitFor(() => !state.playing, 'the end', 20000);
    eq(state.painting.at, state.painting.ops.length, 'all of it');
    setValue('#time', 1); frames(1);
    eq(state.painting.at, 1, 'and to any moment');
});

// Each painting made at a quarter of its px, and looked at: true to its own plan, and with dark and light in it.
for (const [name, { title, sheet, plan, paint, brief }] of Object.entries(GALLERY).slice(0, QUICK ? 1 : undefined)) {
    const p = await createPainting({ ...sheet, scale: 0.5, keeps: 0 });
    test(title, () => {
        paint(p);
        const look = looker(p, { plan: plan() }), seen = look.compare(), values = look.values();
        console.log(`  ${name}: ${p.ops.length} strokes, masses ${seen.masses}, ordered ${seen.ordered}, alike ${seen.alike}, range ${values.range}`);
        // One made from a sentence says what its plan leads the eye to, and what it would have painted again.
        if (brief) { console.log(`  "${brief.sentence}" ${tryPlan(plan(), { focus: brief.focus }).said}`); for (const t of repaint(look, { focus: brief.focus })) console.log(`    again: ${t.said}`); }
        look.write(look.views(['painting', 'values', 'plan', 'squint']), `tests/out/shots/painting-${name}.png`);
        check(p.ops.length > 150, 'it is made of strokes: ' + p.ops.length);
        // The plan is of big shapes: each has to read as light as it was meant to beside the others.
        check(seen.masses > 0.75, `its big shapes are as light and dark as planned: ${seen.said}`);
        check(seen.ordered > 0.75, `and the right one of two is the lighter: ${seen.order.join('; ')}`);
        check(values.range > 0.25, 'it has light and dark: ' + values.range);
    });
    p.destroy();
}
done('painting');
