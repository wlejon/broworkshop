// apps/circuit/worker.js: lays out a board away from the page, since that takes some seconds: a design's text comes in,
// and what is drawn, said and written of its board goes back as plain data.

import { board, design } from '/lib/circuit/index.js';

const plain = (p) => ({ width: p.width, height: p.height, shapes: p.shapes, paper: p.paper, title: p.title });

self.onmessage = ({ data: { id, text, options, name } }) => {
    try {
        const b = board(design(text), options), c = b.check();
        self.postMessage({ id, board: {
            // What lib/circuit's solid() and stage() look at.
            title: b.title, size: b.size, thick: b.thick, holes: b.holes, pads: b.pads.map(({ x, y, w, h, shape, drill, layers }) => ({ x, y, w, h, shape, drill, layers })),
            items: b.items.map((i) => ({ ref: i.ref, x: i.x, y: i.y, turn: i.turn, side: i.side, fp: i.fp, part: { kind: i.part.kind, def: { led: !!i.part.def.led, paint: i.part.def.paint || null } } })),
            top: plain(b.side(0)), bottom: plain(b.side(1)), ok: c.ok, problems: c.problems, says: b.describe(), files: b.files(name), facts: b.facts,
        } });
    } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
};
