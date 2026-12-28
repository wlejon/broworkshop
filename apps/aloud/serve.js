// The service's door for agents: what they send to be said and shown.
import { Refused } from './said.js';
import { LARGEST } from './kept.js';
const http = require('http'), fs = require('fs');

/**
 * @param {{said: Said, store: Kept, about: function(): Object}} o `about`: what GET / answers
 * @returns {Object} an HTTP server that does not listen yet
 */
export const serve = ({ said, store, about }) => http.createServer((req, res) => {
    const json = (status, v) => { const b = Buffer.from(JSON.stringify(v)); res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': b.length }); res.end(b); };
    const chunks = [];
    const sent = req.method === 'PUT' && /^\/file\/([^/?]+)$/.exec(req.url), asked = req.method === 'GET' && /^\/file\/([^/?]+)$/.exec(req.url), most = sent ? LARGEST : 16384;
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > most) { req.destroy(); return; } chunks.push(c); });
    req.on('end', () => {
        try {
            if (size > most) return;
            if (sent) {
                if (!size) throw new Refused('the file is empty');
                return json(200, { file: store.keep(decodeURIComponent(sent[1]), Buffer.concat(chunks)) });
            }
            if (asked) {
                const at = store.where(decodeURIComponent(asked[1]));
                if (!at) return json(404, { error: 'no such file' });
                const data = fs.readFileSync(at);
                res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length });
                return res.end(data);
            }
            if (req.method === 'POST' && req.url === '/say') return json(200, said.add(JSON.parse(Buffer.concat(chunks).toString())));
            if (req.method === 'GET' && req.url === '/') return json(200, about());
            json(404, { error: 'nothing here: POST /say { from, text, kind, mood, show, quiet }, PUT /file/<name>' });
        } catch (e) {
            if (!(e instanceof Refused) && !(e instanceof SyntaxError)) console.log('ERROR ' + (e.stack || e));
            json(400, { error: e.message });
        }
    });
});
