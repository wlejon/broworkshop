// folder.js — a site from and to the disk: a folder of Markdown as pages and
// collections, a built site as a folder, and any folder of HTML as a built site.

import { frontMatter } from './markdown.js';
import { pathOf, tagsOf } from './html.js';

const node = (name) => require(name);
const TEXT = /\.(html?|css|js|mjs|json|xml|svg|txt|md|webmanifest)$|(^|\/)_redirects$/i;
const NOTE = '.site-files.json';         // which files a write put there, so that the next takes away only its own

function* walk(dir, under = '') {
    for (const e of node('fs').readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith('.')) continue;
        if (e.isDirectory()) yield* walk(node('path').join(dir, e.name), `${under}${e.name}/`);
        else yield { path: node('path').join(dir, e.name), name: `${under}${e.name}` };
    }
}

/** All files of a folder: a Map from `notes/a.md` to its text, or its bytes where it is none. */
export function filesIn(dir, most = 5000) {
    const fs = node('fs'), out = new Map();
    for (const { path, name } of walk(dir)) {
        if (out.size >= most) throw new Error(`${dir} has more than ${most} files: it is hardly the folder of a site`);
        out.set(name, TEXT.test(name) ? fs.readFileSync(path, 'utf8') : new Uint8Array(fs.readFileSync(path)));
    }
    return out;
}

/**
 * The Markdown of a folder: `{ pages, collections, files }`, to be put into
 * `site()`. `index.md` is the page of its folder. A folder named in
 * `collections` (`{ blog: { layout, feed, ... } }`) is one, with its texts as
 * items (`2026-03-01-first-loaf.md` has its day in its name) and its `index.md`
 * for title and description. What is in `files/` is copied as it is.
 */
export function readFolder(dir, options = {}) {
    const fs = node('fs'), files = {}, texts = [];
    for (const { path, name } of walk(dir)) {
        if (name.startsWith('files/')) files[name.slice(5)] = { from: path };
        else if (name.endsWith('.md')) texts.push([name, fs.readFileSync(path, 'utf8')]);
    }
    return { ...readTexts(texts, options), files };
}

/** The same from memory: `[[name, text]]` or a Map, of which only what ends in `.md` counts. Each page has its text's name as `from`. */
export function readTexts(texts, { collections = {} } = {}) {
    const pages = {}, lists = {};
    for (const name in collections) lists[name] = { path: `/${name}/`, title: name, ...collections[name], items: [] };
    for (const [name, text] of [...texts].filter(([n]) => n.endsWith('.md')).sort(([a], [b]) => (a < b ? -1 : 1))) {
        let read;
        try { read = frontMatter(text); } catch (e) { throw new Error(`${name}: ${e.message}`); }
        const { data, body } = read, plain = name.replace(/\.md$/, ''), first = body.match(/^\s*#\s+(.+?)\s*$/m), within = plain.split('/')[0], titled = !data.title && first && !body.slice(0, first.index).trim();
        const page = { ...data, from: name, title: data.title || (titled ? first[1].trim() : ''), markdown: titled ? body.slice(first.index + first[0].length) : body };
        if (lists[within] && plain.includes('/')) {
            const rest = plain.slice(within.length + 1), dated = rest.match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
            if (rest === 'index' && lists[within].layout !== 'docs') { const { markdown, ...said } = page; for (const k of ['title', 'description']) if (said[k]) lists[within][k] = said[k]; continue; }
            lists[within].items.push({ slug: rest === 'index' ? '' : dated ? dated[2] : rest.replace(/\/index$/, ''), ...(dated ? { date: dated[1] } : {}), ...page });
        } else pages[plain === 'index' ? '/' : `/${plain.replace(/\/index$/, '')}/`] = page;
    }
    return { pages, collections: lists };
}

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Writes a built site as a folder: only files that differ, and of those there only what an earlier write made is taken away. `{ written, removed, kept }`. */
export function writeSite(built, dir) {
    const fs = node('fs'), path = node('path'), out = { written: [], removed: [], kept: 0 }, note = path.join(dir, NOTE), encoder = new TextEncoder();
    fs.mkdirSync(dir, { recursive: true });
    let before = [];
    if (fs.existsSync(note)) before = JSON.parse(fs.readFileSync(note, 'utf8'));
    else if (fs.readdirSync(dir).length) throw new Error(`${dir} has files that this did not write: give an empty folder, or one that writeSite made`);
    const inside = (name) => { const p = path.join(dir, name), all = path.resolve(dir); if (!path.resolve(p).startsWith(all.endsWith(path.sep) ? all : all + path.sep)) throw new Error(`${name} would be outside of ${dir}`); return p; };
    for (const [name, data] of built.files) {
        const to = inside(name), bytes = typeof data === 'string' ? encoder.encode(data) : data;
        if (fs.existsSync(to) && same(new Uint8Array(fs.readFileSync(to)), bytes)) { out.kept++; continue; }
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, bytes);
        out.written.push(name);
    }
    for (const name of before) if (!built.files.has(name) && fs.existsSync(inside(name))) { fs.unlinkSync(inside(name)); out.removed.push(name); }
    fs.writeFileSync(note, JSON.stringify([...built.files.keys()]));
    return out;
}

/** A folder of HTML, whoever made it, as `judge`, `mend`, `compare` and `serve` take it. `url` is where it is or will be. */
export const readSite = (dir, { url } = {}) => siteOf(filesIn(dir), { url, name: dir });

/** The same from memory: a Map from `about/index.html` to text or bytes. */
export function siteOf(given, { url = 'https://example.org/', name = 'site' } = {}) {
    const files = new Map([...given].map(([k, v]) => [k.startsWith('/') ? k : `/${k}`, v])), pages = [], u = new URL(url), base = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
    for (const [file, text] of files) {
        if (!/\.html?$/i.test(file)) continue;
        const tags = tagsOf(text), moved = tags.some((t) => t.name === 'meta' && /^refresh$/i.test(t.attrs['http-equiv']));
        if (!moved) pages.push({ path: pathOf(file), file, title: tags.find((t) => t.name === 'title')?.text.trim() || '', hidden: tags.some((t) => t.name === 'meta' && t.attrs.name === 'robots' && /noindex/.test(t.attrs.content)) });
    }
    return { name, origin: u.origin, base, design: null, files, pages, redirects: {} };
}
