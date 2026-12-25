// What Mail keeps on this machine, in one SQLite file: the text of the mail,
// with an index of its words, which messages belong together, and the mail that
// waits to be sent. Attachments and passwords are not in it.

const { DatabaseSync } = require('sqlite');

const TABLES = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS message (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, folder TEXT NOT NULL, uid INTEGER NOT NULL, validity INTEGER NOT NULL,
    thread INTEGER, date INTEGER NOT NULL, flags TEXT NOT NULL, head TEXT NOT NULL, body TEXT NOT NULL, UNIQUE (account, folder, uid));
DROP INDEX IF EXISTS message_thread;
CREATE INDEX IF NOT EXISTS message_talk ON message (account, thread, date);
CREATE INDEX IF NOT EXISTS message_date ON message (account, date);
CREATE TABLE IF NOT EXISTS known (account TEXT NOT NULL, msgid TEXT NOT NULL, thread INTEGER NOT NULL, PRIMARY KEY (account, msgid)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS known_thread ON known (account, thread);
CREATE TABLE IF NOT EXISTS ruled (account TEXT NOT NULL, folder TEXT NOT NULL, validity INTEGER NOT NULL, uid INTEGER NOT NULL, PRIMARY KEY (account, folder));
CREATE TABLE IF NOT EXISTS waiting (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL, why TEXT NOT NULL,
    envelope TEXT NOT NULL, bytes BLOB NOT NULL, options TEXT NOT NULL, about TEXT NOT NULL);`;

const idsOf = (value) => (Array.isArray(value) ? value.join(' ') : String(value || '')).match(/<[^<>\s]+>|[^<>\s]+@[^<>\s]+/g) || [];
const bareId = (id) => id.replace(/^<|>$/g, '');
// What a list needs of a message: not its text, which can be long.
const HEAD = 'message.folder, message.uid, message.validity, message.date, message.flags, message.head';
const IN = { from: 'sender', to: 'people', subject: 'subject', file: 'files' };

/**
 * What was typed, as FTS5 takes it: every word has to be there, as the
 * beginning of one. "in quotes" is a phrase, from: to: subject: file: say
 * where, and - leaves out. '' when there is nothing to look for.
 */
export function query(text) {
    const all = [], none = [];
    for (const m of text.matchAll(/(-)?(?:(from|to|subject|file):)?(?:"([^"]*)"|(\S+))/gi)) {
        const quoted = m[3] !== undefined;
        const words = (quoted ? m[3] : m[4]).match(/[\p{L}\p{N}\p{M}]+/gu);
        if (!words) continue;
        const where = m[2] ? `{${IN[m[2].toLowerCase()]}} : ` : '';
        (m[1] ? none : all).push(`(${where}"${words.join(' ')}"${quoted ? '' : ' *'})`);
    }
    if (!all.length) return '';
    return none.length ? `(${all.join(' AND ')}) NOT (${none.join(' OR ')})` : all.join(' AND ');
}

export class Store {
    constructor(path) {
        this.db = new DatabaseSync(path);
        this.db.exec(TABLES);
        this.ready = new Map();     // the statements used, by their text
        /** Whether there is an index of words: not every SQLite can. */
        this.words = true;
        try {
            this.db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(subject, sender, people, files, body, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2')");
        } catch (_) { this.words = false; }
    }

    close() { this.db.close(); }
    get(sql, ...values) { return this.statement(sql).get(...values); }
    all(sql, ...values) { return this.statement(sql).all(...values); }
    run(sql, ...values) { return this.statement(sql).run(...values); }

    // Reading a statement takes longer than looking up one mail with it.
    statement(sql) {
        let one = this.ready.get(sql);
        if (!one) {
            if (this.ready.size >= 100) this.ready.clear();
            this.ready.set(sql, one = this.db.prepare(sql));
        }
        return one;
    }

    together(task) { return this.db.transaction(task)(); }

    // ---- messages -------------------------------------------------------------

    /** The UIDs kept of a folder. One that was numbered anew is forgotten first. */
    uids(account, folder, validity) {
        this.together(() => {
            const old = this.all('SELECT uid FROM message WHERE account = ? AND folder = ? AND validity <> ?', account, folder, validity);
            for (const { uid } of old) this.drop(account, folder, uid);
        });
        return this.all('SELECT uid FROM message WHERE account = ? AND folder = ?', account, folder).map((r) => r.uid);
    }

    /** Keeps messages: list items (account.js) with `files` (names) and `text`. */
    add(account, validity, items) {
        this.together(() => {
            for (const m of items) {
                this.drop(account, m.folder, m.uid);
                const { from, to, cc, subject, messageId, inReplyTo, references, files } = m;
                const { lastInsertRowid: id } = this.run('INSERT INTO message (account, folder, uid, validity, date, flags, head, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    account, m.folder, m.uid, validity, +m.date || 0, m.flags.join(' '), JSON.stringify({ from, to, cc, subject, messageId, inReplyTo, references, files }), m.text);
                this.run('UPDATE message SET thread = ? WHERE id = ?', this.thread(account, m, id), id);
                const line = (list) => list.flatMap((a) => a.group || [a]).map((a) => `${a.name || ''} ${a.address || ''}`).join(' ');
                this.run('INSERT INTO words (rowid, subject, sender, people, files, body) VALUES (?, ?, ?, ?, ?, ?)',
                    id, subject || '', from ? line([from]) : '', line((to || []).concat(cc || [])), files.join(' '), m.text);
            }
        });
    }

    // The conversation a message belongs to, by the ids it names. One that
    // names two conversations makes them one.
    thread(account, m, id) {
        const ids = Array.from(new Set(idsOf(m.messageId).concat(idsOf(m.references), idsOf(m.inReplyTo)).map(bareId)));
        const found = new Set();
        for (const one of ids) {
            const row = this.get('SELECT thread FROM known WHERE account = ? AND msgid = ?', account, one);
            if (row) found.add(row.thread);
        }
        const thread = found.size ? Math.min(...found) : id;
        for (const other of found) {
            if (other === thread) continue;
            this.run('UPDATE message SET thread = ? WHERE account = ? AND thread = ?', thread, account, other);
            this.run('UPDATE known SET thread = ? WHERE account = ? AND thread = ?', thread, account, other);
        }
        for (const one of ids) this.run('INSERT OR IGNORE INTO known (account, msgid, thread) VALUES (?, ?, ?)', account, one, thread);
        return thread;
    }

    drop(account, folder, uid) {
        const row = this.get('SELECT id FROM message WHERE account = ? AND folder = ? AND uid = ?', account, folder, uid);
        if (!row) return;
        if (this.words) this.run('DELETE FROM words WHERE rowid = ?', row.id);
        this.run('DELETE FROM message WHERE id = ?', row.id);
    }

    remove(account, folder, uids) { this.together(() => { for (const uid of uids) this.drop(account, folder, uid); }); }

    flags(account, items) {
        this.together(() => {
            for (const m of items) {
                const flags = m.flags.join(' ');
                this.run('UPDATE message SET flags = ? WHERE account = ? AND folder = ? AND uid = ? AND flags <> ?', flags, account, m.folder, m.uid, flags);
            }
        });
    }

    item(row) {
        const head = JSON.parse(row.head);
        return {
            key: `${row.folder}\n${row.validity}\n${row.uid}`, folder: row.folder, uid: row.uid, flags: row.flags ? row.flags.split(' ') : [],
            from: head.from, to: head.to || [], cc: head.cc || [], subject: head.subject, messageId: head.messageId, inReplyTo: head.inReplyTo,
            references: head.references, date: row.date ? new Date(row.date) : null,
        };
    }

    /** Messages that match what was typed, the newest first. */
    search(account, text, most = 300) {
        const match = this.words && query(text);
        if (!match) return [];
        return this.all(`SELECT ${HEAD} FROM words JOIN message ON message.id = words.rowid WHERE words MATCH ? AND message.account = ? ORDER BY message.date DESC LIMIT ?`,
            match, account, most).map((row) => this.item(row));
    }

    /** The newest of an account. */
    latest(account, most = 150) {
        return this.all(`SELECT ${HEAD} FROM message WHERE account = ? ORDER BY date DESC LIMIT ?`, account, most).map((row) => this.item(row));
    }

    /** The newest of a folder, by UID as the server has them, so that the size of the folder does not matter. */
    folder(account, folder, most = 150) {
        return this.all(`SELECT ${HEAD} FROM message WHERE account = ? AND folder = ? ORDER BY uid DESC LIMIT ?`, account, folder, most).map((row) => this.item(row));
    }

    /** One message as the list has it, by its key; or null. */
    one(account, key) {
        const [folder, , uid] = key.split('\n');
        const row = this.get(`SELECT ${HEAD} FROM message WHERE account = ? AND folder = ? AND uid = ?`, account, folder, Number(uid));
        const item = row && this.item(row);
        return item && item.key === key ? item : null;
    }

    /** What a list says of a message besides its head: how its text begins, and its files' names (an invitation is none). Null when it is not kept. */
    glance(account, { folder, uid }) {
        const row = this.get('SELECT head, substr(body, 1, 600) AS start FROM message WHERE account = ? AND folder = ? AND uid = ?', account, folder, uid);
        return row ? { start: row.start, files: (JSON.parse(row.head).files || []).filter((name) => !/(\.ics|^application\/ics)$/i.test(name)) } : null;
    }

    /** The folders something is kept of. */
    folders(account) { return this.all('SELECT DISTINCT folder FROM message WHERE account = ? ORDER BY folder', account).map((r) => r.folder); }

    has(account) { return !!this.get('SELECT 1 AS one FROM message WHERE account = ? LIMIT 1', account); }
    count(account) { return this.get('SELECT count(*) AS n FROM message WHERE account = ?', account).n; }

    /** What else is kept of the conversations that `items` belong to. */
    related(account, items) {
        const threads = new Set(), have = new Set(items.map((m) => m.key)), ids = new Set(items.map((m) => m.messageId).filter(Boolean)), out = [];
        const named = Array.from(new Set(items.flatMap((m) => idsOf(m.messageId).concat(idsOf(m.references), idsOf(m.inReplyTo)).map(bareId))));
        for (let i = 0; i < named.length; i += 200) {
            const some = named.slice(i, i + 200);
            // (With DISTINCT it would go through all that is known of the account, in the order of the threads.)
            for (const { thread } of this.all(`SELECT thread FROM known WHERE account = ? AND msgid IN (${some.map(() => '?').join()})`, account, ...some)) threads.add(thread);
        }
        for (const thread of threads) {
            for (const row of this.all(`SELECT ${HEAD} FROM message WHERE account = ? AND thread = ? ORDER BY date DESC LIMIT 200`, account, thread)) {
                const item = this.item(row);
                if (have.has(item.key) || (item.messageId && ids.has(item.messageId))) continue;
                have.add(item.key);
                if (item.messageId) ids.add(item.messageId);
                out.push(item);
            }
        }
        return out;
    }

    /** A message as far as it is kept, with what of a parsed one a reader wants; or null. */
    message(account, item) {
        const row = this.get('SELECT * FROM message WHERE account = ? AND folder = ? AND uid = ?', account, item.folder, item.uid);
        if (!row || this.item(row).key !== item.key) return null;      // (a folder can be numbered anew)
        const { from, to, cc, subject, messageId, inReplyTo, references, date } = this.item(row);
        return {
            kept: true, from, to, cc, bcc: [], replyTo: [], subject: subject || '', messageId: messageId || '', inReplyTo: idsOf(inReplyTo), references: idsOf(references),
            date, text: row.body, attachments: [], calendars: [], files: JSON.parse(row.head).files || [],
        };
    }

    // ---- rules ------------------------------------------------------------------

    /** The last UID of a folder the rules have seen, or null. */
    ruled(account, folder, validity) {
        const row = this.get('SELECT uid FROM ruled WHERE account = ? AND folder = ? AND validity = ?', account, folder, validity);
        return row ? row.uid : null;
    }

    setRuled(account, folder, validity, uid) {
        this.run('INSERT OR REPLACE INTO ruled (account, folder, validity, uid) VALUES (?, ?, ?, ?)', account, folder, validity, uid);
    }

    // ---- mail that waits ----------------------------------------------------------

    /** Answers its id. */
    queue({ account, due, envelope, bytes, options, about, state = 'waiting' }) {
        return this.run("INSERT INTO waiting (account, due, state, why, envelope, bytes, options, about) VALUES (?, ?, ?, '', ?, ?, ?, ?)",
            account, due, state, JSON.stringify(envelope), bytes, JSON.stringify(options), JSON.stringify(about)).lastInsertRowid;
    }

    /** All that wait, without their bytes, the soonest first. */
    queued() {
        return this.all('SELECT id, account, due, state, why, options FROM waiting ORDER BY due, id').map((r) => ({ ...r, options: JSON.parse(r.options) }));
    }

    waiting(id) {
        const r = this.get('SELECT * FROM waiting WHERE id = ?', id);
        return r ? { ...r, envelope: JSON.parse(r.envelope), options: JSON.parse(r.options), about: JSON.parse(r.about) } : null;
    }

    /** Changes a state, if it still is `from`. False when it was not. */
    turn(id, from, to, why = '') {
        return this.run('UPDATE waiting SET state = ?, why = ? WHERE id = ? AND state = ?', to, why, id, from).changes === 1;
    }

    unqueue(id) { this.run('DELETE FROM waiting WHERE id = ?', id); }

    // ---- an account that goes -------------------------------------------------------

    forget(account) {
        this.together(() => {
            if (this.words) this.run('DELETE FROM words WHERE rowid IN (SELECT id FROM message WHERE account = ?)', account);
            for (const table of ['message', 'known', 'ruled', 'waiting']) this.run(`DELETE FROM ${table} WHERE account = ?`, account);
        });
    }
}
