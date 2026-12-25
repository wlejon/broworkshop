// lib/signal/filter.js — filters by what they are to do.
//
//   const f = design({ rate: 1000, pass: 40, stop: 60, attenuation: 60 });      // low pass, elliptic, the least order
//   design({ rate: 1000, pass: [8, 12], stop: [6, 15], method: 'butterworth' });  // stop outside pass: a band
//   design({ rate: 1000, pass: 40, order: 4, method: 'bessel' });
//   f.run(x);  f.both(x);            // as it comes; and forth and back, without delay
//   f.check().text;                  // whether it does what was asked, its delay and ringing
//   f.figure();
//
// Methods: 'butterworth' (flat), 'chebyshev1' (ripple in the pass band),
// 'chebyshev2' (in the stop band), 'elliptic' (in both, the sharpest), 'bessel'
// (keeps shapes; by order only); without feedback 'equiripple', 'least squares'
// and 'kaiser', which delay every frequency alike but are longer.

import { figure } from '/lib/figure/index.js';
import { dB, fail, only, rateOf, samples, say, sayTime } from './common.js';
import { convolve } from './fft.js';
import { equiripple, equirippleLength, kaiserBeta, kaiserLength, leastSquares, windowed } from './fir.js';
import { bessel, bilinear, butterworth, chebyshev1, chebyshev2, elliptic, orderFor, scaled, sections, toBand, warp, zerosOf } from './iir.js';
import { level, panel, stack, upright } from './plots.js';

const RECURSIVE = ['butterworth', 'chebyshev1', 'chebyshev2', 'elliptic', 'bessel'], PLAIN = ['equiripple', 'least squares', 'kaiser'], TYPES = ['lowpass', 'highpass', 'bandpass', 'bandstop'];
export const METHODS = [...RECURSIVE, ...PLAIN];

/** The bands of a specification: [{ from, to, pass }] in Hz. */
function bandsOf({ type, pass, stop, rate }) {
    const top = rate / 2, b = (from, to, on) => ({ from, to, pass: on });
    if (type === 'lowpass') return [b(0, pass, true), ...(stop === undefined ? [] : [b(stop, top, false)])];
    if (type === 'highpass') return [...(stop === undefined ? [] : [b(0, stop, false)]), b(pass, top, true)];
    if (type === 'bandpass') return stop === undefined ? [b(...pass, true)] : [b(0, stop[0], false), b(...pass, true), b(stop[1], top, false)];
    return [b(0, pass[0], true), ...(stop === undefined ? [] : [b(...stop, false)]), b(pass[1], top, true)];
}

/**
 * A filter from what it is to do: `rate`, `pass` (Hz, one edge or two) and `stop`,
 * with `ripple` dB let in the pass band (1) and `attenuation` dB in the stop
 * band (60). The least order that does it is found, or give `order` (then `stop` may be
 * left out, and the edge of a Butterworth or Bessel filter is where it is 3 dB
 * down unless `ripple` says otherwise). `type` is needed only for a high pass or a
 * band stop without `stop`. A low pass or a band stop leaves a steady level exactly as it was.
 */
