// One account: its mail over IMAP, its calendars over CalDAV, and sending.
// Only send() sends.

import { server, rulesOf } from './settings.js';
import { fits, wanted } from './rules.js';
import { fill } from './fill.js';

const mail = require('mail');
const calendar = require('calendar');

const MANY = 150;           // of a folder's newest messages in the list
const KEPT = 60;            // messages read, kept in memory
const AGAIN = 30000;        // ms before a lost connection is tried again

const flagged = (item, flag) => item.flags.some((f) => f.toLowerCase() === '\\' + flag);
export const isSeen = (item) => flagged(item, 'seen');
export const isFlagged = (item) => flagged(item, 'flagged');

const sizeOf = ({ mailbox }) => (mailbox ? `${mailbox.exists} ${mailbox.uidNext}` : null);

export class Account {
    /**
     * `options` as settings.js keeps them; without a password only what `store`
     * keeps can be read. on.change(account) when the folder shown may have
     * changed; on.filling(account) as old mail is read for the search.
     */
    constructor(options, pass, on = {}, store = null) {
        this.options = options;
        this.id = options.id;
        this.offline = pass === null;
        this.store = store;
        this.filling = null;    // { done, total } while that goes on
        this.after = new Set(); // folders to read again after it
        this.last = new Map();   // the messages of the list, by their keys
        this.filled = new Set(); // the folders that are in the store to their oldest message
        this.whole = false;     // whether all of it is in the store
        this.auth = { user: options.user || options.address, pass };
        this.on = on;
        this.me = { name: options.name || '', address: options.address };
        this.folders = [];
        this.client = null;
        this.at = '';           // the folder open on the server
        this.shown = '';        // the one to hear of new mail in
        this.size = null;       // how much was in it when it was last listed
        this.unread = new Map(); // how many of a folder nobody has read, when it was last listed
        this.tail = Promise.resolve();
        this.read = new Map();
        this.glances = new Map(); // glance() of the messages kept, by their keys
        const hasCalendar = options.dav && !this.offline;
        this.dav = hasCalendar ? new calendar.CalDavClient({ url: options.dav, auth: this.auth }) : null;
        this.calendars = null;
        this.closed = false;
        this.refused = false;
        this.waiting = false;
        this.timer = 0;
    }

    // ---- the connection -----------------------------------------------------

    async live() {
        if (this.closed) throw new Error('This account is signed out.');
        if (this.offline) throw new Error('Sign in to this account first.');
        if (this.client && !this.client.failure && !this.client.ended) return this.client;
        this.at = '';
        const client = new mail.ImapClient({ ...server(this.options.imap, 993), auth: this.auth, timeout: 30000 });
        try {
            await client.connect();
        } catch (e) {
            // A refused password is not tried again and again: that locks accounts.
            if (e.code === 'ERR_IMAP_NO' || e.code === 'ERR_MAIL_AUTH') this.refused = true;
            throw e;
        }
        if (this.closed) client.close();
        this.client = client;
        return client;
    }

    /** One thing after another, since a connection has one folder open. */
    job(run) {
        const job = this.tail.then(async () => run(await this.live()));
        this.tail = job.then(() => {}, () => {});
        this.tail.then(() => this.wait());
        return job;
    }

    async enter(client, path) {
        if (this.at === path) return;
        this.at = '';
        this.validity = (await client.open(path)).uidValidity;
        this.at = path;
    }

    // Hears of new mail while there is nothing else to do.
    async wait() {
        if (this.waiting) return;
        this.waiting = true;
        try {
            while (!this.closed) {
                const { tail } = this;
                await tail;
                if (tail !== this.tail) continue;
                const { client } = this;
                if (!client || client.failure || client.ended || !this.shown) break;
                if (this.at !== this.shown) {
                    await this.job((c) => this.enter(c, this.shown));
                    // Something came while another folder was open.
                    if (this.at === this.shown && this.size !== null && this.size !== sizeOf(client)) {
                        this.size = sizeOf(client);
                        this.changed();
                    }
                    continue;
                }
                const { reason } = await client.idle({ timeout: 600000 });
                if (reason === 'change') this.changed();
            }
        } catch (_) { /* tried again below */ }
        this.waiting = false;
        if (this.closed || this.refused || this.timer || !this.shown) return;
        this.timer = setTimeout(() => {
            this.timer = 0;
            if (!this.closed) this.changed();
        }, AGAIN);
    }

