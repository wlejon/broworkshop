// lib/circuit/signs.js — what stands on a schematic: a part's sign with its words and with what is at its pins, and
// a flag, the name of a net or the sign of a supply at the end of a wire.
//
// Each pin has a link: the name of the wire it is on, or null when its net is said by a sign or a word at the pin.
// A wire is called by its net, and where one net has several that are not joined on the sheet, 'net @place'.

import { wide } from './shapes.js';
import { isFlat, rail, symbol, turned } from './symbols.js';

const REF = 1;
export const grown = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const meets = (a, b, gap = 0) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
export const moved = (b, x, y) => [b[0] + x, b[1] + y, b[2] + x, b[3] + y];
export const textBox = (t) => { const w = wide(t.text, t.size), x = t.x - (t.anchor === 'middle' ? w / 2 : t.anchor === 'end' ? w : 0); return [x, t.y - t.size * 0.8, x + w, t.y + t.size * 0.2]; };
/** The net of a wire by the wire's name. */
export const netOf = (wire) => wire.split(' ')[0];

/** One sign on the drawing. Its places are its own until `x` and `y` are found. */
export class Sign {
    constructor(part, unit, first) { this.part = part; this.unit = unit; this.first = first; this.x = this.y = null; this.sign = symbol(unit.shape, unit.pins, part); this.nets = new Map(this.sign.pins.map((p) => [p.n, part.nets.get(p.n) ?? null])); this.flat = isFlat(unit.shape); this.links = new Map(); this.marks = new Set(); }
    get name() { return this.unit.name && this.part.def.units.length > 1 ? `${this.part.ref}${this.unit.name}` : this.part.ref; }
    turn(quarters, mirror = false) { this.sign = turned(symbol(this.unit.shape, this.unit.pins, this.part), quarters, mirror); this.mirror = mirror; return this; }
    /** Stands it upright where it goes to a supply or to the ground: the ground down, the higher voltage up. */
    stand(rails) {
        const ends = this.flat ? this.sign.pins.map((p) => this.nets.get(p.n)) : [];
        if (!ends.some((n) => n !== null && rails.has(n))) return this;
        const [a, b] = ends.map((n) => (n !== null && rails.has(n) ? rails.volts(n) : null)), aUp = a !== null && b !== null ? a >= b : a !== null ? a > 0 : !(b > 0);
        this.turn(aUp ? 1 : 3); this.upright = true; this.shunt = (a === null) !== (b === null);
        return this;
    }
    pin(n) { return this.sign.pins.find((p) => p.n === n); }
    link(n) { return this.links.get(n) ?? null; }

