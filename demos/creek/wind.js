// wind.js — the glen's breeze: it comes and goes as it likes, long lulls and
// short stirrings, with no beat to it. It sets the scene's wind, which the
// plants bend to, and sound.js listens to the same.
import { random } from "/app/land.js";

/** A value wandering about 0 (its spread 1), forgetting itself over `time` s. */
export function wanderer(rnd, time) {
    let v = 0;
    return (dt) => {
        const keep = Math.exp(-dt / time), kick = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
        v = v * keep + kick * Math.sqrt(1 - keep * keep);
        return v;
    };
}

export function createBreeze(scene) {
    const rnd = random(77), air = wanderer(rnd, 38), puff = wanderer(rnd, 7), flaw = wanderer(rnd, 1.7), veer = wanderer(rnd, 55);
    let soft = 0.6, turn = 0;
    const breeze = {
        /** How hard it blows: 0 a calm, 1 a light breeze. */
        strength: 0.6,
        /** What a shower coming over adds to it (weather.js). */
        fresh: 0,
        /** Its way over the ground, [x, z], unit. */
        way: [0.45, 0.89],
        update(dt) {
            const to = Math.max(0, 0.6 + breeze.fresh + 0.42 * air(dt) + 0.2 * puff(dt) + 0.1 * flaw(dt));
            // Air has weight: it gathers quicker than it dies.
            soft += (to - soft) * (1 - Math.exp(-dt / (to > soft ? 1.4 : 3.5)));
            turn += (0.35 * veer(dt) - turn) * (1 - Math.exp(-dt / 12));
            breeze.strength = soft;
            const a = 0.46 + turn;
            breeze.way = [Math.sin(a), Math.cos(a)];
            scene.setWind({ direction: [breeze.way[0], 0, breeze.way[1]], speed: 0.25 + 2.3 * soft, gust: 0.12 + 0.95 * soft });
        },
    };
    breeze.update(0);
    return breeze;
}
