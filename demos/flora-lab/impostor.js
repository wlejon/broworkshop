// Far trees as impostors: each species baked once from N_AZ x N_EL view
// directions by an orthographic camera (albedo with coverage, and a normal
// leaning toward the crown's outward direction as vegetation shading's
// does), each tree then one quad facing the eye that samples the view
// nearest its direction in the tree's own frame, lit by the engine through
// the baked normal, its coverage the share of each pixel's samples it
// covers (alphaToCoverage).
import { leafCard, scene, ground } from "/app/trees.js";
import { barkMesh } from "/app/lod.js";

// `L` is the leaf level baked (lod.js's cards L times a leaf), `cover`
// the share of the baked coverage drawn seen from above, and `contrast`
// ([k, c]) how it is pulled apart seen from the side ((a - c) k + c):
// what makes a forest of impostors hide as much of the ground as the grown
// trees (all at L3) do, and read as they do, found by sweeping them
// against that truth (L24 at full coverage left the frame 0.80 as bright
// from 600 m at noon; these are within 0.94-1.07 at noon and golden hour
// from 30 m, 150 m and 600 m up).
// `front`: how far toward the eye (a share of the crown's radius) the quad
// is drawn and shaded, out of the shadow its own proxy casts at the centre.
// `gain` scales the baked albedo (blue: what was left against the truth).
// `occluder` is the surface's occluder_sun: the bounce from inside the
// crown the mesh leaves get (mesh.bk's default).
export const IMPOSTOR = { res: 128, ss: 4, nAz: 8, nEl: 4, elStep: 25, bend: 0.6, L: 6, gain: [1, 1, 0.95], front: 0.4, cover: 0.8, occluder: 0.5, contrast: [2.5, 0.35], formats: ['float16', 'unorm8'] };

const BAKE_HOOK = `
module hook;
import mesh;
import scene;
struct Params { crown: vec4<f32>, bend: vec4<f32> }
@binding(4, 0) var params: uniform<Params>;
pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var o = v;
    o.v0 = vec4<f32>(v.pos, 1.0);
    return o;
}
pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    // The leaf terms bro.scene's vegetation shading derives from the crown
    // (vegetation.bk tint and crown_shade): albedo darkened toward the
    // crown's centre with a lit rim, the normal leaning to the crown's bulk,
    // and an occlusion of its ambient light (baked to the normal atlas's w).
    // (Model space, which is the world here: the bake's nodes sit at the origin.)
    let p = v.v0.xyz;
    let rc = (p - params.crown.xyz) / max(params.crown.w, 0.5);
    let depth = length(rc);
    var tone = mix(vec3<f32>(0.5, 0.62, 0.68), vec3<f32>(1.0), smoothstep(0.25, 1.0, depth));
    tone *= 1.0 + 0.15 * smoothstep(0.85, 1.15, depth);
    let bulk = normalize(rc + vec3<f32>(0.0, 0.25, 0.0));
    // A leaf's normal faces the eye, as the vegetation shading turns it (by
    // the side it is seen from, not by its triangle's winding).
    var nf = normalize(s.normal);
    if (dot(nf, params.bend.yzw) < 0.0) { nf = -nf; }
    let nb = normalize(nf * (1.0 - params.bend.x) + bulk * params.bend.x);
    let dc = clamp(depth, 0.0, 1.2);
    let ao = clamp(0.25 + 0.85 * dc * dc, 0.25, 1.0) * mix(0.75, 1.0, clamp(rc.y * 0.5 + 0.6, 0.0, 1.0));
    if (SCENE_DEBUG(imp_albedo)) { out.debug = vec4<f32>(s.base_color * tone, 1.0); }
    if (SCENE_DEBUG(imp_normal)) { out.debug = vec4<f32>(nb * 0.5 + 0.5, 1.0); }
    if (SCENE_DEBUG(imp_ao)) { out.debug = vec4<f32>(vec3<f32>(ao), 1.0); }
    if (SCENE_DEBUG(imp_mask)) { out.debug = vec4<f32>(1.0, 1.0, 1.0, 1.0); }
    return out;
}`;

