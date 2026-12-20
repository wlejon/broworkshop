// turns.js — how what is turned lies: yaw, tilt and roll as quaternions, one
// after another, and back.

/** The quaternion of a turn: rolled, then tilted, then yawed (lib/nature/made.js's order). */
export const turnOf = ({ yaw = 0, tilt = 0, roll = 0 }) => {
    const [cy, sy, cx, sx, cz, sz] = [yaw, tilt, roll].flatMap((a) => [Math.cos(a / 2), Math.sin(a / 2)]);
    return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
};
/** The turn `b`, then `a`: quaternions. */
export const after = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
/** `v` turned by the quaternion. */
export const turned = ([x, y, z, w], [a, b, c]) => { const [p, q, r] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)]; return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p]; };
/** The yaw, tilt and roll that the quaternion is. */
export const bearing = ([x, y, z, w]) => ({ yaw: Math.atan2(2 * (x * z + y * w), 1 - 2 * (x * x + y * y)), tilt: Math.asin(Math.max(-1, Math.min(1, 2 * (x * w - y * z)))), roll: Math.atan2(2 * (x * y + z * w), 1 - 2 * (x * x + z * z)) });
