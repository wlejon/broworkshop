// light.js — the hour in the room: the sun in at the window, the sky's light
// through each quarter of it, the lamps when it goes, and how an eye indoors
// is set for it all.
import { SUN_LUX, sunDirection } from "/lib/kit/sky.js";
import { HOURS, along, keepsClock, runs } from "/lib/nature/clock.js";
import { smooth } from "/lib/nature/noise.js";
import { ROOM } from "/app/shell.js";

// The window looks south, up -z: the sun comes round to it from the left.
const SUN = [[6, -6, -78], [7, 2, -68], [8, 11, -56], [10, 25, -30], [12.5, 33, 2], [15, 27, 32], [17, 15, 52], [18.8, 4, 68], [20, -5, 80], [21.3, -14, 92], [22.6, -26, 110], [25, -45, 160], [28, -30, 230], [30, -6, 282]];
const MOON = [[19.4, 14, -50], [21, 27, -34], [23, 40, -4], [26, 34, 36], [29, 14, 62], [30, 6, 70]];
const HANDOVER = -9, MOON_LUX = 24, TWILIGHT_GAIN = 36;
/** The share of the light outside that an eye set for the room is let see of it, and of the sun that comes in. */
const DIMS = 0.16;
export const SUNNY = 0.2;
/** The share of what comes in that has been round the pale walls so often as to be everywhere, over what the engine's bounce carries. */
const AROUND = 0.012;

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** `panes` is where the window's glass is and `lane` the lamp outside (shell.js); onTurn(day) is told as the hour is set. */
export function createDaylight(scene, { panes, lane, stuff, lamps, onTurn }) {
    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    sun.shadowNormalBias = 0.002;
    const { x: X, back, front, high } = ROOM;
    // Indoors, as far as the glass, no open sky lights things, but by the window.
    const till = panes.z - 0.04;
    const within = scene.createInteriorVolume({ position: [0, high / 2 - 0.02, (back + 0.06 + till) / 2], size: [2 * X + 0.12, high + 0.12, back + 0.06 - till], skyVisibility: 0, sunVisibility: SUNNY, ambientColor: [1, 1, 1], ambientIntensity: 0, blendDistance: 0.03, affectExposure: false });
    const quarters = [];
    // (In the plane of the glass: what faces the room in its frame is against the light.)
    for (const x of [-1, 1]) for (const y of [0.5]) {
        const light = scene.createLight({ type: 'spot', castsShadow: true, radius: 0.3, range: 9, innerAngle: 0.2, outerAngle: 1.28, direction: [0, -0.12, 1], position: [panes.middle + x * (panes.light / 2 + 0.03), panes.low + y * panes.tall, panes.z + 0.012] });
        quarters.push(light);
    }
    const glass = scene.createMesh({ name: 'window glass', data: new Mesh({
        positions: new Float32Array([panes.left, panes.low, 0, panes.right, panes.low, 0, panes.left, panes.low + panes.tall, 0, panes.right, panes.low + panes.tall, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    }), color: [0, 0, 0, 1 - DIMS], roughness: 0.04, castsShadow: false, position: [0, 0, panes.z - 0.005] });

    let wanted = null, lit = 0;
    const day = {
        hour: HOURS.morning, elevation: 20, dark: 0, sun, quarters, glass, within,
        /** The light about in the room, for the dust in it. */
        round: [0, 0, 0],
        /** How far the lamps are up, 0 to 1; asked(on) has them lit or out whatever the hour. */
        get lamps() { return lit; },
        get lit() { return (wanted ?? day.dusk) > 0.5; },
        asked(on) { wanted = on ? 1 : 0; },
        dusk: 0,
        /** How far the sky is closed (rain.js), and the share of the light outside that is let in to the eye. */
        grey: 0, through: DIMS,
        apply(hour) {
            day.hour = ((hour % 24) + 24) % 24;
            const h = day.hour < 6 ? day.hour + 24 : day.hour, [el, hd] = along(SUN, h), [mel, mhd] = along(MOON, h), moonlit = el < HANDOVER, dark = smooth(3, -8, el);
            Object.assign(day, { elevation: el, dark });
            stuff.set('dark', smooth(0, -5, el));
            const was = day.dusk;
            const shut = smooth(0.1, 0.95, day.grey);
            day.dusk = smooth(5 + 14 * shut, 1 + 14 * shut, el);
            // (What was asked for holds until the hour itself would have it so.)
            if (wanted !== null && Math.round(was) !== Math.round(day.dusk)) wanted = null;
            const low = smooth(26, 0, el);
            sun.direction = moonlit ? sunDirection(mel, mhd) : sunDirection(el, hd);
            sun.color = moonlit ? [0.62, 0.8, 1.1] : [1, 1, 1];
            sun.intensity = moonlit ? MOON_LUX * smooth(HANDOVER, HANDOVER - 4, el) : SUN_LUX * TWILIGHT_GAIN ** smooth(-2, HANDOVER, el);
            // (The sky is lit by it however closed: what it lights below is left without.)
            day.sunny = SUNNY * (1 - 0.985 * shut);
            within.sunVisibility = day.sunny;
            stuff.set('shut', shut);
            scene.setAtmosphere({ turbidity: moonlit ? 1.8 : 3.2, ozone: [1.85e-6, 1.2e-6, 0.1e-6], groundAlbedo: [0.2, 0.17, 0.13], cloudCover: moonlit ? 0.1 : 0.35, overcast: shut });
            // What the sky sends in: its brightness (nits), and its colour by the hour. (A closed sky is the darker, and greyer.)
            const nits = (5200 * smooth(-3, 24, el) + 620 * smooth(-7, 3, el)) * (1 - 0.55 * shut) + 3 * dark;
            const color = mix(mix(mix([1, 0.95, 0.88], [1, 0.74, 0.5], low * smooth(-2, 4, el)), [1, 0.98, 0.94], 0.85 * shut), [0.42, 0.6, 1.0], smooth(3, -5, el));
            // (By night with the lamps lit it is nothing beside them.)
            for (const q of quarters) { q.color = color; q.intensity = nits * panes.light * panes.tall * 2 / quarters.length * (1 - 0.95 * dark * lit); }
            within.ambientColor = color;
            within.ambientIntensity = AROUND * nits;
            day.round = color.map((c) => 0.03 * nits * c);
            stuff.set('round', day.round);
            // (The sky outside is dimmed the less, the less of it there is.)
            day.through = DIMS + (0.72 - DIMS) * Math.max(dark, 0.17 * shut);
            lane.node.intensity = lane.full * smooth(1, -4, el);
            // (The evening's lift makes up the sun's going; under a closed sky there is less of it to make up.)
            day.ev = 9.2 - 2.4 * smooth(26, 2, el) * (1 - 0.55 * shut) - 3.3 * smooth(4, -6, el) - 0.9 * shut * smooth(-4, 6, el);
            expose();
            scene.setToneMap({ mode: 'agx', whiteBalance: 5600 - 500 * dark, nightVision: 0 });
            const stars = smooth(-5, -12, el) * (1 - smooth(0.1, 0.5, day.grey));
            if (stars > 0) scene.setStarfield({ starCount: 1600, starSize: 10 * stars, rotation: h * 0.26 });
            else scene.setStarfield(null);
            onTurn?.(day);
        },
    };
    const expose = () => scene.setExposure({ mode: 'fixed', ev: day.ev - 1.2 * day.dark * (1 - lit) });
    const light = (v) => {
        lit = v;
        for (const l of lamps.lights) l.node.intensity = l.full * lit * lit;
        stuff.set('lamps', lit);
        expose();
    };
    runs(day);
    // (Its clocks keep the month's day: a December sun is up from 8:05 to 15:55 by them, a June one the whole of SUN.)
    day.long = 0.5 + 0.5 * Math.cos(2 * Math.PI * (new Date().getMonth() + 0.5 - 5.7) / 12);
    keepsClock(day, SUN);
    const turn = day.update;
    day.update = (dt) => {
        turn(dt);
        const to = day.lit ? 1 : 0;
        if (Math.abs(to - lit) > 1e-3) light(lit + (to - lit) * (1 - Math.exp(-dt / 0.5)));
        else if (lit !== to) light(to);
    };
    /** At once as the hour has it, with nothing still warming. */
    day.settle = () => light(day.lit ? 1 : 0);
    day.apply(day.hour);
    light(0);
    return day;
}