    changed() { if (this.on.change) this.on.change(this); }

    async start() {
        await this.job(async (client) => { this.folders = (await client.folders()).filter((f) => f.selectable); });
    }

    close() {
        this.closed = true;
        clearTimeout(this.timer);
        if (this.client) this.client.logout();
    }

    // ---- mail ---------------------------------------------------------------

    role(name) { return this.folders.find((f) => f.role === name) || null; }

    /**
     * The newest `many` of a folder, the newest of the mail sent, and whatever
     * else is kept of the conversations they belong to: { items, more }, `more`
     * when the folder goes on. What is kept of the older ones is not read again.
     */
    async list(path, many = MANY) {
        if (this.shown !== path) this.size = null;
        this.shown = path;
        const asked = this.filled.has(path) ? MANY : many;
        let more = false;
        const live = await this.job(async (client) => {
            const newest = await this.newest(client, path, '', asked);
            more = this.found > many;
            const out = await this.ruled(client, path, newest);
            this.unread.set(path, (await client.search({ unseen: true })).length);
            if (this.shown === path) this.size = sizeOf(client);
            const sent = this.role('sent');
            if (!sent || sent.path === path) return out;
            const there = new Set(out.map((m) => m.messageId).filter(Boolean));
            return out.concat((await this.newest(client, sent.path)).filter((m) => !there.has(m.messageId)));
        });
        if (!this.store) return this.listed({ items: live, more });
        this.store.flags(this.id, live);
        // Of the folders just read, only what is older than the list goes is asked of the store.
        const uids = new Map([[path, []]]);
        for (const m of live) uids.set(m.folder, (uids.get(m.folder) || []).concat(m.uid));
        const older = (m) => {
            const listed = uids.get(m.folder);
            return !listed || (listed.length >= MANY && m.uid < Math.min(...listed));
        };
        const items = asked < many ? live.concat(this.store.folder(this.id, path, many).filter(older)) : live;
        return this.listed({ items: items.concat(this.store.related(this.id, items).filter(older)), more });
    }

    // What a list was given last: a mark that is set later is set there too, also when it was asked for from an older list.
    listed(list) {
        this.last = new Map(list.items.map((m) => [m.key, m]));
        return list;
    }

    /** The same from what is kept, without asking the server; without a path, of all folders. */
    kept(path, many = MANY) {
        if (!this.store) return { items: [], more: false };
        const found = path ? this.store.folder(this.id, path, many + 1) : this.store.latest(this.id, many + 1), items = found.slice(0, many);
        return this.listed({ items: items.concat(this.store.related(this.id, items)), more: found.length > many });
    }

    /** What list() answers, but only looked at: no rule is used, and the folder to hear of new mail in stays. */
    async look(path, many = MANY) {
        if (this.offline) return this.kept(path, many);
        const { items, more } = await this.job(async (client) => {
            const newest = await this.newest(client, path, '', many);
            return { items: newest, more: this.found > many };
        });
        if (!this.store) return { items, more };
        // (What the store has of this folder and the server not is gone, or is among the older.)
        const oldest = more ? Math.min(...items.map((m) => m.uid)) : 0;
        return { items: items.concat(this.store.related(this.id, items).filter((m) => m.folder !== path || m.uid < oldest)), more };
    }

    /** The conversation a message (as a list has it) belongs to, oldest first. Changes nothing. */
    async thread(item) {
        const pool = new Map([[item.key, item]]);
        const add = (list) => { for (const m of list) if (!pool.has(m.key)) pool.set(m.key, m); };
        if (this.store) add(this.store.related(this.id, [item]));
        if (!this.whole && !this.offline) {
            const sent = this.role('sent');
            for (const path of new Set([item.folder].concat(sent ? sent.path : []))) add(await this.job((client) => this.newest(client, path)));
        }
        return conversations(Array.from(pool.values())).find((t) => t.messages.some((m) => m.key === item.key)).messages;
    }

    /** A message as a list has it, by its key; null when it is gone. */
    async item(key) {
        const kept = this.store && this.store.one(this.id, key);
        if (kept || this.offline) return kept || null;
        const [path, , uid] = key.split('\n');
        if (!this.folders.some((f) => f.path === path)) return null;
        return this.job(async (client) => {
            await this.enter(client, path);
            return this.holds(key) ? (await this.heads(client, path, [Number(uid)]))[0] || null : null;
        });
    }

