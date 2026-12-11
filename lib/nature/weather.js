// weather.js — the showers (showers.js) in the open air: the sky closes, rain
// falls (rain.bk by the eye, mist.bk further off, its rings the water's own),
// everything is wetted and dries again after, and as it passes the sun comes
// in under the last of it. In the cold of the year what falls is snow
// (flake.bk), and wets nothing.
import { hook, Rows } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";
import { createShowers } from "/lib/nature/showers.js";

const BOX = [11, 7, 11], DROPS = 21000, SPLASHES = 2200, FLAKES = 70000;
/** Whether what flies will be out under such a sky: it goes in as a shower comes over, before the first drops. */
export const fair = ({ grey = 0, rain = 0 }) => grey < 0.45 && rain < 0.1;

/**
 * `lamps` (lamps.js's) show in what falls, if there are any. `groundAt` is what
 * the drops come down on, and `roofs` (roofs.js's) keep them off what is under them.
 */
export async function createWeather(scene, { day, breeze, lamps = null, roofs = null, groundAt }) {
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
    await hook(node, 'rain', { size: BOX, rain: 0, way: [0, -7, 0], along: [0, 0, 0], fell: [0, 0, 0], pour: 0 });

    const flakes = scene.createInstancedMesh({ name: 'snow', mesh, capacity: FLAKES, instances: strewn(FLAKES), color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    flakes.cullMargin = BOX[0];
    flakes.visible = false;
    await hook(flakes, 'flake', { size: BOX, snow: 0, along: [0, 0, 0], fell: [0, 0, 0] });

    // Where drops come down on the ground by the eye, each for a moment. (On the water, its own hook has them.)
    const quad = new Mesh({
        positions: new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const struck = scene.createInstancedMesh({ name: 'splashes', mesh: quad, capacity: SPLASHES, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    struck.cullMargin = 0.1;
    struck.visible = false;
    await hook(struck, 'splash');
    for (const n of [node, flakes, struck]) lamps?.tell(n);
    for (const n of [node, flakes]) roofs?.tell(n);
    const splashes = Array.from({ length: SPLASHES }, () => ({ t: 1, long: 1, at: [0, 0, 0], own: 0, size: 0 }));
    const splash = (dt, eye, rain, pour) => {
        const out = new Rows();
        for (const s of splashes) {
            s.t += dt / s.long;
            if (s.t >= 1) {
                // (Nearer the eye the more there are to a metre; and on the pebbles, not the soil they lie on.)
                const r = 0.5 + 6.5 * rnd(), a = rnd() * 6.283, x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a), y = groundAt(x, z);
                Object.assign(s, { t: rnd() * 0.3, long: 0.1 + 0.07 * rnd(), at: [x, y + 0.015 + 0.035 * rnd(), z], own: rnd(), size: y > 0.005 && !roofs?.over(x, y, z) && rnd() < 0.45 * rain + 0.55 * pour ? (0.018 + 0.022 * rnd()) * (1 + 0.5 * pour) : 0 });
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
    let shown = '';
    // (Set and shower are the showers'; the rest is what is seen of them.)
    const weather = createShowers(day), tick = weather.update;
    Object.assign(weather, {
        node, flakes,
        update(dt, eye) {
            tick(dt);
            // (What comes on harder as snow is thicker, and no more than that.)
            const { grey, rain, snow, wet } = weather, pour = weather.pour * (1 - day.cold), thick = snow * (0.6 + 0.4 * weather.pour), now = [grey, rain, thick, wet, pour].map((v) => v.toFixed(3)).join();
            if (now !== shown) {
                shown = now;
                breeze.fresh = 0.5 * grey * (1 - 0.7 * day.cold) + 0.5 * pour;
                scene.setWetness(wet);
                day.setWeather(grey, rain, pour, thick);
            }
            flakes.visible = thick > 0.005;
            if (flakes.visible) {
                const way = [breeze.way[0] * breeze.strength * 0.9, -1, breeze.way[1] * breeze.strength * 0.9];
                flakes.position = eye;
                for (const [k, v] of Object.entries({ snow: thick,...carry(slow, eye, dt, way, [0.65, 0.95, 1.3]) })) flakes.setShaderUniform(k, v);
            }
            node.visible = struck.visible = rain > 0.005;
            if (!node.visible) return;
            splash(dt, eye, rain, pour);
            const way = [breeze.way[0] * breeze.strength * 1.7, -7 - 1.8 * pour, breeze.way[1] * breeze.strength * 1.7];
            node.position = eye;
            for (const [k, v] of Object.entries({ rain, pour, way,...carry(drops, eye, dt, way, [0.8, 1, 1.2]) })) node.setShaderUniform(k, v);
        },
    });
    return weather;
}
