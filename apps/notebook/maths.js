// maths.js: cells of mathematics. A line is a statement:
//
//     T := 2 pi sqrt(l/g)          a name for a value
//     f(x) := x^2 e^(-x)           a function
//     \int_0^1 f(x) \,dx           an expression, worked out and shown with its value
//     (a + b)^2 = a^2 + 2a b + b^2   a relation, said to hold when it does for every value
//     steps diff(f(x), x)          with the steps in between
//     assume l > 0, n integer      what is known of letters, in this cell
//
// A line that begins with a space goes on with the one before. TeX and plain text may
// be mixed from line to line and between the arguments of a command.

import {
    Matrix, N, ParseError, apart, collect, compile, diff, dsolve, equation, expand, factor, integrate, isZero, limit, matrix, normal, nsolve, parse, product, series, simplify, solve, solveInequality, solveSystem, sum,
    toNumber, toTex, isTex, nameToTex, texToText as readTex, textToTex, conversionSteps, definiteSteps, determinantSteps, eigenSteps, groebner, groebnerSteps, inverseSteps, jordanSteps, limitSteps, odeSteps, quantity,
    resultant, resultantSteps, rrefSteps, seriesSteps, svdSteps, systemSteps,
} from '/lib/algebra/index.js';
import { FALSE, FUNCTIONS, ONE, TRUE, ex, isConstant, isInt, mapExpr, num, some, sub, sym, symbolsOf } from '/lib/algebra/core.js';
import { verdict, weakest } from '/lib/algebra/simplify.js';
import { CellError } from './cells.js';
import { derivativeSteps, equationSteps, integralSteps } from './steps.js';

/** TeX as text for `parse`; what cannot be read is a mistake of the cell, with its column. */
const texToText = (tex, options) => { try { return readTex(tex, options); } catch (e) { throw e instanceof ParseError ? new CellError(e.reason, 0, e.column) : e; } };

/** A value of mathematics under a name: an expression, or a function of `params`. `loose`: from numbers that were rounded or set by hand. */
export class Made {
    constructor(expr, params = null, loose = false) { this.expr = expr; this.params = params; this.loose = loose; }
    same(b) { return b instanceof Made && b.expr === this.expr && String(b.params) === String(this.params) && b.loose === this.loose; }
    toString() { return String(this.expr); }
}

// ---- Reading ----

/** Lines as statements: `{ text, line }`. */
export function statements(source) {
    const out = [];
    let depth = 0;
    source.split('\n').forEach((raw, i) => {
        const text = raw.trim();
        if (!text) return;
        if (out.length && (depth > 0 || /^\s/.test(raw))) out[out.length - 1].text += ` ${text}`; else out.push({ text, line: i + 1 });
        depth += (text.match(/\\begin\{/g) || []).length - (text.match(/\\end\{/g) || []).length;
    });
    return out;
}

/** The arguments between the brackets of `name(...)`, when that is all the text is. */
function callOf(text) {
    const m = /^\s*([A-Za-z]\w*)\s*\(/.exec(text);
    if (!m) return null;
    let depth = 0;
    for (let i = m[0].length - 1; i < text.length; i++) {
        if ('([{'.includes(text[i])) depth++; else if (')]}'.includes(text[i]) && !--depth) return text.slice(i + 1).trim() ? null : { name: m[1], args: split(text.slice(m[0].length, i)) };
    }
    return null;
}
/** Cut at the commas that are in no bracket. */
function split(text) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '\\') { i++; continue; }
        if ('([{'.includes(text[i])) depth++; else if (')]}'.includes(text[i])) depth--; else if (text[i] === ',' && !depth) { out.push(text.slice(from, i).trim()); from = i + 1; }
    }
    const last = text.slice(from).trim();
    if (last || out.length) out.push(last);
    return out;
}
const listOf = (text) => { const m = /^\s*(?:\\left)?\[([\s\S]*?)(?:\\right)?\]\s*$/.exec(text); return m ? split(m[1]) : null; };

const DEFINES = /^([\s\S]*?)\s*(?::=|\\coloneqq(?![A-Za-z]))\s*([\s\S]*)$/;
const ALIAS = { D: 'diff', integral: 'integrate' };

/** A statement read: `{ kind: 'assume' | 'says', name, params, body, steps }`. */
function readStatement({ text, line }) {
    const known = /^assume\s+(.*)$/.exec(text);
    if (known) return { kind: 'assume', line, body: known[1] };
    let body = text, steps = false, name = '', params = null, left = '';
    const s = /^steps\s+/.exec(body);
    if (s) { steps = true; body = body.slice(s[0].length); }
    const m = DEFINES.exec(body);
    if (m) {
        const l = /^([\s\S]*?)\s*(?:(?:\\left)?\(([^()]*?)(?:\\right)?\))?$/.exec(m[1].trim()), one = (t) => { const w = texToText(t.trim()); if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(w)) throw new CellError(`"${t.trim()}" is no name`, line); return w; };
        // Plain names of several letters are one name, which TeX would take for a product.
        const plain = (t) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(t.trim()) ? t.trim() : one(t));
        name = plain(l[1]);
        if (l[2] !== undefined) params = l[2].split(',').map(plain);
        left = isTex(m[1]) ? m[1].trim() : textToTex(m[1].trim());
        body = m[2];
        if (!body) throw new CellError(`${name} is given no value`, line);
    }
    const again = /^steps\s+/.exec(body);
    if (again) { steps = true; body = body.slice(again[0].length); }
    return { kind: 'says', line, name, params, left, body, steps };
}

