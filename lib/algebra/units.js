// lib/algebra/units.js: quantities with units, their factors exact.
//
// A Quantity is an expression times powers of the seven base units (m kg s A K mol cd).
// `quantity('3 km/h')`, `.to('m/s')`; sums of unlike quantities throw. Temperatures on a
// scale with another zero (degC, degF) are converted by `temperature`, not multiplied.

import { Q } from './num.js';
import { ONE, PI, ZERO, add, ex, mul, num, pow, sub } from './core.js';
import { simplify } from './simplify.js';
import { toNumber } from './numeric.js';

const BASE = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd'];
const zero = BASE.map(() => Q.of(0n));
const sameDim = (a, b) => a.every((x, i) => x.eq(b[i]));

const UNITS = new Map();
const dimOf = (text) => {   // 'kg m s-2'
    const d = zero.slice();
    for (const w of text.split(' ').filter(Boolean)) { const m = /^([a-zA-Z]+)(-?\d+)?$/.exec(w); d[BASE.indexOf(m[1])] = Q.of(BigInt(m[2] || 1)); }
    return d;
};
/** Make a unit known: `defineUnit('furlong', 660, 'ft')`; `prefixes` true lets k, m, ... stand before it. */
export function defineUnit(name, factor, of, prefixes = false) {
    const q = unitsIn(of);
    UNITS.set(name, { factor: mul(ex(factor), q.factor), dim: q.dim, prefixes });
}
BASE.forEach((b, i) => UNITS.set(b, { factor: ONE, dim: zero.map((z, j) => (i === j ? Q.of(1n) : z)), prefixes: b !== 'kg' }));
UNITS.set('g', { factor: num(Q.of(1n, 1000n)), dim: dimOf('kg'), prefixes: true });
for (const [name, dim] of Object.entries({
    Hz: 's-1', N: 'kg m s-2', Pa: 'kg m-1 s-2', J: 'kg m2 s-2', W: 'kg m2 s-3', C: 'A s', V: 'kg m2 s-3 A-1', ohm: 'kg m2 s-3 A-2', 'Ω': 'kg m2 s-3 A-2',
    S: 'kg-1 m-2 s3 A2', F: 'kg-1 m-2 s4 A2', H: 'kg m2 s-2 A-2', Wb: 'kg m2 s-2 A-1', T: 'kg s-2 A-1', lm: 'cd', lx: 'cd m-2', Bq: 's-1', Gy: 'm2 s-2', Sv: 'm2 s-2', kat: 'mol s-1',
})) UNITS.set(name, { factor: ONE, dim: dimOf(dim), prefixes: true });
for (const name of ['rad', 'sr']) UNITS.set(name, { factor: ONE, dim: zero, prefixes: name === 'rad' });

