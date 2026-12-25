// The mail being written. It goes when Send is clicked, or at the time given
// when Send later is, and by no other way: the fields are in no form, so Enter
// in one of them does nothing.

import { h, clear, fmtBytes } from '/lib/kit/dom.js';
import { addressLine, maybeGone, reason, whenFully } from '../format.js';

const mail = require('mail');
const pad = (n) => String(n).padStart(2, '0');

export class Compose {
    /**
     * hooks: accounts() gives those signed in; done(text, waiting) once it is
     * sent or kept, `waiting` the id it had among the mail that waits, and a
     * third, the draft it was;
     * later(account, message, { due, options, about }), or null without it;
     * typed(now) when something was written, now() giving what there is of it
     * (`unfinished`), and typed(null) when that is sent, kept or discarded.
     */
    constructor(root, hooks) {
        this.root = root;
        this.hooks = hooks;
        this.busy = false;
        this.bare = false;      // it was said that it has no subject
        root.addEventListener('input', () => this.hooks.typed(() => this.unfinished()));
    }

    get shown() { return !this.root.hidden; }

    /**
     * `options` as mail.build takes them. about: the account, the item it
     * answers, the draft it goes on with, the `event` whose invitation it
     * answers (Account.send), the id of the waiting mail it changes, and
     * `prepared` when an agent wrote it, `unsaved` when it was being written
     * when Mail ended. False while another is being written.
     */
    open(options, { account, answered = null, draft = null, event = null, waiting = null, prepared = false, unsaved = false }) {
        if (this.shown && (this.busy || this.written() !== this.first)) return false;
        this.answered = answered;
        this.draft = draft;
        this.event = event;
        this.waiting = waiting;
        this.prepared = prepared;
        this.bare = false;
        this.rest = { inReplyTo: options.inReplyTo, references: options.references, calendar: options.calendar };
        this.files = (options.attachments || []).slice();
        const list = (v) => (typeof v === 'string' ? v : addressLine(v));
        const field = (id, label, value) => {
            this[id] = h('input#c-' + id, { type: 'text', value: value || '', autocomplete: 'off' });
            return h('div.field', null, h('label', { for: 'c-' + id }, label), this[id]);
        };
        // Cc and Bcc are there when they have something, or are asked for.
        const to = field('to', 'To', list(options.to)), copies = [field('cc', 'Cc', list(options.cc)), field('bcc', 'Bcc', list(options.bcc))];
        if (!this.cc.value && !this.bcc.value) {
            const more = h('button#c-copies.plain', { type: 'button', onclick: () => { more.remove(); for (const f of copies) f.hidden = false; this.cc.focus(); } }, 'Cc / Bcc');
            for (const f of copies) f.hidden = true;
            to.appendChild(more);
        }
        const accounts = this.hooks.accounts();
        this.from = h('select#c-from', null, accounts.map((a) => h('option', { value: a.options.id }, addressLine([a.me]))));
        this.from.value = account.options.id;
        // What it answers, or goes on with, is in that account.
        this.from.disabled = accounts.length < 2 || !!answered || !!draft;
        this.text = h('textarea#c-text', { 'aria-label': 'Text' });
        this.text.value = options.text || '';
        this.chips = h('div.row');
        this.says = h('span.wrong.grow', { role: 'alert' });
        this.discardButton = h('button#c-discard', { type: 'button', onclick: () => this.discard() }, 'Discard');
        this.sendButton = h('button#c-send.main', { type: 'button', onclick: () => this.send() }, 'Send');
        this.draftButton = h('button#c-draft', { type: 'button', onclick: () => this.keep() }, 'Save draft');
        clear(this.root).append(
            ...(accounts.length > 1 ? [h('div.field', null, h('label', { for: 'c-from' }, 'From'), this.from)] : []),
            to, ...copies,
            field('subject', 'Subject', options.subject), this.text, this.chips,
            this.laterRow(),
            h('div.row', null, this.sendButton, h('button#c-later', { type: 'button', disabled: !this.hooks.later, onclick: () => { this.when.hidden = !this.when.hidden; } }, 'Send later'),
                h('button', { type: 'button', onclick: () => this.attach() }, 'Attach'), this.draftButton, this.says, this.discardButton));
        this.root.hidden = false;
        this.showFiles();
        this.first = prepared || unsaved ? '' : this.written();     // (what an agent wrote is not lost by one click either)
        if (this.to.value) {
            this.text.focus();
            this.text.setSelectionRange(0, 0);
        } else this.to.focus();
        return true;
    }

