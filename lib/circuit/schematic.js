// lib/circuit/schematic.js — a design drawn: signals from left to right, supplies up and grounds down,
// wires at right angles, names beside them.
//
//   const s = schematic(d);
//   s.picture.save('out.svg');  s.picture.canvas(2);
//   s.faults();                 // { crossings, overlaps, labelled, apart }: how clean it came out
//
// Supplies and grounds are signs at the pins, not wires, but for the wire through a regulator. A chip with many
// signals has their names at its pins, and what belongs to them stands beside it in groups that have the same names;
// cells.js draws the usual ones. Elsewhere the nets are followed from pin to pin to give every part a column: what
// goes from a signal to a supply or to the ground stands upright in a column of its own, a part from an amplifier's
// output back to its input lies above it, and what is between supplies alone stands in a row at the foot. wires.js
// then finds the wires; a net it finds no way for, or only a long one, is named at each of its pins.

import { block, crystal, power, shelf, shift, star } from './cells.js';
import { byHand, placesOf } from './hand.js';
import { Picture, wide } from './shapes.js';
import { Flag, grown, meets, moved, netOf, Sign, textBox } from './signs.js';
import { wire } from './wires.js';

const GRID = 10, MANY = 9, INK = { line: '#22303c', wire: '#1f6f54', name: '#7a4b12', ref: '#1b4f8f', faint: '#8a939c', text: '#22303c' };
const TRANSISTORS = ['npn', 'pnp', 'nmos', 'pmos'], GATES = ['nand', 'and', 'or', 'xor', 'not', 'schmitt'];

export class Schematic {
    /**
     * `places` are those of another drawing of it (its .places, changed by hand); without them it is laid out anew, for
     * a sheet that is `aspect` times as wide as high where that is given.
     */
    constructor(d, { title = d.title, paper = '#ffffff', places = null, aspect = null } = {}) {
        this.design = d; this.title = title; this.paper = paper;
        const rails = d.rails;
        if (places) { Object.assign(this, byHand(d, places, rails)); this.label(); return; }
        this.compose(rails, null);
        if (!aspect) return;
        // The wires have their say in how large it gets, so both are drawn to the end and the one that is shown larger is kept.
        const { signs, wires, named, names } = this, size = this.size(aspect), over = this.faults().overlaps.length;
        this.compose(rails, aspect);
        if (this.size(aspect) >= size || this.faults().overlaps.length > over) Object.assign(this, { signs, wires, named, names });
    }

    /** The side of the picture that decides how large it is shown on a sheet `aspect` times as wide as high, in steps of the grid. */
    size(aspect) {
        const all = [...this.signs.map((s) => moved(s.box, s.x, s.y)), ...[...this.wires.lines.values()].flat(2).map(([x, y]) => [x, y, x, y])];
        if (!all.length) return 0;
        const b = all.reduce(grown);
        return Math.max((b[2] - b[0] + 3) / aspect, b[3] - b[1] + (this.title ? 5.5 : 3));
    }

    /** Laid out anew, wired and named: this.signs, .wires, .named and .names. */
    compose(rails, aspect) {
        const named = new Set();
        // Where a wire finds no way, or a tedious one, its net is named at the pins, which takes room, so all is
        // laid out again.
        for (let round = 0; ; round++) {
            this.lay(rails, named, aspect);
            this.wires = wire(this.signs);
            const bad = this.wires.failed.length ? this.wires.failed : round < 12 ? this.tedious() : [];
            if (!bad.length) break;
            bad.forEach((n) => named.add(n));
        }
        this.named = [...new Set([...named].map(netOf))];
        this.label();
    }

    /** Where each sign lies and what it is wired to, as plain data: see hand.js. */
    get places() { return placesOf(this); }

    /** The wire a reader would lose on its way, the worst alone: much longer than its ends are apart, or over many others. */
    tedious() {
        let worst = null, most = 1;
        for (const [name, runs] of this.wires.lines) {
            if (!runs.length) continue;
            const long = runs.reduce((s, [a, b]) => s + Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 0), at = this.signs.flatMap((s) => s.sign.pins.filter((p) => s.link(p.n) === name).map((p) => [s.x + p.x, s.y + p.y])), span = (k) => Math.max(...at.map((p) => p[k])) - Math.min(...at.map((p) => p[k]));
            const score = Math.max((this.wires.crosses.get(name) || 0) / 2, long / (1.7 * (span(0) + span(1)) + 14 + 4 * at.length), long / 110);
            if (score > most) { most = score; worst = name; }
        }
        return worst ? [worst] : [];
    }

