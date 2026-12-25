// schema.js — what a document may hold: the kinds of nodes and marks, what goes
// in what, and the attributes each has.
//
// A node kind says:
//   group    'block' or 'inline', or null for one that only goes in its owner
//   holds    'inline', 'text' (plain, no marks), 'block', a list of kinds, or
//            null for an atom
//   min      how many children it must have
//   isolates an edit does not reach across its edge (cells)
//   attrs    name -> { value: the default, ok: (v) => boolean }
// A mark kind says its attrs, the marks it puts out (`not`), and whether typing
// at its end goes on with it (`grows`, true unless it says otherwise).

const oneOf = (...list) => (v) => list.includes(v);
const isText = (v) => typeof v === 'string';
const maybe = (ok) => (v) => v === null || ok(v);
const isCount = (v) => Number.isInteger(v) && v >= 1;
const isSize = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isFlag = (v) => typeof v === 'boolean';
const isColor = (v) => isText(v) && /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%/]+\))$/i.test(v);
const isWho = (v) => typeof v === 'object' && isText(v.author) && oneOf('insert', 'delete')(v.kind);

const isThing = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// What a `ref` is to: the name of a heading, figure, table or formula, once something refers to it.
const id = { value: null, ok: maybe(isText) };
const align = { value: null, ok: maybe(oneOf('left', 'center', 'right', 'justify')) };
const line = {
    align,
    indent: { value: 0, ok: (v) => Number.isInteger(v) && v >= 0 && v <= 12 },
    dir: { value: null, ok: maybe(oneOf('ltr', 'rtl')) },
    style: { value: null, ok: maybe(isText) },
    // The break before this block, when it is a tracked change: { kind, author, at }.
    change: { value: null, ok: maybe(isWho) },
};

