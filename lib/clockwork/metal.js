// metal.js — a studio to look at small bright things in: worked metal, soft lights, and pictures made of many.
//
//   import { studio } from '/lib/clockwork/metal.js';
//   const st = studio(canvas, { width: 1920, height: 1080 });
//   const wheel = st.part(plate([...]), 'gold', { grain: 'round' });       // a scene node (its shape as nature/made.js's)
//   st.look({ eye: [0, -20, 30], at: [0, 0, 0], fov: 20 });
//   const image = st.picture((u) => { wheel.rotation = a + u * da; });    // u 0 to 1, while the shutter is open
//
// A polished thing is what it reflects, so what stands round it is made too: a dark room with a wide
// window of light over it, a strip to each side and a warm glow low down (`room`, written as an .hdr). `back` is how light the wall behind is, in its middle and at its edges.
// A picture is the mean of many (`times`), each a part of a pixel aside and a moment later: edges, fine
// scratches and what moves come out as they would on film.
const METALS = {
    gold: { color: [0.93, 0.66, 0.30], metallic: 1, roughness: 0.24 }, rose: { color: [0.90, 0.52, 0.36], metallic: 1, roughness: 0.24 }, steel: { color: [0.62, 0.64, 0.68], metallic: 1, roughness: 0.16 }, blue: { color: [0.035, 0.10, 0.46], metallic: 1, roughness: 0.17 },
    nickel: { color: [0.50, 0.49, 0.47], metallic: 1, roughness: 0.30 }, dark: { color: [0.030, 0.034, 0.044], metallic: 1, roughness: 0.30 }, silver: { color: [0.86, 0.85, 0.83], metallic: 1, roughness: 0.2 }, ruby: { color: [0.55, 0.012, 0.05], metallic: 0, roughness: 0.06 }, enamel: { color: [0.86, 0.85, 0.80], metallic: 0, roughness: 0.14 }, ink: { color: [0.012, 0.013, 0.02], metallic: 0, roughness: 0.3 },
};
const GRAIN = { none: 0, round: 1, straight: 2, spotted: 3 };

/** Light from a direction [x, y, z] (z towards the eye): a dark room with windows in it. Each: where it is, how wide and high (radians), its colour, how soft its edge. */
export const WINDOWS = [
    { to: [-0.35, 0.80, 0.55], wide: 0.60, high: 0.34, color: [5.6, 5.75, 6.1], soft: 0.62 }, { to: [0.95, 0.05, 0.35], wide: 0.13, high: 0.8, color: [7.5, 6.6, 5.4], soft: 0.06 }, { to: [-0.98, -0.25, 0.22], wide: 0.10, high: 0.7, color: [4.6, 5.4, 7.2], soft: 0.06 }, { to: [0.15, -0.9, 0.42], wide: 0.75, high: 0.13, color: [3.4, 2.5, 1.7], soft: 0.10 }, { to: [0.25, 0.1, 1], wide: 0.16, high: 0.16, color: [0.9, 0.9, 0.95], soft: 0.3 },
];
/** The room as an equirectangular picture's bytes, Radiance .hdr. y is up in it. */
export function room(windows = WINDOWS, { dark = [0.020, 0.023, 0.032], w = 512 } = {}) {
    const h = w / 2, head = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, out = new Uint8Array(head.length + w * h * 4); for (let i = 0; i < head.length; i++) out[i] = head.charCodeAt(i); let k = head.length;
    const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], step = (e, s, x) => { const t = Math.max(0, Math.min(1, (e - x) / s + 0.5)); return t * t * (3 - 2 * t); };
    const all = windows.map((q) => { const n = unit(q.to), u = unit(cross(Math.abs(n[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], n)); return { ...q, n, u, v: cross(n, u) }; });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const th = (j + 0.5) / h * Math.PI, ph = (i + 0.5) / w * 2 * Math.PI - Math.PI, d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)], c = dark.map((x) => x * (0.7 + 0.6 * d[1] + 0.5 * Math.max(0, d[2])));
        for (const q of all) { const z = d[0] * q.n[0] + d[1] * q.n[1] + d[2] * q.n[2]; if (z <= 0) continue; const a = Math.atan2(d[0] * q.u[0] + d[1] * q.u[1] + d[2] * q.u[2], z), b = Math.atan2(d[0] * q.v[0] + d[1] * q.v[1] + d[2] * q.v[2], z), g = step(q.wide, q.soft, Math.abs(a)) * step(q.high, q.soft, Math.abs(b)); for (let m = 0; m < 3; m++) c[m] += g * q.color[m]; }
        const top = Math.max(...c, 1e-9), e = Math.ceil(Math.log2(top)), f = 256 / 2 ** e; out[k++] = Math.min(255, c[0] * f); out[k++] = Math.min(255, c[1] * f); out[k++] = Math.min(255, c[2] * f); out[k++] = e + 128;
    }
    return out;
}
const kept = (sum, image, behind, n) => { for (let i = 0; i < n; i += 4) { const b = behind[i >> 2] * (1 - image[i + 3] / 255), x = image[i] + b, y = image[i + 1] + b * 1.05, z = image[i + 2] + b * 1.35; sum[i] += x * x; sum[i + 1] += y * y; sum[i + 2] += z * z; sum[i + 3] += 65025; } }, shown = (sum, out, n, k) => { for (let i = 0; i < n; i++) out[i] = Math.sqrt(sum[i] * k) + 0.5; };

