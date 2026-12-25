// index.js — spelling: what is wrong, and what was meant. See README.md.
//
//     const speller = new Speller();
//     speller.add(learnFrom([text, text]));        // or new Dictionary(aff, dic)
//     speller.wrong(['word', 'wrod']);             // ['wrod']
//     speller.suggest('wrod');                     // ['word', ...]

import { KEYBOARDS, bits, distance, edits, maskOf, neighbours } from './distance.js';
import { ENGLISH, Affixes } from './affix.js';
import { WordList } from './wordlist.js';

export { Affixes, ENGLISH, decode } from './affix.js';
export { Dictionary } from './dictionary.js';
export { WordList, isEnglish, learnFrom, wordListFrom, wordsOf } from './wordlist.js';
export { KEYBOARDS, distance, neighbours } from './distance.js';
export { SpellStore } from './store.js';
export { SystemWords, systemLanguages, systemWords } from './system.js';

const clean = (word) => String(word).normalize('NFC').replace(/\u2019/g, "'").replace(/^'+|'+$/g, '');

export class Speller {
    /** `keyboard`: 'qwerty', 'qwertz', 'azerty', or rows of keys. */
    constructor({ keyboard = 'qwerty' } = {}) {
        /** Dictionaries and word lists, each with `verdict(word)`. */
        this.sources = [];
        /** Words the user has said are right, and those said to be wrong. */
        this.own = new Set();
        this.never = new Set();
        /** Words of the text being written: they show slips when nothing else knows better. */
        this.here = new WordList();
        this.keys = neighbours(KEYBOARDS[keyboard] || keyboard);
        this.rows = null;
        this.listeners = new Set();
    }

    get ready() { return this.sources.length > 0 || this.here.size > 0; }

    add(source) {
        this.sources.push(source);
        const { keyboard } = source.affixes;
        if (keyboard) this.keys = neighbours(keyboard);
        this.changed();
        return source;
    }

    remove(source) {
        this.sources = this.sources.filter((s) => s !== source);
        this.changed();
    }

