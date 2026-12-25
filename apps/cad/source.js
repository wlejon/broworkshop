// source.js — what the text of a program says: its calls, where their arguments are,
// and which number a dimension comes from. Nothing here runs the program.

const WORD = /[A-Za-z0-9_$\u0080-\uffff]/;
/** The calls that are followed: what makes a solid or an outline, or does something to one. */
export const FOLLOWED = new Set(['box', 'cylinder', 'cone', 'sphere', 'torus', 'extrude', 'revolve', 'sweep', 'loft', 'union', 'rect', 'circle', 'regular', 'slot', 'polygon',
    'add', 'subtract', 'intersect', 'move', 'rotate', 'scale', 'mirror', 'fillet', 'chamfer', 'shell', 'offsetFaces', 'draft', 'hole', 'thread', 'linearPattern', 'circularPattern', 'with', 'named', 'tag', 'split', 'section', 'lumps', 'read',
    'base', 'flange', 'hem', 'cut']);

/** Tokens: { t: 'num' | 'id' | 'str' | 'p', from, to, text }, comments and space left out. */
export function tokens(code) {
    const out = [], n = code.length;
    const add = (t, from, to) => out.push({ t, from, to, text: code.slice(from, to) });
    let i = 0;
    while (i < n) {
        const c = code[i], from = i;
        if (/\s/.test(c)) { i++; continue; }
        if (c === '/' && code[i + 1] === '/') { while (i < n && code[i] !== '\n') i++; continue; }
        if (c === '/' && code[i + 1] === '*') { const e = code.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
        if (c === '"' || c === "'") {
            for (i++; i < n && code[i] !== c && code[i] !== '\n'; i++) if (code[i] === '\\') i++;
            add('str', from, ++i);
            continue;
        }
        if (c === '`') {
            let deep = 0;
            for (i++; i < n; i++) {
                if (code[i] === '\\') i++;
                else if (!deep && code[i] === '`') break;
                else if (code[i] === '$' && code[i + 1] === '{') { deep++; i++; }
                else if (deep && code[i] === '{') deep++;
                else if (deep && code[i] === '}') deep--;
            }
            add('str', from, ++i);
            continue;
        }
        if (/\d/.test(c) || (c === '.' && /\d/.test(code[i + 1] || ''))) {
            i += /^(0[xXbBoO][\da-fA-F_]+|[\d_]*\.?[\d_]*(?:[eE][+-]?\d+)?)/.exec(code.slice(i, i + 80))[0].length;
            add('num', from, i);
            continue;
        }
        if (WORD.test(c)) { while (i < n && WORD.test(code[i])) i++; add('id', from, i); continue; }
        if (c === '/') {
            // A pattern where a value may begin, else a division.
            const last = out[out.length - 1];
            if (!last || (last.t === 'p' && !/^[)\]}]$/.test(last.text)) || (last.t === 'id' && /^(return|typeof|case|in|of)$/.test(last.text))) {
                let set = false;
                for (i++; i < n && code[i] !== '\n' && (set || code[i] !== '/'); i++) {
                    if (code[i] === '\\') i++;
                    else if (code[i] === '[') set = true;
                    else if (code[i] === ']') set = false;
                }
                for (i++; i < n && /[a-z]/.test(code[i]); i++);
                add('str', from, i);
                continue;
            }
        }
        add('p', from, ++i);
    }
    return out;
}

const OPEN = { '(': ')', '[': ']', '{': '}' };
const isP = (k, text) => !!k && k.t === 'p' && k.text === text;

// The token that closes the bracket at `i`, or -1.
function closing(list, i) {
    const wait = [];
    for (let k = i; k < list.length; k++) {
        const { t, text } = list[k];
        if (t !== 'p') continue;
        if (OPEN[text]) wait.push(OPEN[text]);
        else if (/^[)\]}]$/.test(text) && (wait.pop() !== text || !wait.length)) return wait.length ? -1 : k;
    }
    return -1;
}

// The stretches of tokens between commas from `a` up to `b`.
function parts(list, a, b) {
    const out = [];
    let from = a;
    for (let k = a; k < b; k++) {
        const { t, text } = list[k];
        if (t !== 'p') continue;
        if (OPEN[text]) { const e = closing(list, k); if (e < 0 || e > b) break; k = e; } else if (text === ',') { out.push([from, k]); from = k + 1; }
    }
    if (from < b) out.push([from, b]);
    return out;
}

/**
 * The calls of a program that are followed, in the order they stand:
 * { name, line (from 0), from, to, open, close, args: [[first, end]] of tokens }.
 */
export function calls(code, list = tokens(code)) {
    const starts = [0];
    for (let i = code.indexOf('\n'); i >= 0; i = code.indexOf('\n', i + 1)) starts.push(i + 1);
    const lineOf = (pos) => { let a = 0, b = starts.length; while (b - a > 1) { const m = (a + b) >> 1; if (starts[m] <= pos) a = m; else b = m; } return a; };
    const out = [];
    for (let i = 1; i + 1 < list.length; i++) {
        if (list[i].t !== 'id' || !FOLLOWED.has(list[i].text) || !isP(list[i - 1], '.') || !isP(list[i + 1], '(')) continue;
        const e = closing(list, i + 1);
        if (e < 0) continue;
        out.push({ name: list[i].text, line: lineOf(list[i].from), from: list[i].from, to: list[e].to, open: list[i + 1].to, close: list[e].from, args: parts(list, i + 2, e) });
    }
    return out;
}