const DRAW_HOOK = `
module hook;
import mesh;
import scene;
import custom;
import wind;
struct Params { box: vec4<f32>, views: vec4<f32>, band: vec4<f32>, gain: vec4<f32>, light: vec4<f32>, far: vec4<f32> }
@binding(4, 0) var params: uniform<Params>;
@binding(4, 1) var albedo: texture2d_array<vec4<f32>>;
@binding(4, 2) var normals: texture2d_array<vec4<f32>>;
@binding(4, 14) var trees: read_buffer<vec4<f32>>;
@binding(4, 15) var shape: read_buffer<vec4<f32>>;

// Corner k (0-7, around) of view vi's octagon: x in [x0, x1], y in
// [y0, y1], x + y in [s0, s1], x - y in [t0, t1] (a slab that cuts no
// corner gives that corner twice).
fn octagon_corner(vi: i32, k: i32) -> vec2<f32> {
    let b = shape[vi * 2];
    let g = shape[vi * 2 + 1];
    if (k == 0) { return vec2<f32>(b.y, max(b.z, b.y - g.w)); }
    if (k == 1) { return vec2<f32>(b.y, min(b.w, g.y - b.y)); }
    if (k == 2) { return vec2<f32>(min(b.y, g.y - b.w), b.w); }
    if (k == 3) { return vec2<f32>(max(b.x, g.z + b.w), b.w); }
    if (k == 4) { return vec2<f32>(b.x, min(b.w, b.x - g.z)); }
    if (k == 5) { return vec2<f32>(b.x, max(b.z, g.x - b.x)); }
    if (k == 6) { return vec2<f32>(max(b.x, g.x - b.z), b.z); }
    return vec2<f32>(min(b.y, g.w + b.z), b.z);
}

fn yaw_to_world(p: vec3<f32>, c: f32, n: f32) -> vec3<f32> {
    return vec3<f32>(c * p.x + n * p.z, p.y, -n * p.x + c * p.z);
}
fn world_to_yaw(p: vec3<f32>, c: f32, n: f32) -> vec3<f32> {
    return vec3<f32>(c * p.x - n * p.z, p.y, n * p.x + c * p.z);
}
fn view_dir(i: i32) -> vec3<f32> {
    let n_az = params.views.x as i32;
    let az = ((i % n_az) as f32) * 6.2831853 / params.views.x;
    let el = ((i / n_az) as f32) * params.views.z;
    return vec3<f32>(sin(az) * cos(el), sin(el), cos(az) * cos(el));
}

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var o = v;
    let id = floor(v.uv.x * 0.125);
    let corner = (v.uv.x - 8.0 * id) as i32;
    let t = trees[id as i32];
    let root = vec3<f32>(t.x, 0.0, t.y);
    let c = cos(t.z);
    let n = sin(t.z);
    let s = t.w;
    let centre = yaw_to_world(params.box.xyz, c, n) * s;
    let to_eye = scene::camera.eye_world.xyz - (root + centre);
    let f = normalize(to_eye);
    var r = cross(vec3<f32>(0.0, 1.0, 0.0), f);
    if (length(r) < 1.0e-4) { r = vec3<f32>(1.0, 0.0, 0.0); }
    r = normalize(r);
    let u = cross(f, r);
    let R = params.box.w;
    let d = world_to_yaw(f, c, n);
    var az = atan2(d.x, d.z);
    if (az < 0.0) { az = az + 6.2831853; }
    let el = asin(clamp(d.y, -1.0, 1.0));
    let ai = (floor(az / (6.2831853 / params.views.x) + 0.5) as i32) % (params.views.x as i32);
    let ei = clamp(floor(el / params.views.z + 0.5) as i32, 0, (params.views.y as i32) - 1);
    let vi = ei * (params.views.x as i32) + ai;
    let dv = view_dir(vi);
    let rv = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), dv));
    let uv_ = cross(dv, rv);
    // The corner of view vi's octagon (the bake's: its crown's extent in x,
    // y, x + y and x - y, in R of the view's square, y up) ...
    let a = octagon_corner(vi, corner);
    // ... on the quad: the atlas point of quad point q is m q (the quad's
    // axes in the view's), so q = m^-1 a puts the corner where the view's
    // texel is.
    let ry = world_to_yaw(r, c, n);
    let uy = world_to_yaw(u, c, n);
    let m00 = dot(ry, rv);
    let m01 = dot(uy, rv);
    let m10 = dot(ry, uv_);
    let m11 = dot(uy, uv_);
    let det = m00 * m11 - m01 * m10;
    let q = vec2<f32>(m11 * a.x - m01 * a.y, -m10 * a.x + m00 * a.y) / select(abs(det) > 1.0e-3, det, 1.0e-3);
    // Moved toward the eye by gain.w (front) of the radius, to the crown's near
    // surface where the leaves seen are (its shadow and depth are theirs),
    // and shrunk to cover what it covered at the centre.
    let dist = length(to_eye);
    let push_d = min(params.gain.w * R * s, 0.5 * dist);
    o.pos = root + centre + f * push_d + (r * q.x + u * q.y) * (R * s * (dist - push_d) / dist);
    // Wholly nearer than the band, or wholly past the far fade: no impostor
    // (a collapsed quad, no pixels).
    if (params.band.x > 0.0 && dist + R * s < params.band.x) { o.pos = root; }
    if (params.far.x > 0.0 && dist - R * s > 1.35 * params.far.x) { o.pos = root; }
    o.normal = f;
    o.v0 = vec4<f32>(0.5 + 0.5 * a.x, 0.5 - 0.5 * a.y, c, n);
    o.v1 = vec4<f32>(R * s, 0.0, 0.0, 0.0);
    o.vi = vec4<i32>(vi, id as i32, 0, 0);
    return o;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let uvw = vec3<f32>(v.v0.x, v.v0.y, v.vi.x as f32);
    // The mip whose texel is the pixel's footprint (views.w: a pixel's
    // angle; the atlas spans 2 R s over res texels).
    let lod = max(0.0, log2(v.cam_dist * params.views.w * params.band.z / (2.0 * v.v1.x)));
    let a = albedo.sample_lod(custom::linear, uvw, lod);
    let nw = normals.sample_lod(custom::linear, uvw, lod);
    let nl = nw.xyz * 2.0 - 1.0;
    // The tree's own leaf tone, as vegetation.bk gives the mesh tree's
    // (hashed from its root's 1/8 m cell), and the baked crown occlusion
    // on its ambient light, as the mesh tree's leaves have.
    let t = trees[v.vi.y];
    let tone = wind::wind_hash(vec2<i32>(floor(vec2<f32>(t.x, t.y) * 8.0)) + vec2<i32>(17, 3));
    let tint = mix(vec3<f32>(0.84, 0.97, 1.08), vec3<f32>(1.12, 1.04, 0.76), tone) * (0.9 + 0.2 * fract(tone * 13.7));
    out.base_color = a.xyz * tint * params.gain.xyz;
    out.sky_visibility = nw.w;
    out.occluder_sun = params.light.x;
    // Coverage against a per-pixel dither; nearer than the band's start the
    // impostor gives way to the mesh tree pixel for pixel (band.x .. band.y).
    let dither = scene::band_dither(v.pixel);
    // Coverage pulled apart around light.w by light.z seen from the side
    // (clumps opaque, thin parts clear), as the grown crown reads there,
    // and as baked seen from above (20 to 50 degrees up), where it does not.
    let up = normalize(-v.world_pos).y;
    let top = smoothstep(0.34, 0.77, up);
    // Only while the mip still holds the crown's clumps (a texel 1/32 of the
    // crown or finer): coarser, its alpha is the crown's mean coverage,
    // which pulled apart would vanish.
    let k = mix(mix(params.light.z, 1.0, top), 1.0, smoothstep(1.5, 3.0, lod));
    var alpha = clamp((a.w - params.light.w) * k + params.light.w, 0.0, 1.0) * mix(1.0, params.light.y, top);
    if (params.band.w > 0.0) { alpha = select(a.w > params.band.w, 1.0, 0.0); }
    if (params.band.y > 0.0 && length(v.world_pos) < mix(params.band.x, params.band.y, dither)) { alpha = 0.0; }
    // Past the far band the canopy layer (canopy.js) has the pixel.
    if (params.far.x > 0.0 && length(v.world_pos) >= mix(params.far.x, 1.35 * params.far.x, dither)) { alpha = 0.0; }
    out.alpha = alpha;
    out.normal = normalize(yaw_to_world(nl, v.v0.z, v.v0.w));
    out.roughness = 0.75;
    out.leaf = 1.0;
    out.metallic = 0.0;
    return out;
}`;

