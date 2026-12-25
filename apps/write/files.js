// files.js — documents read from files and written to them, by their ending.
//
// HTML is the format that keeps everything: comments and tracked changes are in
// its markup (lib/prose html.js), and the paper, styles, works to cite and
// comment threads in a JSON script a browser passes over; what the program works
// out (numbers, references, listings, drawn figures) is there for the browser.
// Word files keep nearly all of it (docx.js); Markdown and text less. An EPUB is
// only written.

import { PROSE_CSS, documentOf, fromHTML, listChanges, listComments, settled, toHTML, toMarkdown } from '/lib/prose/index.js';
import { Book } from './book.js';
import { toDocx } from './docx.js';
import { fromDocx } from './docx-read.js';
import { cssOf, newSettings, settingsOf } from './paper.js';

const fs = require('fs').promises, path = require('path');

export const OPENS = 'Documents|docx;docm;html;htm;md;markdown;txt';
export const SAVES = 'Documents|docx;html;md;txt';
export const EPUB = 'EPUB|epub';

export const extOf = (file) => path.extname(file).slice(1).toLowerCase();
export const nameOf = (file) => path.basename(file);

const kindOf = (file) => ({ docx: 'docx', docm: 'docx', epub: 'epub', html: 'html', htm: 'html', md: 'markdown', markdown: 'markdown' }[extOf(file)] || 'text');

/** Pictures by a name beside the document, as the page can find them (`out` false), or as they were again. */
function pictures(doc, folder, out) {
    const move = (src) => {
        if (out) {
            const rel = path.isAbsolute(src) ? path.relative(folder, src) : src;
            return path.isAbsolute(rel) || rel.startsWith('..') ? src : rel.replace(/\\/g, '/');
        }
        if (/^[a-z][a-z\d+.-]+:/i.test(src) || path.isAbsolute(src)) return src;
        let name = src;
        try { name = decodeURI(src); } catch { /* A per cent sign that is only that. */ }
        return path.resolve(folder, name).replace(/\\/g, '/');
    };
    const visit = (n) => {
        const kids = n.children.map(visit), same = kids.every((k, i) => k === n.children[i]), made = same ? n : n.copy(kids);
        if (!made.attrs.src) return made;
        const src = move(made.attrs.src);
        return src === made.attrs.src ? made : made.withAttrs({ src });
    };
    return visit(doc);
}

const STORE = /<script type="application\/json" id="write-document">([\s\S]*?)<\/script>/;

/** Read a file: `{ doc, settings, comments }`, of a Word file also `lost`, what was left out, in words. */
export async function readFile(file) {
    const kind = kindOf(file), folder = path.dirname(file);
    if (kind === 'docx') return fromDocx(bro.doc.read(file, { changes: true }));
    const words = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    if (kind === 'text') return { doc: documentOf({ text: words.replace(/\r?\n$/, '') }), settings: newSettings(), comments: {} };
    if (kind === 'markdown') return { doc: pictures(documentOf({ markdown: words }), folder, false), settings: newSettings(), comments: {} };
    let kept = {};
    const found = STORE.exec(words);
    if (found) try { kept = JSON.parse(found[1]); } catch { /* Written by something else: only the text is read. */ }
    const settings = settingsOf(kept.settings);
    if (!found) settings.title = /<title>([^<]*)<\/title>/i.exec(words)?.[1].trim() || '';
    return { doc: pictures(fromHTML(words), folder, false), settings, comments: kept.comments || {} };
}

/** What a page in a browser has for listings, which have no pages there. */
const PAGE_CSS = `
body { max-width: 42rem; margin: 2.5rem auto; padding: 0 1rem; }
body > div[data-latex] { text-align: center; }
[data-listing] p { margin: 0 0 0.3em; }
[data-listing] .head { margin: 1.4em 0 0.6em; font-size: 1.3em; font-weight: 600; }
[data-listing] .letter { margin-top: 0.8em; font-weight: 600; }
[data-listing] .sub { padding-left: 1.5em; }
[data-listing] .cols { display: flex; gap: 2em; }
[data-listing] .cols > div { flex: 1; }
[data-listing] .hang { padding-left: 2em; text-indent: -2em; }
[data-listing] .labelled { display: flex; gap: 0.8em; }`;

