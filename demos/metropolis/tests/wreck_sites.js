// The buildings test_wreck.js and look_wreck.js strike, and what strikes them.

import { MASS_FLOATS } from "/lib/city/buildings.js";

/**
 * The tallest tower near 160 m within 1.5 km of downtown, the broadest
 * mid-rise (25-50 m) and the broadest house (under 12 m, a pitched roof), as
 * building indices of `city` (-1 where there is none).
 */
export function wreckSites(city, downtown) {
    const D = city.masses.data, blds = city.masses.buildings;
    const pick = (ok, score) => {
        let best = -1, bs = -Infinity;
        for (let g = 0; g < blds.length; g++) {
            const b = blds[g], o = b.first * MASS_FLOATS;
            if (Math.hypot(D[o] - downtown.x, D[o + 2] - downtown.z) > 1500 || !ok(o, b)) continue;
            const s = score(o, b);
            if (s > bs) { bs = s; best = g; }
        }
        return best;
    };
    const height = (o) => D[o + 5];
    return {
        tower: pick((o) => height(o) > 100, (o) => -Math.abs(height(o) - 160)),
        midrise: pick((o) => height(o) > 25 && height(o) < 50 && D[o + 4] > 10, (o) => D[o + 4] + D[o + 6]),
        house: pick((o, b) => height(o) < 12 && D[o + 12] > 0.5 && b.count === 1, (o) => D[o + 4] + D[o + 6]),
    };
}

/** What strikes: the app's F and G shots, and a mech at 20 and 40 m/s. */
export const STRIKERS = {
    F: { shape: 'sphere', radius: 0.6, mass: 2000, speed: 150 },
    G: { shape: 'sphere', radius: 2.5, mass: 400000, speed: 90 },
    mech20: { shape: 'box', half: [1.6, 2.4, 1.6], mass: 80000, speed: 20 },
    mech40: { shape: 'box', half: [1.6, 2.4, 1.6], mass: 80000, speed: 40 },
};

/**
 * Where a striker meets building `g`'s first mass: on its street front at
 * `at` (under 1: that share of its height; else metres over its foot).
 * Returns the point, the front's outward normal, and the mass's offset `o`.
 */
export function frontPoint(city, g, at) {
    const D = city.masses.data, o = city.masses.buildings[g].first * MASS_FLOATS;
    const yaw = D[o + 3], n = [Math.sin(yaw), 0, Math.cos(yaw)];
    const y = D[o + 1] + (at < 1 ? at * D[o + 5] : at);
    return { p: [D[o] + n[0] * D[o + 6], y, D[o + 2] + n[2] * D[o + 6]], n, o };
}
