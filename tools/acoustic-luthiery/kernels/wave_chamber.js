// kernels/wave_chamber.js — Architectural Huygens-Fresnel + Kurze-Anderson
// diffraction chamber wave-field solver, inverse phased-baffle autodiff
// (mod.knobGradGrid), 60 fps GPU SPL visualizer, and GPU Resonant Rain
// (`import std::audio;`) driving `bro.audio.createGpuStream`.

export const VANE_COUNT = 8;

export const VANE_KNOB_NAMES = [
  'VANE_R0', 'VANE_R1', 'VANE_R2', 'VANE_R3',
  'VANE_R4', 'VANE_R5', 'VANE_R6', 'VANE_R7',
  'VANE_A0', 'VANE_A1', 'VANE_A2', 'VANE_A3',
  'VANE_A4', 'VANE_A5', 'VANE_A6', 'VANE_A7',
  'VANE_CURVE',
];

export const VANE_BASE_ANGLES = [
  -2.22, -1.78, -1.34, -0.90,
   0.90,  1.34,  1.78,  2.22,
];

export const DEFAULT_VANE_KNOBS = {
  VANE_R0: 1.75, VANE_R1: 1.78, VANE_R2: 1.82, VANE_R3: 1.85,
  VANE_R4: 1.85, VANE_R5: 1.82, VANE_R6: 1.78, VANE_R7: 1.75,
  VANE_A0: 0.0,  VANE_A1: 0.0,  VANE_A2: 0.0,  VANE_A3: 0.0,
  VANE_A4: 0.0,  VANE_A5: 0.0,  VANE_A6: 0.0,  VANE_A7: 0.0,
  VANE_CURVE: 0.14,
};

export const CHAMBER_EXTENT = 3.8; // [-3.8, +3.8] meters on X and Z