/** A page a browser shows as it is here, with what only this program reads beside it. */
function page(doc, settings, comments) {
    const css = `${PROSE_CSS}\n${cssOf(settings.looks)}`.replace(/\.prose(?![\w-])/g, 'body');
    const used = Object.fromEntries(listComments(doc, comments).filter((c) => c.thread).map((c) => [c.id, c.thread]));
    const kept = JSON.stringify({ settings, comments: used }).replace(/</g, '\\u003c');
    // The links of paper lead to ids. Without pages, what would be a page's number is the name of the place, or a number in the order of the places.
    const book = new Book(doc, settings), say = book.sayer({ paper: true }), titles = new Map(book.items.filter((i) => i.key).map((i) => [i.key, book.labelOf(i) || i.name]));
    const said = (node) => {
        const made = say(node);
        if (!made?.html || !/class="(pg|at)"/.test(made.html)) return made;
        let n = 0;
        const html = made.html.replace(/<span class="dots"><\/span><a class="at"[^>]*><\/a>/g, '').replace(/<p[ >]|<a class="pg"[^>]*href="#([^"]*)"><\/a>/g, (all, key) => {
            if (!key) { n = 0; return all; }
            return `<a href="#${key}">${node.type === 'ref' ? escaped(titles.get(key)) : ++n}</a>`;
        });
        return { ...made, html };
    };
    return toHTML(doc, { page: true, title: settings.title, lang: settings.language, say: said, css: `${css}${PAGE_CSS}` })
        .replace('</head>', () => `<script type="application/json" id="write-document">${kept}</script>\n</head>`);
}

const escaped = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

function epub(doc, settings) {
    const { blocks, options, lost } = toDocx(doc, settings, { epub: true }), { Normal, ...looks } = settings.looks;
    // The reader chooses the size and the letters of the text itself.
    const css = cssOf(looks).replace(/\.prose figcaption/g, '[data-style="caption"]').replace(/\.prose /g, '') + '\n[data-style="TOC Heading"] { font-size: 1.3em; font-weight: 600; }';
    return { bytes: bro.doc.toBytes(blocks, { format: 'epub', split: 1, language: settings.language, css, properties: { ...options.properties, creator: settings.author || undefined } }), lost };
}

/** The kind of file for a document that has none yet: Word's, which others can open, or a web page where Word would lose some of it. */
export const kindFor = ({ doc, settings, comments }) => (toDocx(doc, settings, { comments }).lost.length ? 'html' : 'docx');

/** Write a file; `pageOf` (pages.js) tells the pages a Word file says until Word works them out. Gives what it could not keep, in words. */
export async function writeFile(file, { doc, settings, comments }, { pageOf = null } = {}) {
    const kind = kindOf(file), folder = path.dirname(file), clean = settled(doc);
    let lost = [];
    if (kind === 'docx') {
        const made = toDocx(doc, settings, { comments, pageOf });
        ({ lost } = made);
        await fs.writeFile(file, bro.doc.toBytes(made.blocks, made.options));
    } else if (kind === 'epub') {
        const made = epub(clean, settings);
        ({ lost } = made);
        await fs.writeFile(file, made.bytes);
    } else if (kind === 'html') await fs.writeFile(file, page(pictures(doc, folder, true), settings, comments));
    else if (kind === 'markdown') {
        const plain = pictures(clean, folder, true);
        await fs.writeFile(file, toMarkdown(plain, { say: new Book(plain, settings).sayer() }));
    } else await fs.writeFile(file, clean.textContent + '\n');
    return [...lost, ...lossOf(kind, doc, comments)];
}

function lossOf(kind, doc, comments) {
    if (kind === 'html' || kind === 'docx' || kind === 'epub') return [];
    const lost = [], has = new Set();
    doc.walk((n) => {
        has.add(n.type);
        for (const m of n.marks) has.add(m.type);
        return true;
    });
    if (listComments(doc, comments).length) lost.push('comments');
    if (listChanges(doc).length) lost.push('tracked changes');
    if (['ref', 'cite', 'entry', 'listing'].some((m) => has.has(m))) lost.push('references and listings that follow the text');
    if (['color', 'font', 'size', 'highlight', 'underline'].some((m) => has.has(m))) lost.push('colours and fonts');
    if (kind === 'text' && ['table', 'figure', 'image', 'heading', 'list', 'strong', 'em'].some((m) => has.has(m))) lost.push('formatting');
    return lost;
}
