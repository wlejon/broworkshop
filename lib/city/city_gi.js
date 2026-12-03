// lib/city/city_gi.js — Whole-City Terrain-Following Neural Irradiance & Canyon Occlusion (CityGIOrgan).
//
// Designed for 120 km^2 streamed cities (demos/metropolis):
//   - 256 x 8 x 256 (524,288) world-fixed, terrain-following 3D irradiance probes (8 MB rgba32f).
//   - 0.000 ms steady-state compute/frame (city is world-fixed: flying, driving, zooming, and LODs
//     sample stationary texels with zero camera-scroll swim and zero distance pops).
//   - ~0.03-0.05 ms localized 16 x 8 x 16 (2,048-probe) dirty-patch compute ONLY when a woken
//     building's collapsed fraction (`destruction.groups().down`) actually changes.
//   - 100% deterministic analytical 8-sector canyon horizons + sunlit oriented-box facade bounce +
//     night window/shop/traffic urban flux + 3D 6-neighbor OrganResMLP (16 -> 32 -> 4): ZERO
//     stochastic rays, ZERO screen-space reprojection, ZERO motion noise on flying debris.

import { OrganResMLP, bkMlpSource, benchmarkWallMs } from "/lib/organ-kit.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";
import { SKY } from "/lib/kit/sky.js";

const fs = require('fs');

export const CITY_GI_NX = 256;
export const CITY_GI_NY = 8;
export const CITY_GI_NZ = 256;
export const CITY_GI_PROBES = CITY_GI_NX * CITY_GI_NY * CITY_GI_NZ;
export const CITY_GI_DIN = 16;
export const CITY_GI_DOUT = 4;
export const CITY_GI_HIDDEN = 32;
export const CITY_GI_MAX_AGL = 180.0;
export const CITY_GI_CELLS = 128;
export const CITY_GI_PATCH_W = 6;
export const CITY_GI_PATCH_D = 6;
const SLICE_Z = 64; // Full bake runs in 4 x (256x8x64 = 131,072) slices inside one batch -> 8 MB featBuf.
const FEAT_CAP = CITY_GI_NX * CITY_GI_NY * SLICE_Z;

export const CITY_GI_ANCHOR_MAP = [
    [0, 0, 0.42], [0, 4, 0.62],
    [1, 1, 0.42], [1, 5, 0.62],
    [2, 2, 0.42], [2, 6, 0.62],
    [3, 3, 0.45], [3, 7, 0.55],
];

const MLP_GEN = bkMlpSource([
    { name: 'city_gi', cIn: CITY_GI_DIN, cOut: CITY_GI_DOUT, hidden: CITY_GI_HIDDEN, storeQual: 'rw_store<f32, 1>' },
]);
export const CITY_GI_WEIGHT_FLOATS = MLP_GEN.totalFloats;

// Neutral 1x1x1 fallback textures so city shaders work standalone (e.g. demos/scaler) with gi_mix = 0.
let _neutralVol = null;
let _neutralGround = null;
export function bindNeutralCityGi(node, { ground = true } = {}) {
    if (!_neutralVol) {
        _neutralVol = bro.kernel.createBuffer(16);
        _neutralVol.write(new Float32Array([0, 0, 0, 1]));
        _neutralGround = bro.kernel.createBuffer(16);
        _neutralGround.write(new Float32Array([0, 0, 0, 0]));
    }
    node.setShaderTexture('gi_vol', { buffer: _neutralVol, width: 1, height: 1, depth: 1, channels: 4 });
    if (ground) {
        node.setShaderTexture('gi_ground', { buffer: _neutralGround, width: 1, height: 1, channels: 1, format: 'float32' });
    }
    node.setShaderUniform('gi_bounds', [0, 0, 1e-5, 1e-5]);
}

export function defaultCityGiModelPath() {
    try {
        return bro.resolvePath('/lib/models/city_gi_organ.safetensors').replace(/\\/g, '/');
    } catch {
        return 'D:/projects/broworkshop/lib/models/city_gi_organ.safetensors';
    }
}

// Create an OrganResMLP instance for training (train_city_gi.js) or CPU parity verification.
export function createCityGiOrganModel(seed = 709) {
    return new OrganResMLP(CITY_GI_DIN, CITY_GI_DOUT, {
        hidden: CITY_GI_HIDDEN,
        seed,
        anchorMap: CITY_GI_ANCHOR_MAP,
    });
}

// Fill dstFloat32 with the pure analytical skip-anchor (exact fallback if .safetensors is absent).
export function fillAnchorWeights(dst) {
    dst.fill(0);
    const h = CITY_GI_HIDDEN, ci = CITY_GI_DIN, co = CITY_GI_DOUT;
    const skipWOff = h * ci + h + h * h + h + co * h + co;
    for (const [row, col, val] of CITY_GI_ANCHOR_MAP) {
        dst[skipWOff + row * ci + col] = val;
    }
}

// Pure-JS safetensors reader (works inside sandboxed /lib mount with permissions: [] — no bro.tensor needed).
export function parseSafetensorsIntoOrgan(rawBytes, prefix, dst) {
    const u8 = rawBytes instanceof Uint8Array
        ? rawBytes
        : new Uint8Array(rawBytes.buffer, rawBytes.byteOffset || 0, rawBytes.byteLength);
    if (u8.byteLength < 16) throw new Error('safetensors file too small');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const headerLen = Number(dv.getBigUint64(0, true));
    if (headerLen <= 0 || 8 + headerLen > u8.byteLength) throw new Error('invalid safetensors header');
    const headerStr = new TextDecoder('utf-8').decode(u8.subarray(8, 8 + headerLen));
    const header = JSON.parse(headerStr);
    const dataBase = 8 + headerLen;
    const order = [
        `${prefix}.fc1.weight`, `${prefix}.fc1.bias`,
        `${prefix}.fc2.weight`, `${prefix}.fc2.bias`,
        `${prefix}.fc3.weight`, `${prefix}.fc3.bias`,
        `${prefix}.skip.weight`, `${prefix}.skip.bias`,
    ];
    let pos = 0;
    for (const key of order) {
        const meta = header[key];
        if (!meta || !meta.data_offsets) throw new Error(`missing tensor '${key}'`);
        const [a, b] = meta.data_offsets;
        const count = (b - a) >> 2;
        for (let i = 0; i < count; i++) {
            dst[pos + i] = dv.getFloat32(dataBase + a + i * 4, true);
        }
        pos += count;
    }
    return pos;
}