const wordsOf = (text) => [...text.matchAll(/[\p{L}_][\p{L}\p{N}_]*/gu)].map((m) => m[0]);
const asText = (body, functions) => (isTex(body) ? texToText(body, { functions }) : body);
/** The text of a body, its commands' arguments each by its own kind. */
function bodyText(body, functions) {
    const c = callOf(body);
    if (c && COMMANDS[ALIAS[c.name] || c.name]) return `${c.name}(${c.args.map((a) => { const l = listOf(a); return l ? `[${l.map((x) => bodyText(x, functions)).join(', ')}]` : bodyText(a, functions); }).join(', ')})`;
    return asText(body, functions);
}

/** `{ defines, uses }` of a cell. What cannot be read is said when the cell is run. */
export function mathNames(source) {
    const defines = [], uses = new Set(), own = new Set();
    for (const s of statements(source)) {
        let r;
        try { r = readStatement(s); } catch { continue; }
        if (r.kind === 'assume') continue;
        let text = '';
        try { text = bodyText(r.body, new Set()); } catch { /* said when it is run */ }
        for (const w of wordsOf(text)) if (!own.has(w) && !(r.params || []).includes(w)) uses.add(w);
        if (r.name) { defines.push(r.name); own.add(r.name); }
    }
    return { defines, uses: [...uses].filter((w) => !defines.includes(w)) };
}

// ---- Working out ----

const LETTERS = ['gamma', 'zeta'];   // functions in the library, and letters in formulas
const reasonOf = (e) => (e instanceof ParseError ? e.reason : e.message);

/** What the names of a cell stand for while it runs. */
class Bench {
    constructor(scope) {
        this.values = new Map(scope); this.known = new Map();
        this.checks = []; this.approx = null; this.loose = false;
    }
    symbol(name) { return this.known.get(name) || sym(name); }
    functions() { return new Set([...this.values].filter(([, v]) => v instanceof Made && v.params).map(([k]) => k)); }

    /** Letters as this cell knows them, in what comes from another. */
    ours(e) { return this.known.size && symbolsOf(e).size ? e.at([...symbolsOf(e)].filter((s) => this.known.has(s.name)).map((s) => [s, this.known.get(s.name)])) : e; }

    /** The named value as an expression, null when it has none. */
    valueOf(name) {
        const v = this.values.get(name);
        if (v instanceof Made) { if (v.params) return null; if (v.loose) this.loose = true; return this.ours(v.expr); }
        if (typeof v === 'number') { if (!Number.isFinite(v)) throw new CellError(`${name} is ${v}, which is no number to calculate with`); if (!Number.isInteger(v)) this.loose = true; return num(v); }
        if (typeof v === 'bigint') return num(v);
        if (typeof v === 'boolean') return v ? ONE : num(0);
        return null;
    }