export const NODES = {
    doc: { group: null, holds: 'block', min: 1, attrs: {} },
    paragraph: { group: 'block', holds: 'inline', min: 0, attrs: line },
    // `numbered` false is for one that has no number where the others do: a preface.
    heading: { group: 'block', holds: 'inline', min: 0, attrs: { ...line, level: { value: 1, ok: (v) => isCount(v) && v <= 6 }, id, numbered: { value: true, ok: isFlag } } },
    quote: { group: 'block', holds: 'block', min: 1, attrs: {} },
    list: {
        group: 'block', holds: ['item'], min: 1,
        attrs: {
            kind: { value: 'bullet', ok: oneOf('bullet', 'number', 'task') },
            start: { value: 1, ok: Number.isInteger },
            format: { value: null, ok: maybe(oneOf('1', 'a', 'A', 'i', 'I')) },
        },
    },
    item: { group: null, holds: 'block', min: 1, attrs: { done: { value: false, ok: isFlag } } },
    table: {
        group: 'block', holds: ['row'], min: 1,
        // One width per column, in CSS pixels, or null for columns that share the page.
        attrs: { widths: { value: null, ok: maybe((v) => Array.isArray(v) && v.every(isSize)) }, id, caption: { value: null, ok: maybe(isText) } },
    },
    row: { group: null, holds: ['cell'], min: 0, attrs: {} },
    cell: {
        group: null, holds: 'block', min: 1, isolates: true,
        attrs: {
            colspan: { value: 1, ok: isCount }, rowspan: { value: 1, ok: isCount },
            header: { value: false, ok: isFlag }, fill: { value: null, ok: maybe(isColor) },
            valign: { value: null, ok: maybe(oneOf('top', 'middle', 'bottom')) },
        },
    },
    // A picture on its own line; its text is the caption. One with a `source`
    // (data and how to draw it) has no `src`: the program draws it (view.js, `say`).
    figure: {
        group: 'block', holds: 'inline', min: 0, isolates: true,
        attrs: {
            src: { value: '', ok: isText }, alt: { value: '', ok: isText },
            width: { value: null, ok: maybe(isSize) }, height: { value: null, ok: maybe(isSize) },
            align, id, source: { value: null, ok: maybe(isThing) },
        },
    },
    code: { group: 'block', holds: 'text', min: 0, isolates: true, attrs: { language: { value: '', ok: isText } } },
    formula: { group: 'block', holds: null, attrs: { latex: { value: '', ok: isText }, mathml: { value: null, ok: maybe(isText) }, id } },
    rule: { group: 'block', holds: null, attrs: {} },
    pageBreak: { group: 'block', holds: null, attrs: {} },
    // What is gathered from the rest of the document, by the program: it says what stands there.
    listing: {
        group: 'block', holds: null,
        attrs: {
            kind: { value: 'contents', ok: oneOf('contents', 'figures', 'tables', 'index', 'sources') },
            title: { value: null, ok: maybe(isText) }, levels: { value: 3, ok: (v) => isCount(v) && v <= 6 },
        },
    },

    text: { group: 'inline', holds: null, attrs: {} },
    break: { group: 'inline', holds: null, attrs: {} },
    image: {
        group: 'inline', holds: null,
        attrs: {
            src: { value: '', ok: isText }, alt: { value: '', ok: isText },
            width: { value: null, ok: maybe(isSize) }, height: { value: null, ok: maybe(isSize) },
        },
    },
    math: { group: 'inline', holds: null, attrs: { latex: { value: '', ok: isText }, mathml: { value: null, ok: maybe(isText) } } },
    note: { group: 'inline', holds: null, attrs: { text: { value: '', ok: isText } } },
    // "Figure 3", "page 12": what is at `to`, as the program says it.
    ref: { group: 'inline', holds: null, attrs: { to: { value: '', ok: isText }, show: { value: 'number', ok: oneOf('number', 'name', 'page') } } },
    // Works cited: `[{ id, at, before }]`, `at` the place in the work and `before` words ahead of it.
    cite: {
        group: 'inline', holds: null,
        attrs: { items: { value: [], ok: (v) => Array.isArray(v) && v.every((i) => isThing(i) && isText(i.id)) }, as: { value: 'usual', ok: oneOf('usual', 'name') } },
    },
    // A place the index leads to. Nothing of it is seen on paper.
    entry: { group: 'inline', holds: null, attrs: { term: { value: '', ok: isText }, sub: { value: '', ok: isText } } },
};

/** The kinds that say more than they hold, a number or a text the program works out (view.js, `say`). */
export const SPOKEN = new Set(['heading', 'figure', 'table', 'formula', 'listing', 'ref', 'cite', 'entry']);

const who = { author: { value: '', ok: isText }, at: { value: 0, ok: (v) => typeof v === 'number' } };

// In the order they are nested in the page, outermost first.
export const MARKS = {
    comment: { attrs: { id: { value: '', ok: isText } }, grows: false, many: true },
    inserted: { attrs: who, not: ['deleted'] },
    deleted: { attrs: who, not: ['inserted'], grows: false },
    link: { attrs: { href: { value: '', ok: isText }, title: { value: null, ok: maybe(isText) } }, grows: false },
    strong: { attrs: {} },
    em: { attrs: {} },
    underline: { attrs: {} },
    strike: { attrs: {} },
    sup: { attrs: {}, not: ['sub'] },
    sub: { attrs: {}, not: ['sup'] },
    highlight: { attrs: { color: { value: '#fff1a8', ok: isColor } } },
    color: { attrs: { color: { value: '#000000', ok: isColor } } },
    font: { attrs: { family: { value: '', ok: isText } } },
    size: { attrs: { pt: { value: 11, ok: isSize } } },
    code: { attrs: {}, not: ['font'], grows: true },
};

const RANK = Object.fromEntries(Object.keys(MARKS).map((name, i) => [name, i]));

/** The marks that say what became of the text rather than how it looks. */
export const REVIEW_MARKS = ['comment', 'inserted', 'deleted'];

