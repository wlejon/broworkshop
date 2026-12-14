// logs.js — a piece of wood (wood.js) drawn: cylinder with dirty-checked
// transform & shader uniform updates so settled / cold logs cost zero CPU
// and don't invalidate shadow pages every frame.
import { glowTexture } from "/lib/fire/glow.js";
import { MAX_SEGMENTS } from "/lib/fire/wood.js";

let text = null, table = null;

/** `piece` drawn in `scene`; place(pose) moves it, update(t) shows its state. */
export async function createLog(scene, piece, seed = Math.random() * 100) {
    text ??= fetch('/lib/fire/shaders/wood.bk').then((r) => r.text());
    table ??= glowTexture();
    const node = scene.createMesh({
        name: 'wood', mesh: 'cylinder', radius: piece.radius, halfHeight: piece.length / 2,
        segments: 12, color: [1, 1, 1, 1], castsShadow: true,
    });
    node.setShader({
        module: await text, file: 'wood.bk',
        uniforms: { half: piece.length / 2, radius: piece.radius, n: piece.n, seed, t: 0 },
    });
    node.setShaderTexture('glow', table);

    // Cached state for dirty-checking (zero allocations per frame)
    const lastPose = new Float32Array([NaN, NaN, NaN, 0, 0, 0, 1]);
    const h0 = [290, 290, 290, 290], h1 = [290, 290, 290, 290];
    const c0 = [0, 0, 0, 0], c1 = [0, 0, 0, 0];
    const a0 = [0, 0, 0, 0], a1 = [0, 0, 0, 0];
    let lastMaxH = 290, lastScale = 1, initialized = false;

    return {
        node,
        place(pose) {
            const dx = Math.abs(pose[0] - lastPose[0]) + Math.abs(pose[1] - lastPose[1]) + Math.abs(pose[2] - lastPose[2]);
            const qdot = Math.abs(pose[3] * lastPose[3] + pose[4] * lastPose[4] + pose[5] * lastPose[5] + pose[6] * lastPose[6]);
            if (dx > 2e-4 || qdot < 0.999998 || !(dx === dx)) {
                node.setPosition(pose[0], pose[1], pose[2]);
                node.setRotation(pose[3], pose[4], pose[5], pose[6]);
                for (let i = 0; i < 7; i++) lastPose[i] = pose[i];
            }
        },
        update(t) {
            const segs = piece.segs, n = segs.length;
            let dirty = !initialized;
            let maxH = 290;
            for (let i = 0; i < MAX_SEGMENTS; i++) {
                const s = i < n ? segs[i] : null;
                const hv = s ? s.Ts : 0;
                const cv = s ? s.char / Math.max(s.r, 1e-4) : 0;
                const av = s ? s.ash : 0;
                if (hv > maxH) maxH = hv;
                const ha = i < 4 ? h0 : h1;
                const ca = i < 4 ? c0 : c1;
                const aa = i < 4 ? a0 : a1;
                const j = i & 3;
                if (Math.abs(ha[j] - hv) > 1.5 || Math.abs(ca[j] - cv) > 0.004 || Math.abs(aa[j] - av) > 0.004) {
                    ha[j] = hv; ca[j] = cv; aa[j] = av;
                    dirty = true;
                }
            }
            if (dirty) {
                initialized = true;
                node.setShaderUniform('heat0', h0);
                node.setShaderUniform('heat1', h1);
                node.setShaderUniform('char0', c0);
                node.setShaderUniform('char1', c1);
                node.setShaderUniform('ash0', a0);
                node.setShaderUniform('ash1', a1);
            }
            // Only animate ember breathing uniform on hot logs (> 520 K)
            if (maxH > 520 || lastMaxH > 520) {
                node.setShaderUniform('t', t);
            }
            lastMaxH = maxH;

            const k = Math.max(piece.thickness / piece.radius, 0.05);
            if (Math.abs(k - lastScale) > 0.004) {
                lastScale = k;
                node.scale = [k, 1, k];
            }
        },
    };
}
