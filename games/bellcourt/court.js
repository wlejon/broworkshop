// court.js — the court: where everybody stands, what one can do to a mask, and
// what the masks do when the bell rings. Plain data and whole numbers only; the
// same calls give the same court everywhere. Nothing here knows of turns or of
// the page: rules.js does the one, view.js the other, and the partners
// (partner.js) try things out on copies.

export const WIDE = 9, DEEP = 7;
/** The four ways to face: up, right, down, left. */
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const PIKE = 0, FAN = 1, SLING = 2, RAM = 3, RINGER = 4, DRUM = 5, TWICE = 6, WHEEL = 7, TIDE = 8;
/** `hp` hearts, `steps` a turn, `hurt` what a strike takes; `great` ones end every third court. */
export const MASKS = [
    { name: 'Pike', hp: 3, steps: 2, hurt: 2, says: 'strikes two squares ahead' },
    { name: 'Fan', hp: 3, steps: 2, hurt: 1, says: 'strikes the three squares before it' },
    { name: 'Sling', hp: 2, steps: 2, hurt: 1, says: 'hits the first thing in its line, however far' },
    { name: 'Ram', hp: 4, steps: 1, hurt: 2, says: 'runs ahead, hits what it meets and shoves it on' },
    { name: 'Ringer', hp: 3, steps: 2, hurt: 1, says: 'strikes everything around it' },
    { name: 'Drum', hp: 2, steps: 2, hurt: 0, says: 'does not strike: masks beside it strike twice as hard' },
    { name: 'The Twice', hp: 8, steps: 2, hurt: 2, great: true, says: 'strikes three squares ahead and three behind' },
    { name: 'The Wheel', hp: 9, steps: 2, hurt: 2, great: true, says: 'strikes two squares every way' },
    { name: 'The Tide', hp: 10, steps: 1, hurt: 2, great: true, says: 'strikes the whole width before it, two deep' },
];
export const PUSH = 0, TURN = 1, SWAP = 2, PULL = 3;
/** Everybody can push, turn and swap what stands beside them; each has one thing of their own. */
export const ROLES = [
    { name: 'Shoulder', says: 'pushes two squares, not one' },
    { name: 'Wrist', says: 'turns from up to three squares away' },
    { name: 'Heel', says: 'changes places from up to three squares away' },
    { name: 'Caller', says: 'calls a mask one square closer, from up to four away' },
];
/** What a door can give for the rest of the run. */
export const BOONS = [
    { id: 'legs', name: 'Long legs', says: 'everybody walks a square further' },
    { id: 'heavy', name: 'Heavy hands', says: 'a mask pushed against something loses two hearts, not one; great masks come with four more' },
    { id: 'spite', name: 'Spite', says: 'masks hit each other for one more' },
    { id: 'burst', name: 'Burst', says: 'a mask that falls takes a heart from those beside it' },
    { id: 'third', name: 'Third hand', says: 'everybody does one thing more on the first bell of a court' },
    { id: 'arms', name: 'Long arms', says: 'everybody turns a mask from up to two squares away, in a straight line' },
    { id: 'feet', name: 'Sure feet', says: 'whoever is struck loses no deed by it' },
    { id: 'shutters', name: 'Shutters', says: 'the first lantern struck in each court stays lit' },
    { id: 'wet', name: 'Wet stone', says: 'masks take one step before they strike, never two' },
    // (These two are for once, not for the rest of the run.)
    { id: 'oil', name: 'Oil', says: 'two lanterns are lit again' },
    { id: 'purse', name: 'A purse', says: '100 points at once' },
];

export const inside = (x, y) => x >= 0 && y >= 0 && x < WIDE && y < DEEP;
export const maskAt = (c, x, y) => c.masks.find((m) => m.x === x && m.y === y) || null;
export const lampAt = (c, x, y) => c.lamps.find((l) => l.x === x && l.y === y) || null;
export const playerAt = (c, x, y) => c.players.find((p) => p.on && p.x === x && p.y === y) || null;
export const free = (c, x, y) => inside(x, y) && !maskAt(c, x, y) && !lampAt(c, x, y) && !playerAt(c, x, y);
const has = (c, boon) => c.boons.includes(boon);

/** A copy to try things on. */
export const copy = (c) => ({ boons: c.boons, fell: c.fell, struck: c.struck || 0, shut: c.shut, takes: c.takes, asks: c.asks, theirs: c.theirs, masks: c.masks.map((m) => ({ ...m })), lamps: c.lamps.map((l) => ({ ...l })), players: c.players.map((p) => ({ i: p.i, on: p.on, role: p.role, x: p.x, y: p.y, steps: p.steps, deeds: p.deeds, reels: p.reels })) });

