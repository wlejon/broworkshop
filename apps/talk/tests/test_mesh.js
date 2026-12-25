// Three copies of Talk's connections in one process, over the loopback
// interface, with tones for voices: finding each other, joining, talking to
// one and to all, muting, writing, a file, leaving, and coming back after
// every kind of break. Run: scripts/validate.sh --tests apps/talk

import { check, eq, near } from '/lib/kit/test.js';
import { Listen } from '/app/sound/listen.js';
import { person, joined, crash, tone, until, pass, finish, hears, silent } from './home.js';

const step = (what) => console.log('  ' + what);
const context = new AudioContext();
const voiceA = tone(context, 440), voiceB = tone(context, 1000);

const a = person('a', { name: 'Ash' }), b = person('b', { name: 'Birch' }), c = person('c', { name: 'Cedar' });

// ---- finding each other -------------------------------------------------------

c.mesh.listen();
finish(a.mesh.join(), 'a joins');
finish(b.mesh.join(), 'b joins');
until(() => joined(a, b), 'a and b find each other and connect');
eq([a.sees(b).name, b.sees(a).name], ['Birch', 'Ash'], 'names');
until(() => c.sees(a) && c.sees(b), 'c sees them without having joined');
check(!a.sees(c) && !b.sees(c), 'and is not seen');
check(c.mesh.discovery.mouth === null && c.mesh.links.server === null, 'it has sent nothing and answers nobody');
check(!c.sees(a).linked && !c.sees(a).peer, 'and is connected to nobody');
step('ok   discovery');

finish(c.mesh.join(), 'c joins');
until(() => joined(a, b, c), 'all three are connected');
until(() => ['a', 'b', 'c'].every((id) => a.id === id || a.log.tracks.get(id + ' audio')), 'each has a place for the sound of the others');
step('ok   joining');

// ---- talking --------------------------------------------------------------------

pass(300);
check(a.sees(b).talk === '' && !a.sees(b).voice && !b.sees(a).voice, 'nobody talks before saying so');
a.mesh.setVoice(voiceA.track);
check(!a.sees(b).voice, 'a voice alone goes to nobody');
a.mesh.talkTo('b');
until(() => b.sees(a).talk === 'you' && c.sees(a).talk === 'other', 'b is told, and c that it is somebody else');
hears(b, a, 'b hears a');
silent(c, a, 'c does not');
check(!b.mesh.voice && !b.sees(a).voice, 'being talked to opens nothing at b');
eq(a.mesh.listeners().map((p) => p.id), ['b'], 'a knows who hears');

// What is heard is the tone, at the volume asked for.
const listen = new Listen();
const mix = context.createAnalyser();
mix.fftSize = 2048;
const wave = new Float32Array(mix.fftSize);
const heard = () => {
    mix.getFloatTimeDomainData(wave);
    let sum = 0, rising = 0;
    for (let i = 0; i < wave.length; i++) {
        sum += wave[i] * wave[i];
        if (i && wave[i - 1] < 0 && wave[i] >= 0) rising++;
    }
    return { level: Math.sqrt(sum / wave.length), hz: rising * context.sampleRate / wave.length };
};
check(heard().level < 0.001, 'nothing is played yet');
listen.hear('a', b.log.tracks.get('a audio'));
let steady = 0;
until(() => {
    const { level, hz } = heard();
    steady = level > 0.05 && Math.abs(hz - 440) < 40 ? steady + 1 : 0;
    return steady >= 20;
}, 'the tone comes out as it went in');
// Behind the volume, before the output's limiter: when the two differ, something gets past the graph.
const behind = listen.context.createAnalyser();
behind.fftSize = mix.fftSize;
listen.of('a').gain.connect(behind);
const own = () => {
    behind.getFloatTimeDomainData(wave);
    return Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
};
pass(300);
const full = heard().level, ownFull = own();
listen.setVolume('a', 0.5);
pass(500);
const half = heard().level, ownHalf = own();
step(`     output ${full.toFixed(4)} -> ${half.toFixed(4)}, behind the volume ${ownFull.toFixed(4)} -> ${ownHalf.toFixed(4)}`);
near(ownHalf / ownFull, 0.5, 0.05, 'half the volume halves it');
near(half / full, 0.5, 0.15, 'at half the volume it is half as loud');
listen.setDeaf(true);
until(() => heard().level < 0.001, 'with the sound off it is silent');
listen.setDeaf(false);
step('ok   talking to one');

a.mesh.talkTo('all');
hears(c, a, 'now c hears a too');
until(() => b.sees(a).talk === 'all' && c.sees(a).talk === 'all', 'and both are told');
b.mesh.setVoice(voiceB.track);
b.mesh.talkTo('a');
hears(a, b, 'a hears b at the same time');
step('ok   talking to everyone, both ways');

// ---- muting -----------------------------------------------------------------------

a.mesh.setOpen(false);
until(() => !b.sees(a).open, 'b is told that a is muted');
silent(b, a, 'and hears nothing');
hears(a, b, 'a still hears b');
a.mesh.setOpen(true);
hears(b, a, 'unmuted, a is heard again');
a.mesh.setGate(false);
silent(b, a, 'without a voice nothing goes out');
check(b.sees(a).open, 'which is not being muted');
a.mesh.setGate(true);
hears(b, a, 'and with one it does');
a.mesh.setDeaf(true);
until(() => b.sees(a).deaf, 'b is told that a hears nobody');
a.mesh.setDeaf(false);
a.mesh.setGain(2);
until(() => b.sees(a).gain === 2, 'and how much a needs turning up');
step('ok   muting');

