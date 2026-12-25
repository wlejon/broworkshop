// lib/model/logic/format.js — the text $display and its like print.

import { fail } from "../errors.js";
import { digits, grouped, mask } from "./bits.js";

function show(x, kind, plain) {
    const { a, b } = x.v;
    if (kind === 'b') { const s = digits(x.v, x.w); return plain ? s.replace(/^0+(?=.)/, '') : s; }
    if (kind === 'h' || kind === 'x' || kind === 'o') { const s = grouped(x.v, x.w, kind === 'o' ? 3 : 4); return plain ? s.replace(/^0+(?=.)/, '') : s; }
    if (kind === 'c') return String.fromCharCode(Number(a & 255n));
    if (kind === 's') { let s = ''; for (let v = a; v; v >>= 8n) s = String.fromCharCode(Number(v & 255n)) + s; return s; }
    const all = b === mask(x.w), s = b ? (all && a === b ? 'x' : all && a === 0n ? 'z' : 'X') : String(x.s ? BigInt.asIntN(x.w, a) : a);
    return plain ? s : s.padStart(String(mask(x.w)).length + (x.s ? 1 : 0));
}

/**
 * `args` are { text } or { v: { a, b }, w, s }. Read in a text: %d %b %h %x %o
 * %c %s %t %m %%, with a width or a 0 for no padding; a value that no text asks
 * for is shown in decimal.
 */
export function formatted(args, scope, time) {
    let out = '';
    for (let k = 0; k < args.length; k++) {
        const x = args[k];
        if (x.text === undefined) { out += show(x, 'd', false); continue; }
        out += x.text.replace(/%(0?)(\d*)([a-zA-Z%])/g, (all, zero, width, c) => {
            const kind = c.toLowerCase();
            if (kind === '%') return '%';
            if (kind === 'm') return scope.name || scope.module;
            if (!'dbhxocst'.includes(kind)) return all;
            const v = args[++k];
            if (!v) return fail('input', `"${x.text}" wants more values than it is given`, { time });
            const s = v.text !== undefined ? v.text : kind === 't' ? show(v, 'd', true) : show(v, kind, zero === '0' || width !== '');
            return width ? s.padStart(Number(width), zero ? '0' : ' ') : s;
        });
    }
    return out;
}