    // Whether a key is of the folder that is open as it is numbered now.
    holds(key) { return key.split('\n')[1] === String(this.validity); }

    /**
     * Mail with these words, in all that is kept. Until everything is, the
     * server is asked for those in the folder at `path` too.
     */
    async search(words, path) {
        const found = this.store ? this.store.search(this.id, words) : [];
        if (this.whole || this.offline || !path) return found;
        const keys = new Set(found.map((m) => m.key));
        const more = await this.job((client) => this.newest(client, path, words));
        return found.concat(more.filter((m) => !keys.has(m.key)));
    }

    /** Reads what the store does not have yet, of the folders at `paths` or of all. */
    async fill(paths) {
        if (!this.store || !this.store.words || this.offline || this.closed) return;
        if (this.filling) {
            for (const path of paths || []) this.after.add(path);
            return;
        }
        this.filling = { done: 0, total: 0 };
        const said = (done, total) => {
            this.filling = { done, total };
            if (this.on.filling) this.on.filling(this);
        };
        try {
            await fill(this, this.store, { paths, said });
            if (!paths) this.whole = !this.closed;
        } catch (_) { /* the rest at the next start */ }
        this.filling = null;
        if (this.on.filling && !this.closed) this.on.filling(this);
        const after = Array.from(this.after);
        this.after.clear();
        if (after.length) await this.fill(after);
    }

    // (`found` is then how many there are in all.)
    async newest(client, path, search, many = MANY) {
        await this.enter(client, path);
        const uids = await client.search(search ? { text: search } : { all: true });
        this.found = uids.length;
        return this.heads(client, path, uids.slice(-many));
    }

    /** What the list shows of messages, in the folder that is open. */
    async heads(client, path, uids) {
        const out = [];
        for await (const m of client.fetch(uids, { flags: true, envelope: true, received: true, size: true, headers: ['References'] })) {
            const { from, to, cc, subject, messageId, inReplyTo, date } = m.envelope;
            out.push({
                key: `${path}\n${this.validity}\n${m.uid}`, folder: path, uid: m.uid, flags: m.flags || [], from, to, cc, subject, messageId, inReplyTo,
                references: m.headers.get('references') || '', date: date || m.received, size: m.size,
            });
        }
        return out;
    }

    // What came into the inbox since the rules last saw it, dealt with as they
    // say. Mail that was there before is left as it is.
    async ruled(client, path, items) {
        const inbox = this.role('inbox'), { validity } = this;
        if (!this.store || !inbox || inbox.path !== path) return items;
        const before = this.store.ruled(this.id, path, validity), rules = rulesOf(this.id);
        let top = before || 0;
        for (const m of items) top = Math.max(top, m.uid);
        let out = items;
        if (before !== null && top > before && rules.length) {
            const uids = (await client.search({ uid: `${before + 1}:*` })).filter((uid) => uid > before);
            const gone = await this.apply(client, rules, await this.heads(client, path, uids), items);
            out = items.filter((m) => !gone.has(m.uid));
        }
        if (before === null || top > before) this.store.setRuled(this.id, path, validity, top);
        return out;
    }

    // Does what the rules want of `items`, all in the folder that is open.
    // Answers the UIDs that were moved away; `shown` get their flags.
    async apply(client, rules, items, shown = []) {
        const read = [], star = [], moves = new Map(), gone = new Set();
        for (const m of items) {
            const { read: seen, star: starred, folder } = wanted(rules, m);
            if (seen && !isSeen(m)) read.push(m.uid);
            if (starred && !isFlagged(m)) star.push(m.uid);
            if (folder && folder !== m.folder && this.folders.some((f) => f.path === folder)) moves.set(folder, (moves.get(folder) || []).concat(m.uid));
        }
        for (const [uids, flag] of [[read, 'seen'], [star, 'flagged']]) {
            if (!uids.length) continue;
            await client.setFlags(uids, { add: flag });
            for (const m of shown) if (uids.includes(m.uid)) m.flags.push('\\' + flag);
        }
        for (const [folder, uids] of moves) {
            await client.move(uids, folder);
            if (this.store) this.store.remove(this.id, items[0].folder, uids);
            for (const uid of uids) gone.add(uid);
        }
        return gone;
    }

