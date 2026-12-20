// levers.js — what kit.part is told of a part that is borne by another, or is
// worked by whoever drives the thing: as world/levers.js has it.
import { LEVERS } from "/app/world/levers.js";
import { SPELLS } from "/app/world/spells.js";

const KNOWN = ['at', 'on', 'by', 'secs', 'back', 'kicks', 'hangs', 'aims', 'full', 'yaw', 'tilt', 'y', 'z', 'tall'], WAYS = ['yaw', 'tilt', 'y', 'z', 'tall'];

/** The lever of the part `name` by what `o` says, or null; `levers` is told of one that is not there yet. */
export function leverOf(name, o, parts, levers, want, say) {
    const of = `part ${name}`;
    // (One that its own step moves is told of nothing but where it is.)
    if (!['on', 'by', 'hangs', 'aims', 'full', 'kicks'].some((k) => o[k] !== undefined)) return null;
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`${of} has no option ${k}; it has ${KNOWN.join(', ')}`);
    const there = (n, k) => { if (n !== undefined && !parts[n]) throw new Error(`${of}'s ${k} is the part ${say(n)}, and there is none of that name yet: make it before`); return n; }, ways = WAYS.filter((k) => o[k] !== undefined), { by, hangs, aims, full } = o, lever = { on: there(o.on, 'on') };
    if (by !== undefined) {
        if (!LEVERS.includes(by)) throw new TypeError(`${of}'s by must be one of ${LEVERS.join(', ')}, not ${say(by)}`);
        const round = by === 'turn';
        if (round ? ways.length : ways.length !== 1) throw new TypeError(round ? `${of}: by 'turn' it goes round and round, and has none of ${WAYS.join(', ')}` : `${of}: say one of ${WAYS.join(', ')}, as [from, to], for what '${by}' does to it`);
        const what = round ? 'yaw' : ways[0], [from, to] = round ? [0, 0] : pair(o[what], `${of}'s ${what}`, want), still = what === 'tall' ? 1 : 0;
        if (!round && (from === to || (still - from) * (still - to) > 1e-9)) throw new RangeError(`${of}'s ${what} goes from ${from} to ${to}: it must have in it ${still}, how the part is made`);
        const start = round ? 0 : (still - from) / (to - from), was = levers[by], secs = want.number(o.secs ?? was?.secs ?? (round ? 24 : 4), `${of}'s secs`, 0.2, 200);
        if (was && Math.abs(was.start - start) > 0.02) throw new RangeError(`${of} is as it was made when '${by}' is ${start.toFixed(2)} of its way, and the others so moved when it is ${was.start.toFixed(2)}`);
        // (`back`: how long it takes to come back, if that is another time.)
        levers[by] = { secs, start: was?.start ?? start, ...(o.back === undefined ? {} : { back: want.number(o.back, `${of}'s back`, 0.2, 60) }) };
        Object.assign(lever, { by, what, from, to });
    } else if (ways.length) throw new TypeError(`${of} has ${ways[0]}: say by what it is moved, one of ${LEVERS.join(', ')}`);
    if (hangs) lever.hangs = true;
    if (o.kicks !== undefined) lever.kicks = want.number(o.kicks, `${of}'s kicks`, 0, 2);
    if (aims !== undefined) {
        if (!Array.isArray(aims) || aims.length !== 2) throw new TypeError(`${of}'s aims must be [a part, [x, y, z]], not ${say(aims)}`);
        lever.aims = [there(aims[0], 'aims'), want.at(aims[1], `${of}'s aims`)];
    }
    if (full !== undefined) { if (full !== 'held' && full !== 'load') throw new TypeError(`${of}'s full must be 'held' or 'load', not ${say(full)}`); lever.full = full; }
    return lever;
}
/** What kit.spot is told of a place that something is shot or thrown from: { shoots, speed, way }, or {}. */
export function muzzleOf(name, { shoots, speed, way }, spots, want, say) {
    if (shoots === undefined) { if (speed !== undefined || way !== undefined) throw new TypeError(`spot ${name} has a speed or a way: say what it shoots, as shoots: 'shot'`); return {}; }
    const all = Object.keys(SPELLS).filter((s) => SPELLS[s].flies);
    if (!all.includes(shoots)) throw new TypeError(`spot ${name}'s shoots must be one of ${all.join(', ')}, not ${say(shoots)}`);
    if (Object.entries(spots).some(([other, s]) => other !== name && s.shoots)) throw new Error(`spot ${name}: there is another that shoots; a thing has one`);
    const to = way === undefined ? [0, 0, 1] : want.at(way, `spot ${name}'s way`), l = Math.hypot(...to);
    if (!(l > 0.01)) throw new RangeError(`spot ${name}'s way must be the way that it goes off, [x, y, z]`);
    const fast = (v) => want.number(v, `spot ${name}'s speed`, 4, 90);
    // (Two speeds: the least and the most, as the lever 'reach' has it.)
    return { shoots, speed: Array.isArray(speed) ? [fast(speed[0]), fast(speed[1])] : fast(speed ?? SPELLS[shoots].flies), way: to.map((v) => v / l) };
}
function pair(v, where, want) {
    if (!Array.isArray(v) || v.length !== 2) throw new TypeError(`${where} must be [from, to]`);
    return v.map((x) => want.number(x, where, -60, 60));
}
