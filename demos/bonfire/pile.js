// pile.js — wood laid for fires of any scale, and wood lying about:
// each piece has { length, radius, moisture?, pose: [x, y, z, qx, qy, qz, qw] }
// with its length along its local y axis.

const tilt = (yaw, lean) => {
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cl = Math.cos(lean / 2), sl = Math.sin(lean / 2);
    return [cy * sl, sy * cl, -sy * sl, cy * cl];
};

const horiz = (yaw) => mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [0, 0, Math.SQRT1_2, Math.SQRT1_2]);

/** A teepee at `at`: kindling laid crossways under sticks leaning in to a point. */
export function teepee(at, { sticks = 7, rand = mulberry(7) } = {}) {
    const out = [];
    for (let i = 0; i < 6; i++) {
        const yaw = i * Math.PI / 6 + 0.2 * rand(), len = 0.2 + 0.06 * rand(), r = 0.005 + 0.003 * rand();
        const q = horiz(yaw);
        out.push({ length: len, radius: r, moisture: 0.06, pose: [at[0], at[1] + r + 2 * r * i, at[2], ...q] });
    }
    const count = Math.max(3, sticks);
    const sinStep = Math.max(Math.sin(Math.PI / count), 1e-4);
    const ring = 1.1 * 0.025 / sinStep;
    for (let i = 0; i < count; i++) {
        const yaw = (i + 0.15 * rand()) / count * 2 * Math.PI, len = 0.45 + 0.12 * rand(), r = 0.015 + 0.01 * rand(), lean = 0.3 + 0.06 * rand();
        const q = tilt(yaw, lean);
        const up = rotateY(q), flat = Math.max(Math.hypot(up[0], up[2]), 1e-4);
        const top = [at[0] - up[0] / flat * ring, at[1] + len * up[1] + r, at[2] - up[2] / flat * ring];
        out.push({ length: len, radius: r, pose: [top[0] - up[0] * len / 2, top[1] - up[1] * len / 2, top[2] - up[2] * len / 2, ...q] });
    }
    return out;
}

/**
 * A sturdy crisscross log-cabin bonfire at `at` with dry kindling & heart logs
 * inside the crib so it roars quickly into a tall, lively bonfire.
 */
export function logCabin(at, { tiers = 6, span = 0.88, radius = 0.036, taper = 0.18, rand = mulberry(19) } = {}) {
    const out = [];
    // Inner dry kindling crib at the base (first entries so initial lighting catches immediately)
    for (let i = 0; i < 8; i++) {
        const yaw = (i / 8) * Math.PI + 0.25 * (rand() - 0.5);
        const len = span * (0.48 + 0.14 * rand());
        const r = 0.009 + 0.004 * rand();
        const q = horiz(yaw);
        const ox = (rand() - 0.5) * span * 0.22;
        const oz = (rand() - 0.5) * span * 0.22;
        out.push({ length: len, radius: r, moisture: 0.05, pose: [at[0] + ox, at[1] + r + i * 0.022, at[2] + oz, ...q] });
    }
    // Crisscross log tiers (two parallel logs per tier, alternating X and Z)
    let y = at[1];
    for (let t = 0; t < tiers; t++) {
        const frac = t / Math.max(tiers - 1, 1);
        const r = radius * (1.0 - 0.15 * frac) * (0.94 + 0.12 * rand());
        const len = span * (1.0 - taper * frac) * (0.96 + 0.08 * rand());
        const sep = len * 0.36;
        const alongZ = (t & 1) === 1;
        const baseYaw = alongZ ? Math.PI * 0.5 : 0;
        y += (t === 0 ? r : 1.92 * r);
        for (const side of [-1, 1]) {
            const yaw = baseYaw + (rand() - 0.5) * 0.05;
            const q = horiz(yaw);
            const px = at[0] + (alongZ ? side * sep : (rand() - 0.5) * 0.02);
            const pz = at[2] + (alongZ ? (rand() - 0.5) * 0.02 : side * sep);
            out.push({ length: len, radius: r, moisture: 0.08, pose: [px, y, pz, ...q] });
        }
        // Add an inner cross-split on lower/mid tiers to feed a rich blazing core
        if (t > 0 && t < tiers - 1 && (t & 1) === 0) {
            const q = horiz(baseYaw + 0.2 * (rand() - 0.5));
            out.push({
                length: len * 0.72, radius: r * 0.62, moisture: 0.06,
                pose: [at[0] + (rand() - 0.5) * 0.06, y, at[2] + (rand() - 0.5) * 0.06, ...q],
            });
        }
    }
    return out;
}

/**
 * A massive roaring bonfire pyre: wide multi-tier log crib with inner splits
 * and leaning outer logs (~42 pieces) for testing huge fires at >= 60 Hz.
 */
export function giantPyre(at, { rand = mulberry(42) } = {}) {
    const out = logCabin(at, { tiers: 8, span: 1.24, radius: 0.044, taper: 0.24, rand });
    // Add a ring of tall split logs leaning inward against the crib
    const leanCount = 12;
    const baseR = 0.78;
    for (let i = 0; i < leanCount; i++) {
        const yaw = (i + 0.25 * (rand() - 0.5)) / leanCount * 2 * Math.PI;
        const len = 0.92 + 0.2 * rand();
        const r = 0.026 + 0.012 * rand();
        const lean = 0.44 + 0.08 * rand();
        const q = tilt(yaw, lean);
        const up = rotateY(q), flat = Math.max(Math.hypot(up[0], up[2]), 1e-4);
        const foot = [at[0] + up[0] / flat * (-baseR), at[1] + r, at[2] + up[2] / flat * (-baseR)];
        out.push({
            length: len, radius: r, moisture: 0.08,
            pose: [foot[0] + up[0] * len * 0.5, foot[1] + up[1] * len * 0.5, foot[2] + up[2] * len * 0.5, ...q],
        });
    }
    return out;
}

/** A substantial bonfire teepee with thick split logs around a dry kindling heart. */
export function bigBonfire(at, { sticks = 14, rand = mulberry(29) } = {}) {
    const out = [];
    // Rich dry kindling & split heart so the tall bonfire teepee ignites vigorously
    for (let i = 0; i < 10; i++) {
        const yaw = i * Math.PI / 5 + 0.25 * rand(), len = 0.42 + 0.14 * rand(), r = 0.010 + 0.005 * rand();
        out.push({ length: len, radius: r, moisture: 0.05, pose: [at[0] + (rand() - 0.5) * 0.14, at[1] + r + i * 0.024, at[2] + (rand() - 0.5) * 0.14, ...horiz(yaw)] });
    }
    const count = Math.max(3, sticks);
    const ring = 0.20;
    for (let i = 0; i < count; i++) {
        const yaw = (i + 0.2 * rand()) / count * 2 * Math.PI;
        const len = 0.90 + 0.24 * rand(), r = 0.024 + 0.014 * rand(), lean = 0.36 + 0.08 * rand();
        const q = tilt(yaw, lean);
        const up = rotateY(q), flat = Math.max(Math.hypot(up[0], up[2]), 1e-4);
        const top = [at[0] - up[0] / flat * ring, at[1] + len * up[1] + r, at[2] - up[2] / flat * ring];
        out.push({ length: len, radius: r, moisture: 0.07, pose: [top[0] - up[0] * len / 2, top[1] - up[1] * len / 2, top[2] - up[2] * len / 2, ...q] });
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
