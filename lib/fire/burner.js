// burner.js — a round gas burner for a fire's gas (gas.js), the case fires
// are measured on, and the arguments the tools that run it take:
// `name=value`, an upper-case name being one of gas.bk's @knobs.

/** The tools' options from their arguments, over `defaults`; and the knobs among them. */
export function parseArgs(args, defaults = {}) {
    // (Wood's gases leave it at about 740 K.)
    const opts = { kW: 50, D: 0.3, cell: 0.02, s: 12, fuelHeat: 0.45, ...defaults }, knobs = {};
    for (const a of args ?? []) {
        const [k, v] = a.split('=');
        if (/^[A-Z_]+$/.test(k)) knobs[k] = Number(v);
        else opts[k] = Number.isNaN(Number(v)) ? v : Number(v);
    }
    return { opts, knobs };
}

/** A burner `D` m across giving `kW`, its disk tiled with small sources, its fuel let out at `fuelHeat`. */
export function burnerSources(gas, { kW, D, fuelHeat }) {
    const sources = [], cell = gas.cell, fuel = kW * 1000 / gas.HEAT, step = 1.5 * cell;
    for (let x = -D / 2; x <= D / 2 + 1e-6; x += step) {
        for (let z = -D / 2; z <= D / 2 + 1e-6; z += step) {
            if (x * x + z * z <= (D / 2) ** 2) sources.push({ at: [x, 0.5 * cell, z], r: step, heat: fuelHeat });
        }
    }
    for (const s of sources) s.fuel = fuel / sources.length;
    return sources;
}
