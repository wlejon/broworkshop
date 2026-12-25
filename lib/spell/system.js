// system.js — the dictionaries the machine has already: the spell checker of
// Windows and macOS (bro.spelling), and on Linux the Hunspell files its
// programs share.

import { Affixes } from './affix.js';
import { Dictionary } from './dictionary.js';

const SHARED = ['/usr/share/hunspell', '/usr/share/myspell/dicts', '/usr/share/myspell'];

/** Everyday English that Windows knows only with its full stop, or not at all. */
const EVERYDAY = new Set(['Mr', 'Mrs', 'Ms', 'Mx', 'etc', 'approx', 'eg', 'wifi']);

/** The system's checker in one language, as a source of a Speller. It makes its own suggestions. */
export class SystemWords {
    constructor(language) {
        this.name = this.language = language;
        this.affixes = new Affixes();
        this.known = new Map();
    }

    /** Ask about many words at once, which is far quicker than one by one. */
    prime(words) {
        const fresh = [...new Set(words)].filter((w) => !this.known.has(w));
        if (!fresh.length) return;
        const wrong = new Set(bro.spelling.wrong(fresh, this.language));
        const english = /^en\b/i.test(this.language);
        for (const w of fresh) this.known.set(w, !wrong.has(w) || (english && EVERYDAY.has(w)));
    }

    has(word) {
        this.prime([word]);
        return this.known.get(word);
    }

    verdict(word) { return this.has(word) ? 'right' : 'wrong'; }
    suggest(word) { return bro.spelling.suggest(word, this.language); }
    offers() { return true; }
    count() { return 0; }
    all() { return []; }
}

/** Where a shared Hunspell dictionary is, by its language ("en-GB"). */
async function shared() {
    const fs = require('fs').promises, found = new Map();
    if (process.platform !== 'linux') return found;
    for (const folder of SHARED) {
        const names = await fs.readdir(folder).catch(() => []);
        for (const name of names) {
            const base = /^([a-z]{2,3}(?:_[A-Za-z]+)*)\.aff$/.exec(name)?.[1], language = base?.replace(/_/g, '-');
            if (base && names.includes(`${base}.dic`) && !found.has(language)) found.set(language, `${folder}/${base}`);
        }
    }
    return found;
}

/** The languages there is something for, and the one the user reads (`''` when there is none). */
export async function systemLanguages() {
    const all = bro.spelling.languages.length ? bro.spelling.languages : [...(await shared()).keys()].sort();
    for (const wanted of bro.locale.languages) {
        const same = (l) => l.toLowerCase() === wanted.toLowerCase(), near = (l) => l.split('-')[0].toLowerCase() === wanted.split('-')[0].toLowerCase();
        const language = all.find(same) || all.find(near);
        if (language) return { all, language };
    }
    return { all, language: '' };
}

/** A source for one of those languages, or null when it is no longer there. */
export async function systemWords(language) {
    if (bro.spelling.languages.includes(language)) return new SystemWords(language);
    const base = (await shared()).get(language), fs = require('fs').promises;
    return base ? new Dictionary(await fs.readFile(`${base}.aff`), await fs.readFile(`${base}.dic`), language) : null;
}
