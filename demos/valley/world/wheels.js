// wheels.js — what goes on wheels: how it lies on the ground under them, how
// far they have turned, and how it goes when it is driven. A thing's wheels are
// its parts called 'wheel ...' (make/parts.js).
import { worked } from "/app/world/levers.js";
import { runs, spins } from "/app/world/works.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), bent = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** m/s²: what slows it braked, and how hard it can be turned on grass, and on it wet. */
const BRAKES = 9, GRIP = [8, 5], FALL = 9.8;

/** The wheels of `recipe`: [{ name, x, z, r, low }], low being how high the foot of each is, as it was made. */
export const wheelsOf = (recipe) => Object.entries(recipe?.parts ?? {}).filter(([name, { at, r }]) => /^wheel/.test(name) && (r ?? at[1]) > 0.02).map(([name, { at, r = at[1] }]) => ({ name, x: at[0], z: at[2], r, low: at[1] - r }));

/** Whether `wheels` are two, one behind the other: what goes on them leans into its bends. */
const inLine = (wheels) => wheels.length === 2 && wheels.every((w) => Math.abs(w.x) < 0.05) && Math.abs(wheels[0].z - wheels[1].z) > 0.5;
/** Whether `recipe` has wheels it can go on by itself: more than a cart's two, or a bicycle's. */
export const goesOnWheels = (recipe) => { const all = wheelsOf(recipe); return all.length > 2 || inLine(all); };

/** The wheels of `recipe` turned as far as `me` has gone, and as it is steered; and its steering wheel, or its fork. */
export function rolls(me, recipe) {
    const all = wheelsOf(recipe), most = Math.max(...all.map((w) => w.z)), { fork } = recipe.parts, yaw = -(me.steer ?? 0);
    for (const { name, z, r } of all) {
        const steers = me.steer !== undefined && (fork || all.length > 2) && z > most - 0.1 && z > 0.2, lead = steers && fork ? z - fork.at[2] : 0;
        // (A wheel in a fork goes round its head with it.)
        (me.parts ??= {})[name] = { ...me.parts?.[name], tilt: (me.stride ?? 0) / r, ...(steers ? { yaw, ...(lead ? { x: lead * Math.sin(yaw), z: lead * (Math.cos(yaw) - 1) } : {}) } : {}) };
    }
    if (fork) (me.parts ??= {}).fork = { ...me.parts?.fork, yaw };
    if (recipe.parts.steering)(me.parts ??= {}).steering = { ...me.parts?.steering, tilt: 0.42, roll: 3.5 * (me.steer ?? 0) };
    worked(me, recipe);
}

/**
 * Where the part `crank` ({ wheel, r, turn, how, far }) tells of has been moved to from where it was made, its
 * wheel being turned by `tilt`: 'round' with a pin `r` m out on it, 'slide' to and fro as that does, or 'reach'
 * to it from what slides, `far` m before it; or it 'turns' itself. With `gear` it all goes that many times round to the wheel's once.
 */
export function crankAt({ r = 0, turn = 0, how, far, gear = 1 }, wheel) {
    const tilt = gear * wheel;
    if (how === 'turns') return { tilt };
    const y = r * Math.cos(tilt + turn), z = r * Math.sin(tilt + turn);
    return how === 'round' ? { y, z } : how === 'slide' ? { z } : { z, tilt: Math.asin(clamp(y / far, -1, 1)) };
}

/**
 * How a thing on wheels lies at (x, z), turned by `yaw`, on the ground `ground(x, z)`: { y, tilt, roll }.
 * Without wheels of its own (`size`, [wide, high, deep]) it is as if it had four at its corners.
 */
