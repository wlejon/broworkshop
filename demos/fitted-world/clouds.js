// The clouds of a real day over the real map: columns from a base to the
// top MODIS measured over each point (dem.js cloudTopsAround; a deck's top
// without), curved with the planet as the land is (it falls d² / 2R from the
// eye's ground point), whose cover over the land is the day's (dem.js
// cloudsAround: what MODIS saw white that day and Blue Marble's cloud-free
// month does not; wider, map and finer covers nested), shaped by noise into
// heaps that fill a texel as its cover says. Marched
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
    near: vec4<f32>,   // the finer map's about the eye, as outer's
    tops: vec4<f32>,   // whether the tops map is on (1), the top where it has none (m)
    blend: vec4<f32>,  // how far to the second frame's cover, tops and wider cover (0: the first's)
    glow: vec4<f32>,   // the towns' lights' gain on the clouds' bases (0 by day)
    flash: vec4<f32>,  // lightning: the clock (s), its gain (0: none)
}
@binding(4, 0) var params: uniform<Params>;
@binding(4, 1) var cover: texture2d<vec4<f32>>;
@binding(4, 2) var outer_cover: texture2d<vec4<f32>>;
@binding(4, 3) var near_cover: texture2d<vec4<f32>>;
@binding(4, 4) var tops: texture2d<vec4<f32>>;
@binding(4, 5) var cover_b: texture2d<vec4<f32>>;
@binding(4, 6) var tops_b: texture2d<vec4<f32>>;
@binding(4, 7) var outer_b: texture2d<vec4<f32>>;
@binding(4, 8) var lights: texture2d<vec4<f32>>;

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

// How far inside a map's square uv is, in texels (negative outside).
fn inside(uv: vec2<f32>, texels: f32) -> f32 {
    return min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) * texels;
}

// The day's cover at a ground point, coarse to fine: the wider map's, the
// map's over it past its last 8 texels, the finer map's about the eye over
// both past its last 32 (0 off them all) and where a footprint of foot
// metres resolves its texels (past them its texels' grain, which a tall
// column's top would carry as relief, is the map's mean).
fn cover_at(xz: vec2<f32>, foot: f32) -> f32 {
    var c: f32 = 0.0;
    if params.outer.z > 0.0 {
        let ou: vec2<f32> = (xz - params.outer.xy) / params.outer.z;
        if inside(ou, 1.0) >= 0.0 {
            c = outer_cover.sample_lod(custom::linear, ou, 0.0).x;
            if params.blend.x > 0.0 { c = mix(c, outer_b.sample_lod(custom::linear, ou, 0.0).x, params.blend.x); }
        }
    }
    let uv: vec2<f32> = (xz - params.grid.xy) / params.grid.z;
    let e: f32 = inside(uv, params.grid.w);
    var w: f32 = sat(e / 8.0);
    if params.outer.z <= 0.0 { w = select(e >= 0.0, 1.0, 0.0); }
    if w > 0.0 {
        var m: f32 = cover.sample_lod(custom::linear, uv, 0.0).x;
        if params.blend.x > 0.0 { m = mix(m, cover_b.sample_lod(custom::linear, uv, 0.0).x, params.blend.x); }
        c = mix(c, m, w);
    }
    if params.near.z > 0.0 {
        let nu: vec2<f32> = (xz - params.near.xy) / params.near.z;
        let texel: f32 = params.near.z / params.near.w;
        let wn: f32 = sat(inside(nu, params.near.w) / 32.0) * sat(2.0 - foot / texel);
        if wn > 0.0 { c = mix(c, near_cover.sample_lod(custom::linear, nu, 0.0).x, wn); }
    }
    return sat(c * params.layer.w);
}

// The clouds' top over a ground point (m): MODIS's that day on the map's
// grid (tops.x on; where it saw none, or off the map, tops.y), else the
// deck's.
fn top_at(xz: vec2<f32>) -> f32 {
    if params.tops.x <= 0.0 { return params.layer.y; }
    let uv: vec2<f32> = (xz - params.grid.xy) / params.grid.z;
    if inside(uv, 1.0) < 0.0 { return params.tops.y; }
    var t: f32 = tops.sample_lod(custom::linear, uv, 0.0).x;
    if params.blend.x > 0.0 {
        // Each frame's top, its own or the deck's where it has none.
        let tb: f32 = tops_b.sample_lod(custom::linear, uv, 0.0).x;
        t = mix(select(t > 100.0, t, params.tops.y), select(tb > 100.0, tb, params.tops.y), params.blend.x);
        return t;
    }
    return select(t > 100.0, t, params.tops.y);
}

