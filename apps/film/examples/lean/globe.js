// globe.js — an Earth of tiles, each as high and as gold as its day is long. The sun stays
// where it is, and the axis goes round beneath it as the year does.
//
// params: `lean`, 0 upright to 1 as it is; `season`, turns since midsummer in the north;
// `near`, how far away the eye is.

import { LEAN, colourOf, daylight } from './sun.js';

const RAD = Math.PI / 180, RADIUS = 1.4, STEP = 5, SUN = unit([0.9, 0, 0.44]);
// Level, and square to the sun's way.
const SIDE = [-SUN[2], 0, SUN[0]];

function unit(v) { const l = Math.hypot(...v); return v.map((x) => x / l); }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const linear = (v) => (v / 255) ** 2.2;

// Where the tiles are: rows of them along the latitudes, as wide apart as the rows.
const TILES = [];
for (let lat = -87.5; lat < 90; lat += STEP) {
    const n = Math.max(3, Math.round(360 / STEP * Math.cos(lat * RAD)));
    for (let i = 0; i < n; i++) TILES.push([lat, (i + (Math.round((lat + 87.5) / STEP) % 2) / 2) / n * 2 * Math.PI]);
}

export function create(scene, { width, height }) {
    scene.setTemporalAA(false);
    scene.setMSAA(4);
    scene.setBounce(false);
    scene.setToneMap({ mode: 'agx' });
    scene.setExposure({ compensation: 0.35 });
    // A little of the night's blue on the side away from the sun.
    const pixels = new Float32Array(16 * 8 * 3);
    for (let i = 0; i < pixels.length; i += 3) pixels.set([0.05, 0.08, 0.17], i);
    scene.setEnvironment({ panorama: { pixels, width: 16, height: 8 }, intensity: 1, background: false });
    scene.createLight({ type: 'directional', direction: SUN.map((v) => -v), color: [1, 0.95, 0.86], intensity: 3.4, castsShadow: true });

    const half = RADIUS * STEP * RAD / 2 * 0.86, rows = new Float32Array(TILES.length * 16);
    const tiles = scene.createInstancedMesh({ mesh: Mesh.box(half, 0.05, half), instances: rows, roughness: 0.62, metallic: 0, castsShadow: true });
    scene.createMesh({ mesh: Mesh.sphere(RADIUS - 0.02, 96, 64), color: '#101a33', roughness: 0.9 });
    const rod = scene.createMesh({ mesh: Mesh.cylinder(0.014, 2.15, 24), color: '#f4f1ea', roughness: 0.4, emissive: 0.25 });

    const seek = (t, { params: { lean = 1, season = 0, near = 8.6 } }) => {
        const l = lean * LEAN * RAD, a = season * 2 * Math.PI;
        const flat = SUN.map((v, i) => v * Math.cos(a) + SIDE[i] * Math.sin(a)), up = [0, 1, 0].map((v, i) => v * Math.cos(l) + flat[i] * Math.sin(l));
        const decl = Math.asin(up.reduce((s, v, i) => s + v * SUN[i], 0)), one = unit(cross(up, [0, 0, 1])), two = cross(one, up), spin = -0.4 * t;
        TILES.forEach(([lat, lon], i) => {
            const phi = lat * RAD, c = Math.cos(lon + spin), s = Math.sin(lon + spin), hours = daylight(lat, decl);
            const out = [0, 1, 2].map((k) => Math.cos(phi) * (one[k] * c + two[k] * s) + Math.sin(phi) * up[k]);
            const east = [0, 1, 2].map((k) => two[k] * c - one[k] * s), south = cross(east, out);
            // From nearly nothing up to four times as high.
            const tall = 0.3 + hours / 8, far = RADIUS + 0.05 * tall, colour = colourOf(hours), at = i * 16;
            for (let k = 0; k < 3; k++) {
                rows[at + k * 4] = east[k];
                rows[at + k * 4 + 1] = out[k] * tall;
                rows[at + k * 4 + 2] = south[k];
                rows[at + k * 4 + 3] = out[k] * far;
                rows[at + 12 + k] = linear(colour[k]);
            }
            rows[at + 15] = 1;
        });
        tiles.setInstances(rows);
        const q = [up[2], 0, -up[0], 1 + up[1]], n = Math.hypot(...q);
        rod.rotation = q.map((v) => v / n);
        // To the right of the middle: the words stand at the left.
        scene.setCamera({ fov: 32, position: [-0.9, 0.9, near], target: [-0.9, 0, 0], near: 0.1, far: 40, aspect: width / height });
    };
    return { seek };
}
