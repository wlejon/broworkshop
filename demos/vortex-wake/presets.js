// demos/vortex-wake/presets.js — Megascale (512x256 -> effective 2048x1024) and Flume-Lab
// obstacle layouts for Vortex Wake.

function buildWindFarmObstacles() {
    const obs = [];
    // Staggered 4-row x 6-column offshore wind farm (24 monopiles across a 4.4 km x 2.2 km sea)
    const rows = 4;
    const cols = 6;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const stagger = (r % 2 === 0) ? 0.0 : 0.065;
            const cx = 0.22 + c * 0.215 + stagger;
            const cy = 0.17 + r * 0.22 + ((c % 2) * 0.025 - 0.012);
            obs.push({
                cx, cy,
                rx: 0.019, ry: 0.019,
                height: 4.8,
                kind: 'turbine',
                phase: r * 1.3 + c * 0.7,
                color: '#e2e8f0',
            });
        }
    }
    return obs;
}

function buildArchipelagoObstacles() {
    return [
        // 14 rocky islands, headlands, and sea stacks creating narrow tidal channels & colliding wakes
        { cx: 0.26, cy: 0.24, rx: 0.068, ry: 0.052, height: 2.8, kind: 'island', color: '#4c5749', lighthouse: true },
        { cx: 0.31, cy: 0.72, rx: 0.082, ry: 0.062, height: 3.3, kind: 'island', color: '#535e4f' },
        { cx: 0.44, cy: 0.47, rx: 0.048, ry: 0.042, height: 2.2, kind: 'island', color: '#5a534a' },
        { cx: 0.56, cy: 0.20, rx: 0.055, ry: 0.046, height: 2.5, kind: 'island', color: '#4f5a4a' },
        { cx: 0.62, cy: 0.80, rx: 0.072, ry: 0.052, height: 3.1, kind: 'island', color: '#4b5547', lighthouse: true },
        { cx: 0.74, cy: 0.44, rx: 0.062, ry: 0.048, height: 2.7, kind: 'island', color: '#555048' },
        { cx: 0.86, cy: 0.66, rx: 0.045, ry: 0.038, height: 2.1, kind: 'island', color: '#4e594a' },
        { cx: 0.94, cy: 0.26, rx: 0.064, ry: 0.048, height: 2.9, kind: 'island', color: '#565d50' },
        { cx: 1.08, cy: 0.54, rx: 0.054, ry: 0.044, height: 2.5, kind: 'island', color: '#524f49' },
        { cx: 1.18, cy: 0.82, rx: 0.060, ry: 0.044, height: 2.4, kind: 'island', color: '#4c5849' },
        { cx: 1.24, cy: 0.20, rx: 0.050, ry: 0.040, height: 2.2, kind: 'island', color: '#56524b' },
        { cx: 1.38, cy: 0.48, rx: 0.046, ry: 0.038, height: 2.3, kind: 'island', color: '#4d584b' },
        { cx: 1.46, cy: 0.72, rx: 0.052, ry: 0.040, height: 2.6, kind: 'island', color: '#55594e' },
        { cx: 1.56, cy: 0.30, rx: 0.044, ry: 0.036, height: 2.0, kind: 'island', color: '#5a534a' },
        // 2 autonomous cruising cargo vessels ploughing through the straits
        { cx: 0.48, cy: 0.33, rx: 0.048, ry: 0.017, height: 1.6, kind: 'ship', color: '#b4483a', moving: true, speedX: 0.18, baseCy: 0.33, swayAmp: 0.035, swayFreq: 1.6 },
        { cx: 1.12, cy: 0.66, rx: 0.048, ry: 0.017, height: 1.6, kind: 'ship', color: '#1d5b8c', moving: true, speedX: -0.15, baseCy: 0.66, swayAmp: 0.030, swayFreq: 1.9 },
    ];
}

