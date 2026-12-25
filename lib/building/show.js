// show.js: a building in a bro.scene: whole or cut open over a floor, in the light of a date and place,
// looked at from outside or walked through at eye height.
//
//     const stage = new Stage(canvas.getContext('scene'), building, { when: localTime('2026-06-21', 15, 10) });
//     scene.setCamera(stage.outside(225, 20));
//     stage.cutAt(0); scene.setCamera(stage.above(0));
//     const walk = stage.walk(); scene.setCamera(walk.pose(12));

import { lightAt, lightFrom, sunAt } from '/lib/terrain3d/sun.js';
import { garden, GRASS, GREEN, LAND } from './garden.js';
import { Grounds } from './garden/grounds.js';
import { gardenSolids } from './garden/scene.js';
import { Indoors } from './indoors.js';
import { add, boxOf, dist, dot, edgesOf, inside, offRing, RAD, sub, within } from './plane.js';
import { LOOKS, solids } from './solids.js';
import { standIn } from './stand.js';
import { exitsOf, Ground, reached } from './ways.js';

export { localTime } from '/lib/terrain3d/sun.js';
const EYE = 1.62, PACE = 0.95;     // metres over the floor, and a second
const SKY = 0.48;                  // the sky's brightness (nits) for the exposure outside, 2 to the EV
const HELD = 0.16;                 // the share of the land's light that a window lets through to an eye inside
const OUTSIDE = 0.25;              // the bounce light's voxels (m)
const scene3 = ([x, y], z) => [x, z, -y];
// The room a pose stands in, or the nearest from a doorway; null outside.
function roomAt(building, { eye: [x, h, y], inside: indoors }) {
    if (!indoors) return null;
    let n = building.storeys.length - 1;
    while (n > 0 && building.level(n) > h - 1) n--;
    const { rooms } = building.plan(n);
    return rooms.find((r) => within([x, -y], r.ring, r.holes)) || rooms.slice().sort((a, b) => offRing([x, -y], a.ring) - offRing([x, -y], b.ring))[0] || null;
}

export class Stage {
    /** `when`: a Date; `looks` go over LOOKS by the material's name; without `ground` it stands on nothing, without `planting` on grass alone; `sky: false` leaves light and sky to the page. A building with a garden of its own has that about it, as it is after `year` years in a `month`. */
    constructor(scene, building, { when = new Date(), looks = {}, ground = true, planting = true, furniture = true, sky = true, year = 5, month = 6 } = {}) {
        Object.assign(this, { scene, building, looks: { ...LOOKS, ...GREEN, ...looks }, furniture, sky, nodes: [], within: false, room: null, indoors: null });
        const box = boxOf(building.plan(0).outline);
        this.middle = box.middle;
        this.radius = Math.hypot(...box.size) / 2;
        this.high = building.level(building.storeys.length - 1) + building.storeys[building.storeys.length - 1].height + (building.cover ? Math.max(0, building.cover.top) : 0);
        this.land = [];
        if (ground) this.setSeason({ year, month, planting });
        if (sky) this.lamp = scene.createLight({ type: 'directional', direction: [0, -1, 0], color: [1, 1, 1], intensity: 1, castsShadow: true });
        if (sky) { scene.setMSAA(4); scene.setTemporalAA({ sharpness: 0.3 }); scene.setBounce({ voxel: OUTSIDE }); }
        this.showAll();
        this.setWhen(when);
    }
    /** The garden as it is after so many years, in a month (1 to 12). */
    setSeason({ year = 5, month = 6, planting = true } = {}) {
        const own = Grounds.of(this.building);
        for (const n of this.land) n.destroy();
        this.land = (own ? gardenSolids(own, { year, month }) : garden(this.building, { planting })).map(({ name, material, mesh }) => this.scene.createMesh({ name, ...mesh, ...this.looks[material] }));
        return this;
    }
    put(list) {
        for (const n of this.nodes) n.destroy();
        this.nodes = list.map(({ name, material, mesh }) => this.scene.createMesh({ name, ...mesh, ...this.looks[material] }));
        if (this.within) this.panes();
        return this;
    }
    /** The whole building with its roof. */
    showAll() { this.open = null; return this.put(solids(this.building, { furniture: this.furniture })); }
    /** Open over storey `n`, its walls cut at `height` over its floor. */
    cutAt(n, height = 1.25) { this.open = n; return this.put(solids(this.building, { upTo: n, cut: height, furniture: this.furniture })); }
    /** After the building has been changed. */
    renew() {
        this.dark();
        this.room = null;
        if (this.open === null) this.showAll(); else this.cutAt(this.open);
        return this.expose();
    }

