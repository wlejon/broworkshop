// ipynb.js: Jupyter's notebooks, written and read.
//
// Text goes as Markdown, JavaScript as code with its results. Mathematics, geometry, data and
// sliders have no cell of their own there: what they show goes as Markdown (sliders as
// code that sets the names), and the cell itself in `metadata.notebook`, from where it
// is read again unless the text was changed in Jupyter. Code in another language cannot
// run here and is kept as text, with the results it had.

import { toMarkdown } from '/lib/prose/index.js';
import { makeCell, readSliders, titleOf } from './cells.js';
import { CHECKS, draw, pictureOf, wordsOf } from './pieces.js';
import { base64 } from './sound.js';

const linesOf = (s) => s.split('\n').map((l, i, all) => (i < all.length - 1 ? `${l}\n` : l)).filter(Boolean);
const joined = (v) => (Array.isArray(v) ? v.join('') : v || '');

// ---- Out ----

function outputOf(p) {
    const data = (d) => ({ output_type: 'display_data', metadata: {}, data: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, /^image\/png/.test(k) ? v : linesOf(v)])) });
    if (p.type === 'text') return { output_type: 'stream', name: 'stdout', text: linesOf(`${p.text}\n`) };
    if (p.type === 'math') return data({ 'text/latex': `$$${p.tex}$$`, 'text/plain': p.tex });
    if (p.type === 'table') return data({ 'text/html': draw(p, 'file').outerHTML, 'text/plain': wordsOf(p) });
    if (p.type === 'html') return data({ 'text/html': p.html, 'text/plain': wordsOf(p) });
    if (p.type === 'sound') return data({ 'text/html': `<audio controls src="data:audio/wav;base64,${base64(p.sound.wav())}"></audio>`, 'text/plain': wordsOf(p) });
    const pic = pictureOf(p);
    return pic ? data({ 'image/png': pic.dataURL.replace(/^data:image\/png;base64,/, ''), 'text/plain': pic.alt || 'a picture' }) : null;
}