// A pixel's angle at 1080 rows and a 50 degree view (as lod.js).
const PX = 2 * Math.tan(25 * Math.PI / 180) / 1080;
const srgb = (b) => { const x = b / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
const LUT = new Float32Array(256).map((_, i) => srgb(i));
const BARK = { color: [0.2, 0.17, 0.14], metallic: 0, roughness: 0.9, vertexColorTint: false };
const LEAF = { color: [0.07, 0.13, 0.04], metallic: 0, roughness: 0.7, doubleSided: true, vertexColorTint: false };
const plain = (m) => new Mesh({ positions: m.positions, normals: m.normals, indices: m.indices });

/** Bake species `sp` ({ world, k }): { alb, nrm, box: [cx, cy, cz, R], W, V }. Hides the ground while it runs. */
export function bakeImpostor(sp, o = IMPOSTOR) {
    const kk = 1.5 * o.L / sp.k;
    const foliage = sp.world.emitFoliageMesh(leafCard(kk, [1, 2]), { seed: 0x1eaf, perArea: 90 / (kk * kk) });
    const leaves = plain(foliage);
    const bark = plain(sp.world.emitMesh(5));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const llo = [Infinity, Infinity, Infinity], lhi = [-Infinity, -Infinity, -Infinity];
    for (const [m, isLeaf] of [[leaves, true], [bark, false]]) {
        const P = m.positions;
        for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) {
            lo[a] = Math.min(lo[a], P[i + a]); hi[a] = Math.max(hi[a], P[i + a]);
            if (isLeaf) { llo[a] = Math.min(llo[a], P[i + a]); lhi[a] = Math.max(lhi[a], P[i + a]); }
        }
    }
    const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
    let R = 0;
    for (const m of [leaves, bark]) {
        const P = m.positions;
        for (let i = 0; i < P.length; i += 3) R = Math.max(R, Math.hypot(P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2]));
    }
    // The crown the vegetation shading uses (each leaf's record: v1 = its
    // crown's centre and radius), else the leaves' box.
    let crownC = [0, 1, 2].map((a) => (llo[a] + lhi[a]) / 2);
    let crownR = Math.max(...[0, 1, 2].map((a) => (lhi[a] - llo[a]) / 2));
    const VR = foliage.vegetation;
    if (VR && VR.length >= 16) {
        const sum = [0, 0, 0, 0];
        let n = 0;
        for (let r = 0; r < VR.length; r += 16) {
            if (!(VR[r + 7] > 0)) continue;
            for (let k = 0; k < 4; k++) sum[k] += VR[r + 4 + k];
            n++;
        }
        if (n) { crownC = sum.slice(0, 3).map((v) => v / n); crownR = sum[3] / n; }
    }
    const groundWas = ground.visible;
    ground.visible = false;
    const nodes = [[bark, BARK], [leaves, LEAF]].map(([m, mat]) => {
        const n = scene.createMesh(Object.assign({ data: m }, mat));
        n.setShader({ module: BAKE_HOOK, file: 'impostor_bake.bk', uniforms: { crown: [...crownC, crownR], bend: [o.bend, 0, 0, 0] } });
        return n;
    });
    const W = o.res, V = o.nAz * o.nEl, SS = o.ss, B = W * SS;
    const alb = new Float32Array(V * W * W * 4), nrm = new Float32Array(V * W * W * 4);
    const el0 = o.elStep * Math.PI / 180;
    for (let vi = 0; vi < V; vi++) {
        const az = (vi % o.nAz) * 2 * Math.PI / o.nAz, el = Math.floor(vi / o.nAz) * el0;
        const d = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
        const D = 4 * R;
        scene.setCamera({ mode: 'orthographic', size: 2 * R, aspect: 1, near: 0.1, far: 8 * R,
            eye: [c[0] + d[0] * D, c[1] + d[1] * D, c[2] + d[2] * D], target: c, up: [0, 1, 0] });
        for (const n of nodes) n.setShaderUniform('bend', [o.bend, ...d]);
        // Captured SS x finer and box-filtered: a texel's alpha is the share
        // of it the tree covers, its albedo and normal the covered samples'
        // mean; empty texels take the view's mean so filtering does not fringe.
        // A sample's mask is the share of it covered (a leaf's edge, or a leaf
        // smaller than the sample, blends with the black around it), and its
        // albedo, normal and occlusion are as much of the leaf's: each is
        // taken by that share, not only where the mask is whole.
        const shots = {};
        for (const view of ['imp_albedo', 'imp_normal', 'imp_ao', 'imp_mask']) {
            scene.setDebugView(view);
            shots[view] = scene.captureFrame(B, B).data;
        }
        const A = shots.imp_albedo, N = shots.imp_normal, O = shots.imp_ao, M = shots.imp_mask, base = vi * W * W * 4;
        const meanA = [0, 0, 0], meanN = [0, 0, 0];
        let meanCount = 0, meanO = 0;
        for (let ty = 0; ty < W; ty++) for (let tx = 0; tx < W; tx++) {
            const a = [0, 0, 0], nn = [0, 0, 0];
            let cov = 0, ao = 0;
            for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
                const p = ((ty * SS + sy) * B + tx * SS + sx) * 4;
                const m = LUT[Math.min(M[p], M[p + 1], M[p + 2])];
                if (m < 0.02) continue;
                cov += m;
                ao += LUT[O[p]];
                for (let k = 0; k < 3; k++) { a[k] += LUT[A[p + k]]; nn[k] += LUT[N[p + k]] * 2 - m; }
            }
            const t = base + (ty * W + tx) * 4;
            alb[t + 3] = cov / (SS * SS);
            if (!cov) continue;
            const nl = Math.hypot(...nn) || 1;
            for (let k = 0; k < 3; k++) {
                alb[t + k] = a[k] / cov;
                nrm[t + k] = (nn[k] / nl) * 0.5 + 0.5;
                meanA[k] += a[k]; meanN[k] += nn[k];
            }
            nrm[t + 3] = ao / cov;
            meanO += ao;
            meanCount += cov;
        }
        const mnl = Math.hypot(...meanN) || 1;
        for (let i = 0; i < W * W; i++) {
            const t = base + i * 4;
            if (alb[t + 3] > 0) continue;
            for (let k = 0; k < 3; k++) {
                alb[t + k] = meanCount ? meanA[k] / meanCount : 0;
                nrm[t + k] = (meanN[k] / mnl) * 0.5 + 0.5;
            }
            nrm[t + 3] = meanCount ? meanO / meanCount : 1;
        }
    }
    scene.setDebugView(null);
    for (const n of nodes) n.destroy();
    ground.visible = groundWas;
    // Each view's octagon around its crown (in R of the square, y up): the
    // extent of its texels in x, y, x + y and x - y, a margin out for the
    // mips' blur. It is what is drawn, the square's empty corners not.
    const shape = new Float32Array(V * 8), MARGIN = 0.04;
    for (let vi = 0; vi < V; vi++) {
        const lo = [Infinity, Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity, -Infinity];
        for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
            if (alb[(vi * W * W + y * W + x) * 4 + 3] <= 0.01) continue;
            const X = (x + 0.5) * 2 / W - 1, Y = 1 - (y + 0.5) * 2 / W;
            const k = [X, Y, X + Y, X - Y];
            for (let j = 0; j < 4; j++) { lo[j] = Math.min(lo[j], k[j]); hi[j] = Math.max(hi[j], k[j]); }
        }
        if (lo[0] === Infinity) continue;   // an empty view: a collapsed octagon
        const pad = (j) => (j < 2 ? 1 : 2) * (1 / W + MARGIN);
        const lim = (j) => (j < 2 ? 1 : 2);
        for (let j = 0; j < 4; j++) {
            shape[vi * 8 + 2 * j] = Math.max(-lim(j), lo[j] - pad(j));
            shape[vi * 8 + 2 * j + 1] = Math.min(lim(j), hi[j] + pad(j));
        }
    }
    let area = 0;
    for (let vi = 0; vi < V; vi++) {
        const [x0, x1, y0, y1, s0, s1, t0, t1] = shape.subarray(vi * 8, vi * 8 + 8);
        const cut = (e) => Math.max(0, e) ** 2 / 2;
        area += ((x1 - x0) * (y1 - y0) - cut(x1 + y1 - s1) - cut(s0 - x0 - y0) - cut(t0 - x0 + y1) - cut(x1 - y0 - t1)) / 4 / V;
    }
    return { alb, nrm, box: [...c, R], W, V, o, shape, area };
}

