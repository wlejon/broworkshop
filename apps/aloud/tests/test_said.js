// The service's rules and the shaping of the sound, without a model.
// Run: scripts/validate.sh --tests apps/aloud
import { check, eq, waitFor, done } from '/lib/kit/test.js';
import { Said, longest } from '/app/said.js';
import { Level, Pace } from '/app/sound.js';

const told = [], spoke = [];
let listeners = 1, speaking = 0, most = 0, runaway = 0;
const said = new Said({
    voices: ['a', 'b', 'c', 'd'], moods: ['glad', 'surprised', 'worried'], own: { halo: 'd' }, given: { old: 'gone' }, listeners: () => listeners, tell: (m) => told.push(JSON.parse(JSON.stringify({ ...m, samples: undefined }))),
    async speak(text, voice, mood, seed, onSound) {
        most = Math.max(most, ++speaking);
        spoke.push([text, voice, seed, mood]);
        const endless = runaway > 0 && runaway--;
        for (let i = 0; i < (endless ? 100000 : 3); i++) { await null; if (!onSound(new Float32Array(2400), 24000)) break; }
        speaking--;
    },
});
const state = (id) => said.all.find((o) => o.id === id).state;
const refuses = (what) => { try { said.add(what); return false; } catch { return true; } };

const one = said.add({ from: 'brass', text: 'The tests\n have passed.', kind: 'done' }), two = said.add({ from: 'bronze', text: 'And these.' });
eq([one.id, one.waiting, two.waiting], [1, 1, 2]);
waitFor(() => state(2) === 'whole', 'both are said');
eq([most, spoke.map((s) => s[0]), spoke.map((s) => s[1])], [1, ['Brass here. The tests have passed.', 'Bronze here. And these.'], ['a', 'b']], 'one at a time, in order, each in a voice of its own');
check(refuses({ from: 'x', text: '' }) && refuses({ text: 'hello' }) && refuses({ from: 'x', text: 'a'.repeat(601) }) && refuses({ from: 'x', text: 'a', kind: 'loud' }), 'what cannot be said is refused');
eq([spoke[0][3], spoke[1][3]], [{ glad: 0.7 }, {}], 'what is done is said gladly');
check(refuses({ from: 'x', text: 'a', mood: 'bored' }) && refuses({ from: 'x', text: 'a', mood: { glad: 9 } }), 'a mood there is, and not too much of it');

listeners = 0;
const three = said.add({ from: 'brass', text: 'Is anybody there?' });
eq([three.listeners, state(3), spoke.length], [0, 'missed', 2], 'with nobody listening nothing is made');
listeners = 1;
said.again(3);
waitFor(() => state(3) === 'whole', 'and it can be asked for later');
eq(spoke[2][1], 'a', 'in the same voice');

runaway = 1;
said.add({ from: 'brass', text: 'Short.' });
waitFor(() => state(4) === 'whole', 'a take that does not end is stopped and made anew');
eq(spoke.slice(-2).map((s) => s[2]), [1, 2]);
runaway = 2;
said.add({ from: 'brass', text: 'Short.' });
waitFor(() => state(5) === 'failed', 'twice, and it is given up');
said.setVoice('brass', 'c');
eq(said.voiceOf('brass'), 'c');

said.setFeeling(0.5);
said.add({ from: 'halo', text: 'Halo has a question.', mood: { surprised: 1, glad: 0.4 } });
waitFor(() => state(6) === 'whole', 'said');
eq(spoke.at(-1), ['Halo has a question.', 'd', 1, { surprised: 0.5, glad: 0.2 }], 'its own voice, its name once, and half the feeling');
said.add({ from: 'Halo', text: 'And that is all.', mood: 'glad' });
waitFor(() => state(7) === 'whole', 'said');
eq([spoke.at(-1)[0], spoke.at(-1)[1], Object.keys(said.given).filter((g) => /halo/i.test(g)).length], ['Halo here. And that is all.', 'd', 1], 'the same one, however it is written');

const tone = (level, seconds, hz = 220) => Float32Array.from({ length: seconds * 24000 }, (_, i) => level * Math.sin(2 * Math.PI * hz * i / 24000));
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
for (const level of [0.05, 0.6]) check(Math.abs(rms(new Level().push(tone(level, 1), 1)) - 0.1) < 0.01, 'quiet and loud voices come out alike');
check(peak(new Level().push(tone(0.6, 1), 0.1)) <= 0.1001, 'and never above the ceiling');
for (const speed of [0.8, 1.5]) {
    const pace = new Pace(speed), x = tone(0.5, 2), out = [];
    for (let i = 0; i < x.length; i += 5000) out.push(...pace.push(x.subarray(i, i + 5000)));
    out.push(...pace.push(new Float32Array(0), true));
    check(Math.abs(out.length / 24000 - 2 / speed) < 0.08, 'speed ' + speed + ' takes ' + out.length / 24000 + ' s');
    let turns = 0;
    const from = 4800, to = 24000;
    for (let i = from; i < to; i++) if (out[i - 1] < 0 && out[i] >= 0) turns++;
    check(Math.abs(turns / ((to - from) / 24000) - 220) < 8, 'at the same pitch: ' + turns / ((to - from) / 24000));
}
done();
