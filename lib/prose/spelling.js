// spelling.js — words looked at by a speller the program brings.
//
//     const speller = spelling(session, {
//         check: async (words) => words.filter((w) => !dictionary.has(w)),  // gives the wrong ones
//         suggest: async (word) => ['…'],
//     });
//     speller.at(pos);     // { from, to, word } of the wrong word there, or null
//
// Each word is asked about once. The wrong ones are the decorations 'spelling';
// the word being typed is left alone until the caret is out of it.

import { textblocks } from '/lib/prose/node.js';

const splitter = new Intl.Segmenter(undefined, { granularity: 'word' });
const found = new WeakMap();

/** The words of a line of text with where they are, without code, addresses and numbers. */
function wordsOf(block) {
    let words = found.get(block);
    if (words) return words;
    let line = '';
    for (const c of block.children) line += c.isText && !c.marks.some((m) => m.type === 'code' || m.type === 'deleted') ? c.text : '\uFFFC'.repeat(c.size);
    line = line.replace(/\S*(?:[\/@\\]|\w\.\w)\S*/g, (s) => '\uFFFC'.repeat(s.length));
    words = [...splitter.segment(line)].filter((s) => s.isWordLike && !/[\d_\uFFFC]/.test(s.segment) && s.segment.length > 1)
        .map((s) => ({ at: s.index, word: s.segment }));
    found.set(block, words);
    return words;
}

export function spelling(session, { check, suggest = async () => [], delay = 250 }) {
    const known = new Map();        // word -> whether it is right
    let timer = null, turn = 0, closed = false;

    async function look() {
        timer = null;
        const mine = ++turn, places = [];
        for (const { node, pos } of textblocks(session.doc)) {
            if (node.type === 'code') continue;
            for (const { at, word } of wordsOf(node)) places.push({ from: pos + 1 + at, to: pos + 1 + at + word.length, word });
        }
        const ask = [...new Set(places.map((p) => p.word))].filter((w) => !known.has(w));
        if (ask.length) {
            const wrong = new Set(await check(ask));
            for (const w of ask) known.set(w, !wrong.has(w));
            // Something was typed meanwhile, and is being looked at.
            if (mine !== turn || closed) return;
        }
        const { selection: sel } = session;
        session.decorate('spelling', places.filter((p) => !known.get(p.word) && !(sel.empty && sel.head >= p.from && sel.head <= p.to)));
    }

    const soon = () => {
        turn++;
        if (timer === null) timer = setTimeout(look, delay);
    };
    const offs = [session.on('change', soon), session.on('select', soon)];
    soon();

    return {
        at: (pos) => session.decorations('spelling').find((r) => r.from <= pos && r.to >= pos) || null,
        suggest: (word) => suggest(word),
        /** Take a word as right from now on. */
        accept(word) {
            known.set(word, true);
            soon();
        },
        /** Ask about every word again: the speller knows other words than before. */
        again() {
            known.clear();
            soon();
        },
        /** Look now, not after the pause. */
        look,
        close() {
            closed = true;
            clearTimeout(timer);
            for (const off of offs) off();
            session.decorate('spelling', []);
        },
    };
}
