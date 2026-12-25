// lib/algebra/tex/index.js: TeX mathematics to MathML that bro lays out itself.
//
//   texToMathML('\\frac{1}{2}').mathml
//   texToMathML(text, { display: true, macros: { R: '\\mathbb{R}' }, recover: true })

import { Parser } from './parser.js';
import { macrosFrom } from './reader.js';
import { el, escape, leaf, write } from './tree.js';

export { TexError, macrosFrom } from './reader.js';

/** TeX between $ $, $$ $$, \( \) or \[ \] without them, and whether they ask for display style. */
function bare(source) {
    const m = /^(\s*)(\$\$|\\\[|\$|\\\()([\s\S]*?)(\$\$|\\\]|\$|\\\))\s*$/.exec(source), closing = { $$: '$$', $: '$', '\\[': '\\]', '\\(': '\\)' };
    if (!m || closing[m[2]] !== m[4]) return null;
    // Blanks for what is taken away: places in the text stay what they are.
    return { text: m[1] + ' '.repeat(m[2].length) + m[3], display: m[2] === '$$' || m[2] === '\\[' };
}

/**
 * Read TeX mathematics. Without `recover` the first thing that cannot be read throws a TexError, which
 * says where; with it the rest is read all the same, an merror stands in its place, and
 * `errors` lists them.
 * @param {string} source
 * @param {{ display?: boolean, macros?: Object|Map, recover?: boolean, annotate?: boolean }} [options]
 *   macros: { R: '\\mathbb{R}', norm: ['\\lVert #1\\rVert', 1] }, or a Map from macrosFrom(), which keeps
 *   what \newcommand and \def add from one text to the next; annotate: the TeX kept inside
 * @returns {{ mathml: string, ok: boolean, errors: TexError[], macros: Map }}
 */
export function texToMathML(source, { display, macros, recover = false, annotate = false } = {}) {
    source = String(source);
    const inner = bare(source), known = macrosFrom(macros), block = display ?? (inner ? inner.display : false);
    let parser = null, body;
    try {
        parser = new Parser(inner ? inner.text : source, { display: block, macros: known, recover });
        body = parser.all();
    } catch (error) {
        if (!recover || error.name !== 'TexError') throw error;
        (parser ? parser.errors : (parser = { errors: [] }).errors).push(error);
        body = el('merror', [leaf('mtext', source)], { title: error.reason });
    }
    const content = annotate ? `<semantics>${write(body)}<annotation encoding="application/x-tex">${escape(source)}</annotation></semantics>` : write(body);
    return { mathml: `<math${block ? ' display="block"' : ''}>${content}</math>`, ok: parser.errors.length === 0, errors: parser.errors, macros: known };
}
/** Set TeX into an element of the page; errors are shown in their place. Answers as texToMathML does. */
export function typeset(element, source, options = {}) {
    const r = texToMathML(source, { recover: true, ...options });
    element.innerHTML = r.mathml;
    return r;
}