export function design(options) {
    only('design', options, ['rate', 'pass', 'stop', 'ripple', 'attenuation', 'order', 'method', 'type']);
    const { rate, pass, stop, order } = options, method = options.method || 'elliptic', two = Array.isArray(pass), attenuation = options.attenuation ?? 60;
    rateOf(rate);
    if (!METHODS.includes(method)) fail('input', `design: no method "${method}"; there are ${METHODS.join(', ')}`);
    if (pass === undefined || (stop !== undefined && Array.isArray(stop) !== two)) fail('input', 'design: `pass` is one edge or two in Hz, and `stop` as many');
    const type = options.type || (two ? (stop && stop[0] > pass[0] ? 'bandstop' : 'bandpass') : stop !== undefined && stop < pass ? 'highpass' : 'lowpass');
    if (!TYPES.includes(type) || (type.startsWith('band') !== two)) fail('input', `design: ${type} with ${two ? 'two edges' : 'one edge'}; there are ${TYPES.join(', ')}`);
    const inOrder = two ? (stop ? (type === 'bandpass' ? [stop[0], ...pass, stop[1]] : [pass[0], ...stop, pass[1]]) : pass) : stop === undefined ? [pass] : type === 'lowpass' ? [pass, stop] : [stop, pass];
    if (inOrder.some((f, i) => !(f > (i ? inOrder[i - 1] : 0) && f < rate / 2))) fail('input', `design: the edges ${inOrder.map((f) => say(f)).join(', ')} Hz have to rise between 0 and ${say(rate / 2)}, half the rate`);
    if (stop === undefined && order === undefined) fail('input', 'design: give `stop`, or an `order`');
    const ripple = options.ripple ?? (order !== undefined && (method === 'butterworth' || method === 'bessel') ? 10 * Math.log10(2) : 1), spec = { type, rate, pass, stop, ripple, attenuation };
    if (!(ripple > 0 && attenuation > ripple)) fail('input', `design: ${ripple} dB of ripple and ${attenuation} dB of attenuation`);
    if (PLAIN.includes(method)) return plain(spec, method, order);
    if (method === 'bessel' && order === undefined) fail('input', 'design: a Bessel filter is given by its order');
    const p = [pass].flat().map((f) => warp(f, rate)), s = stop === undefined ? null : [stop].flat().map((f) => warp(f, rate)), band = p[1] - p[0], c = p[0] * p[1];
    // Where the edge of the stop band falls on the prototype.
    const edge = !s ? null : type === 'lowpass' ? s[0] / p[0] : type === 'highpass' ? p[0] / s[0] : Math.min(...s.map((w) => { const v = Math.abs((w * w - c) / (w * band)); return type === 'bandpass' ? v : 1 / v; }));
    // Of even order these two begin at the foot of their ripple: lifted by it below, they have that much more to take away.
    const even = KEEPS.includes(type) && (method === 'chebyshev1' || method === 'elliptic') && (order ?? orderFor(method, ripple, attenuation, edge)) % 2 === 0, down = attenuation + (even ? ripple : 0), n = order ?? orderFor(method, ripple, down, edge), e = Math.sqrt(10 ** (ripple / 10) - 1), d = Math.sqrt(10 ** (attenuation / 10) - 1) / e;
    if (!(n >= 1 && n <= 40 && n === Math.floor(n))) fail('input', `design: an order of ${n}; a wider step between pass and stop will do with less`);
    const proto = method === 'butterworth' ? scaled(butterworth(n), e ** (-1 / n)) : method === 'chebyshev1' ? chebyshev1(n, ripple) : method === 'chebyshev2' ? scaled(chebyshev2(n, attenuation), Math.cosh(Math.acosh(d) / n)) : method === 'elliptic' ? elliptic(n, ripple, down) : bessel(n);
    const sos = sections(bilinear(toBand(proto, type, p[0], p[1])));
    if (KEEPS.includes(type)) { const g = sos.reduce((v, s) => (v * (s[0] + s[1] + s[2])) / (s[3] + s[4] + s[5]), 1); for (const i of [0, 1, 2]) sos[0][i] /= g; }
    return new Filter({ sos, rate, method, order: two ? 2 * n : n, spec });
}
/** Those that let a steady level through, and leave it exactly as it was. */
const KEEPS = ['lowpass', 'bandstop'];
const steady = (b) => { const sum = b.reduce((s, v) => s + v, 0); return b.map((v) => v / sum); };