/** What a mask would strike as things stand: the squares, in order. For a sling and a ram the last is what they meet. */
export function strikes(c, m) {
    const out = [], ahead = (f, from, to) => { for (let k = from; k <= to; k++) if (inside(m.x + DX[f] * k, m.y + DY[f] * k)) out.push([m.x + DX[f] * k, m.y + DY[f] * k]); }, f = m.face;
    if (m.kind === PIKE) ahead(f, 1, 2);
    if (m.kind === TWICE) { ahead(f, 1, 3); ahead((f + 2) % 4, 1, 3); }
    if (m.kind === WHEEL) for (let k = 0; k < 4; k++) ahead((f + k) % 4, 1, 2);
    if (m.kind === FAN) for (const s of [0, -1, 1]) { const x = m.x + DX[f] + DX[(f + 1) % 4] * s, y = m.y + DY[f] + DY[(f + 1) % 4] * s; if (inside(x, y)) out.push([x, y]); }
    if (m.kind === TIDE) for (let k = 1; k <= 2; k++) for (let s = -8; s <= 8; s++) { const x = m.x + DX[f] * k + DX[(f + 1) % 4] * s, y = m.y + DY[f] * k + DY[(f + 1) % 4] * s; if (inside(x, y)) out.push([x, y]); }
    if (m.kind === RINGER) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && inside(m.x + dx, m.y + dy)) out.push([m.x + dx, m.y + dy]);
    if (m.kind === SLING || m.kind === RAM) for (let k = 1; ; k++) { const x = m.x + DX[f] * k, y = m.y + DY[f] * k; if (!inside(x, y)) break; out.push([x, y]); if (!free(c, x, y)) break; }
    return out;
}
const drummed = (c, m) => c.masks.some((d) => d.kind === DRUM && d !== m && Math.abs(d.x - m.x) <= 1 && Math.abs(d.y - m.y) <= 1);
/** How many hearts a mask's strike takes just now. */
export const hurtOf = (c, m) => MASKS[m.kind].hurt * (drummed(c, m) ? 2 : 1);

/** At how many hearts a great mask rears up. */
export const half = (m) => Math.ceil(m.most / 2);
/**
 * Takes hearts from a mask; `log` hears of it. A fallen one is gone at once. A great one
 * that comes down to half its hearts rears up (`rears`: at that many), and nothing takes
 * more from it before the next bell.
 */
function wound(c, m, n, log) {
    if (!c.masks.includes(m)) return;
    if (m.rears) {
        if (m.hp === m.rears) { log.push({ what: 'holds', id: m.id, x: m.x, y: m.y }); return; }
        n = Math.min(n, m.hp - m.rears);
    }
    m.hp -= n;
    log.push({ what: 'hurt', id: m.id, x: m.x, y: m.y, n });
    if (m.rears && m.hp === m.rears) log.push({ what: 'rears', id: m.id, x: m.x, y: m.y });
    if (m.hp > 0) return;
    c.masks = c.masks.filter((o) => o !== m);
    c.fell++;
    log.push({ what: 'fell', id: m.id, kind: m.kind, x: m.x, y: m.y });
    if (has(c, 'burst')) for (const o of [...c.masks]) if (Math.abs(o.x - m.x) + Math.abs(o.y - m.y) === 1) wound(c, o, 1, log);
}

/** A mask is moved by one square; against something it is hurt, and so is a mask it is pushed against. False when it stays. */
function shove(c, m, f, log) {
    const x = m.x + DX[f], y = m.y + DY[f];
    if (free(c, x, y)) { m.x = x; m.y = y; return true; }
    const o = maskAt(c, x, y), n = has(c, 'heavy') ? 2 : 1;
    log.push({ what: 'bump', id: m.id, x: m.x, y: m.y, f });
    // (People give way to nothing and are never hurt by one another: a mask pushed against somebody just stays.)
    if (playerAt(c, x, y)) return false;
    // (A wall, or a lantern, hurts a mask once a bell; a great one, which rears up, every time. Masks hurt each other however often they meet.)
    if (!o && m.bumped) return false;
    if (!o && !MASKS[m.kind].great) m.bumped = true;
    wound(c, m, n, log);
    if (o) wound(c, o, n, log);
    return false;
}

