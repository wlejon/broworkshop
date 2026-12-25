// Talk between two machines at home: each runs this, one as `one`, the other as
// `two`, and they go through it together, kept in step by Talk's own messages.
// Microphones and outputs are made up and silent, and announcements go to ports of
// their own, so that nobody who has Talk open sees these two.
// Run: apps/talk/tests/pair.sh one|two

import { check, eq, text, q, clickOn, setValue, shot } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import settings from '/app/settings.js';
import { until, pass } from './home.js';

const fs = require('fs'), os = require('os'), path = require('path'), crypt = require('crypto');
const [END, PART] = scriptArgs, one = END === 'one';
const WHO = { one: { id: 'pair-b-one', name: 'Ash' }, two: { id: 'pair-a-two', name: 'Birch' } };   // the lower id calls: two calls one
const me = WHO[END], other = WHO[one ? 'two' : 'one'];
const { mesh, mic } = app;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-pair-'));
const began = Date.now();
const say = (what) => console.log(`PAIR ${((Date.now() - began) / 1000).toFixed(1)} s  ${what}`);

audioDevices([{ kind: 'audiooutput', id: 'speakers', name: 'Speakers', isDefault: true }, { kind: 'audioinput', id: 'mic', name: 'Microphone', isDefault: true, tone: one ? 440 : 660, gain: 0.25 }]);
Object.assign(settings, { quiet: false, echo: false, key: '' });   // a steady tone is what the gate takes for the room
mic.gated = mic.echo = false;
mesh.id = me.id;
mesh.discovery.port = 48910;
mesh.discovery.renew();

const them = () => mesh.people.get(other.id);
const linked = () => !!them() && them().linked && them().connected && !them().away;
const took = (what, fn) => { const t = Date.now(); fn(); say(`${what}: ${Date.now() - t} ms`); };
const came = (words) => Array.from(document.querySelectorAll('.item:not(.mine) .body')).filter((e) => e.textContent === words).length;
const write = (words) => { setValue('#words', words); clickOn('#send'); eq(q('#words').value, '', 'the words are sent'); };
const arrived = () => !Array.from(document.querySelectorAll('.item.mine .head')).some((e) => /waiting for/.test(e.textContent));
/** Both are here before either goes on. */
const meet = (where) => { until(linked, `${other.name} for "${where}"`, 90); write(`at ${where}`); until(() => came(`at ${where}`) && arrived(), `both at "${where}"`, 90); };
const join = () => { setValue('#name', me.name); clickOn('#join'); until(() => mesh.joined, 'joining'); };
const hears = (what) => until(() => them() && them().loud > 0.02, what, 40);
const talk = () => clickOn(`.person[data-id="${other.id}"] .talk`);

// ---- files: the pickers of the system are stood in for ----
const hash = (bytes) => crypt.createHash('sha256').update(bytes).digest('hex');
const made = (size, from) => { const b = new Uint8Array(size); let x = from; for (let i = 0; i < size; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; b[i] = x >>> 16; } return b; };
window.showSaveFilePicker = async ({ suggestedName }) => ({
    async createWritable() {
        const to = path.join(dir, suggestedName), fd = fs.openSync(to, 'w');
        return { write: async (b) => { fs.writeSync(fd, b); }, close: async () => fs.closeSync(fd), abort: async () => { fs.closeSync(fd); fs.unlinkSync(to); } };
    },
});
const SIZE = 24e6 + 1;
const fileOf = (name) => Array.from(mesh.files.all.values()).findLast((f) => f.name === name);
const give = (name, seed) => check(mesh.files.offer(other.id, new File([made(SIZE, seed)], name)), `${name} is offered`);
const button = (name, words) => Array.from(document.querySelectorAll('.item .file')).find((e) => e.textContent.includes(name) && Array.from(e.querySelectorAll('button')).some((b) => !b.hidden && b.textContent === words))?.querySelector('button.main');
const save = (name, words = 'Save') => { until(() => button(name, words), `"${words}" at ${name}`); button(name, words).click(); };
const whole = (name, seed) => { until(() => fileOf(name).state === 'done', `${name} is there`, 120); const got = fs.readFileSync(path.join(dir, name)); eq([got.length, hash(got)], [SIZE, hash(made(SIZE, seed))], `${name}, byte for byte`); };