    /** Its words, and the signs at its pins, for the way it lies. `rails` tells the volts of a net. */
    dress(rails) {
        const { sign: s, part } = this, y1 = s.solid[3], upright = this.flat && s.quarters % 2 === 1, words = [], ref = (t) => words.push({ ...t, size: REF, kind: 'ref' }), label = (t) => { if (part.label) words.push({ ...t, text: part.label, size: 0.95, kind: 'text' }); };
        if (upright) { const x = s.tall + 0.35; ref({ text: this.name, x, y: -0.15 }); label({ x, y: 1.05 }); } else if (this.flat) { ref({ text: this.name, x: 0, y: -s.tall - 0.35, anchor: 'middle' }); label({ x: 0, y: (s.quarters === 2 ? s.tall : 1) + 1.05, anchor: 'middle' }); } else if (s.corner) { ref({ text: this.name, x: s.corner[0], y: s.corner[1] - 0.35 }); if (!s.titled) label({ x: s.corner[0], y: y1 + 1.1 }); } else if (s.amp) { ref({ text: this.name, x: 0.7, y: -1.55 }); label({ x: 0.7, y: 2.4 }); } else if (s.beside) { ref({ text: this.name, x: s.beside, y: -0.15 }); label({ x: s.beside, y: 1.05 }); } else { ref({ text: this.name, x: 0, y: -(s.above || 2) - 0.3, anchor: 'middle' }); if (this.first) label({ x: 0, y: (s.above || 2) + 1.2 + (part.kind === 'RV' ? 2.5 : 0), anchor: 'middle' }); }
        const signs = [], boxes = [];
        this.marks = new Set();
        for (const p of s.pins) {
            const net = this.nets.get(p.n), volts = net === null ? undefined : rails.volts(net);
            if (net === null) { if (part.open.has(p.n)) signs.push({ x: p.x, y: p.y, lines: [{ d: [[-0.3, -0.3], [0.3, 0.3]] }, { d: [[-0.3, 0.3], [0.3, -0.3]] }], texts: [] }); continue; }
            if (this.link(p.n)) continue;
            this.marks.add(p.n);
            const put = (sg, x, y, extra = []) => { signs.push({ x, y, lines: sg.lines, texts: sg.texts, rail: true }); signs.push(...extra); boxes.push(moved(sg.box, x, y)); };
            if (volts !== undefined) {
                const sg = rail(net, volts), [dx, dy] = p.way;
                if (dy === sg.way) { put(sg, p.x, p.y); continue; }
                const beside = dx && !s.pins.some((q) => q !== p && q.way[0] === dx && (q.y - p.y) * sg.way > 0) && !(p.way[0] && s.pins.some((q) => q.way[1] === sg.way && Math.abs(q.x - p.x - dx) < 2));
                if (beside) { put(sg, p.x + dx, p.y, [{ x: p.x, y: p.y, lines: [{ d: [[0, 0], [dx, 0]] }], texts: [], rail: true }]); boxes.push([Math.min(p.x, p.x + dx), p.y - 0.4, Math.max(p.x, p.x + dx), p.y + 0.4]); continue; }
            }
            // Its name on a short wire.
            const w = wide(net, 0.85) + 0.5, [dx, dy] = p.way;
            if (dx) { signs.push({ x: p.x, y: p.y, lines: [{ d: [[0, 0], [dx * w, 0]] }], texts: [{ text: net, x: dx * w / 2, y: -0.25, size: 0.85, anchor: 'middle' }], rail: true }); boxes.push([Math.min(p.x, p.x + dx * w), p.y - 1.1, Math.max(p.x, p.x + dx * w), p.y + 0.3]); } else { signs.push({ x: p.x, y: p.y, lines: [{ d: [[0, 0], [0, dy], [w, dy]] }], texts: [{ text: net, x: 0.25, y: dy - 0.25, size: 0.85 }], rail: true }); boxes.push([p.x - 0.4, Math.min(p.y, p.y + dy) - (dy < 0 ? 1 : 0), p.x + w, Math.max(p.y, p.y + dy) + 0.3]); }
        }
        // A name of its own beside the sign gives way to what stands at its pins.
        for (const w of words) { let b = textBox(w), k = 0; while (k++ < 12 && [...boxes, ...words.filter((o) => o !== w && o.box).map((o) => o.box)].some((o) => meets(b, o, 0.05))) { if (s.corner) w.x += 0.5; else if (w.anchor === 'middle') w.y += w.kind === 'ref' ? -0.5 : 0.5; else w.x += 0.5; b = textBox(w); } w.box = b; }
        this.words = words; this.signs = signs;
        this.solids = [s.solid, ...words.map((w) => w.box), ...boxes];
        if (s.tall > 1 && this.flat) this.solids.push(upright ? [-1, -1, s.tall, 1] : s.quarters === 2 ? [-1.5, -1, 1.5, s.tall] : [-1.5, -s.tall, 1.5, 1]);
        // A pin that looks up or down keeps the place before it free for its wire.
        const ways = s.pins.filter((p) => p.way[1] && this.link(p.n)).map((p) => [p.x, Math.min(p.y, p.y + 1.6 * p.way[1]), p.x, Math.max(p.y, p.y + 1.6 * p.way[1])]);
        this.box = [...this.solids, ...ways].reduce(grown);
        return this;
    }
}

/** The name of a net at the end of a wire that leaves it by `way`; with `volts`, the sign of a supply. */
export class Flag {
    constructor(net, link, { way = [-1, 0], volts } = {}) { this.net = net; this.volts = volts; this.wire = link; this.part = { ref: net, kind: 'flag', def: { units: [1] }, open: new Set(), nets: new Map([['1', net]]) }; this.unit = { shape: 'flag' }; this.nets = new Map([['1', net]]); this.marks = new Set(['1']); this.words = []; this.x = this.y = null; this.face(way); }
    get name() { return this.net; }
    /** The wire it is on; null for one that was put there and has none. */
    link() { return this.loose ? null : this.wire; }
    pin() { return this.sign.pins[0]; }
    /** Lets the wire leave to the left or to the right. */
    face(way) {
        const { net, volts } = this;
        let lines, texts, box;
        if (volts !== undefined) { const sg = rail(net, volts); ({ lines, texts, box } = sg); way = [0, -sg.way]; } else { const w = wide(net, 0.85) + 0.5, d = -way[0]; lines = [{ d: [[0, 0], [d * w, 0]] }]; texts = [{ text: net, x: d * w / 2, y: -0.25, size: 0.85, anchor: 'middle' }]; box = [Math.min(0, d * w), -1.1, Math.max(0, d * w), 0.3]; }
        this.sign = { pins: [{ n: '1', x: 0, y: 0, way }], lines: [], circles: [], texts: [], solid: box };
        this.signs = [{ x: 0, y: 0, lines, texts, rail: true }]; this.solids = [box]; this.box = box;
        return this;
    }
    turn() { return this; }
    dress() { return this; }
}
