// Small IMAP, SMTP and CalDAV servers on 127.0.0.1 for the page's test. They
// keep what they are given in memory; no other server is spoken to.

const mail = require('mail');
const net = require('net');
const http = require('http');

const CAPS = 'IMAP4rev1 SASL-IR AUTH=PLAIN IDLE UIDPLUS MOVE LITERAL+ SPECIAL-USE';
const SIGNED = Buffer.from('\0ann@example.com\0secret').toString('base64');

export function until(ready, what, seconds = 30) {
    const end = Date.now() + seconds * 1000;
    while (!ready()) {
        if (Date.now() > end) throw new Error('timed out: ' + what);
        advanceTime(10);
        wallSleep(5);
    }
    flush();
}

export function pass(ms) {
    for (let t = 0; t < ms; t += 10) { advanceTime(10); wallSleep(10); }
}

const quote = (text) => (text ? `"${text.replace(/["\\]/g, '\\$&')}"` : 'NIL');
const people = (list) => (list.length ? `(${list.map((a) => `(${quote(a.name)} NIL ${a.address.split('@').map(quote).join(' ')})`).join('')})` : 'NIL');

function envelope(m) {
    const from = people(m.from ? [m.from] : []);
    return `(${quote(m.headers.get('date'))} ${quote(m.subject)} ${from} ${from} ${from} ${people(m.to)} ${people(m.cc)} NIL ${quote(m.inReplyTo[0])} ${quote(m.messageId)})`;
}

const inSet = (set, uid) => set.split(',').some((part) => {
    const [a, b = a] = part.split(':').map(Number);
    return uid >= a && uid <= b;
});

export class Servers {
    constructor() {
        this.folders = new Map(['INBOX', 'Sent', 'Drafts', 'Archive', 'Trash'].map((name) => [name, []]));
        this.sent = [];             // what the SMTP server took
        this.events = new Map();    // path -> iCalendar text
        this.next = 1;
        this.waiting = null;        // a client that idles
        this.sockets = new Set();
    }

    /** Puts a message into a folder: what mail.build gives, or bytes. */
    put(folder, message, flags = []) {
        const source = Buffer.from(message.bytes || message);
        const list = this.folders.get(folder);
        list.push({ uid: this.next++, source, flags: new Set(flags), parsed: mail.parse(new Uint8Array(source)) });
        if (this.waiting && this.waiting.folder === folder) this.waiting.say(`* ${list.length} EXISTS`);
    }

    async listen() {
        const track = (serve) => (socket) => {
            this.sockets.add(socket);
            socket.on('close', () => this.sockets.delete(socket));
            socket.on('error', () => {});
            serve(socket);
        };
        this.all = [net.createServer(track((s) => this.imap(s))), net.createServer(track((s) => this.smtp(s))), http.createServer((q, r) => this.dav(q, r))];
        const [imap, smtp, dav] = await Promise.all(this.all.map((s) => new Promise((resolve) => s.listen(0, () => resolve(s.address().port)))));
        return { imap: `127.0.0.1:${imap}`, smtp: `127.0.0.1:${smtp}`, dav: `http://127.0.0.1:${dav}/` };
    }

    close() {
        for (const socket of this.sockets) socket.destroy();
        for (const s of this.all) s.close();
    }

