// The form for a new account, and for the password of one that is known.

import { h, clear } from '/lib/kit/dom.js';
import { guess, server } from '../settings.js';
import { reason } from '../format.js';

export class AccountForm {
    /** signIn(options, pass) answers a promise; forget(id); closed(). */
    constructor(root, hooks) {
        this.root = root;
        this.hooks = hooks;
    }

    get shown() { return !this.root.hidden; }

    close() {
        this.root.hidden = true;
        clear(this.root);       // the password with it
        this.hooks.closed();
    }

    /** With `known`, only its password is asked for. */
    open(known) {
        const field = (id, label, props) => {
            const input = h('input#' + id, { type: 'text', autocomplete: 'off', spellcheck: false, ...props });
            this[id] = input;
            return [h('label', { for: id }, label), input];
        };
        const pass = () => field('password', 'Password', { type: 'password' });
        this.wrong = h('p.wrong', { role: 'alert' });
        this.go = h('button#sign-in.main', { type: 'submit' }, 'Sign in');
        const form = h('form', { onsubmit: (e) => { e.preventDefault(); this.submit(known); } },
            h('h2', null, known ? known.address : 'Add an account'),
            known ? pass() : [
                field('address', 'Mail address', { onchange: () => this.fill() }), pass(),
                h('p.soft', null, 'If your provider offers app passwords, make one for Mail.'),
                field('person', 'Your name, as others see it'),
                field('imap', 'Server for incoming mail (IMAP)'), field('smtp', 'Server for outgoing mail (SMTP)'),
                field('dav', 'Calendar address (CalDAV), if you have one', { placeholder: 'https://' }),
            ],
            h('p.soft', null, 'The password is not saved: Mail asks for it at each start.'),
            this.wrong,
            h('div.row', null, this.go,
                known && h('button#forget', { type: 'button', onclick: () => { this.hooks.forget(known.id); this.close(); } }, 'Remove account'),
                h('button', { type: 'button', onclick: () => this.close() }, 'Cancel')));
        clear(this.root).appendChild(form);
        this.root.hidden = false;
        (known ? this.password : this.address).focus();
    }

    // The servers an address probably has, where nothing else was written.
    fill() {
        if (!/@[^@\s]+\.[^@\s]+$/.test(this.address.value.trim())) return;
        const likely = guess(this.address.value);
        for (const key of ['imap', 'smtp', 'dav']) if (!this[key].value || this[key].value === this[key].dataset.guess) this[key].value = this[key].dataset.guess = likely[key];
    }

    async submit(known) {
        if (this.go.disabled) return;
        this.wrong.textContent = '';
        const pass = this.password.value;
        let options = known;
        try {
            if (!known) {
                this.fill();
                const address = this.address.value.trim();
                if (!/^[^@\s]+@[^@\s]+$/.test(address)) throw new Error('The mail address is missing.');
                options = {
                    id: crypto.randomUUID(), name: this.person.value.trim(), address, user: address,
                    imap: this.imap.value.trim(), smtp: this.smtp.value.trim(), dav: this.dav.value.trim(),
                };
                server(options.imap, 993);
                server(options.smtp, 465);
            }
            if (!pass) throw new Error('The password is missing.');
            this.go.disabled = true;
            this.go.textContent = 'Signing in';
            await this.hooks.signIn(options, pass);
            this.close();
        } catch (e) {
            this.wrong.textContent = reason(e);
        }
        this.go.disabled = false;
        this.go.textContent = 'Sign in';
    }
}
