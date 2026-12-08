// geometry/resonator_mesh.js — Watertight manifold 3D resonator geometry,
// live Chladni eigenmode vertex colorization, CSG luthier chisel with
// 28-station mass-profile projection, 8 curved 3D acoustic diffuser vanes,
// and watertight STL/OBJ export.

import { MATERIALS } from "/app/kernels/modal_physics.js";

const TWO_PI = Math.PI * 2;

// Exact JS mirror of MODAL_BK's chladni_eval(uv, family, mode) so per-vertex
// standing-wave animation runs at 60 fps with zero GPU readback stalls.
export function evalChladniJS(u, v, familyId, mode) {
  const uc = Math.max(0, Math.min(1, u));
  const vc = Math.max(0, Math.min(1, v));
  const theta = TWO_PI * vc;

  if (familyId === 0) {
    const yLat = (vc - 0.5) * 2.0;
    if (mode === 0) return Math.cos(Math.PI * (uc - 0.5) * 1.505) - 0.34 * Math.cos(Math.PI * (uc - 0.5) * 0.42);
    if (mode === 1) return Math.sin(TWO_PI * (uc - 0.5) * 1.24) + 0.22 * (uc - 0.5);
    if (mode === 2) return Math.cos(Math.PI * (uc - 0.5) * 3.48);
    if (mode === 3) return Math.sin(Math.PI * (uc - 0.5) * 4.48);
    if (mode === 4) return Math.cos(Math.PI * (uc - 0.5) * 5.48);
    if (mode === 5) return yLat * Math.sin(Math.PI * (uc - 0.5));
    if (mode === 6) return (yLat * yLat - 0.35) * Math.cos(Math.PI * (uc - 0.5) * 1.5);
    return yLat * Math.cos(TWO_PI * (uc - 0.5));
  }
  if (familyId === 1) {
    const a0 = Math.pow(Math.max(1.0 - uc, 0.01), 0.85);
    const a1 = Math.sin(Math.PI * (1.0 - uc) * 1.45) * (0.35 + 0.65 * (1.0 - uc));
    if (mode === 0) return a0 * Math.cos(2.0 * theta);
    if (mode === 1) return a0 * Math.sin(2.0 * theta);
    if (mode === 2) return a0 * Math.cos(3.0 * theta);
    if (mode === 3) return a0 * Math.sin(3.0 * theta);
    if (mode === 4) return a1 * Math.cos(2.0 * theta);
    if (mode === 5) return a1 * Math.cos(3.0 * theta);
    if (mode === 6) return a0 * Math.cos(4.0 * theta);
    return a1 * Math.sin(4.0 * theta);
  }
  if (familyId === 2) {
    const px = uc * 2.0 - 1.0;
    const py = vc * 2.0 - 1.0;
    if (mode === 0) return Math.cos(Math.PI * px) - Math.cos(Math.PI * py);
    if (mode === 1) return Math.cos(Math.PI * px) * Math.cos(Math.PI * py) - 0.35 * Math.sin(Math.PI * px) * Math.sin(Math.PI * py);
    if (mode === 2) return Math.cos(Math.PI * px) + Math.cos(Math.PI * py);
    if (mode === 3) return Math.cos(TWO_PI * px) * Math.cos(Math.PI * py) - Math.cos(Math.PI * px) * Math.cos(TWO_PI * py);
    if (mode === 4) return Math.cos(1.5 * TWO_PI * px) - Math.cos(1.5 * TWO_PI * py);
    if (mode === 5) return Math.sin(Math.PI * px) * Math.cos(TWO_PI * py) + Math.cos(TWO_PI * px) * Math.sin(Math.PI * py);
    if (mode === 6) return Math.cos(1.5 * TWO_PI * px) * Math.cos(Math.PI * py) - Math.cos(Math.PI * px) * Math.cos(1.5 * TWO_PI * py);
    return Math.cos(TWO_PI * px) * Math.cos(TWO_PI * py);
  }
  // Singing vessel (familyId === 3)
  const rimW = Math.pow(Math.max(uc, 0.02), 1.25);
  const bellyW = Math.sin(Math.PI * uc * 1.4) * Math.pow(Math.max(uc, 0.02), 0.7);
  if (mode === 0) return rimW * Math.cos(2.0 * theta);
  if (mode === 1) return rimW * Math.sin(2.0 * theta);
  if (mode === 2) return rimW * Math.cos(3.0 * theta);
  if (mode === 3) return rimW * Math.sin(3.0 * theta);
  if (mode === 4) return rimW * Math.cos(4.0 * theta);
  if (mode === 5) return bellyW * Math.cos(2.0 * theta);
  if (mode === 6) return rimW * Math.cos(5.0 * theta);
  return bellyW * Math.cos(4.0 * theta);
}

