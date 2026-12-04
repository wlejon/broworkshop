// render_kernel.js — Lumina Stage light transport (.bk): one estimator for the path-traced reference,
// the low-sample inputs the denoisers see, and the converged targets they were trained on.
//
// Pixel radiance, everywhere in this file:
//   L = emit + (1 - ks) * albedo * (LIGHT * area0 * V + sun + E) + ks * G
// area0  unshadowed irradiance from the whole softbox (exact enough, per pixel; no shadow rays)
// V      softbox visibility: mean over the softbox area of (cos * att * visible) / area0, in [0, 1]
// sun    sunbeam through the skylight (exact, hard)
// E      indirect diffuse: mean radiance arriving over the cosine hemisphere (2 bounces, NEE)
// G      glossy: radiance arriving along the glossy lobe (the softbox is seen directly here)
// The reference averages one sample of each per pixel per frame at full resolution; the neural
// path estimates V, E, G with a few samples on a quarter-resolution grid, denoises them with the
// three networks, and composes at full resolution with the exact per-pixel terms.

export const SAMPLE_CHANNELS = 26;
export const COARSE_SPP = 64;
// 0 V | 1..3 E | 4..6 G | 7 hard visibility | 8..10 normal | 11 depth | 12..14 albedo
// 15 roughness | 16..18 reflection dir | 19 light distance | 20 n.l | 21 area0 | 22 ks
// 23..25 coarse E (COARSE_SPP on a grid a quarter the size, bilinear; k_coarse_into)
// V, E, G: the first 7 sample channels, and the networks' output. E and G are carried as log1p(x)
// (k_samples writes them so, k_compose expands them), so the host only copies planes.
export const RADIANCE_CHANNELS = 7;

export const SCENE_PRESETS = {
    gallery:   { id: 0, label: 'Gallery' },
    atrium:    { id: 1, label: 'Atrium' },
    sanctuary: { id: 2, label: 'Sanctuary' },
};

export const PANEL_SWATCHES = {
    crimson: { label: 'Crimson', rgb: [0.96, 0.14, 0.18], hex: '#ef4444' },
    cobalt:  { label: 'Cobalt',  rgb: [0.16, 0.42, 0.98], hex: '#3b82f6' },
    emerald: { label: 'Emerald', rgb: [0.12, 0.88, 0.42], hex: '#10b981' },
    amber:   { label: 'Amber',   rgb: [0.98, 0.62, 0.10], hex: '#f59e0b' },
    ivory:   { label: 'Ivory',   rgb: [0.88, 0.86, 0.82], hex: '#e2e8f0' },
};

// The neural grid for a canvas: a quarter of it, each side a multiple of 8 (the U-Nets pool 3 times).
export function neuralGridFor(w, h) {
    const gw = Math.max(64, Math.round(w / 32) * 8);
    const gh = Math.max(64, Math.round(h / 32) * 8);
    return { gw, gh };
}

