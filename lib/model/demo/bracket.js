// A steel bracket bolted to a wall, with a load near one corner of its seat: from an
// outline to the stress in it. Metres and newtons.
import { circle, elasticity3, extrude, mesh, path, solid } from '/lib/model/index.js';

const WIDTH = 0.06, BOLT = 0.0045, FILLET = 0.006, HOLES = [0.015, 0.045], HEIGHT = 0.09;

/** The body, `t` thick: an L with a fillet, less two holes. Its faces are named by where they are. */
export function bracket(t, { size = 0.006, error = 0.0003 } = {}) {
    const outline = path([0, 0], [0.1, 0], [0.1, t], [t + FILLET, t], { arc: [t + FILLET, t + FILLET], to: [t, t + FILLET], turn: -1 }, [t, 0.12], [0, 0.12], [0, 0]);
    const asMesh = (s) => new bro.mesh.Mesh({ positions: Float32Array.from(s.positions), indices: s.indices });
    let body = asMesh(extrude(mesh({ outline, size: (x, y) => 0.0015 + 0.1 * Math.hypot(x - t, y - t) }), WIDTH));
    for (const z of HOLES) {
        const pin = extrude(mesh({ outline: circle(HEIGHT, z, BOLT), size: 0.002 }), t + 0.02, { from: -0.01 });
        // Its axis is z; x, y, z become y, z, x.
        for (let i = 0; i < pin.positions.length; i += 3) pin.positions.set([pin.positions[i + 2], pin.positions[i], pin.positions[i + 1]], i);
        body = bro.mesh.booleanDifference(body, asMesh(pin));
    }
    return solid(body, {
        size, error,
        faces: {
            bolts: (x, y, z, nx) => Math.abs(nx) < 0.5 && HOLES.some((h) => Math.hypot(y - HEIGHT, z - h) < 1.05 * BOLT),
            back: (x, y, z, nx) => nx < -0.99 && x < 1e-5,
            load: (x, y, z, nx, ny) => ny > 0.99 && y > t - 1e-5 && y < t + 1e-5 && x > 0.06 && z > WIDTH / 2,
        },
    });
}

/** The bolts hold it, the wall is not left, and `force` presses on the near half of the seat's end. */
export function loaded(t, force, options) {
    return elasticity3({ mesh: bracket(t, options), E: 210e9, nu: 0.3, fixed: { bolts: true, back: { x: 0 } }, load: { load: { force: [0, -force, 0] } } });
}

/** Draws the body as it bends, `magnify` times too far, coloured by colour(stress / greatest). */
export function draw(canvas, s, colour, magnify) {
    const g = canvas.getContext('2d'), X = s.mesh.positions, T = s.mesh.skin, n = s.mesh.n, a = 0.7, e = 0.45, greatest = s.worst.mises;
    const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n), stress = new Float64Array(n), at = (i, k) => X[3 * i + k] + magnify * s.u[3 * i + k];
    for (let i = 0; i < n; i++) {
        const x = at(i, 0), y = at(i, 1), z = at(i, 2);
        px[i] = x * Math.cos(a) - z * Math.sin(a);
        py[i] = -x * Math.sin(a) * Math.sin(e) + y * Math.cos(e) - z * Math.cos(a) * Math.sin(e);
        pz[i] = x * Math.sin(a) * Math.cos(e) + y * Math.sin(e) + z * Math.cos(a) * Math.cos(e);
        stress[i] = s.stressAt(i).mises / greatest;
    }
    const least = (v) => v.reduce((p, q) => Math.min(p, q), Infinity), most = (v) => v.reduce((p, q) => Math.max(p, q), -Infinity), x0 = least(px), x1 = most(px), y0 = least(py), y1 = most(py), k = 0.92 * Math.min(canvas.width / (x1 - x0), canvas.height / (y1 - y0));
    const sx = (i) => canvas.width / 2 + k * (px[i] - (x0 + x1) / 2), sy = (i) => canvas.height / 2 - k * (py[i] - (y0 + y1) / 2), faces = [];
    for (let f = 0; f < T.length; f += 3) {
        const [p, q, r] = T.subarray(f, f + 3);
        if ((px[q] - px[p]) * (py[r] - py[p]) - (py[q] - py[p]) * (px[r] - px[p]) > 0) faces.push([p, q, r, pz[p] + pz[q] + pz[r]]);
    }
    faces.sort((u, v) => u[3] - v[3]);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const [p, q, r] of faces) {
        g.fillStyle = g.strokeStyle = colour((stress[p] + stress[q] + stress[r]) / 3);
        g.beginPath(); g.moveTo(sx(p), sy(p)); g.lineTo(sx(q), sy(q)); g.lineTo(sx(r), sy(r)); g.closePath(); g.fill(); g.stroke();
    }
}
