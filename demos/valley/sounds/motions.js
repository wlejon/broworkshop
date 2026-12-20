// motions.js — what is heard of things whose parts go by themselves (the roles
// turns and sways), from how those parts go as they are drawn: the air that
// the ends of sails or of a swing go through, by how fast they go; a wheel's
// boards in the water; wood and rope that creak where a swing turns back and
// once in each round of a wheel; a pendulum's tick; and the feet of what walks on legs of iron or wood, or dances. And what hums, and what
// flies by magic.
import { reachOf } from "/app/things.js";
import { LEG, footfalls } from "/app/world/limbs.js";

const TAU = 2 * Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Where the part `name` turns, in the valley. */
function hubOf({ at, yaw = 0, home }, name) {
    const [x, y, z] = home.recipe.parts[name].at, c = Math.cos(yaw), s = Math.sin(yaw);
    return [at[0] + x * c + z * s, at[1] + y, at[2] + z * c - x * s];
}

/**
 * What is heard now of the thing drawn as `body` and told of as `me`, over `land`:
 * { loops: { key: { voice, near, gain, at, s, rate } }, once: [{ voice, near, gain, at, rate }] }.
 */
export function motionsOf(body, me, land) {
    const loops = {}, once = [], { recipe } = body.home;
    // What hums (kit.hum) does so low while it stands, and higher and louder as it goes; and what is flown with no engine goes through the air with a rush.
    const fast = Math.abs(me.going ?? 0), over = [body.at[0], body.at[1] + 0.8, body.at[2]], big = Math.max(1, Math.hypot(body.box?.[3] ?? 1, body.box?.[5] ?? 1));
    if (recipe.hums) loops.hum = { voice: 'hum', near: 2 + 0.6 * big, gain: recipe.hums.loud * (0.22 + 0.5 * Math.min(1, fast / 14)), at: over, s: 0.25, rate: clamp(recipe.hums.pitch * (0.8 + 0.55 * Math.min(1, fast / 25)) / big ** 0.2, 0.3, 3) };
    if (me.air && !recipe.works && !recipe.bird && !recipe.beast && fast > 3) loops.air = { voice: 'bright', near: 2 + 0.3 * big, gain: clamp((fast / 18) ** 1.5, 0, 1.2), at: over, s: 0.2, rate: clamp(0.7 + 0.02 * fast, 0.7, 1.4) };
    // Feet of iron or of wood come down, and what dances hops: the larger it is, the lower and the louder.
    const falls = body.steps && !recipe.beast ? footfalls(body.limbs, body.steps) : null;
    if (falls !== null && Number.isFinite(body.footed) && falls !== body.footed) {
        const high = body.box?.[4] ?? 1.6, size = clamp(high / 1.6, 0.25, 5), leg = body.limbs && recipe.makes.find((m) => LEG.test(m.part ?? ''))?.of, at = [body.at[0], body.at[1] + 0.05, body.at[2]], odd = falls % 2 ? 1 : 0.93;
        once.push({ voice: 'thud', near: 1.5 * Math.sqrt(size), gain: clamp(0.28 * size, 0.05, 1.3), at, rate: odd * clamp(1.5 / Math.sqrt(size), 0.6, 2.2) });
        if (leg) once.push({ voice: /iron|steel|enamel|bronze|gold|paint/.test(leg) ? 'clank' : 'knock', near: 1.5 * Math.sqrt(size), gain: clamp(0.1 * Math.sqrt(size), 0.03, 0.3), at, rate: odd * clamp(1.7 / Math.sqrt(size), 0.6, 2.4) });
    }
    body.footed = falls;
    if (!me.turns && !me.sways) return { loops, once };
    const heard = body.motions ??= new Map();
    const of = (name, axis) => { if (!heard.has(name)) heard.set(name, { reach: reachOf(body, name, axis), was: null }); return heard.get(name); };

    const turning = me.turns && body.parts.get(me.turns.part);
    if (turning?.spun !== undefined && recipe.parts[me.turns.part]) {
        const { part: name, rate, about } = me.turns, h = of(name, about), at = hubOf(body, name), quick = Math.abs(rate) * TAU / 60, tip = quick * h.reach, round = Math.floor(Math.abs(turning.spun) / TAU * 2);
        // (The lowest of it is in the stream, whose surface is 0.)
        const wet = about !== 'y' && at[1] - h.reach < 0 && land.landAt(at[0], at[2]) < 0;
        if (wet) {
            const foot = [at[0], 0.1, at[2]], gain = clamp(0.6 + 0.8 * tip, 0, 2.4) * clamp(h.reach / 1.9, 0.5, 1.6);
            loops.paddles = { voice: 'run', near: 2.5, gain, at: foot, s: 0.3, rate: clamp(0.75 + 0.2 * tip, 0.7, 1.3) };
            loops.drips = { voice: 'drips', near: 2, gain: 0.4 * gain, at: [at[0], at[1], at[2]], s: 0.3, rate: 0.8 };
        } else if (tip > 1.5 && about !== 'y') {
            // Each sail is heard as it comes by, lowest and nearest: four to a round.
            const by = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(4 * turning.spun)) ** 2;
            loops.sails = { voice: 'bright', near: 4 + 0.5 * h.reach, gain: clamp((tip / 7) ** 1.5, 0, 1.2) * by, at, s: 0.08, rate: clamp(0.6 + 0.04 * tip, 0.6, 1.3) };
        }
        // (Wood on wood at its bearing, twice in a round; what plays music is oiled.)
        if (h.was !== null && round !== h.was && !me.plays && quick < 4) once.push({ voice: 'creak', near: 2 + 0.4 * h.reach, gain: 0.3, at, rate: clamp(1.1 - 0.11 * h.reach, 0.5, 1) * (round % 2 ? 1 : 0.9) });
        h.was = round;
    }

    if (me.sways) for (const [name, part] of body.parts) {
        const { sway } = part;
        if (!sway || !recipe.parts[name]) continue;
        const h = of(name, me.sways.about), at = hubOf(body, name), quick = sway.rate * TAU / 60, ticks = /pendul/.test(name), tip = Math.abs(sway.far * quick * h.reach * Math.cos(sway.at));
        // Of each way over and back, a pendulum ticks in the middle and all else turns at its ends.
        const half = Math.floor((sway.at + (ticks ? 0 : Math.PI / 2)) / Math.PI) % 2, turned = h.was !== null && half !== h.was;
        h.was = half;
        if (ticks) { if (turned) once.push({ voice: 'click', near: 1 + 0.5 * h.reach, gain: 1.2, at, rate: (half ? 1 : 0.86) * clamp(1.25 - 0.35 * h.reach, 0.35, 1.2) }); continue; }
        if (turned && sway.far > 0.1) once.push({ voice: 'creak', near: 1 + 0.35 * h.reach, gain: clamp(0.5 * sway.far * Math.sqrt(h.reach), 0.05, 0.7), at, rate: clamp(1.25 - 0.1 * h.reach, 0.5, 1.2) * (half ? 1 : 0.92) });
        if (h.reach * sway.far * quick > 1.5) loops[`rush ${name}`] = { voice: 'bright', near: 2 + 0.3 * h.reach, gain: clamp((tip / 6) ** 1.6, 0, 1.4), at: [at[0], at[1] - 0.8 * h.reach, at[2]], s: 0.08, rate: clamp(0.7 + 0.05 * tip, 0.7, 1.4) };
    }
    return { loops, once };
}