const LUMINA_BK = `
fn pcg(s: u32) -> u32 {
    let st = s * 747796405u + 2891336453u;
    let w = ((st >> ((st >> 28u) + 4u)) ^ st) * 277803737u;
    return (w >> 22u) ^ w;
}

fn rand2(seed: u32) -> vec2<f32> {
    let a = pcg(seed);
    let b = pcg(a ^ 0x9E3779B9u);
    return vec2<f32>((a >> 8u) as f32 / 16777216.0, (b >> 8u) as f32 / 16777216.0);
}

fn ray_aabb(ro: vec3<f32>, invRd: vec3<f32>, bmin: vec3<f32>, bmax: vec3<f32>) -> vec2<f32> {
    let t0 = (bmin - ro) * invRd;
    let t1 = (bmax - ro) * invRd;
    let tSmall = min(t0, t1);
    let tBig = max(t0, t1);
    let tNear = max(max(tSmall.x, tSmall.y), tSmall.z);
    let tFar = min(min(tBig.x, tBig.y), tBig.z);
    return vec2<f32>(tNear, tFar);
}

fn aabb_normal(p: vec3<f32>, bmin: vec3<f32>, bmax: vec3<f32>) -> vec3<f32> {
    let c = (bmin + bmax) * 0.5;
    let h = (bmax - bmin) * 0.5;
    let d = (p - c) / max(h, vec3<f32>(1e-4, 1e-4, 1e-4));
    let ad = abs(d);
    if ad.x >= ad.y && ad.x >= ad.z {
        return vec3<f32>(sign(d.x), 0.0, 0.0);
    }
    if ad.y >= ad.x && ad.y >= ad.z {
        return vec3<f32>(0.0, sign(d.y), 0.0);
    }
    return vec3<f32>(0.0, 0.0, sign(d.z));
}

struct HitRec {
    t: f32,
    pos: vec3<f32>,
    nrm: vec3<f32>,
    alb: vec3<f32>,
    rough: f32,
    emit: vec3<f32>,
    matId: i32
}

fn test_box(ro: vec3<f32>, invRd: vec3<f32>, bestT: f32, bmin: vec3<f32>, bmax: vec3<f32>) -> f32 {
    let h = ray_aabb(ro, invRd, bmin, bmax);
    if h.x <= h.y && h.x > 0.002 && h.x < bestT {
        return h.x;
    }
    return -1.0;
}

fn orb_height(params: read_store<f32, 1>) -> f32 {
    let roomKind = params[0] as i32;
    if roomKind == 2 && abs(params[9]) < 1.25 && params[10] > -1.25 && params[10] < 0.55 { return 0.82; }
    return 0.54;
}

fn trace_scene(ro: vec3<f32>, rd: vec3<f32>, params: read_store<f32, 1>) -> HitRec {
    var rec: HitRec;
    rec.t = 1e6;
    rec.pos = ro;
    rec.nrm = vec3<f32>(0.0, 1.0, 0.0);
    rec.alb = vec3<f32>(0.0, 0.0, 0.0);
    rec.rough = 0.9;
    rec.emit = vec3<f32>(0.0, 0.0, 0.0);
    rec.matId = 0;

    var ix = 1.0e6;
    if abs(rd.x) >= 1e-6 { ix = 1.0 / rd.x; } else { if rd.x < 0.0 { ix = -1.0e6; } }
    var iy = 1.0e6;
    if abs(rd.y) >= 1e-6 { iy = 1.0 / rd.y; } else { if rd.y < 0.0 { iy = -1.0e6; } }
    var iz = 1.0e6;
    if abs(rd.z) >= 1e-6 { iz = 1.0 / rd.z; } else { if rd.z < 0.0 { iz = -1.0e6; } }
    let invRd = vec3<f32>(ix, iy, iz);

    let roomKind = params[0] as i32;
    let lightPos = vec3<f32>(params[1], params[2], params[3]);
    let panelX = params[4];
    let panelZ = params[5];
    let panelCol = vec3<f32>(params[6], params[7], params[8]);
    let orbX = params[9];
    let orbZ = params[10];
    let orbRough = params[11];

    // Travertine floor (y = 0)
    if rd.y < -1e-5 {
        let tF = -ro.y / rd.y;
        if tF > 0.002 && tF < rec.t {
            let p = ro + rd * tF;
            if abs(p.x) <= 3.35 && p.z >= -2.95 && p.z <= 4.75 {
                rec.t = tF;
                rec.pos = p;
                rec.nrm = vec3<f32>(0.0, 1.0, 0.0);
                var tile = -0.025;
                if sin(p.x * 3.14159) * sin(p.z * 3.14159) > 0.0 { tile = 0.025; }
                rec.alb = vec3<f32>(0.44 + tile, 0.41 + tile, 0.37 + tile);
                rec.rough = 0.64;
                rec.emit = vec3<f32>(0.0, 0.0, 0.0);
                rec.matId = 1;
            }
        }
    }

    // Ceiling (y = 3.25) with the skylight opening
    if rd.y > 1e-5 {
        let tC = (3.25 - ro.y) / rd.y;
        if tC > 0.002 && tC < rec.t {
            let p = ro + rd * tC;
            if abs(p.x) <= 3.35 && p.z >= -2.95 && p.z <= 4.75 {
                let inSky = abs(p.x) < 1.05 && abs(p.z + 0.35) < 0.85;
                rec.t = tC;
                rec.pos = p;
                rec.nrm = vec3<f32>(0.0, -1.0, 0.0);
                if inSky {
                    rec.alb = vec3<f32>(0.0, 0.0, 0.0);
                    rec.emit = vec3<f32>(1.10, 1.25, 1.55);
                    rec.matId = 9;
                } else {
                    rec.alb = vec3<f32>(0.54, 0.53, 0.50);
                    rec.rough = 0.90;
                    rec.emit = vec3<f32>(0.0, 0.0, 0.0);
                    rec.matId = 2;
                }
            }
        }
    }

    // Walls
    if rd.z < -1e-5 {
        let tB = (-2.9 - ro.z) / rd.z;
        if tB > 0.002 && tB < rec.t {
            let p = ro + rd * tB;
            if abs(p.x) <= 3.35 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tB; rec.pos = p; rec.nrm = vec3<f32>(0.0, 0.0, 1.0);
                rec.alb = vec3<f32>(0.62, 0.61, 0.58); rec.rough = 0.88; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 3;
            }
        }
    }
    if rd.z > 1e-5 {
        let tFr = (4.7 - ro.z) / rd.z;
        if tFr > 0.002 && tFr < rec.t {
            let p = ro + rd * tFr;
            if abs(p.x) <= 3.35 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tFr; rec.pos = p; rec.nrm = vec3<f32>(0.0, 0.0, -1.0);
                rec.alb = vec3<f32>(0.52, 0.51, 0.49); rec.rough = 0.90; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 3;
            }
        }
    }
    if rd.x < -1e-5 {
        let tL = (-3.3 - ro.x) / rd.x;
        if tL > 0.002 && tL < rec.t {
            let p = ro + rd * tL;
            if p.z >= -2.95 && p.z <= 4.75 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tL; rec.pos = p; rec.nrm = vec3<f32>(1.0, 0.0, 0.0);
                rec.alb = vec3<f32>(0.58, 0.57, 0.54); rec.rough = 0.88; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 3;
            }
        }
    }
    if rd.x > 1e-5 {
        let tR = (3.3 - ro.x) / rd.x;
        if tR > 0.002 && tR < rec.t {
            let p = ro + rd * tR;
            if p.z >= -2.95 && p.z <= 4.75 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tR; rec.pos = p; rec.nrm = vec3<f32>(-1.0, 0.0, 0.0);
                rec.alb = vec3<f32>(0.58, 0.57, 0.54); rec.rough = 0.88; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 3;
            }
        }
    }

    // Overhead softbox
    let lMin = lightPos - vec3<f32>(0.55, 0.06, 0.45);
    let lMax = lightPos + vec3<f32>(0.55, 0.06, 0.45);
    let tLgt = test_box(ro, invRd, rec.t, lMin, lMax);
    if tLgt > 0.0 {
        let p = ro + rd * tLgt;
        rec.t = tLgt; rec.pos = p; rec.nrm = aabb_normal(p, lMin, lMax);
        rec.alb = vec3<f32>(0.0, 0.0, 0.0); rec.rough = 0.5;
        rec.emit = vec3<f32>(5.2, 4.7, 3.9);
        rec.matId = 8;
    }

    // Movable coloured partition
    let pMin = vec3<f32>(panelX - 0.16, 0.0, panelZ - 0.88);
    let pMax = vec3<f32>(panelX + 0.16, 2.35, panelZ + 0.88);
    let tPan = test_box(ro, invRd, rec.t, pMin, pMax);
    if tPan > 0.0 {
        let p = ro + rd * tPan;
        rec.t = tPan; rec.pos = p; rec.nrm = aabb_normal(p, pMin, pMax);
        rec.alb = panelCol;
        rec.rough = 0.76;
        rec.emit = vec3<f32>(0.0, 0.0, 0.0);
        rec.matId = 4;
    }

    // Room architecture
    if roomKind == 0 {
        let b1Min = vec3<f32>(-2.15, 0.0, -1.85);
        let b1Max = vec3<f32>(-1.35, 1.85, -1.05);
        let t1 = test_box(ro, invRd, rec.t, b1Min, b1Max);
        if t1 > 0.0 {
            let p = ro + rd * t1;
            rec.t = t1; rec.pos = p; rec.nrm = aabb_normal(p, b1Min, b1Max);
            rec.alb = vec3<f32>(0.56, 0.55, 0.52); rec.rough = 0.85; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 5;
        }
        let b2Min = vec3<f32>(1.45, 0.0, -2.35);
        let b2Max = vec3<f32>(2.35, 2.45, -1.75);
        let t2 = test_box(ro, invRd, rec.t, b2Min, b2Max);
        if t2 > 0.0 {
            let p = ro + rd * t2;
            rec.t = t2; rec.pos = p; rec.nrm = aabb_normal(p, b2Min, b2Max);
            rec.alb = vec3<f32>(0.58, 0.57, 0.54); rec.rough = 0.85; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 5;
        }
    } else if roomKind == 1 {
        let c1Min = vec3<f32>(-1.95, 0.0, -1.55);
        let c1Max = vec3<f32>(-1.40, 3.25, -1.00);
        let t1 = test_box(ro, invRd, rec.t, c1Min, c1Max);
        if t1 > 0.0 {
            let p = ro + rd * t1;
            rec.t = t1; rec.pos = p; rec.nrm = aabb_normal(p, c1Min, c1Max);
            rec.alb = vec3<f32>(0.58, 0.56, 0.52); rec.rough = 0.82; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 5;
        }
        let c2Min = vec3<f32>(1.40, 0.0, -1.55);
        let c2Max = vec3<f32>(1.95, 3.25, -1.00);
        let t2 = test_box(ro, invRd, rec.t, c2Min, c2Max);
        if t2 > 0.0 {
            let p = ro + rd * t2;
            rec.t = t2; rec.pos = p; rec.nrm = aabb_normal(p, c2Min, c2Max);
            rec.alb = vec3<f32>(0.58, 0.56, 0.52); rec.rough = 0.82; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 5;
        }
    } else {
        let dMin = vec3<f32>(-1.35, 0.0, -1.35);
        let dMax = vec3<f32>(1.35, 0.28, 0.65);
        let t1 = test_box(ro, invRd, rec.t, dMin, dMax);
        if t1 > 0.0 {
            let p = ro + rd * t1;
            rec.t = t1; rec.pos = p; rec.nrm = aabb_normal(p, dMin, dMax);
            rec.alb = vec3<f32>(0.46, 0.43, 0.39); rec.rough = 0.68; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 5;
        }
        let wMin = vec3<f32>(-1.05, 0.0, -2.25);
        let wMax = vec3<f32>(1.05, 2.55, -1.85);
        let t2 = test_box(ro, invRd, rec.t, wMin, wMax);
        if t2 > 0.0 {
            let p = ro + rd * t2;
            rec.t = t2; rec.pos = p; rec.nrm = aabb_normal(p, wMin, wMax);
            rec.alb = vec3<f32>(0.57, 0.56, 0.53); rec.rough = 0.84; rec.emit = vec3<f32>(0.0, 0.0, 0.0); rec.matId = 5;
        }
    }

    // Movable glossy sphere
    let sphY = orb_height(params);
    let oc = ro - vec3<f32>(orbX, sphY, orbZ);
    let bSph = dot(oc, rd);
    let cSph = dot(oc, oc) - 0.54 * 0.54;
    let disc = bSph * bSph - cSph;
    if disc > 0.0 {
        let tS = -bSph - sqrt(disc);
        if tS > 0.002 && tS < rec.t {
            let p = ro + rd * tS;
            rec.t = tS;
            rec.pos = p;
            rec.nrm = normalize(p - vec3<f32>(orbX, sphY, orbZ));
            rec.alb = vec3<f32>(0.78, 0.77, 0.75);
            rec.rough = orbRough;
            rec.emit = vec3<f32>(0.0, 0.0, 0.0);
            rec.matId = 6;
        }
    }
    return rec;
}

fn light_color() -> vec3<f32> {
    return vec3<f32>(1.08, 0.94, 0.76);
}

fn is_emitter(matId: i32) -> bool {
    return matId == 8 || matId == 9;
}

// Specular weight of a surface: the sphere is mostly mirror, the rest a faint sheen.
fn spec_weight(h: HitRec) -> f32 {
    if h.matId == 6 { return 0.78; }
    if is_emitter(h.matId) { return 0.0; }
    return (1.0 - h.rough) * 0.25;
}

// Unshadowed irradiance from the whole softbox face (cos * attenuation over a 4x4 stratified set of
// its points, no visibility): smooth, exact enough, and positive wherever any of the light is above
// the surface, so V = shadowed / unshadowed is a visibility fraction in [0, 1].
fn area0_at(pos: vec3<f32>, nrm: vec3<f32>, params: read_store<f32, 1>) -> f32 {
    var sum = 0.0;
    for (var j = 0; j < 4; j = j + 1) {
        for (var i = 0; i < 4; i = i + 1) {
            let lp = vec3<f32>(params[1] + ((i as f32) + 0.5 - 2.0) * 0.275, params[2],
                               params[3] + ((j as f32) + 0.5 - 2.0) * 0.225);
            let toL = lp - pos;
            let dist2 = max(0.25, dot(toL, toL));
            sum += max(0.0, dot(nrm, toL / sqrt(dist2))) * 6.8 / dist2;
        }
    }
    return sum / 16.0;
}

// One sample of shadowed softbox irradiance, the light point drawn uniformly over its face.
fn area_sample(pos: vec3<f32>, nrm: vec3<f32>, u: vec2<f32>, params: read_store<f32, 1>) -> f32 {
    let lp = vec3<f32>(params[1] + (u.x - 0.5) * 1.10, params[2], params[3] + (u.y - 0.5) * 0.90);
    let toL = lp - pos;
    let dist2 = max(0.25, dot(toL, toL));
    let dist = sqrt(dist2);
    let lDir = toL / dist;
    let ndl = dot(nrm, lDir);
    if ndl <= 0.0 { return 0.0; }
    let sh = trace_scene(pos + nrm * 0.012, lDir, params);
    if sh.t > dist - 0.08 || sh.matId == 8 {
        return ndl * 6.8 / dist2;
    }
    return 0.0;
}

// Sunbeam through the skylight: exact and hard.
fn sun_at(pos: vec3<f32>, nrm: vec3<f32>, params: read_store<f32, 1>) -> vec3<f32> {
    let sunDir = normalize(vec3<f32>(params[12], params[13], params[14]));
    let sNdl = dot(nrm, sunDir);
    if sNdl <= 0.0 || sunDir.y <= 0.1 { return vec3<f32>(0.0, 0.0, 0.0); }
    let shS = trace_scene(pos + nrm * 0.012, sunDir, params);
    if shS.matId == 9 {
        return vec3<f32>(1.30, 1.18, 0.96) * (sNdl * params[15]);
    }
    return vec3<f32>(0.0, 0.0, 0.0);
}

fn cosine_hemisphere(n: vec3<f32>, u: vec2<f32>) -> vec3<f32> {
    let r = sqrt(u.x);
    let phi = 6.2831853 * u.y;
    let x = r * cos(phi);
    let y = r * sin(phi);
    let z = sqrt(max(0.0, 1.0 - u.x));
    var up = vec3<f32>(1.0, 0.0, 0.0);
    if abs(n.y) < 0.9 { up = vec3<f32>(0.0, 1.0, 0.0); }
    let tangent = normalize(cross(up, n));
    let bitangent = cross(n, tangent);
    return normalize(tangent * x + bitangent * y + n * z);
}

fn glossy_dir(rd: vec3<f32>, h: HitRec, u: vec2<f32>) -> vec3<f32> {
    let refl = reflect(rd, h.nrm);
    let jitter = cosine_hemisphere(h.nrm, u);
    var d = normalize(refl + (jitter - refl) * clamp(h.rough * h.rough, 0.004, 0.95));
    if dot(d, h.nrm) < 0.02 { d = normalize(d + h.nrm * (0.02 - dot(d, h.nrm))); }
    return d;
}

// Radiance arriving at ro along rd: up to two diffuse bounces with next-event estimation for the
// softbox and the sun. The softbox itself is counted only on a glossy first segment (seeLight),
// since every diffuse vertex already samples it.
fn incoming(ro: vec3<f32>, rd0: vec3<f32>, seeLight: bool, seed: u32, params: read_store<f32, 1>) -> vec3<f32> {
    var L = vec3<f32>(0.0, 0.0, 0.0);
    var thr = vec3<f32>(1.0, 1.0, 1.0);
    var o = ro;
    var rd = rd0;
    var s = seed;
    for (var b = 0; b < 2; b = b + 1) {
        let h = trace_scene(o, rd, params);
        if h.t > 1e5 { break; }
        if h.matId == 9 {
            L += thr * h.emit;
            break;
        }
        if h.matId == 8 {
            if b == 0 && seeLight { L += thr * h.emit; }
            break;
        }
        s = pcg(s + 0x68E31DA4u);
        let ua = rand2(s);
        let direct = light_color() * area_sample(h.pos, h.nrm, ua, params) + sun_at(h.pos, h.nrm, params);
        L += thr * h.alb * direct;
        thr = thr * h.alb;
        s = pcg(s + 0xB5297A4Du);
        o = h.pos + h.nrm * 0.012;
        rd = cosine_hemisphere(h.nrm, rand2(s));
    }
    return L;
}

// E and G travel log1p-compressed (what the networks read and write) unless a pass asks for linear.
fn radiance_out(x: f32, logOut: i32) -> f32 {
    if logOut != 0 { return log(1.0 + max(0.0, x)); }
    return x;
}

fn expm1v(x: vec3<f32>) -> vec3<f32> {
    return exp(max(x, vec3<f32>(0.0, 0.0, 0.0))) - vec3<f32>(1.0, 1.0, 1.0);
}

fn camera_ray(u: f32, v: f32, aspect: f32) -> vec3<f32> {
    let ro = vec3<f32>(0.0, 1.62, 4.05);
    let tgt = vec3<f32>(0.0, 1.15, -0.8);
    let fwd = normalize(tgt - ro);
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    let tanHalf = 0.54;
    let sx = (u * 2.0 - 1.0) * aspect * tanHalf;
    let sy = (1.0 - v * 2.0) * tanHalf;
    return normalize(fwd + right * sx + up * sy);
}

// Low-sample estimates of V, E, G plus the guide features, over a region of the neural grid.
// Writes channel-major into out: SAMPLE_CHANNELS planes of cw x ch.
@kernel @grid(2)
fn k_samples(g: grid<2>, params: read_store<f32, 1>, out: write_store<f32, 1>,
             gw: i32, gh: i32, offX: i32, offY: i32, cw: i32, ch: i32, spp: i32, seed: i32, logOut: i32) {
    let lx = g.x() as i32;
    let ly = g.y() as i32;
    if lx >= cw || ly >= ch { return; }
    let cx = lx + offX;
    let cy = ly + offY;
    let u = ((cx as f32) + 0.5) / (gw as f32);
    let v = ((cy as f32) + 0.5) / (gh as f32);
    let aspect = params[16] / max(1.0, params[17]);
    let ro = vec3<f32>(0.0, 1.62, 4.05);
    let rd = camera_ray(u, v, aspect);
    let hit = trace_scene(ro, rd, params);

    var vSum = 0.0;
    var eSum = vec3<f32>(0.0, 0.0, 0.0);
    var gSum = vec3<f32>(0.0, 0.0, 0.0);
    let a0 = area0_at(hit.pos, hit.nrm, params);
    let emitter = is_emitter(hit.matId) || hit.t > 1e5;
    var s = pcg(((cy * 8192 + cx) as u32) ^ pcg((seed as u32) * 2654435761u + 1u));
    if !emitter {
        let p = hit.pos + hit.nrm * 0.012;
        for (var k = 0; k < spp; k = k + 1) {
            s = pcg(s + 0x1B873593u);
            vSum += area_sample(hit.pos, hit.nrm, rand2(s), params);
            s = pcg(s + 0xCC9E2D51u);
            eSum += incoming(p, cosine_hemisphere(hit.nrm, rand2(s)), false, pcg(s), params);
            s = pcg(s + 0x85EBCA6Bu);
            gSum += incoming(p, glossy_dir(rd, hit, rand2(s)), true, pcg(s ^ 0x5bd1e995u), params);
        }
    }
    let inv = 1.0 / (max(1, spp) as f32);
    var V = 0.0;
    if a0 > 1e-4 { V = min(2.0, vSum * inv / a0); }

    let toL = vec3<f32>(params[1], params[2], params[3]) - hit.pos;
    let lDist = length(toL);
    let lDir = toL / max(0.001, lDist);
    let ndl = max(0.0, dot(hit.nrm, lDir));
    var hard = 0.0;
    if ndl > 0.0 && !emitter {
        let sh = trace_scene(hit.pos + hit.nrm * 0.012, lDir, params);
        if sh.t > lDist - 0.08 || sh.matId == 8 { hard = 1.0; }
    }
    let refl = reflect(rd, hit.nrm);

    let S = cw * ch;
    let i = ly * cw + lx;
    out[0 * S + i] = V;
    out[1 * S + i] = radiance_out(eSum.x * inv, logOut);
    out[2 * S + i] = radiance_out(eSum.y * inv, logOut);
    out[3 * S + i] = radiance_out(eSum.z * inv, logOut);
    out[4 * S + i] = radiance_out(gSum.x * inv, logOut);
    out[5 * S + i] = radiance_out(gSum.y * inv, logOut);
    out[6 * S + i] = radiance_out(gSum.z * inv, logOut);
    out[7 * S + i] = hard;
    out[8 * S + i] = hit.nrm.x;
    out[9 * S + i] = hit.nrm.y;
    out[10 * S + i] = hit.nrm.z;
    out[11 * S + i] = clamp(hit.t / 10.0, 0.0, 1.5);
    out[12 * S + i] = hit.alb.x;
    out[13 * S + i] = hit.alb.y;
    out[14 * S + i] = hit.alb.z;
    out[15 * S + i] = hit.rough;
    out[16 * S + i] = refl.x;
    out[17 * S + i] = refl.y;
    out[18 * S + i] = refl.z;
    out[19 * S + i] = clamp(lDist / 6.0, 0.0, 2.0);
    out[20 * S + i] = ndl;
    out[21 * S + i] = a0;
    out[22 * S + i] = spec_weight(hit);
}

// Coarse E planes (23..25): the COARSE_SPP estimate on the quarter-size grid, bilinearly read at
// each cell of a region. Low noise, low frequency: what the diffuse denoiser keeps colour from.
@kernel @grid(2)
fn k_coarse_into(g: grid<2>, coarse: read_store<f32, 1>, out: write_store<f32, 1>,
                 gw: i32, gh: i32, offX: i32, offY: i32, cw: i32, ch: i32) {
    let lx = g.x() as i32;
    let ly = g.y() as i32;
    if lx >= cw || ly >= ch { return; }
    let cgw = gw / 4;
    let cgh = gh / 4;
    let fx = clamp(((lx + offX) as f32 + 0.5) / 4.0 - 0.5, 0.0, (cgw - 1) as f32);
    let fy = clamp(((ly + offY) as f32 + 0.5) / 4.0 - 0.5, 0.0, (cgh - 1) as f32);
    let x0 = min(cgw - 2, fx as i32);
    let y0 = min(cgh - 2, fy as i32);
    let tx = fx - (x0 as f32);
    let ty = fy - (y0 as f32);
    let CS = cgw * cgh;
    let S = cw * ch;
    let i = ly * cw + lx;
    for (var c = 1; c <= 3; c = c + 1) {
        let b = c * CS + y0 * cgw + x0;
        let top = coarse[b] + (coarse[b + 1] - coarse[b]) * tx;
        let bot = coarse[b + cgw] + (coarse[b + cgw + 1] - coarse[b + cgw]) * tx;
        out[(22 + c) * S + i] = top + (bot - top) * ty;
    }
}

// The path-traced reference: one sample of each term per pixel per frame, averaged over frames.
@kernel @grid(2)
fn k_reference(g: grid<2>, params: read_store<f32, 1>, accum: rw_store<f32, 1>) {
    let px = g.x() as i32;
    let py = g.y() as i32;
    let w = params[16] as i32;
    let h = params[17] as i32;
    if px >= w || py >= h { return; }
    let frame = params[20];
    let u = ((px as f32) + 0.5) / (w as f32);
    let v = ((py as f32) + 0.5) / (h as f32);
    let aspect = (w as f32) / max(1.0, h as f32);
    let ro = vec3<f32>(0.0, 1.62, 4.05);
    let rd = camera_ray(u, v, aspect);
    let hit = trace_scene(ro, rd, params);

    var rad = hit.emit;
    if !is_emitter(hit.matId) && hit.t < 1e5 {
        var s = pcg(((py * w + px) as u32) ^ pcg((frame as u32) * 2246822519u + 7u));
        let p = hit.pos + hit.nrm * 0.012;
        let ks = spec_weight(hit);
        s = pcg(s + 0x1B873593u);
        let direct = light_color() * area_sample(hit.pos, hit.nrm, rand2(s), params) + sun_at(hit.pos, hit.nrm, params);
        s = pcg(s + 0xCC9E2D51u);
        let E = incoming(p, cosine_hemisphere(hit.nrm, rand2(s)), false, pcg(s), params);
        s = pcg(s + 0x85EBCA6Bu);
        let G = incoming(p, glossy_dir(rd, hit, rand2(s)), true, pcg(s ^ 0x5bd1e995u), params);
        rad += (1.0 - ks) * hit.alb * (direct + E) + G * ks;
    }
    let o = (py * w + px) * 3;
    if frame <= 1.0 {
        accum[o + 0] = rad.x;
        accum[o + 1] = rad.y;
        accum[o + 2] = rad.z;
    } else {
        let a = 1.0 / frame;
        accum[o + 0] = mix(accum[o + 0], rad.x, a);
        accum[o + 1] = mix(accum[o + 1], rad.y, a);
        accum[o + 2] = mix(accum[o + 2], rad.z, a);
    }
}

// Joint-bilateral upsample of channel c (of nCh) from the neural grid, guided by the full-res normal
// and depth against the grid's own guide channels in samp.
fn upsample(rad: read_store<f32, 1>, c: i32, samp: read_store<f32, 1>, gw: i32, gh: i32,
            u: f32, v: f32, nrm: vec3<f32>, depth: f32) -> f32 {
    let fx = u * (gw as f32) - 0.5;
    let fy = v * (gh as f32) - 0.5;
    let x0 = (floor(fx)) as i32;
    let y0 = (floor(fy)) as i32;
    let S = gw * gh;
    var sumV = 0.0;
    var sumW = 0.0;
    var anyV = 0.0;
    var anyW = 0.0;
    for (var dy = -1; dy <= 2; dy = dy + 1) {
        let cy = clamp(y0 + dy, 0, gh - 1);
        let ddy = (cy as f32) - fy;
        for (var dx = -1; dx <= 2; dx = dx + 1) {
            let cx = clamp(x0 + dx, 0, gw - 1);
            let ddx = (cx as f32) - fx;
            let sw = exp(-(ddx * ddx + ddy * ddy) * 0.9);
            let i = cy * gw + cx;
            let gn = vec3<f32>(samp[8 * S + i], samp[9 * S + i], samp[10 * S + i]);
            let gd = samp[11 * S + i];
            let nw = pow(max(0.0, dot(nrm, gn)), 16.0);
            let dw = exp(-abs(depth - gd) / (0.004 + 0.02 * depth) );
            let val = rad[c * S + i];
            sumV += val * sw * nw * dw;
            sumW += sw * nw * dw;
            anyV += val * sw;
            anyW += sw;
        }
    }
    if sumW > 1e-4 { return sumV / sumW; }
    return anyV / max(1e-6, anyW);
}

fn aces(x: vec3<f32>) -> vec3<f32> {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (x * a + vec3<f32>(b, b, b))) / (x * (x * c + vec3<f32>(d, d, d)) + vec3<f32>(e, e, e)), vec3<f32>(0.0, 0.0, 0.0), vec3<f32>(1.0, 1.0, 1.0));
}

// Full-res compose. viewMode: 0 neural, 1 split (reference | neural), 2 reference, 3 raw samples.
// rad holds V, E, G on the neural grid (the networks' output, or the raw samples for mode 3).
@kernel @grid(2)
fn k_compose(g: grid<2>, params: read_store<f32, 1>, rad: read_store<f32, 1>, samp: read_store<f32, 1>,
             accum: read_store<f32, 1>, outPx: write_store<u32, 2>, gw: i32, gh: i32) {
    let px = g.x() as i32;
    let py = g.y() as i32;
    let outW = params[16] as i32;
    let outH = params[17] as i32;
    if px >= outW || py >= outH { return; }

    let viewMode = params[18] as i32;
    let wipeX = params[19];
    let u = ((px as f32) + 0.5) / (outW as f32);
    let v = ((py as f32) + 0.5) / (outH as f32);

    var hdr = vec3<f32>(0.0, 0.0, 0.0);
    let refSide = viewMode == 2 || (viewMode == 1 && u < wipeX);
    if refSide {
        let o = (py * outW + px) * 3;
        hdr = vec3<f32>(accum[o + 0], accum[o + 1], accum[o + 2]);
    } else {
        let aspect = (outW as f32) / max(1.0, outH as f32);
        let ro = vec3<f32>(0.0, 1.62, 4.05);
        let rd = camera_ray(u, v, aspect);
        let hit = trace_scene(ro, rd, params);
        hdr = hit.emit;
        if !is_emitter(hit.matId) && hit.t < 1e5 {
            let depth = clamp(hit.t / 10.0, 0.0, 1.5);
            let V = clamp(upsample(rad, 0, samp, gw, gh, u, v, hit.nrm, depth), 0.0, 1.0);
            let a0 = area0_at(hit.pos, hit.nrm, params);
            let E = vec3<f32>(upsample(rad, 1, samp, gw, gh, u, v, hit.nrm, depth),
                              upsample(rad, 2, samp, gw, gh, u, v, hit.nrm, depth),
                              upsample(rad, 3, samp, gw, gh, u, v, hit.nrm, depth));
            let G = vec3<f32>(upsample(rad, 4, samp, gw, gh, u, v, hit.nrm, depth),
                              upsample(rad, 5, samp, gw, gh, u, v, hit.nrm, depth),
                              upsample(rad, 6, samp, gw, gh, u, v, hit.nrm, depth));
            let ks = spec_weight(hit);
            let direct = light_color() * (a0 * V) + sun_at(hit.pos, hit.nrm, params);
            hdr += (1.0 - ks) * hit.alb * (direct + expm1v(E)) + expm1v(G) * ks;
        }
    }
    if viewMode == 1 {
        let seam = 1.0 - smoothstep(0.0, 0.0022, abs(u - wipeX));
        hdr += vec3<f32>(0.35, 0.85, 1.20) * seam;
    }

    let tm = pow(aces(hdr * 0.56), vec3<f32>(0.4545, 0.4545, 0.4545));
    let dith = (fract(sin((px as f32) * 12.9898 + (py as f32) * 78.233) * 43758.5453) - 0.5) * 0.0045;
    let rOut = (clamp(tm.x + dith, 0.0, 1.0) * 255.0) as u32;
    let gOut = (clamp(tm.y + dith, 0.0, 1.0) * 255.0) as u32;
    let bOut = (clamp(tm.z + dith, 0.0, 1.0) * 255.0) as u32;
    outPx[px, py] = rOut | (gOut << 8u) | (bOut << 16u) | (255u << 24u);
}
`;