// Compute modal excitation weights [0..1] for striking or bowing at (u, v).
// Uses finite mallet-patch averaging and anchored headroom normalization so
// striking near a nodal line softens the fundamental naturally instead of
// boosting a high-frequency overtone into a harsh shriek.
export function computeStrikeModeGains(u, v, familyId, soloMode = -1, hardness = 0.42) {
  const gains = new Float32Array(8);
  const hard = Math.max(0.1, Math.min(1.0, hardness));
  let maxG = 0.0;
  for (let k = 0; k < 8; k++) {
    if (soloMode >= 0 && soloMode < 8) {
      gains[k] = k === soloMode ? 1.0 : 0.012;
    } else {
      // Finite mallet contact patch along u (preserves exact azimuthal 0° vs 45° selectivity!)
      const pCenter = Math.abs(evalChladniJS(u, v, familyId, k));
      const pLo = Math.abs(evalChladniJS(Math.max(0, u - 0.045), v, familyId, k));
      const pHi = Math.abs(evalChladniJS(Math.min(1, u + 0.045), v, familyId, k));
      const psi = 0.72 * pCenter + 0.14 * (pLo + pHi);
      // Warm acoustic roll-off: soft felt emphasizes fundamental & 1st overtone;
      // harder mallets bring in bright upper modes without overpowering f0.
      const roll = Math.pow(1.0 / (1.0 + 0.42 * k), 1.78 - 0.80 * hard);
      gains[k] = (0.02 + 0.98 * psi) * roll;
    }
    if (gains[k] > maxG) maxG = gains[k];
  }
  // Anchor denominator at >= 0.45 so nodal strikes stay naturally quiet instead of
  // amplifying upper partials by +20 dB.
  const safeMax = Math.max(0.45, maxG);
  for (let k = 0; k < 8; k++) gains[k] = Math.min(1.0, gains[k] / safeMax);
  return gains;
}

// Map a 3D world point on the instrument into parametric (u, v) in [0, 1]^2.
export function worldPointToUV(point, familyId, knobs, scaleVis = 2.6) {
  const sv = Math.max(0.1, scaleVis);
  const px = point[0] / sv;
  const py = (point[1] - 0.58) / sv;
  const pz = point[2] / sv;
  const L = Math.max(knobs.SCALE_LEN, 0.14);
  const R = Math.max(knobs.RAD_BASE, 0.05);

  if (familyId === 0) {
    const u = Math.max(0, Math.min(1, px / L + 0.5));
    const v = Math.max(0, Math.min(1, pz / (2.0 * R) + 0.5));
    return [u, v];
  }
  if (familyId === 2) {
    const u = Math.max(0, Math.min(1, px / L + 0.5));
    const v = Math.max(0, Math.min(1, pz / (L * (1.0 - 0.35 * knobs.ELLIPTICITY)) + 0.5));
    return [u, v];
  }
  const u = Math.max(0, Math.min(1, (py + L * 0.5) / L));
  let ang = Math.atan2(pz, px);
  if (ang < 0) ang += TWO_PI;
  return [u, ang / TWO_PI];
}

