// bindings.js — the names under which C++ gives functions to a script: `cls.rawMethod("fillText", 4, [](...) {...})`,
// `b.def("hvp", 4, js_tapeHvp)`, `.prop<&Cell::widthGet, &Cell::widthSet>("lineWidth")`.
//
// A test in JavaScript calls no function of C++ that a reader of either could follow. The name in the
// quotes is what joins them.

import { folderOf } from '/lib/diagram/from-code/sources.js';
import { isCpp } from './change.js';

const GIVES = /(?:[.>]\s*(rawFn|rawProp|rawMethod|fn|prop|method|staticMethod|def|getter|setter|accessor|field|ctor|func|function|value|constant|global|set)\s*(<(?:[^<>;{}]|<[^<>;{}]*>)*>)?|\b(\w*(?:[Bb]ind|[Rr]egister|[Dd]efine|[Mm]ethod|setFn|[Ff]unction)\w*))\(\s*(?:[\w.*&>-]+\s*,\s*)?"([A-Za-z_$][\w$]*)"/g;

/** The place after the bracket that closes the one at `i`; strings and comments have none. */
function closed(text, i) {
    for (let deep = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '"') { for (i++; i < text.length && text[i] !== '"' && text[i] !== '\n'; i++) if (text[i] === '\\') i++; } else if (c === "'" && /^'(?:\\.[^']*|[^\\'])'/.test(text.slice(i, i + 8))) i = text.indexOf("'", i + (text[i + 1] === '\\' ? 3 : 2)); else if (c === '/' && text[i + 1] === '/') i = (text.indexOf('\n', i) + 1 || text.length) - 1; else if (c === '/' && text[i + 1] === '*') i = (text.indexOf('*/', i + 2) + 1 || text.length - 1); else if (c === '(') deep++; else if (c === ')' && !--deep) return i + 1;
    }
    return text.length;
}

/** What a file gives to scripts: [{ name, line, end, plain, refs }], from line to line; `plain` for a mere field, `refs` the names of functions it is given. */
export function bindingsOf(text) {
    const out = [];
    let line = 1, at = 0;
    const to = (i) => { for (; at < i; at++) if (text[at] === '\n') line++; return line; };
    GIVES.lastIndex = 0;
    for (let m; (m = GIVES.exec(text));) {
        const open = m.index + m[0].lastIndexOf('(', m[0].lastIndexOf('"') - m[4].length - 1), stop = closed(text, open), first = to(m.index), body = text.slice(open, stop);
        let end = first;
        for (const c of body) if (c === '\n') end++;
        // A function that is written elsewhere is named in a short row.
        const refs = `${m[2] || ''}${body.length < 400 && !body.includes('{') ? body.slice(body.indexOf('"', body.indexOf('"') + 1) + 1) : ''}`.match(/[A-Za-z_]\w*(?:::\w+)*/g) || [];
        out.push({ name: m[4], line: first, end, plain: m[1] === 'set' || m[1] === 'value' || m[1] === 'constant', refs: refs.map((r) => r.split('::').slice(-2).join('.')) });
    }
    return out;
}

export class Bindings {
    constructor(src) { this.src = src; }
    of(path) { return isCpp(path) ? this.src.keep('bindings', path, () => { const t = this.src.text(path); return t.includes('"') ? bindingsOf(t) : []; }) : []; }
    /** The names a line of a file is under: what is written there runs when a script calls one of them. */
    at(path, line) {
        const all = this.of(path).filter((b) => b.line <= line && line <= b.end), real = all.filter((b) => !b.plain);
        return [...new Set((real.length ? real : all.filter((b) => b.end > b.line)).map((b) => b.name))];
    }
    /** The names a function has been given under in the files beside its own. */
    given(s) {
        const dir = folderOf(s.file), all = this.src.keep('given', dir, () => { const out = new Map(); for (const p of this.src.paths) if (folderOf(p) === dir) for (const b of this.of(p)) if (!b.plain) for (const r of b.refs) for (const k of new Set([r, r.split('.').pop()])) { if (!out.has(k)) out.set(k, new Map()); out.get(k).set(b.name, r); } return out; });
        // Of a method the class is asked for too, where the row says it.
        const got = all.get(s.of ? `${s.of.split('::').pop()}.${s.name}` : s.name);
        return got ? [...got.keys()] : [];
    }
}
