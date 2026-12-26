// The form for a new account, and for the password of one that is known.

import { h, clear } from '/lib/kit/dom.js';
import { guess, look, server } from '../settings.js';
import { barred, reason } from '../format.js';

export class AccountForm {
    /**
     * signIn(options, pass) answers a promise; forget(id); closed(); first() is whether there is no account yet;
     * barred(error): the network is not allowed.
     */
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
        this.known = known;
        this.servers = this.found = null;
        this.wrong = h('p.wrong', { role: 'alert' });
        this.go = h('button#sign-in.main', { type: 'submit' }, 'Sign in');
        const form = h('form', { onsubmit: (e) => { e.preventDefault(); this.submit(known); } },
            h('h2', null, known ? known.address : 'Sign in to your mail'),
            known ? pass() : [
                field('address', 'Mail address', { type: 'email', placeholder: 'name@example.com', onchange: () => this.fill() }), pass(),
                field('person', 'Your name'),
                this.servers = h('details', null, h('summary', null, 'Servers'),
                    field('imap', 'Incoming mail'), field('smtp', 'Outgoing mail'), field('dav', 'Calendar', { placeholder: 'https://' })),
            ],
            this.wrong,
            h('div.row', null, this.go,
                !this.hooks.first() && h('button', { type: 'button', onclick: () => this.close() }, 'Cancel'),
                known && h('span.grow'),
                known && h('button#forget.plain', { type: 'button', onclick: () => { this.hooks.forget(known.id); this.close(); } }, 'Remove account')));
        clear(this.root).appendChild(form);
        this.root.hidden = false;
        (known ? this.password : this.address).focus();
    }

    // The servers an address probably has, where nothing else was written.
    fill() {
        if (!/@[^@\s]+\.[^@\s]+$/.test(this.address.value.trim())) return;
        const address = this.address.value.trim(), put = (likely) => {
            if (!this.address.isConnected || this.address.value.trim() !== address) return;
            for (const key of ['imap', 'smtp', 'dav']) if (!this[key].value || this[key].value === this[key].dataset.guess) this[key].value = this[key].dataset.guess = likely[key];
        };
        if (this.asked === address && this.found) return this.found;
        put(guess(address));
        this.asked = address;
        return this.found = look(address).then(put, () => {});
    }

    async submit(known) {
        if (this.go.disabled) return;
        this.wrong.textContent = '';
        const pass = this.password.value;
        let options = known;
        try {
            if (!known) {
                this.go.disabled = true;
                this.go.textContent = 'Signing in';
                await this.fill();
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
            if (barred(e)) this.hooks.barred(e);
            else this.wrong.textContent = reason(e);
            // Another password mends nothing when it is the server that is wrong.
            if (this.servers && ['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT'].includes(e.code)) this.servers.open = true;
        }
        this.go.disabled = false;
        this.go.textContent = 'Sign in';
    }
}
