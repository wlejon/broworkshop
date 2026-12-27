// stories.js — the places one climbs through. Each has its own
// stone and what grows on it, the light from above, the water, and what drifts in the air.
import { block, blend, clamp, ease, noise, rough, shape } from '/lib/together/forms.js';

/**
 * `stone` and `growth`: a dark and a light tone; `thick`: how much is grown over, 0 to 1.
 * `hot`: what glows in the water. `drift`: { tint, up: m/s, sway, size, many }.
 */
export const STORIES = [
    { name: 'The Drowned Cellar', stone: [[0.085, 0.085, 0.085], [0.245, 0.225, 0.19]], growth: [[0.05, 0.1, 0.025], [0.14, 0.2, 0.05]], thick: 0.5, moon: [0.55, 0.78, 1], bright: 3, sky: [1, 1, 1], depth: [0.006, 0.022, 0.026], hot: [0, 0, 0], haze: 0.0065, lamp: [1, 0.66, 0.34], drift: { tint: [0.5, 0.7, 0.8], up: -0.1, sway: 0.5, size: 0.18, many: 40 } },
    { name: 'The Kilns', stone: [[0.045, 0.036, 0.034], [0.15, 0.105, 0.088]], growth: [[0.16, 0.035, 0.01], [0.36, 0.1, 0.025]], thick: 0.4, moon: [1, 0.5, 0.26], bright: 2.2, sky: [1.5, 0.6, 0.3], depth: [0.02, 0.006, 0.003], hot: [3.2, 0.75, 0.1], haze: 0.009, lamp: [1, 0.6, 0.3], drift: { tint: [1, 0.36, 0.06], up: 0.9, sway: 0.6, size: 0.24, many: 110 } },
    { name: 'The Frost Gallery', rim: [0.02, 0.12, 0.6], stone: [[0.12, 0.16, 0.2], [0.3, 0.38, 0.45]], growth: [[0.36, 0.43, 0.5], [0.58, 0.66, 0.73]], thick: 0.62, moon: [0.62, 0.85, 1], bright: 3.6, sky: [0.9, 1.4, 1.8], depth: [0.03, 0.09, 0.12], hot: [0, 0, 0], haze: 0.008, lamp: [1, 0.74, 0.48], drift: { tint: [0.85, 0.95, 1], up: -0.55, sway: 0.7, size: 0.27, many: 150 } },
    { name: 'The Hanging Garden', stone: [[0.13, 0.105, 0.07], [0.34, 0.28, 0.18]], growth: [[0.035, 0.085, 0.02], [0.1, 0.19, 0.045]], thick: 0.62, moon: [0.9, 1, 0.55], bright: 3.6, sky: [0.9, 1.5, 0.7], depth: [0.012, 0.05, 0.022], hot: [0, 0, 0], haze: 0.0075, lamp: [1, 0.78, 0.42], drift: { tint: [1, 0.5, 0.62], up: -0.3, sway: 1.3, size: 0.27, many: 80 } },
    { name: 'The Violet Deep', stone: [[0.055, 0.045, 0.08], [0.17, 0.145, 0.23]], growth: [[0.015, 0.08, 0.1], [0.04, 0.22, 0.25]], thick: 0.4, moon: [0.72, 0.5, 1], bright: 3.4, sky: [1.1, 0.7, 1.9], depth: [0.02, 0.008, 0.04], hot: [0.12, 0.6, 0.75], haze: 0.009, lamp: [1, 0.66, 0.5], drift: { tint: [0.35, 1, 0.95], up: 0.18, sway: 1, size: 0.24, many: 90 } },
    { name: 'The Salt Halls', rim: [0.02, 0.12, 0.6], stone: [[0.32, 0.27, 0.25], [0.66, 0.58, 0.53]], growth: [[0.5, 0.25, 0.23], [0.72, 0.42, 0.36]], thick: 0.35, moon: [1, 0.86, 0.78], bright: 2.6, sky: [1.5, 1.2, 1.1], depth: [0.015, 0.11, 0.115], hot: [0, 0, 0], haze: 0.006, lamp: [1, 0.72, 0.46], drift: { tint: [1, 0.9, 0.85], up: 0.05, sway: 0.4, size: 0.15, many: 60 } },
    { name: 'The Copper Works', stone: [[0.1, 0.055, 0.035], [0.29, 0.165, 0.1]], growth: [[0.035, 0.11, 0.09], [0.1, 0.24, 0.2]], thick: 0.55, moon: [0.6, 1, 0.86], bright: 2.8, sky: [0.8, 1.3, 1.1], depth: [0.008, 0.05, 0.036], hot: [0.02, 0.3, 0.15], haze: 0.0085, lamp: [1, 0.68, 0.32], drift: { tint: [0.4, 1, 0.65], up: 0.35, sway: 0.5, size: 0.18, many: 60 } },
    { name: 'The Red Moon', stone: [[0.06, 0.05, 0.055], [0.2, 0.165, 0.17]], growth: [[0.03, 0.02, 0.03], [0.085, 0.05, 0.07]], thick: 0.7, moon: [1, 0.42, 0.3], bright: 3.4, sky: [0.75, 0.55, 0.95], depth: [0.008, 0.01, 0.028], hot: [0, 0, 0], haze: 0.01, lamp: [1, 0.68, 0.42], drift: { tint: [1, 0.12, 0.1], up: -0.2, sway: 0.9, size: 0.21, many: 70 } },
    { name: 'The Storm Loft', stone: [[0.05, 0.065, 0.09], [0.17, 0.2, 0.26]], growth: [[0.07, 0.1, 0.09], [0.19, 0.25, 0.21]], thick: 0.45, moon: [0.6, 0.75, 1], bright: 3.2, sky: [0.8, 1, 1.5], depth: [0.008, 0.02, 0.04], hot: [0, 0, 0], haze: 0.011, lamp: [1, 0.7, 0.4], drift: { tint: [0.5, 0.7, 1], up: -7, sway: 0.1, size: 0.13, many: 150 } },
    { name: 'The Crown', rim: [0.02, 0.12, 0.6], stone: [[0.36, 0.32, 0.25], [0.72, 0.65, 0.52]], growth: [[0.45, 0.24, 0.04], [0.85, 0.52, 0.12]], thick: 0.5, moon: [1, 0.82, 0.52], bright: 4, sky: [2, 1.6, 1.1], depth: [0.05, 0.045, 0.07], hot: [0.5, 0.3, 0.07], haze: 0.007, lamp: [1, 0.76, 0.42], drift: { tint: [1, 0.75, 0.25], up: 0.22, sway: 0.8, size: 0.21, many: 110 } },
];
/** Every three floors one comes into another of them, and each great keeper has one to itself. */
export const storyOf = (floor) => (Math.floor((floor - 1) / 10) * 4 + Math.floor((floor - 1) % 10 / 3)) % 10;

