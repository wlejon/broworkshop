// lamps.js — the lamps about a place, told to what hangs and falls in its air:
// the rain, the snow and the mist are lit by each of them (lamps.bk), as the
// things they stand by are by the scene's own lights.

const WORDS = 12;

/** The lamps of `scene`, `most` of them: add(light) has one of its point or spot lights among them; update() keeps `store` telling what they are now. */
export function createLamps(scene, most = 48) {
    const store = bro.kernel.createBuffer(4 * WORDS * (most + 1)), all = [], now = new Float32Array(WORDS * (most + 1));
    let was = '';
    const lamps = {
        store, all,
        /** `cone`: half the angle a spot shines over (radians), 0 for one that shines all round; `air`: how much of it the mist shows, where that is more or less than its light alone would. */
        add(light, { cone = 0, air = 1 } = {}) {
            if (all.length >= most) throw new Error(`more than ${most} lamps`);
            all.push({ light, cone, air });
            return light;
        },
        /** Have a node whose hook has `lamps` read them. */
        tell(node) { node.setShaderBuffer('lamps', store); return node; },
        update() {
            let n = 0;
            for (const { light, cone, air } of all) {
                const k = light.intensity, p = light.position, d = cone ? light.direction : [0, 0, 0], c = light.color;
                if (!(k > 0)) continue;
                now.set([p[0], p[1], p[2], 1, c[0] * k, c[1] * k, c[2] * k, air, d[0], d[1], d[2], cone ? Math.cos(cone) : -2], WORDS * n++);
            }
            now.fill(0, WORDS * n, WORDS * (n + 1));
            const told = now.subarray(0, WORDS * (n + 1)), key = told.join();
            if (key !== was) { was = key; store.write(told); }
        },
    };
    lamps.update();
    return lamps;
}