// The column of cloud over a ground point: its base and top (m). Its base
// the deck's, or half its top for clouds lower than that (a low deck's).
fn column(xz: vec2<f32>) -> vec2<f32> {
    let top: f32 = top_at(xz);
    return vec2<f32>(min(params.layer.x, 0.5 * top), top);
}

// The deck's density (0 to 1) at world point w, h its height over the sea
// (curve taken out), resolved to a footprint of foot metres: heaps of a few
// kilometres and their billows, filling as much of a texel as its cover;
// .y how far up its column the point is.
fn density(w: vec3<f32>, h: f32, foot: f32) -> vec2<f32> {
    let col: vec2<f32> = column(w.xz);
    let y: f32 = (h - col.x) / (col.y - col.x);
    if y < 0.0 || y > 1.0 { return vec2<f32>(0.0, y); }
    let c: f32 = cover_at(w.xz, foot);
    if c <= 0.01 { return vec2<f32>(0.0, y); }
    // Heaps a couple of kilometres across, squashed (wider than tall).
    // (Each octave its mean, 0.5, once the footprint is past its size.)
    let p: vec3<f32> = (w + params.drift.xyz) * vec3<f32>(1.0, 2.2, 1.0) / 1800.0;
    // (Faded from a quarter of its wave: the march is at a quarter of the
    // pixels, each four of the footprint's across.)
    let o1: f32 = sat(2.0 - foot / 450.0);
    let o2: f32 = sat(2.0 - foot / 165.0);
    var n: f32 = mix(0.275, 0.55 * noise3(p), o1) + mix(0.14, 0.28 * noise3(p * 2.7 + 7.1), o2);
    // Billows where they can be seen (their mean where they cannot).
    let fine: f32 = sat(2.0 - foot / 100.0);
    // (The finest, 80 m, only nearer: under a base seen from below, the
    // march's steps land on its lumps at random, a speckle.)
    let finest: f32 = sat(2.0 - foot / 40.0);
    n += mix(0.075, 0.15 * noise3(p * 8.1 + 3.7), fine) + mix(0.04, 0.08 * noise3(p * 23.0 + 1.3), finest);
    // A flat base, a rounded top: heaps narrow as they rise.
    // (Rounded over the column's top 60%, not over 1.5 km: a tall column's
    // top as flat as an anvil's, not lifted and dropped a kilometre by each
    // tenth of cover.)
    let R: f32 = min(0.6 * (col.y - col.x), 1500.0);
    let z: f32 = sat((h - (col.y - R)) / R);
    let profile: f32 = sat(y * 4.0) * (1.0 - z * z);
    // As thick as the satellite saw it white: the optical depth of a cover
    // c's whiteness, -ln(1 - 0.95 c), over a full cover's (thin bands pass
    // the sea beneath, a hurricane's core does not).
    let tau: f32 = -log(1.0 - 0.95 * c) / 2.9957;
    return vec2<f32>(sat((n * profile - (1.0 - c) * 0.85 - 0.08) * 8.0) * tau, y);
}

// The towns' light under a ground point (Black Marble's radiance, on the
// map's grid; 0 off it).
fn town_light(xz: vec2<f32>) -> f32 {
    let uv: vec2<f32> = (xz - params.grid.xy) / params.grid.z;
    if inside(uv, 1.0) < 0.0 { return 0.0; }
    return lights.sample_lod(custom::linear, uv, 0.0).x;
}

fn hash2(p: vec2<f32>) -> f32 {
    let q: vec3<f32> = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
    let r: vec3<f32> = q + dot(q, q.yzx + 33.33);
    return fract((r.x + r.y) * r.z);
}