/** The program with every followed call saying which one it is, just before it is made: f(...__in(3, [a, b])). */
export function instrumented(code, found = calls(code)) {
    const put = found.flatMap((c, i) => [[c.open, `...__in(${i}, [`], [c.close, '])']]).sort((a, b) => a[0] - b[0]);
    let out = '', at = 0;
    for (const [pos, text] of put) { out += code.slice(at, pos) + text; at = pos; }
    return out + code.slice(at);
}

// ── Numbers ─────────────────────────────────────────────────────────────────

/** The tokens of a property of an object that is written out, or of an element of an array; null when it is not. */
export function inside(list, range, key) {
    if (!range) return null;
    const [a, b] = range;
    if (typeof key === 'number') {
        if (!isP(list[a], '[') || closing(list, a) !== b - 1) return null;
        return parts(list, a + 1, b - 1)[key] || null;
    }
    if (!isP(list[a], '{') || closing(list, a) !== b - 1) return null;
    for (const [f, t] of parts(list, a + 1, b - 1)) {
        if (list[f].text !== key && list[f].text.slice(1, -1) !== key) continue;
        if (isP(list[f + 1], ':')) return [f + 2, t];
        if (t === f + 1) return [f, t];   // { radius }
    }
    return null;
}

// Where a name gets its number: `name = 12` after const, let or a comma, or `name: 12`.
function given(list, name, property) {
    for (let i = 1; i + 2 < list.length; i++) {
        if (list[i].t !== 'id' || list[i].text !== name) continue;
        const before = list[i - 1], neg = isP(list[i + 2], '-'), k = i + (neg ? 3 : 2), number = list[k], after = list[k + 1];
        if (!number || number.t !== 'num') continue;
        const ends = !after || after.t === 'id' || (after.t === 'p' && /^[,;)}]$/.test(after.text));
        if (!ends) continue;
        if (property ? isP(list[i + 1], ':') && (isP(before, '{') || isP(before, ',')) : isP(list[i + 1], '=') && (/^(const|let|var)$/.test(before.text) || isP(before, ','))) return { from: neg ? list[k - 1].from : number.from, to: number.to };
    }
    return null;
}

/**
 * The one number in the text that an argument comes from, and how: the argument is
 * k * number + c. It may be written there, or in the constant or the parameter that
 * is named there, with one sum or product about it. Null for anything else.
 */
export function lever(code, list, range) {
    if (!range) return null;
    let s = list.slice(range[0], range[1]), k = 1, c = 0;
    while (s.length > 2 && isP(s[0], '(') && closing(s, 0) === s.length - 1) s = s.slice(1, -1);
    if (isP(s[0], '-') && s[1] && s[1].t !== 'num') { k = -1; s = s.slice(1); }
    // One operand: { len tokens, from, to } of the number behind it.
    const operand = (at) => {
        const a = s[at];
        if (!a) return null;
        if (a.t === 'num') return { size: 1, plain: Number(a.text.replace(/_/g, '')), from: a.from, to: a.to };
        if (isP(a, '-') && s[at + 1] && s[at + 1].t === 'num') return { size: 2, plain: -Number(s[at + 1].text.replace(/_/g, '')), from: a.from, to: s[at + 1].to };
        if (a.t !== 'id') return null;
        const member = isP(s[at + 1], '.') && s[at + 2] && s[at + 2].t === 'id';
        const g = given(list, member ? s[at + 2].text : a.text, member);
        return g && { size: member ? 3 : 1, ...g };
    };
    const a = operand(0);
    if (!a) return null;
    if (s.length > a.size) {
        const op = s[a.size], b = operand(a.size + 1);
        if (!op || op.t !== 'p' || !b || a.size + 1 + b.size !== s.length) return null;
        // The name is what is changed, and the number beside it stays.
        const nameFirst = a.plain === undefined || b.plain !== undefined;
        if (a.plain === undefined && b.plain === undefined) return null;
        const it = nameFirst ? a : b, n = nameFirst ? b.plain : a.plain;
        if (op.text === '*') k *= n;
        else if (op.text === '/' && nameFirst) k /= n;
        else if (op.text === '+') c = k * n;
        else if (op.text === '-') { if (nameFirst) c = -k * n; else { c = k * n; k = -k; } }
        else return null;
        if (!Number.isFinite(k) || !k) return null;
        return { from: it.from, to: it.to, k, c };
    }
    return { from: a.from, to: a.to, k, c };
}

/** A number as a program has it: no more digits than its step needs. */
export function written(value, step) {
    const digits = Math.min(6, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
    const v = Math.round(value / step) * step;
    return String(+v.toFixed(digits) || 0);
}
