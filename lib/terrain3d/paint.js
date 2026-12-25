// paint.js: map layers drawn for a square of the ground, by bro.geo.view: what grows or
// stands there, for the ground's shader and the forest, and the picture laid over it.

import { boxFromMercator } from './frame.js';

export const KINDS = 256, OVER = 512;   // pixels along a tile's side
export const APRON = 1 / 64;            // of it, drawn beyond its edge on each side
const LATE = 12000;                     // ms after which a picture is taken as far as it has come

// A view that is drawn when asked, not by itself. Its layers keep the paths they
// have made as it moves from tile to tile.
class Brush {
    constructor(size, layers, background) {
        this.size = size;
        this.canvas = new OffscreenCanvas(size, size);
        this.view = bro.geo.view(this.canvas, { layers: [], interactive: false, padding: 0, maxZoom: 26, background, onerror: () => {} });
        this.view.redraw = () => {};
        this.view.layers = layers;
        this.busy = false;
    }
    /** Looks at a square of Web Mercator, with `apron` of its side around it, and draws. */
    draw(box, apron) {
        const out = (box[2] - box[0]) * apron;
        this.view.fitBounds(boxFromMercator([box[0] - out, box[1] - out, box[2] + out, box[3] + out]), { padding: 0 });
        this.view.draw();
    }
    get pixels() { return this.canvas.getContext('2d').getImageData(0, 0, this.size, this.size).data; }
    close() { this.view.close(); }
}

const only = (entry, color, line) => {
    const rules = (entry.rules || [entry]).filter((r) => (line ? r.stroke : r.fill)).map((r) => ({
        where: r.where, minZoom: r.minZoom, maxZoom: r.maxZoom, ...(line ? { stroke: color, width: r.width } : { fill: color }),
    }));
    return { layer: entry.layer, rules: rules.length ? rules : [line ? { stroke: color, width: 1.5 } : { fill: color }] };
};

export class Paint {
    /**
     * `cover`: { wood, built, water }, lists of view entries whose areas are that, and
     * `rivers`, whose lines are water. `over`: the entries of the picture on top, over
     * `background` when that is given.
     */
    constructor({ cover = {}, over = [], background = null } = {}) {
        this.cover = [
            ...(cover.wood || []).map((e) => only(e, '#ff0000')), ...(cover.built || []).map((e) => only(e, '#00ff00')),
            ...(cover.rivers || []).map((e) => only(e, '#0000ff', true)), ...(cover.water || []).map((e) => only(e, '#0000ff')),
        ];
        this.wooded = !!(cover.wood && cover.wood.length);
        this.over = over;
        this.background = background;
        this.fetched = over.some((e) => e.tiles);
        /** The roads and other lines of the picture, on which nothing grows. */
        this.lines = background ? [] : over.filter((e) => e.layer && (e.rules || [e]).every((r) => r.stroke && !r.fill));
        this.brushes = [];
        this.small = new Map();
    }

    /** RGBA of a square of Web Mercator: red for forest, green for built-up land, blue for water. */
    kinds(box, size = KINDS, apron = APRON) {
        if (!this.small.has(size)) this.small.set(size, new Brush(size, this.cover, '#000000'));
        const brush = this.small.get(size);
        brush.draw(box, apron);
        return new Uint8Array(brush.pixels.buffer);
    }
    /** RGBA of a square whose alpha says where `lines` run, or null when there are none. */
    trodden(box, size, apron) {
        if (!this.lines.length) return null;
        const key = `lines ${size}`;
        if (!this.small.has(key)) this.small.set(key, new Brush(size, this.lines, null));
        const brush = this.small.get(key);
        brush.draw(box, apron);
        return new Uint8Array(brush.pixels.buffer);
    }

    /**
     * The picture on top of a square, as steps: it yields 'wait' while tiles are being
     * fetched and at last returns its bytes, colours times alpha, or null when there is
     * nothing to lay over.
     */
    * picture(box) {
        if (!this.over.length && !this.background) return null;
        let brush = this.brushes.find((b) => !b.busy);
        if (!brush) this.brushes.push(brush = new Brush(OVER, this.over, this.background));
        brush.busy = true;
        try {
            brush.draw(box, APRON);
            if (this.fetched) {
                const start = Date.now();
                while (!brush.view.settled && Date.now() - start < LATE) yield 'wait';
                brush.view.draw();
            }
            const data = new Uint8Array(brush.pixels.buffer);
            if (!this.background) {
                // Most of it is clear or solid, and stays as it is.
                const whole = new Uint32Array(data.buffer);
                for (let p = 0; p < whole.length; p++) {
                    const a = whole[p] >>> 24, i = p * 4;
                    if (a === 0 || a === 255) continue;
                    data[i] = data[i] * a / 255;
                    data[i + 1] = data[i + 1] * a / 255;
                    data[i + 2] = data[i + 2] * a / 255;
                }
            }
            return data;
        } finally {
            brush.busy = false;
        }
    }

    close() {
        for (const b of [...this.brushes, ...this.small.values()]) b.close();
        this.brushes = [];
        this.small.clear();
    }
}