    // ---- Where the signs go ----

    lay(rails, named, aspect) {
        const all = [], nets = this.design.nets(), signal = (n) => n !== null && !rails.has(n) && !named.has(n);
        for (const part of this.design.parts.values()) part.def.units.forEach((u, i) => { const s = new Sign(part, u, i === 0); if (i === 0 || [...s.nets.values()].some((n) => n !== null)) all.push(s); });
        for (const s of all) s.stand(rails);
        const free = new Set(all), blocks = [], context = { rails, named, nets, flags: new Set() };
        for (const s of all) if (s.part.def.gives && free.has(s)) { const b = power(s, free, context); if (b) blocks.push(b); }
        // A chip with many signals, and the plugs that take several of them, have names at their pins.
        const hubs = [...free].filter((s) => s.sign.titled && new Set([...s.nets.values()].filter(signal)).size >= MANY), cut = new Set(hubs), held = new Set(hubs.flatMap((s) => [...s.nets.values()].filter(signal)));
        for (const s of free) if (s.part.def.connector && [...s.nets.values()].some((n) => held.has(n))) cut.add(s);
        const rest = [...free].filter((s) => !cut.has(s));
        this.back(rest, signal);
        const alone = rest.filter((s) => ![...s.nets.values()].some((n) => n !== null && !rails.has(n))), groups = [];
        const left = new Set(rest.filter((s) => !alone.includes(s)));
        while (left.size) groups.push(this.group(left, signal));
        for (const s of cut) if (!hubs.includes(s)) groups.push([s]);
        for (const g of groups) if (cut.has(g[0])) { const [s] = g; s.x = s.y = 0; g.block = block([s.dress(rails)]); } else g.block = this.cell(g, { ...context, signal, cut });
        // Beside a chip what belongs to it; the others by themselves.
        const near = new Map(hubs.map((h) => [h, []])), others = [];
        for (const g of groups) {
            const of = (h) => h.sign.pins.filter((p) => { const n = h.nets.get(p.n); return n !== null && !rails.has(n) && g.some((s) => [...s.nets.values()].includes(n)); }), hub = hubs.find((h) => of(h).length);
            if (!hub) { others.push(g); continue; }
            const on = of(hub), side = on.reduce((s, p) => s + p.way[0], 0) > 0 ? 1 : -1;
            near.get(hub).push({ g, side, y: on.reduce((s, p) => s + p.y, 0) / on.length });
        }
        for (const h of hubs) blocks.push(this.about(h, near.get(h), rails));
        blocks.push(...others.map((g) => g.block));
        const rank = (s) => (s.part.def.connector ? 0 : s.part.kind === 'U' && s.unit.shape !== 'power' ? 1 : 2), width = Math.max(56, ...blocks.map((b) => b.box[2] - b.box[0]));
        const row = alone.sort((a, b) => rank(a) - rank(b)).map((s) => { s.x = s.y = 0; return block([s.dress(rails)]); });
        // The row of the supplies below the rest, or beside it.
        const arrange = ([wide, foot, beside]) => {
            const parts = [[blocks, wide, 3], [row, foot, 2]].filter(([l]) => l.length).map(([l, w, gap]) => shelf(l.map((b) => block(b.signs)), w, gap));
            if (parts.length > 1) { const [a, b] = parts; if (beside) shift(b, Math.ceil(a.box[2]) + 3, Math.max(0, Math.round((a.box[3] - b.box[3]) / 2))); else shift(b, 0, Math.ceil(a.box[3]) + 3); }
            return parts.flatMap((b) => b.signs);
        };
        let best = [width, width, false];
        if (aspect) {
            // The way that can be shown largest on the sheet.
            const wides = [width, ...[80, 110, 140].filter((w) => w > width)], ways = wides.flatMap((w) => [[w, w, false], ...[12, 24, 36].map((foot) => [w, foot, true])]), size = (way) => { const signs = arrange(way); if (!signs.length) return 0; const b = block(signs).box; return Math.max((b[2] - b[0]) / aspect, b[3] - b[1]); };
            let least = Infinity;
            for (const way of ways) { const s = size(way); if (s < least - 0.5) { least = s; best = way; } }
        }
        this.signs = arrange(best);
    }

