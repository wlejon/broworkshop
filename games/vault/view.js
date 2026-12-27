// view.js — the room as it is seen; it never moves. stage.js draws it in the round,
// and this says where each piece lies on the screen and writes over it: numbers,
// frames, the beats, the lock, the people. What is only for the eye (where a piece
// is on its way to, numbers that rise) is kept here.
import { PIECES, DRILL, BRACE, LURE, COIL, kindOf, numberOf, misfits, isCircuit } from "./sets.js";
import { WIDE, DEEP, BENCHES, EXIT, EXIT_R, QUIET, SWEEP, OVER, LEAD, BEAT, HABITS, HUNTER, blastOf, onBench, handOf, shut, heldBy, foresee, forecast, forces, worn } from "./rules.js";
import { houseOf, turned, askOf, apart } from "./houses.js";
import { jointly, asLaidOut, laidOut, lacks } from "./plans.js";
import { BELLS, ROOMS, GIFTS, BY, kept as keeps, needOf } from "./locks.js";
import { createStage } from "./stage.js";
import { createFinale, feats } from "./finale.js";

export const KIND = [
    { ink: '#c8452a', glow: '#ff8a5c' }, { ink: '#2567b8', glow: '#6fb2ff' }, { ink: '#9a3fa8', glow: '#e79af2' }, { ink: '#23804a', glow: '#74dc98' },
];
export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#f3eee2', SOFT = '#b7c2c4', INK = '#210a07', FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI;

