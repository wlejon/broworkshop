// index.js: a map's land as a 3D scene. README.md says how it is used.

import { Buildings } from './buildings.js';
import { Flight, facing, looking } from './flight.js';
import { BEND, boxFromMercator, boxToMercator, Frame } from './frame.js';
import { Heights } from './heights.js';
import { Labels } from './labels.js';
import { Land, lens } from './land.js';
import { Paint } from './paint.js';
import { savePicture } from './picture.js';
import { seenFrom, sight } from './sight.js';
import { lightAt, lightFrom, sunAt, yearAt } from './sun.js';
import { Trees } from './trees.js';

export { along, descend, facing, Flight, looking, orbit } from './flight.js';
export { Frame } from './frame.js';
export { Heights } from './heights.js';
export { lens } from './land.js';
export { filmOf, PAPERS } from './picture.js';
export { seenFrom, sight } from './sight.js';
export { exposureFor, lightAt, lightFrom, localTime, luxAt, sunAt, yearAt } from './sun.js';
export { byZoom, roadRules } from './strokes.js';
export { boxAround, lineOf, metresAlong } from './ways.js';

const WIDEST = 1600000;   // metres of land in one scene: past that the ground is no longer about level

const source = (name) => require('fs').readFileSync(bro.resolvePath(`/lib/terrain3d/shaders/${name}.bk`), 'utf8');
const program = (name) => ({ module: source(name), file: `lib/terrain3d/shaders/${name}.bk`, modules: { year: source('year'), ...(name === 'land' ? { fields: source('fields') } : {}) } });

export class Landscape {
    /**
     * `heights` is a GeoRaster of metres. `cover`, `over`, `background`: what lies on the
     * ground (paint.js); `buildings`: a layer of outlines, or a function from a box to one;
     * `trees`: those that are known one by one (trees.js); `labels` (labels.js); `center` and `bounds` in degrees, all of the raster when they are
     * not given; `steep`: how many times as high heights are drawn; `sea`: whether what is
     * below 0 m is water; `when`: a Date; `finest`: metres along the smallest tile.
     */
    constructor(scene, { heights, cover, over, background, buildings, trees = null, labels = [], center, bounds, steep = 1, sea, when = new Date(), finest = 180 }) {
        this.scene = scene;
        this.heights = heights instanceof Heights ? heights : new Heights(heights, { sea });
        const all = this.heights.box, want = bounds ? boxToMercator(bounds) : all;
        let box = [Math.max(all[0], want[0]), Math.max(all[1], want[1]), Math.min(all[2], want[2]), Math.min(all[3], want[3])];
        if (!(box[0] < box[2] && box[1] < box[3])) throw new Error('there are no heights in these bounds');
        const middle = boxFromMercator(box), c = center || [(middle[0] + middle[2]) / 2, (middle[1] + middle[3]) / 2];
        this.frame = new Frame(c, steep);
        const half = WIDEST / 2 / this.frame.k, { ox, oy } = this.frame;
        box = [Math.max(box[0], ox - half), Math.max(box[1], oy - half), Math.min(box[2], ox + half), Math.min(box[3], oy + half)];
        this.bounds = boxFromMercator(box);

        this.paint = new Paint({ cover, over, background });
        const { frame } = this, given = { frame, heights: this.heights, paint: this.paint };
        this.when = new Date(when);
        this.year = yearAt(this.when, c[1]);
        this.land = new Land(scene, { ...given, program: program('land'), box, finest });
        this.buildings = new Buildings(scene, { ...given, source: buildings, program: program('house') });
        this.trees = new Trees(scene, { ...given, program: program('tree'), cold: this.year.mean, buildings: this.buildings, given: trees });
        this.labels = new Labels(scene, { frame, heights: this.heights, list: labels });
        this.lamp = scene.createLight({ type: 'directional', direction: [0, -1, 0], color: [1, 1, 1], intensity: 1, castsShadow: true });
        scene.setMSAA(4);
        scene.setBounce(false);
        scene.setWind({ direction: [1, 0, 0.3], speed: 4 });
        this.setWhen(when);
    }

    // ---- places --------------------------------------------------------------------------------

