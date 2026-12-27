// wall.js — the wall, and the wave that breaks on it, stretch after stretch. Nothing here waits for a clock: the wave moves when the players say so.
//
// What was brought from the sand is laid into the wall in sets (lib/together/table.js), three to a stretch. A stretch is as strong as its numbers together.
// The wave strikes the stretches one after another; how hard, and with what habit, is seen from the start. Each strike carries off the highest piece of
// every set it meets, back to the sea; where the stretch was too weak it puts out a lamp as well. What is no set any more falls at the wall's foot and is
// everybody's. Before the wave all may build as they like; between two strikes each has one landing, and there the pieces behind the wave come in again.
import { colourOf, kindOf, landAt, numberOf, sorted } from '/lib/together/table.js';

export const STRETCHES = 5, SLOTS = 3, stretchOf = (place) => Math.floor(place / SLOTS);
/** Habits of a strike: `kept` it remembers what stood here; `no` a colour it goes straight through, `half` a kind of set that only half withstands it, `soft` it carries nothing off. */
/** `people` may be a fraction: a mate that takes its time counts as part of one. */
/** The sea remembers the wall it left (`spots`): the strongest stretches it meets with the habit they withstand worst, from tide to tide more of them. So a
 *  wall that only stands there is not enough, and nothing has to be brought to mend that: its sets have to change places, or be made into others. */
export function makeWave(roll, tide, people, sea = 1, spots = [], share = 1, fewest = people) {
    const base = baseOf(tide, people, sea) * share * ((sea ? RISE : CALM)[tide - 1] ?? 1), strikes = [];
    for (let i = 0; i < STRETCHES; i++) {
        const s = { weight: Math.round(base * (0.55 + 0.17 * i + roll() * 0.3)), no: -1, half: '', soft: 0 }, u = roll();
        if (tide > 1) { if (u < 0.12 + tide * 0.03) s.no = Math.floor(roll() * 4); else if (u < 0.2 + tide * 0.06) s.half = roll() < 0.5 ? 'run' : 'group'; else if (u > 0.9) { s.soft = 1; s.weight = Math.round(s.weight * 1.4); } }
        // Three sets are all a stretch has room for: more than they can well come to is never asked.
        s.weight = Math.min(s.weight, s.no >= 0 || s.half ? 46 : 58); strikes.push(s);
    }
    // `fewest`: with two walls, how many are at the smaller side; both have the same calm. One alone brings too little home at first for five sets: two stretches stay calm then, and one the next time.
    for (let calm = fewest <= 1 ? 3 - tide : 0; calm > 0; calm--) { const open = strikes.filter((q) => q.weight); open[Math.floor(roll() * open.length)].weight = 0; }
    const stood = strikes.map((_, i) => { const sets = spots.filter((o) => stretchOf(o.place) === i).map((o) => o.ids), sum = (how) => sets.reduce((v, ids) => v + holdsOf(ids, how), 0); return { i, sets, sum, all: sum(PLAIN) }; }).filter((o) => o.all).sort((a, b) => b.all - a.all || a.i - b.i);
    for (const o of stood.slice(0, Math.max(0, tide - 1))) { let worst = PLAIN, least = o.all; for (const how of HABITS) { const v = o.sum(how); if (v < least) { least = v; worst = how; } } Object.assign(strikes[o.i], worst, { soft: 0, kept: 1 }); }
    return strikes;
}
const PLAIN = { no: -1, half: '' }, HABITS = [0, 1, 2, 3].map((no) => ({ no, half: '' })).concat({ no: -1, half: 'run' }, { no: -1, half: 'group' }), BLOW = [0.34, 0.42], CALLED = [1, 1.4, 1.7], GROW = [8, 2.4, 0.25], SEA = [0.5, 0.7, 0.8],
    /** What is brought home adds up faster than the sea grows: without this nothing would be at stake in the middle of a night, and too much at its end. */
    // The calm sea is gentle for three tides, while one learns, and then grows, the more so as long as all holds (SWELL); its grey one is by END stronger.
    RISE = [1, 1.15, 1.15, 1.02, 0.9, 0.8, 0.72], CALM = [1, 1, 1.05, 1.12, 1.18, 1.08, 1], END = 1.4;
/** What a set withstands of a strike. */
export function holdsOf(ids, strike) { let v = 0; for (const id of ids) if (colourOf(id) !== strike.no) v += numberOf(id); return strike.half && kindOf(ids) === strike.half ? Math.floor(v / 2) : v; }
export const strengthOf = (w, i) => w.spots.reduce((v, s) => v + (stretchOf(s.place) === i ? holdsOf(s.ids, w.strikes[i]) : 0), 0);

