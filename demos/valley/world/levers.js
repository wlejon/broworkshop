// levers.js — machines that are worked by hand: parts borne by other parts, each
// moved by a lever, as a crane's jib, the trolley on it and the hook on its
// rope, or a digger's boom, stick and bucket. Who works one moves its levers
// here (self.js), the world has them where they are (core.js), and how all of
// it lies comes from them alone, wherever it is asked for.
//
// A recipe has levers: { turn, reach, raise, grip }, those it has, each
// { secs: how long it takes from end to end, start: where it is at first, 0..1 };
// `turn` goes round and round, and is in radians, secs to once round; `back`, how
// long it takes from its end, if that is not secs. And a part
// so moved has `lever`:
//   on       the part that bears it; none: the thing itself
//   by       the lever that moves it, if one does
//   what     'yaw', 'tilt', 'y' or 'z': what of it that changes, from `from` to `to` away
//            from how it was made; or 'tall': how many times as high it is, at each end
//   hangs    it swings by its upper end, as a rope does
//   aims     [part, [x, y, z]]: it is turned (about x) to point at that place on that part, as a ram does
//   kicks    m it is thrown back along its own way as what is on it is fired (me.work.kick)
//   full     it is only seen while something is held (me.work.held), or in the bucket (me.work.load); 'empty': while there is no load
import { after, bearing, turnOf, turned } from "/app/world/turns.js";

const TAU = 2 * Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** The levers there are, and what each answers to: self.js's keys. */
export const LEVERS = ['turn', 'reach', 'raise', 'grip'];
/** 1/s a lever comes up to its speed and stops; how fast what hangs comes to rest. */
const EASE = 3.2, RESTS = 0.28;

/** Where the levers of `recipe` are, as `work` has them, or as they were made; only what can be so. */
export function workOf(recipe, work) {
    const all = {}, fine = (v) => typeof v === 'number' && Number.isFinite(v);
    for (const [name, { start = 0 }] of Object.entries(recipe.levers ?? {})) all[name] = fine(work?.[name]) ? (name === 'turn' ? work[name] % (1000 * TAU) : clamp(work[name], 0, 1)) : start;
    const { swing } = work ?? {};
    if (Array.isArray(swing) && swing.length === 2 && swing.every(fine)) all.swing = swing.map((v) => clamp(v, -0.8, 0.8));
    for (const k of ['held', 'load']) if (work?.[k]) all[k] = 1;
    if (fine(work?.kick) && work.kick > 0.001) all.kick = Math.min(1, work.kick);
    return all;
}

/** How the parts of `recipe` lie with its levers as `work` has them: (name) => { at: [x, y, z], where it turns; q, its turn; yaw, tilt, roll }, as the thing has it. */
function lying(recipe, work) {
    const { parts, levers } = recipe, all = new Map(), whole = { q: [0, 0, 0, 1], yaw: 0, tilt: 0, roll: 0, off: (p) => p };
    const of = (name) => {
        if (!name) return whole;
        if (all.has(name)) return all.get(name);
        const { at, lever = {} } = parts[name], { on, by, what, from = 0, to = 0, hangs, aims } = lever, under = of(on), v = !by ? 0 : by === 'turn' && what === 'yaw' ? work.turn : from + (to - from) * work[by];
        const own = { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, roll: 0, ...(by ? { [what]: v } : {}) };
        if (hangs && work.swing) Object.assign(own, { tilt: -work.swing[0], roll: work.swing[1] });
        const foot = under.off([at[0] + own.x, at[1] + own.y, at[2] + own.z]);
        if (aims) {
            // (As it was made it points where that place was then.)
            const there = of(aims[0]).off(aims[1]), back = turnOf({ yaw: -under.yaw }), now = turned(back, there.map((c, i) => c - foot[i])), was = aims[1].map((c, i) => c - at[i]);
            own.tilt = Math.atan2(now[2], now[1]) - Math.atan2(was[2], was[1]) - under.tilt;
        }
        const q = after(under.q, turnOf(own)), level = !own.roll && !under.roll && !(own.yaw && under.tilt);
        if (lever.kicks && work.kick) { const back = turned(q, [0, 0, -lever.kicks * work.kick]); for (let i = 0; i < 3; i++) foot[i] += back[i]; }
        // (Yawed and then only tilted, it is told as that, however far it is tilted.)
        const lies = level ? { yaw: under.yaw + own.yaw, tilt: under.tilt + own.tilt, roll: 0 } : bearing(q), got = { at: foot, q, ...lies, yaw: lies.yaw + (level ? 0 : TAU * Math.round((under.yaw - lies.yaw) / TAU)), tall: what === 'tall' ? v : undefined, off: (p) => turned(q, p.map((c, i) => c - at[i])).map((c, i) => c + foot[i]) };
        all.set(name, got);
        return got;
    };
    return of;
}

/** Put the parts of `me`, which is of `recipe`, as its levers (me.work) have them. */
export function worked(me, recipe) {
    if (!recipe.levers) return;
    const of = lying(recipe, workOf(recipe, me.work)), all = {};
    for (const [name, { at, lever }] of Object.entries(recipe.parts)) {
        if (!lever) continue;
        const { at: now, yaw, tilt, roll, tall } = of(name);
        all[name] = { x: now[0] - at[0], y: now[1] - at[1], z: now[2] - at[2], yaw, tilt, roll, ...(tall === undefined ? {} : { tall }), ...(lever.full ? { shown: lever.full === 'empty' ? !me.work?.load : Boolean(me.work?.[lever.full]) } : {}) };
    }
    me.parts = { ...me.parts, ...all };
}