// Build a watertight revolved thick shell (Bell or Singing Vessel) from .bk profile arrays.
function buildRevolvedShellMesh(profile, knobs, familyId, scaleVis = 2.6) {
  const nS = profile.wall.length; // e.g. 32
  const nT = 72;
  const L = knobs.SCALE_LEN * scaleVis;
  const ell = knobs.ELLIPTICITY;
  const l4 = knobs.LOBE_4;
  const yCenter = 0.58;

  // Closed cross-section ring loop of vertices per azimuth column:
  // Outer wall (s = 0..nS-1), then Inner wall (s = nS-1..0), plus center pole caps at crown/base!
  const ringPts = nS * 2;
  const positions = [];
  const uvs = [];
  const indices = [];

  const azScale = (theta) => 1.0 + ell * 0.55 * Math.cos(2.0 * theta) + l4 * 0.45 * Math.cos(4.0 * theta);

  const nSDen = Math.max(1, nS - 1);
  // Build ring vertices: (t, p) where p in [0..nS-1] is outer wall, [nS..2*nS-1] is inner wall
  for (let t = 0; t < nT; t++) {
    const v = t / nT;
    const theta = v * TWO_PI;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const modR = azScale(theta);

    // Outer surface: s from 0 to 1
    for (let i = 0; i < nS; i++) {
      const s = i / nSDen;
      const rMid = profile.radius[i] * scaleVis * modR;
      const hHalf = Math.min(profile.wall[i] * scaleVis * 0.5, rMid * 0.36);
      const rOut = rMid + hHalf;
      const y = familyId === 1
        ? yCenter - L * 0.5 + s * L
        : yCenter - L * 0.42 + s * L * 0.92;
      positions.push(rOut * ct, y, rOut * st);
      uvs.push(s, v);
    }

    // Inner surface: s from 1 down to 0
    for (let i = nS - 1; i >= 0; i--) {
      const s = i / nSDen;
      const rMid = profile.radius[i] * scaleVis * modR;
      const hHalf = Math.min(profile.wall[i] * scaleVis * 0.5, rMid * 0.36);
      const rIn = Math.max(rMid - hHalf, 0.015);
      const y = familyId === 1
        ? yCenter - L * 0.5 + s * L
        : yCenter - L * 0.42 + s * L * 0.92;
      positions.push(rIn * ct, y, rIn * st);
      uvs.push(s, v);
    }
  }

  // Stitch quads around the torus-like tube (outer + lip + inner + opposite cap edge)
  const vid = (t, p) => ((t % nT) * ringPts) + p;
  for (let t = 0; t < nT; t++) {
    const tn = (t + 1) % nT;
    // Outer wall quads (0 .. nS-2)
    for (let i = 0; i < nS - 1; i++) {
      const a = vid(t, i);
      const b = vid(tn, i);
      const c = vid(tn, i + 1);
      const d = vid(t, i + 1);
      indices.push(a, c, b, a, d, c);
    }
    // Inner wall quads (nS .. 2*nS-2)
    for (let i = nS; i < ringPts - 1; i++) {
      const a = vid(t, i);
      const b = vid(tn, i);
      const c = vid(tn, i + 1);
      const d = vid(t, i + 1);
      indices.push(a, c, b, a, d, c);
    }

    // Open mouth lip rim connecting outer mouth to inner mouth
    if (familyId === 1) {
      // Bell mouth is at s=0 (p=0 outer, p=ringPts-1 inner)
      const a = vid(t, ringPts - 1), b = vid(tn, ringPts - 1), c = vid(tn, 0), d = vid(t, 0);
      indices.push(a, c, b, a, d, c);
    } else {
      // Vessel open lip is at s=1 (p=nS-1 outer, p=nS inner)
      const a = vid(t, nS - 1), b = vid(tn, nS - 1), c = vid(tn, nS), d = vid(t, nS);
      indices.push(a, c, b, a, d, c);
    }
  }

  // Cap the closed end (crown at s=1 for Bell, base foot at s=0 for Vessel) with center poles
  const hCap = profile.wall[familyId === 1 ? nS - 1 : 0] * scaleVis;
  if (familyId === 1) {
    const yTopOut = yCenter + L * 0.5 + hCap * 0.45;
    const yTopIn = yCenter + L * 0.5 - hCap * 0.45;
    const outPole = positions.length / 3;
    positions.push(0, yTopOut, 0); uvs.push(1, 0.5);
    const inPole = positions.length / 3;
    positions.push(0, yTopIn, 0); uvs.push(1, 0.5);
    for (let t = 0; t < nT; t++) {
      const tn = (t + 1) % nT;
      indices.push(vid(t, nS - 1), outPole, vid(tn, nS - 1));
      indices.push(vid(tn, nS), inPole, vid(t, nS));
    }
  } else {
    const yBotOut = yCenter - L * 0.42 - hCap * 0.35;
    const yBotIn = yCenter - L * 0.42 + hCap * 0.45;
    const outPole = positions.length / 3;
    positions.push(0, yBotOut, 0); uvs.push(0, 0.5);
    const inPole = positions.length / 3;
    positions.push(0, yBotIn, 0); uvs.push(0, 0.5);
    for (let t = 0; t < nT; t++) {
      const tn = (t + 1) % nT;
      indices.push(vid(tn, 0), outPole, vid(t, 0));
      indices.push(vid(t, ringPts - 1), inPole, vid(tn, ringPts - 1));
    }
  }

  const mesh = new Mesh({
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  });
  mesh.computeNormals();
  return mesh;
}