/** How heavy a tide is, before the chances of each strike. */
function baseOf(tide, people, sea) { const k = Math.max(1, people) * 2, i = Math.min(7, Math.floor(k)), table = [0, 0, 0.4, 1.15, 1.45, 1.6, 1.75, 1.85, 1.95]; return (GROW[0] + GROW[1] * tide + GROW[2] * tide * tide) * (table[i] + (table[i + 1] - table[i]) * (k - i)) * SEA[sea]; }

export const createWall = () => ({ spots: [], foot: [], strikes: [], at: -1, landed: [0, 0, 0, 0], clamps: 0, clamped: [], by: {}, masons: {}, came: 0, surf: 0, thanks: [], held: 0, dare: 1, hits: [], last: null, storm: 0, aim: -1, blows: [], hand: -1, caller: -1, lit: 0, back: null });
/** The wave is seen: from now on it is known what comes. */
export function sight(w, strikes) { w.strikes = strikes; w.dare = 1; w.caller = -1; w.at = -1; w.landed = [0, 0, 0, 0]; w.clamped = []; w.hits = []; w.thanks = []; w.last = null; w.lit = 0; }
/** The open bet, before the wave: called two or three times as high, it is that much more held back, or that much more to break. */
export function dareTo(w, times) { if (w.at >= 0 || w.storm || times < 1 || times > 3) return false; for (const s of w.strikes) s.weight = Math.round(s.weight / w.dare) * times; w.dare = times; return true; }
/** Whether a seat may land now: as often as it likes before the wave and after it, once between two strikes. */
/** How many stretches the wave has still to come to would hold as they stand. */
/** Which stretches still before the wave hold. */
export const holding = (w) => w.strikes.map((q, i) => i >= w.at && strengthOf(w, i) >= q.weight);
export const ahead = (w) => w.strikes.filter((q, i) => i >= w.at && strengthOf(w, i) >= q.weight).length;
export const mayLand = (w, seat) => w.at < 0 || w.at >= STRETCHES || !w.landed[seat];
/** Lays a plan down with a seat's own pieces and those at the wall's foot. Gives what landAt() gives; `hand` is then the seat's. */
export function build(w, seat, hand, plan) {
    if (!mayLand(w, seat)) return { ok: false, why: 'once' };
    if (plan.some((s) => s.place >= STRETCHES * SLOTS)) return { ok: false, why: 'place' };
    const r = landAt(w.spots, [...hand, ...w.foot], plan); if (!r.ok) return r;
    w.back = w.at >= 0 && w.at < STRETCHES ? { seat, spots: w.spots, foot: w.foot, clamped: w.clamped, clamps: w.clamps, laid: r.laid.length } : null;
    for (const o of r.spots) if (w.spots.find((q) => q.place === o.place)?.ids.join() !== o.ids.join()) w.masons[o.place] = seat;
    const gone = new Set(r.laid), stood = w.spots; w.spots = r.spots; w.hand = seat; w.foot = w.foot.filter((id) => !gone.has(id)); if (w.at >= 0) w.landed[seat] = 1; { const was = w.clamped.length; w.clamped = [...new Set(w.clamped.map((p) => follows(stood.find((s) => s.place === p)?.ids ?? [], w.spots)).filter((p) => p >= Math.max(0, w.at) * SLOTS))]; w.clamps += was - w.clamped.length; }
    return { ...r, hand: hand.filter((id) => !gone.has(id)) };
}
/** Takes back one's own landing between two strikes, as long as nobody has laid since and the next strike has not come. Gives how many pieces lie at the foot again. */
/** Where a set that was held fast stands now: the clamp goes along with most of its pieces; -1 when it is no more. */
function follows(ids, spots) { let best = -1, most = 0; for (const s of spots) { const n = s.ids.filter((id) => ids.includes(id)).length; if (n > most) { most = n; best = s.place; } } return best; }
export function unlay(w, seat) { const b = w.back; if (!b || b.seat !== seat) return -1; w.spots = b.spots; w.foot = b.foot; w.clamped = b.clamped; w.clamps = b.clamps; w.landed[seat] = 0; w.back = null; return b.laid; }
/** The wave is over: of what still lies at the wall's foot the sea leaves eighteen, the lowest, and takes the rest. */
export const DRY = 18;
export function ebb(w, dry = DRY) { w.foot = sorted(w.foot).slice(0, dry); w.at = -1; w.strikes = []; w.clamped = []; }
/** Holds a set fast, so that the next strike on it carries nothing off; or lets go again before the wave. */
export function clampOn(w, place) { if (w.clamped.includes(place)) { w.clamped = w.clamped.filter((p) => p !== place); w.clamps++; return true; } if (!w.clamps || !w.spots.some((s) => s.place === place) || stretchOf(place) < w.at) return false; w.back = null; w.clamps--; w.clamped.push(place); return true; }
/** The last hour of a night: the grey one itself comes to the wall, three times. Twice it goes to where least stands, so that all have to be level; the last
 * time it stays where it is, with far more weight, and everything goes to that one stretch. It has no habits. */
