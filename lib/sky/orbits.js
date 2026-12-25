// lib/sky/orbits.js: orbits about one body: any shape, both ways between elements and vectors, and the burns that change them.
//
// Lengths are km, times seconds, speeds km/s, angles degrees; `mu` is a body's name in MU or a number in km³/s².

import { CENTURY, DEG, instant, turn, wrap } from './time.js';
import { AU, add, cross, dot, mul, norm, rotX, rotZ, sub } from './coords.js';
import { meanOrbit } from './series.js';

const { sqrt, sin, cos, sinh, cosh, atan2, acos, abs, PI } = Math, clamp = (x) => Math.max(-1, Math.min(1, x));
/** What bodies pull with, km³/s². */
export const MU = { sun: 1.32712440018e11, mercury: 22031.87, venus: 324858.59, earth: 398600.4418, moon: 4902.8, mars: 42828.37, jupiter: 1.26686534e8, saturn: 3.7931187e7, uranus: 5.793939e6, neptune: 6.836529e6 };
/** Mean radii at the equator, km. */
export const SIZE = { sun: 696000, mercury: 2439.7, venus: 6051.8, earth: 6378.137, moon: 1737.4, mars: 3396.2, jupiter: 71492, saturn: 60268, uranus: 25559, neptune: 24764 };
export const muOf = (mu) => { const m = typeof mu === 'string' ? MU[mu] : mu; if (!(m > 0)) throw new RangeError(`sky: '${mu}' has no mass here; there are ${Object.keys(MU).join(', ')}, or a number in km³/s²`); return m; };

export const circularSpeed = (r, mu = 'earth') => sqrt(muOf(mu) / r);
export const escapeSpeed = (r, mu = 'earth') => sqrt(2 * muOf(mu) / r);
/** The time for one round in seconds; Infinity for an orbit that does not close. */
export const periodOf = (a, mu = 'earth') => (a > 0 ? 2 * PI * sqrt(a ** 3 / muOf(mu)) : Infinity);

// Stumpff's functions, which hold for ellipses (z > 0), parabolas (0) and hyperbolas (z < 0) alike.
const stumpC = (z) => (z > 1e-3 ? (1 - cos(sqrt(z))) / z : z < -1e-3 ? (cosh(sqrt(-z)) - 1) / -z : 0.5 - z / 24 + z * z / 720);
const stumpS = (z) => { if (z > 1e-3) { const s = sqrt(z); return (s - sin(s)) / s ** 3; } if (z < -1e-3) { const s = sqrt(-z); return (sinh(s) - s) / s ** 3; } return 1 / 6 - z / 120 + z * z / 5040; };

/** Where { r, v } will be after `dt` seconds (or was, below 0), on any orbit. */
export function propagate({ r, v }, dt, mu = 'earth') {
    const m = muOf(mu), r0 = norm(r), vr = dot(r, v) / r0, alpha = 2 / r0 - dot(v, v) / m, root = sqrt(m);
    if (alpha > 0) { const T = 2 * PI / (root * alpha ** 1.5); if (abs(dt) > T) dt %= T; }
    if (dt === 0) return { r: r.slice(), v: v.slice() };
    const f = (x) => { const z = alpha * x * x, C = stumpC(z), S = stumpS(z); return { t: (r0 * vr / root * x * x * C + (1 - alpha * r0) * x ** 3 * S + r0 * x) / root, r: r0 * vr / root * x * (1 - z * S) + (1 - alpha * r0) * x * x * C + r0, C, S }; };
    // The time grows with x: held between two sides, by Newton's steps where they stay inside.
    const way = Math.sign(dt);
    let lo = 0, hi = way * root * abs(dt) / r0;
    while ((f(hi).t - dt) * way < 0) { lo = hi; hi *= 2; if (abs(hi) > 1e12) throw new RangeError('sky: the orbit runs away'); }
    let x = (lo + hi) / 2;
    for (let i = 0; i < 100; i++) {
        const s = f(x), off = s.t - dt;
        if (abs(off) < 1e-14 * abs(dt)) break;
        // Far out on a hyperbola the sum is no number any more: that is beyond as well.
        if (off * way <= 0) lo = x; else hi = x;
        // A step too small to move x ends on lo or hi itself, which is inside.
        const next = x - off * root / s.r, y = (next - lo) * (next - hi) <= 0 ? next : (lo + hi) / 2, moved = abs(y - x);
        x = y;
        if (moved <= 1e-15 * abs(x)) break;
    }
    const { C, S, r: rr } = f(x), F = 1 - x * x / r0 * C, G = dt - x ** 3 * S / root, dF = root / (rr * r0) * x * (alpha * x * x * S - 1), dG = 1 - x * x / rr * C;
    return { r: add(mul(r, F), v, G), v: add(mul(r, dF), v, dG) };
}

