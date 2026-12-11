// railcar.js — the car that comes: its body of beaten sheet, what is within
// it, its doors, its wheels, its lamps. It knows nothing of where it is going
// (service.js): it is put somewhere along the line, and goes as it is told.
import { board, join, oblong, plate, put, rod, skin, turned, wire } from "/lib/nature/made.js";
import { panel } from "/lib/nature/pictures.js";
import { lineAt, smooth, turnAt } from "/app/land.js";
import { POWER, SHINES } from "/app/matters.js";
import { blind } from "/app/signs.js";

// Its sizes (m), over the rails: half its length to where its ends begin to
// round, and how far they stand out beyond; half its width; its floor, the
// foot of its skirt, its eaves and its roof.
const LONG = 9.4, NOSE = 0.62, HALF = 1.36, FLOOR = 1.14, SKIRT = 0.76, EAVES = 2.94, ROOF = 3.58;
const SILL = 2.07, LINTEL = 2.80, DOOR = { z: 5.15, w: 1.12, y0: 1.10, y1: 2.83 }, BOGIE = 6.35, AXLE = 1.02, WHEEL = 0.43;
/** From its middle to either buffer. */
export const REACHES = LONG + NOSE + 0.5;

const full = (s) => 1 - Math.abs(s) ** 2.5;
/** Its end's face at s (-1 to 1 across it) and y: how far out it stands. */
const nose = (s, y) => LONG + NOSE * full(s) * (1 - 0.26 * smooth(SILL - 0.1, EAVES, y) - 0.10 * smooth(1.3, SKIRT, y));
const face = (s0, s1, y0, y1, n = 10, m = 6, out = 0) => skin(n, m, (u, v) => { const s = s0 + (s1 - s0) * u, y = y0 + (y1 - y0) * v; return [HALF * s, y, nose(s, y) + out]; });

/** Its windows: [middle z, width]. */
const PANES = [...[-3.65, -2.19, -0.73, 0.73, 2.19, 3.65].map((z) => [z, 1.22]), [6.55, 0.92], [-6.55, 0.92]], CAB = [8.3, 0.86];