function buildCoastalWorldObstacles() {
    return [
        // Twin suspension bridge foundation piers at strait entrance (x = -15.6, z = +/-5.28)
        { cx: 0.35, cy: 0.28, rx: 0.032, ry: 0.032, height: 2.2, kind: 'pier', color: '#8e98a4' },
        { cx: 0.35, cy: 0.72, rx: 0.032, ry: 0.032, height: 2.2, kind: 'pier', color: '#8e98a4' },
        // Sculpted rocky strait islands & headland lighthouses
        { cx: 0.62, cy: 0.30, rx: 0.064, ry: 0.048, height: 3.0, kind: 'island', color: '#4c5749', lighthouse: true },
        { cx: 0.74, cy: 0.74, rx: 0.072, ry: 0.052, height: 3.4, kind: 'island', color: '#535e4f' },
        { cx: 0.94, cy: 0.46, rx: 0.052, ry: 0.042, height: 2.6, kind: 'island', color: '#58534a' },
        { cx: 1.12, cy: 0.24, rx: 0.056, ry: 0.044, height: 2.9, kind: 'island', color: '#4f5a4a', lighthouse: true },
        { cx: 1.26, cy: 0.78, rx: 0.058, ry: 0.044, height: 2.7, kind: 'island', color: '#52594e' },
        { cx: 1.48, cy: 0.42, rx: 0.048, ry: 0.038, height: 2.5, kind: 'island', color: '#5a534a' },
        // Offshore wind turbines lining the outer eastern shoal
        { cx: 1.24, cy: 0.56, rx: 0.019, ry: 0.019, height: 4.8, kind: 'turbine', phase: 0.4, color: '#e2e8f0' },
        { cx: 1.38, cy: 0.22, rx: 0.019, ry: 0.019, height: 4.8, kind: 'turbine', phase: 1.2, color: '#e2e8f0' },
        { cx: 1.44, cy: 0.66, rx: 0.019, ry: 0.019, height: 4.8, kind: 'turbine', phase: 2.1, color: '#e2e8f0' },
        { cx: 1.60, cy: 0.28, rx: 0.019, ry: 0.019, height: 4.8, kind: 'turbine', phase: 3.0, color: '#e2e8f0' },
        { cx: 1.64, cy: 0.56, rx: 0.019, ry: 0.019, height: 4.8, kind: 'turbine', phase: 3.8, color: '#e2e8f0' },
        { cx: 1.68, cy: 0.78, rx: 0.019, ry: 0.019, height: 4.8, kind: 'turbine', phase: 4.6, color: '#e2e8f0' },
        // 3 autonomous cruising cargo vessels & ferries weaving wakes through the coastal strait
        { cx: 0.52, cy: 0.52, rx: 0.048, ry: 0.017, height: 1.6, kind: 'ship', color: '#b4483a', moving: true, speedX: 0.16, baseCy: 0.52, swayAmp: 0.032, swayFreq: 1.5 },
        { cx: 1.06, cy: 0.64, rx: 0.048, ry: 0.017, height: 1.6, kind: 'ship', color: '#1d5b8c', moving: true, speedX: -0.14, baseCy: 0.64, swayAmp: 0.028, swayFreq: 1.8 },
        { cx: 1.32, cy: 0.34, rx: 0.044, ry: 0.016, height: 1.5, kind: 'ship', color: '#d97706', moving: true, speedX: 0.13, baseCy: 0.34, swayAmp: 0.024, swayFreq: 1.4 },
    ];
}

export const VORTEX_PRESETS = {
    'coastal-world': {
        name: 'Coastal Strait',
        megascale: true,
        hasBridge: true,
        inflow: 1.55,
        camera: { target: [0.5, 1.2, 0.0], dist: 43.0, yaw: 0.38, pitch: -0.38 },
        obstacles: buildCoastalWorldObstacles(),
    },
    'wind-farm': {
        name: '24-Turbine Farm',
        megascale: true,
        hasBridge: false,
        inflow: 1.55,
        camera: { target: [1.0, 0.4, 0.0], dist: 39.0, yaw: 0.32, pitch: -0.46 },
        obstacles: buildWindFarmObstacles(),
    },
    archipelago: {
        name: 'Archipelago + Ships',
        megascale: true,
        hasBridge: false,
        inflow: 1.50,
        camera: { target: [1.0, 0.4, 0.0], dist: 40.0, yaw: 0.28, pitch: -0.46 },
        obstacles: buildArchipelagoObstacles(),
    },
    'flume-lab': {
        name: 'Flume Split Lab',
        megascale: false,
        inflow: 1.40,
        camera: { target: [1.5, 0.2, 0.0], dist: 34.0, yaw: 0.28, pitch: -0.58 },
        obstacles: [
            { cx: 0.32, cy: 0.50, rx: 0.082, ry: 0.082, height: 3.4, kind: 'cylinder', color: '#c48952' },
        ],
    },
    cylinder: {
        name: 'Cylinder',
        megascale: false,
        inflow: 1.40,
        camera: { target: [1.5, 0.2, 0.0], dist: 34.0, yaw: 0.28, pitch: -0.58 },
        obstacles: [
            { cx: 0.32, cy: 0.50, rx: 0.082, ry: 0.082, height: 3.4, kind: 'cylinder', color: '#c48952' },
        ],
    },
    'twin-pier': {
        name: 'Twin Pier',
        megascale: false,
        inflow: 1.40,
        camera: { target: [1.5, 0.2, 0.0], dist: 34.0, yaw: 0.28, pitch: -0.58 },
        obstacles: [
            { cx: 0.30, cy: 0.34, rx: 0.068, ry: 0.068, height: 3.6, kind: 'cylinder', color: '#9ca8b8' },
            { cx: 0.34, cy: 0.66, rx: 0.068, ry: 0.068, height: 3.6, kind: 'cylinder', color: '#9ca8b8' },
        ],
    },
    'harbor-hull': {
        name: 'Harbor Hull',
        megascale: false,
        inflow: 1.40,
        camera: { target: [1.5, 0.2, 0.0], dist: 34.0, yaw: 0.28, pitch: -0.58 },
        obstacles: [
            { cx: 0.34, cy: 0.50, rx: 0.160, ry: 0.066, height: 2.8, kind: 'hull', color: '#b4483a' },
            { cx: 0.64, cy: 0.25, rx: 0.052, ry: 0.052, height: 3.2, kind: 'cylinder', color: '#d49a4c' },
        ],
    },
};
