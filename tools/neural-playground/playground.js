// Neural Playground: the page's state, training loop and controls.
//
// mountPlayground() wires the static layout in index.html and returns a
// handle (state, model, data, and the actions the buttons run) that
// main.js publishes as globalThis.neuralPlayground for tests.

import { $, h, clear } from "/lib/kit/dom.js";
import { params } from "/lib/kit/params.js";
import { segmented, toggleButton } from "/lib/kit/ui.js";
import { generateDataset, emptyDataset, withPoint, DATASETS } from "./datasets.js";
import { ACTIVATIONS, OPTIMIZERS } from "./model/mlp.js";
import { JsMLP } from "./model/js-mlp.js";
import { TensorMLP, tensorAvailable } from "./model/tensor-mlp.js";
import { GRID_POINTS, drawBoundary, drawNetwork, drawLoss, neuronPictures, placeAt } from "./view.js";

export const BACKENDS = { tensor: 'Graphics card', js: 'Processor' };
const MAX_LAYERS = 5, MAX_NEURONS = 16, EPOCHS_PER_FRAME = 4, HISTORY = 300;

/** A model for `backend` ('tensor' | 'js'). */
export function createModel(backend, sizes, activation, seed) {
    const Cls = backend === 'tensor' ? TensorMLP : JsMLP;
    return new Cls(sizes, activation, seed);
}