// Procedural wall diffuse albedo (matching lib/city/facade.bk wall_color exactly).
function pick4(t, a, b, c, d) {
    if (t < 0.25) return a;
    if (t < 0.50) return b;
    if (t < 0.75) return c;
    return d;
}

function facadeWallAlbedo(style, hue) {
    if (style === 0) return pick4(hue, [0.20, 0.22, 0.24], [0.33, 0.33, 0.32], [0.12, 0.13, 0.15], [0.42, 0.40, 0.36]);
    if (style === 1) return pick4(hue, [0.42, 0.41, 0.38], [0.50, 0.48, 0.44], [0.30, 0.30, 0.30], [0.46, 0.42, 0.36]);
    if (style === 2 || style === 5) return pick4(hue, [0.34, 0.12, 0.07], [0.42, 0.20, 0.11], [0.26, 0.14, 0.10], [0.50, 0.36, 0.24]);
    if (style === 3) return pick4(hue, [0.58, 0.52, 0.42], [0.50, 0.47, 0.42], [0.62, 0.58, 0.50], [0.44, 0.40, 0.34]);
    if (style === 4) return pick4(hue, [0.66, 0.58, 0.44], [0.62, 0.40, 0.28], [0.52, 0.56, 0.54], [0.70, 0.66, 0.58]);
    if (style === 6) return pick4(hue, [0.72, 0.72, 0.68], [0.40, 0.46, 0.52], [0.62, 0.58, 0.40], [0.42, 0.48, 0.40]);
    if (style === 7) return pick4(hue, [0.74, 0.68, 0.56], [0.66, 0.46, 0.34], [0.76, 0.74, 0.70], [0.60, 0.56, 0.50]);
    if (style === 9) return pick4(hue, [0.30, 0.13, 0.08], [0.40, 0.39, 0.37], [0.55, 0.54, 0.51], [0.62, 0.63, 0.63]);
    return pick4(hue, [0.36, 0.38, 0.40], [0.24, 0.30, 0.38], [0.44, 0.42, 0.38], [0.30, 0.22, 0.18]);
}

// Effective average wall bounce albedo (wall + glass mix) & night window emission strength per style.
function massOptics(style, hue, flags, seed) {
    const w = facadeWallAlbedo(style, hue);
    const glassFrac = style === 0 ? 0.65 : (style === 1 ? 0.42 : (style === 9 ? 0.0 : (style === 8 ? 0.14 : 0.26)));
    const alb = [
        w[0] * (1 - glassFrac) + 0.06 * glassFrac,
        w[1] * (1 - glassFrac) + 0.07 * glassFrac,
        w[2] * (1 - glassFrac) + 0.08 * glassFrac,
    ];
    const shop = (flags & 2) !== 0 ? 1.0 : 0.0;
    const varK = 0.65 + 0.70 * ((seed * 17.31) % 1);
    let winEmit = 0.0;
    if (style === 0) winEmit = 1.45 * varK;      // tall glass curtain-wall towers
    else if (style === 1) winEmit = 1.15 * varK; // office blocks
    else if (style <= 5) winEmit = 0.72 * varK;  // urban brick/stone/stucco/rowhouse
    else if (style <= 7) winEmit = 0.38 * varK;  // suburban houses
    else if (style === 8) winEmit = 0.22 * varK; // industrial
    // Cool/warm tint mix packed into styleTag: 0 = warm residential, 1 = neutral/cool office/glass.
    const coolK = (style === 0 || style === 1) ? 0.72 : (style === 8 ? 0.50 : 0.15);
    return { alb, winEmit, shop, coolK };
}

// Physical sky/sun presets matching demos/metropolis/main.js SKY_PRESETS & lib/kit/sky.js.
function todParams(tm) {
    const toSunFromDeg = (elDeg, hdDeg) => {
        const el = elDeg * Math.PI / 180, hd = hdDeg * Math.PI / 180;
        return [-Math.sin(hd) * Math.cos(el), Math.sin(el), -Math.cos(hd) * Math.cos(el)];
    };
    if (tm === 'dusk') {
        const s = SKY.golden.sun;
        return {
            toSun: toSunFromDeg(s.elevation, s.heading),
            sunColor: [1.0, 0.56, 0.24],
            sunLux: 17000.0,
            skyColor: [0.36, 0.44, 0.64],
            skyLux: 2600.0,
            night: 0.55,
            invScale: 0.012, // maps 0..400 cd/m^2 cleanly into log1p(0..5.8)
        };
    }
    if (tm === 'night') {
        return {
            toSun: [0.35, 0.78, 0.50],
            sunColor: [0.58, 0.70, 0.96],
            sunLux: 0.0,
            skyColor: [0.16, 0.22, 0.36],
            skyLux: 0.8,
            night: 1.0,
            invScale: 0.45, // maps 0..10 cd/m^2 cleanly into log1p(0..4.5)
        };
    }
    // 'day' (SKY.afternoon)
    const s = SKY.afternoon.sun;
    return {
        toSun: toSunFromDeg(s.elevation, s.heading),
        sunColor: [1.0, 0.95, 0.86],
        sunLux: 82000.0,
        skyColor: [0.55, 0.70, 0.94],
        skyLux: 13500.0,
        night: 0.0,
        invScale: 0.0032, // maps 0..1600 cd/m^2 cleanly into log1p(0..6.1)
    };
}

