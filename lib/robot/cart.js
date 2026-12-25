// lib/robot/cart.js — a cart with two driven wheels and a range finder, as it
// would be in the world: motors that take time, wheels that slip, beams that are off. And
// one that finds its way about a place it does not know until it has seen all of it.
//
//   const cart = new Cart({ world, at: [2, 1, 0], seed: 1 });     // world: a GridMap of what is there
//   cart.drive(0.3, 0.2, 0.1);   cart.scan();   cart.at;
//   const r = explore(cart);     r.map;  r.text;  r.figure();
//
// The wheels' speeds are held by a Pid of lib/signal each.

import { Pid } from '/lib/signal/pid.js';
import { Random } from '/lib/frame/random.js';
import { only, plural, say, sayPlace, sayTime, wrap } from './common.js';
import { Follower } from './follow.js';
import { scanOf } from './gridmap.js';
import { arc, Odometry, then, undo } from './plane.js';
import { Slam } from './slam.js';

const TICK = 0.01;

export class Cart {
    /**
     * radius (of the whole cart), wheel (radius), track, speed and turning (the most), slip (standard deviation of a wheel's way over a metre), noise (m, of a beam),
     * beams, sight (m), motor: { gain (rad/s for a volt), tau (s), volts (the most) }.
     */
    constructor(options) {
        only('Cart', options, ['world', 'at', 'radius', 'wheel', 'track', 'speed', 'turning', 'slip', 'noise', 'beams', 'sight', 'motor', 'seed']);
        const { world, at = [0, 0, 0], radius = 0.16, wheel = 0.04, track = 0.24, speed = 0.45, turning = 1.8, slip = 0.02, noise = 0.01, beams = 180, sight = 6, motor = { gain: 2, tau: 0.1, volts: 12 }, seed = 1 } = options;
        Object.assign(this, { world, at: Array.from(at), radius, wheel, track, speed, turning, slip, noise, beams, sight, motor, random: new Random(seed), odometry: new Odometry({ wheel, track, slip, at }), bumps: 0, touching: false, time: 0, spin: [0, 0], trail: [Array.from(at)] });
        // Proportional and integral parts that take the motor's own lag away and leave one of a tenth of a second.
        const pid = () => new Pid({ kp: motor.tau / (motor.gain * 0.1), ti: motor.tau, dt: TICK, low: -motor.volts, high: motor.volts });
        this.loops = [pid(), pid()];
    }
    /**
     * Holds a speed (m/s) and turning (rad/s) for `dt` seconds. Gives what the wheels' counters say: [left, right] in radians. When it runs into something
     * its bumper feels it (`touching`, until the next call) and the wheels are held for the rest of the time; `bumps` counts such knocks.
     */
    drive(speed, turning, dt = 0.1) {
        const want = this.odometry.wheels(speed, turning), turned = [0, 0], n = Math.max(1, Math.round(dt / TICK)), was = this.touching, { world } = this, room = (p) => (world.at(p) < 0 ? 0 : world.offAt(p[0], p[1])[0]);
        this.touching = false;
        for (let k = 0; k < n; k++) {
            const way = [0, 1].map((i) => {
                const u = this.loops[i].step(this.touching ? 0 : want[i], this.spin[i]);
                this.spin[i] += ((this.motor.gain * u - this.spin[i]) * TICK) / this.motor.tau;
                const a = this.spin[i] * TICK, d = a * this.wheel;
                turned[i] += a;
                return d + this.slip * Math.sqrt(Math.abs(d)) * this.random.normal();
            });
            const next = then(this.at, arc((way[0] + way[1]) / 2, (way[1] - way[0]) / this.track));
            // It stands still against what it runs into, and against the end of its world; away from there it may go.
            if (world && room(next) < this.radius - world.cell && room(next) < room(this.at)) { if (!was && !this.touching) this.bumps++; this.touching = true; this.at = [this.at[0], this.at[1], next[2]]; } else this.at = next;
        }
        this.time += dt;
        this.odometry.turned(turned[0], turned[1]);
        this.trail.push(Array.from(this.at));
        return turned;
    }
    /** What the range finder reads here. */
    scan() { return scanOf(this.world, this.at, { count: this.beams, most: this.sight, noise: this.noise, random: this.random }); }
}

