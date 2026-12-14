// look.js — a fire's gas (gas.js) drawn in a scene: a box over its grid
// whose shader (fire.bk, flame.bk) marches the gas for the light its soot
// gives, its burning's blue, and its smoke.
import { glowTexture } from "/lib/fire/glow.js";

const text = new Map();
const source = async (name) => {
    if (!text.has(name)) text.set(name, (await fetch(`/lib/fire/shaders/${name}.bk`)).text());
    return text.get(name);
};

/**
 * The flames of `gas` standing at world `foot` (its grid's foot) in `scene`.
 * update(t, { fire, heart, around }) sets what lights its smoke: the light
 * the fire sends out (cd, rgb), from where (m from its foot), and the light
 * about it (cd/m2, rgb).
 */
export async function createFlames(scene, gas, foot) {
    const size = gas.extent;
    const node = scene.createMesh({
        name: 'flames', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false,
        position: [foot[0], foot[1] + size[1] / 2, foot[2]], scale: size,
    });
    node.setShader({
        module: await source('fire'), file: 'fire.bk', modules: { flame: await source('flame') },
        uniforms: { foot, t: 0, size, cell: gas.cell, fire: [600, 300, 100], heart: [0, 0.3, 0], around: [0, 0, 0] },
    });
    node.setShaderTexture('gas', gas.texture);
    node.setShaderTexture('glow', glowTexture());
    return {
        node,
        update(t, { fire, heart, around } = {}) {
            node.setShaderUniform('t', t);
            if (fire) node.setShaderUniform('fire', fire);
            if (heart) node.setShaderUniform('heart', heart);
            if (around) node.setShaderUniform('around', around);
        },
    };
}
