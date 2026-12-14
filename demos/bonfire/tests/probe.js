// probe.js — the gas's fuel book: what went in against what burnt, what is held, and what soot it made.
//   bro-headless demos/bonfire demos/bonfire/tests/probe.js -- [meter.js's arguments]
import { createGas } from "/lib/fire/gas.js";
import { parseArgs, burnerSources } from "/lib/fire/burner.js";

const { opts, knobs } = parseArgs(globalThis.scriptArgs, { s: 6 });
const gas = await createGas({ cell: opts.cell, knobs });
const sources = burnerSources(gas, opts), given = opts.kW * 1000 / gas.HEAT;
let t = 0, burnt = 0;
const sum = (a) => a.reduce((x, y) => x + y, 0);
while (t < opts.s) {
    gas.step(1 / 60, sources); t += 1 / 60;
    const m = gas.meter();
    burnt += sum(m.heat) / gas.HEAT / 60;   // (as burning now, over the step)
    if (Math.round(t * 60) % 30 === 0) {
        const held = sum(m.fuel), soot = sum(m.soot);
        console.log(`t ${t.toFixed(1)}: in ${(given * t * 1000).toFixed(1)} g = burnt ${(burnt * 1000).toFixed(1)} + held ${(held * 1000).toFixed(1)} + soot ${(soot * 1000).toFixed(2)} (+ left the grid) -> ${(100 * (burnt + held + soot) / (given * t)).toFixed(0)} %`);
    }
}
