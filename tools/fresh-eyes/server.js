// The Fresh Eyes server: what was made, and what people say of it.
//
//   bro-server --grant declared tools/fresh-eyes [-- --port 8765 --host 127.0.0.1 --data <folder>]
//
// It binds loopback by default (pass --host 0.0.0.0 to expose on the local
// network). An app to try is one of this workshop's own, and runs on the
// computer of whoever tries it (apps.js).
//
//   GET  /all                 { briefs: [{ id, purpose, brief, kind, alike, measures, items }], answers }, less what is put away
//   GET  /all?away            with that too; such a brief says away: true
//   GET  /all?shots           with the pictures kept with what was said, megabytes each
//   GET  /file/<item>         the item's file
//   GET  /apps/<path>         what pack-app.sh put into the data folder's apps/, for people to install
//   POST /brief               { id, purpose, brief, kind, alike?, measures }
//   POST /item?<meta>         add one to a brief; the body is its file (an app has none)
//   POST /away                { id, away } puts a brief away, or back: people no longer see it, and all of it is kept
//   POST /answer              add an answer
//   POST /played              { app, version, person, again: 2 | 1 | 0, words? }: whether they would play an installed app again
//   GET  /played              all of those: [{ app, version, person, at, again, words }]
import { argument } from "./args.js";
import { asked } from "./rules.js";
const http = require('http'), fs = require('fs'), path = require('path');
const { DatabaseSync } = require('sqlite');

const root = (argument('--data') || bro.app.dataDir).replace(/\\/g, '/');
const host = argument('--host') || '127.0.0.1';
const port = Number(argument('--port')) || 8765;
const maxUploadBytes = Math.max(1, Number(argument('--max-mb')) || 128) * 1024 * 1024;
const maxJsonBytes = 1024 * 1024;
fs.mkdirSync(root + '/files', { recursive: true });

const db = new DatabaseSync(root + '/taste.db');
db.exec(`PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS briefs (id TEXT PRIMARY KEY, brief TEXT NOT NULL, kind TEXT NOT NULL, measures TEXT NOT NULL, alike INTEGER NOT NULL, purpose TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, brief TEXT NOT NULL REFERENCES briefs, made TEXT NOT NULL, ext TEXT NOT NULL, app TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS answers (id INTEGER PRIMARY KEY, brief TEXT NOT NULL, person TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS played (id INTEGER PRIMARY KEY, app TEXT NOT NULL, version TEXT NOT NULL, person TEXT NOT NULL, at TEXT NOT NULL, again INTEGER NOT NULL, words TEXT NOT NULL);`);
if (!db.prepare('PRAGMA table_info(briefs)').all().some((c) => c.name === 'away')) db.exec('ALTER TABLE briefs ADD COLUMN away INTEGER NOT NULL DEFAULT 0');
const one = { brief: db.prepare('SELECT * FROM briefs WHERE id = ?'), item: db.prepare('SELECT * FROM items WHERE id = ?') };

class Refused extends Error {}
function need(ok, what) { if (!ok) throw new Refused(what); }
const word = (v, what) => { need(typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(v), what + ' is lower-case letters, digits, - and _'); return v; };
const line = (v, what, most = 400) => { need(typeof v === 'string' && v.trim() && v.length <= most, what + ' is missing or too long'); return v.trim(); };

/** The file's kind by its first bytes: [kind, extension]. */
function kindOf(b) {
    const text = (from, to) => String.fromCharCode(...b.subarray(from, to));
    if (b[0] === 0x1a && b[1] === 0x45) return ['clip', '.webm'];
    if (text(0, 4) === 'glTF') return ['model', '.glb'];
    if (text(1, 4) === 'PNG') return ['image', '.png'];
    if (b[0] === 0xff && b[1] === 0xd8) return ['image', '.jpg'];
    if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return ['image', '.webp'];
    throw new Refused('not a PNG, JPEG, WebP, WebM or GLB file');
}

// (Whether there is such an app add.js looks: this one may read no folder but its own, and would never find any.)
const appRe = /^(ai|demos|games|tools)\/[a-z0-9-]+$/;

