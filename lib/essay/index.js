// lib/essay — a long text to be read on a page, with figures the reader moves: see README.md.
import { h } from '/lib/kit/dom.js';
import { LINE_CSS, breakLines, createLines, createMeasure, saidOf } from '/lib/book/index.js';

export { createFigure } from './figure.js';

const base = ({ lead, noteLead, gap }) => `
.es { position: relative; margin: 0 auto; }
.es-row { position: relative; display: flex; }
.es-notes { position: relative; flex: none; }
.es-text { position: relative; flex: none; }
.es-side { flex: none; margin-left: ${gap}px; }
.es-stand { position: sticky; }
.es p, .es h1, .es h2, .es h3 { margin: 0; padding: 0; font-weight: normal; }
.es .text { font-kerning: normal; line-height: ${lead}px; }
.es .note { font-kerning: normal; line-height: ${noteLead}px; }
.es .text .bk-line { height: ${lead}px; }
.es .note .bk-line { height: ${noteLead}px; }
.es-notes > .note { position: absolute; left: 0; width: 100%; }
.es p.es-own { padding: ${noteLead / 2}px 0 ${noteLead / 2}px ${lead}px; }
.es-within { margin: ${lead}px 0; }
.es .go { cursor: pointer; }
${LINE_CSS}`;

/**
 * Sets a text for the page it is in, and again whenever that is made wider or narrower. `blocks`: { p }, { p, small } in the notes' type,
 * { h }, { element, rows, wide }, which `wide` goes over the figures' column too, and { figure, with: [blocks] }, a figure that stands beside those. `acts` is what the words in `{words|name}` do. All lengths are CSS px.
 * Returns { element, set(), report, act(name) }.
 */