export function liesOn(recipe, size, { x, z, yaw }, ground) {
    let feet = wheelsOf(recipe);
    const [w, , d] = size, spread = (k) => Math.max(...feet.map((f) => f[k])) - Math.min(...feet.map((f) => f[k]));
    if (!feet.length) feet = [-1, 1].flatMap((a) => [-1, 1].map((b) => ({ x: a * 0.4 * w, z: b * 0.35 * d, low: 0 })));
    // (On one axle it lies as the ground does, before it and behind.)
    else if (spread('z') < 0.3) feet = feet.flatMap((f) => [-0.8, 0.8].map((b) => ({ ...f, z: f.z + b })));
    const lies = { y: 0, tilt: 0, roll: 0 };
    // (Laid on it, its feet come down somewhat elsewhere: so a few times over.)
    for (let i = 0; i < 4; i++) {
        const at = feet.map((f) => { const [a, b, d] = placeOn({ x, z, yaw, ...lies }, [f.x, f.low, f.z]); return { ...f, h: ground(a, d) - b }; });
        const mean = (k, all = at) => all.reduce((a, f) => a + f[k], 0) / all.length, rise = (k) => { const m = mean(k), hi = at.filter((f) => f[k] > m + 1e-6), lo = at.filter((f) => f[k] < m - 1e-6), far = hi.length && lo.length ? mean(k, hi) - mean(k, lo) : 0; return far > 0.1 ? (mean('h', hi) - mean('h', lo)) / far : 0; };
        const along = rise('z'), across = rise('x');
        lies.y += mean('h') - along * mean('z') - across * mean('x');
        lies.tilt = clamp(lies.tilt - Math.atan(along), -1, 1);
        lies.roll = clamp(lies.roll + Math.atan(across), -1, 1);
    }
    return lies;
}

/** A place [x, y, z] on a thing that is at `me`, as the valley has it. */
export function placeOn({ x, y, z, yaw, tilt = 0, roll = 0 }, [a, b, c]) {
    const x1 = a * Math.cos(roll) - b * Math.sin(roll), y1 = a * Math.sin(roll) + b * Math.cos(roll), y2 = y1 * Math.cos(tilt) - c * Math.sin(tilt), z2 = y1 * Math.sin(tilt) + c * Math.cos(tilt);
    return [x + x1 * Math.cos(yaw) + z2 * Math.sin(yaw), y + y2, z + z2 * Math.cos(yaw) - x1 * Math.sin(yaw)];
}

/**
 * `me` goes on dt s on its wheels: `gas` -1..1 (below 0 it brakes, and then
 * goes back), `turn` -1..1 (to its right), `brake` pulled or not; `speed` is
 * the most it does, m/s, and `fastest` what it is geared for (works.js). floor(x, z) -> { y, blocked } is what it goes on, and
 * `wet` 0..1 how wet that is.
 */
