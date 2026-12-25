// train.js — wheels in a row, each driving the next: how each is turned when any one of them is, and what is in the way of what.
//
//   import { train } from '/lib/clockwork/train.js';
//   const T = train([{ name: 'barrel', at: [0, 6.3], wheel: W1 }, { name: 'centre', at: [0, 0], pinion: P1, wheel: W2 }, ...]);
//   T.angles('escape', a).barrel        // tooth lies to leaf all the way back
//   T.rate('escape', 'barrel')          // turns of the first for one of the second, + if the same way
//
// Each stage's `wheel` drives the next one's `pinion` (teeth.js). They must lie as far apart as their
// pitch circles say: a stage that does not is told by how much. `turning` is which way the first goes, +1
// anticlockwise. With `discs` ([{ stage, r, z: [from, to] }]) `clashes` lists what runs into what.
import { meshed, apart } from './teeth.js';

export function train(stages, { turning = -1 } = {}) {
    const links = stages.slice(1).map((b, i) => { const a = stages[i], dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], d = Math.hypot(dx, dy), want = apart(a.wheel, b.pinion); if (Math.abs(d - want) > 1e-3 * want) throw new Error(`train: ${a.name} and ${b.name} are ${d.toFixed(3)} apart and mesh at ${want.toFixed(3)}`); if (Math.abs(a.wheel.m / b.pinion.m - 1) > 1e-6) throw new Error(`train: ${a.name}'s teeth and ${b.name}'s leaves are of different size (module ${a.wheel.m}, ${b.pinion.m})`); return { a: a.wheel, b: b.pinion, way: Math.atan2(dy, dx), turning: i % 2 ? -turning : turning }; });
    const of = (name) => { const i = stages.findIndex((s) => s.name === name); if (i < 0) throw new Error(`train: no '${name}'; there are ${stages.map((s) => s.name).join(', ')}`); return i; };
    const on = (l, x) => meshed(l.a, x, l.b, l.way, l.turning), zero = links.map((l) => on(l, 0)), k = links.map((l) => -l.a.n / l.b.n);
    return {
        stages, angles(name, angle) { const at = of(name), out = { [name]: angle }; let x = angle; for (let i = at; i < links.length; i++) out[stages[i + 1].name] = x = zero[i] + k[i] * x; x = angle; for (let i = at - 1; i >= 0; i--) out[stages[i].name] = x = (x - zero[i]) / k[i]; return out; },
        rate(a, b) { let r = 1; const i = of(a), j = of(b); for (let q = Math.min(i, j); q < Math.max(i, j); q++) r *= k[q]; return i > j ? r : 1 / r; },
        clashes(discs) { const out = []; discs.forEach((p, i) => discs.slice(i + 1).forEach((q) => { if (p.stage === q.stage || p.z[1] <= q.z[0] || q.z[1] <= p.z[0] || p.with === q.stage || q.with === p.stage) return; const A = p.at ?? stages[of(p.stage)].at, B = q.at ?? stages[of(q.stage)].at, d = Math.hypot(A[0] - B[0], A[1] - B[1]); if (d < p.r + q.r) out.push(`${p.stage} (${p.what ?? 'disc'}) and ${q.stage} (${q.what ?? 'disc'}) by ${(p.r + q.r - d).toFixed(2)}`); })); return out; },
    };
}