export function setEssay({ blocks, acts = {}, lead = 30, noteLead = 20, indent = lead, text = [420, 540], note = 156, figure = 470, gap = 40, edge = 24, top = 40, css = '', lang = 'en', divide = {}, hyphen = 110, lines: prices = {}, host = document.body }) {
    const style = h('style', null, base({ lead, noteLead, gap }) + css), element = h('article.es', { lang }); element.append(style); host.append(element);
    const measure = createMeasure(element, { lang, divide, cost: hyphen }), cut = new Map(); let count = 0, wide = 0, report = null;
    const act = (name) => { if (!acts[name]) throw new Error(`the text asks for "${name}", which nothing does; there is ${Object.keys(acts).join(', ') || 'nothing'}`); acts[name](); };

    // A text's pieces are its own whatever the width; its notes are numbered once, in the order they are read.
    const flat = (list) => list.flatMap((b) => (b.with ? flat(b.with) : [b]));
    for (const b of flat(blocks)) {
        if (b.p === undefined) continue;
        const { pieces, notes, space } = measure.pieces(b.p, { role: b.small ? 'note' : 'text', number: () => ++count });
        cut.set(b, { pieces, space, notes: notes.map((n) => ({ ...n, ...measure.pieces(n.source, { role: 'note', number: () => ++count, before: `${n.number}\u2002` }) })) });
        for (const p of pieces) for (const { cls } of p.parts) { const name = /\bgo-([\w-]+)/.exec(cls ?? '')?.[1]; if (name && !acts[name]) act(name); }
    }

    /** Words that do something, as a reader comes to them by hand or by key: one stop for each, however many lines it goes over. */
    function wake(p) {
        let last = null; for (const el of p.querySelectorAll('.go')) {
            const name = /\bgo-([\w-]+)/.exec(el.className)[1], again = last && last.name === name && last.line.nextSibling === el.closest('.bk-line'); if (!again) { el.tabIndex = 0; el.setAttribute('role', 'button'); }
            el.onclick = () => act(name); el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(name); } }; last = { name, line: el.closest('.bk-line') };
        }
        return p;
    }

    /** Lays all of it out for a width. */
    function set(room = host.clientWidth) {
        const free = room - 2 * edge, all = note + gap + figure + gap, beside = free >= figure + gap + text[0], noted = free >= all + text[0], w = Math.round(Math.min(text[1], beside ? free - (noted ? all : figure + gap) : free)), drawn = createLines(); wide = room;
        element.replaceChildren(style); element.style.width = `${beside ? (noted ? all : figure + gap) + w : w}px`;
        const ways = (own, at, justify, first) => { const got = breakLines(own.pieces, { ...prices, justify, widthAt: () => ({ x: 0, w: at }), space: own.space, indent: first }); return got.get(got.ideal).lines; };
        const row = (list, stand) => {
            const notes = h('div.es-notes', { style: `width:${noted ? note : 0}px;margin-right:${noted ? gap : 0}px` }), column = h('div.es-text', { style: `width:${w}px` }), out = h('section.es-row', null, notes, column); let y = 0, low = 0, begins = true;
            // Where there is no room beside the text, a figure comes after the first paragraph, which is what sends the reader to it.
            const within = stand && !beside ? list.findIndex((b) => b.p !== undefined) : -1;
            for (const [i, b] of list.entries()) {
                if (i === within + 1 && within >= 0) put();
                if (b.p === undefined) { const el = b.h !== undefined ? h('h2', null, b.h) : typeof b.element === 'function' ? b.element() : b.element, rows = b.rows ?? 3; el.style.minHeight = `${rows * lead}px`; if (b.wide) el.style.width = `${w + (beside ? gap + figure : 0)}px`; column.append(el); y += rows * lead; begins = true; continue; }
                const own = cut.get(b), lines = ways(own, w, !b.small, b.small || begins ? 0 : indent); begins = false; column.append(wake(h(b.small ? 'p.note' : 'p.text', { 'data-text': own.pieces.map((q) => q.text + (q.space ? ' ' : '')).join('') }, lines.map((l) => drawn.line(own.pieces, l)))));
                for (const n of own.notes) {
                    const set = ways(n, noted ? note : w - lead, false, 0).map((l) => drawn.line(n.pieces, l)), at = y + lines.findIndex((l) => n.piece >= l.from && n.piece < l.to) * lead;
                    // In the margin it stands by the line that calls it, or under the note before; without one, under its paragraph.
                    if (noted) { const down = Math.max(at + (lead - noteLead) / 2, low); notes.append(h('p.note', { role: 'note', style: `top:${down}px` }, set)); low = down + (set.length + 0.6) * noteLead; } else column.append(h('p.note.es-own', { role: 'note' }, set));
                }
                y += lines.length * (b.small ? noteLead : lead);
            }
            if (within >= 0 && within === list.length - 1) put();
            function put() { const wide = Math.min(w, figure); column.append(h('div.es-within', { style: `width:${wide}px;margin-left:${(w - wide) / 2}px` }, stand)); }
            if (stand && beside) out.append(h('div.es-side', { style: `width:${figure}px` }, h('div.es-stand', { style: `top:${top}px` }, stand)));
            // A note may go on below the text it stands by.
            if (noted && low > y) out.style.minHeight = `${Math.ceil(low / lead) * lead}px`;
            return out;
        };
        let run = []; const put = () => { if (run.length) element.append(row(run)); run = []; };
        for (const b of blocks) { if (b.with) { put(); element.append(row(b.with, b.figure)); } else run.push(b); } put();
        report = { width: w, beside, noted, ...saidOf(drawn.settle()) };
        return report;
    }

    // What is copied is the text, not its lines and their hyphens.
    element.addEventListener('copy', (e) => {
        const chosen = getSelection(); if (!chosen.rangeCount || chosen.isCollapsed) return; const all = [...element.querySelectorAll('p[data-text], .note')].filter((p) => chosen.containsNode(p, true)); if (all.length < 2) return;
        e.clipboardData.setData('text/plain', all.map((p) => p.dataset.text ?? p.textContent).join('\n\n')); e.preventDefault();
    });
    // At the next frame: setting it makes the host higher, which is what is being watched.
    let asked = false; set(); new ResizeObserver(() => { if (asked || Math.abs(host.clientWidth - wide) < 1) return; asked = true; requestAnimationFrame(() => { asked = false; set(); }); }).observe(host);
    return { element, set, act, get report() { return report; } };
}