// Build a watertight undercut Concert Marimba Bar matching profile.wall & profile.radius.
function buildMarimbaBarMesh(profile, knobs, scaleVis = 2.6) {
  const nX = profile.wall.length; // e.g. 48 along bar length
  const nZ = 14;
  const L = knobs.SCALE_LEN * scaleVis;
  const yTop = 0.66;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Ring perimeter around each cross-section i (top face left->right, bottom arch right->left)
  // Top has nZ points (z from -W to +W), Bottom has nZ points (z from +W to -W) => 2*nZ per slice
  const nXDen = Math.max(1, nX - 1);
  const ring = nZ * 2;
  for (let i = 0; i < nX; i++) {
    const s = i / nXDen;
    const x = (s - 0.5) * L;
    const halfW = profile.radius[i] * scaleVis;
    const thick = Math.max(profile.wall[i] * scaleVis * 1.45, 0.012);
    // Subtle slight crown on top face, deep expressive arch cut on underside!
    for (let j = 0; j < nZ; j++) {
      const v = j / (nZ - 1);
      const z = (v * 2.0 - 1.0) * halfW;
      const bevel = (j === 0 || j === nZ - 1) ? 0.004 : 0.0;
      positions.push(x, yTop - bevel, z);
      uvs.push(s, v);
    }
    for (let j = nZ - 1; j >= 0; j--) {
      const v = j / (nZ - 1);
      const z = (v * 2.0 - 1.0) * halfW;
      const bevel = (j === 0 || j === nZ - 1) ? 0.004 : 0.0;
      positions.push(x, yTop - thick + bevel, z);
      uvs.push(s, v);
    }
  }

  const vid = (i, r) => i * ring + r;
  for (let i = 0; i < nX - 1; i++) {
    for (let r = 0; r < ring; r++) {
      const rn = (r + 1) % ring;
      const a = vid(i, r);
      const b = vid(i + 1, r);
      const c = vid(i + 1, rn);
      const d = vid(i, rn);
      indices.push(a, b, c, a, c, d);
    }
  }

  // Cap left end (i = 0) and right end (i = nX - 1) watertight
  for (let j = 0; j < nZ - 1; j++) {
    // Left cap (-X outward)
    const t0 = vid(0, j), t1 = vid(0, j + 1);
    const b1 = vid(0, ring - 2 - j), b0 = vid(0, ring - 1 - j);
    indices.push(t0, t1, b1, t0, b1, b0);
    // Right cap (+X outward)
    const rt0 = vid(nX - 1, j), rt1 = vid(nX - 1, j + 1);
    const rb1 = vid(nX - 1, ring - 2 - j), rb0 = vid(nX - 1, ring - 1 - j);
    indices.push(rt0, rb1, rt1, rt0, rb0, rb1);
  }

  const mesh = new Mesh({
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  });
  mesh.computeNormals();
  return mesh;
}

