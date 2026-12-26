// Canvas drawing: what the network says of every place with the dots over it,
// the network with a small such picture in each neuron, and how its mistakes
// went down. Each canvas is sized to its box on every draw.

import { activations } from "./model/mlp.js";

export const GRID = 50;             // samples of the plane per axis, for the board
const CELL = 24;                    // and for a neuron's picture
const SPAN = 5;                     // the plane is [-SPAN, SPAN]²

/** n x n sample points (row 0 at the top, y = +SPAN) as flat x,y pairs. */
function gridPoints(n) {
    const out = new Float32Array(n * n * 2);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const i = (r * n + c) * 2;
        out[i] = -SPAN + (c / (n - 1)) * 2 * SPAN;
        out[i + 1] = SPAN - (r / (n - 1)) * 2 * SPAN;
    }
    return out;
}
export const GRID_POINTS = gridPoints(GRID);
const CELL_POINTS = gridPoints(CELL);

function fit(canvas) {
    const w = Math.max(1, canvas.clientWidth | 0), h = Math.max(1, canvas.clientHeight | 0);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
}

/** The place on the plane under a mouse event on the board. */
export function placeAt(canvas, e) {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width * 2 - 1) * SPAN, (1 - (e.clientY - r.top) / r.height * 2) * SPAN];
}

/** Probability -> colour: blue (class 0) through dark (0.5) to orange (class 1). */
export function probColor(p) {
    const t = Math.abs(p - 0.5) * 2;
    const [r, g, b] = p < 0.5 ? [12, 100, 240] : [255, 106, 0];
    return [Math.round(20 + (r - 20) * t), Math.round(24 + (g - 24) * t), Math.round(36 + (b - 36) * t)];
}

/** n x n values, `at(i)` in 0..1, as a small picture. */
function picture(n, at) {
    const c = document.createElement('canvas'), img = new ImageData(n, n);
    c.width = c.height = n;
    for (let i = 0; i < n * n; i++) {
        const [r, g, b] = probColor(at(i));
        img.data.set([r, g, b, 255], i * 4);
    }
    c.getContext('2d').putImageData(img, 0, 0);
    return c;
}

/** The board: `probs` over GRID_POINTS (or a neuron's picture), with the dots. Those kept back are rings. */
export function drawBoundary(canvas, probs, data, instead) {
    const box = canvas.parentElement, size = Math.max(40, Math.floor(Math.min(box.clientWidth, box.clientHeight)));
    if (canvas.width !== size) { canvas.width = canvas.height = size; canvas.style.width = canvas.style.height = size + 'px'; }
    const ctx = canvas.getContext('2d');
    ctx.drawImage(instead || picture(GRID, (i) => probs[i]), 0, 0, size, size);
    const px = (x) => ((x + SPAN) / (2 * SPAN)) * size, py = (y) => ((SPAN - y) / (2 * SPAN)) * size;
    const dots = (split, fill, stroke, lw) => split.y.forEach((label, i) => {
        ctx.fillStyle = fill(label);
        ctx.strokeStyle = stroke(label);
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(px(split.flat[i * 2]), py(split.flat[i * 2 + 1]), 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    });
    dots(data.train, (l) => (l ? '#ff7700' : '#00b4ff'), () => '#ffffff', 1.5);
    dots(data.test, () => 'rgba(0,0,0,0.4)', (l) => (l ? '#ff9900' : '#33c9ff'), 2);
}

/** What each neuron says over the plane: per layer after the input, its pictures. */
export function neuronPictures(layers, activation) {
    const n = CELL * CELL, all = activations(layers, activation, CELL_POINTS, n);
    return all.map((out, li) => Array.from({ length: layers[li].out }, (_, j) => {
        const width = layers[li].out, last = li === all.length - 1;
        if (last) return picture(CELL, (i) => out[i * width + j]);
        const mid = activation === 'sigmoid' ? 0.5 : 0;
        let most = 1e-3;
        for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(out[i * width + j] - mid));
        return picture(CELL, (i) => 0.5 + (out[i * width + j] - mid) / (2 * most));
    }));
}

/** The two inputs' pictures: how far right, how far up. */
const INPUTS = [0, 1].map((axis) => picture(CELL, (i) => 0.5 + CELL_POINTS[i * 2 + axis] / (2 * SPAN)));

/**
 * The network: a picture in each neuron, and every weight as a line (orange
 * for, blue against, as wide as it is strong). Returns the neurons' places,
 * [{ layer, index, x, y, r, image }], layer 0 being the input.
 */
export function drawNetwork(canvas, layers, pictures, marked) {
    const ctx = canvas.getContext('2d');
    const [w, h] = fit(canvas);
    ctx.clearRect(0, 0, w, h);
    const columns = [INPUTS, ...pictures];
    const nodes = columns.map((images, l) => {
        const dy = Math.min(58, (h - 8) / images.length), r = Math.max(5, Math.min(22, dy / 2 - 3, w / columns.length / 2 - 8));
        return images.map((image, index) => ({ layer: l, index, image, r, x: (l + 0.5) * w / columns.length, y: h / 2 + (index - (images.length - 1) / 2) * dy }));
    });
    layers.forEach((layer, l) => {
        for (let k = 0; k < layer.in; k++) for (let j = 0; j < layer.out; j++) {
            const v = layer.W[j * layer.in + k], a = Math.abs(v), from = nodes[l][k], to = nodes[l + 1][j];
            const alpha = Math.min(0.9, 0.12 + a * 0.4);
            ctx.strokeStyle = v >= 0 ? `rgba(255, 130, 30, ${alpha})` : `rgba(40, 150, 255, ${alpha})`;
            ctx.lineWidth = Math.max(0.5, Math.min(5, a * 1.8));
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
        }
    });
    for (const n of nodes.flat()) {
        const on = marked && marked.layer === n.layer && marked.index === n.index;
        ctx.drawImage(n.image, n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
        ctx.strokeStyle = on ? '#ffffff' : '#5b6b88';
        ctx.lineWidth = on ? 2.5 : 1.5;
        ctx.strokeRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }
    return nodes.flat();
}

/** How wrong it was over the recorded history: on the dots it trains on, and (dashed) those kept back. */
export function drawLoss(canvas, history) {
    const ctx = canvas.getContext('2d');
    const [w, h] = fit(canvas);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#2a3346';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h - 0.5);
    ctx.lineTo(w, h - 0.5);
    ctx.stroke();
    if (history.length < 2) return;
    const max = Math.min(2.5, Math.max(0.5, ...history.map((p) => Math.max(p.trainLoss, p.testLoss))));
    const X = (i) => (i / (history.length - 1)) * w, Y = (v) => h - 2 - (Math.min(max, v) / max) * (h - 6);
    for (const [key, color, dash] of [['trainLoss', '#8fa3c7', []], ['testLoss', '#ffffff', [4, 3]]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.setLineDash(dash);
        ctx.beginPath();
        history.forEach((p, i) => (i ? ctx.lineTo(X(i), Y(p[key])) : ctx.moveTo(X(i), Y(p[key]))));
        ctx.stroke();
    }
    ctx.setLineDash([]);
}