export function mountPlayground(status) {
    const hasTensor = tensorAvailable();
    const state = {
        dataset: 'spiral', noise: 0.10, samples: 260, colour: 'orange',
        lr: '0.03', activation: 'tanh', optimizer: 'adam', batch: '50', decay: '0.0001',
        backend: hasTensor ? 'tensor' : 'js',
        hidden: [8, 8], playing: false, epoch: 0, history: [],
    };
    const sizes = () => [2, ...state.hidden, 1];
    const trainOpts = () => ({
        lr: parseFloat(state.lr), optimizer: state.optimizer,
        batchSize: parseInt(state.batch, 10), weightDecay: parseFloat(state.decay),
    });
    const dataset = () => (state.dataset === 'own' ? emptyDataset() : generateDataset(state.dataset, state.samples, state.noise, 0.75));

    const pg = {
        state,
        model: createModel(state.backend, sizes(), state.activation),
        data: dataset(),
        last: null,               // last evaluation { train, test }
        nodes: [],                // the neurons as drawn (view.drawNetwork)
        marked: null,             // the one under the pointer
    };

    // --- actions ---------------------------------------------------------------------
    function restartHistory() {
        state.epoch = 0;
        state.history = [];
        evaluate();
    }
    pg.rebuild = () => {
        pg.model.rebuild(sizes(), state.activation);
        restartHistory();
    };
    pg.regenerate = () => {
        pg.data = dataset();
        pg.reset();
    };
    pg.reset = () => {
        pg.model.reset();
        restartHistory();
    };
    pg.setBackend = (b) => {
        state.backend = b;
        pg.model = createModel(b, sizes(), state.activation);
        restartHistory();
    };
    /** One more dot to train on; what it has learned stays. */
    pg.addDot = (x, y, label) => {
        pg.data = withPoint(pg.data, x, y, label);
        evaluate();
        say();
    };
    /** Train `n` epochs (no drawing). */
    pg.train = (n) => {
        if (!pg.data.train.y.length) return;
        const o = trainOpts();
        for (let i = 0; i < (n || 1); i++) {
            pg.model.trainEpoch(pg.data.train, o, Math.random);
            state.epoch++;
        }
    };
    function evaluate() {
        const of = (split) => (split.y.length ? pg.model.evaluate(split) : null);
        const train = of(pg.data.train), test = of(pg.data.test);
        pg.last = { train, test };
        if (train) state.history.push({ epoch: state.epoch, trainLoss: train.loss, testLoss: (test || train).loss });
        if (state.history.length > HISTORY) state.history.shift();
        render();
        return pg.last;
    }
    pg.evaluate = evaluate;
    pg.step = () => { setPlaying(false); pg.train(1); evaluate(); };
    pg.setPlaying = (on) => setPlaying(on);

    // --- drawing ---------------------------------------------------------------------
    const board = $('#boundary'), network = $('#network');
    function set(id, text) { const e = $(id); if (e.textContent !== text) e.textContent = text; }
    function render() {
        const { train, test } = pg.last, shown = test || train;
        set('#score', shown ? Math.round(shown.accuracy * 100) + '%' : '–');
        set('#score-of', !shown ? '' : test ? 'right on the ringed dots, which it never trains on' : 'right');
        set('#passes', state.epoch === 1 ? '1 pass' : state.epoch.toLocaleString('en') + ' passes');
        const layers = pg.model.weights();
        pg.nodes = drawNetwork(network, layers, neuronPictures(layers, state.activation), pg.marked);
        const m = pg.marked && pg.nodes.find((n) => n.layer === pg.marked.layer && n.index === pg.marked.index);
        drawBoundary(board, m ? null : pg.model.predict(GRID_POINTS, GRID_POINTS.length / 2), pg.data, m && m.image);
        drawLoss($('#loss'), state.history);
    }
    pg.render = render;

    /** Over each column of the network, what it is and how to change it. */
    function renderLayers() {
        const row = clear($('#layers'));
        const bump = (i, d) => () => {
            state.hidden[i] += d;
            relayer();
        };
        const button = (action, text, title, off, onclick) => h('button.small', { dataset: { action }, title, disabled: off, onclick }, text);
        row.append(h('div', null, 'Place'));
        state.hidden.forEach((n, i) => row.append(h('div', { dataset: { layer: String(i) } },
            button('dec', '−', 'One neuron fewer', n <= 1, bump(i, -1)),
            button('inc', '+', 'One neuron more', n >= MAX_NEURONS, bump(i, 1)))));
        row.append(h('div', null,
            button('remove-layer', '«', 'One layer fewer', state.hidden.length <= 1, () => { state.hidden.pop(); relayer(); }),
            button('add-layer', '»', 'One layer more', state.hidden.length >= MAX_LAYERS, () => { state.hidden.push(6); relayer(); })));
    }
    function relayer() {
        pg.marked = null;
        renderLayers();
        pg.rebuild();
    }

    /** What to do next, in the status line. */
    function say() {
        const own = state.dataset === 'own', y = pg.data.train.y;
        const both = y.some((l) => l) && y.some((l) => !l);
        if (own && !both) status.set('Click the board to put down orange dots and blue ones');
        else if (state.playing) status.set('Point at a neuron to see what it has learned to tell apart');
        else status.set('Press Train: it learns to tell the orange dots from the blue');
    }

    // --- controls --------------------------------------------------------------------
    pg.datasets = segmented('#datasets', DATASETS, {
        value: state.dataset,
        onChange: (v) => {
            state.dataset = v;
            $('#data-params').hidden = v === 'own';
            pg.regenerate();
            say();
        },
    });
    pg.colours = segmented('#dot-colour', { orange: 'Orange', blue: 'Blue' }, { value: state.colour, onChange: (v) => { state.colour = v; } });
    const play = toggleButton('#btn-play', { labels: ['Train', 'Pause'], onChange: (on) => setPlaying(on) });
    function setPlaying(on) {
        state.playing = !!on;
        play.on = state.playing;
        say();
    }
    $('#btn-step').addEventListener('click', pg.step);
    $('#btn-reset').addEventListener('click', pg.reset);

    // The other button of the mouse puts down the other colour.
    board.addEventListener('mousedown', (e) => {
        if (e.button !== 0 && e.button !== 2) return;
        pg.addDot(...placeAt(board, e), (state.colour === 'orange') === (e.button === 0) ? 1 : 0);
    });
    board.addEventListener('contextmenu', (e) => e.preventDefault());
    network.addEventListener('mousemove', (e) => {
        const r = network.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        const n = pg.nodes.find((q) => Math.abs(q.x - x) <= q.r + 2 && Math.abs(q.y - y) <= q.r + 2) || null;
        if ((n && n.layer) === (pg.marked && pg.marked.layer) && (n && n.index) === (pg.marked && pg.marked.index)) return;
        pg.marked = n && { layer: n.layer, index: n.index };
        render();
    });
    network.addEventListener('mouseleave', () => { if (pg.marked) { pg.marked = null; render(); } });

    const numOpts = (list) => list.map((v) => [v, v]);
    pg.hyper = params('#hyper', state, {
        lr:         { label: 'Learning rate', options: numOpts(['0.001', '0.005', '0.01', '0.03', '0.1', '0.3']) },
        activation: { label: 'Activation', options: ACTIVATIONS },
        optimizer:  { label: 'Optimizer', options: OPTIMIZERS },
        batch:      { label: 'Batch size', options: [['10', '10'], ['20', '20'], ['50', '50'], ['100', '100'], ['0', 'All']] },
        decay:      { label: 'Weight decay', options: [['0', 'None'], ['0.0001', '0.0001'], ['0.001', '0.001'], ['0.01', '0.01']] },
        backend:    { label: 'Runs on', options: hasTensor ? BACKENDS : { js: BACKENDS.js } },
    }, {
        onChange: (key, v) => {
            if (key === 'activation') pg.rebuild();
            else if (key === 'backend') pg.setBackend(v);
        },
    });
    pg.dataParams = params('#data-params', state, {
        samples: { label: 'Dots', min: 60, max: 500, step: 20, fmt: (v) => String(v | 0) },
        noise:   { label: 'Untidy', min: 0, max: 0.5, step: 0.02, fmt: (v) => Math.round(v * 100) + '%' },
    }, { onChange: () => pg.regenerate() });

    window.addEventListener('keydown', (e) => {
        const t = e.target && e.target.tagName;
        if (e.key !== ' ' || /^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY)$/.test(t || '')) return;
        play.toggle();
        e.preventDefault();
    });
    window.addEventListener('resize', () => requestAnimationFrame(render));

    // --- loop ------------------------------------------------------------------------
    // Several epochs per frame: the sets are small and convergence is the show.
    function frame() {
        if (state.playing) {
            pg.train(EPOCHS_PER_FRAME);
            evaluate();
        }
        requestAnimationFrame(frame);
    }

    renderLayers();
    restartHistory();
    requestAnimationFrame(frame);
    say();
    return pg;
}
