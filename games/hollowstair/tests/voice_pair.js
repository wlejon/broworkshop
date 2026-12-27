// Voices between two machines: each runs this at the same time and says whether it hears
// the other, how soon, and how steadily. Microphones and outputs are made up and silent.
//   bro-headless --no-gpu --grant declared games/hollowstair games/hollowstair/tests/voice_pair.js -- <table>:<port> <name> <hz>
// @realtime
import { join } from '/lib/together/room.js';
import { Talk } from '/lib/together/talk.js';
import { game } from '/app/rules.js';

const [where, name, hz] = scriptArgs.slice(-3), [host, port] = where.split(':'), began = Date.now();
const say = (words) => console.log(`PAIR ${name} ${((Date.now() - began) / 1000).toFixed(1)} s  ${words}`);
audioDevices([{ kind: 'audiooutput', id: 'out', name: 'Speakers', isDefault: true }, { kind: 'audioinput', id: 'mic', name: 'Microphone', isDefault: true, tone: +hz, gain: 0.25 }]);

let room = null, failed = '';
join(game, { host, port: +port, name, onclose: (why) => { failed = why; } }).then((r) => { room = r; }, (e) => { failed = e.message; });
const pass = (ms) => { for (const end = Date.now() + ms; Date.now() < end && !failed;) { wallSleep(8); advanceTime(8); if (room) room.frame(0); } };
const until = (what, f, s) => { const end = Date.now() + s * 1000; while (!f() && !failed && Date.now() < end) pass(20); assert(f(), what + (failed ? ': ' + failed : '')); return f(); };

until('sits down', () => room, 20);
const said = [], pointed = [], talk = new Talk(room, { onpoint: (seat, p) => pointed.push(p.id), note: (w) => said.push(w) }), { voice } = talk;
voice.mic = voice.make(); voice.mic.setGated(false); voice.mic.echo = false;      // (a steady tone is no voice)
voice.setMic(true);
until('the microphone opens', () => voice.on && voice.mic.track, 10);
voice.mic.track.applyConstraints({ noiseSuppression: false });
const other = () => [...voice.people].find(([, p]) => p.peer.connected);
until('somebody else is there and joined to us', other, 900);
const [seat, them] = other();
say(`joined to ${room.who[seat]}`);

// How loud their tone comes, twenty times a second, for twenty seconds.
const ears = new Map(), d = new Float32Array(2048);
const loud = () => { const w = voice.ways.get(seat); if (!w) return 0; if (!ears.has(w)) { const e = w.context.createAnalyser(); w.near.connect(e); ears.set(w, e); } ears.get(w).getFloatTimeDomainData(d); return Math.sqrt(d.reduce((n, x) => n + x * x, 0) / d.length); };
until('their tone is heard', () => loud() > 0.01, 20);
say('heard');
const heard = [];
for (let i = 0; i < 400; i++) { pass(50); heard.push(loud()); if (i === 100) { talk.point({ id: 7 }); talk.bar.children[1].click(); } }
const sorted = [...heard].sort((a, b) => a - b), mid = sorted[200], gaps = heard.filter((v) => v < mid / 2).length;
assert(mid > 0.01 && gaps < 20, `steady: ${mid.toFixed(3)}, ${gaps} of ${heard.length} looks too quiet`);
assert(pointed.includes(7), 'their pointing comes');
let rows = null; them.peer.pc.getStats().then((r) => { rows = [...r.values()]; }); until('the numbers', () => rows, 5);
const inn = rows.find((r) => r.type === 'inbound-rtp' && r.kind === 'audio') || {}, way = rows.find((r) => r.type === 'candidate-pair' && r.nominated) || {};
say(`steady at ${mid.toFixed(3)}, ${gaps} gaps in ${heard.length} looks, lost ${inn.packetsLost} of ${inn.packetsReceived}, waits ${((inn.jitterBufferDelay / inn.jitterBufferEmittedCount) * 1000 || 0).toFixed(0)} ms, there and back ${((way.currentRoundTripTime || 0) * 1000).toFixed(1)} ms, trouble: ${said.join('; ') || 'none'}, diverged ${room.stats().diverged}`);
pass(4000);
talk.close(); room.close();
