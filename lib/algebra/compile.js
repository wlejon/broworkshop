// lib/algebra/compile.js: expressions as fast JavaScript functions and as kernels.
//
// Each part that occurs more than once is worked out once (an expression is one object
// for each value, so they are found by themselves), whole powers are chains of
// multiplications whose squares are shared, and a sum over a common denominator stays one.

import { E, FALSE, INF, MINUS, TRUE, ex, isInt, isNegInf, num, symbolsOf } from './core.js';
import { evaluate } from './numeric.js';
import * as R from './real.js';
import { sampleOf } from './simplify.js';

const SPECIAL = {   // for JavaScript: what Math has not
    gamma: `function gamma(x) {
    if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
    if (x > 171.7) return Infinity;
    if (x === Math.floor(x)) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r; }
    x -= 1;
    const t = x + 7.5, a = 0.99999999999980993 + 676.5203681218851 / (x + 1) - 1259.1392167224028 / (x + 2) + 771.32342877765313 / (x + 3)
        - 176.61502916214059 / (x + 4) + 12.507343278686905 / (x + 5) - 0.13857109526572012 / (x + 6) + 9.9843695780195716e-6 / (x + 7) + 1.5056327351493116e-7 / (x + 8);
    const h = Math.pow(t, (x + 0.5) / 2);
    return 2.5066282746310005 * h * Math.exp(-t) * h * a;
}`,
    erf: `function erf(x) {
    const a = Math.abs(x);
    if (a > 6) return Math.sign(x);
    if (a < 2.5) { let t = x, s = x; for (let n = 1; n < 80 && Math.abs(t) > 1e-17 * Math.abs(s); n++) { t *= -x * x / n; s += t / (2 * n + 1); } return 1.1283791670955126 * s; }
    let f = 0;
    for (let n = 60; n > 0; n--) f = n / 2 / (a + f);
    return Math.sign(x) * (1 - Math.exp(-a * a) * 0.5641895835477563 / (a + f));
}`,
};
const NAMES = {
    js: { log: 'Math.log', sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan', asin: 'Math.asin', acos: 'Math.acos', atan: 'Math.atan', atan2: 'Math.atan2', sinh: 'Math.sinh',
        cosh: 'Math.cosh', tanh: 'Math.tanh', asinh: 'Math.asinh', acosh: 'Math.acosh', atanh: 'Math.atanh', abs: 'Math.abs', sign: 'Math.sign', floor: 'Math.floor', ceil: 'Math.ceil',
        max: 'Math.max', min: 'Math.min', gamma: 'gamma', erf: 'erf' },
    kernel: { log: 'log', sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', atan2: 'atan2', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', abs: 'abs', sign: 'sign',
        floor: 'floor', ceil: 'ceil', max: 'max', min: 'min' },
};