    /** `fn` is called when what is right may be another thing than before; gives a function that stops it. */
    onChange(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    changed() {
        this.rows = null;
        for (const fn of this.listeners) fn(this);
    }

    /** Take a word as right from now on. */
    learn(word) {
        this.own.add(clean(word));
        this.never.delete(clean(word));
        this.changed();
    }

    /** Take a word as wrong, whatever a dictionary says. */
    forbid(word) {
        this.never.add(clean(word));
        this.own.delete(clean(word));
        this.changed();
    }

    /** 'right', 'wrong', or 'unsure' when nothing here can tell. */
    verdict(word) {
        const w = clean(word), low = w.toLowerCase();
        if (!w || /[\p{N}_]/u.test(w)) return 'right';
        if (this.never.has(w) || this.never.has(low)) return 'wrong';
        if (this.own.has(w) || this.own.has(low)) return 'right';
        // Joined by a hyphen each part is a word.
        if (/[-\u2010\u2011]/.test(w)) {
            const parts = w.split(/[-\u2010\u2011]/).filter(Boolean).map((p) => this.verdict(p));
            if (parts.includes('wrong') && !this.sources.some((s) => s.has(w))) return 'wrong';
            return parts.every((p) => p === 'right') ? 'right' : 'unsure';
        }
        // One letter, and what is all capitals and short, is no word but a sign.
        if (w.length === 1 || (w.length <= 5 && w === w.toUpperCase() && w !== low)) return 'right';
        let said = 'unsure';
        for (const s of this.sources) {
            const v = s.verdict(w);
            if (v === 'right') return v;
            if (v === 'wrong') said = v;
        }
        if (said === 'unsure' && this.here.size && this.here.verdict(w) === 'wrong') return 'wrong';
        return said;
    }

    check(word) { return this.verdict(word) !== 'wrong'; }

    /** Those of `words` that are wrong. */
    wrong(words) {
        const asked = words.flatMap((w) => clean(w).split(/[-\u2010\u2011]/)).filter((w) => w && !/[\p{N}_]/u.test(w));
        for (const s of this.sources) s.prime?.(asked);
        return words.filter((w) => !this.check(w));
    }

    /** What may have been meant, the likeliest first. */
    suggest(word, most = 6) {
        const wrong = clean(word), low = wrong.toLowerCase(), found = new Map(), { keys } = this;
        // A source with suggestions of its own is asked for them; of the others each likely word is tried.
        const lists = this.sources.length ? this.sources.filter((s) => !s.suggest) : [this.here];
        const known = (w) => !this.never.has(w) && (this.own.has(w) || lists.some((s) => s.has(w) && s.offers(w)));
        const offer = (w, cost) => {
            if (w === wrong || !w) return;
            // Of two as near the commoner.
            const n = Math.max(0, ...lists.map((s) => s.count(w))), rank = cost - Math.min(0.35, Math.log10(1 + n) * 0.09);
            if (!(found.get(w) <= rank)) found.set(w, rank);
        };
        const named = (w) => (known(w) ? w : known(w[0]?.toUpperCase() + w.slice(1)) ? w[0].toUpperCase() + w.slice(1) : null);

        for (const s of this.sources) s.suggest?.(wrong).forEach((w, i) => { if (!this.never.has(w)) offer(w, 0.3 + i * 0.2); });
        if (low !== wrong && known(low)) offer(low, 0.2);
        const rules = lists.map((s) => s.affixes).concat(isLatin(low) ? [PLAIN] : []);
        for (const r of rules) for (const w of r.replaced(low)) if (w.split(' ').every((p) => known(p) || p === 'a')) offer(w, 0.5);
        const letters = new Set(lists.map((s) => s.affixes.letters || s.alphabet?.() || '').join('').toLowerCase() + (isLatin(low) ? PLAIN.letters : '')), tried = new Set();
        for (const w of edits(low, letters)) {
            if (!w || tried.has(w)) continue;
            tried.add(w);
            const right = named(w);
            if (right) offer(right, distance(low, w, keys));
        }
        for (let i = 1; i < low.length; i++) {
            const a = low.slice(0, i), b = low.slice(i), short = Math.min(a.length, b.length) < 3 && !/^(a|i|an|in|of|to|is|it|on|at|be|as|or|we|he|no|so|do|by)$/.test(a.length < 3 ? a : b);
            if (!short && known(a) && known(b)) offer(`${a} ${b}`, 1.1);
        }
        if (found.size < 3) for (const [w, cost] of this.scan(low, lists)) if (known(w)) offer(w, cost);

        const cased = (w) => (wrong === wrong.toUpperCase() && wrong.length > 1 ? w.toUpperCase() : /^\p{Lu}/u.test(wrong) ? w[0].toUpperCase() + w.slice(1) : w);
        return [...new Set([...found].sort((a, b) => a[1] - b[1]).map(([w]) => cased(w)))].slice(0, most);
    }

    /** Words two slips away, found by going over all there are; endings are taken off first and put on again. */
    scan(low, lists) {
        const out = [], sets = this.rows || (this.rows = lists.map((s) => {
            const words = [...s.all()], masks = new Int32Array(words.length);
            words.forEach((w, i) => { masks[i] = maskOf(w.toLowerCase()); });
            return { source: s, words, masks };
        }));
        for (const { source, words, masks } of sets) {
            const bases = [{ base: low, end: '', strip: '' }], seen = new Set([low]);
            for (const { rule, base } of source.affixes.endings(low)) {
                if (bases.length >= 6 || base.length < 3 || seen.has(base)) continue;
                seen.add(base);
                bases.push({ base, end: rule.add, strip: rule.strip });
            }
            for (const { base, end, strip } of bases) {
                const mask = maskOf(base), limit = 1.9;
                for (let i = 0; i < words.length; i++) {
                    const w = words[i];
                    if (Math.abs(w.length - base.length) > 2 || bits(masks[i] ^ mask) > 4) continue;
                    const cost = distance(base, w.toLowerCase(), this.keys, limit);
                    if (cost === Infinity || !w.endsWith(strip)) continue;
                    out.push([w.slice(0, w.length - strip.length) + end, cost]);
                }
            }
        }
        return out.sort((a, b) => a[1] - b[1]).slice(0, 40);
    }
}

const PLAIN = new Affixes(ENGLISH);
const isLatin = (w) => /^[a-z']+$/.test(w);
