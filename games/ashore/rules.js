// rules.js — one night on the bay, frame by frame. Plain data, no clock, no page, and only
// sums and square roots, so that it comes out the same on every computer.
//
// The big one has swallowed the harbour's lamps and carries them on its back. It charges
// whoever calls. With a dry bank in its way it runs aground, and lamps can be pulled off
// until it shakes itself free. Each time only some of them hang loose. The bank that caught
// it last does not catch it again, and with few lamps left it is quicker and knows two.
// Whoever calls while it takes aim turns it to themselves, and every voice it has heard
// before it runs aground shakes one lamp more loose.
export const W = 1600, H = 900, QUAY = 812, FPS = 60, SEATS = 4;
export const KEYS = { left: 1, right: 2, up: 4, down: 8, act: 16, leap: 32 };
/** The tide goes round in so many frames: high, falling, low, rising. */
export const TIDE = 1560, HIGH = 300, FALL = 300, LOW = 660;
export const NIGHT = TIDE * 11;
export const BANKS = [{ x: 330, y: 330, a: 180, b: 95, h: 0.62 }, { x: 830, y: 210, a: 165, b: 85, h: 0.4 }, { x: 1290, y: 350, a: 175, b: 95, h: 0.62 }, { x: 800, y: 560, a: 190, b: 80, h: 0.5 }];
export const ROCKS = [{ x: 560, y: 400, r: 44 }, { x: 1060, y: 460, r: 44 }];
/** How it goes at each of the three seas. `aim`: it follows whoever it has in sight until so many frames before it charges. */
export const SEAS = [{ wind: 78, aim: 78, fast: 9, stuck: 480, rest: 110 }, { wind: 66, aim: 34, fast: 10.5, stuck: 420, rest: 90 }, { wind: 54, aim: 24, fast: 12, stuck: 360, rest: 65 }];
export const PULL = 66, MOST = 4, WARN = 80, LONG = 78, REACH = 62, BODY = 46, STUN = 70, LEAP = 14, AGAIN = 150;

const far = (ax, ay, bx, by) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function chance(n) { n.dice = (Math.imul(n.dice, 1664525) + 1013904223) >>> 0; return n.dice / 4294967296; }

/** How high the water stands, 0 to 1. */
export function levelAt(f) {
    const t = f % TIDE;
    if (t < HIGH) return 1;
    if (t < HIGH + FALL) return 1 - (t - HIGH) / FALL;
    if (t < HIGH + FALL + LOW) return 0;
    return (t - HIGH - FALL - LOW) / (TIDE - HIGH - FALL - LOW);
}
export const dry = (n, i) => levelAt(n.f) < BANKS[i].h;
/** How far out from the middle of a bank: under 1 is on it. */
export const onBank = (b, x, y) => Math.sqrt(((x - b.x) / b.a) * ((x - b.x) / b.a) + ((y - b.y) / b.b) * ((y - b.y) / b.b));
export const safe = (p) => p.y > QUAY || ROCKS.some((r) => far(p.x, p.y, r.x, r.y) < r.r);
const firm = (n, p) => p.y > QUAY || BANKS.some((b, i) => dry(n, i) && onBank(b, p.x, p.y) < 1) || ROCKS.some((r) => far(p.x, p.y, r.x, r.y) < r.r);

export const newPlayer = (i) => ({ here: false, x: 500 + i * 200, y: 856, was: 0, load: 0, pull: 0, stun: 0, leap: 0, rest: 0, dx: 0, dy: -1, call: 0, called: 0, home: 0, ashore: 0, best: 0, slow: false });

/** @param {number} people how many are out there, computer mates with them: it carries the more lamps */
export function newNight(seed, people, sea) {
    const lamps = 6 * (people + 1);
    return { f: 0, sea, people, dice: seed >>> 0, all: lamps, home: 0, score: 0, trips: [], loose: [], over: null, news: [], players: Array.from({ length: SEATS }, (_, i) => newPlayer(i)),
        it: { x: 800, y: 90, dx: 0, dy: 1, on: lamps, does: 'roam', t: 0, who: -1, gone: 0, reach: 0, bank: -1, wary: [], heard: [], swing: 0, slack: 0, goal: 0 } };
}
const tell = (n, kind, x, y, seat = -1, much = 0) => { n.news.push({ f: n.f, kind, x: Math.round(x), y: Math.round(y), seat, much }); };

