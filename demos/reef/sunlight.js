// sunlight.js — the hour over the reef: the sun and the moon as the water
// bends their light, the sky they light above it, and how an eye down there
// is set for it.
import { SUN_LUX, sunDirection } from "/lib/kit/sky.js";
import { HOURS, along, keepsClock, runs } from "/lib/nature/clock.js";
import { smooth } from "/lib/nature/noise.js";

// Their ways over a reef in the tropics, [hour, elevation, heading]: the open water lies north.
const SUN = [[6, 0, 92], [8, 27, 82], [10.5, 60, 62], [13, 76, 320], [16, 42, 284], [18, 18, 274], [18.8, 10, 271], [20, 0.5, 268], [20.6, -5, 266], [21.3, -14, 262], [22.6, -32, 250], [25, -60, 200], [28, -24, 100], [30, 0, 92]];
const MOON = [[19.4, 34, 60], [21, 52, 50], [23, 70, 10], [26, 48, 300], [29, 12, 278], [30, 4, 276]];
/** The sun's light gives over to the moon's at this elevation; the night is lit by this many times the moon's own light (day.js). */
const HANDOVER = -9, MOON_LUX = 0.25 * 240, TWILIGHT_GAIN = 36;
const BENDS = 1.333;

const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
/** A ray going along d over the water, under it. */
export const bent = ([x, y, z]) => { const l = Math.hypot(x, y, z), a = x / l / BENDS, b = z / l / BENDS; return [a, -Math.sqrt(1 - a * a - b * b), b]; };

/**
 * The hour over `scene`, whose `sun` is the light of both: apply(hour), and
 * clock.js runs it on. `to` is the way to whichever lights over the water,
 * `lux` its light come down on it (rgb); onTurn(day) is told as it is set.
 */
export function createSunlight(scene, { sun, onTurn }) {
    let ev = 12, narrows = 0;
    const expose = () => scene.setExposure({ mode: 'fixed', ev: ev + narrows });
    const day = {
        hour: HOURS.morning, elevation: 20, dark: 0, to: [0, 1, 0], lux: [1, 1, 1],
        /** How closed the sky is, 0 to 1 (showers.js). */
        grey: 0,
        overcast(grey) {
            if (Math.abs(grey - day.grey) < 0.004 && (grey > 0 || day.grey === 0)) return;
            day.grey = grey;
            day.apply(day.hour);
        },
        apply(hour) {
            day.hour = ((hour % 24) + 24) % 24;
            const h = day.hour < 6 ? day.hour + 24 : day.hour, [el, hd] = along(SUN, h), [mel, mhd] = along(MOON, h), moonlit = el < HANDOVER;
            Object.assign(day, { elevation: el, dark: smooth(2, -9, el) });
            const way = unit(moonlit ? sunDirection(mel, mhd) : sunDirection(Math.max(el, 0.5), hd));
            day.to = way.map((v) => -v);
            sun.direction = bent(way);
            // What a low sun's long way through the air leaves of it, and what the water does not turn back.
            const low = smooth(26, 0, el), in_ = smooth(-6, 22, el);
            const lux = moonlit ? MOON_LUX : SUN_LUX * TWILIGHT_GAIN ** smooth(-2, HANDOVER, el);
            const tint = moonlit ? [0.62, 0.82, 1.1] : [1, 1 - 0.34 * low, 1 - 0.66 * low];
            // (A shower's sky lets through a little of either, all of it spread.)
            const comes = (moonlit ? 1 : 0.06 + 0.94 * in_) * (1 - 0.97 * day.grey);
            // (Below the edge of the world it lights nothing of itself.)
            const up = moonlit ? smooth(HANDOVER, HANDOVER - 4, el) : smooth(-3.5, 1.5, el);
            day.lux = tint.map((t) => lux * t * comes * up);
            sun.color = tint;
            sun.intensity = Math.max(lux * comes * up, 1e-3);
            const real = moonlit ? day.to : unit(sunDirection(el, hd)).map((v) => -v);
            // (What makes a dusk blue is its long way through the ozone.)
            const blue = smooth(6, -4, el);
            scene.setAtmosphere({ turbidity: moonlit ? 1.6 : 2.5 - 1.1 * blue, ozone: [1.85e-6 + 3.4e-6 * blue, 1.2e-6 + 1.5e-6 * blue, 0.1e-6], groundAlbedo: [0.04, 0.16, 0.2], sunDirection: real, sunColor: [1, 1, 1], sunIntensity: lux, cloudCover: 0.3 + 0.7 * day.grey });
            // (The evening's lift makes up the sun's going; under a shower there is less of it to make up, and the cloud's light goes with it.)
            ev = 14.1 - (0.9 * smooth(60, 24, el) + 2.4 * smooth(20, -1, el)) * (1 - 0.55 * day.grey) - 5.9 * smooth(2, -6, el) + 0.6 * smooth(HANDOVER, -16, el)
                // (Between the last of the one light and the first of the other.)
                - 1.3 * smooth(-5, -8.5, el) * smooth(-13, -9.5, el)
                // (Under a shower's sky it is darker, though the eye makes more of it.)
                - 0.9 * day.grey * smooth(-6, 4, el);
            expose();
            scene.setToneMap({ mode: 'aces', whiteBalance: 11000 - 2600 * smooth(30, 8, el) - 1900 * smooth(8, -3, el), nightVision: 0.22 * smooth(1, -10, el) + 0.23 * smooth(-10, -24, el) });
            onTurn?.(day);
        },
        /** The eye is `deep` m down: up in the bright it narrows a little. */
        see(deep) {
            const now = 0.6 * smooth(5.5, 2, deep) * smooth(-2, 12, day.elevation);
            if (Math.abs(now - narrows) < 0.01) return;
            narrows = now;
            expose();
        },
    };
    // (Its clock keeps the tropics' day, twelve hours and a little of light the year round: up a little before six, down at a quarter past six.)
    day.long = 0.71;
    return keepsClock(runs(day), SUN);
}