function attrsOf(spec, given, what) {
    const out = {};
    for (const name in spec) {
        const v = given && given[name] !== undefined ? given[name] : spec[name].value;
        if (!spec[name].ok(v)) throw new TypeError(`${what}: ${name} cannot be ${JSON.stringify(v)}`);
        out[name] = v;
    }
    for (const name in given || {}) if (!(name in spec)) throw new TypeError(`${what} has no attribute ${name}`);
    return out;
}

export function nodeAttrs(type, given) {
    const spec = NODES[type];
    if (!spec) throw new TypeError(`no such node: ${type}`);
    return attrsOf(spec.attrs, given, type);
}

/** The attributes of `given` that a node of `type` can have, for changing one kind into another. */
export function sharedAttrs(type, given) {
    const out = {};
    for (const name in given) if (NODES[type].attrs[name]) out[name] = given[name];
    return out;
}

/** A mark: `{ type, attrs }`. */
export function mark(type, attrs) {
    const spec = MARKS[type];
    if (!spec) throw new TypeError(`no such mark: ${type}`);
    return { type, attrs: attrsOf(spec.attrs, attrs, type) };
}

export function sameAttrs(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => sameAttrs(a[k], b[k]));
}

export const sameMark = (a, b) => a.type === b.type && sameAttrs(a.attrs, b.attrs);
export const sameMarks = (a, b) => a === b || (a.length === b.length && a.every((m, i) => sameMark(m, b[i])));

/** Whether two marks cannot be on the same text. */
export function excludes(a, b) {
    if (a.type === b.type) return !MARKS[a.type].many || sameMark(a, b);
    return (MARKS[a.type].not || []).includes(b.type) || (MARKS[b.type].not || []).includes(a.type);
}

const order = (a, b) => RANK[a.type] - RANK[b.type] || (JSON.stringify(a.attrs) < JSON.stringify(b.attrs) ? -1 : 1);

export function withMark(marks, m) {
    if (marks.some((o) => sameMark(o, m))) return marks;
    return [...marks.filter((o) => !excludes(o, m)), m].sort(order);
}

export function withoutMark(marks, m) {
    return marks.some((o) => sameMark(o, m)) ? marks.filter((o) => !sameMark(o, m)) : marks;
}

/** Whether a node of `type` may be put in one of `parent`. */
export function mayHold(parent, type) {
    const { holds } = NODES[parent];
    if (holds === null) return false;
    if (holds === 'text') return type === 'text';
    return Array.isArray(holds) ? holds.includes(type) : NODES[type].group === holds;
}

export const isTextblock = (type) => NODES[type].holds === 'inline' || NODES[type].holds === 'text';
export const isInline = (type) => NODES[type].group === 'inline';

/** What is wrong with one node, its children taken as right: a sentence, or null. */
export function fault(node) {
    const spec = NODES[node.type];
    if (!spec) return `no such node: ${node.type}`;
    for (const name in spec.attrs) {
        if (!spec.attrs[name].ok(node.attrs[name])) return `${node.type}: ${name} is ${JSON.stringify(node.attrs[name])}`;
    }
    if (node.type === 'text' && !node.text) return 'a text with nothing in it';
    if (node.children.length < (spec.min || 0)) return `${node.type} is empty`;
    let before = null;
    for (const child of node.children) {
        if (!mayHold(node.type, child.type)) return `${node.type} cannot hold ${child.type}`;
        if (spec.holds === 'text' && child.marks.length) return `${node.type} holds plain text only`;
        if (before && before.type === 'text' && child.type === 'text' && sameMarks(before.marks, child.marks)) return 'two texts that should be one';
        before = child;
    }
    for (let i = 0; i < node.marks.length; i++) {
        const m = node.marks[i];
        if (!MARKS[m.type]) return `no such mark: ${m.type}`;
        if (!isInline(node.type)) return `${node.type} cannot be marked`;
        for (let j = 0; j < i; j++) {
            if (excludes(node.marks[j], m)) return `${node.marks[j].type} and ${m.type} on the same text`;
            if (order(node.marks[j], m) > 0) return 'marks out of order';
        }
    }
    return null;
}