/** How long one lamp takes: a mate beside people is slower at it than they are. */
export const pullOf = (p) => (p.slow ? PULL * 2 : PULL);
/** Whatever somebody carried floats where they were. */
export function drop(n, p) { for (let k = 0; k < p.load; k++) n.loose.push({ x: clamp(p.x + (k - 1.5) * 34, 30, W - 30), y: clamp(p.y + (k % 2) * 30, 40, QUAY - 20), f: n.f }); p.load = 0; p.pull = 0; }
/** Whoever gets up keeps what they carried: it is brought home. */
export function bring(n, seat) {
    const p = n.players[seat], k = p.load; if (!k) return;
    n.home += k; n.score += k * (k + 1) / 2 * 10; p.home += k; p.best = Math.max(p.best, k); p.load = 0; n.trips.push({ seat, k }); tell(n, 'home', p.x, p.y, seat, k);
}
function thrown(n, i, x, y) {
    const p = n.players[i], d = far(p.x, p.y, x, y) || 1; if (p.load) tell(n, 'spill', p.x, p.y, i, p.load);
    drop(n, p); p.x = clamp(p.x + (p.x - x) / d * 110, 24, W - 24); p.y = clamp(p.y + (p.y - y) / d * 110, 40, H - 24); p.stun = STUN; p.call = 0; tell(n, 'hit', p.x, p.y, i);
}

function walk(n, i, keys) {
    const p = n.players[i], fresh = keys & ~p.was; p.was = keys;
    if (p.rest) p.rest--; if (p.call) p.call--; if (p.stun) { p.stun--; return; }
    let dx = (keys & KEYS.right ? 1 : 0) - (keys & KEYS.left ? 1 : 0), dy = (keys & KEYS.down ? 1 : 0) - (keys & KEYS.up ? 1 : 0);
    if (dx && dy) { dx *= 0.7071; dy *= 0.7071; } if (dx || dy) { p.dx = dx; p.dy = dy; }
    if (fresh & KEYS.leap && !p.rest) { p.leap = LEAP; p.rest = AGAIN; tell(n, 'leap', p.x, p.y, i); }
    const pace = (firm(n, p) ? 4.1 : 2.75) * (1 - 0.09 * p.load);
    if (p.leap) { p.leap--; p.x += p.dx * 9; p.y += p.dy * 9; } else { p.x += dx * pace; p.y += dy * pace; }
    p.x = clamp(p.x, 24, W - 24); p.y = clamp(p.y, 40, H - 24);
    const near = pulls(n, p);
    if (near && keys & KEYS.act) { if (++p.pull >= pullOf(p)) { p.pull = 0; p.load++; n.it.on--; n.it.slack--; tell(n, 'lamp', p.x, p.y, i, p.load); } } else p.pull = Math.max(0, p.pull - 2);
    if (!near && n.it.does !== 'stuck' && fresh & KEYS.act) { p.call = 150; p.called = n.f; tell(n, 'call', p.x, p.y, i); listen(n, i); }
    for (let k = n.loose.length - 1; k >= 0 && p.load < MOST; k--) if (n.f - n.loose[k].f > 40 && far(p.x, p.y, n.loose[k].x, n.loose[k].y) < 34) { n.loose.splice(k, 1); p.load++; tell(n, 'lamp', p.x, p.y, i, p.load); }
    if (p.load && p.y > QUAY) bring(n, i);
}
/** How angry it is, 0 to 2: with every third of the lamps that it has lost. */
export const anger = (n) => Math.min(2, Math.floor((1 - n.it.on / n.all) * 3 + 1e-9));
/** Whether somebody stands where lamps can be pulled off its back. */
export function pulls(n, p) { const it = n.it; return it.does === 'stuck' && it.slack > 0 && p.load < MOST && beside(it, p) < REACH + BODY; }
/** How far somebody is from the line of its back. */
export function beside(it, p) { const t = clamp((p.x - it.x) * it.dx + (p.y - it.y) * it.dy, -LONG, LONG); return far(p.x, p.y, it.x + it.dx * t, it.y + it.dy * t); }

