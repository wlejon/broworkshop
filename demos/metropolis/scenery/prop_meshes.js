// The street furniture's shapes (scenery/street_props.js stands them): a
// street lamp, a signal pole with its mast arm, a fire hydrant, a litter bin,
// a bench, a bus shelter, a street-name sign, a stop sign, a bollard, a
// shop's awning and a café's table (their frames their building's), and a
// bicycle, a parking meter, a fire escape's floor, a window's air
// conditioner, a window box, a plaza's planter, a shop's sandwich board, a
// corner's mail and newspaper boxes, a pile of rubbish bags, and a yard's
// dumpster and pallets. Each
// is built in its own frame: y up from the ground (0), its pole at the
// origin, +x across the sidewalk toward the road, +z along the road. Every
// vertex carries its part's colour and in its uv the part's material
// (shaders/street_props.bk): uv.x the code below, uv.y the roughness.

// Materials (uv.x): what the shader does with the part beyond its colour.
export const MAT = {
    paint: 0,    // a painted or plastic surface
    metal: 1,    // galvanized steel, cast aluminium
    lamp: 2,     // a street lamp's lens: lit at night
    red: 3, amber: 4, green: 5,   // a signal's lenses: lit by the cycle
    ped: 6,      // a pedestrian signal's face: a hand or a walking figure
    glass: 8,    // a shelter's panes
    ad: 9,       // a shelter's lit poster
    sign: 10,    // a street-name blade along the road
    sign2: 11,   // the blade along the cross street (turned to it by the instance)
    stop: 12,    // a stop sign's face
    bus: 13,     // a bus stop's flag
    awning: 14,  // a shop's awning's canvas (14, 15: the instance stretches it to its bay)
    awningFrame: 15,
    bike: 16,    // a bicycle's frame (its paint by the instance's seed)
    escape: 17, escapeStair: 18,   // a fire escape's platform and rails, and its stair (a floor high)
    windowUnit: 19,   // a window air conditioner (hung at its sill)
};

// Where the lit parts are, in the shapes' frames (the shader draws their faces' patterns there).
export const LAMP_H = 8;          // a street lamp's lens over the ground (ground_mesh.bk LAMP_H)
export const LAMP_ARM = 1.8;      // and out from its pole toward the road
export const PED_Y = 2.9;         // a signal pole's pedestrian heads
export const STOP_Y = 2.2;        // a stop sign's face's centre
export const BLADE_Y = [2.75, 2.95];   // the street-name blades
export const FLAG = [0.45, 2.55]; // the bus-stop flag's centre (x, y)

const m = (c, code, r) => ({ c, code, r });
const GALV = m([0.46, 0.47, 0.48], MAT.metal, 0.45);
const ALU = m([0.58, 0.59, 0.6], MAT.metal, 0.5);
const BLACK = m([0.022, 0.023, 0.024], MAT.paint, 0.45);
const YELLOW = m([0.6, 0.45, 0.03], MAT.paint, 0.5);
const LENS = m([0.55, 0.55, 0.52], MAT.lamp, 0.2);

class Shape {
    constructor() { this.P = []; this.N = []; this.C = []; this.U = []; this.I = []; }
    v(p, n, mt) {
        this.P.push(p[0], p[1], p[2]);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.N.push(n[0] / l, n[1] / l, n[2] / l);
        this.C.push(mt.c[0], mt.c[1], mt.c[2], 1);
        this.U.push(mt.code, mt.r);
        return this.P.length / 3 - 1;
    }
    mesh() {
        return new bro.mesh.Mesh({
            positions: new Float32Array(this.P), normals: new Float32Array(this.N),
            uvs: new Float32Array(this.U), colors: new Float32Array(this.C), indices: new Uint32Array(this.I),
        });
    }
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** A tube along `pts` of radius `rad[k]` at each, `segs` round, capped at its ends. */
function tube(sh, pts, rad, segs, mt, caps = [true, true]) {
    const n = pts.length, rings = [];
    let U = null;
    for (let k = 0; k < n; k++) {
        const T = norm(sub(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)]));
        if (!U) U = norm(cross(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        else U = norm(sub(U, mul(T, dot(U, T))));
        const V = cross(T, U), ring = [];
        for (let j = 0; j < segs; j++) {
            const a = (j / segs) * 2 * Math.PI, d = add(mul(U, Math.cos(a)), mul(V, Math.sin(a)));
            ring.push(sh.v(add(pts[k], mul(d, rad[k])), d, mt));
        }
        rings.push({ ring, T, U, V });
    }
    for (let k = 0; k + 1 < n; k++) {
        const A = rings[k].ring, B = rings[k + 1].ring;
        for (let j = 0; j < segs; j++) {
            const j1 = (j + 1) % segs;
            sh.I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]);
        }
    }
    for (const [end, k] of [[1, n - 1], [0, 0]]) {
        if (!caps[end]) continue;
        const { T, U, V } = rings[k], nn = end ? T : mul(T, -1);
        const c = sh.v(pts[k], nn, mt), ids = [];
        for (let j = 0; j < segs; j++) {
            const a = (j / segs) * 2 * Math.PI;
            ids.push(sh.v(add(pts[k], mul(add(mul(U, Math.cos(a)), mul(V, Math.sin(a))), rad[k])), nn, mt));
        }
        for (let j = 0; j < segs; j++) {
            const j1 = (j + 1) % segs;
            if (end) sh.I.push(c, ids[j], ids[j1]); else sh.I.push(c, ids[j1], ids[j]);
        }
    }
}

