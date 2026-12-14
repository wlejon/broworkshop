// pile.js — wood laid for a fire, and wood lying about: each piece's length,
// radius and pose ([x, y, z, qx, qy, qz, qw], its middle, its length along
// its y).

const tilt = (yaw, lean) => {
    // About y by yaw, then leaning its top by `lean` from upright, outward.
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cl = Math.cos(lean / 2), sl = Math.sin(lean / 2);
    // q = q_yaw * q_lean(about x)
    return [cy * sl, sy * cl, -sy * sl, cy * cl];
};

/** A teepee at `at`: kindling laid crossways under sticks leaning in to a point. */
export function teepee(at, { sticks = 7, rand = mulberry(7) } = {}) {
    const out = [];
    // Kindling: thin splits, crossed.
    for (let i = 0; i < 6; i++) {
        const yaw = i * Math.PI / 6 + 0.2 * rand(), len = 0.2 + 0.06 * rand(), r = 0.005 + 0.003 * rand();
        const q = mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
        out.push({ length: len, radius: r, moisture: 0.06, pose: [at[0], at[1] + r + 2 * r * i, at[2], ...q] });
    }
    // The sticks, leaning in over it, their tops about a ring just wide
    // enough that they rest against each other and not in each other.
    const ring = 1.1 * 0.025 / Math.sin(Math.PI / sticks);
    for (let i = 0; i < sticks; i++) {
        const yaw = (i + 0.15 * rand()) / sticks * 2 * Math.PI, len = 0.45 + 0.12 * rand(), r = 0.015 + 0.01 * rand(), lean = 0.3 + 0.06 * rand();
        const q = tilt(yaw, lean);
        // (Its top in toward the middle, its foot out on the ground.)
        const up = rotateY(q), flat = Math.hypot(up[0], up[2]);
        const top = [at[0] - up[0] / flat * ring, at[1] + len * up[1] + r, at[2] - up[2] / flat * ring];
        out.push({ length: len, radius: r, pose: [top[0] - up[0] * len / 2, top[1] - up[1] * len / 2, top[2] - up[2] * len / 2, ...q] });
    }
    return out;
}

/** A heap of split logs and branches by `at`, to be carried to the fire. */
export function woodpile(at, { count = 14, rand = mulberry(3) } = {}) {
    const out = [];
    for (let i = 0; i < count; i++) {
        const yaw = 0.3 * (rand() - 0.5) + (i % 2) * 0.1, len = 0.4 + 0.3 * rand(), r = 0.02 + 0.03 * rand();
        const row = Math.floor(i / 5), k = i % 5;
        const q = mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
        out.push({ length: len, radius: r, pose: [at[0] + (k - 2) * 0.13, at[1] + r + row * 0.09, at[2] + 0.05 * (rand() - 0.5), ...q] });
    }
    return out;
}

// The piece's length direction (its y) under q.
function rotateY([x, y, z, w]) { return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]; }

function mul([ax, ay, az, aw], [bx, by, bz, bw]) {
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

export function mulberry(seed) {
    return () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
