// markdown.js — Markdown to the plain HTML of a finished page: headings with
// addresses, nested lists, tables, notes, figures, footnotes, code, and partials
// in double braces. (lib/markdown.js is the one for text that is still coming.)

import { attrs, escape, h, raw, slug } from './html.js';

const MARK = '\u0000';
const NOTES = { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' };
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(.*)$/;
const PARTIAL = /\{\{\s*([\w-]+)((?:\s+(?:[\w-]+=)?(?:"[^"]*"|[^\s}"]+))*)\s*\}\}/g;

/** The value of a line of front matter. */
function value(text) {
    const s = text.trim();
    if (/^".*"$/s.test(s)) return s.slice(1, -1).replace(/\\"/g, '"');
    if (/^'.*'$/s.test(s)) return s.slice(1, -1).replace(/''/g, "'");
    if (/^\[.*\]$/s.test(s)) return (s.slice(1, -1).match(/"[^"]*"|'[^']*'|[^,]+/g) || []).map(value).filter((v) => v !== '');
    if (s === 'true' || s === 'false') return s === 'true';
    if (s === '' || s === 'null' || s === '~') return s === '' ? '' : null;
    return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) ? Number(s) : s;
}

/** A text's front matter and what is after it: `{ data, body }`. Keys with values, and lists; no deeper. */
export function frontMatter(text) {
    const m = String(text).replace(/^\ufeff/, '').match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
    if (!m) return { data: {}, body: String(text) };
    const data = {};
    let key = null;
    m[1].split(/\r?\n/).forEach((line, i) => {
        if (!line.trim() || /^\s*#/.test(line)) return;
        const item = line.match(/^\s*-\s+(.*)$/), pair = line.match(/^([\w-]+)\s*:(?:\s+(.*))?$/);
        if (item && key) { if (!Array.isArray(data[key])) data[key] = []; data[key].push(value(item[1])); } else if (pair) { key = pair[1]; data[key] = value(pair[2] || ''); } else throw new Error(`front matter, line ${i + 2}: "${line.trim()}" is neither "key: value" nor "- item"`);
    });
    return { data, body: m[2] };
}

function argsOf(text) {
    const out = { _: [] };
    for (const m of text.matchAll(/(?:([\w-]+)=)?(?:"([^"]*)"|([^\s"]+))/g)) {
        const v = m[2] ?? value(m[3]);
        if (m[1]) out[m[1]] = v; else out._.push(v);
    }
    return out;
}

/** An address that may be written in a link; null for one that would run something. */
const safe = (url) => (/^(javascript|data|vbscript):/i.test(url.replace(/[\s\u0000-\u001f]/g, '')) ? null : url);

class Reader {
    constructor(options) {
        this.o = options;
        this.headings = [];
        this.taken = options.ids || new Set();
        this.notes = new Map();      // a footnote's name and its text
        this.cited = [];
    }