/**
 * Write `imp` (bakeImpostor's) for another app to draw: `<dir>/<name>_albedo.png`
 * (rgb the albedo's square root, a its coverage) and `<name>_normal.png`
 * (rgb the normal as 0.5 + 0.5 n, a the crown's occlusion), each the views
 * tiled nAz across and nEl down (view vi at column vi % nAz, row vi / nAz),
 * and `<name>.json`: { box (centre and radius, the grown tree's metres),
 * height and crownW (the grown tree's, measureTree's), W, nAz, nEl, elStep
 * (degrees), shape (each view's octagon, 8 numbers), area, L }.
 */
export function saveImpostor(imp, dir, name, { height, crownW }) {
    const { alb, nrm, W, V, o } = imp;
    const AW = o.nAz * W, AH = o.nEl * W;
    const A = new Uint8Array(AW * AH * 4), N = new Uint8Array(AW * AH * 4);
    const q = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (let vi = 0; vi < V; vi++) {
        const ox = (vi % o.nAz) * W, oy = Math.floor(vi / o.nAz) * W;
        for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
            const s = (vi * W * W + y * W + x) * 4, d = ((oy + y) * AW + ox + x) * 4;
            for (let k = 0; k < 3; k++) { A[d + k] = q(Math.sqrt(Math.max(0, alb[s + k]))); N[d + k] = q(nrm[s + k]); }
            A[d + 3] = q(alb[s + 3]);
            N[d + 3] = q(nrm[s + 3]);
        }
    }
    bro.image.encodePngFile(`${dir}/${name}_albedo.png`, A, AW, AH, 4);
    bro.image.encodePngFile(`${dir}/${name}_normal.png`, N, AW, AH, 4);
    const meta = { box: imp.box, height, crownW, W, nAz: o.nAz, nEl: o.nEl, elStep: o.elStep, shape: Array.from(imp.shape), area: imp.area, L: o.L };
    require('fs').writeFileSync(`${dir}/${name}.json`, JSON.stringify(meta));
}

