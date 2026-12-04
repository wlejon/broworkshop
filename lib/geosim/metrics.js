// lib/geosim/metrics.js — Rigorous Geophysical Measurement & Benchmark Suite
// Compares simulated 6 x S x S cube-sphere planets against real NASA/NOAA
// Earth (ETOPO1), Mars (MOLA), and Moon (LOLA) across 7 quantitative signatures + visual renders.

const {
    loadEarthGlobal,
    loadMarsGlobal,
    loadMoonGlobal,
    sampleGlobalCubeMap,
    identitySO3,
} = require('../planetforge/data.js');
const { createSphereGrid, smoothSphere } = require('./sphere_grid.js');

const EARTH_R_KM = 6371.0;

// Compute area-weighted quantiles + moments + Sarle's bimodality coefficient
function computeHypsometry(h, area) {
    const N = h.length;
    const pairs = new Array(N);
    let wSum = 0, mean = 0;
    for (let i = 0; i < N; i++) {
        const w = area[i];
        wSum += w;
        mean += h[i] * w;
        pairs[i] = i;
    }
    mean /= wSum;

    let m2 = 0, m3 = 0, m4 = 0;
    for (let i = 0; i < N; i++) {
        const d = h[i] - mean;
        const d2 = d * d;
        const w = area[i];
        m2 += d2 * w;
        m3 += d2 * d * w;
        m4 += d2 * d2 * w;
    }
    m2 /= wSum; m3 /= wSum; m4 /= wSum;
    const std = Math.sqrt(Math.max(m2, 1e-9));
    const skew = m3 / Math.pow(std, 3);
    const kurt = m4 / (m2 * m2 + 1e-12); // raw kurtosis (Gaussian = 3.0)
    // Sarle's bimodality coefficient: BC = (skew^2 + 1) / kurt (> 0.555 indicates bimodal!)
    const bimodality = (skew * skew + 1) / Math.max(kurt, 1e-6);

    // Sort indices by elevation for exact area-weighted quantiles & 100-bin quantile curve (for W1 EMD)
    pairs.sort((a, b) => h[a] - h[b]);
    const qTargets = [0.01, 0.05, 0.10, 0.25, 0.50, 0.75, 0.90, 0.95, 0.99];
    const qVals = {};
    const q100 = new Float32Array(100);
    let acc = 0, qi = 0, bi = 0;
    for (let k = 0; k < N; k++) {
        const idx = pairs[k];
        acc += area[idx] / wSum;
        while (qi < qTargets.length && acc >= qTargets[qi]) {
            qVals[`p${String(Math.round(qTargets[qi] * 100)).padStart(2, '0')}`] = h[idx];
            qi++;
        }
        while (bi < 100 && acc >= (bi + 0.5) / 100) {
            q100[bi++] = h[idx];
        }
    }
    while (qi < qTargets.length) {
        qVals[`p${String(Math.round(qTargets[qi] * 100)).padStart(2, '0')}`] = h[pairs[N - 1]];
        qi++;
    }
    while (bi < 100) q100[bi++] = h[pairs[N - 1]];

    return { mean, std, skew, kurt, bimodality, q: qVals, q100 };
}

// 1D Wasserstein (Earth Mover's Distance) in meters between two 100-quantile elevation distributions
function wasserstein1D(qA, qB) {
    let sum = 0;
    for (let i = 0; i < 100; i++) sum += Math.abs(qA[i] - qB[i]);
    return sum / 100;
}

