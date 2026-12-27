// The page with a service in the same process that hums instead of speaking.
// Run: scripts/validate.sh --tests apps/aloud
import { check, eq, text, q, clickOn, setValue, waitFor, shot, done } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { Said } from '/app/said.js';

const { settings, all, player, link } = app;
const before = Object.fromEntries(Object.keys(settings).map((k) => [k, settings[k]]));
settings.muted = settings.quiet = false;
settings.volumes = {};

const door = new WebSocketServer({ port: 0 });
const send = (m) => {
    let data = JSON.stringify(m);
    if (m.samples) { const p = new Int16Array(2 + m.samples.length); new Uint32Array(p.buffer, 0, 1)[0] = m.id; for (let i = 0; i < m.samples.length; i++) p[i + 2] = m.samples[i] * 32767; data = p.buffer; }
    for (const ws of door.clients) ws.send(data);
};
const said = new Said({
    voices: ['ryan', 'serena'], listeners: () => door.clients.length, tell: send,
    async speak(words, voice, mood, seed, onSound) { for (let k = 0; k < 4; k++) onSound(Float32Array.from({ length: 6000 }, (_, i) => 0.2 * Math.sin(i / 20)), 24000); },
});
door.on('connection', (ws) => {
    ws.send(JSON.stringify({ all: said.all, voices: said.given, speakers: ['ryan', 'serena'], rate: 24000 }));
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.again) said.again(m.again); if (m.voice) said.setVoice(m.from, m.voice); };
});

said.add({ from: 'brass', text: 'Said before you came.' });
setValue('#server', '127.0.0.1:' + (door.address().port - 1));
q('#server').dispatchEvent(new Event('change'));
const card = (id) => document.querySelector('.one[data-id="' + id + '"]'), how = (id) => (all.get(id) || {}).how;
waitFor(() => card(1), 'what was missed is written');
eq(how(1), 'missed');
eq(player.now, null, 'and not spoken');

said.add({ from: 'brass', text: 'The tests have passed.', kind: 'done' });
said.add({ from: 'bronze', text: 'Shall I push it now, or wait for the other build to finish first?', kind: 'question' });
waitFor(() => how(2) === 'speaking', 'it speaks at once');
check(!how(3), 'and the next one waits');
eq(text('#state'), '1 waiting');
flush();
shot('speaking');
waitFor(() => how(2) === 'said' && how(3) === 'speaking', 'one after the other');
clickOn('#skip');
eq(how(3), 'skipped');
clickOn(card(2).querySelector('button'));
waitFor(() => how(2) === 'speaking', 'one can be heard again');
clickOn('#mute');
eq([how(2), text('#mute')], ['skipped', 'Muted'], 'muting ends it');
said.add({ from: 'bronze', text: 'You cannot hear this.', kind: 'trouble' });
waitFor(() => card(4) && how(4) === 'silent', 'and what comes is only written');
clickOn('#mute');
clickOn(card(1).querySelector('button'));
waitFor(() => how(1) === 'speaking' || how(1) === 'said', 'what was missed can be said now');
waitFor(() => !player.now, 'to its end');

clickOn('#pause');
said.add({ from: 'brass', text: 'Wait for me.' });
waitFor(() => all.get(5) && all.get(5).whole, 'it comes');
check(!player.now && text('#state') === 'Paused, 1 waiting', 'while paused nothing begins');
clickOn('#pause');
waitFor(() => how(5) === 'speaking', 'going on it is spoken');

if (q('#setup').hidden) clickOn('#more');
eq([...document.querySelectorAll('.person b')].map((b) => b.textContent), ['brass', 'bronze']);
const row = document.querySelector('.person'), volume = row.querySelector('input'), voice = row.querySelector('select');
volume.value = 0.5; volume.dispatchEvent(new Event('input', { bubbles: true }));
eq(settings.volumes.brass, 0.5, 'each has a volume of its own');
voice.value = 'serena'; voice.dispatchEvent(new Event('change', { bubbles: true }));
waitFor(() => said.voiceOf('brass') === 'serena', 'and a voice of their own');
flush();
shot('settings');

q('#login').click();
check(bro.app.opensAtLogin && q('#login').checked, 'it starts with the computer');
q('#login').click();
check(!bro.app.opensAtLogin, 'and no longer');
eq(requestClose(), !bro.window.hasTray(), 'closed, it stays where there is a tray');
bro.window.show();

for (const ws of door.clients) ws.close();
waitFor(() => /No connection/.test(text('#state')), 'a lost service is said');
link.close();
door.close();
for (const k of Object.keys(before)) settings[k] = before[k];
done();
