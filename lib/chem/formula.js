// lib/chem/formula.js: chemical formulas, read and written.
//
//     Fe2(SO4)3    CuSO4.5H2O    [Cu(NH3)4]2+    SO4^2-    SO42-    Fe3+    D2O    [13C]H4    NaCl(aq)    e-
//
// A charge after ^ or a space is certain. Without it "Fe3+" is Fe^3+, "NO3-" is NO3^-, "SO42-" is SO4^2-, and "O2-" is
// the oxide ion; superoxide is written O2^-.

import { quantity } from '/lib/algebra/index.js';
import { Q } from '/lib/algebra/num.js';
import { ALKALI, EARTHS, ELEMENTS, HALOGENS, NONMETALS, weightOf } from './elements.js';

export class ChemError extends Error {
    constructor(message, source = '', at = 0) { super(source ? `${message}: ${source.slice(0, at)}\u00bb${source.slice(at)}` : message); this.name = 'ChemError'; this.reason = message; this.at = at; this.source = source; }
}
const Q0 = Q.of(0n), Q1 = Q.of(1n);
const SUBS = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089', SUPS = '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079';
const low = (n) => String(n).replace(/\d/g, (d) => SUBS[d]), high = (n) => String(n).replace(/\d/g, (d) => SUPS[d]).replace('+', '\u207a').replace('-', '\u207b');
/** Letters from other alphabets of digits, made plain. */
const plain = (s) => s.replace(/[\u2080-\u2089]/g, (c) => SUBS.indexOf(c)).replace(/[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207a\u207b]+/g, (run) => `^${[...run].map((c) => (c === '\u207a' ? '+' : c === '\u207b' ? '-' : SUPS.indexOf(c))).join('')}`).replace(/[\u2212\u2013]/g, '-');

/** [what stands before the charge, the charge]. */
function chargeOf(s) {
    let m = /^(.*?)\s*\^\s*\{?\s*(?:(\d*)\s*([+-])|([+-])\s*(\d+))\s*\}?$/.exec(s);
    if (m) return [m[1], (m[3] || m[4]) === '+' ? Number(m[2] || m[5] || 1) : -Number(m[2] || m[5] || 1)];
    m = /^(.*[^\s+-])(?:\s+(\d+)([+-])|([+-])(\d+))$/.exec(s);
    if (m) return [m[1], (m[3] || m[4]) === '+' ? Number(m[2] || m[5]) : -Number(m[2] || m[5])];
    m = /^(.*?)(\++|-+)$/.exec(s);
    if (!m) return [s, 0];
    const sign = m[2][0] === '+' ? 1 : -1, n = m[2].length, body = m[1].trimEnd(), tail = /^(.*?)(\d+)$/.exec(body);
    if (n > 1 || !tail) return [body, sign * n];
    const [, head, digits] = tail, last = Number(digits[digits.length - 1]);
    if (head.endsWith(']')) return [head, sign * Number(digits)];
    const only = /^[A-Z][a-z]?$/.test(head), el = (/([A-Z][a-z]?)$/.exec(head) || [])[1];
    if (digits.length > 1) return (head.endsWith(')') || ['O', 'S', 'F', 'Cl', 'Hg'].includes(el)) && last > 1 && last < 5 ? [head + digits.slice(0, -1), sign * last] : [body, sign];
    // One atom with a number: its charge, unless such an ion of it is not known.
    if (only && (sign > 0 ? !NONMETALS.has(el) : !HALOGENS.has(el) && el !== 'H')) return [head, sign * last];
    return [body, sign];
}