function shell(parts) {
    const pane = ([z, w]) => oblong(w, LINTEL - SILL, 0.09, 4, [z, (SILL + LINTEL) / 2]), doors = [-1, 1].map((s) => oblong(DOOR.w, DOOR.y1 - DOOR.y0, 0.05, 3, [s * DOOR.z, (DOOR.y0 + DOOR.y1) / 2]));
    const holes = [...PANES, CAB, [-CAB[0], CAB[1]]].map(pane);
    const side = plate([oblong(2 * LONG, EAVES - SKIRT, 0, 1, [0, (EAVES + SKIRT) / 2]), ...holes, ...doors], 0.035, { ease: 0.004 });
    for (const s of [-1, 1]) {
        parts.push([side, 'livery', { at: [s * (HALF - 0.017), 0, 0], yaw: s * Math.PI / 2 }]);
        // (A bright frame to each window, and a gutter over them.)
        for (const [z, w] of [...PANES, CAB, [-CAB[0], CAB[1]]]) parts.push([plate([oblong(w + 0.035, LINTEL - SILL + 0.035, 0.10, 4), oblong(w - 0.035, LINTEL - SILL - 0.035, 0.075, 4)], 0.014, { ease: 0.003 }), 'chrome', { at: [s * (HALF + 0.004), (SILL + LINTEL) / 2, z], yaw: Math.PI / 2 }]);
        parts.push([board(0.03, 0.035, 2 * LONG, { ease: 0.008 }), 'livery', { at: [s * (HALF + 0.012), EAVES - 0.01, 0] }]);
        parts.push([board(0.09, 0.05, 1.3, { ease: 0.01 }), 'under', { at: [s * (HALF - 0.02), DOOR.y0 - 0.36, DOOR.z] }], [board(0.09, 0.05, 1.3, { ease: 0.01 }), 'under', { at: [s * (HALF - 0.02), DOOR.y0 - 0.36, -DOOR.z] }]);
    }
    // Either end: what is under its two panes, over them, and between and beside them.
    const end = join(face(-1, 1, SKIRT, SILL, 22, 8), face(-1, 1, LINTEL, EAVES, 22, 2), face(-1, -0.90, SILL, LINTEL, 4, 4), face(0.90, 1, SILL, LINTEL, 4, 4), face(-0.045, 0.045, SILL, LINTEL, 2, 4));
    const within = skin(16, 6, (u, v) => { const s = 1 - 2 * u, y = FLOOR + (SILL - FLOOR) * v; return [HALF * s * 0.97, y, nose(s, y) - 0.05]; });
    const roof = skin(26, 60, (u, v) => {
        // (Over its ends the roof comes down to meet the face of them.)
        const z0 = (v * 2 - 1) * (LONG + 1), s = Math.cos(Math.PI * u), w = Math.max(0, Math.abs(z0) - (LONG - 0.75)) / 1.75, far = nose(s, EAVES);
        const z = Math.abs(z0) <= LONG - 0.75 ? z0 : Math.sign(z0) * (LONG - 0.75 + (far - LONG + 0.75) * w);
        return [(HALF + 0.012) * s, EAVES + (ROOF - EAVES) * Math.sin(Math.PI * u) ** 0.8 * Math.sqrt(Math.max(0, 1 - w ** 2.4)), z];
    });
    parts.push([roof, 'carRoof', {}]);
    for (const yaw of [0, Math.PI]) {
        parts.push([end, 'livery', { yaw }], [within, 'lining', { yaw }]);
        const on = (shape, of, at, turn = {}) => parts.push([put(shape, at, turn), of, { yaw, own: turn.own }]);
        // Buffers, the hook and the hoses, a lamp iron, the wipers' arms.
        for (const s of [-1, 1]) {
            on(turned([[0.11, 0], [0.11, 0.18], [0.075, 0.2], [0.075, 0.42], [0.20, 0.44], [0.215, 0.47], [0.12, 0.485], [0, 0.49]], 24), 'under', [s * 0.86, 1.02, LONG + 0.12], { tilt: Math.PI / 2 });
            on(turned([[0.125, -0.02], [0.135, 0.02], [0.125, 0.035], [0.10, 0.02]], 28), 'chrome', [s * 0.90, 1.50, nose(0.66, 1.5) - 0.01], { tilt: Math.PI / 2 - 0.0, yaw: s * 0.24 });
            on(turned([[0.066, -0.02], [0.072, 0.02], [0.064, 0.03], [0.05, 0.02]], 22), 'chrome', [s * 0.62, 1.50, nose(0.456, 1.5) - 0.01], { tilt: Math.PI / 2, yaw: s * 0.10 });
        }
        on(board(2.2, 0.26, 0.10, { ease: 0.02 }), 'red', [0, 1.0, LONG + 0.40]);
        on(board(0.10, 0.10, 0.5, { ease: 0.02 }), 'iron', [0, 0.95, LONG + 0.6]);
        on(wire([[0.3, 0.95, LONG + 0.45], [0.3, 0.8, LONG + 0.62], [0.33, 0.55, LONG + 0.6], [0.36, 0.42, LONG + 0.5]], 0.018, 8), 'black', [0, 0, 0]);
        on(board(1.06, 0.25, 0.09, { ease: 0.014 }), 'black', [0, (LINTEL + EAVES) / 2 + 0.01, nose(0, 2.87) + 0.01]);
        // (The snow plough's board under it all.)
        on(board(2.0, 0.26, 0.03, { ease: 0.006 }), 'under', [0, 0.36, LONG + 0.2], { tilt: 0.2 });
    }
    // On its roof: vents, and the pipes the engine blows out of.
    for (const z of [-5.6, -3.2, -0.8, 1.6, 4.0, 6.4]) parts.push([turned([[0.13, 0], [0.13, 0.05], [0.19, 0.06], [0.20, 0.09], [0.12, 0.135], [0, 0.14]], 20), 'carRoof', { at: [0, ROOF - 0.01, z] }]);
    for (const s of [-1, 1]) parts.push([turned([[0.05, 0], [0.05, 0.22], [0.042, 0.22], [0.042, 0.05]], 16), 'iron', { at: [s * 0.55, ROOF - 0.10, 7.4] }]);
}

