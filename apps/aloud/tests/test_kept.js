// Clear, the history, and files that come with a message, with the real door and a service that hums.
// Run: scripts/validate.sh --tests apps/aloud
import { check, eq, text, q, clickOn, setValue, waitFor, shot, done } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { Said } from '/app/said.js';
import { Kept } from '/app/kept.js';
import { serve } from '/app/serve.js';
import { dayName } from '/app/past.js';
const fs = require('fs'), path = require('path');

const { settings, all, player, link, away } = app;
const before = Object.fromEntries(Object.keys(settings).map((k) => [k, settings[k]]));
settings.muted = settings.quiet = settings.boop = false;
settings.cleared = 0;
settings.seen = settings.looked = away.last = 1;

// Two days ago somebody said something, and the service has been begun anew since.
const dir = path.join(bro.app.dataDir, 'test-' + Date.now()), DAY = 86400000;
const old = new Kept(dir);
old.add({ id: 41, from: 'mac', text: 'Long ago.', kind: 'note', at: Date.now() - 2 * DAY, state: 'whole' });
old.add({ id: 42, from: 'halo', text: 'Yesterday it worked.', kind: 'done', at: Date.now() - DAY });
fs.appendFileSync(path.join(dir, 'said.jsonl'), '{"id":43,"fr');       // the power went

const store = new Kept(dir), http = require('http');
eq(store.all.map((m) => m.id), [41, 42], 'what was kept is there again, but for the broken line');
let door;
const said = new Said({
    kept: store, voices: ['a', 'b'], listeners: () => door.clients.length,
    tell(m) {
        let data = JSON.stringify(m);
        if (m.samples) { const p = new Int16Array(2 + m.samples.length); new Uint32Array(p.buffer, 0, 1)[0] = m.id; for (let i = 0; i < m.samples.length; i++) p[i + 2] = m.samples[i] * 32767; data = p.buffer; }
        for (const ws of door.clients) ws.send(data);
    },
    async speak(words, voice, mood, seed, onSound) { onSound(Float32Array.from({ length: 6000 }, (_, i) => 0.2 * Math.sin(i / 20)), 24000); },
});
// (The socket is on the port after the door's.)
let web = null;
for (let port = 21000 + Date.now() % 20000, k = 0; k < 20 && !door; k++, port += 2) {
    const one = serve({ said, store, about: () => ({}) });
    let up = false, bad = false;
    one.on('error', () => { bad = true; });
    one.listen(port, '127.0.0.1', () => { up = true; });
    waitFor(() => up || bad, 'the door is open or taken');
    if (up) { web = { one, port }; door = new WebSocketServer({ port: port + 1, host: '127.0.0.1' }); }
}
door.on('connection', (ws) => {
    ws.send(JSON.stringify({ all: said.all, voices: said.given, speakers: ['a', 'b'], rate: 24000 }));
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.again) said.again(m.again); if (m.look) ws.send(JSON.stringify(store.look(m.look))); };
});
const base = 'http://127.0.0.1:' + web.port;
function call(where, o) { let r = null; fetch(base + where, o).then(async (a) => { r = { status: a.status, ...(await a.json()) }; }, (e) => { r = { error: String(e) }; }); waitFor(() => r, where); return r; }
const say = (m) => call('/say', { method: 'POST', body: JSON.stringify(m) });

setValue('#server', '127.0.0.1:' + web.port);
q('#server').dispatchEvent(new Event('change'));
const cards = () => [...document.querySelectorAll('#log .one')].map((c) => Number(c.dataset.id)), how = (id) => all.get(id)?.how;
waitFor(() => cards().length === 2, 'what was missed is on the list');

// A picture, a sound, and a program, sent as curl -T sends them.
const canvas = new OffscreenCanvas(640, 360), c = canvas.getContext('2d');
const sky = c.createLinearGradient(0, 0, 0, 360); sky.addColorStop(0, '#274060'); sky.addColorStop(1, '#e8a87c');
c.fillStyle = sky; c.fillRect(0, 0, 640, 360);
let png = null;
canvas.convertToBlob({ type: 'image/png' }).then((b) => b.arrayBuffer()).then((b) => { png = new Uint8Array(b); });
waitFor(() => png, 'a picture');
const wav = new DataView(new ArrayBuffer(44 + 16000));
[[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]].forEach(([o, v]) => wav.setUint32(o, v));
[[4, 36 + 16000], [16, 16], [24, 8000], [28, 16000], [40, 16000]].forEach(([o, v]) => wav.setUint32(o, v, true));
[[20, 1], [22, 1], [32, 2], [34, 16]].forEach(([o, v]) => wav.setUint16(o, v, true));
const put = (name, body) => call('/file/' + encodeURIComponent(name), { method: 'PUT', body }).file;
const picture = put('the new sky.png', png), sound = put('wind.wav', new Uint8Array(wav.buffer)), program = put('..\\..\\run me.exe', new Uint8Array([77, 90, 0]));
check(/^[0-9a-f]{12}-the-new-sky\.png$/.test(picture) && /^[0-9a-f]{12}-run-me\.exe$/.test(program), 'each has a plain name: ' + picture + ' ' + program);
eq(fs.readdirSync(store.files).length, 3, 'and lies in the folder for them');
for (const bad of ['/file/..%2Fsaid.jsonl', '/file/said.jsonl', '/file/000000000000-..%5C..%5Cx']) check(call(bad).status === 404, 'nothing else is given out');
eq(say({ from: 'halo', text: 'Look.', show: ['000000000000-no.png'] }).status, 400, 'a file that is not there is refused');

