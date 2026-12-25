// apps/site/text.js: a site as texts turned into a built one, and mended as text. A project is a Map
// from a file's name to its text or bytes. With a `site.json` it is a site to be made: the options of
// lib/site there, a page in each `.md`, pictures in `images/`, and what is copied in `files/`. Without
// one it is a site that is made already: its HTML is shown and judged as it stands.
//
// In a `.md` a section stands between `::: hero` and `:::`. First come its fields, a line each
// (`title: Bread`), and its text; then its items, each under `### Name` with fields and text of its own.
// A line that is only a link is a button.

import * as lib from '/lib/site/index.js';

const { fileAt, mend, readTexts, site, siteOf } = lib;
export const KINDS = ['hero', 'features', 'prices', 'questions', 'gallery', 'quotes', 'facts', 'call', 'contact', 'listing', 'dates', 'find'];
const HEAD = ['title', 'label', 'within','kicker', 'picture', 'alt', 'soft', 'plain', 'columns', 'from', 'count', 'action', 'button', 'id'];
const ITEM = ['picture', 'alt', 'price', 'per', 'chosen', 'name', 'type', 'hint', 'options', 'optional'];

export const isText = (project) => project.has('site.json');
const value = (s) => (s === 'true' ? true : s === 'false' ? false : /^\d+$/.test(s) ? +s : s);

/** Fields, buttons, list and text of some lines. */
function part(lines, keys, where) {
    const out = { fields: {}, buttons: [], list: [], text: '' }, text = [];
    let head = true;
    for (const l of lines) {
        const field = head && l.match(/^([a-z]+):\s*(.*)$/), button = l.trim().match(/^\[([^\]]+)\]\((\S+)\)$/);
        if (field) { if (!keys.includes(field[1])) throw new Error(`${where} has no field "${field[1]}"; it can have ${keys.join(', ')}`); out.fields[field[1]] = value(field[2].trim()); continue; }
        if (l.trim() || Object.keys(out.fields).length) head = false;     // an empty line ends the fields too
        if (button) out.buttons.push([button[1], button[2]]); else text.push(l);
    }
    out.raw = text.join('\n').trim();
    out.list = text.filter((l) => /^\s*[-*]\s/.test(l)).map((l) => l.replace(/^\s*[-*]\s+/, '').trim());
    out.text = text.filter((l) => !/^\s*[-*]\s/.test(l)).join('\n').trim();
    return out;
}

const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));

