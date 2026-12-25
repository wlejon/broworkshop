// book.js — what a document says that it does not hold: the numbers of its
// headings, figures, tables and equations, the words of its references and
// citations, its table of contents, index and lists. All of it is worked out
// from the document and its settings, for the page (lib/prose view.say), for
// paper, and for other files.
//
//     const book = new Book(doc, settings);
//     view.say(book.list(pageOf));                    // on the screen, with page numbers
//     toHTML(doc, { say: book.sayer({ paper: true }) });  // on paper, which finds its own
//
// A figure or a table has a number when it has a caption or something refers to
// it, an equation only when something does. What can be gone to has a key that
// is an `href` in all of this: '#h3' is the third heading.

import { citing, htmlOf } from '/lib/cite/index.js';
import { escape } from '/lib/prose/html.js';
import { SPOKEN } from '/lib/prose/index.js';
import { markup } from './figures.js';
import { textWidth } from './paper.js';

export const LANGUAGES = [['en', 'English'], ['en-GB', 'English (UK)'], ['de', 'Deutsch'], ['fr', 'Fran\u00e7ais'], ['es', 'Espa\u00f1ol']];

const WORDS = {
    en: { section: 'Section', figure: 'Figure', table: 'Table', page: 'page', contents: 'Contents', figures: 'Figures', tables: 'Tables', index: 'Index', sources: 'References' },
    de: { section: 'Abschnitt', figure: 'Abbildung', table: 'Tabelle', page: 'Seite', contents: 'Inhalt', figures: 'Abbildungen', tables: 'Tabellen', index: 'Register', sources: 'Literatur' },
    fr: { section: 'Section', figure: 'Figure', table: 'Tableau', page: 'page', contents: 'Table des mati\u00e8res', figures: 'Figures', tables: 'Tableaux', index: 'Index', sources: 'Bibliographie' },
    es: { section: 'Secci\u00f3n', figure: 'Figura', table: 'Tabla', page: 'p\u00e1gina', contents: '\u00cdndice', figures: 'Figuras', tables: 'Tablas', index: '\u00cdndice alfab\u00e9tico', sources: 'Bibliograf\u00eda' },
};

export const wordsIn = (language) => WORDS[String(language || 'en').slice(0, 2).toLowerCase()] || WORDS.en;

const KEYS = { heading: 'h', figure: 'f', table: 't', formula: 'e', entry: 'i' };
const LETTER = 28;      // lines of the index in one piece, two columns of half as many

const briefs = new WeakMap();

/** What in a top block speaks, and how far into it each is. */
function briefOf(block) {
    let out = briefs.get(block);
    if (out) return out;
    out = SPOKEN.has(block.type) ? [{ at: 0, node: block }] : [];
    block.walk((n, at) => {
        if (SPOKEN.has(n.type)) out.push({ at, node: n });
        return true;
    }, 1);
    briefs.set(block, out);
    return out;
}

/** The last few answers of lib/cite: the citations of a document seldom change. */
const cited = [];

function citedOf(nodes, { references, citeStyle, language }) {
    const old = cited.find((c) => c.references === references && c.style === citeStyle && c.language === language && c.of.length === nodes.length && c.of.every((a, i) => a === nodes[i].attrs));
    if (old) return old.made;
    const clusters = nodes.map((n) => n.attrs);
    let made;
    try {
        const processor = citing({ items: references, style: citeStyle, language: language.slice(0, 2) });
        made = { ...processor.run(clusters), hanging: processor.hanging };
    } catch (e) {
        made = { cites: clusters.map((c) => [{ text: `(${c.items.map((i) => i.id).join(', ')})` }]), entries: [], missing: [], hanging: false, wrong: e.message };
    }
    cited.unshift({ references, style: citeStyle, language, of: nodes.map((n) => n.attrs), made });
    cited.length = Math.min(cited.length, 4);
    return made;
}

export class Book {
    constructor(doc, settings) {
        this.doc = doc;
        this.settings = settings;
        this.words = wordsIn(settings.language);
        /** Every node that speaks, in order: `{ pos, node, type, nth, key, number, name, level }`, `nth` of its type from 0. */
        this.items = [];
        let pos = 0;
        for (const block of doc.children) {
            for (const { at, node } of briefOf(block)) this.items.push({ pos: pos + at, node, type: node.type, key: '', number: '', name: '' });
            pos += block.size;
        }
        this.ids = new Map();
        this.number();
    }

    of(type) { return this.items.filter((i) => i.type === type); }