const LANE = 1.56, ROW = 1.24;
/** Three slabs of the stair and three stones of the wall, as this story has them. */
export function stones(story) {
    const { stone, growth, thick } = STORIES[story], from = 0.98 - thick * 0.76;
    const one = (seed, h, r) => shape((x, y, z) => block(x, y, z, [0, 0, 0], h, r), { relief: (x, y, z) => 0.035 * rough(x * 3 + seed, y * 3, z * 3) + 0.012 * noise(x * 12, y * 12 + seed, z * 12), from: h.map((v) => -v - 0.08), to: h.map((v) => v + 0.08), cell: 0.055,
        paint: ([x, y, z], n) => { const g = clamp(0.5 + 0.6 * rough(x * 2 + seed, y * 2, z * 2)); return blend(blend(stone[0], stone[1], g), blend(growth[0], growth[1], g), ease(from, from + 0.12, rough(x * 1.6 + seed * 3, y, z * 1.6) + 0.3 * noise(x * 14, y * 14, z * 14) + 0.4 * n[1])); } });
    return { slabs: [1, 2, 3].map((s) => one(s * 9, [LANE / 2 - 0.035, 0.3, ROW / 2 - 0.02], 0.07)), bricks: [4, 5, 6].map((s) => one(s * 7, [0.78, 0.36, 0.42], 0.09)) };
}