function underneath(parts) {
    parts.push([board(1.2, 0.34, 2 * LONG - 0.3, { ease: 0.02 }), 'under', { at: [0, FLOOR - 0.26, 0] }]);
    for (const [x, z, w, h, d] of [[-0.75, -2.1, 0.9, 0.55, 1.7], [0.75, -2.6, 0.85, 0.5, 1.1], [0.72, -0.6, 0.9, 0.42, 1.9], [-0.7, 0.5, 0.9, 0.62, 1.5], [0.72, 2.2, 0.9, 0.55, 1.6], [-0.75, 2.7, 0.8, 0.45, 1.2]]) parts.push([board(w, h, d, { ease: 0.03 }), 'under', { at: [x, FLOOR - 0.30 - h / 2, z] }]);
    for (const z of [-3.9, 3.9]) parts.push([put(rod(0.17, 1.2, 18), [-0.6, 0, 0], { roll: -Math.PI / 2 }), 'under', { at: [0, 0.62, z] }]);
    for (const z of [-BOGIE, BOGIE]) {
        for (const s of [-1, 1]) {
            parts.push([plate([[[-1.45, 0.42], [-1.32, 0.60], [-0.45, 0.60], [-0.35, 0.74], [0.35, 0.74], [0.45, 0.60], [1.32, 0.60], [1.45, 0.42], [1.3, 0.30], [0.75, 0.33], [0.55, 0.46], [-0.55, 0.46], [-0.75, 0.33], [-1.3, 0.30]]], 0.09, { ease: 0.01 }), 'under', { at: [s * 1.03, 0, z], yaw: Math.PI / 2 }]);
            for (const a of [-AXLE, AXLE]) {
                parts.push([board(0.14, 0.26, 0.26, { ease: 0.03 }), 'under', { at: [s * 1.07, WHEEL, z + a] }]);
                for (const t of [-0.22, 0.22]) parts.push([wire(Array.from({ length: 40 }, (_, i) => [0.055 * Math.cos(i * 0.9), i * 0.0052, 0.055 * Math.sin(i * 0.9)]), 0.011, 6), 'under', { at: [s * 1.06, 0.50, z + a + t] }]);
            }
        }
        parts.push([board(1.9, 0.14, 0.4, { ease: 0.02 }), 'under', { at: [0, 0.66, z] }]);
    }
}