const routes = {
    'GET /all': (body, q) => {
        const said = (body) => { const a = JSON.parse(body); if (a.marks && !q.has('shots')) for (const m of a.marks) delete m.shot; return a; };
        const items = db.prepare('SELECT * FROM items ORDER BY rowid').all().map(({ at, ...i }) => ({ ...i, made: JSON.parse(i.made) }));
        const briefs = db.prepare('SELECT * FROM briefs ORDER BY rowid').all().filter((b) => !b.away || q.has('away')), there = new Set(briefs.map((b) => b.id));
        return {
            briefs: briefs.map(({ away, ...b }) => ({ ...b, ...(away ? { away: true } : {}), alike: !!b.alike, measures: JSON.parse(b.measures), items: items.filter((i) => i.brief === b.id) })),
            answers: db.prepare('SELECT * FROM answers ORDER BY id').all().filter((a) => there.has(a.brief)).map((a) => ({ ...said(a.body), brief: a.brief, person: a.person, at: a.at })),
        };
    },
    'POST /brief': (body) => {
        const b = JSON.parse(body.toString()), id = word(b.id, 'id'), text = line(b.brief, 'brief', 4000), purpose = line(b.purpose, 'purpose', 240);
        need(['image', 'clip', 'model', 'app'].includes(b.kind), 'kind is image, clip, model or app');
        need(Array.isArray(b.measures) && b.measures.length >= 1 && b.measures.length <= 2, 'measures are one or two questions of the brief\'s own (rules.js)');
        const measures = asked(b.measures);
        need(new Set(measures.map((m) => m.key)).size === measures.length, 'each measure has a key of its own, and "made" is taken');
        for (const m of measures) { word(m.key, 'a measure\'s key'); line(m.one, "a measure's question"); need(Array.isArray(m.words) && m.words.length === 5, "a measure has words for one to five stars"); for (const w of m.words) line(w, "a star's words", 40); }
        const was = one.brief.get(id), now = JSON.stringify(measures), alike = b.alike ? 1 : 0;
        // Its answers were given to these words.
        need(!was || (was.brief === text && was.purpose === purpose && was.kind === b.kind && was.measures === now && was.alike === alike), 'that brief is there already, in other words: give this one another id');
        if (!was) db.prepare('INSERT INTO briefs (id, brief, kind, measures, alike, purpose) VALUES (?, ?, ?, ?, ?, ?)').run(id, text, b.kind, now, alike, purpose);
        return { id };
    },
    'POST /item': (body, q) => {
        const id = word(q.get('id'), 'id'), brief = one.brief.get(q.get('brief')), made = JSON.parse(q.get('made') || '{}');
        need(brief, 'no such brief: add it first');
        const prev = one.item.get(id);
        need(!prev || prev.brief === brief.id, 'that item id belongs to another brief');
        line(made.method, 'made.method'); line(made.tools, 'made.tools');
        need(made.minutes > 0, 'made.minutes is how long making it took');
        let ext = '', app = '';
        if (brief.kind === 'app') {
            app = q.get('app') || '';
            need(body.length === 0, 'an app item takes no file body');
            need(appRe.test(app), 'app is one of the workshop\'s, like demos/orrery');
        } else {
            const [kind, e] = kindOf(body);
            need(kind === brief.kind, 'that brief is for a ' + brief.kind + ', and this is a ' + kind);
            fs.writeFileSync(root + '/files/' + id + e, body);
            if (prev && prev.ext && prev.ext !== e) {
                try { fs.unlinkSync(root + '/files/' + prev.id + prev.ext); } catch {}
            }
            ext = e;
        }
        db.prepare('INSERT OR REPLACE INTO items VALUES (?, ?, ?, ?, ?, ?)').run(id, brief.id, JSON.stringify(made), ext, app, new Date().toISOString());
        return { id };
    },
    'POST /away': (body) => {
        const { id, away } = JSON.parse(body.toString());
        need(one.brief.get(word(id, 'id')), 'no such brief');
        need(typeof away === 'boolean', 'away is true or false');
        db.prepare('UPDATE briefs SET away = ? WHERE id = ?').run(away ? 1 : 0, id);
        return { id, away };
    },
    'GET /played': () => db.prepare('SELECT app, version, person, at, again, words FROM played ORDER BY id').all(),
    'POST /played': (body) => {
        const { app, version = '', person, again, words = '' } = JSON.parse(body.toString());
        need([0, 1, 2].includes(again), 'again is 2, 1 or 0');
        need(typeof words === 'string' && words.length <= 2000 && typeof version === 'string' && version.length <= 40, 'words or version too long');
        db.prepare('INSERT INTO played (app, version, person, at, again, words) VALUES (?, ?, ?, ?, ?, ?)').run(word(app, 'app'), version, line(person, 'person'), new Date().toISOString(), again, words.trim());
        return { ok: true };
    },
    'POST /answer': (body) => {
        const { brief, person, ...rest } = JSON.parse(body.toString());
        need(one.brief.get(brief) && Array.isArray(rest.items) && rest.items.length, 'an answer names its brief and items');
        db.prepare('INSERT INTO answers (brief, person, at, body) VALUES (?, ?, ?, ?)').run(brief, line(person, 'person'), new Date().toISOString(), JSON.stringify(rest));
        return { ok: true };
    },
};