// Build a watertight contoured 2D Symphonic Chladni Plate.
function buildChladniPlateMesh(profile, knobs, scaleVis = 2.6) {
  const N = 40;
  const Lx = knobs.SCALE_LEN * scaleVis;
  const Lz = Lx * (1.0 - 0.35 * knobs.ELLIPTICITY);
  const yMid = 0.62;
  const nS = profile.wall.length;

  const sampleThick = (rNorm) => {
    const idx = Math.min(nS - 1, Math.max(0, Math.round(Math.min(1, rNorm) * (nS - 1))));
    return Math.max(profile.wall[idx] * scaleVis * 1.45, 0.010);
  };

  const positions = [];
  const uvs = [];
  const indices = [];

  // Top grid [0 .. N*N-1], Bottom grid [N*N .. 2*N*N-1]
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let j = 0; j < N; j++) {
      const v = j / (N - 1);
      const pz = (v - 0.5) * Lz;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const px = (u - 0.5) * Lx;
        const rn = Math.hypot((u - 0.5) * 2.0, (v - 0.5) * 2.0) / Math.SQRT2;
        const hHalf = sampleThick(rn) * 0.5;
        positions.push(px, yMid + sign * hHalf, pz);
        uvs.push(u, v);
      }
    }
  }

  const topId = (i, j) => j * N + i;
  const botId = (i, j) => N * N + j * N + i;

  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      // Top (+Y)
      indices.push(topId(i, j), topId(i, j + 1), topId(i + 1, j + 1));
      indices.push(topId(i, j), topId(i + 1, j + 1), topId(i + 1, j));
      // Bottom (-Y)
      indices.push(botId(i, j), botId(i + 1, j + 1), botId(i, j + 1));
      indices.push(botId(i, j), botId(i + 1, j), botId(i + 1, j + 1));
    }
  }

  // Stitch all 4 perimeter edges watertight
  for (let i = 0; i < N - 1; i++) {
    // Front edge (j = N-1, +Z)
    indices.push(topId(i, N - 1), botId(i, N - 1), botId(i + 1, N - 1));
    indices.push(topId(i, N - 1), botId(i + 1, N - 1), topId(i + 1, N - 1));
    // Back edge (j = 0, -Z)
    indices.push(topId(i, 0), botId(i + 1, 0), botId(i, 0));
    indices.push(topId(i, 0), topId(i + 1, 0), botId(i + 1, 0));
  }
  for (let j = 0; j < N - 1; j++) {
    // Right edge (i = N-1, +X)
    indices.push(topId(N - 1, j), topId(N - 1, j + 1), botId(N - 1, j + 1));
    indices.push(topId(N - 1, j), botId(N - 1, j + 1), botId(N - 1, j));
    // Left edge (i = 0, -X)
    indices.push(topId(0, j), botId(0, j + 1), topId(0, j + 1));
    indices.push(topId(0, j), botId(0, j), botId(0, j + 1));
  }

  const mesh = new Mesh({
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  });
  mesh.computeNormals();
  return mesh;
}

export function buildResonatorMesh(modalKernel, familyId, knobs, scaleVis = 2.6) {
  const nS = familyId === 0 ? 48 : 32;
  const profile = modalKernel.sampleProfile(familyId, nS);
  if (familyId === 0) return buildMarimbaBarMesh(profile, knobs, scaleVis);
  if (familyId === 2) return buildChladniPlateMesh(profile, knobs, scaleVis);
  return buildRevolvedShellMesh(profile, knobs, familyId, scaleVis);
}