function turn(it, x, y, much) {
    const d = far(x, y, it.x, it.y); if (d < 1) return; let dx = it.dx + ((x - it.x) / d - it.dx) * much, dy = it.dy + ((y - it.y) / d - it.dy) * much, l = Math.sqrt(dx * dx + dy * dy);
    if (l < 0.05) { dx = -it.dy; dy = it.dx; l = 1; } it.dx = dx / l; it.dy = dy / l;
}
/** It swims round what is dry, round the rocks, and never up to the quay. */
function swim(n, pace) {
    const it = n.it; it.x += it.dx * pace; it.y += it.dy * pace;
    BANKS.forEach((b, i) => { const u = onBank(b, it.x, it.y); if (levelAt(n.f) < b.h + 0.12 && u < 1.3) { const out = (1.3 - u) * 0.12 + 0.004, l = far(it.x, it.y, b.x, b.y) || 1, ex = (it.x - b.x) / l, ey = (it.y - b.y) / l; it.x += ex * b.a * out; it.y += ey * b.b * out; const side = it.dx * -ey + it.dy * ex < 0 ? -1 : 1; it.x += -ey * side * pace * 0.8; it.y += ex * side * pace * 0.8; } });
    for (const r of ROCKS) { const d = far(it.x, it.y, r.x, r.y) || 1, least = r.r + BODY + 6; if (d < least) { it.x = r.x + (it.x - r.x) / d * least; it.y = r.y + (it.y - r.y) / d * least; it.x += -(it.y - r.y) / least * pace * 0.8; it.y += (it.x - r.x) / least * pace * 0.8; } }
    it.x = clamp(it.x, 70, W - 70); it.y = clamp(it.y, 70, QUAY - 70);
}
const GOALS = [[800, 90], [1500, 180], [1480, 620], [1080, 690], [560, 690], [110, 620], [100, 180]];

