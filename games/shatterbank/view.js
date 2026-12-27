// view.js — the floor of Shatterbank as it is seen: what lies and stands on it, what
// the bell will bring as things lie, and, while it rings, what it does bring.
import { WIDE, DEEP, TILES, HOLES, ground as groundOf, CARRY, SHIFT, SMASH, GUARDS, THIEVES, TOLL, MIRROR, xOf, yOf, reach, near, growth, gain, force, interest, sum, WAGERS } from "./floor.js";
import { PLAY, MATES, RINGS, OVER, BELLS, ON_FLOOR, STEP, MARKS } from "./rules.js";
import { TAU, DEEPNESS, rise, spread, GUARD_COLOURS, slab, hole, stack, guard, thief } from "./shapes.js";
import { createHall, moonlight, veins } from "./hall.js";
import { ending } from "./finale.js";

export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#f3ede0', SOFT = '#b9b1c0', RED = '#ff7a66', GREEN = '#8fe0a8', FONT = 'system-ui, "Helvetica Neue", sans-serif';
/** How many coins make a harder blow than n do. */
const upTo = (n) => { let k = n; while (growth(k) === growth(n)) k++; return k; };
/** How long one sees where somebody points, in milliseconds, if nothing is done there before. */
const POINTS = 40000;
const some = (n, one) => `${n} ${n === 1 ? one : one + 's'}`;

