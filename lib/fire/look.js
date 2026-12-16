// look.js — a fire's gas (gas.js) drawn in a scene: a tight view-projected
// volumetric raymarcher (fire.bk, flame.bk) with double-buffered async texture
// swap and a shared pre-baked 3D Worley/Curl-FBM noise volume.
import { glowTexture } from "/lib/fire/glow.js";
import { fireNoiseTexture } from "/lib/fire/noise3d.js";

const text = new Map();
const source = async (name) => {
    if (!text.has(name)) text.set(name, (await fetch(`/lib/fire/shaders/${name}.bk`)).text());
    return text.get(name);
};

let sharedGlow = null;

/**
 * The flames of `gas` standing at world `foot` (its grid's foot) in `scene`.
 * `shimmer`: how far the hot air bends what is seen through it, 1 in the
 * open; 0 in a firebox, too small for its bending to be seen, where it
 * would bring in what lies about the box's window. `blue`: how much of
 * the blue its lean gas gives off is seen, 1 in the open; less where a
 * small fire's fine grid, fed little air, would have it fill the box.
 */
export async function createFlames(scene, gas, foot, { shimmer = 1, blue = 1 } = {}) {
    const size = gas.extent;
    sharedGlow ??= glowTexture();
    const [fireSrc, flameSrc, noiseTex] = await Promise.all([
        source('fire'), source('flame'), fireNoiseTexture(),
    ]);
    const node = scene.createMesh({
        name: 'flames', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, fleeting: true,
        position: [foot[0], foot[1] + size[1] / 2, foot[2]], scale: size,
    });
    node.setShader({
        module: fireSrc, file: 'fire.bk', modules: { flame: flameSrc },
        uniforms: { foot, t: 0, size, cell: gas.cell, fire: [600, 300, 100], heart: [0, 0.3, 0], around: [0, 0, 0], shimmer, blue },
    });
    let boundBuf = gas.texture.buffer;
    node.setShaderTexture('gas', gas.texture);
    node.setShaderTexture('glow', sharedGlow);
    node.setShaderTexture('noise', noiseTex);
    return {
        node,
        update(t, { fire, heart, around } = {}) {
            if (gas.texture.buffer !== boundBuf) {
                boundBuf = gas.texture.buffer;
                node.setShaderTexture('gas', gas.texture);
            }
            if (t != null) node.setShaderUniform('t', t);
            if (fire) node.setShaderUniform('fire', fire);
            if (heart) node.setShaderUniform('heart', heart);
            if (around) node.setShaderUniform('around', around);
        },
    };
}
