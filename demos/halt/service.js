// service.js — the working of the line: a car comes one way, stands at the
// platform with its doors open, and goes on; some minutes later it comes back
// the other way. The signals and the crossing go with it.
import { random, smooth } from "/app/land.js";
import { CROSSING, SIGNALS } from "/app/where.js";
import { REACHES } from "/app/railcar.js";

/** Where its middle stands at the platform; how far off it comes from and goes to (m). */
export const STAND = 2, AWAY = 690;
const SPEED = 16.5, BRAKES = 0.62, PULLS = 0.5, DWELL = 30, WARNS = 24;
/** s till the first comes of itself, and between one's going and the next's coming. */
const FIRST = 30, BETWEEN = [70, 170];

export function createService({ car, crossing, signals }) {
    const rnd = random(771);
    let t = 0, wait = FIRST, way = 1, v = 0, pull = 0, stage = 'away';
    const heard = [];
    const on = (what, more) => { for (const f of heard) f(what, more); };
    const enter = (next) => { stage = next; t = 0; on(next); };
    const service = {
        car, crossing, signals,
        /** 'away', 'coming', 'standing' or 'going'. */
        get stage() { return stage; },
        /** Its speed (m/s), how hard it pulls (above 0) or brakes (under), and how far its doors are open. */
        get speed() { return Math.abs(v); }, get pull() { return pull; }, doors: 0,
        /** Its speed along the line, to +z above 0. */
        get along() { return v; },
        /** s it has been at this. */
        get since() { return t; },
        /** Told of each thing as it happens: the stages, 'open', 'shut', 'horn'. */
        hears(f) { heard.push(f); },
        /** Have the next come now; `near` (m) is how far off it is then. */
        call(near = AWAY) {
            if (stage !== 'away') return;
            car.bound(way > 0 ? 'south' : 'north');
            car.visible = true;
            v = way * Math.min(SPEED, Math.sqrt(2 * BRAKES * Math.abs(near)));
            car.go(STAND - way * near, way);
            enter('coming');
        },
        /** At once as it is with the car standing there, its doors open. */
        stand(dir = way) {
            way = dir;
            car.bound(way > 0 ? 'south' : 'north');
            car.visible = true;
            car.go(STAND, way);
            v = pull = 0;
            service.doors = 1;
            car.open(1);
            enter('standing');
            t = 4;
        },
        update(dt) {
            t += dt;
            if (stage === 'away') {
                wait -= dt;
                if (wait <= 0) service.call();
            } else if (stage === 'coming') {
                const left = Math.max(0, (STAND - car.z) * way), most = Math.sqrt(2 * BRAKES * left), was = Math.abs(v);
                // (It eases off as it comes to a stand, and does not jerk.)
                const now = left < 0.004 ? 0 : Math.min(SPEED, was + PULLS * dt, Math.max(0.05, most * smooth(-0.25, 0.5, left)));
                pull = now < was - 1e-4 ? -1 : 0.25;
                v = way * now;
                car.go(left < 0.004 ? STAND : car.z + way * Math.min(left, now * dt), way);
                if (left < 0.004) { v = 0; pull = 0; enter('standing'); }
            } else if (stage === 'standing') {
                const was = service.doors, to = t > 1.6 && t < DWELL - 5 ? 1 : 0;
                service.doors = to ? Math.min(1, was + dt / 1.5) : Math.max(0, was - dt / 1.9);
                if (to && was === 0) on('open');
                if (!to && was === 1) on('shut');
                car.open(service.doors);
                if (t > DWELL) { on('horn'); enter('going'); }
            } else {
                pull = smooth(0, 2.5, t) * smooth(SPEED + 1, SPEED - 4, Math.abs(v));
                v += way * PULLS * pull * dt;
                car.go(car.z + v * dt, way);
                if (car.z * way > AWAY) {
                    car.visible = false;
                    v = pull = 0;
                    way = -way;
                    wait = BETWEEN[0] + (BETWEEN[1] - BETWEEN[0]) * rnd();
                    enter('away');
                }
            }
            // The crossing is shut from so long before the car's front is at it till its back is over.
            // (What comes from the north goes over it first; what comes from the south, after it has stood.)
            const ahead = (CROSSING.z - car.z) * way, toIt = Math.max(0, ahead - REACHES);
            let due = Infinity;
            if (stage === (way > 0 ? 'coming' : 'going')) due = toIt / Math.max(3, Math.abs(v));
            else if (stage === 'standing' && way < 0) due = DWELL - t + Math.sqrt(2 * toIt / PULLS);
            crossing.warning = ahead + REACHES + 5 > 0 && due < WARNS;
            crossing.update(dt);
            // A signal is green from when a car is wanted past it till one has gone by.
            for (const [name, dir] of [['north', 1], ['south', -1]]) {
                const clear = way === dir && stage === 'coming' && (SIGNALS[name] - car.z) * way - REACHES > 0;
                signals[name].show(clear ? 'green' : 'red');
            }
        },
    };
    return service;
}
