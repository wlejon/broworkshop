// stand.js: where a photographer stands in a room, and which way they look.

import { placeOf } from './furnish.js';
import { add, dist, dot, sub, unit } from './plane.js';
import { Ground } from './ways.js';

const RAYS = 48, REACH = 14;       // looks round about from a place, and how far one goes (m)

/**
 * The place in a room with the most of it in view of a lens `wide` degrees across, best with its windows
 * in the picture: { at, to }, `to` a metre on. Stairs and what is taller than `eye` metres stand in the
 * view; nothing is within `clear` metres, nor a wall's edge within 0.8 m before the lens.
 */
export function standIn(building, room, { wide = 76, eye = 1.5, clear = 0.28 } = {}) {
    const ground = new Ground(building, room.storey), { plan, w, cell } = ground, index = plan.rooms.indexOf(room), blind = new Uint8Array(ground.free.length);
    for (const ring of [...plan.stairs.flatMap((s) => s.stands), ...plan.storey.furniture.filter((f) => f.height > eye - 0.1).map(placeOf)]) ground.fill([ring], (c) => { blind[c] = 1; });
    const far = (p, d) => { let r = 0; for (; r < REACH; r += cell) { const c = ground.at(add(p, d, r + cell)); if (c < 0 || ground.room[c] !== index || blind[c]) break; } return r; };
    const ways = Array.from({ length: RAYS }, (_, i) => { const a = 2 * Math.PI * i / RAYS; return [Math.cos(a), Math.sin(a)]; }), half = Math.floor(wide / 2 / (360 / RAYS));
    const windows = room.openings.filter((o) => o.glass).map((o) => o.middle);
    const search = (need) => {
        let best = null;
        for (let c = 0; c < ground.room.length; c++) {
            // (Every other square each way is enough.)
            if (ground.room[c] !== index || !ground.free[c] || ground.off[c] < need || c % w % 2 || Math.floor(c / w) % 2) continue;
            const at = ground.place(c), reach = ways.map((d) => far(at, d)), seen = windows.map((p) => { const d = unit(sub(p, at)); return { d, l: dist(p, at), open: far(at, d) > dist(p, at) - 0.5 }; });
            for (let i = 0; i < RAYS; i++) {
                let view = 0, near = REACH;
                for (let k = -half; k <= half; k++) { const r = reach[(i + k + RAYS) % RAYS]; view += r * r; near = Math.min(near, r); }
                const lit = seen.filter((s) => s.open && s.l > 1 && dot(s.d, ways[i]) > Math.cos((wide / 2 - 8) * Math.PI / 180)).length;
                const worth = view * (1 + 0.4 * Math.min(2, lit)) * Math.min(1, near / 0.8) ** 2;
                if (!best || worth > best.worth) best = { worth, at, to: add(at, ways[i]) };
            }
        }
        return best;
    };
    return search(clear) || search(0) || { at: room.middle, to: add(room.middle, [1, 0]) };
}
