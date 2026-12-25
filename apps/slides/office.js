// office.js — a deck as the slides bro.slides writes, and those it reads as a
// deck. Text, shapes, lines, tables, pictures and notes go as what they are.
// Charts and diagrams go as pictures, with what they show in words; code as
// text in its colours. Builds and transitions have no words there.

import { fromJSON } from '/lib/prose/index.js';
import { H, W, codeLines, color, diagramOf, figureOf, isDark, isEmpty, newDeck, nodeOf, placed, textStyle } from '/lib/deck/index.js';
import { dataURL, sizeOfPicture } from './files.js';

const IN = 1 / 96;      // inches in a CSS px
// The system fonts of one computer are on no other; these come with Office on Windows and on the Mac alike.
const BOTH = { 'Segoe UI': 'Arial', 'Helvetica Neue': 'Arial', 'Cascadia Mono': 'Consolas', 'SF Mono': 'Consolas' };
const first = (font) => { const name = String(font || '').split(',')[0].replace(/['"]/g, '').trim(); return BOTH[name] || name; };
const place = (b) => ({ x: b.x * IN, y: b.y * IN, w: b.w * IN, h: b.h * IN });

// ── Out ────────────────────────────────────────────────────────

function runOf(n) {
    const out = { text: n.isText ? n.text : n.type === 'break' ? '\n' : n.type === 'math' ? n.attrs.latex : '' };
    for (const { type, attrs } of n.marks) {
        if (type === 'strong') out.bold = true;
        else if (type === 'em') out.italic = true;
        else if (type === 'underline' || type === 'strike') out[type] = true;
        else if (type === 'sup') out.script = 'super';
        else if (type === 'sub') out.script = 'sub';
        else if (type === 'color') out.color = attrs.color;
        else if (type === 'size') out.size = attrs.pt;
        else if (type === 'font') out.font = first(attrs.family);
        else if (type === 'link') out.link = attrs.href;
    }
    return out;
}

/** Blocks as paragraphs; `look` is what all of them have. */
function paragraphs(blocks, look, lost, level = 0, bullet = false) {
    const out = [];
    for (const n of blocks) {
        const more = { ...look, ...(level ? { level } : {}), bullet };
        if (n.type === 'list') {
            for (const item of n.children) {
                paragraphs(item.children, look, lost, level + (bullet === false ? 0 : 1), n.attrs.kind === 'number' ? 'number' : true).forEach((p, i) => {
                    // Only the first line of an item has its point.
                    if (i && item.children[i]?.type === 'paragraph') p.bullet = false;
                    out.push(p);
                });
            }
        } else if (n.isTextblock) {
            if (n.children.some((c) => c.type === 'math')) lost.add('formulas (they are LaTeX in the text)');
            const { align, level: head } = n.attrs, runs = n.children.map(runOf);
            out.push({ ...more, ...(align ? { align } : {}), runs: n.type === 'heading' ? runs.map((r) => ({ bold: true, size: Math.round((look.size || 18) * (1.5 - 0.1 * head)), ...r })) : runs });
        } else if (n.type === 'table') {
            lost.add('tables inside a text (they are lines of text)');
            for (const row of n.children) out.push({ ...more, runs: [{ text: row.children.map((c) => c.textContent).join('\t') }] });
        } else if (n.type === 'formula') {
            lost.add('formulas (they are LaTeX in the text)');
            out.push({ ...more, runs: [{ text: n.attrs.latex }] });
        } else out.push(...paragraphs(n.children, look, lost, level, bullet));
    }
    return out;
}

const b0 = (cell) => cell.children[0]?.attrs || {};
const tableOf = (deck, i, table) => ({
    ...place(i), ...(table.attrs.widths ? { widths: table.attrs.widths.map((w) => w * IN) } : {}), header: table.children[0].children.every((c) => c.attrs.header), headerFill: color(deck, 'soft'), lineColor: color(deck, 'dim'),
    table: table.children.map((row) => row.children.map((c) => ({
        runs: c.children.flatMap((b, n) => [...(n ? [{ text: '\n' }] : []), ...b.children.filter((x) => x.isInline).map(runOf)]), color: color(deck, 'ink'), size: i.look?.size || 18, bold: c.attrs.header, ...(c.attrs.valign ? { valign: c.attrs.valign } : {}), ...(b0(c).align ? { align: b0(c).align } : {}),
        ...(c.attrs.colspan > 1 ? { colspan: c.attrs.colspan } : {}), ...(c.attrs.rowspan > 1 ? { rowspan: c.attrs.rowspan } : {}), ...(c.attrs.fill ? { fill: c.attrs.fill } : {}),
    }))),
});

const lineLook = (deck, l) => (l ? { color: color(deck, l.color || 'ink'), width: (l.width || 2) * 0.75, ...(l.dash ? { dash: l.dash } : {}) } : null);

function textItem(deck, i, lost) {
    const l = i.look || {}, style = textStyle(deck, i), fill = color(deck, i.fill), line = lineLook(deck, i.line), doc = i.doc && nodeOf(i.doc);
    const ink = style.color.startsWith('var') ? color(deck, 'ink') : style.color, look = { size: l.size || 18, color: ink, font: first(style.fontFamily), align: style.textAlign, line: Number(style.lineHeight) / 1.2, ...(l.bold ? { bold: true } : {}), ...(l.italic ? { italic: true } : {}) };
    return {
        ...place(i), ...(i.rotate ? { rotate: i.rotate } : {}), ...(i.kind === 'shape' ? { shape: i.shape } : {}), ...(doc ? { text: paragraphs(doc.children, look, lost) } : {}),
        valign: l.valign || (i.kind === 'shape' ? 'middle' : 'top'), padding: (i.pad ?? (i.kind === 'shape' || fill || line ? 10 : 0)) * IN, ...(fill ? { fill } : i.kind === 'shape' ? { fill: null } : {}), ...(line ? { line } : {}),
    };
}

/** A picture in a format Office has. */
function pictureOf(src, lost) {
    if (/^data:image\/(png|jpeg|gif|bmp)/.test(src)) return src;
    const data = /^data:image\/[\w+.-]+;base64,(.*)$/s.exec(src);
    try {
        const p = bro.image.decodeOriented(data ? new Uint8Array(Buffer.from(data[1], 'base64')) : src);
        if (p?.width && !p.error) return bro.image.encodePng(p.pixels, p.width, p.height, p.channels);
    } catch { /* It is told below. */ }
    lost.add('pictures of a kind Office does not have');
    return null;
}

const OUT = {
    text: (deck, i, lost) => {
        const [only, more] = nodeOf(i.doc).children;
        return only.type === 'table' && !more ? tableOf(deck, i, only) : textItem(deck, i, lost);
    },
    shape: textItem,
    line: (deck, i) => ({ x: i.x * IN, y: i.y * IN, x2: i.x2 * IN, y2: i.y2 * IN, color: color(deck, i.color || 'ink'), width: (i.width || 3) * 0.75, ...(i.dash ? { dash: i.dash } : {}), ...(i.start ? { start: true } : {}), ...(i.end ? { end: true } : {}) }),
    image: (deck, i, lost) => {
        const image = pictureOf(i.src, lost);
        return image && { ...place(i), image, fit: i.fit || 'contain', alt: i.alt || '', ...(i.rotate ? { rotate: i.rotate } : {}) };
    },
    figure: (deck, i, lost) => {
        const f = figureOf(deck, i);
        lost.add('charts as charts (they are pictures)');
        return { ...place(i), image: f.png({ dpi: 192 }), alt: i.alt || f.describe().short };
    },
    diagram: (deck, i, lost) => {
        const d = diagramOf(deck, i), p = d.pixels({ scale: 2 });
        lost.add('diagrams as diagrams (they are pictures)');
        return { ...place(i), image: bro.image.encodePng(p.pixels, p.width, p.height, 4), fit: 'contain', alt: i.alt || d.said() };
    },
    code: (deck, i) => {
        const soft = color(deck, 'soft'), look = { size: i.look?.size || 16, font: first(deck.master.fonts.code), bullet: false, color: color(deck, 'ink') };
        return { ...place(i), fill: soft, padding: 16 * IN, valign: 'top', text: codeLines(i.text || '', i.language, isDark(soft)).map((line) => ({ ...look, runs: line.length ? line.map(([text, c]) => ({ text, color: c })) : [{ text: ' ' }] })) };
    },
};

/** `{ slides, options, lost }` for `bro.slides.toBytes`. */
export function toOffice(deck) {
    const lost = new Set();
    const slides = deck.slides.map((s, n) => {
        const all = [...deck.master.items, ...(deck.layouts[s.layout]?.items || []).filter((i) => !i.role)], out = { items: [], background: color(deck, s.background) || color(deck, 'ground') };
        for (const i of [...all, ...s.items.map((x) => placed(deck, s, x))]) {
            if (isEmpty(i)) continue;
            const made = OUT[i.kind](deck, i, lost);
            if (!made) continue;
            // The title is the title, so that the file has an outline.
            if (i.role === 'title' && made.text) out.title = made;
            else out.items.push(made);
        }
        const foot = (text, x, align) => ({ x, y: 7.05, w: 6, h: 0.3, text: [{ text, align, size: 11, color: color(deck, 'dim'), font: first(deck.master.fonts.text) }] });
        if (s.layout !== 'Title') {
            if (deck.master.footer) out.items.push(foot(deck.master.footer, 80 * IN, 'left'));
            if (deck.master.number) out.items.push(foot(String(n + 1), 1200 * IN - 6, 'right'));
        }
        if (s.builds?.length) lost.add('builds');
        if (s.transition) lost.add('transitions');
        return { ...out, ...(s.notes ? { notes: s.notes } : {}), ...(s.hidden ? { hidden: true } : {}) };
    });
    const { fonts } = deck.master;
    return { slides, options: { size: [W * IN, H * IN], font: first(fonts.text), titleFont: first(fonts.title), color: color(deck, 'ink'), properties: { title: deck.title, creator: deck.author || 'Slides' } }, lost: [...lost] };
}

// ── In ─────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{3,8}$/i, hex = (c) => (typeof c === 'string' && HEX.test(c) ? c : undefined);
const RANK = ['link', 'strong', 'em', 'underline', 'strike', 'sup', 'sub', 'color', 'font', 'size'];

function marksOf(r) {
    const has = {
        link: /^(https?|mailto):/i.test(r.link || '') && { href: r.link }, strong: r.bold && {}, em: r.italic && {}, underline: r.underline && !r.link && {}, strike: r.strike && {}, sup: r.script === 'super' && {}, sub: r.script === 'sub' && {},
        color: hex(r.color) && { color: r.color }, font: r.font && { family: r.font }, size: r.size > 0 && { pt: r.size },
    };
    return RANK.filter((t) => has[t]).map((type) => ({ type, attrs: has[type] }));
}

const listed = (v) => (v == null ? [] : Array.isArray(v) ? v : typeof v === 'object' && (v.text !== undefined || v.runs) ? (Array.isArray(v.text) ? v.text : [v]) : [v]);

/** Paragraphs as they are read, as a document; `points` has them in a list unless they say otherwise. */
export function docOf(given, points = false) {
    const root = [], open = [];     // the lists that go on, by level
    for (const p of listed(given)) {
        const para = typeof p === 'string' ? { text: p } : Array.isArray(p) ? { runs: p } : p;
        const words = [];
        for (const r of (para.runs || [{ ...para, text: para.text ?? '' }]).map((x) => (typeof x === 'string' ? { text: x } : x))) {
            String(r.text ?? '').split(/[\n\v]/).forEach((s, i) => {
                if (i) words.push({ type: 'break' });
                const last = words[words.length - 1], marks = marksOf(r);
                // Two runs that look the same are one text.
                if (s && last?.type === 'text' && JSON.stringify(last.marks) === JSON.stringify(marks)) last.text += s;
                else if (s) words.push({ type: 'text', text: s, marks });
            });
        }
        const line = { type: 'paragraph', ...(['center', 'right', 'justify'].includes(para.align) ? { attrs: { align: para.align } } : {}), children: words };
        const bullet = para.bullet ?? points, level = Math.min(para.level || 0, open.length), kind = bullet === 'number' ? 'number' : 'bullet';
        if (!bullet || !words.length) {
            open.length = 0;
            root.push(line);
            continue;
        }
        open.length = Math.min(open.length, level + 1);
        if (open[level]?.attrs.kind !== kind) {
            const list = { type: 'list', attrs: { kind }, children: [] };
            // One further in belongs to the item before it.
            if (level) open[level - 1].children[open[level - 1].children.length - 1].children.push(list);
            else root.push(list);
            open.length = level;
            open.push(list);
        }
        open[level].children.push({ type: 'item', children: [line] });
    }
    return fromJSON({ type: 'doc', children: root.length ? root : [{ type: 'paragraph' }] }).toJSON();
}

/** The size most of a text has, so that it need not be on every word. */
function sizeOf(given) {
    const by = new Map();
    for (const p of listed(given)) for (const r of p.runs || [p]) if ((r.size || p.size) > 0) by.set(r.size || p.size, (by.get(r.size || p.size) || 0) + (r.text || '').length);
    return [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function tableDoc(rows, { header: headed = true, widths = null } = {}) {
    const cell = (c, header) => {
        const v = typeof c === 'object' && c ? c : { text: String(c ?? '') };
        return { type: 'cell', attrs: { header, colspan: v.colspan || 1, rowspan: v.rowspan || 1, ...(hex(v.fill) ? { fill: v.fill } : {}), ...(v.valign ? { valign: v.valign } : {}) }, children: docOf(v.runs ? [{ runs: v.runs, align: v.align }] : String(v.text ?? '').split('\n').map((text) => ({ ...v, text }))).children };
    };
    return fromJSON({ type: 'doc', children: [{ type: 'table', attrs: { widths }, children: rows.map((r, y) => ({ type: 'row', children: r.map((c) => cell(c, headed && y === 0)) })) }] }).toJSON();
}

const TYPES = [[0x89, 'png'], [0xff, 'jpeg'], [0x47, 'gif'], [0x42, 'bmp']];

/** What `bro.slides.read` answered, as `{ deck, lost }`. */
export function fromOffice(read) {
    const base = newDeck('Paper'), lost = new Set(), [w, high] = read.size, k = Math.min(W / w, H / high), dx = (W - w * k) / 2, dy = (H - high * k) / 2;
    const px = (o) => ({ x: Math.round(o.x * k + dx), y: Math.round(o.y * k + dy), w: Math.max(1, Math.round(o.w * k)), h: Math.max(1, Math.round(o.h * k)) }), known = (o) => ['x', 'y', 'w', 'h'].every((n) => Number.isFinite(o?.[n]));
    // Points are of a slide that may have been smaller or larger than this one.
    const pt = (v) => Math.round(v * (k / 96) * 10) / 10;
    const scaled = (given) => (k === 96 ? given : listed(given).map((p) => (typeof p === 'string' ? p : { ...p, ...(p.size ? { size: pt(p.size) } : {}), ...(p.runs ? { runs: p.runs.map((r) => (r.size ? { ...r, size: pt(r.size) } : r)) } : {}) })));
    const outline = (l) => { const v = typeof l === 'string' ? { color: l } : l; return v ? { line: { color: hex(v.color) || 'ink', width: Math.max(1, Math.round((v.width || 1) / 0.75)), ...(['dash', 'dot'].includes(v.dash) ? { dash: v.dash } : v.dash ? { dash: 'dash' } : {}) } } : {}; };

    const itemOf = (o) => {
        if (o.x2 !== undefined) return { kind: 'line', ...px({ ...o, w: 0, h: 0 }), w: undefined, h: undefined, x2: Math.round(o.x2 * k + dx), y2: Math.round(o.y2 * k + dy), width: Math.max(1, Math.round((o.width || 1) / 0.75)), ...(hex(o.color) ? { color: o.color } : {}), ...(o.dash ? { dash: o.dash === 'dot' ? 'dot' : 'dash' } : {}), ...(o.start ? { start: true } : {}), ...(o.end ? { end: true } : {}) };
        if (!known(o)) return null;
        const at = { ...px(o), ...(o.rotate ? { rotate: o.rotate } : {}) };
        if (o.image) {
            if (typeof o.image === 'string') return { kind: 'image', ...at, src: o.image, alt: o.alt || '' };
            const type = TYPES.find(([b]) => o.image[0] === b)?.[1];
            if (!type && !sizeOfPicture(o.image)) return lost.add('pictures of a kind it does not know'), null;
            return { kind: 'image', ...at, src: dataURL(o.image, type || 'png'), alt: o.alt || '' };
        }
        if (o.table) {
            const cells = o.table.map((r) => r.map((c) => (c && typeof c === 'object' && c.size ? { ...c, size: pt(c.size) } : c))), size = sizeOf(cells.flat().filter((c) => c && typeof c === 'object')) || pt(18);
            return { kind: 'text', ...at, doc: tableDoc(cells.map((r) => r.map((c) => (c && c.size === size ? { ...c, size: undefined } : c))), { header: o.header, widths: o.widths?.every((v) => v > 0) ? o.widths.map((v) => Math.round(v * k)) : null }), look: { size } };
        }
        const said = o.text !== undefined && listed(o.text).length, size = said && sizeOf(scaled(o.text)), look = { ...(size ? { size } : {}), ...(o.valign ? { valign: o.valign } : {}) };
        if (o.shape) return { kind: 'shape', shape: o.shape, ...at, ...(hex(o.fill) ? { fill: o.fill } : {}), ...outline(o.line), ...(said ? { doc: docOf(scaled(o.text)), look } : {}) };
        return said ? { kind: 'text', ...at, doc: docOf(scaled(o.text)), look, ...(hex(o.fill) ? { fill: o.fill } : {}), ...outline(o.line) } : null;
    };

    const slides = read.slides.map((s, n) => {
        const items = [], role = (name, given, points) => {
            if (given == null || (typeof given === 'string' && !given.trim())) return;
            const own = typeof given === 'object' && !Array.isArray(given) && known(given) ? px(given) : {}, words = scaled(typeof given === 'object' && !Array.isArray(given) ? given.text ?? given : given), size = sizeOf(words);
            const look = { ...(size ? { size } : {}), ...(given.valign ? { valign: given.valign } : {}) };
            items.push({ id: name, kind: 'text', role: name, ...own, doc: docOf(words, points), ...(Object.keys(look).length ? { look } : {}) });
        };
        const layout = s.subtitle != null ? 'Title' : s.content != null ? 'Title and text' : s.title != null ? 'Title only' : 'Blank';
        role('title', s.frames?.title ?? s.title, false);
        role('text', s.frames?.subtitle ?? s.frames?.content ?? s.subtitle ?? s.content, s.subtitle == null);
        (s.items || []).forEach((o) => {
            const made = itemOf(o);
            if (made) items.push({ id: `item${items.length + 1}`, ...Object.fromEntries(Object.entries(made).filter(([, v]) => v !== undefined)) });
        });
        if (s.background && !hex(s.background)) lost.add('pictures as backgrounds');
        return { id: `s${n + 1}`, layout, notes: s.notes || '', builds: [], items, ...(hex(s.background) ? { background: s.background } : {}), ...(s.hidden ? { hidden: true } : {}) };
    });
    if (!slides.length) return { deck: base, lost: [...lost] };
    const grounds = new Map();
    for (const s of slides) if (s.background) grounds.set(s.background, (grounds.get(s.background) || 0) + 1);
    // A ground most slides have is the master's, and with it whether text is light or dark.
    const [ground, count] = [...grounds].sort((a, b) => b[1] - a[1])[0] || [null, 0];
    let { master } = base;
    if (ground && count > slides.length / 2) {
        const from = isDark(ground) ? newDeck('Night').master : master;
        master = { ...from, name: 'As read', colors: { ...from.colors, ground: ground.slice(0, 7).toLowerCase() } };
        for (const s of slides) if (s.background === ground) delete s.background;
    }
    return { deck: { ...base, title: read.properties?.title || '', author: read.properties?.creator || '', master, slides }, lost: [...lost] };
}
