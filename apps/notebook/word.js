// word.js: a notebook as a Word file. Formulas are Word's own, which can be edited there.

import { measureText } from '/lib/geometry/index.js';
import { titleOf } from './cells.js';
import { settingsOf } from './export.js';
import { CHECKS, mathML, pictureOf, wordsOf } from './pieces.js';

const MARKS = { strong: { bold: true }, em: { italic: true }, underline: { underline: true }, strike: { strike: true }, code: { code: true }, sup: { script: 'super' }, sub: { script: 'sub' } };
const DIM = { color: '#6E6E73', size: 9 };

function runOf(n) {
    const out = {};
    for (const { type, attrs } of n.marks) { if (type === 'link') out.link = attrs.href; else if (type === 'highlight') out.background = attrs.color; else if (type === 'color') out.color = attrs.color; else Object.assign(out, MARKS[type]); }
    if (n.isText) out.text = n.text;
    else if (n.type === 'break') out.text = '\n';
    else if (n.type === 'math') return { math: mathML(n.attrs.latex, false) };
    else if (n.type === 'note') return { note: n.attrs.text || ' ' };
    else if (n.type === 'image') return imageOf(n.attrs);
    return out;
}
const imageOf = (a) => ({ image: a.src, ...(a.width ? { width: a.width } : {}), ...(a.height ? { height: a.height } : {}), alt: a.alt || '' });
/** By the same MathML that the page shows, so that one reader decides what the TeX means. */
const formula = (tex, after) => (after ? { type: 'paragraph', align: 'center', runs: [{ math: mathML(tex) }, { text: `   ${after}`, ...DIM }] } : { type: 'math', math: mathML(tex) });

function blockOf(n) {
    const runs = () => n.children.map(runOf);
    switch (n.type) {
    case 'paragraph': return [{ type: 'paragraph', ...(n.attrs.align ? { align: n.attrs.align } : {}), runs: runs() }];
    case 'heading': return [{ type: 'heading', level: n.attrs.level, runs: runs() }];
    case 'quote': return [{ type: 'quote', blocks: n.children.flatMap(blockOf) }];
    case 'code': return [{ type: 'code', text: n.textContent }];
    case 'rule': case 'pageBreak': return [{ type: n.type }];
    case 'formula': return [formula(n.attrs.latex)];
    case 'figure': return [{ type: 'paragraph', align: 'center', runs: [imageOf(n.attrs)] }, ...(n.children.length ? [{ type: 'paragraph', align: 'center', runs: runs() }] : [])];
    case 'list': return [{ type: 'list', ordered: n.attrs.kind === 'number', ...(n.attrs.kind === 'number' ? { start: n.attrs.start } : {}), items: n.children.map((item) => ({ blocks: item.children.flatMap(blockOf), ...(n.attrs.kind === 'task' ? { check: !!item.attrs.done } : {}) })) }];
    case 'table': return [{ type: 'table', rows: n.children.map((row) => ({ header: row.children.every((c) => c.attrs.header), cells: row.children.map((c) => ({ blocks: c.children.flatMap(blockOf), colspan: c.attrs.colspan, rowspan: c.attrs.rowspan, ...(c.attrs.header ? { header: true } : {}) })) })) }];
    default: return [];
    }
}

function pieceBlocks(p) {
    if (p.type === 'prose') return p.doc.children.flatMap(blockOf);
    if (p.type === 'math') return [...(p.steps || []).flatMap((s) => [{ type: 'paragraph', keepNext: true, runs: [{ text: s.why, ...DIM }] }, formula(s.tex)]), formula(p.tex, [p.note, p.check && CHECKS[p.check.status][1]].filter(Boolean).join('; '))];
    if (p.type === 'table') return [{ type: 'table', header: p.columns, rows: p.rows.map((r) => r.map((c, j) => ({ text: c, ...(p.right[j] ? { align: 'right' } : {}) }))), ...(p.total > p.rows.length ? { caption: `the first ${p.rows.length} of ${p.total} rows` } : {}) }];
    if (p.type === 'html') return bro.doc.fromHTML(p.html);
    const pic = pictureOf(p), said = p.type === 'geometry' ? [...p.g.shows.map((s) => ({ type: 'paragraph', runs: [measureText(s, p.g.place())] })), ...p.claims.map((c) => ({ type: 'paragraph', runs: [`${c.says}: `, { text: c.verdict, bold: true }, ...(c.verdict === 'false' ? [`, ${c.how}`] : [])] }))] : [];
    if (pic) return [{ type: 'paragraph', align: 'center', runs: [{ image: pic.dataURL, width: pic.width, height: pic.height, alt: pic.alt }] }, ...said];
    return [{ type: 'code', text: wordsOf(p) }];
}

/** `{ blocks, options }` for `bro.doc`. */
export function wordOf(nb) {
    const blocks = [];
    for (const cell of nb.cells) {
        const s = nb.of(cell);
        if (cell.kind === 'js' && !cell.folded && cell.source.trim()) blocks.push({ type: 'code', text: cell.source });
        if (cell.kind === 'slider') blocks.push(...settingsOf(cell).map((v) => ({ type: 'paragraph', runs: [`${v.label}: `, { text: v.value, bold: true }] })));
        else blocks.push(...s.outputs.flatMap(pieceBlocks));
        if (s.state === 'error' && cell.source.trim()) blocks.push({ type: 'paragraph', runs: [{ text: s.why, color: '#B3261E' }] });
    }
    return { blocks, options: { page: { size: 'A4', margin: 64 }, footer: 'Page {page} of {pages}', properties: { title: titleOf(nb) || 'Notebook', creator: 'Notebook' } } };
}
export const docxOf = (nb) => { const { blocks, options } = wordOf(nb); return bro.doc.toBytes(blocks, options); };
