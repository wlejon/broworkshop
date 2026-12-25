// docx-read.js — what bro.doc read from a file, as a document with its settings
// and comments:
//
//     fromDocx(bro.doc.read(file, { changes: true }))   // { doc, settings, comments }
//
// What docx.js writes is found again as what it was: numbered headings, captions,
// references, citations with their works, the index and the listings. The same
// signs are in the files of Word and of Zotero. A comment on a picture or a
// formula goes to the text after it: here only text has comments.

import { STYLES, citing, cleaned, textOf } from '/lib/cite/index.js';
import { mark, node, paragraph, safeLink, text } from '/lib/prose/index.js';
import { squared } from '/lib/prose/html.js';
import { withMark } from '/lib/prose/schema.js';
import { LANGUAGES, wordsIn } from './book.js';
import { PT } from './docx.js';
import { LOOKS, SIZES, settingsOf, textWidth } from './paper.js';

const NUMBER = /^\d+(?:\.\d+)*\u2002/;
const SEQ = /^\s*SEQ\s/i;
const KINDS = ['contents', 'figures', 'tables', 'index', 'sources'];

const keyOf = (style) => String(style || '').toLowerCase().replace(/\s+/g, '');
const wordsOf = (runs = []) => runs.map((r) => (r.math !== undefined ? latexOf(r.math) : r.text || '')).join('');
const runsOf = (b) => b.runs || (b.text ? [{ text: b.text }] : []);

/** The LaTeX a formula is known by. */
function latexOf(mathml) {
    const found = /\balttext="([^"]*)"/.exec(mathml);
    return found ? found[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&') : '';
}

/** Its name in the list of styles here. */
function lookName(style) {
    const heading = /^heading ?([1-6])$/i.exec(style || '');
    return heading ? `Heading ${heading[1]}` : keyOf(style) === 'caption' ? 'Caption' : style || 'Normal';
}

/** The address of a picture's bytes, or null for a kind that cannot be shown. */
function pictureSrc(image) {
    if (typeof image === 'string') return image;
    const b = image instanceof Uint8Array ? image : new Uint8Array(image), at = (i, s) => [...s].every((c, n) => b[i + n] === c.charCodeAt(0));
    const type = b[0] === 0x89 && at(1, 'PNG') ? 'png' : b[0] === 0xFF && b[1] === 0xD8 ? 'jpeg' : at(0, 'GIF8') ? 'gif' : at(0, 'BM') ? 'bmp' : at(8, 'WEBP') ? 'webp' : at(0, '<svg') || at(0, '<?xml') ? 'svg+xml' : null;
    return type && `data:image/${type};base64,${Buffer.from(b).toString('base64')}`;
}

const isPicture = (b) => {
    const runs = b?.type === 'paragraph' ? runsOf(b).filter((r) => r.text === undefined || r.text.trim() || r.instr) : [];
    return runs.length === 1 && runs[0].image !== undefined && !runs[0].link && !!pictureSrc(runs[0].image) && runs[0];
};
const isCaption = (b) => b?.type === 'paragraph' && runsOf(b).some((r) => r.instr && SEQ.test(r.instr));

/** The number, label and words of a caption. */
function captionOf(b) {
    const runs = runsOf(b), at = runs.findIndex((r) => r.instr && SEQ.test(r.instr)), words = runs.slice(at + 1).map((r) => ({ ...r }));
    if (words[0]?.text !== undefined && !words[0].instr) words[0].text = words[0].text.replace(/^\s*[.:\u2013\u2014-]?\s*/, '');
    return { id: b.id || null, label: wordsOf(runs.slice(0, at)).trim(), runs: words.filter((r) => r.text !== '' || r.instr) };
}

/** A formula alone in its line, with its number or without. */
function formulaOf(b) {
    const [first, second, ...rest] = b.type === 'paragraph' ? runsOf(b).filter((r) => r.text === undefined || r.math !== undefined || r.text.trim()) : [];
    if (first?.math === undefined || rest.length) return null;
    if (second ? !/^\s*\(\d+\)\s*$/.test(second.text || '') : !first.display) return null;
    const latex = latexOf(first.math);
    return node('formula', { latex, mathml: latex ? null : first.math, id: b.id || null });
}

