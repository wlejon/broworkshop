// dictionary.js — a Hunspell dictionary: words with flags (.dic) and what the
// flags mean (.aff). A word is right when taking affixes off it leads to a word
// that has their flags, or when it is put together of words that may be.
//
// Not done: COMPOUNDRULE (made for numbers such as "21st", which are not looked
// at), and the finer CHECKCOMPOUND lines, so a few wrong compounds pass.

import { Affixes, decode, encodingOf } from './affix.js';

const PARTS = 4;

export class Dictionary {
    /** `aff` and `dic` as bytes or text. */
    constructor(aff, dic, name = '') {
        const rules = decode(aff);
        this.name = name;
        this.affixes = new Affixes(rules);
        /** The flags of each word, a list of sets: one word can be there more than once. */
        this.stems = new Map();
        this.read(decode(dic, encodingOf(rules)));
        this.compounds = ['COMPOUNDFLAG', 'COMPOUNDBEGIN', 'COMPOUNDLAST'].some((k) => this.affixes.words[k]);
    }

    get size() { return this.stems.size; }

    read(text) {
        const lines = text.split(/\r?\n/);
        // The first line is how many follow.
        for (let i = /^\s*\d+\s*$/.test(lines[0]) ? 1 : 0; i < lines.length; i++) {
            const m = /^((?:[^/\t\\]|\\.)+?)(?:\/(\S+))?(?:\s+\S+:.*|\t.*|\s*)$/u.exec(lines[i]);
            if (!m) continue;
            const word = m[1].replace(/\\(.)/g, '$1').trim().normalize('NFC'), flags = this.affixes.flags(m[2]), old = this.stems.get(word);
            if (old) old.push(flags);
            else this.stems.set(word, [flags]);
        }
    }

    /** 'right' or 'wrong'. */
    verdict(word) { return this.has(word) ? 'right' : 'wrong'; }

    has(word) {
        for (const [from, to] of this.affixes.input) if (word.includes(from)) word = word.replaceAll(from, to);
        if (this.forbids(word)) return false;
        const found = this.form(word);
        if (found) return true;
        const low = word.toLowerCase();
        if (low !== word) {
            const keep = this.affixes.words.KEEPCASE, may = (w) => {
                const flags = this.form(w);
                return !!flags && !(keep && flags.has(keep));
            };
            // PARIS is Paris, and The is the; but paris is nothing.
            if (may(low)) return true;
            if (word === word.toUpperCase() && may(low[0].toUpperCase() + low.slice(1))) return true;
            if (this.compounds && this.compound(low)) return true;
        }
        return this.compounds && this.compound(word);
    }

    forbids(word) {
        const flag = this.affixes.words.FORBIDDENWORD;
        return !!flag && !!this.stems.get(word)?.some((f) => f.has(flag));
    }

    /** Whether a word may be offered in place of another. */
    offers(word) {
        const flag = this.affixes.words.NOSUGGEST;
        return !flag || !this.stems.get(word)?.some((f) => f.has(flag));
    }

    /** The flags of the word that `word` is a form of, or null; `part` asks for one that may stand in a compound. */
    form(word, part = null) {
        const plain = this.stem(word, null, null, part);
        if (plain) return plain;
        const { affixes } = this, ends = (base, prefix) => {
            for (const { rule, base: inner } of affixes.endings(base)) {
                const flags = this.stem(inner, prefix, rule, part);
                if (flags) return flags;
                // One suffix after another, when the inner one says it may.
                for (const second of affixes.endings(inner)) {
                    if (!second.rule.cont.has(rule.flag)) continue;
                    const deep = this.stem(second.base, prefix, second.rule, part);
                    if (deep) return deep;
                }
            }
            return null;
        };
        const ended = ends(word, null);
        if (ended) return ended;
        for (const { rule, base } of affixes.beginnings(word)) {
            const flags = this.stem(base, rule, null, part) || (rule.cross ? ends(base, rule) : null);
            if (flags) return flags;
        }
        return null;
    }

    stem(base, prefix, suffix, part) {
        const { NEEDAFFIX: need, ONLYINCOMPOUND: only, CIRCUMFIX: around } = this.affixes.words;
        for (const flags of this.stems.get(base) || []) {
            if (suffix && !flags.has(suffix.flag) && !prefix?.cont.has(suffix.flag)) continue;
            if (prefix && !flags.has(prefix.flag) && !suffix?.cont.has(prefix.flag)) continue;
            if (prefix && suffix && !(prefix.cross && suffix.cross)) continue;
            if (need && flags.has(need) && !prefix && !suffix) continue;
            if (around && !!prefix?.cont.has(around) !== !!suffix?.cont.has(around)) continue;
            if (part ? !part.some((f) => flags.has(f) || suffix?.cont.has(f)) : only && (flags.has(only) || suffix?.cont.has(only))) continue;
            return flags;
        }
        return null;
    }

    compound(word, at = 0) {
        const { words: w, compoundMin: min } = this.affixes, first = at === 0;
        if (at >= PARTS) return false;
        const kinds = (...names) => ['COMPOUNDFLAG', ...names].map((n) => w[n]).filter(Boolean);
        if (!first && this.part(word, kinds('COMPOUNDLAST'), true)) return true;
        for (let cut = min; cut <= word.length - min; cut++) {
            if (this.part(word.slice(0, cut), kinds(first ? 'COMPOUNDBEGIN' : 'COMPOUNDMIDDLE'), false) && this.compound(word.slice(cut), at + 1)) return true;
        }
        return false;
    }

    /** In the middle only words as they are, or with an ending that is for that; the last may have any ending. */
    part(word, kinds, last) {
        const title = word[0].toUpperCase() + word.slice(1);
        if (last) return !!this.form(word, kinds) || !!this.form(title, kinds);
        const permit = this.affixes.words.COMPOUNDPERMITFLAG;
        for (const w of [word, title]) {
            if (this.stem(w, null, null, kinds)) return true;
            if (permit) for (const { rule, base } of this.affixes.endings(w)) if (rule.cont.has(permit) && this.stem(base, null, rule, kinds)) return true;
        }
        return false;
    }

    /** Words to compare a wrong one with. */
    all() { return this.stems.keys(); }
    count() { return 1; }
}
