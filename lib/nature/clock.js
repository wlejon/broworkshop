// clock.js — the hour as it goes: what a place's day (day.js, or its own) is
// turned by.
import { smooth } from "/lib/nature/noise.js";

/** The hours worth stopping at, in order. */
export const HOURS = { morning: 8, day: 13, evening: 18.8, dusk: 20.55, night: 23 };

/** s a glide from one hour to another takes. */
const GLIDES = 14;

/** Where what goes the `way`, [hour, elevation, heading] each, is at hour h: [elevation, heading]. */
export function along(way, h) {
    let i = 0;
    while (i < way.length - 2 && h > way[i + 1][0]) i++;
    const [a, b] = [way[i], way[i + 1]], t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Let time run in `day`, whose apply(hour) sets it and whose `hour` it is:
 * glideTo(hour) has it run on to that hour, update(dt) moving it, `gliding`
 * while it does.
 */
export function runs(day) {
    let from = 0, target = 0, t = 0;
    return Object.assign(day, {
        gliding: false,
        glideTo(hour) {
            from = day.hour;
            target = from + (((hour - from) % 24) + 24) % 24;
            day.gliding = target > from + 1e-3;
            t = 0;
        },
        update(dt) {
            if (!day.gliding) return;
            t = Math.min(1, t + dt / GLIDES);
            day.apply(from + (target - from) * smooth(0, 1, t));
            if (t >= 1) day.gliding = false;
        },
    });
}
