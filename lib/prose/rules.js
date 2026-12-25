// rules.js — what typing turns into: "# " a heading, "- " a list, **words** bold.
//
// A rule looks at the line up to the caret just after a letter was typed. What
// it makes is an undo of its own, so Ctrl+Z (or Backspace right after) gives
// back what was typed.

import { Open, Place, node, nodeAt } from '/lib/prose/node.js';
import { mark, sharedAttrs } from '/lib/prose/schema.js';
import { Selection } from '/lib/prose/selection.js';
import { insertNodes } from '/lib/prose/edit.js';
import { listAt, toggleList } from '/lib/prose/lists.js';

/** At the start of a line: pattern, and what it does once the typed signs are gone. */
const LINE_RULES = [
    [/^(#{1,6}) $/, (tr, m, pos) => tr.setNode(pos, 'heading', { ...sharedAttrs('heading', nodeAt(tr.doc, pos).attrs), level: m[1].length })],
    [/^[-*+] $/, (tr) => outsideList(tr, 'bullet')],
    [/^(\d{1,4})[.)] $/, (tr, m) => outsideList(tr, 'number', { start: Number(m[1]) })],
    [/^([aAiI])[.)] $/, (tr, m) => outsideList(tr, 'number', { format: m[1] })],
    [/^\[([ xX]?)\] $/, (tr, m, pos) => {
        const at = listAt(tr.doc, pos + 1);
        if (at) tr.setNode(at.place.before(at.depth), 'list', { kind: 'task' });
        else if (!toggleList(tr, 'task')) return false;
        const found = listAt(tr.doc, tr.selection.head);
        if (/x/i.test(m[1])) tr.setAttrs(found.place.before(found.item), { done: true });
        return true;
    }],
    [/^> $/, (tr, m, pos) => tr.wrap(pos, pos + nodeAt(tr.doc, pos).size, Open.make('quote'))],
    [/^---$/, (tr) => insertNodes(tr, [node('rule')])],
    [/^\$\$ $/, (tr) => insertNodes(tr, [node('formula')])],
];
const CODE_RULE = /^```([\w+#-]*) $/;

/** In the text: pattern, whose first group stays plain and whose second is what the mark goes on. */
const MARK_RULES = [
    [/(^|[^*])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'strong'],
    [/(^|[^_\w])__([^_\s](?:[^_]*[^_\s])?)__$/, 'strong'],
    [/(^|[^*])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 'em'],
    [/(^|[^_\w])_([^_\s](?:[^_]*[^_\s])?)_$/, 'em'],
    [/(^|[^~])~~([^~\s](?:[^~]*[^~\s])?)~~$/, 'strike'],
    [/(^|[^=])==([^=\s](?:[^=]*[^=\s])?)==$/, 'highlight'],
    [/(^|[^`])`([^`]+)`$/, 'code'],
];
const MATH_RULE = /(^|[^$\\\d])\$([^$\s](?:[^$]*[^$\s])?)\$$/;
const LINK_RULE = /(^|[\s(])((?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]}'])([\s.,;:!?)]?\s)$/i;

const outsideList = (tr, kind, attrs) => !listAt(tr.doc, tr.selection.head) && toggleList(tr, kind, attrs);

/**
 * Add to `tr`, a new transaction at the caret, what the line up to it means.
 * Gives true when it did something.
 */
export function inputRule(tr) {
    const pos = tr.selection.head, place = new Place(tr.doc, pos), { parent } = place;
    if (!tr.selection.empty || !parent.isTextblock || parent.type === 'code') return false;
    let line = '';
    for (const c of parent.children) line += c.isText ? c.text : '\uFFFC';
    line = line.slice(0, place.offset);
    if (place.nodeBefore?.marks.some((m) => m.type === 'code')) return false;

    if (parent.type === 'paragraph') {
        const code = CODE_RULE.exec(line);
        if (code && place.offset === parent.inside) {
            tr.splice([place.before(), place.after(), node('code', { language: code[1] })]);
            tr.select(Selection.text(place.start()));
            return true;
        }
        for (const [pattern, make] of LINE_RULES) {
            const m = pattern.exec(line);
            if (!m) continue;
            tr.delete(place.start(), pos);
            return attempt(() => make(tr, m, place.before()) !== false);
        }
    }
    for (const [pattern, type] of MARK_RULES) {
        const m = pattern.exec(line);
        if (!m) continue;
        const signs = (m[0].length - m[1].length - m[2].length) / 2, from = pos - m[0].length + m[1].length;
        tr.splice([from, from + signs], [pos - signs, pos]);
        tr.remark(from, from + m[2].length, [mark(type)]);
        tr.select(Selection.text(from + m[2].length));
        tr.withMarks(markless(place, type));
        return true;
    }
    const math = MATH_RULE.exec(line);
    if (math) {
        const from = pos - math[0].length + math[1].length;
        tr.splice([from, pos, node('math', { latex: math[2] })]);
        tr.select(Selection.text(from + 1));
        return true;
    }
    const link = LINK_RULE.exec(line);
    if (link) {
        const to = pos - link[3].length, from = to - link[2].length;
        if (place.nodeBefore?.marks.some((m) => m.type === 'link')) return false;
        tr.remark(from, to, [mark('link', { href: /^www/i.test(link[2]) ? 'https://' + link[2] : link[2] })]);
        return tr.changed;
    }
    return false;
}

const markless = (place, type) => (place.nodeBefore?.marks || []).filter((m) => m.type !== type && m.type !== 'inserted');

function attempt(fn) {
    try { return fn(); } catch (e) {
        if (e instanceof RangeError) return false;
        throw e;
    }
}
