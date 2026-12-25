// heights.js: a raster of elevations read at any fineness, as grids for the ground's
// tiles and as single heights.

import { boxFromMercator } from './frame.js';

const COARSEST = 32;  // samples along the shorter side, below which nothing is halved

export class Heights {
    /**
     * `raster` is a GeoRaster of metres in any system. With `sea`, what is at or below 0,
     * and what has no value, is water; it is taken to have one when it goes below -20 m.
     */
    constructor(raster, { sea } = {}) {
        if (!raster.crs) throw new Error('the raster of heights does not say which coordinate system it is in');
        const s = raster.range(0);
        if (s.min === null) throw new Error('the raster of heights is empty');
        this.raster = raster;
        this.sea = sea === undefined ? s.min < -20 : !!sea;
        this.low = this.sea ? 0 : s.min;
        this.high = Math.max(this.low + 1, s.max);
        this.lonlat = raster.crs === 4326;
        /** The box it covers, in Web Mercator. */
        this.box = bro.geo.warp(raster, { crs: 3857, width: 2, height: 2 }).bounds;
        /** Web Mercator's metres to a sample. */
        this.step = Math.min((this.box[2] - this.box[0]) / raster.width, (this.box[3] - this.box[1]) / raster.height);
        // Each half as fine as the one before.
        this.levels = [raster];
        for (let r = raster; Math.min(r.width, r.height) > COARSEST * 2;) {
            r = bro.geo.warp(r, { width: Math.ceil(r.width / 2), height: Math.ceil(r.height / 2), bounds: r.bounds, resampling: 'average' });
            this.levels.push(r);
        }
    }

    /** The coarsest copy whose samples are no farther apart than `step`, in Web Mercator's metres. */
    level(step) { return Math.max(0, Math.min(this.levels.length - 1, Math.floor(Math.log2(step / this.step) + 0.01))); }

    /**
     * Heights at the crossings of `n` by `n` cells of a square of Web Mercator, and at
     * `around` more on each side; rows from the north. NaN where there is none.
     */
    grid(box, n, around = 0) {
        const step = (box[2] - box[0]) / n, out = (around + 0.5) * step, side = n + 1 + around * 2;
        // Samples are at the middles of pixels, so the box is half a cell wider. Finer than
        // the raster it is a smooth surface through its samples.
        return bro.geo.warp(this.levels[this.level(step)], {
            crs: 3857, bounds: [box[0] - out, box[1] - out, box[2] + out, box[3] + out], width: side, height: side, resampling: step < this.step * 0.75 ? 'cubic' : 'bilinear',
        }).band(0);
    }

    /** Metres above the sea at a place, or null; `level` 0 is the raster itself. */
    at(place, level = 0) {
        const r = this.levels[Math.min(level, this.levels.length - 1)], p = this.lonlat ? place : bro.geo.transform(place, r.crs, 4326);
        return p ? r.at(p, 0, level ? 'bilinear' : 'cubic') : null;
    }
    /** The surface one stands on: water where the sea is, and the lowest ground where nothing is known. */
    ground(place, level) {
        const h = this.at(place, level);
        return h === null || h !== h ? this.low : this.sea && h < 0 ? 0 : h;
    }

    get bounds() { return boxFromMercator(this.box); }
}

/** Heights at the crossings of a square of the scene, read between them. */
export class Patch {
    constructor(frame, heights, x0, z0, size, n) {
        const [mx, my] = frame.toMerc(x0, z0), wide = size / frame.k;
        this.x0 = x0;
        this.z0 = z0;
        this.cell = size / n;
        this.n = n;
        this.w = n + 1;
        this.low = heights.low;
        this.sea = heights.sea;
        this.values = heights.grid([mx, my - wide, mx + wide, my], n);
    }
    /** Metres above the sea at x and z of the scene; NaN where there is none. */
    at(x, z) {
        const { n, w, values: v } = this, u = Math.max(0, Math.min(n, (x - this.x0) / this.cell)), t = Math.max(0, Math.min(n, (z - this.z0) / this.cell));
        const i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, Math.floor(t)), a = u - i, b = t - j, q = j * w + i;
        return (v[q] * (1 - a) + v[q + 1] * a) * (1 - b) + (v[q + w] * (1 - a) + v[q + w + 1] * a) * b;
    }
}
