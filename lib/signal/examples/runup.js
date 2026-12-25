// lib/signal/examples/runup.js — a machine that speeds up, made up: imbalance once
// a turn and twice, a gear 5.4 times, a housing that rings at 130 Hz as the gear passes
// it, mains hum, noise, and a pickup with one pulse a turn.
//
//   const m = runup();  orders(m.x, { rate: m.rate, turning: pulses(m.tacho, { rate: m.rate }) }).text;

import { Random } from '/lib/frame/random.js';

/** { x (g), tacho (V), rate, speed (turns a second at each sample) }. */
export function runup({ rate = 4096, seconds = 20, from = 10, to = 45, gear = 5.4, rings = 130, noise = 0.3, seed = 7 } = {}) {
    const n = Math.round(rate * seconds), x = new Float64Array(n), tacho = new Float64Array(n), speed = new Float64Array(n), r = new Random(seed), wave = (a, turns, p = 0) => a * Math.sin(2 * Math.PI * turns + p);
    let turns = 0;
    for (let i = 0; i < n; i++) {
        const s = i / n, f = from + (to - from) * s * s * (3 - 2 * s), swell = 1 + 3 / (1 + ((gear * f - rings) / 8) ** 2);
        speed[i] = f; if (i) turns += (f + speed[i - 1]) / (2 * rate);
        x[i] = wave(0.5, turns) + wave(0.2, 2 * turns, 1) + wave(0.3 * swell, gear * turns, 2) + 0.1 * Math.sin((2 * Math.PI * 50 * i) / rate) + noise * r.normal();
        tacho[i] = (turns % 1 < 0.05 ? 5 : 0) + 0.05 * r.normal();
    }
    return { x, tacho, rate, speed, gear, rings };
}