/** A box about `c` of half extents `h` along the axes X, Y, Z (default the frame's). */
function box(sh, c, h, mt, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]) {
    const faces = [[X, Y, Z, 0, 1, 2], [mul(X, -1), Z, Y, 0, 2, 1], [Y, Z, X, 1, 2, 0], [mul(Y, -1), X, Z, 1, 0, 2], [Z, X, Y, 2, 0, 1], [mul(Z, -1), Y, X, 2, 1, 0]];
    for (const [n, a, b, in_, ia, ib] of faces) {
        const o = add(c, mul(n, h[in_]));
        const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => sh.v(add(o, add(mul(a, s * h[ia]), mul(b, t * h[ib]))), n, mt));
        sh.I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
}

/** An ellipsoid about `c` of radii `r`, from latitude th0 to th1 (0 the top, PI the bottom), a flat lid closing an open end. */
function ellipsoid(sh, c, r, segs, rings, th0, th1, mt, lid = null) {
    const grid = [];
    for (let i = 0; i <= rings; i++) {
        const th = th0 + (th1 - th0) * (i / rings), row = [];
        for (let j = 0; j < segs; j++) {
            const a = (j / segs) * 2 * Math.PI, u = [Math.sin(th) * Math.cos(a), Math.cos(th), Math.sin(th) * Math.sin(a)];
            row.push(sh.v(add(c, [u[0] * r[0], u[1] * r[1], u[2] * r[2]]), [u[0] / r[0], u[1] / r[1], u[2] / r[2]], mt));
        }
        grid.push(row);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs, A = grid[i], B = grid[i + 1];
        sh.I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]);
    }
    if (lid && th1 < Math.PI - 1e-3) {
        const y = c[1] + Math.cos(th1) * r[1], rs = Math.sin(th1), cc = sh.v([c[0], y, c[2]], [0, -1, 0], lid), ids = [];
        for (let j = 0; j < segs; j++) {
            const a = (j / segs) * 2 * Math.PI;
            ids.push(sh.v([c[0] + rs * Math.cos(a) * r[0] * 0.98, y, c[2] + rs * Math.sin(a) * r[2] * 0.98], [0, -1, 0], lid));
        }
        for (let j = 0; j < segs; j++) sh.I.push(cc, ids[(j + 1) % segs], ids[j]);
    }
}

/** A flat polygon of `segs` sides about `c`, facing `n`, of radii ru along U and rv across. */
function disc(sh, c, n, U, ru, rv, segs, mt, turn = 0) {
    const V = cross(n, U), cc = sh.v(c, n, mt), ids = [];
    for (let j = 0; j < segs; j++) {
        const a = turn + (j / segs) * 2 * Math.PI;
        ids.push(sh.v(add(c, add(mul(U, Math.cos(a) * ru), mul(V, Math.sin(a) * rv))), n, mt));
    }
    for (let j = 0; j < segs; j++) sh.I.push(cc, ids[j], ids[(j + 1) % segs]);
}

/** A cobra-head luminaire hung at `c` (its lens's centre), its body along +x. */
function luminaire(sh, c, len = 0.82) {
    ellipsoid(sh, [c[0], c[1] + 0.02, c[2]], [len / 2, 0.13, 0.2], 12, 5, 0, Math.PI / 2, ALU, ALU);
    disc(sh, [c[0] + 0.03, c[1] + 0.005, c[2]], [0, -1, 0], [1, 0, 0], len * 0.36, 0.15, 12, LENS);
}

/** A street lamp: a tapered galvanized pole, its davit arm out over the road, the luminaire at LAMP_H. */
export function lampMesh() {
    const sh = new Shape();
    tube(sh, [[0, -0.3, 0], [0, 0.55, 0]], [0.15, 0.13], 10, GALV, [true, false]);
    tube(sh, [[0, 0.5, 0], [0, LAMP_H - 0.55, 0]], [0.105, 0.062], 10, GALV, [false, true]);
    const arm = [[0, LAMP_H - 0.9, 0], [0, LAMP_H - 0.55, 0], [0.12, LAMP_H - 0.22, 0], [0.45, LAMP_H - 0.02, 0], [1.0, LAMP_H + 0.08, 0], [LAMP_ARM - 0.35, LAMP_H + 0.08, 0]];
    tube(sh, arm, arm.map((_, k) => 0.055 - 0.004 * k), 8, GALV);
    luminaire(sh, [LAMP_ARM, LAMP_H, 0]);
    return sh.mesh();
}

/** A three-lens signal head hung from `top`, its lenses facing -z, a black backplate with a yellow border. */
function signalHead(sh, top) {
    const c = [top[0], top[1] - 0.55, top[2]];
    box(sh, [c[0], top[1] + 0.1, c[2]], [0.04, 0.1, 0.04], BLACK);
    box(sh, c, [0.18, 0.52, 0.13], BLACK);
    box(sh, [c[0], c[1], c[2] + 0.15], [0.32, 0.66, 0.012], BLACK);
    box(sh, [c[0], c[1], c[2] + 0.17], [0.35, 0.69, 0.006], YELLOW);
    const lenses = [[0.34, m([0.09, 0.012, 0.01], MAT.red, 0.12)], [0, m([0.09, 0.05, 0.005], MAT.amber, 0.12)], [-0.34, m([0.01, 0.07, 0.045], MAT.green, 0.12)]];
    for (const [dy, mt] of lenses) {
        disc(sh, [c[0], c[1] + dy, c[2] - 0.135], [0, 0, -1], [1, 0, 0], 0.12, 0.12, 12, mt);
        // The visor over it, open below.
        box(sh, [c[0], c[1] + dy + 0.135, c[2] - 0.24], [0.15, 0.008, 0.11], BLACK);
        box(sh, [c[0] - 0.145, c[1] + dy + 0.05, c[2] - 0.24], [0.006, 0.09, 0.11], BLACK);
        box(sh, [c[0] + 0.145, c[1] + dy + 0.05, c[2] - 0.24], [0.006, 0.09, 0.11], BLACK);
    }
}

