// spell.js — spelling in the app: a wrong word's menu, and where its words are from.

import { textBetween } from '/lib/prose/index.js';
import { Speller, SpellStore } from '/lib/spell/index.js';
import { proseSpelling } from '/lib/spell/prose.js';
import { nameOf, readFile } from './files.js';
import { menu } from '/lib/kit/float.js';

export class Spelling {
    constructor(app, folder = `${bro.app.dataDir}/spelling`) {
        this.app = app;
        this.speller = new Speller();
        this.store = new SpellStore(this.speller, folder);
        this.watch = null;
        app.ed.host.addEventListener('contextmenu', (e) => {
            const pos = app.ed.view.posAtPoint(e.clientX, e.clientY), found = pos === null ? null : this.watch?.at(pos);
            if (!found) return;
            e.preventDefault();
            this.menu(found);
        });
    }

    async start() {
        const bad = await this.store.load();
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
        if (!found) return void this.app.note('No wrong word was found');
        ed.session.select(found.from, found.to);
        ed.reveal();
        this.menu(found);
    }

    entries() {
        const { speller, store } = this, books = speller.sources.filter((s) => s !== store.learnt);
        return [
            { title: 'Next wrong word', key: 'F7', run: () => this.next() },
            { title: this.on ? 'Stop marking wrong words' : 'Mark wrong words', run: () => this.turn(!this.on) },
            { title: 'Open a dictionary...', run: () => this.open() },
            { title: 'Learn words from my texts...', run: () => this.learn() },
            ...books.map((b) => ({ title: `Without ${b.name}`, run: () => store.close(b) })),
            { title: `Forget the ${store.learnt?.size.toLocaleString()} learnt words`, off: !store.learnt, run: () => store.forget() },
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
