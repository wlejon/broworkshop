// The deer: a stag and his hinds. They graze a step at a time where the grass
// is good, look up, drift on when they have eaten it down, go to the stream
// to drink, and run when someone comes too near.

const SHY = 24;                 // m: closer than this, and they run
const RUN = 5.2, WALK = 0.95;   // m/s
const EATS = 0.0006;            // of a cell's grass, a second with its head down
const CROP = 0.45;              // of what a cell can bear, what they cannot get their teeth under
const HUNGRY = 0.45;           // how thick the grass must stand for them to stay
const THIRST = [1500, 4200];    // s from one drink to the next
const NAMES = ['Bran', 'Ailsa', 'Iona', 'Morven', 'Skye', 'Una'];

const within = ([a, b], chance) => a + (b - a) * chance(), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const bent = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const away = (d, [x, z]) => Math.hypot(d.x - x, d.z - z);

/** Whether a deer would stand at (x, z): off the stream, on the flat or the hills' feet. */
const fits = (land, x, z) => { const e = land.pastEdge(x, z); return e > 3 && e < 25 && Math.abs(z) < 130 && land.slopeAt(x, z, 0.8) < 0.45; };

/** What a deer gets of cell q's grass that could eat `most` of it. */
function bitten(grass, can, q, most) {
    const bite = Math.min(Math.max(0, grass[q] - CROP * can[q]), most);
    grass[q] -= bite;
    return bite;
}

/** How thick the grass is about (x, z). */
function grazing({ grass }, { meadow }, x, z) {
    let sum = 0;
    for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, 3], [3, -3], [-3, -3]]) { const q = meadow.cellUnder(x + dx, z + dz); if (q >= 0) sum += grass[q]; }
    return sum / 9;
}

/** The best grazing from `least` to `most` m off `from`, not too near whoever is there. */
function pasture(world, about, from, least, most) {
    const { land, chance, visitor } = about;
    let best = null, good = -1e9;
    for (let i = 0; i < 120; i++) {
        const a = chance() * 6.2832, r = least + (most - least) * chance(), x = from[0] + r * Math.sin(a), z = from[1] + r * Math.cos(a);
        if (!fits(land, x, z) || (visitor && Math.hypot(x - visitor[0], z - visitor[1]) < 1.5 * SHY)) continue;
        // (Not far from water, and no farther than it need be.)
        const worth = 2 * grazing(world, about, x, z) - 0.03 * Math.abs(land.pastEdge(x, z) - 11) - 0.012 * r;
        if (worth > good) { good = worth; best = [x, z]; }
    }
    return best;
}

/** Where one would stand when the herd is called there: anywhere it can get to, dry or a hand deep. */
const bears = (land, x, z) => land.landAt(x, z) > -0.12 && land.slopeAt(x, z, 0.8) < 0.6;

/** A place for one of them within r m of the herd's, off the others; under cover, if they are called to it and there is room. */
function spot(herd, { land, chance, blocked, covered }, r) {
    for (let i = 0; i < 80; i++) {
        const a = chance() * 6.2832, q = r * Math.sqrt(chance()), x = herd.home[0] + q * Math.cos(a), z = herd.home[1] + q * Math.sin(a), called = !!herd.called;
        if (called && i < 40 && !covered(x, z)) continue;
        if ((called ? bears(land, x, z) : fits(land, x, z)) && !blocked(x, z) && herd.each.every((d) => Math.hypot((d.to?.[0] ?? d.x) - x, (d.to?.[1] ?? d.z) - z) > 2.4)) return [x, z];
    }
    return [...herd.home];
}

/** How far off they are frightened by what comes down, m. */
const LOUD = { shot: 70, burst: 60, lightning: 90, stars: 60, fire: 35, stone: 30, bolt: 20, spear: 15 };

/** Where something has just gone off that one of them has heard, [x, z], or null. */
function heard({ casts, time }, each) {
    const c = (casts ?? []).find((c) => c.met && time - c.time - c.lands < 1.5 && each.some((d) => away(d, [c.at[0], c.at[2]]) < (LOUD[c.spell] ?? 0) * Math.sqrt(c.power)));
    return c ? [c.at[0], c.at[2]] : null;
}

/** Which side of the stream (x, z) is on, in words. */
const bank = (land, [x, z]) => (x > land.middle(z) ? 'east' : 'west');

/** Where a deer drinks on the herd's side at z: `e` m past the water's edge. */
const shore = (land, side, z, e) => [land.middle(z) + side * (land.halfWidth(z) + e), z];

/** The place by them where the bank lets them down to the water most easily. */
function ford({ home }, { land, chance, visitor }) {
    const side = Math.sign(home[0] - land.middle(home[1])) || 1;
    let best = null, good = 1e9;
    for (let i = 0; i < 80; i++) {
        const z = clamp(home[1] + 60 * (chance() - 0.5), -125, 125);
        if (visitor && Math.hypot(shore(land, side, z, 1)[0] - visitor[0], z - visitor[1]) < 1.3 * SHY) continue;
        let steep = 0;
        for (let e = 0; e < 7; e += 0.5) steep = Math.max(steep, Math.abs(land.landAt(...shore(land, side, z, e + 0.5)) - land.landAt(...shore(land, side, z, e))));
        const worth = Math.abs(z - home[1]) + 60 * steep;
        if (steep < 0.3 && worth < good) { good = worth; best = { z, side }; }
    }
    return best;
}

