// lib/algebra/print.js: expressions as text that parse.js reads back, and as TeX.

import { E, FUNCTIONS, I, MINUS, ONE, coefficient, factorsIn, hooks, isInt, neg, num, powerOf, sub } from './core.js';

// ---- What both have in common ----

const SHOWN = { num: 0, const: 1, sym: 3, fn: 4, add: 5, rel: 6 };
const placeOf = (f) => { const b = f === I ? null : powerOf(f)[0]; return b === null ? 2 : b.k === 'num' ? 0.5 : SHOWN[b.k] ?? 4; };

/** A product as { minus, top, bottom }: factors to be written above and below the line, roots of numbers joined. */
function parts(e) {
    let minus = false;
    const top = [], bottom = [], roots = new Map();
    const root = (b, x, below) => { const key = `${x.id}${below}`, r = roots.get(key) || { n: 1n, x, below }; r.n *= b.v.n; roots.set(key, r); };
    for (const f of factorsIn(e)) {
        if (f.k === 'num') {
            minus = f.v.n < 0n;
            if (f.v.abs().n !== 1n) top.push(num(f.v.abs().n));
            if (f.v.d !== 1n) bottom.push(num(f.v.d));
            continue;
        }
        const [b, x] = powerOf(f);
        if (f.k === 'pow' && b.k === 'num' && b !== MINUS && x.k === 'num' && !x.v.isInt() && b.v.isInt()) { root(b, x, false); continue; }
        if (f.k === 'pow' && coefficient(x.k === 'add' ? x.args[0] : x)[0].n < 0n) bottom.push(x === MINUS ? b : { k: 'pow', args: [b, neg(x)], raw: true });
        else top.push(f);
    }
    for (const { n, x } of roots.values()) top.push({ k: 'pow', args: [num(n), x], raw: true });
    const order = (list) => list.map((f, i) => [f, i]).sort((a, b) => placeOf(a[0]) - placeOf(b[0]) || a[1] - b[1]).map(([f]) => f);
    return { minus, top: order(top), bottom: order(bottom) };
}
const SUM = 1, PRODUCT = 2, POWER = 3, ATOM = 4;

function writer(style) {
    const { wrap } = style;
    const at = (level, own, s) => (own < level ? wrap(s) : s);
    const go = (e, level = 0) => {
        switch (e.k) {
        case 'num': {
            const { n, d } = e.v, a = n < 0n ? -n : n;
            const s = d === 1n ? `${a}` : style.over(`${a}`, `${d}`);
            return n < 0n ? at(level, SUM, `-${s}`) : at(level, d === 1n ? ATOM : style.fractionLevel, s);
        }
        case 'const': return style.constants[e.name] || e.name;
        case 'sym': return style.symbol(e.name);
        case 'rel': return at(level, 0.5, `${go(e.args[0], SUM)} ${style.relations[e.name]} ${go(e.args[1], SUM)}`);
        case 'add': {
            let s = '';
            e.args.forEach((t, i) => {
                const { minus } = t.k === 'num' || t.k === 'mul' ? parts(t) : { minus: false }, text = go(minus ? neg(t) : t, i || minus ? PRODUCT : SUM);
                s += i === 0 ? (minus ? '-' : '') + text : (minus ? ' - ' : ' + ') + text;
            });
            return at(level, SUM, s);
        }
        case 'mul': return product(e, level);
        case 'pow':
            if (e === I) return style.i;
            return !e.raw && coefficient(e.args[1])[0].n < 0n && !(e.args[0] === E && e.args[1].k !== 'num') ? product(e, level) : power(e, level);
        default: {
            const own = style.functions[e.name];
            if (own) return own(e, go, level);
            return FUNCTIONS.has(e.name) || e.args.length ? style.call(e.name, e.args.map((a) => go(a))) : e.name;
        }
        }
    };
    const product = (e, level) => {
        const { minus, top, bottom } = parts(e);
        const line = (list, alone) => (list.length === 0 ? '1' : list.length === 1 && alone ? go(list[0]) : style.times(list, (f) => go(f, PRODUCT + 0.5)));
        let s, own = PRODUCT;
        if (bottom.length) { s = style.quotient(top, bottom, line, go); own = style.fractionLevel; } else s = top.length === 1 ? go(top[0], minus ? PRODUCT : level) : line(top, false);
        if (minus) return at(level, SUM, `-${s}`);
        return !bottom.length && top.length === 1 ? s : at(level, own, s);
    };
    const power = (e, level) => {
        const [b, x] = e.args;
        if (x.k === 'num' && x.v.n > 0n && !x.v.isInt() && (x.v.n === 1n || style.name === 'tex')) {
            const r = style.root(go(b), x.v, go);
            if (r) return x.v.n === 1n ? r : at(level, POWER, style.raise(wrap(r), `${x.v.n}`));
        }
        if (b.k === 'fn' && style.raised) { const r = style.raised(b, x, go); if (r) return at(level, POWER, r); }
        return at(level, POWER, style.raise(go(b, ATOM), go(x), x));
    };
    return go;
}