export const BLOWS = 3, weakest = (w) => { if (w.aim >= 0) return w.aim; let at = 0; for (let i = 1; i < STRETCHES; i++) if (strengthOf(w, i) < strengthOf(w, at)) at = i; return at; };
/** The last is for one stretch, which holds three sets and no more: so it does not double when the wave was called twice as high. */
export const blowsOf = (tide, people, sea, share, dare) => { const base = baseOf(tide, people, sea) * (sea ? 1 : END); return [...BLOW.map((v) => Math.round(base * share * dare * v)), Math.round((base * 0.9 + 8) * share * CALLED[dare - 1])]; };
export function storm(w, tide, people, sea, share = 1) { w.blows = blowsOf(tide, people, sea, share, w.dare); w.storm = 1; w.found = 0; w.aim = -1; w.last = null; w.hits = []; brace(w); }
function brace(w) { w.at = -1; w.landed = [0, 0, 0, 0]; if (w.storm === BLOWS) w.aim = weakest(w); w.strikes = Array.from({ length: STRETCHES }, (_, i) => ({ weight: w.aim < 0 || w.aim === i ? w.blows[w.storm - 1] : 0, no: -1, half: '', soft: 0 })); }
/** The last blow asks for what the wall really has: at least what was said beforehand, and more where more could stand. */
export function lean(w, most) { const v = w.blows[BLOWS - 1] = Math.max(w.blows[BLOWS - 1], Math.floor(most * 0.7)); w.strikes[w.aim].weight = v; }
/** Its next blow; as strike() gives it. */
export function blow(w) { const hits = [...w.hits], r = strike(w, weakest(w)); w.hits = [...hits, r.held]; w.storm++; if (w.storm <= BLOWS) brace(w); return r; }
/** What falls costs a lamp, and two when not even half of what it needed stood there. */
export const costOf = (sum, weight) => (sum >= weight ? 0 : sum * 2 < weight ? 2 : 1);
/** The next strike. Gives what it did: { stretch, strength, weight, held, taken, fell }; the taken pieces are the sea's again. */
export function strike(w, i = Math.max(0, w.at)) {
    w.back = null; if (w.at < 0) w.at = 0; const s = w.strikes[i], strength = strengthOf(w, i), held = strength >= s.weight, taken = [], fell = [], spots = [];
    for (const o of w.spots) {
        if (stretchOf(o.place) !== i || s.soft || w.clamped.includes(o.place)) { spots.push(o); continue; }
        const ids = sorted(o.ids); taken.push(ids.pop()); if (kindOf(ids)) spots.push({ place: o.place, ids }); else fell.push(...ids);
    }
    // Whose pieces of this tide it hung on, and whose building: without them the stretch would have fallen.
    const part = {}; if (held && s.weight) for (const o of w.spots) if (stretchOf(o.place) === i) { const half = s.half && kindOf(o.ids) === s.half ? 0.5 : 1; for (const id of o.ids) if (w.by[id] >= 0 && colourOf(id) !== s.no) part[w.by[id]] = (part[w.by[id]] ?? 0) + numberOf(id) * half; }
    const laid = {}; if (held && s.weight) for (const o of w.spots) if (stretchOf(o.place) === i && w.masons[o.place] >= 0) laid[w.masons[o.place]] = (laid[w.masons[o.place]] ?? 0) + holdsOf(o.ids, s);
    w.thanks.push({ by: [0, 1, 2, 3].filter((n) => held && Math.max(part[n] ?? 0, laid[n] ?? 0) > strength - s.weight), short: held ? 0 : s.weight - strength });
    w.spots = spots; w.foot = sorted([...w.foot, ...fell]); w.clamped = w.clamped.filter((p) => stretchOf(p) !== i); w.at++; w.landed = [0, 0, 0, 0]; w.hits.push(held ? 1 : 0); if (held) w.held += s.weight;
    return (w.last = { stretch: i, strength, weight: s.weight, held: held ? 1 : 0, taken, fell });
}