class In {
    constructor(content) {
        this.content = content;
        this.targets = new Map();
        this.labels = new Set();
        this.breaks = new Map();        // of each style, how many lines there are and how many begin a page
        this.references = new Map();
        this.said = [];
        this.used = new Set();
        this.deepest = 0;
        this.indexed = false;
        this.pending = null;
        this.adrift = [];               // comments on what holds none here, for the next text there is
        this.survey(content.blocks);
        const language = LANGUAGES.map(([l]) => l).find((l) => [wordsIn(l).figure, wordsIn(l).table].some((w) => this.labels.has(w)) && [...this.labels].every((w) => [wordsIn(l).figure, wordsIn(l).table].includes(w))) || 'en';
        this.words = wordsIn(language);
        this.settings = { ...this.paper(), language, numbers: !!this.numbers };
        this.wide = textWidth(settingsOf(this.settings));
    }

    /** What has to be known before the first line is made. */
    survey(blocks) {
        blocks.forEach((b, i) => {
            if (b.type === 'list') for (const item of b.items) this.survey(item.blocks);
            else if (b.type === 'table') for (const row of b.rows) for (const c of row.cells) this.survey(c.blocks);
            else if (b.type === 'quote') this.survey(b.blocks);
            if (b.type !== 'heading' && b.type !== 'paragraph') return;
            const words = wordsOf(runsOf(b)), name = b.type === 'heading' ? `Heading ${b.level}` : lookName(b.style), count = this.breaks.get(name) || [0, 0];
            this.breaks.set(name, [count[0] + 1, count[1] + (b.pageBreakBefore ? 1 : 0)]);
            if (b.type === 'heading') {
                this.numbers ||= NUMBER.test(words);
                this.deepest = Math.max(this.deepest, b.level);
                if (b.id) this.targets.set(b.id, { type: 'heading', name: words.replace(NUMBER, '').trim() });
            } else if (isCaption(b)) {
                const { id, label, runs } = captionOf(b);
                this.labels.add(label);
                if (id && (blocks[i + 1]?.type === 'table' || isPicture(blocks[i - 1]) || isPicture(blocks[i + 1]))) this.targets.set(id, { type: 'caption', name: wordsOf(runs).trim() });
            } else if (b.id && formulaOf(b)) this.targets.set(b.id, { type: 'formula', name: '' });
            if (runsOf(b).some((r) => /^XE\s/i.test(r.instr || ''))) this.indexed = true;
            for (const r of runsOf(b)) this.source(r);
        });
    }

    /** The works a citation's field brings along. */
    source(r) {
        const found = /\bCSL_CITATION\s+(\{[\s\S]*\})/.exec(r.instr || '');
        if (!found) return null;
        let json;
        try { json = JSON.parse(found[1]); } catch { return null; }
        const items = (json.citationItems || []).filter((c) => c.itemData).map((c) => {
            const id = String(c.itemData.id ?? c.id);
            if (!this.references.has(id)) this.references.set(id, cleaned({ ...c.itemData, id }));
            return { id, ...(c.locator ? { at: String(c.locator), ...(c.label && c.label !== 'page' ? { label: c.label } : {}) } : {}), ...(c.prefix ? { before: c.prefix } : {}), ...(c.suffix ? { after: c.suffix } : {}) };
        });
        return items.length && items.length === json.citationItems.length ? { items, as: json.properties?.inSentence ? 'name' : 'usual' } : null;
    }

    // ── Lines ──

    marks(r) {
        let out = [];
        const add = (type, attrs) => {
            try { out = withMark(out, mark(type, attrs)); } catch (e) { if (!(e instanceof TypeError)) throw e; }
        };
        if (r.bold) add('strong');
        if (r.italic) add('em');
        if (r.underline && !r.link) add('underline');
        if (r.strike) add('strike');
        if (r.script) add(r.script === 'sub' ? 'sub' : 'sup');
        if (r.background) add('highlight', { color: r.background });
        if (r.color && !r.link) add('color', { color: r.color });
        if (r.size) add('size', { pt: r.size });
        if (r.code) add('code');
        else if (r.font) add('font', { family: r.font });
        if (r.link && safeLink(r.link)) add('link', { href: safeLink(r.link) });
        for (const c of r.changes || []) {
            const kind = kindOf(c);
            if (kind) add(kind === 'insert' ? 'inserted' : 'deleted', whoOf(c));
        }
        for (const id of r.comments || []) {
            add('comment', { id: String(id) });
            this.used.add(String(id));
        }
        return out;
    }