    /** Text as an expression, names put in, nothing worked out yet. */
    read(text, { unknown = null } = {}) {
        const functions = this.functions(), made = new Map(), symbols = Object.fromEntries(this.known), used = new Set(wordsOf(text));
        text = text.replace(/\bdiff\s*(?=\()/g, 'D').replace(/\bintegrate\s*(?=\()/g, 'integral');
        text = text.replace(/([\p{L}_][\p{L}\p{N}_]*)\s*\[\s*(\d+)\s*\]/gu, (all, name, k) => {
            const v = this.values.get(name);
            if (v === undefined) return all;
            const one = Array.isArray(v) ? v[k - 1] : Number(k) === 1 ? v : undefined, key = `${name}_item_${k}`;
            if (one === undefined) throw new CellError(`${name} has ${Array.isArray(v) ? v.length : 1} value${Array.isArray(v) && v.length !== 1 ? 's' : ''}, so there is no ${name}[${k}]`);
            const bench = new Bench([['it', one]]);
            bench.known = this.known;
            symbols[key] = bench.valueOf('it');
            if (!symbols[key]) throw new CellError(`${name}[${k}] is no expression`);
            this.loose = this.loose || bench.loose;
            return key;
        });
        text = text.replace(/([\p{L}_][\p{L}\p{N}_]*)('+)(?=\s*\()/gu, (all, name, primes) => {   // f'(2)
            const f = functions.has(name) && this.values.get(name);
            if (!f) return all;
            const key = `${name}_prime_${primes.length}`;
            made.set(key, new Made(diff(f.expr, f.params[0], primes.length), f.params, f.loose));
            return key;
        });
        for (const name of functions) made.set(name, this.values.get(name));
        for (const [name, v] of this.values) {
            if (functions.has(name) || !used.has(name)) continue;
            const e = this.valueOf(name);
            if (e) symbols[name] = e;
            else if (v instanceof Matrix || Array.isArray(v)) { if (new RegExp(`\\b${name}\\b`).test(text)) throw new CellError(v instanceof Matrix ? `${name} is a matrix: use times(${name}, ...), inverse(${name}), det(${name})` : `${name} has several values: say which, as ${name}[1]`); } else throw new CellError(`${name} is ${typeof v === 'function' ? 'a function of JavaScript' : 'no number'}, which mathematics cannot use`);
        }
        for (const name of LETTERS) if (!symbols[name] && used.has(name) && !new RegExp(`\\b${name}\\s*\\(`).test(text)) symbols[name] = this.symbol(name);
        const given = Object.fromEntries([...made].map(([k, f]) => [k, f.params[0]]));
        if (unknown) given[unknown[0]] = this.symbol(unknown[1]);
        const e = parse(text, { symbols, functions: given });
        if (!made.size) return this.allowed(e);
        return this.allowed(mapExpr(e, (n) => {
            const f = n.k === 'fn' && made.get(n.name);
            if (!f) return null;
            if (n.args.length !== f.params.length) throw new CellError(`${n.name} takes ${f.params.length} value${f.params.length > 1 ? 's' : ''}, not ${n.args.length}`);
            if (f.loose) this.loose = true;
            return this.ours(f.expr.at(f.params.map((p, i) => [p, n.args[i]])));
        }));
    }
    allowed(e) {
        some(e, (n) => { if (n.k === 'fn' && COMMANDS[n.name] && !FUNCTIONS.has(n.name)) throw new CellError(`${n.name}(...) stands alone on its line, or inside another command`); return false; });
        return e;
    }

    note(check) { if (check) this.checks.push(check); }
    /** Integrals, sums, products and limits that stand in e, worked out. */
    work(e) {
        if (!some(e, (n) => n.k === 'fn' && WORKED[n.name])) return e;
        return mapExpr(e, (n) => {
            const f = n.k === 'fn' && WORKED[n.name];
            if (!f) return null;
            variable(n.args[1], n.name);
            const r = f(...n.args);
            this.note(r.check);
            if (r.value === null) throw new CellError(r.why ? `there is no limit: ${r.why}` : 'no value was found');
            if (r.found === false && Number.isFinite(r.numeric)) this.approx = r.numeric;
            return r.value;
        });
    }

    /** What a piece of text gives: an expression, a matrix or a list. */
    value(text) {
        text = text.trim();
        const c = callOf(text), v = this.values.get(text);
        if (v instanceof Matrix || Array.isArray(v)) return v;
        if (c && COMMANDS[ALIAS[c.name] || c.name]) return COMMANDS[ALIAS[c.name] || c.name].run(this, c.args).value;
        return this.work(this.read(asText(text, this.functions())));
    }
    expr(text, what = 'this') {
        const v = this.value(text);
        if (v instanceof Matrix) throw new CellError(`${what} is a matrix, where an expression is wanted`);
        if (Array.isArray(v)) throw new CellError(`${what} has several values, where one is wanted`);
        return v instanceof Made ? v.expr : ex(v);
    }
    letter(text) {
        if (text === undefined) throw new CellError('say by which letter, after a comma');
        const name = asText(text, new Set()).trim();
        if (this.valueOf(name)) throw new CellError(`${name} has a value in this notebook: use a letter that has none`);
        return variable(this.symbol(name), 'a command');
    }
    matrix(text) {
        const v = this.value(text);
        if (!(v instanceof Matrix)) throw new CellError(`"${text}" is no matrix`);
        return v;
    }
}
function variable(x, what) {
    if (!x || x.k !== 'sym') throw new CellError(`${{ integral: 'an integral', sum: 'a sum', product: 'a product', limit: 'a limit' }[what] || what} runs over a letter without a value, not over ${x}`);
    return x;
}
const WORKED = {
    integral: (f, x, a, b) => integrate(f, x, ...(a ? [a, b] : [])),
    sum: (f, k, a, b) => sum(f, k, a, b),
    product: (f, k, a, b) => product(f, k, a, b),
    limit: (f, x, a, side) => limit(f, x, a, side ? (toNumber(side) < 0 ? '-' : '+') : undefined),
};

// ---- Commands ----
//
// `run(bench, args)` gives `{ value, check, shown, given, note, steps }`: `given` and `shown` are TeX, where the
// usual "text = value" is not what should stand; `steps()` the way there.

const argTex = (a) => (isTex(a) ? a : textToTex(a));
const wants = (args, least, most, how) => { if (args.length < least || args.length > most) throw new CellError(`written ${how}`); };
/** A form of an expression, which is the same expression. */
const form = (f, how) => ({
    run(bench, args) {
        wants(args, 1, how.includes('x)') ? 2 : 1, how);
        const e = bench.expr(args[0]), value = f(e, args[1] && bench.letter(args[1]));
        return { value, given: argTex(args[0]), check: e.k === 'rel' ? null : verdict(isZero(sub(e, value)), 'the two forms') };
    },
});
const relationOf = (bench, text) => { const e = bench.expr(text, 'the equation'); return e.k === 'rel' || e === TRUE || e === FALSE ? e : equation(e, num(0)); };
const says = (x, v) => `${toTex(x)} = ${toTex(v)}`;
const none = '\\text{no solution}';
const onlyLetter = (bench, e, given) => {
    if (given !== undefined) return bench.letter(given);
    const s = [...symbolsOf(e)];
    if (s.length !== 1) throw new CellError(s.length ? `say for which letter: solve(..., ${s[0]})` : 'there is no letter to solve for');
    return s[0];
};

const COMMANDS = {
    diff: { run(bench, args) {
        wants(args, 2, 3, 'diff(f, x) or diff(f, x, 2)');
        const f = bench.expr(args[0]), x = bench.letter(args[1]), n = args[2] === undefined ? 1 : toNumber(bench.expr(args[2]));
        if (!Number.isInteger(n) || n < 1 || n > 50) throw new CellError('how often to differentiate is a whole number from 1');
        const raw = diff(f, x, n), value = simplify(raw);
        return { value, check: value === raw ? { status: 'proved', how: 'by the rules of differentiation' } : verdict(isZero(sub(raw, value)), 'the shortened form'), steps: () => { const out = []; for (let i = 0, g = f; i < n; i++, g = simplify(diff(g, x))) out.push(...derivativeSteps(g, x)); return out; } };
    } },
    integrate: { run(bench, args) {
        if (args.length !== 2) wants(args, 4, 4, 'integrate(f, x) or integrate(f, x, a, b)');
        const f = bench.expr(args[0]), x = bench.letter(args[1]), ends = args.slice(2).map((a) => bench.expr(a)), r = integrate(f, x, ...ends);
        if (!r.found && Number.isFinite(r.numeric)) bench.approx = r.numeric;
        return { value: r.value, check: r.check, constant: r.found && !ends.length, note: r.found ? '' : Number.isFinite(r.numeric) ? 'no closed form was found, only the number' : 'no integral was found, which does not prove that there is none',
            steps: () => (!r.found ? null : ends.length ? [...(integralSteps(f, x) || []), ...definiteSteps(f, x, ...ends, r).slice(1)] : integralSteps(f, x)) };
    } },
    limit: { run(bench, args) {
        wants(args, 3, 4, 'limit(f, x, a) or limit(f, x, a, +)');
        const side = args[3] && (/-/.test(args[3]) ? '-' : '+'), what = [bench.expr(args[0]), bench.letter(args[1]), bench.expr(args[2]), side], r = limit(...what), steps = () => limitSteps(...what, r);
        if (r.value === null) return { value: null, shown: '\\text{no limit}', note: r.left && r.right ? `from the left ${r.left}, from the right ${r.right}` : r.why, check: r.check, steps };
        return { value: r.value, check: r.check, steps };
    } },
    sum: { run: (bench, args) => bounded(bench, args, sum, 'sum(f, k, 1, n)') },
    product: { run: (bench, args) => bounded(bench, args, product, 'product(f, k, 1, n)') },
    series: { run(bench, args) {
        wants(args, 2, 4, 'series(f, x, 0, 6)');
        const x = bench.letter(args[1]), what = [bench.expr(args[0]), x, args[2] === undefined ? num(0) : bench.expr(args[2]), args[3] === undefined ? 6 : toNumber(bench.expr(args[3]))], r = series(...what);
        // Rising powers, as a series is written.
        const at = args[2] === undefined ? num(0) : bench.expr(args[2]), endless = !isConstant(at) || !Number.isFinite(toNumber(at)), h = sub(x, at);
        const shown = endless ? toTex(r.value) : r.terms.map(([k, c], i) => { const t = toTex(c.mul(h.pow(k))); return i && t[0] !== '-' ? `+ ${t}` : t; }).join(' ') || '0';
        return { value: r.value, given: argTex(args[0]), check: r.check, steps: () => seriesSteps(...what, r), shown: r.exact ? shown : `${shown} + O\\left(${endless ? toTex(num(1).div(x.pow(r.order))) : toTex(h.pow(r.order))}\\right)` };
    } },
    solve: { run(bench, args) {
        wants(args, 1, 3, 'solve(x^2 = 2, x), or solve([x + y = 3, x - y = 1], [x, y])');
        const list = listOf(args[0]), real = args.some((a, i) => i && a === 'real');
        args = args.filter((a, i) => !i || a !== 'real');
        if (list) {
            const vars = (listOf(args[1] || '') || []).map((v) => bench.letter(v));
            if (!vars.length) throw new CellError('several equations want the letters in brackets: solve([...], [x, y])');
            const eqs = list.map((t) => relationOf(bench, t)), r = solveSystem(eqs, vars, real ? { domain: 'real' } : {}), all = r.value.map((m) => vars.map((v) => m.get(v)));
            return { value: all.length === 1 ? all[0] : all, given: `\\begin{cases}${list.map(argTex).join(' \\\\ ')}\\end{cases}`, joined: '\\quad\\Rightarrow\\quad', check: r.check, steps: () => systemSteps(eqs, vars, r), note: r.complete ? '' : 'there may be others', shown: all.map((s) => vars.map((v, i) => says(v, s[i])).join(', \\; ')).join(' \\quad\\text{or}\\quad ') || none };
        }
        const e = relationOf(bench, args[0]);
        if (e === TRUE || e === FALSE) throw new CellError(e === TRUE ? 'this holds for every value' : 'this holds for no value');
        const x = onlyLetter(bench, e, args[1]);
        if (e.name !== '=') { const r = solveInequality(e, x); return { value: null, given: argTex(args[0]), joined: '\\quad\\Leftrightarrow\\quad', shown: r.value.map(({ lo, hi, open }) => (lo === hi ? says(x, lo) : `${toTex(x)} \\in ${open[0] ? '(' : '['}${toTex(lo)}, ${toTex(hi)}${open[1] ? ')' : ']'}`)).join(' \\quad\\text{or}\\quad ') || none, check: r.check }; }
        const r = solve(e, x, real ? { domain: 'real' } : {});
        const note = [r.all && 'every value is a solution', r.integer && `${r.integer} is any whole number`, !r.complete && (r.value.length ? 'there may be others' : r.check.how)].filter(Boolean).join('; ');
        const shown = r.all ? '\\text{always}' : r.value.map((v) => { const n = isConstant(v) && !isInt(v) && toTex(v).length < 200 ? decimal(v) : ''; return says(x, v) + (n ? ` \\approx ${n}` : ''); }).join(' \\quad\\text{or}\\quad ') || none;
        return { value: r.value.length === 1 ? r.value[0] : r.value, given: argTex(args[0]), joined: '\\quad\\Rightarrow\\quad', shown, check: r.check, note, steps: () => equationSteps(e, x, r) };
    } },
    nsolve: { run(bench, args) {
        wants(args, 4, 4, 'nsolve(cos(x) = x, x, 0, 1)');
        const e = relationOf(bench, args[0]), x = bench.letter(args[1]), [lo, hi] = args.slice(2).map((a) => toNumber(bench.expr(a)));
        if (!(lo < hi)) throw new CellError('the interval goes from a lower to a higher number');
        const r = nsolve(e, x, lo, hi), value = r.value.map((v) => new Made(num(v.value), null, true));
        return { value: value.length === 1 ? value[0] : value, given: argTex(args[0]), joined: '\\quad\\Rightarrow\\quad', shown: r.value.map((v) => `${toTex(x)} \\approx ${tidy(v.text.length > 12 ? N(num(v.value), 10).text : v.text)}`).join(' \\quad\\text{or}\\quad ') || none, check: r.check, note: r.complete ? '' : 'some of the interval could not be decided' };
    } },
    dsolve: { run(bench, args) {
        wants(args, 2, 6, "dsolve(y'' + y = 0, y(x), y(0) = 1, y'(0) = 0)");
        const of = /^\s*([\p{L}_][\p{L}\p{N}_]*)\s*\(\s*([\p{L}_][\p{L}\p{N}_]*)\s*\)\s*$/u.exec(args[1]);
        if (!of) throw new CellError('the unknown function is written y(x)');
        const x = bench.letter(of[2]), e = bench.read(asText(args[0], new Set([of[1]])), { unknown: [of[1], of[2]] });
        const at = args.slice(2).map((c) => { const m = /^\s*([\p{L}_][\p{L}\p{N}_]*)('*)\s*\(([\s\S]*)\)\s*=\s*([\s\S]+)$/u.exec(c); if (!m || m[1] !== of[1]) throw new CellError(`a condition is written ${of[1]}(0) = 1, not ${c}`); return [m[2].length, bench.expr(m[3]), bench.expr(m[4])]; });
        const r = dsolve(e, undefined, at.length ? { at } : {}), y = `${nameToTex(of[1])}\\left(${toTex(x)}\\right)`;
        if (r.value === null && !r.implicit) return { value: null, shown: '\\text{no solution was found}', given: argTex(args[0]), joined: '\\quad\\Rightarrow\\quad', check: r.check };
        return { value: r.value, given: args.slice(2).length ? `\\begin{cases}${[args[0], ...args.slice(2)].map(argTex).join(' \\\\ ')}\\end{cases}` : argTex(args[0]), joined: '\\quad\\Rightarrow\\quad', shown: r.value ? `${y} = ${toTex(r.value)}` : toTex(r.implicit), check: r.check, note: r.kind || '', steps: () => odeSteps(e, undefined, r) };
    } },
    simplify: form((e) => simplify(e), 'simplify(e)'), expand: form((e) => expand(e), 'expand(e)'), factor: form((e) => factor(e), 'factor(e)'), normal: form((e) => normal(e), 'normal(e)'),
    apart: form((e, x) => apart(e, x || [...symbolsOf(e)][0]), 'apart(e, x)'), collect: form((e, x) => collect(e, x || [...symbolsOf(e)][0]), 'collect(e, x)'),
    N: { run(bench, args) {
        wants(args, 1, 2, 'N(e) or N(e, 30)');
        const e = bench.expr(args[0]), digits = args[1] === undefined ? 15 : toNumber(bench.expr(args[1]));
        if (!isConstant(e)) throw new CellError(`it still has ${[...symbolsOf(e)].join(', ')} in it, so it is no number yet`);
        if (!(digits >= 1 && digits <= 5000)) throw new CellError('from 1 to 5000 digits');
        const r = N(e, digits);
        if (!r) throw new CellError('it has no value');
        return { value: Number.isNaN(r.value) ? e : new Made(num(r.value), null, true), given: argTex(args[0]), joined: '\\approx', shown: tidy(r.text), check: r.sure ? { status: 'proved', how: 'each digit is settled by interval arithmetic' } : { status: 'unchecked', how: 'the digits could not be settled' } };
    } },
    at: { run(bench, args) {
        wants(args, 2, 20, 'at(f, x = 2)');
        const pairs = args.slice(1).map((p) => { const i = p.indexOf('='); if (i < 0) throw new CellError('written at(f, x = 2)'); return [bench.letter(p.slice(0, i)), bench.expr(p.slice(i + 1))]; }), e = bench.expr(args[0]);
        return { value: simplify(e.at(pairs)), given: `\\left.${argTex(args[0])}\\right|_{${pairs.map(([x, v]) => says(x, v)).join(', ')}}`, check: null };
    } },
    matrix: { run(bench, args) {
        const rows = args.length === 1 && listOf(args[0]) ? listOf(args[0]).map((r) => listOf(r)) : [];
        if (!rows.length || !rows.every((r) => r && r.length === rows[0].length)) throw new CellError('written matrix([[a, b], [c, d]]), the rows of one length');
        return { value: matrix(rows.map((r) => r.map((c) => bench.expr(c)))), check: null };
    } },
    det: { run(bench, args) { const A = bench.matrix(args[0]); return { value: A.det(), check: null, steps: () => determinantSteps(A) }; } },
    rref: { run(bench, args) { const A = bench.matrix(args[0]), r = A.rref(); return { value: r.value, check: null, note: r.conditions.length ? `where ${r.conditions.join(', ')} is not 0` : '', steps: () => rrefSteps(A) }; } },
    jordan: { run(bench, args) {
        const A = bench.matrix(args[0]), r = A.jordan();
        return { value: r.J, given: argTex(args[0]), joined: '= P J P^{-1}, \\qquad', shown: r.J ? `J = ${r.J.toTex()}, \\; P = ${r.P.toTex()}` : '\\text{was not found}', note: r.J ? '' : r.check.how, check: r.check, steps: () => jordanSteps(A, r) };
    } },
    svd: { run(bench, args) {
        const A = bench.matrix(args[0]), r = A.svd();
        return { value: r.values, shown: r.U ? `${r.U.toTex()} ${r.S.toTex()} ${r.V.transpose().toTex()}` : '\\text{was not found}', given: argTex(args[0]), note: r.U ? '' : r.check.how, check: r.check, steps: () => svdSteps(A, r) };
    } },
    groebner: { run(bench, args) {
        wants(args, 2, 2, 'groebner([x^2 + y, x y - 1], [x, y])');
        const list = (listOf(args[0]) || []).map((t) => bench.expr(t)), vars = (listOf(args[1]) || []).map((v) => bench.letter(v));
        if (!list.length || !vars.length) throw new CellError('written groebner([x^2 + y, x y - 1], [x, y])');
        const r = groebner(list, vars);
        if (!r) throw new CellError('the basis takes too much work');
        return { value: r.value, given: `\\left\\{${listOf(args[0]).map(argTex).join(', \\; ')}\\right\\}`, joined: '\\;\\longrightarrow\\;', shown: `\\left\\{${r.value.map(toTex).join(', \\; ')}\\right\\}`, check: r.check, steps: () => groebnerSteps(list, vars) };
    } },
    resultant: { run(bench, args) {
        wants(args, 3, 3, 'resultant(f, g, x)');
        const f = bench.expr(args[0]), g = bench.expr(args[1]), x = bench.letter(args[2]);
        return { value: resultant(f, g, x), check: { status: 'proved', how: 'by exact elimination' }, steps: () => resultantSteps(f, g, x) };
    } },
    convert: { run(bench, args) {
        wants(args, 2, 2, 'convert(90 km/h, m/s)');
        const m = /^\s*([\d.]+(?:e[-+]?\d+)?|[\p{L}_]\w*(?=\s))\s*(.*)$/u.exec(args[0]), named = m && /^[\p{L}_]/u.test(m[1]) ? bench.valueOf(m[1]) : null;
        let from, to;
        try { from = named ? quantity(named, m[2]) : quantity(args[0]); to = from.to(args[1]); } catch (error) { throw new CellError(error.message); }
        return { value: to.number, given: from.toTex(), shown: to.toTex(), check: { status: 'proved', how: 'the factors between units are exact' }, steps: () => conversionSteps(from, args[1]) };
    } },
    trace: { run: (bench, args) => ({ value: bench.matrix(args[0]).trace(), check: null }) },
    transpose: { run: (bench, args) => ({ value: bench.matrix(args[0]).transpose(), check: null }) },
    inverse: { run(bench, args) { const A = bench.matrix(args[0]), r = A.inverse(), steps = () => inverseSteps(A); return r.value ? { value: r.value, check: r.check, steps, note: r.conditions.length ? `where ${r.conditions.join(', ')} is not 0` : '' } : { value: null, shown: '\\text{no inverse}', check: r.check, steps }; } },
    times: { run(bench, args) { wants(args, 2, 40, 'times(A, B)'); return { value: args.map((a) => bench.matrix(a)).reduce((a, b) => a.times(b)).simplify(), given: args.map(argTex).join(' \\, '), check: null }; } },
    eigenvalues: { run(bench, args) { const A = bench.matrix(args[0]), r = A.eigen(); return { steps: () => eigenSteps(A), value: r.value.map((v) => v.value), shown: r.value.map((v) => toTex(v.value) + (v.multiplicity > 1 ? `\\;(${v.multiplicity}\\times)` : '')).join(', \\; '), check: r.check }; } },
};
function bounded(bench, args, f, how) {
    wants(args, 4, 4, how);
    const r = f(bench.expr(args[0]), bench.letter(args[1]), bench.expr(args[2]), bench.expr(args[3]));
    return { value: r.value, check: r.check, note: r.found ? '' : 'no closed form was found' };
}
/** The commands, for the help beside a cell. */
export const COMMAND_NAMES = Object.keys(COMMANDS);

// ---- What is shown ----

const tidy = (s) => s.replace(/e(-?\d+)/g, ' \\cdot 10^{$1}').replace(/\*i/g, '\\,i');
const decimal = (e) => { const r = N(e, 6); return r ? tidy(r.text.replace(/(\.\d*?)0+(?=$|e)/, '$1').replace(/\.(?=$|e)/, '')) : ''; };
const squeezed = (s) => s.replace(/\\left|\\right|\\[,;!]|\\cdot|\s|[{}]/g, '');

const RULES = { positive: { positive: true }, negative: { negative: true }, integer: { integer: true }, real: { real: true }, nonzero: { nonzero: true } };
function assume(bench, text, line) {
    for (const part of text.split(',')) {
        const m = /^\s*(\S+)\s*(>=|>|<=|<|!=|\\ge|\\le|\\ne)\s*0\s*$/.exec(part) || /^\s*(\S+)\s+(positive|negative|integer|real|nonzero)\s*$/.exec(part);
        if (!m) throw new CellError('written: assume l > 0, n integer', line);
        const name = asText(m[1], new Set()), rule = RULES[m[2]] || { '>': { positive: true }, '<': { negative: true }, '>=': { nonnegative: true }, '\\ge': { nonnegative: true }, '<=': { nonpositive: true }, '\\le': { nonpositive: true }, '!=': { nonzero: true }, '\\ne': { nonzero: true } }[m[2]];
        bench.known.set(name, sym(name, { ...(bench.known.get(name)?.is || {}), ...rule }));
    }
}

/** The part of a line after the text that was typed: "= exact ≈ number". */
function result(bench, given, bare, value, r) {
    if (r && r.shown !== undefined) return ` ${r.joined || '='} ${r.shown}`;
    if (value === null || value === undefined || /^\s*-?[\d.]+\s*$/.test(given)) return '';
    if (value instanceof Matrix) { const t = value.toTex(); return squeezed(t) === squeezed(given) ? '' : ` = ${t}`; }
    if (Array.isArray(value)) return ` = ${value.map((v) => toTex(v instanceof Made ? v.expr : v)).join(', \\; ')}`;
    const e = value instanceof Made ? value.expr : ex(value), t = toTex(e) + (r?.constant ? ' + C' : ''), join = r?.joined || '=';
    const constant = e.k !== 'rel' && isConstant(e) && e.k !== 'fn' || (e.k === 'fn' && isConstant(e) && FUNCTIONS.has(e.name)), number = bench.approx !== null && isConstant(e) ? tidy(Number(bench.approx.toPrecision(10)).toString()) : constant && !isInt(e) ? decimal(e) : '';
    let s = '';
    // A fraction of numbers that nobody reads says nothing beside its value.
    const exact = !(number && (bench.loose || /\d{10}/.test(t))) && t.length < 600 && (!r && bare === e && !constant ? false : squeezed(t) !== squeezed(given));
    if (exact) s += ` ${join} ${t}`;
    if (number && squeezed(number) !== squeezed(given) && !(e.k === 'num' && squeezed(t) === squeezed(number))) s += ` \\approx ${number}`;
    return s || (t.length >= 600 ? ` ${join} \\text{(too long to show)}` : '');
}

/** One statement, worked out: `{ item, name, value }`. */
function perform(bench, s) {
    bench.checks = []; bench.approx = null; bench.loose = false;
    const functions = bench.functions(), typed = isTex(s.body), inner = new Bench(bench.values);
    inner.known = new Map(bench.known);
    if (s.params) for (const p of s.params) inner.values.delete(p);   // a parameter is itself, whatever else has its name
    const text = callOf(s.body) && COMMANDS[callOf(s.body).name] ? s.body : asText(s.body, functions), c = callOf(text), command = c && COMMANDS[ALIAS[c.name] || c.name];
    let given = typed && !(callOf(s.body) && command) ? s.body : textToTex(bodyText(s.body, functions)), value, check = null, note = '', steps = null, r = null, bare = null;
    if (command) {
        const args = ALIAS[c.name] && c.args.length === 3 && c.name === 'D' && c.args[2] === '1' ? c.args.slice(0, 2) : c.args;
        if (c.name === 'limit' && args.length === 4) args[3] = /^-/.test(args[3]) ? '-' : '+';
        r = command.run(inner, args);
        ({ value, check = null, note = '' } = r);
        if (r.given !== undefined && !(typed && !callOf(s.body))) given = r.given;
        check = inner.checks.length ? weakest([...inner.checks, ...(check ? [check] : [])]) : check;
        if (s.steps) { if (!r.steps) throw new CellError(`there are no steps for ${c.name}`, s.line); steps = r.steps(); if (!steps) note = note || 'there are no steps to show'; }
        if (value instanceof Made && value.loose) inner.loose = true;
    } else {
        if (s.steps) throw new CellError('steps are shown for a command, such as diff, integrate, limit, solve or det', s.line);
        const e = inner.read(text), worked = inner.work(e);
        try { bare = new Bench([]).read(text); } catch { bare = null; }
        if (e === TRUE || e === FALSE || e.k === 'rel') {
            value = s.name ? e : null;
            if (!s.name || e === TRUE) check = truth(worked, bare);
        } else {
            const constant = isConstant(worked), short = s.name && !constant && worked === e ? worked : simplify(worked);
            value = short;
            check = inner.checks.length ? weakest(inner.checks) : short !== worked && !constant ? verdict(isZero(sub(short, worked)), 'the shortened form') : null;
            if (check && !inner.checks.length && check.status === 'proved' && s.name) check = null;
        }
    }
    let kept = value;
    if (s.name) {
        if (value === null || value === undefined) throw new CellError(`there is nothing to call ${s.name}: ${note || 'no value was found'}`, s.line);
        if (s.params) {
            if (!(value.k || value instanceof Made)) throw new CellError(`${s.name}(${s.params.join(', ')}) needs an expression`, s.line);
            kept = new Made(value instanceof Made ? value.expr : value, s.params.map((p) => inner.symbol(p)), inner.loose);
        } else if (value.k) kept = new Made(value, null, inner.loose);
        else if (Array.isArray(value)) kept = value.map((v) => (v && v.k ? new Made(v, null, inner.loose) : v));
    }
    const tex = `${s.name ? `${s.left} := ` : ''}${given}${value === null && !r ? '' : result(inner, given, bare, value, r)}`;
    return { name: s.name, value: kept, item: { tex, check, note, steps, line: s.line, text: value === null || value === undefined ? '' : Array.isArray(value) ? value.join(', ') : String(value) } };
}

/** Whether a relation holds: said for an equation that does for every value, and for one without letters. */
function truth(e, bare) {
    if (e === TRUE) return { status: 'proved', how: 'both sides are the same' };
    if (e === FALSE) return { status: 'refuted', how: 'the two sides differ' };
    if (e.k !== 'rel' || e.name !== '=') return null;
    const z = isZero(sub(e.args[0], e.args[1]));
    if (z.zero) return verdict(z, 'for every value the letters may have');
    return z.zero === false && (isConstant(e) || (bare && isConstant(bare))) ? { status: 'refuted', how: 'the two sides differ' } : null;
}

/**
 * Runs a cell: `{ values: Map, items }`. An item is `{ tex, check, note, steps, text }`; a line that
 * fails is a CellError with its line, and the lines before it are on the error as `items`.
 */
export function runMath(source, scope) {
    const bench = new Bench(scope), items = [], values = new Map(), list = [];
    try {
        for (const s of statements(source)) list.push(readStatement(s));
        for (const [i, s] of list.entries()) {
            try {
                if (s.kind === 'assume') { assume(bench, s.body, s.line); continue; }
                const words = new Set(wordsOf(bodyText(s.body, bench.functions()))), late = list.slice(i).find((t) => t.name && t !== s && words.has(t.name) && !bench.values.has(t.name));
                if (late) throw new CellError(`${late.name} is given its value further down, on line ${late.line}`, s.line);
                if (s.name && words.has(s.name) && !(s.params || []).includes(s.name) && callOf(s.body)?.name !== 'dsolve') throw new CellError(`${s.name} is given a value by itself`, s.line);
                if (s.name && values.has(s.name)) throw new CellError(`${s.name} already has a value in this cell`, s.line);
                const { name, value, item } = perform(bench, s);
                if (name) { bench.values.set(name, value); values.set(name, value); }
                items.push(item);
            } catch (error) {
                if (error instanceof CellError) { if (!error.line) error.line = s.line; throw error; }
                throw new CellError(reasonOf(error), s.line, error instanceof ParseError && !isTex(s.body) ? error.column : 0);
            }
        }
    } catch (error) { error.items = items; throw error; }
    return { values, items };
}

// ---- To JavaScript ----

/**
 * A value of mathematics as JavaScript has it: a number, a function of numbers (with `expr`
 * and `tex`), an expression while letters are left in it, a list of these.
 */
export function forScript(v) {
    if (Array.isArray(v)) return v.map(forScript);
    if (!(v instanceof Made)) return v;
    if (v.params) {
        const f = compile(v.expr, v.params);
        return Object.assign((...x) => f(...x.map(Number)), { expr: v.expr, tex: toTex(v.expr), source: f.source });
    }
    const e = v.expr;
    if (e === TRUE || e === FALSE) return e === TRUE;
    if (e.k === 'rel' || !isConstant(e)) return e;
    const x = toNumber(e);
    return Number.isNaN(x) ? e : x;
}