const server = http.createServer((req, res) => {
    const reply = (status, type, data, close) => {
        const hdr = { 'Content-Type': type, 'Content-Length': data.length };
        if (close) hdr['Connection'] = 'close';
        res.writeHead(status, hdr);
        res.end(data);
    };
    const json = (status, v, close) => reply(status, 'application/json', Buffer.from(JSON.stringify(v)), close);
    let url;
    try { url = new URL(req.url, 'http://here'); } catch {
        json(400, { error: 'bad url' }, true);
        req.destroy();
        return;
    }
    const chunks = [];
    // (An answer carries pictures of the spots somebody pointed at, megabytes each.)
    const limit = req.method === 'POST' && ['/item', '/answer'].includes(url.pathname) ? maxUploadBytes : maxJsonBytes;
    const cl = Number(req.headers['content-length']);
    if (Number.isFinite(cl) && cl > limit) {
        json(413, { error: 'too large' }, true);
        req.destroy();
        return;
    }
    let size = 0, over = false;
    req.on('data', (c) => {
        if (over) return;
        size += c.length;
        if (size > limit) {
            over = true;
            chunks.length = 0;
            json(413, { error: 'too large' }, true);
            req.destroy();
            return;
        }
        chunks.push(c);
    });
    req.on('end', () => {
        if (over) return;
        try {
            const file = /^\/file\/([a-z0-9][a-z0-9_-]{0,63})$/.exec(url.pathname);
            if (req.method === 'GET' && file) {
                const item = one.item.get(file[1]);
                need(item && item.ext, 'no such file');
                return reply(200, 'application/octet-stream', fs.readFileSync(root + '/files/' + item.id + item.ext));
            }
            const packed = /^\/apps((?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+)$/.exec(url.pathname);
            if (req.method === 'GET' && packed) {
                const at = root + '/apps' + packed[1];
                if (!fs.existsSync(at) || !fs.statSync(at).isFile()) return json(404, { error: 'nothing here' });
                return reply(200, 'application/octet-stream', fs.readFileSync(at));
            }
            const route = routes[req.method + ' ' + url.pathname];
            need(route, 'nothing here');
            json(200, route(Buffer.concat(chunks), url.searchParams));
        } catch (e) {
            if (!(e instanceof Refused) && !(e instanceof SyntaxError)) console.log('ERROR ' + req.method + ' ' + url.pathname + ': ' + (e.stack || e));
            json(400, { error: e.message });
        }
    });
});
if (typeof server.setTimeout === 'function') server.setTimeout(30000, (s) => s.destroy());
server.listen(port, host, () => console.log('Fresh Eyes on ' + host + ':' + port + ', data in ' + root));
