// strewn.js — what lies and grows about the halt: the ballast's loose stones,
// the pasture, the rank grass no beast can come at, and the birches.
import { layStones } from "/lib/nature/stones.js";
import { sow } from "/lib/nature/sward.js";
import { growBirches } from "/lib/nature/birches.js";
import { eachSite, layAbout } from "/app/around.js";
import { byHouse } from "/app/country.js";
import { PLATFORM, across, fromLane, fromPath, landAt, lineAt, noise, random, smooth } from "/app/land.js";

/** Both add what follows the eye to `about`, functions of where it is. */
export function createBallast(scene, scans, about) {
    const maps = { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.rock.matter };
    const look = { size: 0.7, fine: 0.6, moss_share: 0, bedded: 0, earthy: 0.12 };
    return layStones(scene, layAbout, [
        { name: 'ballast', sort: 0, kinds: 4, thick: 260, least: 0.022, most: 0.046, worn: 0.1, rings: [8, 5, 3], reach: [2.2, 6, 26], cell: 3, look },
    ], about, {
        maps, look: { hearth: [1e5, 1e5], tide: 0 },
        wants: (x, z, side) => Math.abs(across(x + side / 2, z + side / 2)) < 4.2 + side,
    });
}

export function createGrass(scene, about) {
    const pasture = [0.95, 1.1, 0.9], rank = [1.35, 1.3, 1.25];
    return sow(scene, layAbout, [
        { name: 'pasture', sort: 0, kinds: 4, thick: 80, cell: 2, tall: 0.13, tint: pasture, sways: 0.02, levels: [[42, 6, 1.1, 0.09, 1.6], [34, 3, 1.3, 0.09, 5], [22, 1, 2.4, 0.1, 15]] },
        { name: 'mid pasture', sort: 0, kinds: 3, thick: 14, cell: 6, tall: 0.15, tint: pasture, sways: 0.02, levels: [[34, 3, 1.3, 0.12, 5], [22, 1, 3, 0.16, 18], [12, 1, 5, 0.22, 50]] },
        { name: 'rank', sort: 1, kinds: 4, thick: 26, cell: 3, tall: 0.5, tint: rank, sways: 0.13, levels: [[46, 10, 1.1, 0.10, 3.5], [40, 6, 1.3, 0.10, 9], [26, 4, 2.2, 0.12, 24], [14, 2, 4.2, 0.14, 60]] },
    ], about, (x, z, side) => Math.abs(across(x + side / 2, z + side / 2)) > 2 - side / 2);
}

/** The birches: some by the halt where they are wanted, a thin row along the line, and copses in the fields. */
export async function createBirches(scene, scans) {
    const rnd = random(4410), stands = [];
    const plant = (x, z, h) => stands.push([x, landAt(x, z), z, h]);
    const clear = (x, z, r) => stands.every((s) => Math.hypot(s[0] - x, s[2] - z) > r);
    for (const [x, z, h] of [[12.5, 12.5, 10.5], [14.8, 15.5, 8.5], [11.6, 17.5, 9.4], [15.5, -25, 11], [17.6, -28.5, 9], [-13, -12, 11.5], [-15.5, -16, 9], [-12.2, 9, 10], [-14, -44, 10.5], [15.8, 24, 12]]) plant(x, z, h);
    const place = () => { const z = (rnd() - 0.5) * 900, side = rnd() < 0.5 ? -1 : 1; return [lineAt(z) + side * (10 + 260 * rnd() ** 1.8), z]; };
    eachSite(30000, 1, place, (i, x, z, y, slope, soil) => {
        const u = Math.abs(across(x, z));
        if (soil < 0.9 || slope > 0.7 || fromLane(x, z) < 6 || fromPath(x, z) < 5) return;
        if ((x > 0 && x < 24 && z > PLATFORM.z0 - 12 && z < PLATFORM.z1 + 8) || byHouse(x, z, 10)) return;
        const grove = noise(x / 34, 4.4, z / 34) + 0.35 * noise(x / 9, 2.2, z / 9), row = 0.22 * smooth(17, 11, u);
        if (rnd() > 0.4 * smooth(0.3, 0.75, grove) + row || !clear(x, z, 2.6)) return;
        plant(x, z, 6 + 7 * rnd());
    });
    return { nodes: await growBirches(scene, { birches: stands, bark: scans.bark, rnd }), stands };
}
