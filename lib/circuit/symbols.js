// lib/circuit/symbols.js — the signs of a schematic, by IEC 60617 where it has one: a resistor is a box,
// gates have their usual American outlines. Units are the grid of the drawing; y goes down.
//
// symbol(shape, pins, part) gives { pins: [{ n, x, y, way: [dx, dy] }], lines, circles, texts, solid }:
// `way` is where a wire leaves the pin, `solid` the box [x0, y0, x1, y1] that no wire goes through.
// All pins are on whole places of the grid.

import { wide } from './shapes.js';

const L = [-1, 0], R = [1, 0], U = [0, -1], D = [0, 1];
const line = (...d) => ({ d }), filled = (...d) => ({ d, close: true, fill: true }), closed = (...d) => ({ d, close: true });
const arc = (x, y, r, from, to, n = 12, ry = r) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [x + r * Math.cos(a), y + ry * Math.sin(a)]; });
// An arrow's head with its point at b, coming from a.
const head = (a, b, size = 0.55) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n], m = [b[0] - u[0] * size, b[1] - u[1] * size], w = size * 0.42; return filled(b, [m[0] - u[1] * w, m[1] + u[0] * w], [m[0] + u[1] * w, m[1] - u[0] * w]); };

// Two terminals lie flat, the first to the left.
const lead = (x) => [line([-3, 0], [-x, 0]), line([x, 0], [3, 0])];
const triangle = closed([-0.8, -0.85], [-0.8, 0.85], [0.8, 0]);
const FLAT = {
    resistor: () => ({ lines: [...lead(1.5), closed([-1.5, -0.55], [1.5, -0.55], [1.5, 0.55], [-1.5, 0.55])] }),
    ldr: () => ({ lines: [...lead(1.5), closed([-1.5, -0.55], [1.5, -0.55], [1.5, 0.55], [-1.5, 0.55]), line([-1.5, -1.9], [-0.8, -1.2]), head([-1.5, -1.9], [-0.7, -1.1], 0.45), line([-0.6, -1.9], [0.1, -1.2]), head([-0.6, -1.9], [0.2, -1.1], 0.45)], tall: 1.9 }),
    fuse: () => ({ lines: [line([-3, 0], [3, 0]), closed([-1.5, -0.55], [1.5, -0.55], [1.5, 0.55], [-1.5, 0.55])] }),
    capacitor: () => ({ lines: [...lead(0.28), { ...line([-0.28, -1], [-0.28, 1]), bold: true }, { ...line([0.28, -1], [0.28, 1]), bold: true }] }),
    polar: () => ({ lines: [...lead(0.28), closed([-0.6, -1], [-0.2, -1], [-0.2, 1], [-0.6, 1]), filled([0.2, -1], [0.6, -1], [0.6, 1], [0.2, 1]), line([-1.5, -0.7], [-0.9, -0.7]), line([-1.2, -1], [-1.2, -0.4])] }),
    inductor: () => ({ lines: [...lead(2), line(...[-1.5, -0.5, 0.5, 1.5].flatMap((x) => arc(x, 0, 0.5, 180, 360, 8)))] }),
    diode: () => ({ lines: [...lead(0.8), triangle, line([0.8, -0.85], [0.8, 0.85])] }),
    schottky: () => ({ lines: [...lead(0.8), triangle, line([0.45, -0.55], [0.45, -0.85], [0.8, -0.85], [0.8, 0.85], [1.15, 0.85], [1.15, 0.55])] }),
    zener: () => ({ lines: [...lead(0.8), triangle, line([0.45, -0.85], [0.8, -0.85], [0.8, 0.85], [1.15, 0.85])] }),
    led: () => ({ lines: [...lead(0.8), triangle, line([0.8, -0.85], [0.8, 0.85]), line([-0.1, -1], [0.6, -1.7]), head([-0.1, -1], [0.7, -1.8], 0.45), line([0.6, -0.95], [1.3, -1.65]), head([0.6, -0.95], [1.4, -1.75], 0.45)], tall: 1.8 }),
    crystal: () => ({ lines: [...lead(0.9), line([-0.9, -0.9], [-0.9, 0.9]), line([0.9, -0.9], [0.9, 0.9]), closed([-0.5, -1], [0.5, -1], [0.5, 1], [-0.5, 1])] }),
    switch: () => ({ lines: [...lead(1.2), line([-1.1, -0.65], [1.1, -0.65]), line([0, -0.65], [0, -1.2]), line([-0.5, -1.2], [0.5, -1.2])], circles: [[-1.05, 0, 0.18], [1.05, 0, 0.18]], tall: 1.2 }),
    source: () => ({ lines: [...lead(1.3), line([-0.9, 0], [-0.3, 0]), line([-0.6, -0.3], [-0.6, 0.3]), line([0.6, -0.3], [0.6, 0.3])], circles: [[0, 0, 1.3]], tall: 1.3 }),
    current: () => ({ lines: [...lead(1.3), line([-0.8, 0], [0.8, 0]), head([-0.8, 0], [0.9, 0])], circles: [[0, 0, 1.3]], tall: 1.3 }),
};
/** Whether a sign has two ends that lie on one line, and may be turned. */
export const isFlat = (shape) => shape in FLAT;

