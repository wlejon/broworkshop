// prose.js — a speller at work in a document of lib/prose: wrong words are its
// decorations 'spelling', and one can be put right.

import { spelling } from '/lib/prose/spelling.js';

/**
 * Gives what `spelling` of lib/prose does (`at`, `look`, `again`, `close`), and
 * `suggest(word)` as a list, `replace(range, word)` and `next(pos)`.
 */
export function proseSpelling(session, speller) {
    const watch = spelling(session, { check: async (words) => speller.wrong(words) }), off = speller.onChange(() => watch.again());
    let timer = null;
    // The document's own words are looked at only while there is nothing better.
    const read = () => {
        timer = null;
        if (speller.sources.length) return;
        speller.here.clear();
        speller.here.learn(session.text());
        watch.again();
    };
    const soon = () => { if (!speller.sources.length && timer === null) timer = setTimeout(read, 600); };
    const stop = session.on('change', soon);
    soon();
    return {
        ...watch,
        suggest: (word) => speller.suggest(word),
        /** The first wrong word after `pos`, or from the start again; null when there is none. */
        next(pos) {
            const all = session.decorations('spelling');
            return all.find((r) => r.from > pos) || all[0] || null;
        },
        replace({ from, to }, word) {
            session.seal();
            session.select(from, to);
            return session.run('insertText', word);
        },
        close() {
            clearTimeout(timer);
            stop();
            off();
            watch.close();
        },
    };
}
