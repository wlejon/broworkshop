// wallview.js — the wall as one sees and builds it: five stretches, what is about to strike each, and the pieces at its foot. Pieces are dragged; what is
// whole lands by itself before the wave. Between two strikes everybody has one landing, so there it waits for "Lay it".
import { colourOf, kindOf, landAt, numberOf, sorted } from '/lib/together/table.js';
import { FPS, H, W } from './shore.js';
import { signs, signsWidth } from './signs.js';
import { BLOWS, DRY, SLOTS, STRETCHES, costOf, holdsOf, mayLand, stretchOf, weakest } from './wall.js';
import { COLOURS, KINDS, SIGNS } from './draw.js';
import { EVENTS, LAMPS, ROLES, SWELL, TIDES, seenBy, stormAhead } from './rules.js';
import { gather } from './mason.js';
import { createWallTips, drawTip } from './tips.js';

const INK = '#0c1820', PW = 46, PH = 58, COL = 304, X0 = 40, YS = [262, 372, 482], FOOT = 636, inside = (r, x, y) => r && x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
/** In few words, why these are no set. */
export function why(ids) {
    const n = new Set(ids.map(numberOf)), c = new Set(ids.map(colourOf)); if (ids.length < 3) return `needs ${3 - ids.length} more`;
    if (n.size === 1) return 'one colour twice'; if (c.size === 1) return n.size < ids.length ? 'one number twice' : 'not in a row'; return n.size < c.size ? 'numbers differ' : 'colours differ';
}
const HABIT = (s) => (s.kept ? '↻  ' : '') + (s.no >= 0 ? `${SIGNS[s.no]} ✕` : s.half ? `${s.half === 'run' ? '{1▲}{2▲}{3▲}' : '{3▲}{3●}{3■}'} ½` : s.soft ? 'takes nothing' : '');

/** Whom one waits for, by name: people who have not said yet that it may come. */
function awaited(s, me, who) {
    const slow = s.players.flatMap((q, n) => (n !== me && q.here && !q.mate && !s.ready[n] && (!s.other || q.side === s.side) ? [(who[n] || 'somebody').slice(0, 10)] : []));
    return !slow.length ? '✓' : `✓  … ${slow.join(', ').length > 13 ? slow.length : slow.join(', ')}`;
}