// Geodesic slope magnitude (m/km), curvature/concavity, and cube-seam continuity check
function computeSlopeAndSeam(grid, h, planetRadiusKm = EARTH_R_KM) {
    const { S, SS, N, nbr4, nbrDist } = grid;
    const slopes = new Float32Array(N);
    const lapl = new Float32Array(N);
    let seamSum = 0, seamCnt = 0, intSum = 0, intCnt = 0;

    for (let f = 0; f < 6; f++) {
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                const i = f * SS + y * S + x;
                const h0 = h[i];
                const b = i * 4;
                const dE = nbrDist[i * 8 + 0] * planetRadiusKm;
                const dW = nbrDist[i * 8 + 1] * planetRadiusKm;
                const dN = nbrDist[i * 8 + 2] * planetRadiusKm;
                const dS = nbrDist[i * 8 + 3] * planetRadiusKm;
                const hE = h[nbr4[b]], hW = h[nbr4[b + 1]], hN = h[nbr4[b + 2]], hS = h[nbr4[b + 3]];

                const gx = (hE - hW) / (dE + dW);
                const gy = (hN - hS) / (dN + dS);
                slopes[i] = Math.hypot(gx, gy);
                lapl[i] = 0.25 * (hE + hW + hN + hS) - h0; // > 0 concave valley, < 0 convex ridge

                // Check seam jumps along x==0, x==S-1, y==0, y==S-1 vs interior
                const jumpE = Math.abs(hE - h0) / dE;
                const jumpN = Math.abs(hN - h0) / dN;
                if (x === S - 1) { seamSum += jumpE; seamCnt++; } else { intSum += jumpE; intCnt++; }
                if (y === S - 1) { seamSum += jumpN; seamCnt++; } else { intSum += jumpN; intCnt++; }
            }
        }
    }

    const sorted = Float32Array.from(slopes).sort();
    const p50 = sorted[Math.floor(N * 0.50)];
    const p90 = sorted[Math.floor(N * 0.90)];
    const p95 = sorted[Math.floor(N * 0.95)];
    const p99 = sorted[Math.floor(N * 0.99)];
    let mean = 0;
    for (let i = 0; i < N; i++) mean += slopes[i];
    mean /= N;

    let concaveFrac = 0, valleyEnergy = 0, ridgeEnergy = 0;
    for (let i = 0; i < N; i++) {
        if (lapl[i] > 0) { concaveFrac++; valleyEnergy += lapl[i]; }
        else { ridgeEnergy -= lapl[i]; }
    }
    concaveFrac /= N;

    return {
        mean, p50, p90, p95, p99,
        tailRatio: p99 / Math.max(p50, 1e-4),
        seamRatio: (seamSum / Math.max(seamCnt, 1)) / Math.max(intSum / Math.max(intCnt, 1), 1e-6),
        concaveFrac,
        valleyRidgeRatio: valleyEnergy / Math.max(ridgeEnergy, 1e-6),
    };
}

// Multi-scale spherical variance cascade (proxy for spherical harmonic PSD slope beta)
// Computes variance in 5 dyadic spatial bands (sigma ~ 1, 2, 4, 8, 16 cells)
function computeSpectralCascade(grid, h) {
    const { N, area } = grid;
    const iters = [2, 8, 32, 128, 512]; // Gaussian sigma ~ sqrt(0.22 * iters) cells: ~0.66, 1.3, 2.7, 5.3, 10.6 cells
    const fields = [h];
    for (let k = 0; k < iters.length; k++) {
        const prev = fields[k];
        const addSteps = k === 0 ? iters[0] : (iters[k] - iters[k - 1]);
        fields.push(smoothSphere(grid, prev, addSteps, 0.22));
    }
    const bandStd = [];
    const bandVar = [];
    let wSum = 0;
    for (let i = 0; i < N; i++) wSum += area[i];

    for (let k = 0; k < iters.length; k++) {
        const a = fields[k], b = fields[k + 1];
        let v = 0;
        for (let i = 0; i < N; i++) {
            const d = a[i] - b[i];
            v += d * d * area[i];
        }
        v /= wSum;
        bandVar.push(v);
        bandStd.push(Math.sqrt(v));
    }
    // Residual macro (broadest) variance
    const macro = fields[fields.length - 1];
    let mMean = 0, mVar = 0;
    for (let i = 0; i < N; i++) mMean += macro[i] * area[i];
    mMean /= wSum;
    for (let i = 0; i < N; i++) { const d = macro[i] - mMean; mVar += d * d * area[i]; }
    mVar /= wSum;
    bandVar.push(mVar);
    bandStd.push(Math.sqrt(mVar));

    // Fit log2(bandVar) vs octave k -> 2D power-law slope beta = 2 + slope (since band area scales as k^2)
    // Using bands 0..4 (fine to broad)
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    const K = 5;
    for (let k = 0; k < K; k++) {
        const x = k; // octave doubling of wavelength (halving wavenumber)
        const y = Math.log2(Math.max(bandVar[k], 1e-6));
        sx += x; sy += y; sxx += x * x; sxy += x * y;
    }
    const slope = (K * sxy - sx * sy) / (K * sxx - sx * sx);
    // In 2D isotropic power spectrum P(k) ~ k^-beta, octave band variance E(L) ~ L^(beta - 2) -> beta = 2 + slope
    const psdBeta = 2.0 + slope;
    return { bandStd, psdBeta };
}