    /** Text within a line. What is made already waits behind a mark, so that no later rule reads it. */
    inline(text) {
        const kept = [], keep = (html) => { kept.push(String(html)); return `${MARK}${kept.length - 1}${MARK}`; };
        let s = String(text);
        s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, t, code) => keep(h`<code>${code.replace(/^ (.+) $/s, '$1')}</code>`));
        s = s.replace(/\\([\\`*_{}\[\]()#+\-.!|<>~])/g, (_, c) => keep(escape(c)));
        s = s.replace(PARTIAL, (_, name, args) => keep(this.partial(name, args)));
        s = s.replace(/<(https?:\/\/[^\s>]+|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)>/g, (_, url) => keep(h`<a href="${/^http/.test(url) ? url : `mailto:${url}`}">${url}</a>`));
        s = s.replace(/<\/?(?:kbd|sup|sub|abbr|mark|small|br|wbr|time|cite|q|dfn|i|b)\b[^<>]*>/gi, (tag) => (/\son\w+\s*=/i.test(tag) ? tag : keep(tag)));
        s = s.replace(/!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)/g, (_, alt, src, title) => keep(this.picture(src, { alt, title })));
        s = s.replace(/\[\^([^\]\s]+)\]/g, (m, name) => (this.notes.has(name) ? keep(this.cite(name)) : m));
        s = escape(s);
        s = s.replace(/\[((?:[^\[\]]|\[[^\]]*\])+)\]\(([^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+&quot;(.*?)&quot;)?\)/g, (m, words, url, title) => {
            const to = safe(url);
            return to === null ? m : `${keep(raw(`<a href="${to}"${title ? ` title="${title}"` : ''}>`))}${words}${keep(raw('</a>'))}`;
        });
        s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w*])\*(?=\S)([^*]*?[^\s*])\*(?!\*)/g, '$1<em>$2</em>').replace(/(^|[^\w])_(?=\S)([^_]*?[^\s_])_(?!\w)/g, '$1<em>$2</em>').replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
        if (this.o.typographic !== false) s = s.replace(/ -- /g, ' \u2013 ').replace(/\.\.\./g, '\u2026').replace(/(^|[\s(\[\u2013])&quot;/g, '$1\u201c').replace(/&quot;/g, '\u201d').replace(/(^|[\s(\[\u201c])'(?=\w)/g, '$1\u2018').replace(/'/g, '\u2019');
        s = s.replace(/ {2,}\n/g, '<br>\n');
        const back = (t) => t.replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, n) => back(kept[+n]));
        return back(s);
    }

    picture(src, { alt, title }) {
        return this.o.picture ? this.o.picture(src, { alt, title }) : h`<img${attrs({ src, alt, title })}>`;
    }

    partial(name, args) {
        if (!this.o.partial) throw new Error(`{{${name}}}: there are no partials here`);
        return this.o.partial(name, argsOf(args));
    }

    cite(name) {
        if (!this.cited.includes(name)) this.cited.push(name);
        const n = this.cited.indexOf(name) + 1;
        return h`<sup><a class="cite" href="#note-${n}" id="cite-${n}" aria-label="Note ${n}">${n}</a></sup>`;
    }

    heading(level, text) {
        const own = text.match(/^(.*?)\s*\{#([\w-]+)\}\s*$/), html = this.inline(own ? own[1] : text), words = html.replace(/<[^>]+>/g, ''), depth = Math.min(6, level + (this.o.shift || 0));
        let id = own ? own[2] : slug(words.replace(/&\w+;/g, ' ')), n = 2;
        while (this.taken.has(id)) id = `${own ? own[2] : slug(words)}-${n++}`;
        this.taken.add(id);
        this.headings.push({ level: depth, id, html, text: words });
        return `<h${depth} id="${id}">${html}</h${depth}>`;
    }

    /** Lines to blocks. `tight` is for a list's items, whose text is no paragraph. */
    blocks(lines, tight = false) {
        const out = [];
        let i = 0;
        const blank = (l) => !l.trim();
        const starts = (l, next) => /^\s{0,3}(#{1,6}\s|>|```|~~~)/.test(l) || ITEM.test(l) || /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l) || (/\|/.test(l) && next && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(next) && next.includes('|'));
        while (i < lines.length) {
            const line = lines[i];
            if (blank(line)) { i++; continue; }
            const fence = line.match(/^(\s{0,3})(`{3,}|~{3,})\s*([\w+#.-]*)\s*(.*)$/);
            if (fence) {
                const body = [], end = new RegExp(`^\\s{0,3}${fence[2][0]}{${fence[2].length},}\\s*$`);
                for (i++; i < lines.length && !end.test(lines[i]); i++) body.push(lines[i].slice(0, fence[1].length).trim() ? lines[i] : lines[i].slice(fence[1].length));
                i++;
                out.push(this.code(body.join('\n'), fence[3], fence[4]));
                continue;
            }
            const head = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
            if (head) { out.push(this.heading(head[1].length, head[2])); i++; continue; }
            if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
            if (/^\s{0,3}>/.test(line)) {
                const body = [];
                while (i < lines.length && /^\s{0,3}>/.test(lines[i])) body.push(lines[i++].replace(/^\s{0,3}> ?/, ''));
                const kind = body[0].match(/^\[!(\w+)\]\s*(.*)$/), title = kind && NOTES[kind[1].toUpperCase()];
                if (title) out.push(`<aside class="note ${kind[1].toLowerCase()}"><p class="note-title">${kind[2] ? this.inline(kind[2]) : title}</p>\n${this.blocks(body.slice(1))}</aside>`);
                else out.push(`<blockquote>\n${this.blocks(body)}</blockquote>`);
                continue;
            }
            if (ITEM.test(line)) { const list = this.list(lines, i); out.push(list.html); i = list.next; continue; }
            if (starts(line, lines[i + 1])) { const table = this.table(lines, i); out.push(table.html); i = table.next; continue; }
            const alone = line.trim().match(/^\{\{.*\}\}$/) && line.trim().replace(PARTIAL, '') === '';
            if (alone) { out.push(this.inline(line.trim())); i++; continue; }
            const html = line.match(/^<(figure|div|section|table|video|audio|details|dl|svg|iframe|aside)\b/i);
            if (html) {
                const body = [];
                while (i < lines.length && !blank(lines[i])) body.push(lines[i++]);
                out.push(body.join('\n'));
                continue;
            }
            const text = [];
            while (i < lines.length && !blank(lines[i]) && (!text.length || !starts(lines[i], lines[i + 1]))) text.push(lines[i++].replace(/^\s+/, ''));
            const whole = text.join('\n').trimEnd(), figure = whole.match(/^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/);
            // A picture alone in its paragraph is a figure, and its title is what stands under it.
            if (figure) out.push(`<figure>${this.picture(figure[2], { alt: figure[1] })}${figure[3] ? `<figcaption>${this.inline(figure[3])}</figcaption>` : ''}</figure>`);
            else out.push(tight ? this.inline(whole) : `<p>${this.inline(whole)}</p>`);
        }
        return `${out.join('\n')}\n`;
    }

    list(lines, from) {
        const first = lines[from].match(ITEM), indent = first[1].length, ordered = /\d/.test(first[2]), items = [];
        let i = from, loose = false;
        const same = (m) => m && m[1].length <= indent + 1 && m[1].length >= indent - 1 && /\d/.test(m[2]) === ordered;
        while (i < lines.length) {
            const m = lines[i].match(ITEM);
            if (!same(m)) break;
            const inner = m[1].length + m[2].length + Math.min(m[3].length, 4), body = [m[4]];
            for (i++; i < lines.length; i++) {
                const l = lines[i], in_ = l.match(/^\s*/)[0].length;
                if (!l.trim()) {
                    const next = lines.slice(i).find((x) => x.trim());
                    if (next === undefined || (next.match(/^\s*/)[0].length < Math.min(inner, indent + 2) && !same(next.match(ITEM)))) break;
                    if (next.match(/^\s*/)[0].length >= Math.min(inner, indent + 2)) { body.push(''); loose = true; continue; }
                    loose = true;
                    break;
                }
                if (in_ >= Math.min(inner, indent + 2)) body.push(l.slice(Math.min(in_, inner)));
                else if (ITEM.test(l) || /^\s{0,3}(#{1,6}\s|>|```)/.test(l)) break;
                else body.push(l.trim());
            }
            items.push(body);
            while (i < lines.length && !lines[i].trim() && same((lines.slice(i).find((x) => x.trim()) || '').match(ITEM))) i++;
        }
        const start = ordered ? parseInt(first[2], 10) : 1, tasks = items.every((b) => /^\[[ xX]\]\s/.test(b[0]));
        const html = items.map((b) => {
            const done = tasks && !/^\[ \]/.test(b[0]), body = tasks ? [b[0].slice(4), ...b.slice(1)] : b;
            return `<li>${tasks ? `<span class="task" aria-label="${done ? 'Done' : 'To do'}" role="img">${done ? '\u2713' : '\u25cb'}</span> ` : ''}${this.blocks(body, !loose).trim()}</li>`;
        }).join('\n');
        return { html: `<${ordered ? 'ol' : 'ul'}${tasks ? ' class="tasks"' : ''}${start !== 1 ? ` start="${start}"` : ''}>\n${html}\n</${ordered ? 'ol' : 'ul'}>`, next: i };
    }

    table(lines, from) {
        const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')), head = cells(lines[from]);
        const align = cells(lines[from + 1]).map((c) => (/^:.*:$/.test(c) ? 'middle' : /:$/.test(c) ? 'end' : ''));
        const row = (l, tag) => { const c = cells(l); return `<tr>${head.map((_, k) => `<${tag}${tag === 'th' ? ' scope="col"' : ''}${align[k] ? ` class="${align[k]}"` : ''}>${this.inline(c[k] || '')}</${tag}>`).join('')}</tr>`; };
        const body = [];
        let i = from + 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) body.push(row(lines[i++], 'td'));
        // Wider than a phone, a table scrolls in a place of its own, which the keyboard reaches.
        return { html: `<div class="table" role="region" aria-label="${escape(`Table: ${head.filter(Boolean).join(', ')}`)}" tabindex="0"><table>\n<thead>${row(lines[from], 'th')}</thead>\n<tbody>\n${body.join('\n')}\n</tbody>\n</table></div>`, next: i };
    }

    code(text, language, title) {
        const inside = this.o.code ? this.o.code(text, language) : escape(text), name = title.replace(/^"|"$/g, '');
        const pre = `<pre tabindex="0"${language ? ` data-language="${escape(language)}"` : ''}><code>${inside}\n</code></pre>`;
        return name ? `<figure class="code"><figcaption>${escape(name)}</figcaption>${pre}</figure>` : pre;
    }

    run(text) {
        const lines = String(text).replace(/\u0000/g, '').replace(/\t/g, '    ').split(/\r?\n/), body = [];
        let open = null, fenced = false;
        for (const l of lines) {
            if (/^\s{0,3}(```|~~~)/.test(l)) fenced = !fenced;
            const note = !fenced && l.match(/^\[\^([^\]\s]+)\]:\s*(.*)$/);
            if (note) { open = note[1]; this.notes.set(open, [note[2]]); } else if (open && /^\s{2,}\S/.test(l)) this.notes.get(open).push(l.trim()); else { open = null; body.push(l); }
        }
        let html = this.blocks(body);
        if (this.cited.length) html += `<section class="notes" aria-label="Notes"><ol>\n${this.cited.map((name, i) => `<li id="note-${i + 1}">${this.inline(this.notes.get(name).join('\n'))} <a href="#cite-${i + 1}" aria-label="Back to where note ${i + 1} is">\u21a9</a></li>`).join('\n')}\n</ol></section>\n`;
        return html;
    }
}

/**
 * Markdown to `{ html, headings }`; a heading is `{ level, id, html, text }`.
 * `picture(src, { alt, title })` writes a picture, `partial(name, args)` what is
 * in `{{name "a" key="b"}}`, `code(text, language)` the inside of a code block.
 * `shift: 1` makes a # an h2; `ids` is a set of the ids the page has already.
 */
export function markdown(text, options = {}) {
    const reader = new Reader(options), html = reader.run(text);
    return { html: raw(html), headings: reader.headings };
}

/** One line of Markdown, without a paragraph round it. */
export const line = (text, options = {}) => raw(new Reader(options).inline(text));