export function studio(canvas, { width = 1920, height = 1080, times = 8, windows = WINDOWS, path = '/tmp/bro-studio.hdr', sun = 0.9, light = 0.75, back = [0.016, 0.0012] } = {}) {
    const fs = require('fs'), scene = canvas.getContext('scene'); fs.writeFileSync(path, room(windows)); scene.setEnvironment({ panorama: path, intensity: light, background: false }); scene.setMSAA(4); scene.setToneMap({ mode: 'agx' });
    scene.setBounce(false); const key = scene.createLight({ type: 'directional', color: [1, 0.97, 0.92], intensity: sun, castsShadow: true, direction: [0.32, -0.62, -1] });
    const code = fs.readFileSync(new URL('./metal.bk', import.meta.url).pathname, 'utf8'), parts = [], n = width * height * 4, sum = new Float32Array(n), behind = new Float32Array(width * height), out = new ImageData(width, height); let view = { eye: [0, 0, 40], at: [0, 0, 0], fov: 25, up: [0, 1, 0] };
    // What is behind it all: a wall in the dark, a little lighter in the middle.
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) { const d = Math.min(1, Math.hypot((i - width / 2) / width, (j - height * 0.45) / height * 0.7) * 1.7), k = (1 - d) ** 2; behind[j * width + i] = 255 * Math.sqrt(back[1] + (back[0] - back[1]) * k) + Math.sin(i * 12.9898 + j * 78.233) * 0.6; }
    const mesh = (s) => (s.positions ? s : { positions: new Float32Array(s.p), normals: new Float32Array(s.n), indices: new Uint32Array(s.i) });
    const aim = (dx, dy) => { const { eye, at, up = [0, 1, 0], fov } = view, d = [0, 1, 2].map((i) => at[i] - eye[i]), l = Math.hypot(...d), f = d.map((x) => x / l), r0 = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]], rl = Math.hypot(...r0), r = r0.map((x) => x / rl), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], px = 2 * l * Math.tan(fov * Math.PI / 360) / height; scene.setCamera({ eye, target: [0, 1, 2].map((i) => at[i] + (r[i] * dx + u[i] * dy) * px), up, fov, near: l * 0.05, far: l * 6 }); };
    return {
        scene, key, parts, look(v) { view = { ...view, ...v }; },
        /** A thing of `metal` (a name, or { color, metallic, roughness }), finished with `grain`: none, round, straight or spotted. */
        part(shape, metal, { grain = 'none', depth = 0.16, size = 1, parent, ...more } = {}) {
            const m = typeof metal === 'string' ? METALS[metal] : metal; if (!m) throw new Error(`no metal '${metal}'; there are ${Object.keys(METALS).join(', ')}`); if (!(grain in GRAIN)) throw new Error(`no grain '${grain}'; there are ${Object.keys(GRAIN).join(', ')}`);
            const node = scene.createMesh({ mesh: mesh(shape), color: m.color, metallic: m.metallic, roughness: m.roughness, castsShadow: true, ...more }); node.setShader({ module: code, file: 'metal.bk', uniforms: { grain: GRAIN[grain], depth, size, seed: 0.1, glow: [0, 0, 0], dim: 1, ring: [0, 0, 0, 0], spot: [0, 0, 0, 0] } }); parent?.add(node); parts.push(node); return node;
        },
        shape: (node, s) => node.updateMesh(mesh(s)),
        picture(move = () => {}, many = times) {
            sum.fill(0); for (let i = 0; i < many; i++) { const g = (i * 0.7548776662) % 1, k = (i * 0.5698402910) % 1; move((i + 0.5) / many); for (const q of parts) if (q.visible) q.setShaderUniform('seed', (i + 0.5) / many * 0.9 + 0.05); aim(g - 0.5, k - 0.5); kept(sum, scene.captureFrame(width, height).data, behind, n); } shown(sum, out.data, n, 1 / many); return out;
        },
    };
}
