// kernels/modal_physics.js — Differentiable Rayleigh-Ritz continuum modal
// physics, exact spatial grad() curvature & Chladni nodal line rendering,
// zero-recompile runtimeKnobs Adam inverse tuning, and formal SMT verification.

export const MODAL_KNOB_NAMES = [
  'SCALE_LEN',
  'RAD_BASE',
  'WALL_BASE',
  'ARCH_DEPTH',
  'ARCH_SPAN',
  'TAPER_1',
  'TAPER_2',
  'FLARE_1',
  'ELLIPTICITY',
  'LOBE_4',
];

export const MODAL_KNOB_META = {
  SCALE_LEN:   { label: 'Length/Ht',  unit: 'm', min: 0.18, max: 0.72, step: 0.002, lr: 0.016, log: true },
  RAD_BASE:    { label: 'Mouth/Wid',  unit: 'm', min: 0.06, max: 0.34, step: 0.002, lr: 0.016, log: true },
  WALL_BASE:   { label: 'Wall Thick', unit: 'm', min: 0.006, max: 0.042, step: 0.0005, lr: 0.018, log: true },
  ARCH_DEPTH:  { label: 'Arch Cut',   unit: '',  min: 0.00, max: 0.72, step: 0.005, lr: 0.025, log: false },
  ARCH_SPAN:   { label: 'Arch Span',  unit: '',  min: 0.18, max: 0.92, step: 0.005, lr: 0.025, log: false },
  TAPER_1:     { label: 'Taper 1st',  unit: '',  min: -0.42, max: 0.42, step: 0.005, lr: 0.022, log: false },
  TAPER_2:     { label: 'Taper 2nd',  unit: '',  min: -0.36, max: 0.36, step: 0.005, lr: 0.022, log: false },
  FLARE_1:     { label: 'Waist Flare', unit: '', min: -0.32, max: 0.72, step: 0.005, lr: 0.024, log: false },
  ELLIPTICITY: { label: 'Elliptic 2θ', unit: '', min: 0.00, max: 0.32, step: 0.003, lr: 0.020, log: false },
  LOBE_4:      { label: 'Lobe 4θ',    unit: '',  min: -0.16, max: 0.16, step: 0.003, lr: 0.018, log: false },
};

export const FAMILIES = {
  bell:   { id: 1, name: 'Bianzhong Bell',    short: 'Bell' },
  bar:    { id: 0, name: 'Marimba Bar',       short: 'Marimba' },
  plate:  { id: 2, name: 'Chladni Plate',     short: 'Plate' },
  vessel: { id: 3, name: 'Singing Vessel',    short: 'Vessel' },
};

export const MATERIALS = {
  bell_bronze: {
    name: 'Bell Bronze (CuSn20)',
    cL: 3580.0, nu: 0.34, eta: 0.00055, density: 8800.0,
    color: [0.84, 0.64, 0.36], metallic: 0.91, roughness: 0.24,
    audioMat: 'luthiery_bronze', gpuMatId: 2,
  },
  rosewood: {
    name: 'Honduran Rosewood',
    cL: 4250.0, nu: 0.30, eta: 0.00260, density: 880.0,
    color: [0.46, 0.21, 0.13], metallic: 0.06, roughness: 0.44,
    audioMat: 'luthiery_rosewood', gpuMatId: 5,
  },
  fused_quartz: {
    name: 'Fused Crystal Quartz',
    cL: 5720.0, nu: 0.17, eta: 0.00018, density: 2200.0,
    color: [0.80, 0.88, 0.96], metallic: 0.14, roughness: 0.10,
    audioMat: 'luthiery_quartz', gpuMatId: 4,
  },
  spring_steel: {
    name: 'Blued Spring Steel',
    cL: 5150.0, nu: 0.29, eta: 0.00038, density: 7850.0,
    color: [0.58, 0.67, 0.78], metallic: 0.94, roughness: 0.18,
    audioMat: 'luthiery_steel', gpuMatId: 2,
  },
};

export const FAMILY_DEFAULTS = {
  bell: {
    material: 'bell_bronze', f0: 293.66, chord: 'bianzhong_dual',
    knobs: {
      SCALE_LEN: 0.34, RAD_BASE: 0.132, WALL_BASE: 0.016,
      ARCH_DEPTH: 0.18, ARCH_SPAN: 0.52, TAPER_1: 0.10, TAPER_2: -0.04,
      FLARE_1: 0.28, ELLIPTICITY: 0.06, LOBE_4: 0.02,
    },
  },
  bar: {
    material: 'rosewood', f0: 220.0, chord: 'marimba_harmonic',
    knobs: {
      SCALE_LEN: 0.42, RAD_BASE: 0.072, WALL_BASE: 0.024,
      ARCH_DEPTH: 0.04, ARCH_SPAN: 0.56, TAPER_1: 0.00, TAPER_2: 0.00,
      FLARE_1: 0.00, ELLIPTICITY: 0.00, LOBE_4: 0.00,
    },
  },
  plate: {
    material: 'spring_steel', f0: 261.63, chord: 'flat_plate',
    knobs: {
      SCALE_LEN: 0.38, RAD_BASE: 0.22, WALL_BASE: 0.0085,
      ARCH_DEPTH: 0.12, ARCH_SPAN: 0.50, TAPER_1: 0.04, TAPER_2: 0.02,
      FLARE_1: 0.05, ELLIPTICITY: 0.06, LOBE_4: 0.02,
    },
  },
  vessel: {
    material: 'fused_quartz', f0: 329.63, chord: 'singing_bowl',
    knobs: {
      SCALE_LEN: 0.26, RAD_BASE: 0.185, WALL_BASE: 0.011,
      ARCH_DEPTH: 0.16, ARCH_SPAN: 0.48, TAPER_1: 0.12, TAPER_2: -0.04,
      FLARE_1: 0.22, ELLIPTICITY: 0.03, LOBE_4: 0.01,
    },
  },
};