// Lightning's light at world point w (h its height): each 8 km cell whose
// clouds reach 12 km flashes now and then (a strike's few flickers in a
// tenth of a second's slots, more as its top is higher) at a point in it.
// What the eye sees is the cloud the strike lights from within, its light
// scattered out through the cloud's top: a glow some 5 km about the point
// across, fading only slowly with height (the cells about w each lit by
// its own).
const CELL: f32 = 8000.0;
fn lightning(w: vec3<f32>, h: f32) -> f32 {
    if params.flash.y <= 0.0 { return 0.0; }
    let here: vec2<f32> = floor(w.xz / CELL);
    let slot: f32 = floor(params.flash.x * 10.0);
    var e: f32 = 0.0;
    for (var cj: i32 = -1; cj <= 1; cj += 1) {
        for (var ci: i32 = -1; ci <= 1; ci += 1) {
            let cell: vec2<f32> = here + vec2<f32>(f32(ci), f32(cj));
            let centre: vec2<f32> = (cell + vec2<f32>(0.5, 0.5)) * CELL;
            let top: f32 = top_at(centre);
            if top < 12000.0 { continue; }
            // A strike's start a slot of the cell's own while it lasts (3
            // slots): once in about 20 s at 12 km, every 7 s at 15.
            let rate: f32 = mix(0.005, 0.015, sat((top - 12000.0) / 3000.0));
            for (var k: i32 = 0; k < 3; k += 1) {
                let s: f32 = slot - f32(k);
                if hash2(cell * 1.37 + vec2<f32>(s * 0.071, s * 0.013)) < rate {
                    let p: vec2<f32> = centre + (vec2<f32>(hash2(cell + s), hash2(cell - s)) - 0.5) * CELL * 0.6;
                    let y: f32 = top * mix(0.35, 0.7, hash2(cell * 2.1 + s));
                    let r2: f32 = dot(w.xz - p, w.xz - p);
                    // Its flickers: bright, dimmer, a last.
                    let flick: f32 = select(k == 0, 1.0, select(k == 1, 0.35, 0.6));
                    // Ragged: the cloud's own lumps lit more and less.
                    let lumps: f32 = noise3(vec3<f32>(w.x, h * 2.0, w.z) / 2500.0 + vec3<f32>(s * 3.1, 0.0, s * 1.7));
                    e += flick * exp(-r2 / (5000.0 * 5000.0)) * exp(-abs(h - y) / 6000.0) * (0.2 + 1.6 * lumps * lumps);
                }
            }
        }
    }
    return e;
}

fn hg(cosv: f32, g: f32) -> f32 {
    let k: f32 = 1.0 + g * g - 2.0 * g * cosv;
    return (1.0 - g * g) / (12.566 * k * sqrt(k));
}