    // When to send it: tomorrow at eight unless said otherwise.
    laterRow() {
        const next = new Date();
        next.setDate(next.getDate() + 1);
        this.day = h('input#c-day', { type: 'date', 'aria-label': 'Day', value: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}` });
        this.time = h('input#c-time', { type: 'time', 'aria-label': 'Time', value: '08:00' });
        this.waitButton = h('button#c-wait.main', { type: 'button', onclick: () => this.later() }, 'Send at this time');
        this.when = h('div#c-when.row', null, this.day, this.time, this.waitButton, h('span.soft.grow', null, 'It goes then if Mail is open and signed in.'));
        this.when.hidden = true;
        return this.when;
    }

    close() {
        this.root.hidden = true;
        clear(this.root);
        this.hooks.typed(null);
    }

    /** All there is of it, to go on with another time: { account, bytes, options, about }, or null. */
    unfinished() {
        const account = this.shown && this.written() !== this.first ? this.account() : null;
        if (!account) return null;
        // Its bytes are for the files: an address may be half written.
        const { bytes } = mail.build({ from: account.me, subject: this.subject.value, text: this.text.value, attachments: this.files });
        return { account: account.options.id, bytes, options: this.options, about: { ...this.about, waiting: this.waiting, prepared: this.prepared } };
    }

    get options() { return { ...this.rest, to: this.to.value, cc: this.cc.value, bcc: this.bcc.value, subject: this.subject.value, text: this.text.value }; }

    written() { return JSON.stringify([this.to.value, this.cc.value, this.bcc.value, this.subject.value, this.text.value, this.files.length]); }

    say(text) { this.says.textContent = text; }

    showFiles() {
        clear(this.chips);
        if (this.prepared) this.chips.appendChild(h('span.wrong.prepared', null, 'Prepared by an agent: read it, and whom it goes to, before you send it'));
        if (this.rest.calendar) this.chips.appendChild(h('span.soft', null, 'With your answer for the organizer\'s calendar'));
        if (this.event) this.chips.appendChild(h('span.soft', null, this.event.status === 'declined' ? 'Once sent, the event is taken out of your calendar' : 'Once sent, the event goes into your calendar'));
        this.files.forEach((file, i) => {
            const size = file.content ? ` (${fmtBytes(file.content.length)})` : '';
            this.chips.appendChild(h('button', { type: 'button', title: 'Leave out', onclick: () => { this.files.splice(i, 1); this.showFiles(); } }, `${file.filename || file.type}${size} \u00d7`));
        });
    }

    async attach() {
        let handles;
        try {
            handles = await showOpenFilePicker({ multiple: true });
        } catch (_) { return; }     // (none was picked)
        try {
            for (const handle of handles) {
                const file = await handle.getFile();
                this.files.push({ filename: file.name, type: file.type || undefined, content: new Uint8Array(await file.arrayBuffer()) });
            }
            this.hooks.typed(() => this.unfinished());
        } catch (_) { this.say('A file could not be read.'); }
        this.showFiles();
    }

    /** Asks once more by its own label when something was written. */
    discard() {
        if (this.busy) return;
        if (this.written() === this.first || this.discardButton.dataset.sure) this.close();
        else {
            this.discardButton.dataset.sure = 'yes';
            this.discardButton.textContent = 'Discard it?';
            // Asked a while ago is not asked: a click later on would lose the text at once.
            const button = this.discardButton;
            setTimeout(() => {
                delete button.dataset.sure;
                button.textContent = 'Discard';
            }, 5000);
        }
    }

    account() { return this.hooks.accounts().find((a) => a.options.id === this.from.value); }

    build(account, more) {
        return mail.build({
            ...this.rest, from: account.me, to: this.to.value, cc: this.cc.value, bcc: this.bcc.value, subject: this.subject.value, text: this.text.value,
            attachments: this.files, ...more,
        });
    }

    // One thing at a time: a second click while it goes sends no second mail.
    async run(button, label, task) {
        if (this.busy) return;
        const account = this.account(), before = button.textContent;
        if (!account) return this.say('That account is signed out.');
        this.say('');
        this.busy = this.sendButton.disabled = this.draftButton.disabled = this.waitButton.disabled = true;
        button.textContent = label;
        try {
            const text = await task(account);
            const { draft } = this;
            this.close();
            this.hooks.done(text, this.waiting, draft);
        } catch (e) {
            this.say(e.said || reason(e));
        }
        this.busy = this.sendButton.disabled = this.draftButton.disabled = this.waitButton.disabled = false;
        button.textContent = before;
    }

    keep() {
        return this.run(this.draftButton, 'Saving', async (account) => {
            await account.keepDraft(this.build(account, { keepBcc: true }), this.draft);
            return { good: 'Saved among the drafts.' };
        });
    }

    // Built, with somebody to send it to.
    ready(account, more) {
        const message = this.build(account, more);
        const { to } = message.envelope, odd = to.find((a) => !/^[^@\s]+@[^@\s]+$/.test(a));
        if (!to.length) throw new Error('Nobody to send it to yet.');
        if (odd) throw new Error(`Not a mail address: ${odd}`);
        if (!this.subject.value.trim() && !this.bare) {
            this.bare = true;
            this.subject.focus();
            throw new Error('It has no subject. Write one, or press again to send it without.');
        }
        return message;
    }

    get about() { return { answered: this.answered, draft: this.draft, event: this.event }; }

    later() {
        return this.run(this.waitButton, 'Keeping it', async (account) => {
            const due = new Date(`${this.day.value}T${this.time.value}`);
            if (!(due > new Date())) throw new Error('Choose a time that is still to come.');
            this.hooks.later(account, this.ready(account, { date: due }), { due, options: this.options, about: this.about });
            return { good: `It goes ${whenFully(due)}. Until then it is under Waiting to be sent.` };
        });
    }

    send() {
        return this.run(this.sendButton, 'Sending', async (account) => {
            const message = this.ready(account);
            let sent;
            try {
                sent = await account.send(message, this.about);
            } catch (e) {
                if (maybeGone(e)) e.said = 'The connection broke off. The mail may have gone all the same: ask before you send it again.';
                else e.said = 'Not sent. ' + reason(e);
                throw e;
            }
            return sent.said || { good: `Sent to ${message.envelope.to.join(', ')}.` };
        });
    }
}
