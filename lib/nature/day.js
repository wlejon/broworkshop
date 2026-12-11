// day.js — the hour over a place: where the sun and the moon stand, and the
// light, exposure, clouds and stars that follow from it.
import { SUN_LUX, sunDirection } from "/lib/kit/sky.js";
import { HOURS, along, runs } from "/lib/nature/clock.js";
import { smooth } from "/lib/nature/noise.js";

// The light is the sun's until it is this far under, when the moon, just up,
// lights as much as the last of its twilight does.
const HANDOVER = -10, TWILIGHT_GAIN = 36;

// Light this faint is lost in the HDR frame's half floats, so the night is
// lit by this many times the moon's 0.25 lux, and twilight brought up to meet it.
const NIGHT_GAIN = 240, MOON_LUX = 0.25 * NIGHT_GAIN;
// (Its ozone takes red as well as green, its band's peak at 600 nm being
// between them: with the red left in, a dusk goes magenta, not blue.)
const AIR = { turbidity: 5, ozone: [1.85e-6, 1.2e-6, 0.1e-6] };

/**
 * The hour's rig over `scene`: apply(hour) sets it, and clock.js runs it on. `sunWay` and `moonWay` are their ways
 * over the place, [hour, elevation, heading] each, degrees, the heading
 * sunDirection's (0 straight up -z), from 6 to 30. `sun` is the light of
 * both; `ground` the colour of the land about, whose light comes up under
 * things; `haze` what hangs in the air (haze.js); `rods`
 * how far an eye goes by its rods at night, which see no colour, 0 to 1: less where there are lamps; `under` how many
 * stops under its meter the camera holds a day whose sky is closed; `onTurn(day)` is called as the hour is set, before the weather is laid over it.
 */
export function createDay(scene, { sun, ground, haze, clouds, sunWay, moonWay, rods = 0.72, under = 0.8, onTurn }) {
    const clear = { ...AIR, groundAlbedo: ground };
    let air = null;
    // (The ways are a long summer's day, and its hours are what the light goes by. A clock in a shorter day reads them otherwise: its daylight is theirs, and its night their night.)
    const crossing = (up) => { for (let i = 1; i < sunWay.length; i++) { const [h0, e0] = sunWay[i - 1], [h1, e1] = sunWay[i]; if ((e0 <= 0) === up && (e1 > 0) === up) return h0 + (h1 - h0) * e0 / (e0 - e1); } return up ? 6 : 20; };
    const SET = crossing(false), RISE = crossing(true) > SET ? crossing(true) - 24 : crossing(true), UP = SET - RISE;
    /** The clock's sunrise and its half-day, this time of the year. */
    const clockDay = () => [12 + ((RISE + SET) / 2 - 12) * day.long, 3.95 + (UP / 2 - 3.95) * day.long];
    const sinceRise = (h) => (((h - RISE) % 24) + 24) % 24;
    const day = {
        hour: HOURS.morning,
        /** The sun's elevation, degrees, and how dark it is, 0 to 1. */
        elevation: 21,
        dark: 0,
        /** The hour as a clock tells it this time of the year (the light's own `hour` is a long summer's day). */
        get clock() { return day.clockOf(day.hour); },
        clockOf(hour) {
            const [noon, half] = clockDay(), from = sinceRise(hour);
            const c = from <= UP ? noon - half + from / UP * 2 * half : noon + half + (from - UP) / (24 - UP) * (24 - 2 * half);
            return ((c % 24) + 24) % 24;
        },
        /** And the light's hour that a clock's `clock` is. */
        hourOf(clock) {
            const [noon, half] = clockDay(), from = (((clock - (noon - half)) % 24) + 24) % 24;
            const h = from <= 2 * half ? RISE + from / (2 * half) * UP : SET + (from - 2 * half) / (24 - 2 * half) * (24 - UP);
            return ((h % 24) + 24) % 24;
        },
        /** Clock hours to one of the light's, now: under 1 in a short day's daylight. */
        get pace() { const [, half] = clockDay(); return sinceRise(day.hour) <= UP ? 2 * half / UP : (24 - 2 * half) / (24 - UP); },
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
        /** What the time of the year has to say (year.js): how high the sun goes, how long it is up (0 midwinter's day, 1 the ways' own), how warm it is for insects, and whether it freezes. */
        sunHigh: 1, long: 1, warm: 0.5, cold: 0,
        /** How white the ground is with snow, 0 to 1: a camera's meter would have it gray. */
        white: 0,
        setYear({ sun: sunHigh, long = 1, warm, cold, snow }) {
            Object.assign(day, { sunHigh, long, warm, cold, white: Math.min(1, Math.max(0, snow)) });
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
            scene.setExposure({ mode: 'auto', minEv: 4.9 + (4.7 - 3 * now.overcast) * smooth(-3, 24, el) - 6 * smooth(-4.5, -13, el), compensation: 0.6 + (0.75 + 0.45 * now.overcast) * day.white * (1 - 0.6 * dark) - Math.max(0.8 * smooth(6, -3, el), under * now.overcast) - 1.8 * smooth(-4, -12, el), speedUp: 3, speedDown: 2 });
            // (A deck of cloud is whiter than the blue it hides. Under a low sun the mist and the clouds are yellow with it: it is set cooler for that.)
            scene.setToneMap({ mode: 'agx', whiteBalance: 7200 - 900 * smooth(34, 18, el) * smooth(2, 9, el) * (1 - now.overcast) - 400 * smooth(5, -3, el) - 300 * smooth(-4, -10, el) - 500 * day.white * (1 - dark) * (1 - 2 * now.overcast) - 700 * now.overcast * (1 - dark), nightVision: rods * smooth(-1, -10, el) });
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
    };
    runs(day);
    day.apply(day.hour);
    return day;
}
