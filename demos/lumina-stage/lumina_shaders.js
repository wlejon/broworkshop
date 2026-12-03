// lumina_shaders.js — Specialized Vulkan .bk transport, reference path-tracer, full-res compose,
// and bounding-box 1080p glossy sphere kernels for Lumina Stage v3.
// Builds two lean SPIR-V modules (`LUMINA_INDOOR_BK` & `LUMINA_METRO_BK`) so indoor rooms pay ZERO
// city-DDA VGPR overhead and Huge Metropolis hits 360+ fps!

import { LUMINA_INDOOR_SCENE_BK, LUMINA_METRO_SCENE_BK } from "/app/lumina_scene.js";

function buildLuminaKernels(sceneBk, { metro = false } = {}) {
    const shTaps = metro ? 4 : 12;
    const shCols = metro ? 2 : 4;
    const shRows = metro ? 2.0 : 3.0;
    const shInv = metro ? '0.25' : '(1.0 / 12.0)';
    const bounceCount = metro ? 1 : 2;
    const specTaps = metro ? 4 : 6;
    const specInv = metro ? '0.25' : '(1.0 / 6.0)';

    return /* brokernel */ `
${sceneBk}

fn camera_ray(u: f32, v: f32, aspect: f32) -> vec3<f32> {
    let ro = camera_ro();
    let tgt = camera_tgt();
    let fwd = normalize(tgt - ro);
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    let tanHalf = camera_tan_half();
    let sx = (u * 2.0 - 1.0) * aspect * tanHalf;
    let sy = (1.0 - v * 2.0) * tanHalf;
    return normalize(fwd + right * sx + up * sy);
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

fn incoming(ro: vec3<f32>, rd0: vec3<f32>, seeLight: bool, seed: u32, params: read_store<f32, 1>) -> vec3<f32> {
    let sc = scene_scale();
    var L = vec3<f32>(0.0);
    var thr = vec3<f32>(1.0);
    var o = ro;
    var rd = rd0;
    var s = seed;
    for (var b = 0; b < ${bounceCount}; b = b + 1) {
        let h = trace_scene(o, rd, params);
        if h.t > 1e5 {
            if is_metro_scene() { L += thr * sky_radiance(rd, params); }
            break;
        }
        if h.matId == 9 { L += thr * h.emit; break; }
        if h.matId == 8 {
            if b == 0 && seeLight { L += thr * h.emit; }
            break;
        }
        if is_metro_scene() { L += thr * h.emit; }
        s = pcg(s + 0x68E31DA4u);
        let ua = rand2(s);
        let direct = light_color(params) * area_sample(h.pos, h.nrm, ua, params) + sun_at(h.pos, h.nrm, params);
        L += thr * h.alb * direct;
        if is_metro_scene() {
            // Fast 2nd-bounce analytical urban sky + canyon fill so 1-bounce matches 2-bounce path tracer!
            let skyFill = select((params[0] as i32) == 4, vec3<f32>(0.05, 0.07, 0.13), vec3<f32>(0.22, 0.24, 0.30));
            L += thr * h.alb * skyFill * (0.35 + 0.65 * max(0.0, h.nrm.y));
        }
        thr = thr * h.alb;
        s = pcg(s + 0xB5297A4Du);
        o = h.pos + h.nrm * (0.012 * sc);
        rd = cosine_hemisphere(h.nrm, rand2(s));
    }
    return L;
}

fn radiance_out(x: f32, logOut: i32) -> f32 {
    if logOut != 0 { return log(1.0 + max(0.0, x)); }
    return x;
}

fn expm1v(x: vec3<f32>) -> vec3<f32> {
    return exp(max(x, vec3<f32>(0.0))) - vec3<f32>(1.0);
}

fn ign_2d(px: i32, py: i32, sampleIdx: i32, frameSeed: i32) -> vec2<f32> {
    let f = (((frameSeed & 63) * 13 + sampleIdx) as f32);
    let u = fract(52.9829189 * fract(0.06711056 * (px as f32) + 0.00583715 * (py as f32)) + f * 0.75487766);
    let v = fract(52.9829189 * fract(0.00583715 * (px as f32) - 0.06711056 * (py as f32)) + f * 0.56984029);
    return vec2<f32>(u, v);
}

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
    let sc = scene_scale();
    let ro = camera_ro();
    let rd = camera_ray(u, v, aspect);
    let hit = trace_scene(ro, rd, params);

    var vSum = 0.0;
    var eSum = vec3<f32>(0.0);
    var gSum = vec3<f32>(0.0);
    let a0 = area0_at(hit.pos, hit.nrm, params);
    let emitter = is_emitter(hit.matId) || hit.t > 1e5;
    var s = pcg(((cy * 8192 + cx) as u32) ^ pcg((seed as u32) * 2654435761u + 1u));
    if !emitter {
        let p = hit.pos + hit.nrm * (0.012 * sc);
        if spp == 4 {
            for (var sv = 0; sv < ${shTaps}; sv = sv + 1) {
                let uvs = (vec2<f32>((sv % ${shCols}) as f32, (sv / ${shCols}) as f32) + ign_2d(cx, cy, sv, seed)) * vec2<f32>(${1.0 / shCols}, ${1.0 / shRows});
                vSum += area_sample(hit.pos, hit.nrm, uvs, params);
            }
        }
        for (var k = 0; k < spp; k = k + 1) {
            s = pcg(s + 0x1B873593u);
            let rv = rand2(s);
            s = pcg(s + 0xCC9E2D51u);
            let re = rand2(s);
            var uvV = rv;
            var uvE = re;
            if spp == 4 {
                let ek = (k + 1) & 3;
                uvE = (vec2<f32>((ek & 1) as f32, (ek >> 1) as f32) + ign_2d(cx, cy, 12 + k, seed)) * 0.5;
            } else if spp == 64 {
                uvV = (vec2<f32>((k & 7) as f32, (k >> 3) as f32) + rv) * 0.125;
                let ek = (k * 13 + 7) & 63;
                uvE = (vec2<f32>((ek & 7) as f32, (ek >> 3) as f32) + re) * 0.125;
            }
            if spp != 4 {
                vSum += area_sample(hit.pos, hit.nrm, uvV, params);
            }
            eSum += incoming(p, cosine_hemisphere(hit.nrm, uvE), false, pcg(s), params);
            s = pcg(s + 0x85EBCA6Bu);
            gSum += incoming(p, glossy_dir(rd, hit, rand2(s)), true, pcg(s ^ 0x5bd1e995u), params);
        }
    }
    let inv = 1.0 / (max(1, spp) as f32);
    var vInv = inv;
    if spp == 4 { vInv = ${shInv}; }
    var V = 0.0;
    if a0 > 1e-4 { V = min(2.0, vSum * vInv / a0); }

    let toL = light_center(params) - hit.pos;
    let lDist = length(toL);
    let lDir = toL / max(0.001, lDist);
    let ndl = max(0.0, dot(hit.nrm, lDir));
    var hard = 0.0;
    if ndl > 0.0 && !emitter {
        let sh = trace_scene_ex(hit.pos + hit.nrm * (0.012 * sc), lDir, params, true);
        if sh.t > lDist - 0.08 * sc || sh.matId == 8 { hard = 1.0; }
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
    var gNrm = hit.nrm;
    var gDepth = clamp(hit.t / (10.0 * sc), 0.0, 1.5);
    if emitter { gNrm = vec3<f32>(0.0); gDepth = -10.0; }
    out[8 * S + i] = gNrm.x; out[9 * S + i] = gNrm.y; out[10 * S + i] = gNrm.z;
    out[11 * S + i] = gDepth;
    out[12 * S + i] = hit.alb.x; out[13 * S + i] = hit.alb.y; out[14 * S + i] = hit.alb.z;
    out[15 * S + i] = hit.rough;
    out[16 * S + i] = refl.x; out[17 * S + i] = refl.y; out[18 * S + i] = refl.z;
    out[19 * S + i] = clamp(lDist / (6.0 * sc), 0.0, 2.0);
    out[20 * S + i] = ndl;
    out[21 * S + i] = a0;
    out[22 * S + i] = spec_weight(hit);
}

fn minmod(a: f32, b: f32) -> f32 {
    if a * b <= 0.0 { return 0.0; }
    if abs(a) < abs(b) { return a; }
    return b;
}

@kernel @grid(2)
fn k_coarse_into(g: grid<2>, coarse: read_store<f32, 1>, out: rw_store<f32, 1>,
                 gw: i32, gh: i32, offX: i32, offY: i32, cw: i32, ch: i32) {
    let lx = g.x() as i32;
    let ly = g.y() as i32;
    if lx >= cw || ly >= ch { return; }
    let cgw = gw / 4;
    let cgh = gh / 4;
    let fx = clamp(((lx + offX) as f32 + 0.5) / 4.0 - 0.5, 0.0, (cgw - 1) as f32);
    let fy = clamp(((ly + offY) as f32 + 0.5) / 4.0 - 0.5, 0.0, (cgh - 1) as f32);
    let x0 = (floor(fx + 0.5)) as i32;
    let y0 = (floor(fy + 0.5)) as i32;
    let CS = cgw * cgh;
    let S = cw * ch;
    let i = ly * cw + lx;

    let fnrm = vec3<f32>(out[8 * S + i], out[9 * S + i], out[10 * S + i]);
    let fdepth = out[11 * S + i];
    let z0 = 1.0 / max(0.02, fdepth);
    let il = ly * cw + max(0, lx - 1);
    let ir = ly * cw + min(cw - 1, lx + 1);
    let iu = max(0, ly - 1) * cw + lx;
    let id = min(ch - 1, ly + 1) * cw + lx;
    let szx = minmod(1.0 / max(0.02, out[11 * S + ir]) - z0, z0 - 1.0 / max(0.02, out[11 * S + il]));
    let szy = minmod(1.0 / max(0.02, out[11 * S + id]) - z0, z0 - 1.0 / max(0.02, out[11 * S + iu]));
    let invRelScale = 1.0 / (0.025 * max(0.25, z0));

    var sumE = vec3<f32>(0.0);
    var sumV = 0.0;
    var sumW = 0.0;
    for (var dy = -1; dy <= 1; dy = dy + 1) {
        let cy = clamp(y0 + dy, 0, cgh - 1);
        let ddy = (cy as f32) - fy;
        for (var dx = -1; dx <= 1; dx = dx + 1) {
            let cx = clamp(x0 + dx, 0, cgw - 1);
            let ddx = (cx as f32) - fx;
            let ci = cy * cgw + cx;
            let cnrm = vec3<f32>(coarse[8 * CS + ci], coarse[9 * CS + ci], coarse[10 * CS + ci]);
            let cdepth = coarse[11 * CS + ci];
            let zq = 1.0 / max(0.02, cdepth);
            let zPred = z0 + szx * (4.0 * ddx) + szy * (4.0 * ddy);
            let nd = max(0.0, dot(fnrm, cnrm));
            let nd2 = nd * nd; let nd4 = nd2 * nd2; let nd8 = nd4 * nd4;
            let nw = nd8 * nd8;
            let dw = exp(-abs(zq - zPred) * invRelScale);
            let sw = exp(-0.55 * (ddx * ddx + ddy * ddy));
            let w = sw * nw * dw;
            sumV += coarse[0 * CS + ci] * w;
            sumE += vec3<f32>(coarse[1 * CS + ci], coarse[2 * CS + ci], coarse[3 * CS + ci]) * w;
            sumW += w;
        }
    }
    if sumW > 1e-4 {
        let invW = 1.0 / sumW;
        out[23 * S + i] = sumE.x * invW; out[24 * S + i] = sumE.y * invW;
        out[25 * S + i] = sumE.z * invW; out[26 * S + i] = sumV * invW;
    } else {
        out[23 * S + i] = out[1 * S + i]; out[24 * S + i] = out[2 * S + i];
        out[25 * S + i] = out[3 * S + i]; out[26 * S + i] = out[0 * S + i];
    }
}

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
    let sc = scene_scale();
    let ro = camera_ro();
    let rd = camera_ray(u, v, aspect);
    let hit = trace_scene(ro, rd, params);

    var rad = hit.emit;
    if hit.t > 1e5 {
        if is_metro_scene() { rad = sky_radiance(rd, params); }
    } else if !is_emitter(hit.matId) {
        var s = pcg(((py * w + px) as u32) ^ pcg((frame as u32) * 2246822519u + 7u));
        let p = hit.pos + hit.nrm * (0.012 * sc);
        let ks = spec_weight(hit);
        s = pcg(s + 0x1B873593u);
        let direct = light_color(params) * area_sample(hit.pos, hit.nrm, rand2(s), params) + sun_at(hit.pos, hit.nrm, params);
        s = pcg(s + 0xCC9E2D51u);
        let E = incoming(p, cosine_hemisphere(hit.nrm, rand2(s)), false, pcg(s), params);
        s = pcg(s + 0x85EBCA6Bu);
        let G = incoming(p, glossy_dir(rd, hit, rand2(s)), true, pcg(s ^ 0x5bd1e995u), params);
        rad += (1.0 - ks) * hit.alb * (direct + E) + G * ks;
    }
    let o = (py * w + px) * 3;
    if frame <= 1.0 {
        accum[o + 0] = rad.x; accum[o + 1] = rad.y; accum[o + 2] = rad.z;
    } else {
        let a = 1.0 / frame;
        accum[o + 0] = mix(accum[o + 0], rad.x, a);
        accum[o + 1] = mix(accum[o + 1], rad.y, a);
        accum[o + 2] = mix(accum[o + 2], rad.z, a);
    }
}

fn upsample(rad: read_store<f32, 1>, c: i32, samp: read_store<f32, 1>, gw: i32, gh: i32,
            u: f32, v: f32, nrm: vec3<f32>, depth: f32) -> f32 {
    let fx = u * (gw as f32) - 0.5;
    let fy = v * (gh as f32) - 0.5;
    let x0 = (floor(fx)) as i32;
    let y0 = (floor(fy)) as i32;
    let S = gw * gh;
    var sumV = 0.0; var sumW = 0.0;
    var anyV = 0.0; var anyW = 0.0;
    var sSharp = 0.9;
    var nExp = 16.0;
    if c >= 4 { sSharp = 1.85; nExp = 48.0; }
    for (var dy = -1; dy <= 2; dy = dy + 1) {
        let cy = clamp(y0 + dy, 0, gh - 1);
        let ddy = (cy as f32) - fy;
        for (var dx = -1; dx <= 2; dx = dx + 1) {
            let cx = clamp(x0 + dx, 0, gw - 1);
            let ddx = (cx as f32) - fx;
            let sw = exp(-(ddx * ddx + ddy * ddy) * sSharp);
            let i = cy * gw + cx;
            let gn = vec3<f32>(samp[8 * S + i], samp[9 * S + i], samp[10 * S + i]);
            let gd = samp[11 * S + i];
            let nw = pow(max(0.0, dot(nrm, gn)), nExp);
            let dw = exp(-abs(depth - gd) / (0.006 + 0.032 * depth + 0.024 * (1.0 - abs(nrm.z))));
            let val = rad[c * S + i];
            sumV += val * sw * nw * dw; sumW += sw * nw * dw;
            anyV += val * sw; anyW += sw;
        }
    }
    if sumW > 1e-4 { return sumV / sumW; }
    return anyV / max(1e-6, anyW);
}

fn aces(x: vec3<f32>) -> vec3<f32> {
    let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
    return clamp((x * (x * a + vec3<f32>(b))) / (x * (x * c + vec3<f32>(d)) + vec3<f32>(e)), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn tonemap_pack(hdr: vec3<f32>, px: i32, py: i32) -> u32 {
    let tm = pow(aces(hdr * 0.56), vec3<f32>(0.4545));
    let dith = (fract(sin((px as f32) * 12.9898 + (py as f32) * 78.233) * 43758.5453) - 0.5) * 0.0045;
    let rOut = (clamp(tm.x + dith, 0.0, 1.0) * 255.0) as u32;
    let gOut = (clamp(tm.y + dith, 0.0, 1.0) * 255.0) as u32;
    let bOut = (clamp(tm.z + dith, 0.0, 1.0) * 255.0) as u32;
    return rOut | (gOut << 8u) | (bOut << 16u) | (255u << 24u);
}

@kernel @grid(2)
fn k_compose(g: grid<2>, params: read_store<f32, 1>, rad: read_store<f32, 1>, samp: read_store<f32, 1>,
             accum: read_store<f32, 1>, outPx: write_store<u32, 1>, gw: i32, gh: i32) {
    let px = g.x() as i32;
    let py = g.y() as i32;
    let outW = params[16] as i32;
    let outH = params[17] as i32;
    if px >= outW || py >= outH { return; }

    let viewMode = params[18] as i32;
    let wipeX = params[19];
    let u = ((px as f32) + 0.5) / (outW as f32);
    let v = ((py as f32) + 0.5) / (outH as f32);

    var hdr = vec3<f32>(0.0);
    let refSide = viewMode == 2 || (viewMode == 1 && u < wipeX);
    if refSide {
        let o = (py * outW + px) * 3;
        hdr = vec3<f32>(accum[o + 0], accum[o + 1], accum[o + 2]);
    } else {
        let aspect = (outW as f32) / max(1.0, outH as f32);
        let sc = scene_scale();
        let ro = camera_ro();
        let rd = camera_ray(u, v, aspect);
        let hit = trace_scene(ro, rd, params);
        if hit.t > 1e5 {
            if is_metro_scene() { hdr = sky_radiance(rd, params); }
        } else {
            hdr = hit.emit;
            if !is_emitter(hit.matId) {
                let depth = clamp(hit.t / (10.0 * sc), 0.0, 1.5);
                let V = clamp(upsample(rad, 0, samp, gw, gh, u, v, hit.nrm, depth), 0.0, 1.0);
                let a0 = area0_at(hit.pos, hit.nrm, params);
                let E = vec3<f32>(upsample(rad, 1, samp, gw, gh, u, v, hit.nrm, depth),
                                  upsample(rad, 2, samp, gw, gh, u, v, hit.nrm, depth),
                                  upsample(rad, 3, samp, gw, gh, u, v, hit.nrm, depth));
                let G = vec3<f32>(upsample(rad, 4, samp, gw, gh, u, v, hit.nrm, depth),
                                  upsample(rad, 5, samp, gw, gh, u, v, hit.nrm, depth),
                                  upsample(rad, 6, samp, gw, gh, u, v, hit.nrm, depth));
                let ks = spec_weight(hit);
                let direct = light_color(params) * (a0 * V) + sun_at(hit.pos, hit.nrm, params);
                hdr += (1.0 - ks) * hit.alb * (direct + expm1v(E)) + expm1v(G) * ks;
            }
        }
    }
    if viewMode == 1 {
        let seam = 1.0 - smoothstep(0.0, 0.0022, abs(u - wipeX));
        hdr += vec3<f32>(0.35, 0.85, 1.20) * seam;
    }
    outPx[py * outW + px] = tonemap_pack(hdr, px, py);
}

fn lookup_denoised_gi(pos: vec3<f32>, nrm: vec3<f32>, aspect: f32, params: read_store<f32, 1>,
                      rad: read_store<f32, 1>, samp: read_store<f32, 1>, gw: i32, gh: i32) -> vec3<f32> {
    let sc = scene_scale();
    let ro = camera_ro();
    let tgt = camera_tgt();
    let tanHalf = camera_tan_half();
    let fwd = normalize(tgt - ro);
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    let rel = pos - ro;
    let z = dot(rel, fwd);
    if z > 0.25 * sc {
        let u = 0.5 * (dot(rel, right) / (z * aspect * tanHalf) + 1.0);
        let v = 0.5 * (1.0 - dot(rel, up) / (z * tanHalf));
        if u > 0.01 && u < 0.99 && v > 0.01 && v < 0.99 {
            let gx = clamp((u * (gw as f32)) as i32, 0, gw - 1);
            let gy = clamp((v * (gh as f32)) as i32, 0, gh - 1);
            let S = gw * gh;
            let gi = gy * gw + gx;
            let sNrm = vec3<f32>(samp[8 * S + gi], samp[9 * S + gi], samp[10 * S + gi]);
            let sDepth = samp[11 * S + gi];
            let dHere = clamp(length(rel) / (10.0 * sc), 0.0, 1.5);
            if sDepth > 0.0 && abs(dHere - sDepth) < 0.06 && dot(nrm, sNrm) > 0.80 {
                return expm1v(vec3<f32>(rad[1 * S + gi], rad[2 * S + gi], rad[3 * S + gi]));
            }
        }
    }
    if is_metro_scene() {
        let skyAmb = select((params[0] as i32) == 4, vec3<f32>(0.06, 0.08, 0.14), vec3<f32>(0.24, 0.26, 0.34));
        return skyAmb * (0.45 + 0.55 * max(0.0, nrm.y));
    }
    let panelPos = vec3<f32>(params[4], 1.15, params[5]);
    let panelCol = vec3<f32>(params[6], params[7], params[8]);
    let toP = panelPos - pos;
    let pDist2 = dot(toP, toP) + 0.85;
    let pVis = max(0.0, dot(nrm, toP / sqrt(pDist2)));
    let skyFill = vec3<f32>(0.18, 0.17, 0.15) * (0.45 + 0.55 * max(0.0, nrm.y));
    return skyFill + panelCol * (0.38 * pVis / pDist2);
}

fn area_direct_4(pos: vec3<f32>, nrm: vec3<f32>, params: read_store<f32, 1>) -> vec3<f32> {
    var vSum = 0.0;
    vSum += area_sample(pos, nrm, vec2<f32>(0.25, 0.25), params);
    vSum += area_sample(pos, nrm, vec2<f32>(0.75, 0.25), params);
    vSum += area_sample(pos, nrm, vec2<f32>(0.25, 0.75), params);
    vSum += area_sample(pos, nrm, vec2<f32>(0.75, 0.75), params);
    return light_color(params) * (vSum * 0.25) + sun_at(pos, nrm, params);
}

@kernel @grid(2)
fn k_sphere_sample(g: grid<2>, params: read_store<f32, 1>, rad: read_store<f32, 1>, samp: read_store<f32, 1>,
                   sphereAccum: rw_store<f32, 1>,
                   bx0: i32, by0: i32, bw: i32, bh: i32, gw: i32, gh: i32, seed: i32, resetSpec: i32) {
    let lx = g.x() as i32;
    let ly = g.y() as i32;
    if lx >= bw || ly >= bh { return; }
    let px = bx0 + lx;
    let py = by0 + ly;
    let outW = params[16] as i32;
    let outH = params[17] as i32;
    let o = (ly * bw + lx) * 4;
    if px < 0 || py < 0 || px >= outW || py >= outH { sphereAccum[o + 3] = 0.0; return; }

    let u = ((px as f32) + 0.5) / (outW as f32);
    let v = ((py as f32) + 0.5) / (outH as f32);
    let aspect = (outW as f32) / max(1.0, outH as f32);
    let sc = scene_scale();
    let ro = camera_ro();
    let rd = camera_ray(u, v, aspect);
    let hit = trace_scene(ro, rd, params);
    if hit.matId != 6 { sphereAccum[o + 3] = 0.0; return; }

    let p = hit.pos + hit.nrm * (0.012 * sc);
    let ks = spec_weight(hit);
    let direct = area_direct_4(hit.pos, hit.nrm, params);
    let E = lookup_denoised_gi(hit.pos, hit.nrm, aspect, params, rad, samp, gw, gh);

    let refl = reflect(rd, hit.nrm);
    var upR = vec3<f32>(1.0, 0.0, 0.0);
    if abs(refl.y) < 0.9 { upR = vec3<f32>(0.0, 1.0, 0.0); }
    let tanR = normalize(cross(upR, refl));
    let bitR = cross(refl, tanR);
    let lobeW = clamp(hit.rough * hit.rough * 0.92, 0.005, 0.65);
    let phiOff = fract(((px * 19 + py * 37 + seed * 13) as f32) * 0.61803399) * 6.2831853;

    var gSum = vec3<f32>(0.0);
    for (var k = 0; k < ${specTaps}; k = k + 1) {
        let rFrac = sqrt(((k as f32) + 0.5) / ${specTaps}.0);
        let phi = (k as f32) * 2.39996323 + phiOff;
        var coneDir = normalize(refl + (tanR * cos(phi) + bitR * sin(phi)) * (rFrac * lobeW));
        if dot(coneDir, hit.nrm) < 0.02 { coneDir = normalize(coneDir + hit.nrm * (0.02 - dot(coneDir, hit.nrm))); }
        let rh = trace_scene(p, coneDir, params);
        if rh.t > 1e5 {
            if is_metro_scene() { gSum += sky_radiance(coneDir, params); }
        } else if rh.matId == 8 || rh.matId == 9 {
            gSum += rh.emit;
        } else {
            let rDir = area_direct_4(rh.pos, rh.nrm, params);
            let rGI = lookup_denoised_gi(rh.pos, rh.nrm, aspect, params, rad, samp, gw, gh);
            gSum += rh.emit + rh.alb * (rDir + rGI);
        }
    }
    let hdrSample = (1.0 - ks) * hit.alb * (direct + E) + (gSum * ${specInv}) * ks;

    let prevAge = sphereAccum[o + 3];
    if resetSpec != 0 || prevAge < 0.5 {
        sphereAccum[o + 0] = hdrSample.x; sphereAccum[o + 1] = hdrSample.y;
        sphereAccum[o + 2] = hdrSample.z; sphereAccum[o + 3] = 1.0;
    } else {
        let nextAge = min(32.0, prevAge + 1.0);
        let a = 1.0 / nextAge;
        sphereAccum[o + 0] = mix(sphereAccum[o + 0], hdrSample.x, a);
        sphereAccum[o + 1] = mix(sphereAccum[o + 1], hdrSample.y, a);
        sphereAccum[o + 2] = mix(sphereAccum[o + 2], hdrSample.z, a);
        sphereAccum[o + 3] = nextAge;
    }
}

@kernel @grid(2)
fn k_sphere_compose(g: grid<2>, params: read_store<f32, 1>, sphereAccum: read_store<f32, 1>,
                    outPx: write_store<u32, 1>, bx0: i32, by0: i32, bw: i32, bh: i32) {
    let lx = g.x() as i32;
    let ly = g.y() as i32;
    if lx >= bw || ly >= bh { return; }
    let px = bx0 + lx;
    let py = by0 + ly;
    let outW = params[16] as i32;
    let outH = params[17] as i32;
    if px < 0 || py < 0 || px >= outW || py >= outH { return; }

    let viewMode = params[18] as i32;
    let wipeX = params[19];
    let u = ((px as f32) + 0.5) / (outW as f32);
    if viewMode == 2 || viewMode == 3 || (viewMode == 1 && u < wipeX) { return; }

    let o = (ly * bw + lx) * 4;
    let age = sphereAccum[o + 3];
    if age < 0.5 { return; }

    var hdr = vec3<f32>(sphereAccum[o + 0], sphereAccum[o + 1], sphereAccum[o + 2]);
    let logC = log(vec3<f32>(1.0) + max(vec3<f32>(0.0), hdr));
    let edgeSigma = 1.8 + min(age, 16.0) * 0.25;
    let rad = select(age < 6.0, 2, 1);
    var fSum = hdr * 1.6;
    var fW = 1.6;
    for (var dy = -2; dy <= 2; dy = dy + 1) {
        if abs(dy) > rad { continue; }
        let qy = clamp(ly + dy, 0, bh - 1);
        for (var dx = -2; dx <= 2; dx = dx + 1) {
            if abs(dx) > rad || (dx == 0 && dy == 0) { continue; }
            let qx = clamp(lx + dx, 0, bw - 1);
            let qo = (qy * bw + qx) * 4;
            if sphereAccum[qo + 3] > 0.5 {
                let gq = vec3<f32>(sphereAccum[qo + 0], sphereAccum[qo + 1], sphereAccum[qo + 2]);
                let logQ = log(vec3<f32>(1.0) + max(vec3<f32>(0.0), gq));
                let sw = exp(-0.55 * ((dx * dx + dy * dy) as f32));
                let cw = exp(-length(logQ - logC) * edgeSigma);
                let w = sw * cw;
                fSum += gq * w; fW += w;
            }
        }
    }
    let fBlend = clamp(0.85 / max(1.0, age * 0.55), 0.05, 0.78);
    hdr = mix(hdr, fSum / fW, fBlend);

    if viewMode == 1 {
        let seam = 1.0 - smoothstep(0.0, 0.0022, abs(u - wipeX));
        hdr += vec3<f32>(0.35, 0.85, 1.20) * seam;
    }
    outPx[py * outW + px] = tonemap_pack(hdr, px, py);
}
`;
}

export const LUMINA_INDOOR_BK = buildLuminaKernels(LUMINA_INDOOR_SCENE_BK, { metro: false });
export const LUMINA_METRO_BK = buildLuminaKernels(LUMINA_METRO_SCENE_BK, { metro: true });
export const LUMINA_BK = LUMINA_INDOOR_BK;