/** The lines that work out `list`, and the names or numbers of what came of each. */
function generate(list, target, nameOf) {
    const js = target === 'js', names = NAMES[target], uses = new Map(), lines = [], done = new Map(), special = new Set();
    const count = (e) => { const n = (uses.get(e) || 0) + 1; uses.set(e, n); if (n === 1) e.args.forEach(count); };
    list.forEach(count);
    const literal = (v) => {
        const s = Number.isInteger(v) && Math.abs(v) < 1e15 ? `${v}${js ? '' : '.0'}` : js ? String(v) : String(Math.fround(v)).replace(/^(-?\d+)(e|$)/, '$1.0$2');
        return v < 0 ? `(${s})` : s;
    };
    const keep = (code) => { const n = `t${lines.length}`; lines.push(`${js ? 'const' : 'let'} ${n} = ${code};`); return n; };
    const powers = new Map();   // base code -> Map(exponent -> name)
    const whole = (b, n) => {   // b^n, n >= 1
        if (n === 1) return b;
        let m = powers.get(b);
        if (!m) powers.set(b, m = new Map());
        if (!m.has(n)) { const h = Math.floor(n / 2), a = whole(b, h), c = n % 2 ? whole(b, h + 1) : a; m.set(n, keep(`${a} * ${c}`)); }
        return m.get(n);
    };
    const atom = (code) => (/^[A-Za-z_]\w*$|^\d+(\.\d+)?$/.test(code) ? code : `(${code})`);
    const go = (e) => {
        if (done.has(e)) return done.get(e);
        let c = write(e);
        if (e.args.length && uses.get(e) > 1 && !/^t\d+$/.test(c)) c = keep(c);
        done.set(e, c);
        return c;
    };
    const root = (b, x) => {   // b^(1/2) and what is made of it
        if (x.v.d === 2n) { const s = keep(`${js ? 'Math.sqrt' : 'sqrt'}(${b})`), n = Number(x.v.n); return n === 1 ? s : n > 0 && n < 32 ? whole(s, n) : null; }
        return x.v.d === 3n && x.v.n === 1n && js ? `Math.cbrt(${b})` : null;
    };
    const power = (e) => {   // [code, below the line]
        const [b, x] = e.args;
        if (x.k === 'num') {
            const below = x.v.n < 0n, a = num(x.v.abs()), B = () => { const c = go(b); return /^\w+$/.test(c) ? c : keep(c); };
            if (isInt(x) && a.v.n <= 64n) return [whole(B(), Number(a.v.n)), below];
            const r = b.k === 'num' ? null : root(go(b), a);
            if (r) return [r, below];
        }
        if (b === E) return [`${js ? 'Math.exp' : 'exp'}(${go(x)})`, false];
        return [`${js ? 'Math.pow' : 'pow'}(${go(b)}, ${go(x)})`, false];
    };
    const constantValue = (e) => { const z = evaluate(e, new Map(), 90); if (!z || z[1].sign()) throw new TypeError(`${e} is not a real number`); return z[0].toNumber(); };
    const write = (e) => {
        if (e.k === 'sym') { const n = nameOf(e); if (!n) throw new TypeError(`${e} is not one of the arguments`); return n; }
        if (e === INF || isNegInf(e)) { if (js) return e === INF ? 'Infinity' : '(-Infinity)'; throw new TypeError('a kernel has no infinite numbers written out'); }
        if (e === TRUE || e === FALSE) return e.name;
        if (symbolsOf(e).size === 0) return literal(constantValue(e));
        switch (e.k) {
        case 'add': {
            let s = '';
            for (const t of e.args) {
                const minus = t.k === 'mul' && t.args[0].k === 'num' && t.args[0].v.n < 0n || (t.k === 'num' && t.v.n < 0n), c = done.has(t) || !minus ? go(t) : go(t.neg());
                s += !s ? (minus && !done.has(t) ? `-${atom(c)}` : c) : minus && !done.has(t) ? ` - ${atom(c)}` : ` + ${c}`;
            }
            return `(${s})`;
        }
        case 'mul': {
            const top = [], bottom = [];
            for (const f of e.args) {
                if (f.k !== 'pow' || symbolsOf(f).size === 0) { if (f.k === 'num' && !isInt(f) && f.v.abs().n === 1n) { if (f.v.n < 0n) top.push('(-1)'.replace('1', js ? '1' : '1.0')); bottom.push(literal(Number(f.v.d))); } else if (f !== MINUS) top.push(go(f)); else top.unshift(js ? '-1' : '-1.0'); continue; }
                const [c, below] = done.has(f) || uses.get(f) > 1 ? [go(f), false] : power(f);
                (below ? bottom : top).push(c);
            }
            const line = (l) => (l.length ? l.map((c) => (/^[-\w.]+$|^\(.*\)$|^[\w.]+\(.*\)$/.test(c) ? c : `(${c})`)).join(' * ') : js ? '1' : '1.0');
            return bottom.length ? `${line(top)} / ${bottom.length > 1 ? `(${line(bottom)})` : atom(bottom[0])}` : line(top);
        }
        case 'pow': { const [c, below] = power(e); return below ? `${js ? '1' : '1.0'} / ${atom(c)}` : c; }
        case 'rel': { const op = js ? { '=': '===', '!=': '!==' }[e.name] || e.name : { '=': '==' }[e.name] || e.name; return `(${go(e.args[0])} ${op} ${go(e.args[1])})`; }
        default: return call(e);
        }
    };
    const call = (e) => {
        const a = e.args;
        switch (e.name) {
        case 'and': return `(${a.map(go).join(' && ')})`;
        case 'or': return `(${a.map(go).join(' || ')})`;
        case 'not': return `!${go(a[0])}`;
        case 'heaviside': { const x = go(a[0]); return js ? `(${x} > 0 ? 1 : ${x} < 0 ? 0 : 0.5)` : `(0.5 * (sign(${x}) + 1.0))`; }
        case 'piecewise': {
            let r = a.length % 2 ? go(a[a.length - 1]) : js ? 'NaN' : '0.0';
            for (let i = a.length - (a.length % 2 ? 3 : 2); i >= 0; i -= 2) r = js ? `(${go(a[i + 1])} ? ${go(a[i])} : ${r})` : `select(${go(a[i + 1])}, ${go(a[i])}, ${r})`;
            return r;
        }
        default:
        }
        if (!js && (e.name === 'asinh' || e.name === 'acosh' || e.name === 'atanh')) {
            const x = keep(go(a[0]));
            if (e.name === 'atanh') return `0.5 * log((1.0 + ${x}) / (1.0 - ${x}))`;
            return e.name === 'acosh' ? `log(${x} + sqrt(${x} * ${x} - 1.0))` : `sign(${x}) * log(abs(${x}) + sqrt(${x} * ${x} + 1.0))`;
        }
        const f = Object.prototype.hasOwnProperty.call(names, e.name) ? names[e.name] : null;
        if (!f) throw new TypeError(`${e.name} cannot be written for a ${js ? 'function' : 'kernel'}`);
        if (js && SPECIAL[f]) special.add(f);
        if (a.length > 2 && !js) return a.map(go).reduce((x, y) => `${f}(${x}, ${y})`);
        return `${f}(${a.map(go).join(', ')})`;
    };
    const results = list.map((e) => go(e));
    return { lines, results, special };
}