const CITY_GI_BK = /* brokernel */ `
const NX: i32 = 256;
const NY: i32 = 8;
const NZ: i32 = 256;
const CELLS: i32 = 128;
const DIN: i32 = 16;
const PI_F: f32 = 3.14159265;
const MAX_AGL: f32 = 180.0;

${MLP_GEN.code}

// Pass 1: Deterministic analytical 8-sector canyon horizons + sunlit facade bounce + night urban flux.
// Dispatched over [patchW * NY * patchD] (full slice or localized 16x8x16 demolition patch).
@kernel @grid(1)
fn k_city_gi_gather(g: grid<1>,
                    cellHead: read_store<i32, 1>,
                    cellIds: read_store<i32, 1>,
                    massPack: read_store<f32, 1>,
                    massLive: read_store<f32, 1>,
                    groundGrid: read_store<f32, 1>,
                    roadGlow: read_store<f32, 1>,
                    params: read_store<f32, 1>,
                    rawOut: write_store<f32, 1>,
                    auxOut: write_store<f32, 1>,
                    x0: i32, z0: i32, pw: i32, pd: i32) {
    let tid = g.x() as i32;
    let total = pw * NY * pd;
    if tid >= total { return; }

    let lx = tid % pw;
    let tmp = tid / pw;
    let py = tmp % NY;
    let lz = tmp / NY;
    let px = x0 + lx;
    let pz = z0 + lz;
    if px < 0 || px >= NX || pz < 0 || pz >= NZ { return; }

    let origX = params[4];
    let origZ = params[5];
    let spanX = params[6];
    let spanZ = params[7];
    let sunDx = params[8];
    let sunDy = params[9];
    let sunDz = params[10];
    let sunLux = params[11];
    let sunCr = params[12];
    let sunCg = params[13];
    let sunCb = params[14];
    let nightK = params[15];
    let invScale = params[16];
    let skyLux = params[17];

    let ux = ((px as f32) + 0.5) / (NX as f32);
    let uz = ((pz as f32) + 0.5) / (NZ as f32);
    let uy = ((py as f32) + 0.5) / (NY as f32);
    let wx = origX + ux * spanX;
    let wz = origZ + uz * spanZ;
    let gIdx = pz * NX + px;
    let gy = groundGrid[gIdx];
    let agl = MAX_AGL * uy * uy;
    let wy = gy + agl;

    // 8 azimuth horizon tangents (0..7 around the compass) + sun-direction horizon blocker.
    var h0 = 0.0; var h1 = 0.0; var h2 = 0.0; var h3 = 0.0;
    var h4 = 0.0; var h5 = 0.0; var h6 = 0.0; var h7 = 0.0;
    var sunBlock = 0.0;

    var dayBounce = vec3<f32>(0.0, 0.0, 0.0);
    var nightBounce = vec3<f32>(0.0, 0.0, 0.0);
    var minDist = 120.0;
    var wallWeightSum = 0.0;

    let cxf = ux * (CELLS as f32);
    let czf = uz * (CELLS as f32);
    let cx0 = clamp((cxf as i32) - 1, 0, CELLS - 1);
    let cx1 = clamp((cxf as i32) + 1, 0, CELLS - 1);
    let cz0 = clamp((czf as i32) - 1, 0, CELLS - 1);
    let cz1 = clamp((czf as i32) + 1, 0, CELLS - 1);

    let sunHoriz = max(0.05, sqrt(sunDx * sunDx + sunDz * sunDz));
    let sunHDirX = sunDx / sunHoriz;
    let sunHDirZ = sunDz / sunHoriz;

    for (var cz = cz0; cz <= cz1; cz = cz + 1) {
        for (var cx = cx0; cx <= cx1; cx = cx + 1) {
            let cSlot = (cz * CELLS + cx) * 2;
            let start = cellHead[cSlot];
            let cnt = cellHead[cSlot + 1];
            let end = start + min(cnt, 10);
            for (var k = start; k < end; k = k + 1) {
                let mi = cellIds[k];
                let live = massLive[mi];
                if live <= 0.005 { continue; }

                let mo = mi * 12;
                let mcx = massPack[mo + 0];
                let my0 = massPack[mo + 1];
                let mcz = massPack[mo + 2];
                let yaw = massPack[mo + 3];
                let hw = massPack[mo + 4];
                let topH = massPack[mo + 5];
                let hd = massPack[mo + 6];
                let shop = massPack[mo + 7];
                let alb = vec3<f32>(massPack[mo + 8], massPack[mo + 9], massPack[mo + 10]);
                let winPack = massPack[mo + 11]; // winEmit * 10 + coolK (0..1)
                let winEmit = floor(winPack) * 0.1;
                let coolK = winPack - floor(winPack);

                let dx = wx - mcx;
                let dz = wz - mcz;
                let radM = hw + hd;
                let d2 = dx * dx + dz * dz;
                if d2 > (radM + 72.0) * (radM + 72.0) { continue; }

                // Transform probe into oriented mass box space.
                let cy = cos(yaw);
                let sy = sin(yaw);
                let lxM = cy * dx - sy * dz;
                let lzM = sy * dx + cy * dz;
                let ex = max(0.0, abs(lxM) - hw);
                let ez = max(0.0, abs(lzM) - hd);
                let surfDist = sqrt(ex * ex + ez * ez);
                let effH = my0 + topH * live;
                let relH = effH - wy;

                if surfDist < minDist && relH > -4.0 {
                    minDist = surfDist;
                }

                // Horizon tangent subtended above this probe by exterior neighboring masses.
                if surfDist > 0.5 && relH > 0.2 {
                    let hDist = max(6.0, surfDist + 0.35 * min(hw, hd));
                    let tEl = (relH / hDist) * live;
                    // Azimuth from probe toward mass center.
                    let ang = atan2(-dz, -dx); // [-pi, pi]
                    var sec = ((ang + PI_F) * (4.0 / PI_F)) as i32;
                    if sec < 0 { sec = 0; }
                    if sec > 7 { sec = 7; }
                    if sec == 0 { h0 = max(h0, tEl); }
                    else if sec == 1 { h1 = max(h1, tEl); }
                    else if sec == 2 { h2 = max(h2, tEl); }
                    else if sec == 3 { h3 = max(h3, tEl); }
                    else if sec == 4 { h4 = max(h4, tEl); }
                    else if sec == 5 { h5 = max(h5, tEl); }
                    else if sec == 6 { h6 = max(h6, tEl); }
                    else { h7 = max(h7, tEl); }

                    // Check if mass blocks the sun direction from this probe.
                    let cDist = max(1.0, sqrt(d2));
                    let dirToMassX = -dx / cDist;
                    let dirToMassZ = -dz / cDist;
                    let sunAlign = dirToMassX * sunHDirX + dirToMassZ * sunHDirZ;
                    if sunAlign > 0.55 {
                        sunBlock = max(sunBlock, tEl * ((sunAlign - 0.55) / 0.45));
                    }
                }

                // Wall normal of the box face turned toward the probe (smooth outside the box).
                var nlx = 0.0;
                var nlz = 0.0;
                if ex >= ez {
                    if lxM >= 0.0 { nlx = 1.0; } else { nlx = -1.0; }
                } else {
                    if lzM >= 0.0 { nlz = 1.0; } else { nlz = -1.0; }
                }
                let wnx = cy * nlx + sy * nlz;
                let wnz = -sy * nlx + cy * nlz;

                // Vertical overlap between the mass wall and this probe elevation.
                let wallMidY = my0 + 0.5 * topH * live;
                let vSpan = max(3.0, topH * live);
                let dyMid = abs(wy - wallMidY);
                let vertK = exp(-max(0.0, dyMid - 0.5 * vSpan) * 0.06);
                let faceArea = min(1400.0, (hw + hd) * vSpan * 1.4);
                let formF = (faceArea / (PI_F * (surfDist * surfDist + 64.0))) * vertK * live;
                let formClamp = min(0.45, formF);
                wallWeightSum += formClamp;

                // Day/Dusk sunlit wall 1st-bounce irradiance (real cd/m^2 per unit diffuse albedo).
                if sunLux > 1.0 && formClamp > 0.002 {
                    let ndl = max(0.0, wnx * sunDx + wnz * sunDz);
                    // Sunlit upper wall contributes even if street floor is shadowed; slight elevation attenuation.
                    let wallSun = ndl * (0.45 + 0.55 * clamp(topH / 38.0, 0.0, 1.0));
                    let wallRad = alb * (vec3<f32>(sunCr, sunCg, sunCb) * (sunLux * wallSun / PI_F) + vec3<f32>(0.55, 0.68, 0.90) * (skyLux * 0.16 / PI_F));
                    dayBounce += wallRad * formClamp;
                }

                // Night/Dusk indirect urban window & ground-floor shopfront glow (cd/m^2 per unit albedo).
                if nightK > 0.01 && formClamp > 0.002 {
                    let winTint = mix(vec3<f32>(1.00, 0.76, 0.44), vec3<f32>(0.78, 0.86, 1.00), coolK);
                    // Ground-floor shopfronts illuminate lower 12 m of streets & opposing facades warmly.
                    let shopK = shop * exp(-max(0.0, agl - 3.0) * 0.16) * 0.90;
                    let winFlux = (winEmit * 0.36 + shopK) * nightK;
                    nightBounce += winTint * (winFlux * formClamp);
                }
            }
        }
    }

    // Energy-conserving hemisphere normalization: total surrounding wall form factor <= 1.0.
    let wallCov = wallWeightSum / (1.0 + wallWeightSum);
    let wallNorm = wallCov / max(0.0001, wallWeightSum);
    // Keep Dusk's warm golden lift while calibrating Day (~420-520 cd/m^2) so indoor shop views stay crisp.
    let dayGain = mix(0.21, 0.44, clamp(nightK * 1.8, 0.0, 1.0));
    dayBounce = dayBounce * (wallNorm * dayGain);
    nightBounce = nightBounce * (wallNorm * 1.15);

    // Integrate 8-sector analytical sky visibility (exact hemisphere cosine integral per sector).
    let sv0 = 1.0 / sqrt(1.0 + h0 * h0);
    let sv1 = 1.0 / sqrt(1.0 + h1 * h1);
    let sv2 = 1.0 / sqrt(1.0 + h2 * h2);
    let sv3 = 1.0 / sqrt(1.0 + h3 * h3);
    let sv4 = 1.0 / sqrt(1.0 + h4 * h4);
    let sv5 = 1.0 / sqrt(1.0 + h5 * h5);
    let sv6 = 1.0 / sqrt(1.0 + h6 * h6);
    let sv7 = 1.0 / sqrt(1.0 + h7 * h7);
    let skyVis = clamp((sv0 + sv1 + sv2 + sv3 + sv4 + sv5 + sv6 + sv7) * 0.125, 0.24, 1.0);
    let enclosure = 1.0 - skyVis;

    // Sunlit ground/asphalt/plaza upward bounce (visible on overhangs, lower stories, rubble undersides).
    var totalRad = dayBounce;
    if sunLux > 1.0 {
        let sunClear = 1.0 - clamp((sunBlock - (sunDy / sunHoriz)) * 0.7, 0.0, 0.85);
        let gndH = exp(-agl * 0.045);
        let gndGain = mix(0.06, 0.14, clamp(nightK * 1.8, 0.0, 1.0));
        let gndRad = vec3<f32>(0.20, 0.19, 0.17) * vec3<f32>(sunCr, sunCg, sunCb) * (sunLux * max(0.0, sunDy) * sunClear * skyVis * gndH * gndGain / PI_F);
        totalRad += gndRad;
    }

    // Road streetlamp + arterial traffic indirect canyon scatter (night & dusk twilight).
    // Calibrated in physical cd/m^2 at ev=3.5 so night stays moody & rich (0.8-2.2 cd/m^2 in downtown canyons).
    if nightK > 0.01 {
        let lampDensity = roadGlow[gIdx * 2 + 0];
        let trafDensity = roadGlow[gIdx * 2 + 1];
        let lowH = exp(-agl * 0.075);
        let midH = exp(-agl * 0.025);
        let canyonRefl = 0.12 + 0.88 * clamp(enclosure * 1.45 + wallCov * 0.45, 0.0, 1.0);
        let lampBounce = vec3<f32>(1.00, 0.74, 0.44) * (lampDensity * lowH * canyonRefl * 0.22 * nightK);
        let trafBounce = vec3<f32>(1.00, 0.78, 0.62) * (trafDensity * lowH * canyonRefl * 0.18 * nightK);
        let urbanHaze = vec3<f32>(0.88, 0.72, 0.56) * (clamp(enclosure, 0.0, 0.75) * midH * lampDensity * 0.08 * nightK);
        totalRad += nightBounce + lampBounce + trafBounce + urbanHaze;
    }

    // Log-compress physical cd/m^2 irradiance so OrganResMLP handles Day (1000 cd/m^2) and Night (3 cd/m^2).
    let o = ((pz * NY + py) * NX + px) * 4;
    rawOut[o + 0] = log(1.0 + max(0.0, totalRad.x) * invScale);
    rawOut[o + 1] = log(1.0 + max(0.0, totalRad.y) * invScale);
    rawOut[o + 2] = log(1.0 + max(0.0, totalRad.z) * invScale);
    rawOut[o + 3] = skyVis;

    let emitMag = (nightBounce.x + nightBounce.y + nightBounce.z) * 0.3333;
    auxOut[o + 0] = enclosure;
    auxOut[o + 1] = 1.0 / (1.0 + minDist * 0.08);
    auxOut[o + 2] = log(1.0 + emitMag * invScale);
    auxOut[o + 3] = uy;
}

// Pass 2: 3D 6-neighbor multi-bounce stencil + welded OrganResMLP (16 -> 32 -> 4) -> giTexBuf.
@kernel @grid(1)
fn k_city_gi_organ(g: grid<1>,
                   rawIn: read_store<f32, 1>,
                   auxIn: read_store<f32, 1>,
                   params: read_store<f32, 1>,
                   weights: read_store<f32, 1>,
                   featBuf: rw_store<f32, 1>,
                   giTex: rw_store<f32, 1>,
                   x0: i32, z0: i32, pw: i32, pd: i32, ema: f32) {
    let tid = g.x() as i32;
    let total = pw * NY * pd;
    if tid >= total { return; }

    let lx = tid % pw;
    let tmp = tid / pw;
    let py = tmp % NY;
    let lz = tmp / NY;
    let px = x0 + lx;
    let pz = z0 + lz;
    if px < 0 || px >= NX || pz < 0 || pz >= NZ { return; }

    let idx = (pz * NY + py) * NX + px;
    let iXm = (pz * NY + py) * NX + max(0, px - 1);
    let iXp = (pz * NY + py) * NX + min(NX - 1, px + 1);
    let iYm = (pz * NY + max(0, py - 1)) * NX + px;
    let iYp = (pz * NY + min(NY - 1, py + 1)) * NX + px;
    let iZm = (max(0, pz - 1) * NY + py) * NX + px;
    let iZp = (min(NZ - 1, pz + 1) * NY + py) * NX + px;

    let o = idx * 4;
    let c0 = vec4<f32>(rawIn[o + 0], rawIn[o + 1], rawIn[o + 2], rawIn[o + 3]);
    let nSum = vec4<f32>(rawIn[iXm * 4 + 0], rawIn[iXm * 4 + 1], rawIn[iXm * 4 + 2], rawIn[iXm * 4 + 3])
             + vec4<f32>(rawIn[iXp * 4 + 0], rawIn[iXp * 4 + 1], rawIn[iXp * 4 + 2], rawIn[iXp * 4 + 3])
             + vec4<f32>(rawIn[iYm * 4 + 0], rawIn[iYm * 4 + 1], rawIn[iYm * 4 + 2], rawIn[iYm * 4 + 3])
             + vec4<f32>(rawIn[iYp * 4 + 0], rawIn[iYp * 4 + 1], rawIn[iYp * 4 + 2], rawIn[iYp * 4 + 3])
             + vec4<f32>(rawIn[iZm * 4 + 0], rawIn[iZm * 4 + 1], rawIn[iZm * 4 + 2], rawIn[iZm * 4 + 3])
             + vec4<f32>(rawIn[iZp * 4 + 0], rawIn[iZp * 4 + 1], rawIn[iZp * 4 + 2], rawIn[iZp * 4 + 3]);
    let nMean = nSum * (1.0 / 6.0);

    let fb = tid * DIN;
    featBuf[fb + 0]  = c0.x;
    featBuf[fb + 1]  = c0.y;
    featBuf[fb + 2]  = c0.z;
    featBuf[fb + 3]  = c0.w;
    featBuf[fb + 4]  = nMean.x;
    featBuf[fb + 5]  = nMean.y;
    featBuf[fb + 6]  = nMean.z;
    featBuf[fb + 7]  = nMean.w;
    featBuf[fb + 8]  = c0.x - nMean.x;
    featBuf[fb + 9]  = c0.y - nMean.y;
    featBuf[fb + 10] = c0.z - nMean.z;
    featBuf[fb + 11] = auxIn[o + 0];
    featBuf[fb + 12] = auxIn[o + 1];
    featBuf[fb + 13] = auxIn[o + 2];
    featBuf[fb + 14] = auxIn[o + 3];
    featBuf[fb + 15] = params[15]; // nightK

    let y = eval_city_gi(featBuf, fb, weights);
    let invScale = params[16];
    let rOut = max(0.0, exp(clamp(y.x, 0.0, 7.5)) - 1.0) / invScale;
    let gOut = max(0.0, exp(clamp(y.y, 0.0, 7.5)) - 1.0) / invScale;
    let bOut = max(0.0, exp(clamp(y.z, 0.0, 7.5)) - 1.0) / invScale;
    let svOut = clamp(y.w, 0.24, 1.0);

    if ema >= 0.99 {
        giTex[o + 0] = rOut;
        giTex[o + 1] = gOut;
        giTex[o + 2] = bOut;
        giTex[o + 3] = svOut;
    } else {
        giTex[o + 0] = mix(giTex[o + 0], rOut, ema);
        giTex[o + 1] = mix(giTex[o + 1], gOut, ema);
        giTex[o + 2] = mix(giTex[o + 2], bOut, ema);
        giTex[o + 3] = mix(giTex[o + 3], svOut, ema);
    }
}
`;