// ---- Text ----

const plainAtom = /^([A-Za-z_]\w*|\d+)$/;
const text = writer({
    name: 'text', i: 'i', fractionLevel: PRODUCT,
    constants: { pi: 'pi', e: 'e', oo: 'oo', EulerGamma: 'EulerGamma' },
    relations: { '=': '=', '!=': '!=', '<': '<', '<=': '<=' },
    functions: {},
    wrap: (s) => `(${s})`,
    symbol: (name) => name,
    over: (a, b) => `${a}/${b}`,
    call: (name, args) => `${name}(${args.join(', ')})`,
    times: (list, f) => list.map(f).join('*'),
    quotient: (top, bottom, line, go) => `${top.length === 1 ? go(top[0], PRODUCT) : line(top)}/${bottom.length === 1 ? go(bottom[0], POWER) : `(${line(bottom)})`}`,
    root: (b, x) => (x.d === 2n ? `sqrt(${b})` : null),
    raise: (b, x) => `${b}^${plainAtom.test(x) ? x : `(${x})`}`,
});

// ---- TeX ----

const GREEK = new Set(`alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi rho sigma tau upsilon phi chi psi omega
    Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega varepsilon vartheta varphi varrho hbar ell`.split(/\s+/));
const TEX_NAMES = { log: '\\ln', atan: '\\arctan', asin: '\\arcsin', acos: '\\arccos', gamma: '\\Gamma', zeta: '\\zeta', digamma: '\\psi',
    max: '\\max', min: '\\min', re: '\\operatorname{Re}', im: '\\operatorname{Im}', arg: '\\arg', lambertW: 'W', Li2: '\\operatorname{Li}_2' };