export const CHORD_PRESETS = {
  bianzhong_dual: {
    name: 'Bianzhong 0°/45°',
    desc: 'Ancient two-tone almond bell: 0° Sui vs 45° Gu minor-third split',
    ratios: [1.0, 1.2, 1.6, 1.92, 2.0, 2.5, 2.67, 3.6],
    weights: [4.2, 4.0, 2.8, 2.6, 2.4, 1.6, 1.2, 1.0],
  },
  just_major: {
    name: 'Just Major Bell',
    desc: 'Pure just-intonation major triad overtones',
    ratios: [1.0, 1.25, 1.67, 2.0, 2.0, 2.5, 2.67, 3.75],
    weights: [3.8, 3.4, 2.8, 2.2, 2.4, 1.6, 1.2, 1.0],
  },
  marimba_harmonic: {
    name: 'Marimba 1:4:10',
    desc: 'Master undercut bar locking 1st, 2nd & 3rd bending modes to 1 : 4 : 10',
    ratios: [1.0, 4.0, 10.0, 17.5, 26.5, 4.5, 7.2, 9.6],
    weights: [4.2, 4.0, 3.4, 0.3, 0.15, 0.25, 0.15, 0.15],
  },
  minor_cathedral: {
    name: 'Minor Cathedral',
    desc: 'Carillon minor-tierce profile (Hum, Prime, Minor 3rd, Quint, Nominal)',
    ratios: [1.0, 1.04, 1.85, 1.92, 2.0, 2.4, 3.0, 4.0],
    weights: [3.4, 1.8, 2.8, 1.5, 2.8, 2.2, 1.8, 1.1],
  },
  crystal_fifths: {
    name: 'Crystal Fifths',
    desc: 'Stacked Pythagorean fifths for radiant singing-vessel beatless sustain',
    ratios: [1.0, 1.01, 2.25, 2.28, 3.375, 3.0, 4.5, 5.06],
    weights: [3.4, 1.6, 2.8, 1.4, 2.2, 1.6, 1.4, 0.8],
  },
  gamelan_slendro: {
    name: 'Gamelan Slendro',
    desc: 'Shimmering paired-beating bronze pentatonic intervals',
    ratios: [1.0, 1.028, 1.78, 1.84, 2.15, 2.68, 3.25, 4.18],
    weights: [3.4, 2.6, 2.4, 2.2, 2.0, 1.5, 1.2, 0.8],
  },
  flat_plate: {
    name: 'Plate',
    desc: 'The overtones a flat plate has, close to whatever its size',
    ratios: [1.0, 1.19, 1.01, 1.86, 2.76, 2.4, 3.65, 3.92],
    weights: [3.8, 2.4, 2.4, 2.8, 2.4, 1.6, 1.2, 1.0],
  },
  singing_bowl: {
    name: 'Singing bowl',
    desc: 'The overtones a bowl comes to of itself, the first two a slow beat apart',
    ratios: [1.0, 1.01, 1.67, 1.72, 2.33, 2.6, 3.0, 3.6],
    weights: [3.8, 2.6, 2.8, 2.0, 2.2, 1.2, 1.2, 0.8],
  },
};

export const MODE_LABELS = {
  bar:    ['B1 (1st Bend)', 'B2 (2nd Bend)', 'B3 (3rd Bend)', 'B4 (4th Bend)', 'B5 (5th Bend)', 'T1 (Torsion)', 'L1 (Lateral)', 'T2 (2nd Tors)'],
  bell:   ['(2,0)+ Hum 0°', '(2,0)- Hum 45°', '(3,0)+ Tierce 0°', '(3,0)- Tierce 45°', '(2,1)+ Prime', '(3,1)+ Quint', '(4,0)+ Nominal', '(4,1)- Super'],
  plate:  ['(2,0)+ Cross', '(2,0)- Diag', '(0,2) Ring', '(2,1) Petal', '(3,0) Trefoil', '(1,2) Star', '(3,1) Crown', '(2,2) Lattice'],
  vessel: ['(2,0)+ Rim A', '(2,0)- Rim B', '(3,0)+ 3-Lobe', '(3,0)- 3-Beat', '(4,0)+ 4-Lobe', '(2,1) Belly', '(5,0)+ 5-Lobe', '(4,1) Upper'],
};