    /** The drawn surface's y at x and z of the scene. */
    ground(x, z) { return this.frame.y(this.heights.ground(this.frame.place(x, z)), x, z); }
    /** [x, y, z] of a place, `over` metres of the scene above its ground. */
    at(place, over = 0) {
        const [x, z] = this.frame.xz(place);
        return [x, this.ground(x, z) + over, z];
    }
    /** The place under a point of the picture, from -1 to 1 across it and up it, or null for the sky. */
    pick(camera, u, v) {
        const l = lens({ ...camera, quaternion: camera.quaternion || looking(camera.position, camera.target) }), { eye } = l, d = [0, 1, 2].map((k) => l.ahead[k] + l.right[k] * u * l.tx + l.up[k] * v * l.ty), long = Math.hypot(...d);
        const over = (s) => { const x = eye[0] + d[0] * s, z = eye[2] + d[2] * s; return eye[1] + d[1] * s - this.ground(x, z); };
        // By steps as long as it is above the ground, then halved.
        let a = 0, high = over(0);
        if (high < 0) return null;
        for (let k = 0; k < 600; k++) {
            const b = a + Math.max(this.heights.step * this.frame.k * 0.5, 2, high * 0.35, a * long * 0.004) / long;
            if (b * long > 600000) return null;
            const h = over(b);
            if (h > 0) {
                a = b;
                high = h;
                continue;
            }
            let c = b;
            for (let i = 0; i < 24; i++) {
                const m = (a + c) / 2;
                if (over(m) > 0) a = m;
                else c = m;
            }
            return this.frame.place(eye[0] + d[0] * c, eye[2] + d[2] * c);
        }
        return null;
    }
    /** A camera over a place that looks along a heading and a pitch, in degrees. */
    pose(place, over, heading, pitch, fov = 50) {
        const position = this.at(place, over);
        return { position, target: position.map((v, k) => v + facing(heading, pitch)[k]), fov };
    }
    flight(keys, options) { return new Flight(this, keys, options); }

    // ---- light and the year ----------------------------------------------------------------------

    /** A Date: where the sun stands, how light it is, and what grows. */
    setWhen(when) {
        this.when = new Date(when);
        const { scene, frame } = this, place = frame.center, sun = this.sun = sunAt(this.when, place), light = lightAt(sun.altitude), dark = Math.max(0, Math.min(1, (-1 - sun.altitude) / 9));
        // Deep in the night a moon stands across from the sun.
        this.lamp.direction = lightFrom(light.moon ? { azimuth: (sun.azimuth + 150) % 360, altitude: 38 } : sun);
        this.lamp.intensity = light.power;
        this.lamp.color = light.moon ? [0.68, 0.85, 1] : [1, 1, 1];
        this.light = light;
        this.setAir();
        this.ev = light.ev;
        // Stars shine as they do; how bright they look goes by the exposure.
        scene.setStarfield(sun.altitude < -4 ? { starCount: 2000, starSize: Math.min(1, (-4 - sun.altitude) / 8) * 14 * 2 ** this.ev, rotation: (Number(this.when) / 86164091 % 1) * 2 * Math.PI } : null);
        scene.setExposure({ mode: 'fixed', ev: this.ev });
        scene.setToneMap({ mode: 'agx', whiteBalance: 7000 - 500 * dark, nightVision: 0.45 * dark });

        const year = this.year = yearAt(this.when, place[1]), dusk = Math.max(0, Math.min(1, (3 - sun.altitude) / 7));
        this.land.setUniforms({ seasons: [year.leaf, year.turn, year.fresh, year.dry], snow: year.snow, cold: year.mean });
        this.trees.setYear(year);
        // A lit window is a few times as bright as the picture's middle grey.
        this.buildings.setUniforms({ snow: year.snow, night: dusk, glow: 2.2 * 2 ** this.ev });
    }

    // The air as the eye has it: whole up to 2 km over the ground, a fifth of it from 40 km, or
    // all that is seen from up there is haze. Its tables are made again only when it is another.
    setAir(over = this.over || 0) {
        this.over = over;
        const far = Math.max(0, Math.min(1, Math.log(Math.max(over, 1) / 2000) / Math.log(20))), left = 1 - 0.8 * Math.round(far * 40) / 40;
        const { frame: { radius }, light } = this, { sea } = this.heights, share = Math.round(light.rayleigh * left * 100) / 100, turbidity = Math.round(light.turbidity * left * 20) / 20, air = `${radius},${share},${turbidity}`;
        if (this.aired === air) return;
        this.aired = air;
        // With less red taken by the ozone a dusk would be purple.
        this.scene.setAtmosphere({
            turbidity, rayleigh: [5.802e-6 * share, 13.558e-6 * share, 33.1e-6 * share], ozone: [1.85e-6, 1.2e-6, 0.1e-6],
            // The open sea is as shaders/land.bk has deep water, or the land's edge is seen in it.
            planetRadius: radius, planetCenter: [0, -radius, 0], groundWater: sea, groundAlbedo: sea ? [0.006, 0.022, 0.032] : [0.1, 0.12, 0.06], cloudCover: 0.15,
        });
    }