export class LuminaRenderEngine {
    constructor() {
        this.mod = bro.kernel.compile(LUMINA_BK, { file: 'lumina_gi.bk' });
        this.kSamples = this.mod.kernel('k_samples');
        this.kReference = this.mod.kernel('k_reference');
        this.kCompose = this.mod.kernel('k_compose');
        this.kCoarseInto = this.mod.kernel('k_coarse_into');
        this.coarseBuf = null;
        this.coarseCells = 0;

        this.paramsHost = new Float32Array(24);
        this.paramsBuf = bro.kernel.createBuffer(24 * 4);
        this.sampBuf = null;
        this.radBuf = null;
        this.sampHost = null;
        this.gw = 0;
        this.gh = 0;
        this.regionBuf = null;
        this.regionCells = 0;

        this.accumBuf = null;
        this.outPxBuf = null;
        this.outW = 0;
        this.outH = 0;
    }

    syncParams(state, w, h, { spp = 4, frameIdx = 1 } = {}) {
        const p = this.paramsHost;
        const swatch = state.panelColor;
        p[0] = state.roomId ?? 0;
        p[1] = state.lightX ?? 0.25;
        p[2] = 2.86;
        p[3] = state.lightZ ?? -0.25;
        p[4] = state.panelX ?? -1.05;
        p[5] = state.panelZ ?? -0.55;
        p[6] = swatch[0];
        p[7] = swatch[1];
        p[8] = swatch[2];
        p[9] = state.orbX ?? 0.45;
        p[10] = state.orbZ ?? -0.45;
        p[11] = state.orbRough ?? 0.12;
        const sunEl = state.sunEl ?? 1.05;
        const sunAz = state.sunAz ?? 0.38;
        p[12] = Math.cos(sunEl) * Math.sin(sunAz);
        p[13] = Math.sin(sunEl);
        p[14] = Math.cos(sunEl) * Math.cos(sunAz);
        p[15] = 1.75;
        p[16] = w;
        p[17] = h;
        p[18] = state.viewMode ?? 0;
        p[19] = state.wipeX ?? 0.5;
        p[20] = frameIdx;
        p[21] = spp;
        this.paramsBuf.write(p);
    }

