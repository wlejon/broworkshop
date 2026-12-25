// wordlist.js — words learnt from texts, with how often each was seen.
//
// A list made of what one has written knows what it has seen and not what there
// is. So it answers 'right', 'wrong' or 'unsure': a word it does not know is
// wrong for a list that has seen much, but for a small one only when it is a
// letter away from a word that is far commoner. The same makes a slip in the
// texts themselves stay a slip.

import { Affixes, ENGLISH } from './affix.js';
import { KEYBOARDS, bits, distance, maskOf, neighbours } from './distance.js';

const FULL = 12000;     // words from which on what is not known is wrong
const COMMON = 20;      // times as often as its neighbour a word is seen for that to be a slip
const SLIP = 0.96;      // as far as one slip goes: a letter more or less, two changed about, the next key
const KEYS = neighbours(KEYBOARDS.qwerty);

/** Words that are right although a commoner one is a slip away. */
const FINE = new Set(`casual causal costume custom desert dessert diary dairy angle angel quite quiet trial trail there three these those though through
    thought tough where were wire weird unite untie united untied after alter other order father farther later latter lose loose moral morale since
    sine short shirt still style sting string strong stage state start stare stand stray story store thing think then than whole whale words world
    worse worst write white works would wound first fist found round form from`.split(/\s+/));

const splitter = new Intl.Segmenter(undefined, { granularity: 'word' });

/** The words of a text: `{ at, word }`, without numbers, addresses and names of files. */
export function wordsOf(text) {
    const plain = String(text).normalize('NFC').replace(/\u2019/g, "'").replace(/\S*(?:[/@\\]|\w\.\w)\S*/g, (s) => ' '.repeat(s.length)), out = [];
    for (const s of splitter.segment(plain)) if (s.isWordLike && s.segment.length > 1 && !/[\d_]/.test(s.segment)) out.push({ at: s.index, word: s.segment });
    return out;
}

export class WordList {
    /** `rules` are affix rules (affix.js) by which a word it knows gives others. */
    constructor({ words = {}, rules = null, name = '' } = {}) {
        this.name = name;
        this.words = new Map(Object.entries(words));
        this.affixes = new Affixes(rules || '');
        this.forget();
    }

    /** What was worked out from the words, until others are learnt. */
    forget() {
        this.letters = '';
        this.often = null;
        this.known = new Map();
    }

    get size() { return this.words.size; }
    get full() { return this.words.size >= FULL; }

    /** Take in the words of a text; gives how many there were. */
    learn(text) {
        const found = wordsOf(text);
        for (const { word } of found) this.words.set(word, (this.words.get(word) || 0) + 1);
        this.forget();
        return found.length;
    }

    clear() {
        this.words.clear();
        this.forget();
    }

    /** How often a word was seen, however its first letter was written. */
    count(word) {
        const low = word.toLowerCase(), own = this.words.get(word) || 0;
        if (low === word) return own;
        const title = low[0].toUpperCase() + low.slice(1);
        return own + (this.words.get(low) || 0) + (title === word ? 0 : this.words.get(title) || 0);
    }

    /** The letters its words are made of, the commonest first. */
    alphabet() {
        if (!this.letters) {
            const seen = new Map();
            for (const [word, n] of this.words) for (const c of word.toLowerCase()) seen.set(c, (seen.get(c) || 0) + n);
            this.letters = [...seen].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([c]) => c).join('');
        }
        return this.letters;
    }

    verdict(word) {
        let v = this.known.get(word);
        if (!v) this.known.set(word, v = this.judge(word));
        return v;
    }

    judge(word) {
        const n = this.count(word);
        if (n >= 3 || this.derived(word)) return 'right';
        if (this.slip(word, n)) return 'wrong';
        return n ? 'right' : this.full ? 'wrong' : 'unsure';
    }

    /** Whether a word is a slip away from one seen far more often. */
    slip(word, n) {
        // Short words are all neighbours of each other, and names are what they are.
        if (word.length < 4 || /^\p{Lu}/u.test(word) || FINE.has(word)) return false;
        const { often } = this, common = often || (this.often = [...this.words].filter(([, k]) => k >= COMMON).map(([w, k]) => ({ w, k, mask: maskOf(w) })));
        const mask = maskOf(word);
        return common.some(({ w, k, mask: m }) => {
            if (k < COMMON * Math.max(1, n) || Math.abs(w.length - word.length) > 1 || bits(m ^ mask) > 2) return false;
            // Another ending is another form of the word.
            let same = 0;
            while (same < w.length && w[same] === word[same]) same++;
            return same < Math.min(w.length, word.length) - 1 && distance(word, w, KEYS, SLIP) <= SLIP;
        });
    }

    /** Whether it is a form of a word that was seen more than once. */
    derived(word) {
        const low = word.toLowerCase();
        for (const w of low === word ? [word] : [word, low]) {
            for (const { rule, base } of this.affixes.endings(w)) {
                // "stoped" and "runing": such a word doubles its last letter.
                if (/^(ed|ing)$/.test(rule.add) && /^[^aeiou]*[aeiou][bdgmnprt]$/.test(base)) continue;
                if ((this.words.get(base) || 0) > 1) return true;
            }
        }
        return false;
    }

    /** Whether it is known to be right; quicker than `verdict` for a word never seen. */
    has(word) {
        const n = this.count(word);
        return n >= 3 || (n ? this.verdict(word) === 'right' : this.derived(word));
    }
    offers() { return true; }
    all() { return this.words.keys(); }

    toJSON() { return { name: this.name, words: Object.fromEntries(this.words) }; }
}

/** Whether texts are English, by its commonest words. */
export function isEnglish(list) {
    let all = 0, own = 0;
    for (const n of list.words.values()) all += n;
    for (const w of ['the', 'and', 'of', 'to', 'in', 'is', 'that', 'it', 'for']) own += list.words.get(w) || 0;
    return own > all * 0.1;
}

/** A list of the words in `texts`, with the forms English gives them when it is that. */
export function learnFrom(texts, name = '') {
    const list = new WordList({ name });
    for (const t of texts) list.learn(t);
    if (isEnglish(list)) list.affixes = new Affixes(ENGLISH);
    return list;
}

/** A list from its JSON. */
export function wordListFrom(json) {
    const list = new WordList(json);
    if (isEnglish(list)) list.affixes = new Affixes(ENGLISH);
    return list;
}
