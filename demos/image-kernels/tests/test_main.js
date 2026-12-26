// Recolor — the page: patterns, colors, effects, the two ends, a picture of
// one's own, and the file that is saved.
import { check, eq, near, frames, test, done, q, text, clickOn, setValue, shot } from "/lib/kit/test.js";
import { view } from "/app/lab.js";
import { stages, stage, field } from "/app/pipeline.js";

frames(10);

const card = (id) => q(`.effect[data-id=${id}]`);
const tick = (id) => clickOn(card(id).querySelector('input[type=checkbox]'));
const set = (id, key, v) => setValue(card(id).querySelector(`[data-k=${key}] select, [data-k=${key}] input`), v);
const spread = () => { const m = bro.image.reduce(view.buf, 'minmax'); return m.max - m.min; };
const pixel = () => { const r = q('#picture').getBoundingClientRect(); return getPixel(r.left + r.width / 2, r.top + r.height / 2); };

test('begins with clouds drifting, no effect on', () => {
    check(stages.every((s) => !s.on), 'nothing on');
    eq(document.querySelectorAll('.effect').length, 5);
    check([...document.querySelectorAll('.effect .body')].every((b) => b.hidden), 'and no settings showing');
    const t = view.time;
    frames(5);
    check(view.time > t && spread() > 0.5, 'they drift');
    check(pixel().a === 255, 'drawn');
    shot('main');
});

test('Pause: nothing moves, and nothing is drawn again', () => {
    clickOn('#pause');
    frames(2);
    const n = view.drawn, t = view.time;
    frames(10);
    eq([view.drawn, view.time], [n, t]);
});

test('colors', () => {
    const was = pixel();
    clickOn('.swatch[data-colors=magma]');
    frames(3);
    const now = pixel();
    eq(view.gradient, 'magma');
    check(was.r !== now.r || was.g !== now.g, 'recolored');
    check(q('.swatch[data-colors=magma]').classList.contains('active') && document.querySelectorAll('.swatch.active').length === 1, 'marked');
});

test('each effect changes the picture, and off again leaves it', () => {
    const plain = Float32Array.from(view.buf);
    const differs = () => { let d = 0; for (let i = 0; i < plain.length; i += 97) d += Math.abs(plain[i] - view.buf[i]); return d; };
    for (const id of ['mix', 'folds', 'filter', 'blocks']) {
        tick(id);
        frames(2);
        check(differs() > 1 && Number.isFinite(spread()), id + ' changes it');
        check(!card(id).querySelector('.body').hidden, id + ' settings');
        tick(id);
        frames(2);
        eq(differs(), 0, id + ' off');
    }
    tick('even');
    frames(2);
    check(view.eqLut[1020] > 200, 'evened out in the same colors');
    tick('even');
});

test('settings show only where they matter', () => {
    tick('filter');
    check(card('filter').querySelector('[data-k=times]').hidden, 'edges have no strength');
    set('filter', 'kernel', 'blur');
    check(!card('filter').querySelector('[data-k=times]').hidden, 'a blur has');
    set('filter', 'times', 5);
    frames(2);
    const some = spread();
    set('filter', 'times', 40);
    frames(2);
    check(spread() < some, 'stronger is flatter');
    set('filter', 'kernel', 'edges');
    frames(2);
    shot('edges');
    tick('filter');
    tick('blocks');
    set('blocks', 'size', 32);
    frames(2);
    eq(field.loW, 20);
    tick('blocks');
});

test('dragging an end keeps the colors to what is between', () => {
    const r = q('#levels').getBoundingClientRect(), y = r.top + r.height / 2;
    mouseDown(r.left, y, 0);
    mouseMove(r.left + r.width * 0.2, y);
    mouseMove(r.left + r.width * 0.3, y);
    mouseUp(r.left + r.width * 0.3, y, 0);
    frames(2);
    near(view.dark, 0.3, 0.02, 'the dark end');
    near((view.range.lo - view.all.min) / (view.all.max - view.all.min), 0.3, 0.02, 'used');
    q('#levels').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    frames(2);
    eq([view.dark, view.light], [0, 1], 'both back');
});

test('a picture of one\'s own keeps its shape and is saved in the new colors', () => {
    const w = 400, h = 200, px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { const v = (i % w) / (w - 1) * 255; px.set([v, v, v, 255], i * 4); }
    const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-recolor-'));
    const from = `${dir}/ramp.png`, to = `${dir}/ramp recolored.png`;
    bro.image.encodePngFile(from, px, w, h, 4);
    setPickedFiles(from);
    clickOn('#open');
    frames(3);
    eq([view.source, field.w, field.h], ['picture', w, h]);
    eq(text('#status'), 'ramp.png · 400 × 200');
    check(q('#pause').hidden, 'nothing to pause');
    near(q('#picture').width / q('#picture').height, 2, 0.02, 'its shape');
    setPickedFiles(to);
    clickOn('#save');
    const saved = bro.image.decodeOriented(to), at = (x) => Array.from(saved.pixels.subarray(x * 4, x * 4 + 3));
    eq([saved.width, saved.height], [w, h]);
    const near3 = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
    check(near3(at(0), [0, 0, 4]) && near3(at(w - 1), [252, 253, 191]), 'dark to light in Ember: ' + at(0) + ' … ' + at(w - 1));
    check(/^Saved/.test(text('#status')), text('#status'));
});

test('a photograph', () => {
    setPickedFiles(bro.resolvePath('../vision-lab/assets/street.jpg'));
    clickOn('#open');
    frames(3);
    check(field.w > 400 && view.source === 'picture', text('#status'));
    const at = q('#picture').getBoundingClientRect(), room = q('#view').getBoundingClientRect();
    near(at.left - room.left, room.right - at.right, 2, 'in the middle');
    shot('photo');
});

test('and back to a pattern', () => {
    setValue('#source', 'radial');
    frames(2);
    eq(view.source, 'radial');
    eq(field.w, 640);
    eq(stage('mix').on, false);
});

done('recolor');
