// haze.js — what hangs and falls in a place's air (haze.bk): its mist, its
// rain and snow further off than rain.bk and flake.bk draw them.
import { program } from "/lib/nature/build.js";

/**
 * The haze over a place, made after its clouds, so as to lie before them:
 * `density` (1/m) the mist's on the water, thinning by e over `height` m,
 * scattering forward by `g`. `water`: nodes drawn over it whose hooks put on
 * their own share of it (`haze` and `fall`, haze.bk's). `lamps` (lamps.js's)
 * shine in it. set({ thick, sunlit,
 * rain, pour, snow }) is day.js's: how much of the mist there is, how far the
 * sun shines on it, and what falls, 0 to 1 each.
 */
export async function createHaze(scene, { density, height, g = 0.66, water = [], lamps = null }) {
    const now = { thick: 1, sunlit: 1, rain: 0, pour: 0, snow: 0 };
    const uniforms = () => ({ haze: [density * now.thick, height, g, now.sunlit], fall: [now.rain, now.pour, now.snow, 0] });
    const node = scene.createVolume({ name: 'mist', ...await program('mist', uniforms()) });
    lamps?.tell(node);
    const haze = {
        node,
        set(to) {
            Object.assign(now, to);
            for (const [k, v] of Object.entries(uniforms())) for (const n of [node, ...water]) n.setShaderUniform(k, v);
        },
    };
    haze.set({});
    return haze;
}
