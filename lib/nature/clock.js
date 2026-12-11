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
 * Give `day` a clock that keeps the time of the year. The sun's `way` is a
 * long summer's day, and `day.hour` is the light's hour on it; in a shorter
 * day (`day.long` from 1 down to 0, a midwinter's day up from 8:05 to 15:55)
 * a clock reads the way's daylight as that day's, and its night as the
 * night. `clock` is the hour by it, clockOf(hour) and hourOf(clock) turn one
 * into the other, and `pace` is clock hours to one of the light's now.
 */
export function keepsClock(day, way) {
    const crossing = (up) => { for (let i = 1; i < way.length; i++) { const [h0, e0] = way[i - 1], [h1, e1] = way[i]; if ((e0 <= 0) === up && (e1 > 0) === up) return h0 + (h1 - h0) * e0 / (e0 - e1); } return up ? 6 : 20; };
    const SET = crossing(false), RISE = crossing(true) > SET ? crossing(true) - 24 : crossing(true), UP = SET - RISE;
    // (The clock's noon and half-day, this time of the year.)
    const clockDay = () => { const long = day.long ?? 1; return [12 + ((RISE + SET) / 2 - 12) * long, 3.95 + (UP / 2 - 3.95) * long]; };
    const sinceRise = (h) => (((h - RISE) % 24) + 24) % 24;
    return Object.defineProperties(day, {
        clock: { get: () => day.clockOf(day.hour), configurable: true },
        pace: { get: () => { const [, half] = clockDay(); return sinceRise(day.hour) <= UP ? 2 * half / UP : (24 - 2 * half) / (24 - UP); }, configurable: true },
        clockOf: {
            value: (hour) => {
                const [noon, half] = clockDay(), from = sinceRise(hour);
                const c = from <= UP ? noon - half + from / UP * 2 * half : noon + half + (from - UP) / (24 - UP) * (24 - 2 * half);
                return ((c % 24) + 24) % 24;
            },
            configurable: true,
        },
        hourOf: {
            value: (clock) => {
                const [noon, half] = clockDay(), from = (((clock - (noon - half)) % 24) + 24) % 24;
                const h = from <= 2 * half ? RISE + from / (2 * half) * UP : SET + (from - 2 * half) / (24 - 2 * half) * (24 - UP);
                return ((h % 24) + 24) % 24;
            },
            configurable: true,
        },
    });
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
