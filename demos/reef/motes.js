// motes.js — what drifts in the water by the eye: motes that go with the
// swell, and by night the small things among them that light up where the
// water is stirred.
import { hook, Rows } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";

const BOX = [8, 5, 8], MOTES = 5200;

export async function createMotes(scene, { net }) {
    const rnd = random(808), rows = new Rows();
    for (let i = 0; i < MOTES; i++) rows.add(0, 0, 0, 1, 0, 0, 0, rnd(), rnd(), rnd(), (i + 0.5) / MOTES);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const node = scene.createInstancedMesh({ name: 'motes', mesh, capacity: MOTES, instances: rows.data, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    node.cullMargin = BOX[0];
    await hook(node, 'mote', { ...net.uniforms, size: BOX, along: [0, 0, 0], stirred: 0, dark: 0 }, net.textures);
    let was = null, stirred = 0;
    return {
        node,
        update(dt, eye, day) {
            if (dt <= 0) return;
            const quick = was ? Math.min(2, Math.hypot(...eye.map((v, i) => v - was[i])) / dt) : 0;
            was = [...eye];
            stirred += (quick - stirred) * (1 - Math.exp(-dt / (quick > stirred ? 0.3 : 1.8)));
            node.position = eye;
            // (They stay where they are as one swims through them.)
            for (const [k, v] of Object.entries({ along: eye.map((v, i) => ((-v / BOX[i]) % 1 + 1) % 1), stirred, dark: day.dark })) node.setShaderUniform(k, v);
        },
    };
}