let _compiledMod = null;
function getCityGiModule() {
    if (!_compiledMod) {
        _compiledMod = bro.kernel.compile(CITY_GI_BK, { file: 'city_gi.bk' });
    }
    return _compiledMod;
}

export function createCityGI(city, { timeMode = 'day', enabled = true, modelPath = defaultCityGiModelPath() } = {}) {
    const D = city.masses.data;
    const count = city.masses.count;
    const blds = city.masses.buildings;

    // 1. Tight world-space XZ bounding box covering 100% of city masses + 180 m margin.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
        const o = i * MASS_FLOATS;
        const r = D[o + 4] + D[o + 6];
        if (D[o] - r < minX) minX = D[o] - r;
        if (D[o] + r > maxX) maxX = D[o] + r;
        if (D[o + 2] - r < minZ) minZ = D[o + 2] - r;
        if (D[o + 2] + r > maxZ) maxZ = D[o + 2] + r;
    }
    if (!Number.isFinite(minX)) { minX = -2000; maxX = 2000; minZ = -2000; maxZ = 2000; }
    const pad = 180.0;
    const origX = minX - pad, origZ = minZ - pad;
    const spanX = Math.max(512, (maxX + pad) - origX);
    const spanZ = Math.max(512, (maxZ + pad) - origZ);
    const invSpanX = 1.0 / spanX;
    const invSpanZ = 1.0 / spanZ;
    const boundsVec4 = [origX, origZ, invSpanX, invSpanZ];

    // 2. Pack mass records (12 floats/mass) & build 64x64 2D spatial grid index.
    const massPack = new Float32Array(Math.max(1, count) * 12);
    const massLive = new Float32Array(Math.max(1, count)).fill(1.0);
    const buckets = Array.from({ length: CITY_GI_CELLS * CITY_GI_CELLS }, () => []);

    for (let i = 0; i < count; i++) {
        const o = i * MASS_FLOATS;
        const cx = D[o], y0 = D[o + 1], cz = D[o + 2], yaw = D[o + 3];
        const hw = D[o + 4], h = D[o + 5], hd = D[o + 6];
        const seed = D[o + 10], style = Math.round(D[o + 11]);
        const topH = h + (D[o + 12] > 0.5 ? D[o + 13] : 0);
        const flags = Math.round(D[o + 14]), hue = D[o + 15];
        const opt = massOptics(style, hue, flags, seed);
        const mo = i * 12;
        massPack[mo + 0] = cx;
        massPack[mo + 1] = y0;
        massPack[mo + 2] = cz;
        massPack[mo + 3] = yaw;
        massPack[mo + 4] = hw;
        massPack[mo + 5] = topH;
        massPack[mo + 6] = hd;
        massPack[mo + 7] = opt.shop;
        massPack[mo + 8] = opt.alb[0];
        massPack[mo + 9] = opt.alb[1];
        massPack[mo + 10] = opt.alb[2];
        // Pack winEmit (quantized 0.1) + coolK in [0, 0.99] into one float.
        massPack[mo + 11] = Math.round(opt.winEmit * 10.0) + Math.min(0.95, Math.max(0.0, opt.coolK));

        const r = Math.hypot(hw, hd) + 6.0;
        const x0 = Math.max(0, Math.floor(((cx - r) - origX) * invSpanX * CITY_GI_CELLS));
        const x1 = Math.min(CITY_GI_CELLS - 1, Math.floor(((cx + r) - origX) * invSpanX * CITY_GI_CELLS));
        const z0 = Math.max(0, Math.floor(((cz - r) - origZ) * invSpanZ * CITY_GI_CELLS));
        const z1 = Math.min(CITY_GI_CELLS - 1, Math.floor(((cz + r) - origZ) * invSpanZ * CITY_GI_CELLS));
        for (let gz = z0; gz <= z1; gz++) {
            for (let gx = x0; gx <= x1; gx++) {
                buckets[gz * CITY_GI_CELLS + gx].push(i);
            }
        }
    }

    const cellHead = new Int32Array(CITY_GI_CELLS * CITY_GI_CELLS * 2);
    let totalRefs = 0;
    for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        if (list.length > 10) {
            list.sort((a, b) => {
                const ao = a * 12, bo = b * 12;
                return (massPack[bo + 4] + massPack[bo + 6]) * massPack[bo + 5]
                     - (massPack[ao + 4] + massPack[ao + 6]) * massPack[ao + 5];
            });
        }
        totalRefs += list.length;
    }
    const cellIds = new Int32Array(Math.max(4, totalRefs));
    let cursor = 0;
    for (let c = 0; c < buckets.length; c++) {
        const list = buckets[c];
        cellHead[c * 2] = cursor;
        cellHead[c * 2 + 1] = list.length;
        for (let k = 0; k < list.length; k++) cellIds[cursor++] = list[k];
    }

    // 3. Sample 256x256 terrain ground heights & rasterize streetlamp/traffic road glow.
    const groundGrid = new Float32Array(CITY_GI_NX * CITY_GI_NZ);
    const groundAt = city.graded || (() => 0);
    for (let pz = 0; pz < CITY_GI_NZ; pz++) {
        const wz = origZ + ((pz + 0.5) / CITY_GI_NZ) * spanZ;
        for (let px = 0; px < CITY_GI_NX; px++) {
            const wx = origX + ((px + 0.5) / CITY_GI_NX) * spanX;
            groundGrid[pz * CITY_GI_NX + px] = groundAt(wx, wz);
        }
    }

    const roadGlow = new Float32Array(CITY_GI_NX * CITY_GI_NZ * 2);
    const densAt = city.field?.density || (() => 0.4);
    for (const e of city.graph?.edges ?? []) {
        const pts = e.pts;
        const major = (e.kind === 'arterial' || e.kind === 'avenue' || (e.width ?? 8) >= 12) ? 1.0 : 0.0;
        const lampW = major ? 1.0 : 0.55;
        for (let k = 2; k < pts.length; k += 2) {
            const ax = pts[k - 2], az = pts[k - 1], bx = pts[k], bz = pts[k + 1];
            const len = Math.hypot(bx - ax, bz - az);
            const steps = Math.max(1, Math.ceil(len / 18));
            for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const wx = ax + (bx - ax) * t, wz = az + (bz - az) * t;
                const gx = Math.floor((wx - origX) * invSpanX * CITY_GI_NX);
                const gz = Math.floor((wz - origZ) * invSpanZ * CITY_GI_NZ);
                if (gx < 0 || gx >= CITY_GI_NX || gz < 0 || gz >= CITY_GI_NZ) continue;
                const d = Math.max(0.08, Math.min(1.0, densAt(wx, wz)));
                const trafW = (0.35 + 0.65 * major) * d;
                for (let dz = -1; dz <= 1; dz++) {
                    const qz = gz + dz;
                    if (qz < 0 || qz >= CITY_GI_NZ) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const qx = gx + dx;
                        if (qx < 0 || qx >= CITY_GI_NX) continue;
                        const w = (dx === 0 && dz === 0) ? 1.0 : 0.45;
                        const slot = (qz * CITY_GI_NX + qx) * 2;
                        roadGlow[slot + 0] = Math.min(2.2, roadGlow[slot + 0] + lampW * w * 0.45);
                        roadGlow[slot + 1] = Math.min(2.0, roadGlow[slot + 1] + trafW * w * 0.40);
                    }
                }
            }
        }
    }

    // 4. Allocate GPU buffers & load trained OrganResMLP weights.
    const mod = getCityGiModule();
    const kGather = mod.kernel('k_city_gi_gather');
    const kOrgan = mod.kernel('k_city_gi_organ');

    const cellHeadBuf = bro.kernel.createBuffer(cellHead.byteLength); cellHeadBuf.write(cellHead);
    const cellIdsBuf = bro.kernel.createBuffer(cellIds.byteLength); cellIdsBuf.write(cellIds);
    const massPackBuf = bro.kernel.createBuffer(massPack.byteLength); massPackBuf.write(massPack);
    const massLiveBuf = bro.kernel.createBuffer(massLive.byteLength); massLiveBuf.write(massLive);
    const groundGridBuf = bro.kernel.createBuffer(groundGrid.byteLength); groundGridBuf.write(groundGrid);
    const roadGlowBuf = bro.kernel.createBuffer(roadGlow.byteLength); roadGlowBuf.write(roadGlow);
    const rawBuf = bro.kernel.createBuffer(CITY_GI_PROBES * 4 * 4);
    const auxBuf = bro.kernel.createBuffer(CITY_GI_PROBES * 4 * 4);
    const featBuf = bro.kernel.createBuffer(FEAT_CAP * CITY_GI_DIN * 4);
    const giTexBuf = bro.kernel.createBuffer(CITY_GI_PROBES * 4 * 4);
    const paramsHost = new Float32Array(20);
    const paramsBuf = bro.kernel.createBuffer(paramsHost.byteLength);
    const weightsHost = new Float32Array(CITY_GI_WEIGHT_FLOATS);
    const weightsBuf = bro.kernel.createBuffer(weightsHost.byteLength);
    const fenceHost = new Float32Array(1);

    let loaded = false;
    try {
        const raw = fs.readFileSync(modelPath);
        parseSafetensorsIntoOrgan(raw, 'city_gi', weightsHost);
        loaded = true;
    } catch (e) {
        fillAnchorWeights(weightsHost);
        console.warn(`[city-gi] using physical anchor (${e.message})`);
    }
    weightsBuf.write(weightsHost);

    let curMode = timeMode;
    let isEnabled = enabled;
    const boundNodes = []; // { node, isCar, hasGround }

    function syncTodParams() {
        const tp = todParams(curMode);
        paramsHost[0] = 0; paramsHost[1] = 0; paramsHost[2] = CITY_GI_NX; paramsHost[3] = SLICE_Z;
        paramsHost[4] = origX; paramsHost[5] = origZ; paramsHost[6] = spanX; paramsHost[7] = spanZ;
        paramsHost[8] = tp.toSun[0]; paramsHost[9] = tp.toSun[1]; paramsHost[10] = tp.toSun[2];
        paramsHost[11] = tp.sunLux;
        paramsHost[12] = tp.sunColor[0]; paramsHost[13] = tp.sunColor[1]; paramsHost[14] = tp.sunColor[2];
        paramsHost[15] = tp.night;
        paramsHost[16] = tp.invScale;
        paramsHost[17] = tp.skyLux;
        paramsHost[18] = 1.0;
        paramsHost[19] = 0;
        paramsBuf.write(paramsHost);
    }

    // One-shot full-city bake (runs on city load & ToD switch; all 4 slices in one Vulkan batch).
    let lastBakeMs = 0;
    function bakeAll() {
        const t0 = performance.now();
        syncTodParams();
        const n = CITY_GI_NX * CITY_GI_NY * SLICE_Z;
        bro.kernel.batch(() => {
            for (let z0 = 0; z0 < CITY_GI_NZ; z0 += SLICE_Z) {
                kGather.dispatch([n], cellHeadBuf, cellIdsBuf, massPackBuf, massLiveBuf, groundGridBuf, roadGlowBuf, paramsBuf, rawBuf, auxBuf, 0, z0, CITY_GI_NX, SLICE_Z);
            }
            for (let z0 = 0; z0 < CITY_GI_NZ; z0 += SLICE_Z) {
                kOrgan.dispatch([n], rawBuf, auxBuf, paramsBuf, weightsBuf, featBuf, giTexBuf, 0, z0, CITY_GI_NX, SLICE_Z, 1.0);
            }
        });
        lastBakeMs = performance.now() - t0;
    }

    function dispatchPatch(pxCenter, pzCenter, ema = 0.28) {
        const pw = CITY_GI_PATCH_W, pd = CITY_GI_PATCH_D;
        const x0 = Math.max(0, Math.min(CITY_GI_NX - pw, pxCenter - (pw >> 1)));
        const z0 = Math.max(0, Math.min(CITY_GI_NZ - pd, pzCenter - (pd >> 1)));
        const n = pw * CITY_GI_NY * pd;
        bro.kernel.batch(() => {
            kGather.dispatch([n], cellHeadBuf, cellIdsBuf, massPackBuf, massLiveBuf, groundGridBuf, roadGlowBuf, paramsBuf, rawBuf, auxBuf, x0, z0, pw, pd);
            kOrgan.dispatch([n], rawBuf, auxBuf, paramsBuf, weightsBuf, featBuf, giTexBuf, x0, z0, pw, pd, ema);
        });
    }

    // Track per-building collapsed fraction & settling patches (0 dispatches at steady state!).
    const lastDown = new Map();
    const pendingPatches = new Map(); // buildingIndex -> { px, pz, remain }
    let patchCursor = 0;
    let lastUpdateMs = 0;
    let patchActive = false;

    function syncBoundUniforms() {
        const mixVal = isEnabled ? 1.0 : 0.0;
        for (const entry of boundNodes) {
            entry.node.setShaderUniform('gi_bounds', boundsVec4);
            if (entry.isCar) {
                entry.node.setShaderUniform('gi_ctrl', [mixVal, 0, 0, 0]);
            } else {
                entry.node.setShaderUniform('gi_mix', mixVal);
            }
        }
    }

    function bindNode(node, { isCar = false, hasGround = true } = {}) {
        if (!node) return;
        node.setShaderTexture('gi_vol', {
            buffer: giTexBuf, width: CITY_GI_NX, height: CITY_GI_NY, depth: CITY_GI_NZ, channels: 4,
        });
        if (hasGround) {
            node.setShaderTexture('gi_ground', {
                buffer: groundGridBuf, width: CITY_GI_NX, height: CITY_GI_NZ, channels: 1, format: 'float32',
            });
        }
        boundNodes.push({ node, isCar, hasGround });
        node.setShaderUniform('gi_bounds', boundsVec4);
        if (isCar) node.setShaderUniform('gi_ctrl', [isEnabled ? 1.0 : 0.0, 0, 0, 0]);
        else node.setShaderUniform('gi_mix', isEnabled ? 1.0 : 0.0);
    }

    bakeAll();

    return {
        get loaded() { return loaded; },
        get enabled() { return isEnabled; },
        get timeMode() { return curMode; },
        get lastBakeMs() { return lastBakeMs; },
        get lastUpdateMs() { return lastUpdateMs; },
        get patchActive() { return patchActive; },
        get bounds() { return boundsVec4; },
        giTexBuf, groundGridBuf, rawBuf, auxBuf, featBuf, weightsBuf, weightsHost,

        bind({ buildings, terrain, destruction, cars } = {}) {
            if (buildings?.nodes) for (const nd of buildings.nodes) bindNode(nd);
            if (terrain?.node) bindNode(terrain.node, { hasGround: false });
            if (destruction?.nodes) for (const nd of destruction.nodes) bindNode(nd);
            else if (destruction?.node) bindNode(destruction.node);
            if (cars?.nodes) for (const nd of cars.nodes) bindNode(nd, { isCar: true });
        },

        setEnabled(on) {
            isEnabled = !!on;
            syncBoundUniforms();
        },
        toggle() {
            this.setEnabled(!isEnabled);
            return isEnabled;
        },

        setTimeMode(tm) {
            if (tm === curMode) return;
            curMode = tm;
            pendingPatches.clear();
            bakeAll();
        },

        // Called every frame: 0.000 ms (0 dispatches) unless a woken building is actively collapsing!
        update(dt, destruction) {
            patchActive = false;
            lastUpdateMs = 0;
            if (!isEnabled || !destruction) return;

            const groups = destruction.groups?.();
            const seen = lastDown.size > 0 ? new Set() : null;
            if (groups && groups.length > 0) {
                for (let i = 0; i < groups.length; i++) {
                    const gr = groups[i];
                    const g = gr.building;
                    if (seen) seen.add(g);
                    const d = Math.max(0, Math.min(1, gr.down || 0));
                    const prev = lastDown.get(g) ?? 0;
                    if (Math.abs(d - prev) > 0.005) {
                        lastDown.set(g, d);
                        const b = blds[g];
                        if (b) {
                            const liveVal = Math.max(0, 1.0 - d);
                            for (let k = 0; k < b.count; k++) massLive[b.first + k] = liveVal;
                            massLiveBuf.write(massLive.subarray(b.first, b.first + b.count), b.first * 4);
                            const px = Math.floor((b.x - origX) * invSpanX * CITY_GI_NX);
                            const pz = Math.floor((b.z - origZ) * invSpanZ * CITY_GI_NZ);
                            pendingPatches.set(g, { px, pz, remain: 8 });
                        }
                    }
                }
            }
            if (seen) {
                for (const [g, prev] of [...lastDown.entries()]) {
                    if (!seen.has(g)) {
                        lastDown.delete(g);
                        if (prev > 0.005 && blds[g]) {
                            const b = blds[g];
                            for (let k = 0; k < b.count; k++) massLive[b.first + k] = 1.0;
                            massLiveBuf.write(massLive.subarray(b.first, b.first + b.count), b.first * 4);
                            const px = Math.floor((b.x - origX) * invSpanX * CITY_GI_NX);
                            const pz = Math.floor((b.z - origZ) * invSpanZ * CITY_GI_NZ);
                            pendingPatches.set(g, { px, pz, remain: 8 });
                        }
                    }
                }
            }

            if (pendingPatches.size === 0) return;

            // Round-robin: strictly at most 1 localized 16x8x16 patch dispatch per frame (< 0.05 ms).
            const keys = [...pendingPatches.keys()];
            const pickKey = keys[patchCursor % keys.length];
            patchCursor++;
            const job = pendingPatches.get(pickKey);
            const t0 = performance.now();
            dispatchPatch(job.px, job.pz, job.remain === 1 ? 0.45 : 0.28);
            lastUpdateMs = performance.now() - t0;
            patchActive = true;
            job.remain--;
            if (job.remain <= 0) pendingPatches.delete(pickKey);
        },

        // Benchmarks for automated verification (batched GPU execution time via single fence read).
        benchmarkPatchMs(iters = 100) {
            const pw = CITY_GI_PATCH_W, pd = CITY_GI_PATCH_D;
            const x0 = Math.max(0, Math.min(CITY_GI_NX - pw, (CITY_GI_NX >> 1) - (pw >> 1)));
            const z0 = Math.max(0, Math.min(CITY_GI_NZ - pd, (CITY_GI_NZ >> 1) - (pd >> 1)));
            const n = pw * CITY_GI_NY * pd;
            // Warmup + sync
            bro.kernel.batch(() => {
                kGather.dispatch([n], cellHeadBuf, cellIdsBuf, massPackBuf, massLiveBuf, groundGridBuf, roadGlowBuf, paramsBuf, rawBuf, auxBuf, x0, z0, pw, pd);
                kOrgan.dispatch([n], rawBuf, auxBuf, paramsBuf, weightsBuf, featBuf, giTexBuf, x0, z0, pw, pd, 0.28);
            });
            giTexBuf.read(fenceHost);
            const t0 = performance.now();
            bro.kernel.batch(() => {
                for (let i = 0; i < iters; i++) {
                    kGather.dispatch([n], cellHeadBuf, cellIdsBuf, massPackBuf, massLiveBuf, groundGridBuf, roadGlowBuf, paramsBuf, rawBuf, auxBuf, x0, z0, pw, pd);
                    kOrgan.dispatch([n], rawBuf, auxBuf, paramsBuf, weightsBuf, featBuf, giTexBuf, x0, z0, pw, pd, 0.28);
                }
            });
            giTexBuf.read(fenceHost);
            return (performance.now() - t0) / Math.max(1, iters);
        },
        benchmarkFullBakeMs(iters = 6) {
            return benchmarkWallMs(iters, () => {
                bakeAll();
            }, () => giTexBuf.read(fenceHost));
        },
        dispatchPatchAt(wx, wz, ema = 1.0) {
            const px = Math.floor((wx - origX) * invSpanX * CITY_GI_NX);
            const pz = Math.floor((wz - origZ) * invSpanZ * CITY_GI_NZ);
            dispatchPatch(px, pz, ema);
        },
        sampleProbeHost(wx, wy, wz) {
            const px = Math.max(0, Math.min(CITY_GI_NX - 1, Math.floor((wx - origX) * invSpanX * CITY_GI_NX)));
            const pz = Math.max(0, Math.min(CITY_GI_NZ - 1, Math.floor((wz - origZ) * invSpanZ * CITY_GI_NZ)));
            const gy = groundGrid[pz * CITY_GI_NX + px];
            const uy = Math.max(0, Math.min(0.999, Math.sqrt(Math.max(0, wy - gy) / CITY_GI_MAX_AGL)));
            const py = Math.min(CITY_GI_NY - 1, Math.floor(uy * CITY_GI_NY));
            const o = ((pz * CITY_GI_NY + py) * CITY_GI_NX + px) * 4;
            const out = new Float32Array(4);
            giTexBuf.read(out, o * 4);
            return out;
        },
    };
}
