// surface.js — the sea over the reef: its waves (lib/nature's chop.js), the
// light they gather under them (net.bk), the surface as it is seen from below
// (ceiling.bk), and the water itself (water.bk).
import { grid, hook, kernels, program } from "/lib/nature/build.js";
import { createChop } from "/lib/nature/chop.js";

/** The waves' patches, m: the last a quarter of the one before, so that the net tiles over both. */
const SIDES = [47.1, 13.7, 3.425], SIDE = SIDES[1];
/** How many times over the waves' slope the net is gathered by, so that it comes to its sharpest about the sand. */
const GATHERS = 1.5;

/**
 * { net (what a hook reads it by: uniforms and textures), update(dt, eye),
 * turn(day) }. `field`: clouds.js's noise, as a texture.
 */
export async function createSurface(scene, { field, stir = 0.8 }) {
    const [chop, m] = await Promise.all([createChop({ sides: SIDES, length: 9, heading: 2.7, steep: 0.62 }), kernels('net')]), { M, DEEP } = m.consts;
    const count = bro.kernel.createBuffer(4 * M * M * DEEP), told = bro.kernel.createBuffer(4 * M * M * DEEP), clear = m.kernel('k_clear'), cast = m.kernel('k_cast'), tell = m.kernel('k_tell');
    const net = { uniforms: { side: SIDE }, textures: { light: { buffer: told, width: M, height: M, depth: DEEP, channels: 1, repeat: true, mipmap: true } } };

    // Rings about the eye, closer the nearer.
    const FAR = 260, RINGS = 150, ROUND = 220;
    const ceiling = scene.createMesh({
        name: 'ceiling', castsShadow: false,
        data: grid(ROUND, RINGS, (u, v, o) => { const r = FAR * (Math.exp(5.2 * v) - 1) / (Math.exp(5.2) - 1), a = 2 * Math.PI * u; o.p[0] = r * Math.cos(a); o.p[1] = 0; o.p[2] = r * Math.sin(a); }),
    });
    ceiling.doubleSided = true;
    await hook(ceiling, 'ceiling', { sides: SIDES, stir, sun: [0, 1, 0], net: SIDE, sunlit: [1, 1, 1], cloud: 0.42, drift: [0, 0], rain: 0, time: 0 }, { ...net.textures, ...chop.maps, field });
    const water = scene.createVolume({ name: 'water', ...await program('water', { side: SIDE, shafts: 0.9 }) });
    water.setShaderTexture('light', net.textures.light);

    let time = 40;
    return {
        net, ceiling, water, chop, told,
        /** `sky`: showers.js's { grey, rain, pour }. */
        update(dt, eye, { grey = 0, rain = 0, pour = 0 } = {}) {
            time += dt;
            chop.blow(time);
            clear.dispatch(M * M * DEEP, count);
            cast.dispatch([512, 512], chop.lean, count, SIDE, GATHERS * stir);
            tell.dispatch(M * M * DEEP, count, told, 0.93 * grey);
            ceiling.position = [eye[0], 0, eye[2]];
            for (const [k, v] of Object.entries({ drift: [5.5 * time, 2.1 * time], cloud: 0.42 + 0.58 * grey, rain: rain * (0.6 + 0.4 * pour), time })) ceiling.setShaderUniform(k, v);
            water.setShaderUniform('shafts', 0.9 * (1 - 0.95 * grey));
        },
        turn(day) {
            ceiling.setShaderUniform('sun', day.to);
            ceiling.setShaderUniform('sunlit', day.lux);
        },
    };
}