const PREFIXES = { da: 1, h: 2, k: 3, M: 6, G: 9, T: 12, P: 15, E: 18, Z: 21, Y: 24, R: 27, Q: 30, d: -1, c: -2, m: -3, 'µ': -6, 'μ': -6, u: -6, n: -9, p: -12, f: -15, a: -18, z: -21, y: -24, r: -27, q: -30 };
function unitNamed(name) {
    const own = UNITS.get(name);
    if (own) return own;
    for (const p of [name.slice(0, 2), name.slice(0, 1)]) {
        const u = Object.prototype.hasOwnProperty.call(PREFIXES, p) && UNITS.get(name.slice(p.length));
        if (u && u.prefixes) return { factor: mul(num(Q.of(10n).pow(PREFIXES[p])), u.factor), dim: u.dim };
    }
    return null;
}
/** 'kg*m/s^2', 'kg m s^-2', 'm^(1/2)': its factor to the base units and its dimension. */
function unitsIn(text) {
    if (text instanceof Quantity) return { factor: text.value, dim: text.dim };
    let at = 0;
    const s = String(text), fail = (why) => { throw new SyntaxError(`${why} at ${at + 1} in the unit "${s}"`); };
    const space = () => { while (s[at] === ' ') at++; };
    const product = () => {
        space();
        let r = s[at] === '/' ? { factor: ONE, dim: zero } : power();
        for (;;) {
            space();
            if (s[at] === '/') { at++; r = join(r, power(), Q.of(-1n)); } else if (s[at] === '*' || s[at] === '·' || s[at] === '⋅') { at++; r = join(r, power(), Q.of(1n)); } else if (at < s.length && s[at] !== ')') r = join(r, power(), Q.of(1n));
            else return r;
        }
    };
    const power = () => {
        space();
        let u;
        if (s[at] === '(') { at++; u = product(); if (s[at++] !== ')') fail('expected ")"'); } else if (s[at] === '1') { at++; u = { factor: ONE, dim: zero }; } else {
            const m = /^[A-Za-zµμΩ°%'"_]+/.exec(s.slice(at));
            if (!m) fail(at < s.length ? `"${s[at]}" is no unit` : 'a unit is missing');
            const known = unitNamed(m[0]);
            if (!known) fail(`"${m[0]}" is no unit known here`);
            u = known;
            at += m[0].length;
        }
        const e = /^\s*(?:\^|\*\*)?\s*(?:\(\s*(-?\d+)\s*(?:\/\s*(\d+))?\s*\)|(-?\d+))/.exec(s.slice(at));
        if (!e) return u;
        at += e[0].length;
        return join({ factor: ONE, dim: zero }, u, Q.of(BigInt(e[1] || e[3]), BigInt(e[2] || 1)));
    };
    const join = (a, b, k) => ({ factor: mul(a.factor, pow(b.factor, num(k))), dim: a.dim.map((x, i) => x.add(b.dim[i].mul(k))) });
    space();
    if (at === s.length) return { factor: ONE, dim: zero };
    const r = product();
    if (at < s.length) fail(`"${s[at]}" is left over`);
    return r;
}
const dimText = (dim) => dim.map((d, i) => (d.isZero() ? '' : d.isOne() ? BASE[i] : `${BASE[i]}^${d.isInt() ? d : `(${d})`}`)).filter(Boolean).join(' ') || '1';

export class Quantity {
    /** `value` in base units. */
    constructor(value, dim = zero, unit = null) { this.value = ex(value); this.dim = dim; this.unit = unit; }
    static of(x) { return x instanceof Quantity ? x : typeof x === 'string' ? quantity(x) : new Quantity(ex(x)); }
    get dimension() { return dimText(this.dim); }
    same(b, what) { if (!sameDim(this.dim, b.dim)) throw new TypeError(`cannot ${what} ${dimText(this.dim)} and ${dimText(b.dim)}`); return b; }
    add(b) { b = this.same(Quantity.of(b), 'add'); return new Quantity(add(this.value, b.value), this.dim, this.unit); }
    sub(b) { b = this.same(Quantity.of(b), 'subtract'); return new Quantity(sub(this.value, b.value), this.dim, this.unit); }
    mul(b) { b = Quantity.of(b); return new Quantity(mul(this.value, b.value), this.dim.map((d, i) => d.add(b.dim[i]))); }
    div(b) { return this.mul(Quantity.of(b).pow(-1)); }
    pow(n) { const k = Q.from(n); return new Quantity(pow(this.value, num(k)), this.dim.map((d) => d.mul(k))); }
    sqrt() { return this.pow(Q.of(1n, 2n)); }
    /** -1, 0 or 1 beside another of the same kind, null when it cannot be said. */
    compare(b) { const d = toNumber(this.sub(b).value); return Number.isNaN(d) ? null : Math.sign(d); }
    /** The same quantity told in other units, exactly. */
    to(unit) { const u = unitsIn(unit); this.same({ dim: u.dim }, 'convert between'); return new Quantity(this.value, this.dim, String(unit)); }
    /** The number before the unit (the one last given to `to`, else the base units), an expression. */
    get number() { return simplify(this.unit ? mul(this.value, pow(unitsIn(this.unit).factor, num(-1))) : this.value); }
    toNumber(unit) { return toNumber((unit ? this.to(unit) : this).number); }
    toString() { const u = this.unit || dimText(this.dim); return `${this.number}${u === '1' ? '' : ` ${u}`}`; }
    toTex() { const u = this.unit || dimText(this.dim); return `${this.number.toTex()}${u === '1' ? '' : `\\,\\mathrm{${u.replace(/\*/g, '\\cdot ').replace(/%/g, '\\%').replace(/ /g, '\\,').replace(/\^\(?(-?\d+(?:\/\d+)?)\)?/g, '^{$1}')}}`}`; }
    toJSON() { return this.toString(); }
}
/** A quantity from text ('9.81 m/s^2') or from a number or expression and a unit. */
export function quantity(value, unit) {
    if (unit === undefined && typeof value === 'string') {
        const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?:\s*\/\s*\d+(?=\s|$))?)\s*(.*)$/.exec(value);
        if (!m) return new Quantity(unitsIn(value).factor, unitsIn(value).dim, value.trim());
        return quantity(fractionOf(m[1].replace(/\s/g, '')), m[2].trim());
    }
    const u = unitsIn(unit || '');
    return new Quantity(mul(ex(value), u.factor), u.dim, unit || null);
}

