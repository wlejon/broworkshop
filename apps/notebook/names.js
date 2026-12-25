// names.js: which names a piece of JavaScript makes, and which it takes from outside.
//
// The cells of a notebook are joined by these. The code is cut into tokens and gone
// through once with the scopes that matter: blocks, functions and their parameters,
// classes, patterns. It is no parser: what is wrong with the code is said by the
// engine when it is run.

const KEYWORDS = new Set(`await break case catch class const continue debugger default delete do else enum export extends false finally for function if import in
    instanceof let new null of return static super switch this throw true try typeof var void while with yield async get set undefined arguments`.split(/\s+/));
// Words that are names wherever they do not do their work.
const SOFT = new Set(['of', 'async', 'get', 'set', 'static']);
const ENDS = new Set(['this', 'super', 'null', 'true', 'false', 'undefined', 'arguments', 'break', 'continue', 'return', 'debugger']);
const OPS = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>'];
const SETS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '>>>=', '&=', '|=', '^=', '&&=', '||=', '??=', '++', '--']);

/** Tokens `{ t: 'name'|'num'|'str'|'re'|'op', v, at, end, nl }`; `nl`: a line ends before it. */
export function tokens(code) {
    const out = [], open = [];
    let at = 0, nl = false;
    const put = (t, end) => { out.push({ t, v: code.slice(at, end), at, end, nl }); at = end; nl = false; };
    const template = () => {   // from a backtick, or from the } that ends a part, to the next ${ or the end
        let i = at + 1;
        while (i < code.length && code[i] !== '`' && !(code[i] === '$' && code[i + 1] === '{')) i += code[i] === '\\' ? 2 : 1;
        if (code[i] === '$') { put('str', i); put('op', i + 2); open.push('${'); } else put('str', Math.min(code.length, i + 1));
    };
    while (at < code.length) {
        const c = code[at], last = out[out.length - 1];
        if (c === '\n') { nl = true; at++; continue; }
        if (/\s/.test(c)) { at++; continue; }
        if (c === '/' && code[at + 1] === '/') { const e = code.indexOf('\n', at); at = e < 0 ? code.length : e; continue; }
        if (c === '/' && code[at + 1] === '*') { const e = code.indexOf('*/', at + 2), end = e < 0 ? code.length : e + 2; if (code.slice(at, end).includes('\n')) nl = true; at = end; continue; }
        if (c === '`') { template(); continue; }
        if (c === '"' || c === "'") { let i = at + 1; while (i < code.length && code[i] !== c && code[i] !== '\n') i += code[i] === '\\' ? 2 : 1; put('str', Math.min(code.length, i + 1)); continue; }
        const number = /^(?:0[xXbBoO][\da-fA-F_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][-+]?\d+)?n?)/.exec(code.slice(at, at + 64));
        if (number) { put('num', at + number[0].length); continue; }
        const word = /^#?[\p{L}_$][\p{L}\p{N}_$\u200c\u200d]*/u.exec(code.slice(at, at + 200));
        if (word) { put(word[0][0] === '#' ? 'str' : 'name', at + word[0].length); continue; }
        if (c === '/' && !(last && (last.t === 'num' || last.t === 'str' || last.t === 're' || (last.t === 'name' && (!KEYWORDS.has(last.v) || ENDS.has(last.v))) || last.v === ')' || last.v === ']' || last.v === '}'))) {
            let i = at + 1, set = false;
            while (i < code.length && code[i] !== '\n' && (set || code[i] !== '/')) { if (code[i] === '[') set = true; else if (code[i] === ']') set = false; i += code[i] === '\\' ? 2 : 1; }
            i++;
            while (/[a-z]/.test(code[i] || '')) i++;
            put('re', Math.min(code.length, i));
            continue;
        }
        if (c === '}' && open[open.length - 1] === '${') { open.pop(); out.push({ t: 'op', v: '}', at, end: at + 1, nl }); nl = false; template(); continue; }
        if (c === '{') open.push('{'); else if (c === '}') open.pop();
        put('op', at + (OPS.find((o) => code.startsWith(o, at)) || c).length);
    }
    return out;
}

