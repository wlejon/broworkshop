// meter.js — the gas (lib/fire/gas.js) burning a round burner, measured
// against what burners are measured to do: the flame's height (Heskestad),
// how fast it puffs (Cetegen and Ahmed), the heat and speed up its middle
// (McCaffrey), and the share of its heat it radiates.
//   bro-headless demos/bonfire demos/bonfire/tests/meter.js -- [kW=50] [D=0.3] [cell=0.02] [s=12] [fuelHeat=0.9] [KNOB=value ...]
import { createGas } from "/lib/fire/gas.js";
import { meterReport } from "/lib/fire/meter.js";
import { parseArgs, burnerSources } from "/lib/fire/burner.js";

const { opts, knobs } = parseArgs(globalThis.scriptArgs);
const gas = await createGas({ cell: opts.cell, knobs });
const sources = burnerSources(gas, opts);

const dt = 1 / 60, warm = 3, samples = [];
const t0 = Date.now();
for (let t = 0; t < opts.s; t += dt) {
    gas.step(dt, sources, [0, 0]);
    if (t >= warm) samples.push(gas.meter());
}
const ms = (Date.now() - t0) / (opts.s / dt);
console.log(`knobs ${JSON.stringify(knobs)}, fuel let out at ${(290 + 1000 * opts.fuelHeat).toFixed(0)} K`);
console.log(meterReport(samples, { ...opts, dt }));
console.log(`(${ms.toFixed(1)} ms of wall time a 1/60 s step, with the meter)`);
