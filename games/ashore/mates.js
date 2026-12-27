// mates.js — what a computer mate presses. It sees what everybody sees. With people about it
// leaves the calling to them, and calls only when nobody has for a while.
import { BANKS, BODY, H, KEYS, LONG, PULL, QUAY, REACH, ROCKS, SEAS, W, WARN, beside, dry, leftOf, pullOf, levelAt, onBank, pulls } from './rules.js';
const far = (ax, ay, bx, by) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
export const newMind = () => ({ wait: 0, late: 0 });

function toward(p, x, y, near = 8) { let v = 0; if (x > p.x + near) v |= KEYS.right; if (x < p.x - near) v |= KEYS.left; if (y > p.y + near) v |= KEYS.down; if (y < p.y - near) v |= KEYS.up; return v; }

/** Behind which bank to stand so that it comes over it: the nearest that is dry and that it does not know. */
function lure(n, p) {
    const it = n.it; let best = null;
    BANKS.forEach((b, i) => { if (it.wary.includes(i) || levelAt(n.f + 100) >= b.h || !dry(n, i)) return; const d = far(it.x, it.y, b.x, b.y) || 1, x = b.x + (b.x - it.x) / d * (b.a * 0.55), y = b.y + (b.y - it.y) / d * (b.b * 0.75); if (x < 50 || x > W - 50 || y < 60 || y > H) return; const cost = far(p.x, p.y, x, y) + d * 0.4; if (!best || cost < best.cost) best = { i, x, y, cost, d }; });
    return best;
}
/** @param {number} skill 0 to 1 @param {boolean} led whether people are there to do the calling @param {(k: number) => boolean} mate who is one */
export function mateKeys(n, i, mind, skill, led, mate = () => true) {
    const p = n.players[i], it = n.it; if (p.stun) return 0; if (mind.wait > 0) mind.wait--;
    const late = 10 + Math.round((1 - skill) * 22);
    // Out of the way of a charge, sideways.
    if (it.does === 'wind' || it.does === 'charge') {
        const ahead = (p.x - it.x) * it.dx + (p.y - it.y) * it.dy, side = (p.x - it.x) * -it.dy + (p.y - it.y) * it.dx;
        if (ahead > -60 && ahead < 780 && Math.abs(side) < BODY + 44 && p.y < QUAY) { if (++mind.late > late || it.does === 'charge') { const s = side < 0 ? -1 : 1; let v = toward(p, p.x - it.dy * s * 200, p.y + it.dx * s * 200, 40); if (it.does === 'charge' && ahead > 0 && ahead < 260 && !p.rest && skill > 0.4) v |= KEYS.leap; return v; } return 0; }
        return p.load ? toward(p, p.x, 870) : 0;
    }
    mind.late = 0;
    if (it.does === 'stuck') {
        const left = leftOf(n), leave = WARN * (0.5 + skill * 0.5);
        if (left < leave && beside(it, p) < REACH + BODY + 40) return toward(p, p.x + (p.x - it.x), p.y + (p.y - it.y) + 60);
        if (pulls(n, p) && (!led || p.load < 1) && (p.pull > 0 || left > pullOf(p) + leave)) return KEYS.act;
        if (led && it.t < 70) return 0;
        if (p.load < (led ? 1 : skill > 0.6 ? 4 : 3) && it.slack > (led ? 1 : 0) && left > PULL + leave + beside(it, p) / 3) { const t = ((i % 3) - 1) * LONG * 0.8, s = (p.x - it.x) * -it.dy + (p.y - it.y) * it.dx < 0 ? -1 : 1; return toward(p, it.x + it.dx * t - it.dy * s * 60, it.y + it.dy * t + it.dx * s * 60, 10); }
    }
    if (p.load < 4) { let best = null, least = 420; for (const o of n.loose) { const d = far(o.x, o.y, p.x, p.y); if (d < least && far(o.x, o.y, it.x, it.y) > 150) { least = d; best = o; } } if (best) return toward(p, best.x, best.y); }
    if (p.load) return toward(p, p.x, 870);
    const at = lure(n, p);
    if (!at && !led) return toward(p, 400 + i * 260, 780, 30);
    // One calls; the others wait to its side, near enough to be there in time.
    const mine = at && (!led && n.players.findIndex((q, k) => q.here && mate(k) && !q.load && !q.stun) === i || led && n.f - Math.max(...n.players.map((q) => q.called)) > 1200 && it.does === 'roam');
    if (mine) { if (far(p.x, p.y, at.x, at.y) > 26) return toward(p, at.x, at.y, 12); if (!p.call && !mind.wait && at.d < 640 && it.does === 'roam') { mind.wait = 100 + Math.round((1 - skill) * 120); return KEYS.act; } return 0; }
    // With people about they wait on the rocks, where it does not come for them.
    if (led) { const r = ROCKS[i % 2], s = i < 2 ? -16 : 16; return toward(p, r.x + s, r.y, 6); }
    const b = BANKS[at.i], s = i % 2 ? 1 : -1; return toward(p, b.x + s * (b.a + 60), b.y + b.b + 40, 24);
}