const isName = (s) => /^[A-Za-z_$][\w$]*$/.test(s);
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return super switch this throw true try typeof var void while with yield fn pub'.split(' '));
/** A name for each argument that no line of ours uses. */
function argumentNames(args) {
    const used = new Set(), m = new Map();
    for (const a of args) {
        let n = isName(a.name) && !/^t\d+$/.test(a.name) && !RESERVED.has(a.name) && a.name !== 'gamma' && a.name !== 'erf' ? a.name : `a_${a.name.replace(/\W/g, '_')}`;
        while (used.has(n)) n += '_';
        used.add(n); m.set(a, n);
    }
    return m;
}
/**
 * A JavaScript function of the arguments, in doubles: compile(e, [x, y])(1, 2). An array of
 * expressions gives a function that fills the array given last (or a new one). The function carries
 * `source`, `check` (it was run at a few points beside the value to 30 places) and `operations`.
 */
export function compile(e, args) {
    const many = Array.isArray(e), list = (many ? e : [e]).map(ex);
    args = (args || [...new Set(list.flatMap((x) => [...symbolsOf(x)]))].sort((a, b) => (a.name < b.name ? -1 : 1))).map(ex);
    const names = argumentNames(args), { lines, results, special } = generate(list, 'js', (s) => names.get(s));
    const body = [...lines, ...(many ? [...results.map((r, i) => `out[${i}] = ${r};`), 'return out;'] : [`return ${results[0]};`])];
    const head = [...names.values(), ...(many ? [`out = new Float64Array(${list.length})`] : [])].join(', ');
    const source = `${[...special].map((s) => `${SPECIAL[s]}\n`).join('')}return function (${head}) {\n    ${body.join('\n    ')}\n};`;
    const f = new Function(source)();
    f.source = source;
    f.operations = (body.join(' ').match(/ [-+*/] |\w\(/g) || []).length;
    f.check = beside(list, args, (v) => { const r = f(...v); return many ? r : [r]; }, 1e-9);
    return f;
}
/** Values of what was compiled beside those in balls. */
function beside(list, args, run, within) {
    let tried = 0, worst = 0;
    for (let round = 0; round < 6; round++) {
        const at = args.map((s) => sampleOf(s, round)), values = at.map((q) => q.v.toNumber()), env = new Map(args.map((s, i) => [s, [R.fromQ(num(values[i]).v, 120), R.ZERO]])), got = run(values);
        list.forEach((e, i) => {
            if (e.k === 'rel') return;
            const z = evaluate(e, env, 100);
            if (!z || z[1].sign()) return;
            const v = z[0].toNumber();
            if (!Number.isFinite(v)) return;
            tried++;
            const off = Math.abs(got[i] - v) / Math.max(1e-300, Math.abs(v), 1e-6);
            if (!(off <= worst)) worst = off;
        });
    }
    if (!tried) return { status: 'unchecked', how: 'it has no real value at the points tried' };
    return worst <= within ? { status: 'sampled', how: `within ${worst.toExponential(1)} of the exact value at ${tried} points` } : { status: 'refuted', how: `off by ${worst} at some point` };
}

/**
 * brokernel source for an expression (or several): a function `name` (for several: name_0, name_1, ...) and, for
 * one, a kernel `name_each` over arrays of the arguments. `type` is 'f32' (for the GPU) or 'f64' (for the CPU).
 */
export function kernelSource(e, args, { name = 'f', type = 'f32' } = {}) {
    const list = (Array.isArray(e) ? e : [e]).map(ex);
    args = args.map(ex);
    const names = argumentNames(args), params = [...names.values()].map((n) => `${n}: ${type}`).join(', ');
    const functions = list.map((x, i) => {
        const { lines, results } = generate([x], 'kernel', (s) => names.get(s));
        return `pub fn ${name}${list.length > 1 ? `_${i}` : ''}(${params}) -> ${type} {\n    ${[...lines, `return ${results[0]};`].join('\n    ')}\n}`;
    });
    if (list.length > 1) return `${functions.join('\n\n')}\n`;
    const stores = args.map((_, i) => `IN${i}: read_store<${type}, 1>`), cpu = type === 'f64' ? ' @cpu' : '';
    return `${functions[0]}\n\n@kernel${cpu} @grid(1)\nfn ${name}_each(g: grid<1>, ${[...stores, `OUT: write_store<${type}, 1>`].join(', ')}) {\n    let i = g.x();\n    OUT[i] = ${name}(${args.map((_, i) => `IN${i}[i]`).join(', ')});\n}\n`;
}
/**
 * The expression as a kernel, compiled by bro.kernel: { source, module, run(...arrays) -> typed array, check }.
 * The check runs it on the CPU at a few points.
 */
export function compileKernel(e, args, options = {}) {
    args = args.map(ex); e = ex(e);
    const { name = 'f', type = 'f32' } = options, source = kernelSource(e, args, { name, type }), module = bro.kernel.compile(source, { file: `${name}.bk` });
    const A = type === 'f64' ? Float64Array : Float32Array, kernel = module.kernel(`${name}_each`);
    const run = (...arrays) => { const n = arrays[0].length, out = new A(n); kernel.run(n, ...arrays.map((a) => (a instanceof A ? a : A.from(a))), out); return out; };
    return { source, module, run, check: beside([e], args, (v) => run(...v.map((x) => [x])), type === 'f64' ? 1e-9 : 1e-3) };
}
