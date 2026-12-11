// rain.js — a shower over the lane now and then (showers.js), as the room has
// it: the sky closes, the drops fall beyond the window (fall.bk) and gather and run on its
// glass (wetpane.bk), the houses across are wetted and dry again after.
import { hook, Rows } from "/lib/nature/build.js";
import { random, smooth } from "/lib/nature/noise.js";
import { createShowers } from "/lib/nature/showers.js";

const DROPS = 5200, LOW = [-9, -2.9, -9.2], HIGH = [9, 7.5, -2.35];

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

    let ahead = 20;
    // (No snow in the lane: the room's year is not kept.)
    const weather = createShowers({ cold: 0 }, 8124), tick = weather.update, put = weather.set;
    Object.assign(weather, {
        node,
        /** How many drops are on the glass, 0 to 1. */
        beads: 0,
        /** Set it as it is at once: { grey, rain, wet, pour, beads }. */
        set(now) { put(now); weather.beads = now.beads ?? weather.beads; weather.update(0); },
        update(dt) {
            tick(dt);
            weather.beads = Math.min(1, Math.max(0, weather.beads + dt * (weather.rain > 0.1 ? weather.rain / 14 : -1 / 90)));
            day.grey = weather.grey;
            stuff.set('wet', weather.wet);
            // (None of it falls in the first frames, under the page's cover, but it is drawn, so that what draws it is built before the first shower.)
            node.visible = weather.rain > 0.01 || ahead-- > 0;
            if (node.visible) for (const [k, v] of Object.entries({ rain: weather.rain, through: day.through, lamp: [...lamp.at, lamp.node.intensity] })) node.setShaderUniform(k, v);
            for (const [k, v] of Object.entries({ through: day.through, beads: weather.beads, runs: 0.75 * smooth(0.25, 1, weather.beads) * smooth(0, 0.4, weather.rain + 0.15) })) day.glass.setShaderUniform(k, v);
        },
    });
    return weather;
}
