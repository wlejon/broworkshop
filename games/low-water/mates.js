// mates.js — computer players. A mate reads the night as a person sees it and answers with the same keys; it changes nothing but its own mind.
//
//   const mind = newMind(); keys = mateKeys(state, seat, mind, { skill: 0.7, role: 2 });
//
// A mind is small and plain (where to, and the next few cells of the way), so that it can stand in the state of a match and go back with it.
// `skill` 0 to 1: how late it dares to turn back, how often it looks again, whether it tells a lure from salvage, and heeds a heron's head.
// `style`: 'bell' waits for the posts, 'graze' stays near the wall and lights none, 'greedy' turns back later than it should.
import { layOut, nearly, spare } from './hand.js';
import { colourOf, numberOf } from '/lib/together/table.js';
import { CELL, COLS, DEEP, FPS, ROWS, WALL, cellOf, chance, floodsAt, groundOf, heightAt, levelAt, partOf, tideOf } from './shore.js';
import { HERON, KEYS, REACH, ROLE, SPEED, headUp, holds, litAt } from './rules.js';

const far = (a, b) => { const x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); };
const NEXT = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
const WALLS = Array.from({ length: COLS }, (_, i) => Math.floor((WALL + CELL) / CELL) * COLS + i), middle = (c) => ({ x: (c % COLS + 0.5) * CELL, y: (((c / COLS) | 0) + 0.5) * CELL });

/** Steps from every cell to a set of cells, round what is too deep now; `low` the lowest ground on that way. */
function ways(g, level, from, shun) {
    const dist = new Float64Array(COLS * ROWS).fill(Infinity), low = new Float64Array(COLS * ROWS).fill(2), rows = [[]]; let n = 0;
    for (const c of from) { dist[c] = 0; low[c] = g[c]; rows[0].push(c); n++; }
    for (let b = 0; n; b++) for (const c of rows[b] ?? []) {          // buckets of a third of a cell
        n--; if (Math.floor(dist[c] * 3) !== b) continue; const i = c % COLS, j = (c / COLS) | 0;
        for (const [di, dj, d] of NEXT) {
            const a = i + di, e = j + dj; if (a < 0 || e < 0 || a >= COLS || e >= ROWS) continue;
            const k = e * COLS + a, wet = level - g[k]; if (wet > DEEP * 0.8) continue;
            const v = dist[c] + d * (1 + Math.max(0, wet) / DEEP) + shun[k]; if (v >= dist[k] - 1e-9) continue;
            dist[k] = v; low[k] = Math.min(low[c], g[k]); (rows[Math.floor(v * 3)] ??= []).push(k); n++;
        }
    }
    return { dist, low };
}
/** The next cells downhill in `dist` from here. */
function wayFrom(dist, c, count = 14) {
    const way = []; while (way.length < count) { const i = c % COLS, j = (c / COLS) | 0; let to = -1, least = dist[c]; for (const [di, dj] of NEXT) { const a = i + di, e = j + dj, k = e * COLS + a; if (a >= 0 && e >= 0 && a < COLS && e < ROWS && dist[k] < least - 1e-9) { least = dist[k]; to = k; } } if (to < 0) break; way.push(to); c = to; }
    return way;
}
const waits = (s, style) => { if (style === 'graze') return false; const t = tideOf(s.tide); return s.f > t.ebb + t.slack - 7 * FPS && s.f <= t.ebb + t.slack; };

export const newMind = () => ({ rest: 0, at: -999, tide: 0, turned: 0, luck: 0, no: 0, to: null, way: [] });

