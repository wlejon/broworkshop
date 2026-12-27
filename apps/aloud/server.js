// What agents say, made into speech and sent to whoever listens.
//
//   bro-server --grant declared --grant files apps/aloud -- --model <qwen-tts folder>
//       [--host 0.0.0.0] [--port 8775] [--device cuda|vulkan]
//
// It binds loopback unless told otherwise. Listeners (the app) use a
// WebSocket on the port after it.
//
//   POST /say    { from, text, kind? }   -> { id, listeners, waiting }
//   GET  /       { listeners, waiting, voices, given }
import { Said, Refused } from './said.js';
const http = require('http'), fs = require('fs');

const argument = (name) => { const i = bro.app.argv.indexOf(name); return i < 0 ? '' : bro.app.argv[i + 1] || ''; };
const host = argument('--host') || '127.0.0.1', port = Number(argument('--port')) || 8775;
const device = argument('--device') || undefined, dir = argument('--model');
if (!dir) throw new Error('--model <folder> is the Qwen3-TTS customvoice model');

const kept = bro.app.dataDir + '/voices.json';
let given = {};
try { given = JSON.parse(fs.readFileSync(kept, 'utf8')); } catch { /* nobody has spoken yet */ }

const model = await new Promise((ok, no) => bro.tts.loadQwen(dir, { device, onReady: ok, onError: (e) => no(new Error(e)) }));
const voices = ['ryan', 'serena', 'aiden', 'vivian', 'dylan', 'sohee', 'eric', 'ono_anna', 'uncle_fu'];

const door = new WebSocketServer({ port: port + 1, host });
const send = (ws, data) => { try { if (ws.readyState === 1) ws.send(data); } catch { /* it is leaving */ } };

/** A message's sound as it is sent: its id, then 16-bit samples. */
function packed(id, samples) {
    const out = new Int16Array(2 + samples.length);
    new Uint32Array(out.buffer, 0, 1)[0] = id;
    for (let i = 0; i < samples.length; i++) out[i + 2] = Math.max(-1, Math.min(1, samples[i])) * 32767;
    return out.buffer;
}

const said = new Said({
    voices, given,
    listeners: () => door.clients.length,
    keep: (g) => fs.writeFileSync(kept, JSON.stringify(g)),
    tell: (m) => { const data = m.samples ? packed(m.id, m.samples) : JSON.stringify(m); for (const ws of door.clients) send(ws, data); },
    speak: (text, speaker, seed, onSound) => new Promise((ok, no) => {
        const handle = bro.tts.synthesizeStream(model, text, {
            speaker, seed, language: 'english', temperature: 0.8, topK: 50, chunkFrames: 6,
            onChunk: (s) => { if (!onSound(s, model.sampleRate)) handle.cancel(); },
            onDone: (r, info) => (info.error ? no(new Error(info.error)) : ok()),
        });
    }),
});

door.on('connection', (ws) => {
    send(ws, JSON.stringify({ all: said.all, voices: said.given, speakers: voices, rate: model.sampleRate }));
    ws.onmessage = (ev) => {
        try {
            const m = JSON.parse(ev.data);
            if (m.again) said.again(m.again);
            if (m.voice) said.setVoice(m.from, m.voice);
        } catch (e) { send(ws, JSON.stringify({ error: e.message })); }
    };
});

http.createServer((req, res) => {
    const json = (status, v) => { const b = Buffer.from(JSON.stringify(v)); res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': b.length }); res.end(b); };
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 16384) { req.destroy(); return; } chunks.push(c); });
    req.on('end', () => {
        try {
            if (req.method === 'POST' && req.url === '/say') return json(200, said.add(JSON.parse(Buffer.concat(chunks).toString())));
            if (req.method === 'GET' && req.url === '/') return json(200, { listeners: door.clients.length, waiting: said.waiting.length, voices, given: said.given });
            json(404, { error: 'nothing here: POST /say { from, text, kind }' });
        } catch (e) {
            if (!(e instanceof Refused) && !(e instanceof SyntaxError)) console.log('ERROR ' + (e.stack || e));
            json(400, { error: e.message });
        }
    });
}).listen(port, host, () => console.log('Aloud on ' + host + ':' + port + ', speaking on ' + model.device));
