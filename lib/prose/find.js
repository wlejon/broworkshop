// find.js — finding and replacing. A match lies in one line of text; atoms in
// the line (a picture, a formula) match nothing and are never cut through.

import { text, textblocks } from '/lib/prose/node.js';
import { marksAt } from '/lib/prose/edit.js';
import { Selection } from '/lib/prose/selection.js';

const BREAK = '\n', ATOM = '\uFFFC';

function patternOf(query, { regex = false, caseSensitive = false, word = false } = {}) {
    if (query instanceof RegExp) return new RegExp(query.source, query.flags.includes('g') ? query.flags : query.flags + 'g');
    if (!query) return null;
    let source = regex ? String(query) : String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (word) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
    try { return new RegExp(source, caseSensitive ? 'gu' : 'giu'); } catch { return null; }
}

/** Every place that matches: `{ from, to, text, groups }`. `query` is text, or a pattern with `{ regex: true }`. */
export function findAll(doc, query, options) {
    const pattern = patternOf(query, options), out = [];
    if (!pattern) return out;
    for (const { node, pos } of textblocks(doc)) {
        let line = '';
        for (const c of node.children) line += c.isText ? c.text : c.type === 'break' ? BREAK : ATOM;
        for (const m of line.matchAll(pattern)) if (m[0]) out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length, text: m[0], groups: m.slice(1) });
    }
    return out;
}

/** What a match is replaced by: with a pattern, $1 and $& stand for what was found. */
const filled = (replacement, match, regex) => (regex ? replacement.replace(/\$(\$|&|\d)/g, (_, k) => (k === '$' ? '$' : k === '&' ? match.text : match.groups[k - 1] ?? '')) : replacement);

/** Finding in a session as one goes: what is found is shown on the page and kept up with the text. */
export class Finder {
    constructor(session) {
        this.session = session;
        this.query = '';
        this.options = {};
        this.matches = [];
        this.index = -1;
        this.off = session.on('change', () => { if (this.query) this.look(); });
        this.onChange = () => {};
    }

    /** Look for `query` from where the caret is. */
    find(query, options = {}) {
        this.query = query;
        this.options = options;
        this.look();
        const { from } = this.session.selection, next = this.matches.findIndex((m) => m.from >= from);
        this.index = this.matches.length ? Math.max(0, next) : -1;
        this.show();
        return this.matches.length;
    }

    look() {
        this.matches = findAll(this.session.doc, this.query, this.options);
        this.index = this.matches.length ? Math.max(0, Math.min(this.index, this.matches.length - 1)) : -1;
        this.show();
    }

    show() {
        const { matches, index, session } = this;
        session.decorate('found', matches.filter((_, i) => i !== index));
        session.decorate('found-here', index >= 0 ? [matches[index]] : []);
        this.onChange(this);
    }

    /** Go to the next match (or with -1 the last) and select it. */
    next(dir = 1) {
        const n = this.matches.length;
        if (!n) return null;
        const here = this.matches[this.index], sel = this.session.selection;
        // The first step goes to the match that is shown, the next ones on from it.
        if (here && sel.from === here.from && sel.to === here.to) this.index = (this.index + dir + n) % n;
        const match = this.matches[this.index];
        this.session.select(match.from, match.to);
        this.show();
        return match;
    }

    /** Replace the match that is shown and go to the next. */
    replace(replacement) {
        const match = this.matches[this.index];
        if (!match) return false;
        const { session } = this, tr = session.tr, by = filled(replacement, match, this.options.regex);
        const marks = marksAt(tr.doc, Selection.text(match.from, match.to));
        tr.splice([match.from, match.to, ...(by ? [text(by, marks)] : [])]);
        tr.select(Selection.text(match.from + by.length));
        if (!session.dispatch(tr)) return false;
        const at = this.matches.findIndex((m) => m.from >= match.from + by.length);
        this.index = this.matches.length ? Math.max(0, at) : -1;
        this.show();
        return true;
    }

    /** Replace all, as one undo; gives how many. */
    replaceAll(replacement) {
        const n = replaceAll(this.session, this.query, replacement, this.options);
        this.look();
        return n;
    }

    /** Show nothing until the next `find`. */
    close() {
        this.query = '';
        this.matches = [];
        this.index = -1;
        this.session.decorate('found', []);
        this.session.decorate('found-here', []);
    }

    destroy() {
        this.off();
        this.close();
    }
}

/** Replace every match in a session, as one undo; gives how many there were. */
export function replaceAll(session, query, replacement, options = {}) {
    const matches = findAll(session.doc, query, options), regex = options.regex || query instanceof RegExp;
    if (!matches.length) return 0;
    const { tr } = session;
    tr.splice(...matches.map((m) => {
        const by = filled(replacement, m, regex);
        return [m.from, m.to, ...(by ? [text(by, marksAt(tr.doc, Selection.text(m.from, m.to)))] : [])];
    }));
    return session.dispatch(tr) ? matches.length : 0;
}
