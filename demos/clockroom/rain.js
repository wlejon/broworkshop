// rain.js — a shower over the lane now and then, as the room has it: the sky
// closes, the drops fall beyond the window (fall.bk) and gather and run on its
// glass (wetpane.bk), the houses across are wetted and dry again after.
import { hook, Rows } from "/lib/nature/build.js";
import { random, smooth } from "/lib/nature/noise.js";

const DROPS = 5200, LOW = [-9, -2.9, -9.2], HIGH = [9, 7.5, -2.35];
/** s before a shower comes of itself, and between two; how long one lasts. */
const FIRST = 420, BETWEEN = [480, 900], LASTS = [150, 300];

/** `lamp` is the lane's ({ at, full }, shell.js). */
export async function createRain(scene, { day, stuff, lamp }) {
    const rnd = random(8123), rows = new Rows();
    for (let i = 0; i < DROPS; i++) rows.add(0, 0, 0, 1, 0, 0, 0, rnd(), rnd(), rnd(), (i + 0.5) / DROPS);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'rain', mesh, capacity: DROPS, instances: rows.data, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true, position: [0, 2, -6] });
    node.cullMargin = 12;
    node.visible = false;
    await hook(node, 'fall', { low: LOW, high: HIGH, rain: 0, through: day.through, lamp: [...lamp.at, 0] });
    await hook(day.glass, 'wetpane', { through: day.through, beads: 0, runs: 0 });

    const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step)), within = ([a, b]) => a + (b - a) * rnd();
    let until = FIRST, ahead = 20;
    const weather = {
        node,
        raining: false,
        /** How closed the sky is, how hard it rains, how wet the lane is and how many drops are on the glass, 0 to 1. */
        grey: 0, rain: 0, snow: 0, wet: 0, beads: 0,
        /** Let a shower come (or pass) now. */
        shower(on = !weather.raining) { weather.raining = on; until = within(on ? LASTS : BETWEEN); },
        /** Set it as it is at once: { grey, rain, wet, beads }. */
        set(now) { Object.assign(weather, now); weather.raining = weather.rain > 0; until = within(weather.raining ? LASTS : BETWEEN); weather.update(0); },
        update(dt) {
            until -= dt;
            if (until < 0) weather.shower();
            weather.grey = toward(weather.grey, weather.raining ? 1 : 0, dt / (weather.raining ? 18 : 40));
            weather.rain = toward(weather.rain, weather.raining && weather.grey > 0.7 ? 1 : 0, dt / (weather.raining ? 12 : 30));
            weather.wet = Math.min(1, Math.max(0, weather.wet + dt * (weather.rain > 0.1 ? weather.rain / 25 : -1 / 240)));
            weather.beads = Math.min(1, Math.max(0, weather.beads + dt * (weather.rain > 0.1 ? weather.rain / 14 : -1 / 90)));
            day.grey = weather.grey;
            stuff.set('wet', weather.wet);
            // (None of it falls in the first frames, under the page's cover, but it is drawn, so that what draws it is built before the first shower.)
            node.visible = weather.rain > 0.01 || ahead-- > 0;
            if (node.visible) for (const [k, v] of Object.entries({ rain: weather.rain, through: day.through, lamp: [...lamp.at, lamp.node.intensity] })) node.setShaderUniform(k, v);
            for (const [k, v] of Object.entries({ through: day.through, beads: weather.beads, runs: 0.75 * smooth(0.25, 1, weather.beads) * smooth(0, 0.4, weather.rain + 0.15) })) day.glass.setShaderUniform(k, v);
        },
    };
    return weather;
}
