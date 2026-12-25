// lib/chem/equation.js: equations balanced exactly: the null space of the table of atoms, in whole numbers.

import { Q, gcd } from '/lib/algebra/num.js';
import { ChemError, formula, oxidationStates } from './formula.js';

const Q0 = Q.of(0n), Q1 = Q.of(1n), abs = (n) => (n < 0n ? -n : n);
const ARROW = /\s*(<=+>|<-+>|\u21cc|\u21c4|=+>|-+>|\u2192|\u27f6|=)\s*/;

/** One side of an equation: [{ given: Q or null, formula }]. */
function side(text) {
    // A plus between two things has a space before it, or stands right before the next one; the others are charges.
    return text.split(/\s+\+\s*|\+(?=\d*[A-Z[(])/).map((t) => t.trim()).map((t) => {
        if (!t) throw new ChemError('something is missing beside a plus or the arrow', text);
        const m = /^(\d+\/\d+|\d+(?:\.\d+)?)\s*(?=[A-Z[({^e])(.*)$/.exec(t);
        return { given: m ? Q.from(m[1]) : null, formula: formula(m ? m[2] : t) };
    });
}
/** { left, right, arrow } of 'H2 + O2 -> H2O'. */
export function readEquation(text) {
    const cut = String(text).trim().split(ARROW);
    if (cut.length !== 3) throw new ChemError(cut.length < 3 ? 'an equation needs an arrow: H2 + O2 -> H2O' : 'an equation has one arrow', String(text));
    return { left: side(cut[0]), right: side(cut[2]), arrow: /^<|\u21cc|\u21c4/.test(cut[1]) ? '\u21cc' : '\u2192' };
}

/** A basis of the x with rows x = 0, in whole numbers without a common factor. */
export function nullSpace(rows, width) {
    const m = rows.map((r) => r.slice()), pivots = [];
    let r = 0;
    for (let c = 0; c < width && r < m.length; c++) {
        const p = m.findIndex((row, i) => i >= r && !row[c].isZero());
        if (p < 0) continue;
        [m[r], m[p]] = [m[p], m[r]];
        const top = m[r][c];
        m[r] = m[r].map((x) => x.div(top));
        for (let i = 0; i < m.length; i++) { if (i === r || m[i][c].isZero()) continue; const k = m[i][c]; m[i] = m[i].map((x, j) => x.sub(k.mul(m[r][j]))); }
        pivots.push(c); r++;
    }
    return Array.from({ length: width }, (_, c) => c).filter((c) => !pivots.includes(c)).map((free) => whole(Array.from({ length: width }, (_, c) => { const i = pivots.indexOf(c); return c === free ? Q1 : i < 0 ? Q0 : m[i][free].neg(); })));
}
function whole(v) {
    const l = v.reduce((a, q) => a * q.d / gcd(a, q.d), 1n), n = v.map((q) => q.n * (l / q.d)), g = n.reduce((a, b) => gcd(a, b), 0n) || 1n;
    return n.map((x) => x / abs(g));
}

/** What is counted, over the terms: [name, [Q, ...]], right side negative, the charge last where there is one. */
function table(list, signs) {
    const keys = [...new Set(list.flatMap((f) => [...f.counts.keys()]))], rows = keys.map((k) => [k, list.map((f, i) => { const n = f.counts.get(k) || Q0; return signs[i] < 0 ? n.neg() : n; })]);
    if (list.some((f) => f.charge)) rows.push(['charge', list.map((f, i) => Q.of(BigInt(f.charge * signs[i])))]);
    return rows;
}

export class Reaction {
    /** `left` and `right`: [{ n: BigInt, formula }]. */
    constructor(left, right, arrow = '\u2192') { this.left = left; this.right = right; this.arrow = arrow; this.check = this.verify(); }
    get terms() { return [...this.left.map((t) => ({ ...t, side: -1 })), ...this.right.map((t) => ({ ...t, side: 1 }))]; }
    /** The coefficient of a formula, below 0 for what is used up; 0 when it is not in it. */
    coefficient(f) { f = formula(f); return this.terms.filter((t) => t.formula.same(f)).reduce((s, t) => s + t.side * Number(t.n), 0); }
    verify() {
        const list = this.terms, rows = table(list.map((t) => t.formula), list.map((t) => t.side)), wrong = rows.find(([, r]) => !r.reduce((s, q, i) => s.add(q.mul(Q.of(list[i].n))), Q0).isZero());
        return wrong ? { status: 'refuted', how: `${wrong[0]} is not the same on both sides` } : { status: 'proved', how: `every atom${rows.some(([k]) => k === 'charge') ? ' and the charge' : ''} counted on both sides` };
    }
    write(f, plus = ' + ', arrow = this.arrow) { const go = (l) => l.map(({ n, formula: x }) => `${n === 1n ? '' : `${n} `}${f(x)}`).join(plus); return `${go(this.left)} ${arrow} ${go(this.right)}`; }
    toString() { return this.write(String); }
    toText() { return this.write((f) => f.toText(), ' + ', this.arrow === '\u2192' ? '->' : '<=>'); }
    toTex() { return this.write((f) => `\\,${f.toTex()}`, ' + ', this.arrow === '\u2192' ? '\\rightarrow' : '\\rightleftharpoons'); }
    toJSON() { return this.toText(); }
    /** Which elements change their oxidation state: [{ element, from, to, lost }], `lost` the electrons an atom gives. Empty for no redox, null where the rules do not say. */
    get redox() {
        const seen = (l) => { const out = new Map(); for (const t of l) { if (t.formula.isElectron) continue; const s = oxidationStates(t.formula); if (!s) return null; for (const [e, v] of Object.entries(s)) (out.get(e) || out.set(e, new Set()).get(e)).add(v); } return out; };
        const a = seen(this.left), b = seen(this.right);
        if (!a || !b) return null;
        const out = [];
        for (const [e, from] of a) for (const to of b.get(e) || []) for (const f of from) if (f !== to && !(from.has(to) && b.get(e).has(f))) out.push({ element: e, from: f, to, lost: to - f });
        return out;
    }
}

/**
 * An equation balanced: { value: a Reaction, check, steps(), ways }. `medium` 'acid' or 'base' lets water and H+ or OH- come in on
 * whichever side they are needed. Throws a ChemError that says why there is no balance. Where several
 * sets of numbers balance it, `ways` has the simplest reactions it is made of. `value` is then the smallest set in which everything takes
 * part, if that is simpler than each of the ways, and else null: the reactions run side by side, in any proportion.
 */
export function balance(text, { medium = '' } = {}) {
    const eq = typeof text === 'string' ? readEquation(text) : text, given = [...eq.left.map((t) => ({ formula: t.formula, side: 1, own: true })), ...eq.right.map((t) => ({ formula: t.formula, side: -1, own: true }))];
    if (medium && medium !== 'acid' && medium !== 'base') throw new ChemError('the medium is acid or base');
    for (const name of medium === 'acid' ? ['H+', 'H2O'] : medium === 'base' ? ['OH-', 'H2O'] : []) if (!given.some((t) => t.formula.same(formula(name)))) given.push({ formula: formula(name), side: 1, own: false });
    const list = given.map((t) => t.formula), signs = given.map((t) => t.side), rows = table(list, signs), basis = nullSpace(rows.map(([, r]) => r), list.length);
    const reach = (x) => given.every((t, i) => !t.own || x[i] >= 0n), full = (x) => given.every((t, i) => !t.own || x[i] > 0n);
    const make = (x) => {
        const terms = given.map((t, i) => ({ n: abs(x[i]), formula: t.formula, left: (t.side > 0) === (x[i] > 0n) })).filter((t) => t.n);
        const l = terms.filter((t) => t.left), r = terms.filter((t) => !t.left);
        return new Reaction(l.map(({ n, formula: f }) => ({ n, formula: f })), r.map(({ n, formula: f }) => ({ n, formula: f })), eq.arrow);
    };
    const steps = (x) => stepsOf(given, rows, x, make(x));
    if (!basis.length) {
        const lone = rows.find(([k, r]) => k !== 'charge' && (r.every((q) => q.sign() >= 0) || r.every((q) => q.sign() <= 0)));
        throw new ChemError(lone ? `${lone[0]} is on one side only` : rows.some(([k]) => k === 'charge') && nullSpace(rows.filter(([k]) => k !== 'charge').map(([, r]) => r), list.length).length ? 'the atoms can be balanced, but not the charge' : 'no numbers balance it');
    }
    if (basis.length === 1) {
        const x = reach(basis[0]) ? basis[0] : basis[0].map((n) => -n);
        if (full(x)) return { value: make(x), check: make(x).check, steps: () => steps(x), ways: [] };
        const idle = given.findIndex((t, i) => t.own && x[i] === 0n);
        if (idle >= 0) throw new ChemError(`${list[idle]} takes no part: it can only stand there 0 times`);
        const wrong = given.filter((t, i) => t.own && x[i] < 0n), other = given.filter((t, i) => t.own && x[i] > 0n), few = wrong.length <= other.length ? wrong : other;
        throw new ChemError(`it balances only with ${few.map((t) => t.formula).join(' and ')} on the other side`);
    }
    const ways = simplest(rows.map(([, r]) => r), given).map(make);
    if (!ways.length) throw new ChemError('no numbers above 0 balance it');
    const x = given.every((t) => t.own) ? standsOut(basis, Math.min(...ways.map((w) => Math.max(...w.terms.map((t) => Number(t.n)))))) : null;
    if (x) return { value: make(x), check: make(x).check, steps: () => stepsOf(given, rows, x, make(x), true), ways };
    return { value: null, check: { status: 'unchecked', how: `${basis.length} reactions run side by side here, in any proportion` }, steps: () => [], ways };
}

/**
 * The one solution with the least sum in which every term takes part, all its numbers below `limit`; null where there is none, or two.
 * With the largest number of the simplest of the single reactions as the limit it is simpler than each of these: salicylic acid and
 * acetic anhydride to aspirin and acetic acid is 1 : 1 : 1 : 1, though 11 : 1 : 9 : 0 balances too. C + O2 -> CO + CO2 has none.
 */
function standsOut(basis, limit) {
    const top = Math.min(limit - 1, 12), width = basis[0].length, free = basis.map((v, k) => v.findIndex((n, c) => n !== 0n && basis.every((w, j) => j === k || w[c] === 0n)));
    if (top < 1 || basis.length > 3 || free.includes(-1)) return null;
    let best = null, least = Infinity, twice = false;
    for (let code = 0; code < top ** basis.length; code++) {
        const t = basis.map((v, k) => Q.of(BigInt(Math.floor(code / top ** k) % top + 1)).div(Q.of(v[free[k]]))), x = Array.from({ length: width }, (_, c) => basis.reduce((s, v, k) => s.add(t[k].mul(Q.of(v[c]))), Q0));
        if (x.some((q) => !q.isInt() || q.n < 1n || q.n > BigInt(top))) continue;
        const sum = x.reduce((s, q) => s + Number(q.n), 0);
        if (sum < least) { best = x.map((q) => q.n); least = sum; twice = false; } else if (sum === least) twice = true;
    }
    return twice ? null : best;
}

/** The solutions that use as few terms as can be, none below 0. */
function simplest(rows, given) {
    const n = given.length, out = [];
    if (n > 14) return out;
    for (let size = 2; size <= n; size++) for (let set = 0; set < 1 << n; set++) {
        const at = []; for (let i = 0; i < n; i++) if (set >> i & 1) at.push(i);
        if (at.length !== size || out.some((x) => x.every((v, i) => !v || set >> i & 1))) continue;
        const [v, more] = nullSpace(rows.map((r) => at.map((i) => r[i])), size);
        if (!v || more || v.some((c) => c === 0n)) continue;
        const own = at.map((i, k) => (given[i].own ? v[k] : 0n)), s = own.some((c) => c < 0n) ? -1n : 1n;
        if (own.some((c) => c * s < 0n)) continue;
        const x = new Array(n).fill(0n);
        at.forEach((i, k) => { x[i] = v[k] * s; });
        out.push(x);
    }
    return out;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
function stepsOf(given, rows, x, reaction, chosen = false) {
    const letter = (i) => LETTERS[i] || `z_{${i}}`, out = [], term = (t, i) => `${letter(i)}\\,${t.formula.toTex()}`, number = (q) => (q.isOne() ? '' : `${q.isInt() ? q : `\\tfrac{${q.n}}{${q.d}}`}\\,`);
    const left = given.map((t, i) => [t, i]).filter(([t]) => t.side > 0), right = given.map((t, i) => [t, i]).filter(([t]) => t.side < 0);
    out.push({ tex: `${left.map(([t, i]) => term(t, i)).join(' + ')} \\rightarrow ${right.map(([t, i]) => term(t, i)).join(' + ')}`, why: `A letter for each unknown number${given.some((t) => !t.own) ? '; one that comes out below 0 belongs on the other side' : ''}`, check: null });
    const half = (r, s) => r.map((q, i) => [q, i]).filter(([q, i]) => !q.isZero() && given[i].side === s).map(([q, i], k) => { const v = s > 0 ? q : q.neg(); return `${v.sign() < 0 ? (k ? ' - ' : '-') : k ? ' + ' : ''}${number(v.abs())}${letter(i)}`; }).join('') || '0';
    for (const [k, r] of rows) out.push({ tex: `${half(r, 1)} = ${half(r, -1)}`, why: k === 'charge' ? 'The charge is the same on both sides' : `As many ${k} on both sides`, check: null });
    if (chosen) out.push({ tex: given.map((_, i) => `${letter(i)} = ${x[i]}`).join(', \\; '), why: 'Other proportions solve these too; taken are the smallest numbers in which everything takes part', check: null });
    else out.push({ tex: given.map((_, i) => `${letter(i)} = ${x[i]}`).join(', \\; '), why: 'All solutions are multiples of one; these are its smallest whole numbers', check: { status: 'proved', how: 'the null space was found with fractions' } });
    out.push({ tex: reaction.toTex(), why: 'Put in', check: reaction.check });
    return out;
}
