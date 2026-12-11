// weather.js — a shower comes over a place now and then: the sky closes,
// rain falls (rain.bk by the eye, mist.bk further off, its rings the water's
// own), now and then in it coming on to pour, everything is wetted and dries
// again after, and as it passes the sun comes in under the last of it. In the
// cold of the year what falls is snow (flake.bk), and wets nothing.
import { hook, Rows } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";

const BOX = [11, 7, 11], DROPS = 21000, SPLASHES = 2200, FLAKES = 70000;
/** Whether what flies will be out under such a sky: it goes in as a shower comes over, before the first drops. */
export const fair = ({ grey = 0, rain = 0 }) => grey < 0.45 && rain < 0.1;

/** s before a shower comes of itself, and between two; how long one lasts. */
const FIRST = 420, BETWEEN = [480, 900], LASTS = [130, 280];
/** In a shower it comes on to pour by spells: s from its start, or the last one's end, to the next; how long one is; and how hard, 0 to 1. */
const SPELLS = [[24, 70], [9, 34], [0.35, 1]];

/** `water`: a node whose hook has `rain` and `pour`. `lamp`: a light near by that shows in what falls ({ position, intensity }), if there is one. */
export async function createWeather(scene, { day, breeze, water, lamp = { position: [0, 0, 0], intensity: 0 }, groundAt }) {
    const rnd = random(5150);
    /** `n` places in the box, each with its number, 0 to 1. */
    const strewn = (n) => { const rows = new Rows(); for (let i = 0; i < n; i++) rows.add(0, 0, 0, 1, 0, 0, 0, rnd(), rnd(), rnd(), (i + 0.5) / n); return rows.data; };
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'rain', mesh, capacity: DROPS, instances: strewn(DROPS), color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    node.cullMargin = BOX[0];
    node.visible = false;
    await hook(node, 'rain', { size: BOX, rain: 0, way: [0, -7, 0], along: [0, 0, 0], fell: [0, 0, 0], hearth: lamp.position, glow: 0, pour: 0 });

    const flakes = scene.createInstancedMesh({ name: 'snow', mesh, capacity: FLAKES, instances: strewn(FLAKES), color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    flakes.cullMargin = BOX[0];
    flakes.visible = false;
    await hook(flakes, 'flake', { size: BOX, snow: 0, along: [0, 0, 0], fell: [0, 0, 0], hearth: lamp.position, glow: 0 });

    // Where drops come down on the ground by the eye, each for a moment. (On the water, its own hook has them.)
    const quad = new Mesh({
        positions: new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const struck = scene.createInstancedMesh({ name: 'splashes', mesh: quad, capacity: SPLASHES, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    struck.cullMargin = 0.1;
    struck.visible = false;
    await hook(struck, 'splash');
    const splashes = Array.from({ length: SPLASHES }, () => ({ t: 1, long: 1, at: [0, 0, 0], own: 0, size: 0 }));
    const splash = (dt, eye, rain, pour) => {
        const out = new Rows();
        for (const s of splashes) {
            s.t += dt / s.long;
            if (s.t >= 1) {
                // (Nearer the eye the more there are to a metre; and on the pebbles, not the soil they lie on.)
                const r = 0.5 + 6.5 * rnd(), a = rnd() * 6.283, x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a), y = groundAt(x, z);
                Object.assign(s, { t: rnd() * 0.3, long: 0.1 + 0.07 * rnd(), at: [x, y + 0.015 + 0.035 * rnd(), z], own: rnd(), size: y > 0.005 && rnd() < 0.45 * rain + 0.55 * pour ? (0.018 + 0.022 * rnd()) * (1 + 0.5 * pour) : 0 });
            }
            if (s.size > 0) out.add(Math.atan2(eye[0] - s.at[0], eye[2] - s.at[2]), 0, 0, s.size, ...s.at, s.t, s.own, rain, 0);
        }
        struck.setInstances(out.data);
    };

    // How far the air of the box has gone past the eye, and how far what falls in it has fallen: in boxes.
    const share = (v, eye, i) => (((v - eye[i]) / BOX[i]) % 1 + 1) % 1;
    const carry = (o, eye, dt, way, quick) => {
        for (const i of [0, 2]) o.gone[i] = (o.gone[i] + way[i] * dt) % BOX[i];
        for (const [i, q] of quick.entries()) o.fell[i] = (o.fell[i] + way[1] * q * dt) % BOX[1];
        return { along: [share(o.gone[0], eye, 0), share(o.gone[2], eye, 2), 0], fell: o.fell.map((y) => share(y, eye, 1)) };
    };
    const drops = { gone: [0, 0, 0], fell: [0, 0, 0] }, slow = { gone: [0, 0, 0], fell: [0, 0, 0] };
    const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
    const within = ([a, b]) => a + (b - a) * rnd();
    let until = FIRST, shown = '', spell = 0, hard = 0, fall = 0;
    const weather = {
        /** Whether a shower is coming over or on. */
        raining: false,
        /** How closed the sky is and how wet all is, 0 to 1. */
        grey: 0, wet: 0,
        /** How hard it rains and how hard it snows, 0 to 1: one shower, by how cold day.js has it. */
        get rain() { return fall * (1 - day.cold); },
        get snow() { return fall * day.cold; },
        /** How far it has come on to pour, 0 to 1: by spells, in a shower. */
        pour: 0,
        node, flakes,
        /** Let a shower come (or pass) now. */
        shower(on = !weather.raining) {
            weather.raining = on;
            until = within(on ? LASTS : BETWEEN);
            hard = 0;
            spell = within(SPELLS[0]);
        },
        /** Set it as it is at once: { grey, rain (or snow, if it is cold), wet, pour }. */
        set({ grey = weather.grey, rain = fall, wet = weather.wet, pour = 0 }) {
            Object.assign(weather, { grey, wet, pour });
            fall = rain;
            weather.raining = fall > 0;
            hard = weather.pour;
            spell = within(SPELLS[0]);
        },
        update(dt, eye) {
            until -= dt;
            if (until < 0) weather.shower();
            // The sky closes first; as it passes, the rain thins while the sky opens behind it.
            weather.grey = toward(weather.grey, weather.raining ? 1 : 0, dt / (weather.raining ? 22 : 45));
            fall = toward(fall, weather.raining && weather.grey > 0.75 ? 1 : 0, dt / (weather.raining ? 14 : 38));
            // It comes on quickly and eases off slowly.
            if (weather.raining && (spell -= dt) < 0) {
                hard = hard ? 0 : within(SPELLS[2]);
                spell = within(SPELLS[hard ? 1 : 0]);
            }
            weather.pour = Math.min(fall, toward(weather.pour, weather.raining ? hard : 0, dt / (weather.pour < hard ? 5 : 11)));
            weather.wet = Math.min(1, Math.max(0, weather.wet + dt * (weather.rain > 0.1 ? weather.rain / 30 : -1 / 260)));
            // (What comes on harder as snow is thicker, and no more than that.)
            const { grey, rain, snow, wet } = weather, pour = weather.pour * (1 - day.cold), thick = snow * (0.6 + 0.4 * weather.pour), now = [grey, rain, thick, wet, pour].map((v) => v.toFixed(3)).join();
            if (now !== shown) {
                shown = now;
                breeze.fresh = 0.5 * grey * (1 - 0.7 * day.cold) + 0.5 * pour;
                scene.setWetness(wet);
                water.setShaderUniform('rain', rain);
                water.setShaderUniform('pour', pour);
                day.setWeather(grey, rain, pour, thick);
            }
            flakes.visible = thick > 0.005;
            if (flakes.visible) {
                const way = [breeze.way[0] * breeze.strength * 0.9, -1, breeze.way[1] * breeze.strength * 0.9];
                flakes.position = eye;
                for (const [k, v] of Object.entries({ snow: thick, glow: lamp.intensity, ...carry(slow, eye, dt, way, [0.65, 0.95, 1.3]) })) flakes.setShaderUniform(k, v);
            }
            node.visible = struck.visible = rain > 0.005;
            if (!node.visible) return;
            splash(dt, eye, rain, pour);
            const way = [breeze.way[0] * breeze.strength * 1.7, -7 - 1.8 * pour, breeze.way[1] * breeze.strength * 1.7];
            node.position = eye;
            for (const [k, v] of Object.entries({ rain, pour, way, glow: lamp.intensity, ...carry(drops, eye, dt, way, [0.8, 1, 1.2]) })) node.setShaderUniform(k, v);
        },
    };
    return weather;
}