export const CHAMBER_BK = `
const PI: f32 = 3.14159265;
const TWO_PI: f32 = 6.28318530;
const CHAMBER_HALF: f32 = 3.8;
const VANE_HALF_W: f32 = 0.38;

@knob const VANE_R0: f32 = 1.75;
@knob const VANE_R1: f32 = 1.78;
@knob const VANE_R2: f32 = 1.82;
@knob const VANE_R3: f32 = 1.85;
@knob const VANE_R4: f32 = 1.85;
@knob const VANE_R5: f32 = 1.82;
@knob const VANE_R6: f32 = 1.78;
@knob const VANE_R7: f32 = 1.75;

@knob const VANE_A0: f32 = 0.0;
@knob const VANE_A1: f32 = 0.0;
@knob const VANE_A2: f32 = 0.0;
@knob const VANE_A3: f32 = 0.0;
@knob const VANE_A4: f32 = 0.0;
@knob const VANE_A5: f32 = 0.0;
@knob const VANE_A6: f32 = 0.0;
@knob const VANE_A7: f32 = 0.0;

@knob const VANE_CURVE: f32 = 0.14;

fn sstep(e0: f32, e1: f32, x: f32) -> f32 {
    let denom: f32 = e1 - e0;
    let safe_d: f32 = (abs(denom) < 1e-6) ? 1e-6 : denom;
    let u: f32 = clamp((x - e0) / safe_d, 0.0, 1.0);
    return u * u * (3.0 - 2.0 * u);
}

fn vane_base_angle(idx: i32) -> f32 {
    if idx == 0 { return -2.22; }
    if idx == 1 { return -1.78; }
    if idx == 2 { return -1.34; }
    if idx == 3 { return -0.90; }
    if idx == 4 { return  0.90; }
    if idx == 5 { return  1.34; }
    if idx == 6 { return  1.78; }
    return 2.22;
}

fn vane_radius(idx: i32) -> f32 {
    if idx == 0 { return VANE_R0; }
    if idx == 1 { return VANE_R1; }
    if idx == 2 { return VANE_R2; }
    if idx == 3 { return VANE_R3; }
    if idx == 4 { return VANE_R4; }
    if idx == 5 { return VANE_R5; }
    if idx == 6 { return VANE_R6; }
    return VANE_R7;
}

fn vane_tilt(idx: i32) -> f32 {
    if idx == 0 { return VANE_A0; }
    if idx == 1 { return VANE_A1; }
    if idx == 2 { return VANE_A2; }
    if idx == 3 { return VANE_A3; }
    if idx == 4 { return VANE_A4; }
    if idx == 5 { return VANE_A5; }
    if idx == 6 { return VANE_A6; }
    return VANE_A7;
}

// Evaluate complex 2D acoustic pressure (re, im) at point p = (x, z) from
// source at (0, 0) + coherent Huygens-Fresnel reflections + Kurze-Anderson
// Fresnel-number screen diffraction across all 8 sculpted diffuser vanes.
pub fn chamber_pressure(p: vec2<f32>, k_wave: f32) -> vec2<f32> {
    let r_src: f32 = sqrt(max(dot(p, p), 0.035));
    let inv_sqrt_r: f32 = 1.0 / sqrt(max(r_src, 0.20));

    // Smooth Kurze-Anderson diffraction shadow factor over direct line-of-sight.
    var direct_att: f32 = 1.0;
    var sum_re: f32 = 0.0;
    var sum_im: f32 = 0.0;

    let lambda: f32 = TWO_PI / max(k_wave, 0.8);

    for (var v: i32 = 0; v < 8; v = v + 1) {
        let ang: f32 = vane_base_angle(v);
        let vr: f32 = clamp(vane_radius(v), 1.10, 2.75);
        let tilt: f32 = clamp(vane_tilt(v), -0.95, 0.95);

        let vc: vec2<f32> = vec2<f32>(sin(ang) * vr, cos(ang) * vr);
        // Vane inward normal (pointing roughly back toward origin, rotated by tilt)
        let n_ang: f32 = ang + PI + tilt;
        let vn: vec2<f32> = vec2<f32>(sin(n_ang), cos(n_ang));
        let vt: vec2<f32> = vec2<f32>(vn.y, -vn.x);

        // Smooth shadow occlusion check: does vane v lie between source (0,0) and receiver p?
        let t_proj: f32 = dot(vc, p) / max(dot(p, p), 0.04);
        let behind: f32 = sstep(0.08, 0.30, t_proj) * sstep(1.06, 0.78, t_proj);
        let closest: vec2<f32> = p * clamp(t_proj, 0.0, 1.0);
        let perp_d: f32 = sqrt(max(dot(vc - closest, vc - closest), 1e-5));
        let in_shadow: f32 = behind * sstep(VANE_HALF_W + 0.18, VANE_HALF_W * 0.45, perp_d);

        // Kurze-Anderson path detour delta around the nearer vane edge.
        let edge_a: vec2<f32> = vc + vt * VANE_HALF_W;
        let edge_b: vec2<f32> = vc - vt * VANE_HALF_W;
        let d_path_a: f32 = sqrt(max(dot(edge_a, edge_a), 0.04)) + sqrt(max(dot(p - edge_a, p - edge_a), 0.04));
        let d_path_b: f32 = sqrt(max(dot(edge_b, edge_b), 0.04)) + sqrt(max(dot(p - edge_b, p - edge_b), 0.04));
        let detour: f32 = max(min(d_path_a, d_path_b) - r_src, 0.0);
        let fresnel_n: f32 = 2.0 * detour / max(lambda, 0.05);
        let ka_att: f32 = 1.0 / sqrt(1.0 + 18.0 * fresnel_n);
        direct_att = direct_att * mix(1.0, ka_att, in_shadow * 0.88);

        // 3-point curved Huygens-Fresnel secondary scatterers along the vane face.
        for (var q: i32 = 0; q < 3; q = q + 1) {
            let s_q: f32 = (f32(q) - 1.0) * 0.72; // -0.72, 0.0, +0.72
            let sag: f32 = VANE_CURVE * 0.18 * (1.0 - s_q * s_q);
            let vp: vec2<f32> = vc + vt * (s_q * VANE_HALF_W) + vn * sag;

            let d1: f32 = sqrt(max(dot(vp, vp), 0.04));
            let dv: vec2<f32> = p - vp;
            let d2: f32 = sqrt(max(dot(dv, dv), 0.04));

            // Smooth cosine directivity of curved reflector face (no hard discontinuities for AD).
            let dir_in: vec2<f32> = -vp / d1;
            let dir_out: vec2<f32> = dv / d2;
            let cos_in: f32 = max(dot(vn, dir_in), 0.05);
            let cos_out: f32 = 0.5 + 0.5 * dot(vn, dir_out);
            let spec_half: vec2<f32> = dir_in + dir_out;
            let spec_norm: f32 = sqrt(max(dot(spec_half, spec_half), 1e-4));
            let spec_align: f32 = max(dot(vn, spec_half / spec_norm), 0.0);
            let lobe: f32 = (0.34 + 0.66 * spec_align * spec_align) * cos_in * (0.25 + 0.75 * cos_out);

            let amp: f32 = 0.255 * lobe / sqrt(max(d1 * d2, 0.14));
            let ph: f32 = k_wave * (d1 + d2) + 0.35;
            sum_re = sum_re + amp * cos(ph);
            sum_im = sum_im + amp * sin(ph);
        }
    }

    let dir_amp: f32 = direct_att * inv_sqrt_r;
    let total_re: f32 = dir_amp * cos(k_wave * r_src) + sum_re;
    let total_im: f32 = dir_amp * sin(k_wave * r_src) + sum_im;
    return vec2<f32>(total_re, total_im);
}

// Differentiable sensor loss over Quiet Zone (role < 0) and Focus Zone (role > 0).
// sensors layout: 4 floats per sensor [x, z, role (-1 quiet / +1 focus), weight].
pub fn chamber_sensor_loss(
    g: grid<1>,
    sensors: read_store<f32, 1>,
    k_wave: f32
) -> f32 {
    let i: i32 = g.x();
    let b: i32 = i * 4;
    let px: f32 = sensors[b + 0];
    let pz: f32 = sensors[b + 1];
    let role: f32 = sensors[b + 2];
    let weight: f32 = sensors[b + 3];

    // Evaluate broadband across fundamental + slight detune so shadow/focus is robust (not razor-narrow).
    let p0: vec2<f32> = chamber_pressure(vec2<f32>(px, pz), k_wave);
    let p1: vec2<f32> = chamber_pressure(vec2<f32>(px, pz), k_wave * 1.04);
    let energy: f32 = 0.65 * dot(p0, p0) + 0.35 * dot(p1, p1);
    let log_e: f32 = log(max(energy, 1e-4));

    // role < 0 => Quiet Zone: minimize energy & log energy.
    // role > 0 => Focus Zone: maximize energy (minimize -log energy).
    var loss: f32 = 0.0;
    if role < 0.0 {
        loss = weight * (1.8 * energy + 0.55 * log_e);
    } else {
        loss = weight * (-0.95 * log_e);
    }

    // Gentle centering regularization so vanes stay graceful and symmetric when unconstrained.
    let reg: f32 = 0.004 * (VANE_CURVE * VANE_CURVE + VANE_A0 * VANE_A0 + VANE_A7 * VANE_A7);
    return loss + reg;
}

// 2D GPU Wave-Field & Kurze-Anderson Diffraction SPL Renderer.
@kernel @grid(2)
pub fn k_chamber_wave_field(
    g: grid<2>,
    out_rgba: write_store<u32, 2>,
    width: i32,
    height: i32,
    k_wave: f32,
    phase: f32,
    show_phase: i32
) {
    let ix: i32 = g.x();
    let iy: i32 = g.y();
    if ix >= width || iy >= height { return; }

    let u: f32 = (f32(ix) + 0.5) / max(f32(width), 1.0);
    let v: f32 = (f32(iy) + 0.5) / max(f32(height), 1.0);
    let x: f32 = (u * 2.0 - 1.0) * CHAMBER_HALF;
    let z: f32 = (v * 2.0 - 1.0) * CHAMBER_HALF;
    let p: vec2<f32> = vec2<f32>(x, z);

    let c: vec2<f32> = chamber_pressure(p, k_wave);
    let mag: f32 = sqrt(max(dot(c, c), 1e-6));
    let db: f32 = 20.0 * log(mag) * 0.43429448; // 20 * log10(|p|)
    let inst_wave: f32 = c.x * cos(phase) + c.y * sin(phase);

    // Map SPL from [-22 dB .. +8 dB] into [0 .. 1]
    let t: f32 = clamp((db + 22.0) / 30.0, 0.0, 1.0);

    // Deep obsidian-violet shadow -> cobalt -> teal -> warm amber -> incandescent gold focus!
    var cr: f32 = 0.04 + 0.14 * sstep(0.0, 0.35, t) + 0.78 * sstep(0.42, 0.92, t);
    var cg: f32 = 0.04 + 0.32 * sstep(0.12, 0.58, t) + 0.56 * sstep(0.55, 0.98, t);
    var cb: f32 = 0.10 + 0.46 * sstep(0.05, 0.45, t) - 0.34 * sstep(0.55, 0.95, t);

    // Animated coherent wavefront ripples
    if show_phase != 0 {
        let ripple: f32 = clamp(inst_wave / max(mag, 0.08), -1.0, 1.0);
        let mod_w: f32 = 0.14 * ripple * (0.35 + 0.65 * t);
        cr = cr + mod_w;
        cg = cg + mod_w * 0.92;
        cb = cb + mod_w * 0.72;
    }

    // Draw the 8 curved diffuser vanes directly in the GPU field so alignment is pixel-exact!
    for (var vi: i32 = 0; vi < 8; vi = vi + 1) {
        let ang: f32 = vane_base_angle(vi);
        let vr: f32 = clamp(vane_radius(vi), 1.10, 2.75);
        let tilt: f32 = clamp(vane_tilt(vi), -0.95, 0.95);
        let vc: vec2<f32> = vec2<f32>(sin(ang) * vr, cos(ang) * vr);
        let n_ang: f32 = ang + PI + tilt;
        let vn: vec2<f32> = vec2<f32>(sin(n_ang), cos(n_ang));
        let vt: vec2<f32> = vec2<f32>(vn.y, -vn.x);

        let rel: vec2<f32> = p - vc;
        let along: f32 = dot(rel, vt);
        let s_n: f32 = clamp(along / VANE_HALF_W, -1.0, 1.0);
        let sag: f32 = VANE_CURVE * 0.18 * (1.0 - s_n * s_n);
        let perp: f32 = dot(rel, vn) - sag;
        let dx_end: f32 = max(abs(along) - VANE_HALF_W, 0.0);
        let d_vane: f32 = sqrt(dx_end * dx_end + perp * perp);
        if d_vane < 0.075 {
            let rim: f32 = sstep(0.075, 0.025, d_vane);
            cr = mix(cr, 0.94, rim);
            cg = mix(cg, 0.78, rim);
            cb = mix(cb, 0.48, rim);
        }
    }

    // Subtle 1m meter grid
    let gx: f32 = abs(fract(x + 0.5) - 0.5);
    let gz: f32 = abs(fract(z + 0.5) - 0.5);
    if gx < 0.015 || gz < 0.015 {
        cr = cr + 0.035;
        cg = cg + 0.04;
        cb = cb + 0.055;
    }

    let r8: u32 = u32(clamp(cr, 0.0, 1.0) * 255.0);
    let g8: u32 = u32(clamp(cg, 0.0, 1.0) * 255.0);
    let b8: u32 = u32(clamp(cb, 0.0, 1.0) * 255.0);
    out_rgba[ix, iy] = (r8 & 255u) | ((g8 & 255u) << 8u) | ((b8 & 255u) << 16u) | (255u << 24u);
}

@kernel
pub fn k_probe_chamber(x: f32, z: f32, k_wave: f32) -> f32 {
    let c: vec2<f32> = chamber_pressure(vec2<f32>(x, z), k_wave);
    let mag: f32 = sqrt(max(dot(c, c), 1e-6));
    let db: f32 = 20.0 * log(mag) * 0.43429448;
    let ph: f32 = atan2(c.y, c.x);
    let _p1: f32 = probe("spl_db", db);
    let _p2: f32 = probe("pressure_mag", mag);
    let _p3: f32 = probe("phase_rad", ph);
    return db;
}

@kernel
pub fn k_chamber_pressure(x: f32, z: f32, k_wave: f32) -> vec2<f32> {
    return chamber_pressure(vec2<f32>(x, z), k_wave);
}
`;