    /** The light of a moment, a Date: the sun as it stands over the building's place, turned with its north. */
    setWhen(when) {
        this.when = new Date(when);
        this.sun = sunAt(this.when, this.building.site.place);
        if (!this.sky) return this;
        const { scene } = this, light = lightAt(this.sun.altitude), north = this.building.site.north;
        this.lamp.direction = lightFrom(light.moon ? { azimuth: (this.sun.azimuth + 150 - north + 360) % 360, altitude: 38 } : { azimuth: (this.sun.azimuth - north + 360) % 360, altitude: this.sun.altitude });
        this.lamp.intensity = light.power;
        this.lamp.color = light.moon ? [0.68, 0.85, 1] : [1, 1, 1];
        scene.setAtmosphere({ turbidity: light.turbidity, groundAlbedo: GRASS, seaLevel: LAND, cloudCover: 0.15 });
        this.ev = light.ev;
        scene.setToneMap({ mode: 'agx', whiteBalance: this.within ? 6900 : 0 });
        this.dark();
        this.expose();
        return this;
    }
    /** Whether the eye is in the building, and in which room: indoors the windows and lamps give their light, and the exposure is the room's. */
    expose(within = this.within, room = this.room) {
        const turned = within !== this.within;
        this.within = within;
        this.room = within ? room : null;
        if (!this.sky) return this;
        if (within) this.lights.shine(); else this.lights.close();
        if (turned) {
            // Walls are thinner than the bounce light's own voxels: they must be small, or light goes through.
            this.scene.setBounce({ voxel: within ? 0.1 : OUTSIDE });
            this.scene.setToneMap({ mode: 'agx', whiteBalance: within ? 6900 : 0 });
            // Where things stand on the floor and against each other it is darker.
            this.scene.setSSAO(within ? { radius: 0.35, intensity: 1.3, bias: 0.004 } : { enabled: false });
            this.panes();
        }
        this.scene.setExposure({ mode: 'fixed', ev: this.evFor(within ? this.room || this.building.rooms[0] : null) });
        return this;
    }
    // The light in the rooms, worked out once until the building or the hour changes.
    get lights() { return this.indoors ??= new Indoors(this.scene, this.building, { nits: SKY * 2 ** this.ev }); }
    dark() { if (this.indoors) this.indoors.close(); this.indoors = null; }
    /** The exposure for a room, or for outside without one. */
    evFor(room) { return room && this.sky ? this.lights.evOf(room) : this.ev; }
    // From inside, the land in the windows is held back, as a photographer does it.
    panes() { for (const n of this.nodes) if (n.name.startsWith('glass,')) n.setMaterial({ color: this.within && this.sky ? [0.01, 0.01, 0.01, 1 - HELD] : this.looks.glass.color }); }

    // ---- Cameras, for scene.setCamera ----

    /** From outside, from a compass bearing (225 is from the south-west), `pitch` degrees up. */
    outside(bearing = 225, pitch = 18, { fov = 38, far = 1 } = {}) {
        this.expose(false);
        const a = (bearing - this.building.site.north) * RAD, d = Math.max(this.radius, this.high * 0.75) * 1.25 / Math.tan(fov / 2 * RAD) * far, target = scene3(this.middle, this.high * 0.42);
        return { fov, near: 0.2, far: 4000, target, eye: [target[0] + Math.sin(a) * Math.cos(pitch * RAD) * d, Math.max(0.6, target[1] + Math.sin(pitch * RAD) * d), target[2] - Math.cos(a) * Math.cos(pitch * RAD) * d] };
    }
    /** Down onto an opened floor, aslant from the bottom of the plan. */
    above(n = this.open || 0, { fov = 34, pitch = 58 } = {}) {
        this.expose(false);
        const target = scene3(this.middle, this.building.level(n) + 0.5), d = this.radius * 1.22 / Math.tan(fov / 2 * RAD);
        return { fov, near: 0.2, far: 600, target, eye: [target[0] + d * 0.12, target[1] + Math.sin(pitch * RAD) * d, target[2] + Math.cos(pitch * RAD) * d] };
    }
    /** Standing in a room, by its id or name, where most of it is in view through a 24 mm lens. */
    inRoom(which, { fov = 53, eye = 1.5 } = {}) {
        const room = this.building.rooms.find((r) => r.id === which || r.name === which);
        if (!room) throw new RangeError(`building: there is no room '${which}': ${this.building.rooms.map((r) => r.name).join(', ')}`);
        this.expose(true, room);
        const { at, to } = standIn(this.building, room, { eye }), z = this.building.level(room.storey) + eye;
        return { fov, near: 0.05, far: 4000, eye: scene3(at, z), target: scene3(to, z - 0.05) };
    }
    /** The walk through: walkOf, its poses setting the light and the exposure too, which goes over from room to room. */
    walk(options) {
        const w = walkOf(this.building, options), step = 0.25, rooms = [];
        const evAt = (i) => this.evFor(rooms[i] ??= roomAt(this.building, w.pose(i * step)));
        const mean = (t) => { let sum = 0, n = 0; for (let i = Math.max(0, Math.ceil((t - 1.5) / step)); i <= Math.min(w.seconds, t + 1.5) / step; i++) { sum += evAt(i); n++; } return n ? sum / n : this.ev; };
        return { ...w, pose: (t) => { const p = w.pose(t); this.expose(p.inside); if (this.sky) this.scene.setExposure({ mode: 'fixed', ev: mean(Math.max(0, Math.min(w.seconds, t))) }); return p; } };
    }
    /** What a camera sees, as ImageData, once `settle` frames have gathered the light that goes from wall to wall. */
    picture(camera, { width = 1600, height = 900, settle = this.within ? 120 : 40 } = {}) {
        this.scene.setCamera({ ...camera, aspect: width / height });
        for (let i = 0; i < settle; i++) this.scene.captureFrame(width, height);
        return this.scene.captureFrame(width, height);
    }
    close() {
        this.dark();
        for (const n of [...this.nodes, ...this.land, this.lamp]) if (n) n.destroy();
        this.nodes = this.land = [];
        this.lamp = null;
    }
}