/**
 * The elements of { r, v }: { p, e, a (Infinity for a parabola, below 0 for a hyperbola), i, node, peri, nu (true anomaly), M (mean one; null for a parabola), periapsis, apoapsis,
 * period, energy }. In a flat orbit the node is taken at 0, in a round one the periapsis at the node.
 */
export function elementsOf({ r, v }, mu = 'earth') {
    const m = muOf(mu), R = norm(r), h = cross(r, v), H = norm(h);
    if (H < 1e-9 * R * norm(v) || !H) throw new RangeError('sky: it falls straight down, which has no elements');
    const ev = sub(mul(cross(v, h), 1 / m), mul(r, 1 / R)), e = norm(ev), p = H * H / m, energy = dot(v, v) / 2 - m / R, straight = abs(1 - e) < 1e-9, a = straight ? Infinity : p / (1 - e * e), i = atan2(Math.hypot(h[0], h[1]), h[2]) / DEG;
    const flat = Math.hypot(h[0], h[1]) < 1e-11 * H, node = flat ? 0 : atan2(h[0], -h[1]), n = [cos(node), sin(node), 0], side = cross(h, n), angle = (x) => atan2(dot(x, side) / H, dot(x, n));
    const round = e < 1e-10, peri = round ? 0 : angle(ev), nu = wrap((angle(r) - peri) / DEG);
    return { p, e: round ? 0 : e, a, i, node: wrap(node / DEG), peri: wrap(peri / DEG), nu, M: meanAnomaly(nu, round ? 0 : e), periapsis: p / (1 + e), apoapsis: e < 1 && !straight ? p / (1 - e) : Infinity, period: straight ? Infinity : periodOf(a, m), energy };
}

/** The mean anomaly of a true one, in degrees; below 0 or above 180 for a hyperbola as they come. Null for a parabola. */
export function meanAnomaly(nu, e) {
    const n = turn(nu) * DEG;
    if (abs(1 - e) < 1e-9) return null;
    if (e < 1) { const E = 2 * atan2(sqrt(1 - e) * sin(n / 2), sqrt(1 + e) * cos(n / 2)); return wrap((E - e * sin(E)) / DEG); }
    const F = 2 * Math.atanh(sqrt((e - 1) / (e + 1)) * Math.tan(n / 2));
    return (e * sinh(F) - F) / DEG;
}
/** The true anomaly of a mean one, in degrees. */
export function trueAnomaly(M, e) {
    if (e < 1) {
        const m = turn(M) * DEG;
        let lo = -PI, hi = PI, E = e > 0.8 ? PI * Math.sign(m || 1) : m;
        for (let k = 0; k < 60; k++) { const f = E - e * sin(E) - m; if (f > 0) hi = E; else lo = E; let next = E - f / (1 - e * cos(E)); if (!(next >= lo && next <= hi)) next = (lo + hi) / 2; if (abs(next - E) < 1e-15) break; E = next; }
        return wrap(2 * atan2(sqrt(1 + e) * sin(E / 2), sqrt(1 - e) * cos(E / 2)) / DEG);
    }
    if (abs(1 - e) < 1e-9) throw new RangeError('sky: a parabola has no mean anomaly; give nu, or the vectors and a time');
    const m = M * DEG;
    let F = Math.asinh(m / e);
    for (let k = 0; k < 60; k++) { const d = (e * sinh(F) - F - m) / (e * cosh(F) - 1); F -= d; if (abs(d) < 1e-14) break; }
    return wrap(2 * atan2(sqrt(e + 1) * Math.tanh(F / 2), sqrt(e - 1)) / DEG);
}

/** { r, v } of elements: `a` or `p` (which a parabola needs) or `periapsis`, `e`, `i`, `node`, `peri` and `nu` or `M`. What is left out is 0. */
export function statesOf({ a, p, periapsis, e = 0, i = 0, node = 0, peri = 0, nu, M }, mu = 'earth') {
    const m = muOf(mu), q = p ?? (periapsis !== undefined ? periapsis * (1 + e) : a * (1 - e * e)), n = (nu ?? trueAnomaly(M || 0, e)) * DEG;
    if (!(q > 0)) throw new RangeError('sky: an orbit needs a, p or periapsis (and a below 0 when e is above 1)');
    if (1 + e * cos(n) <= 0) throw new RangeError('sky: the orbit does not reach that anomaly');
    const R = q / (1 + e * cos(n)), k = sqrt(m / q), place = (x) => rotZ(rotX(rotZ(x, -peri * DEG), -i * DEG), -node * DEG);
    return { r: place([R * cos(n), R * sin(n), 0]), v: place([-k * sin(n), k * (e + cos(n)), 0]) };
}

