// Mail that the person told to go later. It goes at its time, while Mail is open
// and signed in. Whatever did not go then, or may have gone, is never tried
// again by itself: it stays listed until the person says what to do.
//
// States: waiting; going; late (Mail was closed at the time); failed (the
// server refused it); unsure (the connection broke off, it may have gone);
// stopped (taken back by the person). One more, unfinished, is of a mail still
// being written: it is not among those that wait, and never goes by itself.

import { maybeGone, reason } from './format.js';

const mail = require('mail');

const GRACE = 10 * 60000;       // ms after its time in which it still goes by itself
const EVERY = 15000;

export class Outbox {
    /** hooks: account(id), one signed in or undefined; changed(); done(text) */
    constructor(store, hooks) {
        this.store = store;
        this.hooks = hooks;
        this.busy = false;
        // Mail ended in the middle of these.
        for (const { id, state } of store.queued()) if (state === 'going') store.turn(id, 'going', 'unsure', 'Mail was closed while it was being sent.');
        this.timer = setInterval(() => this.tick(), EVERY);
    }

    get items() { return this.store.queued().filter((i) => i.state !== 'unfinished'); }

    /** Keeps a mail as far as it is written, in place of `old`. Answers its id. */
    keepUnfinished({ account, bytes, options, about }, old) {
        const id = this.store.queue({ account, due: 0, envelope: {}, bytes, options, about, state: 'unfinished' });
        if (old) this.store.unqueue(old);
        return id;
    }

    /** What was being written in an account when Mail ended: { id, options, about }, or null. */
    unfinished(account) {
        const found = this.store.queued().filter((i) => i.state === 'unfinished' && i.account === account).pop();
        return found ? { id: found.id, ...this.written(this.store.waiting(found.id)) } : null;
    }

    // The options and what it is about, with the files out of its bytes.
    written(item) {
        const { calendar } = item.options;
        const attachments = mail.parse(item.bytes).attachments.filter((p) => !(calendar && p.type === 'application/ics'))
            .map((p) => ({ filename: p.filename, type: p.type, content: p.content }));
        return { options: { ...item.options, attachments }, about: item.about, account: item.account };
    }

    /** Keeps what mail.build gave until `due`. options: what was written; about: { answered, draft, event }. */
    add(account, message, { due, options, about }) {
        this.store.queue({ account: account.id, due: +due, envelope: message.envelope, bytes: message.bytes, options, about });
        this.hooks.changed();
    }

    /** Sends what is due. */
    async tick(now = Date.now()) {
        if (this.busy) return;
        this.busy = true;
        try {
            for (const item of this.items) {
                if (item.state !== 'waiting' || item.due > now) continue;
                if (now - item.due > GRACE) {
                    this.store.turn(item.id, 'waiting', 'late');
                    this.hooks.changed();
                } else if (this.hooks.account(item.account)) await this.go(item.id, 'waiting');
            }
        } finally { this.busy = false; }
    }

    /** The person says to send it now, whatever its state was. */
    async now(id) {
        const item = this.store.waiting(id);
        if (item && item.state !== 'going') await this.go(id, item.state);
    }

    async go(id, state) {
        const { store, hooks } = this, item = store.waiting(id), account = item && hooks.account(item.account);
        if (!account) return hooks.done('Sign in to its account first.');
        // Written down before it goes, so that it cannot go twice.
        if (!store.turn(id, state, 'going')) return;
        hooks.changed();
        try {
            const sent = await account.send({ bytes: item.bytes, envelope: item.envelope }, item.about);
            store.unqueue(id);
            hooks.done(sent.said);
        } catch (e) {
            const why = maybeGone(e) ? 'The connection broke off: it may have gone all the same.' : reason(e);
            store.turn(id, 'going', maybeGone(e) ? 'unsure' : 'failed', why);
            hooks.done(`Not sent: ${item.options.subject || 'a mail without a subject'}. ${why}`);
        }
        hooks.changed();
    }

    /** Stops one, and answers what was written, to go on with: { options, about, account }. */
    back(id) {
        const item = this.store.waiting(id);
        if (!item || (item.state !== 'stopped' && (item.state === 'going' || !this.store.turn(id, item.state, 'stopped')))) return null;
        this.hooks.changed();
        return this.written(item);
    }

    drop(id) {
        const item = this.store.waiting(id);
        if (item && item.state !== 'going') this.store.unqueue(id);
        this.hooks.changed();
    }
}
