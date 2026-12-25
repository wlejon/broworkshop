// lib/algebra/closures.js: expressions as functions in doubles made of closures, for where no code can be made from text (a
// worker of an app compiled ahead of time). `compile` gives faster ones; these take the same arguments.

import { E, FALSE, INF, TRUE, ex, isNegInf, symbolsOf } from './core.js';
import { toNumber } from './numeric.js';

const ONE_OF = Object.fromEntries('log sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh abs sign floor ceil max min'.split(' ').map((n) => [n, Math[n]]));
const COMPARE = { '=': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };

/** closureOf(e, [x, y])(1, 2). */
export function closureOf(e, args) {
    const at = new Map(args.map((a, i) => [ex(a), i])), made = new Map();
    const go = (x) => { let f = made.get(x); if (!f) made.set(x, f = make(x)); return f; };
    const make = (x) => {
        if (x.k === 'sym') { const i = at.get(x); if (i === undefined) throw new TypeError(`${x} is not one of the arguments`); return (v) => v[i]; }
        if (x === INF || isNegInf(x)) { const c = x === INF ? Infinity : -Infinity; return () => c; }
        if (x === TRUE || x === FALSE) { const c = x === TRUE; return () => c; }
        if (symbolsOf(x).size === 0) { const c = toNumber(x); return () => c; }
        const f = x.args.map(go), [a, b] = f;
        switch (x.k) {
        case 'add': return (v) => { let s = 0; for (const g of f) s += g(v); return s; };
        case 'mul': return (v) => { let s = 1; for (const g of f) s *= g(v); return s; };
        case 'pow': {
            if (x.args[0] === E) return (v) => Math.exp(b(v));
            if (x.args[1].k === 'num' && x.args[1].v.d === 2n) { const n = Number(x.args[1].v.n); return (v) => Math.sqrt(a(v)) ** n; }
            if (x.args[1].k === 'num' && x.args[1].v.d === 3n && x.args[1].v.n === 1n) return (v) => Math.cbrt(a(v));
            return (v) => a(v) ** b(v);
        }
        case 'rel': { const c = COMPARE[x.name]; return (v) => c(a(v), b(v)); }
        default:
        }
        switch (x.name) {
        case 'and': return (v) => f.every((g) => g(v));
        case 'or': return (v) => f.some((g) => g(v));
        case 'not': return (v) => !a(v);
        case 'heaviside': return (v) => { const t = a(v); return t > 0 ? 1 : t < 0 ? 0 : 0.5; };
        case 'piecewise': return (v) => { let i = 0; for (; i + 1 < f.length; i += 2) if (f[i + 1](v)) return f[i](v); return i < f.length ? f[i](v) : NaN; };
        default:
        }
        const g = Object.prototype.hasOwnProperty.call(ONE_OF, x.name) ? ONE_OF[x.name] : null;
        if (!g) throw new TypeError(`${x.name} cannot be written for a function here`);
        return f.length === 1 ? (v) => g(a(v)) : (v) => g(...f.map((h) => h(v)));
    };
    const top = go(ex(e));
    return (...v) => top(v);
}
