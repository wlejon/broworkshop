// shore.js — builds the cove in a scene: its ground, what grows on it, the
// sea, under the hour's light and the sky's clouds.
import { createDay } from "/lib/nature/day.js";
import { createYear } from "/lib/nature/year.js";
import { createClouds } from "/lib/nature/clouds.js";
import { createBreeze } from "/lib/nature/wind.js";
import { createWeather } from "/lib/nature/weather.js";
import { createHaze } from "/lib/nature/haze.js";
import { layered, loadScan } from "/lib/nature/scans.js";
import { createSea } from "/lib/nature/sea.js";
import { createSpray } from "/lib/nature/spray.js";
import { createLip } from "/lib/nature/lip.js";
import { createTerrain } from "/lib/nature/terrain.js";
import { landAt, inland, rockyAt, REACH, told } from "/app/land.js";
import { laying } from "/app/around.js";
import { createStones, createGrass } from "/app/strewn.js";
import { createGulls } from "/app/gulls.js";
import { createSanderlings } from "/app/sanderlings.js";

// The sun's and the moon's ways over the cove (day.js), which looks a little
// west of north: in summer the sun goes down into the sea off the western head.
const SUN = [[6, 4, 70], [8, 22, 95], [13, 58, 190], [17, 30, 275], [19.5, 7, 318], [20.5, -1.5, 331], [21.2, -6, 340], [22.5, -15, 355], [25, -22, 380], [28, -10, 410], [30, 3, 428]];
const MOON = [[21, -0.5, 40], [21.6, 3, 43], [22.2, 12, 47], [23, 21, 54], [26, 40, 100], [28.4, 14, 160], [30, -6, 190]];

/** The ground's height as drawn near by, the scans' relief on it: land.bk's `ground`. */
const groundOf = (scans) => (x, z) => {
    const r = rockyAt(x, z), dry = Math.min(1, Math.max(0, (inland(x, z) - 9) / 6));
    return landAt(x, z) + (1 - r) * dry * 0.03 * scans.soft.at(x / 2, z / 2) + r * 0.12 * scans.tide.at(x / 2.5, z / 2.5);
};

/** `step(part)` is told each of loading.js's parts as it is begun, and waited for. */
export async function createShore(scene, step) {
    await step('land');
    const scans = Object.fromEntries(['soft', 'ripple', 'strata', 'tide', 'grass', 'earth'].map((n) => [n, loadScan(n)]));
    const groundAt = groundOf(scans), breeze = createBreeze(scene, { mean: 0.75, heading: 0.25 });
    await step('sea');
    const sea = await createSea(scene, laying, {
        grid: { x: -128, z: -145, nx: 1024, nz: 672, cell: 0.25 },
        swell: { height: 0.95, period: 7.4, heading: 0.06 }, wind: { length: 15, heading: 0.35 },
    });
    await step('ground');
    const maps = layered([scans.soft, scans.ripple, scans.strata, scans.tide, scans.grass, scans.earth]);
    const terrain = await createTerrain(scene, laying, {
        relief: [scans.soft, scans.tide],
        uniforms: { sizes: [2, scans.ripple.size, scans.grass.size, scans.earth.size], rocks: [scans.strata.size, 2.5], fine: 0.6, reach: REACH, ...sea.shore.uniforms },
        textures: { scans: maps.matter, reliefs: maps.relief, told, ...sea.shore.textures },
        // (Nothing is seen of the bed where the sea is this deep.)
        wants: (x0, z0, side) => side > 300 || z0 + side > -190,
    });
    const about = [terrain.update], ground = terrain.node;
    const stones = await createStones(scene, scans, about), grass = await createGrass(scene, about);

    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    scene.setTemporalAA({ sharpness: 0.4 });
    sun.shadowNormalBias = 0.003;
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.3, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    scene.setSSR({ enabled: true, maxDistance: 120, steps: 64, thickness: 0.5 });
    const spray = await createSpray(scene, sea);
    await step('birds');
    const gulls = await createGulls(scene), sanderlings = await createSanderlings(scene, { sea, groundAt });
    await step('sky');
    const clouds = await createClouds(scene, sea.node, sun);
    const lip = await createLip(scene, sea, clouds.field);
    const haze = await createHaze(scene, { density: 0.0009, height: 12, water: [sea.node] });
    const day = createDay(scene, { sun, ground: [0.2, 0.185, 0.155], haze, clouds, sunWay: SUN, moonWay: MOON });
    const weather = await createWeather(scene, { day, breeze, groundAt });
    const year = createYear(scene, { plants: [ground, ...grass], others: [], onTurn: (now) => day.setYear(now) });
    year.apply(1);
    sea.settle(40);

    let here = [0, 2, 0];
    const update = (dt) => {
        day.update(dt);
        year.update(dt);
        weather.update(dt, here);
        breeze.update(dt);
        clouds.update(dt, breeze.way, here);
        sea.update(dt, breeze);
        lip.update();
        spray.update(dt, here, breeze);
        gulls.update(dt, here, day);
        sanderlings.update(dt, here, day);
    };
    const stand = (eye) => {
        here = [...eye];
        sea.lay(eye);
        for (const lay of about) lay(eye);
    };
    return { scene, day, year, weather, sun, haze, clouds, breeze, sea, spray, gulls, sanderlings, ground, stones, grass, groundAt, update, stand, round: (x, z) => [x, z], far: 30000 };
}

/** Where the cove is looked at from. */
export const VIEWS = {
    beach: { eye: [4, 1.6, 14], at: [-14, 0.2, -30], fov: 50 },
    wash: { eye: [-3, 0.75, 6], at: [-16, 0.1, -14], fov: 46 },
    along: { eye: [-30, 1.6, 6], at: [10, 0.6, -6], fov: 50 },
    head: { eye: [-80, 1.7, -24], at: [-20, 0, -52], fov: 50 },
    rocks: { eye: [34, 1.5, 4], at: [56, 2.2, -24], fov: 50 },
    dune: { eye: [10, 1.7, 40], at: [-10, 0, -40], fov: 46 },
    above: { eye: [50, 55, 95], at: [-12, 0, -40], fov: 46 },
};
