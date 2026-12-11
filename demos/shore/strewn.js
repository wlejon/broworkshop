// strewn.js — what lies and grows on the cove: the blocks and shingle under
// its cliffs, the marram on its dunes, the turf on its heads.
import { layStones } from "/lib/nature/stones.js";
import { sow } from "/lib/nature/sward.js";
import { layAbout } from "/app/around.js";
import { inland, landAt } from "/app/land.js";

/** Both add what follows the eye to `about`, functions of where it is. */
export function createStones(scene, scans, about) {
    const maps = { rock: scans.tide.matter, rock_relief: scans.tide.relief, moss: scans.tide.matter }, TIDE = 1.7;
    const look = { size: 1.1, fine: 0.5, moss_share: 0, bedded: 0.8 };
    return layStones(scene, layAbout, [
        { name: 'shingle', sort: 0, kinds: 3, thick: 60, least: 0.022, most: 0.07, worn: 0.85, rings: [12, 6, 3], reach: [2.4, 6, 34], cell: 4, down: 0.75, look },
        { name: 'cobbles', sort: 0, kinds: 4, thick: 9, least: 0.07, most: 0.28, worn: 0.75, rings: [36, 18, 7], reach: [4, 14, 110], cell: 8, look },
        { name: 'blocks', sort: 1, kinds: 4, thick: 0.3, least: 0.3, most: 1.7, worn: 0.15, rings: [70, 30, 12], reach: [10, 34, 420], cell: 16, look: { ...look, size: 2.1, bedded: 0.3 } },
    ], about, {
        maps, look: { hearth: [1e5, 1e5], tide: TIDE },
        wants: (x, z, side) => { const y = landAt(x + side / 2, z + side / 2); return y > -2 - side / 2 && y < 5 + side && inland(x + side / 2, z + side / 2) < 24 + side; },
    });
}

export function createGrass(scene, about) {
    return sow(scene, layAbout, [
        { name: 'marram', sort: 0, kinds: 4, thick: 13, cell: 3, tall: 0.72, tint: [1.6, 1.4, 1.9], sways: 0.2, levels: [[46, 10, 1.2, 0.11, 3.5], [46, 6, 1.3, 0.11, 9], [30, 4, 2.2, 0.12, 24], [16, 2, 4.2, 0.13, 50]] },
        { name: 'far marram', sort: 0, kinds: 3, thick: 6, cell: 12, tall: 0.8, tint: [1.6, 1.4, 1.9], sways: 0.2, levels: [[40, 7, 1.3, 0.12, 9], [26, 3, 2.6, 0.16, 30], [14, 2, 7, 0.24, 80], [7, 1, 15, 0.3, 220]] },
        { name: 'turf', sort: 1, kinds: 4, thick: 90, cell: 2, tall: 0.12, tint: [1.15, 1.2, 1.1], sways: 0.02, levels: [[42, 6, 1.1, 0.09, 1.6], [34, 3, 1.3, 0.09, 5], [22, 1, 2.4, 0.1, 14]] },
        { name: 'mid turf', sort: 1, kinds: 3, thick: 16, cell: 6, tall: 0.13, tint: [1.15, 1.2, 1.1], sways: 0.02, levels: [[34, 3, 1.3, 0.12, 5], [22, 1, 3, 0.16, 18], [12, 1, 5, 0.22, 44]] },
    ], about, (x, z, side) => inland(x + side / 2, z + side / 2) > 6 - side);
}
