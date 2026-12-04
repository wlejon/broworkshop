// The clouds of a real day over the real map: a deck between two heights,
// curved with the planet as the land is (it falls d² / 2R from the eye's
// ground point), whose cover over the land is the day's (dem.js cloudsAround:
// what MODIS saw white that day and Blue Marble's cloud-free month does not),
// shaped by noise into heaps that fill a texel as its cover says. Marched
// through by the engine's volume pass, lit by the sun through the deck above
// each point (its cover there, the depth to the top) and by the sky.

const MODULE = `
module hook;
import scene;
import volume;
import lighting;
import custom;
from scene import camera;

struct Params {
    grid: vec4<f32>,   // the cover map's north-west corner (x, z), its side (m), its texels
    eye: vec4<f32>,    // the eye's ground point (x, z), the planet's radius (m)
    layer: vec4<f32>,  // the deck's base, top (m), extinction at full density (1/m), cover's gain
    drift: vec4<f32>,  // the noise's offset (m): the wind's carry
    outer: vec4<f32>,  // the wider map's corner (x, z), side (m), texels (side 0: none)
}
@binding(4, 0) var params: uniform<Params>;
@binding(4, 1) var cover: texture2d<vec4<f32>>;
@binding(4, 2) var outer_cover: texture2d<vec4<f32>>;

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

fn hash3(p: vec3<f32>) -> f32 {
    let q: vec3<f32> = fract(p * vec3<f32>(0.1031, 0.1030, 0.0973));
    let r: vec3<f32> = q + dot(q, q.yxz + 33.33);
    return fract((r.x + r.y) * r.z);
}

fn noise3(p: vec3<f32>) -> f32 {
    let i: vec3<f32> = floor(p);
    let f: vec3<f32> = p - i;
    let u: vec3<f32> = f * f * (3.0 - 2.0 * f);
    let a: f32 = mix(hash3(i), hash3(i + vec3<f32>(1.0, 0.0, 0.0)), u.x);
    let b: f32 = mix(hash3(i + vec3<f32>(0.0, 1.0, 0.0)), hash3(i + vec3<f32>(1.0, 1.0, 0.0)), u.x);
    let c: f32 = mix(hash3(i + vec3<f32>(0.0, 0.0, 1.0)), hash3(i + vec3<f32>(1.0, 0.0, 1.0)), u.x);
    let d: f32 = mix(hash3(i + vec3<f32>(0.0, 1.0, 1.0)), hash3(i + vec3<f32>(1.0, 1.0, 1.0)), u.x);
    return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}

// The day's cover at a ground point: the map's, the wider map's past its
// last 8 texels (0 off both).
fn cover_at(xz: vec2<f32>) -> f32 {
    let uv: vec2<f32> = (xz - params.grid.xy) / params.grid.z;
    let e: f32 = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) * params.grid.w;
    var w: f32 = sat(e / 8.0);
    if params.outer.z <= 0.0 { w = select(e >= 0.0, 1.0, 0.0); }
    var c: f32 = 0.0;
    if w > 0.0 { c = cover.sample_lod(custom::linear, uv, 0.0).x; }
    if w < 1.0 && params.outer.z > 0.0 {
        let ou: vec2<f32> = (xz - params.outer.xy) / params.outer.z;
        var o: f32 = 0.0;
        if ou.x >= 0.0 && ou.y >= 0.0 && ou.x <= 1.0 && ou.y <= 1.0 { o = outer_cover.sample_lod(custom::linear, ou, 0.0).x; }
        c = mix(o, c, w);
    }
    return sat(c * params.layer.w);
}

// The deck's density (0 to 1) at world point w, h its height over the sea
// (curve taken out), resolved to a footprint of foot metres: heaps of a few
// kilometres and their billows, filling as much of a texel as its cover.
fn density(w: vec3<f32>, h: f32, foot: f32) -> f32 {
    let base: f32 = params.layer.x;
    let top: f32 = params.layer.y;
    let y: f32 = (h - base) / (top - base);
    if y < 0.0 || y > 1.0 { return 0.0; }
    let c: f32 = cover_at(w.xz);
    if c <= 0.01 { return 0.0; }
    // Heaps a couple of kilometres across, squashed (wider than tall).
    // (Each octave its mean, 0.5, once the footprint is past its size.)
    let p: vec3<f32> = (w + params.drift.xyz) * vec3<f32>(1.0, 2.2, 1.0) / 1800.0;
    let o1: f32 = sat(2.0 - foot / 900.0);
    let o2: f32 = sat(2.0 - foot / 330.0);
    var n: f32 = mix(0.275, 0.55 * noise3(p), o1) + mix(0.14, 0.28 * noise3(p * 2.7 + 7.1), o2);
    // Billows where they can be seen (their mean where they cannot).
    let fine: f32 = sat(2.0 - foot / 200.0);
    n += mix(0.075, 0.15 * noise3(p * 8.1 + 3.7), fine) + mix(0.04, 0.08 * noise3(p * 23.0 + 1.3), fine);
    // A flat base, a rounded top: heaps narrow as they rise.
    let profile: f32 = sat(y * 10.0) * (1.0 - y * y);
    // As thick as the satellite saw it white: the optical depth of a cover
    // c's whiteness, -ln(1 - 0.95 c), over a full cover's (thin bands pass
    // the sea beneath, a hurricane's core does not).
    let tau: f32 = -log(1.0 - 0.95 * c) / 2.9957;
    return sat((n * profile - (1.0 - c) * 0.85 - 0.08) * 8.0) * tau;
}

fn hg(cosv: f32, g: f32) -> f32 {
    let k: f32 = 1.0 + g * g - 2.0 * g * cosv;
    return (1.0 - g * g) / (12.566 * k * sqrt(k));
}

pub fn volume(ray: volume::Ray) -> volume::Light {
    let eye: vec3<f32> = camera.eye_world.xyz;
    // The height over the sea along the ray, curve taken out, is the
    // quadratic f(t) = a t² + b t + c: the deck is where it lies between
    // the base and the top, inside f <= top's roots.
    let p0: vec2<f32> = eye.xz - params.eye.xy;
    let R: f32 = params.eye.z;
    let a: f32 = dot(ray.dir.xz, ray.dir.xz) / (2.0 * R);
    let b: f32 = ray.dir.y + dot(p0, ray.dir.xz) / R;
    let c: f32 = eye.y + dot(p0, p0) / (2.0 * R);
    let top: f32 = params.layer.y;
    var t0: f32 = 0.0;
    var t1: f32 = 0.0;
    if a < 1e-12 {
        // Level enough to be a line: f = b t + c.
        if abs(b) < 1e-6 {
            if c > top || c < params.layer.x { return volume::light(vec3<f32>(0.0), 1.0, ray.scene_dist); }
            t1 = 1e6;
        } else {
            let ta: f32 = (top - c) / b;
            let tb: f32 = (params.layer.x - c) / b;
            t0 = min(ta, tb);
            t1 = max(ta, tb);
        }
    } else {
        let disc: f32 = b * b - 4.0 * a * (c - top);
        if disc <= 0.0 { return volume::light(vec3<f32>(0.0), 1.0, ray.scene_dist); }
        let s: f32 = sqrt(disc);
        t0 = (-b - s) / (2.0 * a);
        t1 = (-b + s) / (2.0 * a);
    }
    t0 = max(t0, ray.near);
    t1 = min(t1, min(ray.scene_dist, 4000000.0));
    if t1 <= t0 { return volume::light(vec3<f32>(0.0), 1.0, ray.scene_dist); }

    let to_sun: vec3<f32> = lighting::to_sun();
    let cosv: f32 = dot(ray.dir, to_sun);
    let phase: f32 = mix(hg(cosv, 0.6), hg(cosv, -0.2), 0.3);
    let sigma: f32 = params.layer.z;
    let N: i32 = 48;
    let dt: f32 = (t1 - t0) / f32(N);
    let jitter: f32 = fract(sin(dot(ray.pixel, vec2<f32>(12.9898, 78.233))) * 43758.5453 + volume::march_index() * 0.61803);
    var T: f32 = 1.0;
    var L: vec3<f32> = vec3<f32>(0.0);
    var depth: f32 = 0.0;
    let mid: vec3<f32> = ray.dir * (0.5 * (t0 + t1));
    let sun: vec3<f32> = volume::sun_light(mid);
    let sky: vec3<f32> = volume::sky_light(mid, vec3<f32>(0.0, 1.0, 0.0));
    for (var i: i32 = 0; i < N; i += 1) {
        let t: f32 = t0 + (f32(i) + jitter) * dt;
        let w: vec3<f32> = eye + ray.dir * t;
        let h: f32 = a * t * t + b * t + c;
        let d: f32 = density(w, h, volume::footprint(ray, t));
        if d > 0.001 {
            let ext: f32 = sigma * d;
            // The sun through the deck above: the cover's share of the depth
            // to the top along the sun, at half the full extinction.
            let up: f32 = max(params.layer.y - h, 0.0) / max(to_sun.y, 0.08);
            let path: f32 = sigma * 0.35 * cover_at(w.xz) * min(up, 6000.0);
            let shade: f32 = exp(-path);
            // Most of a cloud's light has scattered many times: the sun's,
            // forward and diffused, carried far deeper than the single
            // scatter's (an optical depth three tenths as steep: a thick
            // deck's base a tenth of its top) and spread over all directions
            // (a white surface's E / pi at the top).
            let deep: f32 = exp(-path * 0.3);
            let y: f32 = (h - params.layer.x) / (params.layer.y - params.layer.x);
            let s: vec3<f32> = sun * (shade * phase + 0.25 * deep) + sky * (0.35 + 0.65 * y);
            let a2: f32 = exp(-ext * dt);
            if depth == 0.0 { depth = t; }
            L += T * s * (1.0 - a2);
            T *= a2;
            if T < 0.01 { break; }
        }
    }
    return volume::light(L, T, select(depth > 0.0, depth, ray.scene_dist));
}`;

