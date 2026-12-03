// lumina_scene.js — Specialized Vulkan .bk scene geometry modules for Lumina Stage v3:
//   1. LUMINA_INDOOR_SCENE_BK: ultra-slim indoor rooms (Gallery, Atrium, Sanctuary) with zero city VGPR bloat.
//   2. LUMINA_METRO_SCENE_BK:  196-skyscraper 2D Block-DDA Metropolis Downtown Canyon (Dusk & Night)
//      with overhead skybridges, procedural lit office windows, aerial heli-rig, colored LED media wall,
//      and 6.48 m mirror-chrome civic plaza monument.

const COMMON_MATH_BK = /* brokernel */ `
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
    return vec2<f32>(max(max(tSmall.x, tSmall.y), tSmall.z), min(min(tBig.x, tBig.y), tBig.z));
}

fn aabb_normal(p: vec3<f32>, bmin: vec3<f32>, bmax: vec3<f32>) -> vec3<f32> {
    let c = (bmin + bmax) * 0.5;
    let h = (bmax - bmin) * 0.5;
    let d = (p - c) / max(h, vec3<f32>(1e-4, 1e-4, 1e-4));
    let ad = abs(d);
    if ad.x >= ad.y && ad.x >= ad.z { return vec3<f32>(sign(d.x), 0.0, 0.0); }
    if ad.y >= ad.x && ad.y >= ad.z { return vec3<f32>(0.0, sign(d.y), 0.0); }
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
    if h.x <= h.y && h.x > 0.002 && h.x < bestT { return h.x; }
    return -1.0;
}

fn is_emitter(matId: i32) -> bool {
    return matId == 8 || matId == 9;
}

fn spec_weight(h: HitRec) -> f32 {
    if h.matId == 6 { return 0.78; }
    if is_emitter(h.matId) { return 0.0; }
    return (1.0 - h.rough) * 0.25;
}
`;