    /** Takes out of `left` all that hangs together by its signals. */
    group(left, signal) {
        const [first] = left, out = [first];
        left.delete(first);
        for (let k = 0; k < out.length; k++) for (const n of out[k].nets.values()) if (signal(n)) for (const s of [...left]) if ([...s.nets.values()].includes(n)) { left.delete(s); out.push(s); }
        return out;
    }

    /** A group as its usual picture, or followed from pin to pin. A net with several pins here and others elsewhere has a flag. */
    cell(g, context) {
        const { rails, signal, cut } = context, count = new Map(), flags = new Set();
        for (const s of g) for (const n of s.nets.values()) if (signal(n)) count.set(n, (count.get(n) || 0) + 1);
        for (const [n, k] of count) if (k > 1 && [...cut].some((c) => [...c.nets.values()].includes(n))) flags.add(n);
        const own = { ...context, flags, count }, b = crystal(g, own) || star(g, own);
        if (b) return b;
        const list = [...g, ...[...flags].map((n) => new Flag(n, n))], on = new Map();
        for (const s of list) for (const [n, net] of s.nets) {
            if (!signal(net)) continue;
            if (count.get(net) > 1 && s.links) s.links.set(n, net);
            if (!on.has(net)) on.set(net, []); on.get(net).push({ s, n });
        }
        return block(this.follow(new Set(list), on, rails, signal));
    }

    /** A chip in the middle and what belongs to it to the left and to the right, near the pins it is for. */
    about(hub, near, rails) {
        hub.x = hub.y = 0; hub.dress(rails);
        const high = hub.box[3] - hub.box[1], sides = [-1, 1].map((side) => {
            const list = near.filter((o) => o.side === side).sort((a, b) => a.y - b.y);
            if (!list.length) return null;
            for (const { g } of list) for (const s of g) if (side > 0 && g.length === 1 && s.part.def.connector) { s.turn(0, true).dress(rails); g.block = block([s]); }
            const area = list.reduce((s, { g }) => s + (g.block.box[2] - g.block.box[0] + 2) * (g.block.box[3] - g.block.box[1] + 2), 0), widest = Math.max(...list.map(({ g }) => g.block.box[2] - g.block.box[0] + 2));
            return { side, b: shelf(list.map((o) => o.g.block), Math.max(widest, Math.ceil(1.25 * area / high)), 2) };
        });
        const out = [hub];
        for (const o of sides) if (o) {
            const { side, b } = o, middle = Math.round((hub.box[1] + hub.box[3]) / 2 - (b.box[1] + b.box[3]) / 2);
            shift(b, side < 0 ? Math.floor(hub.box[0] - 3 - b.box[2]) : Math.ceil(hub.box[2] + 3 - b.box[0]), middle);
            out.push(...b.signs);
        }
        return block(out);
    }

