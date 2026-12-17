// chrono.js — a beast's motion over time as one image to judge it by, headless:
//
//   bro-headless demos/menagerie demos/menagerie/chrono.js -- <id> [<id2>] [--pace=<m/s>]
//       [--set=<gait>.<key>=<value>,...] [--b=<gait>.<key>=<value>,...] [--cycles=2]
//       [--title=<text>] [--out=<file.png>]
//
// <id> is a KINDS id in main.js. It goes at --pace (m/s, default 5) and is
// recorded over --cycles whole cycles of its gait at 240 samples a second by
// bro.chrono.recorder, then drawn by bro.chrono.render (docs/chrono-api.js; how
// to read the image: bro's docs/chrono.md). Two takes compared: a second id
// (each drawn to its own size), or --b, the same beast with its gaits changed
// as given (--set changes the first take's). Writes <out> (default the app's
// cache folder's chrono/<id>.png), the same facts as text beside it (.txt),
// and the runs as data (.runs.json).
import { Beast, bodyOf } from "/lib/nature/beast.js";

const fs = require('fs');
const args = bro.app.argv, opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ids = args.filter((a) => !a.startsWith('-'));
const pace = Number(opt('pace') ?? 5), cycles = Number(opt('cycles') ?? 2), dt = 1 / 240;
const sets = (s) => Object.fromEntries((s ?? '').split(',').filter(Boolean).map((kv) => { const [k, v] = kv.split('='); return [k, Number(v)]; }));
for (let i = 0; i < 4000 && !globalThis.herd?.ready; i++) { wallSleep(10); advanceTime(16); }
const { herd } = globalThis, { scene, land } = herd;
globalThis.herdHeld = true;

function take(id, name, set) {
    const kind = herd.KINDS.find((k) => k.id === id);
    if (!kind) throw new RangeError(`chrono: no kind ${id} (${herd.KINDS.map((k) => k.id).join(', ')})`);
    // A gait's settings changed by name, over its frame's own (restored after).
    const kept = JSON.stringify(kind.frame.gaits);
    for (const [k, v] of Object.entries(set)) {
        const [gait, key] = k.split('.');
        (kind.frame.gaits[gait] ??= {})[key] = v;
    }
    const opts = kind.opts();
    const body = bodyOf(scene, kind.frame, kind.parts(), { ...opts, hair: null, coat: () => [0.55, 0.52, 0.5, 0] }, [[1, Infinity]]);
    const b = new Beast(scene, { name: `chrono-${id}`, ...body, flesh: false }, kind.frame, land, 0, 0, { yaw: 0, height: 0 });
    Object.assign(b, { going: 0, turn: 0, down: 0, look: 0 });
    for (let i = 0; i < 90; i++) b.step(1 / 30);
    b.put(0, 0);
    const bones = kind.frame.bones.map((x) => x[0]);
    const legs = kind.frame.legs.map((l, i) => ({
        name: `${l.side > 0 ? 'L' : 'R'}${l.fore ? 'F' : 'H'}`, foot: i, far: l.side < 0,
        chain: [l.fore ? 'chest' : 'pelvis', ...bones.filter((n) => n.startsWith(`leg${i}.`))],
    })).sort((a, c) => ['LF', 'RF', 'LH', 'RH'].indexOf(a.name) - ['LF', 'RF', 'LH', 'RH'].indexOf(c.name));
    const spine = ['pelvis', 'loin', 'chest', 'neck0', 'neck1', 'neck2', 'head'].filter((n) => bones.includes(n));
    const tail = bones.filter((n) => /^tail\d+$/.test(n));
    const rec = bro.chrono.recorder(b.creature, { name, legs, chains: tail.length ? [spine, ['pelvis', ...tail]] : [spine] });
    // Up to speed, then from where a cycle begins.
    Object.assign(b, { going: pace });
    for (let i = 0; i < 960; i++) b.step(dt);
    let last = b.creature.cycle;
    for (let g = 0; g < 2400; g++) { b.step(dt); const c = b.creature.cycle; if (c < last) break; last = c; }
    let wraps = 0;
    last = b.creature.cycle;
    for (let k = 0; wraps < cycles && k < 10 / dt; k++) {
        rec.sample(k * dt);
        b.step(dt);
        const c = b.creature.cycle; if (c < last) wraps++; last = c;
    }
    b.node.destroy();
    kind.frame.gaits = JSON.parse(kept);
    return rec.run();
}

const second = ids[1] ? take(ids[1], 'Y', sets(opt('set'))) : opt('b') ? take(ids[0], 'Y', sets(opt('b'))) : null;
const runs = [take(ids[0] ?? 'horse', second ? 'X' : ids[0] ?? 'horse', sets(opt('set')))];
if (second) runs.push(second);
const title = opt('title') ?? `${ids[0] ?? 'horse'}${ids[1] ? ` (X) and ${ids[1]} (Y)` : opt('b') ? `: X as it is, Y with ${opt('b')}` : ''} at ${pace} m/s`;
const out = opt('out') ?? `${bro.app.cacheDir}/chrono/${ids.join('_') || 'horse'}.png`;
fs.mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true });
const r = bro.chrono.render({ title, runs }, { path: out, ownSize: !!ids[1] });
fs.writeFileSync(out.replace(/\.png$/, '.txt'), r.text + '\n');
fs.writeFileSync(out.replace(/\.png$/, '.runs.json'), JSON.stringify(runs));
console.log(`chrono: wrote ${out}\n${r.text}`);
