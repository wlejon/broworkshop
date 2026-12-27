// scene.js — where Gustwork is played: a needle of rock over a sea of cloud at the
// last light, with a storm coming, and on it the tower of lanterns.
import { cloudField } from "/lib/nature/clouds.js";
import { hook, grid } from "/lib/nature/build.js";
import { block, clamp, melt, noise, rough, shape } from "/lib/together/forms.js";
import { Gathered, rod } from "/lib/nature/made.js";
import { LEDGES } from "./places.js";
import { pine } from "./pine.js";
import { createLanterns } from "./lanterns.js";

/** The rock: a needle broken in slanting beds, with a place to build on at y 0 and two ledges before it (LEDGES), one lower than the other. */
function rockAt(x, y, z) {
    const down = -y, wide = 5.3 + 0.10 * Math.max(0, down) + 0.5 * noise(x * 0.3, y * 0.22, 3), deep = 1.75 + 0.16 * Math.max(0, down);
    const a = block(x, y + 14, z + 0.2, [0, 0, 0], [wide, 14, deep], 0.5), step = ({ y: top, z: out }, k) => block(x, y - top + 14, z - out + 0.4, [0.1, 0, 0], [wide + 0.45 + 0.2 * k, 14, 1.0 + 0.10 * Math.max(0, down + top)], 0.3);
    let d = melt(melt(a, step(LEDGES[0], 0), 0.2), step(LEDGES[1], 1), 0.2);
    // Buttresses stand out from it lower down, broken off at heights of their own.
    for (const [bx, bz, top, r] of [[-4.6, 2.4, 2.7, 1.3], [4.9, 1.6, 3.6, 1.5], [1.4, 4.4, 4.4, 1.4], [-1.9, 4.7, 5.6, 1.6], [6.0, -0.8, 6.2, 1.7], [-6.0, 0.2, 4.6, 1.5]]) d = melt(d, block(x, y + top + 12, z, [bx, 0, bz], [r + 0.06 * Math.max(0, down - top), 12, r], 0.35), 0.5);
    return d;
}
const cracks = (x, y, z) => {
    const under = clamp(-y * 1.6 + 0.25), bed = y * 1.35 + 0.42 * x + 0.25 * noise(x * 0.5, y * 0.5, z * 0.5), k = Math.floor(bed), f = bed - k;
    const col = noise(x * 0.9 + k * 3.7, k * 1.9, z * 0.9);
    return under * (0.34 * col + 0.10 * Math.min(1, 6 * f) * (1 - f)) + 0.05 * rough(x * 2.4, y * 2.4, z * 2.4) * (0.35 + under);
};

