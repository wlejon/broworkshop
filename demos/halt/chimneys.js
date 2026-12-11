// chimneys.js — smoke from the houses' kitchen chimneys (smoke.bk): thin at
// the pot, carried off on the breeze and spreading as it goes; every house
// has its fire in when it is cold, and only some in summer.
import { hook } from "/lib/nature/build.js";

/** How high the smoke goes before it is gone (m); its width at the pot, its widening a metre up, and its thinning. */
const TALL = 16, SHAPE = [0.12, 0.06, 0.0022];
/** How much thicker than a fire's going out a kitchen fire's smoke is. */
const THICK = 2.4;
/** The most it is carried off a metre up (m), and so how far out its box must go. */
const LEAN = 0.32, OUT = LEAN * TALL ** 1.35 + 1.6 * (SHAPE[0] + SHAPE[1] * TALL);

/** `tops` the chimney pots, from country.js; `field` the clouds' noise. */
export async function createChimneys(scene, { tops, field }) {
    const plumes = [];
    for (const [i, foot] of tops.entries()) {
        const node = scene.createMesh({ name: 'chimney smoke', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, position: [foot[0], foot[1] + TALL / 2, foot[2]], scale: [2 * OUT, TALL, 2 * OUT] });
        node.probed = false;
        await hook(node, 'smoke', { foot, tall: TALL, t: 0, smoke: 0, steam: 0, glow: 0, lean: [0, 0], shape: SHAPE }, { field });
        // (Some keep a fire in the summer through, for the kettle.)
        plumes.push({ node, summer: [0.45, 0, 0.3, 0, 0.5][i % 5], t: 17 * i });
    }
    let lean = [0, 0];
    return {
        plumes,
        /** How thick each house's smoke is, 0 to 1. */
        amount: (p, cold) => Math.min(1, p.summer + 0.85 * cold),
        update(dt, { breeze, cold }) {
            for (const i of [0, 1]) lean[i] += (LEAN * Math.min(1, breeze.strength) * breeze.way[i] - lean[i]) * (1 - Math.exp(-dt / 2));
            for (const p of plumes) {
                p.t += dt;
                const smoke = THICK * this.amount(p, cold);
                p.node.visible = smoke > 0.05;
                if (p.node.visible) for (const [k, v] of Object.entries({ t: p.t, smoke, lean })) p.node.setShaderUniform(k, v);
            }
        },
    };
}
