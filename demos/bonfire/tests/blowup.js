// blowup.js — where the burner's gas (gas.js) first goes wrong: each tenth
// of a second from `from`, its fastest face and its densest and thinnest
// cells, with where they are:
//   bro-headless demos/bonfire demos/bonfire/tests/blowup.js -- [from=3] [s=4] [meter.js's arguments]
import { createGas } from "/lib/fire/gas.js";
import { parseArgs, burnerSources } from "/lib/fire/burner.js";

const { opts, knobs } = parseArgs(globalThis.scriptArgs, { from: 3, s: 4 });
const gas = await createGas({ cell: opts.cell, knobs });
const sources = burnerSources(gas, opts);
const [NX, NY] = gas.size;
const where = (i) => { const x = i % NX, y = Math.floor(i / NX) % NY, z = Math.floor(i / (NX * NY)); return `[${x},${y},${z}]`; };
let t = 0;
while (t < opts.s) {
    gas.step(1 / 60, sources); t += 1 / 60;
    if (t < opts.from || Math.round(t * 60) % Number(opts.every ?? 6)) continue;
    const [big, mean] = gas.miss();
    console.log(`t ${t.toFixed(2)}: the pressure misses by ${big.toExponential(2)} /s at most, ${mean.toExponential(2)} in the mean`);
    const v = gas.readVel(), g = gas.readGas();
    let fast = 0, fi = 0, cold = Infinity, ci = 0, hot = -Infinity, hi = 0, bad = -1;
    for (let i = 0; i < v.length / 4; i++) {
        const s = Math.hypot(v[4 * i], v[4 * i + 1], v[4 * i + 2]);
        if (!(s === s) && bad < 0) bad = i;
        if (s > fast) { fast = s; fi = i; }
        if (g[4 * i] < cold) { cold = g[4 * i]; ci = i; }
        if (g[4 * i] > hot) { hot = g[4 * i]; hi = i; }
    }
    console.log(`t ${t.toFixed(2)}: fastest ${fast.toFixed(2)} m/s at ${where(fi)}, coldest ${(1000 * cold).toFixed(0)} K over the air at ${where(ci)}, hottest ${(1000 * hot).toFixed(0)} at ${where(hi)}${bad >= 0 ? `, first NaN at ${where(bad)}` : ''}`);
    if (bad >= 0) break;
}