function plain(spec, method, order) {
    const { rate, ripple, attenuation, stop } = spec;
    if (stop === undefined) fail('input', `design: ${method} needs \`stop\` as well`);
    const g = 10 ** (ripple / 20), dp = (g - 1) / (g + 1), ds = 10 ** (-attenuation / 20), bands = bandsOf(spec).map((b) => ({ from: b.from / rate, to: b.to / rate, gain: b.pass ? 1 : 0, weight: b.pass ? 1 / dp : 1 / ds })), width = Math.min(...bands.slice(1).map((b, i) => b.from - bands[i].to));
    const A = -20 * Math.log10(Math.min(dp, ds)), taps = (n) => (method === 'kaiser' ? windowed(n, bands, ['kaiser', kaiserBeta(A)]) : method === 'equiripple' ? equiripple(n, bands).h : leastSquares(n, bands.map((b) => ({ ...b, weight: b.weight ** 2 })))), make = (n) => new Filter({ b: KEEPS.includes(spec.type) ? steady(taps(n)) : taps(n), rate, method, spec });
    if (order !== undefined) return make(order + 1);
    let n = method === 'kaiser' ? kaiserLength(A, width) : equirippleLength(dp, ds, width);
    if (n > 5001) fail('input', `design: about ${n} coefficients; the step of ${say(width * rate)} Hz is too narrow for a filter without feedback`);
    let f = make(n);
    const by = Math.max(2, 2 * Math.round(n / 80));
    for (let i = 0; i < 40 && !f.check().ok; i++) f = make(n += by);
    // The rule of thumb may have been generous.
    for (let i = 0; i < 40 && n > 5; i++) { const less = make(n - 2); if (!less.check().ok) break; f = less; n -= 2; }
    return f;
}

/** The state that sections would have had x come to them for ever. */
function settled(sos, x) {
    const z = new Float64Array(2 * sos.length);
    let v = x;
    sos.forEach((s, i) => {
        const a = 1 + s[4] + s[5];
        if (Math.abs(a) < 1e-14) return;
        const y = (v * (s[0] + s[1] + s[2])) / a;
        z[2 * i + 1] = s[2] * v - s[5] * y;
        z[2 * i] = s[1] * v - s[4] * y + z[2 * i + 1];
        v = y;
    });
    return z;
}
/** Sections over x, their state `z` (two for each) carried on. */
export function runSections(sos, x, z = new Float64Array(2 * sos.length)) {
    const y = Float64Array.from(x), n = y.length;
    for (let i = 0; i < sos.length; i++) {
        const [b0, b1, b2, , a1, a2] = sos[i];
        let u = z[2 * i], v = z[2 * i + 1];
        for (let k = 0; k < n; k++) { const a = y[k], o = b0 * a + u; u = b1 * a - a1 * o + v; v = b2 * a - a2 * o; y[k] = o; }
        z[2 * i] = u; z[2 * i + 1] = v;
    }
    return y;
}
/** x with L more at each end, turned about its end points, so that level and slope go on. */
export function extended(x, L) {
    const n = x.length, y = new Float64Array(n + 2 * L), a = 2 * x[0], b = 2 * x[n - 1];
    y.set(x, L);
    for (let i = 1; i <= L; i++) { y[L - i] = a - x[Math.min(i, n - 1)]; y[L + n - 1 + i] = b - x[Math.max(0, n - 1 - i)]; }
    return y;
}

/** A filter, by second-order sections (`sos`) or coefficients (`b`), at a rate. Made by design, notch, comb, or from your own. */
export class Filter {
    constructor({ sos = null, b = null, rate = 1, method = null, order = null, spec = null }) {
        if (!sos === !b) fail('input', 'a Filter has `sos` or `b`');
        this.sos = sos && sos.map((s) => { if (s.length !== 6) fail('input', 'a section is [b0, b1, b2, 1, a1, a2]'); return Float64Array.from(s, (v) => v / s[3]); });
        this.b = b && samples(b, 'the coefficients');
        this.rate = rateOf(rate); this.method = method; this.spec = spec;
        this.order = order ?? (b ? b.length - 1 : zerosOf(this.sos).poles.length);
        const c = this.b, m = b ? (b.length - 1) / 2 : 0;
        /** Whether it is the same read backwards, so that all frequencies are late alike. */
        this.symmetric = !!b && c.every((v, i) => Math.abs(v - c[c.length - 1 - i]) <= 1e-12 * Math.abs(c[Math.floor(m)] || 1));
    }
    get zeros() { return this.sos ? zerosOf(this.sos).zeros : fail('input', 'zeros: of a filter with feedback only'); }
    get poles() { return this.sos ? zerosOf(this.sos).poles : []; }
    get stable() { return this.poles.every((p) => Math.hypot(...p) < 1); }

