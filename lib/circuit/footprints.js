// lib/circuit/footprints.js — the copper that parts are soldered to, in mm seen from above, y up, the part's
// middle at 0, 0 and pin 1 at the upper left. From memory of the usual land patterns: hold them against the
// sheet of the part that is bought.
//
//   footprint('SOIC-8');   // { name, pads: [{ n, x, y, w, h, shape, drill }], body: [w, h], court: [x0, y0, x1, y1], silk, high }
//
// shape is rect, round or oval. A pad with a drill goes through the board. Several pads may have one number.
// Made as asked for: header-6, header-2x3, screw-2, SOIC-n, TSSOP-n, TQFP-n, DIP-n, radial-D.

const smd = (n, x, y, w, h) => ({ n: String(n), x, y, w, h, shape: 'rect', drill: 0 });
const hole = (n, x, y, d, drill, shape = 'round') => ({ n: String(n), x, y, w: d, h: d, shape, drill });
const rect = (w, h, x = 0, y = 0) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2], [x - w / 2, y - h / 2]];
const round = (r, x = 0, y = 0, n = 32) => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]);

/** Puts one together: the free room about it is its body and pads, and a quarter of a millimetre more. */
function made(name, pads, body, { silk = [rect(...body)], high = 1, at = [0, 0], through = pads.some((p) => p.drill) } = {}) {
    const [w, h] = body, b = [at[0] - w / 2, at[1] - h / 2, at[0] + w / 2, at[1] + h / 2];
    for (const p of pads) { b[0] = Math.min(b[0], p.x - p.w / 2); b[1] = Math.min(b[1], p.y - p.h / 2); b[2] = Math.max(b[2], p.x + p.w / 2); b[3] = Math.max(b[3], p.y + p.h / 2); }
    return { name, pads, body, at, high, through, silk, court: [b[0] - 0.25, b[1] - 0.25, b[2] + 0.25, b[3] + 0.25] };
}

// Two pads, with a line along both sides between them.
const chip = (name, x, w, h, body, high, mark = false) => made(name, [smd(1, -x, 0, w, h), smd(2, x, 0, w, h)], body, { high, silk: [[[-x, h / 2 + 0.25], [x, h / 2 + 0.25]], [[-x, -h / 2 - 0.25], [x, -h / 2 - 0.25]], ...(mark ? [[[-x - w / 2 - 0.25, -h / 2 - 0.25], [-x - w / 2 - 0.25, h / 2 + 0.25]]] : [])] });
const twoRows = (name, n, x, pitch, w, h, body, high) => {
    const k = n / 2, y = (i) => (k - 1) * pitch / 2 - i * pitch, pads = [];
    for (let i = 0; i < k; i++) pads.push(smd(i + 1, -x, y(i), w, h));
    for (let i = 0; i < k; i++) pads.push(smd(k + i + 1, x, -y(i), w, h));
    return made(name, pads, body, { high, silk: [rect(...body), round(0.2, -x - w / 2 + 0.2, y(0) + h / 2 + 0.45, 12)] });
};

function quad(name, n, pitch, x, w, h, body) {
    const k = n / 4, at = (i) => (k - 1) * pitch / 2 - i * pitch, pads = [];
    for (let i = 0; i < k; i++) pads.push(smd(i + 1, -x, at(i), w, h));
    for (let i = 0; i < k; i++) pads.push(smd(k + i + 1, -at(i), -x, h, w));
    for (let i = 0; i < k; i++) pads.push(smd(2 * k + i + 1, x, -at(i), w, h));
    for (let i = 0; i < k; i++) pads.push(smd(3 * k + i + 1, at(i), x, h, w));
    return made(name, pads, [body, body], { high: 1.2, silk: [rect(body, body), round(0.25, -x, at(0) + h / 2 + 0.6, 12)] });
}

