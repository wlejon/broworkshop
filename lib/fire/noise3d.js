// noise3d.js — one-time GPU-baked tileable 64x64x64 RGBA8 3D Worley+Curl-FBM
// texture shared across all fires (uploaded once as an immutable 3D texture,
// zero per-frame copies and 2 hardware trilinear fetches replace 24 ALU hashes).

let cached = null;

/** Returns a setShaderTexture descriptor for the shared 64x64x64 repeating 3D fire noise texture. */
export async function fireNoiseTexture() {
    if (!cached) {
        cached = (async () => {
            const src = await (await fetch('/lib/fire/shaders/noise3d.bk')).text();
            const mod = await bro.kernel.compileAsync(src, { file: 'noise3d.bk' });
            const N = mod.consts.N;
            const buf = bro.kernel.createBuffer(N * N * N * 4);
            mod.kernel('k_bake').dispatch([N, N, N], buf);
            const bytes = new Uint8Array(N * N * N * 4);
            buf.read(bytes);
            buf.destroy();
            return { data: bytes, width: N, height: N, depth: N, channels: 4, repeat: true };
        })();
    }
    return cached;
}