const word = (k) => k && k.t === 'name' && KEYWORDS.has(k.v) && !SOFT.has(k.v);
const canEnd = (k) => k && (k.t !== 'op' ? !word(k) || ENDS.has(k.v) : [')', ']', '}', '++', '--'].includes(k.v));
const goesOn = (k) => (k.t === 'op' ? !['!', '~', '++', '--', '...'].includes(k.v) : k.t === 'str' ? k.v[0] === '`' || k.v[0] === '}' : k.t === 'name' && ['in', 'instanceof', 'else', 'catch', 'finally'].includes(k.v));

/**
 * `{ defines, uses, sets, last }` of a cell's code: the names its top level makes, those it takes from
 * outside, those of them it puts a new value to, and where its last statement is: `{ at, end, value, first }`,
 * `value` when it is an expression.
 */
export function namesIn(code) {
    const list = tokens(code), n = list.length, starts = [], glued = new Set(), uses = [];
    let p = 0;
    const top = { names: new Set(), up: null, whole: true };
    let scope = top;
    const v = (k = p) => (k < n ? list[k].v : ''), op = (s, k = p) => k < n && list[k].t === 'op' && list[k].v === s;
    const plain = (k = p) => k < n && list[k].t === 'name' && !word(list[k]);
    const within = (f, whole = false) => { scope = { names: new Set(), up: scope, whole }; try { f(); } finally { scope = scope.up; } };
    const declare = (name, far = false) => { let s = scope; while (far && !s.whole) s = s.up; s.names.add(name); };
    const breaks = (k) => k > 0 && k < n && list[k].nl && !glued.has(k) && canEnd(list[k - 1]) && !goesOn(list[k]);
    const matching = (k) => { let d = 0; for (; k < n; k++) if (list[k].t === 'op') { if ('([{'.includes(list[k].v) || list[k].v === '${') d++; else if (')]}'.includes(list[k].v) && !--d) return k; } return n; };

    /** On until one of `stops` at this level, or where a statement ends when `lines`. */
    const until = (stops, lines = false) => {
        let asked = 0;
        for (let first = true; p < n; first = false) {
            if (list[p].t === 'op') {
                if (list[p].v === ':' && asked) { asked--; p++; continue; }
                if (stops.includes(list[p].v) || ')]}'.includes(list[p].v)) return;
                if (list[p].v === '?') asked++;
            }
            if (lines && !first && breaks(p)) return;
            step();
        }
    };
    const group = () => { p++; while (p < n && !(list[p].t === 'op' && ')]}'.includes(list[p].v))) step(); p++; };
    const body = () => { if (op('{')) group(); };

    const pattern = (far) => {
        if (op('...')) p++;
        if (op('{')) {
            for (p++; p < n && !op('}');) {
                if (op('...')) pattern(far);
                else {
                    if (op('[')) group(); else if (op(':', p + 1)) p++; else { if (list[p].t === 'name') declare(v(), far); p++; }
                    if (op(':')) { p++; pattern(far); }
                }
                if (op('=')) { p++; until([',']); }
                if (op(',')) p++; else if (!op('}')) p++;
            }
            p++;
        } else if (op('[')) {
            for (p++; p < n && !op(']');) { if (op(',')) { p++; continue; } pattern(far); if (op('=')) { p++; until([',']); } }
            p++;
        } else { if (plain()) declare(v(), far); p++; }
    };
    const parameters = () => {
        for (p++; p < n && !op(')');) { pattern(false); if (op('=')) { p++; until([',']); } if (op(',')) p++; else if (!op(')')) p++; }
        p++;
    };
    const arrow = () => within(() => {
        if (op('(')) parameters(); else { declare(v()); p++; }
        p++;   // =>
        if (op('{')) body(); else until([',', ';', ':'], true);
    }, true);
    const declaration = () => {
        const far = v() === 'var';
        for (p++; p < n;) {
            pattern(far);
            if (op('=')) { p++; until([',', ';'], true); }
            if (op(',')) p++; else break;
        }
    };
    const members = () => {   // of a class
        for (p++; p < n && !op('}');) {
            while (p < n && (['static', 'get', 'set', 'async'].includes(v()) || op('*')) && !op('(', p + 1) && !op('=', p + 1) && !op(';', p + 1)) p++;
            if (op('{')) { within(body, true); continue; }
            if (op('[')) group(); else p++;
            if (op('(')) within(() => { parameters(); body(); }, true);
            else if (op('=')) { p++; until([';'], true); }
            if (op(';')) p++;
        }
        p++;
    };
    const step = () => {
        const k = list[p], before = list[p - 1];
        if (k.t === 'op') {
            if (k.v === '(' && op('=>', matching(p) + 1)) return arrow();
            if (k.v === '{') return within(group);
            if (k.v === '(' || k.v === '[' || k.v === '${') return group();
            p++;
            return undefined;
        }
        if (k.t !== 'name') { p++; return undefined; }
        const member = before && before.t === 'op' && (before.v === '.' || before.v === '?.');
        if (member) { p++; return undefined; }
        if (op('=>', p + 1)) return arrow();
        switch (k.v) {
        case 'const': case 'let': case 'var': return declaration();
        case 'function': {
            const own = !before || before.v === ';' || before.v === '{' || before.v === '}' || before.v === 'async' || k.nl;
            p++;
            if (op('*')) p++;
            const named = plain() ? v() : '';
            if (named) { if (own) declare(named); p++; }
            return within(() => { if (named && !own) declare(named); if (op('(')) parameters(); body(); }, true);
        }
        case 'class': {
            p++;
            if (plain()) { declare(v()); p++; }
            if (v() === 'extends') { p++; while (p < n && !op('{')) step(); }
            return members();
        }
        case 'for': return within(() => {
            p++;
            if (v() === 'await') p++;
            if (op('(')) group();
            glued.add(p);
            if (op('{')) step(); else until([';'], true);
        });
        case 'if': case 'while': case 'switch': case 'with': p++; if (op('(')) group(); glued.add(p); return undefined;
        case 'catch': return within(() => { p++; if (op('(')) parameters(); body(); });
        default:
        }
        if (KEYWORDS.has(k.v) && !(SOFT.has(k.v) && !plain(p + 1) && !['function', '('].includes(v(p + 1)))) { p++; return undefined; }
        const inBraces = before && before.t === 'op' && (before.v === '{' || before.v === ',' || before.v === '}');
        if (inBraces && op(':', p + 1)) { p++; return undefined; }   // a key
        if (op('(', p + 1)) {   // a method of an object: name(...) { ... }
            const after = matching(p + 1) + 1;
            if (op('{', after) && !list[after].nl) { p++; return within(() => { parameters(); body(); }, true); }
        }
        uses.push({ name: k.v, scope, at: k.at, set: SETS.has(v(p + 1)) || (before && (before.v === '++' || before.v === '--')) });
        p++;
        return undefined;
    };

    while (p < n) {
        if (p === 0 || breaks(p) || (op(';', p - 1) && !op(';'))) starts.push(p);
        step();
    }
    const outside = (u) => { for (let s = u.scope; s; s = s.up) if (s.names.has(u.name)) return false; return true; };
    const taken = uses.filter(outside);
    return { defines: [...top.names], uses: [...new Set(taken.map((u) => u.name))], sets: [...new Set(taken.filter((u) => u.set).map((u) => u.name))], last: lastOf(list, starts) };
}