    /** What it makes of x. It begins as if the first sample had always been there; `rest: true` as if nothing had. */
    run(x, { rest = false } = {}) {
        const v = samples(x);
        if (this.sos) return runSections(this.sos, v, rest ? undefined : settled(this.sos, v[0]));
        const m = this.b.length - 1, before = new Float64Array(v.length + m).fill(rest ? 0 : v[0]);
        before.set(v, m);
        return convolve(before, this.b, 'full').slice(m, m + v.length);
    }
    /**
     * Without any delay, for a record that is all there: with feedback forth and then back, so what it
     * takes away it takes away twice; a symmetric filter without feedback once, moved by its delay.
     */
    both(x) {
        const v = samples(x), n = v.length;
        if (this.symmetric && this.b.length % 2) { const c = (this.b.length - 1) / 2, e = extended(v, c); return convolve(e, this.b, 'full').slice(2 * c, 2 * c + n); }
        const L = Math.min(Math.max(3 * this.order, Math.ceil(this.ringing * this.rate)), 10 * n), e = extended(v, L), one = this.run(e).reverse();
        return this.run(one).reverse().slice(L, L + n);
    }
    /** For samples one at a time: `const s = f.stream(); s.next(v)`. */
    stream(first = 0) {
        if (this.sos) { const z = settled(this.sos, first), one = new Float64Array(1), { sos } = this; return { next: (v) => { one[0] = v; return runSections(sos, one, z)[0]; } }; }
        const { b } = this, m = b.length, line = new Float64Array(m).fill(first);
        let at = 0;
        return { next: (v) => { line[at] = v; let s = 0; for (let k = 0, i = at; k < m; k++) { s += b[k] * line[i]; i = i ? i - 1 : m - 1; } at = (at + 1) % m; return s; } };
    }

    /** What it does to f Hz, as [re, im]. */
    response(f) {
        const w = (2 * Math.PI * f) / this.rate, c = Math.cos(w), s = -Math.sin(w), c2 = Math.cos(2 * w), s2 = -Math.sin(2 * w);
        if (this.symmetric && this.b.length % 2) {
            // A sum of cosines, by Clenshaw's recurrence, turned by the delay.
            const m = (this.b.length - 1) / 2;
            let u = 0, v = 0;
            for (let k = m; k > 0; k--) { const t = 2 * this.b[m + k] + 2 * c * u - v; v = u; u = t; }
            const a = this.b[m] + c * u - v;
            return [a * Math.cos(w * m), -a * Math.sin(w * m)];
        }
        if (this.b) { let re = 0, im = 0; for (let k = 0; k < this.b.length; k++) { re += this.b[k] * Math.cos(w * k); im -= this.b[k] * Math.sin(w * k); } return [re, im]; }
        let re = 1, im = 0;
        for (const q of this.sos) {
            const nr = q[0] + q[1] * c + q[2] * c2, ni = q[1] * s + q[2] * s2, dr = 1 + q[4] * c + q[5] * c2, di = q[4] * s + q[5] * s2, d = dr * dr + di * di, gr = (nr * dr + ni * di) / d, gi = (ni * dr - nr * di) / d, t = re * gr - im * gi;
            im = re * gi + im * gr; re = t;
        }
        return [re, im];
    }
    /** In dB. */
    gain(f) { return 20 * Math.log10(Math.max(1e-300, Math.hypot(...this.response(f)))); }
    /** How late the swell of a tone at f Hz comes out, in seconds. */
    delay(f) {
        const w = (2 * Math.PI * f) / this.rate, late = (a) => {
            let re = 0, im = 0, tr = 0, ti = 0, size = 0;
            for (let k = 0; k < a.length; k++) { const c = a[k] * Math.cos(w * k), s = -a[k] * Math.sin(w * k); re += c; im += s; tr += k * c; ti += k * s; size += Math.abs(a[k]); }
            const d = re * re + im * im;
            // At a zero on the circle it jumps; what it is on both sides is the middle.
            return d <= 1e-20 * size * size ? (a.length - 1) / 2 : (tr * re + ti * im) / d;
        };
        const n = this.b ? (this.symmetric ? (this.b.length - 1) / 2 : late(this.b)) : this.sos.reduce((s, q) => s + late([q[0], q[1], q[2]]) - late([1, q[4], q[5]]), 0);
        return n / this.rate;
    }
    impulse(n = Math.ceil(this.ringing * this.rate) + 1) { const x = new Float64Array(Math.max(1, n)); x[0] = 1; return this.run(x, { rest: true }); }
    /** Seconds after a knock until less than a thousandth of its energy is still to come. */
    get ringing() {
        if (this._ringing !== undefined) return this._ringing;
        let h = this.b;
        if (!h) {
            const r = Math.max(0, ...this.poles.map((p) => Math.hypot(...p)));
            if (r >= 1) return (this._ringing = Infinity);
            const x = new Float64Array(Math.min(2e6, Math.ceil(Math.log(1e-4) / Math.log(Math.max(r, 0.1))) * 2 + 20 + 2 * this.order));
            x[0] = 1;
            h = runSections(this.sos, x);
        }
        let all = 0, left = 0, k = h.length;
        for (const v of h) all += v * v;
        while (k > 0 && left + h[k - 1] ** 2 < 1e-3 * all) left += h[--k] ** 2;
        return (this._ringing = k / this.rate);
    }