/** @param {{ land: (plan) => void, ready: (on: boolean) => void, clamp: (place) => void, dare: (times: number) => void, hush: (on: boolean) => void, without: (seat: number) => void, take: (on: boolean) => void, unlay: () => void, sound: (kind: string) => void }} say */
export function createWallView(say, seen) {
    let tips = createWallTips(seen);
    const mine = new Map(), at = new Map(), rects = { pieces: [], sets: [], slots: [], buttons: [], says: [] }; let row = [], rowOf = '', marks = [], carried = null, hint = '', last = { id: -1, f: 0 }, was = new Map(), wasAt = -9; const steps = [], tags = new Map(); let night = null, people = [], seat = 0, hold = null, mouse = { x: 0, y: 0 }, sent = 0, known = '', scale = [1, 0, 0], frame = 0, flash = 0;
    const wall = () => night.wall;
    /** The pieces at the foot, in their order. It is made anew when the wave has struck; until then what is taken leaves its place empty, what comes back finds it
     *  again, and what is new goes to the end: nothing moves away from under a hand. */
    function footRow() {
        const used = new Set([...mine.values()].flat()), foot = wall().foot.filter((id) => !used.has(id)).sort((a, b) => colourOf(a) - colourOf(b) || numberOf(a) - numberOf(b) || a - b); marks = marks.filter((id) => foot.includes(id) || used.has(id) || onWall(id));
        const now = `${night.tide} ${night.side} ${wall().at} ${wall().storm}`; if (now !== rowOf && !hold && !marks.length) { rowOf = now; row = foot; } for (const id of foot) if (!row.includes(id)) row.push(id); return row.map((id) => (foot.includes(id) ? id : -1));
    }
    let newest = null, meant = null, home = '', peeked = false, says = '', since = 0, flood = 0; const clamps = new Map();      // which sets are held fast, since when, and whether by me
    let sure = '', shook = 0; const key = () => JSON.stringify([wall().storm, wall().at, wall().spots]);      // what one has been asked about once more
    const tell = (t) => { hint = t; flash = frame; };
    /** Each step of what one has in mind, to go back by. Once something has landed there is a new beginning. */
    const step = () => { steps.push([...mine].map(([p, ids]) => [p, [...ids]])); if (steps.length > 40) steps.shift(); };
    const undo = () => { const b = steps.pop(); if (!b) return; mine.clear(); for (const [p, ids] of b) mine.set(p, ids); marks = []; say.sound('take'); };
    /** The wall as it would be with what one has in mind. */
    function shown() {
        const claimed = new Set([...mine.values()].flat()), out = new Map(); for (const s of wall().spots) if (!mine.has(s.place)) { const ids = s.ids.filter((id) => !claimed.has(id)); if (ids.length) out.set(s.place, ids); }
        for (const [p, ids] of mine) if (ids.length) out.set(p, sorted(ids)); return out;
    }
    const plan = () => [...mine].filter(([, ids]) => ids.length).map(([place, ids]) => ({ place, ids })), onWall = (id) => wall().spots.some((s) => s.ids.includes(id));
    /** Somebody landed, or the wave took something: what is no longer there is no longer in mind. */
    function follow() {
        if (peek !== peeked) { peeked = peek; was = new Map(wall().spots.map((s) => [s.place, s.ids.join()])); wasAt = wall().at; }      // looking over is nobody laying something
        const key = JSON.stringify([wall().spots, wall().foot, wall().at]); if (key === known) return; known = key; sent = 0; steps.length = 0; if (wall().hand === seat && wall().at === wasAt) flash = 0;
        // Who else laid something is written on it for a while.
        const old = wall().at === wasAt && wall().hand !== seat && mine.size ? was : null, w = wall(), now = new Map(w.spots.map((s) => [s.place, s.ids.join()])); if (w.at === wasAt && w.hand >= 0 && w.hand !== seat) for (const [p, ids] of now) if (was.get(p) !== ids) tags.set(p, { who: w.hand, f: frame }); if (w.at === wasAt && w.hand >= 0) { const at = [...now].filter(([p, ids]) => was.get(p) !== ids).map(([p]) => p); if (at.length) newest = { who: w.hand, at }; } if (w.at !== wasAt) newest = null; was = now; wasAt = w.at; const there = new Set([...wall().foot, ...wall().spots.flatMap((s) => s.ids)]);
        if (old) yield_(old);
        // What one was building where the wave has now been goes on to the next stretch with a place free.
        if (w.at > 0 && w.at < STRETCHES) for (const [p, ids] of [...mine]) if (stretchOf(p) < w.at && ids.length && !now.has(p)) { let to = w.at * SLOTS; while (to < STRETCHES * SLOTS && (now.has(to) || mine.has(to))) to++; if (to < STRETCHES * SLOTS) { mine.delete(p); mine.set(to, ids); } }
        // What stands at a place one has plans for, and is in none of them, is shown there too: nothing in the wall is ever out of sight.
        const planned = new Set([...mine.values()].flat());
        for (const [p, ids] of mine) { const as = wall().spots.find((s) => s.place === p)?.ids ?? [], now = sorted([...ids.filter((id) => there.has(id)), ...as.filter((id) => !planned.has(id))]); if (now.length === as.length && now.every((id) => as.includes(id))) mine.delete(p); else mine.set(p, now); }
    }
    /** Somebody said Take that back: the set they have just pointed at is meant, else the last landing. */
    function back(from, at) {
        if (!night || night.phase !== 'wall' || night.players[from].side !== night.players[seat].side) return; const call = (n) => people[n] || ROLES[night.players[n].role].name, place = at?.on?.startsWith('wall') ? rects.slots.find((r) => inside(r, at.x, at.y))?.place : undefined;
        if (place !== undefined && wall().spots.some((q) => q.place === place && q.ids.length)) { meant = { at: [place], f: frame }; if (from !== seat) tell(`${call(from)}: ↩ ?`); return; }
        if (!newest || newest.who === from) return; meant = { at: newest.at, f: frame }; tell(`${call(from)}: ↩ ?`); }
    /** What others have laid is so, and shows: it goes out of one's own plan, and what they put where one was building stands there too. */
    function yield_(old) {
        const from = new Map([...old].flatMap(([p, ids]) => ids.split(',').map((id) => [+id, p]))), to = new Map(wall().spots.flatMap((s) => s.ids.map((id) => [id, s.place]))); let lost = 0;
        for (const [p, ids] of [...mine]) { const keep = ids.filter((id) => !to.has(id) || to.get(id) === from.get(id)), came = (wall().spots.find((s) => s.place === p)?.ids ?? []).filter((id) => from.get(id) !== p && !keep.includes(id)); lost += ids.length - keep.length; let next = p; if (keep.length && came.length && !kindOf([...keep, ...came])) { const free = (o) => !wall().spots.some((s) => s.place === o) && !mine.get(o)?.length, near = Array.from({ length: STRETCHES * SLOTS }, (_, o) => o).filter((o) => stretchOf(o) >= wall().at && free(o)).sort((a, b) => Math.abs(stretchOf(a) - stretchOf(p)) - Math.abs(stretchOf(b) - stretchOf(p)))[0]; next = near ?? p; } if (next !== p) { mine.delete(p); mine.set(next, keep); } else mine.set(p, sorted([...keep, ...came])); }
        if (lost) tell(`${people[wall().hand] || 'Mate'}: same idea`);
    }
    /** Whose pieces of this tide a stretch hung on, or whose building. */
    function thanks(by, me, who) { const mates = by.filter((n) => n !== me && !who[n]).length, all = [...(by.includes(me) ? ['You'] : []), ...by.filter((n) => n !== me && who[n]).map((n) => who[n].slice(0, 10)), ...(mates ? ['Mate'] : [])]; return `♥ ${all.length > 2 ? 'all' : all.join(', ')}`; }
    function put(ids, place) {
        step(); const from = shown(); for (const [p, own] of from) if (own.some((id) => ids.includes(id))) mine.set(p, own.filter((id) => !ids.includes(id)));
        if (place !== null) mine.set(place, sorted([...(shown().get(place) ?? []), ...ids])); follow(); say.sound('take'); tryLand();
    }
    /** Before the wave: whatever is whole lands by itself. */
    function tryLand() { if (wall().at >= 0 && wall().at < STRETCHES || sent || night.rest) return; for (const some of [...plan().map((s) => [s]), plan()]) if (some.length && landAt(wall().spots, wall().foot, some).ok) { sent = frame; say.land(some); return; } }
    const whole = () => { const p = plan(); return p.length && landAt(wall().spots, wall().foot, p).ok ? p : null; };

    function down(px, py) {
        const [x, y] = [(px - scale[1]) / scale[0], (py - scale[2]) / scale[0]]; mouse = { x, y }; if (!night) return;
        const b = rects.buttons.find((r) => inside(r, x, y)); if (b) { b.act(); return; }
        if (peek || night.over) return; if (!mayLand(wall(), seat)) { if ([...rects.pieces, ...rects.sets].some((r) => inside(r, x, y))) tell('next strike first'); return; } const p = [...rects.pieces].reverse().find((r) => inside(r, x, y)); if (p) { const ids = marks.includes(p.id) ? marks : [p.id]; hold = { ids, id: p.id, x, y, dx: x - p.x + ids.indexOf(p.id) * PW, dy: y - p.y, moved: 0 }; return; }
        const s = rects.sets.find((r) => inside(r, x, y)); if (s) hold = { ids: s.ids, x, y, dx: x - s.x, dy: y - s.y + PH, moved: 0, set: s.place }; else if (marks.length) { const o = rects.slots.find((r) => inside(r, x, y)); if (o) lay(marks, o); } }
    /** Pieces go to a place, if it is one that can be laid on. */
    function lay(ids, slot) { if (slot.shut) { tell('too late here'); return; } const from = carried, there = shown().get(slot.place) ?? []; if (from === null && ids.every((id) => there.includes(id))) return; marks = []; carried = null; if (from !== slot.place && !(from !== null && change(from, ids, slot.place))) put(ids, slot.place); }
    /** A whole set let go on another one that it does not join: the two change places. Where it is now counts: since it was taken up somebody may have moved it, or the wave. */
    function change(from, ids, to) { const all = shown(), there = all.get(to), now = [...all].find(([, own]) => own.includes(ids[0]))?.[0] ?? from; if (!there || now === to || kindOf([...there, ...ids.filter((id) => !there.includes(id))])) return false; step(); for (const [p, own] of all) if (own.some((id) => ids.includes(id))) mine.set(p, own.filter((id) => !ids.includes(id))); const left = mine.get(now) ?? []; if (left.length) { steps.pop(); follow(); return false; } mine.set(to, ids); mine.set(now, there); follow(); say.sound('take'); tryLand(); return true; }
    function move(px, py) { mouse = { x: (px - scale[1]) / scale[0], y: (py - scale[2]) / scale[0] }; if (hold && Math.abs(mouse.x - hold.x) + Math.abs(mouse.y - hold.y) > 6) hold.moved = 1; }
    function up() {
        const h = hold; hold = null; if (!h || !night) return;
        if (!h.moved) { if (h.set !== undefined) { const off = carried === h.set; marks = off ? [] : [...h.ids]; carried = off ? null : h.set; say.sound('take'); return; } const slot = marks.length && !marks.includes(h.id) && rects.slots.find((r) => inside(r, mouse.x, mouse.y)); if (slot && !slot.shut) { const there = shown().get(slot.place) ?? []; if (carried !== null && carried !== slot.place || kindOf([...there, ...marks.filter((id) => !there.includes(id))]) && marks.some((id) => !there.includes(id))) { lay(marks, slot); return; } }
            // Clicked, a piece is marked, wherever it is: all that are marked go together. Clicked twice, one from the foot goes where it fits.
            const twice = last.id === h.id && frame - last.f < 24; last = { id: h.id, f: frame }; if (twice && !onWall(h.id)) { marks = marks.filter((id) => id !== h.id); for (const [p, ids] of shown()) if ((stretchOf(p) >= wall().at || wall().at >= STRETCHES) && kindOf([...ids, h.id])) { put([h.id], p); return; } const set = gather(h.id, footRow().filter((id) => id >= 0)); if (set) { marks = set; carried = null; tell('where?'); } else tell('no fit'); return; }
            carried = null; marks = marks.includes(h.id) ? marks.filter((id) => id !== h.id) : [...marks, h.id]; say.sound('take'); return; }
        const slot = rects.slots.find((r) => inside(r, mouse.x, mouse.y)); marks = []; if (slot?.shut) { tell('too late here'); return; } if (slot) {
            if (h.set !== undefined && h.set !== slot.place && change(h.set, h.ids, slot.place)) return;
            if (h.set !== slot.place) put(h.ids, slot.place); return;
        }
        // Let go over the foot: what came from there goes back; what stands in the wall stays in it.
        const back = h.ids.filter((id) => !onWall(id)); if (back.length) put(back, null); else if (!slot) { const p = [...mine].find(([, ids]) => ids.some((id) => h.ids.includes(id))); if (!p) tell('stays'); else { const was = JSON.stringify([...shown()].sort()); step(); mine.set(p[0], p[1].filter((id) => !h.ids.includes(id))); for (const s of wall().spots) if (s.ids.some((id) => h.ids.includes(id))) { mine.delete(s.place); } if (JSON.stringify([...shown()].filter(([, ids]) => ids.length).sort()) === was) { steps.pop(); tell('only the whole set'); } } }
    }

    let peek = false, taken = false, agreed = 0, agreedAt = -1, called = 1, again = 0, flow = 0;
    /** What a sign means, in a few words, while one points at it. */
    const sign = (x, y, w, h, t) => rects.says.push({ x, y, w, h, t }), meaning = (q) => [q.kept && 'came before', q.no >= 0 && `goes through ${SIGNS[q.no]}`, q.half && `${q.half === 'run' ? 'rows' : 'same numbers'} count half`, q.soft && 'carries no piece off'].filter(Boolean).join(', ');
    function draw(x, w, h, s, me, who, hush = -1, minds = [], quiet = { still: [], off: [] }) {
        if (peek && (s.phase !== 'wall' || s.over || !s.other)) peek = false; people = who; const own = s; if (peek) { s = seenBy(s, 1 - s.side); } night = s; seat = me; frame++; if (sent && frame - sent > 90) sent = 0; follow(); const k = Math.min(w / W, h / H), v = s.wall; scale = [k, (w - W * k) / 2, (h - H * k) / 2]; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(k, 0, 0, k, scale[1], scale[2]);
        const text = (t, a, b, size = 20, col = '#fff', align = 'center') => signs(x, t, a, b, size, col, align), box = (a, b, c, d, r, fill, line, lw = 2) => { x.beginPath(); x.roundRect(a, b, c, d, r); if (fill) { x.fillStyle = fill; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = lw; x.stroke(); } };
        rects.says.length = rects.pieces.length = rects.sets.length = rects.slots.length = rects.buttons.length = 0; const button = (label, a, b, c, d, act, col, dark = INK) => { box(a, b, c, d, 12, col, null); text(label, a + c / 2, b + d / 2 + 1, 24, dark); rects.buttons.push({ x: a, y: b, w: c, h: d, act }); };
        const may = !peek && mayLand(v, me) && !s.rest, all = shown(), mayClamp = v.at < STRETCHES, piece = (id, a, b, how = {}) => { const was = at.get(id) ?? { x: a, y: b }, held = hold?.moved && hold.ids.includes(id); if (held) { was.x = mouse.x - hold.dx + hold.ids.indexOf(id) * PW; was.y = mouse.y - hold.dy; } else { was.x += (a - was.x) * 0.3; was.y += (b - (how.mark ? 10 : 0) - was.y) * 0.3; } at.set(id, was); const c = KINDS[colourOf(id)]; x.globalAlpha = how.dim ? 0.45 : 1; box(was.x, was.y, PW - 4, PH, 8, '#f6f0df', held || how.mark ? '#fff' : how.open ? '#ff8f7a' : INK, how.open || held || how.mark ? 5 : 2); x.fillStyle = c; x.fillRect(was.x + 4, was.y + PH - 21, PW - 12, 16); const mid = was.x + (how.step && !held ? how.step / 2 + 1 : PW / 2 - 2); text(String(numberOf(id)), mid, was.y + 20, 29, INK); text(SIGNS[colourOf(id)], mid, was.y + PH - 13, 14, INK); x.globalAlpha = 1; };
        const tops = [];
        for (let i = 0; i < STRETCHES; i++) {
            const a = X0 + i * COL, q = v.strikes[i]; if (!q) continue; const past = i < v.at && !v.storm, struck = s.rest && v.last?.stretch === i, next = !s.over && i === (v.storm ? s.rest && v.last ? v.last.stretch : weakest(v) : Math.max(0, v.at)), sum = [...all].reduce((n, [p, ids]) => n + (stretchOf(p) === i && kindOf(ids) ? holdsOf(ids, q) : 0), 0), hit = v.hits[i];
            box(a + 4, 246, COL - 12, 336, 10, struck ? 'rgba(16,24,33,0.25)' : past ? 'rgba(12,20,28,0.62)' : next ? 'rgba(70,90,112,0.55)' : 'rgba(16,24,33,0.55)', next ? '#fff' : 'rgba(12,24,32,0.8)', next ? 4 : 2);
            if (v.storm) { if (!s.over && q.weight) { const ok = sum >= q.weight, t = `${sum} / ${q.weight}${ok ? '  ✓' : !next ? '' : v.storm >= BLOWS ? '   −½ ◍' : '   −◍'}`; box(a + 6, 200, COL - 16, 40, 10, INK, ok ? '#8bd17c' : '#ffb199', 3); text(t, a + COL / 2 - 4, 221, t.length > 22 ? 19 : 22, ok ? '#8bd17c' : '#ffb199'); } } else if (past) { box(a + 62, 116, 172, 44, 10, INK, null); text(hit ? '✓' : '✕', a + COL / 2 - 4, 139, 21, hit ? '#b9f0a8' : '#ff9a88'); const o = v.thanks[i], t = !o ? '' : o.short ? `−${o.short}` : o.by.length && s.players.filter((q) => q.here).length > 1 ? thanks(o.by, me, who) : ''; if (t) { const wide = 24 + t.length * 9; box(a + COL / 2 - 4 - wide / 2, 165, wide, 27, 8, 'rgba(12,24,32,0.8)', null); text(t, a + COL / 2 - 4, 179, 17, o.short ? '#ffd9cf' : '#ffe9b8'); } } else if (!q.weight) { box(a + 62, 116, 172, 44, 10, INK, '#8bd17c', 3); text('0', a + COL / 2 - 4, 139, 24, '#8bd17c'); } else { const ok = sum >= q.weight; box(a + 62, 116, 172, 44, 10, INK, ok ? '#8bd17c' : '#ffb199', 3); text(`${sum} / ${q.weight}${ok ? '  ✓' : ''}`, a + COL / 2 - 4, 139, 26, ok ? '#8bd17c' : '#ffb199'); if (!ok) { sign(a + 104, 165, 88, 27, 'lamps lost if it breaks'); box(a + 104, 165, 88, 27, 8, 'rgba(12,24,32,0.8)', null); text(costOf(sum, q.weight) > 1 ? '−◍◍' : '−◍', a + COL / 2 - 4, 179, 17, '#ffd9cf'); } if (HABIT(q)) { sign(a + 4, 76, COL - 16, 34, meaning(q)); box(a + 4, 76, COL - 16, 34, 8, '#ffd166'); text(HABIT(q), a + COL / 2 - 4, 94, HABIT(q).length > 24 ? 17 : 19, INK); } }
            for (let r = 0; r < SLOTS; r++) {
                const place = i * SLOTS + r, b = YS[r], ids = all.get(place) ?? [], over = hold?.moved && inside({ x: a + 8, y: b - 8, w: COL - 20, h: 104 }, mouse.x, mouse.y); rects.slots.push({ place, shut: past && v.at < STRETCHES, x: a + 8, y: b - 8, w: COL - 20, h: 104 }); box(a + 10, b - 6, COL - 24, 98, 8, over && (!past || v.at >= STRETCHES) ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)');
                if (!ids.length) continue; const step = Math.min(PW, (COL - 30 - PW) / Math.max(1, ids.length - 1)), good = kindOf(ids), firm = v.clamped.includes(place); tops.push(() => ids.forEach((id, n) => { const X = a + 14 + n * step; piece(id, X, b, { open: !good, dim: q.no === colourOf(id) && !past, mark: marks.includes(id), step: step < PW - 4 && n < ids.length - 1 ? step : 0 }); rects.pieces.push({ id, x: X, y: b, w: step < PW && n < ids.length - 1 ? step : PW, h: PH }); }));
                const y = b + PH + 6; if (good) { sign(a + 14, y, 150, 26, mine.has(place) ? 'yours, not laid yet' : 'drag: move the set'); if (mayClamp && !past) sign(a + 172, y, 110, 26, 'loses no piece'); const tag = tags.get(place), by = tag && frame - tag.f < 480 && !mine.has(place); rects.sets.push({ place, ids, x: a + 14, y, w: 150, h: 26 }); box(a + 14, y, 150, 24, 6, mine.has(place) ? '#f6f0df' : by ? '#7fc4de' : '#8a95a3'); text(mine.has(place) ? '✎' : by ? (who[tag.who] || ROLES[s.players[tag.who].role].name).slice(0, 10) : '⇄', a + 89, y + 13, 15, INK); } else text(why(ids), a + 18, y + 13, 18, '#ffb199', 'left');
                if (firm !== (clamps.get(place)?.firm ?? false)) clamps.set(place, { firm, since: frame });
                if (good && mayClamp && !past && !mine.has(place) && (v.clamps || firm)) { box(a + 172, y, 110, 24, 6, firm ? '#ffd166' : '#2a3038', '#ffd166'); text(firm ? 'clamp ✓' : 'clamp', a + 227, y + 13, 15, firm ? INK : '#ffd166'); rects.buttons.push({ x: a + 172, y, w: 110, h: 24, act: () => { const c = clamps.get(place); if (firm && c && !c.mine && frame - c.since < 150) { tell('clamped already'); return; } clamps.set(place, { firm: !firm, since: frame, mine: true }); say.clamp(place); } }); }
            }
        }
        const foot = footRow(), step = Math.min(PW + 4, (W - 120) / Math.max(1, foot.length));
        // What the sea will take of what still lies here has a wave over it.
        const lost = new Set(v.foot.length > DRY && !v.storm && s.tide < TIDES ? sorted(v.foot).slice(DRY) : []);
        foot.forEach((id, n) => { if (id < 0) return; const X = 60 + n * step, on = marks.includes(id); if (lost.has(id)) sign(X, FOOT - 34, step, PH + 34, 'the sea takes it after the wave'); piece(id, X, on ? FOOT - 10 : FOOT); if (lost.has(id) && !(hold?.moved && hold.ids.includes(id))) { const p = at.get(id), top = p.y + PH * 0.5; x.beginPath(); x.moveTo(p.x, top); x.bezierCurveTo(p.x + 14, top - 12, p.x + 26, top + 10, p.x + PW - 4, top - 2); x.lineTo(p.x + PW - 4, p.y + PH + 3); x.lineTo(p.x, p.y + PH + 3); x.closePath(); x.fillStyle = 'rgba(38,120,170,0.55)'; x.fill(); } if (on && !hold?.moved) box(X - 3, FOOT - 13, PW + 2, PH + 6, 10, null, '#fff', 4); rects.pieces.push({ id, x: X, y: FOOT, w: step, h: PH }); }); for (const f of tops) f(); if (hold?.moved) for (const id of hold.ids) piece(id, 0, 0);
        // What the others are about to do: their pieces and the places they build at, in their colour and with their name.
        if (!s.rest && !peek) for (const { seat: n, ids, places } of minds) { const c = COLOURS[n], tag = (a, b) => { const t = (who[n] || 'Somebody').slice(0, 10), wide = 18 + t.length * 9; box(a, b, wide, 24, 7, INK, c, 3); text(t, a + wide / 2, b + 13, 16, '#fff'); }; let first = null;
            for (const r of rects.pieces) if (ids.includes(r.id)) { box(r.x - 1, r.y - 1, PW - 2, PH + 2, 9, null, c, 5); first ??= r; } for (const o of rects.slots) if (places.includes(o.place)) { x.setLineDash([12, 8]); box(o.x + 2, o.y + 2, o.w - 4, 98, 8, null, c, 4); x.setLineDash([]); tag(o.x + o.w - 32 - 9 * (who[n] || 'Somebody').slice(0, 10).length, o.y - 2); } if (first) tag(first.x, first.y - 22); }
        if (meant && frame - meant.f < 420 && !peek) for (const o of rects.slots) if (meant.at.includes(o.place)) box(o.x + 3, o.y + 3, o.w - 6, 96, 9, null, '#ff8f7a', 5);
        // What was carried off goes up and away with the strike.
        if (s.rest && v.last) { const u = 1 - s.rest / (1.5 * FPS), a = X0 + v.last.stretch * COL; v.last.taken.forEach((id, n) => { x.globalAlpha = 1 - u; at.set(id, { x: a + 60 + n * 60, y: 300 - 260 * u }); piece(id, a + 60 + n * 60, 300 - 260 * u); x.globalAlpha = 1; }); }
        text(`Tide ${s.tide}/${TIDES}`, 24, 28, 22, '#fff', 'left'); for (let i = 0; i < LAMPS; i++) { x.beginPath(); x.arc(170 + i * 26, 28, 9, 0, 7); x.fillStyle = i < s.lamps ? '#ffd166' : '#39414b'; x.fill(); } text(`${v.clamps} clamp${v.clamps === 1 ? '' : 's'}`, 460, 28, 22, '#ffd166', 'left');
        text(`Score ${v.held}`, W - 24, 28, 22, '#fff', 'right');
        if (s.other && !peek) { const t = own.theirs; text(`Them  ◍ ${t.lamps}   ${t.wall.held}${t.done ? '  ✓' : ''}`, W / 2 + 60, 28, 20, '#ffb199'); if (!mine.size) button('Their wall', W - 292, 832, 232, 44, () => { peek = true; }, '#a99a78'); }
        const over0 = v.at >= STRETCHES; const tide = `${s.seed} ${s.tide}`; if (home !== tide && v.at < 0 && s.players[me]) {      // the first thing said at the wall: what became of one's load
            home = tide; const got = s.players[me].got, lost = s.moments.reduce((n, m) => (m.kind === 'swept' && m.player === me && s.frame - m.f < 900 ? n + m.n % 100 : n), 0);
            const said = [got && `You +${got}`, lost && `≈ −${lost}`, v.surf && `≈ +${v.surf}`].filter(Boolean).join('    '); if (said) tell(said);
        }
        if (agreed && !over0 && !s.ready[me] && !taken && !s.rest && v.at === agreedAt && v.hand !== me && v.dare === called) tell(`${who[v.hand] || 'Mate'} changed it`); if (v.shaken && v.shaken.seat !== me && s.frame - v.shaken.f < 60 && shook !== v.shaken.f) { shook = v.shaken.f; tell(`${who[v.shaken.seat] || 'Mate'} changed it`); } agreed = s.ready[me] && !quiet.off[me]; if (!s.ready[me]) taken = false; agreedAt = v.at;
        if (v.dare !== called) { again = v.dare > called ? frame : 0; called = v.dare; } if (again && frame - again < 300 && s.players.filter((q) => q.here).length > 1) text(`${v.caller === me ? 'You' : who[v.caller] || 'Mate'}: ×${v.dare}`, W / 2, 716, 22, '#7a3b22');
        const free = !s.rest && !s.over, gone = free && (s.ready[me] || s.done) ? quiet.still.findIndex((q, n) => q && n !== me && (s.done || !s.other || s.players[n].side === s.side)) : -1, call = free && quiet.still[me] && s.players.some((q, n) => n !== me && q.here && !q.mate && s.ready[n]);
        const news = again && frame - again < 300 || flash && frame - flash < 260 || gone >= 0 || call; if (peek) { text(`Them  ◍ ${s.lamps}   ${v.held}`, W / 2, 716, 22, INK); button('Our wall', W / 2 - 145, 746, 290, 62, () => { peek = false; }, '#7fc4de'); return; }
        if (gone >= 0) button(`Go on without ${(who[gone] || 'them').slice(0, 12)}`, W / 2 - 300, 698, 600, 34, () => say.without(gone), '#a9cfdc'); else if (call) text('The others are ready', W / 2, 716, 22, '#7a3b22');
        if (s.rest) flow = flow && frame; const over = v.at >= STRETCHES, laid = v.at >= 0 && !over && !mayLand(v, me); text(s.over ? (!v.storm || s.rest ? '' : s.lamps > 0 ? 'The wall stands' : '') : news ? '' : v.storm ? v.blows.map((b, i) => (i < v.storm - 1 ? '✓' : `${i === v.storm - 1 ? '▶ ' : ''}${b}`)).join('      ') : over ? (v.lit ? '+◍' : '') : v.at < 0 && s.swell ? `sea +${Math.round(SWELL * 100) * s.swell}%` : '', W / 2, 716, 22, INK);
        if (!s.rest && mine.size && !sent && !hold) tryLand(); const p = whole(), y = 746, runs0 = v.at >= 0 && !over; if (mine.size) { if (p && !sent && !s.rest && v.at >= 0 && !over) button('Lay it', W / 2 - 330, y, 170, 62, () => { sent = frame; say.land(p); }, '#8bd17c'); button('↩ All', runs0 ? 290 : 660, y, 150, 62, () => { mine.clear(); steps.length = 0; }, '#a99a78'); if (steps.length > 1) button('↩', runs0 ? 120 : 480, y, 160, 62, undo, '#a99a78'); }
        if (laid && v.back?.seat === me && !s.rest && !mine.size) button('↩', 420, y, 200, 62, () => say.unlay(), '#a99a78');
        // Let run, it comes on by itself as long as the next stretch holds.
        const runs = v.at >= 0 && !over && !v.storm, stands = runs && [...all].reduce((n, [p, ids]) => n + (stretchOf(p) === v.at && kindOf(ids) ? holdsOf(ids, v.strikes[v.at]) : 0), 0) >= v.strikes[v.at].weight; if (!runs || mine.size || hold || marks.length) flow = flood = 0; if (!stands && !flood) flow = 0; if (flow && !s.rest && !s.ready[me] && frame - flow > 40) { flow = frame; say.ready(true); }
        const on = s.ready[me]; if (s.done && !s.over) text('✓  … Them', W / 2 + 185, y + 32, 20, INK); else if (!s.rest && !s.over) { const next = !v.storm && !over ? Math.max(0, v.at) : -1, falls = next >= 0 && [...all].reduce((n, [p, ids]) => n + (stretchOf(p) === next && kindOf(ids) ? holdsOf(ids, v.strikes[next]) : 0), 0) < v.strikes[next].weight; const label = on ? awaited(s, me, who) : over ? s.tide >= TIDES ? 'Look  ▶' : 'Out  ▶' : (v.storm || falls) && sure === key() ? 'Falls! Anyway  ▶' : v.storm ? 'Come  ▶' : v.at < 0 ? 'Wave  ▶' : 'Strike  ▶'; if (label !== says) { says = label; since = frame; }
            // A second click that was meant for what stood here a moment ago does nothing.
            button(label, W / 2 + 40, over && !v.storm ? y + 44 : y, 290, over && !v.storm ? 46 : 62, () => { if (frame - since < 24) return; flow = flood = 0; if (!on && mine.size) { const r = landAt(wall().spots, wall().foot, plan()), open = r.bad?.[0]; if (open) meant = { at: [open.place], f: frame }; tell(whole() ? 'Lay it first' : r.why === 'sets' && open ? why(open.ids) : r.why === 'place' && open ? 'no place for these' : 'not whole'); return; } const at = v.storm ? v.strikes.findIndex((q, i) => q.weight && [...all].reduce((n, [p, ids]) => n + (stretchOf(p) === i && kindOf(ids) ? holdsOf(ids, q) : 0), 0) < q.weight) : -1; if (!on && at >= 0 && (v.storm >= BLOWS || at === weakest(v)) && sure !== key() || !on && falls && sure !== key()) { sure = key(); return; } if (on) taken = true; say.ready(!on); }, on ? '#8a95a3' : '#7fc4de'); }
        if (runs && stands && !s.rest && !mine.size && !on) { button(flow ? '■' : '▶▶', 670, y, 160, 62, () => { flow = flow ? 0 : frame - 41; }, flow ? '#ffd166' : '#a9cfdc'); }
        if (runs && !stands && !s.rest && !mine.size && !on) { button('All  ▶▶', 632, y, 198, 62, () => { flood = 1; flow = frame - 41; }, '#a99a78'); }
        // The open bet between two tides.
        if (over && s.offer >= 0 && !v.storm && !s.over && !s.rest && !mine.size && !peek) { const e = EVENTS[s.offer]; text(e.name, 60, y + 12, 22, INK, 'left'); ['Skip', 'Go'].forEach((l, i) => button(l, 380 + i * 170, y - 6, 160, 44, () => say.take(!!i), !!s.taken === !!i ? '#ffd166' : '#a99a78')); text(e.says, 60, y + 62, 20, '#5a4526', 'left'); if (s.taken && s.taker !== me) text(`${who[s.taker] || 'Mate'}: Go`, 420, y + 62, 18, '#7a3b22', 'left'); }
        if (v.at < 0 && !v.storm && !mine.size) { sign(60, y, 390, 60, 'sea and score, this many times'); text('Bet', 60, y + 32, 22, INK, 'left'); ['×1', '×2', '×3'].forEach((l, i) => button(l, 120 + i * 110, y + 4, 100, 54, () => say.dare(i + 1), v.dare === i + 1 ? '#ffd166' : '#a99a78')); }
        s.players.forEach((q, n) => { if (q.here && (!s.other || q.side === s.side)) text(`${n === me ? 'You' : (who[n] || ROLES[q.role].name).slice(0, 9)}${quiet.off[n] ? ' zz' : s.ready[n] ? ' ✓' : ''}`, 60 + n * 125, 866, 18, INK, 'left'); }); if (flash && frame - flash < 260) text(hint, W / 2, 716, 22, '#7a3b22');
        if (hush >= 0 && !peek && !s.over && !v.storm && !mine.size) button(hush ? 'Mates  ✕' : 'Mates  ✓', 1150, 8, 150, 38, () => say.hush(!hush), hush ? '#ffd166' : '#a99a78');
        let short = -1; for (let i = STRETCHES - 1; i >= Math.max(0, v.at); i--) if (v.strikes[i] && [...all].reduce((n, [p, ids]) => n + (stretchOf(p) === i && kindOf(ids) ? holdsOf(ids, v.strikes[i]) : 0), 0) < v.strikes[i].weight) short = i;
        const said = { laid: '✓', holds: 'holds', cannot: '✕' }, answer = s.moments.findLast((m) => said[m.kind] && s.frame - m.f < 420); if (answer && !peek) { box(answer.x - 80, answer.y - 17, 160, 34, 9, INK, COLOURS[answer.player], 3); text(`${ROLES[s.players[answer.player].role].name}  ${said[answer.kind]}`, answer.x, answer.y + 1, 18, '#fff'); }
        const tip = !s.rest && !s.over && !s.done && !hold && tips(s, short, frame); const [b1, b2, b3] = stormAhead(s), coming = v.storm || s.over || s.done || s.rest || peek || s.tide < TIDES - 2 ? '' : `${s.tide < TIDES ? '~ ' : ''}${b1}   ${b2}   ${b3}`;
        if (tip?.ghost) { const from = tip.ghost.ids.map((id) => rects.pieces.find((r) => r.id === id)), to = rects.slots.find((r) => r.place === tip.ghost.place); if (to && from.every(Boolean)) { const u = Math.min(1, (frame % 150) / 90), e = u * u * (3 - 2 * u); x.globalAlpha = 0.8; tip.ghost.ids.forEach((id, n) => { const f0 = from[n], X = f0.x + (to.x + 6 + n * PW - f0.x) * e, Y = f0.y + (to.y + 8 - f0.y) * e; box(X, Y, PW - 4, PH, 8, '#fbf7ea', '#ffd166', 4); text(String(numberOf(id)), X + PW / 2 - 2, Y + 20, 29, INK); text(SIGNS[colourOf(id)], X + PW / 2 - 2, Y + PH - 13, 14, INK); }); x.globalAlpha = 1; box(to.x + 2, to.y + 2, to.w - 4, 98, 8, null, '#ffd166', 4); } }
        else if (tip) drawTip(x, tip); if (coming) { sign(W - 360, 690, 320, 44, 'its three blows, at the very end'); box(W - 360, 690, 320, 44, 10, INK, '#ffb199', 3); x.beginPath(); x.moveTo(W - 344, 724); x.quadraticCurveTo(W - 338, 694, W - 312, 698); x.quadraticCurveTo(W - 290, 702, W - 284, 724); x.closePath(); x.fillStyle = '#8d9aa6'; x.fill(); x.beginPath(); x.arc(W - 326, 712, 2.5, 0, 7); x.fillStyle = INK; x.fill(); text(coming, W - 172, 713, 24, '#ffb199'); }
        const word = !hold && rects.says.findLast((r) => inside(r, mouse.x, mouse.y)); if (word) { const wide = signsWidth(x, word.t, 18) + 24, a = Math.min(W - wide - 8, Math.max(8, mouse.x - wide / 2)), b = mouse.y < 120 ? mouse.y + 26 : mouse.y - 50; box(a, b, wide, 32, 8, '#fbf7ea', INK, 2); text(word.t, a + wide / 2, b + 17, 18, INK); }
    }
    return { back, draw, again: () => { tips = createWallTips(seen); }, down, move, up, clear: () => { mine.clear(); marks = []; carried = null; hold = null; rowOf = ''; }, /** Whether somebody here has pieces in hand, or laid but not yet whole: the mates wait for that. */ get busy() { return !!(hold || marks.length || mine.size); }, get peeking() { return peek; }, /** What one has in mind, for the others to see. */ get mind() { return { ids: [...new Set([...marks, ...(hold?.moved ? hold.ids : []), ...[...mine.values()].flat()])], places: [...mine].filter(([, ids]) => ids.length).map(([p]) => p) }; }, get mine() { return mine; }, get rects() { return rects; }, get scale() { return scale; } };
}
