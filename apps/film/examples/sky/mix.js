// mix.js — a colour between two, all three #rrggbb, so that it can be mixed again.
import { hex } from '/lib/film/ease.js';

export function mix(a, b, u) {
    if (u <= 0) return a;
    if (u >= 1) return b;
    const x = hex(a), y = hex(b);
    return `#${[0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * u).toString(16).padStart(2, '0')).join('')}`;
}