/**
 * A signal pole at a junction's corner: its mast arm `reach` m out over the
 * road at 6.4 m, a head hung at each of `heads` (m out along it), a
 * luminaire on its top and two pedestrian heads facing the crossings.
 */
export function signalMesh(reach, heads) {
    const sh = new Shape();
    tube(sh, [[0, -0.3, 0], [0, 0.6, 0]], [0.24, 0.21], 12, GALV, [true, false]);
    tube(sh, [[0, 0.55, 0], [0, 8.4, 0]], [0.18, 0.11], 12, GALV);
    const yArm = 6.4;
    tube(sh, [[0, yArm, 0], [reach * 0.5, yArm + 0.12, 0], [reach, yArm + 0.2, 0]], [0.12, 0.09, 0.065], 10, GALV);
    // The arm's plate at the pole.
    box(sh, [0.17, yArm, 0], [0.03, 0.22, 0.2], GALV);
    for (const x of heads) signalHead(sh, [x, yArm + 0.18 * (x / reach) - 0.08, 0]);
    const arm = [[0, 8.2, 0], [0.2, 8.65, 0], [0.7, 8.95, 0], [2.0, 9.15, 0], [2.6, 9.15, 0]];
    tube(sh, arm, arm.map(() => 0.05), 8, GALV);
    luminaire(sh, [2.95, 9.07, 0]);
    // Pedestrian heads: one across the road (+x), one across the cross street (-z).
    const PED = m([0.03, 0.03, 0.03], MAT.ped, 0.3);
    box(sh, [0.36, PED_Y, 0], [0.12, 0.2, 0.2], BLACK);
    box(sh, [0.485, PED_Y, 0], [0.006, 0.16, 0.16], PED);
    box(sh, [0, PED_Y, -0.36], [0.2, 0.2, 0.12], BLACK);
    box(sh, [0, PED_Y, -0.485], [0.16, 0.16, 0.006], PED);
    // The push button.
    box(sh, [0.19, 1.1, -0.1], [0.03, 0.09, 0.06], m([0.45, 0.35, 0.02], MAT.paint, 0.4));
    return sh.mesh();
}

/** A fire hydrant: red barrel, silver bonnet and caps, its steamer outlet to the road (+x). */
export function hydrantMesh() {
    const sh = new Shape(), RED = m([0.42, 0.03, 0.018], MAT.paint, 0.4), CAP = m([0.55, 0.56, 0.56], MAT.metal, 0.4);
    tube(sh, [[0, -0.15, 0], [0, 0.07, 0]], [0.16, 0.16], 12, RED, [false, true]);
    tube(sh, [[0, 0.05, 0], [0, 0.6, 0]], [0.115, 0.11], 12, RED, [false, false]);
    box(sh, [0, 0.6, 0], [0.135, 0.025, 0.135], RED);
    ellipsoid(sh, [0, 0.62, 0], [0.12, 0.11, 0.12], 12, 4, 0, Math.PI / 2, CAP);
    tube(sh, [[0, 0.72, 0], [0, 0.78, 0]], [0.03, 0.025], 5, CAP);
    for (const s of [-1, 1]) {
        tube(sh, [[0, 0.44, 0.08 * s], [0, 0.44, 0.17 * s]], [0.045, 0.045], 8, RED, [false, false]);
        tube(sh, [[0, 0.44, 0.165 * s], [0, 0.44, 0.2 * s]], [0.05, 0.05], 8, CAP);
    }
    tube(sh, [[0.08, 0.4, 0], [0.18, 0.4, 0]], [0.07, 0.07], 10, RED, [false, false]);
    tube(sh, [[0.175, 0.4, 0], [0.22, 0.4, 0]], [0.08, 0.08], 10, CAP);
    return sh.mesh();
}

/** A litter bin: a dark green steel drum with a domed lid and a slot. */
export function binMesh() {
    const sh = new Shape(), G = m([0.03, 0.065, 0.045], MAT.paint, 0.5), LID = m([0.02, 0.045, 0.03], MAT.paint, 0.45);
    tube(sh, [[0, -0.1, 0], [0, 0.06, 0]], [0.27, 0.27], 14, BLACK, [false, true]);
    tube(sh, [[0, 0.05, 0], [0, 0.88, 0]], [0.29, 0.3], 14, G, [false, false]);
    tube(sh, [[0, 0.86, 0], [0, 0.92, 0]], [0.315, 0.315], 14, LID, [true, false]);
    ellipsoid(sh, [0, 0.92, 0], [0.31, 0.12, 0.31], 14, 4, 0, Math.PI / 2, LID);
    box(sh, [0.27, 0.97, 0], [0.04, 0.05, 0.14], BLACK);
    return sh.mesh();
}