// Continent / landmass connected components & coastline complexity (for ocean worlds)
function computeContinentMetrics(grid, h, seaLevel = 0.0) {
    const { N, area, nbr4, nbrDist } = grid;
    const totalArea = 4 * Math.PI;
    const visited = new Uint8Array(N);
    const queue = new Int32Array(N);
    let landArea = 0, coastLen = 0;
    const compAreas = [];

    for (let i = 0; i < N; i++) {
        if (h[i] <= seaLevel) continue;
        landArea += area[i];
        // Count coastline edges
        const b = i * 4;
        for (let k = 0; k < 4; k++) {
            const nb = nbr4[b + k];
            if (h[nb] <= seaLevel) coastLen += nbrDist[i * 8 + k];
        }
        if (visited[i]) continue;
        let head = 0, tail = 0, cArea = 0;
        visited[i] = 1;
        queue[tail++] = i;
        while (head < tail) {
            const u = queue[head++];
            cArea += area[u];
            const ub = u * 4;
            for (let k = 0; k < 4; k++) {
                const v = nbr4[ub + k];
                if (!visited[v] && h[v] > seaLevel) {
                    visited[v] = 1;
                    queue[tail++] = v;
                }
            }
        }
        compAreas.push(cArea / totalArea);
    }

    compAreas.sort((a, b) => b - a);
    const landFrac = landArea / totalArea;
    const majorContinents = compAreas.filter((a) => a >= 0.015).length; // >= 1.5% of planet (~Australia size)
    const mediumIslands = compAreas.filter((a) => a >= 0.0008 && a < 0.015).length;
    const largestShare = compAreas.length > 0 ? compAreas[0] / Math.max(landFrac, 1e-6) : 0;
    // Dimensionless coastline complexity (circle = 2*sqrt(PI) = 3.54; Earth at 128-grid is ~16-28)
    const coastComplexity = landArea > 1e-5 ? coastLen / Math.sqrt(landArea) : 0;

    return {
        landFrac,
        majorContinents,
        mediumIslands,
        totalComponents: compAreas.length,
        largestShare,
        top5Pct: compAreas.slice(0, 5).map((a) => +(a * 100).toFixed(1)),
        coastComplexity,
    };
}

// Compute hemispheric dichotomy amplitude (key Mars & Moon signature: dipole L=1 elevation swing in meters!)
function computeHemisphericDichotomy(grid, h) {
    const { N, dirs, area } = grid;
    let dx = 0, dy = 0, dz = 0, wSum = 0, mean = 0;
    for (let i = 0; i < N; i++) { wSum += area[i]; mean += h[i] * area[i]; }
    mean /= wSum;
    for (let i = 0; i < N; i++) {
        const w = (h[i] - mean) * area[i];
        dx += dirs[i * 3] * w;
        dy += dirs[i * 3 + 1] * w;
        dz += dirs[i * 3 + 2] * w;
    }
    // Dipole amplitude = 3 * |integral((h-mean) * n dOmega)| / (4*PI)
    const dipoleM = 3.0 * Math.hypot(dx, dy, dz) / wSum;
    return dipoleM;
}

