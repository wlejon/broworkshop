// portraits.js — draws a picture of every kind (kinds.js) in the chamber, all on
// one sheet, pictures/kinds.jpg, and writes which is where in pictures/kinds.json:
// what the catalogue (catalogue.js) shows them by. Run again when a kind looks
// otherwise, or there is a new one; with names, only those are drawn anew.
//   BRO_SCRIPT_SETTLE_MS=2000000 bro-headless --grant files,net demos/valley demos/valley/make/portraits.js -- world [kind ...]
import { openPlace } from "/app/place.js";
import { createRooms } from "/app/rooms.js";
import { openChamber } from "/app/world/chamber.js";
import { GROUPS, KINDS, moduleOf } from "/app/make/kinds.js";
import { made } from "/app/tests/worlds.js";
import { CANAL } from "/app/world/range.js";

const fs = require('fs'), CELL = [192, 144], ACROSS = 10, FINE = 2, FOV = 30, soon = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = `${bro.app.dir}/pictures`, kinds = Object.values(GROUPS).flat(), wanted = scriptArgs.filter((a) => kinds.includes(a));
const a = made(null, 30000), b = made(null, 30000), valley = await openPlace({ store: a.store, now: () => a.clock.ms }), rooms = createRooms(valley, () => openChamber({ store: b.store, now: () => b.clock.ms, patience: 30000 }));
const c = await rooms.go(), { scene, canvas } = c, [w, h] = CELL.map((v) => v * FINE);
Object.assign(canvas.style, { width: `${w}px`, height: `${h}px` });
Object.assign(canvas, { width: w, height: h });
const go = async (s) => { for (let t = 0; t < s - 1e-6; t += 1 / 30) { b.clock.ms += 1000 / 30; runFrames(1, { stepMs: 1000 / 30 }); await soon(1); } };

const sheet = new Uint8Array(CELL[0] * ACROSS * CELL[1] * Math.ceil(kinds.length / ACROSS) * 4).fill(255), wide = CELL[0] * ACROSS;
// (Those not drawn anew are as they were, wherever they are now to be.)
const was = wanted.length ? JSON.parse(fs.readFileSync(`${dir}/kinds.json`, 'utf8')) : null, old = was && bro.image.decodeOriented(`${dir}/kinds.jpg`);
/** What is too long to be seen whole, shorter. */
const SMALLER = { 'zip wire': { long: 9, high: 3.4 } };
const cellOf = (i) => [i % ACROSS * CELL[0], Math.floor(i / ACROSS) * CELL[1]];
for (const [i, kind] of kinds.entries()) {
    const [x0, y0] = cellOf(i), from = was ? was.kinds.indexOf(kind) : -1;
    if (was && from >= 0 && !wanted.includes(kind)) {
        const [u, v] = cellOf(from);
        for (let y = 0; y < CELL[1]; y++) for (let x = 0; x < CELL[0]; x++) for (let k = 0; k < 3; k++) sheet[4 * ((y0 + y) * wide + x0 + x) + k] = old.pixels[old.channels * ((v + y) * old.width + u + x) + k];
        continue;
    }
    const at = kind === 'bridge' ? [CANAL.x, 0] : KINDS[kind].wet ? [CANAL.x, CANAL.pool.z] : [0, 0];
    await c.host.change({ thing: 'it', put: { name: kind, text: moduleOf(kind, SMALLER[kind] ?? {}), x: at[0], z: at[1], yaw: Math.PI, does: {} } });
    await c.shown();
    const { beast } = c.host.recipes.it, box = c.things.shown.get('it').body.box, size = beast ? { x: 0.3 * beast.high, y: beast.high * (beast.upright ? 1 : 1.12), z: beast.upright ? 0.3 * beast.high : 1.1 * (beast.long ?? beast.high) + 0.6 * (beast.neck?.long ?? 0) + 0.75 * (beast.tail?.long ?? 0) } : { x: box[3] - box[0], y: box[4] - Math.max(box[1], 0), z: box[5] - box[2] };
    const mid = beast ? [0, size.y / 2, 0] : [(box[0] + box[3]) / 2, (Math.max(box[1], 0) + box[4]) / 2, (box[2] + box[5]) / 2], flat = size.y < 0.25 * Math.max(size.x, size.z);
    // From before it and to its left, near enough that it fills the picture. (It is turned about, its face to the sun.)
    // (A water mill from its other side, where its wheel is.)
    const way = beast?.upright ? [-0.3, 0.06, -0.95] : [kind === 'watermill' ? 0.72 : -0.72, flat ? 0.75 : 0.28, -0.66], l = Math.hypot(...way), [dx, dy, dz] = way.map((v) => v / l), across = Math.abs(size.x * dz) + Math.abs(size.z * dx), up = size.y + across * dy;
    const far = Math.max(up, across * CELL[1] / CELL[0]) / 2 / Math.tan(FOV * Math.PI / 360) * (KINDS[kind].wet ? 1.3 : 1.06) + 0.35 * (Math.abs(size.x * dx) + Math.abs(size.z * dz));
    const foot = c.host.world.things.it.y, aim = [at[0] - mid[0], foot + mid[1], at[1] - mid[2]], ex = aim[0] + far * dx, ez = aim[2] + far * dz;
    c.look([ex, aim[1] + far * dy - Math.max(0, c.land.landAt(ex, ez)), ez], aim, FOV);
    await go(1);
    perf.settle({ maxFrames: 60 });
    const { data } = scene.captureFrame(w, h);
    for (let y = 0; y < CELL[1]; y++) for (let x = 0; x < CELL[0]; x++) for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let j = 0; j < FINE; j++) for (let q = 0; q < FINE; q++) sum += data[4 * ((y * FINE + j) * w + x * FINE + q) + k];
        sheet[4 * ((y0 + y) * wide + x0 + x) + k] = sum / FINE ** 2;
    }
    console.log(`portraits: ${kind}, ${far.toFixed(1)} m off`);
}
fs.mkdirSync(dir, { recursive: true });
bro.image.encodeJpegFile(`${dir}/kinds.jpg`, sheet, wide, sheet.length / 4 / wide, 4, 86);
fs.writeFileSync(`${dir}/kinds.json`, JSON.stringify({ cell: CELL, across: ACROSS, kinds }));
console.log(`portraits: ${kinds.length} kinds`);
process.exit(0);
