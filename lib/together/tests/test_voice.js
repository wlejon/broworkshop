// Three people at a table and their voices: nobody is heard before they switch their
// microphone on, near is louder than far, far is still to be heard, and who goes is gone.
// The devices are made up and silent; the words that set it up go from hand to hand here.
// @realtime
import { Voice } from '/lib/together/voice.js';

audioDevices([{ kind: 'audiooutput', id: 'out', name: 'Speakers', isDefault: true }, { kind: 'audioinput', id: 'mic', name: 'Microphone', isDefault: true, tone: 880, gain: 0.25 }]);
const until = (what, f, s = 20) => { const end = Date.now() + s * 1000; while (!f()) { if (Date.now() > end) { assert(false, what); return; } advanceTime(10); wallSleep(10); } };
const pass = (ms) => { for (let t = 0; t < ms; t += 10) { advanceTime(10); wallSleep(10); } };

const rooms = [];
const roomAt = (seat) => {
    const room = { seat, onpass() {}, ongone() {}, pass(to, m) { const text = JSON.stringify(m); rooms.forEach((r, i) => { if (r && i !== seat && (to === null || to === i)) queueMicrotask(() => r.onpass(seat, JSON.parse(text))); }); } };
    rooms[seat] = room;
    return room;
};
const trouble = [], sit = (seat) => new Voice(roomAt(seat), { trouble: (w) => trouble.push(w) });
const [a, b, c] = [sit(0), sit(1), sit(2)];
const linked = (v, n) => v.people.size === n && [...v.people.values()].every((p) => p.peer.connected);
until('everybody is joined to everybody', () => [a, b, c].every((v) => linked(v, 2)));
assert(!a.mic && !b.mic && !c.mic, 'no microphone is opened by itself');

// How loud `v` hears somebody: where their way ends, as they are and over the line.
const ears = new Map(), d = new Float32Array(2048);
const rms = (node) => {
    if (!ears.has(node)) { const e = node.context.createAnalyser(); node.connect(e); ears.set(node, e); }
    ears.get(node).getFloatTimeDomainData(d);
    return Math.sqrt(d.reduce((e, x) => e + x * x, 0) / d.length);
};
const loud = (v, seat) => { const w = v.ways.get(seat); return w ? Math.hypot(rms(w.near), rms(w.line)) : 0; };
loud(b, 0); pass(400);
assert(loud(b, 0) < 1e-4, 'nobody is heard: ' + loud(b, 0));

// (A steady tone is what the gate and the filter take for the room, so both are off.)
a.mic = a.make(); a.mic.setGated(false); a.mic.echo = false;
let open = null;
a.setMic(true).then((v) => { open = v; });
until('the microphone opens', () => open !== null);
assert(open && a.open(0), 'it is open: ' + trouble.join());
a.mic.track.applyConstraints({ noiseSuppression: false });
until('the others see it on, and speaking', () => b.open(0) && b.speaks(0) && c.speaks(0));
assert(!a.open(1) && !b.speaks(2), 'and nobody else’s');
until('and hear it', () => loud(b, 0) > 0.01 && loud(c, 0) > 0.01);
b.place(0, { far: 0, side: 0 }); pass(1200);
const near = loud(b, 0);
b.place(0, { far: 1 }); pass(1200);
const far = loud(b, 0);
assert(far < near * 0.8 && far > near * 0.25 && rms(b.ways.get(0).near) < near / 50, `far is softer and still there: ${near.toFixed(4)} near, ${far.toFixed(4)} far`);

assert(Math.abs(loud(c, 0) - near) < near * 0.2, 'and only for the one they are far from');

a.setMic(false);
until('switched off it is silent', () => loud(b, 0) < 1e-4 && loud(c, 0) < 1e-4);
until('and shown so', () => !b.open(0) && !b.speaks(0));
assert(a.mic.state === 'off', 'and the microphone is closed');

a.setMic(true);
until('on again', () => b.speaks(0));
a.close(); rooms[0] = null; for (const r of [rooms[1], rooms[2]]) r.ongone(0);
until('who goes is gone', () => !b.ways.has(0) && b.people.size === 1 && !b.speaks(0));
const again = sit(0);
until('and joined again when they come back', () => linked(again, 2) && linked(b, 2) && linked(c, 2));
assert(!new Voice({ seat: 0 }).with, 'alone at one computer there is nobody to talk to');
for (const v of [again, b, c]) v.close();
console.log(`PASS voice: near ${near.toFixed(3)}, far ${far.toFixed(3)}`);