    /** One rule for all that is in the inbox now. Answers how many it fits. */
    useRule(rule) {
        const { path } = this.role('inbox');
        return this.job(async (client) => {
            await this.enter(client, path);
            const items = await this.heads(client, path, await client.search({ all: true }));
            await this.apply(client, [rule], items);
            return items.filter((m) => fits(rule, m)).length;
        });
    }

    /**
     * A message whole, or what is kept of it (`kept` is true then) when the
     * server cannot give it. Reading one says nothing to the server; mark() does.
     */
    async message(item) {
        if (this.read.has(item.key)) return this.read.get(item.key);
        let message = null, wrong = null;
        try {
            message = await this.job(async (client) => {
                await this.enter(client, item.folder);
                return this.holds(item.key) ? client.message(item.uid) : null;
            });
        } catch (e) { wrong = e; }
        if (!message) {
            const kept = this.store && this.store.message(this.id, item);
            if (kept) return kept;
            throw wrong || new Error('This message is no longer in the folder.');
        }
        this.read.set(item.key, message);
        if (this.read.size > KEPT) this.read.delete(this.read.keys().next().value);
        return message;
    }

    /** How a message begins and what files came with it, as far as it is kept. */
    glance(item) {
        let known = this.glances.get(item.key);
        if (known) return known;
        known = this.store && this.store.glance(this.id, item);
        if (!known) return { start: '', files: [] };
        if (this.glances.size >= 5000) this.glances.clear();
        this.glances.set(item.key, known);
        return known;
    }

    // Each folder's part of `items`, with that folder open.
    async each(items, run) {
        await this.job(async (client) => {
            for (const folder of new Set(items.map((i) => i.folder))) {
                await this.enter(client, folder);
                const own = items.filter((i) => i.folder === folder);
                // Its numbers would be those of other mail.
                if (!own.every((i) => this.holds(i.key))) throw new Error('The server has numbered this folder anew: open it again.');
                await run(client, own.map((i) => i.uid));
            }
        });
    }

    async mark(items, flag, on = true) {
        if (!items.length) return;
        await this.each(items, (client, uids) => client.setFlags(uids, on ? { add: flag } : { remove: flag }));
        if (flag === 'seen') {
            for (const m of items) if (isSeen(m) !== on && this.unread.has(m.folder)) this.unread.set(m.folder, Math.max(0, this.unread.get(m.folder) + (on ? -1 : 1)));
        }
        const all = new Set(items.concat(items.map((m) => this.last.get(m.key)).filter(Boolean)));
        for (const item of all) item.flags = item.flags.filter((f) => f.toLowerCase() !== '\\' + flag).concat(on ? '\\' + flag : []);
        if (this.store) this.store.flags(this.id, items);
    }

    /** Answers what moves them back, or null where the server does not say which they are now. */
    async move(items, path) {
        const moved = [];
        await this.each(items, async (client, uids) => { moved.push({ folder: this.at, count: uids.length, now: (await client.move(uids, path)).map((m) => m.to) }); });
        this.gone(items);
        if (!moved.every((m) => m.now.length === m.count)) return null;
        return () => this.job(async (client) => {
            await this.enter(client, path);
            for (const { folder, now } of moved) {
                await client.move(now, folder);
                if (this.store) this.store.remove(this.id, path, now);
            }
        });
    }

    // No longer where they were: the store finds them again in their new place.
    gone(items) { if (this.store) for (const item of items) this.store.remove(this.id, item.folder, [item.uid]); }

    // ---- writing ------------------------------------------------------------

    /** Keeps a message among the drafts, in place of `old`. */
    async keepDraft(message, old) {
        const drafts = this.role('drafts');
        if (!drafts) throw new Error('This account has no folder for drafts.');
        await this.job((client) => client.append(drafts.path, message, { flags: ['draft', 'seen'] }));
        if (old) await this.dropDraft(old);
    }

    dropDraft(item) { return this.each([item], (client, uids) => client.remove(uids)); }