export default {
    begin(world, about) {
        if (world.herd) return;
        const { chance } = about, herd = world.herd = { home: [0, 0], each: [], fled: 0, thirst: 240, drinks: 0 };
        herd.home = pasture(world, about, [about.land.middle(-22) + 11, -22], 0, 14) ?? [about.land.middle(-22) + 12, -22];
        for (const [i, name] of NAMES.entries()) {
            const [x, z] = spot(herd, about, 8);
            herd.each.push({ name, stag: i === 0, tone: 0.86 + 0.28 * chance(), x, z, yaw: chance() * 6.2832, going: 0, turn: 0, down: 1, look: 0, to: null, way: null, run: false, left: 2 + 9 * chance(), eaten: 0 });
        }
    },

    step(world, dt, about) {
        const { herd } = world, { land, meadow, chance, visitor, tell, blocked } = about, { each } = herd;
        const off = each.map((d) => (visitor ? away(d, visitor) : 1e9)), least = Math.min(...off);
        herd.fled = Math.max(0, herd.fled - dt);
        const bang = herd.fled > 0 ? null : heard(world, each);
        if (bang || (least < SHY && herd.fled <= 0)) {
            // One has seen them, or something has gone off by them: they are off, away from whoever or whatever it is.
            const [x, z] = bang ?? visitor, dx = herd.home[0] - x, dz = herd.home[1] - z, far = Math.hypot(dx, dz), k = bang ? Math.max(1.6, 45 / Math.max(1, far)) : 1.6;
            const from = [herd.home[0] + k * dx, herd.home[1] + k * dz];
            herd.home = pasture(world, about, from, 0, 40) ?? pasture(world, about, herd.home, 35, 90) ?? herd.home;
            for (const d of each) Object.assign(d, { to: spot(herd, about, 8), way: null, run: true, left: 0.5 * chance(), down: 0 });
            herd.fled = 9;
            tell(bang ? 'Something went off close by them, and they ran.' : `${each[off.indexOf(least)].name} took fright, and they ran.`);
        }
        // Called somewhere (a thing's world.callDeer), they come and stay by it as long as they are called.
        const { called } = herd;
        if (called && world.time > called.until) {
            herd.called = null;
            herd.home = pasture(world, about, herd.home, 6, 40) ?? herd.home;
            for (const d of each) Object.assign(d, { to: spot(herd, about, 8), way: null, down: 0, left: 40 });
        } else if (called && herd.fled <= 0 && Math.hypot(herd.home[0] - called.x, herd.home[1] - called.z) > 1) {
            herd.home = [called.x, called.z];
            for (const d of each) Object.assign(d, { to: spot(herd, about, 6), way: null, down: 0, look: 0, left: 120 });
            tell('They were called, and came.');
        }
        if (herd.fled <= 0 && !called && land.pastEdge(...herd.home) < 3) {
            // The stream has come where they were.
            herd.home = pasture(world, about, herd.home, 4, 40) ?? herd.home;
            for (const d of each) Object.assign(d, { to: spot(herd, about, 8), way: null, down: 0, left: 40 });
            tell(`The water had come to their pasture: they went to the ${bank(land, herd.home)} bank.`);
        }
        if ((herd.thirst -= dt) < 0 && herd.fled <= 0 && !herd.called) {
            const at = ford(herd, about);
            herd.thirst = at ? within(THIRST, chance) : 20;
            if (at) {
                herd.home = shore(land, at.side, at.z, 9);
                herd.drinks++;
                for (const [k, d] of each.entries()) {
                    const z = at.z + (k - (each.length - 1) / 2) * 1.9;
                    if (k % 2 === herd.drinks % 2) Object.assign(d, { to: shore(land, at.side, z, 3.5), way: [shore(land, at.side, z, 0.3)], run: false, down: 0, look: 0, left: 60 });
                    else Object.assign(d, { to: spot(herd, about, 6), way: null, down: 0, left: 40 });
                }
                tell(`They came down to the stream to drink, on the ${bank(land, herd.home)} bank.`);
            }
        }
        for (const [i, d] of each.entries()) {
            const alert = off[i] < 2 * SHY;
            d.left -= dt;
            if (d.left < 0 && !d.run) {
                // Graze on a step or two, look up, or come along with the rest.
                d.way = null;
                const strayed = away(d, herd.home) > 11, roll = chance();
                if (strayed) { d.to = spot(herd, about, 8); d.down = 0; d.left = 40; }
                else if (roll < (alert ? 0.6 : 0.25)) { d.to = null; d.down = 0; d.look = (chance() - 0.5) * 2; d.left = 4 + 7 * chance(); }
                else {
                    const a = d.yaw + (chance() - 0.5) * 1.6, r = 0.4 + 1.1 * chance(), x = d.x + r * Math.sin(a), z = d.z + r * Math.cos(a);
                    Object.assign(d, { to: (herd.called ? bears : fits)(land, x, z) && !blocked(x, z) ? [x, z] : spot(herd, about, 8), down: 1, look: 0, left: 5 + 9 * chance() });
                }
            }
            // It looks at what comes.
            if (alert && d.down < 0.5 && !d.run) d.look = clamp(bent(Math.atan2(visitor[0] - d.x, visitor[1] - d.z) - d.yaw), -1.3, 1.3);
            let going = 0, turn = 0;
            if (d.to && !(d.run && d.left > 0)) {
                let wx = d.to[0] - d.x, wz = d.to[1] - d.z;
                const far = Math.hypot(wx, wz);
                if (far < (d.run ? 1.5 : 0.3)) {
                    d.to = d.way?.shift() ?? null;
                    // (At the end of a way is the water: its head goes down to it.)
                    if (!d.to && d.way) Object.assign(d, { way: null, down: 1, left: 12 + 9 * chance() });
                    else if (!d.to) Object.assign(d, { run: false, left: 1 + 5 * chance() });
                } else {
                    wx /= far; wz /= far;
                    for (const o of each) {
                        const ox = d.x - o.x, oz = d.z - o.z, r = Math.hypot(ox, oz);
                        if (o !== d && r < 2.4 && r > 1e-3) { const k = 1.6 * (1 - r / 2.4) / r; wx += ox * k; wz += oz * k; }
                    }
                    // (Round what is built, keeping to the side it has begun by.)
                    let way = Math.atan2(wx, wz);
                    for (let k = 0; k < 9; k++) {
                        const side = d.side ?? 1, a = way + side * k * 0.35, b = way - side * k * 0.35, free = (c) => !blocked(d.x + 1.1 * Math.sin(c), d.z + 1.1 * Math.cos(c)) && !blocked(d.x + 0.5 * Math.sin(c), d.z + 0.5 * Math.cos(c));
                        if (free(a)) { way = a; break; }
                        if (free(b)) { way = b; d.side = -side; break; }
                    }
                    const bend = bent(way - d.yaw), most = d.run ? 2.2 : 0.8, near = clamp(far / 1.5, 0, 1), ahead = clamp((2 - Math.abs(bend)) / 1.4, 0, 1);
                    turn = clamp(2.5 * bend, -most, most);
                    going = (d.run ? RUN * (0.85 + 0.05 * i) * clamp(0.2 + far / 8, 0, 1) : (d.down > 0.5 ? 0.35 : WALK) * (0.25 + 0.75 * near)) * ahead;
                    if (d.run) d.look = 0;
                }
            }
            Object.assign(d, { going, turn });
            d.yaw = bent(d.yaw + turn * dt);
            d.x += going * Math.sin(d.yaw) * dt;
            d.z += going * Math.cos(d.yaw) * dt;
            if (d.down > 0.5) {
                const q = meadow.cellUnder(d.x, d.z);
                if (q >= 0) d.eaten += bitten(world.grass, meadow.can, q, EATS * dt);
            }
        }
        // The grass here is eaten down: on to better.
        if (herd.fled <= 0 && (herd.next = (herd.next ?? 60) - dt) < 0) {
            herd.next = 60;
            if (grazing(world, about, ...herd.home) < HUNGRY) this.move(world, about);
        }
    },

    /** On to better grazing, if there is any. */
    move(world, about) {
        const { herd } = world, to = pasture(world, about, herd.home, 8, 60);
        if (!to || grazing(world, about, ...to) < grazing(world, about, ...herd.home) + 0.08) return;
        const was = bank(about.land, herd.home);
        herd.home = to;
        const now = bank(about.land, to);
        about.tell(was === now ? `They moved on along the ${now} bank, where the grass was thicker.` : `They crossed to the ${now} bank, where the grass was thicker.`);
    },

    pass(world, seconds, about) {
        const { herd, grass } = world, { land, meadow, chance } = about;
        if (land.pastEdge(...herd.home) < 3) herd.home = pasture(world, about, herd.home, 4, 40) ?? herd.home;
        // Each has had its head down about half of the time, here and there about the herd's place.
        for (const d of herd.each) for (let k = 0; k < 8; k++) {
            const a = chance() * 6.2832, r = 9 * Math.sqrt(chance()), q = meadow.cellUnder(herd.home[0] + r * Math.cos(a), herd.home[1] + r * Math.sin(a));
            if (q >= 0) d.eaten += bitten(grass, meadow.can, q, EATS * 0.5 * seconds / 8);
        }
        herd.drinks += Math.round(seconds / ((THIRST[0] + THIRST[1]) / 2));
        herd.thirst = within(THIRST, chance) * chance();
        if (grazing(world, about, ...herd.home) < HUNGRY) this.move(world, about);
        herd.fled = 0;
        for (const d of herd.each) {
            const [x, z] = spot(herd, about, 8);
            Object.assign(d, { x, z, yaw: chance() * 6.2832, to: null, way: null, run: false, going: 0, turn: 0, down: chance() < 0.7 ? 1 : 0, look: 0, left: 1 + 8 * chance() });
        }
    },
};