/**
 * Drives a cart about until no open floor it can get to borders on what it has not seen: { slam, map, done, lost, time, driven, off, trail, seen, text, figure() }.
 * `off` is how far the place it thought to be in was from the true one: at most, and at the end; `seen` the open floor it knows over what it could see (m2). `each(state)` is called
 * after every scan, for a picture. The cart knows its start (`cart.at`), nothing else. After a knock, or when its scans do not fit the map, it stops, backs off and
 * looks for its place; `lost` says that it did not find it, or was half a metre off: then the map is not to be trusted, and `done` is false.
 */
export function explore(cart, options = {}) {
    only('explore', options, ['most', 'dt', 'each', 'cell', 'margin']);
    const { most = 600, dt = 0.1, each = null, cell = 0.05, margin = 0.05 } = options, { world } = cart, slam = new Slam({ cell, lo: [world.lo[0] - 0.5, world.lo[1] - 0.5], size: [world.w * world.cell + 1, world.h * world.cell + 1], at: cart.at }), given = [], trail = [];
    slam.add([0, 0, 0], cart.scan());
    const start = cart.time, startAt = cart.at.slice();
    let from = cart.odometry.at, follower = null, target = null, begun = 0, done = false, worst = 0, driven = 0, looks = 0, asked = 0, knocks = 0, knocked = false, astray = null;
    const turnAbout = () => { for (let k = 0; k < 36 && cart.time - start < most; k++) go(0, 1.6); };
    function go(speed, turning) {
        const was = cart.at;
        cart.drive(speed, turning, dt);
        driven += Math.hypot(cart.at[0] - was[0], cart.at[1] - was[1]);
        slam.add(undo(from, cart.odometry.at), cart.scan(), cart.touching); from = cart.odometry.at;
        worst = Math.max(worst, Math.hypot(slam.at[0] - cart.at[0], slam.at[1] - cart.at[1]));
        trail.push(slam.at.slice());
        if (each) each({ cart, slam, target, way: follower ? follower.points : null, time: cart.time - start });
    }
    // Stops, backs off, and turns until its scans fit again; gives whether they do.
    const recover = () => {
        const ran = knocked;
        follower = null; knocked = false;
        go(0, 0);
        for (let k = 0; k < 6; k++) { go(-0.12, 0); if (cart.touching) break; }
        for (let k = 0; k < 80 && slam.doubt; k++) go(0, 0.8);
        // What it ran into was not on its map; now it is.
        if (slam.doubt) astray = cart.time - start; else if (ran) slam.renew(cart.scan());
        return !slam.doubt;
    };
    const choose = () => {
        const { map } = slam, clear = cart.radius + margin, W = map.ways(slam.at, { clear }), R = Math.ceil(0.5 / cell);
        let best = null;
        for (const e of map.edges(5)) {
            if (given.some((g) => Math.hypot(g[0] - e.middle[0], g[1] - e.middle[1]) < 0.25)) continue;
            // The nearest place it can stand in that is within half a metre of the edge and sees it.
            let c = -1, least = Infinity;
            for (let k = 0; k < e.squares.length; k += 2) {
                const s = e.squares[k];
                for (let j = -R; j <= R; j += 2) for (let i = -R; i <= R; i += 2) {
                    const q = s + j * map.w + i, x = (s % map.w) + i;
                    if (x < 0 || x >= map.w || q < 0 || q >= W.length.length || !W.reached(q)) continue;
                    const cost = W.length[q] + Math.hypot(i, j) * cell;
                    if (cost < least) { const p = map.place(q), t = map.place(s), d = Math.hypot(t[0] - p[0], t[1] - p[1]); if (map.cast(p, Math.atan2(t[1] - p[1], t[0] - p[0]), d) >= d - cell) { least = cost; c = q; } }
                }
            }
            // A long edge is worth a detour.
            const worth = least - 0.02 * Math.min(60, e.size);
            if (c >= 0 && (!best || worth < best.worth)) best = { worth, c, edge: e };
        }
        if (!best) return false;
        const points = map.line(W, best.c);
        target = best.edge.middle; begun = cart.time;
        follower = new Follower(points.length > 1 ? points : [points[0], points[0]], { speed: cart.speed, turning: cart.turning, radius: cart.radius, margin: 0.6 * margin, near: 0.07 });
        return true;
    };
    turnAbout();
    while (cart.time - start < most) {
        if (knocked || slam.doubt > 5) {
            // What it runs into again and again on its way there is not on its map: it leaves that place.
            if (knocked && ++knocks > 2) { given.push(target); knocks = 0; }
            if (!recover()) break;
        }
        if (!follower && !choose()) {
            // Once more all round, since an edge may have been missed; then that is all.
            if (looks++) { done = true; break; }
            turnAbout();
            continue;
        }
        if (!follower) continue;
        const s = follower.step(slam.at, slam.map, dt);
        go(s.speed, s.turning); knocked = cart.touching;
        // Whether there is still something to see there is asked twice a second.
        const edge = ++asked % 5 !== 0 || slam.map.edges(5).some((e) => Math.hypot(e.middle[0] - target[0], e.middle[1] - target[1]) < 0.5), late = cart.time - begun > 25 || follower.stuck > 1.5;
        if (s.done || late || !edge) {
            // What is still unseen from there will not be seen.
            if (s.done || late) { const near = slam.map.edges(5).find((e) => Math.hypot(e.middle[0] - target[0], e.middle[1] - target[1]) < 0.5); given.push(target); if (near && s.done) given.push(near.middle); }
            follower = null; looks = 0; if (!knocked) knocks = 0;
        }
    }
    const known = slam.map.known.open, whole = floorOf(cart, startAt, margin), end = Math.hypot(slam.at[0] - cart.at[0], slam.at[1] - cart.at[1]), turnOff = Math.abs(wrap(slam.at[2] - cart.at[2])), wheels = Math.hypot(cart.odometry.at[0] - cart.at[0], cart.odometry.at[1] - cart.at[1]);
    const lost = astray !== null || slam.doubt > 5 || worst > 0.5;
    if (lost) done = false;
    return {
        slam, map: slam.map, done, lost, time: cart.time - start, driven, off: { most: worst, end, turn: turnOff, wheels }, trail, seen: { known, whole },
        text: lost ? `It lost its place, and its map is not to be trusted. ${astray !== null ? `After ${sayTime(astray)} its scans no longer fitted the map, however it turned. ` : ''}It was up to ${say(worst * 100)} cm from where it took itself to be, and at the end ${say(end * 100)} cm${cart.bumps ? `, after ${plural(cart.bumps, 'knock')}` : ''}. ${slam.text}` : `${done ? 'All that it could get to is mapped' : 'It ran out of time'}: ${say(known)} m2 of open floor in ${sayTime(cart.time - start)}, ${say(driven)} m driven${cart.bumps ? `, with ${plural(cart.bumps, 'knock')}` : ' without a knock'}. Its place was known to ${say(worst * 100)} cm all the way, and at the end to ${say(end * 100)} cm, where the wheels alone say ${say(wheels * 100)} cm off. It stands at ${sayPlace(cart.at.slice(0, 2))}. ${slam.text}`,
        figure: (more = {}) => slam.map.figure({ title: 'What the cart has mapped', lines: [{ name: 'driven', points: trail.filter((_, i) => i % 3 === 0) }], ...more }),
    };
}
// The open floor that can be seen from anywhere the cart can stand (m2).
function floorOf(cart, at, margin) {
    const { world } = cart, W = world.ways(at, { clear: cart.radius + margin }), seen = new Uint8Array(world.odds.length), step = Math.max(1, Math.round(0.25 / world.cell));
    for (let j = 0; j < world.h; j += step) for (let i = 0; i < world.w; i += step) { const c = j * world.w + i; if (W.reached(c)) for (let k = 0; k < 180; k++) world.walk(world.place(c), (k * Math.PI) / 90, cart.sight, (e) => { if (world.odds[e] > 0) return true; seen[e] = 1; return false; }); }
    return seen.reduce((s, v) => s + v, 0) * world.cell ** 2;
}
