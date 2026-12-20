// A sitting with the keeper of a valley that a server has, played from a
// list: what is said, where one stands and what one looks at as one says it.
// After each it waits till all is done, takes pictures, and goes on.
//   BRO_SCRIPT_SETTLE_MS=4000000 bro-headless --no-gpu --grant net,files demos/valley demos/valley/tests/sitting.js -- world ws://127.0.0.1:8790 <out dir> <lines.json>
// Each line: { say, voice?: a .wav of it said aloud, sent in its place, from: [x, z], at: [x, z], after?: s waited before its views, views?: [{ name, from: [x, up, z], at: [x, y, z], fov?, hour? }] }, places
// beside the stream's middle where `z` is, if x is written as "+6" or "-2".
import { loadHills } from "/app/world/hills.js";
import { REACH, createLand } from "/app/world/land.js";
import { joinWorld } from "/app/net/far.js";
import { unpackSound } from "/app/net/wire.js";

const { argv } = bro.app, fs = require('fs'), k = argv.findIndex((a) => a.startsWith('ws://')), [url, out, file] = argv.slice(k);
fs.mkdirSync(out, { recursive: true });
await loadHills(REACH);
const page = await joinWorld(url), land = createLand(page.course), t0 = Date.now(), soon = (ms) => new Promise((yes) => setTimeout(yes, ms));
const note = (...a) => console.log('SITTING', ((Date.now() - t0) / 1000).toFixed(1), ...a);
const x = (v, z) => (typeof v === 'string' ? land.middle(z) + Number(v) : v), ground = (px, pz) => Math.max(0, land.landAt(px, pz));
/** The sound in a 16 kHz mono 16 bit .wav, floats: what comes after its `data`. */
const pcmOf = (path) => { const b = fs.readFileSync(path); let at = 12; while (String.fromCharCode(...b.subarray(at, at + 4)) !== 'data') at += 8 + new DataView(b.buffer, b.byteOffset + at + 4, 4).getUint32(0, true); return unpackSound(b.subarray(at + 8)); };
let idle = false, voices = 0;
page.onVoice = (pcm, rate) => note(`       (aloud, ${(pcm.length / rate).toFixed(1)} s)`, ++voices);
page.onHear = (m) => {
    if (m.heard) note('HEARD', m.heard);
    if (m.says) note('SAYS', m.says);
    else if (m.doing) note('      ', m.doing);
    if (m.idle) idle = true;
};
page.onTrouble = (e) => note('TROUBLE', e.message);
for (const [i, { say, from, at, voice, after = 0, views = [] }] of JSON.parse(fs.readFileSync(file, 'utf8')).entries()) {
    const [fx, fz] = [x(from[0], from[1]), from[1]], [ax, az] = [x(at[0], at[1]), at[1]];
    page.here({ at: [fx, fz], yaw: Math.atan2(ax - fx, fz - az), gaze: [ax, ground(ax, az), az] });
    await soon(400);
    note('SAID', say);
    idle = false;
    const began = Date.now();
    if (voice) page.speak(pcmOf(voice)); else page.say(say);
    while (!idle) await soon(100);
    note(`DONE in ${((Date.now() - began) / 1000).toFixed(1)} s; there are ${Object.values(page.things).map((t) => t.name).join(', ') || 'no things'}`);
    await soon(1000 * after);
    const all = [{ name: 'here', from: [from[0], 1.6, from[1]], at: [at[0], 0.8, at[1]] }, ...views];
    for (const { name, from: [a, up, c], at: [d, y, f], fov = 55, hour } of all) {
        const [ex, tx] = [x(a, c), x(d, f)], day = Math.floor(page.world.time / 86400) * 86400;
        // (At another hour than it is, what has lamps has them as they would be then.)
        const dark = hour > 20.5 || hour < 5, things = Object.fromEntries(Object.entries(page.world.things).map(([id, me]) => [id, me.light === undefined ? me : { ...me, light: dark ? Math.max(1, me.light) : 0 }]));
        try {
            const { width, height, parts: [data] } = await page.ask({ see: { eye: [ex, ground(ex, c) + up, c], target: [tx, ground(tx, f) + y, f], fov, width: 960, height: 540, ...(hour === undefined ? {} : { world: { time: day + hour * 3600, things } }) } });
            bro.image.encodeJpegFile(`${out}/${i + 1}_${name}.jpg`, data, width, height, 4, 88);
        } catch (e) { note('no picture', name, e.message); }
    }
}
page.close();
process.exit(0);
