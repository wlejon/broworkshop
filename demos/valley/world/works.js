// works.js — how what has an engine runs: its revs, its gears and what it pulls
// with, by the numbers it was made with (make/engine.js). Who drives it goes by
// them (wheels.js, self.js), and it is heard by them (sounds/machines.js).

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Where in its revs, 0 to 1, an engine by its fuel pulls best, and how much of that it has at its idle and at its most. */
const PULLS = { petrol: [0.62, 0.5, 0.85], diesel: [0.4, 0.75, 0.6], steam: [0, 1, 0.35], electric: [0, 1, 0.45], jet: [1, 0.15, 1] };
/** s its revs take to rise and to fall, and the gear is out between two. */
const RISES = 0.16, FALLS = 0.45, SHIFTS = 0.26;
/** How much of its gearing is felt (the valley's speeds are low ones for its engines), and the most its wheels hold, m/s². */
const FELT = 0.55, HOLDS = 7.5;

/** What of its best pull `engine` has at `rpm`, 0 to 1. */
export function pullAt({ fuel, idle, redline }, rpm) {
    const [best, low, high] = PULLS[fuel], x = clamp((rpm - idle) / (redline - idle), 0, 1.1);
    return x < best ? low + (1 - low) * Math.sin(Math.PI / 2 * x / best) : 1 - (1 - high) * ((x - best) / Math.max(0.01, 1 - best)) ** 2;
}
/** The newton metres of its best pull. */
export const torqueOf = ({ fuel, power, idle, redline }) => { const [best] = PULLS[fuel], at = Math.max(0.35, best); return 1000 * power / ((idle + at * (redline - idle)) * Math.PI / 30) * 0.85; };

/** How fast it goes at its most revs in each gear, the last at `fast`, m/s. */
export const gearsOf = ({ gears = 1 }, fast) => Array.from({ length: gears }, (_, i) => fast * (gears === 1 ? 1 : 0.23 + 0.77 * (i / (gears - 1)) ** 1.15));

/**
 * The engine of `works` runs on `dt` s, going `v` m/s with `gas` 0 to 1 and
 * made to go `fast` m/s at the most. `run` is how it runs, and is changed:
 * { rpm, gear (from 1; 0 backward), load 0 to 1, out: s its gear is still out, shifted }.
 * Returns what it pulls with, m/s², less what the air holds it back by.
 */
export function runs(works, run, dt, { v, gas, fast, back = false }) {
    const { engine, mass = 1200 } = works, { idle, redline } = engine, tops = gearsOf(works, fast), most = 0.94 * redline, at = Math.abs(v);
    run.gear = back ? 0 : clamp(run.gear || 1, 1, tops.length);
    run.out = Math.max(0, (run.out ?? 0) - dt);
    run.since = (run.since ?? 9) + dt;
    run.shifted = 0;
    const revs = (g) => most * at / tops[Math.max(0, g - 1)];
    if (!back && !run.out && tops.length > 1) {
        // (Gently gone, it changes early; and down again only well below where it would change up.)
        const up = (0.42 + 0.5 * gas) * redline, down = (0.2 + 0.3 * gas) * redline;
        const to = run.gear < tops.length && revs(run.gear) > up && run.since > 0.5 ? run.gear + 1 : run.gear > 1 && revs(run.gear - 1) < Math.min(down, 0.8 * up) && run.since > 0.35 ? run.gear - 1 : run.gear;
        if (to !== run.gear) Object.assign(run, { shifted: to - run.gear, gear: to, out: SHIFTS, since: 0 });
    }
    // Its revs are its wheels', but for a clutch that slips as it draws away.
    const slips = engine.fuel === 'steam' || engine.fuel === 'electric' ? 0 : idle + gas * 0.36 * (redline - idle), to = run.out ? Math.max(idle, revs(run.gear)) : Math.max(slips * (revs(run.gear) < slips ? 1 : 0), idle, revs(run.gear));
    run.rpm = (run.rpm ?? idle) + (clamp(to, idle, redline) - (run.rpm ?? idle)) * Math.min(1, dt / (to > (run.rpm ?? idle) ? RISES : FALLS * (run.out ? 0.5 : 1)));
    run.load = (run.load ?? 0) + ((run.out ? 0 : gas) - (run.load ?? 0)) * Math.min(1, 9 * dt);
    const pulls = (g, rpm) => Math.min(HOLDS, FELT * torqueOf(engine) * pullAt(engine, rpm) * (most * Math.PI / 30) / tops[Math.max(0, g - 1)] / mass);
    // (What the air holds it back by is such that it goes as fast as it was made to, and no faster.)
    return (run.out ? 0.15 : 1) * gas * pulls(run.gear, run.rpm) - pulls(tops.length, most) * (at / fast) ** 2 * Math.sign(v);
}

/** The engine of what flies on it: its revs go by the gas alone, with what its propeller weighs. */
export function spins({ engine }, run, dt, gas) {
    const to = engine.idle + (engine.redline - engine.idle) * clamp(gas, 0, 1) ** 0.8, now = run.rpm ?? engine.idle;
    run.rpm = now + (to - now) * Math.min(1, dt / (engine.fuel === 'jet' ? 2.2 : 0.7));
    run.load = (run.load ?? 0) + (gas - (run.load ?? 0)) * Math.min(1, 4 * dt);
    run.gear = 1;
}

/**
 * The same of one that others drive, or that goes by itself: told only by how
 * it goes, `v` m/s, and whether it is in the `air`. Once it stands it runs on
 * for a few seconds, and is then still: `run.on` 0 to 1.
 */
export function followed(works, run, dt, { v, air, fast = 24 }) {
    const was = run.was ?? v, draws = (v - was) / Math.max(dt, 1e-3);
    run.was = v;
    run.draws = (run.draws ?? 0) + (draws - (run.draws ?? 0)) * Math.min(1, 5 * dt);
    run.still = Math.abs(v) > 0.3 || air ? 0 : (run.still ?? 9) + dt;
    if (run.still > 5) return;
    const gas = clamp(0.25 * Math.sqrt(Math.abs(v) / fast) + 0.35 * run.draws, 0, 1);
    if (works.flies) spins(works, run, dt, air ? 0.75 + 0.1 * run.draws : 0.2 + gas); else runs(works, run, dt, { v, gas, fast, back: v < -0.1 });
}