export async function createScene(canvas) {
    const scene = canvas.getContext('scene'), field = await cloudField();
    const sun = [0.44, 0.06, -0.9], l = Math.hypot(...sun), to = sun.map((v) => v / l);
    scene.setAtmosphere(null);
    scene.setAmbient({ color: [0.16, 0.30, 0.48], intensity: 0.10 });
    scene.setExposure({ mode: 'fixed', ev: 0, compensation: 0.35 });
    scene.setToneMap({ mode: 'aces' });
    scene.setBloom({ threshold: 0.8, intensity: 0.16, radius: 1.8 });
    scene.setTemporalAA({ sharpness: 0.45 });
    scene.setSSAO({ radius: 0.5, intensity: 1.1, bias: 0.01 });
    scene.setBounce({ voxel: 0.25, intensity: 1.3 });
    const light = scene.createLight({ type: 'directional', color: [1, 0.50, 0.26], intensity: 0.35, castsShadow: true });
    light.direction = to.map((v, i) => (i === 1 ? -0.14 : -v));
    // The cold light of the open sky from where one looks, so that nothing before the glow goes black.
    const cold = scene.createLight({ type: 'directional', color: [0.36, 0.62, 0.95], intensity: 0.30, castsShadow: false });
    cold.direction = [0.35, -0.55, -0.75];

    const dome = grid(64, 32, (u, v, out) => { const a = u * 2 * Math.PI, b = (v - 0.5) * Math.PI; out.p = [900 * Math.cos(a) * Math.cos(b), 900 * Math.sin(b), 900 * Math.sin(a) * Math.cos(b)]; out.uv = [u, v]; });
    const storm = scene.createMesh({ name: 'storm', data: dome, castsShadow: false, doubleSided: true });
    await hook(storm, 'storm', { sun: to, storm: 0.25, glow: [9, 1, 0, 1] }, { field: field.texture });
    const rock = async (name, mesh, at, turn = 0) => {
        const node = scene.createMesh({ name, data: mesh, position: at, castsShadow: true });
        node.setRotation(0, Math.sin(turn / 2), 0, Math.cos(turn / 2));
        await hook(node, 'rock', {}, { field: field.texture });
        node.hookStill = true; return node;
    };
    await rock('needle', shape(rockAt, { from: [-9, -15, -4], to: [9, 0.6, 7], cell: 0.085, relief: cracks }), [0, 0, 0]);
    // Pennants on a pole at each end of the rock: they show what wind there is.
    const silks = [], poles = new Gathered();
    for (const [i, [x, y, z, long, wide, tint]] of [[-5.1, 5.4, -0.9, 0.62, 0.17, [0.55, 0.035, 0.022]], [-5.1, 4.75, -0.9, 0.40, 0.12, [0.60, 0.40, 0.20]], [4.5, 5.0, -1.2, 0.46, 0.13, [0.55, 0.035, 0.022]]].entries()) {
        const mesh = grid(90, 4, (u, v, out) => { out.p = [u, v, 0]; out.uv = [u, v]; out.c = [long, wide, 0, 1]; });
        const node = scene.createMesh({ name: 'silk ' + i, data: mesh, position: [x, y, z], castsShadow: true, doubleSided: true });
        await hook(node, 'silk', { wind: [-0.6, 0, 0, 0], tint: [...tint, i * 0.37] }); node.cullMargin = 7;
        silks.push(node);
    }
    for (const [x, h, z] of [[-5.1, 5.6, -0.9], [4.5, 5.15, -1.2]]) poles.add(rod(0.035, h + 0.5, 10), 0, { at: [x, -0.5, z] });
    scene.createMesh({ name: 'poles', data: poles.mesh(), color: [0.03, 0.02, 0.017], roughness: 0.5, vertexColorTint: false, castsShadow: true });
    const trees = [];
    for (const [i, [at, tall, lean]] of [[[5.15, -0.35, 0.3], 3.0, 1], [[-5.5, -2.9, 2.9], 2.1, -1], [[6.6, -3.6, 1.8], 2.2, 1]].entries()) {
        const { wood, green } = pine(i + 3, tall, lean);
        for (const [name, data, doubleSided] of [['pine', wood, false], ['needles', green, true]]) { const node = scene.createMesh({ name, data, position: at, castsShadow: true, doubleSided }); await hook(node, 'pine', { wind: [0, 0, 0, 0] }); trees.push(node); }
    }
    const lamps = Array.from({ length: 6 }, () => scene.createLight({ type: 'point', color: [1, 0.55, 0.22], intensity: 0, range: 14, castsShadow: false }));
    const lanterns = await createLanterns(scene, field);
    return {
        scene, lanterns, storm, light, lamps,
        /** -1 to 1: how hard it blows, below 0 to the left. */
        wind(w) { for (const n of [...silks, ...trees]) n.setShaderUniform('wind', [w, 0, 0, 0]); },
        /** The lanterns that stand: how high, about which x, how bright all in all. */
        glow(high, x, bright, wind) {
            storm.setShaderUniform('glow', [high, bright, x, wind]);
            lamps.forEach((o, i) => { o.position = [x + (i % 2 ? 1.6 : -1.6), 0.5 + (high - 0.5) * (i + 0.5) / lamps.length, 1.9]; o.intensity = bright * 5; });
        },
    };
}
