// check.js — whether a document is one, and whether the page shows it.
//
// Every step is checked where it is made (node.js `build`), so these look at
// the whole again from the outside: after a test, after a file is read, or when
// something looks wrong. Both give a sentence, or null when all is well.

import { NODES, fault } from '/lib/prose/schema.js';
import { Place, nodeAt } from '/lib/prose/node.js';
import { tableFault } from '/lib/prose/grid.js';

export function checkDocument(doc, selection = null) {
    let wrong = fault(doc);
    if (wrong) return wrong;
    const visit = (n, start) => {
        let pos = start, inside = 0;
        for (const c of n.children) {
            const own = fault(c);
            if (own) return `at ${pos}: ${own}`;
            if (c.type === 'table') {
                const torn = tableFault(c);
                if (torn) return `at ${pos}: table: ${torn}`;
            }
            const deep = c.children.length ? visit(c, pos + 1) : null;
            if (deep) return deep;
            const size = c.type === 'text' ? c.text.length : NODES[c.type].holds === null ? 1 : c.inside + 2;
            if (size !== c.size) return `at ${pos}: ${c.type} says it is ${c.size} long and is ${size}`;
            inside += c.size;
            pos += c.size;
        }
        return inside === n.inside ? null : `at ${start}: ${n.type} says it holds ${n.inside} and holds ${inside}`;
    };
    wrong = visit(doc, 0);
    if (wrong || !selection) return wrong;

    if (selection.from < 0 || selection.to > doc.inside) return `the selection ${selection.from} to ${selection.to} is outside the document`;
    if (selection.type === 'text') {
        for (const pos of [selection.anchor, selection.head]) if (!new Place(doc, pos).parent.isTextblock) return `the selection's end ${pos} is not in a line of text`;
    } else if (selection.type === 'node') {
        const n = nodeAt(doc, selection.from);
        if (!n || selection.from + n.size !== selection.to) return `no node is selected at ${selection.from}`;
    } else if (nodeAt(doc, selection.anchor)?.type !== 'cell' || nodeAt(doc, selection.head)?.type !== 'cell') return 'the selected cells are not cells';
    return null;
}

/** Whether the elements of a view are those of its document, with the words in them, and positions go there and back. */
export function checkView(view) {
    const { doc } = view.session;
    const visit = (part, n, pos) => {
        if (part.node !== n) return `at ${pos}: the page shows an older ${n.type}`;
        if (!part.dom.isConnected) return `at ${pos}: the ${n.type} is not on the page`;
        if (n.type === 'code') {
            const shown = part.editor ? part.editor.value : part.hold.textContent;
            return shown === n.textContent ? null : `at ${pos}: the code shows ${JSON.stringify(shown.slice(0, 40))}`;
        }
        if (n.isTextblock) {
            const want = n.children.map((c) => (c.isText ? c.text : '')).join(''), got = part.runs.map((r) => (r.kind === 'text' ? r.dom.data : '')).join('');
            if (got !== want) return `at ${pos}: the page says ${JSON.stringify(got.slice(0, 40))} for ${JSON.stringify(want.slice(0, 40))}`;
            const all = [...textNodes(part.hold)].map((t) => t.data).join('');
            if (all !== want) return `at ${pos}: there is text on the page that is not in the document: ${JSON.stringify(all.slice(0, 60))}`;
        } else if (part.kids) {
            if (part.kids.length !== n.children.length) return `at ${pos}: ${part.kids.length} elements for the ${n.children.length} nodes in ${n.type}`;
            let at = pos + 1, last = null;
            for (let i = 0; i < part.kids.length; i++) {
                const wrong = visit(part.kids[i], n.children[i], at);
                if (wrong) return wrong;
                if (part.kids[i].dom.parentNode !== part.hold) return `at ${at}: ${n.children[i].type} is not in its ${n.type}`;
                if (last && !(last.compareDocumentPosition(part.kids[i].dom) & 4)) return `at ${at}: the elements are out of order`;
                last = part.kids[i].dom;
                at += n.children[i].size;
            }
        }
        return null;
    };
    const wrong = visit(view.root, doc, -1);
    if (wrong) return wrong;
    const step = Math.max(1, Math.floor(doc.inside / 400));
    for (let pos = 0; pos <= doc.inside; pos += step) {
        if (!new Place(doc, pos).parent.isTextblock) continue;
        const at = view.domAt(pos);
        if (!at) continue;
        const back = view.posAt(at.node, at.offset);
        if (back !== pos) return `position ${pos} is shown where ${back} is`;
    }
    return null;
}

/** The text nodes that are the document's own, not those in the elements that stand for an atom. */
function* textNodes(el) {
    for (const c of el.childNodes) {
        if (c.nodeType === 3) yield c;
        else if (c.nodeType === 1 && c.getAttribute('contenteditable') !== 'false') yield* textNodes(c);
    }
}
