// pick.js — what is pointed at: the first thing a ray from the eye meets, or
// the land or the water where it meets that. A ray is { origin, dir }, as the
// scene's unprojectLocal has it.
import { kindOf } from "/app/make/bodies.js";

/** How far one can point, m. */
const FAR = 400;
/** m beside a thing no larger than SMALL that still means it, for each m it is off. */
const SLACK = 0.012, SMALL = 4;
/** What has gaps that one sees through, and how far about the cursor it is looked for there, radians. */
const LEAFY = /\b(leaves|blooms)\b/, ABOUT = 0.02;

/** How far each way a body reaches, as it was made: [least x, y, z, most x, y, z]; null for what has nothing to be seen. */
export function boxOf(faces, recipe) {
    if (recipe.beast) { const [w, h, d] = kindOf(recipe.beast).size(recipe.beast); return [-w / 2, 0, -d / 2, w / 2, h, d / 2]; }
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const { at, positions: p } of faces) for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
        const v = p[i + k] + at[k];
        if (v < box[k]) box[k] = v;
        if (v > box[k + 3]) box[k + 3] = v;
    }
    return box[3] >= box[0] ? box : null;
}

/** Where the ray from `o` along `d` comes into `box`, `by` m wider all round, or null. */
function into(box, o, d, by) {
    let from = 0, to = FAR;
    for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < box[k] - by || o[k] > box[k + 3] + by) return null; continue; }
        const a = (box[k] - by - o[k]) / d[k], b = (box[k + 3] + by - o[k]) / d[k];
        from = Math.max(from, Math.min(a, b));
        to = Math.min(to, Math.max(a, b));
        if (from > to) return null;
    }
    return from;
}

/** How far along the ray the first of the triangles of `faces` is, or null. */
function onto(faces, o, d) {
    let best = null;
    for (const { at, positions: p, indices } of faces) {
        const ox = o[0] - at[0], oy = o[1] - at[1], oz = o[2] - at[2], [dx, dy, dz] = d;
        for (let t = 0; t < indices.length; t += 3) {
            const a = 3 * indices[t], b = 3 * indices[t + 1], c = 3 * indices[t + 2], ax = p[a], ay = p[a + 1], az = p[a + 2];
            const ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az, wx = p[c] - ax, wy = p[c + 1] - ay, wz = p[c + 2] - az;
            const hx = dy * wz - dz * wy, hy = dz * wx - dx * wz, hz = dx * wy - dy * wx, det = ux * hx + uy * hy + uz * hz;
            if (det > -1e-12 && det < 1e-12) continue;
            const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * hx + sy * hy + sz * hz) / det;
            if (u < 0 || u > 1) continue;
            const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / det;
            if (v < 0 || u + v > 1) continue;
            const far = (wx * qx + wy * qy + wz * qz) / det;
            if (far > 1e-4 && (best === null || far < best)) best = far;
        }
    }
    return best;
}

/** How far along the ray the land is, or the water over it; null for the sky. */
export function ontoLand(land, { origin: o, dir: d }) {
    for (let t = 0.3, i = 0; t < FAR && i < 600; i++) {
        const over = o[1] + t * d[1] - Math.max(0, land.landAt(o[0] + t * d[0], o[2] + t * d[2]));
        if (over < 0.02) return t;
        t += Math.max(0.03, Math.min(3, 0.4 * over));
    }
    return null;
}

/**
 * What the ray meets first: { id, at: [x, y, z] }, id null if that is the
 * land; null for the sky. `shown` is things.js's, and not(id) is so of what is
 * looked through.
 */
export function pick(shown, land, ray, not = () => false) {
    const { origin: o, dir: d } = ray, ground = ontoLand(land, ray);
    let best = null, near = null;
    for (const [id, { body, thing }] of shown) {
        if (!body?.box || thing.sketch || not(id) || !body.root.visible) continue;
        const { at, box, faces } = body, yaw = body.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw), turned = (x, y, z) => [x * c - z * s, y, z * c + x * s];
        const from = turned(o[0] - at[0], o[1] - at[1], o[2] - at[2]), way = turned(...d), away = Math.hypot(...from);
        const small = Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) < SMALL, t = into(box, from, way, small ? 0.04 + SLACK * away : 0);
        if (t === null || (best && t > best.t)) continue;
        // (Between the leaves of a tree is the tree too: it is tried close about there as well.)
        let hit = body.beast ? t : onto(faces, from, way);
        if (hit === null && LEAFY.test(thing.recipe.makes.map((m) => m.make).join())) for (let k = 0; k < 6 && hit === null; k++) hit = onto(faces, from, way.map((v, i) => v + ABOUT * (i === 1 ? Math.cos(k * Math.PI / 3) : Math.sin(k * Math.PI / 3) * (i ? -way[0] : way[2]))));
        if (hit !== null) { if (!best || hit < best.t) best = { id, t: hit }; } else if (small && (!near || t < near.t)) near = { id, t };
    }
    const met = best ?? near;
    if (met && (ground === null || met.t < ground + 0.1 || met === near && met.t < ground)) return { id: met.id, at: o.map((v, k) => v + met.t * d[k]) };
    return ground === null ? null : { id: null, at: o.map((v, k) => v + ground * d[k]) };
}