const dip = (name, n) => {
    const k = n / 2, y = (i) => (k - 1) * 1.27 - i * 2.54, pads = [];
    for (let i = 0; i < k; i++) pads.push(hole(i + 1, -3.81, y(i), 1.6, 0.8, i ? 'round' : 'rect'));
    for (let i = 0; i < k; i++) pads.push(hole(k + i + 1, 3.81, -y(i), 1.6, 0.8));
    const top = k * 1.27, w = 5.6;
    return made(name, pads, [w, 2 * top], { high: 4.5, silk: [[[-0.8, top], [-w / 2, top], [-w / 2, -top], [w / 2, -top], [w / 2, top], [0.8, top]], round(0.8, 0, top, 24).slice(12)] });
};

// Screw terminals and headers stand in a column, pin 1 at the top.
const header = (name, columns, rows) => {
    const pads = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) pads.push(hole(r * columns + c + 1, (c - (columns - 1) / 2) * 2.54, ((rows - 1) / 2 - r) * 2.54, 1.7, 1, r + c ? 'round' : 'rect'));
    return made(name, pads, [columns * 2.54, rows * 2.54], { high: 8.5 });
};
const screw = (name, n) => made(name, Array.from({ length: n }, (_, i) => hole(i + 1, 0, ((n - 1) / 2 - i) * 5.08, 2.6, 1.3, i ? 'round' : 'rect')), [8, n * 5.08], { high: 10, at: [-0.5, 0], silk: [rect(8, n * 5.08, -0.5), [[-3.2, -n * 2.54], [-3.2, n * 2.54]]] });
const radial = (name, d) => { const p = d <= 5 ? 2 : d <= 6.3 ? 2.5 : d <= 8 ? 3.5 : 5; return made(name, [hole(1, -p / 2, 0, 1.6, 0.8, 'rect'), hole(2, p / 2, 0, 1.6, 0.8)], [d, d], { high: d <= 6.3 ? 11 : 16, silk: [round(d / 2), [[-d / 2 - 1, d / 4], [-d / 2 - 0.2, d / 4]], [[-d / 2 - 0.6, d / 4 - 0.4], [-d / 2 - 0.6, d / 4 + 0.4]]] }); };
const axial = (name, p, pad, drill, l, d, bar) => made(name, [hole(1, -p / 2, 0, pad, drill, 'rect'), hole(2, p / 2, 0, pad, drill)], [l, d], { high: d, silk: [rect(l, d), [[-p / 2, 0], [-l / 2, 0]], [[l / 2, 0], [p / 2, 0]], ...(bar ? [[[-l / 2 + 0.6, -d / 2], [-l / 2 + 0.6, d / 2]]] : [])] });