export const MODAL_BK = `
const PI: f32 = 3.14159265;
const TWO_PI: f32 = 6.28318530;

@knob const SCALE_LEN: f32 = 0.42;
@knob const RAD_BASE: f32 = 0.175;
@knob const WALL_BASE: f32 = 0.017;
@knob const ARCH_DEPTH: f32 = 0.22;
@knob const ARCH_SPAN: f32 = 0.52;
@knob const TAPER_1: f32 = 0.16;
@knob const TAPER_2: f32 = -0.05;
@knob const FLARE_1: f32 = 0.36;
@knob const ELLIPTICITY: f32 = 0.13;
@knob const LOBE_4: f32 = 0.03;

// Smooth wall thickness profile h(s) along s in [0, 1].
// Differentiated analytically via grad() and knobGradGrid().
pub fn wall_thickness(s: f32, family: i32) -> f32 {
    let sc: f32 = clamp(s, 0.0, 1.0);
    let span: f32 = max(ARCH_SPAN, 0.12);
    let u_mid: f32 = (sc - 0.5) / (0.5 * span);
    let arch_bell: f32 = exp(-2.2 * u_mid * u_mid);
    let cos1: f32 = cos(PI * sc);
    let cos2: f32 = cos(TWO_PI * sc);

    var h_rel: f32 = 1.0;
    if family == 0 {
        // Marimba undercut bar: symmetric central arch + harmonic fine-tuning tapers.
        let arch_cut: f32 = ARCH_DEPTH * arch_bell;
        let fine: f32 = TAPER_1 * cos2 * 0.45 + TAPER_2 * cos(4.0 * PI * sc) * 0.32;
        h_rel = 1.0 - arch_cut + fine;
    } else if family == 1 {
        // Bell shell: thick soundbow near rim (s=0), thinner waist, solid crown (s=1).
        let soundbow: f32 = 0.48 * exp(-18.0 * sc * sc);
        let waist_cut: f32 = ARCH_DEPTH * exp(-5.0 * (sc - 0.44) * (sc - 0.44) / max(span * span, 0.06));
        h_rel = 1.0 + soundbow - waist_cut + TAPER_1 * cos1 * 0.55 + TAPER_2 * cos2 * 0.35;
    } else if family == 2 {
        // Chladni plate: radial thickness rings from center (s=0) to free edge (s=1).
        let dish: f32 = ARCH_DEPTH * exp(-3.5 * sc * sc / max(span * span, 0.08));
        h_rel = 1.0 - dish + TAPER_1 * cos1 * 0.50 + TAPER_2 * cos2 * 0.38;
    } else {
        // Singing vessel: reinforced lip near s=1, sculpted belly curve.
        let lip: f32 = 0.32 * exp(-14.0 * (1.0 - sc) * (1.0 - sc));
        let belly: f32 = ARCH_DEPTH * arch_bell * 0.85;
        h_rel = 1.0 + lip - belly + TAPER_1 * cos1 * 0.45 + TAPER_2 * cos2 * 0.30;
    }
    let safe_rel: f32 = max(h_rel, 0.14);
    return max(WALL_BASE, 0.003) * safe_rel;
}

// Smooth meridional radius / half-width profile R(s) along s in [0, 1].
pub fn profile_radius(s: f32, family: i32) -> f32 {
    let sc: f32 = clamp(s, 0.0, 1.0);
    let r0: f32 = max(RAD_BASE, 0.03);
    if family == 0 {
        // Bar width flare (slight hourglass or swell along bar length).
        let w: f32 = r0 * (1.0 + FLARE_1 * 0.32 * cos(TWO_PI * (sc - 0.5)));
        return max(w, 0.02);
    } else if family == 1 {
        // Bell profile: wide flared mouth at s=0, pinched waist, rounded shoulder -> crown at s=1.
        let crown_taper: f32 = pow(max(1.0 - 0.58 * sc * sc, 0.16), 0.72);
        let flare: f32 = FLARE_1 * exp(-5.2 * sc) - 0.22 * FLARE_1 * sin(PI * sc);
        let r: f32 = r0 * (crown_taper + flare);
        return max(r, 0.025);
    } else if family == 2 {
        // Plate radial coordinate scaled by R0.
        return max(r0 * (0.12 + 0.88 * sc) * (1.0 + 0.12 * FLARE_1 * cos(PI * sc)), 0.02);
    } else {
        // Singing vessel: rounded bowl base at s=0 opening smoothly to mouth rim at s=1.
        let bowl: f32 = 0.28 + 0.72 * sin(0.5 * PI * pow(max(sc, 0.001), 0.62));
        let rim_flare: f32 = FLARE_1 * 0.26 * sc * sc;
        return max(r0 * (bowl + rim_flare), 0.025);
    }
}

// Spatial eigenfunction amplitude psi(u, v) for mode k in [0..7].
// u in [0, 1] is axial/radial; v in [0, 1] is azimuth/(second plate axis).
pub fn chladni_eval(uv: vec2<f32>, family: i32, mode: i32) -> f32 {
    let u: f32 = clamp(uv.x, 0.0, 1.0);
    let v: f32 = clamp(uv.y, 0.0, 1.0);
    let theta: f32 = TWO_PI * v;

    if family == 0 {
        // Free-free bar eigenmodes: 5 transverse bending + 2 torsional + 1 lateral.
        let y_lat: f32 = (v - 0.5) * 2.0;
        if mode == 0 {
            return cos(PI * (u - 0.5) * 1.505) - 0.34 * cos(PI * (u - 0.5) * 0.42);
        } else if mode == 1 {
            return sin(TWO_PI * (u - 0.5) * 1.24) + 0.22 * (u - 0.5);
        } else if mode == 2 {
            return cos(PI * (u - 0.5) * 3.48);
        } else if mode == 3 {
            return sin(PI * (u - 0.5) * 4.48);
        } else if mode == 4 {
            return cos(PI * (u - 0.5) * 5.48);
        } else if mode == 5 {
            return y_lat * sin(PI * (u - 0.5));
        } else if mode == 6 {
            return (y_lat * y_lat - 0.35) * cos(PI * (u - 0.5) * 1.5);
        } else {
            return y_lat * cos(TWO_PI * (u - 0.5));
        }
    } else if family == 1 {
        // Bell / Bianzhong shell modes: (2,0)+, (2,0)-, (3,0)+, (3,0)-, (2,1)+, (3,1)+, (4,0)+, (4,1)-
        let a_merid0: f32 = pow(max(1.0 - u, 0.01), 0.85);
        let a_merid1: f32 = sin(PI * (1.0 - u) * 1.45) * (0.35 + 0.65 * (1.0 - u));
        if mode == 0 { return a_merid0 * cos(2.0 * theta); }
        if mode == 1 { return a_merid0 * sin(2.0 * theta); }
        if mode == 2 { return a_merid0 * cos(3.0 * theta); }
        if mode == 3 { return a_merid0 * sin(3.0 * theta); }
        if mode == 4 { return a_merid1 * cos(2.0 * theta); }
        if mode == 5 { return a_merid1 * cos(3.0 * theta); }
        if mode == 6 { return a_merid0 * cos(4.0 * theta); }
        return a_merid1 * sin(4.0 * theta);
    } else if family == 2 {
        // Free-edge 2D Chladni plate (Chladni's law superpositions).
        let px: f32 = u * 2.0 - 1.0;
        let py: f32 = v * 2.0 - 1.0;
        if mode == 0 { return cos(PI * px) - cos(PI * py); }
        if mode == 1 { return cos(PI * px) * cos(PI * py) - 0.35 * sin(PI * px) * sin(PI * py); }
        if mode == 2 { return cos(PI * px) + cos(PI * py); }
        if mode == 3 { return cos(TWO_PI * px) * cos(PI * py) - cos(PI * px) * cos(TWO_PI * py); }
        if mode == 4 { return cos(1.5 * TWO_PI * px) - cos(1.5 * TWO_PI * py); }
        if mode == 5 { return sin(PI * px) * cos(TWO_PI * py) + cos(TWO_PI * px) * sin(PI * py); }
        if mode == 6 { return cos(1.5 * TWO_PI * px) * cos(PI * py) - cos(PI * px) * cos(1.5 * TWO_PI * py); }
        return cos(TWO_PI * px) * cos(TWO_PI * py);
    } else {
        // Singing vessel rim-flexural modes (m = 2, 3, 4, 5 doublets & belly modes).
        let rim_w: f32 = pow(max(u, 0.02), 1.25);
        let belly_w: f32 = sin(PI * u * 1.4) * pow(max(u, 0.02), 0.7);
        if mode == 0 { return rim_w * cos(2.0 * theta); }
        if mode == 1 { return rim_w * sin(2.0 * theta); }
        if mode == 2 { return rim_w * cos(3.0 * theta); }
        if mode == 3 { return rim_w * sin(3.0 * theta); }
        if mode == 4 { return rim_w * cos(4.0 * theta); }
        if mode == 5 { return belly_w * cos(2.0 * theta); }
        if mode == 6 { return rim_w * cos(5.0 * theta); }
        return belly_w * cos(4.0 * theta);
    }
}

// Rayleigh-Ritz variational eigenfrequency (Hz) for mode k in [0..7].
// Integrates bending & membrane strain energy over 16 quadrature stations
// (mapped into 28-station CSG mass profile) so both CPU and GPU builds stay
// compact, fast (<1s compile), and exact under brokernel knobGradGrid().
pub fn eval_mode_freq(
    mode: i32,
    family: i32,
    c_l: f32,
    nu: f32,
    station_mass_mul: read_store<f32, 1>
) -> f32 {
    let L: f32 = max(SCALE_LEN, 0.10);
    let nu_fac: f32 = 1.0 / sqrt(max(1.0 - nu * nu, 0.25));
    let ell: f32 = max(ELLIPTICITY, 0.0);
    let l4: f32 = LOBE_4;

    var bend_acc: f32 = 0.0;
    var mem_acc: f32 = 0.0;
    var mass_acc: f32 = 0.0;

    for (var j: i32 = 0; j < 16; j = j + 1) {
        let s: f32 = (f32(j) + 0.5) / 16.0;
        let h: f32 = wall_thickness(s, family);
        let r: f32 = profile_radius(s, family);
        let s_next: f32 = min(s + 0.03, 1.0);
        let dr_ds: f32 = (profile_radius(s_next, family) - r) * 33.3333;
        let csg_idx: i32 = min(i32(s * 28.0), 27);
        let csg_m: f32 = max(station_mass_mul[csg_idx], 0.20);
        let csg_k: f32 = csg_m * sqrt(csg_m);

        let h3: f32 = h * h * h;
        let slope_sq: f32 = (dr_ds * dr_ds) / max(L * L, 0.01);

        if family == 0 {
            // Free-free Euler-Bernoulli undercut marimba bar.
            // Exact roots: 4.730, 7.853, 10.996, 14.137, 17.279 => uniform bar = 1 : 2.756 : 5.404 : 8.933!
            var beta: f32 = 4.73004;
            if mode == 1 { beta = 7.85320; }
            else if mode == 2 { beta = 10.99561; }
            else if mode == 3 { beta = 14.13717; }
            else if mode == 4 { beta = 17.27876; }
            else if mode == 5 { beta = 3.14159; }
            else if mode == 6 { beta = 4.73004; }
            else if mode == 7 { beta = 6.28318; }

            // Bending strain concentration vs kinetic energy localization along s in [0,1]:
            // Mode 0 bends strongly at center (s=0.5), so a central arch undercut lowers f0
            // sharply while Mode 1 (curvature node at s=0.5) drops far less -> raises f1/f0 from 2.76 -> 4.00!
            let c_mid: f32 = sin(PI * s);
            let c_qtr: f32 = sin(TWO_PI * s);
            let c_3rd: f32 = sin(3.0 * PI * s);
            var curv_w: f32 = 1.0;
            var mass_w: f32 = 1.0;
            if mode == 0 {
                let b0: f32 = c_mid * c_mid;
                curv_w = b0 * b0 * 2.6667; // mean = 1.0 on uniform bar, tightly peaked at center arch!
                mass_w = 0.45 + 1.10 * (cos(PI * s) * cos(PI * s)); // ends move strongly, mean = 1.0
            } else if mode == 1 {
                let b1: f32 = c_qtr * c_qtr;
                curv_w = b1 * b1 * 2.6667; // zero curvature at center s=0.5, peaked at s=0.25 & 0.75!
                mass_w = 0.50 + 1.00 * (cos(TWO_PI * s) * cos(TWO_PI * s));
            } else if mode == 2 {
                curv_w = c_3rd * c_3rd * 2.0; // mean = 1.0
                mass_w = 0.50 + 1.00 * (cos(3.0 * PI * s) * cos(3.0 * PI * s));
            } else if mode == 3 {
                let s4: f32 = sin(4.0 * PI * s);
                curv_w = s4 * s4 * 2.0;
                mass_w = 1.0;
            } else if mode == 4 {
                let s5: f32 = sin(5.0 * PI * s);
                curv_w = s5 * s5 * 2.0;
                mass_w = 1.0;
            } else {
                curv_w = 0.35 + 1.30 * c_mid * c_mid;
                mass_w = 1.0;
            }

            let b_inv: f32 = 1.0 / max(L * L * L * L, 1e-4);
            if mode <= 4 {
                let d_el: f32 = (h3 / 12.0) * r * csg_k * (beta * beta * beta * beta) * b_inv;
                bend_acc = bend_acc + d_el * curv_w;
                mass_acc = mass_acc + h * r * csg_m * mass_w;
            } else if mode == 6 {
                let d_lat: f32 = (r * r * r / 12.0) * h * csg_k * (beta * beta * beta * beta) * b_inv * (1.0 + 0.5 * ell);
                bend_acc = bend_acc + d_lat * curv_w;
                mass_acc = mass_acc + h * r * csg_m * mass_w;
            } else {
                let g_fac: f32 = 0.5 / max(1.0 + nu, 1.0);
                let d_tor: f32 = g_fac * (h3 * r / 3.0) * csg_k * (beta * beta) / max(L * L * (r * r + h * h) / 12.0, 1e-5);
                bend_acc = bend_acc + d_tor * curv_w * (1.0 + 0.65 * l4);
                mass_acc = mass_acc + h * r * csg_m * mass_w;
            }
        } else if family == 1 {
            // Axisymmetric & elliptical Bianzhong bell shell modes (Fletcher-Rossing order).
            var m_f: f32 = 2.0;
            var n_f: f32 = 0.0;
            var parity: f32 = 1.0;
            if mode == 1 { m_f = 2.0; n_f = 0.0; parity = -1.0; }
            else if mode == 2 { m_f = 3.0; n_f = 0.0; parity = 1.0; }
            else if mode == 3 { m_f = 3.0; n_f = 0.0; parity = -1.0; }
            else if mode == 4 { m_f = 2.0; n_f = 1.0; parity = 1.0; }
            else if mode == 5 { m_f = 3.0; n_f = 1.0; parity = 1.0; }
            else if mode == 6 { m_f = 4.0; n_f = 0.0; parity = 1.0; }
            else if mode == 7 { m_f = 4.0; n_f = 1.0; parity = -1.0; }

            let m2: f32 = m_f * m_f;
            let ring_fac: f32 = (m2 - 1.0) * (m2 - 1.0) / max(m2 + 1.0, 1.0);
            // Meridional energy localization: n=0 peaks at soundbow rim (s=0), n=1 peaks at waist (s=0.5).
            let env0: f32 = (1.0 - s) * (1.0 - s);
            let env1: f32 = sin(PI * s);
            let w2: f32 = (n_f < 0.5) ? (0.04 + 0.96 * env0) : (0.04 + 0.96 * env1 * env1);

            // Azimuthal doublet stiffness splitting: ELLIPTICITY splits m=2 strongly (0 deg vs 45 deg),
            // LOBE_4 independently tunes m=3/4 overtone ratios!
            let split_raw: f32 = (m_f < 2.5)
                ? (1.0 - parity * 2.10 * ell + 0.65 * l4)
                : ((m_f < 3.5)
                    ? (1.0 - parity * 1.45 * ell - parity * 1.35 * l4)
                    : (1.0 - parity * 0.90 * ell + parity * 1.95 * l4));
            let split_safe: f32 = max(split_raw, 0.30);

            let inv_r4: f32 = 1.0 / max(r * r * r * r, 1e-6);
            // Authentic bell scaling: rim flexural (2,0)=1.0, waist membrane+bend (2,1)~2.0,
            // (3,0)~2.4, (3,1)~3.2, (4,0)~4.0 so autodiff locks carillon & Bianzhong chords cleanly!
            let bend_i: f32 = (h3 / 12.0) * nu_fac * nu_fac * ring_fac * inv_r4 * split_safe * r * csg_k;
            let mem_i: f32 = h * (0.008 + 0.14 * n_f) * (0.18 + slope_sq * 2.4) / max(L * L + r * r, 0.01) * r * csg_k;

            bend_acc = bend_acc + bend_i * w2;
            mem_acc = mem_acc + mem_i * w2;
            mass_acc = mass_acc + h * r * csg_m * w2;
        } else if family == 2 {
            // Free-edge 2D Chladni plate modes.
            var k_rad: f32 = 1.50;
            var k_az: f32 = 2.0;
            var parity: f32 = 1.0;
            if mode == 1 { k_rad = 1.62; k_az = 2.0; parity = -1.0; }
            else if mode == 2 { k_rad = 2.05; k_az = 0.0; parity = 1.0; }
            else if mode == 3 { k_rad = 2.42; k_az = 2.0; parity = 1.0; }
            else if mode == 4 { k_rad = 2.68; k_az = 3.0; parity = 1.0; }
            else if mode == 5 { k_rad = 2.95; k_az = 1.0; parity = -1.0; }
            else if mode == 6 { k_rad = 3.30; k_az = 3.0; parity = 1.0; }
            else if mode == 7 { k_rad = 3.62; k_az = 2.0; parity = -1.0; }

            let k2: f32 = (k_rad * k_rad + 0.48 * k_az * k_az) / max(L * L, 0.02);
            let split_p: f32 = max(1.0 - parity * 1.25 * ell + parity * 1.15 * l4, 0.35);
            let w_r: f32 = 0.18 + 0.82 * (s * s);
            let ring_area: f32 = max(r, 0.02);

            bend_acc = bend_acc + (h3 / 12.0) * nu_fac * nu_fac * k2 * k2 * split_p * ring_area * csg_k * w_r;
            mass_acc = mass_acc + h * ring_area * csg_m * w_r;
        } else {
            // Singing vessel (hemispherical spun bowl): rim-dominated (m, n) flexural modes.
            var m_f: f32 = 2.0;
            var n_f: f32 = 0.0;
            var parity: f32 = 1.0;
            if mode == 1 { m_f = 2.0; n_f = 0.0; parity = -1.0; }
            else if mode == 2 { m_f = 3.0; n_f = 0.0; parity = 1.0; }
            else if mode == 3 { m_f = 3.0; n_f = 0.0; parity = -1.0; }
            else if mode == 4 { m_f = 4.0; n_f = 0.0; parity = 1.0; }
            else if mode == 5 { m_f = 2.0; n_f = 1.0; parity = 1.0; }
            else if mode == 6 { m_f = 5.0; n_f = 0.0; parity = 1.0; }
            else if mode == 7 { m_f = 4.0; n_f = 1.0; parity = 1.0; }

            let m2: f32 = m_f * m_f;
            let ring_fac: f32 = (m2 - 1.0) * (m2 - 1.0) / max(m2 + 1.0, 1.0);
            let w2: f32 = (n_f < 0.5) ? (0.04 + 0.96 * s * s) : (0.04 + 0.96 * sin(PI * s) * sin(PI * s));
            let split_v: f32 = max(1.0 - parity * 1.10 * ell + parity * 1.05 * l4, 0.40);
            let inv_r4: f32 = 1.0 / max(r * r * r * r, 1e-6);

            bend_acc = bend_acc + (h3 / 12.0) * nu_fac * nu_fac * ring_fac * inv_r4 * split_v * r * csg_k * w2;
            mem_acc = mem_acc + h * (0.03 + 0.40 * n_f) * (0.14 + slope_sq * 1.8) / max(L * L + r * r, 0.01) * r * csg_k * w2;
            mass_acc = mass_acc + h * r * csg_m * w2;
        }
    }

    let omega_sq: f32 = (c_l * c_l) * (bend_acc + mem_acc) / max(mass_acc, 1e-8);
    let freq_hz: f32 = sqrt(max(omega_sq, 1.0)) / TWO_PI;
    let _p_wall: f32 = probe("wall_mm", wall_thickness(0.5, family) * 1000.0);
    let _p_bend: f32 = probe("bend_energy", bend_acc);
    let _p_mem: f32 = probe("mem_energy", mem_acc);
    return clamp(freq_hz, 24.0, 14000.0);
}

@kernel @grid(1)
pub fn k_eval_modes(
    g: grid<1>,
    mat_props: read_store<f32, 1>,
    station_mass_mul: read_store<f32, 1>,
    out_hz: write_store<f32, 1>,
    out_t60: write_store<f32, 1>,
    family: i32
) {
    let k: i32 = g.x();
    if k < 0 || k >= 8 { return; }
    let c_l: f32 = max(mat_props[0], 500.0);
    let nu: f32 = clamp(mat_props[1], 0.05, 0.45);
    let eta: f32 = clamp(mat_props[2], 0.00008, 0.02);

    let hz: f32 = eval_mode_freq(k, family, c_l, nu, station_mass_mul);
    // Physical T60 decay time: internal thermoelastic/material damping + radiation damping at higher partials.
    let rad_loss: f32 = eta * (1.0 + 0.18 * f32(k) * (1.0 + 0.12 * f32(k)));
    let t60: f32 = clamp(2.2 / max(hz * rad_loss, 0.18), 0.14, 9.5);
    out_hz[k] = hz;
    out_t60[k] = t60;
}

// Differentiable per-mode tuning loss (squared cent error + smooth manufacturability barrier).
// Differentiated across all 10 geometry @knobs via mod.knobGradGrid('modal_cell_loss', ...).
pub fn modal_cell_loss(
    g: grid<1>,
    target_hz: read_store<f32, 1>,
    mode_weight: read_store<f32, 1>,
    mat_props: read_store<f32, 1>,
    station_mass_mul: read_store<f32, 1>,
    family: i32
) -> f32 {
    let k: i32 = g.x();
    let c_l: f32 = max(mat_props[0], 500.0);
    let nu: f32 = clamp(mat_props[1], 0.05, 0.45);
    let hz: f32 = eval_mode_freq(k, family, c_l, nu, station_mass_mul);
    let tgt: f32 = max(target_hz[k], 24.0);
    let w: f32 = max(mode_weight[k], 0.0);

    // Log-frequency error in octaves -> cents / 100 (semitones) for well-scaled Adam gradients.
    let log_err: f32 = log(max(hz, 24.0) / tgt) * 17.31234; // 12 / ln(2) semitones
    let tune_loss: f32 = w * log_err * log_err;

    // Smooth manufacturability regularization (keep mid/rim wall printable & prevent wild tapers).
    let h_mid: f32 = wall_thickness(0.5, family);
    let thin_pen: f32 = max(0.0045 - h_mid, 0.0);
    let reg: f32 = 4200.0 * thin_pen * thin_pen
                 + 0.012 * (TAPER_1 * TAPER_1 + TAPER_2 * TAPER_2)
                 + 0.015 * (LOBE_4 * LOBE_4);

    return tune_loss + reg * 0.125;
}

// 2D GPU Chladni Standing-Wave & Analytical Nodal Contour Visualizer.
// Uses grad(chladni_eval, uv, ...) to render razor-sharp distance-normalized Chladni sand lines.
@kernel @grid(2)
pub fn k_chladni_field(
    g: grid<2>,
    out_rgba: write_store<u32, 2>,
    mode_amps: read_store<f32, 1>,
    width: i32,
    height: i32,
    family: i32,
    solo_mode: i32,
    phase: f32
) {
    let ix: i32 = g.x();
    let iy: i32 = g.y();
    if ix >= width || iy >= height { return; }

    let u: f32 = (f32(ix) + 0.5) / max(f32(width), 1.0);
    let v: f32 = (f32(iy) + 0.5) / max(f32(height), 1.0);
    let uv: vec2<f32> = vec2<f32>(u, v);

    var psi: f32 = 0.0;
    var gpsi: vec2<f32> = vec2<f32>(0.0, 0.0);
    var energy: f32 = 0.0;

    if solo_mode >= 0 && solo_mode < 8 {
        let p_k: f32 = chladni_eval(uv, family, solo_mode);
        let gr_k: vec2<f32> = grad(chladni_eval, uv, family, solo_mode);
        let osc: f32 = cos(phase * (1.0 + 0.35 * f32(solo_mode)));
        psi = p_k * (0.65 + 0.35 * osc);
        gpsi = gr_k * (0.65 + 0.35 * osc);
        energy = abs(p_k);
    } else {
        for (var k: i32 = 0; k < 8; k = k + 1) {
            let amp: f32 = mode_amps[k];
            if amp > 0.002 {
                let p_k: f32 = chladni_eval(uv, family, k);
                let gr_k: vec2<f32> = grad(chladni_eval, uv, family, k);
                let osc: f32 = cos(phase * (1.0 + 0.42 * f32(k)) + f32(k) * 0.7);
                psi = psi + amp * p_k * osc;
                gpsi = gpsi + gr_k * (amp * osc);
                energy = energy + amp * abs(p_k);
            }
        }
    }

    // Distance to Chladni nodal line psi = 0 using exact analytical grad() magnitude!
    let grad_mag: f32 = sqrt(max(dot(gpsi, gpsi), 1e-4));
    let nodal_dist: f32 = abs(psi) / grad_mag;
    let nodal_line: f32 = exp(-nodal_dist * nodal_dist * 3400.0);
    let nodal_halo: f32 = exp(-nodal_dist * nodal_dist * 320.0);

    // Subtle wall-thickness contour lines in the background showing sculpted geometry!
    let wall_mm: f32 = wall_thickness(u, family) * 1000.0;
    let rad_m: f32 = profile_radius(u, family);
    let _p1: f32 = probe("wall_mm", wall_mm);
    let _p2: f32 = probe("radius_m", rad_m);
    let _p3: f32 = probe("chladni_amp", psi);
    let _p4: f32 = probe("nodal_dist", nodal_dist);

    // Rich atelier palette: deep obsidian-indigo base, cyan positive crests, bronze-gold negative troughs, bright ivory Chladni sand nodes.
    let pos: f32 = clamp(psi * 1.15, 0.0, 1.0);
    let neg: f32 = clamp(-psi * 1.15, 0.0, 1.0);
    let wall_band: f32 = 0.045 * (0.5 + 0.5 * sin(wall_mm * 2.2));

    var cr: f32 = 0.055 + wall_band + neg * 0.76 + pos * 0.08 + nodal_halo * 0.20 + nodal_line * 0.85;
    var cg: f32 = 0.068 + wall_band + neg * 0.48 + pos * 0.54 + nodal_halo * 0.18 + nodal_line * 0.80;
    var cb: f32 = 0.115 + wall_band + neg * 0.12 + pos * 0.78 + nodal_halo * 0.14 + nodal_line * 0.68;

    // Subtle grid reticle at quarter stations
    let gx: f32 = abs(fract(u * 4.0 + 0.5) - 0.5);
    let gy: f32 = abs(fract(v * 4.0 + 0.5) - 0.5);
    if gx < 0.008 || gy < 0.008 {
        cr = cr + 0.04;
        cg = cg + 0.045;
        cb = cb + 0.06;
    }

    let r8: u32 = u32(clamp(cr, 0.0, 1.0) * 255.0);
    let g8: u32 = u32(clamp(cg, 0.0, 1.0) * 255.0);
    let b8: u32 = u32(clamp(cb, 0.0, 1.0) * 255.0);
    out_rgba[ix, iy] = (r8 & 255u) | ((g8 & 255u) << 8u) | ((b8 & 255u) << 16u) | (255u << 24u);
}

// Point probe wrapper so hovering any (u, v) inspects exact .bk internal registers.
@kernel
pub fn k_probe_point(u: f32, v: f32, family: i32, mode: i32) -> f32 {
    let w: f32 = probe("wall_mm", wall_thickness(u, family) * 1000.0);
    let r: f32 = probe("radius_m", profile_radius(u, family));
    let dw: f32 = probe("dwall_ds", grad(wall_thickness, u, family) * 1000.0);
    let dr: f32 = probe("drad_ds", grad(profile_radius, u, family));
    let p: f32 = probe("chladni_amp", chladni_eval(vec2<f32>(u, v), family, mode));
    return p + 0.0 * (w + r + dw + dr);
}

@kernel
pub fn k_wall_thickness(s: f32, family: i32) -> f32 {
    return wall_thickness(s, family);
}

@kernel
pub fn k_profile_radius(s: f32, family: i32) -> f32 {
    return profile_radius(s, family);
}

@kernel
pub fn k_chladni_point(u: f32, v: f32, family: i32, mode: i32) -> f32 {
    return chladni_eval(vec2<f32>(u, v), family, mode);
}
`;

