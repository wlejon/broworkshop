// lib/model/acausal/alias.js — unknowns that are only another one scaled and
// shifted (x = c y + o, with c and o made of params) are taken out before the
// rest is ordered: joints make many. Where der(x) = c v + o, it is put for
// der(x) everywhere else, which finds that masses joined rigidly, or through
// gears, share one speed, and leaves nothing there to differentiate.

import { evaluate, num, simplify, substitute, text, variable, variables } from "../expr.js";
import { fail, show } from "../errors.js";
import { settle } from "./component.js";

const times = (a, b) => ({ k: '*', a, b }), plus = (a, b) => ({ k: '+', a, b }), over = (a, b) => ({ k: '/', a, b }), minus = (a) => ({ k: 'neg', a });
const numeric = (e) => e.k === 'num' && e.v !== 0;

/** Adds `names` (the unknowns left), `resolve(name)` as { root, c, o } with root null for what is known, and `apply(expression)`. */
export function withoutAliases(flat) {
    const { vars, params, eqs } = flat, to = new Map(), slopeOf = new Map(), tied = new Set(), values = settle(params), at = (e) => evaluate(e, (n) => values.get(n.n));
    for (const e of eqs) for (const s of [e.a, e.b]) for (const n of variables(s).values()) if (n.d) tied.add(n.n);
    for (const w of flat.whens) for (const s of w.set) tied.add(s.name);

    const resolve = (name) => {
        let c = num(1), o = num(0), root = name;
        while (root !== null && to.has(root)) { const r = to.get(root); o = plus(times(c, r.o), o); c = times(c, r.c); root = r.root; }
        return { root, c: simplify(c), o: simplify(o) };
    };
    const place = (n, own) => {
        if (to.has(n.n)) {
            const r = resolve(n.n);
            if (r.root === null) return n.d ? num(0) : r.o;
            const v = place(variable(r.root, n.d), own) || variable(r.root, n.d);
            return n.d ? times(r.c, v) : plus(times(r.c, v), r.o);
        }
        const s = n.d && !(n.n === own && n.d === 1) ? slopeOf.get(n.n) : null;
        if (!s) return null;
        const v = place(variable(s.root, n.d - 1), own) || variable(s.root, n.d - 1);
        return n.d === 1 ? plus(times(s.c, v), s.o) : times(s.c, v);
    };
    const apply = (e, own = null) => simplify(substitute(e, (n) => place(n, own)));

    // An expression as a sum of at most two unknowns with param coefficients, or null.
    const linear = (e) => {
        if (e.k === 'num') return { o: e, t: [] };
        if (e.k === 'var') return params.has(e.n) ? { o: e, t: [] } : vars.has(e.n) ? { o: num(0), t: [{ n: e, c: num(1) }] } : null;
        const scaled = (l, f) => l && { o: simplify(f(l.o)), t: l.t.map((x) => ({ n: x.n, c: simplify(f(x.c)) })) };
        if (e.k === 'neg') return scaled(linear(e.a), minus);
        if (e.k === '+' || e.k === '-') {
            const a = linear(e.a), b = a && scaled(linear(e.b), e.k === '-' ? minus : (x) => x);
            if (!b) return null;
            const t = a.t.slice();
            for (const x of b.t) {
                const i = t.findIndex((y) => y.n.n === x.n.n && y.n.d === x.n.d);
                if (i < 0) { t.push(x); continue; }
                const c = simplify(plus(t[i].c, x.c));
                if ((c.k === 'num' && c.v === 0) || text(t[i].c) === text(simplify(minus(x.c)))) t.splice(i, 1); else t[i] = { n: x.n, c };
            }
            return t.length > 2 ? null : { o: simplify(plus(a.o, b.o)), t };
        }
        if (e.k === '*' || e.k === '/') {
            const a = linear(e.a), b = a && linear(e.b);
            if (!b || (a.t.length && b.t.length) || (e.k === '/' && b.t.length)) return null;
            return e.k === '/' ? scaled(a, (x) => over(x, b.o)) : b.t.length ? scaled(b, (x) => times(a.o, x)) : scaled(a, (x) => times(x, b.o));
        }
        for (const n of variables(e).values()) if (!params.has(n.n)) return null;
        return { o: e, t: [] };
    };

    const put = (name, r) => { to.set(name, r); const s = slopeOf.get(name); if (s) { s.eq.defines = null; slopeOf.delete(name); } };
    const weigh = (n) => { const v = vars.get(n); return (tied.has(n) ? 2 : 0) + (v.fixed ? 4 : v.given ? 1 : 0); };
    let left = eqs.map((e) => ({ ...e, r: simplify({ k: '-', a: e.a, b: e.b }), defines: null })), repeated = null;
    for (let again = true; again;) {
        again = false;
        const keep = [];
        for (const e of left) {
            e.r = apply(e.r, e.defines);
            if (e.r.k === 'neg') e.r = e.r.a;
            const l = linear(e.r);
            if (!l) { keep.push(e); continue; }
            if (!l.t.length) {
                const v = at(l.o), size = Math.max(1, ...[...variables(l.o).values()].map((n) => Math.abs(values.get(n.n))));
                if (Math.abs(v) > 1e-9 * size) fail('structure', `${e.who}: "${e.text}" cannot hold: with the others it comes to ${show(v)} = 0`, { component: e.who, equation: e.text });
                repeated = e; again = true;
                continue;
            }
            const [a, b] = l.t;
            if (!b) {
                if (a.n.d || !numeric(a.c)) { keep.push(e); continue; }
                put(a.n.n, { root: null, c: num(0), o: simplify(over(minus(l.o), a.c)) });
                again = true;
                continue;
            }
            if (!a.n.d && !b.n.d) {
                // The one taken out must have a plain number before it: a param may be set to zero later.
                const ways = [[a, b], [b, a]].filter(([x, y]) => numeric(x.c) && (!tied.has(x.n.n) || tied.has(y.n.n))).sort((p, q) => weigh(p[0].n.n) - weigh(q[0].n.n));
                if (!ways.length) { keep.push(e); continue; }
                const [x, y] = ways[0];
                put(x.n.n, { root: y.n.n, c: simplify(over(minus(y.c), x.c)), o: simplify(over(minus(l.o), x.c)) });
                again = true;
                continue;
            }
            const [d, v] = a.n.d === 1 && !b.n.d ? [a, b] : b.n.d === 1 && !a.n.d ? [b, a] : [null, null];
            if (d && d.n.n !== v.n.n && !e.defines && !slopeOf.has(d.n.n)) {
                slopeOf.set(d.n.n, { root: v.n.n, c: simplify(over(minus(v.c), d.c)), o: simplify(over(minus(l.o), d.c)), eq: e });
                e.defines = d.n.n;
                again = true;
            }
            keep.push(e);
        }
        left = keep;
    }
    const names = [...vars.keys()].filter((n) => !to.has(n)), final = new Map();
    return {
        ...flat, eqs: left, names, apply, repeated: repeated && left.length < names.length ? `"${repeated.text}" of ${repeated.who} says what the others say already` : null,
        resolve(name) { let r = final.get(name); if (!r) { r = resolve(name); final.set(name, r); } return r; },
    };
}