/** The one strike of mask m, as the court stands when its turn comes. What falls by it is counted by itself too (`struck`). */
export function strike(c, m, log = []) {
    const { fell } = c;
    blow(c, m, log);
    c.struck = (c.struck || 0) + c.fell - fell;
    return log;
}
function blow(c, m, log) {
    const n = hurtOf(c, m), squares = strikes(c, m), more = has(c, 'spite') ? 1 : 0;
    log.push({ what: 'strike', id: m.id, kind: m.kind, x: m.x, y: m.y, face: m.face, squares });
    if (m.kind === DRUM) return log;
    if (m.kind === RAM) {
        const last = squares.at(-1);
        // Into the wall it hurts itself.
        const hits = last && !free(c, ...last), run = hits ? squares.slice(0, -1) : squares;
        if (run.length) [m.x, m.y] = run.at(-1);
        if (!hits) { wound(c, m, 1, log); return log; }
        squares.splice(0, squares.length, last);
    }
    // (Whoever is struck is struck where they stand when it falls: the list is made first.)
    const who = squares.map(([x, y]) => [maskAt(c, x, y), lampAt(c, x, y), playerAt(c, x, y)]);
    for (const [o, l, p] of who) {
        if (l && l.lit && c.shut) { c.shut = false; log.push({ what: 'shut', x: l.x, y: l.y }); } else if (l && l.lit) { l.lit = false; log.push({ what: 'out', x: l.x, y: l.y }); }
        if (p && !p.reels) { p.reels = true; log.push({ what: 'reel', p: p.i, x: p.x, y: p.y }); }
        if (o) { wound(c, o, n + more, log); if (m.kind === RAM && c.masks.includes(o)) shove(c, o, m.face, log); }
    }
    return log;
}

/** The whole bell on a copy: { court, log }. */
export function ring(c) {
    const court = copy(c), log = [];
    for (const { id } of c.masks) { const m = court.masks.find((o) => o.id === id); if (m) strike(court, m, log); }
    return { court, log };
}

// --- what people can do ----------------------------------------------------------------------

/** How far each free square is for player p: Map(y * WIDE + x -> steps), up to `most`. One walks past people, not through masks. */
export function reach(c, p, most = p.steps) {
    const far = new Map([[p.y * WIDE + p.x, 0]]), queue = [[p.x, p.y]];
    for (const [x, y] of queue) {
        const d = far.get(y * WIDE + x);
        if (d >= most) continue;
        for (let f = 0; f < 4; f++) {
            const u = x + DX[f], v = y + DY[f], k = v * WIDE + u;
            if (!inside(u, v) || far.has(k) || maskAt(c, u, v) || lampAt(c, u, v)) continue;
            far.set(k, d + 1); queue.push([u, v]);
        }
    }
    for (const o of c.players) if (o.on && o !== p) far.delete(o.y * WIDE + o.x);
    return far;
}

/** Which way m lies from p in a clear straight line of at most `most` squares: { f, d } or null. */
export function lineTo(c, p, m, most) {
    for (let f = 0; f < 4; f++) for (let d = 1; d <= most; d++) {
        const x = p.x + DX[f] * d, y = p.y + DY[f] * d;
        if (m.x === x && m.y === y) return { f, d };
        if (!free(c, x, y)) break;
    }
    return null;
}
const FAR = [[PUSH, 1, 1, 1, 1], [TURN, 1, 3, 1, 1], [SWAP, 1, 1, 3, 1], [PULL, 0, 0, 0, 4]];
/** Whether p could do `deed` to m from where they stand. (A push against a person would move nothing: it cannot be done.) */
export function can(c, p, deed, m) {
    const far = Math.max(FAR[deed][p.role + 1], deed === TURN && has(c, 'arms') ? 2 : 0), way = p.deeds > 0 && far > 0 && lineTo(c, p, m, far);
    return way && deed === PUSH && playerAt(c, m.x + DX[way.f], m.y + DY[way.f]) ? null : way;
}
/** How a mask stands: its square and where it faces, as one number from 1 to 252. What people say about a mask they say about it as they saw it. */
export const stands = (m) => (m.y * WIDE + m.x) * 4 + m.face + 1;

/**
 * Where p would have to go to do `deed` to m, by the shortest way: { x, y, steps },
 * 0 steps when they stand right already; null when they cannot get there. `f` 0-3:
 * only from where a push would move it that way.
 */
export function approach(c, p, deed, m, f = -1) {
    const { x, y } = p;
    let best = null;
    for (const [k, steps] of reach(c, p)) {
        if (best && steps >= best.steps) continue;
        p.x = k % WIDE; p.y = (k - p.x) / WIDE;
        const way = can(c, p, deed, m);
        if (way && (f < 0 || way.f === f) && !(deed === PULL && way.d === 1)) best = { x: p.x, y: p.y, steps };
    }
    p.x = x; p.y = y;
    return best;
}