    ensureGrid(gw, gh) {
        if (this.gw === gw && this.gh === gh) return;
        this.gw = gw;
        this.gh = gh;
        this.sampBuf = bro.kernel.createBuffer(SAMPLE_CHANNELS * gw * gh * 4);
        this.radBuf = bro.kernel.createBuffer(RADIANCE_CHANNELS * gw * gh * 4);
        this.sampHost = new Float32Array(SAMPLE_CHANNELS * gw * gh);
    }

    // The coarse E (COARSE_SPP on a grid a quarter of gw x gh) for the coarse planes 23..25.
    _sampleCoarse(gw, gh, seed) {
        const cgw = gw / 4, cgh = gh / 4;
        const cells = cgw * cgh;
        if (this.coarseCells !== cells) {
            this.coarseBuf = bro.kernel.createBuffer(SAMPLE_CHANNELS * cells * 4);
            this.coarseCells = cells;
        }
        this.kSamples.dispatch([cgw, cgh], this.paramsBuf, this.coarseBuf, cgw, cgh, 0, 0, cgw, cgh, COARSE_SPP, seed ^ 0x5a5a5, 1);
    }

    // Low-sample V/E/G + guides over the whole neural grid of a w x h view; returns the host copy.
    sampleGrid(state, w, h, gw, gh, { spp = 4, seed = 1 } = {}) {
        this.ensureGrid(gw, gh);
        this.syncParams(state, w, h, { spp });
        this._sampleCoarse(gw, gh, seed);
        this.kSamples.dispatch([gw, gh], this.paramsBuf, this.sampBuf, gw, gh, 0, 0, gw, gh, spp, seed, 1);
        this.kCoarseInto.dispatch([gw, gh], this.coarseBuf, this.sampBuf, gw, gh, 0, 0, gw, gh);
        this.sampBuf.read(this.sampHost);
        return this.sampHost;
    }

