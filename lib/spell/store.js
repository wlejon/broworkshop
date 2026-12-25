// store.js — a speller kept in a folder: the dictionaries that were opened, the
// words learnt from texts, and the personal dictionary, a text file with a word
// on each line (one with a * before it is wrong).

import { Dictionary } from './dictionary.js';
import { isEnglish, learnFrom, wordListFrom } from './wordlist.js';
import { Affixes, ENGLISH } from './affix.js';

const LEARNT = 'learnt.json', OWN = 'personal.txt';

export class SpellStore {
    /** `folder` is made when something is first kept there. */
    constructor(speller, folder) {
        this.speller = speller;
        this.folder = folder;
        this.fs = require('fs').promises;
        this.path = require('path');
        this.learnt = null;
        this.last = Promise.resolve();
    }

    at(name) { return this.path.join(this.folder, name); }

    /** Read what is there. A file that cannot be read is left out, and named in what this gives. */
    async load() {
        const names = await this.fs.readdir(this.folder).catch(() => []), bad = [];
        for (const name of names.filter((n) => /\.aff$/i.test(n))) {
            try { await this.addDictionary(this.at(name)); } catch (e) { bad.push(`${name}: ${e.message}`); }
        }
        if (names.includes(LEARNT)) {
            try { this.speller.add(this.learnt = wordListFrom(JSON.parse(await this.fs.readFile(this.at(LEARNT), 'utf8')))); } catch (e) { bad.push(`${LEARNT}: ${e.message}`); }
        }
        if (names.includes(OWN)) {
            for (const line of (await this.fs.readFile(this.at(OWN), 'utf8')).split(/\r?\n/)) {
                const word = line.trim();
                if (word) (word[0] === '*' ? this.speller.never : this.speller.own).add(word.replace(/^\*/, ''));
            }
            this.speller.changed();
        }
        return bad;
    }

    async addDictionary(file) {
        const base = file.replace(/\.(aff|dic)$/i, ''), find = async (ext) => {
            for (const e of [ext, ext.toUpperCase()]) try { return await this.fs.readFile(`${base}.${e}`); } catch { /* The other way of writing it, or not there. */ }
            throw new Error(`there is no ${this.path.basename(base)}.${ext} beside it`);
        };
        const [aff, dic] = [await find('aff'), await find('dic')], name = this.path.basename(base), made = new Dictionary(aff, dic, name);
        if (!made.size) throw new Error('there are no words in it');
        for (const s of this.speller.sources) if (s instanceof Dictionary && s.name === name) this.speller.remove(s);
        this.speller.add(made);
        return { made, aff, dic };
    }

    /** Open a Hunspell dictionary by its .aff or .dic, the other being beside it, and keep a copy. */
    async open(file) {
        const { made, aff, dic } = await this.addDictionary(file);
        await this.fs.mkdir(this.folder, { recursive: true });
        await this.fs.writeFile(this.at(`${made.name}.aff`), aff);
        await this.fs.writeFile(this.at(`${made.name}.dic`), dic);
        return made;
    }

    /** Take a dictionary away, and its copy. */
    async close(dictionary) {
        this.speller.remove(dictionary);
        for (const ext of ['aff', 'dic']) await this.fs.unlink(this.at(`${dictionary.name}.${ext}`)).catch(() => {});
    }

    /** Learn the words of texts, and keep them; gives the list. */
    async learn(texts) {
        if (!this.learnt) this.speller.add(this.learnt = learnFrom(texts, 'learnt'));
        else {
            for (const t of texts) this.learnt.learn(t);
            if (isEnglish(this.learnt)) this.learnt.affixes = new Affixes(ENGLISH);
            this.speller.changed();
        }
        await this.keep(LEARNT, JSON.stringify(this.learnt));
        return this.learnt;
    }

    async forget() {
        if (!this.learnt) return;
        this.speller.remove(this.learnt);
        this.learnt = null;
        await this.fs.unlink(this.at(LEARNT)).catch(() => {});
    }

    /** Put a word in the personal dictionary. */
    async add(word) {
        this.speller.learn(word);
        const { own, never } = this.speller;
        await this.keep(OWN, [...[...own].sort(), ...[...never].sort().map((w) => `*${w}`)].join('\n') + '\n');
    }

    /** Files are written one after the other. */
    keep(name, text) {
        const next = this.last.catch(() => {}).then(async () => {
            await this.fs.mkdir(this.folder, { recursive: true });
            await this.fs.writeFile(this.at(name), text);
        });
        this.last = next;
        return next;
    }
}