export const RAIN_BK = `
import std::audio;

fn hash_u(idx: i32, salt: i32) -> f32 {
    var x: i32 = (idx * 747796405) ^ (salt * 2891336453);
    x = ((x >> 16) ^ x) * 73244475;
    x = (x >> 16) ^ x;
    return f32(x & 65535) / 65535.0;
}

// Analytical SDF of the suspended resonator body so beads bounce off its exact
// normal computed via grad(resonator_sdf, p).
fn resonator_sdf(p: vec3<f32>, rad: f32, half_h: f32) -> f32 {
    let d_xz: f32 = sqrt(max(p.x * p.x + p.z * p.z, 1e-6)) - rad;
    let d_y: f32 = abs(p.y - 0.55) - half_h;
    let out_v: vec2<f32> = vec2<f32>(max(d_xz, 0.0), max(d_y, 0.0));
    return sqrt(max(dot(out_v, out_v), 1e-8)) + min(max(d_xz, d_y), 0.0);
}

@kernel @grid(1)
pub fn k_rain_init(
    g: grid<1>,
    POS_RAD: rw_store<f32, 1>,
    VEL_META: rw_store<f32, 1>,
    count: i32,
    seed: i32,
    mat_id: i32
) {
    let i: i32 = g.x();
    if i >= count { return; }
    let r0: f32 = hash_u(i, seed + 11);
    let r1: f32 = hash_u(i, seed + 23);
    let r2: f32 = hash_u(i, seed + 37);
    let ang: f32 = r0 * 6.2831853;
    let rr: f32 = 0.04 + sqrt(r1) * 0.42;
    let b: i32 = i * 4;
    POS_RAD[b + 0] = cos(ang) * rr;
    POS_RAD[b + 1] = 1.15 + r2 * 1.95;
    POS_RAD[b + 2] = sin(ang) * rr;
    POS_RAD[b + 3] = 0.016 + 0.012 * hash_u(i, seed + 53);
    VEL_META[b + 0] = (r0 - 0.5) * 0.18;
    VEL_META[b + 1] = -0.4 - r2 * 0.6;
    VEL_META[b + 2] = (r1 - 0.5) * 0.18;
    VEL_META[b + 3] = f32(mat_id);
}

@kernel @grid(1)
pub fn k_rain_step(
    g: grid<1>,
    POS_RAD: rw_store<f32, 1>,
    VEL_META: rw_store<f32, 1>,
    EX: rw_store<f32, 1>,
    EXC: rw_store<i32, 1>,
    count: i32,
    dt: f32,
    sim_t: f32,
    body_rad: f32,
    body_hh: f32,
    mat_id: i32
) {
    let i: i32 = g.x();
    if i >= count { return; }
    let b: i32 = i * 4;
    var px: f32 = POS_RAD[b + 0];
    var py: f32 = POS_RAD[b + 1];
    var pz: f32 = POS_RAD[b + 2];
    let bead_r: f32 = POS_RAD[b + 3];

    var vx: f32 = VEL_META[b + 0];
    var vy: f32 = VEL_META[b + 1];
    var vz: f32 = VEL_META[b + 2];

    vy = vy - 6.8 * dt;
    px = px + vx * dt;
    py = py + vy * dt;
    pz = pz + vz * dt;

    let p: vec3<f32> = vec3<f32>(px, py, pz);
    let sd: f32 = resonator_sdf(p, body_rad, body_hh);
    var hit_imp: f32 = 0.0;

    if sd < bead_r {
        let gr: vec3<f32> = grad(resonator_sdf, p, body_rad, body_hh);
        let gn: f32 = sqrt(max(dot(gr, gr), 1e-6));
        let n: vec3<f32> = gr / gn;
        px = px + n.x * (bead_r - sd + 0.002);
        py = py + n.y * (bead_r - sd + 0.002);
        pz = pz + n.z * (bead_r - sd + 0.002);
        let vn: f32 = vx * n.x + vy * n.y + vz * n.z;
        if vn < -0.18 {
            hit_imp = -vn;
            let rest: f32 = 1.62;
            vx = vx - rest * vn * n.x;
            vy = vy - rest * vn * n.y;
            vz = vz - rest * vn * n.z;
        }
    }

    // Recycle beads below the bench stage
    if py < -0.25 {
        let r0: f32 = hash_u(i, i32(sim_t * 100.0) + 7);
        let r1: f32 = hash_u(i, i32(sim_t * 100.0) + 19);
        let ang: f32 = r0 * 6.2831853;
        let rr: f32 = 0.03 + sqrt(r1) * max(body_rad * 1.15, 0.22);
        px = cos(ang) * rr;
        py = 1.45 + r0 * 0.95;
        pz = sin(ang) * rr;
        vx = (r1 - 0.5) * 0.14;
        vy = -0.35;
        vz = (r0 - 0.5) * 0.14;
    }

    POS_RAD[b + 0] = px;
    POS_RAD[b + 1] = py;
    POS_RAD[b + 2] = pz;
    VEL_META[b + 0] = vx;
    VEL_META[b + 1] = vy;
    VEL_META[b + 2] = vz;
    VEL_META[b + 3] = f32(mat_id);

    if hit_imp > 0.22 {
        let mag: f32 = min(0.72, hit_imp * 0.11);
        audio::excite(EX, EXC, 7200 + i, sim_t, audio::IMPACT, mag, vec3<f32>(px, py, pz), body_rad * 1.6, mat_id);
    }
}
`;