/** A voice it hears as it takes aim turns it, once for each, and leaves time to get out of the way. */
function listen(n, i) {
    const it = n.it; if (it.does === 'charge' || it.does === 'free' || it.does === 'rest' || it.heard.includes(i)) return; it.heard.push(i);
    if (it.does === 'wind' && it.who !== i && !safe(n.players[i])) { it.who = i; it.swing = 14; it.t = Math.min(it.t, SEAS[n.sea].wind - anger(n) * 8 - 50); tell(n, 'turn', it.x, it.y, i, it.heard.length); }
}
/** Whom it goes for: whoever called last; when nobody has for a while, whoever is nearest in the water. */
function quarry(n) {
    let best = -1; n.players.forEach((p, i) => { if (p.here && p.call && !p.stun && (best < 0 || p.called > n.players[best].called)) best = i; });
    if (best >= 0 || n.it.gone < 420) return best;
    let least = 420; n.players.forEach((p, i) => { const d = far(p.x, p.y, n.it.x, n.it.y); if (p.here && !p.stun && !safe(p) && d < least) { least = d; best = i; } }); return best;
}
function beast(n) {
    const it = n.it, sea = SEAS[n.sea]; it.t++; it.gone++;
    if (it.does === 'roam') {
        const q = quarry(n), p = n.players[q];
        if (q < 0) { const g = GOALS[it.goal]; if (far(it.x, it.y, g[0], g[1]) < 90 || it.t > 400) { it.goal = Math.floor(chance(n) * GOALS.length); it.t = 0; } turn(it, g[0], g[1], 0.05); swim(n, 2.4); return; }
        const d = far(p.x, p.y, it.x, it.y);
        if (safe(p) || d > 520) { turn(it, p.x, p.y, 0.08); if (d > 230) swim(n, 4.4); return; }
        it.does = 'wind'; it.t = 0; it.who = q; tell(n, 'wind', it.x, it.y, q);
    }
    if (it.does === 'wind') {
        const wind = sea.wind - anger(n) * 8;
        const p = n.players[it.who]; if (it.swing) it.swing--; if (p?.here && (it.swing || it.t <= wind - sea.aim)) turn(it, p.x, p.y, 0.5); else if (it.t <= 12 && p) turn(it, p.x, p.y, 0.6);
        if (it.t < wind) return; it.does = 'charge'; it.t = 0; it.reach = clamp((p ? far(p.x, p.y, it.x, it.y) : 300) + 300, 460, 760); tell(n, 'charge', it.x, it.y); return;
    }
    if (it.does === 'charge') {
        const steps = 2; for (let k = 0; k < steps; k++) {
            it.x += it.dx * sea.fast / steps; it.y += it.dy * sea.fast / steps; it.reach -= sea.fast / steps;
            n.players.forEach((p, i) => { if (p.here && !p.stun && !p.leap && !safe(p) && beside(it, p) < BODY + 14) thrown(n, i, it.x, it.y); });
            const at = BANKS.findIndex((b, i) => dry(n, i) && onBank(b, it.x, it.y) < (it.wary.includes(i) ? 1.18 : 0.6));
            if (at >= 0 && !it.wary.includes(at)) { it.slack = Math.min(it.on, n.people + Math.max(1, it.heard.length)); it.heard = []; it.does = 'stuck'; it.t = 0; it.bank = at; const by = n.players[it.who]; if (by) by.ashore++; tell(n, 'aground', it.x, it.y, it.who); return; }
            const wall = it.x < 70 || it.x > W - 70 || it.y < 60 || it.y > QUAY - 60 || ROCKS.some((r) => far(it.x, it.y, r.x, r.y) < r.r + BODY);
            if (at >= 0) tell(n, 'wary', it.x, it.y); if (at >= 0 || wall || it.reach <= 0) { it.does = 'rest'; it.t = 0; it.gone = 0; it.heard = []; swim(n, 0); return; }
        } return;
    }
    if (it.does === 'rest') { swim(n, 0.6); if (it.t >= sea.rest) { it.does = 'roam'; it.t = 0; } return; }
    if (it.does === 'stuck') {
        const left = leftOf(n); if (left === WARN) tell(n, 'warn', it.x, it.y); if (left > 0) return;
        n.players.forEach((p, i) => { if (p.here && !p.stun && !p.leap && beside(it, p) < REACH + BODY + 18) thrown(n, i, it.x, it.y); });
        it.wary = [it.bank, ...it.wary].slice(0, anger(n) > 1 ? 2 : 1); it.bank = -1; it.slack = 0; it.does = 'free'; it.t = 0; it.gone = 0; tell(n, 'free', it.x, it.y); return;
    }
    // Back into the deep, straight off the bank it lay on.
    const b = BANKS[it.wary[0]]; if (onBank(b, it.x, it.y) < 1.35 && it.t < 200) { turn(it, it.x + (it.x - b.x) * 2 + 1, it.y + (it.y - b.y) * 3 - 1, 0.2); it.x = clamp(it.x + it.dx * 4, 70, W - 70); it.y = clamp(it.y + it.dy * 4, 70, QUAY - 70); return; }
    it.does = 'rest'; it.t = 0;
}
/** How many frames more it lies there. The water lifts it sooner. */
export function leftOf(n) {
    const it = n.it; let left = SEAS[n.sea].stuck - it.t; const t = n.f % TIDE, back = HIGH + FALL + LOW, lift = back + Math.ceil(BANKS[it.bank].h * (TIDE - back));
    if (t > HIGH) left = Math.min(left, lift - t); return Math.max(0, left);
}

/** One frame. `keys[i]`: what player i holds. */
export function step(n, keys) {
    if (n.over) return; n.f++; if (n.news.length && n.f - n.news[0].f > 180) n.news = n.news.filter((m) => n.f - m.f <= 180);
    n.players.forEach((p, i) => { if (p.here) walk(n, i, keys[i] | 0); });
    beast(n); const it = n.it;
    // What floats in its way goes back on its back.
    if (it.does !== 'stuck') for (let k = n.loose.length - 1; k >= 0; k--) if (beside(it, n.loose[k]) < BODY) { const o = n.loose.splice(k, 1)[0]; it.on++; tell(n, 'gulp', o.x, o.y); }
    if (n.home >= n.all) { n.over = 'all'; n.score += Math.floor((NIGHT - n.f) / FPS); tell(n, 'won', 800, 450); } else if (n.f >= NIGHT) n.over = 'dawn';
}