export function createView(canvas) {
    const g = canvas.getContext('2d');
    let W = 0, H = 0, u = 100, ox = 0, oy = 0, clock = 0, seen = 0, hall = null, /* Since when one sees the end of the night, or -1: then the floor stands at the right, beside the last page. */ since = -1;
    const buttons = [], pops = [];
    function size() {
        const k = globalThis.devicePixelRatio || 1; W = innerWidth; H = innerHeight;
        canvas.width = W * k; canvas.height = H * k; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; g.setTransform(k, 0, 0, k, 0, 0);
        // (A tile's width all round for those who wait outside.)
        u = Math.min((W - 500) / (WIDE + 1.9), (H - 120) / ((DEEP + 2.1) * DEEPNESS));
        ox = since < 0 ? W / 2 - WIDE * u / 2 : W - WIDE * u - 28; oy = Math.max(1.25 * u * DEEPNESS + 8, (H - 84 - DEEP * u * DEEPNESS) / 2);
        hall = createHall({ W, H, k, u, ox, oy });
    }
    size();
    const centre = (t) => [ox + (xOf(t) + 0.5) * u, oy + (yOf(t) + 0.5) * u * DEEPNESS];
    const foot = (t) => { const [x, y] = centre(t); return [x, y + u * 0.13]; };
    const under = (x, y) => { const a = Math.floor((x - ox) / u), b = Math.floor((y - oy) / (u * DEEPNESS)); return a < 0 || b < 0 || a >= WIDE || b >= DEEP ? -1 : b * WIDE + a; };
    /** The tile somebody means who points at (x, y): with `things`, that of a pile or guard whose picture is there. */
    function tileOf(x, y, floor, things) {
        if (things) for (let t = TILES - 1; t >= 0; t--) {
            const [fx, fy] = foot(t), high = floor.gold[t] ? rise(u, floor.gold[t]) + u * 0.12 : floor.guards.some((o) => o.at === t) ? u * 0.72 : 0;
            if (high && Math.abs(x - fx) < (floor.gold[t] ? spread(u, floor.gold[t]) + u * 0.03 : u * 0.27) &&y < fy + u * 0.14 && y > fy - high) return t;
        }
        return under(x, y);
    }
    function text(s, x, y, { size: px = 16, colour = TEXT, align = 'left', weight = 600, edge = true, wide } = {}) {
        g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle';
        if (edge) { g.strokeStyle = '#17131dcc'; g.lineWidth = Math.max(3, px * 0.2); g.lineJoin = 'round'; g.strokeText(s, x, y, wide); }
        g.fillStyle = colour; g.fillText(s, x, y, wide);
        return g.measureText(s).width;
    }
    function plate(s, x, y, { size: px = Math.max(13, u * 0.15), colour = TEXT, back = '#221c2ae6', rim = null } = {}) {
        g.font = `700 ${px}px ${FONT}`; const w = g.measureText(s).width + px * 0.8, h = px * 1.4;
        g.fillStyle = back; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h * 0.35); g.fill();
        if (rim) { g.strokeStyle = rim; g.lineWidth = 2; g.stroke(); }
        text(s, x, y + 1, { size: px, colour, align: 'center', weight: 700, edge: false });
        return { x, y, w, h };
    }
    const frameOf = (t, colour, wide = 3, dash = []) => { const [x, y] = centre(t), w = u * 0.92, h = u * DEEPNESS * 0.9; g.save(); g.setLineDash(dash); g.strokeStyle = colour; g.lineWidth = wide; g.strokeRect(x - w / 2, y - h / 2, w, h); g.restore(); };

    /** Where those who wait to come in stand, outside their door. */
    function outside(floor, i) {
        const { door } = floor.thieves[i], [x, y] = foot(door), k = floor.thieves.slice(0, i).filter((t) => t.door === door).length;
        const dx = xOf(door), dy = yOf(door), down = dy === DEEP - 1, up = dy === 0, side = dx === 0 ? -1 : 1, row = Math.floor(k / (up || down ? 5 : 3)), col = [0, -1, 1, -2, 2][k % 5], wide = ox - 200 > 1.62 * u ? 3 : 2, back = Math.floor(k / wide);
        // (Beside each other as long as there is room, so that everybody's hearts can be read.)
        if (up || down) return [x + col * u * 0.36, y + (up ? -1 : 1) * u * DEEPNESS * (0.86 + row * (up ? 0.42 : 0.62)) + (up ? 0.05 : 0.1) * u];
        // (And clear of what is written at the sides: two abreast where three would not fit.)
        return [x + side * u * (0.76 + (k % wide) * 0.35), y + back * u * 0.68];
    }
    /** The floor in the middle of a bell: `at` in steps. Follows the bell's own account of itself. */
    function during(s, at) {
        const f = { ...s.before, gold: [...s.before.gold], cracks: [...s.before.cracks] }, who = f.thieves.map((t) => ({ kind: t.kind, hearts: t.hearts, at: -1, was: -1, sack: 0, on: false, since: 0 })), now = [], blows = {};
        for (const e of s.show) {
            const step = e.step < 99 ? e.step : s.steps + 0.4;
            if (step > at) continue;
            const o = who[e.i], fresh = at - step;
            if (e.what === 'in') Object.assign(o, { on: true, at: e.at, was: -1, since: step });
            if (e.what === 'step') { Object.assign(o, { was: o.at, at: e.at, since: step }); }
            if (e.what === 'take') { f.gold[e.at] -= e.n; o.sack += e.n; }
            if (e.what === 'hit') { o.hearts -= e.n; if (fresh < 1) blows[e.by] = fresh; }
            if (e.what === 'down') { o.on = false; f.gold[e.at] += f.cracks[e.at] < HOLES ? e.n : 0; }
            if (e.what === 'out') o.on = false;
            if (e.what === 'crack') f.cracks[e.at] = e.n;
            if (e.what === 'fell') f.gold[e.at] = 0;
            if (e.what === 'bears') f.gold[e.at] += e.n;
            if (fresh < 2.2 && e.what !== 'step' && e.what !== 'in') now.push({ ...e, fresh, spot: e.what === 'out' ? o.at : e.at });
        }
        return { f, who, now, blows };
    }

    /** Draws it all. `ui`: { me, tile, from, half, x, y, look, trial, hint, points, hands, word }. */
    function draw(s, ui) {
        clock++; buttons.length = 0;
        const end = s.phase === OVER && ui.me >= 0;
        if (end !== since >= 0) { since = end ? clock : -1; size(); }
        g.drawImage(hall.canvas, 0, 0, W, H);
        if (end) { ground(s.floor); ending(g, s, { me: ui.me, age: clock - since, glad: !ui.they?.ended || s.sum >= ui.they.sum, u, ox, oy, foot, plate, colours: PEOPLE }); return; }
        events(s);
        const rings = s.phase === RINGS, ring = rings ? during(s, s.t / STEP) : null, play = s.phase === PLAY, trial = play && ui.trial;
        const floor = ring ? ring.f : trial || s.floor, look = (play || s.phase === MATES) && ui.look, after = play && look && look.after;
        // (What is chosen, and where it can go, stays to be seen while one tries a place.)
        const { floor: real } = s, chosen = play && ui.from >= 0 ? ui.from : -1, pile = chosen >= 0 && real.gold[chosen] > 0, sent = chosen >= 0 && !pile && floor.guards.find((o) => o.at === (trial ? ui.tile : chosen));
        const lit = chosen < 0 ? [] : reach(real, pile ? CARRY : SHIFT, chosen), beside = pile && !ui.half && growth(real.gold[chosen]) ? real.guards.filter((o) => near(o.at, chosen) === 1) : [];
        const rolls = pops.filter((o) => o.what === 'roll' && clock - o.at < 200), rest = [...pops.filter((o) => o.what === 'carry' && clock - o.at < 16), ...rolls.filter((o) => clock - o.at < 112).map((o) => ({ to: o.to, n: o.n - come(o, clock - o.at) }))], moved = pops.filter((o) => o.what === 'shift' && clock - o.at < 16);
        const hover = ui.tile, shown = sent || (play && floor.guards.find((o) => o.at === hover)) || null;

        ground(floor, (t) => (lit.includes(t) ? (t === hover ? '#4fd0a0aa' : '#7fe0c04d') : shown && GUARDS[shown.kind].reach >= near(t, shown.at) ? '#5b8fd433' : null));
        // What will crack at the bell, and what will break.
        if (after) for (let t = 0; t < TILES; t++) if (look.before.cracks[t] < HOLES && after.cracks[t] > look.before.cracks[t]) frameOf(t, after.cracks[t] >= HOLES ? '#ff5a48' : '#f0a24a', after.cracks[t] >= HOLES ? 5 : 3, after.cracks[t] >= HOLES ? [] : [8, 6]);
        if (chosen >= 0) frameOf(chosen, PEOPLE[ui.me], 4);
        else if (play && hover >= 0 && (floor.gold[hover] || shown)) frameOf(hover, '#fff8', 3);
        if (after) routes(look, waiting(floor, ui));
        const now = performance.now(), points = ui.points.filter((o) => now - o.at < POINTS);
        for (const o of points) frameOf(o.tile, PEOPLE[o.by], 5);
        for (const o of ui.hands) frameOf(o.from, PEOPLE[o.by], 4, [4, 5]);
        // (In the upper part of its own tile: on the edge it would cover the number of the one behind.)
        const over = (t, words, by, at = -0.34) => { const [x, y] = centre(t); plate(words, x, y + u * DEEPNESS * at - 4, { colour: PEOPLE[by], size: Math.max(12, u * 0.12) }); };
        const pointing = () => {
            for (const o of points) { if (o.from >= 0) arrow(o.from, o.tile, PEOPLE[o.by]); over(o.tile, o.by === ui.me ? (o.from >= 0 ? 'You: to here' : 'You point here') : `${s.players[o.by].name}: ${o.from >= 0 ? 'to here' : 'here'}`, o.by, o.from >= 0 ? 0.4 : -0.34); }
            for (const o of ui.hands) { if (o.to >= 0) arrow(o.from, o.to, PEOPLE[o.by]); over(o.from, `${s.players[o.by].name} has this`, o.by); }
        };
        if (ui.nudge >= 0) frameOf(ui.nudge, '#7fe0a0', 5, [12, 6]);
        if (ui.hint) { frameOf(ui.hint[1], '#7fe0a0', 5, [12, 6]); frameOf(ui.hint[2], '#7fe0a0', 5, [12, 6]); arrow(ui.hint[1], ui.hint[2], '#7fe0a0'); }

        // Whoever and whatever stands on it, from the back to the front.
        const waits = s.phase === PLAY || s.phase === MATES;
        for (let i = 0; waits && i < floor.thieves.length; i++) if (yOf(floor.thieves[i].door) === 0) wait(floor, i, look);
        for (let t = 0; t < TILES; t++) {
            const [x, y] = foot(t), coming = rest.filter((o) => o.to === t).reduce((a, o) => a + o.n, 0);
            stack(g, x, y, u, floor.gold[t] - coming, groundOf(floor));
            const o = floor.guards.find((q) => q.at === t);
            if (o) { const m = moved.find((q) => q.to === t), f = m ? 1 - (clock - m.at) / 16 : 0, [bx, by] = m ? foot(m.from) : [x, y], bump = pops.some((q) => q.what === 'grow' && q.to === t && clock - q.at < 20); guard(g, x + (bx - x) * f, y + (by - y) * f, u * (bump ? 1.08 : 1), o, ring && ring.blows[t] !== undefined ? ring.blows[t] : 0); }
            if (ring) ring.who.forEach((w, i) => { if (w.on && w.at === t) walks(w, i, s.t / STEP); });
        }
        for (const o of rest) if (o.what === 'carry') { const f = (clock - o.at) / 16, [ax, ay] = foot(o.from), [bx, by] = foot(o.to); stack(g, ax + (bx - ax) * f, ay + (by - ay) * f - Math.sin(f * Math.PI) * u * 0.3, u, o.n); }
        for (let i = 0; waits && i < floor.thieves.length; i++) if (yOf(floor.thieves[i].door) !== 0) wait(floor, i, look);
        if (ring) for (let i = 0; i < ring.who.length; i++) if (!ring.who[i].on && !s.show.some((e) => e.i === i && e.step <= s.t / STEP)) { const [x, y] = outside(floor, i); thief(g, x, y, u, ring.who[i].kind); }

        if (look && look.mates && !rings) for (const m of look.mates) for (const w of m.words) arrow(w.from, w.to, PEOPLE[m.i], w.deed === SMASH);
        // How cracked a tile is, to be counted: a notch for each crack it can bear, filled for each it has.
        for (let t = 0; t < TILES; t++) if (floor.cracks[t] && floor.cracks[t] < HOLES) for (let k = 0; k < HOLES; k++) {
            const [x, y] = centre(t), px = x + u * (0.41 - 0.1 * (HOLES - 1 - k)), py = y - u * DEEPNESS * 0.38, r = u * 0.035;
            g.beginPath(); g.moveTo(px - r, py - r); g.lineTo(px + r, py - r); g.lineTo(px, py + r * 1.3); g.closePath(); g.fillStyle = k < floor.cracks[t] ? '#c5301f' : '#fff7e2'; g.fill(); g.strokeStyle = '#2a2430'; g.lineWidth = 1.5; g.stroke();
        }
        // (What stands on its last crack after this bell may fall at the next: marked, as long as one can still do something about it.)
        const bears = after ? groundOf(s.bell % ON_FLOOR ? after : { ground: Math.min(2, (after.ground || 0) + 1) }) : null, last = bears && s.bell < BELLS ? (n, t) => n > bears.most || (s.bell % ON_FLOOR && n > bears.heavy && after.cracks[t] === HOLES - 1) : () => false;
        // The numbers, over everything.
        for (let t = 0; t < TILES; t++) {
            const [x, y] = foot(t), n = floor.gold[t] - rest.filter((o) => o.to === t).reduce((a, o) => a + o.n, 0), then = after ? after.gold[t] : n, low = y + u * 0.13;
            // (A pile a partner will carry off is not lost: the arrow says where it goes.)
            if (t === chosen && pile && !trial) { /* its buttons stand there */ }
            else if (n > 0 && (!after || (!look.before.gold[t] && !then))) plate(String(n), x, low);
            else if (n > 0) { const soon = last(then, t); plate((then === n ? String(n) : `${n} \u2192 ${look.before.gold[t] && after.cracks[t] >= HOLES ? 'falls' : then}`) + (soon ? ' !' : ''), x, low, { colour: then === n ? TEXT : then > n ? GREEN : RED, rim: soon ? '#f0a24a' : undefined }); }
            else if (then > 0) plate(`+${then}`, x, low, { colour: '#ffe08a', back: '#221c2a99' });
            const o = floor.guards.find((q) => q.at === t);
            if (o) plate(o.kind === MIRROR ? `Mirror +${1 + o.grown}` : `${GUARDS[o.kind].name} ${force(floor, o)}`, x, low, { size: Math.max(12, u * 0.115), colour: '#fff', back: GUARD_COLOURS[o.kind] + 'e8' });
            if (s.held.includes(t) && !trial && !rings) lock(x - u * 0.36, y - u * 0.36);
        }
        for (const o of beside) { const [x, y] = foot(o.at), n = gain(o.kind, real.gold[chosen]); frameOf(o.at, '#ffb347', 5); buttons.push({ to: o.at, ...round(x, y + u * 0.1, `Smash: +${n}`, '#ffb347', o.at === hover) }); }
        if (pile && real.gold[chosen] > 1) { const [x, y] = foot(chosen), n = real.gold[chosen], low = y + u * 0.11; buttons.push({ half: false, ...round(x - u * 0.255, low, `All ${n}`, PEOPLE[ui.me], !ui.half) }, { half: true, ...round(x + u * 0.255, low,`Half ${n >> 1}`, PEOPLE[ui.me], ui.half) }); }
        if (ring) for (const e of ring.now) told(e, ring);
        for (const o of rolls) rolling(o, ui.they && ui.they.names.join(' and '));
        pointing(); flying();
        left(s, ui); right(s, ui, floor, look, trial);
        if (play && !trial) about(s, floor, ui, after);
    }
    /** The bare floor, with moonlight and lamplight over it. `tintOf(tile)`: a colour laid over it, or null. */
    function ground(floor, tintOf = () => null) {
        for (let t = 0; t < TILES; t++) {
            const [x, y] = centre(t);
            if (floor.cracks[t] >= HOLES) { hole(g, x, y, u, t); continue; }
            slab(g, x, y, u, { light: (xOf(t) + yOf(t)) % 2 === 0, open: yOf(t) === DEEP - 1 || floor.cracks[t + WIDE] >= HOLES, tint: tintOf(t), cracks: floor.cracks[t], seed: t, veined: veins, ground: floor.ground || 0 });
        }
        g.save(); g.beginPath(); g.rect(ox, oy, WIDE * u, DEEP * u * DEEPNESS); g.clip(); moonlight(g, { W, u, wall: hall.wall }, 0.4);
        const mx = ox + WIDE * u / 2, my = oy + DEEP * u * DEEPNESS * 0.45, lamp = g.createRadialGradient(mx, my, u, mx, my, u * 5.2); lamp.addColorStop(0, '#ffcf8a2b'); lamp.addColorStop(0.55, '#ffbe7010'); lamp.addColorStop(1, '#1a12304d'); g.fillStyle = lamp; g.fillRect(ox, oy, WIDE * u, DEEP * u * DEEPNESS); g.restore();
    }
    const round = (x, y, s, colour, on) => { const p = plate(s, x, y, { colour: on ? '#221c2a' : colour, back: on ? colour : '#221c2af2', rim: colour, size: Math.max(12, u * 0.115) }); return p; };
    /** Partners leave this alone. */
    function lock(x, y) {
        const r = u * 0.06; g.strokeStyle = '#17131d'; g.lineWidth = u * 0.055; g.beginPath(); g.arc(x, y - r * 0.6, r, Math.PI, 0); g.stroke(); g.strokeStyle = '#f3ede0'; g.lineWidth = u * 0.025; g.stroke();
        g.fillStyle = '#f3ede0'; g.strokeStyle = '#17131d'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - r * 1.5, y - r * 0.6, r * 3, r * 2.4, r * 0.4); g.fill(); g.stroke();
    }
    function wait(floor, i, look) {
        const [x, y] = outside(floor, i), t = floor.thieves[i]; thief(g, x, y, u, t.kind);
        const flees = look && look.show.some((e) => e.what === 'out' && e.i === i && e.n > 0), down = look && look.show.some((e) => e.what === 'down' && e.i === i);
        plate(`${t.hearts}\u2665`, x, y + u * 0.09, { size: Math.max(11, u * 0.11), colour: flees ? '#fff' : down ? '#9a92a4' : TEXT, back: flees ? '#b8382ae8' : '#221c2ae0' });
    }
    function walks(w, i, at) {
        const f = Math.min(1, at - w.since), [bx, by] = foot(w.at), [ax, ay] = w.was >= 0 ? foot(w.was) : [bx, by], off = ((i % 3) - 1) * u * 0.13, x = ax + (bx - ax) * f + off, y = ay + (by - ay) * f + (i % 2) * u * 0.05;
        thief(g, x, y, u, w.kind, { sack: w.sack, hop: f });
        plate(`${Math.max(0, w.hearts)}\u2665${w.sack ? ` ${w.sack}` : ''}`, x, y + u * 0.07, { size: Math.max(11, u * 0.105), colour: w.sack ? '#ffe08a' : TEXT });
    }
    /** Which thief waits where the pointer is, or -1. */
    const waiting = (floor, ui) => (ui.x === undefined || ui.still ? -1 : floor.thieves.findIndex((_, k) => { const [x, y] = outside(floor, k); return Math.abs(ui.x - x) < u * 0.18 && ui.y < y + u * 0.1 && ui.y > y - u * 0.6; }));
    /** The way each thief will take: until it falls, or to the last pile it takes from. Of the one that is pointed at, `only`, the whole way, out again too, and no other. */
    function routes(look, only) {
        look.before.thieves.forEach((t, i) => {
            if (only >= 0 && i !== only) return;
            const all = look.show.filter((e) => e.i === i), end_ = only < 0 && all.some((e) => e.what === 'out' && e.n > 0) ? all.findLastIndex((e) => e.what === 'take') : -1, mine = end_ < 0 ? all : [...all.slice(0, end_ + 1), ...all.filter((e) => e.what === 'out')], out = mine.find((e) => e.what === 'out' && e.n > 0), line = mine.filter((e) => e.what === 'in' || e.what === 'step'), off = ((i % 5) - 2) * u * 0.05, spot = (k) => { const [x, y] = centre(k); return [x + off, y + off]; };
            if (!line.length) return;
            g.save(); g.setLineDash([3, 7]); g.lineCap = 'round'; g.lineWidth = out ? 4 : 3; g.strokeStyle = out ? '#d8402e' : '#4b4256aa';
            g.beginPath(); line.forEach((e, k) => { const [x, y] = spot(e.at); if (k) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); g.restore();
            const end = mine.find((e) => e.what === 'down');
            if (end) { const [x, y] = spot(end.at), r = u * 0.07; g.strokeStyle = '#2b2430'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); }
        });
    }
    function arrow(from, to, colour, smash = false) {
        const [ax, ay] = centre(from), [bx, by] = centre(to), d = Math.hypot(bx - ax, by - ay) || 1, ex = bx - (bx - ax) / d * u * 0.2, ey = by - (by - ay) / d * u * 0.2, mx = (ax + ex) / 2, my = (ay + ey) / 2 - u * 0.25, a = Math.atan2(ey - my, ex - mx);
        for (const [c, w] of [['#17131dcc', 10], [colour, 5]]) { g.strokeStyle = g.fillStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(mx, my, ex, ey); g.moveTo(ex - Math.cos(a - 0.5) * u * 0.14, ey - Math.sin(a - 0.5) * u * 0.14); g.lineTo(ex, ey); g.lineTo(ex - Math.cos(a + 0.5) * u * 0.14, ey - Math.sin(a + 0.5) * u * 0.14); g.stroke(); }
        if (smash) plate('smash', mx, my + u * 0.05, { colour });
    }
    /** What has just happened at a bell, over the place where it did. */
    function told(e, ring) {
        if (e.spot === undefined || e.spot < 0) return;
        const [x, y] = foot(e.spot), up = y - u * (0.75 + e.fresh * 0.22), say = { take: [`-${e.n}`, RED], down: [`+${e.n}`, '#ffe08a'], out: [`${e.n} stolen`, RED], fell: [`${e.n} \u2193`, RED], bears: [`+${e.n}`, GREEN], crack: ['', ''] }[e.what];
        if (e.what === 'out' && !e.n) return;
        if (e.what === 'hit') { const o = ring.f.guards.find((q) => q.at === e.by), [ax, ay] = foot(e.by); if (o && e.fresh < 0.7) { const f = Math.min(1, e.fresh * 2); if (o.kind === 0) { g.fillStyle = '#f4f8ff'; g.beginPath(); g.arc(ax + (x - ax) * f, ay - u * 0.5 + (y - ay) * f - Math.sin(f * Math.PI) * u * 0.3, u * 0.07, 0, TAU); g.fill(); } else { g.strokeStyle = '#ffd9a0'; g.lineWidth = 5 * (1 - e.fresh); g.beginPath(); g.ellipse(ax, ay, u * (0.4 + f), u * (0.3 + f * 0.7), 0, 0, TAU); g.stroke(); } } return; }
        if (e.what === 'crack') { if (e.fresh > 0.8) return; g.strokeStyle = '#fff5dd'; g.lineWidth = 4 * (1 - e.fresh); g.beginPath(); for (let k = 0; k < 7; k++) { const a = k * TAU / 7; g.moveTo(x + Math.cos(a) * u * 0.2, y + Math.sin(a) * u * 0.12); g.lineTo(x + Math.cos(a) * u * (0.3 + e.fresh * 0.4), y + Math.sin(a) * u * (0.2 + e.fresh * 0.3)); } g.stroke(); return; }
        if (say) { g.globalAlpha = Math.max(0, Math.min(1, 2.2 - e.fresh)); text(say[0], x, up, { size: Math.max(18, u * 0.2), colour: say[1], align: 'center', weight: 800 }); g.globalAlpha = 1; }
    }
    /** New things done since the last picture begin to move. */
    function events(s) {
        for (const e of s.events) if (e.id > seen) {
            seen = e.id;
            if (e.what === 'rolled') pops.push({ what: 'roll', at: clock, to: e.at, n: e.n });
            if (e.what !== 'deed') continue;
            if (e.deed === CARRY) pops.push({ what: 'carry', at: clock, from: e.from, to: e.to, n: s.floor.gold[e.to] ? Math.min(s.floor.gold[e.to], e.n - s.floor.gold[e.from]) : 0 });
            if (e.deed === SHIFT) pops.push({ what: 'shift', at: clock, from: e.from, to: e.to });
            if (e.deed === SMASH) { pops.push({ what: 'burst', at: clock, from: e.from, to: e.to, n: e.n }, { what: 'grow', at: clock + 22, to: e.to, n: gain(s.floor.guards.find((q) => q.at === e.to)?.kind ?? 0, e.n) }); }
        }
        while (pops.length && clock - pops[0].at > (pops[0].what === 'roll' ? 220 : 110)) pops.shift();
    }
    /** Coins from the other house: each on its edge, in from the right, one after another. How many have come after `age`. */
    const come = (o, age) => Math.max(0, Math.min(o.n, Math.floor((age - 50) / 60 * o.n)));
    function rolling(o, names) {
        const age = clock - o.at, [bx, by] = foot(o.to), from = ox + WIDE * u + u * 1.6;
        for (let i = 0; i < o.n; i++) {
            const f = (age - i * 60 / o.n) / 50; if (f <= 0 || f >= 1) continue;
            const x = from + (bx - from) * (1 - (1 - f) ** 1.6), y = by + ((i * 7) % 9 - 4) * u * 0.05 * (1 - f) - Math.abs(Math.sin(f * 9 + i)) * u * 0.1 * (1 - f), r = u * 0.075, turn = x / r + i;
            g.fillStyle = '#1b162055'; g.beginPath(); g.ellipse(x, by + ((i * 7) % 9 - 4) * u * 0.05 * (1 - f) + 2, r, r * 0.3, 0, 0, TAU); g.fill();
            g.fillStyle = '#a8761c'; g.beginPath(); g.ellipse(x + 2, y - r, r, r, 0, 0, TAU); g.fill(); g.fillStyle = i % 3 ? '#f6c548' : '#ffd970'; g.beginPath(); g.ellipse(x, y - r, r, r, 0, 0, TAU); g.fill();
            g.strokeStyle = '#a8761c'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - Math.cos(turn) * r * 0.55, y - r - Math.sin(turn) * r * 0.55); g.lineTo(x + Math.cos(turn) * r * 0.55, y - r + Math.sin(turn) * r * 0.55); g.stroke();
        }
        if (age < 200) { g.globalAlpha = Math.min(1, age / 15, (200 - age) / 30); plate(`+${o.n}${names ? ` from ${names}` : ''}`, bx, by - u * 0.72, { size: u * 0.2, colour: '#ffcf70', rim: '#ffcf70' }); g.globalAlpha = 1; }
    }
    function flying() {
        for (const o of pops) {
            const age = clock - o.at;
            if (o.what === 'burst' && age < 34) { const [ax, ay] = foot(o.from), [bx, by] = foot(o.to); for (let i = 0; i < Math.min(28, o.n * 2); i++) { const f = Math.max(0, Math.min(1, (age - (i % 6)) / 26)), a = i * 2.4; if (f >= 1) continue; const wide = Math.sin(f * Math.PI) * u * (0.25 + (i % 5) * 0.09); g.fillStyle = i % 3 ? '#f6c548' : '#ffe9a6'; g.beginPath(); g.ellipse(ax + (bx - ax) * f + Math.cos(a) * wide, ay + (by - u * 0.4 - ay) * f + Math.sin(a) * wide * 0.6 - wide * 0.5, u * 0.05, u * 0.035, a + f * 9, 0, TAU); g.fill(); } }
            if (o.what === 'grow' && age >= 0 && age < 80) { const [x, y] = foot(o.to); g.globalAlpha = Math.min(1, (80 - age) / 25); text(`+${o.n}`, x, y - u * (0.85 + age * 0.004), { size: u * 0.3, colour: '#ffcf70', align: 'center', weight: 800 }); g.globalAlpha = 1; }
        }
    }
    function left(s, ui) {
        const on = Math.floor((s.bell - 1) / ON_FLOOR) + 1;
        const beside = 24 + text(`Floor ${on} of 3`, 24, 34, { size: 24, weight: 700 }) + 14;
        for (let b = 1; b <= BELLS; b++) { const great = b % ON_FLOOR === 0, x = 32 + (b - 1) * 17 + Math.floor((b - 1) / ON_FLOOR) * 9; g.beginPath(); g.arc(x, 64, great ? 7 : 5, 0, TAU); g.fillStyle = b < s.bell ? '#57506180' : great ? '#ff7a66' : '#ffd166'; g.fill(); if (b === s.bell) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, 64, great ? 11 : 9, 0, TAU); g.stroke(); } }
        const go = ON_FLOOR - (s.bell - 1) % ON_FLOOR - 1, { name, heavy, most } = groundOf(s.floor);
        g.fillStyle = '#17131dd8'; g.beginPath(); g.roundRect(beside - 8, 20, 296, 30, 8); g.fill();
        text(`${name}: ${heavy} coins lie safe, over ${most} break it`, beside, 35, { size: 15, colour: SOFT });
        text(go ? `The Toll comes in ${some(go, 'bell')}` : 'The Toll comes at this bell', 24, 90, { size: 15, colour: go ? SOFT : RED });
        let y = 134;
        for (const p of s.players) if (p.on) {
            g.fillStyle = PEOPLE[p.i]; g.beginPath(); g.arc(35, y, 12, 0, TAU); g.fill(); text('ABCD'[p.i], 35, y + 1, { size: 13, colour: '#221c2a', align: 'center', edge: false, weight: 800 });
            const w = text(p.i === ui.me ? 'You' : p.name, 56, y, { size: 18 });
            if (ui.word(p.i)) plate(ui.word(p.i), 56 + w + 46, y, { colour: PEOPLE[p.i], size: 15 }); else if (p.done && s.phase === PLAY) text('done', 56 + w + 12, y, { size: 14, colour: GREEN });
            for (let k = 0; k < p.hands; k++) { g.fillStyle = s.phase === PLAY || s.phase === MATES ? PEOPLE[p.i] : '#575061'; g.beginPath(); g.roundRect(57 + k * 17, y + 16, 12, 12, 3); g.fill(); }
            text(s.phase === PLAY || s.phase === MATES ? (p.computer && s.phase === PLAY && p.hands ? 'computer' : p.hands ? `${p.hands} to do` : 'nothing left to do') : '', 57 + p.hands * 17 + (p.hands ? 5 : 0), y + 23, { size: 14, colour: SOFT });
            y += 60;
        }
    }
    function right(s, ui, floor, look, trial) {
        const x = W - 24, now = sum(floor), line = (label, n, y, colour) => { text(label, x - 58, y, { size: 16, colour: SOFT, align: 'right' }); text(String(n), x, y, { size: 18, colour, align: 'right', weight: 700 }); };
        text('Gold', x, 30, { size: 17, colour: SOFT, align: 'right' }); text(String(now), x, 64, { size: 44, colour: '#ffd166', align: 'right', weight: 800 });
        // The three marks of a night, and how far it is to them.
        const marks = MARKS[Math.max(1, s.players.filter((p) => p.on).length)], most = marks[2] * 1.1, wide = 190;
        g.fillStyle = '#3a3344'; g.beginPath(); g.roundRect(x - wide, 300, wide, 10, 5); g.fill(); g.fillStyle = '#ffd166'; g.beginPath(); g.roundRect(x - wide, 300, Math.max(10, wide * Math.min(1, now / most)), 10, 5); g.fill();
        for (const n of marks) { const mx = x - wide + wide * n / most, is = now >= n; g.fillStyle = is ? '#ffd166' : '#17131d'; g.strokeStyle = is ? '#fff2c9' : '#8b8296'; g.lineWidth = 2; g.beginPath(); g.arc(mx, 305, 8, 0, TAU); g.fill(); g.stroke(); text(String(n), mx, 328, { size: 14, align: 'center', colour: is ? '#ffd166' : SOFT }); }
        text(now >= marks[2] ? 'all three marks of a night' : `${marks.find((n) => now < n) - now} more for the ${['first', 'second', 'third'][marks.findIndex((n) => now < n)]} mark`, x, 349, { size: 14, colour: SOFT, align: 'right' });
        // The other house, as far as one has come oneself.
        if (ui.they) {
            const { names, rung, gold, mine, bell, over } = ui.they, mx = x - wide + wide * Math.min(1, gold / most), far = over ? `at the end, with ${ui.they.sum}` : `at bell ${bell}`;
            if (rung) { g.fillStyle = '#9fd0ff'; g.strokeStyle = '#17131d'; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, 298); g.lineTo(mx - 8, 284); g.lineTo(mx + 8, 284); g.closePath(); g.fill(); g.stroke(); }
            text(names.join(' and '), x, 376, { size: 18, colour: '#9fd0ff', align: 'right', weight: 700 }); text(far, x, 397, { size: 15, colour: SOFT, align: 'right' });
            // (Gold alone would mislead: whoever has smashed much is poor now and strong later. And what the piles bore says why one is ahead.)
            // (One person is called by name, if that is short enough for the column.)
            const who = names.length === 1 && names[0].length < 9 ? names[0] : 'they';
            if (rung) {
                const row = (label, a, b, y) => { text(label, x - 130, y, { size: 15, colour: SOFT, align: 'right' }); text(String(a), x - 62, y, { size: 20, colour: '#9fd0ff', align: 'right', weight: 700 }); text(String(b), x, y, { size: 20, colour: b >= a ? GREEN : RED, align: 'right', weight: 700 }); };
                text(`after bell ${rung}`, x - 134, 422, { size: 15, colour: SOFT, align: 'right' }); text(who, x - 62, 422, { size: 15, colour: SOFT, align: 'right' }); text('you', x, 422, { size: 15, colour: SOFT, align: 'right' });
                row('gold', gold, mine, 445); row('interest then', ...ui.they.earned, 469); row('guards hit for', ...ui.they.grown, 493);
            }
            // What goes from house to house: said from the first bell on, for it is what the two have to do with each other.
            const { gave, got } = ui.they, falls = s.phase === PLAY && look ? Math.floor(look.after.lost / 2) : 0;
            text(s.coming ? `+${s.coming} from their floor, at the next bell` : falls ? `${falls} would roll over to them` : gave || got ? `Rolled over: ${gave} to them, ${got} to you` : 'Half of what falls rolls over', x, 518, { size: 15, colour: s.coming ? '#ffd166' : falls ? RED : SOFT, align: 'right', weight: s.coming || falls ? 700 : 600 });
            // What the two wager on, on this floor: how it stands with them after their last bell that one knows of, and with oneself as things lie, or would after the bell.
            const { aim } = floor;
            if (aim) {
                const { name, says, of } = WAGERS[aim.kind], is = of(look ? look.after : floor), { mark } = ui.they, good = mark === null || is >= mark;
                text(`Wager: ${aim.prize} gold${floor.ground === 2 ? ' at dawn' : ''}, for`, x, 548, { size: 15, colour: SOFT, align: 'right' }); text(name, x, 570, { size: 19, colour: '#ffd166', align: 'right', weight: 700 });
                text(says, x, 591, { size: 14, colour: SOFT, align: 'right' });
                // (Theirs is what they had; one's own what one would have after this bell. The words say so.)
                text(mark === null ? '\u2013' : String(mark), x, 614, { size: 20, colour: '#9fd0ff', weight: 700, align: 'right' }); text(mark === null ? `${who}, not known yet` : `${who}, after bell ${rung}`, x - 36, 614, { size: 15, colour: SOFT, align: 'right' });
                text(String(is), x, 637, { size: 20, colour: good ? GREEN : RED, weight: 700, align: 'right' }); text(look ? `you, after bell ${s.bell}` : 'you now', x - 36, 637, { size: 15, colour: SOFT, align: 'right' });
            }
        }
        if (s.phase === RINGS) {
            // What it has brought up to now.
            const so = s.show.filter((e) => (e.step < 99 ? e.step : s.steps + 0.4) <= s.t / STEP), all = (what) => so.reduce((a, e) => a + (e.what === what ? e.n : 0), 0), stolen = all('out'), lost = all('fell');
            line('stolen', stolen, 112, stolen ? RED : TEXT); line('fell through', lost, 138, lost ? RED : TEXT); line('interest', '+' + all('bears'), 164, GREEN); line('thieves felled', `${so.filter((e) => e.what === 'down').length}/${s.before.thieves.length}`, 190, TEXT);
            return;
        }
        if (!look) { if (s.phase === PLAY) text('\u2026', x, 112, { align: 'right', colour: SOFT }); return; }
        const { after } = look, then = sum(after);
        text(trial ? 'With this, after the bell' : 'After the bell', x, 112, { size: 15, colour: trial ? GREEN : SOFT, align: 'right' }); text(String(then), x, 142, { size: 32, colour: then >= now ? GREEN : RED, align: 'right', weight: 800 });
        line('stolen', after.stolen, 180, after.stolen ? RED : TEXT); line('falls through', after.lost, 206, after.lost ? RED : TEXT); line('interest', '+' + after.bears, 232, GREEN); line('thieves felled', `${after.felled}/${look.before.thieves.length}`, 258, TEXT);
        // What stands on its last crack then, or is too heavy for any tile, a bell before it falls. (A new floor is whole, but too much is too much there too.)
        const bears = groundOf(s.bell % ON_FLOOR ? after : { ground: Math.min(2, (after.ground || 0) + 1) }), last = s.bell < BELLS ? after.gold.filter((n, t) => n > bears.most || (s.bell % ON_FLOOR && n > bears.heavy && after.cracks[t] === HOLES - 1)) : [];
        if (last.length) text(`! the bell after: ${some(last.length, 'pile')} may fall, ${last.reduce((a, n) => a + n, 0)} gold`, x, 279, { size: 15, colour: '#f0a24a', align: 'right' });
    }
    /** In words, what the pointer rests on. */
    function about(s, floor, ui, after) {
        if (ui.x === undefined || ui.still) return;
        // (The red dots of the night, before they come.)
        if (ui.y < 80 && ui.x < 260) { text('The Toll comes on the red bells: it takes a whole pile', 24, 410, { size: 15, colour: '#d9d2df' }); text('at once, and the floor cracks there', 24, 431, { size: 15, colour: '#d9d2df' }); return; }
        const { heavy: HEAVY, most: MOST } = groundOf(floor), i = waiting(floor, ui), o = floor.guards.find((q) => q.at === ui.tile), n = ui.tile >= 0 ? floor.gold[ui.tile] : 0, c = ui.tile >= 0 ? floor.cracks[ui.tile] : 0;
        const say = i >= 0 ? [`${THIEVES[floor.thieves[i].kind].name}, ${some(floor.thieves[i].hearts, 'heart')}`, THIEVES[floor.thieves[i].kind].says, floor.thieves[i].kind === TOLL ? 'the floor cracks where it does' : `carries off up to ${THIEVES[floor.thieves[i].kind].sack}`]
            : ui.from >= 0 ? null
            : o ? [GUARDS[o.kind].name, GUARDS[o.kind].says, o.kind === MIRROR ? `grown by ${o.grown}` : `hits for ${force(floor, o)}, grown by ${o.grown}`]
            : n ? [some(n, 'coin'), interest(n) ? `bears ${interest(n)} at the bell, if it is still there` : 'bears interest from ten coins on', n > MOST ? (after && after.cracks[ui.tile] < HOLES ? `more than ${MOST} breaks the floor, but by the end of this bell it is lighter` : `more than ${MOST}: the floor breaks at the bell`) : n > HEAVY ? `more than ${HEAVY}: one crack at every bell. More than ${MOST} breaks the floor, with what falls onto it during the bell but without the interest` : `light enough for the floor, up to ${HEAVY}`,
                growth(n) ? `smashed into a guard: +${growth(n)}, twice that for a Hammer, and the blow ${n >= 12 ? 'breaks' : 'cracks'} this tile. From ${upTo(n)} coins +${growth(upTo(n))}` : 'too few to smash into a guard: it takes four']
            : c >= HOLES ? ['A hole', 'nobody can cross it'] : c ? [`${some(c, 'crack')}`, `${c === 2 ? 'one more' : 'two more'} and it breaks`] : null;
        if (!say) return;
        // (It has a place of its own at the left: beside the pointer it would cover the numbers one looks at.)
        // (And it ends before those who wait at the left door, if anybody does.)
        const most = Math.max(0, ...floor.thieves.map((_, k) => ox - outside(floor, k)[0])), wide = Math.min(330, ox - 48 - (most ? most + u * 0.2 : 0)); let y = 410; g.font = `600 15px ${FONT}`;
        say.forEach((t, k) => {
            const rows = ['']; g.font = `600 15px ${FONT}`;
            for (const word of t.split(' ')) { const longer = (rows.at(-1) + ' ' + word).trim(); if (g.measureText(longer).width > wide && rows.at(-1)) rows.push(word); else rows[rows.length - 1] = longer; }
            for (const row of rows) { text(row, 24, y, { size: k ? 15 : 18, colour: k ? '#d9d2df' : '#ffd166' }); y += k ? 21 : 28; }
            y += 5;
        });
    }
    return {
        /** How much room the last page has at the left. */
        aside: () => W - WIDE * u - 28 - 0.2 * u,
        size, draw, centre, foot, outside, tileOf, buttons: () => buttons,
        buttonAt: (x, y) => buttons.find((b) => Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(y - b.y) < b.h / 2 + 3) || null,
        /** A new night, or somebody else's: what was done before does not move any more. */
        fresh(from = 0) { seen = from; pops.length = 0; },
    };
}