/** One block as the section of lib/site that it asks for. */
function section(kind, lines, where) {
    const at = lines.findIndex((l) => /^###\s/.test(l)), head = part(at < 0 ? lines : lines.slice(0, at), HEAD, where), items = [];
    for (const l of at < 0 ? [] : lines.slice(at)) { const m = l.match(/^###\s+(.*?)\s*$/); if (m) items.push({ name: m[1], lines: [] }); else items.at(-1).lines.push(l); }
    const o = some({ ...head.fields, text: head.raw }), parts = items.map((i) => ({ name: i.name, ...part(i.lines, ITEM, `${where}, "${i.name}"`) }));
    if (kind === 'hero' || kind === 'call') return lib[kind]({ ...o, ...some({ buttons: head.buttons }) });
    if (kind === 'contact') return lib.contact({ ...o, ...some({ fields: parts.map((p) => some({ name: p.fields.name || lib.slug(p.name), label: p.name, type: p.fields.type, hint: p.fields.hint, optional: p.fields.optional, options: p.fields.options && String(p.fields.options).split(',').map((s) => s.trim()) })) }) });
    if (head.buttons.length) o.more = head.buttons[0];
    if (/^(listing|dates|find)$/.test(kind)) return lib[kind](o);
    const made = {
        features: (p) => { const link = p.name.match(/^\[(.+)\]\((\S+)\)$/); return some({ title: link ? link[1] : p.name, url: link?.[2], text: p.raw, picture: p.fields.picture, ...(p.fields.alt !== undefined ? { alt: p.fields.alt } : {}) }); },
        prices: (p) => some({ name: p.name, price: String(p.fields.price ?? ''), per: p.fields.per, chosen: p.fields.chosen, text: p.text, has: p.list, button: p.buttons[0] }),
        questions: (p) => [p.name, p.raw],
        gallery: (p) => ({ picture: p.fields.picture || '', alt: p.fields.alt, text: p.name }),
        quotes: (p) => ({ text: p.raw, who: p.name }),
        facts: (p) => (p.list.length && !p.text ? { title: p.name, rows: p.list.map((l) => { const [, k, v] = l.match(/^(.*?):\s+(.*)$/) || [0, l, '']; return [k, v]; }) } : { title: p.name, text: p.raw }),
    }[kind];
    return lib[kind]({ ...o, ...(kind === 'questions' && !o.title ? { title: 'Questions' } : {}), items: parts.map(made) });
}

/** A page's Markdown as sections, or null where it has no block. */
export function sectionsOf(text, name = 'the text') {
    const out = [], plain = [], lines = text.split(/\r?\n/), put = () => { const body = plain.splice(0).join('\n').trim(); if (body) out.push(lib.text(body)); };
    let open = null, fenced = false, any = false;
    lines.forEach((l, i) => {
        if (/^\s{0,3}(```|~~~)/.test(l)) fenced = !fenced;
        const mark = !fenced && l.match(/^:::\s*(\S*)\s*$/);
        if (!mark) { (open ? open.lines : plain).push(l); return; }
        if (open) {
            if (mark[1]) throw new Error(`${name}: the block ${open.kind} is not closed with ::: before ${mark[1]} begins`);
            out.push(section(open.kind, open.lines, `${name}: the block ${open.kind}`)); open = null; return;
        }
        if (!KINDS.includes(mark[1])) throw new Error(`${name}: ${mark[1] ? `there is no block ${mark[1]}` : `line ${i + 1} closes a block that is not open`}; there are ${KINDS.join(', ')}`);
        put(); any = true; open = { kind: mark[1], lines: [] };
    });
    if (open) throw new Error(`${name}: the block ${open.kind} is not closed with :::`);
    put();
    return any ? out : null;
}

/** A project built: what lib/site's `build()` gives. What is wrong with a text is thrown with the file's name. */
export function build(project) {
    if (!isText(project)) {
        const built = siteOf(project);
        if (!built.pages.length) throw new Error('There is neither a site.json nor an .html file here');
        return built;
    }
    let options;
    try { options = JSON.parse(project.get('site.json')); } catch (e) { throw new Error(`site.json: ${e.message}`); }
    const images = {}, files = {}, { pages, collections } = readTexts([...project].filter(([, t]) => typeof t === 'string'), { collections: options.collections });
    for (const [name, data] of project) {
        if (/^images\/.+\.(svg|png|jpe?g|webp)$/i.test(name)) images[name.slice(7).replace(/\.\w+$/, '')] = data;
        else if (name.startsWith('files/')) files[name.slice(5)] = data;
    }
    for (const page of Object.values(pages)) { const s = sectionsOf(page.markdown, page.from); if (s) { page.sections = s; delete page.markdown; } }
    for (const p of [...Object.values(pages), ...Object.values(collections).flatMap((c) => c.items)]) if (!p.title) throw new Error(`${p.from} has no title: begin it with "# A title", or with title: between two lines of ---`);
    return site({ ...options, pages, collections, images, files }).build();
}

/** Lines outside of code, each put through `change(line)`. */
function eachLine(text, change) {
    let fenced = false;
    return text.split('\n').map((l) => { if (/^\s{0,3}(```|~~~)/.test(l)) { fenced = !fenced; return l; } return fenced ? l : change(l); }).join('\n');
}

/**
 * Mends a project: `{ project, did: [{ file, what }] }`. HTML gets what lib/site's `mend` does. In
 * Markdown links are led past redirects and to the whole address, a second title in the text becomes a
 * heading 2, and a heading that skips a level comes up to the one that is missing.
 */
export function mendProject(project, built = build(project)) {
    const out = new Map(project), did = [];
    if (!isText(project)) {
        const m = mend(built);
        for (const [file, data] of m.built.files) if (data !== built.files.get(file)) out.set(file.slice(1), data);
        return { project: out, did: m.did.map((d) => ({ file: d.page, what: d.what })) };
    }
    const moved = new Map(Object.entries(built.redirects).map(([k, v]) => [k.replace(/\/$/, ''), v]));
    for (const page of built.pages) {
        const file = page.from, text = file && project.get(file);
        if (!text) continue;
        const say = (what) => did.push({ file, what }), front = text.match(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/)?.[0] || '';
        let level = 1, titled = /^title:/m.test(front);
        const body = eachLine(text.slice(front.length), (l) => {
            const head = l.match(/^(#{1,6})(\s+.*)$/);
            let line = l;
            if (head) {
                let n = head[1].length;
                if (n === 1 && !titled) titled = true;
                else {
                    // In a section's block ### begins an item, which is no heading of the text.
                    const want = n === 1 ? 2 : Math.min(n, level + 1);
                    if (want !== n && !/^:::/m.test(text)) { line = '#'.repeat(want) + head[2]; say(`"${head[2].trim()}" is a heading ${want} now, and was a heading ${n}`); n = want; }
                    level = n;
                }
            }
            return line.replace(/(\]\()(\/[^\s()"]*)/g, (all, open, url) => {
                const [, path, rest] = url.match(/^([^?#]*)(.*)$/), to = moved.get(path.replace(/\/$/, '')), at = fileAt(built, url, page.file);
                const next = to ? to + (to.includes('#') ? '' : rest) : at?.file?.endsWith('/index.html') && !path.endsWith('/') && !/index\.html$/.test(path) ? `${path}/${rest}` : url;
                if (next !== url) say(`the link to ${url} leads to ${next}`);
                return open + next;
            });
        });
        if (front + body !== text) out.set(file, front + body);
    }
    return { project: out, did };
}

/** Where in a file the words of an element stand: `{ from, to }`, or null. */
export function placeIn(text, words) {
    const clean = words.replace(/\s+/g, ' ').trim();
    for (const n of [60, 30, 14]) {
        // Between two words there may be marks that the page does not show.
        const parts = clean.slice(0, n).split(/[^\p{L}\p{N}]+/u).filter(Boolean), m = parts.join('').length > 2 && text.match(new RegExp(parts.join('[^\\p{L}\\p{N}]{1,6}'), 'u'));
        if (m) return { from: m.index, to: m.index + m[0].length };
    }
    return null;
}
