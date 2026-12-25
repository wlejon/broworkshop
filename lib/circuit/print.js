// lib/circuit/print.js — what is printed on a side of a board: the outlines of the parts, their names, and the name
// of the board, all clear of pads, holes, other parts and each other.

import { bounds, gap, padPiece } from './copper.js';
import { strokes } from './footprints.js';
import { courtOf, onBoard } from './place.js';

const WIDTH = 0.15;
const meets = (a, b, room = 0) => a[0] < b[2] + room && b[0] < a[2] + room && a[1] < b[3] + room && b[1] < a[3] + room;

/** For a side, 0 top or 1 bottom: { lines: [{ d: [[x, y], ...], width }], words: [{ text, box }], missed: names with no room, turned: whether the board's name goes on the other side }. */
export function legend(board, layer) {
    const side = layer ? 'bottom' : 'top', [w, h] = board.size, lines = [], words = [], missed = [], mine = board.items.filter((i) => i.side === side);
    const pads = board.pads.filter((p) => p.layers.includes(layer)).map((p) => padPiece(p)), bare = board.holes.map((o) => ({ a: [o.x, o.y], b: [o.x, o.y], r: o.d / 2 })), solid = [...pads, ...bare], taken = solid.map(bounds);
    const free = (a, b) => { const s = { a, b, r: WIDTH / 2 }; return Math.min(a[0], b[0], a[1], b[1]) > 0.15 && Math.max(a[0], b[0]) < w - 0.15 && Math.max(a[1], b[1]) < h - 0.15 && !solid.some((p) => gap(s, p) < 0.12) && !words.some(({ box }) => meets(box, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])])); };
    /** An outline by short pieces, leaving out those that would lie on a pad, a hole or a word. */
    const outline = (d) => {
        let run = [];
        const flush = () => { if (run.length > 1) lines.push({ d: run, width: WIDTH }); run = []; };
        for (let i = 1; i < d.length; i++) {
            const n = Math.max(1, Math.ceil(Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1]) / 0.4)), at = (t) => [d[i - 1][0] + (d[i][0] - d[i - 1][0]) * t / n, d[i - 1][1] + (d[i][1] - d[i - 1][1]) * t / n];
            for (let k = 0; k < n; k++) { const a = at(k), b = at(k + 1); if (!free(a, b)) { flush(); continue; } if (!run.length) run.push(a); run.push(b); }
        }
        flush();
    };
    const rooms = mine.map((i) => ({ i, box: courtOf(i, -0.1) }));
    const boxOf = (text, { x, y, turn }, size) => { const long = (text.length - 1 / 3) * size, [a, b] = turn ? [size, long] : [long, size]; return [x - a / 2 - 0.12, y - b / 2 - 0.12, x + a / 2 + 0.12, y + b / 2 + 0.12]; };
    /** Writes a text at the first of the places that is clear, `apart` from other words; `own` is a part it may lie on. */
    const write = (text, spots, sizes, { own = null, apart = 0.15 } = {}) => {
        for (const size of sizes) for (const spot of spots(size)) {
            const box = boxOf(text, spot, size);
            if (box[0] < 0.3 || box[1] < 0.3 || box[2] > w - 0.3 || box[3] > h - 0.3 || taken.some((b) => meets(box, b, 0.12)) || words.some((o) => meets(box, o.box, apart)) || rooms.some((r) => r.i !== own && meets(box, r.box))) continue;
            words.push({ text, box });
            for (const d of strokes(text, spot.x, spot.y, size, { turn: spot.turn || 0, mirror: layer === 1 })) lines.push({ d, width: WIDTH });
            return true;
        }
        return false;
    };
    // The parts with the least room about them first.
    const tight = (r) => rooms.reduce((s, o) => s + (o !== r && meets(r.box, o.box, 2) ? 1 : 0), 0);
    for (const r of [...rooms].sort((a, b) => tight(b) - tight(a))) {
        const { i } = r, [x0, y0, x1, y1] = courtOf(i), x = (x0 + x1) / 2, y = (y0 + y1) / 2, text = i.ref;
        // Beside it, nearer places first, slid along its sides; else in the middle of a large case, where it is read until the part is on.
        const beside = (size) => {
            const half = (text.length - 1 / 3) * size / 2, out = [];
            for (const away of [0, 0.6, 1.2]) for (let k = 0; k < 9; k++) {
                const slide = Math.ceil(k / 2) * 0.6 * (k % 2 ? 1 : -1), up = size / 2 + away, far = away + 0.4 * Math.abs(slide);
                out.push({ x: x + slide, y: y1 + up, far }, { x: x + slide, y: y0 - up, far: far + 0.05 }, { x: x1 + half + away, y: y + slide, far: far + 0.1 }, { x: x0 - half - away, y: y + slide, far: far + 0.15 }, { x: x1 + up, y: y + slide, turn: 90, far: far + 0.3 }, { x: x0 - up, y: y + slide, turn: 90, far: far + 0.35 });
            }
            return out.sort((a, b) => a.far - b.far);
        };
        const inside = () => (x1 - x0 > 4 && y1 - y0 > 2 ? [{ x, y }, { x, y: y + 1.2 }, { x, y: y - 1.2 }] : []);
        if (!write(text, beside, [1, 0.8]) && !write(text, inside, [1, 0.8], { own: i })) missed.push(text);
    }
    // The board's name goes on the upper side, and on the lower one where that has no room for it.
    let turned = false;
    if (board.title && (!layer || board.words(0).turned)) {
        // From the lower edge upwards, the middle first.
        const all = (size) => { const out = []; for (let y = 0.5 + size; y < h - size; y += 0.5) for (let x = 1; x < w; x += 0.5) out.push({ x, y, far: Math.min(y, h - y) * 4 + Math.abs(x - w / 2) }); return out.sort((a, b) => a.far - b.far); };
        // Well apart from the names of parts, so as not to be read with one; closer where there is no such place.
        if (![1.2, 0.6, 0.15].some((apart) => write(board.title, all, [1.2, 1, 0.8], { apart }))) { if (layer) missed.push(board.title); else turned = true; }
    }
    for (const i of mine) for (const l of i.fp.silk) outline(l.map(([x, y]) => onBoard(i, x, y)));
    return { lines, words, missed, turned };
}