function readItems(s, from, close, source) {
    const items = [];
    let at = from;
    const count = () => {
        const m = /^(?:_\{\s*(\d+)\s*\}|_?(\d+))/.exec(s.slice(at));
        if (!m) return 1;
        at += m[0].length;
        const n = Number(m[1] || m[2]);
        if (!n) throw new ChemError('a count of 0', source, at);
        return n;
    };
    while (at < s.length) {
        const rest = s.slice(at), c = s[at];
        if (c === ' ') { at++; continue; }
        if (c === close) return [items, at + 1];
        const iso = /^(?:\[(\d+)([A-Z][a-z]?)\]|\^\{?(\d+)\}?([A-Z][a-z]?))/.exec(rest);
        if (iso) {
            const el = iso[2] || iso[4], mass = Number(iso[1] || iso[3]);
            if (!ELEMENTS.has(el)) throw new ChemError(`there is no element ${el}`, source, at);
            if (mass < ELEMENTS.get(el).number) throw new ChemError(`${el} has ${ELEMENTS.get(el).number} protons, so no isotope of mass ${mass}`, source, at);
            at += iso[0].length;
            items.push({ el, iso: mass, n: count() });
            continue;
        }
        if (c === '(' || c === '[' || c === '{') {
            const [inner, end] = readItems(s, at + 1, { '(': ')', '[': ']', '{': '}' }[c], source);
            if (!inner.length) throw new ChemError('there is nothing between the brackets', source, at);
            at = end;
            items.push({ group: inner, open: c, n: count() });
            continue;
        }
        const two = /^[A-Z][a-z]/.exec(rest), one = /^[A-Z]/.exec(rest);
        let el = two && ELEMENTS.has(two[0]) ? two[0] : one && ELEMENTS.has(one[0]) ? one[0] : null, mass = 0;
        if (!el && (c === 'D' || c === 'T') && !two) { el = 'H'; mass = c === 'D' ? 2 : 3; at++; } else if (el) at += el.length;
        else throw new ChemError(one ? `there is no element ${two ? two[0] : one[0]}` : /[a-z]/.test(c) ? 'a symbol begins with a capital letter' : `"${c}" cannot stand here`, source, at);
        items.push({ el, iso: mass, n: count(), ...(mass ? { letter: c } : {}) });
    }
    if (close) throw new ChemError(`"${close}" is missing`, source, at);
    return [items, at];
}

export class Formula {
    /** `parts`: [{ times: Q, items }], more than one where water or something else is held along. */
    constructor(parts, charge = 0, state = '') {
        this.parts = parts; this.charge = charge; this.state = state;
        this.counts = new Map();   // 'C', '13C' -> Q
        const add = (items, k) => { for (const i of items) { const n = k.mul(Q.of(BigInt(i.n))); if (i.group) add(i.group, n); else { const key = `${i.iso || ''}${i.el}`; this.counts.set(key, (this.counts.get(key) || Q0).add(n)); } } };
        for (const p of parts) add(p.items, p.times);
    }
    get isElectron() { return !this.parts.length && this.charge === -1; }
    /** How many atoms of an element, isotopes counted in: a number. */
    count(el) { let n = Q0; for (const [k, v] of this.counts) if (k.replace(/^\d+/, '') === el) n = n.add(v); return n.toNumber(); }
    get elements() { return [...new Set([...this.counts.keys()].map((k) => k.replace(/^\d+/, '')))]; }

    /** The molar mass as a fraction of g/mol, exactly the sum of the weights in elements.js. */
    get weight() { let w = Q0; for (const [k, n] of this.counts) { const [, iso, el] = /^(\d*)(.*)$/.exec(k); w = w.add(n.mul(weightOf(el, Number(iso)).weight)); } return w; }
    /** Whether a weight in it is a mass number only. */
    get rough() { return [...this.counts.keys()].some((k) => { const [, iso, el] = /^(\d*)(.*)$/.exec(k); return weightOf(el, Number(iso)).rough; }); }
    /** The molar mass as a quantity of lib/algebra. */
    get molarMass() { return quantity(`${this.weight.n}/${this.weight.d} g/mol`); }
    /** The part of each element in the mass: { Fe: 0.279..., ... }. */
    get composition() { const w = this.weight, out = {}; for (const [k, n] of this.counts) { const [, iso, el] = /^(\d*)(.*)$/.exec(k); out[k] = n.mul(weightOf(el, Number(iso)).weight).div(w).toNumber(); } return out; }

