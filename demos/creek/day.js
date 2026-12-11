// day.js — the hour over the creek: where the sun and the moon stand, and
// the light, exposure, clouds, stars, fireflies and fire that follow from it.
import { SUN_LUX, sunDirection } from "/lib/kit/sky.js";
import { hook, Rows } from "/app/build.js";
import { noise, random, smooth, middle, pastEdge, landAt, soilAt, insectsAt } from "/app/land.js";

/** The hours worth stopping at, in order. */
export const HOURS = { morning: 8, day: 13, evening: 18.8, dusk: 20.55, night: 23 };

// The sun's and the moon's ways over the glen: [hour, elevation, heading],
// degrees, the heading sunDirection's (0 straight up the stream). They are
// drawn for this glen, which opens to the sky only up the stream and down:
// the sun goes down, and the moon comes up, where it opens.
const SUN = [[6, 2, 22], [8, 21, 16], [13, 62, -120], [17, 32, -280], [19.5, 6, -350], [20.5, -2.2, -357], [21.2, -7, -358], [22.5, -16, -356], [25, -24, -350], [28, -12, -342], [30, 2, -338]];
// (The moon climbs quickly: while it is low, all that stands up out of the
// dark is lit and the ground it stands on is not, and trees look to glow.)
const MOON = [[21, -0.5, 3], [21.6, 2.4, 4], [22.2, 13, 8], [23, 20, 13], [26, 42, 90], [28.4, 6, 178], [30, -8, 182]];
// The light is the sun's until it is this far under, when the moon, just up,
// lights as much as the last of its twilight does.
const HANDOVER = -10, TWILIGHT_GAIN = 36;

// Light this faint is lost in the HDR frame's half floats, so the night is
// lit by this many times the moon's 0.25 lux, and twilight brought up to meet it.
const NIGHT_GAIN = 240, MOON_LUX = 0.25 * NIGHT_GAIN;
// (Its ozone takes red as well as green, its band's peak at 600 nm being
// between them: with the red left in, a dusk goes magenta, not blue.)
const AIR = { turbidity: 5, groundAlbedo: [0.09, 0.1, 0.06], ozone: [1.85e-6, 1.2e-6, 0.1e-6] };

function along(way, h) {
    let i = 0;
    while (i < way.length - 2 && h > way[i + 1][0]) i++;
    const [a, b] = [way[i], way[i + 1]], t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Fireflies over the damp grass by the stream, each with its own beat. */
async function createFireflies(scene) {
    const rnd = random(909), rows = new Rows();
    for (let i = 0; i < 9000 && rows.count < 260; i++) {
        const z = (rnd() - 0.5) * 80, x = middle(z) + (rnd() - 0.5) * 34, e = pastEdge(x, z);
        if (!insectsAt(x, z) || e < 0.4 || soilAt(x, z) < 0.5 || rnd() > 0.15 + smooth(-0.1, 0.6, noise(x / 5, 3.7, z / 5))) continue;
        const y = landAt(x, z) + 0.25 + 1.3 * rnd() ** 2;
        rows.add(0, 0, 0, 1, x, y, z, x, z, y, rnd() * 100);
    }
    const p = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const mesh = new Mesh({
        positions: new Float32Array(p.flat()), normals: new Float32Array(p.flat()), uvs: new Float32Array(12),
        indices: new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]),
    });
    const node = scene.createInstancedMesh({ name: 'fireflies', mesh, capacity: rows.count, instances: rows.data, castsShadow: false });
    node.cullMargin = 1.5;
    await hook(node, 'firefly', { glow: 0 });
    node.visible = false;
    return node;
}

/**
 * The hour's rig over `scene`: apply(hour) sets it; glideTo(hour) lets time
 * run on to it, update(dt) moving it.
 */
export async function createDay(scene, { sun, mist, clouds, fire }) {
    const flies = await createFireflies(scene);
    let air = null;
    const day = {
        hour: HOURS.morning,
        /** The sun's elevation, degrees, and how dark it is, 0 to 1. */
        elevation: 21,
        dark: 0,
        gliding: false,
        flies,
        apply(hour) {
            day.hour = ((hour % 24) + 24) % 24;
            const h = day.hour < 6 ? day.hour + 24 : day.hour;
            const [high, hd] = along(SUN, h), [mel, mhd] = along(MOON, h), el = high > 0 ? high * day.sunHigh : high;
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
            day.air = moonlit ? { ...AIR, turbidity: 1.6, discLitFrom: [0.42, 0.25, 0.87] } : AIR;
            // Lit as the sun goes: there to sit by while the sky is still bright.
            fire.dusk = smooth(0.08, 0.3, dark);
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
            const { elevation: el, dark } = day, now = { ...day.air, overcast: smooth(0.1, 1, grey) };
            // The camera's own choices: a closed sky and dusk held a little
            // under, night well under, and at no hour further open in the dark
            // of the woods than leaves what is lit outside them its colour;
            // its own going, at night, as an eye's does.
            scene.setExposure({ mode: 'auto', minEv: 4.9 + (4.7 - 3 * now.overcast) * smooth(-3, 24, el) - 6 * smooth(-4.5, -13, el), compensation: 0.6 + (0.75 + 0.45 * now.overcast) * day.white * (1 - 0.6 * dark) - 0.8 * Math.max(smooth(6, -3, el), now.overcast) - 1.8 * smooth(-4, -12, el), speedUp: 3, speedDown: 2 });
            // (A deck of cloud is whiter than the blue it hides.)
            scene.setToneMap({ mode: 'agx', whiteBalance: 7200 - 400 * smooth(5, -3, el) - 300 * smooth(-4, -10, el) - 500 * day.white * (1 - dark) * (1 - 2 * now.overcast) - 700 * now.overcast * (1 - dark), nightVision: 0.72 * smooth(-1, -10, el) });
            if (JSON.stringify(now) !== JSON.stringify(air)) scene.setAtmosphere(air = now);
            const stars = smooth(-5, -12, el) * (1 - now.overcast);
            if (stars > 0) scene.setStarfield({ starCount: 2000, starSize: 26 * stars, rotation: (day.hour < 6 ? day.hour + 24 : day.hour) * 0.26 });
            else scene.setStarfield(null);
            // (A high sun burns most of it off, and cold air holds little.)
            mist.setShaderUniform('density', 0.0045 * (1 - 0.35 * dark) * (1 - 0.65 * smooth(22, 50, el)) * (1 - 0.45 * day.cold));
            mist.setShaderUniform('rain', rain);
            mist.setShaderUniform('pour', pour);
            mist.setShaderUniform('snow', snow);
            // (A bow is the sun's, when it comes in under the deck: the moon's is too faint to be seen.)
            mist.setShaderUniform('sunlit', smooth(-1, 3, el) * smooth(0.95, 0.55, grey));
            // Heaps by day, thinning as the ground stops warming them; the
            // veil thickest about sunset, for the light to catch.
            const cover = 0.47 - 0.17 * smooth(4, -8, el);
            clouds.set({ cover: cover + (0.85 - cover) * smooth(0, 0.8, grey), closed: smooth(0.3, 0.85, grey), ice: 0.35 + 0.45 * smooth(25, 5, el) - 0.5 * smooth(-3, -10, el) });
            // (None fly in the rain, nor in the cold.)
            flies.setShaderUniform('glow', 170 * smooth(0.3, 0.9, dark) * smooth(0.5, 0.2, grey) * smooth(0.05, 0.5, day.warm));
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
