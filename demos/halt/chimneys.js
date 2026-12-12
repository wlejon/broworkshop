// chimneys.js — smoke from the houses' kitchen chimneys (smoke.bk): thin at
// the pot, carried off on the breeze and spreading as it goes; every house
// has its fire in when it is cold, and only some in summer.
import { hook } from "/lib/nature/build.js";

/** How high the smoke goes before it is gone (m); its width at the pot, its widening a metre up, and its thinning. */
const TALL = 16, SHAPE = [0.12, 0.06, 0.0022];
/** How much thicker than a fire's going out a kitchen fire's smoke is. */
const THICK = 2.2;
/** The most it is carried off a metre up (m), and so how far out its box must go. */
const LEAN = 0.32, OUT = LEAN * TALL ** 1.35 + 1.6 * (SHAPE[0] + SHAPE[1] * TALL);

/** `tops` the chimney pots, from country.js; `field` the clouds' noise. */
export async function createChimneys(scene, { tops, field }) {
    const plumes = [];
    for (const [i, foot] of tops.entries()) {
        const node = scene.createMesh({ name: 'chimney smoke', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, position: [foot[0], foot[1] + TALL / 2, foot[2]], scale: [2 * OUT, TALL, 2 * OUT] });
        node.probed = false;
        await hook(node, 'smoke', { foot, tall: TALL, t: 0, smoke: 0, steam: 0, glow: 0, lean: [0, 0], shape: SHAPE, soot: 0, grey: 0 }, { field });
        // (Some keep a fire in the summer through, for the kettle.)
        plumes.push({ node, summer: [0.45, 0, 0.3, 0, 0.5][i % 5], t: 17 * i });
    }
    let lean = [0, 0];
    const exhaust = await createExhaust(scene, field);
    return {
        plumes, exhaust,
        /** How thick each house's smoke is, 0 to 1. */
        amount: (p, cold) => Math.min(1, p.summer + 0.85 * cold),
        /** `grey` how closed the sky is (the weather's). */
        update(dt, { breeze, cold, service, grey = 0 }) {
            for (const i of [0, 1]) lean[i] += (LEAN * Math.min(1, breeze.strength) * breeze.way[i] - lean[i]) * (1 - Math.exp(-dt / 2));
            exhaust.update(dt, lean, service, grey);
            for (const p of plumes) {
                p.t += dt;
                const smoke = THICK * this.amount(p, cold);
                p.node.visible = smoke > 0.05;
                if (p.node.visible) for (const [k, v] of Object.entries({ t: p.t, smoke, lean, grey })) p.node.setShaderUniform(k, v);
            }
        },
    };
}

/** The railcar's exhaust: how high it goes, its shape; the most it is swept back a metre up as the car goes. */
const PUFF = 5, PUFFS = [0.07, 0.11, 0.004], SWEPT = 1.3, PUFF_OUT = SWEPT * PUFF ** 1.35 + 1.6 * (PUFFS[0] + PUFFS[1] * PUFF);

/**
 * The haze over the railcar's pipes while its engine idles, and the grey
 * puff as it opens up from a stand; swept back off them as it goes, and gone
 * into the air once it is running.
 */
async function createExhaust(scene, field) {
    const node = scene.createMesh({ name: 'exhaust', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, scale: [2 * PUFF_OUT, PUFF, 2 * PUFF_OUT] });
    node.probed = false;
    node.visible = false;
    await hook(node, 'smoke', { foot: [0, 0, 0], tall: PUFF, t: 0, smoke: 0, steam: 0, glow: 0, lean: [0, 0], shape: PUFFS, soot: 0.3, grey: 0 }, { field });
    let t = 0, smoke = 0;
    return {
        node,
        get smoke() { return smoke; },
        update(dt, lean, { car, stage, pull, along }, grey) {
            t += dt;
            const running = car.visible && car.pipes && stage !== 'away';
            // (It works hardest getting away: the more so the slower it still goes.)
            const want = running ? 0.35 + 2.6 * Math.max(0, pull) * Math.max(0, 1 - Math.abs(along) / 9) : 0;
            smoke += (want - smoke) * (1 - Math.exp(-dt / (want > smoke ? 0.4 : 1.6)));
            node.visible = smoke > 0.03;
            if (!node.visible) return;
            // The air it goes into runs back over the car as it goes.
            const back = car.heading.map((h, i) => lean[i] - 0.2 * along * h), long = Math.hypot(...back), swept = back.map((b) => b * Math.min(1, SWEPT / Math.max(long, 1e-6)));
            node.position = [car.pipes[0], car.pipes[1] + PUFF / 2, car.pipes[2]];
            // (The harder it works, the darker.)
            const soot = Math.min(0.75, 0.2 + 0.22 * Math.max(0, smoke - 0.35));
            for (const [k, v] of Object.entries({ t, smoke, soot, grey, lean: swept, foot: car.pipes })) node.setShaderUniform(k, v);
        },
    };
}