// Each card (6 vertices) moved toward the crown's centre so its outer edge
// sits where its centre was: a big card does not grow the crown.
function pullCards(m, half, per = 6) {
    const P = m.positions;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], P[i + a]); hi[a] = Math.max(hi[a], P[i + a]); }
    const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
    const out = new Float32Array(P);
    for (let v = 0; v < P.length / 3; v += per) {
        const q = [0, 0, 0];
        for (let j = 0; j < per; j++) for (let a = 0; a < 3; a++) q[a] += P[(v + j) * 3 + a] / per;
        const d = [q[0] - c[0], q[1] - c[1], q[2] - c[2]], dl = Math.hypot(...d);
        const move = dl > 1e-6 ? Math.min(half, dl) / dl : 0;
        for (let j = 0; j < per; j++) for (let a = 0; a < 3; a++) out[(v + j) * 3 + a] -= d[a] * move;
    }
    return new Mesh({ positions: out, normals: m.normals, indices: m.indices });
}

/**
 * The trees' shadow, for impostors (whose cut the shadow pass does not run):
 * species `sp`'s crown as L-times leaf cards (`cover` of the crown's leaf
 * area, each pulled `pull` of its size toward the crown's centre) and its
 * limbs (branches past `minRadius` m) in one mesh, instanced over `trees`,
 * shadowOnly, casting `range` of the sun's shadow (shadowRange), each page
 * view drawing only the trees whose sphere reaches it
 * (setInstanceCullSpheres). `cover` 0.4 was swept against the grown
 * forest (every tree at L3, its own shadow, in wind) under the mesh trees
 * and impostors: the frame within 0.95-1.08 at noon and golden hour from
 * 30 m, 150 m and 600 m up (0.5 left golden hour from 600 m at 0.90, the
 * ground too dark: a swaying crown of fine leaves lets more light through
 * than still cards do).
 *
 * `thin` [from, to, cover]: the cards thin with the tree's distance from the
 * eye when a page is drawn, to `cover` at `to`. Cached pages are not redrawn
 * as the eye moves, but the sun's clipmap levels are centred on it, so a
 * page drawn far from the eye is a coarse level's, where the grown crowns'
 * fine leaves let more light through than the cards do (from 1.5 km up at
 * golden hour 0.4 everywhere left the ground at 0.76-0.87 of the truth's).
 * It is two nodes: `cover` of the cards and the limbs on every tree, the
 * rest dropping out tree by tree between `from` and `to`
 * (setInstanceCullSpheres's maxDistance and fade, in the cull pass: as a
 * vertex hook dropping cards the page draws cost five times as much).
 * Returns { nodes, destroy() }.
 */