    /** Marks what goes from an output back to an input of the same amplifier, gate or transistor. */
    back(signs, signal) {
        const acts = signs.filter((s) => s.sign.amp || TRANSISTORS.includes(s.unit.shape) || GATES.includes(s.unit.shape)), ends = (s) => s.sign.pins.map((p) => s.nets.get(p.n)), series = signs.filter((s) => s.flat && !s.upright && ends(s).every(signal) && ends(s)[0] !== ends(s)[1]);
        const outs = (a) => a.sign.pins.filter((p) => p.way[0] > 0 || ['c', 'd'].some((k) => a.unit.pins[k] === p.n)).map((p) => a.nets.get(p.n)).filter(signal), ins = (a) => a.sign.pins.filter((p) => p.way[0] < 0).map((p) => a.nets.get(p.n)).filter(signal);
        const mark = (s, a, k) => { s.turn(k); s.over = a; (a.above = a.above || []).push(s); };
        for (const s of series) for (const a of acts) {
            const out = outs(a), into = ins(a), [p, q] = ends(s);
            // Or to the net one part before an input, as in a filter of Sallen and Key.
            for (const o of series) if (o !== s) { const [u, v] = ends(o); for (const [from, to] of [[u, v], [v, u]]) if (!out.includes(from) && !out.includes(to) && ins(a).includes(from)) into.push(to); }
            const k = out.includes(q) && into.includes(p) ? 0 : out.includes(p) && into.includes(q) ? 2 : -1;
            if (k >= 0) { mark(s, a, k); break; }
        }
        // Or from behind an output stage of transistors, or behind a resistor.
        for (const s of series) if (!s.over) for (const a of acts) {
            if (!a.sign.amp) continue;
            const out = outs(a), into = ins(a).filter((n) => !out.includes(n)), [p, q] = ends(s), seen = new Set(out), list = [...out];
            for (let k = 0; k < list.length; k++) for (const o of signs) {
                if (o === s || o === a || o.over || o.upright || !(o.flat || TRANSISTORS.includes(o.unit.shape)) || ![...o.nets.values()].includes(list[k])) continue;
                for (const n of o.nets.values()) if (signal(n) && !into.includes(n) && !seen.has(n)) { seen.add(n); list.push(n); }
            }
            const k = seen.has(q) && into.includes(p) ? 0 : seen.has(p) && into.includes(q) ? 2 : -1;
            if (k >= 0) { mark(s, a, k); break; }
        }
    }

    /** Lays out what hangs together with the best sign to begin at, by columns from left to right. */
    follow(left, on, rails, signal) {
        const first = (s) => { if (s.unit.shape === 'flag') return 4; const nets = [...s.nets.values()].filter(signal), into = nets.some((n) => /^(v?in|input|audio|mic|sens|sig|rx)/i.test(n)); return s.over ? 99 : s.part.virtual ? 1 : s.part.def.connector ? (into ? 2 : 4) : into && s.flat && !s.upright ? 3 : s.sign.titled ? 5 : s.shunt ? 9 : 7; };
        const start = [...left].reduce((a, b) => (first(b) < first(a) ? b : a)), band = [], columns = new Map(), queue = [], count = new Map();
        const put = (s, column, y, way = 0) => {
            // The nearest free place to where it should be, upwards or downwards alone for what hangs from a wire.
            const key = Math.round(column * 1000) / 1000, there = columns.get(key) || columns.set(key, []).get(key);
            s.dress(rails);
            const free = (t) => !there.some((o) => meets([0, s.box[1] + t, 1, s.box[3] + t], [0, o.box[1] + o.y, 1, o.box[3] + o.y], 0.9));
            let at = Math.round(y);
            for (let k = 0; !free(at); k++) at = Math.round(y) + (way ? way * (k + 1) : (k % 2 ? 1 : -1) * ((k >> 1) + 1));
            s.y = at; s.column = key; there.push(s); left.delete(s); band.push(s); queue.push(s);
            (s.above || []).forEach((o) => { if (left.has(o)) put(o, key, s.y + s.box[1] - 2, -1); });
        };
        put(start, 0, 0);
        while (queue.length) {
            const s = queue.shift();
            for (const p of s.sign.pins) {
                const net = s.nets.get(p.n);
                if (!signal(net)) continue;
                const side = p.way[0] || 0, y = s.y + p.y, step = side || 1;
                // From an output the net goes on to the right, not from the input that it comes back to.
                if (side < 0 && s.sign.pins.some((q) => q.way[0] > 0 && s.nets.get(q.n) === net)) continue;
                for (const { s: o, n } of on.get(net)) {
                    if (!left.has(o) || (o.over && left.has(o.over))) continue;
                    if (o.shunt) {
                        const down = o.pin(n).way[1] < 0, way = down ? 1 : -1;
                        // Straight above or below a pin that looks that way, else beside it.
                        if (!side && p.way[1] === way && !columns.get(s.column).some((k) => k !== s && (k.y - s.y) * way > 0)) { o.off = p.x + (s.off || 0); put(o, s.column, y + way * 5, way); } else { const k = count.get(net) || 0; count.set(net, k + 1); put(o, s.column + step * (0.4 + 0.04 * k), y + way * 4, way); }
                        continue;
                    }
                    if (o.flat && !o.upright && !o.over) {
                        const ends = [...o.nets.values()], other = ends[0] === net ? ends[1] : ends[0], same = signal(other) && s.sign.pins.find((q) => q !== p && s.nets.get(q.n) === other);
                        // Between two pins of one side it stands upright beside them.
                        if (same && side && same.way[0] === side) { const firstUp = (same.y > p.y) === (ends[0] === net); o.turn(firstUp ? 1 : 3); o.upright = true; put(o, s.column + step * 0.3, (y + s.y + same.y) / 2); continue; }
                        o.turn((ends[0] === net) === (step > 0) ? 0 : 2);
                    } else if (o.unit.shape === 'flag') o.face([-step, 0]); else if (o.part.def.connector && step > 0) o.turn(0, true);
                    put(o, s.column + step, y - o.pin(n).y);
                }
            }
        }
        // What was only reached from an input that is also an output, or lies over a sign that is not here.
        for (const s of [...left]) if (left.has(s)) put(s, Math.max(...columns.keys()) + 1, 0);
        // Columns side by side, with room between for the wires that turn there.
        const keys = [...columns.keys()].sort((a, b) => a - b);
        let edge = 0, before = null;
        for (const k of keys) {
            const list = columns.get(k), looking = (l, way) => new Set((l || []).flatMap((s) => s.sign.pins.filter((p) => (p.way[0] || way) === way).map((p) => s.nets.get(p.n)).filter(signal)));
            const gap = before ? 3 + Math.min(7, Math.ceil(new Set([...looking(before, 1), ...looking(list, -1)]).size * 0.75)) : 0, reach = Math.max(...list.map((s) => -(s.box[0] + (s.off || 0)))), x = Math.ceil(edge + gap + reach);
            for (const s of list) s.x = x + (s.off || 0);
            edge = Math.max(...list.map((s) => s.x + s.box[2])); before = list;
        }
        return band;
    }

