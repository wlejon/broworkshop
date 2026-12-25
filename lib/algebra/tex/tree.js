// lib/algebra/tex/tree.js: MathML elements, and TeX's space between them.
//
// An element is { tag, attrs, kids, text, cls }: cls the class of the atom it is
// (ord op bin rel open close punct inner), none for space and changes of style.

export const el = (tag, kids = [], attrs = {}, cls = 'ord') => ({ tag, kids, attrs, text: null, cls });
export const leaf = (tag, text, attrs = {}, cls = 'ord') => ({ tag, kids: [], attrs, text, cls });
/** An operator: its space is put on it by `row`, so it brings none of its own. */
export const mo = (text, cls, attrs = {}) => leaf('mo', text, { lspace: '0', rspace: '0', ...attrs }, cls);
const em = (x) => `${Number(x.toFixed(4))}em`;
export const space = (width) => leaf('mspace', '', { width: em(width) }, null);

/** The operator an element is built round, which takes its space; null when there is none. */
export function coreOf(e) {
    if (e.tag === 'mo') return e;
    if (/^m(under|over|underover|sub|sup|subsup|multiscripts)$/.test(e.tag)) return coreOf(e.kids[0]);
    if ((e.tag === 'mrow' || e.tag === 'mstyle' || e.tag === 'mpadded') && e.kids.length === 1) return coreOf(e.kids[0]);
    return null;
}

// Space in 1/18 em between an atom (row) and the next (column); below 0: not in scripts.
const ORDER = ['ord', 'op', 'bin', 'rel', 'open', 'close', 'punct', 'inner'];
const BETWEEN = [
    [0, 3, -4, -5, 0, 0, 0, -3],
    [3, 3, 0, -5, 0, 0, 0, -3],
    [-4, -4, 0, 0, -4, 0, 0, -4],
    [-5, -5, 0, 0, -5, 0, 0, -5],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 3, -4, -5, 0, 0, 0, -3],
    [-3, -3, 0, -3, -3, -3, -3, -3],
    [-3, 3, -4, -5, -3, 0, -3, -3],
];
/** Elements side by side with TeX's space between them. `script`: in a script, where most of it goes. */
export function spaced(list, script = false) {
    const classes = list.map((e) => e.cls);
    // A binary operator with nothing to join is an ordinary sign.
    let before = null;
    list.forEach((e, i) => {
        if (classes[i] === null) return;
        if (classes[i] === 'bin' && (before === null || ['bin', 'op', 'rel', 'open', 'punct'].includes(classes[before]))) classes[i] = 'ord';
        if (before !== null && classes[before] === 'bin' && ['rel', 'close', 'punct'].includes(classes[i])) classes[before] = 'ord';
        before = i;
    });
    if (before !== null && classes[before] === 'bin') classes[before] = 'ord';
    const out = [];
    let left = -1;
    list.forEach((e, i) => {
        if (classes[i] !== null) {
            if (left >= 0) {
                const s = BETWEEN[ORDER.indexOf(classes[left])][ORDER.indexOf(classes[i])], w = s < 0 ? (script ? 0 : -s) : s;
                if (w) {
                    const next = left === i - 1 ? coreOf(e) : null, last = left === i - 1 ? coreOf(list[left]) : null;
                    if (next && next.attrs.lspace === '0' && classes[i] !== 'inner') next.attrs.lspace = em(w / 18);
                    else if (last && last.attrs.rspace === '0' && classes[left] !== 'inner') last.attrs.rspace = em(w / 18);
                    else out.push(space(w / 18));
                }
            }
            left = i;
        }
        out.push(e);
    });
    return out;
}
/** One element for a list: itself when it is one, else an mrow. */
export function row(list, script, cls = 'ord') {
    const kids = spaced(list, script);
    return kids.length === 1 && kids[0].cls !== null ? { ...kids[0], cls } : el('mrow', kids, {}, cls);
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ESCAPES[c]);
/** The markup of an element. */
export function write(e) {
    const attrs = Object.entries(e.attrs).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => ` ${k}="${escape(v)}"`).join('');
    if (e.tag === 'mspace') return `<mspace${attrs}></mspace>`;
    return `<${e.tag}${attrs}>${e.text !== null ? escape(e.text) : e.kids.map(write).join('')}</${e.tag}>`;
}