// ---- writing and a file -------------------------------------------------------------

const texts = (one) => one.log.messages.filter((m) => !m.mine).map((m) => `${m.name}${m.all ? ' to all' : ''}: ${m.text}`);
const note = a.mesh.write('all', ' supper is ready ');
until(() => !note.waiting.length, 'the message has arrived at both');
eq([texts(b), texts(c)], [['Ash to all: supper is ready'], ['Ash to all: supper is ready']], 'as it was written');
b.mesh.write('a', 'coming');
until(() => texts(a).length === 1, 'an answer');
eq([texts(a), texts(c).length], [['Birch: coming'], 1], 'to one alone');

const size = 700001;
const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 8)) & 255);
const sent = a.mesh.files.offer('b', new File([bytes], 'list?.txt'));
check(sent, 'a file is offered');
until(() => b.log.files.size === 1, 'b is asked');
const offered = Array.from(b.log.files.values())[0];
eq([offered.name, offered.size, offered.state], ['list_.txt', size, 'offered'], 'its name is one that can be kept');
pass(200);
eq(offered.at, 0, 'nothing moves before b says so');
const parts = [];
let closed = 0, thrown = 0;
const writer = {
    write: async (part) => { parts.push(part.slice()); },
    close: async () => { closed++; },
    abort: async () => { thrown++; },
};
check(b.mesh.files.accept(offered.key, writer), 'b takes it');
until(() => sent.state === 'done' && offered.state === 'done', 'it arrives');
const whole = new Uint8Array(size);
let at = 0;
for (const part of parts) { whole.set(part, at); at += part.length; }
check(at === size && whole.every((v, i) => v === bytes[i]), 'byte for byte');
eq([closed, thrown], [1, 0], 'and is closed once');
const second = a.mesh.files.offer('b', new File([bytes], 'again.txt'));
until(() => b.log.files.size === 2, 'another');
b.mesh.files.stop(Array.from(b.log.files.keys())[1]);
until(() => second.state === 'gone', 'can be turned down');
step('ok   writing and files');

// ---- breaks ---------------------------------------------------------------------------

a.mesh.links.cutAll();
check(!a.sees(b).linked && a.sees(b).connected, 'without the link the sound goes on');
until(() => a.sees(b).linked && b.sees(a).linked, 'and the link comes back');

let was = b.sees(a).peer.session;
a.sees(b).peer.pc.close();
const late = b.mesh.write('a', 'are you there');
until(() => b.sees(a).peer.session !== was && joined(a, b), 'a connection that ended is made anew');
hears(b, a, 'and a, who never stopped talking, is heard again');
until(() => !late.waiting.length, 'what was written meanwhile arrives');
eq(texts(a).filter((t) => t.endsWith('are you there')).length, 1, 'once');

was = b.sees(a).peer.session;
b.sees(a).peer.pc.close();
until(() => b.sees(a).peer.session !== was && joined(a, b), 'the same when the other end broke');
hears(b, a, 'with the sound');

// Again and again, before the new one is settled, as on a bad network.
for (const end of [b, a, b, b]) {
    was = b.sees(a).peer.session;
    end.sees(end === b ? a : b).peer.pc.close();
    until(() => b.sees(a).peer.session !== was && b.sees(a).peer.pc.connectionState !== 'closed', 'a new one is begun');
}
until(() => joined(a, b), 'and the last one holds');
hears(b, a, 'with the sound');

b.mesh.renew();
until(() => joined(a, b, c) && a.sees(b).linked && b.sees(c).linked, 'after sleep, or on another network, all is well again');
hears(b, a, 'with the sound');
hears(a, b, 'both ways');
step('ok   breaks');

crash(b);
until(() => a.sees(b).away, 'somebody who fell silent is shown as away');
eq(a.log.left, [], 'and not yet as gone');
const again = person('b', { name: 'Birch' });
finish(again.mesh.join(), 'b starts anew');
until(() => joined(a, again, c) && !a.sees(again).away, 'and is connected as before');
hears(again, a, 'a, who talks to everyone, is heard at once');
check(!again.sees(a).voice && a.sees(again).talk === '', 'the new b talks to nobody yet');
step('ok   a new start');

// ---- leaving ----------------------------------------------------------------------------

c.mesh.leave();
until(() => !a.sees(c) && !again.sees(c), 'who leaves is gone at once');
eq(a.log.left, ['c'], 'and said so');
pass(1000);
check(!a.sees(c), 'and does not come back by an old announcement');
check(!c.sees(a) || !c.sees(a).connected, 'c is connected to nobody');
finish(c.mesh.join(), 'c joins again');
until(() => joined(a, again, c), 'and is there again');

a.mesh.talkTo('c');
hears(c, a, 'a talks to c');
c.mesh.leave();
until(() => a.mesh.target === '', 'when the one we talk to leaves, the talk is over');

crash(c);
crash(again);
until(() => !a.mesh.people.size, 'who does not come back is forgotten');
a.mesh.close();
check(!a.mesh.discovery.ear && !a.mesh.links.server && !a.mesh.timer, 'nothing stays open');
step('ok   leaving');

voiceA.oscillator.stop();
voiceB.oscillator.stop();
context.close();
console.log('test_mesh: passed');