// Full geophysical report for any 6 x S x S elevation field (meters)
function evaluatePlanet(grid, h, { hasSea = false, seaLevel = 0.0, radiusKm = EARTH_R_KM, ref = null } = {}) {
    const hyp = computeHypsometry(h, grid.area);
    const slope = computeSlopeAndSeam(grid, h, radiusKm);
    const spec = computeSpectralCascade(grid, h);
    const dipoleM = computeHemisphericDichotomy(grid, h);
    const cont = hasSea ? computeContinentMetrics(grid, h, seaLevel) : null;
    const emdM = ref ? wasserstein1D(hyp.q100, ref.hyp.q100) : null;
    return { hyp, slope, spec, dipoleM, cont, emdM };
}

function formatMetricsReport(name, m) {
    const q = m.hyp.q;
    const lines = [
        `=== ${name} ===`,
        `  Hypsometry : mean=${m.hyp.mean.toFixed(0)}m std=${m.hyp.std.toFixed(0)}m skew=${m.hyp.skew.toFixed(2)} kurt=${m.hyp.kurt.toFixed(2)} BC=${m.hyp.bimodality.toFixed(3)}` +
            (m.emdM != null ? `  [W1 EMD vs ref: ${m.emdM.toFixed(0)}m]` : ''),
        `  Quantiles  : p01=${q.p01.toFixed(0)} p05=${q.p05.toFixed(0)} p25=${q.p25.toFixed(0)} p50=${q.p50.toFixed(0)} p75=${q.p75.toFixed(0)} p95=${q.p95.toFixed(0)} p99=${q.p99.toFixed(0)} m`,
        `  Slopes     : mean=${m.slope.mean.toFixed(2)} p50=${m.slope.p50.toFixed(2)} p90=${m.slope.p90.toFixed(2)} p99=${m.slope.p99.toFixed(2)} m/km | tail(p99/p50)=${m.slope.tailRatio.toFixed(1)}x | seam=${m.slope.seamRatio.toFixed(3)}`,
        `  Spectrum   : PSD_beta=${m.spec.psdBeta.toFixed(2)} | bandStd(fine->macro)=[${m.spec.bandStd.map((x) => x.toFixed(0)).join(', ')}] m | dipole=${m.dipoleM.toFixed(0)}m`,
    ];
    if (m.cont) {
        lines.push(`  Continents : land=${(m.cont.landFrac * 100).toFixed(1)}% major=${m.cont.majorContinents} islands=${m.cont.mediumIslands} coastCx=${m.cont.coastComplexity.toFixed(1)} largest=${(m.cont.largestShare * 100).toFixed(0)}% top5=[${m.cont.top5Pct.join(',')}]%`);
    }
    return lines.join('\n');
}

