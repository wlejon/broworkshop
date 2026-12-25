// place.js — how to speak of an element: in words that a person finds it by, and
// as a selector that a program does.

const short = (s, n = 44) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}\u2026` : t; };
const KINDS = { a: 'link', button: 'button', summary: 'question', img: 'picture', svg: 'drawing', p: 'paragraph', li: 'list item', input: 'field', textarea: 'field', select: 'field', table: 'table', th: 'table cell', td: 'table cell', pre: 'code block', code: 'code', label: 'label', nav: 'navigation', ul: 'list', ol: 'list', dl: 'list', dt: 'entry', dd: 'entry', figure: 'figure', figcaption: 'caption', blockquote: 'quotation', form: 'form', iframe: 'frame', video: 'video', header: 'header', footer: 'footer', section: 'section', main: 'main part', time: 'day' };

/** The text by which assistive technology calls an element. */
export function nameOf(el) {
    const by = el.getAttribute('aria-labelledby');
    if (by) { const t = by.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent || '').join(' ').trim(); if (t) return t; }
    const own = el.getAttribute('aria-label')?.trim();
    if (own) return own;
    const tag = el.localName;
    if (tag === 'img') return el.getAttribute('alt') || el.getAttribute('title') || '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea') {
        const type = el.getAttribute('type');
        if (/^(submit|reset|button)$/.test(type)) return el.getAttribute('value') || (type === 'button' ? '' : type);
        if (type === 'image') return el.getAttribute('alt') || '';
        const label = (el.id && [...el.ownerDocument.querySelectorAll('label')].find((l) => l.getAttribute('for') === el.id)) || el.closest('label');
        return label?.textContent.trim() || el.getAttribute('title') || '';
    }
    let out = '';
    for (const n of el.childNodes) {
        if (n.nodeType === 3) out += n.data;
        else if (n.nodeType === 1 && n.getAttribute('aria-hidden') !== 'true') out += ` ${n.localName === 'svg' ? n.querySelector('title')?.textContent || n.getAttribute('aria-label') || '' : nameOf(n)} `;
    }
    return out.replace(/\s+/g, ' ').trim() || el.getAttribute('title') || '';
}

/** An element's part of the page, in words. */
function region(el) {
    const at = el.closest('header.top, footer, nav, aside, section, article, header, main');
    if (!at || at === el) return el.closest('footer') ? ' in the footer' : '';
    if (at.closest('footer')) return ' in the footer';
    if (at.localName === 'nav') return at.getAttribute('aria-label') ? ` in the navigation \u201c${short(at.getAttribute('aria-label'), 30)}\u201d` : ' in the navigation';
    if (at.localName === 'header' && !at.closest('main')) return ' in the header';
    const h = at.querySelector('h1, h2, h3');
    return h && !h.contains(el) && !el.contains(h) ? ` in \u201c${short(h.textContent, 36)}\u201d` : '';
}

/** `the link “Order” in the header`. */
export function placeOf(el) {
    const tag = el.localName, kind = /^h[1-6]$/.test(tag) ? `heading ${tag.slice(1)}` : KINDS[tag] || `<${tag}${typeof el.className === 'string' && el.className ? ` class="${short(el.className, 30)}"` : ''}>`;
    const words = tag === 'img' ? el.getAttribute('alt') : /^(input|select|textarea)$/.test(tag) ? nameOf(el) : /^(html|body|main|section|article|div|ul|ol|dl|table|nav|header|footer|form)$/.test(tag) ? el.getAttribute('aria-label') : nameOf(el);
    return `the ${kind}${words ? ` \u201c${short(words)}\u201d` : ''}${tag === 'html' || tag === 'body' ? '' : region(el)}`;
}

const escaped = (s) => s.replace(/[^\w\u0080-\uffff-]/g, (c) => `\\${c}`).replace(/^(\d)/, '\\3$1 ');
const step = (el) => `${el.localName}${typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${escaped(c)}`).join('') : ''}`;

/** What an element is, without which of its like it is: findings of the same kind come together by it. */
export const kindOf = (el) => `${el.parentElement && el.parentElement.localName !== 'body' ? `${step(el.parentElement)} > ` : ''}${step(el)}`;

/** A selector for this element alone. */
export function selectorOf(el) {
    const doc = el.ownerDocument, parts = [];
    for (let at = el; at && at !== doc.documentElement; at = at.parentElement) {
        if (at.id) { parts.unshift(`#${escaped(at.id)}`); break; }
        const like = at.parentElement ? [...at.parentElement.children].filter((c) => c.localName === at.localName) : [at];
        parts.unshift(`${step(at)}${like.length > 1 ? `:nth-of-type(${like.indexOf(at) + 1})` : ''}`);
        try { const found = doc.querySelectorAll(parts.join(' > ')); if (found.length === 1 && found[0] === el) break; } catch { /* a longer one is tried */ }
    }
    return parts.join(' > ') || el.localName;
}