/** A kind's own shape, so that colour is never alone. */
export function mark(g, kind, x, y, r) {
    g.beginPath();
    if (kind === DRILL) { g.moveTo(x, y - r); g.lineTo(x + r * 0.95, y + r * 0.75); g.lineTo(x - r * 0.95, y + r * 0.75); }
    else if (kind === BRACE) g.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
    else if (kind === LURE) g.arc(x, y, r * 0.92, 0, TAU);
    else { const a = r * 0.34, b = r * 0.98; g.moveTo(x - a, y - b); for (const [u, v] of [[a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) g.lineTo(x + u, y + v); }
    g.closePath(); g.fill();
}

/** Null where there is nothing to draw the room with. */
export async function createView(canvas, under_) {
    const g = canvas.getContext('2d'), stage = await createStage(under_), finale = createFinale();
    if (!stage) return null;
    let W = 0, H = 0, u = 60, ox = 0, oy = 0, tw = 34, th = 45;
    /** Of every piece: where it is drawn now, how large, and since when it glows. */
    const at = Array.from({ length: PIECES }, () => ({ x: 0, y: 0, seen: false, flash: -1e9, fell: -1e9 }));
    const pops = [], rings = [], deeds = [], DEED = 260;
    let seen = 0, clock = 0, hurt = -1e9, laid = null, handBox = null, chute = null, door = null, beats = null;

    function size() {
        const k = globalThis.devicePixelRatio || 1;
        W = innerWidth; H = innerHeight;
        canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        g.setTransform(k, 0, 0, k, 0, 0);
        u = Math.min((W - 330) / WIDE, (H - 262) / DEEP);
        ox = (W - u * WIDE) / 2; oy = 112;
        tw = Math.min(58, u * 0.62); th = tw * 1.32;
        // (Right of these stand the page's own buttons.)
        handBox = { x: 28, y: H - 128, w: W - 476, h: 112 };
        chute = { x: W - 420, y: H - 128, w: 180, h: 112 };
        // The door of the lock, in what is left at the right.
        const left = ox + u * WIDE + 14, r = Math.min(76, (W - left - 14) * 0.36, H * 0.08);
        door = { x: (left + W - 14) / 2, y: 58 + r, r };
        // Under it, down to the buttons, the nine beats.
        const top = door.y + r + 88;
        beats = { x: left, y: top + 40, w: W - 14 - left, h: (H - 146 - top - 40) / 9 };
        stage.layout({ W, H, u, ox, oy, tw, hand: handBox, chute, door });
    }
    const sx = (x) => ox + x * u, sy = (y) => oy + y * u;
    const round = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const write = (s, x, y, px, colour = TEXT, align = 'center', weight = 500) => { g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; if (colour !== INK) { g.lineJoin = 'round'; g.lineWidth = 2.5 + px * 0.09; g.strokeStyle = '#0c1214d9'; g.strokeText(s, x, y); } g.fillStyle = colour; g.fillText(s, x, y); };

    /** Where the k-th of n pieces of bench b lies: its middle, on the screen. */
    const fits = (n) => Math.min(1, u * 3.3 / (n * (tw + 2))), slot = (b, k, n) => { const w = (tw + 2) * fits(n); return [sx(BENCHES[b][0]) + (k - (n - 1) / 2) * w, sy(BENCHES[b][1])]; };

    /**
     * Where the pieces of bench b lie. As long as the pointer is over a bench (`still`)
     * those that lie there stay where they are, whoever takes one or adds one at an end:
     * nothing slides away under a hand. Once the pointer is gone they close up.
     */
    let kept = null;
    function places(b, ids, still) {
        const n = ids.length, scale = fits(n), fresh = () => ({ xs: ids.map((_, k) => slot(b, k, n)[0]), scale });
        if (!still) { if (kept && kept.b === b) kept = null; return fresh(); }
        const as = kept && kept.b === b && ids.map((id) => kept.xs.get(id)), known = as ? as.flatMap((x, k) => (x === undefined ? [] : [k])) : [];
        let out = null;
        if (known.length && known.at(-1) - known[0] === known.length - 1) {
            const wide = (tw + 2) * kept.scale, xs = ids.map((_, k) => (k < known[0] ? as[known[0]] - (known[0] - k) * wide : k > known.at(-1) ? as[known.at(-1)] + (k - known.at(-1)) * wide : as[k]));
            if (Math.abs(xs[0] - sx(BENCHES[b][0])) < u * 1.6 && Math.abs(xs.at(-1) - sx(BENCHES[b][0])) < u * 1.6 && xs.every((x, k) => !k || x > xs[k - 1])) out = { xs, scale: kept.scale };
        }
        out ||= fresh();
        kept = { b, scale: out.scale, xs: new Map(ids.map((id, k) => [id, out.xs[k]])) };
        return out;
    }

    /** A piece about (x, y): the thing itself, and at its foot a plate with its number and its kind's mark. */
    /** Whether somebody else is at work on bench b now, not only has just laid something there. */
    const atWork = (state, me, b) => heldBy(state, me, b) >= 0 && !state.holds[b][2];
    function piece(id, x, y, { scale = 1, ghost = '', bad = false, mute = false, held = false, tip = 0 } = {}) {
        // (In a long row, where a piece is narrow, the mark stands under the number, and that is larger.)
        const narrow = scale < 0.86, w = tw * scale - 2, h = th * scale, k = kindOf(id), glow = Math.max(0, 1 - (clock - at[id].flash) / 34), high = w * (narrow ? 1.16 : 0.56), top = y + (narrow && !tip ? th : h) / 2 - high;
        stage.piece(id, x, y + h * 0.1, scale, { lift: held ? 0.4 : 0.075, glow, tip });
        if (tip) return;
        round(x - w / 2, top, w, high, 6 * scale);
        g.fillStyle = glow > 0 ? KIND[k].glow : bad ? '#f0b36a' : mute ? '#dba198' : '#f4efe2'; g.fill();
        if (ghost) { g.lineWidth = 3; g.strokeStyle = ghost; round(x - w / 2 - 1.5, top - 1.5, w + 3, high + 3, 7 * scale); g.stroke(); }
        g.fillStyle = KIND[k].ink;
        g.font = `750 ${Math.round(w * (narrow ? 0.8 : 0.55))}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(numberOf(id)), x - (narrow ? 0 : w * 0.18), top + high * (narrow ? 0.38 : 0.53));
        if (narrow) mark(g, k, x, top + high * 0.82, w * 0.17); else mark(g, k, x + w * 0.23, top + high * 0.5, w * 0.155);
        if (mute) { g.lineWidth = 2.5; g.strokeStyle = '#8e2415'; g.beginPath(); g.moveTo(x - w * 0.42, top + high * 0.82); g.lineTo(x + w * 0.42, top + high * 0.18); g.stroke(); }
    }

    /** What has happened since the last picture, as things for the eye. */
    function take(state, me) {
        for (const e of state.events) {
            if (e.id <= seen) continue;
            seen = e.id;
            stage.happen(e, state);
            const rise = (x, y, s, colour, px = 22) => pops.push({ x: sx(x), y: sy(y), s, colour, px, t: clock });
            if (e.what === 'fire') for (const id of e.ids) at[id].flash = clock;
            if (e.what === 'grab') rise(e.x, e.y, '+' + e.v, '#ffd98a', 15 + Math.min(16, e.v));
            if (e.what === 'held') { rings.push({ x: sx(e.x), y: sy(e.y), r: blastOf(state) * u, colour: KIND[BRACE].glow, t: clock }); rise(...BENCHES[e.by], 'held', KIND[BRACE].glow, 24); }
            if (e.what === 'struck') { rings.push({ x: sx(e.x), y: sy(e.y), r: blastOf(state) * u, colour: '#ff5a48', t: clock, full: true }); for (const id of e.ids) at[id].fell = clock; }
            if (e.what === 'unlocked') { rise(EXIT[0], 3.2, e.last ? 'The vault is open' : 'The lock is open', '#ffe9b0', 44); rings.push({ x: sx(EXIT[0]), y: sy(EXIT[1]), r: 5 * u, colour: '#ffd98a', t: clock }); }
            if (e.what === 'hit') { const p = state.players[e.p]; rise(p.x, p.y - 0.6, e.times > 2 ? `hit: \u00d7${e.times / 2} is now \u00d7${e.now / 2}` : 'hit', '#ff7a66', e.p === me ? 40 : 24); if (e.p === me) hurt = clock; }
            if (e.what === 'up' && e.p !== me) deeds.push({ b: e.b, p: e.p, t: clock, text: `${state.players[e.p].name} took this row up` });
            if (e.what === 'forced' && e.v) { rise(EXIT[0] + (e.p % 2 ? 1.2 : -1.2), 2.2 - 0.5 * (e.p >> 1), `lock +${e.v}`, '#ffd98a', 32); rings.push({ x: sx(EXIT[0]), y: sy(EXIT[1]), r: 3 * u, colour: '#ffd98a', t: clock }); }
            if (e.what === 'banked') { const p = state.players[e.p]; rise(p.x, p.y - 0.6, 'banked ' + e.v, '#ffe9b0', 28); }
            // What another has laid or moved is framed for a while, with their name: nothing changes unseen.
            if (e.what === 'landed' && e.p !== me && (e.laid || e.moved)) e.benches.forEach((b, k) => deeds.push({ b, p: e.p, t: clock, text: k ? '' : `${[e.p, ...e.with].map((i) => (i === me ? 'you' : state.players[i].name)).join(' and ')}: ${[e.laid && `${e.laid} laid`, e.moved && `${e.moved} moved`].filter(Boolean).join(', ')}` }));
        }
    }

    function room(state) {
        // The bank: who puts away what they carry at the bell stands in it as a dot.
        const [ex, ey] = EXIT, some = state.players.filter((p) => p.on && p.banking);
        write('BANK', sx(ex), sy(ey), 17, some.length ? '#d9c48a' : SOFT, 'center', 700);
        some.forEach((p, k) => { g.beginPath(); g.arc(sx(ex) + (k - (some.length - 1) / 2) * 24, sy(ey) + 26, 9, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill(); });
    }

    function draw(state, ui) {
        clock++;
        take(state, ui.me);
        g.clearRect(0, 0, W, H);
        if (state.phase === OVER) { ended(state, ui.me); return; }
        room(state);
        // What anybody has laid out is seen by all, in their colour; one's own comes before another's.
        const me = state.players[ui.me], seen_ = new Set(), others = state.players.filter((p) => p.on && p !== me && p.plan.length), plans = new Map(), by = new Map();
        // (Where several have laid something on one bench it lies there together, and stands as soon as it is whole.)
        for (const part of jointly(state, [me, ...others])) for (const [b, ids] of part.benches) { const on = part.by.filter((p) => p.plan.some((m) => m[1] === b || m[2] === b)); plans.set(b, { ids, on, p: on[0] || part.by[0] }); }
        for (const p of [...others, me]) for (const [id] of p.plan) by.set(id, PEOPLE[p.i]);

        // What the others have between their fingers now, on its way to somewhere: { p, ids, x, y } in the room's measure.
        const carried = state.phase === QUIET ? state.players.flatMap((p) => { const o = p.on && p !== me && ui.held(p.i); return o && Array.isArray(o.ids) && Number.isFinite(o.x + o.y) ? [{ p, x: o.x, y: o.y, ids: o.ids.slice(0, 13).filter((id) => { const w = state.where[id]; return (w === 100 + p.i || (w >= 0 && w < 10)) && !ui.drag?.ids.includes(id); }) }] : []; }) : [], away = new Set(carried.flatMap((o) => o.ids));

        // What the next strike is after, now.
        g.save(); round(ox, oy, u * WIDE, u * DEEP, 14); g.clip();
        for (const s of state.strikes) {
            if (s.done) continue;
            const f = s.locked ? s : foresee(state, s);
            if (f.x < 0) continue;
            // (The Hunter's shows a beat before it falls too, while it still goes along with its runner: it is filled once it stops.)
            const left = LEAD + (s.beat - 1) * BEAT - state.t, near = state.phase === SWEEP && (s.locked || (s.habit === HUNTER && f.target < 0 && left < BEAT * 1.5));
            // (Blue: a brace holds it, and nobody need run.)
            const colour = f.braced ? KIND[BRACE].glow : '#ff5a48';
            g.lineWidth = near ? 4 : 1.5; g.strokeStyle = near ? colour : colour + '55';
            if (near) {
                g.beginPath(); g.arc(sx(f.x), sy(f.y), blastOf(state) * u, 0, TAU); g.fillStyle = colour + (f.braced ? '12' : s.locked ? '22' : '08'); g.fill(); if (!s.locked) g.setLineDash([14, 10]); g.stroke(); g.setLineDash([]);
                g.beginPath(); g.arc(sx(f.x), sy(f.y), blastOf(state) * u * Math.max(0, Math.min(1, left / BEAT)), 0, TAU); g.stroke();
            }
        }

        g.restore();

        // In the quiet: what the bell would bring, and what would be struck before its own beat comes.
        const f = state.phase === QUIET ? forecast(state) : null, mute = new Map(), silent = new Set();
        // (What is struck is lost, all that lies there, whether it has gone off or not.)
        const lost = new Map();
        if (f) for (const { n: on, target, held, lost: many } of f.falls) if (!held && many && !lost.has(target)) lost.set(target, on);
        if (f) for (const { beat, n: on, target, held } of f.falls) if (!held && target >= 0) for (const id of onBench(state, target)) if (turned(state, numberOf(id)) > beat && !silent.has(id)) { silent.add(id); mute.set(target, { on, n:(mute.get(target)?.n || 0) + 1 }); }

        const tags = new Map();
        for (const s of state.strikes) if (!s.done) { const { target } = s.locked ? s : foresee(state, s); if (target >= 0) tags.set(target, [...(tags.get(target) || []), s]); }

        for (let b = 0; b < BENCHES.length; b++) {
            // (A piece that is laid out in two places lies where its owner's plan says.)
            const [x, y] = BENCHES[b], touched = plans.get(b), ids = (touched ? touched.ids : onBench(state, b)).filter((id) => !seen_.has(id)), bad = touched && ids.length && !isCircuit(ids), odd = bad && ids.length > 3 ? misfits(ids) : [];
            const w = u * 3.42, h = th + 22, over = ui.over === b;
            if (shut(state, b)) { round(sx(x) - w / 2, sy(y) - h / 2, w, h, 8); g.fillStyle = '#0c1214c8'; g.fill(); g.setLineDash([7, 7]); g.lineWidth = 2; g.strokeStyle = '#94a3a8'; g.stroke(); g.setLineDash([]); write('shut', sx(x), sy(y), 19, SOFT); continue; }
            const shown = ui.hint && ui.hint.benches.has(b);
            if (over || shown || touched) { round(sx(x) - w / 2, sy(y) - h / 2, w, h, 8); if (over) { g.fillStyle = '#ffffff1c'; g.fill(); } g.lineWidth = shown ? 5 : 3; g.strokeStyle = shown ? '#7fe0c0' : bad ? '#f0a04a' : touched ? PEOPLE[touched.p.i] : '#ffffff80'; g.stroke(); }
            const { xs, scale } = places(b, ids, state.phase === QUIET && ui.y > 0 && placeAt(ui.x, ui.y).b === b);
            ids.forEach((id, k) => {
                seen_.add(id);
                if (away.has(id)) return;
                go(id, xs[k], sy(y));
                if (ui.drag && ui.drag.ids.includes(id)) return;
                piece(id, at[id].x, at[id].y, { scale, ghost: ui.hint && ui.hint.ids.has(id) ? '#7fe0c0' : ui.picked.has(id) ? '#fff' : by.get(id) || '', bad: odd.includes(id), mute: silent.has(id) });
            });
            const beside = [sx(x) - w / 2 + 10, sy(y) + (y < 4 ? 1 : -1) * (h / 2 + 15)];
            // (Short where the numbers of many strikes stand beside it.)
            const long = (tags.get(b) || []).length < 2;
            // (While one holds something over a bench: that it would pay half there, before it lies.)
            const next = over && ui.drag && !bad ? [...ids.filter((id) => !ui.drag.ids.includes(id)), ...ui.drag.ids] : null;
            if (next && next.some((id) => kindOf(id) === DRILL) && isCircuit(next) && worn(state, next)) write(long ? 'would pay half: it lay like this' : 'would pay half', ...beside, 17, '#d9c48a', 'left', 650);
            else if (bad) write((touched.on.length > 1 ? 'together: ' : '') + lacks(ids), ...beside, 17, '#f5b56a', 'left', 650);
            else if (lost.has(b) && !touched) write(`${long ? `all lost on ${lost.get(b)}` : 'all lost'}${mute.has(b) ? `, ${mute.get(b).n} unused` : ''}`, ...beside, 17, '#ff9a8a', 'left', 650);
            else if (f && ids.some((id) => kindOf(id) === DRILL) && worn(state, ids)) write(long ? 'as at the last bell: pays half' : 'pays half', ...beside, 17, '#d9c48a', 'left', 650);
            // The strikes that would fall here, as things lie: on which number.
            (tags.get(b) || []).forEach((s, k) => {
                const tx = sx(x) + w / 2 - 14 - k * 27, ty = sy(y) + (y < 4 ? 1 : -1) * (h / 2 + 15);
                // (One that no brace holds has corners.)
                if (s.bare) { g.beginPath(); for (let i = 0; i < 16; i++) { const q = i * TAU / 16, r = i % 2 ? 11 : 17; g.lineTo(tx + r * Math.cos(q), ty + r * Math.sin(q)); } g.closePath(); g.fillStyle = '#ffd98a'; } else { g.beginPath(); g.arc(tx, ty, 12, 0, TAU); g.fillStyle = (s.locked ? s : foresee(state, s)).braced ? KIND[BRACE].glow : '#ff5a48'; }
                g.fill();
                write(String(s.n), tx, ty + 1, 15, INK, 'center', 800);
            });
        }

        // One's own way: from the runner to where the pointer is.
        if (state.phase === SWEEP && !ui.keys && ui.y > oy && ui.y < oy + u * DEEP && Math.hypot(ui.x - sx(me.x), ui.y - sy(me.y)) > u * 0.6) { g.setLineDash([3, 9]); g.lineCap = 'round'; g.lineWidth = 3; g.strokeStyle = '#ffffff90'; g.beginPath(); g.moveTo(sx(me.x), sy(me.y)); g.lineTo(ui.x, ui.y); g.stroke(); g.setLineDash([]); g.lineCap = 'butt'; }
        { const at = apart(state.players, me.i); for (const p of state.players) if (p.on) runner(p, p === me, at[p.i]); }
        while (deeds.length && clock - deeds[0].t > DEED) deeds.shift();
        if (state.phase === QUIET) for (const { b, p, t, text } of deeds) {
            const [x, y] = BENCHES[b], w = u * 3.42, h = th + 22;
            g.globalAlpha = Math.min(1, (DEED - clock + t) / 40);
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 8); g.lineWidth = 3; g.strokeStyle = PEOPLE[p]; g.stroke();
            // (One line to a bench: the last, and none where somebody has a hand.)
            if (text && !deeds.some((o) => o.b === b && o.text && o.t > t) && !atWork(state, me, b)) plate(text, sx(x), sy(y) + (y < 4 ? -1 : 1) * (h / 2 + 16), 16, PEOPLE[p]);
            g.globalAlpha = 1;
        }
        // Why a piece has gone back, said where one let go of it.
        if (ui.refused && clock - ui.refused.t0 < 130) plate(ui.refused.text, ui.refused.x, Math.max(30, ui.refused.y - 44), 17, '#f5b56a'); else if (ui.refused && ui.refused.t0 === undefined) ui.refused.t0 = clock;
        // Where somebody points, and what they have said.
        for (const { by: who, b, text, at: since } of ui.points) {
            // (What somebody means to do with it, or not, is good for longer than a look.)
            const long = text === 'Look here' ? 5 : 25, t = (performance.now() - since) / 1000; if (t > long || state.phase !== QUIET || !state.players[who]?.on) continue;
            const [x, y] = BENCHES[b], w = u * 3.42 + 14 - 6 * Math.sin(t * 6), h = th + 25 - 4 * Math.sin(t * 6), said = `${who === ui.me ? 'You' : state.players[who].name}: ${text[0] === 'I' ? text : text[0].toLowerCase() + text.slice(1)}`;
            g.globalAlpha = Math.min(1, (long - t) * 2);
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 11); g.lineWidth = 6; g.strokeStyle = PEOPLE[who]; g.stroke();
            plate(said, sx(x), sy(y) + (y < 4 ? -1 : 1) * (h / 2 + 18), 17, PEOPLE[who]); g.globalAlpha = 1;
        }
        // Who has a hand on a bench: the others see it before anything has changed there.
        if (state.phase === QUIET) for (let b = 0; b < BENCHES.length; b++) {
            if (!atWork(state, me, b)) continue;
            const [who] = state.holds[b], [x, y] = BENCHES[b], w = u * 3.42 + 10, h = th + 32;
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 10); g.setLineDash([12, 8]); g.lineWidth = 4; g.strokeStyle = PEOPLE[who]; g.stroke(); g.setLineDash([]);
            plate(`${state.players[who].name} is at work here`, sx(x), sy(y) + (y < 4 ? -1 : 1) * (h / 2 + 14), 16, PEOPLE[who]);
        }
        // (Beside them, where neither the strikes on a bench nor what they carry stands.)
        for (const [who, { beat, text, at: since }] of ui.asks) {
            const t = (performance.now() - since) / 1000; if (t > 8 || state.phase !== QUIET || !state.players[who]?.on) { ui.asks.delete(who); continue; }
            const { x, y } = state.players[who]; g.font = `750 18px ${FONT}`;
            plate(text, sx(x) + (who % 2 ? 1 : -1) * (u * 0.5 + g.measureText(text).width / 2), sy(y) + u * 0.1, 18, PEOPLE[who]);
            if (beat) { const h = Math.min(beats.h, 72); round(beats.x - 3, beats.y + (beat - 1) * h - 1, beats.w + 6, h - 3, 8); g.lineWidth = 4; g.strokeStyle = PEOPLE[who]; g.stroke(); }
        }
        for (const p of state.players) if (p.on && ui.word(p.i)) { g.font = `750 20px ${FONT}`; plate(ui.word(p.i), sx(p.x) + (p.i % 2 ? 1 : -1) * (u * 0.5 + g.measureText(ui.word(p.i)).width / 2), sy(p.y) - u * 0.35, 20, PEOPLE[p.i]); }

        // The benches that kept a Done from being said, for as long as they are not whole.
        const since = (performance.now() - ui.wrongAt) / 1000;
        if (state.phase === QUIET && since < 12) for (const b of ui.wrong.keys()) {
            const now = plans.get(b); if (!now || now.p !== me || !now.ids.length || isCircuit(now.ids)) { ui.wrong.delete(b); continue; }
            const [x, y] = BENCHES[b], grow = 6 * Math.abs(Math.sin(since * 5)) * (since < 3 ? 1 : 0), w = u * 3.42 + 14 + grow, h = th + 26 + grow;
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 11); g.lineWidth = 7; g.strokeStyle = '#ff9f2e'; g.stroke();
        }
        // The first time one runs: what the runner goes by.
        if (state.phase === SWEEP && state.round === 1 && state.t < LEAD + BEAT) plate(ui.keys ? 'You go by the arrow keys' : 'You run to where your pointer is', sx(me.x), sy(me.y) - u * 1.25, 20, '#fff');

        for (const r of rings) { const k = (clock - r.t) / 26; if (k > 1) continue; g.globalAlpha = 1 - k; g.lineWidth = 7 * (1 - k) + 1; g.strokeStyle = r.colour; g.beginPath(); g.arc(r.x, r.y, r.r * (0.35 + 0.75 * k), 0, TAU); g.stroke(); if (r.full) { g.globalAlpha = 0.35 * (1 - k); g.fillStyle = r.colour; g.fill(); } g.globalAlpha = 1; }
        while (rings.length && clock - rings[0].t > 26) rings.shift();
        for (const p of pops) { const k = (clock - p.t) / 62; g.globalAlpha = Math.max(0, 1 - k ** 3); write(p.s, p.x, p.y - 44 * (1 - (1 - k) ** 2), p.px, p.colour, 'center', 750); g.globalAlpha = 1; }
        while (pops.length && clock - pops[0].t > 62) pops.shift();

        // What was struck falls away.
        for (let id = 0; id < PIECES; id++) { const k = (clock - at[id].fell) / 24; if (k < 1 && !seen_.has(id)) piece(id, at[id].x + 26 * k * ((id * 7) % 5 - 2), at[id].y - 90 * k * (1 - k) + 34 * k * k, { scale: 1 - 0.55 * k, tip: 0.01 + 5 * k }); }

        hand(state, me, ui, seen_);
        track(state, f, f && plans.size ? forecast(state, asLaidOut(state)).coins : -1);
        people(state, ui);
        // (Hit oneself: the edges of the picture go red for a moment.)
        const ache = 1 - (clock - hurt) / 50;
        if (ache > 0) { const red = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.6); red.addColorStop(0, '#ff2a1800'); red.addColorStop(1, '#ff2a18b0'); g.globalAlpha = ache; g.fillStyle = red; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
        for (const { p, ids, x, y } of carried) if (ids.length) {
            const X = sx(Math.max(0.5, Math.min(WIDE - 0.5, x))), Y = sy(Math.max(0.3, Math.min(DEEP - 0.3, y)));
            ids.forEach((id, k) => { seen_.add(id); go(id, X + (k - (ids.length - 1) / 2) * (tw + 3), Y); piece(id, at[id].x, at[id].y, { scale: 1.08, held: true, ghost: PEOPLE[p.i] }); });
            plate(p.name, at[ids[0]].x + (ids.length - 1) * (tw + 3) / 2, at[ids[0]].y - th * 0.95, 16, PEOPLE[p.i]);
        }
        if (ui.drag) ui.drag.ids.forEach((id, k) => { at[id].x = ui.x + (k - ui.drag.ids.indexOf(ui.drag.id)) * (tw + 3); at[id].y = ui.y; piece(id, at[id].x, at[id].y, { scale: 1.12, held: true }); });
        for (let id = 0; id < PIECES; id++) at[id].seen = seen_.has(id);
        stage.show(state, 1 / 60, ui.me);
    }
    /** After the night: everybody about the bank, and under each what they did best. */
    function ended(state, me) {
        const s = finale.at(state), best = feats(state.players);
        still(s);
        if (finale.there) for (const p of s.players) if (p.on) { const y = sy(p.y) + u * 0.42; plate(p.i === me ? 'You' : p.name, sx(p.x), y, 19, PEOPLE[p.i]); plate(best.get(p.i), sx(p.x), y + 31, 16, TEXT); }
    }
    /** The room without a word on it, behind the first page. */
    function still(state) {
        g.clearRect(0, 0, W, H);
        for (let b = 0; b < BENCHES.length; b++) { const ids = onBench(state, b); ids.forEach((id, k) => { const [x, y] = slot(b, k, ids.length); stage.piece(id, x, y + th * 0.1, fits(ids.length)); }); }
        stage.show(state, 1 / 60);
    }

    /** A piece on its way to where it lies. */
    function go(id, x, y) { const a = at[id]; if (!a.seen) { a.x = x; a.y = y; } else { a.x += (x - a.x) * 0.28; a.y += (y - a.y) * 0.28; } }

    /** Words on a dark plate, so that they can be read over anything. */
    function plate(text, x, y, px, colour) {
        g.font = `750 ${px}px ${FONT}`;
        const w = g.measureText(text).width + 18;
        round(x - w / 2, y - px * 0.85, w, px * 1.7, 7); g.fillStyle = '#12181be6'; g.fill();
        write(text, x, y + 1, px, colour, 'center', 750);
    }

    /** At somebody's feet their letter, one's own in a ring; over their head what they carry. */
    function runner(p, mine, { x, y } = p) {
        const X = sx(x), Y = sy(y), r = u * 0.13, c = PEOPLE[p.i];
        if (mine) { g.beginPath(); g.ellipse(X, Y, u * 0.4, u * 0.31, 0, -0.35, Math.PI + 0.35); g.lineWidth = 3.5; g.strokeStyle = '#fff'; g.stroke(); }
        g.beginPath(); g.arc(X, Y + u * 0.31, r, 0, TAU); g.fillStyle = c; g.fill(); g.lineWidth = 2; g.strokeStyle = '#12181b'; g.stroke();
        write('ABCD'[p.i], X, Y + u * 0.31 + 1, r * 1.45, INK, 'center', 800);
        if (p.haul) write(String(p.haul), X, Y - u * 0.96, 19, c, 'center', 750);
    }

    /** What lies in the hand to be seen: without what is laid out, with what is being taken back. */
    const inHand = (state, me, sort) => sort([...handOf(state, me.i).filter((id) => !me.plan.some((m) => m[0] === id) && !me.trade.includes(id)), ...me.plan.filter((m) => m[2] >= 100).map((m) => m[0])]);
    function hand(state, me, ui, seen_) {
        const ids = inHand(state, me, ui.sort), step = Math.min(tw * 1.32 + 4, handBox.w / Math.max(1, ids.length));
        if (!ids.length) write('Nothing left in your hand', handBox.x + handBox.w / 2, handBox.y + 56, 16, SOFT);
        // (While the pointer is over the hand its pieces stay where they are, with gaps where some have gone: the next click hits what it was meant for.)
        const over =state.phase === QUIET && ui.y > handBox.y && ui.x < chute.x && !ui.drag;
        if (!over || !laid || laid.byNumber !== ui.byNumber || laid.W !== W || !ids.every((id) => laid.xs.has(id))) laid = { byNumber: ui.byNumber, W, xs: new Map(ids.map((id, k) => [id, handBox.x + handBox.w / 2 + (k - (ids.length - 1) / 2) * step])) };
        ids.forEach((id) => {
            seen_.add(id);
            go(id, laid.xs.get(id), handBox.y + 56);
            if (!ui.drag || !ui.drag.ids.includes(id)) piece(id, at[id].x, at[id].y, { scale: 1.3, ghost: ui.hint && ui.hint.ids.has(id) ? '#7fe0c0' : ui.picked.has(id) ? '#fff' : ui.no === id ? '#f0a04a' : '' });
        });
        if (ui.overChute) { round(chute.x, chute.y, chute.w, chute.h, 8); g.fillStyle = '#ffffff1c'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#ffffff80'; g.stroke(); }
        write('Swap up to 3', chute.x + chute.w / 2, chute.y + 17, 17, TEXT, 'center', 650);
        if (!me.trade.length) { write('drop them here: as many', chute.x + chute.w / 2, chute.y + 48, 14, SOFT); write('others come after the', chute.x + chute.w / 2, chute.y + 66, 14, SOFT); write('bell, at no cost', chute.x + chute.w / 2, chute.y + 84, 14, SOFT); }
        me.trade.forEach((id, k) => { seen_.add(id); go(id, chute.x + chute.w / 2 + (k - 1) * (tw * 0.9 + 5), chute.y + 66); if (!ui.drag || !ui.drag.ids.includes(id)) piece(id, at[id].x, at[id].y, { scale: 0.9 }); });
    }

    /** The nine beats, one under the other: what goes off on each, what it brings, and where the warden comes. */
    function track(state, f, laid) {
        const { x, w, h } = beats, tall = Math.min(h, 72), { where } = state, high = tall * 0.31, low = tall * 0.68;
        const beat = state.phase === SWEEP ? (state.t - LEAD) / BEAT + 1 : 0;
        for (let row = 1; row <= 9; row++) {
            const n = turned(state, row), y = beats.y + (row - 1) * tall, s = state.strikes.find((q) => q.beat === row), live = [0, 0, 0, 0];
            for (let id = 0; id < PIECES; id++) if (where[id] >= 0 && where[id] < 10 && numberOf(id) === n) live[kindOf(id)]++;
            const on = beat >= row && beat < row + 1, past = beat >= row + 1, many = live[0] + live[1] + live[2] + live[3], gap = Math.min(15, (w - (f && f.by[n] ? 104 : 84)) / Math.max(1, many));
            round(x, y, w, tall - 4, 8); g.fillStyle = on ? '#4a5f55' : s && !s.done ? '#4a2523' : '#1f2a2e'; g.globalAlpha = past ? 0.5 : 1; g.fill();
            write(String(n), x + 19, y + tall / 2 - 1, Math.min(28, tall * 0.55), s ? '#ffb3a6' : TEXT, 'center', 750);
            let k = 0;
            for (let kind = 0; kind < 4; kind++) for (let i = 0; i < live[kind]; i++, k++) { g.fillStyle = KIND[kind].glow; mark(g, kind, x + 46 + k * gap, y + high, Math.min(6, tall * 0.13)); }
            if (s) {
                const held = !s.bare && live[BRACE] >= s.need, a = Math.min(12, tall * 0.26);
                // As many squares as braces are needed, filled for those that are there; a square struck out where none holds it.
                if (s.bare) {
                    const cx = x + w - 10 - a / 2, cy = y + low;
                    g.lineWidth = 2; g.strokeStyle = '#ffd98a'; g.beginPath(); g.rect(cx - a / 2, cy - a / 2, a, a); g.moveTo(cx - a * 0.8, cy + a * 0.8); g.lineTo(cx + a * 0.8, cy - a * 0.8); g.stroke();
                } else for (let i = 0; i < s.need; i++) { g.fillStyle = g.strokeStyle = KIND[BRACE].glow; g.lineWidth = 2; g.beginPath(); g.rect(x + w - 10 - a - i * (a + 5), y + low - a / 2, a, a); if (live[BRACE] > i) g.fill(); else g.stroke(); }
                write(HABITS[s.habit].name, x + 40, y + low, Math.min(17, tall * 0.38), held ? KIND[BRACE].glow : s.bare ? '#ffd98a' : '#ff9a8a', 'left', 700);
            }
            if (f && f.by[n]) write('+' + f.by[n], x + w - 9, y + (s ? high : tall / 2 - 1), Math.min(18, tall * 0.4), '#ffd98a', 'right', 700);
            g.globalAlpha = 1;
        }
        lock(state, f);
        const mid = x + w / 2, over = beats.y - 21;
        if (f) { g.font = `750 28px ${FONT}`; // (While something lies there that is not whole yet: what the bell would bring, going by what of it is.)
            const a = g.measureText(String(f.coins)).width, b = laid >= 0 ? `now, ${laid} as laid` : 'thrown at this bell'; g.font = `600 16px ${FONT}`; const long = g.measureText(b).width, px = Math.min(16, 16 * (w - a - 9) / long), all = a + 9 + long * px / 16;
            write(String(f.coins), mid - all / 2, over, 28, '#ffd98a', 'left', 750); write(b, mid - all / 2 + a + 9, over + 2, px, laid < 0 || laid === f.coins ? TEXT : laid < f.coins ? '#ff9a8a' : '#9ad8a6', 'left', 600); }
        else write(state.flood ? 'Gather!' : 'Run!', mid, over, 28, state.flood ? '#ffd98a' : '#ff9a8a', 'center', 750);
    }

    /** The room's lock: a ring about its door that fills with the gold picked up; lighter, what the next bell can bring. */
    function lock(state, f) {
        const { need, got, open, pays } = state.lock, { x, y, r } = door, R = r + 15, low = y + R;
        const arc = (v, colour, wide = 13) => { if (v <= 0) return; g.beginPath(); g.arc(x, y, R, -TAU / 4, -TAU / 4 + TAU * Math.min(1, v / need)); g.lineWidth = wide; g.strokeStyle = colour; g.stroke(); };
        write(state.room === ROOMS ? 'The vault' : 'The lock', x, y - R - 20, 18, TEXT, 'center', 700);
        arc(need, '#0c1214d9', 19); arc(need, '#26343a');
        // (Paler: what the bell would bring; in the sweep, what still lies on the floor.)
        // (And before the bell, reddish, the blow of those who bank.)
        const blow = state.phase === QUIET ? state.players.reduce((a, p) => a + (p.on && p.banking ? forces(state, p) : 0), 0) : 0;
        if (!open && blow) arc(got + (f ? f.coins : 0) + blow, '#c8744a');
        if (!open) arc(got + (f ? f.coins : state.coins.reduce((a, c) => a + c.v, 0)), f ? '#80693a' : '#b9964a');
        arc(open ? need : got, open ? '#9ad8a6' : '#ffcf5c');
        write(open ? 'open' : `${need - got} to pick up`, x, low + 27, 21, open ? '#9ad8a6' : TEXT, 'center', 700);
        write(open ? `paid ${pays} each` : `of ${need}, pays ${pays} each`, x, low + 51, 16, TEXT);

    }

    /** At the left: which room it is, everybody, and what they have been given. */
    function people(state, ui) {
        write(`Lock ${state.room} of ${ROOMS}`, 14, 32, 23, TEXT, 'left', 700);
        // The bells of the night, those that have rung dark: what is left until dawn.
        const left = BELLS - state.round + (state.phase === QUIET ? 1 : 0);
        for (let k = 0; k < BELLS; k++) { g.beginPath(); g.arc(21 + k * 21, 60, 6.5, 0, TAU); g.fillStyle = k < BELLS - left ? '#26343a' : '#ffd166'; g.fill(); g.lineWidth = 2; g.strokeStyle = k < BELLS - left ? '#4a5b62' : '#12181b'; g.stroke(); }
        write(left > 1 ? `${left} bells until dawn` : left ? 'the last bell before dawn' : 'dawn', 14, 84, 16, left > 1 ? TEXT : '#ffd98a', 'left', 600);
        // Whether one is in time for the vault: by which bell this lock should be open.
        if (state.round === BELLS) { if (!state.lock.open) write(`shut at dawn: you keep ${Math.floor(100 * keeps(state))} %`, 14, 105, 15, '#ffd98a', 'left', 600); }
        else if (state.room < ROOMS && !state.lock.open) { const late = state.round > BY[state.room - 1]; write(late ? `late: in time was bell ${BY[state.room - 1]}` : `in time: this lock by bell ${BY[state.room - 1]}`, 14, 105, 15, late ? '#ff9a7a' : '#9ad8a6', 'left', 600); }
        // What the locks behind this one will ask.
        const many = state.players.filter((p) => p.on).length, behind = Array.from({ length: ROOMS - state.room }, (_, k) => `${state.room + k + 1 === ROOMS ? 'vault ' : ''}${needOf(state.room + k + 1, many, false, askOf(state.house, many))}`);
        if (behind.length) write(`then ${behind.join(', ')}`, 14, 125, 15, SOFT, 'left', 600);
        let y = 160;
        if (state.house) {
            write(houseOf(state).name, 14, 149, 17, '#ffe2a6', 'left', 700);
            y = 171;
            let line = '';
            for (const word of [...houseOf(state).says.split(' '), '']) {
                g.font = `600 15px ${FONT}`;
                if (word && g.measureText(`${line} ${word}`).width < 196) { line += (line ? ' ' : '') + word; continue; }
                write(line, 14, y, 15, SOFT, 'left', 600); y += 20; line = word;
            }
            y += 20;
        }
        for (const p of state.players) {
            if (!p.on) continue;
            const x = 14;
            g.beginPath(); g.arc(x + 15, y, 14, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill(); write('ABCD'[p.i], x + 15, y + 1, 17, INK, 'center', 800);
            if (ui.speaks(p.i)) { g.beginPath(); g.arc(x + 15, y, 16, 0, TAU); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
            write(p.i === ui.me ? 'You' : p.name, x + 38, y - (p.computer ? 6 : 0), 19, TEXT, 'left', 700);
            if (p.computer) write('computer', x + 38, y + 10, 13, SOFT, 'left', 500);
            write('banked ' + p.bank, x, y + 29, 17, TEXT, 'left', 600);
            write(`carries ${p.haul}`, x, y + 52, 17, TEXT, 'left', 600);
            write(`\u00d7${p.times / 2}`, x + 112, y + 52, 20, '#ffd98a', 'left', 750);
            if (p.done) write('done', x + 112, y, 17, '#9ad8a6', 'left', 700);
            y += 92;
        }
        state.gifts.forEach((id, k) => write(GIFTS.find((o) => o.id === id).name, 14, y + 4 + k * 25, 17, '#e7c9f2', 'left', 600));
    }

    /** What is under a point of the screen: the place, and the piece, taken where it is seen, also on its way. */
    function under(state, me, x, y) {
        const to = placeAt(x, y);
        let id, d = 1e9;
        for (let k = 0; k < PIECES; k++) {
            const a = at[k], big = state.where[k] >= 100 && !me.plan.some((m) => m[0] === k) && !me.trade.includes(k) ? 1.3 : 1, dx = Math.abs(a.x - x), dy = Math.abs(a.y - y);
            if (a.seen && dx <= tw * big / 2 + 2 && dy <= th * big / 2 + 3 && dx + dy < d) { d = dx + dy; id = k; }
        }
        if (id === undefined) return { ...to, id };
        const planned = me.plan.find((m) => m[0] === id), b = planned ? planned[2] : state.where[id];
        return b < BENCHES.length ? { ...to, place: to.place === 'floor' ? 'bench' : to.place, id, ids: laidOut(state, me).get(b) || onBench(state, b) } : { ...to, id };
    }
    function placeAt(x, y) {
        if (x > chute.x && y > chute.y && x < chute.x + chute.w) return { place: 'chute' };
        if (y > handBox.y) return { place: 'hand' };
        for (let b = 0; b < BENCHES.length; b++) if (Math.abs(sx(BENCHES[b][0]) - x) <= u * 1.72 && Math.abs(sy(BENCHES[b][1]) - y) <= th / 2 + 18) return { place: 'bench', b };
        return { place: 'floor' };
    }

    size();
    /** Another night, or another table: nothing of the one before is left on the screen. What happened up to `upto` is no news to whoever has just come. */
    function fresh(upto = 0) { stage.fresh(); seen = upto; pops.length = rings.length = deeds.length = 0; for (const a of at) { a.seen = false; a.flash = a.fell = -1e9; } }
    /** Which of the nine beats is at a point of the screen, or 0. */
    const rowAt = (x, y) => { const k = Math.floor((y - beats.y) / Math.min(beats.h, 72)); return x >= beats.x && k >= 0 && k < 9 ? k + 1 : 0; };
    return { draw, still, stage, size, fresh, under, rowAt, toRoom: (x, y) => [(x - ox) / u, (y - oy) / u], toScreen: (x, y) => [sx(x), sy(y)], pieceAt: (id) => at[id], chuteAt: () => [chute.x + chute.w / 2, chute.y + chute.h / 2] };
}
