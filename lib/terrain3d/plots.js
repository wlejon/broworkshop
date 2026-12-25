// plots.js: squares of ground about the eye, each filled once when it comes within reach
// and let go when it is well out of it.

export class Plots {
    /** `make(x0, z0, size)` gives what stands on a plot, or null; `drop(it)` lets it go. */
    constructor({ size, reach, make, drop = () => {} }) {
        Object.assign(this, { size, reach, make, drop });
        this.held = new Map();
        this.missing = [];
        /** Goes up when what is there changes. */
        this.version = 0;
    }

    /** Looks at what is within reach of an eye that is `high` metres over the ground. */
    look(x, z, high = 0) {
        const { size } = this, reach = Math.sqrt(Math.max(0, this.reach ** 2 - high * high)), wanted = [];
        const at = `${Math.floor(x / size * 4)},${Math.floor(z / size * 4)},${Math.round(reach / size * 4)}`;
        if (at === this.at && !this.missing.length) return;
        this.at = at;
        const far = (i, j) => Math.hypot(Math.max(i * size - x, 0, x - (i + 1) * size), Math.max(j * size - z, 0, z - (j + 1) * size));
        if (reach > 0) {
            for (let j = Math.floor((z - reach) / size); j <= Math.floor((z + reach) / size); j++) {
                for (let i = Math.floor((x - reach) / size); i <= Math.floor((x + reach) / size); i++) {
                    const d = far(i, j);
                    if (d < reach && !this.held.has(`${i},${j}`)) wanted.push([d, i, j]);
                }
            }
        }
        this.missing = wanted.sort((a, b) => a[0] - b[0]);
        for (const [key, plot] of this.held) {
            if (far(plot.i, plot.j) <= reach + size * 1.5) continue;
            this.held.delete(key);
            if (!plot.it) continue;
            this.drop(plot.it);
            this.version++;
        }
    }

    /** Fills the nearest one that is missing. */
    step() {
        const next = this.missing.shift();
        if (!next) return false;
        const [, i, j] = next, it = this.make(i * this.size, j * this.size, this.size);
        this.held.set(`${i},${j}`, { i, j, it });
        if (it) this.version++;
        return true;
    }

    * [Symbol.iterator]() { for (const p of this.held.values()) if (p.it) yield p.it; }

    clear() {
        for (const it of this) this.drop(it);
        this.held.clear();
        this.missing = [];
        this.at = null;
        this.version++;
    }
}

/** A number from 0 to 1 that is always the same for a place on a grid. */
export function chance(i, j, k) {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k + 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