export function shadowProxyNode(sp, trees, { L = 12, minRadius = 0.15, range = 'all', pull = 0, cover = 0.4, thin = [700, 1600, 0.08] } = {}) {
    const kk = 1.5 * L / sp.k;
    const cards = (c, seed) => pullCards(sp.world.emitFoliageMesh(leafCard(kk, [1, 2]), { seed, perArea: c * 90 / (kk * kk) }), pull * kk);
    const bark = barkMesh(sp.world.emitBranchTubes({ minRadius: minRadius / sp.k }), 3);
    const inst = new Float32Array(trees.length * 16);
    trees.forEach((t, i) => {
        const s = sp.k * t.size, c = Math.cos(t.yaw) * s, n = Math.sin(t.yaw) * s;
        inst.set([c, 0, n, t.x, 0, s, 0, 0, -n, 0, c, t.z, 1, 1, 1, 1], i * 16);
    });
    const spheres = cullSpheres(sp, trees);
    const make = (mesh) => scene.createInstancedMesh({ mesh, instances: inst, color: [0.1, 0.1, 0.1],
        doubleSided: true, castsShadow: true, shadowOnly: true, shadowRange: range, receivesShadow: false, vertexColorTint: false });
    const far = thin ? Math.min(thin[2], cover) : cover;
    const nodes = [make(mergeMeshes(cards(far, 0x1eaf), bark)).setInstanceCullSpheres(spheres)];
    if (cover > far) {
        nodes.push(make(cards(cover - far, 0x2eaf)).setInstanceCullSpheres(spheres, { maxDistance: thin[1], fade: 1 - thin[0] / thin[1] }));
    }
    return { nodes, destroy() { for (const n of nodes) n.destroy(); } };
}

