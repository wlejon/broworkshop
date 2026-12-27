// view.js — the room as it is seen; it never moves. stage.js draws it in the round,
// and this says where each piece lies on the screen and writes over it: numbers,
// frames, the beats, the lock, the people. What is only for the eye (where a piece
// is on its way to, numbers that rise) is kept here.
import { PIECES, DRILL, BRACE, LURE, COIL, kindOf, numberOf, misfits, isCircuit } from "./sets.js";
import { WIDE, DEEP, BENCHES, EXIT, EXIT_R, QUIET, SWEEP, OVER, LEAD, BEAT, HABITS, HUNTER, blastOf, onBench, handOf, shut, heldBy, foresee, forecast, forces, worn } from "./rules.js";
import { MARKS, houseOf, turned, askOf, apart } from "./houses.js";
import { jointly, asLaidOut, laidOut } from "./plans.js";
import { BELLS, ROOMS, GIFTS, BY, kept as keeps, needOf } from "./locks.js";
import { KIND, PEOPLE, mark, sign, hasSigns, widthOf, drawLine, lackSigns } from "./signs.js";
import { createStage } from "./stage.js";
import { createFinale, feats } from "./finale.js";

const TEXT = '#f3eee2', SOFT = '#b7c2c4', INK = '#210a07', FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI;