    number() {
        const { settings } = this, referred = new Set(this.of('ref').map((i) => i.node.attrs.to)), count = {}, level = [0, 0, 0, 0, 0, 0];
        let figures = 0, tables = 0, equations = 0;
        for (const i of this.items) {
            const { node, type } = i, { attrs } = node, wanted = !!attrs.id && referred.has(attrs.id);
            i.nth = count[type] ?? 0;
            count[type] = i.nth + 1;
            if (KEYS[type]) i.key = `${KEYS[type]}${count[type]}`;
            if (type === 'heading') {
                i.level = attrs.level;
                i.name = node.textContent.replace(/\s+/g, ' ').trim();
                if (settings.numbers && attrs.numbered) {
                    level[i.level - 1]++;
                    level.fill(0, i.level);
                    i.number = level.slice(level.findIndex(Boolean), i.level).join('.');
                }
            } else if (type === 'figure') {
                i.name = node.textContent.trim();
                if (i.name || wanted) i.number = String(++figures);
            } else if (type === 'table') {
                i.name = attrs.caption || '';
                if (attrs.caption !== null && (i.name || wanted)) i.number = String(++tables);
            } else if (type === 'formula' && wanted) i.number = String(++equations);
            if (attrs.id && !this.ids.has(attrs.id)) this.ids.set(attrs.id, i);
        }
    }

    /** What a reference to something says: "Section 1.2", "Figure 3", "(4)". */
    labelOf({ type, number, name }) {
        if (type === 'formula') return `(${number})`;
        if (!number) return name;
        return `${this.words[type === 'heading' ? 'section' : type]} ${number}`;
    }

    /** What can be referred to: `{ pos, type, key, label, name }`. */
    targets() {
        return this.items.filter((i) => (i.type === 'heading' && i.name) || i.type === 'figure' || i.type === 'table' || i.type === 'formula')
            .map((i) => ({ pos: i.pos, type: i.type, key: i.key, label: this.labelOf(i), name: i.name || i.node.attrs.latex || i.node.attrs.alt || '' }));
    }

    /** Where a key leads, or null. */
    find(key) {
        const [, kind, n] = /^([a-z])(\d+)$/.exec(key) || [];
        if (kind === 's') return this.of('listing').find((i) => i.node.attrs.kind === 'sources')?.pos ?? null;
        return this.items.find((i) => i.key && i.key === `${kind}${n}`)?.pos ?? null;
    }

    get chapters() { return this.items.filter((i) => i.type === 'heading' && i.level === 1); }

    /** The citations and the list of works, written in the style. */
    get citations() {
        if (!this.written) {
            this.written = citedOf(this.of('cite').map((i) => i.node), this.settings);
            const listed = this.of('listing').some((i) => i.node.attrs.kind === 'sources');
            this.works = new Map(listed ? this.written.entries.map((e, n) => [e.id, `s${n + 1}`]) : []);
        }
        return this.written;
    }

    // ── Saying it ──

    /** For `view.say`: what stands at each place, with the pages `pageOf(pos)` gives. */
    list(pageOf) {
        const out = [], state = { paper: false, pageOf };
        for (const i of this.items) {
            const said = this.say(i, state);
            if (said?.number || said?.html) out.push({ pos: i.pos, ...said });
        }
        return out;
    }

    /**
     * For `toHTML` and `toMarkdown`, which ask of nodes in order. On `paper` the
     * pages are left to the printing, by links of the class `to` (at the end of a
     * line) and `pg`; `pageOf` then only tells which places of the index are on one page.
     */
    sayer({ paper = false, pageOf = null } = {}) {
        const state = { paper, pageOf };
        let at = 0;
        return (node) => {
            // Markdown asks only of what it has no sign for, and of nodes without their marks.
            let n = at;
            while (n < this.items.length && (this.items[n].type !== node.type || this.items[n].node.attrs !== node.attrs)) n++;
            if (n === this.items.length) return null;
            at = n + 1;
            return this.say(this.items[n], state);
        };
    }

    say(i, state) {
        const { node, type, number } = i, id = state.paper ? i.key || undefined : undefined;
        if (type === 'heading') return { number: number && `${number}\u2002`, id };
        if (type === 'formula') return { number: number && `(${number})`, id };
        if (type === 'figure' || type === 'table') {
            return { number: number && `${this.words[type]} ${number}${i.name ? '. ' : ''}`, html: node.attrs.source ? markup(node, textWidth(this.settings), state.paper) : '', id };
        }
        if (type === 'entry') return { id };
        if (type === 'cite') return { html: this.cite(i) };
        if (type === 'ref') return { html: this.refer(node.attrs, state) };
        return { html: this[node.attrs.kind](node.attrs, state) };
    }

    cite({ node, nth }) {
        const html = htmlOf(this.citations.cites[nth], { links: false }), first = node.attrs.items.map((i) => this.works.get(i.id)).find(Boolean);
        return first ? `<a href="#${first}">${html}</a>` : html;
    }

    refer({ to, show }, { paper, pageOf }) {
        const target = this.ids.get(to), link = (attrs, words) => `<a ${attrs}href="#${target.key}">${escape(words)}</a>`;
        if (!target) return '?';
        if (show !== 'page') return link('', (show === 'name' && target.name) || this.labelOf(target));
        return paper ? link(`class="pg" data-word="${escape(this.words.page)} " `, '') : link('', `${this.words.page} ${pageOf ? pageOf(target.pos) : '?'}`);
    }

    // ── Listings ──