if (PART === '2') {   // `one`, whose program was killed, starts anew
    join();
    took('back after the program was killed', () => until(linked, 'connected again', 60));
    until(() => them().talk === 'you', `${other.name} still talks to us`);
    hears('and is heard at once');
    eq(them().voice, null, 'our own microphone stays closed');
    meet('a new start');
    clickOn('#leave');
    until(() => !q('#hello').hidden, 'the question again');
    pass(6000);
    join();
    took('joined again after leaving', () => until(linked, 'connected', 60));
    meet('the end');
    until(() => !them(), `${other.name} leaves`, 30);
    mesh.close(); pass(500);
    say('all done');
    process.exit(0);
}

// ---- finding each other ----
if (one) { join(); took('the other one came', () => until(linked, `${other.name} comes`, 900)); } else {
    until(() => Array.from(document.querySelectorAll('.there span')).some((e) => e.textContent === other.name), `${other.name} is seen before joining`, 900);
    shot('pair-hello'); say('sees the other one before joining');
    join();
    took('connected after Join', () => until(linked, 'connected', 60));
}
eq(them().name, other.name);
meet('the start');

// ---- text ----
write(`from ${me.name}: supper at 7? ü 漢 🙂`);
until(() => came(`from ${other.name}: supper at 7? ü 漢 🙂`) === 1, 'text');
meet('text');

// ---- sound ----
talk();
until(() => text('#sign-title') === 'Microphone live' && mic.track, 'the microphone is live');
mic.track.applyConstraints({ noiseSuppression: false });   // a hum is what it takes out
hears('the other one is heard');
say(`hears ${other.name}: ${them().loud.toFixed(3)}`);
shot('pair-talking');
meet('sound');

// ---- a file each way, at the same time ----
give(`${END}.bin`, one ? 1 : 2);
const theirs = `${one ? 'two' : 'one'}.bin`, seed = one ? 2 : 1;
took(`${SIZE / 1e6 | 0} MB each way`, () => { save(theirs); whole(theirs, seed); until(() => fileOf(`${END}.bin`).state === 'done', 'ours is there too', 120); });
meet('files');

// ---- the line drops, five ways ----
if (one) mesh.links.cutAll();
meet('the link was cut'); hears('sound after the link was cut');
for (const end of ['one', 'two']) {
    if (end === END) { them().peer.pc.close(); pass(300); }
    took(`the connection was ended by ${end}`, () => { pass(1000); until(linked, 'connected again', 60); hears('sound again'); });
    meet(`the connection of ${end}`);
}
// In the middle of a file.
if (one) give('broken.bin', 3); else {
    save('broken.bin'); until(() => fileOf('broken.bin').at > 2e6, 'some of it');
    const at = fileOf('broken.bin').at; check(at < SIZE, 'not all of it'); them().peer.pc.close();
    until(() => fileOf('broken.bin').state === 'stopped', 'it stopped'); say(`broken off at ${(at / 1e6).toFixed(1)} MB`); shot('pair-broken');
    until(linked, 'connected again', 60); save('broken.bin', 'Try again'); whole('broken.bin', 3);
}
meet('a broken file');
// All sockets anew, as after a sleep or with a new address.
if (!one) mesh.renew();
meet('new sockets'); hears('sound with new sockets');
// Not a word for 25 seconds: the program of `one` stands still, as with the cable out.
if (one) {
    require('child_process').spawn('sh', ['-c', `kill -STOP ${process.pid}; sleep 25; kill -CONT ${process.pid}`], { stdio: 'ignore' });
    const t = Date.now(); let last = t, gap = 0;
    until(() => { const n = Date.now(); gap = Math.max(gap, n - last); last = n; return gap > 20000; }, 'standing still', 60);
    say(`stood still for ${(gap / 1000).toFixed(0)} s`);
} else {
    until(() => them() && them().away, 'the silent one is shown as away', 60); say('the silent one is shown as away'); shot('pair-away');
    write('written into the silence');
}
took('after the silence', () => until(linked, 'connected again', 90));
if (one) until(() => came('written into the silence'), 'what was written meanwhile');
meet('after the silence'); eq(came('written into the silence'), one ? 1 : 0, 'once'); hears('sound after the silence');
meet('before the end of one');

// ---- a program that is killed ----
if (one) { say('kills itself'); pass(500); process.kill(process.pid, 'SIGKILL'); }
const { boot } = them();
until(() => them() && them().away, 'the killed one is shown as away', 60); say('the killed one is shown as away');
until(() => them() && them().boot !== boot && linked(), 'and comes back', 120);
meet('a new start');
until(() => !them(), 'leaving is seen'); say('leaving is seen');
until(() => !mesh.target, 'and ends the talk'); eq(text('#sign-title'), 'Microphone off');
until(linked, 'and is there again', 60);
meet('the end');
shot('pair-end');
clickOn('#leave'); pass(1000);
mesh.close(); pass(500);
say('all done');
process.exit(0);
