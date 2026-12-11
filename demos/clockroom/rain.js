// rain.js — a shower over the lane now and then (showers.js), as the room has
// it: the sky closes, the drops fall beyond the window (fall.bk) and gather and run on its
// glass (wetpane.bk), the houses across are wetted and dry again after.
import { hook, Rows } from "/lib/nature/build.js";
import { random, smooth } from "/lib/nature/noise.js";
import { createShowers } from "/lib/nature/showers.js";
import { WINDOW } from "/app/shell.js";

/** How cold each month of the year is, January first. */
const COLD = [1, 1, 0.6, 0, 0, 0, 0, 0, 0, 0, 0.3, 1];
const DROPS = 15600, LOW = [-9, -2.9, -9.2], HIGH = [9, 7.5, -2.35];

/** `lamp` is the lane's ({ at, full }, shell.js), and `panes` where the window's are. */
export async function createRain(scene, { day, stuff, lamp, panes }) {
    const rnd = random(8123), rows = new Rows();
    for (let i = 0; i < DROPS; i++) rows.add(0, 0, 0, 1, 0, 0, 0, rnd(), rnd(), rnd(), (i + 0.5) / DROPS);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'rain', mesh, capacity: DROPS, instances: rows.data, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true, position: [0, 2, -6] });
    node.cullMargin = 12;
    node.visible = false;
    await hook(node, 'fall', { low: LOW, high: HIGH, rain: 0, snow: 0, through: day.through, lamp: [...lamp.at, 0] });
    const [across, up] = WINDOW.panes, grid = (grown) => [panes.low, panes.tall, up, grown];
    await hook(day.glass, 'wetpane', { through: day.through, beads: 0, runs: 0, sashes: [panes.left, panes.middle + 0.03, panes.light, across / 2], rows: grid(0) });

    let ahead = 20;
    // (The room keeps the year by the calendar on its wall: in its winter months what falls is snow.)
    day.cold = COLD[new Date().getMonth()];
    const weather = createShowers(day, 8124), tick = weather.update, put = weather.set;
    Object.assign(weather, {
        node,
        /** How many drops are on the glass, how much snow lies in the lane, and how far frost has grown on the panes, 0 to 1. */
        beads: 0, lying: 0, frost: 0,
        /** How far frost would grow on the panes now: on a cold night, and till the morning has warmed the room. */
        frosty() { const h = day.clock ?? day.hour; return day.cold * Math.max(day.dark, h < 12 ? 1 - smooth(8.5, 11.5, h) : 0); },
        /** Set it as it is at once: { grey, rain, wet, pour, beads, lying, frost }. */
        set(now) { put(now); for (const k of ['beads', 'lying', 'frost']) weather[k] = now[k] ?? weather[k]; weather.update(0); },
        update(dt) {
            tick(dt);
            // (It grows over a minute or two, and goes in less.)
            const frosty = weather.frosty(), was = weather.frost;
            weather.frost = frosty > was ? Math.min(frosty, was + dt * ((frosty - was) / 70 + 0.002)) : Math.max(frosty, was - dt / 45);
            day.glass.setShaderUniform('rows', grid(weather.frost));
            weather.beads = Math.min(1, Math.max(0, weather.beads + dt * (weather.rain > 0.1 ? weather.rain / 14 : -1 / 90)));
            // (Snow lies over a few minutes of falling, and goes slowly, faster when it rains on it.)
            weather.lying = Math.min(1, Math.max(0, weather.lying + dt * (weather.snow > 0.1 ? weather.snow / 150 : -(1 - day.cold * 0.8) / 900 - weather.rain / 120)));
            day.grey = weather.grey;
            stuff.set('wet', weather.wet);
            stuff.set('snow', weather.lying);
            // (None of it falls in the first frames, under the page's cover, but it is drawn, so that what draws it is built before the first shower.)
            node.visible = weather.rain + weather.snow > 0.01 || ahead-- > 0;
            if (node.visible) for (const [k, v] of Object.entries({ rain: weather.rain, snow: weather.snow, through: day.through, lamp: [...lamp.at, lamp.node.intensity] })) node.setShaderUniform(k, v);
            for (const [k, v] of Object.entries({ through: day.through, beads: weather.beads, runs: 0.75 * smooth(0.25, 1, weather.beads) * smooth(0, 0.4, weather.rain + 0.15) })) day.glass.setShaderUniform(k, v);
        },
    });
    return weather;
}