    /** Carbon first, then hydrogen, then by the alphabet, as in tables: C2H6O. */
    get hill() {
        const el = (k) => k.replace(/^\d+/, ''), carbon = this.elements.includes('C'), rank = (k) => (carbon && el(k) === 'C' ? 0 : carbon && el(k) === 'H' ? 1 : 2);
        return [...this.counts].sort(([a], [b]) => rank(a) - rank(b) || (el(a) < el(b) ? -1 : el(a) > el(b) ? 1 : a < b ? -1 : 1)).map(([k, n]) => `${/^\d/.test(k) ? `[${k}]` : k}${n.isOne() ? '' : n}`).join('') || 'e';
    }
    /** Whether two formulas count the same atoms and charge, however they are written. */
    same(b) { return this.charge === b.charge && this.counts.size === b.counts.size && [...this.counts].every(([k, n]) => b.counts.has(k) && b.counts.get(k).eq(n)); }

    write(w) {
        const item = (i) => (i.group ? w.group(i.open, i.group.map(item).join(''), i.n) : w.atom(i.letter || i.el, i.letter ? 0 : i.iso, i.n));
        const body = this.isElectron ? w.atom('e', 0, 1) : this.parts.map((p, i) => (i ? w.dot : '') + (p.times.isOne() ? '' : w.times(p.times)) + p.items.map(item).join('')).join('');
        const c = Math.abs(this.charge), sign = this.charge > 0 ? '+' : '-';
        return w.whole(body + (this.charge ? w.charge(`${c > 1 ? c : ''}${sign}`) : ''), this.state);
    }
    /** As it can be typed, and read again. */
    toText() { return this.write({ atom: (el, iso, n) => `${iso ? `[${iso}${el}]` : el}${n > 1 ? n : ''}`, group: (o, s, n) => `${o}${s}${CLOSE[o]}${n > 1 ? n : ''}`, dot: '\u00b7', times: (q) => String(q), charge: (s) => `^${s}`, whole: (s, state) => s + (state ? `(${state})` : '') }); }
    /** With small numbers: Fe₂(SO₄)₃. */
    toString() { return this.write({ atom: (el, iso, n) => `${iso ? high(iso) : ''}${el}${n > 1 ? low(n) : ''}`, group: (o, s, n) => `${o}${s}${CLOSE[o]}${n > 1 ? low(n) : ''}`, dot: '\u00b7', times: (q) => String(q), charge: high, whole: (s, state) => s + (state ? `(${state})` : '') }); }
    toTex() { return this.write({ atom: (el, iso, n) => `${iso ? `{}^{${iso}}` : ''}\\mathrm{${el}}${n > 1 ? `_{${n}}` : ''}`, group: (o, s, n) => `${o === '{' ? '\\{' : o}${s}${o === '{' ? '\\}' : CLOSE[o]}${n > 1 ? `_{${n}}` : ''}`, dot: ' \\cdot ', times: (q) => (q.isInt() ? String(q) : `\\tfrac{${q.n}}{${q.d}}`), charge: (s) => `{}^{${s}}`, whole: (s, state) => s + (state ? `\\,(\\mathrm{${state}})` : '') }); }
    toHTML() { return this.write({ atom: (el, iso, n) => `${iso ? `<sup>${iso}</sup>` : ''}${el}${n > 1 ? `<sub>${n}</sub>` : ''}`, group: (o, s, n) => `${o}${s}${CLOSE[o]}${n > 1 ? `<sub>${n}</sub>` : ''}`, dot: '\u00b7', times: (q) => String(q), charge: (s) => `<sup>${s.replace('-', '\u2212')}</sup>`, whole: (s, state) => s + (state ? `(${state})` : '') }); }
    toJSON() { return this.toText(); }
}
const CLOSE = { '(': ')', '[': ']', '{': '}' };