    /** How a reference to a target is said, seen from its words, or null. */
    shown({ type, name }, words) {
        const s = words.trim();
        if (s && s === name) return 'name';
        return type === 'formula' ? (/^\(\d+\)$/.test(s) ? 'number' : null) : /\s\d+(\.\d+)*$/.test(s) ? 'number' : null;
    }

    inline(runs) {
        const out = [];
        const say = (r, string) => string.split('\n').forEach((s, i) => {
            if (i) out.push(node('break').withMarks(this.marks(r)));
            if (s) out.push(text(s, this.marks(r)));
        });
        const first = this.adrift.length ? runs.find((r) => r.text?.trim() && !r.instr) : null;
        for (let r of runs) {
            if (r === first) r = { ...r, comments: [...new Set([...(r.comments || []), ...this.adrift.splice(0)])] };
            const put = (type, attrs, look = r) => out.push(node(type, attrs).withMarks(this.marks(look)));
            if (r.image !== undefined) {
                const src = pictureSrc(r.image);
                if (src) put('image', { src, alt: r.alt || '', width: r.width || null, height: r.height || null });
                else if (r.alt) say({}, r.alt);
            } else if (r.math !== undefined) {
                const latex = latexOf(r.math);
                put('math', { latex, mathml: latex ? null : r.math });
            } else if (r.note !== undefined) put('note', { text: String(r.note).trim() });
            else if (r.check !== undefined) say(r, r.check ? '\u2611' : '\u2610');
            else if (r.ref !== undefined && this.targets.has(r.ref)) this.refer(r, out);
            else if (/^#/.test(r.link || '') && this.targets.has(r.link.slice(1)) && this.shown(this.targets.get(r.link.slice(1)), r.text || '')) {
                const to = r.link.slice(1);
                put('ref', { to, show: this.shown(this.targets.get(to), r.text) }, { ...r, link: undefined });
            } else if (/^XE\s/i.test(r.instr || '')) {
                const [term, sub] = entryOf(r.instr);
                if (term) out.push(node('entry', { term, sub }));
            } else {
                const cite = this.source(r);
                if (cite) {
                    this.said.push({ cluster: cite, words: r.text || '' });
                    // Numbers are raised by the style, not by who wrote.
                    put('cite', cite, { ...r, script: undefined });
                } else if (r.text) say(r, r.text);
            }
        }
        return out;
    }

    /** Word's own field for a reference; "page" stands before a page's number. */
    refer(r, out) {
        const { type } = this.targets.get(r.ref), show = r.show || (type === 'heading' ? 'name' : 'number'), last = out.at(-1), { page } = this.words;
        if (show === 'page' && last?.isText && new RegExp(`(^|[\\s(])${page}[ \\u00a0]$`, 'i').test(last.text)) {
            const rest = last.text.slice(0, -page.length - 1);
            out.pop();
            if (rest) out.push(text(rest, last.marks));
        }
        out.push(node('ref', { to: r.ref, show }).withMarks(this.marks(r)));
    }

    /** The attributes of a line, and in them what became of the break before it. */
    line(b) {
        const kind = b.changes?.map((c) => [kindOf(c), whoOf(c)]).sort((x, y) => (x[0] === 'delete' ? 0 : 1) - (y[0] === 'delete' ? 0 : 1)).find(([k]) => k), change = this.pending;
        this.pending = kind ? { kind: kind[0], ...kind[1] } : null;
        return { align: b.align && b.align !== 'left' ? b.align : null, indent: b.indent > 0 && !(b.firstIndent < 0) ? Math.min(12, Math.round(b.indent / 24)) : 0, change };
    }

    /** Keep the comments on pieces that are no text here. */
    drift(runs) { this.adrift.push(...runs.flatMap((r) => r.comments || [])); }