/** What a cell that Jupyter has no kind for says, as Markdown. */
function shownAs(cell, outputs) {
    return outputs.map((p) => {
        if (p.type === 'prose') return toMarkdown(p.doc).trimEnd();
        if (p.type === 'math') return [...(p.steps || []).map((s) => `${s.why}:\n\n$$${s.tex}$$`), `$$${p.tex}$$${p.check || p.note ? `\n\n*${[p.note, p.check && CHECKS[p.check.status][1]].filter(Boolean).join('; ')}*` : ''}`].join('\n\n');
        if (p.type === 'table') { const row = (r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`; return [`${p.name ? `**${p.name}**\n\n` : ''}${row(p.columns)}`, row(p.right.map((r) => (r ? '---:' : '---'))), ...p.rows.map(row)].join('\n') + (p.total > p.rows.length ? `\n\n*the first ${p.rows.length} of ${p.total} rows*` : ''); }
        if (p.type === 'geometry') return `![](${pictureOf(p).dataURL})\n\n${wordsOf(p).split('\n').map((l) => `- ${l}`).join('\n')}`;
        return wordsOf(p);
    }).join('\n\n');
}

/** The notebook as the text of an .ipynb file. */
export function toIpynb(nb) {
    let count = 0;
    const cells = nb.cells.map((cell, i) => {
        const s = nb.of(cell), base = { id: `cell-${i + 1}`, metadata: {} };
        if (cell.kind === 'js') return { cell_type: 'code', ...base, execution_count: ++count, metadata: cell.folded ? { jupyter: { source_hidden: true } } : {}, outputs: s.outputs.map(outputOf).filter(Boolean), source: linesOf(cell.source) };
        if (cell.kind === 'prose' && !cell.source.includes('{=')) return { cell_type: 'markdown', ...base, source: linesOf(cell.source) };
        let shown = '';
        if (cell.kind === 'slider') { try { shown = readSliders(cell.source).map((v) => `var ${v.name} = ${JSON.stringify(v.value)};${v.label ? `  // ${v.label}` : ''}`).join('\n'); } catch { shown = ''; } } else shown = shownAs(cell, s.outputs) || cell.source;
        const kept = { kind: cell.kind, source: cell.source, shown, ...(cell.name ? { name: cell.name } : {}), ...(cell.folded ? { folded: true } : {}) };
        if (cell.kind === 'slider') return { cell_type: 'code', ...base, execution_count: ++count, metadata: { notebook: kept }, outputs: [], source: linesOf(shown) };
        return { cell_type: 'markdown', ...base, metadata: { notebook: kept }, source: linesOf(shown) };
    });
    const about = { ...nb.about, title: titleOf(nb) };
    return `${JSON.stringify({ cells, metadata: { ...(about.title ? { title: about.title } : {}), kernelspec: { display_name: 'JavaScript', language: 'javascript', name: 'javascript' }, language_info: { file_extension: '.js', mimetype: 'text/javascript', name: 'javascript' } }, nbformat: 4, nbformat_minor: 5 }, null, 1)}\n`;
}

// ---- In ----

const fence = (text, language = '') => { const ticks = '`'.repeat(Math.max(2, ...(text.match(/^ {0,3}`+/gm) || []).map((t) => t.trim().length)) + 1); return `${ticks}${language}\n${text}\n${ticks}`; };
const bare = (s) => s.replace(/\u001b\[[\d;]*[A-Za-z]/g, '');   // the colours of a terminal

/** Results kept with code that cannot run here, as Markdown. */
function resultText(o) {
    if (o.output_type === 'stream') return fence(bare(joined(o.text)).replace(/\n$/, ''));
    if (o.output_type === 'error') return fence(`${o.ename}: ${o.evalue}`);
    const d = o.data || {};
    for (const type of ['image/png', 'image/jpeg', 'image/gif']) if (d[type]) return `![](data:${type};base64,${joined(d[type]).replace(/\s+/g, '')})`;
    if (d['text/markdown']) return joined(d['text/markdown']);
    if (d['text/latex']) return joined(d['text/latex']).trim().replace(/^\$(?!\$)([\s\S]*[^$])\$$/, '$$$$$1$$$$');
    if (d['text/html'] && /<table/i.test(joined(d['text/html']))) return (/<table[\s\S]*<\/table>/i.exec(joined(d['text/html'])) || [''])[0].replace(/\n\s*\n/g, '\n');
    return d['text/plain'] ? fence(joined(d['text/plain'])) : '';
}

/** `{ about, cells, problems }` of the text of an .ipynb file; `problems` says what could not come along. */
export function fromIpynb(text) {
    let book;
    try { book = JSON.parse(text); } catch (error) { throw new Error(`this is no .ipynb file: ${error.message}`); }
    // Before version 4 the cells were in worksheets, and code was called input.
    const list = book.cells || (book.worksheets || []).flatMap((w) => w.cells || []);
    if (!Array.isArray(list)) throw new Error('this is no .ipynb file: it has no cells');
    const meta = book.metadata || {}, language = String(meta.kernelspec?.language || meta.language_info?.name || 'python').toLowerCase(), runs = /^(javascript|js|node|typescript|deno)$/.test(language), cells = [];
    let foreign = 0;
    for (const c of list) {
        const source = joined(c.source ?? c.input), kept = c.metadata?.notebook;
        if (kept && typeof kept.source === 'string' && ['prose', 'math', 'geometry', 'chem', 'data', 'slider'].includes(kept.kind) && kept.shown === source) { cells.push(makeCell(kept.kind, kept.source, { name: String(kept.name || ''), folded: !!kept.folded })); continue; }
        if (c.cell_type === 'code') {
            if (runs) { if (source.trim()) cells.push(makeCell('js', source, { folded: !!c.metadata?.jupyter?.source_hidden })); continue; }
            foreign++;
            cells.push(makeCell('prose', [fence(source, language), ...(c.outputs || []).map(resultText)].filter(Boolean).join('\n\n')));
        } else if (c.cell_type === 'markdown' || c.cell_type === 'heading') {
            const words = source.replace(/\]\(attachment:([^)\s]+)\)/g, (all, name) => { const a = c.attachments?.[decodeURIComponent(name)] || c.attachments?.[name], type = a && Object.keys(a)[0]; return type ? `](data:${type};base64,${joined(a[type]).replace(/\s+/g, '')})` : all; });
            if (words.trim()) cells.push(makeCell('prose', c.cell_type === 'heading' ? `${'#'.repeat(c.level || 1)} ${words}` : words));
        } else if (source.trim()) cells.push(makeCell('prose', fence(source)));
    }
    const heading = cells.some((c) => c.kind === 'prose' && /^#{1,3}\s+\S/m.test(c.source));
    return { about: meta.title && !heading ? { title: String(meta.title) } : {}, cells, problems: foreign ? [`${foreign} cell${foreign > 1 ? 's' : ''} of ${language[0].toUpperCase()}${language.slice(1)} cannot run here and ${foreign > 1 ? 'are' : 'is'} kept as text`] : [] };
}
