// clipboard.js — what is copied and what is pasted.
//
// The system's clipboard takes plain text from a page, and no HTML. So what was
// copied last is kept here as it was, and when the plain text that comes back is
// the text of that, it is that which is put in: within a program (and between
// its documents) everything survives, and other programs get the words. HTML
// that does arrive is read like any other, by what the schema knows.

import { Place, node, paragraph, textBetween } from '/lib/prose/node.js';
import { NODES } from '/lib/prose/schema.js';
import { nodesOf, squared, toHTML } from '/lib/prose/html.js';
import { gridAt } from '/lib/prose/grid.js';
import { settled } from '/lib/prose/review.js';

/** The last thing copied: `{ text, nodes }`. */
let kept = null;

const flat = (s) => String(s).replace(/\r\n?/g, '\n').replace(/\n+$/, '');

/** What of a node lies in from..to (counted from the start of its content), whole nodes with less in them. */
function clip(n, from, to) {
    const out = [];
    let pos = 0;
    for (const c of n.children) {
        const end = pos + c.size, a = Math.max(from, pos), b = Math.min(to, end);
        if (a < b || (a === b && !c.inside && c.isTextblock && from <= pos && to >= end)) {
            if (a === pos && b === end) out.push(c);
            else if (c.isText) out.push(c.cutText(a - pos, b - pos));
            else {
                const inner = clip(c, a - pos - 1, b - pos - 1);
                if (inner.length >= (NODES[c.type].min || 0)) out.push(c.copy(inner));
            }
        }
        pos = end;
    }
    return out;
}

/** The selected content as nodes: inline when it is in one line, else blocks. */
export function selectedNodes({ doc, selection: sel }) {
    if (sel.empty) return [];
    if (sel.type === 'node') return [sel.node(doc)];
    if (sel.type === 'cells') {
        const at = gridAt(doc, sel.anchor), rect = at.grid.rectOf(sel.anchor - at.start, sel.head - at.start), rows = [];
        for (let y = rect.top; y < rect.bottom; y++) {
            rows.push(node('row', null, at.grid.cells.filter((c) => c.top === y && c.left >= rect.left && c.right <= rect.right).map((c) => c.node)));
        }
        return [squared(rows)];
    }
    const place = new Place(doc, sel.from);
    let d = place.shared(sel.to);
    // Items are copied as a list of them, cells as their table.
    if (place.node(d).type === 'row' || place.node(d).type === 'table') while (place.node(d).type !== 'table') d--;
    const holder = place.node(d), inner = clip(holder, sel.from - place.start(d), sel.to - place.start(d));
    if (holder.type === 'code') return inner;
    if (holder.type === 'list') return [holder.copy(inner)];
    if (holder.type === 'table') return [squared(inner)];
    return inner;
}

/** The selection as `{ text, html, nodes }`. */
export function copyOf(session) {
    const nodes = selectedNodes(session), { selection: sel, doc } = session;
    const read = nodes.length ? cleaned(nodes) : [];
    const plain = sel.type === 'cells'
        ? nodes[0].children.map((r) => r.children.map((c) => c.textContent.replace(/\n/g, ' ')).join('\t')).join('\n')
        : sel.type === 'node' ? nodes[0].textContent : textBetween(doc, sel.from, sel.to);
    return { text: plain, html: toHTML(read), nodes: read };
}

/** Nodes as they read: changes accepted, comments off. */
function cleaned(nodes) {
    const inline = nodes[0].isInline, doc = settled(node('doc', null, inline ? paragraph(nodes) : nodes));
    return inline ? doc.children[0].children : doc.children;
}

/** Copy the selection to the system's clipboard; `event` is a copy or cut event when there is one. */
export function copy(session, event = null) {
    if (session.selection.empty) return false;
    kept = copyOf(session);
    if (event) {
        event.clipboardData?.setData('text/plain', kept.text);
        event.clipboardData?.setData('text/html', kept.html);
        event.preventDefault();
    }
    // A clipboard with only spaces on it would say nothing to other programs and lose what is there.
    navigator.clipboard?.writeText(kept.text || ' ').catch(() => {});
    return true;
}

/** Put in what a paste or drop brings: `data` answers `getData` and may have `files`. */
export function paste(session, data, { plain = false } = {}) {
    const words = data.getData('text/plain'), html = plain ? '' : data.getData('text/html');
    session.seal();
    if (!plain && kept && (flat(words) === flat(kept.text) || (!kept.text && words === ' '))) return session.run('insert', kept.nodes);
    if (html) {
        const nodes = nodesOf(html);
        if (nodes.length) return session.run('insert', nodes);
    }
    const pictures = [...(data.files || [])].filter((f) => f.type.startsWith('image/'));
    if (pictures.length && !words) {
        pasteImages(session, pictures);
        return true;
    }
    if (!words) return false;
    const address = words.trim();
    if (!session.selection.empty && session.selection.type === 'text' && /^(https?:\/\/|mailto:)\S+$/i.test(address)) return session.run('link', address);
    return session.run('insert', { text: flat(words) });
}

/** Put pictures in, each as a figure; a file is kept in the document as its bytes. */
export async function pasteImages(session, files) {
    for (const file of files) {
        const src = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
        session.run('figure', { src, alt: (file.name || '').replace(/\.\w+$/, '') });
    }
}

/** For a program's own Paste command: what is on the clipboard now, as text. */
export async function pasteNow(session, options) {
    const words = await navigator.clipboard.readText();
    return paste(session, { getData: (type) => (type === 'text/plain' ? words : '') }, options);
}