    /**
     * Whether it meets its specification (or another): { ok, ripple (dB between the
     * highest and lowest of the pass bands), attenuation (the least of the stop bands), delay: { least,
     * most } over the pass bands and `ringing` in seconds, problems, text }.
     */
    check(spec = this.spec) {
        if (!spec) fail('input', 'check: this filter came without a specification; give { type, pass, stop, ripple, attenuation }');
        const want = { ripple: 1, attenuation: 60, ...spec, rate: this.rate }, problems = [], points = Math.max(600, this.b ? 8 * this.b.length : 0);
        let high = -Infinity, low = Infinity, lowAt = 0, leak = -Infinity, leakAt = 0, least = Infinity, most = -Infinity;
        for (const { from, to, pass } of bandsOf(want)) {
            const at = Array.from({ length: points + 1 }, (_, i) => from + ((to - from) * i) / points);
            // What is sharp is sharp at the edges.
            for (let e = 4; e < 24; e++) at.push(from + (to - from) * 2 ** -e, to - (to - from) * 2 ** -e);
            for (const f of at) {
                const g = this.gain(f);
                if (!pass) { if (g > leak) { leak = g; leakAt = f; } continue; }
                if (g > high) high = g;
                if (g < low) { low = g; lowAt = f; }
            }
            if (pass) for (let i = 1; i < 200; i++) { const d = this.delay(from + ((to - from) * i) / 200); least = Math.min(least, d); most = Math.max(most, d); }
        }
        const ripple = high - low, attenuation = leak === -Infinity ? null : -leak, order = this.b ? `${this.b.length} coefficients` : `order ${this.order}`;
        if (!this.stable) problems.push('It is not stable: a pole lies on or outside the unit circle.');
        if (ripple > want.ripple + 1e-3) problems.push(`The pass band varies by ${say(ripple)} dB, lowest at ${say(lowAt)} Hz; ${say(want.ripple)} was asked.`);
        if (attenuation !== null && attenuation < want.attenuation - 1e-3) problems.push(`At ${say(leakAt)} Hz only ${say(attenuation)} dB are taken away; ${say(want.attenuation)} were asked.`);
        const { ringing } = this, late = most - least < 1e-9 + 1e-6 * Math.abs(most) ? `late by ${sayTime(most)}, all alike` : `late by ${sayTime(least)} to ${sayTime(most)} in the pass band`;
        return {
            ok: !problems.length, ripple, attenuation, delay: { least, most }, ringing, order: this.order, problems,
            text: `${problems.length ? problems.join(' ') : `It does what was asked: ${say(ripple)} dB of ripple${attenuation === null ? '' : `, ${say(attenuation)} dB of attenuation`}.`} ${this.method ? `${this.method[0].toUpperCase()}${this.method.slice(1)}, ` : ''}${order}; ${late}; it rings for ${sayTime(ringing)}.`,
        };
    }

