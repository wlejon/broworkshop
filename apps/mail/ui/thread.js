// A conversation. Mail is shown as text: nothing in it runs, and nothing is
// fetched for it, so no sender learns that it was read.

import { h, asButton, clear, fmtBytes } from '/lib/kit/dom.js';
import { isSeen, isFlagged } from '../account.js';
import { calledBy, nameOf, addressLine, opening, whenFully, when, clockOf, reason } from '../format.js';
import { kindOf } from '../words.js';
import { clip } from './list.js';

const mail = require('mail');
const calendar = require('calendar');

export async function save(part, tell) {
    try {
        const handle = await showSaveFilePicker({ suggestedName: (part.filename || 'attachment').replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_') });
        const out = await handle.createWritable();
        await out.write(part.content);
        await out.close();
    } catch (e) {
        if (e.name !== 'AbortError') tell('The file could not be saved there.');
    }
}

function eventTime(event) {
    const start = event.start.toDate(), end = event.end.toDate();
    if (event.allDay) return start.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    return `${whenFully(start)} - ${start.toDateString() === end.toDateString() ? clockOf(end) : whenFully(end)}`;
}

// Whether the words of a mail are only those of its invitation, which is shown.
const onlySays = (text, event) => text.split('\n').map((s) => s.trim()).filter(Boolean).every((s) => s === event.summary || /^(When|Where|Organizer):/.test(s));

export class ThreadView {
    /**
     * hooks: write(options, about), draft(account, item, message), put(role), look(part), rule(account, item),
     * addEvent(account, event), dropEvent(account, event), changed(), tell(text)
     */
    constructor(root, hooks) {
        this.root = root;
        this.hooks = hooks;
        this.shown = null;
    }

    clear() {
        this.shown = null;
        clear(this.root);
    }

    /** `found`: the messages a search found, opened then instead of the newest. */
    async show(account, thread, path, found = null) {
        const shown = this.shown = { account, thread, path };
        const { messages } = thread;
        const last = messages[messages.length - 1];
        const star = h('button', { onclick: () => this.star(star) }, messages.some(isFlagged) ? 'Unstar' : 'Star');
        clear(this.root);
        this.root.appendChild(h('div.row', null,
            h('h2.grow', null, messages[0].subject || 'No subject'), star,
            h('button#archive', { onclick: () => this.hooks.put('archive') }, 'Archive'),
            h('button#delete', { onclick: () => this.hooks.put('trash') }, 'Delete')));
        const fresh = messages.filter((m) => !isSeen(m));
        for (const item of messages) this.root.appendChild(this.letter(shown, item, found ? found.includes(item) : item === last || fresh.includes(item)));
        this.root.scrollTop = 0;
    }

    /** The conversation as it is now: what has come to it is put under the rest. */
    grow(messages) {
        const { shown } = this, have = new Set(shown.thread.messages.map((m) => m.messageId || m.key));
        for (const item of messages) {
            if (have.has(item.messageId || item.key)) continue;
            shown.thread.messages.push(item);
            this.root.appendChild(this.letter(shown, item, true));
        }
    }

    async star(button) {
        const { account, thread } = this.shown, on = !thread.messages.some(isFlagged);
        try {
            await account.mark(on ? [thread.messages[thread.messages.length - 1]] : thread.messages.filter(isFlagged), 'flagged', on);
            button.textContent = on ? 'Unstar' : 'Star';
            this.hooks.changed();
        } catch (e) { this.hooks.tell(reason(e)); }
    }

    letter(shown, item, open) {
        const body = h('div.inside'), { start, files } = shown.account.glance(item);
        const box = h('article.letter', { dataset: { key: item.key } },
            asButton(h('header', { onclick: () => { if (body.firstChild) clear(body); else this.fill(shown, item, body); } },
                h('b', null, calledBy(item.from, shown.account.me)), h('span.start.grow', null, opening(start)), files.length > 0 && clip(files), h('time', { title: whenFully(item.date) }, when(item.date)))), body);
        if (open) this.fill(shown, item, body);
        return box;
    }

    async fill(shown, item, body) {
        const { account } = shown;
        body.appendChild(h('div.text.soft', null, 'Loading'));
        let message;
        try {
            message = await account.message(item);
        } catch (e) {
            clear(body).appendChild(h('div.text.wrong', null, reason(e)));
            return;
        }
        if (this.shown !== shown) return;
        clear(body);
        const { reply, signature, quoted } = mail.splitReply(message.text), invited = calendar.fromMail(message);
        const words = [reply, signature].filter(Boolean).join('\n\n'), [event] = invited ? invited.events : [];
        body.appendChild(h('div.to.soft', null, `${item.from ? item.from.address : ''} to ${addressLine(message.to.concat(message.cc)) || 'nobody named'}`));
        if (!event || !onlySays(words, event)) body.appendChild(h('div.text', null, words || (quoted ? '' : 'No text')));
        if (quoted) {
            const more = h('button.plain', { onclick: () => more.replaceWith(h('div.quoted', null, quoted)) }, 'Show what it answers');
            body.appendChild(more);
        }
        if (event) body.appendChild(this.invitation(account, item, invited));
        const files = message.attachments.filter((p) => p.type !== 'application/ics');
        if (files.length) {
            body.appendChild(h('div.files.row', null, files.map((p) => {
                const look = kindOf(p);
                return h('button.file', { title: look ? 'Look at it' : 'Save', onclick: () => (look ? this.hooks.look(p) : save(p, this.hooks.tell)) }, `${p.filename || p.type} (${fmtBytes(p.size)})`);
            })));
        }
        if (message.kept) {
            const missing = message.files.length ? ` It came with ${message.files.join(', ')}, which only the server has.` : '';
            body.appendChild(h('div.to.soft.kept', null, `This is the text kept on this machine: the server did not give it.${missing}`));
        }
        body.appendChild(this.answers(account, item, message));
        if (!isSeen(item)) {
            account.mark([item], 'seen').then(() => this.hooks.changed(), () => {});
        }
    }

    answers(account, item, message) {
        const from = account.me, about = { account, answered: item };
        const write = (options, extra) => this.hooks.write(options, { ...about, ...extra });
        const drafts = account.role('drafts');
        if (drafts && drafts.path === item.folder) {
            return h('div.files.row', null, h('button.go-on.main', { onclick: () => this.hooks.draft(account, item, message) }, 'Continue writing'));
        }
        const many = message.to.concat(message.cc).length > 1;
        return h('div.files.row', null,
            h('button.reply', { onclick: () => write(mail.reply(message, { from })) }, 'Reply'),
            many && h('button.reply-all', { onclick: () => write(mail.reply(message, { from, all: true })) }, 'Reply to all'),
            !message.kept && h('button.forward', { onclick: () => write(mail.forward(message, { from }), { answered: null }) }, 'Forward'),
            !account.offline && item.from && calledBy(item.from, account.me) !== 'me' && h('button.rule-for.plain', { onclick: () => this.hooks.rule(account, item) }, 'Make a rule'));
    }

    // An answer opens as a mail to look at: it goes when it is sent, like any
    // other, and the calendar changes then.
    invitation(account, item, { method, events: [event] }) {
        const answer = (status) => this.hooks.write(calendar.reply(event, { as: account.me, status }),
            { account, answered: item, event: account.dav ? { text: String(event), status } : null });
        const asks = method === 'REQUEST' && event.organizer;
        const [who] = event.attendees;
        const answered = { accepted: 'comes', tentative: 'may come', declined: 'does not come' }[who && who.status];
        const says = { CANCEL: 'Cancelled', REPLY: answered ? `${nameOf(who)} ${answered}` : 'An answer to an invitation' }[method];
        return h('div.invite', null, h('div', null,
            says && h('span.wrong', null, says), h('b', null, event.summary || 'An event'), h('span', null, event.start ? eventTime(event) : ''),
            event.recurring && h('span.soft', null, 'Repeats'), event.location && h('span.soft', null, event.location),
            method === 'CANCEL' && account.dav && h('div.row', null, h('button.drop-event', { onclick: () => this.hooks.dropEvent(account, event) }, 'Take out of the calendar')),
            method !== 'CANCEL' && method !== 'REPLY' && h('div.row', null,
                asks && [['accepted', 'Accept'], ['tentative', 'Maybe'], ['declined', 'Decline']].map(([status, word]) => h('button.' + status, { onclick: () => answer(status) }, word)),
                account.dav && h('button.add-event', { onclick: () => this.hooks.addEvent(account, event) }, 'Add to calendar'))));
    }
}