    // The same estimator over a cw x ch region of a gw x gh grid (training crops and targets).
    // logOut: E/G log1p-compressed as the networks see them, with the coarse planes; false for
    // linear output without them (averaging targets).
    sampleRegion(state, w, h, gw, gh, offX, offY, cw, ch, spp, seed, out, logOut = true) {
        const cells = cw * ch;
        if (this.regionCells !== cells) {
            this.regionBuf = bro.kernel.createBuffer(SAMPLE_CHANNELS * cells * 4);
            this.regionCells = cells;
        }
        this.syncParams(state, w, h, { spp });
        if (logOut) this._sampleCoarse(gw, gh, seed);
        this.kSamples.dispatch([cw, ch], this.paramsBuf, this.regionBuf, gw, gh, offX, offY, cw, ch, spp, seed, logOut ? 1 : 0);
        if (logOut) this.kCoarseInto.dispatch([cw, ch], this.coarseBuf, this.regionBuf, gw, gh, offX, offY, cw, ch);
        this.regionBuf.read(out);
        return out;
    }

    ensureFrameBuffers(w, h) {
        if (!this.outPxBuf || this.outW !== w || this.outH !== h) {
            this.outPxBuf = bro.kernel.createBuffer(w * h * 4);
            this.accumBuf = bro.kernel.createBuffer(w * h * 3 * 4);
            this.outW = w;
            this.outH = h;
        }
    }