    // ---- Names on wires ----

    label() {
        const taken = this.signs.flatMap((s) => s.solids.map((b) => moved(b, s.x, s.y))), all = [...this.wires.lines.entries()].flatMap(([name, runs]) => runs.map((r) => ({ name, r }))), flagged = new Set(this.signs.filter((s) => s.unit.shape === 'flag').map((s) => s.link('1')));
        this.names = [];
        for (const [name, runs] of this.wires.lines) {
            if (flagged.has(name)) continue;
            const net = netOf(name), w = wide(net, 0.85), flat = runs.filter(([a, b]) => a[1] === b[1]).sort((p, q) => Math.abs(q[1][0] - q[0][0]) - Math.abs(p[1][0] - p[0][0]));
            search: for (const [a, b] of flat) {
                const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
                if (hi - lo < w + 0.4) break;
                for (let x = lo + 0.2; x + w <= hi; x += 0.5) for (const y of [a[1] - 0.25, a[1] + 0.95]) {
                    const t = { text: net, x, y, size: 0.85 }, box = textBox(t);
                    if (taken.some((o) => meets(box, o, 0.05)) || all.some(({ r: [p, q] }) => meets(box, [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]))) continue;
                    taken.push(box); this.names.push({ ...t, box, net, wire: name });
                    break search;
                }
            }
        }
    }

    // ---- The drawing ----