// Transistors: the control to the left, the current from top to bottom.
function transistor(shape, pins) {
    const mos = shape.endsWith('mos'), upper = shape === 'npn' ? 'c' : shape === 'pnp' ? 'e' : shape === 'nmos' ? 'd' : 's', lower = { c: 'e', e: 'c', d: 's', s: 'd' }[upper], control = mos ? 'g' : 'b';
    const at = [{ n: pins[control], x: -3, y: 0, way: L }, { n: pins[upper], x: 1, y: -3, way: U }, { n: pins[lower], x: 1, y: 3, way: D }];
    const lines = mos
        ? [line([-3, 0], [-0.9, 0]), line([-0.9, -1], [-0.9, 1]), ...[-1, 0, 1].map((y) => ({ ...line([-0.45, y - 0.35], [-0.45, y + 0.35]), bold: true })), line([-0.45, -1], [1, -1], [1, -3]), line([-0.45, 1], [1, 1], [1, 3]), line([-0.45, 0], [1, 0], [1, shape === 'nmos' ? 1 : -1]), shape === 'nmos' ? head([1, 0], [-0.4, 0]) : head([-0.4, 0], [1, 0])]
        : [line([-3, 0], [-0.5, 0]), { ...line([-0.5, -1.05], [-0.5, 1.05]), bold: true }, line([-0.5, -0.45], [1, -1.35], [1, -3]), line([-0.5, 0.45], [1, 1.35], [1, 3]), shape === 'npn' ? head([-0.5, 0.45], [0.85, 1.26]) : head([1, -1.35], [-0.4, -0.51])];
    return { pins: at, lines, circles: [[0.2, 0, 1.75]], solid: [-3, -3, 2, 3], beside: 2.3 };
}

const GATES = {
    and: [line(...[[0, -2], [-2, -2], [-2, 2], [0, 2]]), line(...arc(0, 0, 2, 90, -90, 16))],
    or: [line([-2.3, -2], [-0.6, -2]), line([-2.3, 2], [-0.6, 2]), line(...arc(-0.6, 2, 3, -90, -28, 10, 4)), line(...arc(-0.6, -2, 3, 90, 28, 10, 4)), line(...arc(-4.9, 0, 3.28, -37.6, 37.6))],
    not: [closed([-2, -1.5], [-2, 1.5], [1.6, 0])],
};
function gate(shape, pins) {
    const single = shape === 'not' || shape === 'schmitt', bubble = single || shape === 'nand', at = single ? [{ n: pins.a, x: -3, y: 0, way: L }] : [{ n: pins.a, x: -3, y: -1, way: L }, { n: pins.b, x: -3, y: 1, way: L }];
    const end = single ? 1.6 : 2, lines = [...GATES[single ? 'not' : shape === 'nand' ? 'and' : shape === 'xor' ? 'or' : shape], ...at.map((p) => line([-3, p.y], [single || bubble || shape === 'and' ? -2 : -1.7, p.y])), line([bubble ? end + 0.5 : end, 0], [3, 0])];
    if (shape === 'xor') lines.push(line(...arc(-5.3, 0, 3.28, -37.6, 37.6)));
    if (shape === 'schmitt') lines.push(line([-1.6, 0.35], [-0.9, 0.35], [-0.9, -0.35], [-0.2, -0.35]), line([-1.2, 0.35], [-1.2, -0.35], [-0.9, -0.35]));
    return { pins: [...at, { n: pins.out, x: 3, y: 0, way: R }], lines, circles: bubble ? [[end + 0.25, 0, 0.25]] : [], solid: [-3, -2, 3, 2], above: single ? 1.7 : 2.2 };
}

