// The Fresh Eyes server: the clips, the apps to try and everybody's answers.
//
//   bro-server --grant declared tools/fresh-eyes [-- --port 8765 --data <folder>]
//
// It listens on the local network and asks nobody who they are: anyone on it can
// read and add. An app to try is one of this workshop's own and nothing else.
//
//   GET  /all                 { studies: [{ name, title, clips, tries }], answers }
//   GET  /clip/<id>           the clip, a WebM
//   POST /clip?<fields>       add one; the body is the WebM
//   POST /try                 add an app to try: { study, title, app, ask }
//   POST /answer              add an answer
//   POST /open                { id } starts that app here: { socket }
import { argument } from "./args.js";
const http = require('http'), fs = require('fs'), path = require('path');
const { spawn } = require('child_process'), { DatabaseSync } = require('sqlite');

const here = bro.app.dir.replace(/\\/g, '/');
const root = (argument('--data') || bro.app.dataDir).replace(/\\/g, '/');
const port = Number(argument('--port')) || 8765;
fs.mkdirSync(root + '/clips', { recursive: true });

const db = new DatabaseSync(root + '/fresh-eyes.db');
db.exec(`PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS studies (name TEXT PRIMARY KEY, title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clips (id TEXT PRIMARY KEY, study TEXT NOT NULL, subject TEXT NOT NULL, source TEXT NOT NULL,
    real INTEGER NOT NULL, sound INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, study TEXT NOT NULL, title TEXT NOT NULL, app TEXT NOT NULL, ask TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS answers (id INTEGER PRIMARY KEY, study TEXT NOT NULL, person TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL);`);
const sql = {
    study: db.prepare('INSERT INTO studies VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET title = excluded.title'),
    clip: db.prepare('INSERT OR REPLACE INTO clips VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    attempt: db.prepare('INSERT OR REPLACE INTO tries VALUES (?, ?, ?, ?, ?)'),
    answer: db.prepare('INSERT INTO answers (study, person, at, body) VALUES (?, ?, ?, ?)'),
};

class Refused extends Error {}
function need(ok, what) { if (!ok) throw new Refused(what); }
const word = (v, what) => { need(typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(v), what + ' is lower-case letters, digits, - and _'); return v; };
const line = (v, what) => { need(typeof v === 'string' && v.trim() && v.length <= 400, what + ' is missing or too long'); return v.trim(); };

const running = new Map();   // app id -> { socket, child }
function open(id) {
    const a = db.prepare('SELECT * FROM tries WHERE id = ?').get(id);
    need(a, 'no such app');
    const was = running.get(id);
    if (was) return { socket: was.socket };
    const socket = 'fresh-eyes-' + id;
    const exe = path.dirname(bro.app.exePath) + '/bro-headless' + (process.platform === 'win32' ? '.exe' : '');
    const child = spawn(exe, ['--audio', '--grant', 'declared,remote', path.resolve(here, '../..', a.app),
        here + '/host.js', '--', '--socket', socket], { stdoutFile: root + '/' + id + '.log', stderrFile: root + '/' + id + '.log' });
    running.set(id, { socket, child });
    const over = (why) => { running.delete(id); console.log(a.app + ' ended: ' + why); };
    child.on('exit', (code) => over('exit ' + code));
    child.on('error', (e) => over(e.message));
    console.log(a.app + ' started for a viewer');
    return { socket };
}

const routes = {
    'GET /all': () => {
        const clips = db.prepare('SELECT * FROM clips ORDER BY rowid').all().map((c) => ({ ...c, real: !!c.real, sound: !!c.sound }));
        const tries = db.prepare('SELECT * FROM tries ORDER BY rowid').all();
        const of = (rows, s) => rows.filter((r) => r.study === s.name);
        return {
            studies: db.prepare('SELECT * FROM studies ORDER BY title').all().map((s) => ({ ...s, clips: of(clips, s), tries: of(tries, s) })),
            answers: db.prepare('SELECT * FROM answers ORDER BY id').all().map((a) => ({ ...JSON.parse(a.body), study: a.study, person: a.person, at: a.at })),
        };
    },
    'POST /clip': (body, q) => {
        const id = word(q.get('id'), 'id'), study = word(q.get('study'), 'study'), title = line(q.get('title'), 'title');
        const row = [id, study, word(q.get('subject'), 'subject'), line(q.get('source'), 'source'), +(q.get('source') === 'real'),
            +(q.get('sound') === 'true'), Number(q.get('w')), Number(q.get('h'))];
        need(row[6] > 0 && row[7] > 0 && body.length > 4 && body[0] === 0x1a && body[1] === 0x45, 'the body is not a WebM');
        fs.writeFileSync(root + '/clips/' + id + '.webm', body);
        sql.study.run(study, title);
        sql.clip.run(...row);
        return { id };
    },
    'POST /try': (body) => {
        const a = JSON.parse(body.toString());
        need(/^(ai|demos|games|tools)\/[a-z0-9-]+$/.test(a.app || ''), 'app is one of the workshop\'s, like demos/orrery');
        const id = word(a.study, 'study') + '-' + a.app.split('/')[1];
        sql.study.run(a.study, line(a.study_title, 'study_title'));
        sql.attempt.run(id, a.study, line(a.title, 'title'), a.app, line(a.ask, 'ask'));
        return { id };
    },
    'POST /answer': (body) => {
        const { study, person, ...rest } = JSON.parse(body.toString());
        need(Array.isArray(rest.clips) && typeof rest.kind === 'string', 'an answer has a kind and clips');
        sql.answer.run(word(study, 'study'), line(person, 'person'), new Date().toISOString(), JSON.stringify(rest));
        return { ok: true };
    },
    'POST /open': (body) => open(word(JSON.parse(body.toString()).id, 'id')),
};

const MOST = 400 << 20;
http.createServer((req, res) => {
    const url = new URL(req.url, 'http://here'), chunks = [];
    let size = 0;
    const reply = (status, type, data) => { res.writeHead(status, { 'Content-Type': type, 'Content-Length': data.length }); res.end(data); };
    const json = (status, v) => reply(status, 'application/json', Buffer.from(JSON.stringify(v)));
    req.on('data', (c) => { size += c.length; if (size <= MOST) chunks.push(c); });
    req.on('end', () => {
        try {
            need(size <= MOST, 'too large');
            const clip = /^\/clip\/([a-z0-9][a-z0-9_-]{0,63})$/.exec(url.pathname);
            if (req.method === 'GET' && clip) {
                const file = root + '/clips/' + clip[1] + '.webm';
                need(fs.existsSync(file), 'no such clip');
                return reply(200, 'video/webm', fs.readFileSync(file));
            }
            const route = routes[req.method + ' ' + url.pathname];
            need(route, 'nothing here');
            json(200, route(Buffer.concat(chunks), url.searchParams));
        } catch (e) {
            if (!(e instanceof Refused) && !(e instanceof SyntaxError)) console.log('ERROR ' + req.method + ' ' + url.pathname + ': ' + (e.stack || e));
            json(400, { error: e.message });
        }
    });
}).listen(port, '0.0.0.0', () => console.log('Fresh Eyes on port ' + port + ', data in ' + root));
