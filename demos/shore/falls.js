// falls.js — of the columns of water that come down (each a hand wide), the lengths of wave that fall, to be heard once each.
const WIDE = 7, WAITS = 0.12, SAME = 6, SOON = 1.6;

/** gather(t, columns) takes [x, z, tall] that have just fallen and gives the lengths that have by now: [{ x, z, tall, wide }]. */
export function createFalls() {
    const open = new Map();
    return (t, columns) => {
        for (const [x, z, tall] of columns) {
            const bin = Math.floor(x / WIDE);
            if (!open.has(bin)) open.set(bin, []);
            const mine = open.get(bin);
            // The wave that fell here a moment ago is still the same one, further in.
            let w = mine.find((o) => Math.abs(o.z - z) < SAME && t - o.last < SOON);
            if (!w) mine.push(w = { t, last: t, x: 0, z, tall: 0, n: 0, told: false });
            w.last = t; w.z = z;
            if (!w.told) { w.x += x; w.n++; w.tall = Math.max(w.tall, tall); }
        }
        const out = [];
        for (const [bin, mine] of open) {
            for (const w of mine) if (!w.told && t - w.t >= WAITS) { w.told = true; out.push({ x: w.x / w.n, z: w.z, tall: w.tall, wide: Math.min(1, w.n * 0.25 / WIDE) }); }
            open.set(bin, mine.filter((w) => t - w.last < SOON));
        }
        return out;
    };
}