for (const n of ['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh', 'erf']) TEX_NAMES[n] = n === 'erf' ? '\\operatorname{erf}' : `\\${n}`;
const wrapTex = (s) => `\\left(${s}\\right)`;
function texSymbol(name) {
    const clean = name.replace(/^_+/, ''), m = /^([A-Za-z]+?)_?(\d+|_\w+)$/.exec(clean) || /^([A-Za-z]+)_(\w+)$/.exec(clean);
    const word = (s) => (GREEK.has(s) ? `\\${s}` : s.length > 1 && /^[A-Za-z]+$/.test(s) ? `\\mathrm{${s}}` : s.replace(/_/g, '\\_'));
    return m ? `${word(m[1])}_{${word(m[2].replace(/^_/, ''))}}` : word(clean);
}
const nameTex = (name) => TEX_NAMES[name] || (name.length === 1 ? name : `\\operatorname{${name}}`);
const simple = (e) => e.k === 'sym' || (isInt(e) && e.v.n >= 0n);
const bigOperator = (sign) => ([f, x, a, b], go) => `${sign}_{${go(x)}=${go(a)}}^{${go(b)}} ${go(f, PRODUCT)}`;
const tex = writer({
    name: 'tex', i: 'i', fractionLevel: ATOM - 0.5,
    constants: { pi: '\\pi', e: 'e', oo: '\\infty', EulerGamma: '\\gamma', undefined: '\\text{undefined}' },
    relations: { '=': '=', '!=': '\\ne', '<': '<', '<=': '\\le' },
    wrap: wrapTex,
    symbol: texSymbol,
    over: (a, b) => `\\frac{${a}}{${b}}`,
    call: (name, args) => `${nameTex(name)}${wrapTex(args.join(', '))}`,
    times(list, f) {
        let s = '';
        list.forEach((x, i) => {
            const t = f(x);
            // A digit after anything needs a sign between; so does what starts with one.
            s += i === 0 ? t : /^\d/.test(t) || (/\d$/.test(s) && /^\\frac/.test(t)) ? ` \\cdot ${t}`
                // A name of several letters stands apart from what it is multiplied with.
                : /\\mathrm\{\w+\}$/.test(s) || /^\\mathrm/.test(t) ? ` \\, ${t}` : ` ${t}`;
        });
        return s;
    },
    quotient: (top, bottom, line) => `\\frac{${line(top, true)}}{${line(bottom, true)}}`,
    root: (b, x) => (x.d === 2n ? `\\sqrt{${b}}` : x.d < 10n ? `\\sqrt[${x.d}]{${b}}` : null),
    raise: (b, x) => `${b}^{${x}}`,
    raised(b, x, go) {
        if (b.args.length !== 1 || !TEX_NAMES[b.name] || !isInt(x) || x.v.n < 2n) return null;
        return `${TEX_NAMES[b.name]}^{${x.v.n}}${wrapTex(go(b.args[0]))}`;
    },
    functions: {
        abs: (e, go) => `\\left|${go(e.args[0])}\\right|`,
        floor: (e, go) => `\\left\\lfloor ${go(e.args[0])}\\right\\rfloor`,
        ceil: (e, go) => `\\left\\lceil ${go(e.args[0])}\\right\\rceil`,
        conj: (e, go) => `\\overline{${go(e.args[0])}}`,
        gamma(e, go, level) {
            const n = sub(e.args[0], ONE);
            return simple(n) ? (level > POWER ? wrapTex(`${go(n)}!`) : `${go(n)}!`) : `\\Gamma${wrapTex(go(e.args[0]))}`;
        },
        binomial: (e, go) => `\\binom{${go(e.args[0])}}{${go(e.args[1])}}`,
        D(e, go, level) {
            const [f, x, n] = e.args, k = Number(n.v.n);
            if (f.k === 'fn' && !FUNCTIONS.has(f.name) && f.args.length === 1 && k < 4) return `${f.name}${"'".repeat(k)}${wrapTex(go(x))}`;
            const p = k > 1 ? `^{${k}}` : '';
            return `\\frac{d${p}}{d${go(x)}${p}} ${go(f, Math.max(level, PRODUCT))}`;
        },
        integral: ({ args: [f, x, a, b] }, go, level) => {
            const s = `\\int${a ? `_{${go(a)}}^{${go(b)}}` : ''} ${go(f, PRODUCT)}\\,d${go(x)}`;
            return level > SUM ? wrapTex(s) : s;
        },
        sum: (e, go, level) => (level > PRODUCT ? wrapTex : (s) => s)(bigOperator('\\sum')(e.args, go)),
        product: (e, go, level) => (level > PRODUCT ? wrapTex : (s) => s)(bigOperator('\\prod')(e.args, go)),
        limit: ({ args: [f, x, a] }, go) => `\\lim_{${go(x)}\\to ${go(a)}} ${go(f, PRODUCT)}`,
        root: ({ args: [p, z, k] }, go) => `\\operatorname{root}_{${go(k)}}${wrapTex(go(p))}`,
        rootsum: ({ args: [p, f, z] }, go) => `\\sum_{${go(z)}:\\;${go(p)}=0} ${go(f, PRODUCT)}`,
        and: (e, go) => e.args.map((a) => go(a, SUM)).join(' \\wedge '),
        or: (e, go) => e.args.map((a) => go(a, SUM)).join(' \\vee '),
        not: (e, go) => `\\neg ${go(e.args[0], ATOM)}`,
        piecewise(e, go) {
            const rows = [];
            for (let i = 0; i < e.args.length; i += 2) rows.push(`${go(e.args[i])} & ${i + 1 < e.args.length ? go(e.args[i + 1]) : '\\text{otherwise}'}`);
            return `\\begin{cases}${rows.join(' \\\\ ')}\\end{cases}`;
        },
        true: () => '\\text{true}',
        false: () => '\\text{false}',
    },
});

export const toText = (e) => text(e);
/** TeX for an expression, amsmath's commands among it. */
export const toTex = (e) => tex(e);
hooks.text = toText;
hooks.tex = toTex;