    /**
     * The break at the end of the last of the lines `out` was changed, and no line
     * follows: when all of the last ones was put in or taken out, it is the break
     * before the first of them that was.
     */
    leave(out) {
        const change = this.pending, type = change?.kind === 'insert' ? 'inserted' : 'deleted';
        this.pending = null;
        for (let i = out.length - 1; change && i >= 0; i--) {
            const n = out[i];
            if ((n.type !== 'paragraph' && n.type !== 'heading') || !n.children.every((c) => c.marks.some((m) => m.type === type))) return;
            if (n.attrs.change) continue;
            out[i] = n.withAttrs({ change });
            return;
        }
    }

    // ── Blocks ──

    all(list) {
        const out = [];
        for (let i = 0; i < list.length; i++) {
            const b = list[i], listing = this.listing(list, i);
            if (listing || !['heading', 'paragraph', 'list', 'quote'].includes(b.type) || isCaption(b) || formulaOf(b) || isPicture(b)) this.leave(out);
            if (listing) {
                out.push(listing.node);
                i = listing.last;
                this.pending = null;
            } else if (isCaption(b) && (list[i + 1]?.type === 'table' || isPicture(list[i + 1]) || out.at(-1)?.type === 'figure')) {
                const { id, runs } = captionOf(b), last = out.at(-1);
                if (list[i + 1]?.type === 'table') this.drift(runsOf(b));
                if (list[i + 1]?.type === 'table') out.push(...this.block(list[++i], { id, caption: wordsOf(runs).trim() }));
                else if (last?.type === 'figure' && !last.children.length) out.splice(-1, 1, node('figure', { ...last.attrs, id }, this.inline(runs)));
                else if (isPicture(list[i + 1])) out.push(node('figure', { ...this.figure(list[++i]).attrs, id }, this.inline(runs)));
                else out.push(...this.block(b));
                this.pending = null;
            } else out.push(...this.block(b));
        }
        return out.length ? out : [paragraph()];
    }

    block(b, more = {}) {
        switch (b.type) {
            case 'heading': {
                const runs = runsOf(b).map((r) => ({ ...r })), numbered = !this.numbers || NUMBER.test(wordsOf(runs));
                if (this.numbers && numbered && runs[0].text !== undefined) runs[0].text = runs[0].text.replace(NUMBER, '');
                const kept = this.targets.has(b.id) ? b.id : null;
                return [...this.pageBreak(b, `Heading ${b.level}`), node('heading', { ...this.line(b), level: b.level, id: kept, numbered }, this.inline(runs))];
            }
            case 'paragraph': {
                const formula = formulaOf(b);
                if (formula || isPicture(b)) {
                    this.pending = null;
                    if (formula) this.drift(runsOf(b));
                    return [formula || this.figure(b)];
                }
                const name = lookName(b.style), style = name === 'Normal' || /^(toc|index) ?(\d|heading)$|^bibliography$/i.test(name) ? null : name;
                return [...this.pageBreak(b, name), node('paragraph', { ...this.line(b), style }, this.inline(runsOf(b)))];
            }
            case 'quote': return [node('quote', null, this.all(b.blocks))];
            case 'list': return [this.list(b)];
            case 'table': return this.table(b, more);
        }
        this.pending = null;
        if (b.type === 'code') return [node('code', null, b.text || null)];
        if (b.type === 'rule') return [node('rule')];
        return b.type === 'pageBreak' || (b.type === 'section' && b.start !== 'continuous') ? [node('pageBreak')] : [];
    }

    /** A break before a line, unless all lines of its style begin a page. */
    pageBreak(b, name) {
        const [all, some] = this.breaks.get(name) || [0, 0];
        return b.pageBreakBefore && all !== some ? [node('pageBreak')] : [];
    }

    figure(b) {
        const r = isPicture(b);
        this.drift([r]);
        return node('figure', { src: pictureSrc(r.image), alt: r.alt || '', width: r.width || null, height: r.height || null, align: b.align === 'left' || b.align === 'right' ? b.align : null });
    }