/** Null where there is nothing to draw the room with. */
export async function createView(canvas, under_) {
    const g = canvas.getContext('2d'), stage = await createStage(under_), finale = createFinale();
    if (!stage) return null;
    let W = 0, H = 0, u = 60, ox = 0, oy = 0, tw = 34, th = 45;
    /** Of every piece: where it is drawn now, how large, and since when it glows. */
    const at = Array.from({ length: PIECES }, () => ({ x: 0, y: 0, seen: false, flash: -1e9, fell: -1e9 }));
    const pops = [], rings = [], deeds = [], DEED = 260;
    let seen = 0, clock = 0, hurt = -1e9, laid = null, handBox = null, chute = null, door = null, beats = null;
    /** What stands on the screen as signs, and what each says in words to a pointer that rests on it. */
    let tells = [];
    const tells_ = (x, y, w, h, text) => tells.push({ x, y, w, h, text });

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
    const write = (s, x, y, px, colour = TEXT, align = 'center', weight = 500) => { if (hasSigns(s)) { drawLine(g, s, x, y, px, align, weight, (t, l) => write(t, l, y, px, colour, 'left', weight)); return; } g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; if (colour !== INK) { g.lineJoin = 'round'; g.lineWidth = 2.5 + px * 0.09; g.strokeStyle = '#0c1214d9'; g.strokeText(s, x, y); } g.fillStyle = colour; g.fillText(s, x, y); };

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
        // (Struck before its own beat comes: the hammer is over it.)
        if (mute) sign(g, 'hammer', x + w * 0.3, top - 1, Math.max(15, w * 0.42));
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
            if (e.what === 'held') { rings.push({ x: sx(e.x), y: sy(e.y), r: blastOf(state) * u, colour: KIND[BRACE].glow, t: clock }); rise(...BENCHES[e.by], `{b}{hammer}{no}`, KIND[BRACE].glow, 28); }
            if (e.what === 'struck') { rings.push({ x: sx(e.x), y: sy(e.y), r: blastOf(state) * u, colour: '#ff5a48', t: clock, full: true }); for (const id of e.ids) at[id].fell = clock; }
            if (e.what === 'unlocked') { rise(EXIT[0], 1.7, e.last ? '{openvault}' : `{open} +${e.pays}`, '#ffe9b0', 64); rings.push({ x: sx(EXIT[0]), y: sy(EXIT[1]), r: 5 * u, colour: '#ffd98a', t: clock }); }
            if (e.what === 'hit') { const p = state.players[e.p]; rise(p.x, p.y - 0.6, e.times > 2 ? `{boom} \u00d7${e.times / 2} {to} \u00d7${e.now / 2}` : '{boom}', '#ff7a66', e.p === me ? 40 : 24); if (e.p === me) hurt = clock; }
            if (e.what === 'up' && e.p !== me) deeds.push({ b: e.b, p: e.p, t: clock, text: `${state.players[e.p].name} {up}` });
            if (e.what === 'forced' && e.v) { rise(EXIT[0] + (e.p % 2 ? 1.2 : -1.2), 3.1 - 0.5 * (e.p >> 1), `{hammer}{lock} +${e.v}`, '#ffd98a', 32); rings.push({ x: sx(EXIT[0]), y: sy(EXIT[1]), r: 3 * u, colour: '#ffd98a', t: clock }); }
            if (e.what === 'banked') { const p = state.players[e.p]; rise(p.x, p.y - 0.6, '{bank} +' + e.v, '#ffe9b0', 28); }
            // What another has laid or moved is framed for a while, with their name: nothing changes unseen.
            if (e.what === 'landed' && e.p !== me && (e.laid || e.moved)) e.benches.forEach((b, k) => deeds.push({ b, p: e.p, t: clock, text: k ? '' : `${[e.p, ...e.with].map((i) => (i === me ? 'you' : state.players[i].name)).join(' + ')} ${[e.laid && `+${e.laid}`, e.moved && `{swap}${e.moved}`].filter(Boolean).join(' ')}` }));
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
        g.clearRect(0, 0, W, H); tells = [];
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

        const olds = f ? BENCHES.map((_, b) => b).filter((b) => { const ids = onBench(state, b); return !plans.has(b) && ids.some((id) => kindOf(id) === DRILL) && worn(state, ids); }) : [], first = olds.length === 1 ? olds[0] : -1;
        const tags = new Map();
        for (const s of state.strikes) if (!s.done) { const { target } = s.locked ? s : foresee(state, s); if (target >= 0) tags.set(target, [...(tags.get(target) || []), s]); }

        for (let b = 0; b < BENCHES.length; b++) {
            // (A piece that is laid out in two places lies where its owner's plan says.)
            const [x, y] = BENCHES[b], touched = plans.get(b), ids = (touched ? touched.ids : onBench(state, b)).filter((id) => !seen_.has(id)), bad = touched && ids.length && !isCircuit(ids), odd = bad && ids.length > 3 ? misfits(ids) : [];
            const w = u * 3.42, h = th + 22, over = ui.over === b;
            if (shut(state, b)) { round(sx(x) - w / 2, sy(y) - h / 2, w, h, 8); g.fillStyle = '#0c1214c8'; g.fill(); g.setLineDash([7, 7]); g.lineWidth = 2; g.strokeStyle = '#94a3a8'; g.stroke(); g.setLineDash([]); write('{shut}', sx(x), sy(y), 30, SOFT); continue; }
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
            // (While one holds something over a bench: that it would pay half there, before it lies.)
            const next = over && ui.drag && !bad ? [...ids.filter((id) => !ui.drag.ids.includes(id)), ...ui.drag.ids] : null;
            if (next && next.some((id) => kindOf(id) === DRILL) && isCircuit(next) && worn(state, next)) write('{half}\u00bd', ...beside, 22, '#e2cf9a', 'left', 700);
            else if (bad) { const need = lackSigns(ids), px = 27 + (ui.wrong.has(b) ? 3 * Math.abs(Math.sin(clock / 12)) : 0); write(need, beside[0], beside[1] + (y < 4 ? 9 : -9), px, '#f5b56a', 'left', 650); }
            // (Half: as it lay at the last bell. With one piece more it pays all again: shown while the pointer is on it, and as long as there is only one such row.)
            else if (f && !lost.has(b) && ids.some((id) => kindOf(id) === DRILL) && worn(state, ids)) write(ids.length < 9 && (first === b || ui.at === b) ? '{half}\u00bd  +{_} {to} {coin}' : '{half}\u00bd', ...beside, 20, '#e2cf9a', 'left', 700);
            // The strikes that would fall here, as things lie: on which number.
            (tags.get(b) || []).forEach((s, k) => {
                const tx = sx(x) + w / 2 - 14 - k * 27, ty = sy(y) + (y < 4 ? 1 : -1) * (h / 2 + 15);
                // (One that no brace holds has corners.)
                if (s.bare) { g.beginPath(); for (let i = 0; i < 16; i++) { const q = i * TAU / 16, r = i % 2 ? 11 : 17; g.lineTo(tx + r * Math.cos(q), ty + r * Math.sin(q)); } g.closePath(); g.fillStyle = '#ffd98a'; } else { g.beginPath(); g.arc(tx, ty, 12, 0, TAU); g.fillStyle = (s.locked ? s : foresee(state, s)).braced ? KIND[BRACE].glow : '#ff5a48'; }
                g.fill();
                write(String(s.n), tx, ty + 1, 15, INK, 'center', 800);
                // (The hammer once, before the numbers: all that lies here is lost.)
                if (k === tags.get(b).length - 1 && lost.has(b) && !touched) write('{hammer}', tx - 28, ty, 21, INK);
            });
        }

        // One's own way: from the runner to where the pointer is.
        if (state.phase === SWEEP && !ui.keys && ui.y > oy && ui.y < oy + u * DEEP && Math.hypot(ui.x - sx(me.x), ui.y - sy(me.y)) > u * 0.6) { g.setLineDash([3, 9]); g.lineCap = 'round'; g.lineWidth = 3; g.strokeStyle = '#ffffff90'; g.beginPath(); g.moveTo(sx(me.x), sy(me.y)); g.lineTo(ui.x, ui.y); g.stroke(); g.setLineDash([]); g.lineCap = 'butt'; }
        { const at = apart(state.players, me.i); for (const p of state.players) if (p.on) runner(p, p === me, at[p.i]); }
        // Whom the Hunter is after, at their shoulder.
        if (state.phase === QUIET) { let k = 0; for (const s of state.strikes) { if (s.done || s.habit !== HUNTER) continue; const o = foresee(state, s); if (o.target >= 0 || o.x < 0) continue; const X = sx(o.x) + u * 0.52, Y = sy(o.y) - u * 0.42 + 28 * k++; write('{hammer}', X, Y, 22, INK); g.beginPath(); g.arc(X + 25, Y, 12, 0, TAU); g.fillStyle = o.braced ? KIND[BRACE].glow : '#ff5a48'; g.fill(); write(String(s.n), X + 25, Y + 1, 15, INK, 'center', 800); } }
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
        for (const { by: who, b, text, sign: shown, at: since } of ui.points) {
            // (What somebody means to do with it, or not, is good for longer than a look.)
            const long = text === 'Look here' ? 5 : 25, t = (performance.now() - since) / 1000; if (t > long || state.phase !== QUIET || !state.players[who]?.on) continue;
            const [x, y] = BENCHES[b], w = u * 3.42 + 14 - 6 * Math.sin(t * 6), h = th + 25 - 4 * Math.sin(t * 6), said = `${who === ui.me ? 'You' : state.players[who].name} ${shown || text}`;
            g.globalAlpha = Math.min(1, (long - t) * 2);
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 11); g.lineWidth = 6; g.strokeStyle = PEOPLE[who]; g.stroke();
            plate(said, sx(x), sy(y) + (y < 4 ? -1 : 1) * (h / 2 + 18), 21, PEOPLE[who]); g.globalAlpha = 1;
        }
        // Who has a hand on a bench: the others see it before anything has changed there.
        if (state.phase === QUIET) for (let b = 0; b < BENCHES.length; b++) {
            if (!atWork(state, me, b)) continue;
            const [who] = state.holds[b], [x, y] = BENCHES[b], w = u * 3.42 + 10, h = th + 32;
            // (Striped in their colour, for nobody else can use it now.)
            g.save(); round(sx(x) - w / 2, sy(y) - h / 2, w, h, 10); g.clip(); g.globalAlpha = 0.4; g.lineWidth = 7; g.strokeStyle = PEOPLE[who]; for (let k = -h; k < w; k += 30) { g.beginPath(); g.moveTo(sx(x) - w / 2 + k, sy(y) + h / 2); g.lineTo(sx(x) - w / 2 + k + h, sy(y) - h / 2); g.stroke(); } g.restore();
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 10); g.setLineDash([12, 8]); g.lineWidth = 4; g.strokeStyle = PEOPLE[who]; g.stroke(); g.setLineDash([]);
            plate(`${state.players[who].name} {busy}`, sx(x), sy(y) + (y < 4 ? -1 : 1) * (h / 2 + 14), 17, PEOPLE[who]);
        }
        // (Beside them, where neither the strikes on a bench nor what they carry stands.)
        for (const [who, { beat, text, sign: shown = text, met, at: since }] of ui.asks) {
            // (What was asked for lies there: the wish is gone.)
            const t = (performance.now() - since) / 1000; if (t > 8 || met?.(state) || state.phase !== QUIET || !state.players[who]?.on) { ui.asks.delete(who); continue; }
            const { x, y } = state.players[who];
            plate(shown, sx(x) + (who % 2 ? 1 : -1) * (u * 0.5 + widthOf(g, shown, 22, 750) / 2), sy(y) + u * 0.1, 22, PEOPLE[who]);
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
        if (state.phase === SWEEP && state.round === 1 && state.t < LEAD + BEAT) plate(ui.keys ? '{keys} {to} {coin}' : '{pointer} {to} {coin}', sx(me.x), sy(me.y) - u * 1.3, 30, '#fff');

        for (const r of rings) { const k = (clock - r.t) / 26; if (k > 1) continue; g.globalAlpha = 1 - k; g.lineWidth = 7 * (1 - k) + 1; g.strokeStyle = r.colour; g.beginPath(); g.arc(r.x, r.y, r.r * (0.35 + 0.75 * k), 0, TAU); g.stroke(); if (r.full) { g.globalAlpha = 0.35 * (1 - k); g.fillStyle = r.colour; g.fill(); } g.globalAlpha = 1; }
        while (rings.length && clock - rings[0].t > 26) rings.shift();
        for (const p of pops) { const k = (clock - p.t) / 62; g.globalAlpha = Math.max(0, 1 - k ** 3); write(p.s, p.x, p.y - 44 * (1 - (1 - k) ** 2), p.px, p.colour, 'center', 750); g.globalAlpha = 1; }
        while (pops.length && clock - pops[0].t > 62) pops.shift();

        // What was struck falls away.
        for (let id = 0; id < PIECES; id++) { const k = (clock - at[id].fell) / 24; if (k < 1 && !seen_.has(id)) piece(id, at[id].x + 26 * k * ((id * 7) % 5 - 2), at[id].y - 90 * k * (1 - k) + 34 * k * k, { scale: 1 - 0.55 * k, tip: 0.01 + 5 * k }); }

        hand(state, me, ui, seen_);
        track(state, f, f && plans.size ? forecast(state, asLaidOut(state)).coins : -1, ui);
        if (state.phase === QUIET && ui.lesson) lesson(ui.lesson, state);
        if (ui.runs) running(me);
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
        if (finale.there) for (const p of s.players) if (p.on) { const y = sy(p.y) + u * 0.42; plate(p.i === me ? 'You' : p.name, sx(p.x), y, 19, PEOPLE[p.i]); plate(best.get(p.i), sx(p.x), y + 34, 21, TEXT); }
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
        const w = widthOf(g, text, px, 750) + 18;
        round(x - w / 2, y - px * 0.85, w, px * 1.7, 7); g.fillStyle = '#12181be6'; g.fill();
        write(text, x, y + 1, px, colour, 'center', 750);
    }

    /** The first move, shown and not told: a pointer takes pieces of the hand up and brings them to a bench, again and again. */
    function shownWays({ moves }, state) {
        const all = moves.filter(([id]) => at[id].seen && state.where[id] >= 100); if (!all.length) return [];
        const [bx, by] = BENCHES[all[0][1]], there = onBench(state, all[0][1]).length, n = there + all.length;
        return all.map(([id], i) => ({ id, from: [at[id].x, at[id].y - th * 0.95], to: [there ? sx(bx) + u * 1.3 - (all.length - 1 - i) * tw : slot(all[0][1], i, n)[0], sy(by)] }));
    }
    function lesson({ moves }, state) {
        const all = shownWays({ moves }, state); if (!all.length) return;
        const k = clock % 170 / 170, ease = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }, go_ = ease((k - 0.12) / 0.6), fade = Math.min(1, k / 0.1, (1 - k) / 0.12);
        const [bx, by] = BENCHES[moves[0][1]];
        let px = 0, py = 0;
        g.globalAlpha = 0.9 * fade;
        round(sx(bx) - u * 1.71, sy(by) - (th + 22) / 2, u * 3.42, th + 22, 8); g.lineWidth = 4; g.setLineDash([12, 8]); g.strokeStyle = '#fff'; g.stroke(); g.setLineDash([]);
        all.forEach(({ id, from: [x0, y0], to: [x1, y1] }, i) => {
            const x = x0 + (x1 - x0) * go_, y = y0 + (y1 - y0) * go_ - 50 * Math.sin(Math.PI * go_);
            sign(g, `${numberOf(id)}${'dblc'[kindOf(id)]}`, x, y, tw * 0.95); if (!i) { px = x; py = y; }
        });
        sign(g, 'pointer', px + tw * 0.35, py + tw * 0.55, tw * 0.8); g.globalAlpha = 1;
    }

    /** Before the first bell: what comes after it. The bell rings, the pointer goes ahead, and the runner follows it from coin to coin. */
    function running(p) {
        const X = sx(EXIT[0]), top = sy(EXIT[1] + EXIT_R), low = sy(Math.max(...BENCHES.map((o) => o[1]))) - th / 2 - 14, h = Math.min(u * 1.25, low - top - 6), Y = (top + low) / 2, w = u * 5, s = h * 0.5;
        const k = clock % 210 / 210, ease = (a, b) => { const v = Math.max(0, Math.min(1, (k - a) / (b - a))); return v * v * (3 - 2 * v); };
        const spots = [[-0.2, 0.18], [0.14, -0.2], [0.4, 0.16]].map(([a, b]) => [X + a * w, Y + b * h]), way = (f) => { const i = Math.min(1, Math.floor(f)), q = f - i; return [spots[i][0] + (spots[i + 1][0] - spots[i][0]) * q, spots[i][1] + (spots[i + 1][1] - spots[i][1]) * q]; };
        const ahead = way(ease(0.12, 0.28) + ease(0.5, 0.66)), behind = way(ease(0.2, 0.48) + ease(0.58, 0.86));
        round(X - w / 2, Y - h / 2, w, h, 10); g.fillStyle = '#0c1214e0'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ffd16680'; g.stroke();
        g.save(); g.translate(X - w * 0.4, Y); g.rotate(k < 0.14 ? 0.3 * Math.sin(k * 180) : 0); sign(g, 'bell', 0, 0, s); g.restore();
        if (k < 0.45) sign(g, 'coin', ...spots[1], s * 0.6); if (k < 0.83) sign(g, 'coin', ...spots[2], s * 0.6);
        g.setLineDash([3, 7]); g.lineWidth = 2.5; g.strokeStyle = '#ffffff90'; g.beginPath(); g.moveTo(...behind); g.lineTo(...ahead); g.stroke(); g.setLineDash([]);
        sign(g, `p${p.i}`, ...behind, s); sign(g, 'pointer', ahead[0] + s * 0.25, ahead[1] + s * 0.3, s * 0.72);
    }

    /** At somebody's feet their letter, one's own in a ring; over their head what they carry. */
    function runner(p, mine, { x, y } = p) {
        const X = sx(x), Y = sy(y), r = u * 0.13, c = PEOPLE[p.i];
        if (mine) { g.beginPath(); g.ellipse(X, Y, u * 0.4, u * 0.31, 0, -0.35, Math.PI + 0.35); g.lineWidth = 3.5; g.strokeStyle = '#fff'; g.stroke(); }
        g.beginPath(); g.arc(X, Y + u * 0.31, r, 0, TAU); g.fillStyle = c; g.fill(); g.lineWidth = 2; g.strokeStyle = '#12181b'; g.stroke();
        write('ABCD'[p.i], X, Y + u * 0.31 + 1, r * 1.45, INK, 'center', 800);
        if (p.haul) write(String(p.haul), X, Y - u * 0.96, 19, c, 'center', 750);
        if (p.stun) { sign(g, 'boom', X, Y - u * 0.62, u * (0.7 + 0.12 * Math.sin(clock / 3))); if (mine) { g.beginPath(); g.arc(X, Y - u * 0.1, u * 0.85, 0, TAU); g.lineWidth = 6; g.strokeStyle = '#ff5a48'; g.stroke(); } }
    }

    /** What lies in the hand to be seen: without what is laid out, with what is being taken back. */
    const inHand = (state, me, sort) => sort([...handOf(state, me.i).filter((id) => !me.plan.some((m) => m[0] === id) && !me.trade.includes(id)), ...me.plan.filter((m) => m[2] >= 100).map((m) => m[0])]);
    function hand(state, me, ui, seen_) {
        const ids = inHand(state, me, ui.sort), step = Math.min(tw * 1.32 + 4, handBox.w / Math.max(1, ids.length));

        // (Until the bell its pieces stay where they are, with gaps where some have gone, so the next click hits what it was meant for; one that comes back takes a gap.)
        const same = laid && laid.byNumber === ui.byNumber && laid.W === W && laid.round === state.round && laid.night === state.house + ':' + state.room;
        if (same) for (const id of ids) if (!laid.xs.has(id)) { const free = [...laid.xs].find(([o]) => !ids.includes(o)); if (!free) break; laid.xs.delete(free[0]); laid.xs.set(id, free[1]); }
        if (!same || !ids.every((id) => laid.xs.has(id))) laid = { byNumber: ui.byNumber, W, round: state.round, night: state.house + ':' + state.room, xs: new Map(ids.map((id, k) => [id, handBox.x + handBox.w / 2 + (k - (ids.length - 1) / 2) * step])) };
        ids.forEach((id) => {
            seen_.add(id);
            go(id, laid.xs.get(id), handBox.y + 56);
            if (!ui.drag || !ui.drag.ids.includes(id)) piece(id, at[id].x, at[id].y, { scale: 1.3, ghost: ui.hint && ui.hint.ids.has(id) ? '#7fe0c0' : ui.picked.has(id) ? '#fff' : ui.no === id ? '#f0a04a' : '' });
        });
        if (ui.overChute) { round(chute.x, chute.y, chute.w, chute.h, 8); g.fillStyle = '#ffffff1c'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#ffffff80'; g.stroke(); }
        // (Three places for what one would rather change for others at the bell.)
        write('{swap}', chute.x + chute.w / 2, chute.y + 19, 23, TEXT);
        for (let k = me.trade.length; k < 3; k++) { round(chute.x + chute.w / 2 + (k - 1) * (tw * 0.9 + 5) - tw * 0.38, chute.y + 40, tw * 0.76, 54, 7); g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeStyle = '#d8d2c380'; g.stroke(); g.setLineDash([]); }
        tells_(chute.x, chute.y, chute.w, chute.h, '{hand} {to} {swap} {bell} {to} {hand}  up to 3, free');
        me.trade.forEach((id, k) => { seen_.add(id); go(id, chute.x + chute.w / 2 + (k - 1) * (tw * 0.9 + 5), chute.y + 66); if (!ui.drag || !ui.drag.ids.includes(id)) piece(id, at[id].x, at[id].y, { scale: 0.9 }); });
    }

    /** The nine beats, one under the other: what goes off on each, what it brings, and where the warden comes. */
    function track(state, f, laid, ui) {
        const { x, w, h } = beats, tall = Math.min(h, 72), { where } = state, flat = tall < 50, /* (In a low window all of a row stands on one line.) */ high = tall * 0.31, low = tall * 0.68;
        const beat = state.phase === SWEEP ? (state.t - LEAD) / BEAT + 1 : 0;
        for (let row = 1; row <= 9; row++) {
            const n = turned(state, row), y = beats.y + (row - 1) * tall, s = state.strikes.find((q) => q.beat === row), live = [0, 0, 0, 0];
            for (let id = 0; id < PIECES; id++) if (where[id] >= 0 && where[id] < 10 && numberOf(id) === n) live[kindOf(id)]++;
            const on = beat >= row && beat < row + 1, past = beat >= row + 1, many = live[0] + live[1] + live[2] + live[3], gap = Math.min(15, (flat && s ? 58 : w - (f && f.by[n] ? 104 : 84)) / Math.max(1, many)), aim = flat ? [x + 98, y + tall / 2 - 1, Math.min(17, tall * 0.5)] : [x + 36, y + low, Math.min(w < 170 ? 14 : 19, tall * 0.36)];
            round(x, y, w, tall - 4, 8); g.fillStyle = on ? '#4a5f55' : s && !s.done ? '#4a2523' : '#1f2a2e'; g.globalAlpha = past ? 0.5 : 1; g.fill();
            write(String(n), x + 19, y + tall / 2 - 1, Math.min(28, tall * 0.55), s ? '#ffb3a6' : TEXT, 'center', 750);
            let k = 0;
            for (let kind = 0; kind < 4; kind++) for (let i = 0; i < live[kind]; i++, k++) { g.fillStyle = KIND[kind].glow; mark(g, kind, x + (flat ? 42 : 46) + k * gap, y + (flat ? tall / 2 - 1 : high), Math.min(6, flat ? gap * 0.45 : tall * 0.13)); }
            if (s) {
                const held = !s.bare && live[BRACE] >= s.need, a = Math.min(12, tall * 0.26);
                // As many squares as braces are needed, filled for those that are there; a square struck out where none holds it.
                if (s.bare) {
                    const cx = x + w - 10 - a / 2, cy = y + low;
                    g.lineWidth = 2; g.strokeStyle = '#ffd98a'; g.beginPath(); g.rect(cx - a / 2, cy - a / 2, a, a); g.moveTo(cx - a * 0.8, cy + a * 0.8); g.lineTo(cx + a * 0.8, cy - a * 0.8); g.stroke();
                } else for (let i = 0; i < s.need; i++) { g.fillStyle = g.strokeStyle = KIND[BRACE].glow; g.lineWidth = 2; g.beginPath(); g.rect(x + w - 10 - a - i * (a + 5), y + low - a / 2, a, a); if (live[BRACE] > i) g.fill(); else g.stroke(); }
                write(`${s.bare ? '{boom}' : '{hammer}'}${flat ? ' ' : '{to}'}${HABITS[s.habit].sign}`, ...aim, TEXT, 'left', 700);
                if (held) write('{no}', aim[0] + aim[2] * 0.1, aim[1], aim[2] * 1.05, TEXT, 'left');
            }
            if (f && f.by[n]) write('+' + f.by[n], x + w - 9, y + (s ? high : tall / 2 - 1), Math.min(18, tall * 0.4), '#ffd98a', 'right', 700);
            g.globalAlpha = 1;
        }
        lock(state, f, ui);
        const mid = x + w / 2, over = beats.y - 21;
        // (While something lies there that is not whole yet: what the bell would bring, going by what of it is.)
        if (f) { const b = laid >= 0 && laid !== f.coins ? `{to}${laid}` : '', px = 28, one = `{bell}{to}${f.coins}{coin}`, wide = widthOf(g, one, px, 750) + (b ? widthOf(g, b, 24, 750) + 6 : 0); write(one, mid - wide / 2, over, px, '#ffd98a', 'left', 750); if (b) write(b, mid + wide / 2, over, 24, laid < f.coins ? '#ff9a8a' : '#9ad8a6', 'right', 750); tells_(x, over - 18, w, 36, `{bell} {to} ${f.coins}{coin}`); }
        else write(state.flood ? '{coins}' : 'Run!', mid, over, 28, state.flood ? '#ffd98a' : '#ff9a8a', 'center', 750);
    }

    /** The room's lock: a ring about its door that fills with the gold picked up; lighter, what the next bell can bring. */
    function lock(state, f, ui) {
        const { need, got, open, pays } = state.lock, { x, y, r } = door, R = r + 15, low = y + R;
        const arc = (v, colour, wide = 13) => { if (v <= 0) return; g.beginPath(); g.arc(x, y, R, -TAU / 4, -TAU / 4 + TAU * Math.min(1, v / need)); g.lineWidth = wide; g.strokeStyle = colour; g.stroke(); };
        arc(need, '#0c1214d9', 19); arc(need, '#26343a');
        // (Paler: what the bell would bring; in the sweep, what still lies on the floor.)
        // (And before the bell, reddish, the blow of those who bank.)
        // (And while the pointer is on Bank, what one's own would be: it beats, and a line leads there.)
        const own = state.players[ui.me], asks = state.phase === QUIET && ui.onBank && own.haul && !own.banking ? forces(state, own) : 0;
        const blow = asks + (state.phase === QUIET ? state.players.reduce((a, p) => a + (p.on && p.banking ? forces(state, p) : 0), 0) : 0);
        if (!open && blow) { if (asks) g.globalAlpha = 0.55 + 0.45 * Math.sin(clock / 7); arc(got + (f ? f.coins : 0) + blow, '#ff8f5a'); g.globalAlpha = 1; }
        if (!open) arc(got + (f ? f.coins : state.coins.reduce((a, c) => a + c.v, 0)), f ? '#80693a' : '#b9964a');
        arc(open ? need : got, open ? '#9ad8a6' : '#ffcf5c');
        write(open ? '{open}' : `{coin}${got} / ${need}${blow ? ` +${blow}` : ''}`, x, low + 27, open ? 26 : 23, open ? '#9ad8a6' : TEXT, 'center', 700);
        const who = Array.from({ length: Math.min(3, state.players.filter((p) => p.on).length) }, () => '{p}').join('');
        write(open ? `${who} +${pays}` : `{open} {to} ${who} +${pays}`, x, low + 53, 15, TEXT, 'center', 650);
        tells_(x - R, y - R, 2 * R, 2 * R + 66, open ? `{open} ${who} +${pays}` : `{coin} picked up {to} {lock} ${got} / ${need}    {open} {to} +${pays} each`);
    }

    /** At the left: which room it is, everybody, and what they have been given. */
    function people(state, ui) {
        // The bells of the night, those that have rung dark; and under the bell by which each lock is open in good time that lock, with what it asks.
        const left = BELLS - state.round + (state.phase === QUIET ? 1 : 0), many = state.players.filter((p) => p.on).length, bx = (k) => 22 + k * 21;
        for (let k = 0; k < BELLS; k++) { const gone = k < BELLS - left, now = k === BELLS - left; g.beginPath(); g.arc(bx(k), 28, now ? 8 : 6.5, 0, TAU); g.fillStyle = gone ? '#26343a' : '#ffd166'; g.fill(); g.lineWidth = now ? 3 : 2; g.strokeStyle = gone ? '#4a5b62' : now ? '#fff' : '#12181b'; g.stroke(); }
        write('{dawn}', bx(BELLS) + 2, 27, 19);
        BY.forEach((bell, k) => {
            const room = k + 1, X = bx(bell - 1) - 4, open = room < state.room || (room === state.room && state.lock.open), now = room === state.room, late = now && !open && state.round > bell, vault = room === ROOMS;
            // (What a lock has too much runs on into the next, but not into the vault.)
            if (k) { g.lineWidth = 4; g.strokeStyle = vault ? '#5b6f77' : '#d9a93c'; g.beginPath(); if (vault) { g.moveTo(X - 18, 50); g.lineTo(X - 18, 70); } else { g.moveTo(X - 30, 60); g.lineTo(X - 13, 60); } g.stroke(); }
            if (now && !open) { round(X - 20, 44, 40, 61, 8); g.fillStyle = '#33474f'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ffd166'; if (late) g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); }
            g.globalAlpha = now || open ? 1 : 0.75;
            write(vault ? (open ? '{openvault}' : now ? '{goldvault}' : '{vault}') : open ? '{open}' : now ? '{lock}' : '{shut}', X, 60, 20);
            write(open ? '{tick}' : String(now ? state.lock.need : needOf(room, many, false, askOf(state.house, many))), X, 83, open ? 12 : 15, now ? '#ffe2a6' : SOFT, 'center', 700);
            // (Each fills by itself, from nothing.)
            if (!open) { round(X - 15, 95, 30, 5, 2.5); g.fillStyle = '#0c1214'; g.fill(); if (now && state.lock.got) { round(X - 15, 95, Math.max(4, 30 * Math.min(1, state.lock.got / state.lock.need)), 5, 2.5); g.fillStyle = '#ffcf5c'; g.fill(); } }
            g.globalAlpha = 1;
        });
        tells_(0, 14, 215, 28, '{bell} 9, then {dawn}'); tells_(0, 42, 215, 64, `each {lock} from 0; best open by the bell above, but later pays as much     {lock}{lock} surplus {to} next, never into {goldvault}`);
        let y = 128;
        // (Dawn at this bell: how much of what one carries is one's own if it stays shut.)
        if (state.round === BELLS && !state.lock.open) { write(`{dawn} {bank}100%  {p}{coin}${Math.floor(100 * keeps(state))}%`, 14, y + 2, 17, '#ffd98a', 'left', 700); tells_(0, y - 14, 215, 32, `shut at dawn: {bank} is safe, of what you carry you keep ${Math.floor(100 * keeps(state))} %`); y += 34; }
        if (state.house) { write(houseOf(state).name, 14, y, 17, '#ffe2a6', 'left', 700); write(houseOf(state).sign, 14, y + 27, 19, TEXT, 'left', 700); tells_(0, y - 12, 215, 54, houseOf(state).says); y += 62; }
        y += 6;
        for (const p of state.players) {
            if (!p.on) continue;
            const x = 14;
            g.beginPath(); g.arc(x + 15, y, 14, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill(); write('ABCD'[p.i], x + 15, y + 1, 17, INK, 'center', 800);
            if (ui.speaks(p.i)) { g.beginPath(); g.arc(x + 15, y, 16, 0, TAU); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
            const name = p.i === ui.me ? 'You' : p.name; write(name, x + 38, y, 19, TEXT, 'left', 700);
            const wide = widthOf(g, name, 19, 700); if (p.computer) write('{robot}', x + 44 + wide, y - 1, 15, SOFT, 'left');
            if (p.done) write('{tick}', x + 176, y, 20, TEXT);
            write(`{bank}${p.bank}`, x, y + 30, 16, TEXT, 'left', 650);
            const carries = `{coin}${p.haul}`, high = p.times > 2; write(carries, x + 76, y + 30, 16, TEXT, 'left', 650);
            if (p.haul || high) write(`\u00d7${p.times / 2}`, x + 82 + widthOf(g, carries, 16, 650), y + 30, high ? 18 : 15, high ? '#ffd98a' : SOFT, 'left', 750);
            tells_(0, y + 14, 215, 30, `{bank} ${p.bank} safe    {coin} ${p.haul} carried, \u00d7${p.times / 2} once in the {bank}`);
            y += H < 800 ? 57 : 66;
        }
        // What has been given to all, and the three marks of this house: what wins each, and how far that is.
        let l = 14;
        for (const id of state.gifts) { const { sign: s, says } = GIFTS.find((o) => o.id === id), w = widthOf(g, s, 17, 650) + 14; round(l, y - 2, w, 28, 7); g.fillStyle = '#4a3a55'; g.fill(); write(s, l + 7, y + 12, 17, TEXT, 'left', 650); tells_(l, y - 2, w, 28, says); l += w + 6; if (l > 150) { l = 14; y += 33; } }
        if (l > 14) y += 38;
        const best = Math.max(0, ...state.players.filter((p) => p.on && !p.computer).map((p) => p.did.best)), won = [state.opened === ROOMS, state.opened === ROOMS && BELLS - state.round >= 2, best >= 5];
        l = 14;
        MARKS.forEach((m, k) => { const s = `${won[k] ? '{star}' : '{nostar}'}${m.sign}${k === 2 && !won[2] ? `${best}/5` : ''}`, w = widthOf(g, s, 17, 650); if (l > 14 && l + w > Math.max(180, ox - 4)) { l = 14; y += 26; } g.globalAlpha = k === 1 && !won[1] && BELLS - state.round < 2 ? 0.35 : 1; write(s, l, y + 8, 17, won[k] ? '#ffd98a' : SOFT, 'left', 650); g.globalAlpha = 1; tells_(l, y - 6, w, 28, `{star} ${m.says}`); l += w + 9; });
        ui.low = y + 30;
    }
    /** What a sign at a point of the screen says in words. */
    const tellAt = (x, y) => tells.findLast((o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)?.text || '';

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
    return { draw, still, stage, shownWays, size, fresh, under, rowAt, tellAt, toRoom: (x, y) => [(x - ox) / u, (y - oy) / u], toScreen: (x, y) => [sx(x), sy(y)], pieceAt: (id) => at[id], chuteAt: () => [chute.x + chute.w / 2, chute.y + chute.h / 2] };
}