// ---- The walk ----

/**
 * A walk from the front door through every room, floor by floor, round the furniture and up the stairs:
 * { seconds, stops: [{ t, room, storey }], pose(t) }, a pose being options for scene.setCamera with `inside`.
 */
export function walkOf(building, { pace = PACE, eye = EYE, pause = 2.4, fov = 68 } = {}) {
    const samples = [], stops = [], step = 0.1, exits = exitsOf(building), door = exits.find((o) => o.kind === 'front door') || exits[0];
    if (!door) throw new Error('building: there is no door to come in by');
    // Along points [x, y, z], a sample every tenth of a second, looking where one goes.
    const go = (points) => {
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1], b = points[i], l = Math.hypot(...b.map((v, k) => v - a[k])), n = Math.max(1, Math.round(l / pace / step));
            if (l > 1e-3) for (let k = 1; k <= n; k++) samples.push({ at: a.map((v, j) => v + (b[j] - v) * k / n), yaw: null });
        }
    };
    const here = () => samples[samples.length - 1].at, look = (p, seconds) => { const a = here(), yaw = Math.atan2(p[1] - a[1], p[0] - a[0]); for (let k = 0; k < seconds / step; k++) samples.push({ at: a, yaw }); };
    const out = building.outward(door.edge), start = add(door.middle, out, 3.2);
    samples.push({ at: [...start, -0.15], yaw: null });
    go([[...start, -0.15], [...add(door.middle, out, 0.6), -0.15], [...door.middle, 0]]);
    let from = add(door.middle, out, -0.7);
    building.storeys.forEach((_, n) => {
        const ground = new Ground(building, n), z = building.level(n), clear = 0.25, { plan } = ground, left_ = new Set(plan.rooms.map((r, i) => i).filter((i) => plan.rooms[i].use !== 'hall'));
        let c = ground.near(from, clear, 2);
        if (c < 0) return;
        go([here(), [...ground.place(c), z]]);
        // Always on to the nearest room not yet seen.
        for (;;) {
            const ways = ground.ways([{ c }], clear), best = new Map();
            for (let k = 0; k < ground.room.length; k++) {
                const r = ground.room[k];
                if (!left_.has(r) || !reached(ways.length[k])) continue;
                const roomy = Math.min(ground.off[k], 0.7) - ways.length[k] * 0.02, had = best.get(r);
                if (!had || roomy > had.roomy) best.set(r, { k, roomy, far: ways.length[k] });
            }
            const next = [...best].sort((a, b) => a[1].far - b[1].far)[0];
            if (!next) break;
            const [r, { k }] = next, room = plan.rooms[r];
            go(ground.line(ways, k).map((p) => [...p, z]));
            left_.delete(r);
            stops.push({ t: samples.length * step, room: room.name, storey: n });
            const lit = room.openings.find((o) => o.glass), corners = room.ring.slice().sort((p, q) => dist(q, here()) - dist(p, here()));
            look(corners[0], pause / 2);
            look(lit ? lit.middle : corners[1] || corners[0], pause / 2);
            c = k;
        }
        const stair = plan.stairs[0];
        if (!stair) return;
        const ways = ground.ways([{ c }], clear), foot = ground.near(add(stair.foot, stair.out, -0.4), clear, 0.9);
        if (foot < 0 || !reached(ways.length[foot])) return;
        go(ground.line(ways, foot).map((p) => [...p, z]));
        go([here(), ...stair.line.map(([x, y, h]) => [x, y, z + h])]);
        from = add(stair.top, stair.head, 0.45);
    });
    smooth(samples);
    const seconds = (samples.length - 1) * step, { outline } = building.plan(0);
    return {
        seconds, stops,
        pose(t) {
            const s = Math.max(0, Math.min(samples.length - 1, t / step)), i = Math.min(samples.length - 2, Math.floor(s)), k = s - i, a = samples[i], b = samples[i + 1], mix = (u, v) => u + (v - u) * k;
            const p = [mix(a.at[0], b.at[0]), mix(a.at[1], b.at[1])], z = mix(a.at[2], b.at[2]) + eye, yaw = mix(a.turn, b.turn), d = [Math.cos(yaw), Math.sin(yaw)];
            return { fov, near: 0.05, far: 4000, eye: scene3(p, z), target: scene3(add(p, d), z - 0.06), inside: inside(p, outline) };
        },
    };
}