    // Compose a frame. radiance: Float32Array of V/E/G on the grid (network output), or null to
    // compose the raw samples. refFrame > 0 advances the progressive reference that frame.
    composeToCanvas(canvas, ctx, state, radiance, refFrame) {
        const w = canvas.width;
        const h = canvas.height;
        this.ensureFrameBuffers(w, h);
        this.syncParams(state, w, h, { frameIdx: refFrame });
        if (refFrame > 0) {
            this.kReference.dispatch([w, h], this.paramsBuf, this.accumBuf);
        }
        let rad = this.sampBuf;
        if (radiance) {
            this.radBuf.write(radiance);
            rad = this.radBuf;
        }
        this.kCompose.dispatch([w, h], this.paramsBuf, rad, this.sampBuf, this.accumBuf, this.outPxBuf, this.gw, this.gh);
        ctx.present(this.outPxBuf);
    }

    // Advance the reference only (evaluation).
    accumulateReference(state, w, h, frameIdx) {
        this.ensureFrameBuffers(w, h);
        this.syncParams(state, w, h, { frameIdx });
        this.kReference.dispatch([w, h], this.paramsBuf, this.accumBuf);
    }

    readOutputRgba(out = new Uint8Array(this.outW * this.outH * 4)) {
        if (!this.outPxBuf) return out;
        this.outPxBuf.read(out);
        return out;
    }
}