    head({ title, kind }) {
        const words = title ?? this.words[kind];
        return words ? `<p class="head" data-keep="">${escape(words)}</p>` : '';
    }

    /** Lines that lead to places, with their pages at the end. */
    lines(attrs, items, { paper, pageOf }, dress) {
        const line = (i) => {
            const { words, look = '' } = dress(i);
            return paper ? `<p class="line"${look}><a class="to" href="#${i.key}">${escape(words)}</a></p>`
                : `<p class="line"${look}><a href="#${i.key}">${escape(words)}</a><span class="dots"></span><span>${pageOf ? pageOf(i.pos) : ''}</span></p>`;
        };
        return this.head(attrs) + (items.length ? items.map(line).join('') : this.none(paper, 'Nothing to list yet'));
    }

    none(paper, words) { return paper ? '' : `<p class="none">${words}</p>`; }

    contents(attrs, state) {
        const list = this.items.filter((i) => i.type === 'heading' && i.name && i.level <= attrs.levels), top = Math.min(...list.map((i) => i.level));
        return this.lines(attrs, list, state, (i) => ({
            words: `${i.number ? `${i.number}\u2002` : ''}${i.name}`,
            look: i.level > top ? ` style="padding-left: ${(i.level - top) * 1.5}em"` : attrs.levels > top ? ' data-top=""' : '',
        }));
    }

    figures(attrs, state) { return this.lines(attrs, this.items.filter((i) => i.type === 'figure' && i.number), state, (i) => ({ words: `${this.labelOf(i)}${i.name ? `. ${i.name}` : ''}` })); }
    tables(attrs, state) { return this.lines(attrs, this.items.filter((i) => i.type === 'table' && i.number), state, (i) => ({ words: `${this.labelOf(i)}${i.name ? `. ${i.name}` : ''}` })); }

    /** The entries in order: `[{ letter, lines: [{ words, sub, at: [items] }] }]`. */
    entries() {
        const { compare } = new Intl.Collator(this.settings.language, { sensitivity: 'base', numeric: true }), terms = new Map();
        for (const i of this.of('entry')) {
            const { term, sub } = i.node.attrs, key = term.trim();
            if (!key) continue;
            if (!terms.has(key)) terms.set(key, { at: [], subs: new Map() });
            const t = terms.get(key), at = sub.trim() ? t.subs.get(sub.trim()) || t.subs.set(sub.trim(), []).get(sub.trim()) : t.at;
            at.push(i);
        }
        const out = [];
        for (const [words, { at, subs }] of [...terms].sort((a, b) => compare(a[0], b[0]))) {
            const first = words.normalize('NFD')[0].toUpperCase(), letter = /\p{L}/u.test(first) ? first : '';
            if (out.at(-1)?.letter !== letter) out.push({ letter, lines: [] });
            out.at(-1).lines.push({ words, sub: false, at }, ...[...subs].sort((a, b) => compare(a[0], b[0])).map(([w, places]) => ({ words: w, sub: true, at: places })));
        }
        return out;
    }

    index(attrs, { paper, pageOf }) {
        // Of several places on one page only the first is told.
        const pages = (at) => at.filter((i, n) => !pageOf || !n || pageOf(at[n - 1].pos) !== pageOf(i.pos)).map((i) => (paper ? `<a class="pg" data-word="" href="#${i.key}"></a>` : `<a href="#${i.key}">${pageOf ? pageOf(i.pos) : ''}</a>`));
        const line = (l) => `<p class="${l.sub ? 'sub' : 'term'}">${[escape(l.words), ...pages(l.at)].join(', ')}</p>`, groups = this.entries(), out = [];
        for (const { letter, lines } of groups) {
            if (letter) out.push(`<p class="letter" data-keep="">${escape(letter)}</p>`);
            for (let a = 0; a < lines.length;) {
                // A piece does not begin among the parts of a term, unless there are very many.
                let b = Math.min(lines.length, a + LETTER);
                while (b < lines.length && b > a + LETTER / 2 && lines[b].sub) b--;
                const half = a + Math.ceil((b - a) / 2);
                out.push(`<div class="cols"><div>${lines.slice(a, half).map(line).join('')}</div><div>${lines.slice(half, b).map(line).join('')}</div></div>`);
                a = b;
            }
        }
        return this.head(attrs) + (out.length ? out.join('') : this.none(paper, 'Nothing is marked for the index yet'));
    }

    sources(attrs, { paper }) {
        const { entries, hanging } = this.citations;
        const line = (e, n) => {
            const id = paper ? ` id="s${n + 1}"` : '', words = htmlOf(e.runs, { links: true });
            return e.label?.length ? `<p class="source labelled"${id}><span class="label">${htmlOf(e.label, { links: false })}</span>${words}</p>` : `<p class="source${hanging ? ' hang' : ''}"${id}>${words}</p>`;
        };
        return this.head(attrs) + (entries.length ? entries.map(line).join('') : this.none(paper, 'Nothing is cited yet'));
    }
}
