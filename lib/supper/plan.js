// plan.js — a supper for one pair of hands: what to do now, worked back from when one wants to eat, and again each time the evening goes otherwise.
//
//   import { createSupper } from '/lib/supper/plan.js';
//   const s = createSupper({ steps: [
//       { id: 'water', do: 'Water on', how: 'Half full, lid on.', hands: 0.7, then: 9, hold: 20, thing: 'pot' },
//       { id: 'trim', do: 'Trim the beans', hands: 5, thing: 'beans' },
//       { id: 'beans', do: 'Beans in', hands: 0.5, then: 4, hold: 2, after: ['water', 'trim'], thing: 'pot' },
//   ] }, { eat: 20 * 60, now: 19 * 60 });
//   s.at(19 * 60 + 5);      // { says: ['Nothing till 7:33', 'Then trim the beans.'], step, next, eat, moved, things, free }
//   s.done(19 * 60 + 40);   // the cook has done what was asked (or, if nothing was, takes the next thing early)
//   s.back();               // no, not yet
//
// Minutes after midnight throughout. A step takes the cook `hands` minutes and then goes on `then` minutes by itself, after which it can wait `hold` (for ever, if not said).
// `after` names what must be ready first; `late` is for what is eaten later: by so many minutes after everyone has sat down. A plan begins as late as it can with `spare` minutes to
// lose, does the things that can wait as soon as there is room for them, and so leaves the cook's free time in one piece. A cook who is slower than the recipe thinks is believed: `pace` is learned. Lateness is first taken
// from the free time, and nothing is said of it; only when that is gone does supper move, by whole five minutes, with a few over so that it need not again, and more the second time. What would burn goes before what is being done.
// A step's `thing` is what it is done to, and `shows` how that looks afterwards: counter.js draws them.
const EASE = 1e-6, ceil5 = (t) => Math.ceil(t / 5 - EASE) * 5;
export const clock = (t) => { const m = Math.floor(t + EASE), h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}`; };
const dice = (seed) => { let s = (seed * 2654435761 >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };

function read(recipe) {
    const by = new Map(), steps = recipe.steps.map((s) => ({ hands: 1, then: 0, hold: Infinity, after: [], how: '', late: 0, ...s }));
    for (const s of steps) { if (!s.id || !s.do) throw new Error('a step needs an `id` and what to `do`'); if (by.has(s.id)) throw new Error(`two steps are called '${s.id}'`); by.set(s.id, s); s.next = []; }
    for (const s of steps) for (const a of s.after) { if (!by.has(a)) throw new Error(`'${s.id}' comes after '${a}', which is not a step`); by.get(a).next.push(s); }
    // Last things first: each after all that wait for it.
    const order = [], seen = new Map(), visit = (s) => { if (seen.get(s) === 1) throw new Error(`'${s.id}' would have to wait for itself`); if (seen.get(s)) return; seen.set(s, 1); s.next.forEach(visit); seen.set(s, 2); order.push(s); }; steps.forEach(visit);
    return { steps, by, order };
}

export function createSupper(recipe, { eat, now, pace = 1, sits = 20, spare = 5, tries = 160 } = {}) {
    const { steps, by, order } = read(recipe); let did = new Map(), current = null, promised = eat, plan = null, moved = null, learned = pace, past = [], moves = 0;
    const hands = (s) => s.hands * learned, ready = (s, free) => (did.has(s.id) ? did.get(s.id).to + s.then : current?.id === s.id ? free + s.then : null);

    /** All that is left, put as late as it goes for eating at `T` by hands that are free at `free`. Null when it does not go. */
    function lay(T, free, rnd, wild, before) {
        const at = new Map(), busy = [{ from: T, to: T + sits }]; let cost = 0; const left = order.filter((s) => !did.has(s.id) && s.id !== current?.id), open = new Set(left);
        while (open.size) {
            // Of those whose followers all have their place, the one that must end last; not always, for the obvious order is not always the best.
            let best = null, most = -Infinity; for (const s of open) {
                if (s.next.some((n) => open.has(n))) continue; let last = s.next.length ? Infinity : T + s.late - s.then; for (const n of s.next) last = Math.min(last, at.get(n.id) - s.then);
                const h = hands(s); let start = last - h, first = free; for (const a of s.after) { const r = ready(by.get(a), free); if (r !== null) { first = Math.max(first, r); start = Math.min(start, Math.max(r, free) + by.get(a).hold); } }
                const key = before?.has(s.id) ? before.get(s.id) : start + h + (wild ? (rnd() - 0.5) * wild : 0); if (key > most) { most = key; best = { s, start, h, first }; }
            }
            let { s, start, h, first } = best; if (s.hold === Infinity && !s.then && wild && rnd() < 0.6) start -= rnd() * 30;
            for (let moved = true; moved;) { moved = false; for (const b of busy) if (start < b.to - EASE && start + h > b.from + EASE) { start = b.from - h; moved = true; } }
            if (start < first - EASE) return null; at.set(s.id, start); busy.push({ from: start, to: start + h, s }); open.delete(s);
        }
        // What it costs: what has to wait longer than it likes, crumbs of free time, things left to the last that need not have been, going to and fro between things.
        for (const s of left) { const r = at.get(s.id) + hands(s) + s.then; for (const n of s.next) cost += 20 * Math.max(0, at.get(n.id) - r - s.hold); if (!s.next.length && !s.late) cost += 20 * Math.max(0, T - r - s.hold); if (s.hold === Infinity && !s.then && at.get(s.id) > T - 14) cost += 3; }
        const row = busy.filter((b) => b.s).sort((a, b) => a.from - b.from); let end = free; row.forEach((b, i) => { const gap = b.from - end; if (i && gap > 0.05 && gap < 3) cost += 0.8; if (i && b.s.thing && b.s.thing !== row[i - 1].s.thing) cost += 0.15; end = Math.max(end, b.to); });
        if (row.length && Number.isFinite(row[0].from)) cost += 0.04 * Math.max(0, T - row[0].from); return { at, cost, row: row.map((b) => ({ s: b.s, from: b.from, to: b.to })) };
    }
    function think(t) {
        const free = current ? Math.max(t, current.from + hands(by.get(current.id))) : t, rnd = dice(did.size * 31 + 7), before = plan && new Map(plan.row.map((r) => [r.s.id, r.to])); let best = null, T = promised - spare;
        for (; T < promised + 240; T++) {
            // The order one had is kept unless another is a good deal better: nobody likes to be told something else each time.
            if (before) { const p = lay(T, free, rnd, 0, before); if (p) best = { ...p, cost: p.cost - 3 }; }
            for (let k = 0; k < tries; k++) { const p = lay(T, free, rnd, k === 0 ? 0 : 4 + 20 * (k / tries)); if (p && (!best || p.cost < best.cost)) best = p; }
            if (best) break;
        }
        if (!best) throw new Error('this supper cannot be cooked: something in it can never be ready in time');
        if (T > promised) { const was = promised; promised = ceil5(T + 3 + 4 * moves++); moved = { from: was, to: promised, at: t }; return think(t); }
        // What can wait is done as soon as there is room for it, once the cook has begun: so the free time comes in one piece, and later.
        const row = best.row.slice(), from = did.size || current ? free : row[0]?.from ?? free; for (const r of row.filter((q) => q.s.hold === Infinity && !q.s.then && !q.s.late)) {
            const first = Math.max(from, ...r.s.after.map((a) => ready(by.get(a), free) ?? row.find((q) => q.s.id === a).to + by.get(a).then)), h = r.to - r.from, others = row.filter((q) => q !== r);
            const s = [first, ...others.map((q) => q.to)].filter((s) => s >= first - EASE && s < r.from && !others.some((q) => s < q.to - EASE && s + h > q.from + EASE)).sort((a, b) => a - b)[0]; if (s !== undefined) { r.from = s; r.to = s + h; }
        }
        plan = { row: row.sort((a, b) => a.from - b.from), free };
    }
    const keep = () => past.push({ did: new Map(did), current: current && { ...current }, promised, plan, moved, learned });
    function follow(t) {
        if (!plan) think(t); if (!current) { const n = plan.row[0]; if (n && n.from <= t + EASE) { current = { id: n.s.id, from: Math.max(n.from, Math.min(t, n.from + 1)) }; plan = { ...plan, row: plan.row.slice(1) }; } }
        // Something that will not wait any longer goes before what is being done, which comes again after it.
        if (current) {
            const due = (s) => (did.has(s.id) || !s.after.length || s.after.some((a) => !did.has(a)) ? Infinity : Math.min(...s.after.map((a) => by.get(a).hold + did.get(a).to + by.get(a).then))), mine = due(by.get(current.id)), first = steps.filter((s) => s.id !== current.id).sort((a, b) => due(a) - due(b))[0];
            if (first && due(first) <= t + EASE && due(first) < mine) { current = { id: first.id, from: t }; think(t); }
        }
        // The cook is still at it: does the rest still fit?
        if (current) { const over = Math.max(t, current.from + hands(by.get(current.id))), n = plan.row[0]; if (n && n.from < over - EASE) think(Math.ceil(t)); }
        return plan.row[0] ?? null;
    }

    return {
        steps, get pace() { return learned; }, get eat() { return promised; }, get row() { return plan?.row ?? []; },
        at(t) {
            const n = follow(t), step = current ? by.get(current.id) : null, wait = n ? n.from - t : Infinity, eating = t >= promised && !steps.some((s) => !s.late && !did.has(s.id)), low = (s) => s[0].toLowerCase() + s.slice(1), over = !step && !n;
            const says = step ? [step.do, step.how] : over ? ['That was all', ''] : eating ? ['Eat', n ? `${n.s.do} at ${clock(n.from)}.` : ''] : n.s.late && promised - t < wait ? ['All done', `Supper at ${clock(promised)}.`] : wait < 1.5 ? ['In a minute', `${n.s.do}.`] : [`Nothing till ${clock(n.from)}`, `Then ${low(n.s.do)}.`];
            // Each thing once, at the next time somebody has to come to it.
            const things = [], had = new Set(), put = (s, from) => { if (!s.thing || had.has(s.thing)) return; had.add(s.thing); const mine = steps.filter((q) => q.thing === s.thing && did.has(q.id)).sort((a, b) => did.get(b.id).to - did.get(a.id).to)[0], since = mine ? t - did.get(mine.id).to : 0; things.push({ thing: s.thing, for: s.id, away: Math.max(0, from - t), now: step === s, shows: mine?.shows ?? null, going: !!mine && mine.then > 0, part: mine?.then ? Math.min(1, since / mine.then) : 1 }); };
            if (step) put(step, t); for (const r of plan.row) put(r.s, r.from);
            return { says, step, next: n && { step: n.s, from: n.from }, eat: promised, away: promised - t, eating, over, moved: moved && !moved.told ? moved : null, free: step ? 0 : t < promised && !eating && (!n || n.s.late) ? promised - t : wait, things, left: plan.row.length + (step ? 1 : 0), slack: n && step ? n.from - Math.max(t, current.from + hands(step)) : 0 };
        },
        /** What was asked is done; with nothing asked, the next thing is begun early, if it can be. Gives the step that was finished or begun, or null. */
        done(t) {
            const n = follow(t); if (current) {
                keep(); const s = by.get(current.id), took = Math.max(0.05, t - current.from); if (s.hands >= 2) learned = Math.min(2, Math.max(0.6, learned * (1 + 0.3 * (Math.min(1.7, took / hands(s)) - 1)))); did.set(s.id, { from: current.from, to: t }); if (moved) moved = { ...moved, told: true }; current = null; think(t); return s;
            }
            if (!n || n.s.after.some((a) => ready(by.get(a), t) > t + EASE)) return null; keep(); current = { id: n.s.id, from: t }; think(t); return n.s;
        },
        /** The last word taken back. */
        back() { const p = past.pop(); if (!p) return false; ({ did, current, promised, plan, moved, learned } = p); return true; },
        /** Eating at another time after all. */
        wish(t, when) { promised = when; moved = null; think(t); return promised; },
    };
}