    /**
     * Sends what mail.build gave. `event` ({ text, status }) is an invitation
     * this answers: it goes into the calendar once the mail is gone. Answers
     * { said }, what of it the person should know, or ''.
     */
    async send(message, { answered, draft, event } = {}) {
        const { rejected } = await mail.send({ ...server(this.options.smtp, 465), auth: this.auth, timeout: 60000 }, message);
        // It is gone: nothing that fails from here on may look as if it was not.
        let kept = true;
        try {
            const sent = this.role('sent');
            await this.job(async (client) => {
                if (client.has('X-GM-EXT-1')) return;       // (keeps one by itself)
                if (sent) await client.append(sent.path, message, { flags: ['seen'] });
                else kept = false;
            });
        } catch (_) { kept = false; }
        try {
            if (answered) await this.mark([answered], 'answered');
            if (draft) await this.dropDraft(draft);
        } catch (_) { /* a mark that is missing */ }
        if (this.role('sent')) this.fill([this.role('sent').path]);
        const said = [];
        if (rejected.length) said.push(`Sent, but the server did not take it for ${rejected.map((r) => r.address).join(', ')}.`);
        else if (!kept) said.push('Sent. No copy could be kept.');
        if (event && this.dav) {
            try {
                said.push(await this.settle(event));
            } catch (e) { said.push(`The answer is sent, but the calendar is unchanged: ${e.message}`); }
        }
        return { said: said.filter(Boolean).join(' ') };
    }

    // ---- the calendar -------------------------------------------------------

    async books() {
        if (!this.calendars) this.calendars = (await this.dav.calendars()).filter((c) => c.kinds.includes('VEVENT'));
        return this.calendars;
    }

    /** What is on between two Dates: [{ event, start, end, allDay, color }]. */
    async events(from, to) {
        if (!this.dav) return [];
        const out = [];
        for (const book of await this.books()) {
            for (const object of await this.dav.events(book, from, to)) {
                for (const event of object.events) {
                    for (const x of event.occurrences(from, to)) {
                        out.push({ event: x.event, start: x.start.toDate(), end: x.end.toDate(), allDay: x.start.allDay, color: book.color });
                    }
                }
            }
        }
        return out;
    }

    /**
     * Writes an event into the first calendar that may be written to, without
     * the people in it: a calendar server may write to those by itself.
     */
    async addEvent(event) {
        const book = (await this.books()).find((c) => !c.readOnly);
        if (!book) throw new Error('This account has no calendar to write to.');
        await this.dav.put(book, alone(event));
    }

    /**
     * Makes the calendar say what was answered to an invitation: { text, the
     * iCalendar file; status, 'accepted', 'tentative' or 'declined' }, the last
     * of which takes it out. Answers why it was left as it is, or ''. An event
     * the calendar has with its people is left alone, since a change to it
     * can make the server write to them.
     */
    async settle({ text, status }) {
        const [event] = calendar.parse(text).events;
        if (!event) return '';
        if (event.instance) return 'It is one of a series: change that day in your calendar.';
        let there = null;
        for (const book of (await this.books()).filter((c) => !c.readOnly)) {
            for (const object of await this.dav.events(book)) {
                const found = object.events.find((e) => e.uid === event.uid);
                if (found && !there) there = { book, object, event: found };
            }
        }
        if (there && (there.event.organizer || there.event.attendees.length)) return 'Your calendar has this event with its people, and was left as it is.';
        if (status === 'declined') {
            if (there) await this.dav.remove(there.object);
            return '';
        }
        const own = alone(event, { status: status === 'tentative' ? 'tentative' : 'confirmed' });
        if (!there) await this.addEvent(own);
        else if (own.sequence < there.event.sequence) return 'Your calendar has a later version of this event, and was left as it is.';
        else await this.dav.put(there.book, own, there.object);
        return '';
    }
}

// The event without the people in it, in the days changed of it too.
function alone(event, options = {}) {
    const people = (e) => e.organizer || e.attendees.length;
    const bare = (e) => (people(e) ? e.with({ organizer: null, attendees: null }) : e);
    const own = people(event) || options.status ? event.with({ ...options, organizer: null, attendees: null }) : event;
    return own.changes.some(people) ? new calendar.Event(own.component, own.changes.map(bare), own.calendar) : own;
}

/** Messages as conversations, newest first; with `path`, those with something in it. */
export function conversations(items, path) {
    const flat = (node) => (node.message ? [node.message] : []).concat(node.children.flatMap(flat));
    return mail.threads(items).map((thread) => {
        const messages = flat(thread).sort((a, b) => (a.date || 0) - (b.date || 0));
        return { key: messages[0].key, subject: thread.subject, messages };
    }).filter((thread) => !path || thread.messages.some((m) => m.folder === path));
}