// Turns rounded and the head going on evenly: `turn` is the direction looked in, without leaps.
function smooth(samples) {
    const n = samples.length, ahead = 9;
    for (let round = 0; round < 6; round++) {
        const old = samples.map((s) => s.at);
        for (let i = 1; i < n - 1; i++) samples[i].at = old[i].map((v, k) => (old[i - 1][k] + 2 * v + old[i + 1][k]) / 4);
    }
    let last = 0, first = true;
    const turns = samples.map((s, i) => {
        const to = samples[Math.min(n - 1, i + ahead)].at, d = sub(to, s.at);
        let yaw = s.yaw !== null ? s.yaw : Math.hypot(...d) > 0.15 ? Math.atan2(d[1], d[0]) : last;
        if (!first) { while (yaw - last > Math.PI) yaw -= 2 * Math.PI; while (yaw - last < -Math.PI) yaw += 2 * Math.PI; }
        first = false;
        return last = yaw;
    });
    for (let round = 0; round < 24; round++) { const old = turns.slice(); for (let i = 1; i < n - 1; i++) turns[i] = (old[i - 1] + 2 * old[i] + old[i + 1]) / 4; }
    samples.forEach((s, i) => { s.turn = turns[i]; });
}

// ---- The sun in the rooms ----

/**
 * How long the sun can shine into each room on a day ('2026-03-21') under a clear sky:
 * [{ room, id, storey, hours, from, to }], times by the sun's mean time there. A window counts while the
 * sun stands over 5 degrees and more than 15 degrees off its wall, and the building itself is not before it.
 */
export function sunHours(building, day, { step = 0.25 } = {}) {
    const [lon] = building.site.place, noon = Date.parse(`${day}T00:00:00Z`), rooms = building.rooms.map((r) => ({ room: r.name, id: r.id, storey: r.storey, hours: 0, from: null, to: null, r }));
    const top = building.level(building.storeys.length - 1) + building.storeys[building.storeys.length - 1].height, outlines = building.plan(building.storeys.length - 1).outlines;
    for (let hour = 3; hour <= 21; hour += step) {
        const { azimuth, altitude } = sunAt(noon + (hour - lon / 15) * 3600000, building.site.place);
        if (altitude < 5) continue;
        const a = (azimuth - building.site.north) * RAD, d = [Math.sin(a), Math.cos(a)];
        for (const o of rooms) {
            const shines = o.r.openings.some((w) => {
                if (!w.glass || !w.exterior) return false;
                const out = building.outward(w.edge);
                if (dot(out, d) < Math.sin(15 * RAD)) return false;
                // Another wing, if it stands high enough on the way to the sun.
                const p = add(w.middle, out, w.edge.half + 0.05), need = top - building.level(o.storey) - w.sill - w.height / 2;
                return !outlines.some((ring) => edgesOf(ring).some(([u, v]) => { const e = sub(v, u), k = d[0] * e[1] - d[1] * e[0], q = sub(u, p); if (Math.abs(k) < 1e-9) return false; const s = (q[0] * e[1] - q[1] * e[0]) / k, t = (q[0] * d[1] - q[1] * d[0]) / k; return s > 0.05 && t > 0 && t < 1 && s * Math.tan(altitude * RAD) < need; }));
            });
            if (shines) { o.hours += step; if (o.from === null) o.from = hour; o.to = hour + step; }
        }
    }
    return rooms.map(({ r, ...rest }) => rest);
}