const ZEROS = { K: [ONE, ZERO], degC: [ONE, num(Q.of(27315n, 100n))], degF: [num(Q.of(5n, 9n)), num(Q.of(45967n, 180n))], degR: [num(Q.of(5n, 9n)), ZERO] };
/** A temperature from one scale to another: temperature(20, 'degC', 'degF') is 68. */
export function temperature(value, from, to = 'K') {
    const a = ZEROS[from], b = ZEROS[to];
    if (!a || !b) throw new TypeError(`temperature scales are ${Object.keys(ZEROS).join(', ')}`);
    return simplify(mul(sub(add(mul(ex(value), a[0]), a[1]), b[1]), pow(b[0], num(-1))));
}

/**
 * The dimension of an expression whose symbols are quantities or units ({ v: 'm/s', t: 's' });
 * throws where unlike things are added or a function is given something with a unit.
 */
export function dimensionOf(e, of) {
    const dims = new Map(Object.entries(of).map(([k, u]) => [k, unitsIn(u).dim]));
    const go = (x) => {
        switch (x.k) {
        case 'num': case 'const': return zero;
        case 'sym': { const d = dims.get(x.name); if (!d) throw new TypeError(`the unit of ${x} is not given`); return d; }
        case 'add': case 'rel': {
            const known = x.args.filter((a) => a !== ZERO).map((a) => [a, go(a)]);
            for (const [a, d] of known) if (!sameDim(d, known[0][1])) throw new TypeError(`${known[0][0]} is in ${dimText(known[0][1])}, but ${a} in ${dimText(d)}`);
            return known.length ? known[0][1] : zero;
        }
        case 'mul': return x.args.map(go).reduce((a, b) => a.map((d, i) => d.add(b[i])));
        case 'pow': {
            const d = go(x.args[0]), p = x.args[1];
            if (!sameDim(go(p), zero)) throw new TypeError(`the exponent ${p} has a unit`);
            if (sameDim(d, zero)) return zero;
            if (p.k !== 'num') throw new TypeError(`${x.args[0]} has a unit, and its power ${p} is no number`);
            return d.map((q) => q.mul(p.v));
        }
        default: {
            if (x.name === 'abs' || x.name === 'max' || x.name === 'min') return go(x.args[0]);
            if (x.name === 'D') { const a = go(x.args[0]), b = go(x.args[1]); return a.map((d, i) => d.sub(b[i].mul(x.args[2].v))); }
            if (x.name === 'integral') { const a = go(x.args[0]), b = go(x.args[1]); return a.map((d, i) => d.add(b[i])); }
            if (x.name === 'atan2') { if (!sameDim(go(x.args[0]), go(x.args[1]))) throw new TypeError(`${x} is of unlike things`); return zero; }
            for (const a of x.args) if (!sameDim(go(a), zero)) throw new TypeError(`${a} in ${x.name} is in ${dimText(go(a))}`);
            return zero;
        }
        }
    };
    return dimText(go(ex(e)));
}
/** Products of powers of the given quantities that have no dimension (Buckingham): exponents by name, a basis of them. */
export function dimensionless(of) {
    const names = Object.keys(of), rows = BASE.map((_, i) => names.map((n) => unitsIn(of[n]).dim[i])), piv = [];
    let r = 0;
    for (let c = 0; c < names.length; c++) {
        const p = rows.findIndex((row, i) => i >= r && !row[c].isZero());
        if (p < 0) continue;
        [rows[p], rows[r]] = [rows[r], rows[p]];
        const top = rows[r][c];
        rows[r] = rows[r].map((x) => x.div(top));
        rows.forEach((row, i) => { if (i !== r && !row[c].isZero()) { const k = row[c]; rows[i] = row.map((x, j) => x.sub(k.mul(rows[r][j]))); } });
        piv.push(c); r++;
    }
    return names.map((_, c) => c).filter((c) => !piv.includes(c)).map((c) => Object.fromEntries(names.map((n, j) => {
        const i = piv.indexOf(j);
        return [n, j === c ? num(1) : i < 0 ? ZERO : num(rows[i][c].neg())];
    }).filter(([, v]) => v !== ZERO)));
}