// The air under the deck, from an eye below its base: lit not by the blue
// sky but by the grey of the cloud over it, so its haze is grey, thick as
// the cover overhead along the ray (an optical depth of 1 in 40 km under
// a full cover), to where the ray meets the ground, the deck or 150 km.
// Returns its light (xyz) and transmittance (w).
fn under_deck(ray: volume::Ray, eye: vec3<f32>, a: f32, b: f32, c: f32) -> vec4<f32> {
    let t_end: f32 = min(ray.scene_dist, 150000.0);
    let t_start: f32 = ray.near;
    if t_end <= t_start || c > params.layer.y { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
    var tau: f32 = 0.0;
    let n: i32 = 8;
    let dt: f32 = (t_end - t_start) / f32(n);
    for (var i: i32 = 0; i < n; i += 1) {
        let t: f32 = t_start + (f32(i) + 0.5) * dt;
        let w: vec3<f32> = eye + ray.dir * t;
        let h: f32 = a * t * t + b * t + c;
        // Only the air under its column's base.
        if h < column(w.xz).x {
            tau += cover_at(w.xz, 4000.0) * dt / 20000.0;
        }
    }
    let Th: f32 = exp(-tau);
    let mid: vec3<f32> = ray.dir * (0.5 * (t_start + t_end));
    let lit: vec3<f32> = volume::sun_light(mid) * 0.03 + volume::sky_light(mid, vec3<f32>(0.0, 1.0, 0.0)) * 0.3;
    return vec4<f32>(lit * (1.0 - Th), Th);
}

pub fn volume(ray: volume::Ray) -> volume::Light {
    let eye: vec3<f32> = camera.eye_world.xyz;
    let p0h: vec2<f32> = eye.xz - params.eye.xy;
    let Rh: f32 = params.eye.z;
    let haze: vec4<f32> = under_deck(ray, eye, dot(ray.dir.xz, ray.dir.xz) / (2.0 * Rh), ray.dir.y + dot(p0h, ray.dir.xz) / Rh, eye.y + dot(p0h, p0h) / (2.0 * Rh));
    let slab: volume::Light = deck(ray, eye);
    // The haze is nearer than the deck: the deck's light seen through it.
    return volume::light(haze.xyz + haze.w * slab.radiance, haze.w * slab.transmittance, slab.depth);
}

fn deck(ray: volume::Ray, eye: vec3<f32>) -> volume::Light {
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
    // Coarse steps (64 across the slab) through the clear air; from the
    // first cloud a step back and steps an eighth as long (not under 25 m),
    // back to the coarse after 24 fine steps of none.
    let N: i32 = 64;
    let dt: f32 = (t1 - t0) / f32(N);
    let fine_dt: f32 = min(dt, max(dt / 8.0, 25.0));
    let jitter: f32 = fract(sin(dot(ray.pixel, vec2<f32>(12.9898, 78.233))) * 43758.5453 + volume::march_index() * 0.61803);
    var T: f32 = 1.0;
    var L: vec3<f32> = vec3<f32>(0.0);
    var depth: f32 = 0.0;
    let mid: vec3<f32> = ray.dir * (0.5 * (t0 + t1));
    let sun: vec3<f32> = volume::sun_light(mid);
    let sky: vec3<f32> = volume::sky_light(mid, vec3<f32>(0.0, 1.0, 0.0));
    var t: f32 = t0 + jitter * dt;
    var step: f32 = dt;
    var empty: i32 = 0;
    for (var i: i32 = 0; i < 192; i += 1) {
        if t > t1 { break; }
        let w: vec3<f32> = eye + ray.dir * t;
        let h: f32 = a * t * t + b * t + c;
        let foot: f32 = volume::footprint(ray, t);
        let dy: vec2<f32> = density(w, h, foot);
        var d: f32 = dy.x;
        var advance: bool = true;
        if d > 0.001 && step > fine_dt {
            // Cloud at a coarse step: back over it in fine ones.
            t = max(t0, t - step) + jitter * fine_dt;
            step = fine_dt;
            empty = 0;
            d = 0.0;
            advance = false;
        } else if d <= 0.001 && step < dt {
            empty += 1;
            if empty >= 24 { step = dt; }
        }
        if d > 0.001 {
            empty = 0;
            let ext: f32 = sigma * d;
            let y: f32 = dy.y;
            // The sun through the deck above: the cover's share of the depth
            // to its column's top along the sun, at half the full extinction.
            let up: f32 = max(top_at(w.xz) - h, 0.0) / max(to_sun.y, 0.08);
            let path: f32 = sigma * 0.35 * cover_at(w.xz, max(foot, up)) * min(up, 6000.0);
            let shade: f32 = exp(-path);
            // Most of a cloud's light has scattered many times: the sun's,
            // forward and diffused, carried far deeper than the single
            // scatter's (an optical depth three tenths as steep: a thick
            // deck's base a tenth of its top) and spread over all directions
            // (a white surface's E / pi at the top).
            let deep: f32 = exp(-path * 0.3);
            var s: vec3<f32> = sun * (shade * phase + 0.25 * deep) + sky * (0.35 + 0.65 * y);
            // At night the towns' light on the base (sodium's orange,
            // spent by a third of the column), and lightning within.
            if params.glow.x > 0.0 {
                s += vec3<f32>(1.0, 0.62, 0.32) * (town_light(w.xz) * params.glow.x * exp(-y * 3.0));
            }
            if params.flash.y > 0.0 {
                s += vec3<f32>(0.8, 0.85, 1.0) * (lightning(w, h) * params.flash.y);
            }
            let a2: f32 = exp(-ext * step);
            if depth == 0.0 { depth = t; }
            L += T * s * (1.0 - a2);
            T *= a2;
            if T < 0.01 { break; }
        }
        if advance { t += step; }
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
        uniforms: { grid: [0, 0, 1, 1], eye: [0, 0, 6371000, 0], layer: [1800, 4200, 0.004, 1], drift: [0, 0, 0, 0], outer: [0, 0, 0, 1], near: [0, 0, 0, 1], tops: [0, 3000, 0, 0], blend: [0, 0, 0, 0], glow: [0, 0, 0, 0], flash: [0, 0, 0, 0] },
    });
    // The deck's base, top, extinction and gain; with a tops map its top
    // the highest a top reaches (the march's ceiling).
    const layer = [1800, 4200, 0.004, 1];
    let topsOn = false;
    const TOPS_CEILING = 14500;
    const sendLayer = () => node.setShaderUniform('layer', [layer[0], topsOn ? TOPS_CEILING : layer[1], layer[2], layer[3]]);
    const empty = { data: new Float32Array(4), width: 1, height: 1, channels: 4 };
    const tex = (c) => {
        const rgba = new Float32Array(c.n * c.n * 4);
        for (let k = 0; k < c.n * c.n; k++) rgba[4 * k] = c.data[k];
        return { data: rgba, width: c.n, height: c.n, channels: 4 };
    };
    node.setShaderTexture('cover', empty);
    node.setShaderTexture('outer_cover', empty);
    node.setShaderTexture('near_cover', empty);
    node.setShaderTexture('tops', empty);
    for (const name of ['cover_b', 'tops_b', 'outer_b', 'lights']) node.setShaderTexture(name, empty);
    return {
        node,
        /**
         * The cover ({data, n}, one value a texel, or null) on the map's grid
         * [x, z, side], and (each optional) a wider one and a finer one about
         * the eye on their own grids.
         */
        setCover(cover, grid, wide = null, wideGrid = null, near = null, nearGrid = null) {
            node.setShaderTexture('cover', cover ? tex(cover) : empty);
            if (cover) node.setShaderUniform('grid', [grid[0], grid[1], grid[2], cover.n]);
            node.setShaderTexture('outer_cover', wide ? tex(wide) : empty);
            node.setShaderUniform('outer', wide ? [wideGrid[0], wideGrid[1], wideGrid[2], wide.n] : [0, 0, 0, 1]);
            node.setShaderTexture('near_cover', near ? tex(near) : empty);
            node.setShaderUniform('near', near ? [nearGrid[0], nearGrid[1], nearGrid[2], near.n] : [0, 0, 0, 1]);
        },
        /**
         * The clouds' tops ({data, n}: m, on the cover's map grid, 0 where
         * none was seen), or null for the deck's top everywhere.
         */
        setTops(t) {
            topsOn = !!t;
            node.setShaderTexture('tops', t ? tex(t) : empty);
            node.setShaderUniform('tops', [topsOn ? 1 : 0, 3000, 0, 0]);
            sendLayer();
        },
        /**
         * A second frame on the same grids as the first's ({data, n} each, or
         * null): its cover, tops and wider cover, mixed in by setBlend(t).
         */
        setFrameB(cover, tops, wide) {
            node.setShaderTexture('cover_b', cover ? tex(cover) : empty);
            node.setShaderTexture('tops_b', tops ? tex(tops) : empty);
            node.setShaderTexture('outer_b', wide ? tex(wide) : empty);
        },
        /** The towns' lights under the clouds ({data, n} on the map's grid, or null). */
        setLights(l) { node.setShaderTexture('lights', l ? tex(l) : empty); },
        /** The towns' light's gain on the bases (0 by day). */
        setGlow(g) { node.setShaderUniform('glow', [g, 0, 0, 0]); },
        /** Lightning: the clock (s) and its gain (0 for none). */
        setFlash(clock, gain) { node.setShaderUniform('flash', [clock, gain, 0, 0]); },
        /** How far from the first frame to the second (0 to 1). */
        setBlend(t) { node.setShaderUniform('blend', [t, 0, 0, 0]); },
        setEye(x, z, R) { node.setShaderUniform('eye', [x, z, R, 0]); },
        setLayer(base, top, sigma = 0.004, gain = 1) { layer.splice(0, 4, base, top, sigma, gain); sendLayer(); },
        setDrift(d) { node.setShaderUniform('drift', [d[0], d[1], d[2], 0]); },
        setEnabled(on) { node.visible = on; },
    };
}