// Color every vertex of `mesh` (works on BOTH procedural & CSG-carved meshes!)
// with PBR base albedo + standing-wave eigenmode lobes + glowing Chladni sand nodal lines.
export function paintEigenmodeColors(mesh, opts) {
  const {
    familyId,
    knobs,
    materialKey,
    modeAmps,
    soloMode = -1,
    phase = 0,
    heatmapMode = 'blend', // 'pbr' | 'blend' | 'chladni'
    vibrationBoost = 1.0,
    scaleVis = 2.6,
  } = opts;

  const mat = MATERIALS[materialKey] || MATERIALS.bell_bronze;
  const baseR = mat.color[0], baseG = mat.color[1], baseB = mat.color[2];
  const pos = mesh.positions;
  const uvs = mesh.hasUVs ? mesh.uvs : null;
  const vc = mesh.vertexCount;
  const colors = new Float32Array(vc * 4);

  if (heatmapMode === 'pbr') {
    for (let i = 0; i < vc; i++) {
      const c = i * 4;
      colors[c + 0] = baseR;
      colors[c + 1] = baseG;
      colors[c + 2] = baseB;
      colors[c + 3] = 1.0;
    }
    mesh.colors = colors;
    return mesh;
  }

  const blendAmt = heatmapMode === 'chladni' ? 0.96 : (0.58 + 0.34 * Math.min(1, vibrationBoost));

  for (let i = 0; i < vc; i++) {
    let u, v;
    if (uvs && uvs.length >= (i + 1) * 2) {
      u = uvs[i * 2];
      v = uvs[i * 2 + 1];
    } else {
      const uv = worldPointToUV([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], familyId, knobs, scaleVis);
      u = uv[0];
      v = uv[1];
    }

    let psi = 0;
    if (soloMode >= 0 && soloMode < 8) {
      psi = evalChladniJS(u, v, familyId, soloMode) * (0.72 + 0.28 * Math.cos(phase * (1.0 + 0.3 * soloMode)));
    } else {
      for (let k = 0; k < 8; k++) {
        const amp = modeAmps[k];
        if (amp > 0.008) {
          psi += amp * evalChladniJS(u, v, familyId, k) * Math.cos(phase * (1.0 + 0.4 * k) + k * 0.6);
        }
      }
    }

    const absP = Math.abs(psi);
    const nodal = Math.exp(-absP * absP * 28.0);
    const posA = Math.max(0, Math.min(1, psi * 1.15));
    const negA = Math.max(0, Math.min(1, -psi * 1.15));

    // Luminous cyan (+lobe) / warm copper-gold (-lobe) / glowing ivory Chladni sand line
    const hr = 0.08 + negA * 0.88 + posA * 0.12 + nodal * 0.84;
    const hg = 0.10 + negA * 0.52 + posA * 0.66 + nodal * 0.78;
    const hb = 0.18 + negA * 0.12 + posA * 0.92 + nodal * 0.64;

    const c = i * 4;
    colors[c + 0] = Math.min(1, baseR * (1 - blendAmt) + hr * blendAmt);
    colors[c + 1] = Math.min(1, baseG * (1 - blendAmt) + hg * blendAmt);
    colors[c + 2] = Math.min(1, baseB * (1 - blendAmt) + hb * blendAmt);
    colors[c + 3] = 1.0;
  }

  mesh.colors = colors;
  return mesh;
}

// Build a CSG cutter primitive in world space.
export function buildCutterMesh(spec) {
  const { shape = 'cylinder', x = 0, y = 0.58, z = 0, radius = 0.14, length = 0.65, axis = 'z' } = spec;
  let m;
  if (shape === 'box') {
    m = Mesh.box(radius, radius * 0.65, length * 0.5);
  } else if (shape === 'torus') {
    m = Mesh.torus(radius * 1.4, radius * 0.32, 28, 16);
  } else if (shape === 'capsule') {
    m = Mesh.capsule(radius * 0.75, length * 0.35, 20, 10);
  } else {
    m = Mesh.cylinder(radius, length * 0.5, 24);
  }
  if (axis === 'z') m.rotate(1, 0, 0, Math.PI * 0.5);
  else if (axis === 'x') m.rotate(0, 0, 1, Math.PI * 0.5);
  m.translate(x, y, z);
  m.computeNormals();
  return m;
}