// Two meshes' positions, normals and triangles as one.
function mergeMeshes(a, b) {
    const na = a.positions.length / 3;
    const pos = new Float32Array(a.positions.length + b.positions.length);
    pos.set(a.positions);
    pos.set(b.positions, a.positions.length);
    const nrm = new Float32Array(pos.length);
    nrm.set(a.normals);
    nrm.set(b.normals, a.normals.length);
    const idx = new Uint32Array(a.indices.length + b.indices.length);
    idx.set(a.indices);
    for (let i = 0; i < b.indices.length; i++) idx[a.indices.length + i] = b.indices[i] + na;
    return new Mesh({ positions: pos, normals: nrm, indices: idx });
}

// One octagon per tree in one mesh, not one instanced quad: the GPU spends
// about 16 ns on each instance of a draw however small it is (56,000
// one-triangle instances 0.92 ms, the same triangles as one mesh 0.026), so
// a forest of instanced quads costs more than their pixels. A vertex's uv
// carries its corner and its tree (uv.x = corner + 8 tree); the hook builds
// the octagon of the view the tree is seen in from the tree's record. The
// positions only bound the trees (the node's bounds).
function octagons(sp, trees) {
    const N = trees.length, R = sp.imp.box[3];
    const pos = new Float32Array(N * 24), nrm = new Float32Array(N * 24), uv = new Float32Array(N * 16), idx = new Uint32Array(N * 18);
    trees.forEach((t, i) => {
        const r = 2 * R * sp.k * t.size;
        for (let c = 0; c < 8; c++) {
            const a = c * Math.PI / 4;
            pos.set([t.x + Math.cos(a) * r, (c & 1) * r, t.z + Math.sin(a) * r], (i * 8 + c) * 3);
            nrm[(i * 8 + c) * 3 + 2] = 1;
            uv.set([c + 8 * i, 0], (i * 8 + c) * 2);
        }
        for (let k = 1; k < 7; k++) idx.set([i * 8, i * 8 + k, i * 8 + k + 1], i * 18 + (k - 1) * 3);
    });
    return new Mesh({ positions: pos, normals: nrm, uvs: uv, indices: idx });
}