/** Where the place `name` of `recipe` is with its levers as `work` has them, [x, y, z] as the thing has it, or null. */
export function placeAt(recipe, work, name) {
    const spot = recipe.spots?.[name];
    return spot ? lying(recipe, workOf(recipe, work))(spot.part).off(spot.at) : null;
}

/** Which way what is shot from the place `name` of `recipe` goes off, as the thing has it, of length 1. */
export const wayAt = (recipe, work, name) => { const { part, way } = recipe.spots[name]; return turned(lying(recipe, workOf(recipe, work))(part).q, way); };
/** m/s at which that goes off: of one with the least and the most said, as its lever 'reach' has it. */
export const speedAt = (recipe, work, name) => { const { speed } = recipe.spots[name]; return Array.isArray(speed) ? speed[0] + (speed[1] - speed[0]) * (workOf(recipe, work).reach ?? 1) : speed; };
/** How the levers of the gun `recipe` are to go, { turn, raise }, for it to come to point `yaw` from its own front and `up` over the level. */
export function aimsAt(recipe, work, yaw, up) {
    const w = workOf(recipe, work), { from = 0, to = 1 } = Object.values(recipe.parts).find((p) => p.lever?.by === 'raise')?.lever ?? {};
    const off = Math.atan2(Math.sin(yaw - (w.turn ?? 0)), Math.cos(yaw - (w.turn ?? 0)));
    return { turn: clamp(-4 * off, -1, 1), raise: clamp(5 * (clamp((-up - from) / (to - from || 1), 0, 1) - (w.raise ?? 0)), -1, 1) };
}
/** The place that `recipe` shoots from, its name, or null; and whether that is on what its grip throws. */
export const muzzleIn = (recipe) => Object.keys(recipe?.spots ?? {}).find((n) => recipe.spots[n].shoots) ?? null;
export const flings = (recipe) => { for (let n = recipe.spots[muzzleIn(recipe)]?.part; n; n = recipe.parts[n].lever?.on) if (recipe.parts[n].lever?.by === 'grip') return true; return false; };

/**
 * `me` is worked for dt s: `moves` { turn, reach, raise } -1..1 each, and me.work.shut, whether its grip is to be. deep(work) is
 * how many m it would be in what it may not go into: a lever that would take it deeper stays where it is, but for its grip, that
 * digs. Returns how busy it is, 0..1.
 */
export function levered(me, recipe, dt, moves, deep = () => 0) {
    const { levers } = recipe, work = me.work = { ...workOf(recipe, me.work), shut: me.work?.shut ?? (me.work?.grip ?? levers.grip?.start ?? 0) > 0.5 }, sped = me.sped ??= {}, hook = () => placeAt(recipe, { ...work, swing: null }, 'hook'), was = levers.turn && recipe.spots?.hook ? hook() : null;
    let busy = 0;
    if (work.kick) work.kick *= Math.exp(-5 * dt);
    for (const name of LEVERS) {
        const l = levers[name];
        if (!l) continue;
        const at = work[name], to = name === 'grip' ? Math.sign((work.shut ? 1 : 0) - at) * Math.min(1, Math.abs((work.shut ? 1 : 0) - at) * 12) : clamp(moves[name] ?? 0, -1, 1), v = sped[name] = Math.abs(to - (sped[name] ?? 0)) < 0.01 ? to : (sped[name] ?? 0) + (to - (sped[name] ?? 0)) * Math.min(1, EASE * dt);
        if (!v) continue;
        // (It goes the other way from yaw: A is to its left.)
        const next = name === 'turn' ? at - v * TAU / l.secs * dt : clamp(at + v * dt / (v < 0 ? l.back ?? l.secs : l.secs), 0, 1);
        const into = name === 'grip' ? 0 : deep({ ...work, [name]: next });
        if (into <= 0 || into <= deep(work)) work[name] = next; else sped[name] = 0;
        if (next !== at) busy = Math.max(busy, Math.abs(v));
        // (At its end it stops.)
        if (name !== 'turn' && next === at) sped[name] = 0;
    }
    if (was && dt > 0) swung(me, work, recipe, was, hook(), dt);
    return busy;
}

/** What hangs swings by how that which it hangs from goes: out in a turn, and behind as it draws away. */
function swung(me, work, recipe, was, now, dt) {
    const top = Object.entries(recipe.parts).find(([, p]) => p.lever?.hangs)?.[0];
    if (!top) return;
    const long = Math.max(1.5, lying(recipe, { ...work, swing: undefined })(top).at[1] - now[1]), c = Math.cos(work.turn ?? 0), s = Math.sin(work.turn ?? 0), v = [(now[0] - was[0]) / dt, (now[2] - was[2]) / dt], old = me.sway ?? { v, d: [0, 0] };
    const a = [0, 1].map((k) => clamp((v[k] - old.v[k]) / dt, -12, 12)), along = a[0] * s + a[1] * c, aside = a[0] * c - a[1] * s, at = work.swing ?? [0, 0], d = old.d.map((q, k) => (q - (9.8 * Math.sin(at[k]) + [along, aside][k]) / long * dt) * Math.exp(-RESTS * dt));
    work.swing = at.map((q, k) => clamp(q + d[k] * dt, -0.6, 0.6));
    me.sway = { v, d };
}