export const LUMINA_INDOOR_SCENE_BK = /* brokernel */ `
${COMMON_MATH_BK}

fn scene_scale() -> f32 { return 1.0; }
fn is_metro_scene() -> bool { return false; }
fn camera_ro() -> vec3<f32> { return vec3<f32>(0.0, 1.62, 4.05); }
fn camera_tgt() -> vec3<f32> { return vec3<f32>(0.0, 1.15, -0.8); }
fn camera_tan_half() -> f32 { return 0.54; }
fn light_center(params: read_store<f32, 1>) -> vec3<f32> { return vec3<f32>(params[1], params[2], params[3]); }
fn light_color(params: read_store<f32, 1>) -> vec3<f32> { return vec3<f32>(1.08, 0.94, 0.76); }
fn sky_radiance(rd: vec3<f32>, params: read_store<f32, 1>) -> vec3<f32> { return vec3<f32>(0.0); }

fn orb_height(params: read_store<f32, 1>) -> f32 {
    let roomKind = params[0] as i32;
    if roomKind == 2 && abs(params[9]) < 1.25 && params[10] > -1.25 && params[10] < 0.55 { return 0.82; }
    return 0.54;
}

fn trace_scene_ex(ro: vec3<f32>, rd: vec3<f32>, params: read_store<f32, 1>, shadowOnly: bool) -> HitRec {
    var rec: HitRec;
    rec.t = 1e6; rec.pos = ro; rec.nrm = vec3<f32>(0.0, 1.0, 0.0);
    rec.alb = vec3<f32>(0.0); rec.rough = 0.9; rec.emit = vec3<f32>(0.0); rec.matId = 0;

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

    if rd.y < -1e-5 {
        let tF = -ro.y / rd.y;
        if tF > 0.002 && tF < rec.t {
            let p = ro + rd * tF;
            if abs(p.x) <= 3.35 && p.z >= -2.95 && p.z <= 4.75 {
                rec.t = tF; rec.pos = p; rec.nrm = vec3<f32>(0.0, 1.0, 0.0);
                var tile = -0.025;
                if sin(p.x * 3.14159) * sin(p.z * 3.14159) > 0.0 { tile = 0.025; }
                rec.alb = vec3<f32>(0.44 + tile, 0.41 + tile, 0.37 + tile);
                rec.rough = 0.64; rec.emit = vec3<f32>(0.0); rec.matId = 1;
            }
        }
    }
    if rd.y > 1e-5 {
        let tC = (3.25 - ro.y) / rd.y;
        if tC > 0.002 && tC < rec.t {
            let p = ro + rd * tC;
            if abs(p.x) <= 3.35 && p.z >= -2.95 && p.z <= 4.75 {
                let inSky = abs(p.x) < 1.05 && abs(p.z + 0.35) < 0.85;
                rec.t = tC; rec.pos = p; rec.nrm = vec3<f32>(0.0, -1.0, 0.0);
                if inSky {
                    rec.alb = vec3<f32>(0.0); rec.emit = vec3<f32>(1.10, 1.25, 1.55); rec.matId = 9;
                } else {
                    rec.alb = vec3<f32>(0.54, 0.53, 0.50); rec.rough = 0.90; rec.emit = vec3<f32>(0.0); rec.matId = 2;
                }
            }
        }
    }
    if rd.z < -1e-5 {
        let tB = (-2.9 - ro.z) / rd.z;
        if tB > 0.002 && tB < rec.t {
            let p = ro + rd * tB;
            if abs(p.x) <= 3.35 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tB; rec.pos = p; rec.nrm = vec3<f32>(0.0, 0.0, 1.0);
                rec.alb = vec3<f32>(0.62, 0.61, 0.58); rec.rough = 0.88; rec.emit = vec3<f32>(0.0); rec.matId = 3;
            }
        }
    }
    if rd.z > 1e-5 {
        let tFr = (4.7 - ro.z) / rd.z;
        if tFr > 0.002 && tFr < rec.t {
            let p = ro + rd * tFr;
            if abs(p.x) <= 3.35 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tFr; rec.pos = p; rec.nrm = vec3<f32>(0.0, 0.0, -1.0);
                rec.alb = vec3<f32>(0.52, 0.51, 0.49); rec.rough = 0.90; rec.emit = vec3<f32>(0.0); rec.matId = 3;
            }
        }
    }
    if rd.x < -1e-5 {
        let tL = (-3.3 - ro.x) / rd.x;
        if tL > 0.002 && tL < rec.t {
            let p = ro + rd * tL;
            if p.z >= -2.95 && p.z <= 4.75 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tL; rec.pos = p; rec.nrm = vec3<f32>(1.0, 0.0, 0.0);
                rec.alb = vec3<f32>(0.58, 0.57, 0.54); rec.rough = 0.88; rec.emit = vec3<f32>(0.0); rec.matId = 3;
            }
        }
    }
    if rd.x > 1e-5 {
        let tR = (3.3 - ro.x) / rd.x;
        if tR > 0.002 && tR < rec.t {
            let p = ro + rd * tR;
            if p.z >= -2.95 && p.z <= 4.75 && p.y >= 0.0 && p.y <= 3.28 {
                rec.t = tR; rec.pos = p; rec.nrm = vec3<f32>(-1.0, 0.0, 0.0);
                rec.alb = vec3<f32>(0.58, 0.57, 0.54); rec.rough = 0.88; rec.emit = vec3<f32>(0.0); rec.matId = 3;
            }
        }
    }

    let lMin = lightPos - vec3<f32>(0.55, 0.06, 0.45);
    let lMax = lightPos + vec3<f32>(0.55, 0.06, 0.45);
    let tLgt = test_box(ro, invRd, rec.t, lMin, lMax);
    if tLgt > 0.0 {
        let p = ro + rd * tLgt;
        rec.t = tLgt; rec.pos = p; rec.nrm = aabb_normal(p, lMin, lMax);
        rec.alb = vec3<f32>(0.0); rec.rough = 0.5; rec.emit = vec3<f32>(5.2, 4.7, 3.9); rec.matId = 8;
    }

    let pMin = vec3<f32>(panelX - 0.16, 0.0, panelZ - 0.88);
    let pMax = vec3<f32>(panelX + 0.16, 2.35, panelZ + 0.88);
    let tPan = test_box(ro, invRd, rec.t, pMin, pMax);
    if tPan > 0.0 {
        let p = ro + rd * tPan;
        rec.t = tPan; rec.pos = p; rec.nrm = aabb_normal(p, pMin, pMax);
        rec.alb = panelCol; rec.rough = 0.76; rec.emit = vec3<f32>(0.0); rec.matId = 4;
    }

    if roomKind == 0 {
        let b1Min = vec3<f32>(-2.15, 0.0, -1.85);
        let b1Max = vec3<f32>(-1.35, 1.85, -1.05);
        let t1 = test_box(ro, invRd, rec.t, b1Min, b1Max);
        if t1 > 0.0 {
            let p = ro + rd * t1;
            rec.t = t1; rec.pos = p; rec.nrm = aabb_normal(p, b1Min, b1Max);
            rec.alb = vec3<f32>(0.56, 0.55, 0.52); rec.rough = 0.85; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        }
        let b2Min = vec3<f32>(1.45, 0.0, -2.35);
        let b2Max = vec3<f32>(2.35, 2.45, -1.75);
        let t2 = test_box(ro, invRd, rec.t, b2Min, b2Max);
        if t2 > 0.0 {
            let p = ro + rd * t2;
            rec.t = t2; rec.pos = p; rec.nrm = aabb_normal(p, b2Min, b2Max);
            rec.alb = vec3<f32>(0.58, 0.57, 0.54); rec.rough = 0.85; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        }
    } else if roomKind == 1 {
        let c1Min = vec3<f32>(-1.95, 0.0, -1.55);
        let c1Max = vec3<f32>(-1.40, 3.25, -1.00);
        let t1 = test_box(ro, invRd, rec.t, c1Min, c1Max);
        if t1 > 0.0 {
            let p = ro + rd * t1;
            rec.t = t1; rec.pos = p; rec.nrm = aabb_normal(p, c1Min, c1Max);
            rec.alb = vec3<f32>(0.58, 0.56, 0.52); rec.rough = 0.82; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        }
        let c2Min = vec3<f32>(1.40, 0.0, -1.55);
        let c2Max = vec3<f32>(1.95, 3.25, -1.00);
        let t2 = test_box(ro, invRd, rec.t, c2Min, c2Max);
        if t2 > 0.0 {
            let p = ro + rd * t2;
            rec.t = t2; rec.pos = p; rec.nrm = aabb_normal(p, c2Min, c2Max);
            rec.alb = vec3<f32>(0.58, 0.56, 0.52); rec.rough = 0.82; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        }
    } else {
        let dMin = vec3<f32>(-1.35, 0.0, -1.35);
        let dMax = vec3<f32>(1.35, 0.28, 0.65);
        let t1 = test_box(ro, invRd, rec.t, dMin, dMax);
        if t1 > 0.0 {
            let p = ro + rd * t1;
            rec.t = t1; rec.pos = p; rec.nrm = aabb_normal(p, dMin, dMax);
            rec.alb = vec3<f32>(0.46, 0.43, 0.39); rec.rough = 0.68; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        }
        let wMin = vec3<f32>(-1.05, 0.0, -2.25);
        let wMax = vec3<f32>(1.05, 2.55, -1.85);
        let t2 = test_box(ro, invRd, rec.t, wMin, wMax);
        if t2 > 0.0 {
            let p = ro + rd * t2;
            rec.t = t2; rec.pos = p; rec.nrm = aabb_normal(p, wMin, wMax);
            rec.alb = vec3<f32>(0.57, 0.56, 0.53); rec.rough = 0.84; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        }
    }

    let sphY = orb_height(params);
    let oc = ro - vec3<f32>(orbX, sphY, orbZ);
    let bSph = dot(oc, rd);
    let cSph = dot(oc, oc) - 0.54 * 0.54;
    let disc = bSph * bSph - cSph;
    if disc > 0.0 {
        let tS = -bSph - sqrt(disc);
        if tS > 0.002 && tS < rec.t {
            let p = ro + rd * tS;
            rec.t = tS; rec.pos = p; rec.nrm = normalize(p - vec3<f32>(orbX, sphY, orbZ));
            rec.alb = vec3<f32>(0.78, 0.77, 0.75); rec.rough = orbRough; rec.emit = vec3<f32>(0.0); rec.matId = 6;
        }
    }
    return rec;
}

fn trace_scene(ro: vec3<f32>, rd: vec3<f32>, params: read_store<f32, 1>) -> HitRec {
    return trace_scene_ex(ro, rd, params, false);
}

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

fn area_sample(pos: vec3<f32>, nrm: vec3<f32>, u: vec2<f32>, params: read_store<f32, 1>) -> f32 {
    let lp = vec3<f32>(params[1] + (u.x - 0.5) * 1.10, params[2], params[3] + (u.y - 0.5) * 0.90);
    let toL = lp - pos;
    let dist2 = max(0.25, dot(toL, toL));
    let dist = sqrt(dist2);
    let lDir = toL / dist;
    let ndl = dot(nrm, lDir);
    if ndl <= 0.0 { return 0.0; }
    let sh = trace_scene_ex(pos + nrm * 0.012, lDir, params, true);
    if sh.t > dist - 0.08 || sh.matId == 8 { return ndl * 6.8 / dist2; }
    return 0.0;
}

fn sun_at(pos: vec3<f32>, nrm: vec3<f32>, params: read_store<f32, 1>) -> vec3<f32> {
    let sunDir = normalize(vec3<f32>(params[12], params[13], params[14]));
    let sNdl = dot(nrm, sunDir);
    if sNdl <= 0.0 || sunDir.y <= 0.1 { return vec3<f32>(0.0); }
    let shS = trace_scene_ex(pos + nrm * 0.012, sunDir, params, true);
    if shS.matId == 9 { return vec3<f32>(1.30, 1.18, 0.96) * (sNdl * params[15]); }
    return vec3<f32>(0.0);
}
`;