const FIXED = {
    '0402': () => chip('0402', 0.48, 0.56, 0.62, [1, 0.5], 0.5),
    '0603': () => chip('0603', 0.8, 0.8, 0.95, [1.6, 0.8], 0.6),
    '0805': () => chip('0805', 0.95, 1, 1.45, [2, 1.25], 1),
    '1206': () => chip('1206', 1.5, 1.15, 1.8, [3.2, 1.6], 1.2),
    '1210': () => chip('1210', 1.5, 1.15, 2.7, [3.2, 2.5], 2.5),
    'SOD-123': () => chip('SOD-123', 1.65, 0.9, 1.2, [2.7, 1.6], 1.2, true),
    SMA: () => chip('SMA', 2, 2.5, 1.8, [4.3, 2.6], 2.3, true),
    'SOT-23': () => made('SOT-23', [smd(1, -1, 0.95, 1.2, 0.6), smd(2, -1, -0.95, 1.2, 0.6), smd(3, 1, 0, 1.2, 0.6)], [1.3, 2.9], { high: 1.1 }),
    'SOT-23-5': () => made('SOT-23-5', [smd(1, -1.15, 0.95, 1.2, 0.6), smd(2, -1.15, 0, 1.2, 0.6), smd(3, -1.15, -0.95, 1.2, 0.6), smd(4, 1.15, -0.95, 1.2, 0.6), smd(5, 1.15, 0.95, 1.2, 0.6)], [1.6, 2.9], { high: 1.2, silk: [rect(1.6, 2.9), round(0.15, -1.5, 1.6, 10)] }),
    'SOT-223': () => made('SOT-223', [smd(1, -3.15, 2.3, 2, 1.5), smd(2, -3.15, 0, 2, 1.5), smd(3, -3.15, -2.3, 2, 1.5), smd(2, 3.15, 0, 2, 3.8)], [3.5, 6.5], { high: 1.8, silk: [rect(3.5, 6.5), round(0.25, -3.15, 3.5, 12)] }),
    // The wider body of 5.3 mm that small ATtinys and flash memories have.
    'SOIC-8W': () => twoRows('SOIC-8W', 8, 3.6, 1.27, 1.9, 0.6, [5.3, 5.2], 2),
    'TO-92': () => made('TO-92', [hole(1, -2.54, 0, 1.5, 0.8, 'rect'), hole(2, 0, 0, 1.5, 0.8), hole(3, 2.54, 0, 1.5, 0.8)], [5, 4], { high: 6, silk: [[...round(2.6, 0, 0, 36).slice(0, 19), [-2.6, -1.6], [2.6, -1.6], [2.6, 0]]] }),
    'TO-220': () => made('TO-220', [hole(1, -2.54, 0, 1.9, 1.1, 'rect'), hole(2, 0, 0, 1.9, 1.1), hole(3, 2.54, 0, 1.9, 1.1)], [10.4, 4.6], { high: 20, at: [0, 0.6], silk: [rect(10.4, 4.6, 0, 0.6), [[-5.2, 1.7], [5.2, 1.7]]] }),
    'DO-41': () => axial('DO-41', 10.16, 2.2, 1.1, 5.2, 2.7, true),
    axial: () => axial('axial', 10.16, 1.6, 0.8, 6.3, 2.5, false),
    HC49: () => made('HC49', [hole(1, -2.44, 0, 1.5, 0.8), hole(2, 2.44, 0, 1.5, 0.8)], [11, 4.7], { high: 4, silk: [[...round(2.35, 3.15, 0, 24).slice(18), ...round(2.35, 3.15, 0, 24).slice(1, 7), ...round(2.35, -3.15, 0, 24).slice(6, 19), [3.15, -2.35]]] }),
    'tact-6': () => made('tact-6', [hole(1, -3.25, 2.25, 2, 1.1), hole(1, 3.25, 2.25, 2, 1.1), hole(2, -3.25, -2.25, 2, 1.1), hole(2, 3.25, -2.25, 2, 1.1)], [6, 6], { high: 5, silk: [rect(6, 6), round(1.7)] }),
    'pot-9mm': () => made('pot-9mm', [hole(1, -2.5, -4, 1.8, 1), hole(2, 0, -4, 1.8, 1), hole(3, 2.5, -4, 1.8, 1)], [9.8, 11], { high: 7, at: [0, 1.5], silk: [rect(9.8, 11, 0, 1.5), round(3, 0, 2.5)] }),
    'ldr-5mm': () => made('ldr-5mm', [hole(1, -1.7, 0, 1.5, 0.8), hole(2, 1.7, 0, 1.5, 0.8)], [5.1, 4.3], { high: 2.1, silk: [round(1).map(([x, y]) => [2.55 * x, 2.15 * y])] }),
    testpoint: () => made('testpoint', [{ ...smd(1, 0, 0, 1.5, 1.5), shape: 'round' }], [1.5, 1.5], { high: 0, silk: [] }),
};

const own = new Map();
/** Adds a footprint of your own: { name, pads, body: [w, h], high, silk }, silk as lines of points. */
export function addFootprint({ name, pads, body, ...more }) { own.set(name.toLowerCase(), made(name, pads.map((p) => ({ shape: 'rect', drill: 0, ...p, n: String(p.n) })), body, more)); }