function within(parts, lit) {
    parts.push([board(2 * HALF - 0.08, 0.05, 2 * LONG, { ease: 0.002, grain: 'z' }), 'lino', { at: [0, FLOOR - 0.025, 0] }]);
    const ceiling = skin(12, 1, (u, v) => { const s = -Math.cos(Math.PI * u); return [1.284 * s, EAVES - 0.12 + 0.36 * Math.sin(Math.PI * u) ** 0.8, (2 * v - 1) * (LONG - 0.9)]; });
    parts.push([ceiling, 'ceiling', {}]);
    for (const s of [-1, 1]) {
        const lining = plate([oblong(2 * LONG - 0.4, EAVES - 0.10 - FLOOR, 0, 1, [0, (EAVES - 0.10 + FLOOR) / 2]), ...[...PANES, CAB, [-CAB[0], CAB[1]]].map(([z, w]) => oblong(w - 0.02, LINTEL - SILL - 0.02, 0.08, 4, [z, (SILL + LINTEL) / 2])), ...[-1, 1].map((t) => oblong(DOOR.w, DOOR.y1 - DOOR.y0 - 0.06, 0.04, 3, [t * DOOR.z, (DOOR.y0 + DOOR.y1) / 2]))], 0.012, { ease: 0.002 });
        parts.push([lining, 'lining', { at: [s * (HALF - 0.065), 0, 0], yaw: s * Math.PI / 2 }]);
        // The racks over the windows.
        for (const x of [0.96, 1.12, 1.26]) parts.push([put(rod(0.010, 8.6, 8), [0, 0, 0], { tilt: Math.PI / 2 }), 'chrome', { at: [s * x, 2.74 - 0.05 * (x - 0.96), -4.3] }]);
        // Seats, two by two, half of them facing each way.
        for (let k = 0; k < 10; k++) {
            const z = -3.98 + 0.885 * k, dir = k < 5 ? 1 : -1, x = s * 0.82, seat = (shape, of, at, turn = {}) => parts.push([put(shape, at, turn), of, { at: [x, FLOOR, z], yaw: dir > 0 ? 0 : Math.PI }]);
            seat(board(0.94, 0.13, 0.46, { ease: 0.05 }), 'moquette', [0, 0.42, 0.06], { tilt: -0.06 });
            seat(board(0.94, 0.62, 0.11, { ease: 0.05, grain: 'x' }), 'moquette', [0, 0.78, -0.21], { tilt: -0.14 });
            seat(board(0.06, 0.34, 0.42, { ease: 0.01 }), 'under', [0, 0.18, 0.02]);
            seat(put(rod(0.013, 0.94, 8), [0.47, 0, 0], { roll: Math.PI / 2 }), 'chrome', [0, 1.10, -0.26]);
        }
        // By the doors, a screen of glass in bright rails.
        for (const z of [-4.48, 4.48]) {
            parts.push([rod(0.016, 1.75, 10), 'chrome', { at: [s * 0.36, FLOOR, z] }]);
            parts.push([board(0.95, 0.9, 0.025, { ease: 0.004 }), 'lining', { at: [s * 0.84, FLOOR + 0.46, z] }]);
        }
    }
    for (const z of [-7.35, 7.35]) {
        parts.push([plate([oblong(2 * HALF - 0.14, 1.86, 0, 1, [0, FLOOR + 0.93]), oblong(0.5, 0.62, 0.05, 4, [0, FLOOR + 1.35])], 0.03, { ease: 0.003 }), 'lining', { at: [0, 0, z] }]);
        for (const x of [-0.95, 0.95]) parts.push([board(0.5, 0.75, 0.4, { ease: 0.03 }), 'moquette', { at: [x, FLOOR + 0.4, z - Math.sign(z) * 0.25] }]);
        // The driver's desk, at either end.
        parts.push([board(2.2, 0.75, 0.42, { ease: 0.03 }), 'black', { at: [0, FLOOR + 0.5, Math.sign(z) * (LONG + 0.12)] }]);
    }
    for (let k = 0; k < 8; k++) lit.push([board(0.16, 0.05, 1.05, { ease: 0.02 }), 'light', { at: [0, EAVES + 0.20, -6.1 + 12.2 * k / 7] }]);
}

/**
 * The car: go(z, dir) puts its middle at z along the line, headed `dir` (+1
 * toward +z); doors(open) are its near side's, 0 to 1; bound('north' | 'south')
 * turns its blinds; light(v) is how far its lamps are up.
 */
