// chrono.js — a beast's motion over time as one image to judge it by, headless:
//
//   bro-headless --grant files demos/menagerie demos/menagerie/chrono.js -- <id> [<id2>]
//       [--pace=<m/s>[,<m/s>]] [--set=<gait>.<key>=<value>,...] [--b=<gait>.<key>=<value>,...]
//       [--cycles=2] [--title=<text>] [--out=<file.png>] [--ramp=<from>:<to>:<s>] [--dump=<curve>]
//
// <id> is a KINDS id in main.js (cow, hind, stag, horse, bear, leopard, hare,
// ...; an unknown one lists them). It goes at --pace (m/s, default 5) and is
// recorded over --cycles whole cycles of its gait at 240 samples a second by
// bro.chrono.recorder, then drawn by bro.chrono.render (docs/chrono-api.js; how
// to read the image: bro's docs/chrono.md). Two takes compared: a second id
// (each drawn to its own size), two paces (--pace=4,6), or --b, the same beast
// with its gaits changed as given (--set changes the first take's). Writes
// <out> (default <the app's cache folder>/chrono/<ids>.png; the path is
// printed), the same facts as text beside it (.txt), and the runs (.runs.json).
// --ramp=<from>:<to>:<s> eases its pace from one to the other over s seconds,
// recorded throughout (its changes of gait: --ramp=1:8:4).
// --dump=<text> logs every curve whose name holds it, a sample a line (--dump=bob).
import { Beast, bodyOf } from "/lib/nature/beast.js";

const fs = require('fs');
const args = bro.app.argv, opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ids = args.filter((a) => !a.startsWith('-'));
const ramp = opt('ramp')?.split(':').map(Number);
const paces = (opt('pace') ?? '5').split(',').map(Number), cycles = Number(opt('cycles') ?? 2), dt = 1 / 240;
const sets = (s) => Object.fromEntries((s ?? '').split(',').filter(Boolean).map((kv) => { const [k, v] = kv.split('='); return [k, Number(v)]; }));
for (let i = 0; i < 4000 && !globalThis.herd?.ready; i++) { wallSleep(10); advanceTime(16); }
const { herd } = globalThis, { scene, land } = herd;
globalThis.herdHeld = true;

function take(id, name, set, pace) {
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
    // Legs named by side and place, fore (F), middle (M), hind (H); a body on
    // one pair (a biped) has just L and R.
    const pair = kind.frame.legs.length === 2, ORDER = ['LF', 'RF', 'LM', 'RM', 'LH', 'RH', 'L', 'R'];
    const legs = kind.frame.legs.map((l, i) => ({
        name: `${l.side > 0 ? 'L' : 'R'}${pair ? '' : l.fore ? 'F' : l.mid ? 'M' : 'H'}`, foot: i, far: l.side < 0,
        chain: [l.fore ? 'chest' : 'pelvis', ...bones.filter((n) => n.startsWith(`leg${i}.`))],
    })).sort((a, c) => ORDER.indexOf(a.name) - ORDER.indexOf(c.name));
    const spine = ['pelvis', 'loin', 'chest', 'neck0', 'neck1', 'neck2', 'head'].filter((n) => bones.includes(n));
    const tail = bones.filter((n) => /^tail\d+$/.test(n));
    const rec = bro.chrono.recorder(b.creature, { name, legs, chains: tail.length ? [spine, ['pelvis', ...tail]] : [spine] });
    // Up to speed, then from where a cycle begins.
    Object.assign(b, { going: ramp ? ramp[0] : pace });
    for (let i = 0; i < 960; i++) b.step(dt);
    let last = b.creature.cycle;
    for (let g = 0; g < 2400; g++) { b.step(dt); const c = b.creature.cycle; if (c < last) break; last = c; }
    let wraps = 0;
    last = b.creature.cycle;
    // --ramp=<from>:<to>:<s>: its pace eased from one to the other over s seconds
    // (through its gaits' changes), recorded throughout, rather than whole cycles.
    for (let k = 0; ramp ? k * dt <= ramp[2] : wraps < cycles && k < 10 / dt; k++) {
        if (ramp) b.going = ramp[0] + (ramp[1] - ramp[0]) * Math.min(1, k * dt / ramp[2]);
        rec.sample(k * dt);
        b.step(dt);
        const c = b.creature.cycle; if (c < last) wraps++; last = c;
    }
    b.node.destroy();
    kind.frame.gaits = JSON.parse(kept);
    return rec.run();
}

const id = ids[0] ?? 'horse', [p0, p1] = paces;
const second = ids[1] ? take(ids[1], 'Y', sets(opt('set')), p1 ?? p0)
    : opt('b') ? take(id, 'Y', sets(opt('b')), p1 ?? p0)
    : p1 !== undefined ? take(id, 'Y', sets(opt('set')), p1) : null;
const runs = [take(id, second ? 'X' : id, sets(opt('set')), p0)];
if (second) runs.push(second);
const title = opt('title') ?? (ids[1] ? `${id} (X) and ${ids[1]} (Y) at ${paces.join(' and ')} m/s`
    : opt('b') ? `${id} at ${paces.join(' and ')} m/s: X as it is, Y with ${opt('b')}`
    : p1 !== undefined ? `${id} at ${p0} m/s (X) and ${p1} m/s (Y)` : ramp ? `${id} going from ${ramp[0]} to ${ramp[1]} m/s over ${ramp[2]} s` : `${id} at ${p0} m/s`);
const out = opt('out') ?? `${bro.app.cacheDir}/chrono/${[...ids, ...paces].join('_') || 'horse'}.png`;
fs.mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true });
const r = bro.chrono.render({ title, runs }, { path: out, ownSize: !!ids[1] });
fs.writeFileSync(out.replace(/\.png$/, '.txt'), r.text + '\n');
fs.writeFileSync(out.replace(/\.png$/, '.runs.json'), JSON.stringify(runs));
console.log(`chrono: wrote ${out}\n${r.text}`);
// --dump=<text>: every curve whose name holds it, sample by sample, to the log.
if (opt('dump')) for (const run of runs) for (const [name, c] of Object.entries(run.curves)) {
    if (!name.includes(opt('dump'))) continue;
    console.log(`chrono: ${run.name} ${name} (${c.unit}), t v per line\n${c.values.map(([t, v]) => `${t.toFixed(4)} ${v.toFixed(3)}`).join('\n')}`);
}