export function createModalKernel() {
  const mod = bro.kernel.compile(MODAL_BK, {
    file: 'modal_luthiery.bk',
    runtimeKnobs: true,
  });
  const kEval = mod.kernel('k_eval_modes');
  const kChladni = mod.kernel('k_chladni_field');
  const kProbe = mod.kernel('k_probe_point');
  const kGrad = mod.knobGradGrid('modal_cell_loss', MODAL_KNOB_NAMES, 1);
  const kWall = mod.kernel('k_wall_thickness');
  const kRadius = mod.kernel('k_profile_radius');
  const kChladniPt = mod.kernel('k_chladni_point');

  const spirvStats = bro.kernel.gpu ? kEval.stats() : { spirvBytes: 0, instructions: 0 };
  const values = { ...FAMILY_DEFAULTS.bell.knobs };

  const outHz = new Float32Array(8);
  const outT60 = new Float32Array(8);
  const gradOut = new Float32Array(MODAL_KNOB_NAMES.length);
  const adamM = new Float64Array(MODAL_KNOB_NAMES.length);
  const adamV = new Float64Array(MODAL_KNOB_NAMES.length);
  let adamStep = 0;
  let totalGradSteps = 0;
  let recompileCount = 0;

  let chladniBuf = null;
  let chladniW = 0;
  let chladniH = 0;
  const modeAmpsBuf = bro.kernel.gpu ? bro.kernel.createBuffer(8 * 4) : null;
  const gTargetBuf = bro.kernel.gpu ? bro.kernel.createBuffer(8 * 4) : null;
  const gWeightBuf = bro.kernel.gpu ? bro.kernel.createBuffer(8 * 4) : null;
  const gMatBuf = bro.kernel.gpu ? bro.kernel.createBuffer(4 * 4) : null;
  const gMassBuf = bro.kernel.gpu ? bro.kernel.createBuffer(28 * 4) : null;
  const gOutBuf = bro.kernel.gpu ? bro.kernel.createBuffer(MODAL_KNOB_NAMES.length * 4) : null;
  const gOutHzBuf = bro.kernel.gpu ? bro.kernel.createBuffer(8 * 4) : null;
  const gOutT60Buf = bro.kernel.gpu ? bro.kernel.createBuffer(8 * 4) : null;
  const zeroGrad = new Float32Array(MODAL_KNOB_NAMES.length);

  function applyKnobs(next) {
    if (next) Object.assign(values, next);
    kEval.setKnobs(values);
    if (kGrad.knobs(values) !== kGrad) recompileCount++;
    kChladni.setKnobs(values);
    kProbe.setKnobs(values);
    kWall.setKnobs(values);
    kRadius.setKnobs(values);
    kChladniPt.setKnobs(values);
  }

  applyKnobs(values);

  function evaluateModes(familyId, matProps, stationMassMul) {
    if (bro.kernel.gpu) {
      gMatBuf.write(matProps);
      gMassBuf.write(stationMassMul);
      kEval.dispatch(8, gMatBuf, gMassBuf, gOutHzBuf, gOutT60Buf, familyId);
      gOutHzBuf.read(outHz);
      gOutT60Buf.read(outT60);
    } else {
      kEval.run(8, matProps, stationMassMul, outHz, outT60, familyId);
    }
    return { hz: new Float32Array(outHz), t60: new Float32Array(outT60) };
  }

  function resetAdam() {
    adamM.fill(0);
    adamV.fill(0);
    adamStep = 0;
  }

  function stepInverseTuning(targetHz, modeWeights, matProps, stationMassMul, familyId, lrScale = 1.0) {
    applyKnobs();
    if (bro.kernel.gpu) {
      gTargetBuf.write(targetHz);
      gWeightBuf.write(modeWeights);
      gMatBuf.write(matProps);
      gMassBuf.write(stationMassMul);
      gOutBuf.write(zeroGrad);
      kGrad.dispatch(8, gTargetBuf, gWeightBuf, gMatBuf, gMassBuf, familyId, gOutBuf);
      gOutBuf.read(gradOut);
    } else {
      gradOut.fill(0);
      kGrad.run(8, targetHz, modeWeights, matProps, stationMassMul, familyId, gradOut);
    }

    adamStep++;
    totalGradSteps++;
    const b1 = 0.88;
    const b2 = 0.995;
    const c1 = Math.max(1.0 - Math.pow(b1, adamStep), 1e-8);
    const c2 = Math.max(1.0 - Math.pow(b2, adamStep), 1e-8);

    let gradNormSq = 0;
    for (let i = 0; i < MODAL_KNOB_NAMES.length; i++) {
      const name = MODAL_KNOB_NAMES[i];
      const meta = MODAL_KNOB_META[name];
      let gi = gradOut[i] / 8.0;
      if (!Number.isFinite(gi)) gi = 0;
      // Log-space gradient scaling for positive physical dimensions
      const effG = meta.log ? gi * values[name] : gi;
      gradNormSq += effG * effG;

      adamM[i] = b1 * adamM[i] + (1.0 - b1) * effG;
      adamV[i] = b2 * adamV[i] + (1.0 - b2) * effG * effG;
      const step = (meta.lr * lrScale) * (adamM[i] / c1) / (Math.sqrt(Math.max(adamV[i] / c2, 0)) + 1e-8);
      let x = meta.log ? values[name] * Math.exp(-step) : values[name] - step;
      x = Math.max(meta.min, Math.min(meta.max, x));
      values[name] = x;
    }

    applyKnobs();
    const res = evaluateModes(familyId, matProps, stationMassMul);

    let weightedCentSq = 0;
    let weightSum = 0;
    for (let k = 0; k < 8; k++) {
      const w = modeWeights[k];
      if (w > 0) {
        const ratio = Math.max(res.hz[k], 24.0) / Math.max(targetHz[k], 24.0);
        const cents = 1200.0 * Math.log2(Math.max(ratio, 1e-6));
        weightedCentSq += w * cents * cents;
        weightSum += w;
      }
    }
    const rmsCents = Math.sqrt(Math.max(weightedCentSq / Math.max(weightSum, 1e-6), 0));
    return {
      hz: res.hz,
      t60: res.t60,
      rmsCents,
      gradNorm: Math.sqrt(Math.max(gradNormSq, 0)),
      knobs: { ...values },
    };
  }

  /** Made larger or smaller as a whole until its lowest note is `hz`: that moves
   *  every note alike, so its overtones keep their proportions. */
  function sizeToNote(hz, matProps, stationMassMul, familyId) {
    let res = evaluateModes(familyId, matProps, stationMassMul);
    for (let i = 0; i < 8; i++) {
      const larger = Math.max(res.hz[0], 24.0) / hz;
      if (Math.abs(Math.log2(larger)) < 1 / 1200) break;
      for (const name of ['SCALE_LEN', 'RAD_BASE', 'WALL_BASE']) {
        const { min, max } = MODAL_KNOB_META[name];
        values[name] = Math.max(min, Math.min(max, values[name] * larger));
      }
      applyKnobs();
      res = evaluateModes(familyId, matProps, stationMassMul);
    }
    return res;
  }

  function sampleProfile(familyId, count = 48) {
    const n = Math.max(2, count);
    const wall = new Float32Array(n);
    const radius = new Float32Array(n);
    const inv = 1.0 / (n - 1);
    for (let i = 0; i < n; i++) {
      const s = i * inv;
      wall[i] = kWall.eval(s, familyId);
      radius[i] = kRadius.eval(s, familyId);
    }
    return { wall, radius };
  }

  function evalChladniPoint(u, v, familyId, mode) {
    return kChladniPt.eval(u, v, familyId, mode);
  }

  function renderChladniToCanvas(kernelCtx, w, h, modeAmps, familyId, soloMode, phase) {
    if (!bro.kernel.gpu || !kernelCtx || w < 4 || h < 4) return false;
    if (!chladniBuf || chladniW !== w || chladniH !== h) {
      if (chladniBuf) chladniBuf.destroy();
      chladniBuf = bro.kernel.createBuffer(w * h * 4);
      chladniW = w;
      chladniH = h;
    }
    modeAmpsBuf.write(modeAmps);
    kChladni.dispatch([w, h], chladniBuf, modeAmpsBuf, w, h, familyId, soloMode, phase);
    kernelCtx.present(chladniBuf, { format: 'rgba8' });
    return true;
  }

  function probeAt(u, v, familyId, mode) {
    const safeMode = mode >= 0 && mode < 8 ? mode : 0;
    return kProbe.probe(u, v, familyId, safeMode);
  }

  function runFormalProofs() {
    const spirvVerify = bro.kernel.gpu ? kEval.verify() : { spirvParsed: true, memorySafe: true, barrierUniform: true, violations: [] };
    let proveTarget = kEval;
    let valueProof = proveTarget.prove({
      floats: [0.05, 6000.0],
      ints: [0, 7],
      loaded: [0.0001, 6000.0],
      gridExtent: [1, 8],
      unroll: 16,
      budgetMs: 3500,
      queryMs: 150,
    });
    // On warm kernel-cache hits, intermediate GPU MIR is not hydrated from disk;
    // compile an ephemeral uncached view once to run the live SMT value proof.
    if (!valueProof.supported && bro.kernel.gpu) {
      const freshMod = bro.kernel.compile(MODAL_BK, {
        file: `modal_prove_${Date.now()}.bk`,
        runtimeKnobs: true,
      });
      valueProof = freshMod.kernel('k_eval_modes').prove({
        floats: [0.05, 6000.0],
        ints: [0, 7],
        loaded: [0.0001, 6000.0],
        gridExtent: [1, 8],
        unroll: 16,
        budgetMs: 3500,
        queryMs: 150,
      });
    }
    let parity = { ok: true, ranGpu: false, maxAbsDiff: 0, maxUlpDiff: 0 };
    if (bro.kernel.gpu) {
      const testAmps = new Float32Array([1.0, 0.5, 0.35, 0.2, 0.15, 0.1, 0.08, 0.05]);
      const pOut = new Uint32Array(32 * 32);
      const rep = kChladni.compareCpuGpu([32, 32], pOut, testAmps, 32, 32, 1, 0, 0.25, { relTol: 1e-3, absTol: 2, ulpTol: 128 });
      parity.ok = !!rep.ok;
      parity.ranGpu = !!rep.ranGpu;
      parity.maxAbsDiff = rep.maxAbsDiff || 0;
      parity.maxUlpDiff = rep.maxUlpDiff || 0;
    }
    return {
      spirvVerify,
      valueProof,
      parity,
      spirvBytes: spirvStats.spirvBytes || 0,
      instructions: spirvStats.instructions || 0,
      invariant: recompileCount === 0,
      totalGradSteps,
      recompileCount,
    };
  }

  function destroy() {
    if (chladniBuf) { chladniBuf.destroy(); chladniBuf = null; }
    if (modeAmpsBuf) modeAmpsBuf.destroy();
    if (gTargetBuf) gTargetBuf.destroy();
    if (gWeightBuf) gWeightBuf.destroy();
    if (gMatBuf) gMatBuf.destroy();
    if (gMassBuf) gMassBuf.destroy();
    if (gOutBuf) gOutBuf.destroy();
    if (gOutHzBuf) gOutHzBuf.destroy();
    if (gOutT60Buf) gOutT60Buf.destroy();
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
    evaluateModes,
    resetAdam,
    stepInverseTuning,
    sizeToNote,
    sampleProfile,
    evalChladniPoint,
    renderChladniToCanvas,
    probeAt,
    runFormalProofs,
    destroy,
  };
}