for (const [name, factor, of, prefixes] of [
    ['min', 60, 's'], ['h', 3600, 's'], ['day', 86400, 's'], ['week', 604800, 's'], ['yr', 31557600, 's'], ['rpm', '1/60', 'Hz'],
    ['L', '1/1000', 'm^3', true], ['l', '1/1000', 'm^3', true], ['t', 1000, 'kg'], ['ha', 10000, 'm^2'], ['bar', 100000, 'Pa', true], ['atm', 101325, 'Pa'],
    ['mmHg', '101325/760', 'Pa'], ['eV', '1.602176634e-19', 'J', true], ['cal', '4.184', 'J', true], ['Wh', 3600, 'J', true], ['u', '1.66053906660e-27', 'kg'],
    ['in', '0.0254', 'm'], ['ft', '0.3048', 'm'], ['yd', '0.9144', 'm'], ['mi', '1609.344', 'm'], ['nmi', 1852, 'm'], ['kn', '1852/3600', 'm/s'], ['mph', '0.44704', 'm/s'],
    ['lb', '0.45359237', 'kg'], ['oz', '0.028349523125', 'kg'], ['lbf', '4.4482216152605', 'N'], ['psi', '4.4482216152605/0.00064516', 'Pa'], ['hp', '745.69987158227022', 'W'],
    ['gal', '0.003785411784', 'm^3'], ['degR', '5/9', 'K'], ['au', 149597870700, 'm'], ['ly', 9460730472580800, 'm'], ['angstrom', '1e-10', 'm'], ['percent', '1/100', '1'], ['%', '1/100', '1'],
]) UNITS.set(name, { factor: typeof factor === 'string' ? fractionOf(factor) : num(factor), dim: null, prefixes: !!prefixes, of });
for (const u of UNITS.values()) if (u.of) { const q = unitsIn(u.of); u.factor = mul(u.factor, q.factor); u.dim = q.dim; delete u.of; }
UNITS.set('deg', { factor: mul(num(Q.of(1n, 180n)), PI), dim: zero, prefixes: false });
UNITS.set('°', UNITS.get('deg'));
UNITS.set('parsec', { factor: mul(num(Q.of(648000n * 149597870700n)), pow(PI, num(-1))), dim: dimOf('m'), prefixes: false });
function fractionOf(s) { const [a, b] = s.split('/'); return num(b ? Q.from(a).div(Q.from(b)) : Q.from(a)); }

const constantOf = (value, unit) => quantity(fractionOf(value), unit);
/** Constants whose values the SI fixes, exact, and the gravitational constant as measured (CODATA 2018). */
export const CONSTANTS = {
    c: constantOf('299792458', 'm/s'), h: constantOf('6.62607015e-34', 'J s'), e: constantOf('1.602176634e-19', 'C'), k: constantOf('1.380649e-23', 'J/K'),
    N_A: constantOf('6.02214076e23', '1/mol'), g0: constantOf('9.80665', 'm/s^2'), G: constantOf('6.67430e-11', 'm^3/(kg s^2)'),
    R: constantOf('8.31446261815324', 'J/(mol K)'),
};
