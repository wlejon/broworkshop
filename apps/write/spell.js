// spell.js — spelling in the app: a wrong word's menu, and where its words are from.

import { textBetween } from '/lib/prose/index.js';
import { Speller, SpellStore, systemLanguages, systemWords } from '/lib/spell/index.js';
import { proseSpelling } from '/lib/spell/prose.js';
import { nameOf, readFile } from './files.js';
import { menu } from '/lib/kit/float.js';

export class Spelling {
    constructor(app, folder = `${bro.app.dataDir}/spelling`) {
        this.app = app;
        this.speller = new Speller();
        this.store = new SpellStore(this.speller, folder);
        this.watch = null;
        /** The machine's own dictionary in use, and the languages it has. */
        this.system = null;
        this.languages = [];
        app.ed.host.addEventListener('contextmenu', (e) => {
            const pos = app.ed.view.posAtPoint(e.clientX, e.clientY), found = pos === null ? null : this.watch?.at(pos);
            if (!found) return;
            e.preventDefault();
            this.menu(found);
        });
    }

    async start() {
        const bad = await this.store.load(), { all, language } = await systemLanguages(), chosen = this.app.prefs.data.spellingLanguage;
        this.languages = all;
        try { await this.speak(all.includes(chosen) || chosen === '' ? chosen : language); } catch (e) { bad.push(e.message); }
        if (bad.length) this.app.note(`A dictionary could not be read: ${bad[0]}`, 'error');
        this.turn(this.app.prefs.data.spelling !== false);
    }

    get on() { return !!this.watch; }

    turn(on) {
        if (on === this.on) return;
        if (on) this.watch = proseSpelling(this.app.ed.session, this.speller);
        else {
            this.watch.close();
            this.watch = null;
        }
        this.app.prefs.set({ spelling: on });
    }

    /** Use the machine's dictionary for `language`, or none for ''. */
    async speak(language) {
        const made = language ? await systemWords(language) : null;
        if (this.system) this.speller.remove(this.system);
        this.system = made;
        if (made) this.speller.add(made);
    }

    async choose(language) {
        try {
            await this.speak(language);
            this.app.prefs.set({ spellingLanguage: language });
            this.turn(true);
        } catch (e) { this.app.note(`The dictionary could not be read: ${e.message}`, 'error'); }
    }

    /** What a wrong word may be, under it. */
    menu(found) {
        const { app, watch, store } = this, { ed } = app, rect = ed.view.rangeOf(found.from, found.to).getBoundingClientRect();
        const then = (fn) => () => {
            fn();
            ed.focus();
        };
        const kept = (promise) => promise.catch((e) => app.note(`The word could not be kept: ${e.message}`, 'error'));
        const meant = watch.suggest(found.word).map((word) => ({ title: word, run: then(() => watch.replace(found, word)) }));
        return menu({ getBoundingClientRect: () => rect, contains: () => false }, [
            ...meant, ...(meant.length ? [null] : []),
            { title: `"${found.word}" is right`, run: then(() => kept(store.add(found.word))) },
        ]);
    }

    /** To the next wrong word, with its menu. */
    next() {
        const { ed } = this.app;
        if (!this.on) this.turn(true);
        const found = this.watch.next(ed.selection.to);
        if (!found) return void this.app.note(this.speller.sources.length ? 'No wrong word was found' : 'There is no dictionary to check by yet. Review > Dictionaries opens one.');
        ed.session.select(found.from, found.to);
        ed.reveal();
        this.menu(found);
    }

    entries() {
        const { speller, store, system } = this, books = speller.sources.filter((s) => s !== store.learnt && s !== system);
        const names = new Intl.DisplayNames(undefined, { type: 'language', languageDisplay: 'standard' });
        const languages = this.languages.map((l) => ({ title: names.of(l), on: system?.name === l, run: () => this.choose(l) }))
            // The one in use first, the others by name.
            .sort((a, b) => b.on - a.on || a.title.localeCompare(b.title));
        return [
            { title: 'Next wrong word', key: 'F7', run: () => this.next() },
            { title: 'Mark wrong words', on: this.on, run: () => this.turn(!this.on) },
            { title: 'Dictionaries', more: [
                ...languages, ...(languages.length ? [{ title: 'No language', on: !system, run: () => this.choose('') }, null] : []),
                ...books.map((b) => ({ title: `Without ${b.name}`, run: () => store.close(b) })),
                { title: 'Open a dictionary...', run: () => this.open() },
                { title: 'Learn words from my texts...', run: () => this.learn() },
                { title: `Forget the ${store.learnt?.size.toLocaleString()} learnt words`, off: !store.learnt, run: () => store.forget() },
            ] },
        ];
    }

    async open(file) {
        if (!file) [file] = await showOpenFileDialogAsync('Hunspell dictionaries|dic;aff', false) || [];
        if (!file) return;
        try {
            const made = await this.store.open(file);
            this.app.note(`${made.name}: ${made.size.toLocaleString()} words`);
        } catch (e) { this.app.note(`${nameOf(file)} could not be read: ${e.message}`, 'error'); }
    }

    async learn(files) {
        files ||= await showOpenFileDialogAsync('Documents|docx;docm;html;htm;md;markdown;txt', true) || [];
        if (!files.length) return;
        const texts = [], bad = [];
        for (const file of files) {
            try {
                const { doc } = await readFile(file);
                texts.push(textBetween(doc, 0, doc.inside));
            } catch { bad.push(nameOf(file)); }
        }
        try {
            if (texts.length) await this.store.learn(texts);
        } catch (e) { return void this.app.note(`The words could not be kept: ${e.message}`, 'error'); }
        if (bad.length) this.app.note(`${bad.join(', ')} could not be read`, 'error');
        else this.app.note(`${this.store.learnt.size.toLocaleString()} words are known`);
    }
}
