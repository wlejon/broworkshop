// lib/enclosure/letters.js — words to print or to mill: capitals and figures of one stroke's
// width with round ends, so that no part of a letter is thinner than another.

// Lines ('L x y x y ...') and arcs ('A cx cy rx ry from to', degrees) along the middle of the
// stroke, on a height of 100, after the letter's width.
const LETTERS = {
    A: [70, 'L0 0 35 100 70 0', 'L12 34 58 34'],
    B: [62, 'L0 0 0 100 35 100', 'A35 76 24 24 -90 90', 'L0 52 35 52', 'L0 0 35 0', 'A35 26 27 26 -90 90'],
    C: [62, 'A35 50 35 50 45 315'],
    D: [66, 'L0 0 0 100 30 100', 'L0 0 30 0', 'A30 50 36 50 -90 90'],
    E: [55, 'L55 100 0 100 0 0 55 0', 'L0 52 46 52'],
    F: [55, 'L55 100 0 100 0 0', 'L0 52 46 52'],
    G: [70, 'A35 50 35 50 45 360', 'L70 50 42 50'],
    H: [66, 'L0 0 0 100', 'L66 0 66 100', 'L0 52 66 52'],
    I: [0, 'L0 0 0 100'],
    J: [48, 'L48 100 48 24', 'A24 24 24 24 180 360'],
    K: [62, 'L0 0 0 100', 'L62 100 0 38', 'L22 60 62 0'],
    L: [50, 'L0 100 0 0 50 0'],
    M: [80, 'L0 0 0 100 40 30 80 100 80 0'],
    N: [66, 'L0 0 0 100 66 0 66 100'],
    O: [70, 'A35 50 35 50 0 360'],
    P: [60, 'L0 0 0 100 33 100', 'A33 73 27 27 -90 90', 'L33 46 0 46'],
    Q: [72, 'A35 50 35 50 0 360', 'L45 25 72 -4'],
    R: [60, 'L0 0 0 100 33 100', 'A33 73 27 27 -90 90', 'L33 46 0 46', 'L30 46 60 0'],
    S: [60, 'A30 75 28 25 30 270', 'A30 25 30 25 -150 90'],
    T: [64, 'L0 100 64 100', 'L32 100 32 0'],
    U: [66, 'L0 100 0 33', 'A33 33 33 33 180 360', 'L66 33 66 100'],
    V: [70, 'L0 100 35 0 70 100'],
    W: [92, 'L0 100 23 0 46 75 69 0 92 100'],
    X: [66, 'L0 0 66 100', 'L0 100 66 0'],
    Y: [66, 'L0 100 33 48 66 100', 'L33 48 33 0'],
    Z: [62, 'L0 100 62 100 0 0 62 0'],
    0: [58, 'A29 50 29 50 0 360'],
    1: [28, 'L0 78 28 100 28 0'],
    2: [60, 'A30 70 30 30 -30 165', 'L56 55 0 0 60 0'],
    3: [60, 'A30 75 27 25 -90 150', 'A30 25 30 25 -150 90'],
    4: [64, 'L46 0 46 100 0 30 64 30'],
    5: [60, 'L54 100 8 100 4 54', 'A29 32 31 32 -150 135'],
    6: [60, 'A30 31 30 31 0 360', 'L4 44 44 100'],
    7: [60, 'L0 100 60 100 22 0'],
    8: [60, 'A30 77 25 23 0 360', 'A30 27 30 27 0 360'],
    9: [60, 'A30 69 30 31 0 360', 'L56 56 16 0'],
    '-': [34, 'L0 48 34 48'], '+': [50, 'L0 48 50 48', 'L25 23 25 73'], '=': [46, 'L0 32 46 32', 'L0 64 46 64'], '_': [60, 'L0 0 60 0'],
    '.': [0, 'L0 0 0 0'], ',': [8, 'L8 2 0 -20'], ':': [0, 'L0 12 0 12', 'L0 62 0 62'], '/': [44, 'L0 -8 44 108'], "'": [0, 'L0 100 0 76'],
    '!': [0, 'L0 100 0 36', 'L0 0 0 0'], '?': [52, 'A26 74 26 26 -70 170', 'L35 50 27 32', 'L27 0 27 0'],
    '(': [18, 'A60 50 60 72 145 215'], ')': [18, 'A-42 50 60 72 -35 35'],
};
const RAD = Math.PI / 180, SPACE = 40, STEP = 15;