export function createRailcar(scene, stuff, { lamps }) {
    const here = stuff.place([0, 0, 0]), body = [], lit = [];
    shell(body);
    underneath(body);
    within(body, lit);
    const nodes = [here.moving([0, 0, 0], body), here.moving([0, 0, 0], lit, { shadow: false })];
    // Glass.
    const pane = (z, w) => put(plate([oblong(w, LINTEL - SILL, 0.08, 4)], 0.004), [0, (SILL + LINTEL) / 2, z], { yaw: Math.PI / 2 });
    const glazed = [];
    for (const s of [-1, 1]) for (const [z, w] of [...PANES, CAB, [-CAB[0], CAB[1]]]) glazed.push(put(pane(z, w), [s * (HALF - 0.02), 0, 0]));
    for (const yaw of [0, Math.PI]) glazed.push(put(join(face(-0.90, -0.045, SILL, LINTEL, 8, 3, -0.015), face(0.045, 0.90, SILL, LINTEL, 8, 3, -0.015)), [0, 0, 0], { yaw }));
    const glass = here.glass(join(...glazed), {}, { color: [0.03, 0.04, 0.04, 0.10], roughness: 0.02 });

    // Its doors, on the platform's side and the other: leaves that start out and slide along.
    const mid = (DOOR.y0 + DOOR.y1) / 2, tall = DOOR.y1 - DOOR.y0;
    const leafOf = () => [
        [plate([oblong(DOOR.w - 0.014, tall - 0.014, 0.05, 3, [0, mid]), oblong(0.66, LINTEL - SILL, 0.09, 4, [0, (SILL + LINTEL) / 2])], 0.034, { ease: 0.004 }), 'livery', { yaw: Math.PI / 2 }],
        [plate([oblong(0.70, LINTEL - SILL + 0.035, 0.10, 4), oblong(0.63, LINTEL - SILL - 0.035, 0.075, 4)], 0.05, { ease: 0.003 }), 'chrome', { at: [0, (SILL + LINTEL) / 2, 0], yaw: Math.PI / 2 }],
        [rod(0.012, 0.34, 10), 'chrome', { at: [0.05, 1.55, 0.44] }],
    ];
    const doors = [];
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const at = [s * (HALF - 0.017), 0, t * DOOR.z], node = here.moving(at, leafOf());
        doors.push({ s, t, at, node });
        nodes.push(node);
    }

    // Wheels, on their axles.
    const wheel = turned([[0, -0.07], [0.09, -0.07], [0.10, -0.045], [0.30, -0.02], [0.36, -0.055], [WHEEL - 0.005, -0.06], [WHEEL, -0.055], [WHEEL, 0.045], [WHEEL + 0.028, 0.055], [WHEEL + 0.028, 0.075], [0.36, 0.08], [0.30, 0.02], [0.1, 0.05], [0, 0.05]], 48);
    const wheels = [];
    for (const z of [-BOGIE, BOGIE]) for (const a of [-AXLE, AXLE]) wheels.push(here.moving([0, WHEEL, z + a], [
        [wheel, 'wheel', { at: [0.765, 0, 0], roll: Math.PI / 2 }], [wheel, 'wheel', { at: [-0.765, 0, 0], roll: -Math.PI / 2 }], [put(rod(0.075, 1.5, 14), [0.75, 0, 0], { roll: Math.PI / 2 }), 'iron', {}],
    ]));
    nodes.push(...wheels);

    // Lamps at either end: white before, red behind; and its blinds.
    const ends = [1, -1].map((e) => {
        const yaw = e > 0 ? 0 : Math.PI, lens = (x, r, own) => [put(turned([[r, 0], [r * 0.6, 0.022], [0, 0.030]], 24), [x, 1.50, nose(x / HALF, 1.5) + 0.012], { tilt: Math.PI / 2, yaw: Math.sign(x) * (r > 0.1 ? 0.24 : 0.10) }), 'lit', { yaw, own }];
        const white = here.moving([0, 0, 0], [lens(-0.90, 0.118, SHINES.white), lens(0.90, 0.118, SHINES.white)], { shadow: false }), red = here.moving([0, 0, 0], [lens(-0.62, 0.06, SHINES.red), lens(0.62, 0.06, SHINES.red)], { shadow: false });
        const board_ = here.picture(panel(0.98, 0.184), BLINDS.south, { position: [0, (LINTEL + EAVES) / 2 + 0.01, e * (nose(0, 2.87) + 0.057)], roughness: 0.25, emissiveTexture: BLINDS.south, emissiveColor: [1, 0.85, 0.6], emissive: 0 });
        board_.setRotation(0, e > 0 ? 0 : 1, 0, e > 0 ? 1 : 0);
        return { e, white, red, blind: board_ };
    });
    nodes.push(...ends.flatMap(({ white, red }) => [white, red]));

    const light = (o, full, told = {}) => { const node = scene.createLight({ intensity: 0, ...o }); if (told) lamps.add(node, told); return { node, full }; };
    const inside = [-5.0, 0, 5.0].map((z) => ({ z, ...light({ type: 'point', castsShadow: true, color: [1, 0.72, 0.42], range: 9, radius: 0.12 }, 620, { air: 0.25 }) }));
    // (The two headlamps throw as one; the mist and the rain show the beam of each.)
    const beam = light({ type: 'spot', castsShadow: true, color: [1, 0.8, 0.52], range: 130, radius: 0.12, innerAngle: 0.04, outerAngle: 0.24, direction: [0, 0, 1] }, 22000, null);
    const beams = [-0.9, 0.9].map((x) => ({ x, node: lamps.add({ intensity: 0, position: [0, 0, 0], direction: [0, 0, 1], color: [1, 0.8, 0.52] }, { cone: 0.22, air: 0.2 }) }));
    // (And each has its glow about it in the wet air, from wherever it is seen.)
    const glows = [[-0.9, 1, 850], [0.9, 1, 850], [-0.62, -1, 160], [0.62, -1, 160]].map(([x, e, full]) => ({ x, e, full, node: lamps.add({ intensity: 0, position: [0, 0, 0], color: e > 0 ? [1, 0.8, 0.52] : [1, 0.035, 0.012] }) }));
    const tail = light({ type: 'point', castsShadow: false, color: [1, 0.035, 0.012], range: 14, radius: 0.3 }, 60, null);

    let up = 0, turnedBy = 0, at = 0, way = 1, open = [0, 0], shownTo = null;
    const all = [...nodes, glass, ...ends.map((e) => e.blind)], car = {
        all, nodes, inside, beam, tail, doors, glass, group: here.group, roof: { box: [0, 0, 0, 0], y: ROOF - 0.1 },
        get z() { return at; }, get way() { return way; },
        get visible() { return here.group.visible; },
        set visible(v) {
            here.group.visible = v;
            for (const n of all) n.visible = v;
            if (!v) { for (const l of [...inside, beam, tail, ...beams, ...glows]) l.node.intensity = 0; car.roof.box = [0, -1e6, 0, -1e6]; } else car.light(up);
        },
        bound(to) {
            if (to === shownTo) return;
            shownTo = to;
            for (const { blind: b } of ends) { b.texture = BLINDS[to]; b.emissiveTexture = BLINDS[to]; }
        },
        light(v) {
            up = v;
            for (const n of nodes) n.setShaderUniform('inside', v);
            for (const { e, white, red, blind: b } of ends) {
                white.setShaderUniform('glow', e === way ? 0.35 + 0.95 * v : 0);
                red.setShaderUniform('glow', e === way ? 0 : 0.9);
                b.emissive = 90 * v;
            }
            if (!here.group.visible) return;
            for (const l of [...inside, beam, tail, ...glows]) l.node.intensity = POWER * l.full * v;
            for (const b of beams) b.node.intensity = beam.node.intensity / 2;
        },
        /** How far its doors stand open on the `side` (+1 the platform's when it is not turned), 0 to 1. */
        open(v, side = 1) {
            if (open[side > 0 ? 1 : 0] === v) return;
            open[side > 0 ? 1 : 0] = v;
            const out = 0.072 * smooth(0, 0.22, v), along = (DOOR.w - 0.02) * smooth(0.12, 1, v);
            for (const d of doors) if (d.s === side) d.node.position = [d.at[0] + side * out, 0, d.at[2] - d.t * along];
        },
        go(z, dir, dt = 0) {
            const moved = z - at;
            at = z;
            if (dir !== way) { way = dir; car.light(up); }
            const x = lineAt(z), yaw = Math.atan2(turnAt(z), 1), c = Math.cos(yaw), s = Math.sin(yaw), to = ([a, b, d]) => [x + a * c + d * s, b, z + d * c - a * s];
            here.group.position = [x, 0, z];
            here.group.setRotation(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
            if (Math.abs(moved) > 0 && Math.abs(moved) < 5) {
                turnedBy = (turnedBy + moved / WHEEL) % (2 * Math.PI);
                for (const w of wheels) w.setRotation(Math.sin(turnedBy / 2), 0, 0, Math.cos(turnedBy / 2));
            }
            // (Where its engine blows out, and which way it heads, for its smoke.)
            car.pipes = to([0, ROOF + 0.14, 7.4]);
            car.heading = [s, c];
            if (!here.group.visible) return;
            for (const l of inside) l.node.position = to([0, EAVES - 0.30, l.z]);
            beam.node.position = to([0, 1.52, way * (LONG + NOSE + 0.12)]);
            beam.node.direction = [s * way, -0.035, c * way];
            for (const b of beams) Object.assign(b.node, { position: to([b.x, 1.50, way * (nose(0.66, 1.5) + 0.04)]), direction: [s * way, -0.035, c * way] });
            for (const g of glows) g.node.position = to([g.x, 1.5, g.e * way * (nose(g.x / HALF, 1.5) + 0.10)]);
            tail.node.position = to([0, 1.1, -way * (LONG + NOSE + 1.0)]);
            // (What is under it, where the line is straight.)
            car.roof.box = [x - HALF, z - LONG - 0.5, x + HALF, z + LONG + 0.5];
        },
    };
    car.open(0);
    car.visible = false;
    return car;
}

const BLINDS = { north: blind('LARCHFORD'), south: blind('STOWE QUAY') };