/** A park bench 1.8 m long along z: cast-iron ends, wooden slats, its back to the road (+x). */
export function benchMesh() {
    const sh = new Shape(), WOOD = m([0.24, 0.13, 0.065], MAT.paint, 0.7);
    for (const z of [-0.78, 0.78]) {
        box(sh, [0, 0.21, z], [0.25, 0.025, 0.03], BLACK);
        box(sh, [-0.17, 0.12, z], [0.03, 0.22, 0.03], BLACK, [1, 0, 0], [0, 1, 0], [0, 0, 1]);
        box(sh, [0.17, 0.12, z], [0.03, 0.22, 0.03], BLACK);
        box(sh, [0.02, 0.42, z], [0.25, 0.025, 0.03], BLACK);
        const back = norm([0.25, 1, 0]);
        box(sh, [0.2, 0.62, z], [0.025, 0.24, 0.03], BLACK, cross(back, [0, 0, 1]), back, [0, 0, 1]);
    }
    for (const x of [-0.19, -0.07, 0.05, 0.16]) box(sh, [x, 0.46, 0], [0.05, 0.016, 0.92], WOOD);
    const back = norm([0.25, 1, 0]);
    for (const y of [0.6, 0.76]) box(sh, [0.18 + 0.25 * (y - 0.6), y, 0], [0.016, 0.06, 0.92], WOOD, cross(back, [0, 0, 1]), back, [0, 0, 1]);
    return sh.mesh();
}