    get picture() {
        if (this._picture) return this._picture;
        const boxes = this.signs.map((s) => moved(s.box, s.x, s.y)), ends = [...this.wires.lines.values()].flat(2);
        this.origin = [0, 0];
        if (!boxes.length) return new Picture(80, 40, [], { paper: this.paper });
        const all = [...boxes, ...ends.map(([x, y]) => [x, y, x, y])].reduce(grown), top = this.title ? 4 : 1.5, o = [1.5 - all[0], top - all[1]], out = [];
        // Where the signs' own 0, 0 is on the picture, in steps of the grid of 10 pixels.
        this.origin = o;
        const px = (x, y) => [(x + o[0]) * GRID, (y + o[1]) * GRID];
        const path = (l, x, y, color, width) => out.push({ t: 'path', d: l.d.map((p) => px(p[0] + x, p[1] + y)), close: l.close, stroke: color, width: l.bold ? width * 1.6 : width, fill: l.fill ? color : null });
        const text = (t, x, y, fill) => { const [u, v] = px(t.x + x, t.y + y); out.push({ t: 'text', x: u, y: v, text: t.text, size: t.size * GRID, anchor: t.anchor || 'start', fill, bold: t.bold || t.kind === 'ref' }); };
        for (const [, runs] of this.wires.lines) for (const [a, b] of runs) path({ d: [a, b] }, 0, 0, INK.wire, 1.2);
        for (const [x, y] of this.wires.dots) { const [u, v] = px(x, y); out.push({ t: 'circle', x: u, y: v, r: 2.6, fill: INK.wire }); }
        for (const s of this.signs) {
            const color = s.part.def.paint || INK.line;
            for (const l of s.sign.lines) path(l, s.x, s.y, l.fill && s.part.def.led ? color : INK.line, 1.3);
            for (const [x, y, r] of s.sign.circles) { const [u, v] = px(x + s.x, y + s.y); out.push({ t: 'circle', x: u, y: v, r: r * GRID, stroke: INK.line, width: 1.3 }); }
            for (const g of s.signs) { for (const l of g.lines) path(l, s.x + g.x, s.y + g.y, g.rail ? INK.wire : INK.faint, 1.2); for (const t of g.texts) text(t, s.x + g.x, s.y + g.y, INK.name); }
            for (const t of s.sign.texts) text(t, s.x, s.y, t.faint ? INK.faint : INK.text);
            for (const w of s.words) text(w, s.x, s.y, w.kind === 'ref' ? INK.ref : INK.text);
        }
        for (const t of this.names) text(t, 0, 0, INK.name);
        if (this.title) out.push({ t: 'text', x: 15, y: 22, text: this.title, size: 14, fill: INK.text, bold: true });
        return this._picture = new Picture((all[2] + o[0] + 1.5) * GRID, (all[3] + o[1] + 1.5) * GRID, out, { paper: this.paper, title: this.title });
    }

    /**
     * What a reader would stumble over: wires that cross, words on words or on wires, nets that are named at their
     * pins for want of a good way, and nets in several pieces of which one has no name.
     */
    faults() {
        const boxes = this.signs.flatMap((s, i) => s.solids.map((b) => ({ b: moved(b, s.x, s.y), i }))), runs = [...this.wires.lines.entries()].flatMap(([name, l]) => l.map(([p, q]) => ({ name, b: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] }))), overlaps = [];
        boxes.forEach((a, i) => { for (const b of boxes.slice(0, i)) if (a.i !== b.i && meets(a.b, b.b, -0.05)) overlaps.push([this.signs[a.i].name, this.signs[b.i].name]); });
        for (const s of this.signs) for (const w of s.words) for (const r of runs) if (meets(moved(w.box, s.x, s.y), r.b)) overlaps.push([w.text, netOf(r.name)]);
        for (const n of this.names) for (const r of runs) if (meets(n.box, r.b)) overlaps.push([n.text, netOf(r.name)]);
        // Each wire is a piece, and so is each pin with a sign or a name of its own.
        const pieces = new Map(), piece = (net, key, said) => { if (!pieces.has(net)) pieces.set(net, new Map()); const m = pieces.get(net); m.set(key, m.get(key) || said); };
        this.signs.forEach((s, i) => { for (const p of s.sign.pins) { const net = s.nets.get(p.n), link = s.link(p.n); if (net !== null) piece(net, link || `${i} ${p.n}`, !link || s.unit.shape === 'flag'); } });
        for (const n of this.names) piece(n.net, n.wire, true);
        return { crossings: this.wires.crossings, overlaps, labelled: this.named, apart: [...pieces].filter(([, m]) => m.size > 1 && [...m.values()].some((said) => !said)).map(([net]) => net) };
    }
}

export const schematic = (d, options) => new Schematic(d, options);
