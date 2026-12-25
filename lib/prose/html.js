// html.js — documents from HTML and to it.
//
// `shape` says which element stands for a node and `dress` which for a mark;
// the page (view.js) and `toHTML` both draw from them. `fromHTML` reads any
// HTML, made here or copied from anywhere: it builds nodes of what it knows and
// nothing else gets through, so there is no script, handler, or style to strip.

import { Node, joined, node, paragraph, text } from '/lib/prose/node.js';
import { SPOKEN, mark, sameMark, withMark } from '/lib/prose/schema.js';
import { Grid } from '/lib/prose/grid.js';

export const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** An address that may be followed, or null. */
export function safeLink(href) {
    const plain = String(href || '').replace(/[\u0000-\u0020]/g, '');
    return !plain || /^(javascript|vbscript|data|blob):/i.test(plain) ? null : String(href).trim();
}

/** The address of a picture, or null. */
export function safeImage(src) {
    const plain = String(src || '').replace(/[\u0000-\u0020]/g, '');
    return !plain || /^(javascript|vbscript):/i.test(plain) || (/^data:/i.test(plain) && !/^data:image\//i.test(plain)) ? null : String(src).trim();
}

// ── What a node looks like ─────────────────────────────────────

const css = (o) => Object.keys(o).filter((k) => o[k] != null).map((k) => `${k}: ${o[k]}`).join('; ') || null;
const px = (v) => (v == null ? null : `${Math.round(v * 100) / 100}px`);

function lineAttrs({ attrs }) {
    return {
        'data-style': attrs.style, dir: attrs.dir,
        style: css({ 'text-align': attrs.align, 'margin-inline-start': attrs.indent ? `${attrs.indent * 2}em` : null }),
        'data-change': attrs.change && attrs.change.kind,
        'data-author': attrs.change && attrs.change.author,
    };
}

const picture = (a) => ['img', { src: a.src, alt: a.alt, width: a.width && Math.round(a.width), height: a.height && Math.round(a.height) }];

/** MathML of a formula: as it was given, or made of its LaTeX. */
export function mathOf({ latex, mathml }, display) {
    if (mathml) return mathml;
    if (globalThis.bro?.math?.fromLatex) {
        // One that is only half typed may say nothing yet: it is shown as it is.
        try { return bro.math.fromLatex(latex || '\\square', { display }); } catch { /* below */ }
    }
    return `<math display="${display ? 'block' : 'inline'}"><mtext>${escape(latex)}</mtext></math>`;
}

/**
 * The element of a node: `[tag, attributes, ...children]`, where a child 0 is
 * where its own children go, `{ html }` is markup, and a string is text.
 */
export const SHAPES = {
    paragraph: (n) => ['p', lineAttrs(n), 0],
    heading: (n) => [`h${n.attrs.level}`, { ...lineAttrs(n), 'data-id': n.attrs.id, 'data-plain': n.attrs.numbered ? null : '' }, 0],
    quote: () => ['blockquote', {}, 0],
    list: ({ attrs: a }) => (a.kind === 'number'
        ? ['ol', { start: a.start === 1 ? null : a.start, type: a.format }, 0]
        : ['ul', { 'data-kind': a.kind === 'task' ? 'task' : null }, 0]),
    item: ({ attrs }) => ['li', { 'data-done': attrs.done ? 'true' : null }, 0],
    table: ({ attrs }) => ['table', { style: attrs.widths && css({ width: px(attrs.widths.reduce((a, b) => a + b, 0)) }), 'data-id': attrs.id },
        ...(attrs.caption === null ? [] : [['caption', {}, attrs.caption]]),
        ...(attrs.widths ? [['colgroup', {}, ...attrs.widths.map((w) => ['col', { style: css({ width: px(w) }) }])]] : []), ['tbody', {}, 0]],
    row: () => ['tr', {}, 0],
    cell: ({ attrs: a }) => [a.header ? 'th' : 'td', {
        colspan: a.colspan > 1 ? a.colspan : null, rowspan: a.rowspan > 1 ? a.rowspan : null,
        style: css({ 'background-color': a.fill, 'vertical-align': a.valign }),
    }, 0],
    figure: ({ attrs: a }) => ['figure', { style: css({ 'text-align': a.align }), 'data-id': a.id, 'data-source': a.source && JSON.stringify(a.source) },
        a.source ? ['div', { class: 'prose-drawn', role: 'img', 'aria-label': a.alt || null, 'data-width': a.width, 'data-height': a.height }] : picture(a), ['figcaption', {}, 0]],
    code: ({ attrs }) => ['pre', { 'data-language': attrs.language || null }, ['code', {}, 0]],
    formula: ({ attrs }) => ['div', { class: 'prose-formula', 'data-latex': attrs.latex, 'data-id': attrs.id }, { html: mathOf(attrs, true) }],
    listing: ({ attrs: a }) => ['div', { class: 'prose-listing', 'data-listing': a.kind, 'data-title': a.title, 'data-levels': a.levels === 3 ? null : a.levels }],
    rule: () => ['hr', {}],
    pageBreak: () => ['div', { 'data-page-break': '', style: 'break-after: page' }],
    break: () => ['br', {}],
    image: ({ attrs }) => picture(attrs),
    math: ({ attrs }) => ['span', { class: 'prose-math', 'data-latex': attrs.latex }, { html: mathOf(attrs, false) }],
    note: ({ attrs }) => ['sup', { class: 'prose-note', 'data-note': attrs.text }],
    ref: ({ attrs }) => ['span', { class: 'prose-ref', 'data-ref': attrs.to, 'data-show': attrs.show }],
    cite: ({ attrs }) => ['span', { class: 'prose-cite', 'data-cite': JSON.stringify(attrs.items), 'data-as': attrs.as === 'usual' ? null : attrs.as }],
    entry: ({ attrs }) => ['span', { class: 'prose-entry', 'data-entry': attrs.term, 'data-sub': attrs.sub || null }],
};

/** A shape with what the program says of its node in it: `{ number, html }` (view.js, `say`). */
function told(shape, type, { number, html }) {
    const [, , ...kids] = shape, label = type === 'figure' ? kids[1] : type === 'table' ? kids.find((k) => k[0] === 'caption') : shape;
    if (number && label) label[1] = { ...label[1], 'data-number': number };
    if (html) (type === 'figure' ? kids[0] : shape).push({ html });
    return shape;
}

/** The element of a mark: `[tag, attributes]`. */
export const DRESSES = {
    comment: ({ id }) => ['span', { 'data-comment': id }],
    inserted: ({ author, at }) => ['ins', { 'data-author': author, 'data-at': at || null }],
    deleted: ({ author, at }) => ['del', { 'data-author': author, 'data-at': at || null }],
    link: ({ href, title }) => ['a', { href, title }],
    strong: () => ['strong', {}],
    em: () => ['em', {}],
    underline: () => ['u', {}],
    strike: () => ['s', {}],
    sup: () => ['sup', {}],
    sub: () => ['sub', {}],
    highlight: ({ color }) => ['mark', { style: `background-color: ${color}` }],
    color: ({ color }) => ['span', { style: `color: ${color}` }],
    font: ({ family }) => ['span', { style: `font-family: ${family.replace(/[;{}<>]/g, '')}` }],
    size: ({ pt }) => ['span', { style: `font-size: ${pt}pt` }],
    code: () => ['code', {}],
};

// ── Writing ────────────────────────────────────────────────────

const VOID = new Set(['img', 'hr', 'br', 'col']);

function write([tag, attrs, ...kids], inside) {
    let out = `<${tag}`;
    for (const k in attrs) if (attrs[k] != null) out += ` ${k}="${escape(attrs[k])}"`;
    if (VOID.has(tag)) return out + '>';
    out += '>';
    for (const k of kids) out += k === 0 ? inside : Array.isArray(k) ? write(k, inside) : k.html !== undefined ? k.html : escape(k);
    return `${out}</${tag}>`;
}

/** The LaTeX goes along in the markup, as other programs write it. */
const annotated = (html, latex) => (latex ? html.replace(/^<math([^>]*)>([\s\S]*)<\/math>$/, (_, a, inner) => (
    `<math${a}><semantics><mrow>${inner}</mrow><annotation encoding="application/x-tex">${escape(latex)}</annotation></semantics></math>`)) : html);

/** A line of text; a mark that several pieces have side by side is one element around them, from the `depth`th mark on. */
function writeLine(line, state, depth = 0) {
    let out = '', open = '', taken = 0;     // brackets kept for the next formula, and letters of the next text that are written already
    for (let i = 0; i < line.length;) {
        const n = line[i], m = n.marks[depth], next = line[i + 1];
        let end = i + 1;
        if (m) {
            while (end < line.length && line[end].marks[depth] && sameMark(line[end].marks[depth], m)) end++;
            out += write([...DRESSES[m.type](m.attrs), 0], writeLine(line.slice(i, end), state, depth + 1));
        } else if (n.isText) {
            const s = n.text.slice(taken);
            open = (next?.type === 'math' && !next.marks[depth] && /[([{\u2018\u201c\u00ab]+$/.exec(s)?.[0]) || '';
            out += escape(s.slice(0, s.length - open.length));
            taken = 0;
        } else {
            const own = write(shapeFor(n, state), '');
            // A line does not end between a formula and the bracket or comma that is at it.
            const close = (n.type === 'math' && next?.isText && !next.marks[depth] && /^[)\]}.,;:!?%\u2019\u201d\u00bb]+/.exec(next.text)?.[0]) || '';
            out += open || close ? `<span style="white-space: nowrap">${escape(open)}${own}${escape(close)}</span>` : own;
            taken = close.length;
            open = '';
        }
        i = end;
    }
    return out;
}

const writeAll = (nodes, state) => (nodes.every((n) => n.isInline) ? writeLine(nodes, state) : nodes.map((n) => (n.isInline ? writeLine([n], state) : writeNode(n, state))).join('\n'));

function writeNode(n, state) {
    // The shape first: what is said comes in the order of the document.
    const shape = shapeFor(n, state);
    let inside = writeAll(n.children, state);
    // Readers take the last line end of a code block for its markup.
    if (n.type === 'code' && inside.endsWith('\n')) inside += '\n';
    if (n.isTextblock && n.type !== 'code') {
        // A last line break needs a line after it to be seen, and spaces side by side are to stay.
        if (n.children.at(-1)?.type === 'break') inside += '<br>';
        if (/ {2}|\t|^ | $/.test(n.textContent)) shape[1] = { ...shape[1], style: [shape[1].style, 'white-space: pre-wrap'].filter(Boolean).join('; ') };
    }
    return write(shape, inside);
}

function shapeFor(n, state) {
    if (n.type === 'note') {
        state.notes.push(n.attrs.text);
        return ['sup', { 'data-note': n.attrs.text, title: n.attrs.text }, String(state.notes.length)];
    }
    let shape;
    if (n.type === 'math' || n.type === 'formula') {
        const display = n.type === 'formula', html = annotated(mathOf(n.attrs, display), n.attrs.latex);
        shape = [display ? 'div' : 'span', { 'data-latex': n.attrs.latex, 'data-id': n.attrs.id }, { html }];
    } else shape = [...SHAPES[n.type](n)];
    const said = SPOKEN.has(n.type) && state.say?.(n);
    if (!said) return shape;
    if (said.id) shape[1] = { id: said.id, ...shape[1] };
    return told(shape, n.type, said);
}

/**
 * The document, or a list of nodes, as HTML. `{ page: true }` makes a whole
 * page of it, with `title`, `lang`, `css` and its notes at the end. `say(node)` is
 * asked of every node of a kind in `SPOKEN`, in the order of the document, and
 * answers `{ number, html, id }` or null (view.js, `say`); `id` is what links go to.
 */
export function toHTML(doc, options = {}) {
    const state = { notes: [], say: options.say }, nodes = Array.isArray(doc) ? doc : doc.type === 'doc' ? doc.children : [doc];
    const body = writeAll(nodes, state);
    if (!options.page) return body;
    const notes = state.notes.length ? `\n<section data-notes>\n<ol>\n${state.notes.map((t) => `<li>${escape(t)}</li>`).join('\n')}\n</ol>\n</section>` : '';
    return `<!DOCTYPE html>\n<html${options.lang ? ` lang="${escape(options.lang)}"` : ''}>\n<head>\n<meta charset="utf-8">\n<title>${escape(options.title || '')}</title>\n`
        + `${options.css ? `<style>\n${options.css}\n</style>\n` : ''}</head>\n<body>\n${body}${notes}\n</body>\n</html>\n`;
}

// ── Reading ────────────────────────────────────────────────────

const SKIP = new Set(['script', 'style', 'head', 'title', 'meta', 'link', 'template', 'noscript', 'iframe', 'object', 'embed',
    'input', 'button', 'select', 'textarea', 'svg', 'canvas', 'audio', 'video', 'colgroup', 'col']);
const BLOCK = new Set(['address', 'article', 'aside', 'body', 'center', 'dd', 'details', 'dialog', 'div', 'dl', 'dt', 'fieldset',
    'footer', 'form', 'header', 'hgroup', 'main', 'nav', 'section', 'summary', 'caption', 'figcaption', 'p']);
const TAG_MARKS = {
    b: 'strong', strong: 'strong', i: 'em', em: 'em', cite: 'em', dfn: 'em', var: 'em', u: 'underline', s: 'strike', strike: 'strike',
    sup: 'sup', sub: 'sub', code: 'code', kbd: 'code', samp: 'code', tt: 'code',
};

function styleOf(el) {
    const out = {};
    for (const part of (el.getAttribute('style') || '').split(';')) {
        const at = part.indexOf(':');
        if (at > 0) out[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).replace(/!important/i, '').trim();
    }
    return out;
}

const pick = (v, ...list) => (list.includes(v) ? v : null);
const count = (v) => Math.max(1, Math.min(1000, parseInt(v, 10) || 1));

function length(v) {
    const m = /^([\d.]+)(px|pt|in|cm|mm)?$/i.exec(String(v || '').trim());
    if (!m || !(Number(m[1]) > 0)) return null;
    return Number(m[1]) * { px: 1, pt: 4 / 3, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 }[(m[2] || 'px').toLowerCase()];
}

function add(marks, type, attrs) {
    try { return withMark(marks, mark(type, attrs)); } catch (e) {
        if (e instanceof TypeError) return marks;
        throw e;
    }
}

/** A colour that says one, or null. */
const colorOf = (v) => (v && !/^(transparent|inherit|initial|unset|none|currentcolor|windowtext)$/i.test(v) ? v : null);

function marksOf(el, tag, style, marks, options) {
    if (options.review && el.hasAttribute('data-comment')) marks = add(marks, 'comment', { id: el.getAttribute('data-comment') });
    if (tag === 'ins' || tag === 'del') {
        if (options.review && el.hasAttribute('data-author')) {
            marks = add(marks, tag === 'ins' ? 'inserted' : 'deleted', { author: el.getAttribute('data-author'), at: Number(el.getAttribute('data-at')) || 0 });
        } else marks = add(marks, tag === 'ins' ? 'underline' : 'strike');
    }
    if (tag === 'a' && safeLink(el.getAttribute('href'))) marks = add(marks, 'link', { href: safeLink(el.getAttribute('href')), title: el.getAttribute('title') });
    // <b style="font-weight: normal"> is what some programs wrap all they copy in.
    const weight = style['font-weight'], plain = weight === 'normal' || (Number(weight) > 0 && Number(weight) < 600);
    if (TAG_MARKS[tag] && !(TAG_MARKS[tag] === 'strong' && plain)) marks = add(marks, TAG_MARKS[tag]);
    if (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600) marks = add(marks, 'strong');
    if (/italic|oblique/.test(style['font-style'] || '')) marks = add(marks, 'em');
    const line = `${style['text-decoration'] || ''} ${style['text-decoration-line'] || ''}`;
    if (/underline/.test(line) && tag !== 'a') marks = add(marks, 'underline');
    if (/line-through/.test(line)) marks = add(marks, 'strike');
    if (style['vertical-align'] === 'super') marks = add(marks, 'sup');
    if (style['vertical-align'] === 'sub') marks = add(marks, 'sub');
    const behind = colorOf(style['background-color']), color = colorOf(style.color);
    if (tag === 'mark') marks = add(marks, 'highlight', behind ? { color: behind } : {});
    if (options.styles === false) return marks;
    if (behind && tag !== 'mark') marks = add(marks, 'highlight', { color: behind });
    if (color && tag !== 'a') marks = add(marks, 'color', { color });
    if (style['font-family'] && tag !== 'code' && tag !== 'pre') marks = add(marks, 'font', { family: style['font-family'] });
    const size = length(style['font-size']);
    if (size) marks = add(marks, 'size', { pt: Math.round(size * 7.5) / 10 });
    return marks;
}

function lineOf(el, style, options) {
    const out = {
        align: pick(style['text-align'] || (el.getAttribute('align') || '').toLowerCase(), 'left', 'center', 'right', 'justify'),
        dir: pick((el.getAttribute('dir') || '').toLowerCase(), 'ltr', 'rtl'),
        style: el.getAttribute('data-style') || null,
        indent: Math.max(0, Math.min(12, Math.round((parseFloat(/^([\d.]+)em$/.exec(style['margin-inline-start'] || '')?.[1]) || 0) / 2))),
    };
    const kind = options.review && pick(el.getAttribute('data-change'), 'insert', 'delete');
    if (kind) out.change = { kind, author: el.getAttribute('data-author') || '', at: 0 };
    return out;
}

/** Texts whose spaces are all meant. */
const KEPT = new WeakSet();

/** Read what `el` holds into `out`, inline nodes and blocks as they come. */
function read(el, marks, options, out = []) {
    for (const child of el.childNodes) {
        if (child.nodeType === 3) {
            if (options.pre) {
                child.data.replace(/\r\n?/g, '\n').split('\n').forEach((s, i) => {
                    if (i) out.push(withMarks(node('break'), marks));
                    if (!s) return;
                    out.push(text(s, marks));
                    KEPT.add(out[out.length - 1]);
                });
            } else if (child.data) out.push(text(child.data.replace(/[ \t\n\r\f]+/g, ' '), marks));
        } else if (child.nodeType === 1) readElement(child, marks, options, out);
    }
    return out;
}

const withMarks = (n, marks) => (marks.length ? n.withMarks(marks) : n);

/** What stands for a listing, a reference, works cited or an entry of the index, or null. What it says is worked out again. */
function readSpoken(el) {
    const of = (name) => el.getAttribute(`data-${name}`);
    try {
        if (el.hasAttribute('data-listing')) return node('listing', { kind: of('listing'), title: of('title'), levels: Number(of('levels')) || 3 });
        if (el.hasAttribute('data-ref')) return node('ref', { to: of('ref'), show: of('show') || 'number' });
        if (el.hasAttribute('data-cite')) return node('cite', { items: JSON.parse(of('cite')), as: of('as') || 'usual' });
        if (el.hasAttribute('data-entry')) return node('entry', { term: of('entry'), sub: of('sub') || '' });
    } catch (e) {
        // Another program's attribute of the same name.
        if (!(e instanceof TypeError || e instanceof SyntaxError)) throw e;
    }
    return null;
}

function readElement(el, marks, options, out) {
    const tag = el.tagName.toLowerCase(), style = styleOf(el);
    if (tag === 'math') return void out.push(readMath(el, el.getAttribute('display') === 'block', marks));
    if (el.hasAttribute('data-latex')) {
        const latex = el.getAttribute('data-latex'), inner = el.querySelector('math'), display = tag === 'div';
        const mathml = latex || !inner ? null : cleanMath(inner);
        return void out.push(display ? node('formula', { latex, mathml, id: el.getAttribute('data-id') || null }) : withMarks(node('math', { latex, mathml }), marks));
    }
    const made = readSpoken(el);
    if (made) return void out.push(made.isInline ? withMarks(made, marks) : made);
    if (el.hasAttribute('data-note')) return void out.push(withMarks(node('note', { text: el.getAttribute('data-note') }), marks));
    if (SKIP.has(tag) || style.display === 'none' || el.hasAttribute('data-notes')) return;
    if (el.hasAttribute('data-page-break')) return void out.push(node('pageBreak'));
    const within = { ...options, pre: options.pre || /^(pre|pre-wrap|break-spaces)$/.test(style['white-space'] || '') };
    switch (tag) {
        case 'br': return void out.push(withMarks(node('break'), marks));
        case 'hr': return void out.push(node(/page/.test(style['break-after'] || style['page-break-after'] || '') ? 'pageBreak' : 'rule'));
        case 'img': {
            const src = safeImage(el.getAttribute('src'));
            if (src) out.push(withMarks(node('image', { src, alt: el.getAttribute('alt') || '', width: length(el.getAttribute('width') || style.width), height: length(el.getAttribute('height') || style.height) }), marks));
            return;
        }
        case 'pre': {
            const named = /language-([\w+#-]+)/.exec(`${el.getAttribute('class')} ${el.querySelector('code')?.getAttribute('class')}`);
            const language = el.getAttribute('data-language') || (named ? named[1] : '');
            return void out.push(node('code', { language }, el.textContent.replace(/\r\n?/g, '\n').replace(/\n$/, '')));
        }
        case 'ul': case 'ol': case 'menu': case 'dir': return void readList(el, tag, marks, within, out);
        case 'table': return void readTable(el, marks, within, out);
        case 'figure': return void readFigure(el, style, marks, within, out);
        case 'blockquote': return void out.push(node('quote', null, blocksOf(read(el, marks, within))));
        case 'li': return void out.push(...blocksOf(read(el, marks, within)));
    }
    const heading = /^h([1-6])$/.exec(tag);
    if (heading || BLOCK.has(tag)) {
        const inner = marksOf(el, tag, { ...style, 'background-color': null }, marks, options);
        const attrs = lineOf(el, style, options), type = heading ? 'heading' : 'paragraph';
        if (heading) Object.assign(attrs, { id: el.getAttribute('data-id') || null, numbered: !el.hasAttribute('data-plain') });
        let kids = read(el, inner, within);
        // A heading that is bold all through is so by being one.
        const bold = (n) => !n.isInline || !(n.isText && n.text.trim()) || n.marks.some((m) => m.type === 'strong');
        if (heading && kids.every(bold)) kids = kids.map((n) => (n.isInline ? n.withMarks(n.marks.filter((m) => m.type !== 'strong')) : n));
        // Blocks in it stand for themselves; a box with only a line in it is a line.
        // An empty box is nothing, an empty paragraph is a line.
        const make = (line) => node(type, heading ? { ...attrs, level: Number(heading[1]) } : attrs, line);
        out.push(...blocksOf(kids, make, tag === 'p' || !!heading));
        return;
    }
    read(el, marksOf(el, tag, style, marks, options), within, out);
}

/** Inline content without the white space the markup was written with, and the break that only held a line open. */
function trimmed(line) {
    const out = [];
    let space = true;
    for (const n of line) {
        if (n.isText && n.text[0] === ' ' && space && !KEPT.has(n)) {
            const rest = n.text.replace(/^ +/, '');
            if (!rest) continue;
            out.push(text(rest, n.marks));
        } else out.push(n);
        space = n.isText ? / $/.test(n.text) : n.type === 'break';
    }
    while (out.length) {
        const last = out[out.length - 1];
        if (last.isText && / $/.test(last.text) && !KEPT.has(last)) {
            const rest = last.text.replace(/ +$/, '');
            out.pop();
            if (rest) {
                out.push(text(rest, last.marks));
                break;
            }
        } else break;
    }
    if (out.length && out[out.length - 1].type === 'break') out.pop();
    return joined(out);
}

/** Mixed nodes as blocks: what is inline between blocks becomes lines, made by `make`. */
function blocksOf(mixed, make = (line) => node('paragraph', null, line), always = true) {
    const out = [];
    let line = [];
    const flush = (last) => {
        const content = trimmed(line), broke = line.some((n) => n.type === 'break');
        if (content.length || (broke && line.length) || (last && always && !out.length)) out.push(make(content));
        line = [];
    };
    for (const n of mixed) {
        if (n.isInline) line.push(n);
        else {
            flush(false);
            out.push(n);
        }
    }
    flush(true);
    return out;
}

function readList(el, tag, marks, options, out) {
    const items = [];
    let tasks = el.getAttribute('data-kind') === 'task';
    for (const c of el.children) {
        const t = c.tagName.toLowerCase();
        if (t === 'ul' || t === 'ol') {
            // A list right in a list belongs to the item before it.
            const inner = [];
            readList(c, t, marks, options, inner);
            const last = items.pop();
            items.push(node('item', last ? last.attrs : null, last ? last.children : [], inner));
        } else if (!SKIP.has(t)) {
            const box = c.querySelector('input[type="checkbox"]');
            if (box && box.closest('li') === c) tasks = true;
            const done = c.getAttribute('data-done') === 'true' || !!(box && box.closest('li') === c && box.hasAttribute('checked'));
            items.push(node('item', { done }, blocksOf(read(c, marks, options))));
        }
    }
    if (!items.length) return;
    const start = parseInt(el.getAttribute('start'), 10);
    out.push(node('list', {
        kind: tasks ? 'task' : tag === 'ol' ? 'number' : 'bullet', start: Number.isInteger(start) ? start : 1,
        format: tag === 'ol' ? pick(el.getAttribute('type'), 'a', 'A', 'i', 'I') : null,
    }, items));
}

function readTable(el, marks, options, out) {
    const caption = [...el.children].find((c) => c.tagName.toLowerCase() === 'caption'), rows = [];
    const visit = (box) => {
        for (const c of box.children) {
            const t = c.tagName.toLowerCase();
            if (t === 'tr') rows.push(c);
            else if (t === 'tbody' || t === 'thead' || t === 'tfoot') visit(c);
        }
    };
    visit(el);
    const made = rows.map((r) => node('row', null, [...r.children].filter((c) => /^t[dh]$/i.test(c.tagName)).map((c) => {
        const style = styleOf(c), attrs = { colspan: count(c.getAttribute('colspan')), rowspan: count(c.getAttribute('rowspan')), header: /^th$/i.test(c.tagName) };
        const valign = pick(style['vertical-align'] || c.getAttribute('valign'), 'top', 'middle', 'bottom'), fill = colorOf(style['background-color'] || style.background || c.getAttribute('bgcolor'));
        const color = fill && add([], 'highlight', { color: fill }).length ? fill : null, align = pick(style['text-align'] || c.getAttribute('align'), 'center', 'right', 'justify');
        const kids = blocksOf(read(c, marks, options), (line) => node('paragraph', { align }, line));
        return node('cell', { ...attrs, valign, fill: color }, kids);
    })));
    const cols = [...el.querySelectorAll('col')].filter((c) => c.closest('table') === el).map((c) => length(styleOf(c).width || c.getAttribute('width')));
    const table = squared(made, cols);
    if (table) out.push(table.withAttrs({ id: el.getAttribute('data-id') || null, caption: caption ? caption.textContent.replace(/\s+/g, ' ').trim() : null }));
}

/** Rows as a table whose grid is whole: spans cut to size and gaps filled. */
export function squared(rows, widths = []) {
    const kept = rows.map((r, y) => r.copy(r.children.map((c) => (c.attrs.rowspan > rows.length - y ? c.withAttrs({ rowspan: rows.length - y }) : c))));
    if (!kept.length) return null;
    let table = new Node('table', { widths: null }, kept, [], '');
    const grid = new Grid(table);
    if (!grid.width) return null;
    if (grid.problems.some((p) => p.startsWith('two cells'))) {
        // Cells over each other: what they hold is kept, how they reach is not.
        return squared(rows.map((r) => r.copy(r.children.map((c) => c.withAttrs({ colspan: 1, rowspan: 1 })))), widths);
    }
    table = node('table', { widths: widths.length === grid.width && widths.every(Boolean) ? widths : null }, kept.map((r, y) => {
        const cells = grid.cells.filter((c) => c.top === y).map((c) => [c.left, c.node]);
        for (let x = 0; x < grid.width; x++) if (!grid.at[y][x]) cells.push([x, node('cell', null, paragraph())]);
        return node('row', null, cells.sort((a, b) => a[0] - b[0]).map((c) => c[1]));
    }));
    return table;
}

function readFigure(el, style, marks, options, out) {
    const img = el.querySelector('img'), src = img && safeImage(img.getAttribute('src')), caption = el.querySelector('figcaption');
    const line = trimmed(caption ? read(caption, marks, options).flatMap((n) => (n.isInline ? [n] : n.isTextblock ? n.children : [])) : []);
    const own = { id: el.getAttribute('data-id') || null, align: pick(style['text-align'], 'left', 'center', 'right') };
    if (el.hasAttribute('data-source')) {
        const drawn = el.querySelector('.prose-drawn'), of = (name) => drawn?.getAttribute(name);
        try {
            return void out.push(node('figure', { ...own, source: JSON.parse(el.getAttribute('data-source')), alt: of('aria-label') || '', width: length(of('data-width')), height: length(of('data-height')) }, line));
        } catch (e) { if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e; }
    }
    if (!src) return void out.push(...blocksOf(read(el, marks, options), undefined, false));
    out.push(node('figure', {
        ...own, src, alt: img.getAttribute('alt') || '',
        width: length(img.getAttribute('width') || styleOf(img).width), height: length(img.getAttribute('height') || styleOf(img).height),
    }, line));
}

// ── Mathematics ────────────────────────────────────────────────

const MATH_TAGS = new Set(('math mrow mi mn mo ms mspace mtext mfrac msqrt mroot mstyle merror mpadded mphantom msub msup msubsup munder mover '
    + 'munderover mmultiscripts mprescripts none mtable mtr mtd semantics').split(' '));
const MATH_ATTRS = new Set(('display displaystyle scriptlevel mathvariant stretchy symmetric fence separator form lspace rspace minsize maxsize '
    + 'largeop movablelimits accent accentunder linethickness width height depth voffset columnspan rowspan dir columnalign').split(' '));

/** MathML with only what MathML has in it. */
function cleanMath(el) {
    if (el.nodeType === 3) return escape(el.data);
    const tag = el.nodeType === 1 ? el.tagName.toLowerCase() : '';
    if (!MATH_TAGS.has(tag)) return '';
    const attrs = [...el.attributes].filter((a) => MATH_ATTRS.has(a.name)).map((a) => ` ${a.name}="${escape(a.value)}"`).join('');
    return `<${tag}${attrs}>${[...el.childNodes].map(cleanMath).join('')}</${tag}>`;
}

function readMath(el, display, marks) {
    const note = [...el.querySelectorAll('annotation')].find((a) => /tex/i.test(a.getAttribute('encoding') || '')), latex = note ? note.textContent : '';
    const attrs = { latex, mathml: latex ? null : cleanMath(el) };
    return display ? node('formula', attrs) : withMarks(node('math', attrs), marks);
}

// ── Whole ──────────────────────────────────────────────────────

/**
 * What HTML says, as nodes: all inline when it has no blocks, else all blocks.
 * `{ styles: false }` leaves colours, fonts and sizes out, `{ review: true }`
 * reads comments and tracked changes of a document written here.
 */
export function nodesOf(html, options = {}) {
    const page = new DOMParser().parseFromString(String(html), 'text/html');
    const mixed = read(page.body, [], options);
    if (mixed.every((n) => n.isInline)) return joined(trimmed(mixed));
    return blocksOf(mixed, undefined, false);
}

export function fromHTML(html, options = {}) {
    const nodes = nodesOf(html, { review: true, ...options }), blocks = nodes.length && nodes[0].isInline ? [paragraph(nodes)] : nodes;
    return node('doc', null, blocks.length ? blocks : paragraph());
}