    list(b) {
        const first = (item) => item.blocks[0]?.runs?.[0], boxed = (r) => r && (r.check !== undefined || /^[\u2610-\u2612]/.test(r.text || ''));
        const task = !b.ordered && b.items.every((i) => boxed(first(i)));
        const items = b.items.map((item) => {
            if (!task) return node('item', null, this.all(item.blocks));
            const [head, ...rest] = item.blocks, runs = head.runs.map((r) => ({ ...r })), r = runs[0], done = r.check ?? r.text[0] !== '\u2610';
            if (r.check !== undefined) runs.shift();
            else r.text = r.text.slice(1);
            if (runs[0]?.text) runs[0].text = runs[0].text.replace(/^\s/, '');
            return node('item', { done }, this.all([{ ...head, runs }, ...rest]));
        });
        return node('list', { kind: task ? 'task' : b.ordered ? 'number' : 'bullet', start: b.start ?? 1, format: b.ordered ? b.format || null : null }, items);
    }

    table(b, { id = null, caption = null }) {
        const kept = b.rows.filter((r) => !(r.changes || []).some((c) => kindOf(c) === 'delete')), valigns = ['top', 'middle', 'bottom'];
        const rows = kept.map((row) => node('row', null, row.cells.map((c) => {
            this.pending = null;
            const inside = this.all(c.blocks);
            this.leave(inside);
            return node('cell', { colspan: c.colspan || 1, rowspan: c.rowspan || 1, header: !!row.header, fill: c.fill || null, valign: valigns.includes(c.valign) ? c.valign : null }, inside);
        })));
        this.pending = null;
        // Columns that share the page alike need no widths of their own.
        const widths = (b.widths || []).map((w) => w / PT), total = widths.reduce((a, w) => a + w, 0), alike = widths.every((w) => Math.abs(w - widths[0]) < 1) && Math.abs(total - this.wide) < 4;
        const made = squared(rows, alike ? [] : widths);
        return made ? [made.withAttrs({ id, caption })] : [];
    }

    /** A listing that begins at `i`, its heading with it: `{ node, last }`, or null. */
    listing(list, i) {
        const styled = (b, test) => b?.type === 'paragraph' && test.test(keyOf(b.style)), headed = styled(list[i], /^(toc|index)heading$/), at = headed ? i + 1 : i;
        const title = headed ? wordsOf(runsOf(list[i])).trim() : '';
        const make = (kind, last, more = {}) => ({ node: node('listing', { kind, title: title === this.words[kind] ? null : title, ...more }), last });
        const end = (test) => {
            let last = at;
            while (styled(list[last + 1], test)) last++;
            return last;
        };
        if (styled(list[at], /^(toc\d|tableoffigures)$/)) {
            const last = end(/^(toc\d|tableoffigures)$/), label = [...this.labels].find((l) => new RegExp(`^${l.replace(/[^\p{L}\p{N}\s]/gu, '\\$&')}\\s\\d`, 'u').test(wordsOf(runsOf(list[at]))));
            if (label || keyOf(list[at].style) === 'tableoffigures') return make(label === this.words.table ? 'tables' : 'figures', last);
            const seen = Math.max(...list.slice(at, last + 1).map((b) => Number(/\d$/.exec(b.style)?.[0]) || 1));
            return make('contents', last, { levels: seen < Math.min(3, this.deepest) ? seen : 3 });
        }
        if (this.references.size && styled(list[at], /^bibliography$/)) return make('sources', end(/^bibliography$/));
        if (this.indexed && styled(list[at], /^index\d$/)) return make('index', end(/^index\d$/));
        // One with nothing to list has only its heading.
        const kind = headed && KINDS.find((k) => this.words[k] === title);
        return kind ? make(kind, i) : null;
    }

    // ── Settings ──

