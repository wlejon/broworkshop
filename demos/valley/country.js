// country.js — the valley's land as it is drawn: made of the world's course and
// its meadow, kept nowhere, and made again where either has changed.
import { carve } from "/lib/nature/carve.js";
import { layOver } from "/lib/nature/around.js";
import { noise, smooth } from "/lib/nature/noise.js";
import { hills, loadHills } from "/app/world/hills.js";
import { CELL as FINE, RISE } from "/app/world/solid.js";
import { bed, broadOf, cellAt, courseModule, createLand, foot, FARTHEST, FOOT, MEADOW, REACH } from "/app/world/land.js";

const { across: ACROSS, along: ALONG } = MEADOW, CELLS = 1024;
/** What is covered by the things standing there, in the cells of solid.js: tiles of SIDE x SIDE of them, WAY x WAY tiles in all, as many as ROOM of them with anything in them. */
const SIDE = 32, WAY = 288, ROOM = 384;
/** How much a cell's grass has changed before it is worth drawing again. */
const SEEN = 0.04;

/** The hills, worn on the GPU from the stream's valley as it was at first (carve.js). */
export function carved() {
    const first = createLand([], null);
    return carve(REACH, (x, z) => {
        const f = first.pastEdge(x, z) - 5;
        if (f < FOOT[0]) return [foot(x, z, Math.max(0, f)), -1];
        // Past the crest it falls away to another valley.
        if (Math.abs(x) > REACH - 3) return [70 + 40 * noise(z / 160, 8.8, 1.1), -1];
        return [foot(x, z, f, 3), smooth(10, 150, f) * (1 - 0.8 * smooth(380, 560, f)) * (0.85 + 0.5 * noise(x / 210, 2.9, z / 210))];
    });
}

/**
 * The country for a stream by `course`: { land (land.js's, over the worn
 * hills), laying (around.js's), told (carve.js's), grown (what ground.bk reads
 * of the meadow) }. cover(solids) has no grass grow through what lies on the
 * ground (solid.js's), and says whether that is any different. turn(course) has the stream run by another; grow(grass)
 * takes the meadow's grass, and says whether it looks any different.
 */
export async function createCountry(course) {
    // (How high they are is written down, the same for everyone; what the ground on them is like is worked out here.)
    const [worn1] = await Promise.all([carved(), loadHills(REACH)]);
    // The worn hills, and the meadow after them, as land.bk has them.
    const meadow = new Float32Array(ALONG + ACROSS * ALONG), COVER = CELLS * CELLS + meadow.length, all = new Float32Array(COVER + WAY * WAY + (ROOM + 1) * SIDE * SIDE);
    worn1.worn.destroy();
    all.set(hills());
    const places = new Float32Array(2 * ACROSS * ALONG);
    for (let j = 0, q = 0; j < ALONG; j++) {
        meadow[j] = bed(cellAt(0, j)[1]);
        for (let i = 0; i < ACROSS; i++, q++) places.set(cellAt(i, j), 2 * q);
    }
    meadow.fill(1, ALONG);
    all.set(meadow, CELLS * CELLS);
    const worn = bro.kernel.createBuffer(all), grown = bro.kernel.createBuffer(meadow);
    const land = Object.assign(createLand(course), { REACH, worn });
    const laying = await layOver(land, 'lay');

    let can = null, covering = [];
    const country = {
        land, laying, grown, told: worn1.told,
        turn(to) {
            land.course = to;
            bro.kernel.reload({ course: courseModule(to) });
            // (What each cell can bear, with nothing taken off for what has grown.)
            can = laying.landOf(places).filter((_, i) => i % 4 === 3);
        },
        grow(grass) {
            let most = 0;
            for (let q = 0; q < grass.length; q++) {
                // Where nothing can grow it is as bare as a bed by the stream, and as it ever was away from it.
                const is = can[q] < 0.05 ? (land.pastEdge(places[2 * q], places[2 * q + 1]) < 5 ? 0 : 1) : Math.min(1, grass[q] / can[q]);
                const off = Math.abs(is - meadow[ALONG + q]);
                if (off > most) most = off;
                next[q] = is;
            }
            if (most < SEEN) return false;
            meadow.set(next, ALONG);
            all.set(meadow, CELLS * CELLS);
            worn.write(all);
            grown.write(meadow);
            return true;
        },
        cover(solids) {
            if (solids.length === covering.length && solids.every((s, i) => s === covering[i])) return false;
            covering = solids;
            // (Where each tile's cells are, 0 for one with nothing in it; then the cells.)
            const map = new Float32Array(all.length - COVER);
            let used = 0;
            for (const { cells, base } of solids) for (const [key, { full }] of cells) {
                const [i, k] = key.split(',').map(Number), low = full.indexOf(1), ti = Math.floor(i / SIDE) + WAY / 2, tk = Math.floor(k / SIDE) + WAY / 2;
                if (low < 0 || ti < 0 || tk < 0 || ti >= WAY || tk >= WAY) continue;
                if (base + low * RISE - land.landAt((i + 0.5) * FINE, (k + 0.5) * FINE) > 0.15) continue;
                const tile = tk * WAY + ti;
                if (!map[tile]) { if (used === ROOM) continue; map[tile] = ++used; }
                map[WAY * WAY + map[tile] * SIDE * SIDE + (k - (tk - WAY / 2) * SIDE) * SIDE + i - (ti - WAY / 2) * SIDE] = 1;
            }
            all.set(map, COVER);
            worn.write(all);
            return true;
        },
        /** Whether the stream could ever run within `far` m of the square `side` m wide at (x0, z0). */
        byStream: (x0, z0, side, far) => Math.abs(x0) < REACH && Math.abs(z0) < REACH && Math.abs(x0 + side / 2 - bed(z0 + side / 2)) < FARTHEST + Math.max(0, broadOf(land.course, z0 + side / 2)) + far + side,
        within: (x0, z0) => Math.abs(x0) < REACH && Math.abs(z0) < REACH,
    };
    const next = new Float32Array(ACROSS * ALONG);
    country.turn(course);
    return country;
}

/**
 * Lay all that lies about the eye anew: it goes off the land, where everything
 * is given up, and comes back. (`about`: layAbout's functions.)
 */
export function relay(about, eye) {
    for (const lay of about) { lay([2 * REACH, 0, 2 * REACH]); lay(eye); }
}
