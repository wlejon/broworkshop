// frame.js: from places on the Earth to metres in the scene, and back.
//
// The ground is laid out as Web Mercator has it, shrunk to true size at the frame's
// centre: x is east, z south, y up. It bends away from the centre as bro.geo.viewshed
// has it, the Earth's curve less the bending of light in air, so a straight line in the
// scene is a line of sight. That holds from any eye and with stretched heights, as a
// parabola less a straight line is the same parabola wherever it is taken from.

/** Metres that ground at a distance d lies below the level of the eye: BEND * d * d. */
export const BEND = (1 - 0.13) / (2 * 6371008.8);
const R = 6378137, RAD = Math.PI / 180, MOST = 85.05;

/** Longitude and latitude to Web Mercator's metres, and back. */
export const toMercator = ([lon, lat]) => [lon * RAD * R, R * Math.atanh(Math.sin(Math.max(-MOST, Math.min(MOST, lat)) * RAD))];
export const fromMercator = ([mx, my]) => [mx / R / RAD, Math.atan(Math.sinh(my / R)) / RAD];

/** A box [west, south, east, north] in degrees as one in Web Mercator. */
export const boxToMercator = (b) => [...toMercator([b[0], b[1]]), ...toMercator([b[2], b[3]])];
export const boxFromMercator = (b) => [...fromMercator([b[0], b[1]]), ...fromMercator([b[2], b[3]])];

export class Frame {
    /** `center` [lon, lat] is at x 0, z 0; heights are drawn `steep` times as high. */
    constructor(center, steep = 1) {
        this.center = center.slice(0, 2);
        this.steep = steep;
        /** Metres in the scene to one of Web Mercator. */
        this.k = Math.cos(center[1] * RAD);
        [this.ox, this.oy] = toMercator(center);
    }
    get bend() { return BEND; }

    /** x and z of a place. */
    xz(place) { return this.fromMerc(toMercator(place)); }
    fromMerc([mx, my]) { return [(mx - this.ox) * this.k, (this.oy - my) * this.k]; }
    toMerc(x, z) { return [this.ox + x / this.k, this.oy - z / this.k]; }
    /** The place at x and z. */
    place(x, z) { return fromMercator(this.toMerc(x, z)); }
    /** The box in degrees about a square of the scene. */
    box(x0, z0, x1, z1) { return [...this.place(x0, z1), ...this.place(x1, z0)]; }

    /** Where metres above the sea are drawn, at x and z. */
    y(metres, x, z) { return this.steep * (metres - BEND * (x * x + z * z)); }
    /** And how many metres above the sea a point of the scene is. */
    metres(x, y, z) { return y / this.steep + BEND * (x * x + z * z); }
    /** [x, y, z] of a place at so many metres above the sea. */
    at(place, metres = 0) {
        const [x, z] = this.xz(place);
        return [x, this.y(metres, x, z), z];
    }

    /** The radius of the sphere that the sea is in the scene, touching y 0 at the centre. */
    get radius() { return 1 / (2 * BEND * this.steep); }
}