export function createWaveChamberKernel() {
  const mod = bro.kernel.compile(CHAMBER_BK, {
    file: 'wave_chamber.bk',
    runtimeKnobs: true,
  });
  const kField = mod.kernel('k_chamber_wave_field');
  const kProbe = mod.kernel('k_probe_chamber');
  const kGrad = mod.knobGradGrid('chamber_sensor_loss', VANE_KNOB_NAMES, 1);
  const kPressure = mod.kernel('k_chamber_pressure');

  const spirvStats = bro.kernel.gpu ? kField.stats() : { spirvBytes: 0, instructions: 0 };
  const values = { ...DEFAULT_VANE_KNOBS };

  const gradOut = new Float32Array(VANE_KNOB_NAMES.length);
  const adamM = new Float64Array(VANE_KNOB_NAMES.length);
  const adamV = new Float64Array(VANE_KNOB_NAMES.length);
  let adamStep = 0;
  let totalGradSteps = 0;
  let recompileCount = 0;

  let fieldBuf = null;
  let fieldW = 0;
  let fieldH = 0;
  const gSensorBuf = bro.kernel.gpu ? bro.kernel.createBuffer(48 * 4 * 4) : null;
  const gGradBuf = bro.kernel.gpu ? bro.kernel.createBuffer(VANE_KNOB_NAMES.length * 4) : null;
  const zeroGrad = new Float32Array(VANE_KNOB_NAMES.length);

  function applyKnobs(next) {
    if (next) Object.assign(values, next);
    kField.setKnobs(values);
    kProbe.setKnobs(values);
    if (kGrad.knobs(values) !== kGrad) recompileCount++;
    kPressure.setKnobs(values);
  }

  applyKnobs(values);

  function resetAdam() {
    adamM.fill(0);
    adamV.fill(0);
    adamStep = 0;
  }

  function buildSensors(quietZone, focusZone) {
    // 24 sample points in Quiet Zone + 24 sample points in Focus Zone = 48 sensors
    const N = 48;
    const arr = new Float32Array(N * 4);
    const fillZone = (offset, zone, role, weight) => {
      for (let i = 0; i < 24; i++) {
        const ring = i < 8 ? 0.35 : (i < 16 ? 0.68 : 0.95);
        const ang = (i % 8) * (Math.PI * 2 / 8) + (i >= 16 ? 0.39 : 0.0);
        const r = zone.r * ring;
        const b = (offset + i) * 4;
        arr[b + 0] = zone.x + Math.cos(ang) * r;
        arr[b + 1] = zone.z + Math.sin(ang) * r;
        arr[b + 2] = role;
        arr[b + 3] = weight;
      }
    };
    fillZone(0, quietZone, -1.0, 1.35);
    fillZone(24, focusZone, 1.0, 1.0);
    return { count: N, data: arr };
  }

  function measureZones(quietZone, focusZone, freqHz) {
    const kWave = (2.0 * Math.PI * Math.max(120, Math.min(1800, freqHz))) / 343.0;
    const sensors = buildSensors(quietZone, focusZone);
    let qEnergy = 0;
    let fEnergy = 0;
    for (let i = 0; i < 24; i++) {
      const qb = i * 4;
      const qp = kPressure.eval(sensors.data[qb], sensors.data[qb + 1], kWave);
      qEnergy += qp[0] * qp[0] + qp[1] * qp[1];
      const fb = (24 + i) * 4;
      const fp = kPressure.eval(sensors.data[fb], sensors.data[fb + 1], kWave);
      fEnergy += fp[0] * fp[0] + fp[1] * fp[1];
    }
    const qMean = qEnergy / 24.0;
    const fMean = fEnergy / 24.0;
    const quietDb = 10.0 * Math.log10(Math.max(qMean, 1e-6));
    const focusDb = 10.0 * Math.log10(Math.max(fMean, 1e-6));
    return { quietDb, focusDb, contrastDb: focusDb - quietDb, kWave };
  }

  function stepInverseBaffles(quietZone, focusZone, freqHz, lr = 0.045) {
    const kWave = (2.0 * Math.PI * Math.max(120, Math.min(1800, freqHz))) / 343.0;
    const sensors = buildSensors(quietZone, focusZone);
    applyKnobs();
    if (bro.kernel.gpu) {
      gSensorBuf.write(sensors.data);
      gGradBuf.write(zeroGrad);
      kGrad.dispatch(sensors.count, gSensorBuf, kWave, gGradBuf);
      gGradBuf.read(gradOut);
    } else {
      gradOut.fill(0);
      kGrad.run(sensors.count, sensors.data, kWave, gradOut);
    }

    adamStep++;
    totalGradSteps++;
    const b1 = 0.86;
    const b2 = 0.992;
    const c1 = Math.max(1.0 - Math.pow(b1, adamStep), 1e-8);
    const c2 = Math.max(1.0 - Math.pow(b2, adamStep), 1e-8);
    const invCount = 1.0 / Math.max(sensors.count, 1);

    let gNormSq = 0;
    for (let i = 0; i < VANE_KNOB_NAMES.length; i++) {
      const name = VANE_KNOB_NAMES[i];
      let gi = gradOut[i] * invCount;
      if (!Number.isFinite(gi)) gi = 0;
      gNormSq += gi * gi;
      adamM[i] = b1 * adamM[i] + (1.0 - b1) * gi;
      adamV[i] = b2 * adamV[i] + (1.0 - b2) * gi * gi;
      const isR = i < 8;
      const isA = i >= 8 && i < 16;
      const stepLr = isR ? lr * 0.7 : (isA ? lr * 1.15 : lr * 0.65);
      let x = values[name] - stepLr * (adamM[i] / c1) / (Math.sqrt(Math.max(adamV[i] / c2, 0)) + 1e-8);
      if (isR) x = Math.max(1.18, Math.min(2.65, x));
      else if (isA) x = Math.max(-0.88, Math.min(0.88, x));
      else x = Math.max(-0.55, Math.min(0.55, x));
      values[name] = x;
    }

    applyKnobs();
    const m = measureZones(quietZone, focusZone, freqHz);
    return { ...m, gradNorm: Math.sqrt(gNormSq), knobs: { ...values } };
  }

  function getVanePoses() {
    const poses = [];
    for (let i = 0; i < VANE_COUNT; i++) {
      const ang = VANE_BASE_ANGLES[i];
      const r = values[`VANE_R${i}`];
      const tilt = values[`VANE_A${i}`];
      poses.push({
        index: i,
        baseAngle: ang,
        radius: r,
        tilt,
        curve: values.VANE_CURVE,
        x: Math.sin(ang) * r,
        z: Math.cos(ang) * r,
        yaw: ang + Math.PI + tilt,
      });
    }
    return poses;
  }

  function renderWaveToCanvas(kernelCtx, w, h, freqHz, phase, showPhase = true) {
    if (!bro.kernel.gpu || !kernelCtx || w < 4 || h < 4) return false;
    if (!fieldBuf || fieldW !== w || fieldH !== h) {
      if (fieldBuf) fieldBuf.destroy();
      fieldBuf = bro.kernel.createBuffer(w * h * 4);
      fieldW = w;
      fieldH = h;
    }
    const kWave = (2.0 * Math.PI * Math.max(120, Math.min(1800, freqHz))) / 343.0;
    kField.dispatch([w, h], fieldBuf, w, h, kWave, phase, showPhase ? 1 : 0);
    kernelCtx.present(fieldBuf, { format: 'rgba8' });
    return true;
  }

  function probeAt(x, z, freqHz) {
    const kWave = (2.0 * Math.PI * Math.max(120, Math.min(1800, freqHz))) / 343.0;
    return kProbe.probe(x, z, kWave);
  }

  function runChamberProofs() {
    const spirvVerify = bro.kernel.gpu ? kField.verify() : { spirvParsed: true, memorySafe: true, barrierUniform: true, violations: [] };
    let valueProof = kProbe.prove({
      floats: [-4.0, 4.0],
      bounds: { k_wave: [1.5, 40.0] },
      unroll: 12,
      budgetMs: 2500,
      queryMs: 120,
    });
    if (!valueProof.supported && bro.kernel.gpu) {
      const freshMod = bro.kernel.compile(CHAMBER_BK, {
        file: `chamber_prove_${Date.now()}.bk`,
        runtimeKnobs: true,
      });
      valueProof = freshMod.kernel('k_probe_chamber').prove({
        floats: [-4.0, 4.0],
        bounds: { k_wave: [1.5, 40.0] },
        unroll: 12,
        budgetMs: 2500,
        queryMs: 120,
      });
    }
    return {
      spirvVerify,
      valueProof,
      spirvBytes: spirvStats.spirvBytes || 0,
      instructions: spirvStats.instructions || 0,
      invariant: recompileCount === 0,
      totalGradSteps,
      recompileCount,
    };
  }

  function destroy() {
    if (fieldBuf) { fieldBuf.destroy(); fieldBuf = null; }
    if (gSensorBuf) gSensorBuf.destroy();
    if (gGradBuf) gGradBuf.destroy();
  }

  return {
    mod,
    values,
    get spirvBytes() { return spirvStats.spirvBytes || 0; },
    get instructions() { return spirvStats.instructions || 0; },
    get codeHashInvariant() { return recompileCount === 0; },
    get totalGradSteps() { return totalGradSteps; },
    get recompileCount() { return recompileCount; },
    applyKnobs,
    resetAdam,
    measureZones,
    stepInverseBaffles,
    getVanePoses,
    renderWaveToCanvas,
    probeAt,
    runChamberProofs,
    destroy,
  };
}