/** A formula from its text (or the formula itself). A ChemError says what is wrong and where. */
export function formula(text) {
    if (text instanceof Formula) return text;
    const source = String(text).trim();
    let s = plain(source), state = '';
    const st = /\s*\((aq|s|l|g)\)$/.exec(s);
    if (st) { state = st[1]; s = s.slice(0, st.index); }
    if (!s) throw new ChemError('there is no formula');
    const [body, charge] = chargeOf(s);
    if (/^e$/.test(body.trim())) return new Formula([], -1, state);
    const cut = /[\u00b7\u2022\u22c5\u2219*]/, pieces = cut.test(body) ? body.split(new RegExp(cut, 'g')) : body.split('.');
    const parts = pieces.map((piece, i) => {
        const p = piece.trim(), m = /^(\d+\.\d+|\d+\/\d+|\d+)?\s*(.*)$/.exec(p);
        if (!m[2]) throw new ChemError('something is missing at the dot', source, 0);
        if (m[1] && !i) throw new ChemError(`${m[1]} stands before the formula: that is for an equation`, source, 0);
        const times = m[1] ? Q.from(m[1]) : Q1;
        if (times.isZero()) throw new ChemError('a count of 0', source, 0);
        return { times, items: readItems(m[2], 0, '', m[2])[0] };
    });
    return new Formula(parts, charge, state);
}
/** From counts, { C: 2, H: 6, O: 1 }, in Hill's order. */
export function fromCounts(counts, charge = 0) {
    const keys = Object.keys(counts).filter((k) => counts[k] > 0), carbon = keys.includes('C'), rank = (k) => (carbon && k === 'C' ? 0 : carbon && k === 'H' ? 1 : 2);
    keys.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
    return new Formula([{ times: Q1, items: keys.map((k) => { const [, iso, el] = /^(\d*)(.*)$/.exec(k); return { el, iso: Number(iso), n: counts[k] }; }) }], charge);
}

/**
 * The oxidation state of each element, by the rules in their order (fluorine, metals of the first two groups, hydrogen, oxygen,
 * the anions such as sulfate and nitrate, the other halogens), what is left over going to the one element without a rule: { Mn: 7, O: -2 }, or null where they do not
 * settle it. States are averages: 8/3 for iron in Fe3O4.
 */
export function oxidationStates(f) {
    f = formula(f);
    // Water that is only held along would hide what the oxygen belongs to.
    if (f.parts.length > 1) { const own = f.parts.filter((p) => new Formula([{ times: Q1, items: p.items }]).hill !== 'H2O'); if (own.length && own.length < f.parts.length) return { H: 1, O: -2, ...oxidationStates(new Formula(own, f.charge)) }; }
    const els = f.elements, out = {}, n = Object.fromEntries(els.map((e) => [e, f.count(e)]));
    if (!els.length) return null;
    if (els.length === 1) return { [els[0]]: f.charge / n[els[0]] };
    const metal = (e) => !NONMETALS.has(e);
    const rules = [['F', -1], ...els.filter((e) => ALKALI.has(e)).map((e) => [e, 1]), ...els.filter((e) => EARTHS.has(e)).map((e) => [e, 2]), ['Al', 3],
        ['H', els.every((e) => e === 'H' || metal(e) || e === 'B') ? -1 : 1], ['O', -2],
        ...(n.O ? [...['S', 'Cr', 'Se'].map((e) => [e, n.O >= 4 * n[e] ? 6 : n.O === 3 * n[e] && e !== 'Cr' ? 4 : null]), ['N', n.O >= 3 * n.N ? 5 : n.O === 2 * n.N ? 3 : null], ['P', n.O >= 4 * n.P ? 5 : null], ['C', n.O === 3 * n.C ? 4 : null], ...['Cl', 'Br', 'I'].map((e) => [e, { 1: 1, 2: 3, 3: 5, 4: 7 }[n.O / n[e]] ?? null])]
            : [['Cl', -1], ['Br', -1], ['I', -1], ['S', -2], ['N', -3]])].filter(([, v]) => v !== null);
    let left = f.charge, open = els.slice();
    for (const [e, v] of rules) {
        if (open.length === 1) break;
        if (!open.includes(e)) continue;
        out[e] = v; left -= v * n[e]; open = open.filter((x) => x !== e);
    }
    if (open.length !== 1) return null;
    out[open[0]] = left / n[open[0]];
    return out;
}
