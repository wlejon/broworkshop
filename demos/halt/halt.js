// halt.js — builds the halt in a scene: its country, the line through it and
// the crossing, the platform with its lamps, the railcar and its working,
// under the hour's light and the weather.
import { createDay } from "/lib/nature/day.js";
import { createYear } from "/lib/nature/year.js";
import { createClouds } from "/lib/nature/clouds.js";
import { createBreeze } from "/lib/nature/wind.js";
import { createWeather } from "/lib/nature/weather.js";
import { createHaze } from "/lib/nature/haze.js";
import { createLamps } from "/lib/nature/lamps.js";
import { createRoofs } from "/lib/nature/roofs.js";
import { createStuff } from "/lib/nature/stuff.js";
import { layered, loadScan } from "/lib/nature/scans.js";
import { createTerrain } from "/lib/nature/terrain.js";
import { REACH, random, smooth, told } from "/app/land.js";
import { laying } from "/app/around.js";
import { createBallast, createBirches, createGrass } from "/app/strewn.js";
import { createBirds } from "/app/birds.js";
import { createCattle } from "/app/cattle.js";
import { createHedges, createHouses } from "/app/country.js";
import { createChimneys } from "/app/chimneys.js";
import { createFallen } from "/app/fallen.js";
import { setHeather } from "/lib/nature/heather.js";
import { createPlatform, PLANTED, ROOFS } from "/app/platform.js";
import { createTrack } from "/app/track.js";
import { createRailcar } from "/app/railcar.js";
import { createService } from "/app/service.js";
import { OF, POWER } from "/app/matters.js";
import { floorAt, goRound } from "/app/walls.js";

// The sun's and the moon's ways over the halt (day.js): the line runs north
// and south, and the sun goes down behind the fields over the line from the platform.
const SUN = [[6, 4, 62], [8, 21, 88], [13, 55, 180], [17, 29, 264], [19.5, 6.5, 300], [20.5, -1.5, 312], [21.2, -6, 320], [22.5, -15, 336], [25, -22, 362], [28, -10, 395], [30, 3, 420]];
const MOON = [[21, 3, 96], [22.2, 14, 110], [23, 22, 122], [26, 38, 170], [28.4, 14, 230], [30, -6, 262]];
/** The hour it is first seen at. */
const OPENS = 21.35;
/** How far the sun is up (degrees) when the lamps are lit. */
const LIGHTING = 3;

