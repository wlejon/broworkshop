// day.js — the hour over a place: where the sun and the moon stand, and the
// light, exposure, clouds and stars that follow from it.
import { SUN_LUX, sunDirection } from "/lib/kit/sky.js";
import { smooth } from "/lib/nature/noise.js";

/** The hours worth stopping at, in order. */
export const HOURS = { morning: 8, day: 13, evening: 18.8, dusk: 20.55, night: 23 };

// The light is the sun's until it is this far under, when the moon, just up,
// lights as much as the last of its twilight does.
const HANDOVER = -10, TWILIGHT_GAIN = 36;

// Light this faint is lost in the HDR frame's half floats, so the night is
// lit by this many times the moon's 0.25 lux, and twilight brought up to meet it.
const NIGHT_GAIN = 240, MOON_LUX = 0.25 * NIGHT_GAIN;
// (Its ozone takes red as well as green, its band's peak at 600 nm being
// between them: with the red left in, a dusk goes magenta, not blue.)
const AIR = { turbidity: 5, ozone: [1.85e-6, 1.2e-6, 0.1e-6] };

function along(way, h) {
    let i = 0;
    while (i < way.length - 2 && h > way[i + 1][0]) i++;
    const [a, b] = [way[i], way[i + 1]], t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * The hour's rig over `scene`: apply(hour) sets it; glideTo(hour) lets time
 * run on to it, update(dt) moving it. `sunWay` and `moonWay` are their ways
 * over the place, [hour, elevation, heading] each, degrees, the heading
 * sunDirection's (0 straight up -z), from 6 to 30. `sun` is the light of
 * both; `ground` the colour of the land about, whose light comes up under
 * things; `haze` what hangs in the air (haze.js); `onTurn(day)` is called as the hour is set, before the weather is laid over it.
 */
export function createDay(scene, { sun, ground, haze, clouds, sunWay, moonWay, onTurn }) {
    const clear = { ...AIR, groundAlbedo: ground };
    let air = null;
    const day = {
        hour: HOURS.morning,
        /** The sun's elevation, degrees, and how dark it is, 0 to 1. */
        elevation: 21,
        dark: 0,
        gliding: false,
        apply(hour) {
            day.hour = ((hour % 24) + 24) % 24;
            const h = day.hour < 6 ? day.hour + 24 : day.hour;
            const [high, hd] = along(sunWay, h), [mel, mhd] = along(moonWay, h), el = high > 0 ? high * day.sunHigh : high;
            const dark = smooth(1, -10, el), moonlit = el < HANDOVER;
            day.elevation = el;
            day.dark = dark;
            if (moonlit) {
                // (Behind a closed sky it is no lamp low in the haze: its light
                // comes down from all the deck, and only as it climbs.)
                const shut = smooth(0.3, 0.9, day.grey);
                sun.direction = sunDirection(mel + Math.max(0, 48 - mel) * shut, mhd);
                sun.intensity = MOON_LUX * (1 - 0.8 * shut * smooth(HANDOVER - 6, HANDOVER, el));
                // (Silver however low: the air would redden it to a second sunset, which no eye sees by so little light.)
                const low = smooth(14, 2, mel);
                sun.color = [0.68 - 0.2 * low, 0.85 - 0.07 * low, 1 + 0.5 * low];
            } else {
                sun.direction = sunDirection(el, hd);
                // (At its last it sinks to what the moon, yet low, begins with;
                // under a closed sky, which scatters all the moon has, not so far.)
                sun.intensity = SUN_LUX * TWILIGHT_GAIN ** smooth(-3, HANDOVER, el) * (1 - 0.5 * smooth(HANDOVER + 2.5, HANDOVER, el)) * (1 + 3 * day.grey * smooth(-4, HANDOVER, el));
                sun.color = [1, 1, 1];
            }
            // A moon two days short of full: lit from over the eye's shoulder.
            day.air = moonlit ? { ...clear, turbidity: 1.6, discLitFrom: [0.42, 0.25, 0.87] } : clear;
            onTurn?.(day);
            day.setWeather(day.grey, day.rain, day.pour, day.snow);
        },
        /** What the time of the year has to say (year.js): how high the sun goes, how warm it is for insects, and whether it freezes. */
        sunHigh: 1, warm: 0.5, cold: 0,
        /** How white the ground is with snow, 0 to 1: a camera's meter would have it gray. */
        white: 0,
        setYear({ sun: sunHigh, warm, cold, snow }) {
            Object.assign(day, { sunHigh, warm, cold, white: Math.min(1, Math.max(0, snow)) });
            day.apply(day.hour);
        },
        /** How closed the sky is, how hard it rains, how far it pours and how hard it snows, 0 to 1 (weather.js). */
        grey: 0, rain: 0, pour: 0, snow: 0,
        setWeather(grey, rain, pour = 0, snow = 0) {
            Object.assign(day, { grey, rain, pour, snow });
            // Heaps by day, thinning as the ground stops warming them.
            const { elevation: el, dark } = day, cover = 0.47 - 0.17 * smooth(4, -8, el);
            const now = { ...day.air, overcast: smooth(0.1, 1, grey), cloudCover: 0.85 * cover };
            // The camera's own choices: a closed sky and dusk held a little
            // under, night well under, and at no hour further open in the dark
            // of the woods than leaves what is lit outside them its colour;
            // its own going, at night, as an eye's does.
            scene.setExposure({ mode: 'auto', minEv: 4.9 + (4.7 - 3 * now.overcast) * smooth(-3, 24, el) - 6 * smooth(-4.5, -13, el), compensation: 0.6 + (0.75 + 0.45 * now.overcast) * day.white * (1 - 0.6 * dark) - 0.8 * Math.max(smooth(6, -3, el), now.overcast) - 1.8 * smooth(-4, -12, el), speedUp: 3, speedDown: 2 });
            // (A deck of cloud is whiter than the blue it hides. Under a low sun much lies in the shade, which only the blue sky lights: it is set warmer for that.)
            scene.setToneMap({ mode: 'agx', whiteBalance: 7200 + 350 * smooth(34, 18, el) * smooth(2, 9, el) * (1 - now.overcast) - 400 * smooth(5, -3, el) - 300 * smooth(-4, -10, el) - 500 * day.white * (1 - dark) * (1 - 2 * now.overcast) - 700 * now.overcast * (1 - dark), nightVision: 0.72 * smooth(-1, -10, el) });
            if (JSON.stringify(now) !== JSON.stringify(air)) scene.setAtmosphere(air = now);
            const stars = smooth(-5, -12, el) * (1 - now.overcast);
            if (stars > 0) scene.setStarfield({ starCount: 2000, starSize: 26 * stars, rotation: (day.hour < 6 ? day.hour + 24 : day.hour) * 0.26 });
            else scene.setStarfield(null);
            // (A high sun burns most of it off, and cold air holds little.)
            // (And a bow is the sun's, when it comes in under the deck: the moon's is too faint to be seen.)
            haze.set({ thick: (1 - 0.35 * dark) * (1 - 0.65 * smooth(22, 50, el)) * (1 - 0.45 * day.cold), sunlit: smooth(-1, 3, el) * smooth(0.95, 0.55, grey), rain, pour, snow });
            // (The veil is thickest about sunset, for the light to catch.)
            clouds.set({ cover: cover + (0.85 - cover) * smooth(0, 0.8, grey), closed: smooth(0.3, 0.85, grey), ice: 0.35 + 0.45 * smooth(25, 5, el) - 0.5 * smooth(-3, -10, el) });
        },
        glideTo(hour) {
            day.target = day.hour + (((hour - day.hour) % 24) + 24) % 24;
            day.from = day.hour;
            day.gliding = day.target > day.from + 1e-3;
            day.t = 0;
        },
        /** Move a glide on by dt s: each takes 14, easing in and out. */
        update(dt) {
            if (!day.gliding) return;
            day.t = Math.min(1, day.t + dt / 14);
            day.apply(day.from + (day.target - day.from) * smooth(0, 1, day.t));
            if (day.t >= 1) day.gliding = false;
        },
    };
    day.apply(day.hour);
    return day;
}