    paper() {
        const { page = {}, styles = {}, properties = {} } = this.content, looks = {}, normal = styles.Normal || {};
        for (const given in styles) {
            const s = styles[given], name = lookName(given), heading = /^Heading/.test(name);
            if (/^(toc|index) ?(\d|heading)$|^(bibliography|table of figures)$/i.test(given)) continue;
            const look = looks[name] = {};
            for (const k of ['font', 'size', 'bold', 'italic', 'color', 'before', 'after', 'line', 'align']) if (s[k] !== undefined) look[k] = s[k];
            if (heading) {
                look.size ??= normal.size;
                look.bold ??= false;
            }
            // Text is black where nothing says otherwise.
            if (look.color === '#000000') delete look.color;
            if (look.italic === false && !LOOKS[name]?.italic) delete look.italic;
            const [all, some] = this.breaks.get(name) || [0, 0];
            if (s.pageBreakBefore || (some && all === some && name !== 'Normal')) look.page = true;
        }
        const title = properties.title || '', author = properties.creator === 'Write' ? '' : properties.creator || '';
        const header = this.edge('header', title), footer = this.edge('footer', title), { firstHeader, firstFooter } = this.content;
        const bare = (header && firstHeader && !this.edge('firstHeader', title)) || (footer && firstFooter && !this.edge('firstFooter', title));
        return { title, author, looks, header, footer, firstPage: !bare, ...(page.size ? { page: this.sheet(page) } : {}) };
    }

    sheet({ size: [w, h], landscape, margin }) {
        const small = Math.min(w, h), large = Math.max(w, h), name = Object.keys(SIZES).find((k) => Math.abs(SIZES[k][0] - small) < 2 && Math.abs(SIZES[k][1] - large) < 2);
        return { size: name || [w, h], landscape: !!landscape, ...(margin ? { margin } : {}) };
    }

    /** A head or foot as the line it is here: its parts with | between them. */
    edge(kind, title) {
        const said = (blocks) => blocks.map((b) => (b.blocks ? said(b.blocks) : runsOf(b).map((r) => (r.field === 'page' ? '{page}' : r.field === 'pages' ? '{pages}' : /^STYLEREF\s/i.test(r.instr || '') ? '{chapter}' : r.text || '')).join('').replace(/\t+/g, ' | ')))
            .join(' ').trim();
        const blocks = this.content[kind] || [], [table] = blocks.filter((b) => b.type === 'table');
        const parts = table ? table.rows[0].cells.map((c) => said(c.blocks)) : [said(blocks)];
        return parts.map((p) => (title && p === title ? '{title}' : p)).join(' | ');
    }

    /** The style whose words the citations of the file have. */
    citeStyle() {
        const { said, references } = this, items = [...references.values()];
        const score = (style) => {
            const { cites } = citing({ items, style, language: this.settings.language.slice(0, 2) }).run(said.map((s) => s.cluster));
            return cites.filter((c, i) => textOf(c) === said[i].words).length;
        };
        return Object.keys(STYLES).map((s) => [s, score(s)]).reduce((best, one) => (one[1] > best[1] ? one : best), ['apa', 0])[0];
    }
}

const kindOf = ({ kind }) => ({ insert: 'insert', moveTo: 'insert', delete: 'delete', moveFrom: 'delete' }[kind] || null);
const whoOf = ({ author, date }) => ({ author: author || '', at: date ? new Date(date).getTime() : 0 });

/** The term and the part of it an XE field marks. */
function entryOf(instr) {
    const found = /^XE\s+["\u201c]((?:\\[\s\S]|[^"\\\u201d])*)/i.exec(instr);
    if (!found) return ['', ''];
    const parts = found[1].match(/(?:\\[\s\S]|[^\\:])+/g) || [''];
    return [parts[0], parts.slice(1).join(': ')].map((s) => (s || '').replace(/\\([\s\S])/g, '$1').trim());
}

const threadOf = (c) => ({ id: String(c.id), ...whoOf(c), text: c.text || '', done: !!c.done, replies: (c.replies || []).map((r) => ({ ...whoOf(r), text: r.text || '' })) });

/** `{ doc, settings, comments, lost }` of what `bro.doc.read` gave; `lost` says in words what has no place here. */
export function fromDocx(content) {
    const file = new In(content), blocks = file.all(content.blocks);
    file.leave(blocks);
    const doc = node('doc', null, blocks), references = [...file.references.values()];
    const settings = settingsOf({ ...file.settings, references, ...(references.length ? { citeStyle: file.citeStyle() } : {}) });
    const comments = Object.fromEntries((content.comments || []).filter((c) => file.used.has(String(c.id))).map((c) => [String(c.id), threadOf(c)]));
    const away = (content.comments || []).length - Object.keys(comments).length;
    return { doc, settings, comments, lost: away ? [away === 1 ? 'a comment that is on no text' : `${away} comments that are on no text`] : [] };
}
