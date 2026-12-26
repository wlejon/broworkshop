// The page: training raises the score, layers and neurons come and go, patterns
// switch, dots of one's own are learned, and a neuron pointed at shows on the
// board.

import { check, eq, test, done, frames, clickOn, q, setValue, shot, press, text } from "/lib/kit/test.js";

frames(5);
const pg = globalThis.neuralPlayground;
check(pg, 'main.js publishes the playground');
const HAS_TENSOR = !!(bro.tensor && bro.tensor.available);
const inBox = (sel, u, v, button = 0) => {
    const r = q(sel).getBoundingClientRect(), x = r.left + r.width * u, y = r.top + r.height * v;
    mouseMove(x, y);
    mouseDown(x, y, button);
    mouseUp(x, y, button);
    flush();
};
const boardAt = (u, v) => {
    const c = q('#boundary');
    return Array.from(c.getContext('2d').getImageData(Math.round(c.width * u), Math.round(c.height * v), 1, 1).data.slice(0, 3));
};

test('it runs on the graphics card where there is one', () => {
    eq(pg.model.backend, HAS_TENSOR ? 'tensor' : 'js');
    eq(text('#passes'), '0 passes');
    const c = q('#boundary').getBoundingClientRect(), n = q('.np-net').getBoundingClientRect();
    check(Math.abs(c.width - c.height) < 1 && c.width > 250 && c.right <= n.left, 'a square board beside the network');
});
shot('start');

test('Train lowers the mistakes', () => {
    const loss0 = pg.last.train.loss;
    clickOn('#btn-play');
    check(pg.state.playing, 'playing');
    eq(text('#btn-play'), 'Pause');
    frames(40);
    clickOn('#btn-play');
    check(!pg.state.playing, 'paused');
    check(pg.state.epoch >= 40, 'epochs: ' + pg.state.epoch);
    check(pg.last.train.loss < loss0, 'loss ' + loss0 + ' -> ' + pg.last.train.loss);
    eq(text('#score'), Math.round(pg.last.test.accuracy * 100) + '%');
});

test('One pass is one pass; Start over forgets', () => {
    const e = pg.state.epoch;
    clickOn('#btn-step');
    eq(pg.state.epoch, e + 1, 'one epoch');
    clickOn('#btn-reset');
    eq(pg.state.epoch, 0, 'reset epoch');
    eq(pg.state.history.length, 1, 'history restarted');
});

test('layers and neurons come and go', () => {
    clickOn('[data-action="add-layer"]');
    eq(pg.model.layerSizes, [2, 8, 8, 6, 1], 'layer added');
    clickOn('[data-layer="0"] [data-action="inc"]');
    eq(pg.model.layerSizes[1], 9, 'neuron added');
    eq(pg.nodes.length, 2 + 9 + 8 + 6 + 1, 'all drawn');
    clickOn('[data-action="remove-layer"]');
    clickOn('[data-action="remove-layer"]');
    eq(pg.model.layerSizes, [2, 9, 1], 'layers removed');
    check(q('[data-action="remove-layer"]').disabled, 'the last one stays');
});

test('the buttons of a layer stand over it', () => {
    const b = q('[data-layer="0"]').getBoundingClientRect(), n = pg.nodes.find((x) => x.layer === 1), c = q('#network').getBoundingClientRect();
    check(Math.abs(b.left + b.width / 2 - (c.left + n.x)) < 2, 'in line');
});

test('pointing at a neuron shows it on the board', () => {
    const right = pg.nodes.find((n) => n.layer === 0 && n.index === 0), c = q('#network').getBoundingClientRect();
    mouseMove(c.left + right.x, c.top + right.y);
    flush();
    eq(pg.marked, { layer: 0, index: 0 });
    const l = boardAt(0.005, 0.005), r = boardAt(0.995, 0.005);
    check(l[2] > l[0] && r[0] > r[2], 'how far right: blue to orange, ' + l + ' / ' + r);
    mouseMove(5, 5);
    flush();
    eq(pg.marked, null, 'and no longer');
});

test('another pattern, and more dots', () => {
    clickOn('#datasets button[data-value="xor"]');
    eq(pg.state.dataset, 'xor', 'dataset');
    setValue(q('#data-params').querySelectorAll('input')[0], 400);
    eq(pg.data.train.y.length + pg.data.test.y.length, 400, 'sample count');
});

test('dots of your own are learned', () => {
    clickOn('#datasets button[data-value="own"]');
    eq(pg.data.train.y.length, 0, 'empty');
    eq(text('#score'), '–');
    clickOn('#btn-step');
    eq(pg.state.epoch, 0, 'nothing to learn from');
    for (const v of [0.2, 0.4, 0.6, 0.8]) inBox('#boundary', 0.2, v);
    clickOn('#dot-colour button[data-value="blue"]');
    for (const v of [0.2, 0.4, 0.6]) inBox('#boundary', 0.8, v);
    inBox('#boundary', 0.3, 0.5, 2);
    eq(pg.data.train.y, [1, 1, 1, 1, 0, 0, 0, 1], 'orange, blue, and the other button the other colour');
    check(Math.abs(pg.data.train.X[0][0] + 3) < 0.1 && Math.abs(pg.data.train.X[0][1] - 3) < 0.1, 'where it was clicked: ' + pg.data.train.X[0]);
    pg.train(200);
    pg.evaluate();
    eq(text('#score'), '100%');
    const l = boardAt(0.1, 0.5), r = boardAt(0.92, 0.3);
    check(l[0] > l[2] && r[2] > r[0], 'orange to the left, blue to the right: ' + l + ' / ' + r);
});
shot('own');

test('the processor does as well, and space trains', () => {
    clickOn('#more summary');
    const sel = [...q('#hyper').querySelectorAll('select')].pop();
    if (HAS_TENSOR) setValue(sel, 'js');
    eq(pg.model.backend, 'js', 'backend switched');
    document.activeElement.blur();
    press('Space');
    frames(3);
    check(pg.state.playing, 'space starts training');
    press('Space');
    check(!pg.state.playing, 'space pauses');
    if (HAS_TENSOR) setValue(sel, 'tensor');
});

clickOn('#more summary');
clickOn('#datasets button[data-value="spiral"]');
pg.train(700);
pg.evaluate();
shot('trained');
done('neural-playground ui');
