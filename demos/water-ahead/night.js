// night.js — a night that never was: the boat Tansy, 8 metres, comes home over the bar into the Sallow on a falling tide, with wind to come. Nothing here is to sail by.
const hill = (x, y, at, up, across, along, turn = 0) => { const a = turn * Math.PI / 180, dx = x - at[0], dy = y - at[1], u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return up * Math.exp(-((u / across) ** 2) - (v / along) ** 2); }, step = (v, a, b) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const chaos = (x, y) => 0.32 * Math.sin(x / 210 + 1.7 * Math.sin(y / 340)) + 0.24 * Math.sin(y / 170 + 2 * Math.sin(x / 260 + 1));
/** The deep middle of the way in, x for a y: through the bar to the left, round the Hummock, up the river. */
const DEEP = [[-3000, 0], [1500, -100], [3000, -620], [3700, -760], [4500, -500], [5600, 250], [6700, 520], [7600, 260], [9000, 150], [12000, 150]], deepX = (y) => { let i = 1; while (i < DEEP.length - 1 && DEEP[i][0] < y) i++; const [a, b] = [DEEP[i - 1], DEEP[i]]; return a[1] + (b[1] - a[1]) * step(y, a[0], b[0]); };
export const HOME = { x: 150, y: 9000 };
/** Water at the lowest tide, metres; below zero it dries. */
export function bed(x, y) {
    const sea = 15 - 11 * step(y, -1500, 3100), off = x - deepX(y) , inside = step(y, 2900, 3700), narrow = 420 - 170 * step(y, 6000, 8500);
    let d = sea; d -= inside * 8 * step(Math.abs(off), narrow * 0.55, narrow * 1.9); d += hill(x, y, [330, 3560], 4.15, 210, 900, 4) * inside; d -= hill(x, y, [-1900, 3300], 6, 700, 420, 14) + hill(x, y, [1500, 3250], 6.5, 780, 330, -8) + hill(x, y, [330, 3720], 1.0, 420, 230); d -= 7 * step(Math.abs(off), 1300, 2300) * step(y, 3000, 5200); return d + chaos(x, y) * (0.4 + 0.6 * inside);
}
const HIGH = -4;       // high water, a little before midnight
export const tide = (t) => 2.35 + 1.75 * Math.cos((t - HIGH) / 372 * Math.PI);
export const stream = (t, x, y) => { const run = Math.sin((t - HIGH) / 372 * Math.PI), way = step(y, 1500, 3600); return [-14 * run * (1 - way), -34 * run * way]; };
/** South-west and easy, until it is not. */
export const wind = (t, x = 0, y = 0) => { const late = t - 0.0016 * y; return { kn: 12 + 9.5 * step(late, 139, 146) + 1.4 * Math.sin(t * 0.7 + y / 900) - 3 * step(y, 6500, 9000), from: 236 + 16 * step(late, 138, 150) }; };
const flashes = (every, ...on) => (s) => { const u = s % every; return on.some(([a, b]) => u >= a && u < b); };
export const LIGHTS = [
    { name: 'The Ness', x: -2700, y: 6100, high: 2.4, on: flashes(9, [0, 0.55], [1.5, 2.05]) }, { name: 'Bar', x: -1130, y: 3640, on: flashes(4, [0, 1.3]) }, { name: 'Hummock', x: 1050, y: 5150, on: flashes(3, [0.8, 1.2]) }, { name: 'Quay', x: 150, y: 9800, high: 1.8, on: () => true }, { name: '', x: 150, y: 9250, high: 0.4, on: () => true },
];
export const LAND = [-2600, -600, 2600, 9400], BOAT = { draws: 1.45, speed: 172, spare: 0.7 }, START = { x: 60, y: -350, heading: 8, t: 118 };
