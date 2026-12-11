// pictures.js — what is drawn or lettered on a thing, and the flat meshes it
// is laid over.

/** A picture `size` px square (or w x h), drawn by paint(g, w, h), as a mesh node takes it. */
export function picture(size, paint, high = size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = high;
    const g = canvas.getContext('2d');
    paint(g, size, high);
    const { data } = g.getImageData(0, 0, size, high);
    return { width: size, height: high, data: new Uint8Array(data.buffer.slice(0)) };
}

/** A disc facing +z, `r` in radius, swelling by `dome` in its middle, with the picture over it; a square with corners if `square`. */
export function disc(r, { dome = 0, square = false, sides = 64, rings = dome ? 6 : 1, hole = 0 } = {}) {
    const p = [], n = [], uv = [], i = [];
    for (let k = 0; k <= rings; k++) for (let j = 0; j <= sides; j++) {
        const t = j / sides * 2 * Math.PI, f = hole + (1 - hole) * k / rings, c = Math.cos(t), s = Math.sin(t), out = square ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1, x = f * c * out, y = f * s * out;
        p.push(r * x, r * y, dome * (1 - f * f));
        const l = Math.hypot(2 * dome * f / r, 1);
        n.push(2 * dome * f / r * c / l, 2 * dome * f / r * s / l, 1 / l);
        uv.push(0.5 + 0.5 * x, 0.5 - 0.5 * y);
        if (k && j < sides) { const a = (k - 1) * (sides + 1) + j, b = a + sides + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    return new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(i) });
}

/** A sheet w x h (m) facing +z, its middle at the origin, with the picture over it. */
export const panel = (w, h) => new Mesh({
    positions: new Float32Array([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
});
