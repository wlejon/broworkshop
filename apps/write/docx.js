// docx.js — a document as the blocks bro.doc writes, for Word files and for
// EPUB books. docx-read.js finds the same things again in a Word file.
//
//     bro.doc.toBytes(blocks, options)   with   { blocks, options, lost } = toDocx(doc, settings, { comments, pageOf })
//
// Word works out the numbers of figures and tables, the table of contents and the
// pages of references itself. The numbers of headings are text with an en space
// after it, a citation is the field Zotero writes (so Zotero goes on with it), and
// an entry of the index is Word's own XE field.

import { textOf } from '/lib/cite/index.js';
import { textblocks } from '/lib/prose/index.js';
import { Book } from './book.js';
import { drawing } from './figures.js';
import { headline, styleOf, textWidth } from './paper.js';

export const PT = 0.75;        // points in a CSS pixel
export const CITATION = 'ADDIN ZOTERO_ITEM CSL_CITATION';
const SCHEMA = 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json';

/** A picture in a format these files have: its address, its bytes made anew, or null. */
export function pictureFor(src) {
    if (/^data:image\/(png|jpeg|gif)[;,]/.test(src) || /\.(png|jpe?g|gif)$/i.test(src)) return src;
    const data = /^data:image\/[\w+.-]+;base64,(.*)$/s.exec(src);
    try {
        const p = bro.image.decodeOriented(data ? new Uint8Array(Buffer.from(data[1], 'base64')) : src);
        if (p?.width && !p.error) return bro.image.encodePng(p.pixels, p.width, p.height, p.channels);
    } catch { /* The caller says that it is not there. */ }
    return null;
}

/** A citation as Zotero keeps it in its field. */
function citationField({ items, as }, references, said, n) {
    const citationItems = items.map(({ id, at, label, before, after }) => ({
        id, itemData: references.find((r) => r.id === id), ...(at ? { locator: at, label: label || 'page' } : {}), ...(before ? { prefix: before } : {}), ...(after ? { suffix: after } : {}),
    }));
    return `${CITATION} ${JSON.stringify({ citationID: `write${n}`, properties: { formattedCitation: said, plainCitation: said, noteIndex: 0, ...(as === 'name' ? { inSentence: true } : {}) }, citationItems, schema: SCHEMA })}`;
}

