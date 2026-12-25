// index.js — citations and lists of works cited, in any style. See README.md.
//
//     import { citing, readSources, textOf } from '/lib/cite/index.js';
//     const { items } = readSources(bibText);
//     const { cites, entries } = citing({ items, style: 'apa' }).run([{ items: [{ id: 'smith2020', at: '12' }] }]);
//     textOf(cites[0]);        // (Smith, 2020, p. 12)

import { Processor, plainOf, readStyle } from './csl.js';
import { STYLES } from './styles.js';

export { readStyle } from './csl.js';
export { STYLES } from './styles.js';
export { cleaned, dateOf, idOf, nameOf, readSources } from './read.js';

/** What a style is called. */
export const styleName = (style) => new Processor(treeOf(style), new Map()).name;

const read = new Map();

/** A style by its name here, a .csl file's text, or a tree. */
function treeOf(style) {
    if (Array.isArray(style)) return style;
    if (STYLES[style]) return STYLES[style];
    if (!/^\s*</.test(style)) throw new Error(`no such style: ${style}`);
    if (!read.has(style)) read.set(style, readStyle(style));
    return read.get(style);
}

/** `items` (CSL-JSON) in a `style`; its `run` writes all citations of a document (csl.js). */
export function citing({ items, style = 'apa', language = 'en' }) {
    return new Processor(treeOf(style), new Map(items.map((i) => [i.id, i])), language);
}

/** The words of runs. */
export const textOf = plainOf;

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LOOKS = [['em', 'i'], ['strong', 'b'], ['sup', 'sup'], ['sub', 'sub']];
const ADDRESS = /https?:\/\/[^\s<>"]*[^\s<>".,;:)\]]/g;

/** Runs in pieces with `link` where an address stands. */
export function linked(runs) {
    return runs.flatMap((r) => {
        const out = [];
        let at = 0;
        for (const m of r.text.matchAll(ADDRESS)) {
            if (m.index > at) out.push({ ...r, text: r.text.slice(at, m.index) });
            out.push({ ...r, text: m[0], link: m[0] });
            at = m.index + m[0].length;
        }
        if (at < r.text.length) out.push({ ...r, text: r.text.slice(at) });
        return out;
    });
}

/** Runs as HTML, their addresses links. */
export function htmlOf(runs, { links = true } = {}) {
    return (links ? linked(runs) : runs).map((r) => {
        let out = escape(r.text);
        for (const [key, tag] of LOOKS) if (r[key]) out = `<${tag}>${out}</${tag}>`;
        if (r.caps) out = `<span style="font-variant: small-caps">${out}</span>`;
        return r.link ? `<a href="${escape(r.link)}">${out}</a>` : out;
    }).join('');
}

/** A work in a few words, to find it in a list by. */
export function shortOf(item) {
    const people = item.author || item.editor || [], names = people.slice(0, 2).map((n) => n.family || n.literal || n.given).join(' and ') + (people.length > 2 ? ' et al.' : '');
    return { who: names, when: String(item.issued?.['date-parts']?.[0]?.[0] || item.issued?.literal || ''), title: String(item.title || item.id).replace(/<\/?\w+>/g, '') };
}

/** The items whose people, year, title or id have all the words of `query`. */
export function findSources(items, query) {
    const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), words = plain(query).split(/\s+/).filter(Boolean);
    return items.filter((i) => {
        const all = plain([i.id, i.title, i['container-title'], shortOf(i).when, ...[...(i.author || []), ...(i.editor || [])].map((n) => `${n.given || ''} ${n.family || n.literal || ''}`)].join(' '));
        return words.every((w) => all.includes(w));
    });
}
