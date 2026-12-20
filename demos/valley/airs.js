// airs.js — what goes up from a thing: its smokes (lib/nature's smoke.bk) and
// its flames (shaders/blaze.bk), each marched through a box that stands about
// it, leaning on the air as the breeze has it.
import { createVeil, createWater } from "/app/flows.js";
import { hook } from "/lib/nature/build.js";

/** A fire's light, candela, for each m² its flames stand up (wide x tall). */
const CANDELA = 3200;
/** How bright its flames are, by the sun and by the moon (the night is day.js's, not a real one). */
const BY_DAY = 9000, BY_NIGHT = 190;
/** How wide the box about a smoke `tall` m high is, carried off as far as it ever is. */
const LEAN = 0.5, outOf = ({ wide, tall }) => LEAN * tall ** 1.35 + 1.6 * (0.5 * wide + 0.16 * tall);

/** One of a recipe's airs ({ kind, at, wide, tall, ... }, make/kit.js) in the scene; `own` is its own number. */
export async function createAir(scene, air, own, field) {
    if (air.kind === 'water') return createWater(scene, air, own, field);
    if (air.kind === 'veil') return createVeil(scene, air, own, field);
    const { kind, at, wide, tall, way: blown } = air, smokes = kind === 'smoke', out = smokes ? outOf(air) : 1.1 * wide + 0.35 * tall;
    const node = scene.createMesh({ name: kind, mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, scale: smokes ? [2 * out, tall, 2 * out] : blown ? [1.6, 1.6, 1.6].map((v) => v * tall + 4 * wide) : [2 * out, 1.5 * tall, 2 * out] });
    node.probed = false;
    node.visible = false;
    if (smokes) await hook(node, 'smoke', { foot: [0, 0, 0], tall, t: own, smoke: 0, steam: 0, glow: 0, lean: [0, 0], shape: [0.5 * wide, 0.16, 0.012], soot: air.dark, grey: 0 }, { field });
    else await hook(node, 'blaze', { foot: [0, 0, 0], t: own, wide: 0.5 * wide, tall, lit: 0, bright: 0, lean: [0, 0], up: [0, 1, 0], jet: blown ? 1 : 0 }, { field });
    const light = smokes ? null : scene.createLight({ type: 'point', color: [1, 0.43, 0.13], intensity: 0, range: Math.min(30, 8 + 14 * tall), radius: 0.12, castsShadow: true });
    const lean = [0, 0];
    let t = own, up = 0;
    return {
        kind, at, wide, tall, way: blown, part: air.part, node, foot: [0, 0, 0],
        /** How much of it there is now, 0 to 1. */
        get burns() { return up; },
        /** dt s on, its foot at `foot` and what is blown going `out` ([x, y, z], of length 1), `full` as high as it was made, the breeze `way` ([x, z]) at `strength`, the sky `grey`, the hour `dark`, 0 to 1. */
        update(dt, foot, full, { way, strength }, grey, dark, out = [0, 1, 0]) {
            t += dt;
            this.foot = foot;
            up += (full - up) * (1 - Math.exp(-dt / (blown ? 0.2 : 0.7)));
            for (const i of [0, 1]) lean[i] += ((blown ? 0 : smokes ? 0.8 : 0.5) * Math.min(LEAN, 0.45 * strength) * way[i] - lean[i]) * (1 - Math.exp(-dt / 0.6));
            node.visible = up > 0.01;
            if (light) {
                // (Its light dances with it.)
                const dance = 0.82 + 0.1 * Math.sin(t * 11.3 + 2 * Math.sin(t * 5.1)) + 0.08 * Math.sin(t * 23.7);
                light.intensity = CANDELA * wide * tall * up * dance;
                light.setPosition(...foot.map((v, i) => v + 0.4 * tall * out[i]));
            }
            if (!node.visible) return;
            node.setPosition(...foot.map((v, i) => v + (smokes ? 0.5 : blown ? 0.6 : 0.7) * tall * out[i]));
            const now = smokes ? { smoke: up * air.thick, steam: up * air.steam, grey } : { up: out, lit: up, bright: BY_DAY * (BY_NIGHT / BY_DAY) ** dark };
            for (const [k, v] of Object.entries({ t, foot, lean, ...now })) node.setShaderUniform(k, v);
        },
        destroy() { node.destroy(); light?.destroy(); },
    };
}