/** A planet's state about the sun by its mean orbit, km and km/s on the ecliptic of 2000. */
export function bodyOrbit(name, t) {
    const now = instant(t), at = (T) => { const { a, ...o } = meanOrbit(name, T); return statesOf({ a: a * AU, ...o }, 'sun'); };
    // By differences: the elements drift a little themselves.
    const h = 1 / 24 / CENTURY, before = at(now.T - h), after = at(now.T + h);
    return { r: at(now.T).r, v: mul(sub(after.r, before.r), 1 / 7200) };
}

/**
 * Lambert: the orbit from r1 to r2 in `seconds`: { v1, v2, angle }. The way round is counted against the clock seen from the north unless `back`, or by `normal`.
 * One round at most. Throws for places in line with the centre, where every plane is as good.
 */
export function lambert(r1, r2, seconds, mu = 'earth', { back = false, normal = [0, 0, 1] } = {}) {
    const m = muOf(mu), a = norm(r1), b = norm(r2), c = cross(r1, r2);
    if (!(seconds > 0)) throw new RangeError('sky: a way takes time');
    let angle = acos(clamp(dot(r1, r2) / (a * b)));
    if (dot(c, normal) < 0 !== back) angle = 2 * PI - angle;
    if (norm(c) < 1e-9 * a * b) throw new RangeError('sky: the two places are in line with the centre: no plane is given');
    const A = sin(angle) * sqrt(a * b / (1 - cos(angle))), y = (z) => a + b + A * (z * stumpS(z) - 1) / sqrt(stumpC(z));
    const time = (z) => { const Y = y(z); return Y < 0 ? -1 : ((Y / stumpC(z)) ** 1.5 * stumpS(z) + A * sqrt(Y)) / sqrt(m); };
    // The time grows with z, from a fast hyperbola to an ellipse of nearly a whole round.
    let lo = -4 * PI * PI, hi = 4 * PI * PI - 1e-9;
    while (time(lo) > seconds) { hi = lo; lo *= 2; if (lo < -4e5) throw new RangeError('sky: so fast that no orbit is found'); }
    for (let i = 0; i < 200 && hi - lo > 1e-13 * Math.max(1, abs(lo)); i++) { const z = (lo + hi) / 2; if (time(z) < seconds) lo = z; else hi = z; }
    const z = (lo + hi) / 2, Y = y(z), f = 1 - Y / a, g = A * sqrt(Y / m), dg = 1 - Y / b;
    return { v1: mul(sub(r2, mul(r1, f)), 1 / g), v2: mul(sub(mul(r2, dg), r1), 1 / g), angle: angle / DEG };
}

// ---- burns ------------------------------------------------------------------------------------------------------------------------

const vis = (r, a, m) => sqrt(m * (2 / r - 1 / a));
/** From one round orbit to another by half an ellipse: { burns: [km/s, km/s], total, seconds, a, e }. A burn below 0 is a braking one. */
export function hohmann(r1, r2, mu = 'earth') {
    const m = muOf(mu), a = (r1 + r2) / 2, burns = [vis(r1, a, m) - sqrt(m / r1), sqrt(m / r2) - vis(r2, a, m)];
    return { burns, total: abs(burns[0]) + abs(burns[1]), seconds: PI * sqrt(a ** 3 / m), a, e: abs(r2 - r1) / (r1 + r2) };
}
/** The same by way of a far point `out`: { burns (three), total, seconds, better (than hohmann) }. It pays for r2 / r1 above 11.94, if there is time. */
export function biElliptic(r1, r2, out, mu = 'earth') {
    const m = muOf(mu), a = (r1 + out) / 2, b = (r2 + out) / 2, burns = [vis(r1, a, m) - sqrt(m / r1), vis(out, b, m) - vis(out, a, m), sqrt(m / r2) - vis(r2, b, m)], total = burns.reduce((s, x) => s + abs(x), 0);
    return { burns, total, seconds: PI * (sqrt(a ** 3 / m) + sqrt(b ** 3 / m)), better: total < hohmann(r1, r2, m).total };
}
/** What it takes to leave a round orbit of radius r with the speed `vinf` left over far out (or to come into one from there), km/s. */
export const burnToEscape = (vinf, r, mu = 'earth') => { const m = muOf(mu); return sqrt(vinf * vinf + 2 * m / r) - sqrt(m / r); };
/** The turn of an orbit's plane by `degrees` at a speed, km/s. */
export const planeChange = (speed, degrees) => 2 * speed * sin(degrees * DEG / 2);