function think(s, n, m, { skill, style, upTo, errand, home: called }) {
    const p = s.players[n], g = groundOf(s.seed), level = levelAt(s.tide, s.f), t = tideOf(s.tide), shun = new Float64Array(COLS * ROWS), here = cellOf(p.x, p.y); m.at = s.frame;
    for (const h of s.herons) if (chance(h.x * 31 + h.y) < skill + 0.2) for (let c = 0; c < shun.length; c++) if (far(middle(c), h) < HERON * 0.8) shun[c] = 1.2;
    const home = ways(g, level, WALLS, shun), slow = SPEED * (1 - p.load.length * 0.1), back = (c) => home.dist[c] * CELL / slow;
    // How much longer than needed it takes the way home to be, and how far off that guess is.
    const dare = 0.12 + (1 - skill) * 0.1 + m.luck * (1 - skill) * 0.9 - (style === 'greedy' ? 0.3 : 0), late = (c, more = 0) => s.f + back(c) * (1 + dare) + more > Math.min(floodsAt(s.tide, home.low[c] + DEEP * 0.5), t.ebb + t.slack + t.back * 0.9);
    const soon = waits(s, style), full = p.load.length >= holds(p), early = s.f < t.ebb + t.slack - 7 * FPS; m.to = null; m.way = [];
    m.turned = p.load.length > 0 && (full && skill < 0.45 && !litAt(s) && !soon || late(here)) || p.y < WALL && (called || late(here, 20)) ? 1 : 0;
    // Asked for something, it goes for that and nothing else; or says that it cannot.
    const asked = errand && s.items.find((i) => i.id === errand); if (asked) {
        const from = ways(g, level, [here], shun), c = cellOf(asked.x, asked.y), go = from.dist[c] * CELL / slow; if (Number.isFinite(go) && home.dist[c] < Infinity && !late(c, go + (asked.chest ? 3 * FPS : 14))) { m.turned = 0; m.to = { id: asked.id, x: asked.x, y: asked.y, post: 0 }; m.way = wayFrom(ways(g, level, [c], shun).dist, here); return; } m.no = 1;
    }
    if (!m.turned && !(partOf(s.tide, s.f) === 'back' && !p.load.length && home.dist[here] > 8)) {
        const from = ways(g, level, [here], shun), others = s.players.filter((q, k) => k !== n && q.here && q.y < WALL), now = layOut(p.load).points, foot = s.wall.foot.slice(0, 12).map((id) => ({ kind: colourOf(id), num: numberOf(id) }));
        // Full, with time for another run: what it can still better must beat bringing this home and going out again.
        let best = full && early ? now / (back(here) * 2 + 60) * 0.8 : 0;
        const look = (o, worth, extra, post = 0) => {
            if (style === 'graze' && (post || heightAt(g, o.x, o.y) < 0.55)) return;
            const c = cellOf(o.x, o.y), d = from.dist[c]; if (d === Infinity || home.dist[c] === Infinity) return; const go = d * CELL / slow; if (late(c, go + extra)) return;
            let v = worth / (go + extra + back(c) * 0.35 + 25); for (const q of others) if (far(q, o) < far(p, o) * 0.8) v *= 0.4; if (v > best) { best = v; m.to = { id: o.id ?? 0, x: o.x, y: o.y, post }; }
        };
        for (const i of s.items) {
            if (upTo < 9 && (i.chest || i.num > upTo && !i.fake)) continue;
            if (i.fake && chance(i.id * 13 + n) < skill) continue; if (i.chest) { look(i, 20, 3 * FPS); continue; }
            look(i, (full ? spare([...p.load, i]).points : layOut([...p.load, i]).points) - now + (!full && skill > 0.4 ? (nearly(p.load, i) + nearly(foot, i) * 0.4) * skill : 0), 14);
        }
        // With a load, and the bell near: to the farthest row it can still come home from, and wait there.
        if (p.load.length >= 2 && skill > 0.2 && (litAt(s) || soon)) for (const o of s.posts) if (!p.posts.includes(o.row) && !(p.posts.length && o.row > Math.min(...p.posts))) look(o, (18 + o.row * skill * 30), 4, o.row + 1);
        if (!m.to && p.load.length) m.turned = 1;
        if (m.to) m.way = wayFrom(ways(g, level, [cellOf(m.to.x, m.to.y)], shun).dist, here);
    }
    if (!m.to) m.way = wayFrom(home.dist, here);
}

export function mateKeys(s, n, m, { skill = 0.6, role = n, style = 'bell', waits = false, home = false, upTo = 9, errand = 0 } = {}) {
    const p = s.players[n], base = KEYS.here | role << ROLE; if (s.over || !p.here) return base;
    if (m.tide !== s.tide) { m.tide = s.tide; m.at = -999; m.luck = chance(s.seed * 31 + s.tide * 7 + n) - 0.6; }
    if (p.held) { m.at = -999; return base; }
    if (s.frame - m.at >= Math.round(24 - skill * 12) || m.to?.id && !s.items.some((i) => i.id === m.to.id)) think(s, n, m, { skill, style, upTo, errand, home });
    const part = partOf(s.tide, s.f), { to } = m;
    // A mate beside people gets its breath back after each trip: what stands in the wall is to be theirs too.
    if (p.y > WALL && (waits || home) && !p.load.length) return base; if (p.y > WALL && !to) return base;
    // The grey one rises: off its line, sideways.
    if (s.grey?.up && skill > 0.25 && far(p, { x: s.grey.tx, y: s.grey.ty }) < 75) return base | (p.x < s.grey.tx ? KEYS.left : KEYS.right);
    // A heron with its head up, and near: stand, if there is time.
    if (skill > 0.35 && !m.turned && part !== 'back' && s.herons.some((h) => (h.aim || headUp(h)) && far(h, p) < HERON + 14) && !s.herons.some((h) => h.aim && far(h.aim, p) < 60)) return base | (to && far(to, p) < REACH ? KEYS.act : 0);
    if (to && far(to, p) < (to.post ? 34 : REACH - 6)) { if (!to.post) return base | KEYS.act; if (p.posts.includes(to.post - 1)) { m.at = -999; return base; } if (!litAt(s)) return base | (p.load.length < holds(p) ? KEYS.act : 0); }
    while (m.way.length && far(middle(m.way[0]), p) < 13) m.way.shift();
    const next = m.way.length ? middle(m.way[0]) : to ?? { x: p.x, y: p.y + 50 }, x = next.x - p.x, y = next.y - p.y, big = Math.max(Math.abs(x), Math.abs(y)) * 0.42; let keys = base;
    if (x > big) keys |= KEYS.right; if (x < -big) keys |= KEYS.left; if (y > big) keys |= KEYS.down; if (y < -big) keys |= KEYS.up;
    if (!p.cool && !(p.was & KEYS.power) && skill > 0.2 && use(s, p, m, role, part)) keys |= KEYS.power;
    return keys;
}
/** Whether now is the moment for its role's power. */
function use(s, p, m, role, part) {
    if (role === 0) return m.turned && part === 'back';
    if (role === 1) return m.turned && part === 'back' && p.load.length > 2 && p.y < WALL - 300;      // nearer, the throw gains nothing
    if (role === 2) return s.herons.some((h) => s.items.some((c) => c.chest && far(c, p) < 40 && far(c, h) < 400));
    return p.planks > 0 && levelAt(s.tide, s.f) - heightAt(groundOf(s.seed), p.x + p.dx * 40, p.y + p.dy * 40) > DEEP * 0.7;
}
/** A mate with its mind to itself, for whole nights played without a room. */
export function createMate(n, how = {}) { const mind = newMind(); return (s) => mateKeys(s, n, mind, how); }