// Render high-contrast equirectangular shaded-relief + hypsometric PNG for visual audit
function savePlanetAuditPng(hCube, S, outPath, mode = 'earth', seaLevel = 0.0) {
    const W = 1024, H = 512;
    const rgba = new Uint8Array(W * H * 4);
    const { sampleCubeScalar } = require('./sphere_grid.js');

    const elev = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        const lat = (0.5 - (y + 0.5) / H) * Math.PI;
        const cl = Math.cos(lat), sl = Math.sin(lat);
        for (let x = 0; x < W; x++) {
            const lon = ((x + 0.5) / W) * 2 * Math.PI - Math.PI;
            const dx = cl * Math.cos(lon), dy = sl, dz = cl * Math.sin(lon);
            elev[y * W + x] = sampleCubeScalar(hCube, S, dx, dy, dz);
        }
    }

    const clamp01 = (v) => v < 0 ? 0 : (v > 1 ? 1 : v);
    const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

    for (let y = 0; y < H; y++) {
        const ym = Math.max(0, y - 1), yp = Math.min(H - 1, y + 1);
        for (let x = 0; x < W; x++) {
            const xm = (x - 1 + W) % W, xp = (x + 1) % W;
            const h = elev[y * W + x];
            const gx = (elev[y * W + xp] - elev[y * W + xm]) * 0.5;
            const gy = (elev[yp * W + x] - elev[ym * W + x]) * 0.5;
            // Northwest hillshade lighting
            const scale = mode === 'earth' ? 0.00075 : 0.00055;
            const nx = -gx * scale, ny = -gy * scale, nz = 1.0;
            const inv = 1 / Math.hypot(nx, ny, nz);
            const shade = clamp01(0.28 + 0.85 * clamp01((-0.55 * nx + 0.55 * ny + 0.63 * nz) * inv));

            let rgb;
            if (mode === 'earth') {
                const dh = h - seaLevel;
                if (dh <= 0) {
                    const d = clamp01(-dh / 6500);
                    rgb = mix3([0.14, 0.44, 0.66], [0.02, 0.09, 0.24], Math.pow(d, 0.58));
                    // Subtle ocean bathymetry hillshade so trenches & mid-ocean ridges are clearly visible!
                    const oShade = 0.72 + 0.38 * shade;
                    rgb = [rgb[0] * oShade, rgb[1] * oShade, rgb[2] * oShade];
                } else {
                    const t = clamp01(dh / 5500);
                    if (t < 0.14) rgb = mix3([0.16, 0.44, 0.18], [0.38, 0.55, 0.24], t / 0.14);
                    else if (t < 0.42) rgb = mix3([0.38, 0.55, 0.24], [0.64, 0.52, 0.30], (t - 0.14) / 0.28);
                    else if (t < 0.76) rgb = mix3([0.64, 0.52, 0.30], [0.54, 0.44, 0.38], (t - 0.42) / 0.34);
                    else rgb = mix3([0.54, 0.44, 0.38], [0.95, 0.96, 0.99], (t - 0.76) / 0.24);
                    rgb = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
                }
            } else if (mode === 'mars') {
                const t = clamp01((h + 7000) / 17000);
                if (t < 0.35) rgb = mix3([0.24, 0.14, 0.11], [0.54, 0.28, 0.15], t / 0.35);
                else if (t < 0.72) rgb = mix3([0.54, 0.28, 0.15], [0.80, 0.48, 0.26], (t - 0.35) / 0.37);
                else rgb = mix3([0.80, 0.48, 0.26], [0.95, 0.78, 0.62], (t - 0.72) / 0.28);
                rgb = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
            } else {
                const t = clamp01((h + 7500) / 15000);
                const g = 0.15 + 0.75 * t;
                rgb = [g * shade, g * shade * 0.99, g * shade * 0.98];
            }
            const o = (y * W + x) * 4;
            rgba[o]     = Math.round(clamp01(rgb[0]) * 255);
            rgba[o + 1] = Math.round(clamp01(rgb[1]) * 255);
            rgba[o + 2] = Math.round(clamp01(rgb[2]) * 255);
            rgba[o + 3] = 255;
        }
    }
    bro.image.encodePngFile(outPath, rgba, W, H, 4);
}

// Load real Earth, Mars, Moon into 6 x S x S cube-spheres and compute reference metrics
function loadRealBaselines(grid) {
    const S = grid.S;
    const I = identitySO3();
    const earthRaw = loadEarthGlobal();
    const marsRaw = loadMarsGlobal();
    const moonRaw = loadMoonGlobal();

    const earthCube = sampleGlobalCubeMap(earthRaw, S, I);
    const marsCube = sampleGlobalCubeMap(marsRaw, S, I);
    const moonCube = sampleGlobalCubeMap(moonRaw, S, I);

    const earth = evaluatePlanet(grid, earthCube, { hasSea: true, seaLevel: 0.0, radiusKm: 6371.0 });
    const mars = evaluatePlanet(grid, marsCube, { hasSea: false, radiusKm: 3390.0 });
    const moon = evaluatePlanet(grid, moonCube, { hasSea: false, radiusKm: 1737.0 });

    return {
        earth: { cube: earthCube, metrics: earth },
        mars: { cube: marsCube, metrics: mars },
        moon: { cube: moonCube, metrics: moon },
    };
}

module.exports = {
    computeHypsometry,
    wasserstein1D,
    computeSlopeAndSeam,
    computeSpectralCascade,
    computeContinentMetrics,
    computeHemisphericDichotomy,
    evaluatePlanet,
    formatMetricsReport,
    savePlanetAuditPng,
    loadRealBaselines,
};
