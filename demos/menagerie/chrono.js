// chrono.js — a beast's motion over time as one image to judge it by, headless:
//
//   bro-headless --grant files demos/menagerie demos/menagerie/chrono.js -- <id> [<id2>]
//       [--pace=<m/s>[,<m/s>]] [--set=<gait>.<key>=<value>,...] [--b=<gait>.<key>=<value>,...]
//       [--cycles=2] [--title=<text>] [--out=<file.png>] [--ramp=<from>:<to>:<s>] [--dump=<curve>] [--why=<t0>:<t1>] [--parts] [--strobe]
//
// --strobe also draws the motion as the body itself at true scale, no numbers
// (bro.chrono.strobe), to <out>.strobe.png: the image to see a motion by. Hand
// it alone to a fresh reader and have them describe it in plain words.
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
// recorded throughout (its changes of gait: --ramp=1:8:4); --hold=<s> records
// that many seconds more at the last pace.
// --dump=<text> logs every curve whose name holds it, a sample a line (--dump=bob).
// --why=<t0>:<t1> logs, sample by sample over that window, the vertical
// acceleration each height curve makes (bob, dipped, hip, ...) beside the
// body's, to find which part of the rig a spike comes from.
// --parts logs each spine segment's rise and slope, pelvis to head, and how its
// rise goes with the withers' height, to find which part makes a head's bob.
import { Beast, bodyOf } from "/lib/nature/beast.js";