const id = say({ from: 'halo', kind: 'done', text: 'This is how the sky looks now, with its wind.', show: [picture, sound, program] }).id;
eq(id, 43, 'numbers go on from what was kept');
const things = () => document.querySelectorAll('#log .one[data-id="43"] .thing');
waitFor(() => things().length === 3 && things()[0].querySelector('img')?.naturalWidth === 640 && things()[1].querySelector('audio'), 'its files are fetched and shown');
check(things()[0].querySelector('img').src.startsWith('file:///'), 'from this computer');
eq([...things()].map((t) => [...t.querySelectorAll('.acts button')].map((b) => b.textContent)), [['Full screen', 'Open', 'Show in folder'], ['Open', 'Show in folder'], ['Show in folder']], 'and a program is never started');
waitFor(() => how(43) === 'said', 'and it is said');
if (!q('#setup').hidden) clickOn('#more');
q('#log .one[data-id="43"]').scrollIntoView();
flush();
shot('things');
clickOn(things()[0].querySelector('img'));
waitFor(() => !q('#large').hidden && q('#large img').naturalWidth === 640, 'a picture can be had as large as the screen');
dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
waitFor(() => q('#large').hidden, 'until Escape');

say({ from: 'mac', text: 'Only written.', quiet: true });
waitFor(() => how(44) === 'written', 'what is quiet is only written');
eq(said.waiting.length + player.queue.length, 0);

clickOn('#clear');
eq([cards(), text('#none'), q('#clear').disabled], [[], 'Nothing new.', true], 'cleared');
link.close();
link.open(settings.server);
waitFor(() => door.clients.length === 1 && link.ws?.readyState === 1, 'connected again');
say({ from: 'halo', text: 'Something new.' });
waitFor(() => cards().length, 'what comes is listed');
eq(cards(), [45], 'and what was cleared stays away');
waitFor(() => how(45) === 'said', 'said');

const past = () => [...document.querySelectorAll('#days > *')].map((e) => (e.tagName === 'H2' ? e.textContent : Number(e.dataset.id)));
clickOn('#history');
const long = dayName(Date.now() - 2 * DAY);
waitFor(() => past().length, 'the history');
eq(past(), ['Today', 45, 44, 43, 'Yesterday', 42, long, 41], 'has all of it, by day, the newest first');
waitFor(() => document.querySelector('#days .thing img')?.naturalWidth === 640, 'with its files');
flush();
shot('history');
setValue('#order', 'first');
q('#order').dispatchEvent(new Event('change'));
waitFor(() => past()[0] === long, 'or the oldest first');
eq(past(), [long, 41, 'Yesterday', 42, 'Today', 43, 44, 45]);
setValue('#who', 'mac');
q('#who').dispatchEvent(new Event('change'));
waitFor(() => past().length === 4, 'of one alone');
eq(past(), [long, 41, 'Today', 44]);
setValue('#who', '');
setValue('#find', 'SKY wind.wav');
q('#find').dispatchEvent(new Event('input', { bubbles: true }));
waitFor(() => past().length === 2, 'or by words, and by the names of files');
eq(past(), ['Today', 43]);
setValue('#find', 'long');
q('#find').dispatchEvent(new Event('input', { bubbles: true }));
waitFor(() => past()[1] === 41, 'the oldest is found');
clickOn(document.querySelector('#days .one button'));
waitFor(() => how(41) === 'said', 'and can be heard');
clickOn('#history');
eq([cards(), q('#past').hidden], [[45], true], 'and the list is as it was');

link.close();
door.close();
web.one.close();
for (const m of [picture, sound, program]) fs.rmSync(path.join(bro.app.dataDir, 'things', m), { force: true });
fs.rmSync(dir, { recursive: true });
for (const k of Object.keys(before)) settings[k] = before[k];
done();