    /** Heights drawn so many times as high; the ground is made anew. */
    setSteep(steep) {
        if (steep === this.frame.steep) return;
        this.frame.steep = steep;
        this.renew();
        this.labels.place();
        this.setWhen(this.when);
    }
    /** Lets go of all ground, trees and houses; the next frames make them again. */
    renew() {
        this.land.renew();
        this.trees.renew();
        this.buildings.renew();
    }
    /** Another picture over the ground: { over, background }. What grows there stays. */
    setOver({ over = [], background = null }) {
        const old = this.paint, paint = new Paint({ over, background });
        paint.cover = old.cover;
        paint.wooded = old.wooded;
        if (old.lines.length) paint.lines = old.lines;
        this.land.renew(paint);
        this.trees.paint = this.paint = paint;
        old.close();
    }

    // ---- what is seen ---------------------------------------------------------------------------------

    /** Whether one place sees another: sight.js. */
    sight(from, to, options) { return sight(this.heights.raster, from, to, options); }
    /** Marks the ground that is seen from a place, by bro.geo.viewshed, and gives what seenFrom does. */
    showSeen(place, options) {
        const found = seenFrom(this.heights, place, options), { frame } = this, reach = found.reach, [x, z] = frame.xz(place), box = [x - reach, z - reach, x + reach, z + reach];
        const m = [...frame.toMerc(box[0], box[3]), ...frame.toMerc(box[2], box[1])], n = 1024;
        const v = bro.geo.warp(found.raster, { crs: 3857, bounds: m, width: n, height: n, resampling: 'nearest' }).band(0), data = new Uint8Array(n * n * 4);
        for (let i = 0; i < v.length; i++) {
            data[i * 4] = v[i] > 0.5 ? 255 : 0;
            data[i * 4 + 1] = v[i] === v[i] ? 255 : 0;
        }
        this.land.setSeen({ data, width: n, height: n, channels: 4 }, box);
        this.seen = found;
        return found;
    }
    hideSeen() {
        this.land.setSeen(null);
        this.seen = null;
    }

    // ---- frames ------------------------------------------------------------------------------------------

    // Sets the camera and gives what it sees.
    look(camera) {
        const { position, fov = 50, aspect } = camera, over = position[1] - this.ground(position[0], position[2]);
        const near = Math.max(0.5, Math.min(60, over * 0.08)), far = 1.2e6;
        this.setAir(Math.max(0, over));
        this.scene.setCamera({ ...(camera.quaternion ? { position, quaternion: camera.quaternion } : { position, target: camera.target }), fov, near, far, ...(aspect ? { aspect } : {}) });
        return { view: lens({ ...camera, quaternion: camera.quaternion || looking(position, camera.target), fov, aspect }), over: Math.max(0, over) };
    }

    /**
     * Once a frame: sets the camera ({ position, quaternion or target, fov, aspect }) and
     * makes what it brings into view, about `budget` ms at a time. `height`: the picture's in
     * CSS pixels, for the names.
     */
    update(camera, dt, height = 900, budget = 5) {
        const { view, over } = this.look(camera);
        this.land.update(view, dt, budget);
        // The ground first, then what stands on it.
        const rest = this.land.pending ? 0.8 : budget / 2;
        this.buildings.update(view.eye, over, rest);
        this.trees.update(view.eye, over, dt, rest);
        this.labels.update(view, height, dt);
        this.scene.setPendingWork('trees and houses', this.pendingThings);
        return view;
    }
    /** All that this camera sees, made now: for pictures and films. Tiles from files or the network are only there after `prepare`. */
    fill(camera, height = 900) {
        const { view, over } = this.look(camera);
        this.land.fill(view);
        this.buildings.fill(view.eye, over);
        this.trees.fill(view.eye, over);
        this.labels.update(view, height, 0, true);
        this.scene.setPendingWork('trees and houses', 0);
        return view;
    }
    /** The same, waiting for tiles that have to be fetched. */
    async prepare(camera, height) {
        const start = Date.now();
        this.fill(camera, height);
        while (this.land.pending && Date.now() - start < 60000) {
            await new Promise((r) => { requestAnimationFrame(() => r()); });
            this.fill(camera, height);
        }
    }
    get pendingThings() { return this.buildings.pending + this.trees.pending; }
    get pending() { return this.land.pending + this.pendingThings; }

    /** The picture of a camera as ImageData, all of it there. */
    picture(camera, { width = 1920, height = 1080 } = {}) {
        this.fill({ ...camera, aspect: width / height }, height);
        return this.scene.captureFrame(width, height);
    }
    /** And in a file, .png, .jpg or .pdf: picture.js. */
    save(path, camera, options) { return savePicture(this, path, camera, options); }

    close() {
        this.labels.close();
        this.buildings.close();
        this.trees.close();
        this.land.close();
        this.paint.close();
        this.lamp.destroy();
        this.scene.setPendingWork('trees and houses', 0);
    }
}