export function rollOn(me, dt, { gas = 0, turn = 0, brake = false, speed, fastest = speed, recipe, size, floor, wet = 0 }) {
    const wheels = wheelsOf(recipe), zs = wheels.map((w) => w.z), base = Math.max(0.8, zs.length ? Math.max(...zs) - Math.min(...zs) : 0.65 * size[2]), pull = clamp(0.45 * speed, 2.4, 7), was = me.going ?? 0;
    let v = was;
    const flies = (me.fall ?? 0) !== 0 && me.off;
    if (!flies) {
        const on = !brake && (gas > 0 ? v > -0.1 : gas < 0 && v < 0.2), way = gas < 0 && on || v < -0.1 ? -1 : 1, most = way > 0 ? speed : 0.3 * speed;
        // (What has an engine goes as that pulls, and at `speed` no more of it is asked for than holds it there.)
        if (recipe.works?.flies) spins(recipe.works, me.run ??= {}, dt, on ? 0.15 + 0.85 * Math.max(0, gas) : 0);
        const pulled = recipe.works && !recipe.works.flies ? runs(recipe.works, me.run ??= {}, dt, { v: Math.abs(v), gas: on ? Math.abs(gas) * clamp((1.04 * most - Math.abs(v)) / (0.12 * most), 0, 1) : 0, fast: Math.max(fastest, speed) * (way > 0 ? 1 : 0.3), back: way < 0 }) : null;
        if (brake) v -= Math.sign(v) * Math.min(Math.abs(v), 6.5 * dt);
        else if (pulled !== null && on) v += way * pulled * dt;
        else if (gas > 0) v += v < 0 ? BRAKES * dt : pull * gas * Math.max(-0.6, 1 - (v / speed) ** 2) * dt;
        else if (gas < 0) v += v > 0.2 ? -Math.min(v, BRAKES * dt) : pull * 0.6 * gas * Math.max(0, 1 + v / (0.3 * speed)) * dt;
        else v -= Math.sign(v) * Math.min(Math.abs(v), (0.5 + 0.012 * v * v + (Math.abs(v) < 1 ? 1.5 : 0)) * dt);
        // (Down a hill it goes by itself, unless it stands on its brakes; water holds it back.)
        const lies = me.lies ?? 0;
        if (gas || Math.abs(v) > 0.4) v += FALL * Math.sin(lies) * 0.8 * dt;
        const deep = Math.max(0, -floor(me.x, me.z).y);
        v -= v * Math.min(1, 2.2 * Math.min(1, deep) * dt);
    }
    me.steer = (me.steer ?? 0) + (turn * 0.58 / (1 + Math.abs(v) / 11) - (me.steer ?? 0)) * Math.min(1, 7 * dt);
    const grip = (GRIP[0] + (GRIP[1] - GRIP[0]) * wet) * (brake ? 1.5 : 1), bends = flies ? me.turn ?? 0 : clamp(-v * Math.tan(me.steer) / base * (brake ? 1.5 : 1), -grip / Math.max(0.5, Math.abs(v)), grip / Math.max(0.5, Math.abs(v)));
    me.turn = bends;
    me.yaw = bent(me.yaw + bends * dt);
    // (Its wheels held, its tyres tear the ground.)
    me.skid = !flies && brake && Math.abs(v) > 1.5 ? Math.min(1, Math.abs(v) / 9) : !flies && gas < 0 && v > 7 ? 0.35 : 0;
    // (On the hand brake its tail goes wide.)
    me.slip = (me.slip ?? 0) + ((brake && Math.abs(v) > 3 ? 0.35 * v * bends : 0) - (me.slip ?? 0)) * Math.min(1, 4 * dt);
    const s = Math.sin(me.yaw), c = Math.cos(me.yaw), dx = (v * s - me.slip * c) * dt, dz = (v * c + me.slip * s) * dt;
    // What it would run into: its corners, the way it goes.
    const way = Math.sign(v) || 1, ends = [-0.42, 0, 0.42].map((a) => [a * size[0], way * 0.46 * size[2]]), hits = (x, z) => ends.some(([a, b]) => floor(x + a * c + b * s, z + b * c - a * s).blocked), stuck = hits(me.x, me.z);
    if (!v || stuck || !hits(me.x + dx, me.z + dz)) { me.x += dx; me.z += dz; } else { me.struck = Math.abs(v); v = Math.abs(v) > 1.5 ? -0.22 * v : 0; }
    // It falls where the ground does so faster than it can, and lies on it otherwise.
    const to = liesOn(recipe, size, me, (x, z) => floor(x, z).y), drop = me.y + (me.fall ?? 0) * dt;
    // (Bumps are its springs' to take: only what drops away from under it has it in the air.)
    if (me.off ? drop > to.y + 0.03 : drop - to.y > 0.35) { me.off = true; me.y = drop; me.fall = (me.fall ?? 0) - FALL * dt; } else {
        const y = me.off ? to.y : me.y + (to.y - me.y) * Math.min(1, 18 * dt);
        if (me.off && me.fall < -2) me.dip = clamp(0.02 * me.fall, -0.12, 0);
        // (As it goes up or down the slope it is on, so it would go on over the edge of it.)
        me.fall = clamp(-v * Math.sin(me.lies ?? to.tilt), -12, 8);
        me.off = false;
        me.y = y;
    }
    // Its body goes by its springs: back as it draws away, down on its nose as it brakes, out in a bend.
    const draws = clamp((v - was) / Math.max(dt, 1e-3), -10, 10), k = Math.min(1, 6 * dt);
    me.bows = (me.bows ?? 0) + (clamp(-0.006 * draws, -0.05, 0.06) - (me.bows ?? 0)) * k;
    // (On two wheels it leans in instead, as far as it must not to fall over.)
    me.leans = (me.leans ?? 0) + ((inLine(wheels) ? clamp(-Math.atan(v * bends / FALL), -0.8, 0.8) : clamp(0.007 * v * bends, -0.06, 0.06)) - (me.leans ?? 0)) * k;
    me.dip = (me.dip ?? 0) * (1 - Math.min(1, 5 * dt));
    const on = Math.min(1, (me.off ? 2 : 11) * dt);
    me.lies = (me.lies ?? me.tilt ?? 0) + (to.tilt - (me.lies ?? me.tilt ?? 0)) * on;
    me.banks = (me.banks ?? me.roll ?? 0) + (to.roll - (me.banks ?? me.roll ?? 0)) * on;
    me.tilt = me.lies + me.bows;
    me.roll = me.banks + me.leans;
    me.going = Math.abs(v) < 0.02 && !gas ? 0 : v;
    me.air = null;
}
