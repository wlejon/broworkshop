// lib/wreck/meshes.js — the wreck's unit meshes, each drawn instanced and placed by its draw
// kernel: a box (a body whole), a chip (a grain of grit), a quad (a puff of dust), and a
// piece's template (its triangles' corners taken from the piece's own).

export function unitBox() {
    const P = [], Nn = [], I = [];
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    for (const [n, a, b] of faces) {
        const base = P.length / 3;
        for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            P.push(0.5 * (n[0] + sa * a[0] + sb * b[0]), 0.5 * (n[1] + sa * a[1] + sb * b[1]), 0.5 * (n[2] + sa * a[2] + sb * b[2]));
            Nn.push(...n);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}

// A grain's mesh: a chip, four faces about the unit box's middle (a third of a box's triangles
// and half its corners: the grit is drawn by the hundred thousand, into every shadow too).
export function unitChip() {
    const C = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((v) => v.map((x) => 0.6 * x));
    const P = [], Nn = [], I = [];
    for (const [a, b, c, o] of [[0, 1, 2, 3], [0, 3, 1, 2], [0, 2, 3, 1], [1, 3, 2, 0]]) {
        const u = C[b].map((x, i) => x - C[a][i]), v = C[c].map((x, i) => x - C[a][i]);
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n); n = n.map((x) => x / l);
        // (Facing away from the corner it is not.)
        const tri = n[0] * (C[o][0] - C[a][0]) + n[1] * (C[o][1] - C[a][1]) + n[2] * (C[o][2] - C[a][2]) > 0 ? [a, c, b] : [a, b, c];
        if (tri[1] === c) n = n.map((x) => -x);
        const base = P.length / 3;
        for (const k of tri) { P.push(...C[k]); Nn.push(...n); }
        I.push(base, base + 1, base + 2);
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}

// A unit quad in x, y (-0.5..0.5), facing +z: a puff of dust (dust_draw.bk turns it to the eye).
export function unitQuad() {
    const P = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
    const Nn = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    return new bro.mesh.Mesh({ positions: P, normals: Nn, indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
}

// A piece's mesh: `st` triangles, each vertex's position its triangle and its corner (draw.bk
// takes the corner from the piece's own).
export function pieceTemplate(st) {
    const P = new Float32Array(st * 9), Nn = new Float32Array(st * 9), I = new Uint32Array(st * 3);
    for (let t = 0; t < st; t++) for (let c = 0; c < 3; c++) {
        const k = 3 * t + c;
        P[3 * k] = t; P[3 * k + 1] = c; Nn[3 * k + 1] = 1; I[k] = k;
    }
    return new bro.mesh.Mesh({ positions: P, normals: Nn, indices: I });
}
