// showers.js — when a shower comes over a place and how it goes: the sky
// closes first, rain falls as it is closed, now and then in it comes on to
// pour by spells, everything is wetted and dries again after, and as it
// passes the rain thins while the sky opens behind it. What is seen and heard
// of it is the place's (weather.js has the open air's).
import { random } from "/lib/nature/noise.js";

/** s before a shower comes of itself, and between two; how long one lasts. */
const FIRST = 420, BETWEEN = [480, 900], LASTS = [130, 280];
/** In a shower it comes on to pour by spells: s from its start, or the last one's end, to the next; how long one is; and how hard, 0 to 1. */
const SPELLS = [[24, 70], [9, 34], [0.35, 1]];

const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/**
 * The showers over a place whose `day` has how `cold` it is (0 to 1): what
 * falls in the cold is snow, and wets nothing. { raining, grey, wet, rain,
 * snow, pour, shower(on), set({ grey, rain, wet, pour }), update(dt) }.
 */
export function createShowers(day, seed = 5151) {
    const rnd = random(seed), within = ([a, b]) => a + (b - a) * rnd(), cold = () => day.cold ?? 0;
    let until = FIRST, spell = 0, hard = 0, fall = 0;
    const showers = {
        /** Whether a shower is coming over or on. */
        raining: false,
        /** How closed the sky is and how wet all is, 0 to 1. */
        grey: 0, wet: 0,
        /** How hard it rains and how hard it snows, 0 to 1. */
        get rain() { return fall * (1 - cold()); },
        get snow() { return fall * cold(); },
        /** How far it has come on to pour, 0 to 1: by spells, in a shower. */
        pour: 0,
        /** Let a shower come (or pass) now. */
        shower(on = !showers.raining) {
            showers.raining = on;
            until = within(on ? LASTS : BETWEEN);
            hard = 0;
            spell = within(SPELLS[0]);
        },
        /** Set it as it is at once. */
        set({ grey = showers.grey, rain = fall, wet = showers.wet, pour = 0 }) {
            Object.assign(showers, { grey, wet, pour });
            fall = rain;
            showers.raining = fall > 0;
            until = within(showers.raining ? LASTS : BETWEEN);
            hard = showers.pour;
            spell = within(SPELLS[0]);
        },
        update(dt) {
            until -= dt;
            if (until < 0) showers.shower();
            showers.grey = toward(showers.grey, showers.raining ? 1 : 0, dt / (showers.raining ? 22 : 45));
            fall = toward(fall, showers.raining && showers.grey > 0.75 ? 1 : 0, dt / (showers.raining ? 14 : 38));
            // It comes on in a quarter of a minute and eases off slowlier.
            if (showers.raining && (spell -= dt) < 0) {
                hard = hard ? 0 : within(SPELLS[2]);
                spell = within(SPELLS[hard ? 1 : 0]);
            }
            showers.pour = Math.min(fall, toward(showers.pour, showers.raining ? hard : 0, dt / (showers.pour < hard ? 14 : 20)));
            showers.wet = Math.min(1, Math.max(0, showers.wet + dt * (showers.rain > 0.1 ? showers.rain / 30 : -1 / 260)));
        },
    };
    return showers;
}