/**
 * One impostor node for `trees` (all of species `sp`, baked as
 * `sp.imp`): { x, z, yaw, size }. `band` [from, to] (m from the eye) dithers
 * the impostors in over it, for a handoff from mesh trees fading out over the
 * same band; `until` (m, 0: none) dithers them out over [until, 1.35 until]
 * for the canopy layer to dither in. Returns the node (destroy() to drop it).
 */
// Each tree's bounding sphere (its baked box's centre and radius, a little
// over for the quad drawn toward the eye), for setInstanceCullSpheres: the
// camera and every shadow page view draw only the trees that reach them.
function cullSpheres(sp, trees) {
    const [bx, by, bz, R] = sp.imp.box;
    const out = new Float32Array(trees.length * 4);
    trees.forEach((t, i) => {
        const s = sp.k * t.size, c = Math.cos(t.yaw), n = Math.sin(t.yaw);
        out.set([t.x + (c * bx + n * bz) * s, by * s, t.z + (-n * bx + c * bz) * s, 1.1 * R * s], i * 4);
    });
    return bro.kernel.createBuffer(out);
}

export function impostorNode(sp, trees, { band = [0, 0], castsShadow = false, gain = IMPOSTOR.gain, front = IMPOSTOR.front, occluder = IMPOSTOR.occluder, cover = IMPOSTOR.cover, contrast = IMPOSTOR.contrast, until = 0 } = {}) {
    const data = new Float32Array(trees.length * 4);
    trees.forEach((t, i) => data.set([t.x, t.z, t.yaw, sp.k * t.size], i * 4));
    const n = scene.createMesh({ data: octagons(sp, trees), color: [1, 1, 1], metallic: 0, roughness: 0.75,
        alphaCutoff: 0.5, alphaToCoverage: true, doubleSided: true, castsShadow, receivesShadow: true, vertexColorTint: false });
    const { alb, nrm, box, W, V, o, shape } = sp.imp;
    n.setShader({ module: DRAW_HOOK, file: 'impostor.bk',
        uniforms: { box, views: [o.nAz, o.nEl, o.elStep * Math.PI / 180, PX], band: [band[0], band[1], W, 0], gain: [...gain, front], light: [occluder, cover, contrast[0], contrast[1]], far: [until, 0, 0, 0] } });
    n.setShaderBuffer('shape', bro.kernel.createBuffer(shape));
    n.setShaderTexture('albedo', { data: alb, width: W, height: W, layers: V, channels: 4, mipmap: true, format: IMPOSTOR.formats[0] });
    n.setShaderTexture('normals', { data: nrm, width: W, height: W, layers: V, channels: 4, mipmap: true, format: IMPOSTOR.formats[1] });
    n.setShaderBuffer('trees', bro.kernel.createBuffer(data));
    return n;
}