const cache = new Map();
/** A footprint by its name. */
export function footprint(name) {
    const key = String(name).toLowerCase();
    if (own.has(key)) return own.get(key);
    if (!cache.has(key)) {
        const fixed = Object.keys(FIXED).find((k) => k.toLowerCase() === key), m = /^([a-z]+)-(\d+(?:\.\d+)?)(?:x(\d+))?$/.exec(key), n = m ? Number(m[2]) : 0;
        let f = fixed ? FIXED[fixed]() : null;
        if (!f && m) {
            const even = Number.isInteger(n) && n >= 4 && n % 2 === 0;
            if (m[1] === 'header' && Number.isInteger(n) && n > 0) f = m[3] ? header(key, n, Number(m[3])) : header(key, 1, n);
            else if (m[1] === 'screw' && Number.isInteger(n) && n > 0 && !m[3]) f = screw(key, n);
            else if (m[1] === 'radial' && n > 0) f = radial(key, n);
            else if (m[1] === 'soic' && even && n <= 16) f = twoRows(`SOIC-${n}`, n, 2.5, 1.27, 1.9, 0.6, [3.9, n / 2 * 1.27 - 0.1], 1.75);
            else if (m[1] === 'tssop' && even) f = twoRows(`TSSOP-${n}`, n, 2.9, 0.65, 1.4, 0.4, [4.4, n / 2 * 0.65], 1.2);
            else if (m[1] === 'dip' && even) f = dip(`DIP-${n}`, n);
            else if (m[1] === 'tqfp' && n % 4 === 0 && n >= 32) { const pitch = n <= 32 ? 0.8 : 0.5, body = { 32: 7, 44: 10, 48: 7, 64: 10, 100: 14 }[n]; if (body) f = quad(`TQFP-${n}`, n, n === 44 ? 0.8 : pitch, body / 2 + 0.68, 1.5, n === 44 || n === 32 ? 0.5 : 0.28, body); }
        }
        if (!f) throw new RangeError(`circuit: there is no footprint '${name}'; there are ${[...Object.keys(FIXED), ...own.keys()].join(', ')}, and SOIC-, TSSOP-, TQFP-, DIP-, header-, screw- and radial- with a number`);
        cache.set(key, f);
    }
    return cache.get(key);
}

// ---- Letters of one stroke, on a grid of 4 by 6: each pair of figures is a place, x then y ----

const LETTERS = {
    A: '0004264440 0343', B: '00063645443303 3342413000', C: '4536160501103041', D: '00062644422000', E: '46060040 0333', F: '460600 0333', G: '45361605011030414323', H: '0006 4046 0343', I: '1030 2026 1636', J: '4641301001', K: '0006 460340', L: '060040', M: '0006234640', N: '00064046', O: '100105163645413010',
    P: '00063645443303', Q: '100105163645413010 2240', R: '00063645443303 2340', S: '453616050413334241301001', T: '0646 2620', U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320', Z: '06460040',
    0: '100105163645413010 0145', 1: '152620 1030', 2: '05163645440040', 3: '0646243443413010 1001', 4: '30360242', 5: '4606033342413000', 6: '36160401103041423303', 7: '064610', 8: '13040516364544331302011030414233', 9: '10304245361605041343',
    '-': '1333', '.': '2021', '+': '1333 2224', '_': '0040', '/': '0046',
};
/** A text as lines of points, its middle at x, y, turned by degrees, `mirror` for the lower side. */
export function strokes(text, x, y, size, { turn = 0, mirror = false } = {}) {
    const chars = [...String(text).toUpperCase()], k = size / 6, w = (chars.length * 6 - 2) * k, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), out = [];
    chars.forEach((ch, i) => { for (const run of (LETTERS[ch] || '').split(' ')) if (run) out.push(run.match(/../g).map((p) => { const u = ((6 * i + Number(p[0])) * k - w / 2) * (mirror ? -1 : 1), v = Number(p[1]) * k - size / 2; return [x + u * c - v * s, y + u * s + v * c]; })); });
    return out;
}
