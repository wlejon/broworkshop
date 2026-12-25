// lib/algebra/tex/tables.js: matrices, cases and aligned lines as mtable.
//
// Everything is in the cells' own style, as MathML Core has it: no columnalign and the like.

import { el, leaf, space, spaced } from './tree.js';

const matrix = (open, close) => ({ align: 'c', gap: 1, high: 0.25, ...(open === undefined ? {} : { open, close }) });
// align: one letter for each column, the last ones over and over; gap: em between columns, or [inside a pair, between pairs].
const aligned = { align: 'rl', gap: [0, 0], high: 0.3, style: 'display', relation: true };
const align = { ...aligned, gap: [0, 2] };
const gathered = { align: 'c', gap: 0, high: 0.3, style: 'display' };
/** name -> how it is set. `columns`: it is followed by {columns}; `position`: by [t] or none. */
export const ENVIRONMENTS = {
    matrix: matrix(), pmatrix: matrix('(', ')'), bmatrix: matrix('[', ']'), Bmatrix: matrix('{', '}'), vmatrix: matrix('|', '|'), Vmatrix: matrix('‖', '‖'),
    smallmatrix: { align: 'c', gap: 0.5, high: 0.1, style: 'script' }, array: { columns: true, gap: 1, high: 0.25 }, subarray: { columns: true, gap: 0, high: 0, style: 'script' },
    cases: { align: 'l', gap: 1, high: 0.25, open: '{', close: '' }, dcases: { align: 'l', gap: 1, high: 0.3, open: '{', close: '', style: 'display' }, rcases: { align: 'l', gap: 1, high: 0.25, open: '', close: '}' },
    aligned: { ...aligned, position: true }, split: aligned, align, 'align*': align, flalign: align, 'flalign*': align, alignat: { ...aligned, columns: true, count: true }, 'alignat*': { ...aligned, columns: true, count: true },
    alignedat: { ...aligned, columns: true, count: true }, eqnarray: { ...aligned, align: 'rcl', gap: 0.28 }, 'eqnarray*': { ...aligned, align: 'rcl', gap: 0.28 },
    gathered: { ...gathered, position: true }, gather: gathered, 'gather*': gathered, equation: gathered, 'equation*': gathered, displaymath: gathered, math: gathered, multline: { ...gathered, stagger: true }, 'multline*': { ...gathered, stagger: true },
};
const SIDES = { l: 'left', c: 'center', r: 'right' };
const em = (x) => (x ? `${Number(x.toFixed(4))}em` : '0');

/** {l|c:r} of an array: { align: 'lcr', lines: Map(column -> style of the line on its left) }. */
function columnsOf(spec, wrong) {
    let align = '';
    const lines = new Map(), text = spec.replace(/\*\{(\d+)\}\{([^{}]*)\}/g, (_, n, s) => s.repeat(Math.min(100, Number(n))));
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (SIDES[c]) align += c;
        else if (c === '|') lines.set(align.length, 'solid');
        else if (c === ':') lines.set(align.length, 'dashed');
        else if (c === 'p' || c === 'm' || c === 'b') { align += 'l'; i = text.indexOf('}', i) < 0 ? i : text.indexOf('}', i); } else if (c === '@' || c === '!' || c === '>' || c === '<') i = text.indexOf('}', i) < 0 ? i : text.indexOf('}', i);
        else if (c !== ' ') wrong(`"${c}" is no kind of column: l, c, r, |`);
    }
    if (!align) wrong('no columns are given');
    return { align, lines };
}

/**
 * A table of rows of cells, each a list of elements.
 *   align, gap, high, style, relation (columns that begin with a relation, which wants its space), spec,
 *   marks { lines: [[row, style]], gaps: [em after a row], tags: [element], text: [[row, element]] }
 */
export function tableOf(rows, { align = 'c', gap = 1, high = 0.25, style = null, display = false, relation = false, spec = null, count = false, stagger = false, position = null, marks = {}, script = false, wrong = () => {} }) {
    const { lines = [], gaps = [], tags = [], text = [] } = marks, custom = spec !== null && !count ? columnsOf(spec, wrong) : null, widest = Math.max(0, ...rows.map((r) => r.length));
    if (custom && widest > custom.align.length) wrong(`a row has ${widest} cells, and only ${custom.align.length} columns are given`);
    const width = Math.max(widest, custom ? custom.align.length : 0), letters = custom ? custom.align : align, side = (c) => letters[relation && letters === 'rl' ? c % 2 : Math.min(c, letters.length - 1)];
    const before = (c) => (c === 0 ? 0 : Array.isArray(gap) ? gap[c % 2 ? 0 : 1] : gap), tagged = tags.some(Boolean), edges = custom ? custom.lines : new Map();
    const out = [], full = width + (tagged ? 1 : 0);
    rows.forEach((cells, r) => {
        for (const [at, words] of text) if (at === r) out.push(el('mtr', [el('mtd', [words], { columnspan: String(Math.max(1, full)), style: 'text-align:left;padding:0.3em 0' })]));
        const kids = [];
        for (let c = 0; c < width; c++) {
            let list = cells[c] || [];
            const wide = list.length === 1 && list[0].span ? Math.min(list[0].span, width - c) : 1;
            if (wide > 1) list = Array.from({ length: 3 * wide }, () => leaf('mo', '.', { lspace: '0.15em', rspace: '0.15em' }, null));
            if (relation && c % 2 && list.length) list = [el('mrow', []), ...list];   // as TeX's {} before it, for the space of a relation
            const place = stagger ? (r === 0 ? 'l' : r === rows.length - 1 ? 'r' : 'c') : side(c), css = [`text-align:${wide > 1 ? 'center' : SIDES[place]}`];
            const under = high + (gaps[r] ? Math.max(-high, gaps[r]) : 0), left = before(c) / 2, right = c + wide < width ? before(c + wide) / 2 : 0;
            css.push(`padding:${em(r === 0 && !lines.length ? 0 : high)} ${em(right + (edges.has(c + wide) && !right ? 0.4 : 0))} ${em(r === rows.length - 1 && !lines.length ? 0 : under)} ${em(left + (edges.has(c) && !left ? 0.4 : 0))}`);
            for (const [at, kind] of lines) { if (at === r) css.push(`border-top:0.05em ${kind}`); if (at === rows.length && r === rows.length - 1) css.push(`border-bottom:0.05em ${kind}`); }
            if (edges.has(c)) css.push(`border-left:0.05em ${edges.get(c)}`);
            if (c + wide === width && edges.has(width)) css.push(`border-right:0.05em ${edges.get(width)}`);
            kids.push(el('mtd', spaced(list, script), { ...(wide > 1 ? { columnspan: String(wide) } : {}), style: css.join(';') }));
            c += wide - 1;
        }
        if (tagged) kids.push(el('mtd', tags[r] ? [space(2), tags[r]] : [], { style: `text-align:right;padding:${em(high)} 0` }));
        out.push(el('mtr', kids));
    });
    const attrs = { displaystyle: String(style === 'display' || display) };
    if (style === 'script') attrs.scriptlevel = '1';
    if (position === 't' || position === 'b') attrs.style = `vertical-align:${position === 't' ? 'top' : 'bottom'}`;
    return el('mtable', out, attrs, 'ord');
}
