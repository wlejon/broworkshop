// sources.js — whether the gas (lib/fire/gas.js) burns what its sources
// give: `n` sticks' worth of sources, each a `len` m stretch `r` m round
// leaning in to a point as a teepee's do (or lying flat, flat=1), cut into
// `segs` segments, giving `kW` among them alight (heat=1) or not, and
// how much heat the gas gives against what they give, every second.
//   bro-headless demos/bonfire demos/bonfire/tests/sources.js -- [kW=50] [n=7] [len=0.5] [r=0.012] [segs=6] [heat=1] [flat=0] [s=6] [ball=0]
import { createGas } from "/lib/fire/gas.js";

const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const num = (k, d) => Number(args[k] ?? d);
const kW = num('kW', 50), n = num('n', 7), len = num('len', 0.5), r = num('r', 0.012), segs = num('segs', 6), heat = num('heat', 1), flat = num('flat', 0), s = num('s', 6), ball = num('ball', 0);
const gas = await createGas({});
const sources = [];
for (let k = 0; k < n; k++) {
    const a = 2 * Math.PI * k / n, lean = flat ? Math.PI / 2 - 0.05 : 0.33;
    // (Its foot out on a ring, leaning in and up.)
    const dir = [-Math.cos(a) * Math.sin(lean), Math.cos(lean), -Math.sin(a) * Math.sin(lean)];
    const foot = [Math.cos(a) * len * Math.sin(lean), r, Math.sin(a) * len * Math.sin(lean)];
    for (let i = 0; i < segs; i++) {
        const t = (i + 0.5) / segs * len, half = len / segs / 2;
        sources.push({
            at: [foot[0] + dir[0] * t, foot[1] + dir[1] * t, foot[2] + dir[2] * t], r: r + 0.5 * gas.cell,
            ...(ball ? {} : { along: dir.map((c) => c * half) }), fuel: kW * 1000 / 15e6 / (n * segs), heat, pale: 0,
        });
    }
}
// (uneven=1: steps as headless frames come, short and long by turns.)
const uneven = num('uneven', 0);
for (let t = 0, next = 1, i = 0; t < s; i++) {
    const dt = uneven ? (i % 2 ? 0.0007 : 0.016) : 1 / 60;
    t += dt;
    gas.step(dt, sources, [0, 0]);
    if (t >= next) {
        next++;
        const m = gas.meter(), total = m.heat.reduce((a, b) => a + b, 0), left = m.fuel.reduce((a, b) => a + b, 0);
        console.log(`${t.toFixed(0).padStart(2)} s: the gas gives ${(total / 1000).toFixed(1)} kW of the ${kW} its sources give (${(total / kW / 10).toFixed(0)} %), fuel in it ${(left * 1000).toFixed(2)} g`);
    }
}