const inQuotes = (s) => s.replace(/[\\":]/g, '\\$&');

/**
 * The change at the end of each line. Word has a line's break at its end, this
 * document at the start of the line after. The first lines after a figure or a
 * table, and in a cell, have no line before them: such a line and those that go
 * on from it have it at their own end, which comes to the same when they are
 * accepted or rejected.
 */
function endsOf(doc, lines) {
    const alone = new Set(), tables = [], ends = lines.map(() => null);
    let apart = true, own = false;
    doc.walk((n, pos) => {
        if (n.isInline) return false;
        while (tables.length && pos >= tables.at(-1)) {
            tables.pop();
            apart = true;
        }
        if (n.type === 'table') tables.push(pos + n.size);
        if (n.isTextblock) {
            if (apart) alone.add(pos);
            apart = n.type === 'figure' || n.type === 'code';
            return false;
        }
        if (n.type === 'cell' || n.isAtom) apart = true;
        return true;
    });
    lines.forEach(({ node, pos }, i) => {
        const { change } = node.attrs;
        own = !!change && (own || alone.has(pos));
        if (change) ends[own ? i : i - 1] = change;
    });
    return ends;
}

class Out {
    constructor(doc, settings, { comments = {}, pageOf = null, epub = false } = {}) {
        Object.assign(this, { settings, comments, pageOf, epub, lost: new Set(), next: 0, line: 0, anchors: new Map() });
        this.book = new Book(doc, settings);
        this.words = this.book.words;
        this.wide = textWidth(settings);
        const lines = textblocks(doc);
        this.ends = endsOf(doc, lines);
        // What the index of a book without pages leads to: the line an entry is in, by its name or by that of its first entry.
        const keys = new Map(this.book.of('entry').map((i) => [i.pos, i.key]));
        for (const { node, pos } of lines) {
            let at = pos + 1, name = node.attrs.id || null;
            for (const c of node.children) {
                if (keys.has(at)) this.anchors.set(keys.get(at), name ??= keys.get(at));
                at += c.size;
            }
            if (name) this.anchors.set(node, name);
        }
        this.blocks = this.all(doc);
    }

    /** What the book says of the node that is written now. */
    item(node) {
        const { items } = this.book;
        while (items[this.next] && items[this.next].node !== node) this.next++;
        return items[this.next++];
    }

    // ── Lines ──

    look(marks) {
        const out = {}, changes = [], comments = [];
        for (const { type, attrs } of marks) {
            if (type === 'strong') out.bold = true;
            else if (type === 'em') out.italic = true;
            else if (type === 'underline' || type === 'strike' || type === 'code') out[type] = true;
            else if (type === 'sup') out.script = 'super';
            else if (type === 'sub') out.script = 'sub';
            else if (type === 'highlight') out.background = attrs.color;
            else if (type === 'color') out.color = attrs.color;
            else if (type === 'font') out.font = attrs.family.split(',')[0].replace(/['"]/g, '').trim();
            else if (type === 'size') out.size = attrs.pt;
            else if (type === 'link') out.link = attrs.href;
            else if (type === 'inserted' || type === 'deleted') changes.push(changeOf(type === 'inserted' ? 'insert' : 'delete', attrs));
            else if (type === 'comment' && this.comments[attrs.id]) comments.push(attrs.id);
        }
        return { ...out, ...(changes.length ? { changes } : {}), ...(comments.length ? { comments } : {}) };
    }

    run(n) {
        const look = this.look(n.marks), { attrs: a } = n;
        switch (n.type) {
            case 'text': return [{ ...look, text: n.text }];
            case 'break': return [{ ...look, text: '\n' }];
            case 'math': return [this.formula(a, look)];
            case 'note': return [{ note: a.text || ' ', ...(look.changes ? { changes: look.changes } : {}), ...(look.comments ? { comments: look.comments } : {}) }];
            case 'image': return [this.picture(a, look)].filter(Boolean);
            case 'cite': return this.cite(this.item(n), look);
            case 'ref': return this.ref(this.item(n), look);
            case 'entry': return this.entry(this.item(n));
        }
        return [];
    }

    runs(n) { return n.children.flatMap((c) => this.run(c)); }

    /** A formula as one, or as its LaTeX while that does not say one. */
    formula({ latex, mathml }, more = {}) {
        if (mathml) return { ...more, math: mathml };
        try {
            bro.math.fromLatex(latex);
            if (latex.trim()) return { ...more, latex };
        } catch { /* It is only half written. */ }
        return { ...more, text: latex };
    }

    picture(a, more = {}) {
        const image = pictureFor(a.src);
        if (!image) {
            this.lost.add('pictures that could not be read');
            return null;
        }
        return { ...more, image, ...(a.width ? { width: a.width } : {}), ...(a.height ? { height: a.height } : {}), ...(a.alt ? { alt: a.alt } : {}) };
    }

    cite({ node, nth }, look) {
        const { references } = this.settings, runs = this.book.citations.cites[nth], said = textOf(runs), raised = runs.length && runs.every((r) => r.sup) ? { script: 'super' } : {};
        return [this.epub ? { ...look, ...raised, text: said } : { ...look, ...raised, text: said, instr: citationField(node.attrs, references, said, nth + 1) }];
    }

    ref({ node: { attrs: { to, show } } }, look) {
        const { book, epub } = this, target = book.ids.get(to);
        if (!target) return [{ ...look, text: '?' }];
        if (show === 'page' && !epub) return [{ ...look, text: `${this.words.page}\u00a0` }, { ...look, ref: to, show: 'page', text: String(this.pageOf ? this.pageOf(target.pos) : 1) }];
        // Word says what a caption is numbered itself.
        if (show !== 'name' && (target.type === 'figure' || target.type === 'table')) return [{ ...look, ref: to }];
        return [{ ...look, text: (show === 'name' && target.name) || book.labelOf(target), link: `#${to}`, ...(epub ? {} : { style: 'Reference' }) }];
    }

    entry({ node: { attrs: { term, sub } } }) {
        return this.epub ? [] : [{ instr: `XE "${inQuotes(term)}${sub ? `:${inQuotes(sub)}` : ''}"`, text: '' }];
    }

    /** What a line is known by, for what leads to it. */
    named(n) {
        const id = n.attrs.id || (this.epub && this.anchors.get(n));
        return id ? { id } : {};
    }

    /** The attributes and runs of a line of text. */
    text(n, before = []) {
        const { align, indent } = n.attrs, name = styleOf(n), end = this.ends[this.line++];
        return {
            ...(align ? { align } : {}), ...(indent ? { indent: indent * 24 } : {}), ...(n.attrs.style && this.settings.looks[name] ? { style: name } : {}),
            ...(this.settings.looks[name]?.page ? { pageBreakBefore: true } : {}), ...this.named(n),
            ...(end ? { changes: [changeOf(end.kind, end)] } : {}), runs: [...before, ...this.runs(n)],
        };
    }

    // ── Blocks ──

    all(n) { return n.children.flatMap((c) => this.block(c)); }

    block(n) {
        const { attrs: a } = n;
        switch (n.type) {
            case 'paragraph': return [{ type: 'paragraph', ...this.text(n) }];
            case 'heading': {
                const { number } = this.item(n);
                return [{ type: 'heading', level: a.level, ...this.text(n, number ? [{ text: `${number}\u2002` }] : []) }];
            }
            case 'quote': return [{ type: 'quote', blocks: this.all(n) }];
            case 'code':
                this.line++;
                return [{ type: 'code', text: n.textContent }];
            case 'rule': return [{ type: 'rule' }];
            case 'pageBreak': return [{ type: 'pageBreak' }];
            case 'formula': {
                const { number } = this.item(n), run = this.formula(a);
                // One with a number is in its line with it.
                return [{ type: 'paragraph', align: 'center', ...(a.id ? { id: a.id } : {}), runs: number ? [run, { text: `\u2003(${number})` }] : [{ ...run, ...(run.text === undefined ? { display: true } : {}) }] }];
            }
            case 'figure': return this.figure(n);
            case 'table': return this.table(n);
            case 'list': return [this.list(n)];
            case 'listing': return this.listing(this.item(n));
        }
        return [];
    }

    figure(n) {
        const { attrs: a } = n, item = this.item(n), d = a.source && drawing(n, this.wide), drawn = d && !d.wrong;
        const image = drawn ? { image: d.png(), width: d.width, height: d.height, alt: a.alt || d.said } : a.source ? { text: d.wrong } : this.picture(a) || { text: a.alt || 'A picture that could not be read' };
        if (drawn) this.lost.add('the data of charts and diagrams (they are pictures)');
        this.line++;
        const words = this.runs(n);
        return [
            { type: 'paragraph', align: a.align || 'center', ...(item.number ? { keepNext: true } : this.named(n)), runs: [image] },
            ...(item.number ? [this.caption(item, words, a.align)] : []),
        ];
    }

    caption({ type, node }, runs, align) { return { type: 'caption', label: this.words[type], separator: '. ', align: align || 'center', ...(type === 'table' ? { keepNext: true } : {}), ...this.named(node), runs }; }

    table(n) {
        const { attrs: a } = n, item = this.item(n);
        return [...(item.number ? [this.caption(item, a.caption ? [{ text: a.caption }] : [])] : []), {
            type: 'table', ...(a.widths ? { widths: a.widths.map((w) => w * PT) } : {}),
            rows: n.children.map((row) => ({
                header: row.children.length > 0 && row.children.every((c) => c.attrs.header),
                cells: row.children.map((c) => ({
                    blocks: this.all(c), ...(c.attrs.colspan > 1 ? { colspan: c.attrs.colspan } : {}), ...(c.attrs.rowspan > 1 ? { rowspan: c.attrs.rowspan } : {}),
                    ...(c.attrs.fill ? { fill: c.attrs.fill } : {}), ...(c.attrs.valign ? { valign: c.attrs.valign } : {}), ...(c.attrs.header ? { header: true } : {}),
                })),
            })),
        }];
    }

    list(n) {
        const { attrs: a } = n, ordered = a.kind === 'number';
        return {
            type: 'list', ordered, ...(ordered ? { start: a.start, ...(a.format ? { format: a.format } : {}) } : {}),
            items: n.children.map((item) => {
                const blocks = this.all(item);
                if (a.kind === 'task') {
                    const box = [{ check: item.attrs.done }, { text: ' ' }];
                    if (blocks[0].runs) blocks[0].runs.unshift(...box);
                    else blocks.unshift({ type: 'paragraph', runs: box });
                }
                return { blocks };
            }),
        };
    }

    listing(item) {
        const { attrs: a } = item.node, title = a.title ?? this.words[a.kind], head = title ? [{ type: 'paragraph', style: 'TOC Heading', text: title }] : [];
        // A book has its contents beside its text, and no pages.
        if (a.kind === 'contents') return this.epub ? [] : [...head, { type: 'toc', levels: a.levels }];
        if (a.kind === 'figures' || a.kind === 'tables') return [...head, { type: 'figures', label: this.words[a.kind.slice(0, -1)] }];
        if (a.kind === 'index') return [...head, ...this.index()];
        return [...head, ...this.book.citations.entries.map((e) => ({
            type: 'paragraph', style: 'Bibliography',
            runs: [...(e.label?.length ? [{ text: `${textOf(e.label)}\t` }] : []), ...e.runs.map((r) => ({ text: r.text, ...(r.em ? { italic: true } : {}), ...(r.strong ? { bold: true } : {}), ...(r.sup ? { script: 'super' } : r.sub ? { script: 'sub' } : {}), ...(r.caps ? { smallCaps: true } : {}) }))],
        }))];
    }

    /** The index: the pages its entries are on now, or links to them. */
    index() {
        return this.book.entries().flatMap(({ letter, lines }) => [...(letter && this.epub ? [{ type: 'paragraph', runs: [{ text: letter, bold: true }] }] : []), ...lines.map((l) => {
            const places = this.epub ? l.at.map((i, n) => ({ text: String(n + 1), link: `#${this.anchors.get(i.key)}` })) : this.pageOf ? [...new Set(l.at.map((i) => this.pageOf(i.pos)))].map((p) => ({ text: String(p) })) : [];
            return { type: 'paragraph', ...(this.epub ? { indent: l.sub ? 18 : 0 } : { style: l.sub ? 'Index 2' : 'Index 1' }), runs: [{ text: l.words }, ...places.flatMap((p) => [{ text: ', ' }, p])] };
        })]);
    }
}

const changeOf = (kind, { author, at }) => ({ kind, author, ...(at ? { date: new Date(at) } : {}) });

/** A look (paper.js) as bro.doc has it. */
export function lookOf(l) {
    const out = {};
    for (const k of ['font', 'size', 'bold', 'italic', 'color', 'before', 'after', 'line', 'align']) if (l[k] !== undefined && l[k] !== '') out[k] = l[k];
    return out;
}

/** The head or foot of the pages: one part in the middle, or a row of them. */
function edgeOf(string, title) {
    if (!string) return undefined;
    const field = (s) => s.split(/(\{page\}|\{pages\})/).filter(Boolean).map((p) => (p === '{page}' ? { field: 'page' } : p === '{pages}' ? { field: 'pages' } : { text: p }));
    const chapter = { instr: 'STYLEREF "Heading 1"', text: ' ' }, runs = (s) => s.split('{chapter}').flatMap((p, i) => (i ? [chapter, ...field(p)] : field(p)));
    const parts = headline(string, { page: '{page}', pages: '{pages}', chapter: '{chapter}', title });
    if (parts.length === 1) return [{ type: 'paragraph', align: 'center', runs: runs(parts[0]) }];
    const sides = ['left', ...Array(Math.max(0, parts.length - 2)).fill('center'), 'right'];
    return [{ type: 'table', border: false, rows: [parts.map((p, i) => ({ blocks: [{ type: 'paragraph', align: sides[i], runs: runs(p) }] }))] }];
}

const threadOf = ({ id, author, at, text, replies = [], done }) => ({
    id, author, ...(at ? { date: new Date(at) } : {}), text, ...(done ? { done: true } : {}), replies: replies.map((r) => ({ author: r.author, ...(r.at ? { date: new Date(r.at) } : {}), text: r.text })),
});

/**
 * `{ blocks, options, lost }` for `bro.doc.toBytes`, with comments and tracked
 * changes. `pageOf(pos)` gives the pages an index and references say until Word
 * works them out. `epub`: for a book without pages, whose document is settled.
 */
export function toDocx(doc, settings, more = {}) {
    const { page, title = '', author, language, looks } = settings, comments = Object.fromEntries(Object.values(more.comments || {}).map((c) => [c.id, c]));
    const { blocks, lost } = new Out(doc, settings, { ...more, comments }), used = new Set();
    doc.walk((n) => {
        for (const m of n.marks) if (m.type === 'comment') used.add(m.attrs.id);
        return true;
    });
    const styles = {
        // Over what Word's own headings and captions are, which are blue and slanted.
        ...Object.fromEntries(Object.entries(looks).map(([name, l]) => [name, { ...(/^(Heading|Caption|Title)/.test(name) ? { italic: false, color: '#000000', keepNext: name !== 'Caption' } : {}), ...lookOf(l) }])),
        Reference: { character: true }, 'TOC Heading': { ...lookOf(looks['Heading 2'] || {}), keepNext: true },
        Bibliography: { indent: 24, firstIndent: -24, after: 5 }, 'Index 1': { after: 0 }, 'Index 2': { indent: 14, after: 0 },
    };
    const header = edgeOf(settings.header, title), footer = edgeOf(settings.footer, title);
    const bare = settings.firstPage ? {} : { ...(header ? { firstHeader: '' } : {}), ...(footer ? { firstFooter: '' } : {}) };
    return {
        blocks, lost: [...lost],
        options: {
            page: { size: page.size, landscape: page.landscape, margin: page.margin }, styles, ...(header ? { header } : {}), ...(footer ? { footer } : {}), ...bare, language,
            comments: Object.values(comments).filter((c) => used.has(c.id)).map(threadOf), properties: { title, creator: author || 'Write' },
        },
    };
}