const NAME = 0.85;                          // the size of a pin's name
const room = (names) => Math.max(0, ...names.map((s) => wide(s, NAME)));

function box(sides, part, narrow) {
    const named = (n) => part.def.pins.find((p) => p.n === n).name, { left = [], right = [], top = [], bottom = [] } = sides, title = narrow ? '' : part.label;
    const w0 = narrow ? 3 : Math.max(room(left.map(named)) + room(right.map(named)) + 2, 4 * Math.max(top.length, bottom.length) + 2, wide(title, 1) + 1.5, 6), w = 2 * Math.ceil(w0 / 2), from = top.length ? 3 : narrow ? 1 : 2;
    const rows = Math.max(left.length, right.length), h = narrow ? 2 * rows : from + 2 * rows + (bottom.length ? 2 : 1), x0 = -w / 2, x1 = w / 2, y0 = -Math.round(h / 2), y1 = y0 + h;
    const pins = [], lines = [closed([x0, y0], [x1, y0], [x1, y1], [x0, y1])], texts = [];
    const side = (list, x, way, anchor) => list.forEach((n, i) => { const y = y0 + from + 2 * i, out = x + way[0]; pins.push({ n, x: out, y, way }); lines.push(line([x, y], [out, y])); texts.push({ text: named(n), x: x - way[0] * 0.4, y: y + 0.3, size: NAME, anchor }); if (!narrow) texts.push({ text: n, x: x + way[0] * 0.1, y: y - 0.2, size: 0.65, anchor: anchor === 'start' ? 'end' : 'start', faint: true }); });
    side(left, x0, L, 'start'); side(right, x1, R, 'end');
    const row = (list, y, way) => list.forEach((n, i) => { const x = 4 * i - 2 * (list.length - 1); pins.push({ n, x, y: y + way[1], way }); lines.push(line([x, y], [x, y + way[1]])); texts.push({ text: named(n), x, y: way === U ? y + 1.1 : y - 0.45, size: NAME, anchor: 'middle' }); });
    row(top, y0, U); row(bottom, y1, D);
    if (title) texts.push({ text: title, x: 0, y: y1 - (bottom.length ? 1.6 : 0.6), size: 1, anchor: 'middle', bold: true });
    return { pins, lines, texts, circles: [], solid: [x0 - (left.length ? 1 : 0), y0 - (top.length ? 1 : 0), x1 + (right.length ? 1 : 0), y1 + (bottom.length ? 1 : 0)], corner: [x0, y0], titled: true };
}

