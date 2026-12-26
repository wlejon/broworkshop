// follow.js — a line that follows a pointer as a drawn line does: laid a moment behind the hand, when it is known where the hand
// was going, so that it is smooth without cutting corners, and thins where the hand lifted; and drawn up to the pointer meanwhile.
//
//   const line = follower({ steady: 0.35 });
//   down, move:   for (const e of event.getCoalescedEvents()) live.add(line.add(e, x, y));         // the points that are sure
//   every frame:  live.add(line.on(performance.now())); showTip(tipCtx, line.tip(), { width, color }); // a hand at rest is caught up with
//   up:           live.add(line.lift(e, x, y)); live.end();
//
// Points are [x, y, pressure, speed, tilt x, tilt y], as paper.js's draw and painting.js's live() take them.
// A pen's pressure is its own. A mouse has none, so the line gets its weight from how the hand goes: it lands, is heavy where it is
// slow and light where it is quick, and leaves the paper over the last moment, in a long point if it was still moving and bluntly if it had stopped.
import { waver } from '/lib/draw/line.js';

const EVERY = 4, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { const u = clamp(t); return u * u * (3 - 2 * u); };

/**
 * `steady` 0 to 1: over how long the hand is evened out, up to 0.1 s to each side. `easy` px a second is an ordinary pace.
 * `lively` how far the weight wanders by itself, `weight` how heavy the hand is (1 ordinary, 0.4 a chalk held on its side): a mouse's only. The same events and `seed` give the same line.
 */