/**
 * The clouds node: setCover({data, n}, grid [x, z, side]) the day's cover
 * (one value a texel, 0 to 1), setEye(x, z, R) each frame with the eye's
 * ground point, setLayer(base, top) the deck's heights (m over the sea),
 * setDrift([x, y, z]) the wind's carry, setEnabled(on).
 */
export function createClouds(scene) {
    const node = scene.createVolume({
        module: MODULE, file: 'clouds.bk', name: 'clouds',
        uniforms: { grid: [0, 0, 1, 1], eye: [0, 0, 6371000, 0], layer: [1800, 4200, 0.004, 1], drift: [0, 0, 0, 0], outer: [0, 0, 0, 1] },
    });
    const empty = { data: new Float32Array(4), width: 1, height: 1, channels: 4 };
    const tex = (c) => {
        const rgba = new Float32Array(c.n * c.n * 4);
        for (let k = 0; k < c.n * c.n; k++) rgba[4 * k] = c.data[k];
        return { data: rgba, width: c.n, height: c.n, channels: 4 };
    };
    node.setShaderTexture('cover', empty);
    node.setShaderTexture('outer_cover', empty);
    return {
        node,
        /** The cover on the map's grid [x, z, side], and (optional) a wider one on its own. */
        setCover(cover, grid, wide = null, wideGrid = null) {
            node.setShaderTexture('cover', cover ? tex(cover) : empty);
            if (cover) node.setShaderUniform('grid', [grid[0], grid[1], grid[2], cover.n]);
            node.setShaderTexture('outer_cover', wide ? tex(wide) : empty);
            node.setShaderUniform('outer', wide ? [wideGrid[0], wideGrid[1], wideGrid[2], wide.n] : [0, 0, 0, 1]);
        },
        setEye(x, z, R) { node.setShaderUniform('eye', [x, z, R, 0]); },
        setLayer(base, top, sigma = 0.004, gain = 1) { node.setShaderUniform('layer', [base, top, sigma, gain]); },
        setDrift(d) { node.setShaderUniform('drift', [d[0], d[1], d[2], 0]); },
        setEnabled(on) { node.visible = on; },
    };
}
