// lib/place/surface.js: a place as a grid of the ground's height and of what stands on it, and
// straight lines through it: the sun's, a road's noise, a look. x is metres east and y metres
// north of the box's corner in the south-west.

const DEGREE = 111195, MOST = 3e6;     // metres to a degree, and cells of the grid
const UNDER = 2.5;                     // below a tree's crown one sees and the sun shines through

export class Surface {
    /**
     * `box` is made a little larger, to whole cells. `buildings` is a layer with their
     * heights in `tall`; `trees` a layer of areas with `tall`.
     */
    constructor({ box, heights, buildings, tall, crowns, crownTall, cell = 2 }) {
        const [west, south, east, north] = box;
        this.kx = DEGREE * Math.cos((south + north) / 2 * Math.PI / 180);
        this.ky = DEGREE;
        const w = (east - west) * this.kx, h = (north - south) * this.ky;
        if (!(w > 0 && h > 0)) throw new RangeError('place: its box is empty');
        this.cell = Math.max(cell, Math.sqrt(w * h / MOST));
        this.cols = Math.ceil(w / this.cell);
        this.rows = Math.ceil(h / this.cell);
        this.wide = this.cols * this.cell;
        this.high = this.rows * this.cell;
        this.west = west;
        this.south = south;
        this.box = [west, south, west + this.wide / this.kx, south + this.high / this.ky];

        const n = this.cols * this.rows;
        this.ground = heights ? bro.geo.warp(heights, { crs: 4326, bounds: this.box, width: this.cols, height: this.rows, resampling: 'cubic' }).band(0) : new Float32Array(n);
        let sum = 0, known = 0;
        for (const v of this.ground) if (v === v) sum += v, known++;
        if (!known) throw new RangeError('place: the heights do not reach this place');
        this.unknown = 1 - known / n;
        if (known < n) for (let i = 0; i < n; i++) if (this.ground[i] !== this.ground[i]) this.ground[i] = sum / known;

        const burnt = (layer, value, background) => bro.geo.rasterize(layer, { width: this.cols, height: this.rows, bounds: this.box, crs: 4326, value, background }).band(0);
        /** The building at each cell, or -1. */
        this.building = buildings && buildings.length ? Int32Array.from(burnt(buildings, (p, i) => i, -1)) : new Int32Array(n).fill(-1);
        this.walls = Float32Array.from(this.building, (b) => (b < 0 ? 0 : tall[b]));
        this.crowns = crowns && crowns.length ? burnt(crowns, (p, i) => crownTall[i], 0) : new Float32Array(n);
        this.top = -Infinity;      // the highest there is, and the highest thing above its ground
        this.tallest = 0;
        for (let i = 0; i < n; i++) {
            const t = Math.max(this.walls[i], this.crowns[i]);
            if (t > this.tallest) this.tallest = t;
            if (this.ground[i] + t > this.top) this.top = this.ground[i] + t;
        }
    }

    xy([lon, lat]) { return [(lon - this.west) * this.kx, (lat - this.south) * this.ky]; }
    place(x, y) { return [this.west + x / this.kx, this.south + y / this.ky]; }
    within(x, y) { return x >= 0 && y >= 0 && x < this.wide && y < this.high; }
    /** The cell of a point; the nearest one for points outside. */
    at(x, y) {
        const c = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cell))), r = Math.min(this.rows - 1, Math.max(0, Math.floor((this.high - y) / this.cell)));
        return r * this.cols + c;
    }
    /** The ground's height, evenly between cells. */
    height(x, y) {
        const u = Math.min(this.cols - 1, Math.max(0, x / this.cell - 0.5)), v = Math.min(this.rows - 1, Math.max(0, (this.high - y) / this.cell - 0.5));
        const c = Math.min(this.cols - 2, Math.floor(u)), r = Math.min(this.rows - 2, Math.floor(v)), f = u - c, g = v - r, i = r * this.cols + c, z = this.ground;
        return (z[i] * (1 - f) + z[i + 1] * f) * (1 - g) + (z[i + this.cols] * (1 - f) + z[i + this.cols + 1] * f) * g;
    }
    /** How steep it is there, 0.1 for 10 m up in 100, over `across` metres. */
    steep(x, y, across = 20) {
        const d = across / 2;
        return Math.hypot(this.height(x + d, y) - this.height(x - d, y), this.height(x, y + d) - this.height(x, y - d)) / across;
    }
    /** A raster of this place's cells. */
    raster(values) { return bro.geo.raster({ width: this.cols, height: this.rows, bounds: this.box, crs: 4326, values }); }

    /**
     * How much of the sun reaches a point `up` metres above the ground: 1, 0 behind a house or
     * a hill, `through` behind a tree. The sun is towards (dx, dy), of length 1, and rises `rise`
     * metres in one.
     */
    light(x, y, dx, dy, rise, through, up = 1.2) {
        const { cell, ground, walls, crowns } = this, z0 = this.height(x, y) + up;
        // Close by, each cell; further away only hills are in the way.
        const near = Math.min(3000, (this.tallest + 5) / rise);
        let lit = 1;
        for (let d = cell / 2; ; d += d < near ? cell : cell * 8) {
            const px = x + dx * d, py = y + dy * d, z = z0 + rise * d;
            if (z > this.top || !this.within(px, py)) return lit;
            const i = this.at(px, py), over = z - ground[i];
            if (over < 0 && d > cell * 3) return 0;
            if (over < walls[i]) return 0;
            if (lit === 1 && over < crowns[i] && over > UNDER) lit = through;
        }
    }

    /**
     * What stands highest above the straight line between two points, given with their heights
     * above the sea: { over, metres, i, what }: how far above it (below 0 when nothing reaches
     * it), how far along, the cell, and 'house', 'tree' or 'hill'. Buildings with the numbers
     * `but` are not in the way. `trees` false leaves trees out.
     */
    between(x0, y0, z0, x1, y1, z1, { but, trees = true, step = this.cell } = {}) {
        const { ground, walls, crowns, building } = this, whole = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(whole / step));
        let over = -Infinity, at = 0, cell = -1, what = '';
        for (let k = 1; k < n; k++) {
            const t = k / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
            if (!this.within(px, py)) continue;
            const i = this.at(px, py), z = z0 + (z1 - z0) * t, b = building[i];
            let h = 0, kind = 'hill';
            if (b >= 0 && !(but && but.includes(b))) h = walls[i], kind = 'house';
            if (trees && crowns[i] > h && z - ground[i] > UNDER) h = crowns[i], kind = 'tree';
            const o = ground[i] + h - z;
            if (o > over) over = o, at = t * whole, cell = i, what = kind;
        }
        return { over, metres: at, i: cell, what };
    }

    /**
     * `between` for a great many lines, of houses and hills only: gives how far above the line,
     * and leaves how far along in `along`.
     */
    screen(x0, y0, z0, x1, y1, z1, step) {
        if (!this.roofs) this.roofs = this.ground.map((z, i) => z + this.walls[i]);
        const { roofs, cols, rows, cell } = this, whole = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(whole / step));
        const du = (x1 - x0) / cell / n, dv = (y0 - y1) / cell / n, dz = (z1 - z0) / n;
        let u = x0 / cell, v = (this.high - y0) / cell, z = z0, over = -Infinity, at = 0;
        for (let k = 1; k < n; k++) {
            u += du;
            v += dv;
            z += dz;
            const c = u | 0, r = v | 0;
            if (u < 0 || v < 0 || c >= cols || r >= rows) continue;
            const o = roofs[r * cols + c] - z;
            if (o > over) over = o, at = k;
        }
        this.along = at / n * whole;
        return over;
    }
}
