// markdown.js — documents from Markdown and to it: headings, lists with lists in
// them, tasks, quotes, fences, pipe tables, pictures, [^notes], $maths$ and the
// marks. What Markdown has no sign for goes out as the HTML it allows
// (underline, colours, merged tables) and is read back from it.

import { joined, node, paragraph, text } from '/lib/prose/node.js';
import { mark, withMark } from '/lib/prose/schema.js';
import { nodesOf, safeImage, safeLink, squared, toHTML } from '/lib/prose/html.js';

// ── Reading: lines to blocks ───────────────────────────────────

const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^`]*)$/;
const HEAD = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)(.*)$/;
const TASK = /^\[([ xX])\]\s+(.*)$/;
const ALIGN = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const NOTE = /^\[\^([^\]\s]+)\]:\s*(.*)$/;
const IMAGE_LINE = /^!\[((?:[^\]\\]|\\.)*)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)$/;

const indentOf = (line) => /^\s*/.exec(line)[0].replace(/\t/g, '    ').length;

export function fromMarkdown(source) {
    const lines = String(source).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n'), notes = new Map(), kept = [];
    let fenced = null;
    for (let i = 0; i < lines.length; i++) {
        const fence = FENCE.exec(lines[i]);
        if (fence) fenced = fenced === null ? fence[2][0] : fence[2][0] === fenced && !fence[3] ? null : fenced;
        const note = fenced === null && NOTE.exec(lines[i]);
        if (!note) {
            kept.push(lines[i]);
            continue;
        }
        let words = note[2];
        while (i + 1 < lines.length && /^(\t| {2,})\S/.test(lines[i + 1])) words += ' ' + lines[++i].trim();
        notes.set(note[1], plain(words));
    }
    const blocks = blocksOf(kept, { notes });
    return node('doc', null, blocks.length ? blocks : paragraph());
}

/** The words of a piece of Markdown without its signs. */
const plain = (s) => inline(s, [], { notes: new Map() }).map((n) => n.textContent).join('');

function blocksOf(lines, state) {
    const out = [];
    for (let i = 0; i < lines.length;) {
        const line = lines[i];
        if (!line.trim()) {
            i++;
            continue;
        }
        const fence = FENCE.exec(line);
        if (fence) {
            const close = new RegExp(`^ {0,3}${fence[2][0] === '`' ? '`' : '~'}{${fence[2].length},}\\s*$`), body = [];
            for (i++; i < lines.length && !close.test(lines[i]); i++) body.push(lines[i].slice(Math.min(indentOf(lines[i]), fence[1].length)));
            i++;
            out.push(node('code', { language: fence[3].trim().split(/\s+/)[0] || '' }, body.join('\n')));
            continue;
        }
        if (line.trim() === '$$' || /^\s*\$\$.+\$\$\s*$/.test(line)) {
            const body = [line.trim().slice(2)];
            if (/\$\$$/.test(body[0])) body[0] = body[0].slice(0, -2);
            else for (i++; i < lines.length && lines[i].trim() !== '$$'; i++) body.push(lines[i]);
            i++;
            out.push(node('formula', { latex: body.join('\n').trim() }));
            continue;
        }
        const head = HEAD.exec(line);
        if (head) {
            out.push(node('heading', { level: head[1].length }, inline(head[2] || '', [], state)));
            i++;
            continue;
        }
        if (RULE.test(line)) {
            out.push(node('rule'));
            i++;
            continue;
        }
        if (/^ {0,3}>/.test(line)) {
            const body = [];
            for (; i < lines.length && (/^ {0,3}>/.test(lines[i]) || (lines[i].trim() && body.at(-1)?.trim() && !starts(lines[i]))); i++) body.push(lines[i].replace(/^ {0,3}> ?/, ''));
            const held = blocksOf(body, state);
            out.push(node('quote', null, held.length ? held : paragraph()));
            continue;
        }
        if (ITEM.test(line)) {
            i = readList(lines, i, state, out);
            continue;
        }
        if (line.includes('|') && i + 1 < lines.length && ALIGN.test(lines[i + 1]) && lines[i + 1].includes('-') && cellsOf(line).length === cellsOf(lines[i + 1]).length) {
            i = readTable(lines, i, state, out);
            continue;
        }
        if (/^ {0,3}<(\/?(table|div|p|ul|ol|figure|section|h[1-6]|blockquote|pre|hr|center|details)\b|!--)/i.test(line)) {
            const body = [];
            for (; i < lines.length && lines[i].trim(); i++) body.push(lines[i]);
            const nodes = nodesOf(body.join('\n'));
            if (nodes.length) out.push(...(nodes[0].isInline ? [paragraph(nodes)] : nodes));
            continue;
        }
        const body = [];
        for (; i < lines.length && lines[i].trim() && (!body.length || !starts(lines[i])); i++) {
            // A line of = or - under the text makes it a heading.
            const under = body.length && /^ {0,3}(=+|-+)\s*$/.exec(lines[i]);
            if (under) break;
            body.push(lines[i].replace(/^\s+/, ''));
        }
        const under = i < lines.length && /^ {0,3}(=+|-+)\s*$/.exec(lines[i]);
        if (under) {
            i++;
            out.push(node('heading', { level: under[1][0] === '=' ? 1 : 2 }, inline(body.join('\n'), [], state)));
            continue;
        }
        const picture = body.length === 1 && IMAGE_LINE.exec(body[0].trim()), src = picture && safeImage(picture[2]);
        if (src) out.push(node('figure', { src, alt: unescape(picture[1]) }, picture[3] || ''));
        else out.push(paragraph(inline(body.join('\n'), [], state)));
    }
    return out;
}

const starts = (line) => FENCE.test(line) || HEAD.test(line) || RULE.test(line) || /^ {0,3}>/.test(line) || /^\s*([-*+]|1[.)])\s+\S/.test(line);

function readList(lines, i, state, out) {
    const first = ITEM.exec(lines[i]), base = indentOf(lines[i]), number = /\d/.test(first[2]), sign = first[2].slice(-1), items = [];
    let tasks = 0;
    while (i < lines.length) {
        const m = ITEM.exec(lines[i]);
        if (!m || indentOf(lines[i]) > base + 3 || indentOf(lines[i]) < base || /\d/.test(m[2]) !== number || m[2].slice(-1) !== sign || RULE.test(lines[i])) break;
        const inner = base + m[2].length + Math.min(4, Math.max(1, m[3].length)), task = TASK.exec(m[4]), body = [task ? task[2] : m[4]];
        if (task) tasks++;
        for (i++; i < lines.length; i++) {
            const line = lines[i];
            if (!line.trim()) {
                // A blank line ends the item unless what follows is still in it.
                const next = lines.slice(i).find((l) => l.trim());
                if (next === undefined || indentOf(next) < Math.min(inner, base + 2)) break;
                body.push('');
            } else if (indentOf(line) >= Math.min(inner, base + 2)) body.push(line.replace(/\t/g, '    ').slice(Math.min(indentOf(line), inner)));
            else if (!starts(line) && !ITEM.test(line) && body.at(-1).trim()) body.push(line.trim());
            else break;
        }
        const held = blocksOf(body, state);
        items.push(node('item', { done: !!task && task[1] !== ' ' }, held.length ? held : paragraph()));
        let next = i;
        while (next < lines.length && !lines[next].trim()) next++;
        if (next < lines.length && ITEM.test(lines[next]) && indentOf(lines[next]) >= base) i = next;
    }
    out.push(node('list', { kind: tasks === items.length ? 'task' : number ? 'number' : 'bullet', start: number ? parseInt(first[2], 10) : 1 }, items));
    return i;
}

/** The cells of a row, split where a | is not escaped or in code. */
function cellsOf(line) {
    const out = [''];
    let code = false;
    const row = line.trim().replace(/^\|/, '');
    for (let i = 0; i < row.length; i++) {
        if (row[i] === '\\' && row[i + 1] === '|') out[out.length - 1] += row[++i];
        else if (row[i] === '|' && !code) out.push('');
        else {
            if (row[i] === '`') code = !code;
            out[out.length - 1] += row[i];
        }
    }
    if (out.length > 1 && !out.at(-1).trim()) out.pop();
    return out.map((c) => c.trim());
}

