// sign.js — signing: with a certificate from a file, or one made here.

import { h } from '/lib/kit/dom.js';
import { closeFloat, openFloat } from './float.js';

const path = require('path'), fs = require('fs');

export class Signing {
    constructor(app) { this.app = app; }

    /** Ask with what to sign in a box on a page; `at` is where that is in the window. */
    ask(number, box, at) {
        const { prefs } = this.app;
        let certificate = prefs.data.certificate;
        if (certificate && !fs.existsSync(certificate)) certificate = '';
        const which = h('button.which', { title: 'Another certificate' }, certificate ? path.basename(certificate) : 'Choose a certificate\u2026');
        const word = h('input', { type: 'password', placeholder: 'Its password', 'aria-label': 'Password' });
        const reason = h('input', { placeholder: 'Reason, if any', 'aria-label': 'Reason' });
        which.addEventListener('click', async () => {
            const [file] = await showOpenFileDialogAsync('Certificates|p12;pfx;pem', false) || [];
            if (!file) return;
            certificate = file;
            which.textContent = path.basename(file);
            word.focus();
        });
        const go = () => {
            if (!certificate) return which.click();
            closeFloat(true);
            this.sign({ certificate, password: word.value, reason: reason.value, page: number, ...box });
        };
        for (const i of [word, reason]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } });
        openFloat(at, [
            h('div.wide', null, which, h('button', { onclick: () => this.make(() => this.ask(number, box, at), at), title: 'A certificate of your own, signed by itself' }, 'Make one\u2026')),
            word, reason, h('button.main', { onclick: go }, 'Sign and save'),
        ], { label: 'Sign' });
    }

    /** A certificate made here and kept in a file. */
    make(then, at) {
        const name = h('input', { placeholder: 'Your name', 'aria-label': 'Your name' });
        const word = h('input', { type: 'password', placeholder: 'A password for it', 'aria-label': 'Password' });
        const go = async () => {
            if (!name.value.trim() || !word.value) return (name.value.trim() ? word : name).focus();
            const file = await showSaveFileDialogAsync('Certificate|p12', `${name.value.trim()}.p12`);
            if (!file) return;
            closeFloat(true);
            if (this.makeTo(/\.p12$/i.test(file) ? file : `${file}.p12`, name.value.trim(), word.value)) then();
        };
        openFloat(at, [name, word, h('button.main', { onclick: go }, 'Make')], { label: 'A certificate' });
    }

    makeTo(file, name, password) {
        try {
            fs.writeFileSync(file, bro.pdf.createIdentity({ name, password }));
        } catch (e) {
            this.app.note(e.message, 'error');
            return false;
        }
        this.app.prefs.set({ certificate: file });
        return true;
    }

    /** Sign into a file that is asked for, and go on with that. */
    async sign(options) {
        const { app } = this;
        const file = await showSaveFileDialogAsync('PDF|pdf', `${app.name}-signed.pdf`);
        if (file) this.signTo(/\.pdf$/i.test(file) ? file : `${file}.pdf`, options);
    }

    signTo(file, options) {
        const { app } = this, { page } = options;
        try {
            app.doc.sign({ ...options, path: file });
        } catch (e) {
            app.note(e.message, 'error');
            return false;
        }
        app.prefs.set({ certificate: options.certificate });
        app.clean = true;
        // An encrypted file is so still: that asks for its password again.
        if (!app.openFile(file)) return true;
        app.view.goTo(page);
        app.note('Signed and saved');
        return true;
    }
}