/** The sign of a unit of a part. */
export function symbol(shape, pins, part) {
    if (FLAT[shape]) { const s = FLAT[shape](); return { circles: [], texts: [], ...s, pins: [{ n: pins.a, x: -3, y: 0, way: L }, { n: pins.b, x: 3, y: 0, way: R }], solid: [-3, -1, 3, 1], flat: true, tall: s.tall || (shape === 'resistor' || shape === 'fuse' || shape === 'inductor' ? 0.6 : 1) }; }
    switch (shape) {
        case 'npn': case 'pnp': case 'nmos': case 'pmos': return { texts: [], ...transistor(shape, pins) };
        case 'opamp': {
            const at = [{ n: pins.minus, x: -3, y: -1, way: L }, { n: pins.plus, x: -3, y: 1, way: L }, { n: pins.out, x: 3, y: 0, way: R }], lines = [closed([-2, -2.2], [-2, 2.2], [2.2, 0]), line([-3, -1], [-2, -1]), line([-3, 1], [-2, 1]), line([2.2, 0], [3, 0]), line([-1.7, -1], [-1.1, -1]), line([-1.7, 1], [-1.1, 1]), line([-1.4, 0.7], [-1.4, 1.3])];
            if (pins.up) { at.push({ n: pins.up, x: 0, y: -3, way: U }, { n: pins.down, x: 0, y: 3, way: D }); lines.push(line([0, -3], [0, -1.15]), line([0, 1.15], [0, 3])); }
            return { pins: at, lines, circles: [], texts: [], solid: [-3, pins.up ? -3 : -2, 3, pins.up ? 3 : 2], amp: true };
        }
        case 'power': return { pins: [{ n: pins.up, x: 0, y: -3, way: U }, { n: pins.down, x: 0, y: 3, way: D }], lines: [closed([-1.5, -2], [1.5, -2], [1.5, 2], [-1.5, 2]), line([0, -3], [0, -2]), line([0, 2], [0, 3])], circles: [], texts: [], solid: [-1.5, -3, 1.5, 3], beside: 2 };
        case 'pot': return { pins: [{ n: pins.a, x: -3, y: 0, way: L }, { n: pins.b, x: 3, y: 0, way: R }, { n: pins.wiper, x: 0, y: 3, way: D }], lines: [...FLAT.resistor().lines, line([0, 3], [0, 1.1]), head([0, 3], [0, 0.6])], circles: [], texts: [], solid: [-3, -1, 3, 3], above: 0.9 };
        case 'point': return { pins: [{ n: pins.a, x: 0, y: 0, way: D }], lines: [line([0, 0], [0, -0.6])], circles: [[0, -1, 0.4]], texts: [], solid: [-1, -1, 1, 0], beside: 0.8 };
        case 'connector': return box(pins, part, true);
        case 'box': return box(pins, part, false);
        case 'and': case 'or': case 'xor': case 'nand': case 'not': case 'schmitt': return { texts: [], ...gate(shape, pins) };
        default: throw new RangeError(`circuit: there is no sign '${shape}'`);
    }
}

/** The sign turned by quarters clockwise, after being mirrored left to right. Its words are not turned: it has none. */
export function turned(s, quarters = 0, mirror = false) {
    const one = ([x, y]) => { let p = mirror ? [-x, y] : [x, y]; for (let k = 0; k < quarters; k++) p = [-p[1] || 0, p[0]]; return p; };
    const [a, b] = [one([s.solid[0], s.solid[1]]), one([s.solid[2], s.solid[3]])];
    return {
        ...s, quarters,
        pins: s.pins.map((p) => { const [x, y] = one([p.x, p.y]); return { ...p, x, y, way: one(p.way) }; }),
        lines: s.lines.map((l) => ({ ...l, d: l.d.map(one) })), circles: s.circles.map(([x, y, r]) => [...one([x, y]), r]),
        texts: s.texts.map((t) => { const [x, y] = one([t.x, t.y]); return { ...t, x, y, anchor: mirror && t.anchor !== 'middle' ? (t.anchor === 'start' ? 'end' : 'start') : t.anchor }; }),
        corner: s.corner && [Math.min(one(s.corner)[0], one([-s.corner[0], s.corner[1]])[0]), s.corner[1]],
        solid: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
    };
}

/** The end of a wire at the ground or at a supply, the pin at 0, 0: down for the ground and what is below it, else up. */
export function rail(name, volts) {
    if (volts === 0 && /GND|^0$/i.test(name)) return { way: 1, lines: [line([0, 0], [0, 0.8]), { ...line([-0.9, 0.8], [0.9, 0.8]), bold: true }, line([-0.55, 1.15], [0.55, 1.15]), line([-0.2, 1.5], [0.2, 1.5])], texts: name === 'GND' ? [] : [{ text: name, x: 0, y: 2.6, size: 0.85, anchor: 'middle' }], box: name === 'GND' ? [-1, 0, 1, 1.6] : [-wide(name, 0.85) / 2, 0, wide(name, 0.85) / 2, 2.8] };
    const s = volts < 0 ? 1 : -1, w = Math.max(1, wide(name, 0.85) / 2 + 0.1);
    return { way: s, lines: [line([0, 0], [0, s * 0.9]), { ...line([-0.7, s * 0.9], [0.7, s * 0.9]), bold: true }], texts: [{ text: name, x: 0, y: s < 0 ? -1.25 : 1.95, size: 0.85, anchor: 'middle' }], box: s < 0 ? [-w, -2.1, w, 0] : [-w, 0, w, 2.1] };
}