// Project a list of CSG cuts onto the 28 quadrature stations so carving real
// 3D tone-slots audibly perturbs the .bk modal eigenfrequencies!
export function computeStationMassProfile(csgOps, familyId, knobs, scaleVis = 2.6) {
  const mul = new Float32Array(28).fill(1.0);
  if (!csgOps || csgOps.length === 0) return mul;
  const L = Math.max(knobs.SCALE_LEN * scaleVis, 0.25);

  for (const op of csgOps) {
    const sign = op.op === 'union' ? 1.0 : -1.0;
    const coord = familyId === 0 ? op.x : (op.y - 0.58);
    const sCenter = Math.max(0, Math.min(1, coord / L + 0.5));
    const sWidth = Math.max(0.06, (op.radius * 1.45) / L);
    const strength = Math.min(0.48, 0.24 * (op.radius / 0.14));
    for (let j = 0; j < 28; j++) {
      const s = (j + 0.5) / 28.0;
      const d = (s - sCenter) / sWidth;
      const w = Math.exp(-2.0 * d * d);
      mul[j] = Math.max(0.28, Math.min(1.65, mul[j] + sign * strength * w));
    }
  }
  return mul;
}

// Build a single sculptural curved architectural acoustic diffuser vane Mesh.
export function buildCurvedVaneMesh(curve = 0.14, halfW = 0.38, height = 1.42, thick = 0.055) {
  const nU = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Front face (nU points) + Back face (nU points) at bottom (y=0) and top (y=height)
  const y0 = 0.0;
  const y1 = height;
  const ring = nU * 2;

  for (let row = 0; row < 2; row++) {
    const y = row === 0 ? y0 : y1;
    // Front curved face (-halfW -> +halfW)
    for (let i = 0; i < nU; i++) {
      const u = i / (nU - 1);
      const sn = u * 2.0 - 1.0;
      const x = sn * halfW;
      const sag = curve * 0.18 * (1.0 - sn * sn);
      positions.push(x, y, sag + thick * 0.5);
      uvs.push(u, row);
    }
    // Back curved face (+halfW -> -halfW)
    for (let i = nU - 1; i >= 0; i--) {
      const u = i / (nU - 1);
      const sn = u * 2.0 - 1.0;
      const x = sn * halfW;
      const sag = curve * 0.18 * (1.0 - sn * sn);
      positions.push(x, y, sag - thick * 0.5);
      uvs.push(u, row);
    }
  }

  for (let r = 0; r < ring; r++) {
    const rn = (r + 1) % ring;
    const a = r, b = rn, c = ring + rn, d = ring + r;
    indices.push(a, c, b, a, d, c);
  }
  // Top and bottom caps
  for (let i = 0; i < nU - 1; i++) {
    // Top cap (+Y)
    const tf0 = ring + i, tf1 = ring + i + 1;
    const tb1 = ring + (ring - 2 - i), tb0 = ring + (ring - 1 - i);
    indices.push(tf0, tb1, tf1, tf0, tb0, tb1);
    // Bottom cap (-Y)
    const bf0 = i, bf1 = i + 1;
    const bb1 = ring - 2 - i, bb0 = ring - 1 - i;
    indices.push(bf0, bf1, bb1, bf0, bb1, bb0);
  }

  const mesh = new Mesh({
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  });
  mesh.computeNormals();
  return mesh;
}

// Build combined transformed 8-vane architectural diffuser array Mesh for STL export.
export function buildCombinedBafflesMesh(poses) {
  const parts = [];
  for (const p of poses) {
    const m = buildCurvedVaneMesh(p.curve, 0.38, 1.42, 0.055);
    m.rotate(0, 1, 0, p.yaw);
    m.translate(p.x, 0.0, p.z);
    parts.push(m);
  }
  const merged = Mesh.merge(parts);
  merged.computeNormals();
  return merged;
}

export function exportMeshFile(mesh, path, format = 'stl') {
  if (!mesh || mesh.empty) return false;
  if (format === 'obj') return !!mesh.saveOBJ(path);
  if (format === 'ply') return !!mesh.savePLY(path);
  return !!mesh.saveSTL(path);
}
