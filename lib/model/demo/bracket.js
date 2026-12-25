// A steel bracket bolted to a wall, with a load near one corner of its seat: from an
// outline to the stress in it. Metres and newtons.
import { circle, elasticity3, extrude, mesh, path, solid } from '/lib/model/index.js';
import { paint } from '/lib/strength/picture.js';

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
    const g = canvas.getContext('2d'), { width, height } = canvas, greatest = s.worst.mises;
    g.clearRect(0, 0, width, height);
    paint(g, { positions: s.mesh.positions, indices: s.mesh.skin, move: s.u }, { width, height, magnify, colour, values: Float64Array.from({ length: s.mesh.n }, (_, i) => s.stressAt(i).mises / greatest) });
}
