// lib/circuit/cells.js — groups of parts that are always drawn alike: a regulator between its capacitors, a crystal
// with its two, what hangs on one net between the supplies (a reset with its resistor and button), and how such
// blocks are put beside each other.
//
// A block is { signs, box }: signs with their places, and the room they take. Its place 0, 0 is on its main wire.

import { Flag, grown, moved } from './signs.js';

export function block(signs) { return { signs, box: signs.map((s) => moved(s.box, s.x, s.y)).reduce(grown) }; }
export function shift(b, dx, dy) { for (const s of b.signs) { s.x += dx; s.y += dy; } b.box = moved(b.box, dx, dy); return b; }

/** Blocks in rows no wider than `width`, their main wires on one line, as one block with its corner at 0, 0. */
export function shelf(blocks, width, gap = 2) {
    let x = 0, y = 0, row = [];
    const settle = () => { if (!row.length) return; const up = Math.ceil(-Math.min(...row.map((b) => b.box[1]))); for (const b of row) shift(b, 0, y + up); y = Math.ceil(Math.max(...row.map((b) => b.box[3]))) + gap; row = []; x = 0; };
    for (const b of blocks) {
        const left = Math.ceil(-b.box[0]), w = left + Math.ceil(b.box[2]);
        if (row.length && x + w > width) settle();
        shift(b, x + left, 0); x += w + gap; row.push(b);
    }
    settle();
    return block(blocks.flatMap((b) => b.signs));
}

/** Puts signs from left to right on one wire at y = 0; the place of each is its left end. */
class Line {
    constructor(rails, gap = 2) { this.rails = rails; this.gap = gap; this.signs = []; this.edge = 0; }
    /** Several that share one column: [[sign, y], ...]. */
    put(list) {
        if (!list.length) return;
        for (const [s] of list) s.dress(this.rails);
        const x = this.edge + Math.ceil(-Math.min(...list.map(([s]) => s.box[0] + (s.off || 0))));
        for (const [s, y] of list) { s.x = x + (s.off || 0); s.y = y; this.signs.push(s); }
        this.edge = Math.ceil(Math.max(...list.map(([s]) => s.x + s.box[2]))) + this.gap;
    }
}

/**
 * A regulator with what feeds it, its capacitors and, when nothing else is on its output, what it feeds, on one wire
 * from the plug to the plug. Takes its signs out of `free`; null where it has no input or output.
 */
export function power(reg, free, { rails, named, nets }) {
    const { part } = reg, pinOf = (role) => part.pins.find((p) => p.role === role), from = part.nets.get(pinOf('supply').n), to = part.nets.get(pinOf('source').n);
    if (!from || !to || from === to) return null;
    const wire = (net) => { const w = `${net} @${part.ref}`; return named.has(w) ? null : w; }, chips = (net) => new Set((nets.get(net) || []).filter((o) => o.part.kind === 'U' && o.part !== part).map((o) => o.part));
    const ends = (s) => s.sign.pins.map((p) => s.nets.get(p.n)), ground = (n) => n !== null && rails.volts(n) === 0;
    const line = new Line(rails), take = (s) => { free.delete(s); for (const p of s.sign.pins) { const n = s.nets.get(p.n); s.links.set(p.n, n === from || n === to ? wire(n) : n !== null && !rails.has(n) && !named.has(n) ? n : null); } return s; };
    const caps = (net) => { const all = [...free].filter((s) => s.part.kind === 'C' && s.upright && ends(s).includes(net) && ends(s).some(ground)).sort((a, b) => b.part.value - a.part.value); return chips(net).size ? all.slice(0, 1) : all; };
    const plugs = (net) => [...free].filter((s) => s.part.def.connector && ends(s).includes(net) && ends(s).every((n) => n === null || n === net || ground(n)));
    const flag = (net) => (wire(net) ? [[new Flag(net, wire(net), { volts: rails.volts(net) }), rails.volts(net) < 0 ? 1 : -1]] : []);
    const pinAt = (s, net) => s.sign.pins.find((p) => s.nets.get(p.n) === net);
    for (const s of plugs(from).slice(0, 1)) { take(s); line.put([[s, -pinAt(s, from).y]]); }
    const inside = caps(from);
    if (!inside.length) line.put(flag(from));
    inside.forEach((s, i) => line.put([[take(s), 4], ...(i ? [] : flag(from))]));
    take(reg); line.put([[reg, -reg.pin(pinOf('supply').n).y]]);
    const outside = caps(to);
    if (!outside.length) line.put(flag(to));
    outside.forEach((s, i) => line.put([[take(s), 4], ...(i ? [] : flag(to))]));
    if (!chips(to).size) {
        // A resistor and a light, or the like: one below the other down to the ground.
        for (const a of [...free].filter((s) => s.flat && s.shunt && s.upright && ends(s).includes(to))) {
            const between = ends(a).find((n) => n !== to), on = nets.get(between) || [], b = [...free].find((s) => s !== a && s.flat && s.shunt && s.upright && ends(s).includes(between) && ends(s).some(ground));
            if (on.length !== 2 || !b || named.has(between)) continue;
            line.put([[take(a), 4], [take(b), 12]]);
        }
        for (const s of plugs(to).slice(0, 1)) { s.turn(0, true); take(s); line.put([[s, -pinAt(s, to).y]]); }
    }
    return block(line.signs);
}

/** A crystal lying between its two capacitors, the names of its nets to both sides; null when `signs` are something else. */
export function crystal(signs, { rails, named, flags, count }) {
    const y = signs.find((s) => s.unit.shape === 'crystal');
    if (!y || y.upright || signs.some((s) => s !== y && !(s.flat && s.shunt))) return null;
    y.turn(0);
    const link = (s) => { for (const p of s.sign.pins) { const n = s.nets.get(p.n); s.links.set(p.n, count.get(n) > 1 ? n : null); } s.dress(rails); return s; };
    link(y); y.x = 0; y.y = 0;
    const out = [y];
    y.sign.pins.forEach((p, i) => {
        const net = y.nets.get(p.n), side = i ? 1 : -1;
        let x = side * 6;
        for (const s of signs) if (s !== y && [...s.nets.values()].includes(net)) { link(s); const down = s.sign.pins.find((q) => s.nets.get(q.n) === net).way[1] < 0; s.x = x; s.y = down ? 5 : -5; out.push(s); x += side * 8; }
        if (flags.has(net) && !named.has(net)) { const f = new Flag(net, net, { way: [-side, 0] }); f.x = x; f.y = 0; out.push(f); }
    });
    return block(out);
}

/** All that hangs on one net between it and the supplies: upwards and downwards from one wire, its name at the end. */
export function star(signs, { rails, named, flags }) {
    if (signs.length < 2 || signs.some((s) => !(s.flat && s.shunt))) return null;
    const own = (s) => [...s.nets.values()].find((n) => n !== null && !rails.has(n)), net = own(signs[0]);
    if (named.has(net) || signs.some((s) => own(s) !== net)) return null;
    const up = [], down = [], line = new Line(rails);
    for (const s of signs) { const p = s.sign.pins.find((q) => s.nets.get(q.n) === net); s.links.clear(); s.links.set(p.n, net); (p.way[1] > 0 ? up : down).push(s); }
    for (let i = 0; i < Math.max(up.length, down.length); i++) line.put([...(up[i] ? [[up[i], -4]] : []), ...(down[i] ? [[down[i], 4]] : [])]);
    if (flags.has(net)) line.put([[new Flag(net, net), 0]]);
    return block(line.signs);
}
