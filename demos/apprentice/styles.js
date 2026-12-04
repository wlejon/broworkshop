// styles.js — scripted players to teach the apprentice when no one is at the
// keys, each with a style of its own. They are written as state machines with
// hysteresis (once running, a kiter runs until well healed), which the
// apprentice's rule cannot say exactly: what it learns is an approximation,
// as it would be of a person.

function away(o) {
    let x = -o.dx + 1.5 * o.wall[0], z = -o.dz + 1.5 * o.wall[1];
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
}

function makeStyle({ runBelow, runUntil, crowd, band, strafe }) {
    return () => {
        let running = false;
        return (o) => {
            if (!o.foe) return [0, 0];
            if (o.hp < runBelow || o.crowd >= crowd) running = true;
            else if (o.hp > runUntil && o.crowd < crowd) running = false;
            if (running) return away(o);
            if (o.dist > band[1]) return [o.dx, o.dz];
            if (o.dist < band[0]) return [-o.dx, -o.dz];
            return [-o.dz * strafe, o.dx * strafe];
        };
    };
}

export const STYLES = {
    kiter: { label: 'cautious kiter', make: makeStyle({ runBelow: 0.35, runUntil: 0.7, crowd: 3, band: [3.2, 3.9], strafe: 0.5 }) },
    berserker: { label: 'berserker', make: makeStyle({ runBelow: 0.12, runUntil: 0.35, crowd: 9, band: [0, 1.3], strafe: 0.15 }) },
    skirmisher: { label: 'skirmisher', make: makeStyle({ runBelow: 0.5, runUntil: 0.8, crowd: 2, band: [2.4, 3.3], strafe: 0.9 }) },
};
