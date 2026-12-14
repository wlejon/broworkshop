// logs.js — a piece of wood (wood.js) drawn: a cylinder whose shader
// (wood.bk) shows each of its segments' char, ash and heat.
import { glowTexture } from "/lib/fire/glow.js";
import { MAX_SEGMENTS } from "/lib/fire/wood.js";

let text = null, table = null;
const fill = (segs, key, scale = 1) => {
    const a = new Array(MAX_SEGMENTS).fill(0);
    segs.forEach((s, i) => { a[i] = typeof key === 'function' ? key(s) : s[key] * scale; });
    return [a.slice(0, 4), a.slice(4, 8)];
};

/** `piece` drawn in `scene`; place(pose) moves it, update(t) shows its state. */
export async function createLog(scene, piece, seed = Math.random() * 100) {
    text ??= fetch('/lib/fire/shaders/wood.bk').then((r) => r.text());
    table ??= glowTexture();
    const node = scene.createMesh({ name: 'wood', mesh: 'cylinder', radius: piece.radius, halfHeight: piece.length / 2, segments: 12, color: [1, 1, 1, 1], castsShadow: true });
    node.setShader({ module: await text, file: 'wood.bk', uniforms: { half: piece.length / 2, radius: piece.radius, n: piece.n, seed, t: 0 } });
    node.setShaderTexture('glow', table);
    return {
        node,
        place(pose) {
            node.setPosition(pose[0], pose[1], pose[2]);
            node.setRotation(pose[3], pose[4], pose[5], pose[6]);
        },
        update(t) {
            const [h0, h1] = fill(piece.segs, 'Ts'), [c0, c1] = fill(piece.segs, (s) => s.char / Math.max(s.r, 1e-4)), [a0, a1] = fill(piece.segs, 'ash');
            node.setShaderUniform('heat0', h0); node.setShaderUniform('heat1', h1);
            node.setShaderUniform('char0', c0); node.setShaderUniform('char1', c1);
            node.setShaderUniform('ash0', a0); node.setShaderUniform('ash1', a1);
            node.setShaderUniform('t', t);
            // (As thick as it is left.)
            const k = Math.max(piece.thickness / piece.radius, 0.05);
            node.scale = [k, 1, k];
        },
    };
}