/** `step(part)` is told each of loading.js's parts as it is begun, and waited for. */
export async function createHalt(scene, step) {
    const rnd = random(2108);
    await step('land');
    const scans = Object.fromEntries(['gravel', 'earth', 'grass', 'litter', 'rock', 'bark'].map((n) => [n, loadScan(n)]));
    const breeze = createBreeze(scene, { mean: 0.5, heading: 1.1 });
    await step('ground');
    const maps = layered([scans.gravel, scans.earth, scans.grass, scans.litter]);
    const terrain = await createTerrain(scene, laying, {
        relief: [scans.gravel, scans.earth],
        uniforms: { sizes: [1, scans.earth.size, scans.grass.size, scans.litter.size], fine: 0.7, reach: REACH, rain: 0, pour: 0, stand: 0 },
        textures: { scans: maps.matter, reliefs: maps.relief, told }, wants: () => true,
    });
    const about = [terrain.update], ground = terrain.node;
    const stones = await createBallast(scene, scans, about);
    await step('grass');
    const grass = await createGrass(scene, about);
    await step('birches');
    const birches = await createBirches(scene, scans);
    await step('hedges');
    const hedges = await createHedges(scene, scans);

    await step('sky');
    const sun = scene.createLight({ type: 'directional', castsShadow: true }), clouds = await createClouds(scene, null, sun), field = clouds.field;
    const lamps = createLamps(scene, 40), roofs = createRoofs([...ROOFS, { box: [0, -1e6, 0, -1e6], y: 3.4 }]);
    await step('line');
    const stuff = createStuff(scene, {
        of: OF, uniforms: { glow: 0, inside: 0, rain: 0, pour: 0, stand: 0 }, textures: { field, gravel: scans.gravel.matter },
        dressed: (node) => roofs.tell(node),
        // (By lengths of the line, that what is out of sight is not drawn.)
        groupOf: ([x, , z]) => (Math.abs(x) > 40 ? `house ${Math.round(x)}` : z === 0 ? 'rails' : z === 0.001 ? 'wires' : z === 0.002 ? 'fences' : z < -50 ? 'crossing' : 'halt'),
        unshadowing: ['light', 'lit', 'ceiling', 'pane', 'night', 'line', 'strand', 'ember'],
    });
    const lights = [], track = createTrack(stuff, rnd, lights);
    await step('halt');
    const platform = createPlatform(stuff, rnd);
    lights.push(...platform.lights);
    const chimneys = await createChimneys(scene, { tops: createHouses(stuff, lights), field });
    await step('car');
    const car = createRailcar(scene, stuff, { lamps });
    roofs.all[roofs.all.length - 1] = car.roof;
    await step('polish');
    const still = await stuff.done();

    for (const l of lights) {
        const { at, cone, shadow, range, color = [1, 0.68, 0.40] } = l;
        l.node = scene.createLight({ type: cone ? 'spot' : 'point', position: at, color, intensity: 0, range, radius: 0.06, castsShadow: shadow, ...(cone ? { direction: [0, -1, 0], innerAngle: cone * 0.72, outerAngle: cone } : {}) });
        lamps.add(l.node, { cone, air: l.inside ? 0 : 1 });
        // (Each comes up in its own time.)
        Object.assign(l, { late: rnd(), up: 0 });
    }

    scene.setTemporalAA({ sharpness: 0.4 });
    sun.shadowNormalBias = 0.003;
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.25, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    scene.setSSR({ maxDistance: 30, steps: 64, thickness: 0.4 });
    scene.setBloom({ threshold: 2.5, intensity: 0.5, radius: 2 });
    const haze = await createHaze(scene, { density: 0.0032, height: 9, lamps });
    const day = createDay(scene, { sun, ground: [0.1, 0.11, 0.065], haze, clouds, sunWay: SUN, moonWay: MOON, rods: 0.4, under: 0.25 });
    const weather = await createWeather(scene, { day, breeze, lamps, roofs, groundAt: floorAt });
    const fallen = await createFallen(scene, { stands: birches.stands, breeze }), heather = await setHeather(scene, PLANTED, rnd);
    const year = createYear(scene, { plants: [ground, heather, ...birches.nodes, ...hedges.nodes, ...grass], others: fallen.nodes, onTurn: (now) => day.setYear(now) });
    day.apply(OPENS);
    year.apply(2);
    weather.set({ grey: 1, rain: 1, wet: 1 });

    const cattle = await createCattle(scene, [...birches.stands, ...hedges.trees]), birds = await createBirds(scene);
    const service = createService({ car, crossing: track.crossing, signals: track.signals });

    // What the car's paint and glass and the wet platform mirror of the halt and its trees, but not of the car. Taken as the
    // light changes, and again when that has gone round.
    const mirror = scene.createReflectionProbe({ position: [2.6, 2.1, 6], size: [26, 14, 76], resolution: 256 });
    mirror.updateMode = 'manual';
    // (Nor of what is too small to be told in it: each face of it would draw every blade and stone.)
    for (const n of [...car.all, ...cattle.nodes, ...fallen.nodes, fallen.aloft, ...grass, ...stones]) n.probed = false;
    let mirrored = null, since = 0;
    const reflect = (dt) => {
        const before = since, now = [day.elevation, 14 * warm, 8 * day.grey, 5 * day.white];
        since += dt;
        const turned = !mirrored || (since > 0.6 && Math.hypot(...now.map((v, i) => v - mirrored[i])) > 1.5), settled = before < 2 && since >= 2;
        if (!(turned || settled)) return;
        mirror.capture({ spread: true });
        if (turned) { mirrored = now; since = 0; }
    };

    let here = [0, 2, 0], stand = 1, wanted = null, dusk = null, warm = 0, told_ = '';
    const halt = {
        scene, day, year, weather, sun, haze, clouds, breeze, chimneys, lamps, roofs, lights, track, platform, car, service, stuff, still, ground, stones, grass, birches, hedges, cattle, birds, fallen, mirror, about, far: 12000,
        keys: {
            car: {
                icon: '<path d="M5 7 A3 3 0 0 1 8 4.5 H16 A3 3 0 0 1 19 7 V16.5 H5 Z"/><path d="M5 12 H19 M12 4.5 V12"/><path d="M8 19.5 L9.5 16.5 M16 19.5 L14.5 16.5"/>',
                act: () => service.call(), tip: () => (service.stage === 'away' ? 'Ring for the next car' : service.stage === 'coming' ? 'It is on its way' : service.stage === 'standing' ? 'It is here' : 'It has just gone'), on: () => service.stage !== 'away', off: () => service.stage !== 'away',
            },
            lamp: {
                icon: '<path d="M12 20 V8 A4 4 0 0 1 19 8"/><path d="M16.5 8 H21.5 L20.5 10.5 H17.5 Z"/><path d="M9.5 20 H14.5"/>',
                act: () => { wanted = halt.lit ? 0 : 1; }, tip: () => (halt.lit ? 'Put the lamps out' : 'Light the lamps'), on: () => halt.lit,
            },
        },
        /** Whether the lamps are lit, or being lit. */
        get lit() { return (wanted ?? dusk) > 0.5; },
        /** How far up the rooms' and the car's are, 0 to 1. */
        get warm() { return warm; },
        groundAt: floorAt,
        stand(eye) {
            here = [...eye];
            for (const lay of about) lay(eye);
        },
        round: (x, z) => goRound(here, x, z, car),
        update(dt) {
            day.update(dt);
            year.update(dt);
            weather.update(dt, here);
            breeze.update(dt);
            clouds.update(dt, breeze.way, here);
            chimneys.update(dt, { breeze, cold: day.cold, service, grey: weather.grey });
            service.update(dt);
            cattle.update(dt, here, { car, speed: service.speed, year, rain: weather.rain });
            birds.update(dt, here, day);
            fallen.update(dt, here, { car, speed: service.speed, falling: year.falling, strewn: year.strewn, wet: weather.wet });
            light(dt);
            reflect(dt);
            roofs.update();
            lamps.update();
            // The puddles fill as it rains, the faster the harder, and are long in going.
            stand = Math.max(0, Math.min(1, stand + dt * (weather.rain > 0.1 ? (0.4 + weather.pour) * weather.rain / 60 : -1 / 700))) * (1 - 0.5 * day.cold);
            const now = [weather.rain, weather.pour, stand].map((v) => v.toFixed(3)).join();
            if (now !== told_) {
                told_ = now;
                for (const [k, v] of Object.entries({ rain: weather.rain, pour: weather.pour, stand })) { stuff.set(k, v); ground.setShaderUniform(k, v); }
            }
            // The clock over the waiting room's door.
            const turn = (node, a) => node.setRotation(0, 0, Math.sin(-a / 2), Math.cos(-a / 2));
            for (const h of platform.hands) { turn(h.hour, (day.hour % 12) / 12 * 2 * Math.PI); turn(h.minute, Math.floor((day.hour % 1) * 60 + 1e-6) / 60 * 2 * Math.PI); }
        },
        /** At once as the hour has it, with nothing still warming. */
        settle() { light(0); warm = halt.lit ? 1 : 0; for (const l of lights) { l.up = warm; if (warm) l.wait = 0; } light(0); },
    };

    let shone = -1;
    function light(dt) {
        const was = dusk;
        dusk = day.elevation < LIGHTING || (day.grey > 0.8 && day.elevation < LIGHTING + 6) ? 1 : 0;
        // (What was asked for holds until the hour itself would have it so.)
        if (was !== null && was !== dusk) wanted = null;
        const to = halt.lit ? 1 : 0;
        for (const l of lights) {
            // (The line's own lamps are lit by the line, and are lost in the day.)
            if (l.own) { l.node.intensity = POWER * l.full * l.lit * smooth(4, -4, day.elevation); continue; }
            l.wait = to ? Math.max(0, (l.wait ?? 2.5 * l.late) - dt) : 2.5 * l.late;
            const up = to && l.wait <= 0 ? 1 : 0;
            l.up += (up - l.up) * (1 - Math.exp(-dt / (up ? 0.55 : 0.12)));
            if (Math.abs(up - l.up) < 2e-3) l.up = up;
            l.node.intensity = POWER * l.full * l.up * l.up;
        }
        warm += (to - warm) * (1 - Math.exp(-dt / 0.4));
        if (Math.abs(to - warm) < 2e-3) warm = to;
        if (warm === shone) return;
        shone = warm;
        stuff.set('inside', warm);
        car.light(warm);
        for (const h of platform.hands) h.face.emissive = 60 * warm;
    }
    halt.settle();
    return halt;
}

/** Where the halt is looked at from. */
export const VIEWS = {
    platform: { eye: [5.1, 1.62, 17.5], at: [1.2, 1.9, -12], fov: 52 },
    shelter: { eye: [2.2, 1.6, 8.6], at: [4.7, 2.3, -5], fov: 58 },
    inside: { eye: [5.35, 1.5, -5.2], at: [5.0, 1.72, 2], fov: 62 },
    across: { eye: [-9.5, 1.65, 11], at: [3.5, 1.9, -3], fov: 48 },
    line: { eye: [0.2, 1.5, 62], at: [0.6, 1.6, 0], fov: 34 },
    crossing: { eye: [10.2, 1.62, -64.9], at: [-2, 1.75, -66.6], fov: 54 },
    yard: { eye: [15, 1.6, -27], at: [5.2, 2.4, -4], fov: 50 },
    above: { eye: [42, 26, 48], at: [0, 1, -14], fov: 44 },
};