// A stroke's outline from its places, those that are one taken once.
const shape = (c) => bro.cad.polygon(c.reduce((out, p) => { const q = out[out.length - 1] || c[c.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.01) out.push(p); return out; }, []));
// Half a round end about a place, from the right of the way round to its left.
const end = ([x, y], way, r) => Array.from({ length: 180 / STEP + 1 }, (_, i) => { const a = way - 90 * RAD + i * STEP * RAD; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });

function strokes(spec, r) {
    const v = spec.slice(1).trim().split(/\s+/).map(Number);
    if (spec[0] === 'L') {
        const out = [];
        for (let i = 0; i + 3 < v.length; i += 2) { const a = [v[i], v[i + 1]], b = [v[i + 2], v[i + 3]], way = Math.atan2(b[1] - a[1], b[0] - a[0]); out.push(shape([...end(b, way, r), ...end(a, way + Math.PI, r)])); }
        return out;
    }
    // An arc of an ellipse: its two sides, square to the way it goes.
    const [cx, cy, rx, ry, from, to] = v, n = Math.max(2, Math.ceil((to - from) / STEP)), full = to - from >= 360, sides = [[], []];
    let first = 0, last = 0;
    for (let i = 0; i <= n - (full ? 1 : 0); i++) {
        const a = (from + (to - from) * i / n) * RAD, way = Math.atan2(ry * Math.cos(a), -rx * Math.sin(a)), p = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
        if (!i) first = way;
        last = way;
        [1, -1].forEach((s, k) => sides[k].push([p[0] + s * r * Math.sin(way), p[1] - s * r * Math.cos(way)]));
    }
    if (full) return [shape(sides[0]).with(shape(sides[1]))];
    const at = (a) => [cx + rx * Math.cos(a * RAD), cy + ry * Math.sin(a * RAD)];
    return [shape([...sides[0], ...end(at(to), last, r).slice(1, -1), ...sides[1].reverse(), ...end(at(from), first + Math.PI, r).slice(1, -1)])];
}

const made = new Map();
function letter(char, weight) {
    const key = `${char} ${weight}`;
    if (!made.has(key)) {
        const l = LETTERS[char];
        if (!l) throw new RangeError(`enclosure: there is no letter '${char}'; there are ${Object.keys(LETTERS).join('')}`);
        // Its strokes run over each other: made one as solids, and cut across for the outline.
        const { cad } = bro, solids = l.slice(1).flatMap((s) => strokes(s, weight / 2)).map((o) => cad.extrude(o, 1)), one = solids.length > 1 ? cad.union(...solids) : solids[0];
        const [first, ...rest] = one.section({ origin: [0, 0, 0.5], x: [1, 0, 0], normal: [0, 0, 1] }).outlines.flatMap((o) => o.rings).map((ring) => shape(ring.map((s) => s.a)));
        made.set(key, { width: l[0] + weight, outline: (rest.length ? first.with(...rest) : first).move(weight / 2, weight / 2) });
    }
    return made.get(key);
}

/**
 * Words as an outline for bro.cad, its middle at [0, 0]: { outline, width, height, stroke }.
 * `size` is the height of a letter in mm and `weight` the stroke's width as a share of it.
 * Small letters are set as capitals, and accents are left off.
 */
export function words(text, { size = 8, weight = 0.15 } = {}) {
    if (!(size > 0)) throw new RangeError('enclosure: letters need a size in mm');
    // The middle of the stroke is on a height of 100, and the letter as much higher as the stroke is wide.
    const wide = 100 * weight / (1 - weight), k = size / (100 + wide), all = [];
    let at = 0;
    for (const char of String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()) {
        if (/\s/.test(char)) { at += SPACE; continue; }
        const l = letter(char, wide);
        all.push(l.outline.move(at, 0));
        at += l.width + 16;
    }
    if (!all.length) throw new RangeError('enclosure: there are no words to set');
    const width = at - 16, [first, ...rest] = all;
    return { outline: (rest.length ? first.with(...rest) : first).move(-width / 2, -(100 + wide) / 2).scale(k), width: width * k, height: size, stroke: wide * k };
}