/** A bus shelter 3.6 m long, open to the road (+x): posts, a roof, glass at its back and one end, a lit poster at the other, a bench, and the stop's flag. */
export function shelterMesh() {
    const sh = new Shape(), GLASS = m([0.035, 0.04, 0.045], MAT.glass, 0.05), AD = m([0.8, 0.8, 0.8], MAT.ad, 0.25);
    const D = 0.75, L = 1.8, H = 2.45;
    for (const x of [-D, D]) for (const z of [-L, L]) box(sh, [x, H / 2 - 0.1, z], [0.04, H / 2 + 0.1, 0.04], BLACK);
    box(sh, [0, H + 0.05, 0], [D + 0.2, 0.05, L + 0.15], BLACK);
    box(sh, [0, H + 0.105, 0], [D + 0.15, 0.008, L + 0.1], m([0.25, 0.26, 0.27], MAT.metal, 0.5));
    box(sh, [-D, 1.25, 0], [0.008, 1.1, L - 0.05], GLASS);
    box(sh, [-D, 0.12, 0], [0.03, 0.03, L], BLACK);
    box(sh, [-0.1, 1.25, L], [0.6, 1.1, 0.008], GLASS);
    // The poster: a light box at the other end.
    box(sh, [-0.15, 1.2, -L], [0.55, 0.9, 0.07], BLACK);
    box(sh, [-0.15, 1.2, -L], [0.5, 0.85, 0.075], AD);
    // The bench along its back.
    box(sh, [-D + 0.25, 0.45, 0], [0.18, 0.025, 1.2], m([0.3, 0.31, 0.32], MAT.metal, 0.4));
    for (const z of [-1.0, 1.0]) box(sh, [-D + 0.18, 0.22, z], [0.03, 0.22, 0.03], BLACK);
    // The stop's flag on its own pole by the curb.
    tube(sh, [[FLAG[0], -0.2, L + 0.6], [FLAG[0], 2.95, L + 0.6]], [0.035, 0.03], 8, GALV);
    box(sh, [FLAG[0], FLAG[1], L + 0.6], [0.24, 0.3, 0.012], m([0.03, 0.08, 0.35], MAT.bus, 0.35), [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    return sh.mesh();
}

/**
 * A shop's awning, in its building's frame (+z out from the wall, x along it): a canvas 1 m
 * wide (the instance stretches it to its bay's width) sloping from the wall at y 0 (the
 * instance raises it to under the fascia) 1.3 m out and 0.7 m down, a valance at its edge,
 * two arms under it.
 */
export function awningMesh() {
    const sh = new Shape(), CANVAS = m([1, 1, 1], MAT.awning, 0.9), FRAME = m([0.03, 0.03, 0.032], MAT.awningFrame, 0.5);
    const L = Math.hypot(1.3, 0.7), dir = [0, -0.7 / L, 1.3 / L], up = [0, 1.3 / L, 0.7 / L];
    box(sh, [0, -0.35, 0.65], [0.5, 0.008, L / 2], CANVAS, [1, 0, 0], up, dir);
    box(sh, [0, -0.82, 1.3 + 0.006 * L], [0.5, 0.12, 0.006], CANVAS);
    for (const x of [-0.46, 0.46]) box(sh, [x, -0.41, 0.64], [0.004, 0.012, L / 2 - 0.02], FRAME, [1, 0, 0], up, dir);
    return sh.mesh();
}

/**
 * A café's table out on the sidewalk, in its building's frame (+z out from the wall): a round
 * top on a pedestal, a bistro chair each side of it along the wall.
 */
export function cafeMesh() {
    const sh = new Shape(), TOP = m([0.7, 0.68, 0.64], MAT.paint, 0.35), SEAT = m([0.32, 0.17, 0.08], MAT.paint, 0.6);
    disc(sh, [0, 0.75, 0], [0, 1, 0], [1, 0, 0], 0.32, 0.32, 16, TOP);
    tube(sh, [[0, 0.74, 0], [0, 0.71, 0]], [0.32, 0.32], 16, TOP, [false, true]);
    tube(sh, [[0, 0.02, 0], [0, 0.71, 0]], [0.03, 0.03], 8, BLACK, [false, false]);
    tube(sh, [[0, 0, 0], [0, 0.03, 0]], [0.22, 0.2], 12, BLACK, [false, true]);
    for (const s of [-1, 1]) {
        const x = s * 0.62;
        for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
            tube(sh, [[x + a * 0.19, 0, b * 0.19], [x + a * 0.17, 0.44, b * 0.17]], [0.012, 0.012], 5, BLACK, [false, false]);
        }
        tube(sh, [[x, 0.44, 0], [x, 0.47, 0]], [0.22, 0.22], 14, SEAT, [false, true]);
        // (The back on the side away from the table.)
        const bx = x + s * 0.2;
        for (const b of [-1, 1]) tube(sh, [[bx, 0.45, b * 0.16], [bx + s * 0.04, 0.88, b * 0.14]], [0.012, 0.012], 5, BLACK, [false, false]);
        box(sh, [bx + s * 0.035, 0.8, 0], [0.012, 0.07, 0.16], SEAT, [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    }
    return sh.mesh();
}

/**
 * A bicycle left against a lamp's post: its length along x, wheels 0.68 m across, a diamond
 * frame, saddle and bars; leaning over toward +z (where the post is) by 0.2 m a metre up.
 */
export function bikeMesh() {
    const sh = new Shape(), FRAME = m([0.5, 0.5, 0.5], MAT.bike, 0.4), TYRE = m([0.02, 0.02, 0.022], MAT.paint, 0.8);
    const R = [-0.52, 0.34], F = [0.52, 0.34], BB = [-0.05, 0.28], S = [-0.2, 0.84], H = [0.36, 0.86], Hb = [0.41, 0.7];
    for (const [cx, cy] of [R, F]) {
        const ring = [];
        for (let k = 0; k <= 20; k++) { const a = (k / 20) * 2 * Math.PI; ring.push([cx + Math.cos(a) * 0.32, cy + Math.sin(a) * 0.32, 0]); }
        tube(sh, ring, ring.map(() => 0.02), 6, TYRE, [false, false]);
        tube(sh, [[cx, cy, -0.05], [cx, cy, 0.05]], [0.025, 0.025], 6, ALU);
    }
    const bar = (a, b, r = 0.016) => tube(sh, [[a[0], a[1], 0], [b[0], b[1], 0]], [r, r], 6, FRAME);
    bar(BB, S); bar(S, H); bar(BB, Hb, 0.02); bar(R, BB, 0.011); bar(R, S, 0.011); bar(Hb, F, 0.014); bar(Hb, H, 0.02);
    tube(sh, [[H[0] - 0.02, H[1], 0], [H[0] - 0.04, H[1] + 0.12, 0]], [0.013, 0.013], 6, ALU);
    tube(sh, [[H[0] - 0.04, H[1] + 0.12, -0.24], [H[0] - 0.04, H[1] + 0.12, 0.24]], [0.012, 0.012], 6, ALU);
    tube(sh, [[S[0] - 0.01, S[1], 0], [S[0] - 0.03, S[1] + 0.1, 0]], [0.012, 0.012], 6, ALU);
    box(sh, [S[0] - 0.01, S[1] + 0.12, 0], [0.12, 0.025, 0.06], m([0.03, 0.03, 0.03], MAT.paint, 0.6));
    // (Leaning on the post.)
    for (let i = 0; i < sh.P.length; i += 3) sh.P[i + 2] += sh.P[i + 1] * 0.2;
    return sh.mesh();
}

/** A street-name sign: a post with two green blades, one along the road (z) and one along x (turned to the cross street). */
export function nameSignMesh() {
    const sh = new Shape();
    tube(sh, [[0, -0.2, 0], [0, BLADE_Y[1] + 0.16, 0]], [0.035, 0.03], 8, GALV);
    box(sh, [0, BLADE_Y[0], 0], [0.012, 0.1, 0.45], m([0.012, 0.12, 0.045], MAT.sign, 0.4));
    box(sh, [0, BLADE_Y[1], 0], [0.45, 0.1, 0.012], m([0.012, 0.12, 0.045], MAT.sign2, 0.4));
    return sh.mesh();
}

/** A stop sign: a post and a red octagon facing +z. */
export function stopMesh() {
    const sh = new Shape();
    tube(sh, [[0, -0.2, -0.04], [0, STOP_Y + 0.3, -0.04]], [0.03, 0.03], 8, GALV);
    disc(sh, [0, STOP_Y, 0], [0, 0, 1], [1, 0, 0], 0.39, 0.39, 8, m([0.33, 0.012, 0.012], MAT.stop, 0.35), Math.PI / 8);
    disc(sh, [0, STOP_Y, -0.006], [0, 0, -1], [-1, 0, 0], 0.39, 0.39, 8, GALV, -Math.PI / 8);
    return sh.mesh();
}

/** A bollard: a dark steel post with a domed top and a reflective band. */
/**
 * A fire escape's floor, in the building's frame (+z out of the wall, x along it): a grated
 * platform 5.6 m long and 1.2 m out at its slab (y 0), railed round at 0.95 m, and its stair
 * from a hatch at one end down along the wall to the platform below, built a unit high (the
 * shader stretches it a floor high).
 */
export function escapeMesh() {
    const sh = new Shape(), IRON = m([0.03, 0.028, 0.027], MAT.escape, 0.55), STAIR = m([0.03, 0.028, 0.027], MAT.escapeStair, 0.55);
    const X = 2.8, Z0 = 0.05, Z1 = 1.25;
    box(sh, [0, -0.025, (Z0 + Z1) / 2], [X, 0.025, (Z1 - Z0) / 2], IRON);
    // Rails: top and mid along the front and the ends, bars between, posts at the corners.
    for (const [y, r] of [[0.95, 0.022], [0.5, 0.012]]) {
        tube(sh, [[-X, y, Z0], [-X, y, Z1], [X, y, Z1], [X, y, Z0]], [r, r, r, r], 5, IRON);
    }
    for (let x = -X; x <= X + 1e-6; x += 0.35) tube(sh, [[x, 0, Z1], [x, 0.95, Z1]], [0.01, 0.01], 4, IRON, [false, false]);
    for (const x of [-X, X]) for (const z of [Z0 + 0.4, Z0 + 0.8]) tube(sh, [[x, 0, z], [x, 0.95, z]], [0.01, 0.01], 4, IRON, [false, false]);
    // Brackets under it, back to the wall.
    for (const x of [-X + 0.3, 0, X - 0.3]) {
        const d = norm([0, 0.6, Z1 - Z0 - 0.1]);
        box(sh, [x, -0.35, (Z0 + Z1) / 2], [0.02, 0.02, 0.62], IRON, [1, 0, 0], cross(d, [1, 0, 0]), d);
    }
    // The stair: from the hatch (x 2.4) down to x -1.6 a unit below, 0.6 m wide; stringers,
    // treads, and its handrail (0.28 of the unit over its nosings: 0.9 m a floor of 3.2 m).
    const zs0 = 0.4, zs1 = 1.0, x0 = 2.4, x1 = -1.6, n = 11;
    const dir = norm([x1 - x0, -1, 0]), L = Math.hypot(x1 - x0, 1), up = cross([0, 0, 1], dir);
    for (const z of [zs0, zs1]) box(sh, [(x0 + x1) / 2, -0.5, z], [L / 2, 0.025, 0.012], STAIR, dir, up, [0, 0, 1]);
    for (let i = 1; i < n; i++) {
        const t = i / n;
        box(sh, [x0 + (x1 - x0) * t, -t, (zs0 + zs1) / 2], [0.12, 0.006, (zs1 - zs0) / 2], STAIR);
    }
    tube(sh, [[x0, 0.28, zs1], [x1, -0.72, zs1]], [0.012, 0.012], 4, STAIR);
    for (const t of [0.25, 0.5, 0.75]) tube(sh, [[x0 + (x1 - x0) * t, -t, zs1], [x0 + (x1 - x0) * t, -t + 0.28, zs1]], [0.008, 0.008], 4, STAIR, [false, false]);
    return sh.mesh();
}

/** A window air conditioner in the building's frame (+z out of the wall, y 0 its sill): its
 *  case standing 0.4 m out of the window and 0.1 m back into it, the grille on its face, a
 *  bracket under it to the wall. */
export function windowUnitMesh() {
    const sh = new Shape(), CASE = m([0.55, 0.53, 0.49], MAT.windowUnit, 0.6);
    box(sh, [0, 0.2, 0.15], [0.32, 0.2, 0.25], CASE);
    box(sh, [0, 0.2, 0.402], [0.29, 0.17, 0.003], m([0.16, 0.16, 0.15], MAT.windowUnit, 0.7));
    for (const x of [-0.24, 0.24]) {
        const d = norm([0, 0.3, 0.38]);
        box(sh, [x, -0.14, 0.18], [0.015, 0.015, 0.25], m([0.1, 0.1, 0.1], MAT.windowUnit, 0.5), [1, 0, 0], cross(d, [1, 0, 0]), d);
    }
    return sh.mesh();
}

/** A window box under a sill (y 0 the sill, +z out from the wall): a painted timber trough a
 *  metre long on two brackets, its plants spilling over it, flowering. Hung as the air
 *  conditioners are (MAT.windowUnit). */
export function windowBoxMesh() {
    const sh = new Shape(), H = MAT.windowUnit;
    box(sh, [0, -0.07, 0.17], [0.5, 0.1, 0.11], m([0.2, 0.12, 0.07], H, 0.75));
    for (const x of [-0.36, 0.36]) box(sh, [x, -0.21, 0.1], [0.015, 0.04, 0.08], m([0.05, 0.05, 0.05], H, 0.5));
    const LEAF = m([0.04, 0.09, 0.03], H, 0.8), LEAF2 = m([0.06, 0.12, 0.035], H, 0.8);
    for (let i = 0; i < 8; i++) {
        const x = -0.44 + i * 0.125, r = 0.1 + 0.04 * ((i * 5) % 3) / 2;
        ellipsoid(sh, [x, 0.05, 0.17 + 0.03 * ((i % 2) * 2 - 1)], [r, r * 1.1, 0.12], 7, 3, 0, Math.PI * 0.7, i % 2 ? LEAF : LEAF2);
    }
    // (A trailing plant over the front at each end.)
    for (const x of [-0.38, 0.3]) ellipsoid(sh, [x, -0.06, 0.28], [0.09, 0.12, 0.03], 6, 3, 0, Math.PI, LEAF);
    const BLOOM = [[0.5, 0.04, 0.05], [0.62, 0.25, 0.4], [0.7, 0.68, 0.62], [0.62, 0.45, 0.04]];
    for (let i = 0; i < 16; i++) {
        const x = -0.46 + i * 0.062, y = 0.12 + 0.06 * ((i * 7) % 3) / 2, z = 0.1 + 0.16 * ((i * 3) % 4) / 3;
        ellipsoid(sh, [x, y, z], [0.035, 0.03, 0.035], 5, 2, 0, Math.PI, m(BLOOM[(i * 3 + (i >> 2)) % 4], H, 0.6));
    }
    return sh.mesh();
}

/** A dumpster on an industrial yard: a steel skip 1.8 m long (z) and 1.2 deep, its front
 *  sloped, painted dark green, two black lids over it and the lifting pockets on its sides. */
export function dumpsterMesh() {
    const sh = new Shape(), G = m([0.04, 0.09, 0.05], MAT.paint, 0.6);
    box(sh, [0.05, 0.55, 0], [0.5, 0.45, 0.9], G);
    const d = norm([1, 0.45, 0]);
    box(sh, [-0.5, 0.6, 0], [0.08, 0.42, 0.9], G, d, cross([0, 0, 1], d), [0, 0, 1]);
    for (const z of [-0.45, 0.45]) box(sh, [0.0, 1.03, z], [0.62, 0.025, 0.43], m([0.025, 0.025, 0.027], MAT.paint, 0.75));
    for (const z of [-0.93, 0.93]) box(sh, [0.05, 0.75, z], [0.25, 0.06, 0.04], G);
    for (const [x, z] of [[0.4, 0.75], [0.4, -0.75], [-0.3, 0.75], [-0.3, -0.75]]) box(sh, [x, 0.06, z], [0.05, 0.06, 0.05], BLACK);
    return sh.mesh();
}

/** A stack of timber pallets, 1.2 m by 1.0, five high: each its top deck of boards over
 *  three runners on blocks. */
export function palletsMesh() {
    const sh = new Shape(), WOOD = m([0.32, 0.24, 0.15], MAT.paint, 0.85), OLD = m([0.24, 0.2, 0.15], MAT.paint, 0.9);
    for (let k = 0; k < 5; k++) {
        const y = k * 0.144, mt = k % 2 ? OLD : WOOD, tw = k === 3 ? 0.06 : 0;
        for (const z of [-0.42, 0, 0.42]) box(sh, [tw, y + 0.05, z], [0.6, 0.05, 0.05], mt);
        for (let i = 0; i < 7; i++) box(sh, [-0.52 + i * 0.173 + tw, y + 0.12, 0], [0.05, 0.011, 0.5], mt);
    }
    return sh.mesh();
}

/** A pile of rubbish bags put out at the kerb for the night's collection: black and a couple
 *  of clear-grey ones, slumped against each other, their necks tied off. */
export function bagsMesh() {
    const sh = new Shape();
    const BAG = m([0.014, 0.014, 0.016], MAT.paint, 0.55), GREY = m([0.07, 0.072, 0.075], MAT.paint, 0.5);
    // [x, z, half-width, height, depth squash, material, lifted]: each a sack slumped on its
    // flattened foot (half its lower curve under the paving), its neck twisted and tied.
    const bags = [[0, 0, 0.27, 0.62, 0.8, BAG], [0.44, 0.1, 0.25, 0.55, 0.85, BAG], [-0.42, 0.06, 0.26, 0.5, 0.8, GREY],
        [0.18, -0.36, 0.25, 0.48, 0.9, BAG], [-0.18, -0.34, 0.24, 0.52, 0.85, BAG], [0.05, 0.1, 0.24, 0.42, 0.9, BAG, 0.36],
        [0.62, -0.24, 0.22, 0.46, 0.85, GREY]];
    for (const [x, z, r, h, sq, mt, y0 = 0] of bags) {
        const cy = y0 + h * 0.4;
        ellipsoid(sh, [x, cy, z], [r, h * 0.52, r * sq], 9, 6, 0, Math.PI, mt);
        tube(sh, [[x, cy + h * 0.45, z], [x + 0.02, cy + h * 0.6, z]], [0.06, 0.025], 5, mt);
        for (const s of [-1, 1]) tube(sh, [[x + 0.02, cy + h * 0.6, z], [x + 0.02 + s * 0.07, cy + h * 0.6 + 0.04, z + s * 0.03]], [0.02, 0.008], 4, mt);
    }
    return sh.mesh();
}

/** A sandwich board out before a shop: two chalkboards in timber frames leaning together
 *  (an A 0.9 m high, its faces to -x and +x: along the sidewalk, placed in the front's frame),
 *  the day's offers chalked on them. */
export function sandwichBoardMesh() {
    const sh = new Shape(), WOOD = m([0.22, 0.13, 0.07], MAT.paint, 0.7), SLATE = m([0.025, 0.03, 0.028], MAT.paint, 0.85);
    const CHALK = m([0.6, 0.6, 0.57], MAT.paint, 0.9), lean = 0.2;
    for (const sd of [-1, 1]) {
        const n = norm([sd * Math.cos(lean), Math.sin(lean), 0]), up = [-sd * Math.sin(lean), Math.cos(lean), 0];
        const c = (y) => [sd * (0.2 - y * Math.tan(lean)), y, 0];
        box(sh, c(0.45), [0.012, 0.46 / Math.cos(lean), 0.3], WOOD, n, up, [0, 0, 1]);
        const f = (y) => add(c(y), n.map((v) => v * 0.013));
        box(sh, f(0.5), [0.002, 0.3, 0.24], SLATE, n, up, [0, 0, 1]);
        for (const [y, w] of [[0.7, 0.16], [0.6, 0.2], [0.53, 0.12], [0.44, 0.18], [0.37, 0.1], [0.3, 0.15]]) {
            box(sh, add(f(y), n.map((v) => v * 0.003)), [0.001, 0.012, w], CHALK, n, up, [0, 0, 1]);
        }
    }
    return sh.mesh();
}

/** The boxes at a downtown corner, in a row along the kerb (z): a blue mail collection box on
 *  its four legs, its top rounded, and three newspaper vending boxes on their pedestals, each
 *  its own colour, the day's paper behind the window in its door (to the sidewalk, -x). */
export function cornerBoxesMesh() {
    const sh = new Shape(), BLUE = m([0.025, 0.05, 0.15], MAT.paint, 0.4);
    const z0 = -0.75;
    for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) box(sh, [lx * 0.22, 0.1, z0 + lz * 0.2], [0.02, 0.1, 0.02], BLUE);
    box(sh, [0, 0.62, z0], [0.27, 0.42, 0.25], BLUE);
    tube(sh, [[0, 1.04, z0 - 0.25], [0, 1.04, z0 + 0.25]], [0.27, 0.27], 12, BLUE, [true, true]);
    box(sh, [-0.272, 0.88, z0], [0.01, 0.06, 0.16], m([0.6, 0.6, 0.58], MAT.metal, 0.4));
    const COL = [[0.4, 0.04, 0.03], [0.55, 0.42, 0.04], [0.6, 0.6, 0.57], [0.04, 0.15, 0.07]];
    const PAPER = m([0.55, 0.54, 0.5], MAT.paint, 0.85), WIN = m([0.03, 0.035, 0.04], MAT.paint, 0.1);
    [0.0, 0.48, 0.96].forEach((z, i) => {
        const C = m(COL[(i * 3 + 1) % 4], MAT.paint, 0.45);
        box(sh, [0, 0.2, z], [0.04, 0.2, 0.04], BLACK);
        box(sh, [0, 0.42, z], [0.2, 0.02, 0.19], BLACK);
        box(sh, [0, 0.74, z], [0.2, 0.3, 0.2], C);
        box(sh, [-0.202, 0.82, z], [0.003, 0.15, 0.17], WIN);
        box(sh, [-0.206, 0.8, z], [0.002, 0.11, 0.14], PAPER);
        box(sh, [-0.01, 1.055, z], [0.215, 0.015, 0.215], C);
    });
    return sh.mesh();
}

/** A plaza's planter: a precast concrete box 1.6 m square and 0.6 m high, its soil, and a
 *  clipped shrub in it, lumpy. */
export function planterMesh() {
    const sh = new Shape(), CONC = m([0.32, 0.315, 0.3], MAT.paint, 0.85), LEAF = m([0.05, 0.085, 0.035], MAT.paint, 0.8);
    box(sh, [0, 0.3, 0], [0.8, 0.3, 0.8], CONC);
    box(sh, [0, 0.61, 0], [0.7, 0.01, 0.7], m([0.07, 0.055, 0.04], MAT.paint, 0.95));
    for (const [x, z, r, h] of [[0, 0, 0.62, 0.55], [0.25, 0.2, 0.42, 0.45], [-0.28, -0.15, 0.4, 0.4], [-0.1, 0.3, 0.35, 0.5]]) {
        ellipsoid(sh, [x, 0.6, z], [r, h, r], 9, 4, 0, Math.PI / 2, LEAF);
    }
    return sh.mesh();
}

/** A parking meter at a stall's line: a black post, the grey head on it, its dial's window to
 *  the road (+x) and its coin slot on the sidewalk's side. */
export function meterMesh() {
    const sh = new Shape(), POST = m([0.03, 0.03, 0.032], MAT.paint, 0.4), HEAD = m([0.2, 0.21, 0.22], MAT.metal, 0.45);
    tube(sh, [[0, -0.1, 0], [0, 1.08, 0]], [0.035, 0.035], 8, POST, [false, true]);
    box(sh, [0, 1.25, 0], [0.07, 0.17, 0.09], HEAD);
    ellipsoid(sh, [0, 1.42, 0], [0.07, 0.05, 0.09], 8, 3, 0, Math.PI / 2, HEAD);
    box(sh, [0.071, 1.3, 0], [0.004, 0.05, 0.055], m([0.05, 0.06, 0.06], MAT.paint, 0.08));
    box(sh, [-0.071, 1.2, 0], [0.004, 0.012, 0.03], m([0.02, 0.02, 0.02], MAT.paint, 0.5));
    return sh.mesh();
}

export function bollardMesh() {
    const sh = new Shape(), POST = m([0.035, 0.036, 0.04], MAT.paint, 0.4);
    tube(sh, [[0, -0.15, 0], [0, 0.82, 0]], [0.1, 0.1], 10, POST, [false, false]);
    tube(sh, [[0, 0.68, 0], [0, 0.74, 0]], [0.103, 0.103], 10, m([0.7, 0.7, 0.68], MAT.paint, 0.3), [false, false]);
    ellipsoid(sh, [0, 0.82, 0], [0.1, 0.06, 0.1], 10, 3, 0, Math.PI / 2, POST);
    return sh.mesh();
}