export function follower({ steady = 0.35, easy = 520, lively = 0.1, weight = 1, seed = 1, now = (event) => event.timeStamp || performance.now() } = {}) {
    const wait = 100 * clamp(steady), told = [];          // told: { t, x, y, p, tx, ty }, as the pointer said it
    let felt = false, from = 0, over = null, first = 0;

    /** Where the pointer was at a time, between what it told. */
    const at = (t) => {
        while (first > 0 && told[first].t > t) first--;
        while (first + 1 < told.length && told[first + 1].t <= t) first++;
        const a = told[first], b = told[first + 1];
        if (!b || t <= a.t) return a;
        const u = (t - a.t) / (b.t - a.t);
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, p: a.p + (b.p - a.p) * u, tx: a.tx + (b.tx - a.tx) * u, ty: a.ty + (b.ty - a.ty) * u };
    };
    /** The same evened out, looking as far ahead as back, and less far near an end, so that both ends are where the hand was. */
    const evened = (t, end) => {
        const w = Math.min(wait, t - from, end - t), out = { x: 0, y: 0, p: 0, tx: 0, ty: 0 };
        let all = 0;
        for (let k = -6; k <= 6; k++) { const m = 1 - (k / 7) ** 2, s = at(t + w * k / 6); all += m; for (const n in out) out[n] += s[n] * m; }
        for (const n in out) out[n] /= all;
        return out;
    };
    /** The line on from `state` to a time; `end` is the last moment known, `lifts` whether the hand left there. */
    const run = (state, to, end, lifts) => {
        const out = [];
        for (let t = state.done; t <= to; t += EVERY) {
            const s = evened(t, end), h = state.here, l = state.last, step = h ? Math.hypot(s.x - h.x, s.y - h.y) : 0;
            state.here = s;
            state.speed += (step / EVERY * 1000 / easy - state.speed) * (1 - Math.exp(-EVERY / 22));
            state.gone += step;
            state.done = t + EVERY;
            let press = s.p;
            if (!felt) {
                press = weight * (0.3 + 0.62 / (1 + (state.speed * 0.9) ** 1.3)) * (1 + lively * 2 * waver(state.gone / 55, seed + 3));
                press *= 0.45 + 0.55 * ease((state.gone + 2) / (5 + 14 * Math.min(1.5, state.speed)));
                // How much of its weight it still has at the last: none if it was going at an ordinary pace.
                if (lifts) press *= 1 - ease(1 - (end - t) / (wait + 30)) * clamp(lifts * 1.5, 0.25, 0.95);
            }
            // (Points under a px apart would only keep the whole px a mouse counts in.)
            if (l && Math.hypot(s.x - l[0], s.y - l[1]) < 1) continue;
            state.last = [s.x, s.y, clamp(press, 0.02, 1.1), clamp(state.speed, 0.2, 3), s.tx, s.ty];
            out.push(state.last);
        }
        return out;
    };
    // How far the line is laid: the next moment to lay, the way gone, the pace, where the hand was then, and the last point given.
    const mine = { done: 0, gone: 0, speed: 0, here: null, last: null };
    const tell = (event, x, y) => {
        const p = event.pressure ?? 0.5, before = told[told.length - 1];
        if (p > 0 && Math.abs(p - 0.5) > 0.004 && p < 0.999) felt = true;
        let t = now(event);
        if (before && t <= before.t) t = before.t + 0.25;
        // (A mouse at rest says nothing: it stood still until just before it moved again.)
        if (before && t - before.t > 24) told.push({ ...before, t: t - 8 });
        told.push({ t, x, y, p: event.type === 'pointerup' && before ? before.p : p, tx: event.tiltX || 0, ty: event.tiltY || 0 });
        if (!before) from = mine.done = t;
    };
    const line = {
        /** Whether this pointer has told its pressure. */
        get feels() { return felt; },
        /** What the pointer says, at x, y of the page. Gives the points that are sure by now. */
        add(event, x, y) { if (over) return []; tell(event, x, y); const t = told[told.length - 1].t; return run(mine, t - wait, t, 0); },
        /** Time passes, and the pointer has said nothing new: what is sure by then. */
        on(t) {
            const end = told[told.length - 1];
            if (over || !end || t - end.t <= 24) return [];
            told.push({ ...end, t });
            return run(mine, t - wait, t, 0);
        },
        /** The hand leaves the paper, there: the rest of the line. */
        lift(event, x = null, y = null) {
            if (over || !told.length) return [];
            const was = told[told.length - 1];
            if (event) tell(event, x ?? was.x, y ?? was.y);
            const end = over = told[told.length - 1].t, back = at(end - 40), here = told[told.length - 1], pace = Math.hypot(here.x - back.x, here.y - back.y) / 40 * 1000 / easy;
            // (A touch and no more is a dot, the heavier the longer it was held.)
            if (!felt && mine.gone < 3 && pace < 0.1) { const p = weight * Math.min(1, 0.6 + (end - from) / 500); return [[here.x, here.y, p, 0.3, here.tx, here.ty], [here.x + 0.4, here.y + 0.3, p, 0.3, here.tx, here.ty]]; }
            const rest = run(mine, end, end, pace), [x1, y1, p1 = 0.5] = mine.last ?? [];
            if (x1 !== here.x || y1 !== here.y) rest.push([here.x, here.y, felt ? here.p : p1 * (pace > 0.2 ? 0.7 : 1), clamp(mine.speed, 0.2, 3), here.tx, here.ty]);
            return rest;
        },
        /** What is not laid yet, to the pointer and `ahead` ([{ x, y }], of getPredictedEvents()): to show for this frame only. */
        tip(ahead = []) {
            const end = told[told.length - 1];
            if (over || !end) return [];
            const { last } = mine, line = run({ ...mine }, end.t, end.t, 0), press = (line[line.length - 1] ?? last)?.[2] ?? 0.5;
            return [...(last ? [last] : []), ...line, [end.x, end.y, press], ...ahead.map(({ x, y }) => [x, y, press])];
        },
    };
    return line;
}

/**
 * The end of a line that is not laid yet, on a canvas of its own over the page: `width` px at full weight, `point` how much it
 * narrows with less (a brush's own), `k` the canvas's px to the page's. What was there before is taken away. Gives nothing.
 */
export function showTip(ctx, points, { width = 3, point = 0.5, color = '#333', alpha = 1, k = 1 } = {}) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ctx.tipBox) { const [x, y, w, h] = ctx.tipBox; ctx.clearRect(x, y, w, h); ctx.tipBox = null; }
    if (points.length < 2) return;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineCap = ctx.lineJoin = 'round';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    // (One path of one width where the weight hardly changes, or a wash seen through would be darker at every joint.)
    const wide = (p) => width * Math.max(0.2, 1 + (0.22 + 1.1 * p - 1) * point), mean = points.reduce((s, p) => s + p[2], 0) / points.length;
    ctx.lineWidth = wide(mean); ctx.beginPath();
    points.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
    ctx.stroke();
    const m = width + 2;
    ctx.tipBox = [Math.floor((x0 - m) * k), Math.floor((y0 - m) * k), Math.ceil((x1 - x0 + 2 * m) * k) + 1, Math.ceil((y1 - y0 + 2 * m) * k) + 1];
}