/** Why p cannot do `deed` to m before the bell, in a few words. */
export function whyNot(c, p, deed, m, f = -1) {
    if (!p.deeds) return 'you have no deeds left';
    if (deed === PUSH && f >= 0) { const o = playerAt(c, m.x + DX[f], m.y + DY[f]); if (o) return `${o.i === p.i ? 'you stand' : 'somebody stands'} where it would go`; }
    const { steps } = p;
    p.steps = 99;
    const to = approach(c, p, deed, m, f);
    p.steps = steps;
    if (to) return `the nearest square to do it from is ${to.steps} ${to.steps === 1 ? 'step' : 'steps'} away, and you have ${steps || 'none'}${deed === SWAP || deed === PULL || (deed === TURN && (p.role === 1 || c.boons.includes('arms'))) ? '. One stands in line with the mask for it' : ''}`;
    if (deed === PUSH && f >= 0) {
        const x = m.x - DX[f], y = m.y - DY[f];
        if (!inside(x, y)) return 'the wall is where you would stand';
        return `${lampAt(c, x, y) ? 'a lantern' : maskAt(c, x, y) ? 'a mask' : playerAt(c, x, y) ? 'somebody' : 'something'} stands where you would`;
    }
    if (deed === PULL || (deed === SWAP && p.role === 2) || (deed === TURN && (p.role === 1 || has(c, 'arms')))) return 'there is no stone you can get to that is in a straight line with it, near enough and with nothing between';
    return 'there is no free stone beside it that you can get to';
}

/** p does it. `turn` 1 to 3 quarter turns to the right. False when it cannot be done. */
export function act(c, p, deed, id, turn = 1, log = []) {
    const m = c.masks.find((o) => o.id === id), line = m && can(c, p, deed, m);
    if (!line) return false;
    if (deed === PULL && line.d === 1) return false;
    p.deeds--;
    if (deed === PUSH) { if (shove(c, m, line.f, log) && p.role === 0 && c.masks.includes(m)) shove(c, m, line.f, log); }
    if (deed === PULL) shove(c, m, (line.f + 2) % 4, log);
    if (deed === TURN) m.face = (m.face + turn) % 4;
    if (deed === SWAP) { const { x, y } = p; p.x = m.x; p.y = m.y; m.x = x; m.y = y; }
    return true;
}
export function walk(c, p, x, y) {
    const d = reach(c, p).get(y * WIDE + x);
    if (!d) return false;
    p.x = x; p.y = y; p.steps -= d;
    return true;
}

// --- what the masks want -----------------------------------------------------------------------

/**
 * Mask m goes where its strike would do most harm, and faces there: first of all
 * lanterns, then people, and never its own kind if it can be helped. `aimed`
 * holds the lanterns others are after already, so that they spread.
 */
export function advance(c, m, aimed) {
    const at = [], far = new Map([[m.y * WIDE + m.x, 0]]), queue = [[m.x, m.y]];
    for (const [x, y] of queue) {
        const d = far.get(y * WIDE + x);
        at.push([x, y, d]);
        if (d < (has(c, 'wet') ? 1 : MASKS[m.kind].steps)) for (let f = 0; f < 4; f++) { const u = x + DX[f], v = y + DY[f], k = v * WIDE + u; if (!far.has(k) && free(c, u, v)) { far.set(k, d + 1); queue.push([u, v]); } }
    }
    const lit = c.lamps.filter((l) => l.lit), was = { x: m.x, y: m.y, face: m.face };
    let best = null, most = -1e9;
    for (const [x, y, d] of at) for (let f = 0; f < 4; f++) {
        m.x = x; m.y = y; m.face = f;
        let v = -d * 2;
        if (m.kind === DRUM) v += c.masks.filter((o) => o !== m && Math.abs(o.x - x) <= 1 && Math.abs(o.y - y) <= 1).length * 20;
        else for (const [u, w] of strikes(c, m)) {
            const l = lampAt(c, u, w);
            if (l && l.lit) v += aimed.has(l) ? 40 : 100;
            if (playerAt(c, u, w)) v += 45;
            if (maskAt(c, u, w)) v -= 70;
        }
        // Nothing within reach: nearer to a lantern, and looking at it.
        const near = lit.reduce((a, l) => Math.min(a, Math.abs(l.x - x) + Math.abs(l.y - y)), 99);
        v -= near * 3;
        if (lit.some((l) => (l.x - x) * DX[f] + (l.y - y) * DY[f] > 0)) v += 1;
        if (v > most) { most = v; best = { x, y, face: f }; }
    }
    Object.assign(m, was, best);
    if (m.kind !== DRUM) for (const [u, w] of strikes(c, m)) { const l = lampAt(c, u, w); if (l && l.lit) aimed.add(l); }
}