export const LUMINA_METRO_SCENE_BK = /* brokernel */ `
${COMMON_MATH_BK}

fn hash_cell(gx: i32, gz: i32, salt: u32) -> f32 {
    let h = pcg(((gx * 73856093) ^ (gz * 19349663)) as u32 ^ salt);
    return ((h >> 8u) as f32) / 16777216.0;
}

fn scene_scale() -> f32 { return 12.0; }
fn is_metro_scene() -> bool { return true; }
fn camera_ro() -> vec3<f32> { return vec3<f32>(0.0, 16.5, 48.0); }
fn camera_tgt() -> vec3<f32> { return vec3<f32>(0.0, 15.0, -45.0); }
fn camera_tan_half() -> f32 { return 0.56; }
fn light_center(params: read_store<f32, 1>) -> vec3<f32> { return vec3<f32>(params[1] * 8.0, 38.0, params[3] * 14.0 - 10.0); }
fn light_color(params: read_store<f32, 1>) -> vec3<f32> {
    if (params[0] as i32) == 4 { return vec3<f32>(0.92, 0.98, 1.15); }
    return vec3<f32>(1.08, 0.94, 0.76);
}

fn metro_sun_dir(params: read_store<f32, 1>) -> vec3<f32> {
    return normalize(vec3<f32>(0.52 + params[12] * 0.42, 0.36, 0.44 + params[14] * 0.25));
}

fn sky_radiance(rd: vec3<f32>, params: read_store<f32, 1>) -> vec3<f32> {
    let up = clamp(rd.y, 0.0, 1.0);
    if (params[0] as i32) == 4 {
        return mix(vec3<f32>(0.11, 0.13, 0.24), vec3<f32>(0.025, 0.042, 0.105), pow(up, 0.55));
    }
    var sky = mix(vec3<f32>(1.55, 0.82, 0.44), vec3<f32>(0.42, 0.54, 0.82), smoothstep(0.0, 0.28, up));
    sky = mix(sky, vec3<f32>(0.16, 0.30, 0.62), smoothstep(0.24, 0.82, up));
    let sDot = max(0.0, dot(rd, metro_sun_dir(params)));
    return sky + vec3<f32>(1.8, 1.15, 0.55) * pow(sDot, 18.0);
}

fn shade_tower_facade(p: vec3<f32>, nrm: vec3<f32>, gx: i32, gz: i32, towerH: f32, isNight: bool) -> HitRec {
    var r: HitRec;
    r.t = 0.0; r.pos = p; r.nrm = nrm; r.emit = vec3<f32>(0.0); r.matId = 5;
    let matPick = hash_cell(gx, gz, 17u);
    var baseAlb = vec3<f32>(0.54, 0.51, 0.46);
    if matPick < 0.28 { baseAlb = vec3<f32>(0.42, 0.44, 0.48); }
    else if matPick < 0.55 { baseAlb = vec3<f32>(0.52, 0.39, 0.32); }
    else if matPick < 0.78 { baseAlb = vec3<f32>(0.36, 0.38, 0.42); }
    r.alb = baseAlb; r.rough = 0.78;
    if nrm.y > 0.5 { r.alb = baseAlb * 0.55; r.rough = 0.88; return r; }

    let along = select(abs(nrm.x) > 0.5, p.z, p.x);
    let fl = floor(p.y / 3.4) as i32;
    let bay = floor(along / 2.8) as i32;
    let fy = fract(p.y / 3.4);
    let fx = fract(along / 2.8);
    if fy > 0.24 && fy < 0.82 && fx > 0.16 && fx < 0.84 && p.y > 2.6 && p.y < towerH - 2.2 {
        let wh = hash_cell(gx * 31 + bay, gz * 37 + fl, 91u);
        r.alb = vec3<f32>(0.14, 0.17, 0.22); r.rough = 0.24;
        if wh < select(isNight, 0.44, 0.20) {
            let tint = hash_cell(gx * 13 + fl, gz * 29 + bay, 137u);
            var wCol = vec3<f32>(1.0, 0.76, 0.42);
            if tint > 0.72 { wCol = vec3<f32>(0.58, 0.82, 1.0); }
            else if tint > 0.48 { wCol = vec3<f32>(1.0, 0.88, 0.66); }
            r.emit = wCol * select(isNight, 2.35, 1.15);
        }
    } else if isNight && p.y < 4.5 && fy > 0.15 && fx > 0.12 && fx < 0.88 {
        r.alb = vec3<f32>(0.22, 0.20, 0.18);
        r.emit = vec3<f32>(1.45, 0.96, 0.48);
    }
    return r;
}

fn trace_scene_ex(ro: vec3<f32>, rd: vec3<f32>, params: read_store<f32, 1>, shadowOnly: bool) -> HitRec {
    var rec: HitRec;
    rec.t = 1e6; rec.pos = ro; rec.nrm = vec3<f32>(0.0, 1.0, 0.0);
    rec.alb = vec3<f32>(0.0); rec.rough = 0.9; rec.emit = vec3<f32>(0.0); rec.matId = 0;

    var ix = 1.0e6;
    if abs(rd.x) >= 1e-6 { ix = 1.0 / rd.x; } else { if rd.x < 0.0 { ix = -1.0e6; } }
    var iy = 1.0e6;
    if abs(rd.y) >= 1e-6 { iy = 1.0 / rd.y; } else { if rd.y < 0.0 { iy = -1.0e6; } }
    var iz = 1.0e6;
    if abs(rd.z) >= 1e-6 { iz = 1.0 / rd.z; } else { if rd.z < 0.0 { iz = -1.0e6; } }
    let invRd = vec3<f32>(ix, iy, iz);

    let isNight = (params[0] as i32) == 4;
    let lightPos = light_center(params);
    let panelX = params[4] * 7.2;
    let panelZ = params[5] * 12.0 - 12.0;
    let panelCol = vec3<f32>(params[6], params[7], params[8]);
    let orbX = params[9] * 7.5;
    let orbZ = params[10] * 12.0 - 4.0;
    let orbRough = params[11];

    if rd.y < -1e-5 {
        let tF = -ro.y / rd.y;
        if tF > 0.02 && tF < rec.t {
            let p = ro + rd * tF;
            if abs(p.x) <= 220.0 && p.z >= -290.0 && p.z <= 110.0 {
                rec.t = tF; rec.pos = p; rec.nrm = vec3<f32>(0.0, 1.0, 0.0); rec.matId = 1;
                if !shadowOnly {
                    if abs(p.x) < 10.6 {
                        let stripe = select(abs(p.x) < 0.28 && fract(p.z * 0.08) < 0.45, 0.18, 0.0);
                        rec.alb = vec3<f32>(0.18 + stripe, 0.19 + stripe, 0.21 + stripe);
                        rec.rough = select(isNight, 0.24, 0.36);
                    } else {
                        let tile = select(sin(p.x * 0.65) * sin(p.z * 0.65) > 0.0, 0.025, -0.025);
                        rec.alb = vec3<f32>(0.40 + tile, 0.38 + tile, 0.35 + tile);
                        rec.rough = 0.72;
                    }
                }
            }
        }
    }

    let lMin = lightPos - vec3<f32>(6.6, 0.6, 5.4);
    let lMax = lightPos + vec3<f32>(6.6, 0.6, 5.4);
    let tLgt = test_box(ro, invRd, rec.t, lMin, lMax);
    if tLgt > 0.0 {
        let p = ro + rd * tLgt;
        rec.t = tLgt; rec.pos = p; rec.nrm = aabb_normal(p, lMin, lMax);
        rec.alb = vec3<f32>(0.0); rec.rough = 0.5;
        rec.emit = select(isNight, vec3<f32>(4.6, 4.9, 5.5), vec3<f32>(5.2, 4.7, 3.9));
        rec.matId = 8;
    }

    let pMin = vec3<f32>(panelX - 1.6, 0.0, panelZ - 8.8);
    let pMax = vec3<f32>(panelX + 1.6, 26.0, panelZ + 8.8);
    let tPan = test_box(ro, invRd, rec.t, pMin, pMax);
    if tPan > 0.0 {
        let p = ro + rd * tPan;
        rec.t = tPan; rec.pos = p; rec.nrm = aabb_normal(p, pMin, pMax);
        rec.alb = select(isNight, panelCol * 0.55, panelCol);
        rec.rough = select(isNight, 0.45, 0.74);
        rec.emit = select(isNight, panelCol * 2.15, panelCol * 0.38);
        rec.matId = 4;
    }

    let sb1Min = vec3<f32>(-11.2, 22.5, -28.0);
    let sb1Max = vec3<f32>( 11.2, 26.2, -21.5);
    let tSb1 = test_box(ro, invRd, rec.t, sb1Min, sb1Max);
    if tSb1 > 0.0 {
        let p = ro + rd * tSb1;
        rec.t = tSb1; rec.pos = p; rec.nrm = aabb_normal(p, sb1Min, sb1Max);
        rec.alb = vec3<f32>(0.48, 0.47, 0.45); rec.rough = 0.76; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        if !shadowOnly && abs(rec.nrm.z) > 0.5 && p.y > 23.4 && p.y < 25.3 {
            rec.alb = vec3<f32>(0.18, 0.22, 0.28);
            rec.emit = select(isNight, vec3<f32>(1.1, 0.88, 0.58), vec3<f32>(0.35, 0.28, 0.18));
        }
    }
    let sb2Min = vec3<f32>(-11.2, 34.0, -84.0);
    let sb2Max = vec3<f32>( 11.2, 38.2, -77.5);
    let tSb2 = test_box(ro, invRd, rec.t, sb2Min, sb2Max);
    if tSb2 > 0.0 {
        let p = ro + rd * tSb2;
        rec.t = tSb2; rec.pos = p; rec.nrm = aabb_normal(p, sb2Min, sb2Max);
        rec.alb = vec3<f32>(0.46, 0.46, 0.48); rec.rough = 0.76; rec.emit = vec3<f32>(0.0); rec.matId = 5;
        if !shadowOnly && abs(rec.nrm.z) > 0.5 && p.y > 35.0 && p.y < 37.2 {
            rec.emit = select(isNight, vec3<f32>(0.72, 0.92, 1.25), vec3<f32>(0.25, 0.22, 0.16));
        }
    }

    let oc = ro - vec3<f32>(orbX, 6.48, orbZ);
    let bSph = dot(oc, rd);
    let cSph = dot(oc, oc) - 6.48 * 6.48;
    let disc = bSph * bSph - cSph;
    if disc > 0.0 {
        let tS = -bSph - sqrt(disc);
        if tS > 0.02 && tS < rec.t {
            let p = ro + rd * tS;
            rec.t = tS; rec.pos = p; rec.nrm = normalize(p - vec3<f32>(orbX, 6.48, orbZ));
            rec.alb = vec3<f32>(0.80, 0.79, 0.77); rec.rough = orbRough; rec.emit = vec3<f32>(0.0); rec.matId = 6;
        }
    }

    // Fast bounded 2D Block-DDA (9 steps on shadow rays, 12 steps on primary/bounce rays)
    let cell = 22.0;
    let bb = ray_aabb(ro, invRd, vec3<f32>(-165.0, 0.0, -275.0), vec3<f32>(165.0, 125.0, 55.0));
    if bb.x <= bb.y && bb.y > 0.02 && bb.x < rec.t {
        let tStart = max(0.02, bb.x);
        let tEnd = min(rec.t, bb.y);
        let p0 = ro + rd * tStart;
        var gx = floor((p0.x + 11.0) / cell) as i32;
        var gz = floor((p0.z + 11.0) / cell) as i32;
        let stepX = select(rd.x >= 0.0, 1, -1);
        let stepZ = select(rd.z >= 0.0, 1, -1);
        let nextX = (((gx + select(rd.x >= 0.0, 1, 0)) as f32) * cell) - 11.0;
        let nextZ = (((gz + select(rd.z >= 0.0, 1, 0)) as f32) * cell) - 11.0;
        var tMaxX = select(abs(rd.x) > 1e-6, (nextX - ro.x) * invRd.x, 1e9);
        var tMaxZ = select(abs(rd.z) > 1e-6, (nextZ - ro.z) * invRd.z, 1e9);
        let tDeltaX = select(abs(rd.x) > 1e-6, abs(cell * invRd.x), 1e9);
        let tDeltaZ = select(abs(rd.z) > 1e-6, abs(cell * invRd.z), 1e9);
        let maxSteps = select(shadowOnly, 9, 12);

        for (var st = 0; st < 12; st = st + 1) {
            if st >= maxSteps { break; }
            if gx >= -7 && gx <= 7 && gz >= -12 && gz <= 2 {
                if gx != 0 && !(gz == 2 && abs(gx) <= 1) {
                    let h0 = hash_cell(gx, gz, 5u);
                    let towerH = (26.0 + 88.0 * h0 * h0) * select(abs(gx) <= 2, 1.0, 0.72);
                    let cx = (gx as f32) * cell;
                    let cz = (gz as f32) * cell;
                    let hx = 8.3 - 1.1 * hash_cell(gx, gz, 11u);
                    let hz = 8.3 - 1.1 * hash_cell(gx, gz, 23u);
                    let bMin = vec3<f32>(cx - hx, 0.0, cz - hz);
                    let bMax = vec3<f32>(cx + hx, towerH, cz + hz);
                    let tB = test_box(ro, invRd, rec.t, bMin, bMax);
                    if tB > 0.0 {
                        let p = ro + rd * tB;
                        let n = aabb_normal(p, bMin, bMax);
                        rec.t = tB; rec.pos = p; rec.nrm = n; rec.matId = 5;
                        if !shadowOnly {
                            let sh = shade_tower_facade(p, n, gx, gz, towerH, isNight);
                            rec.alb = sh.alb; rec.rough = sh.rough; rec.emit = sh.emit;
                        }
                        break;
                    }
                }
            }
            if tMaxX < tMaxZ {
                if tMaxX > tEnd { break; }
                tMaxX += tDeltaX; gx += stepX;
            } else {
                if tMaxZ > tEnd { break; }
                tMaxZ += tDeltaZ; gz += stepZ;
            }
        }
    }
    return rec;
}

fn trace_scene(ro: vec3<f32>, rd: vec3<f32>, params: read_store<f32, 1>) -> HitRec {
    return trace_scene_ex(ro, rd, params, false);
}

fn area0_at(pos: vec3<f32>, nrm: vec3<f32>, params: read_store<f32, 1>) -> f32 {
    let lc = light_center(params);
    var sum = 0.0;
    for (var j = 0; j < 2; j = j + 1) {
        for (var i = 0; i < 2; i = i + 1) {
            let lp = vec3<f32>(lc.x + ((i as f32) - 0.5) * 6.6, lc.y, lc.z + ((j as f32) - 0.5) * 5.4);
            let toL = lp - pos;
            let dist2 = max(36.0, dot(toL, toL));
            sum += max(0.0, dot(nrm, toL / sqrt(dist2))) * 979.2 / dist2;
        }
    }
    return sum * 0.25;
}

fn area_sample(pos: vec3<f32>, nrm: vec3<f32>, u: vec2<f32>, params: read_store<f32, 1>) -> f32 {
    let lc = light_center(params);
    let lp = vec3<f32>(lc.x + (u.x - 0.5) * 13.2, lc.y, lc.z + (u.y - 0.5) * 10.8);
    let toL = lp - pos;
    let dist2 = max(36.0, dot(toL, toL));
    let dist = sqrt(dist2);
    let lDir = toL / dist;
    let ndl = dot(nrm, lDir);
    if ndl <= 0.0 { return 0.0; }
    let sh = trace_scene_ex(pos + nrm * 0.14, lDir, params, true);
    if sh.t > dist - 0.96 || sh.matId == 8 { return ndl * 979.2 / dist2; }
    return 0.0;
}

fn sun_at(pos: vec3<f32>, nrm: vec3<f32>, params: read_store<f32, 1>) -> vec3<f32> {
    let sunDir = metro_sun_dir(params);
    let sNdl = dot(nrm, sunDir);
    if sNdl <= 0.0 { return vec3<f32>(0.0); }
    let shS = trace_scene_ex(pos + nrm * 0.14, sunDir, params, true);
    if shS.t > 1e5 {
        if (params[0] as i32) == 4 { return vec3<f32>(0.18, 0.28, 0.52) * sNdl; }
        return vec3<f32>(2.15, 1.48, 0.92) * (sNdl * params[15]);
    }
    return vec3<f32>(0.0);
}
`;
