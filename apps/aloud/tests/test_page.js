// The page with a service in the same process that hums instead of speaking.
// Run: scripts/validate.sh --tests apps/aloud
import { check, eq, text, q, clickOn, setValue, waitFor, shot, done } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { Said } from '/app/said.js';

const { settings, all, player, link, away, fresh } = app;
const dots = () => document.querySelectorAll('.fresh').length;
const before = Object.fromEntries(Object.keys(settings).map((k) => [k, settings[k]]));
settings.muted = settings.quiet = false;
settings.volumes = {};
settings.seen = settings.looked = away.last = 1;
settings.boop = true;
away.after = 0;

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
eq([how(1), __host.appBadge(), text('#missed span')], ['missed', 1, '1 since you last looked'], 'and marked');
dispatchEvent(new Event('pointermove'));
eq([__host.appBadge(), dots()], [null, 1], 'until somebody looks; it keeps its dot');
card(1).dispatchEvent(new PointerEvent('pointerenter'));
eq([dots(), q('#missed').hidden], [0, true], 'until it is pointed at');
eq(player.now, null, 'and not spoken');

said.add({ from: 'brass', text: 'The tests have passed.', kind: 'done' });
said.add({ from: 'bronze', text: 'Shall I push it now, or wait for the other build to finish first?', kind: 'question' });
waitFor(() => how(2) === 'speaking', 'it speaks at once');
check(!how(3), 'and the next one waits');
eq([player.announced, dots()], [1, 2], 'a soft sound came first, and both are new');
eq(text('#state'), '1 waiting');
flush();
shot('speaking');
waitFor(() => how(2) === 'said' && how(3) === 'speaking', 'one after the other');
eq(player.announced, 1, 'the second needs no announcing');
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
if (document.hidden) {
    said.add({ from: 'brass', text: 'You hear this.' });
    waitFor(() => how(said.all.at(-1).id) === 'said' && !away.timers.size, 'said to somebody who is there');
    eq(__host.appBadge(), null, 'it leaves no mark');
    __host.setUserIdle(100000, false);
    waitFor(() => away.gone(), 'they went');
    said.add({ from: 'brass', text: 'One.' });
    said.add({ from: 'bronze', text: 'Two.' });
    waitFor(() => __host.appBadge() === 2, 'what is said now is marked');
    __host.setUserIdle(0, false);
    waitFor(() => !away.gone(), 'they are back');
    eq(__host.appBadge(), 2, 'and it stays marked');
}
bro.window.show();
if (away.tucked === false && fresh.size) {
    eq([__host.appBadge(), dots()], [null, 3], 'opened, it shows what came since');
    q('#setup').hidden = true;
    flush();
    shot('missed');
    clickOn('#missed button');
    waitFor(() => player.now && player.now.message.text === 'You hear this.', 'and says them');
    eq(dots(), 0, 'which are not new any more');
    said.add({ from: 'bronze', text: 'Just now.' });
    waitFor(() => player.now && player.now.message.text === 'Just now.', 'what comes meanwhile goes first');
    waitFor(() => player.now && player.now.message.text === 'One.', 'and then the rest');
    waitFor(() => player.now && player.now.message.text === 'Two.', 'in order');
} else check(!bro.window.hasTray(), 'the window came back');

for (const ws of door.clients) ws.close();
waitFor(() => /No connection/.test(text('#state')), 'a lost service is said');
link.close();
door.close();
for (const k of Object.keys(before)) settings[k] = before[k];
done();