function readTable(lines, i, state, out) {
    const aligns = cellsOf(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : null));
    const row = (line, header) => node('row', null, aligns.map((align, x) => node('cell', { header }, node('paragraph', { align }, inline(cellsOf(line)[x] || '', [], state)))));
    const rows = [row(lines[i], true)];
    for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(row(lines[i], false));
    out.push(squared(rows));
    return i;
}

// ── Reading: text ──────────────────────────────────────────────

const unescape = (s) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');
const SIGNS = [['**', 'strong'], ['__', 'strong'], ['~~', 'strike'], ['==', 'highlight'], ['*', 'em'], ['_', 'em']];
const HTML_MARKS = { u: 'underline', sup: 'sup', sub: 'sub', mark: 'highlight', kbd: 'code' };

function inline(s, marks, state) {
    const out = [];
    let plainText = '';
    const flush = () => {
        if (plainText) out.push(text(plainText, marks));
        plainText = '';
    };
    const put = (n) => {
        flush();
        out.push(marks.length ? n.withMarks(marks) : n);
    };
    for (let i = 0; i < s.length;) {
        const rest = s.slice(i);
        let m;
        if ((m = /^\\([!-/:-@[-`{-~])/.exec(rest))) plainText += m[1];
        else if ((m = /^( {2,}|\\)\n/.exec(rest))) put(node('break'));
        else if ((m = /^\n/.exec(rest))) plainText += ' ';
        else if ((m = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(rest))) {
            flush();
            out.push(text(m[2].replace(/\n/g, ' ').replace(/^ (.*[^ ].*) $/, '$1'), withMark(marks, mark('code'))));
        } else if ((m = /^\$([^$\s](?:[^$\n]*[^$\s\\])?)\$(?!\d)/.exec(rest))) put(node('math', { latex: m[1] }));
        else if ((m = /^\[\^([^\]\s]+)\]/.exec(rest)) && state.notes.has(m[1])) put(node('note', { text: state.notes.get(m[1]) }));
        else if ((m = /^!\[((?:[^\]\\]|\\.)*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(rest)) && safeImage(m[2])) put(node('image', { src: m[2], alt: unescape(m[1]) }));
        else if ((m = /^\[((?:[^[\]\\]|\\.|\[[^\]]*\])*)\]\(\s*<?([^\s)>]*(?:\([^\s)]*\)[^\s)>]*)*)>?(?:\s+"([^"]*)")?\s*\)/.exec(rest)) && safeLink(m[2])) {
            flush();
            out.push(...inline(m[1], withMark(marks, mark('link', { href: safeLink(m[2]), title: m[3] || null })), state));
        } else if ((m = /^<((?:https?:\/\/|mailto:)[^\s>]+)>/i.exec(rest))) {
            flush();
            out.push(text(m[1].replace(/^mailto:/i, ''), withMark(marks, mark('link', { href: m[1] }))));
        } else if ((m = /^<br\s*\/?>/i.exec(rest))) put(node('break'));
        else if ((m = /^<(u|sup|sub|mark|kbd)>([\s\S]*?)<\/\1>/i.exec(rest))) {
            flush();
            out.push(...inline(m[2], withMark(marks, mark(HTML_MARKS[m[1].toLowerCase()])), state));
        } else if ((m = /^<span [^>]*>[\s\S]*?<\/span>/i.exec(rest))) {
            flush();
            for (const n of nodesOf(m[0])) if (n.isInline) out.push(n.withMarks(marks.reduce(withMark, n.marks)));
        } else {
            const found = emphasis(s, i);
            if (found) {
                flush();
                out.push(...inline(s.slice(i + found.sign.length, found.end), withMark(marks, mark(found.type)), state));
                i = found.end + found.sign.length;
                continue;
            }
            m = [s[i]];
            plainText += s[i];
        }
        i += m[0].length;
    }
    flush();
    return joined(out);
}

/** The emphasis that starts at `i`, `{ sign, type, end }`, where `end` is its closing sign; or null. */
function emphasis(s, i) {
    for (const [sign, type] of SIGNS) {
        if (!s.startsWith(sign, i)) continue;
        const after = s[i + sign.length], word = /[\p{L}\p{N}]/u;
        if (!after || /\s/.test(after)) return null;
        if (sign[0] === '_' && i > 0 && word.test(s[i - 1])) return null;
        for (let j = i + sign.length + 1; j <= s.length - sign.length; j++) {
            if (s[j - 1] === '\\') continue;
            if (s[j] === '`') {
                const code = /^(`+)[\s\S]*?[^`]\1(?!`)/.exec(s.slice(j));
                if (code) j += code[0].length - 1;
                continue;
            }
            if (!s.startsWith(sign, j) || /\s/.test(s[j - 1])) continue;
            // One sign is not the half of a double one, and ***both*** closes the inner first.
            if (sign.length === 1 && s[j + 1] === sign) {
                j++;
                continue;
            }
            if (sign.length === 2 && s[j + 2] === sign[0]) continue;
            if (sign[0] === '_' && s[j + sign.length] && word.test(s[j + sign.length])) continue;
            return { sign, type, end: j };
        }
        if (sign.length === 1) return null;
    }
    return null;
}

// ── Writing ────────────────────────────────────────────────────

const guard = (s) => s.replace(/[\\`*_[\]<~=$|]/g, (c, at) => {
    // A sign alone between spaces or in a word says nothing.
    const a = s[at - 1] || ' ', b = s[at + 1] || ' ';
    if (c === '_' && /\w/.test(a) && /\w/.test(b)) return c;
    if ((c === '~' || c === '=') && a !== c && b !== c) return c;
    if (/[*_]/.test(c) && /\s/.test(a) && /\s/.test(b)) return c;
    if (c === '<' && !/[a-z/!]/i.test(b)) return c;
    if (c === '|') return c;
    return `\\${c}`;
});

const WRAPS = {
    strong: ['**', '**'], em: ['*', '*'], strike: ['~~', '~~'], highlight: ['==', '=='],
    underline: ['<u>', '</u>'], sup: ['<sup>', '</sup>'], sub: ['<sub>', '</sub>'],
};

function wrapOf(m) {
    if (m.type === 'link') return ['[', `](${/[\s()]/.test(m.attrs.href) ? `<${m.attrs.href}>` : m.attrs.href}${m.attrs.title ? ` "${m.attrs.title.replace(/"/g, "'")}"` : ''})`];
    if (m.type === 'color') return [`<span style="color: ${m.attrs.color}">`, '</span>'];
    return WRAPS[m.type] || null;
}

function lineText(n, state) {
    let out = '';
    const open = [];
    const close = (to) => {
        // Spaces inside the closing sign would keep it from closing.
        const space = open.length > to ? /\s*$/.exec(out)[0] : '';
        out = out.slice(0, out.length - space.length);
        while (open.length > to) out += open.pop().wrap[1];
        out += space;
    };
    for (const c of n.children) {
        const marks = c.marks.filter((m) => m.type !== 'code').map((m) => ({ key: JSON.stringify(m), wrap: wrapOf(m) })).filter((m) => m.wrap);
        let same = 0;
        while (same < open.length && same < marks.length && open[same].key === marks[same].key) same++;
        close(same);
        let said = said1(c, state);
        if (marks.length > same) {
            const space = /^\s*/.exec(said)[0];
            out += space;
            said = said.slice(space.length);
            for (const m of marks.slice(same)) {
                out += m.wrap[0];
                open.push(m);
            }
        }
        out += said;
    }
    close(0);
    return out;
}

function said1(c, state) {
    if (c.type === 'break') return '\\\n';
    if (c.type === 'math') return c.attrs.latex ? `$${c.attrs.latex.replace(/\n/g, ' ').trim()}$` : '';
    if (c.type === 'image') return `![${guard(c.attrs.alt)}](${c.attrs.src})`;
    if (c.type === 'note') {
        state.notes.push(c.attrs.text);
        return `[^${state.notes.length}]`;
    }
    if (!c.isText) return toHTML([c.withMarks([])], state).replace(/\n/g, ' ');
    if (!c.marks.some((m) => m.type === 'code')) return guard(c.text);
    const ticks = '`'.repeat(Math.max(0, ...(c.text.match(/`+/g) || []).map((t) => t.length)) + 1), pad = /^`|`$/.test(c.text) ? ' ' : '';
    return ticks + pad + c.text + pad + ticks;
}

/** Signs at the start of a line that would make it something else. */
const lead = (s) => s.replace(/^(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-{3,}$)/, '\\$1').replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');

/** What a block has that Markdown has no sign for: a name that is referred to, a caption, a drawing. */
const beyondSigns = ({ type, attrs: a }) => type === 'listing' || !!a.id || a.numbered === false || !!a.source || (type === 'table' && a.caption !== null);

function block(n, state) {
    // Its notes are the document's, so one with a note is as Markdown can say it.
    if (beyondSigns(n) && !hasNote(n)) return toHTML([n], state).replace(/\n\s*\n/g, '\n');
    switch (n.type) {
        case 'paragraph': return lead(lineText(n, state));
        case 'heading': return `${'#'.repeat(n.attrs.level)} ${lineText(n, state).replace(/\\?\n/g, ' ')}`.trimEnd();
        case 'quote': return blocks(n.children, state).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
        case 'rule': return '---';
        case 'pageBreak': return '<div data-page-break style="break-after: page"></div>';
        case 'formula': return `$$\n${n.attrs.latex}\n$$`;
        case 'code': {
            const ticks = '`'.repeat(Math.max(2, ...(n.textContent.match(/^`+/gm) || []).map((t) => t.length)) + 1);
            return `${ticks}${n.attrs.language}\n${n.textContent}\n${ticks}`;
        }
        case 'figure': return `![${guard(n.attrs.alt || '')}](${n.attrs.src}${n.inside ? ` "${n.textContent.replace(/"/g, "'").replace(/\n/g, ' ')}"` : ''})`;
        case 'list': return list(n, state);
        case 'table': return table(n, state);
    }
    return '';
}

function list(n, state) {
    const loose = n.children.some((i) => i.children.some((b, k) => k > 0 && b.type !== 'list'));
    return n.children.map((item, i) => {
        const sign = n.attrs.kind === 'number' ? `${n.attrs.start + i}. ` : '- ', pad = ' '.repeat(sign.length);
        const box = n.attrs.kind === 'task' ? `[${item.attrs.done ? 'x' : ' '}] ` : '';
        let body = '';
        item.children.forEach((b, k) => { body += (k ? (b.type === 'list' && !loose ? '\n' : '\n\n') : '') + block(b, state); });
        return sign + box + body.split('\n').map((l, k) => (k && l ? pad + l : l)).join('\n');
    }).join(loose ? '\n\n' : '\n');
}

function table(n, state) {
    const simple = (c, y) => c.attrs.colspan === 1 && c.attrs.rowspan === 1 && c.attrs.header === (y === 0) && c.children.length === 1 && c.children[0].type === 'paragraph';
    if (!n.children.every((r, y) => r.children.every((c) => simple(c, y)))) return toHTML([n]).replace(/\n\s*\n/g, '\n');
    const rows = n.children.map((r) => r.children.map((c) => lineText(c.children[0], state).replace(/\\\n/g, '<br>').replace(/\|/g, '\\|')));
    const aligns = n.children[0].children.map((c) => ({ center: ':---:', right: '---:' }[c.children[0].attrs.align] || '---'));
    const line = (cells) => `| ${cells.join(' | ')} |`;
    return [line(rows[0]), line(aligns), ...rows.slice(1).map(line)].join('\n');
}

function hasNote(n) {
    let found = false;
    n.walk((c) => {
        found = found || c.type === 'note';
        return !found;
    });
    return found;
}

const blocks = (nodes, state) => nodes.map((n, i) => {
    const before = nodes[i - 1], twin = before && before.type === 'list' && n.type === 'list' && before.attrs.kind === n.attrs.kind;
    // Two lists side by side need something between them to stay two.
    return (twin ? '<!-- -->\n\n' : '') + block(n, state);
}).join('\n\n');

/** `say` as in `toHTML`: the words of references go in the markup that stands for them. */
export function toMarkdown(doc, { say } = {}) {
    const state = { notes: [], say }, body = blocks(doc.children, state);
    return `${body}${state.notes.length ? `\n\n${state.notes.map((t, i) => `[^${i + 1}]: ${guard(t.replace(/\s*\n\s*/g, ' '))}`).join('\n')}` : ''}\n`;
}