    imap(socket) {
        const say = (text) => socket.write(Buffer.from(text + '\r\n', 'latin1'));
        let input = Buffer.alloc(0), parts = [], need = -1, folder = '', idle = '';
        say(`* OK [CAPABILITY ${CAPS}] ready`);
        socket.on('data', (data) => {
            input = Buffer.concat([input, data]);
            for (;;) {
                if (need >= 0) {
                    if (input.length < need) return;
                    parts.push(Buffer.from(input.subarray(0, need)));
                    input = input.subarray(need);
                    need = -1;
                }
                const at = input.indexOf('\r\n');
                if (at < 0) return;
                const line = input.subarray(0, at).toString('latin1');
                input = input.subarray(at + 2);
                parts.push(line);
                const more = /\{(\d+)\+\}$/.exec(line);
                if (more) {
                    need = Number(more[1]);
                    continue;
                }
                const whole = parts;
                parts = [];
                run(whole);
            }
        });
        const run = ([line, literal]) => {
            if (line === 'DONE') {
                this.waiting = null;
                return say(`${idle} OK done`);
            }
            const tag = line.slice(0, line.indexOf(' ')), command = line.slice(tag.length + 1);
            const ok = (text = 'done') => say(`${tag} OK ${text}`);
            const list = this.folders.get(folder) || [];
            const named = (m) => m && m[1].replace(/^"|"$/g, '');
            const [, verb, set] = /^UID (\w+) ([\d:,]+)/.exec(command) || [];
            const chosen = set ? list.filter((m) => inSet(set, m.uid)) : [];
            if (/^AUTHENTICATE/.test(command)) return command === `AUTHENTICATE PLAIN ${SIGNED}` ? ok(`[CAPABILITY ${CAPS}] in`) : say(`${tag} NO [AUTHENTICATIONFAILED] wrong`);
            if (/^LIST/.test(command)) {
                const roles = { Sent: '\\Sent', Drafts: '\\Drafts', Archive: '\\Archive', Trash: '\\Trash' };
                for (const name of this.folders.keys()) say(`* LIST (${roles[name] || ''}) "/" "${name}"`);
                return ok();
            }
            if (/^SELECT/.test(command)) {
                folder = named(/^SELECT ("[^"]*"|\S+)/.exec(command));
                say(`* ${this.folders.get(folder).length} EXISTS`);
                say('* OK [UIDVALIDITY 7] ok');
                return ok('[READ-WRITE] open');
            }
            if (/^UID SEARCH/.test(command)) {
                const text = named(/TEXT ("[^"]*"|\S+)/.exec(command));
                const found = list.filter((m) => !(/UNSEEN/.test(command) && m.flags.has('\\Seen'))).filter((m) => !text || m.source.toString('latin1').toLowerCase().includes(text.toLowerCase()));
                say(`* SEARCH ${found.map((m) => m.uid).join(' ')}`.trim());
                return ok();
            }
            if (verb === 'FETCH') {
                for (const m of chosen) {
                    const out = [`* ${list.indexOf(m) + 1} FETCH (UID ${m.uid} FLAGS (${Array.from(m.flags).join(' ')})`];
                    if (/ENVELOPE/.test(command)) out.push(` INTERNALDATE "24-Dec-2026 10:00:00 +0000" ENVELOPE ${envelope(m.parsed)}`);
                    if (/RFC822\.SIZE/.test(command)) out.push(` RFC822.SIZE ${m.source.length}`);
                    if (/HEADER\.FIELDS/.test(command)) {
                        const refs = m.parsed.references.length ? `References: ${m.parsed.references.join(' ')}\r\n\r\n` : '\r\n';
                        out.push(` BODY[HEADER.FIELDS (References)] {${refs.length}}\r\n${refs}`);
                    }
                    if (/BODY\.PEEK\[\]/.test(command)) out.push(` BODY[] {${m.source.length}}\r\n${m.source.toString('latin1')}`);
                    say(out.join('') + ')');
                }
                return ok();
            }
            if (verb === 'STORE') {
                const [, sign, flags] = /([+-])FLAGS\.SILENT \(([^)]*)\)/.exec(command);
                for (const m of chosen) for (const f of flags.split(' ')) sign === '+' ? m.flags.add(f) : m.flags.delete(f);
                return ok();
            }
            if (verb === 'MOVE') {
                const to = named(/^UID MOVE \S+ ("[^"]*"|\S+)/.exec(command));
                const was = chosen.map((m) => m.uid), now = this.next;
                for (const m of chosen) {
                    say(`* ${list.indexOf(m) + 1} EXPUNGE`);
                    list.splice(list.indexOf(m), 1);
                    this.folders.get(to).push({ ...m, uid: this.next++ });
                }
                return ok(`[COPYUID 7 ${was.join(',')} ${was.map((_, i) => now + i).join(',')}] moved`);
            }
            if (verb === 'EXPUNGE') {
                for (const m of chosen) if (m.flags.has('\\Deleted')) list.splice(list.indexOf(m), 1);
                return ok();
            }
            if (/^APPEND/.test(command)) {
                const flags = /\(([^)]*)\)/.exec(command);
                this.put(named(/^APPEND ("[^"]*"|\S+)/.exec(command)), literal, flags ? flags[1].split(' ') : []);
                return ok(`[APPENDUID 7 ${this.next - 1}] kept`);
            }
            if (command === 'IDLE') {
                idle = tag;
                this.waiting = { folder, say };
                return say('+ idling');
            }
            if (command === 'LOGOUT') {
                say('* BYE bye');
                ok();
                return socket.end();
            }
            return ok();
        };
    }

    smtp(socket) {
        const say = (text) => socket.write(text + '\r\n');
        let input = '', to = null, data = false;
        say('220 ready');
        socket.on('data', (chunk) => {
            input += chunk.toString('latin1');
            for (;;) {
                const at = input.indexOf(data ? '\r\n.\r\n' : '\r\n');
                if (at < 0) return;
                const line = input.slice(0, at);
                input = input.slice(at + (data ? 5 : 2));
                if (data) {
                    this.sent.push({ to, message: mail.parse(new Uint8Array(Buffer.from(line + '\r\n', 'latin1'))) });
                    data = false;
                    say('250 taken');
                } else if (/^EHLO/.test(line)) say('250-test\r\n250-PIPELINING\r\n250 AUTH PLAIN');
                else if (/^AUTH/.test(line)) say(line === `AUTH PLAIN ${SIGNED}` ? '235 in' : '535 wrong');
                else if (/^MAIL/.test(line)) { to = []; say('250 ok'); }
                else if (/^RCPT/.test(line)) { to.push(/<(.*)>/.exec(line)[1]); say('250 ok'); }
                else if (line === 'DATA') { data = true; say('354 go on'); }
                else if (line === 'QUIT') { say('221 bye'); socket.end(); }
                else say('250 ok');
            }
        });
    }

    dav(req, res) {
        let body = '';
        req.on('data', (c) => { body += c.toString(); });
        req.on('end', () => {
            const send = (status, out, headers) => { res.writeHead(status, headers || {}); res.end(out || ''); };
            const entry = (href, props) => `<response><href>${href}</href><propstat><prop>${props}</prop><status>HTTP/1.1 200 OK</status></propstat></response>`;
            const multi = (inner) => send(207, `<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">${inner}</multistatus>`, { 'content-type': 'application/xml' });
            if (req.headers.authorization !== 'Basic ' + Buffer.from('ann@example.com:secret').toString('base64')) return send(401);
            if (req.method === 'PROPFIND' && req.url === '/') return multi(entry('/', '<C:calendar-home-set><href>/cal/</href></C:calendar-home-set>'));
            if (req.method === 'PROPFIND') return multi(entry('/cal/home/', '<resourcetype><collection/><C:calendar/></resourcetype><displayname>Home</displayname>'));
            if (req.method === 'REPORT') {
                const text = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
                return multi(Array.from(this.events).map(([u, data]) => entry(u, `<getetag>"1"</getetag><C:calendar-data>${text(data)}</C:calendar-data>`)).join(''));
            }
            if (req.method === 'DELETE') return send(this.events.delete(req.url) ? 204 : 404);
            if (req.method !== 'PUT') return send(405);
            if (this.events.has(req.url) && !req.headers['if-match']) return send(412);
            this.events.set(req.url, body);
            return send(201, '', { etag: '"1"' });
        });
    }
}