const fs = require('fs');
const args = bro.app.argv, opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ids = args.filter((a) => !a.startsWith('-'));
const ramp = opt('ramp')?.split(':').map(Number), hold = Number(opt('hold') ?? 0), turnAt = opt('turn')?.split(':').map(Number);
const paces = (opt('pace') ?? '5').split(',').map(Number), cycles = Number(opt('cycles') ?? 2), dt = 1 / 240;
// (A value of several numbers joined by ';' is a list: --b=trot.stride=0.8;0.2.)
const sets = (s) => Object.fromEntries((s ?? '').split(',').filter(Boolean).map((kv) => { const [k, v] = kv.split('='); return [k, v.includes(';') ? v.split(';').map(Number) : Number(v)]; }));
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
        // (Its toe: as far below its foot's bone as that is high, and ahead of it by 0.45 of that.)
        toe: ((h) => [0, -h, 0.45 * h])(kind.frame.bones.find((x) => x[0] === `leg${i}.3`)[1][1]),
    })).sort((a, c) => ORDER.indexOf(a.name) - ORDER.indexOf(c.name));
    const spine = ['pelvis', 'loin', 'chest', 'neck0', 'neck1', 'neck2', 'head'].filter((n) => bones.includes(n));
    const tail = bones.filter((n) => /^tail\d*$/.test(n));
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
    for (let k = 0; ramp ? k * dt <= ramp[2] + hold : wraps < cycles && k < 10 / dt; k++) {
        if (ramp) b.going = ramp[0] + (ramp[1] - ramp[0]) * Math.min(1, k * dt / ramp[2]);
        // --turn=<rate>[:<from s>]: told to turn (the rig's own measure, + left) from then on.
        if (turnAt) b.turn = k * dt >= (turnAt[1] ?? 0) ? turnAt[0] : 0;
        rec.sample(k * dt);
        b.step(dt);
        const c = b.creature.cycle; if (c < last) wraps++; last = c;
    }
    b.node.destroy();
    kind.frame.gaits = JSON.parse(kept);
    return Object.assign(rec.run(), { spine, tail });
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
// --strobe: also the body itself at true scale with no numbers (bro.chrono.strobe),
// beside it as <out>.strobe.png; the whole take when --ramp.
if (args.includes('--strobe')) {
    const sp = out.replace(/\.png$/, '.strobe.png');
    bro.chrono.strobe({ title, runs }, { path: sp, whole: !!ramp });
    console.log(`chrono: wrote ${sp}`);
}
console.log(`chrono: wrote ${out}\n${r.text}`);
// --dump=<text>: every curve whose name holds it, sample by sample, to the log.
if (opt('dump')) for (const run of runs) for (const [name, c] of Object.entries(run.curves)) {
    if (!name.includes(opt('dump'))) continue;
    console.log(`chrono: ${run.name} ${name} (${c.unit}), t v per line\n${c.values.map(([t, v]) => `${t.toFixed(4)} ${v.toFixed(3)}`).join('\n')}`);
}
// --why=<t0>:<t1>: which part of the body makes an acceleration. Each height
// curve's (cm) own vertical acceleration in g, its second difference, a sample
// a row from t0 to t1 s, beside the body's: a spike in the body's column shows
// in the column of the part that makes it (bob, dipped, ...).
if (opt('why')) {
    const [w0, w1] = opt('why').split(':').map(Number);
    for (const run of runs) {
        const cols = Object.entries(run.curves).filter(([, c]) => c.unit === 'cm');
        const body = Object.entries(run.curves).find(([n]) => n.endsWith('vertical acceleration'));
        const rows = [];
        const ref = cols[0][1].values;
        for (let j = 1; j + 1 < ref.length; j++) {
            const t = ref[j][0];
            if (t < w0 || t > w1) continue;
            const dt = (ref[j + 1][0] - ref[j - 1][0]) / 2;
            const g = cols.map(([, c]) => (c.values[j + 1][1] - 2 * c.values[j][1] + c.values[j - 1][1]) / 100 / (dt * dt) / 9.80665);
            const b = body?.[1].values.find(([tb]) => Math.abs(tb - t) < dt / 2)?.[1];
            rows.push(`${t.toFixed(4)} ${b === undefined ? '-' : b.toFixed(2)} ${g.map((x) => x.toFixed(2)).join(' ')}`);
        }
        console.log(`chrono: ${run.name}, acceleration (g) each height makes, t then: ${body ? body[0] : '-'} | ${cols.map(([n]) => n).join(' | ')}\n${rows.join('\n')}`);
    }
}
// --parts: what each segment of the spine, pelvis to head, adds to the height
// of the next: its rise (cm) and its slope (deg, nose up) over the take, and
// how its rise goes with the withers' height (r: +1 together, -1 against).
// The rises from chest to head add up to "head above withers".
if (args.includes('--parts')) for (const run of runs) {
    const withers = run.curves['withers height above standing']?.values.map(([, v]) => v);
    const corr = (a, c) => {
        const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mc = c.reduce((s, x) => s + x, 0) / n;
        let sac = 0, saa = 0, scc = 0;
        for (let i = 0; i < n; i++) { sac += (a[i] - ma) * (c[i] - mc); saa += (a[i] - ma) ** 2; scc += (c[i] - mc) ** 2; }
        return saa && scc ? sac / Math.sqrt(saa * scc) : 0;
    };
    const range = (v) => { const lo = Math.min(...v), hi = Math.max(...v); return `${lo.toFixed(2)} .. ${hi.toFixed(2)} (swing ${(hi - lo).toFixed(2)})`; };
    const lines = run.spine.slice(1).map((to, k) => {
        const rise = run.frames.map((f) => 100 * (f.segs[k][3] - f.segs[k][1]));
        const slope = run.frames.map((f) => Math.atan2(f.segs[k][3] - f.segs[k][1], f.segs[k][2] - f.segs[k][0]) * 180 / Math.PI);
        return `  ${run.spine[k]} -> ${to}: rise ${range(rise)} cm, slope ${range(slope)} deg${withers ? `, r with withers ${corr(rise, withers).toFixed(2)}` : ''}`;
    });
    console.log(`chrono: ${run.name}, the spine's segments, pelvis to head\n${lines.join('\n')}`);
    // Its tail's, root to tip: each bone's slope (deg below level as it trails out behind, - above).
    if (run.tail.length) {
        const chain = ['pelvis', ...run.tail], base = run.spine.length - 1;
        const tl = chain.slice(1).map((to, k) => {
            const slope = run.frames.map((f) => { const s = f.segs[base + k]; return Math.atan2(s[1] - s[3], Math.abs(s[2] - s[0])) * 180 / Math.PI; });
            return `  ${chain[k]} -> ${to}: down ${range(slope)} deg`;
        });
        console.log(`chrono: ${run.name}, its tail's segments, root to tip\n${tl.join('\n')}`);
    }
}