    /** Gain, delay and the answer to a knock. */
    figure(options = {}) {
        const top = this.rate / 2, n = 1200, f = Float64Array.from({ length: n }, (_, i) => (top * (i + 0.5)) / n), edges = this.spec ? [this.spec.pass, this.spec.stop].flat().filter((v) => v !== undefined) : [], h = this.impulse(), worst = this.spec ? -this.spec.attenuation - 40 : -120;
        return stack([
            panel([{ name: 'gain', x: f, y: f.map((v) => Math.max(worst, this.gain(v))) }], { x: 'Frequency (Hz)', y: 'Gain (dB)', title: 'What it lets through', marks: [...edges.map((v) => upright(v)), ...(this.spec && this.spec.stop !== undefined ? [level(-this.spec.attenuation, 'asked')] : [])] }),
            panel([{ name: 'delay', x: f, y: f.map((v) => this.delay(v) * 1000) }], { x: 'Frequency (Hz)', y: 'Delay (ms)' }),
            panel([{ name: 'impulse', x: Float64Array.from(h, (_, i) => (1000 * i) / this.rate), y: h }], { x: 'Time (ms)', y: 'Answer to a knock' }),
        ], options);
    }
}

/** Takes one frequency away; `q` is the frequency over the width of what goes with it (3 dB). */
export function notch(f, { rate, q = 30 } = {}) { return new Filter({ sos: [notchSection(f, rateOf(rate), q)], rate, method: 'notch', order: 2 }); }
function notchSection(f, rate, q) {
    if (!(f > 0 && f < rate / 2)) fail('input', `notch: ${f} Hz is not between 0 and ${rate / 2}`);
    const w = (2 * Math.PI * f) / rate, g = 1 / (1 + Math.tan(w / q / 2)), c = Math.cos(w);
    return [g, -2 * g * c, g, 1, -2 * g * c, 2 * g - 1];
}
/** Takes a frequency and its multiples away, `count` of them or all below half the rate, each as wide as the first. */
export function comb(f, { rate, q = 30, count = Infinity } = {}) {
    rateOf(rate);
    const sos = [];
    for (let k = 1; k <= count && k * f < 0.499 * rate; k++) sos.push(notchSection(k * f, rate, q * k));
    if (!sos.length) fail('input', `comb: ${f} Hz is not below ${rate / 2}`);
    return new Filter({ sos, rate, method: 'comb', order: 2 * sos.length });
}

/** Several filters' gains in one figure: { name: filter }. */
export function compareFilters(filters, options = {}) {
    const rows = [];
    for (const name in filters) { const q = filters[name]; for (let i = 0; i < 800; i++) { const f = ((i + 0.5) * q.rate) / 1600; rows.push({ f, gain: Math.max(-140, q.gain(f)), filter: name }); } }
    return figure(rows, { x: { value: 'f', label: 'Frequency (Hz)' }, y: { value: 'gain', label: 'Gain (dB)' }, color: 'filter', mark: 'line', title: 'Filters', ...options });
}
/** The band of frequencies, of the pass bands' own, where a filter passes at least half the power; found on a grid. */
export function halfPower(filter, points = 4000) {
    const out = [];
    for (let i = 0; i <= points; i++) { const f = (i * filter.rate) / (2 * points), on = filter.gain(f) >= dB(0.5); if (on && !(out.length && out[out.length - 1].open)) out.push({ from: f, to: f, open: true }); if (on) out[out.length - 1].to = f; else if (out.length) out[out.length - 1].open = false; }
    return out.map(({ from, to }) => ({ from, to }));
}
