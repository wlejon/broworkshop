// lib/circuit/units.js — values as they are written on parts and drawings, and the values that are sold.
//
//   value('4k7');  value('100n');  value('2R2');  value('3V3');     // 4700, 1e-7, 2.2, 3.3
//   show(4700, 'Ω');  mark(4700);                                   // '4.7 kΩ', '4k7'
//   nearest(5000, 'E24');  divider({ from: 5, to: 1.8, total: 20e3 });

const TIMES = { p: 1e-12, n: 1e-9, u: 1e-6, '\u00b5': 1e-6, '\u03bc': 1e-6, m: 1e-3, R: 1, r: 1, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, Meg: 1e6, G: 1e9 };
const UNIT = 'Ohms|ohms|Ohm|ohm|\u03a9|\u2126|Hz|F|H|V|A|W|s|C';
// 4.7k, 4k7, 3V3, 100nF, 16 MHz.
const FORM = new RegExp(`^([+-]?)(\\d+(?:\\.\\d+)?|\\.\\d+)(e[+-]?\\d+)?\\s*(meg|Meg|[pnumkKMGRr\u00b5\u03bc])?(\\d+)?\\s*(${UNIT})?(\\d+)?$`);

/** The number that a text says, in SI units, or NaN. M is mega and m milli. */
export function value(text) {
    if (typeof text === 'number') return text;
    const m = FORM.exec(String(text).trim());
    if (!m) return NaN;
    const [, sign, whole, power = '', prefix, after, unit, last] = m;
    // The letter stands for the point in 4k7 and 3V3, which then has none of its own.
    if ((after || last) && (whole.includes('.') || power || (after && last))) return NaN;
    if (after && !prefix) return NaN;
    if (last && (!unit || prefix)) return NaN;
    const part = after || last, n = Number(part ? `${whole}.${part}` : whole + power);
    return Number((n * (prefix ? TIMES[prefix] : 1)).toPrecision(12)) * (sign === '-' ? -1 : 1);
}

const STEPS = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, '\u00b5'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];

function split(x, digits) {
    const a = Math.abs(Number(x.toPrecision(digits))), step = STEPS.find(([k]) => a >= k * (1 - 1e-12)) || STEPS[STEPS.length - 1];
    return [String(Number((x / step[0]).toPrecision(digits))), step[1]];
}

/** '4.7 kΩ', '12.3 mA': a number to be read. */
export function show(x, unit = '', digits = 3) {
    if (!Number.isFinite(x)) return `${x} ${unit}`.trim();
    if (x === 0) return `0 ${unit}`.trim();
    const [n, p] = split(x, digits);
    return `${n} ${p}${unit}`.trim();
}

/** '4k7', '100n', '2R2': as it stands on a drawing. A resistance has R for the point below a thousand. */
export function mark(x, unit = '') {
    if (x === 0) return unit === '\u03a9' ? '0R' : '0';
    const [n, p] = split(x, 4), letter = (p === '\u00b5' ? 'u' : p) || (unit === '\u03a9' || !unit ? 'R' : unit);
    return n.includes('.') ? n.replace('.', letter) : `${n}${letter}`;
}

// ---- The values that are sold ----

const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const fine = (n) => Array.from({ length: n }, (_, i) => { const v = Number((10 ** (i / n)).toFixed(2)); return v === 9.19 ? 9.2 : v; });

/** One decade of each series, from 1 up. */
export const SERIES = { E3: [1, 2.2, 4.7], E6: E24.filter((_, i) => i % 4 === 0), E12: E24.filter((_, i) => i % 2 === 0), E24, E48: fine(48), E96: fine(96), E192: fine(192) };

const seriesOf = (name) => SERIES[name] || (() => { throw new RangeError(`circuit: there is no series '${name}': ${Object.keys(SERIES).join(', ')}`); })();
const clean = (x) => Number(x.toPrecision(6));

/** All values of a series from `from` to `to`. */
export function values(series, from, to) {
    const one = seriesOf(series), out = [];
    for (let d = Math.floor(Math.log10(from)) - 1; d <= Math.ceil(Math.log10(to)); d++) for (const v of one) { const x = clean(v * 10 ** d); if (x >= from * (1 - 1e-9) && x <= to * (1 + 1e-9)) out.push(x); }
    return out;
}

/** The value of a series nearest to x by ratio; `way` 'up' or 'down' takes none below or above it. */
export function nearest(x, series = 'E24', way = '') {
    if (!(x > 0)) throw new RangeError(`circuit: no value is near ${x}`);
    const list = values(series, x / 11, x * 11).filter((v) => (way === 'up' ? v >= x * (1 - 1e-9) : way === 'down' ? v <= x * (1 + 1e-9) : true));
    return list.reduce((a, b) => (Math.abs(Math.log(b / x)) < Math.abs(Math.log(a / x)) ? b : a));
}

/** Whether a value is of a series, or of any with 24 or fewer to the decade. */
export function isSold(x, series = 'E24') { return x === 0 || Math.abs(nearest(x, series) / x - 1) < 1e-6; }

/**
 * Two resistors that make `to` volts of `from`: { upper, lower, gives, error, current }. `total` is about what
 * they come to together.
 */
export function divider({ from, to, total = 20e3, series = 'E24' }) {
    if (!(to > 0 && to < from)) throw new RangeError(`circuit: a divider makes less of ${from} V, not ${to} V`);
    let best = null;
    for (const lower of values(series, total * to / from / 3, total * to / from * 3)) {
        const upper = nearest(lower * (from / to - 1), series), gives = from * lower / (upper + lower), error = gives / to - 1;
        const cost = Math.abs(error) + 1e-3 * Math.abs(Math.log((upper + lower) / total));
        if (!best || cost < best.cost) best = { cost, upper, lower, gives, error, current: from / (upper + lower) };
    }
    const { cost, ...found } = best;
    return found;
}
