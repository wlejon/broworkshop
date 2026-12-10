// weather.js — a shower comes over the glen now and then: the sky closes,
// rain falls (rain.bk by the eye, mist.bk further off, its rings water.bk's),
// everything is wetted and dries again after, and as it passes the sun comes
// in under the last of it.
import { hook, Rows } from "/app/build.js";
import { random } from "/app/land.js";

const BOX = [11, 7, 11], DROPS = 9000;
/** s before a shower comes of itself, and between two; how long one lasts. */
const FIRST = 420, BETWEEN = [480, 900], LASTS = [110, 210];

export async function createWeather(scene, { day, breeze, water }) {
    const rnd = random(5150), rows = new Rows();
    for (let i = 0; i < DROPS; i++) rows.add(0, 0, 0, 1, 0, 0, 0, rnd(), rnd(), rnd(), (i + 0.5) / DROPS);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'rain', mesh, capacity: DROPS, instances: rows.data, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    node.cullMargin = BOX[0];
    node.visible = false;
    await hook(node, 'rain', { size: BOX, rain: 0, way: [0, -7, 0], along: [0, 0, 0], fell: [0, 0, 0] });

    const gone = [0, 0, 0], fell = [0, 0, 0];
    const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
    let until = FIRST, shown = '';
    const weather = {
        /** Whether a shower is coming over or on. */
        raining: false,
        /** How closed the sky is, how hard it rains and how wet all is, 0 to 1. */
        grey: 0, rain: 0, wet: 0,
        node,
        /** Let a shower come (or pass) now. */
        shower(on = !weather.raining) {
            weather.raining = on;
            const [a, b] = on ? LASTS : BETWEEN;
            until = a + (b - a) * rnd();
        },
        /** Set it as it is at once: { grey, rain, wet }. */
        set(to) { Object.assign(weather, to); weather.raining = weather.rain > 0; },
        update(dt, eye) {
            until -= dt;
            if (until < 0) weather.shower();
            // The sky closes first; as it passes, the rain thins while the sky opens behind it.
            weather.grey = toward(weather.grey, weather.raining ? 1 : 0, dt / (weather.raining ? 22 : 45));
            weather.rain = toward(weather.rain, weather.raining && weather.grey > 0.75 ? 1 : 0, dt / (weather.raining ? 14 : 38));
            weather.wet = Math.min(1, Math.max(0, weather.wet + dt * (weather.rain > 0.1 ? weather.rain / 30 : -1 / 260)));
            const { grey, rain, wet } = weather, now = [grey, rain, wet].map((v) => v.toFixed(3)).join();
            if (now !== shown) {
                shown = now;
                breeze.fresh = 0.5 * grey;
                scene.setWetness(wet);
                water.setShaderUniform('rain', rain);
                day.setWeather(grey, rain);
            }
            node.visible = rain > 0.005;
            if (!node.visible) return;
            const way = [breeze.way[0] * breeze.strength * 1.7, -7, breeze.way[1] * breeze.strength * 1.7];
            for (const i of [0, 2]) gone[i] = (gone[i] + way[i] * dt) % BOX[i];
            for (const [i, quick] of [0.8, 1, 1.2].entries()) fell[i] = (fell[i] + way[1] * quick * dt) % BOX[1];
            node.position = eye;
            const within = (v, i) => (((v - eye[i]) / BOX[i]) % 1 + 1) % 1;
            for (const [k, v] of Object.entries({ rain, way, along: [within(gone[0], 0), within(gone[2], 2), 0], fell: fell.map((y) => within(y, 1)) })) node.setShaderUniform(k, v);
        },
    };
    return weather;
}
