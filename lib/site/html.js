// html.js — markup written with escaping, and markup read and changed tag by tag
// without a document, so that what is not changed keeps every byte.

const NAMES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escape = (s) => String(s).replace(/[&<>"]/g, (c) => NAMES[c]);
const POINTS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
export const unescape = (s) => String(s).replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, x, d, name) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : POINTS[name] ?? m));

class Markup {
    constructor(html) { this.html = html; }
    toString() { return this.html; }
}

/** Text that is markup already, and is not escaped again. */
export const raw = (s) => (s instanceof Markup ? s : new Markup(String(s ?? '')));
export const isMarkup = (v) => v instanceof Markup;

const put = (v) => (v == null || typeof v === 'boolean' ? '' : v instanceof Markup ? v.html : Array.isArray(v) ? v.map(put).join('') : escape(v));

/** Markup from a template: values are escaped, but for markup and lists of it. Null and false are nothing. */
export function h(strings, ...values) {
    let out = strings[0];
    values.forEach((v, i) => { out += put(v) + strings[i + 1]; });
    return new Markup(out);
}

const written = (o) => Object.entries(o).filter(([, v]) => v != null && v !== false).map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escape(v)}"`)).join('');

/** Attributes, each with a space before it; those that are null or false are left out. */
export const attrs = (o) => raw(written(o));

/** The words of markup. */
export const wordsOf = (html) => unescape(String(html).replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<\/?(?:p|div|li|h[1-6]|br|td|th|tr|dt|dd|section|article|figcaption|blockquote|pre)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/** A name for a place in an address: `Crème brûlée, at last` is `creme-brulee-at-last`. */
export const slug = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['\u2019]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'part';

// --- reading ----------------------------------------------------------------------

const INSIDE = `(?:[^>"']|"[^"]*"|'[^']*')*`;
const TAG = new RegExp(`<!--[\\s\\S]*?-->|<(script|style|textarea|title)\\b(${INSIDE})>([\\s\\S]*?)</\\1\\s*>|<(/?)([a-zA-Z][\\w:-]*)(${INSIDE})>`, 'gi');
const ATTR = /([^\s=\/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function readAttrs(text) {
    const out = {};
    for (const m of text.matchAll(ATTR)) {
        const name = m[1].toLowerCase(), value = m[2] ?? m[3] ?? m[4];
        if (!(name in out)) out[name] = value === undefined ? true : unescape(value);
    }
    return out;
}

/**
 * The tags of markup in order: `{ name, close, attrs, at, end, text }`. `end` is
 * where the opening tag ends; `text` is there for a script, a style, a title and
 * a textarea, whose content is no markup.
 */
export function tagsOf(html) {
    const out = [];
    for (const m of html.matchAll(TAG)) {
        const name = m[1] || m[5];
        if (!name) continue;
        const inside = m[1] ? m[2] : m[6];
        out.push({ name: name.toLowerCase(), close: m[4] === '/', attrs: m[4] === '/' ? {} : readAttrs(inside), at: m.index, end: m.index + 1 + (m[4] || '').length + name.length + inside.length + 1, text: m[1] ? m[3] : undefined, selfClosed: /\/\s*$/.test(inside) });
    }
    return out;
}

/** The markup with the attributes that `change(name, attrs, tag)` returns; null leaves a tag as it is. */
export function editTags(html, change) {
    let out = '', at = 0;
    for (const t of tagsOf(html)) {
        if (t.close) continue;
        const next = change(t.name, { ...t.attrs }, t);
        if (!next) continue;
        const name = html.slice(t.at + 1).match(/^[\w:-]+/)[0];
        out += html.slice(at, t.at) + `<${name}${written(next)}${t.selfClosed ? ' /' : ''}>`;
        at = t.end;
    }
    return out + html.slice(at);
}

/** The addresses of a srcset: `[{ url, size }]`. */
export const readSrcset = (text) => String(text).split(/,\s+|,$/).map((s) => s.trim()).filter(Boolean).map((s) => { const [url, size = ''] = s.split(/\s+/); return { url, size }; });

const LINKS = { a: ['href'], area: ['href'], link: ['href'], img: ['src'], source: ['src'], script: ['src'], video: ['src', 'poster'], audio: ['src'], track: ['src'], iframe: ['src'], form: ['action'], image: ['href'], use: ['href'] };

/** The markup with each address put through `to(url, tag, attribute)`. */
export function mapLinks(html, to) {
    return editTags(html, (name, a) => {
        let changed = false;
        const set = (key, value) => { if (value !== a[key]) { a[key] = value; changed = true; } };
        for (const key of LINKS[name] || []) if (typeof a[key] === 'string') set(key, to(a[key], name, key));
        if (typeof a.srcset === 'string') set('srcset', readSrcset(a.srcset).map((s) => `${to(s.url, name, 'srcset')}${s.size && ` ${s.size}`}`).join(', '));
        return changed ? a : null;
    });
}

/** Every address in the markup: `[{ url, tag, attr, attrs }]`. */
export function linksOf(html) {
    const out = [];
    for (const t of tagsOf(html)) {
        for (const key of LINKS[t.name] || []) if (typeof t.attrs[key] === 'string') out.push({ url: t.attrs[key], tag: t.name, attr: key, attrs: t.attrs });
        if (typeof t.attrs.srcset === 'string') for (const s of readSrcset(t.attrs.srcset)) out.push({ url: s.url, tag: t.name, attr: 'srcset', attrs: t.attrs });
    }
    return out;
}

/** Where a page is written: `/about/` is `/about/index.html`. */
export const fileOf = (path) => (path.endsWith('/') ? `${path}index.html` : path);
/** What page a file is, the other way round. */
export const pathOf = (file) => file.replace(/(^|\/)index\.html$/, '$1');

/** An address on the site, made whole from the page it is on; null when it leads elsewhere. */
export function resolve(url, from, origin = '') {
    let u = url;
    if (origin && (u === origin || u.startsWith(`${origin}/`))) u = u.slice(origin.length) || '/';
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(u)) return null;
    const [, path, , hash = ''] = u.match(/^([^?#]*)(\?[^#]*)?(?:#(.*))?$/s), parts = [];
    if (!path) return { path: from, hash };
    for (const p of (path.startsWith('/') ? path : from.replace(/[^/]*$/, '') + path).split('/')) {
        if (p === '..') { if (parts.length > 1) parts.pop(); } else if (p !== '.') parts.push(p);
    }
    let whole = parts.join('/');
    if (/(^|\/)\.\.?$/.test(path) && !whole.endsWith('/')) whole += '/';
    try { whole = decodeURIComponent(whole); } catch { /* one that is badly written is left as it is */ }
    return { path: whole || '/', hash };
}
