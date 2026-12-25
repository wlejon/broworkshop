// lib/signal/examples/room.js — a room kept warm by a heater of 3 kW: a model
// found from three days of switching it, and from that a PI controller and a
// predictive one, which knows when the day begins and warms the room before it.
//
//   const r = room();  r.text;  r.figure();  r.identified.figure();

import { identify } from '/lib/signal/identify.js';
import { say } from '/lib/signal/common.js';
import { simulate } from '/lib/signal/loop.js';
import { panel, stack } from '/lib/signal/plots.js';
import { tunePid } from '/lib/signal/pid.js';
import { Predictive } from '/lib/signal/state.js';
import { Random } from '/lib/frame/random.js';

/** Heat held by the air with the furniture, and by the walls (kJ/K); what passes from one to the other, by the windows and through the walls (kW/K). */
export const ROOM = { air: 500, walls: 10000, between: 0.15, windows: 0.03, through: 0.06 };
const HOUR = 3600;

/** The room for simulate: states are the temperatures of air and walls, the input is kW of heat. */
export function plant({ air, walls, between, windows, through } = ROOM, { outside = () => 5, sun = () => 0, x0 = [17, 14] } = {}) {
    return { x0, output: (x) => x[0], slope(t, x, u, dx) { const o = outside(t), q = between * (x[0] - x[1]); dx[0] = (u[0] + sun(t) - q - windows * (x[0] - o)) / air; dx[1] = (q - through * (x[1] - o)) / walls; } };
}

const day = (t) => (t / HOUR) % 24;
/** 20 degrees from 6 to 22, else 17. */
export const wanted = (t) => (day(t) >= 6 && day(t) < 22 ? 20 : 17);

export function room({ dt = 300, days = 2, most = 3, seed = 5 } = {}) {
    const random = new Random(seed), noise = () => 0.02 * random.normal(), on = Array.from({ length: 80 }, () => (random.uniform() < 0.45 ? most : 0));
    // Three days of heat switched on or off by lot, each hour.
    const trial = simulate({ plant: plant(ROOM, { x0: [19, 16.5] }), controller: { step: (r, y, t) => on[Math.floor(t / HOUR)] }, reference: 0, end: 72 * HOUR, dt, noise }), seen = trial.y[0].map((v) => v + noise()), identified = identify(trial.u[0], seen, { dt, most: 3, delay: 1 }), model = identified.best, u0 = model.offset.u[0], y0 = model.offset.y[0], G = model.system;
    // The model is of what lies above the levels of the trial, and so are the controllers.
    const about = (c) => ({ step: (r, y, t) => u0 + c.step(r - y0, y - y0, t) }), low = -u0, high = most - u0;
    const tuned = tunePid(G, { kind: 'PI', step: 3, overshoot: 0.05, sensitivity: 1.5, low, high, dt, end: 24 * HOUR }), predictive = new Predictive({ plant: G, dt, horizon: 36, moves: 6, output: 1, move: 0.02, low, high, W: 1e-4, V: 4e-4 }), ahead = { step: (r, y, t) => predictive.step((k) => wanted(t + k * dt) - y0, y) };
    const weather = { outside: (t) => 3 + 4 * Math.cos((2 * Math.PI * (day(t) - 15)) / 24), sun: (t) => 0.8 * Math.max(0, Math.sin((Math.PI * (day(t) - 9)) / 7)) * (day(t) > 9 && day(t) < 16 ? 1 : 0) };
    const go = (controller) => {
        const r = simulate({ plant: plant(ROOM, weather), controller: about(controller), reference: wanted, end: days * 24 * HOUR, dt, low: 0, high: most, noise }), y = r.y[0];
        let cold = 0, warm = 0, heat = 0;
        for (let k = 0; k < y.length; k++) { const e = wanted(r.t[k]) - y[k]; if (wanted(r.t[k]) === 20 && e > 0) cold += (e * dt) / HOUR; warm = Math.max(warm, wanted(r.t[k]) === 20 ? -e : 0); heat += (r.u[0][k] * dt) / HOUR; }
        return { ...r, cold, over: warm, heat };
    };
    const runs = { 'PI': go(tuned.controller()), 'PI, integral let run': go(tuned.controller({ track: 1e12 })), 'predictive': go(ahead) }, say3 = (r) => `${say(r.cold)} degree hours too cold in ${days} days, at most ${say(r.over, 2)} too warm, ${say(r.heat)} kWh`;
    return {
        identified, tuned, runs,
        text: `${identified.text} The PI controller: ${say3(runs.PI)}. Were its integral not held at the heater's limit: ${say3(runs['PI, integral let run'])}. The predictive one, which sees the morning come: ${say3(runs.predictive)}.`,
        figure(options) {
            const hours = (r) => r.t.map((t) => t / HOUR), first = runs.PI;
            return stack([
                panel([...Object.entries(runs).map(([name, r]) => ({ name, x: hours(r), y: r.y[0] })), { name: 'wanted', x: hours(first), y: first.r[0] }], { x: 'Time (hours)', y: 'Temperature (°C)', title: 'A room kept warm' }),
                panel(Object.entries(runs).map(([name, r]) => ({ name, x: hours(r), y: r.u[0] })), { x: 'Time (hours)', y: 'Heat (kW)' }),
            ], options);
        },
    };
}