const NO_VALUE = new Set(['const', 'let', 'var', 'function', 'class', 'if', 'for', 'while', 'do', 'switch', 'try', 'throw', 'break', 'continue', 'import', 'export', 'debugger', 'else', 'catch', 'finally']);
function lastOf(list, starts) {
    let end = list.length - 1;
    while (end >= 0 && list[end].v === ';') end--;
    const s = [...starts].reverse().find((k) => k <= end);
    if (s === undefined) return null;
    const first = list[s], back = first.v === 'return', from = back ? list[s + 1] : first;
    if (back && s + 1 > end) return { at: first.at, end: list[end].end, value: false, first: 'return' };
    const statement = !back && (NO_VALUE.has(first.v) || first.v === '{' || (first.v === 'async' && list[s + 1]?.v === 'function'));
    return { at: first.at, from: from.at, end: list[end].end, value: !statement, first: first.v };
}

/** Lines `import ... from '...'` as what a function can hold: the same names from `use('...')`, on the same lines. */
export function withoutImports(code) {
    return code.replace(/^([ \t]*)import\s+(\{[^}]*\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s+(['"])([^'"\n]+)\3[ \t]*;?/gm, (_, pad, what, q, path) => {
        const names = what[0] === '{' ? what.replace(/\s+as\s+/g, ': ') : what[0] === '*' ? what.replace(/^\*\s+as\s+/, '') : `{ default: ${what} }`;
        return `${pad}const ${names} = await use(${q}${path}${q});`;
    });
}
