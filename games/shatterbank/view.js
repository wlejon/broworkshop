// view.js — the floor of Shatterbank as it is seen: what lies and stands on it, what
// the bell will bring as things lie, and, while it rings, what it does bring.
import { WIDE, DEEP, TILES, HOLES, ground as groundOf, CARRY, SHIFT, SMASH, GUARDS, THIEVES, TOLL, MIRROR, xOf, yOf, reach, near, growth, gain, blow, force, interest, sum, WAGERS } from "./floor.js";
import { PLAY, MATES, RINGS, OVER, BELLS, ON_FLOOR, STEP, MARKS } from "./rules.js";
import { TAU, DEEPNESS, rise, spread, GUARD_COLOURS, slab, hole, stack, guard, thief } from "./shapes.js";
import { createHall, moonlight, veins } from "./hall.js";
import { ending } from "./finale.js";
import { FLOORS, WAGER, line, measure } from "./signs.js";

export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#f3ede0', SOFT = '#b9b1c0', RED = '#ff7a66', GREEN = '#8fe0a8', FONT = 'system-ui, "Helvetica Neue", sans-serif';
/** How many coins make a harder blow than n do. */
/** How long one sees where somebody points, in milliseconds, if nothing is done there before. */
const POINTS = 40000;
/** What a thief goes for, and what a guard does. */
const AIMS = ['{to} tallest {pile}', '{fast} {to} tallest {pile}', '{to} tallest {pile} {crack}', '{to} nearest {pile}', '{to} whole {pile} {crack}'], DOES = [['first {sneak} within 2'], ['all {sneak} beside', 'every 2nd step'], ['{slow} {sneak} within 2'], ['{to} guards beside']];
const some = (n, one) => `${n} ${n === 1 ? one : one + 's'}`;

export function createView(canvas) {
    const g = canvas.getContext('2d');
    let W = 0, H = 0, u = 100, ox = 0, oy = 0, clock = 0, seen = 0, hall = null, /* Since when one sees the end of the night, or -1: then the floor stands at the right, beside the last page. */ since = -1;
    const buttons = [], pops = [], zones = [];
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
    function text(s, x, y, { size: px = 16, colour = TEXT, align = 'left', weight = 600, edge = true } = {}) {
        g.font = `${weight} ${px}px ${FONT}`; return line(g, s, x, y, px, { colour, align, edge: edge ? '#17131dcc' : '' });
    }
    function plate(s, x, y, { size: px = Math.max(13, u * 0.15), colour = TEXT, back = '#221c2ae6', rim = null } = {}) {
        g.font = `700 ${px}px ${FONT}`; const w = measure(g, s, px) + px * 0.8, h = px * 1.4;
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
        clock++; buttons.length = zones.length = 0;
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
            for (const o of points) { if (o.from >= 0) arrow(o.from, o.tile, PEOPLE[o.by]); over(o.tile, o.by === ui.me ? 'You' : s.players[o.by].name, o.by, o.from >= 0 ? 0.4 : -0.34); }
            for (const o of ui.hands) { if (o.to >= 0) arrow(o.from, o.to, PEOPLE[o.by]); over(o.from, `{hand} ${s.players[o.by].name}`, o.by); }
        };
        if (ui.nudge >= 0) frameOf(ui.nudge, '#7fe0a0', 5, [12, 6]);
        if (ui.hint) { frameOf(ui.hint[1], '#7fe0a0', 5, [12, 6]); frameOf(ui.hint[2], '#7fe0a0', 5, [12, 6]); arrow(ui.hint[1], ui.hint[2], '#7fe0a0', ui.hint[0] === SMASH); for (const w of ui.then || []) arrow(w[1], w[2], '#ffb347', true); }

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

        if (look && look.mates && !rings) for (const m of look.mates) m.words.forEach((w, k) => { arrow(w.from, w.to, PEOPLE[m.i], w.deed === SMASH); if (!k && chosen < 0) { const [ax, ay] = centre(w.from), [bx, by] = centre(w.to); plate(s.players[m.i].name, ax + (bx - ax) * 0.3, ay + (by - ay) * 0.3 - u * 0.16, { colour: PEOPLE[m.i], size: Math.max(11, u * 0.11) }); } });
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
            else if (n > 0) { const soon = last(then, t); plate((then === n ? String(n) : `${n} \u2192 ${look.before.gold[t] && after.cracks[t] >= HOLES ? '{hole}' : then}`) + (soon ? ' {warn}' : ''), x, low, { colour: then === n ? TEXT : then > n ? GREEN : RED, rim: soon ? '#f0a24a' : undefined }); }
            else if (then > 0) plate(`+${then}`, x, low, { colour: '#ffe08a', back: '#221c2a99' });
            const o = floor.guards.find((q) => q.at === t);
            if (o) plate(o.kind === MIRROR ? `{hits}+${1 + o.grown}` : `{hits}${force(floor, o)}`, x, low, { size: Math.max(13, u * 0.14), colour: '#fff', back: GUARD_COLOURS[o.kind] + 'e8' });
            if (s.held.includes(t) && !trial && !rings) lock(x - u * 0.36, y - u * 0.36);
        }
        // (What it hits with now, and will from then on; and what the smash does to the tile the pile lies on.)
        for (const o of beside) { const [x, y] = foot(o.at), n = gain(o.kind, real.gold[chosen]), now = o.kind === MIRROR ? 1 + o.grown : force(real, o); frameOf(o.at, '#ffb347', 5); buttons.push({ to: o.at, ...round(x, y + u * 0.1, `{hits}${o.kind === MIRROR ? '+' : ''}${now} \u2192 ${now + n}`, '#ffb347', o.at === hover) }); }
        if (beside.length) { const [x, y] = foot(chosen), c = real.cracks[chosen] + blow(real.gold[chosen]); plate(`{smash} {to} ${c >= HOLES ? '{hole}' : '{crack}'}`, x, y - u * 0.4, { size: Math.max(11, u * 0.11), colour: c >= HOLES ? RED : '#ffb347', rim: c >= HOLES ? RED : undefined }); }
        if (pile && real.gold[chosen] > 1) { const [x, y] = foot(chosen), n = real.gold[chosen], low = y + u * 0.11; buttons.push({ half: false, ...round(x - u * 0.255, low, `${n}`, PEOPLE[ui.me], !ui.half) }, { half: true, ...round(x + u * 0.255, low,`\u00BD ${n >> 1}`, PEOPLE[ui.me], ui.half) }); }
        if (ring) for (const e of ring.now) told(e, ring);
        for (const o of rolls) rolling(o);
        if (play && ui.lesson && chosen < 0 && !ui.hint) lesson(ui.lesson);
        pointing(); flying();
        if (ui.bare) return;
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
        // (Many hearts leave no room for the sign of one: those who wait stand close together.)
        plate(t.hearts > 9 ? String(t.hearts) : `${t.hearts}{heart}`, x, y + u * 0.09, { size: Math.max(11, u * 0.11), colour: flees ? '#fff' : down ? '#9a92a4' : t.hearts > 9 ? '#ffb0b8' : TEXT, back: flees ? '#b8382ae8' : '#221c2ae0' });
    }
    function walks(w, i, at) {
        const f = Math.min(1, at - w.since), [bx, by] = foot(w.at), [ax, ay] = w.was >= 0 ? foot(w.was) : [bx, by], off = ((i % 3) - 1) * u * 0.13, x = ax + (bx - ax) * f + off, y = ay + (by - ay) * f + (i % 2) * u * 0.05;
        thief(g, x, y, u, w.kind, { sack: w.sack, hop: f });
        plate(`${Math.max(0, w.hearts)}{heart}${w.sack ? ` {coin}${w.sack}` : ''}`, x, y + u * 0.07, { size: Math.max(11, u * 0.105), colour: w.sack ? '#ffe08a' : TEXT });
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
        if (smash) plate('{smash}', mx, my + u * 0.05, { colour });
    }
    /** What has just happened at a bell, over the place where it did. */
    function told(e, ring) {
        if (e.spot === undefined || e.spot < 0) return;
        const [x, y] = foot(e.spot), up = y - u * (0.75 + e.fresh * 0.22), say = { take: [`-${e.n}`, RED], down: [`+${e.n}`, '#ffe08a'], out: [`-${e.n} {stolen}`, RED], fell: [`${e.n} {hole}`, RED], bears: [`+${e.n}`, GREEN], crack: ['', ''] }[e.what];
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
    function rolling(o) {
        const age = clock - o.at, [bx, by] = foot(o.to), from = ox + WIDE * u + u * 1.6;
        for (let i = 0; i < o.n; i++) {
            const f = (age - i * 60 / o.n) / 50; if (f <= 0 || f >= 1) continue;
            const x = from + (bx - from) * (1 - (1 - f) ** 1.6), y = by + ((i * 7) % 9 - 4) * u * 0.05 * (1 - f) - Math.abs(Math.sin(f * 9 + i)) * u * 0.1 * (1 - f), r = u * 0.075, turn = x / r + i;
            g.fillStyle = '#1b162055'; g.beginPath(); g.ellipse(x, by + ((i * 7) % 9 - 4) * u * 0.05 * (1 - f) + 2, r, r * 0.3, 0, 0, TAU); g.fill();
            g.fillStyle = '#a8761c'; g.beginPath(); g.ellipse(x + 2, y - r, r, r, 0, 0, TAU); g.fill(); g.fillStyle = i % 3 ? '#f6c548' : '#ffd970'; g.beginPath(); g.ellipse(x, y - r, r, r, 0, 0, TAU); g.fill();
            g.strokeStyle = '#a8761c'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - Math.cos(turn) * r * 0.55, y - r - Math.sin(turn) * r * 0.55); g.lineTo(x + Math.cos(turn) * r * 0.55, y - r + Math.sin(turn) * r * 0.55); g.stroke();
        }
        if (age < 200) { g.globalAlpha = Math.min(1, age / 15, (200 - age) / 30); plate(`{roll} +${o.n}`, bx, by - u * 0.72, { size: u * 0.2, colour: '#ffcf70', rim: '#ffcf70' }); g.globalAlpha = 1; }
    }
    function flying() {
        for (const o of pops) {
            const age = clock - o.at;
            if (o.what === 'burst' && age < 34) { const [ax, ay] = foot(o.from), [bx, by] = foot(o.to); for (let i = 0; i < Math.min(28, o.n * 2); i++) { const f = Math.max(0, Math.min(1, (age - (i % 6)) / 26)), a = i * 2.4; if (f >= 1) continue; const wide = Math.sin(f * Math.PI) * u * (0.25 + (i % 5) * 0.09); g.fillStyle = i % 3 ? '#f6c548' : '#ffe9a6'; g.beginPath(); g.ellipse(ax + (bx - ax) * f + Math.cos(a) * wide, ay + (by - u * 0.4 - ay) * f + Math.sin(a) * wide * 0.6 - wide * 0.5, u * 0.05, u * 0.035, a + f * 9, 0, TAU); g.fill(); } }
            if (o.what === 'grow' && age >= 0 && age < 80) { const [x, y] = foot(o.to); g.globalAlpha = Math.min(1, (80 - age) / 25); text(`+${o.n}`, x, y - u * (0.85 + age * 0.004), { size: u * 0.3, colour: '#ffcf70', align: 'center', weight: 800 }); g.globalAlpha = 1; }
        }
    }
    /** What stands at a place at the sides means `says`, to whoever points at it. */
    const zone = (x, y, w, h, says) => zones.push({ x, y, w, h, says });
    function left(s, ui) {
        const on = Math.floor((s.bell - 1) / ON_FLOOR), go = ON_FLOOR - (s.bell - 1) % ON_FLOOR - 1, { heavy, most } = groundOf(s.floor);
        // The three floors, and what the one that is played on bears.
        FLOORS.forEach((id, k) => { g.globalAlpha = k < on ? 0.35 : 1; text(`{${id}}`, 22 + k * 36, 34, { size: 22 }); g.globalAlpha = 1; if (k === on) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.roundRect(20 + k * 36, 19, 34, 29, 6); g.stroke(); } });
        g.fillStyle = '#17131dd8'; g.beginPath(); g.roundRect(136, 19, 168, 30, 8); g.fill();
        text(`>${heavy} {crack}  >${most} {hole}`, 146, 35, { size: 17, edge: false }); zone(20, 16, 290, 36, `More than ${heavy} coins crack a tile, more than ${most} break it. The third crack breaks it too`);
        for (let b = 1, x = 32; b <= BELLS; b++) {
            const great = b % ON_FLOOR === 0;
            if (great) { x += 4; g.globalAlpha = b < s.bell ? 0.3 : 1; text('{toll}', x, 72, { size: 21, align: 'center' }); g.globalAlpha = 1; } else { g.beginPath(); g.arc(x, 74, 5, 0, TAU); g.fillStyle = b < s.bell ? '#57506180' : '#ffd166'; g.fill(); }
            if (b === s.bell) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, great ? 73 : 74, great ? 15 : 10, 0, TAU); g.stroke(); }
            x += great ? 27 : 17;
        }
        zone(20, 56, 270, 34, go ? `Bell ${s.bell} of ${BELLS}. The Toll takes a whole pile, in ${some(go, 'bell')}` : 'The Toll comes at this bell, and takes a whole pile');
        let y = 122;
        for (const p of s.players) if (p.on) {
            g.fillStyle = PEOPLE[p.i]; g.beginPath(); g.arc(35, y, 12, 0, TAU); g.fill(); text('ABCD'[p.i], 35, y + 1, { size: 13, colour: '#221c2a', align: 'center', edge: false, weight: 800 });
            const w = text((p.i === ui.me ? 'You' : p.name) + (p.computer ? ' {pc}' : '') + (p.done && s.phase === PLAY ? ' {ok}' : ''), 56, y, { size: 18 });
            if (ui.word(p.i)) plate(ui.word(p.i), 56 + w + 46, y, { colour: PEOPLE[p.i], size: 15 });
            if (p.hands) { text('{hand}'.repeat(p.hands), 54, y + 25, { size: 15, colour: s.phase === PLAY || s.phase === MATES ? PEOPLE[p.i] : '#575061' }); zone(20, y - 14, 200, 54, `${p.i === ui.me ? 'You' : p.name}: ${some(p.hands, 'thing')} to do before this bell`); }
            y += 60;
        }
    }
    function right(s, ui, floor, look, trial) {
        const x = W - 24, far = x - 104, now = sum(floor);
        const row = (sign, n, y, colour, says, size = 19) => { text(`{${sign}}`, far, y, { size, align: 'center' }); text(String(n), x, y, { size, colour, align: 'right', weight: 700 }); if (says) zone(far - 20, y - 14, 128, 28, says); };
        const w = text(String(now), x, 44, { size: 44, colour: '#ffd166', align: 'right', weight: 800 }); text('{coin}', x - w - 22, 43, { size: 27, align: 'center' }); zone(x - w - 44, 18, w + 44, 52, 'Your gold');
        // The three marks of a night, and how far it is to them.
        const marks = MARKS[Math.max(1, s.players.filter((p) => p.on).length)], most = marks[2] * 1.1, wide = 190;
        g.fillStyle = '#3a3344'; g.beginPath(); g.roundRect(x - wide, 290, wide, 10, 5); g.fill(); g.fillStyle = '#ffd166'; g.beginPath(); g.roundRect(x - wide, 290, Math.max(10, wide * Math.min(1, now / most)), 10, 5); g.fill();
        for (const n of marks) { const mx = x - wide + wide * n / most, is = now >= n; g.fillStyle = is ? '#ffd166' : '#17131d'; g.strokeStyle = is ? '#fff2c9' : '#8b8296'; g.lineWidth = 2; g.beginPath(); g.arc(mx, 295, 8, 0, TAU); g.fill(); g.stroke(); text(String(n), mx, 318, { size: 14, align: 'center', colour: is ? '#ffd166' : SOFT }); }
        zone(x - wide, 272, wide, 56, now >= marks[2] ? 'All three marks of a night' : `${marks.find((n) => now < n) - now} more gold to the next mark`);
        // The other house, as far as one has come oneself.
        if (ui.they) {
            const { names, rung, gold, mine, bell, over } = ui.they, mx = x - wide + wide * Math.min(1, gold / most), who = names.join(' + ');
            if (rung) { g.fillStyle = '#9fd0ff'; g.strokeStyle = '#17131d'; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, 288); g.lineTo(mx - 8, 274); g.lineTo(mx + 8, 274); g.closePath(); g.fill(); g.stroke(); }
            text(`${who} ${over ? `{dawn}${ui.they.sum}` : `{ring}${bell}`}`, x - 184, 348, { size: 18, colour: '#9fd0ff', weight: 700 }); zone(x - 190, 334, 190, 28, over ? `Their night is over, with ${ui.they.sum} gold` : `They are at bell ${bell}`);
            // (Gold alone would mislead: whoever has smashed much is poor now and strong later. And what the piles bore says why one is ahead.)
            const theirs = x - 56, sign = x - 130;
            if (rung) {
                const pair = (id, a, b, y, says) => { text(`{${id}}`, sign, y, { size: 18, align: 'center' }); text(String(a), theirs, y, { size: 19, colour: '#9fd0ff', align: 'right', weight: 700 }); text(String(b), x, y, { size: 19, colour: b >= a ? GREEN : RED, align: 'right', weight: 700 }); zone(sign - 18, y - 13, 150, 26, `${says}, after bell ${rung}: theirs, yours`); };
                // (Whose numbers they are stands over them.)
                text('they', theirs, 371, { size: 14, colour: '#9fd0ff', align: 'right' }); text('you', x, 371, { size: 14, colour: PEOPLE[Math.max(0, ui.me)], align: 'right' });
                pair('coin', gold, mine, 392, 'Gold'); pair('bears', ...ui.they.earned, 418, 'Interest'); pair('hits', ...ui.they.grown, 444, 'How hard guards hit');
            }
            // What goes from house to house.
            const { gave, got } = ui.they, falls = s.phase === PLAY && look ? Math.floor(look.after.lost / 2) : 0;
            text(s.coming ? `{roll}+${s.coming} {ring}` : falls ? `{hole} {to} ${falls} {roll} ${names[0]}` : gave || got ? `{roll}  ${gave}  ${got}` : '{hole} {to} \u00BD {roll}', x, 474, { size: 17, colour: s.coming ? '#ffd166' : falls ? RED : SOFT, align: 'right', weight: 700 });
            zone(x - 190, 461, 190, 26, s.coming ? `${s.coming} gold from their floor rolls in at the next bell` : `Half of the gold that falls through a floor rolls to the other house${gave || got ? `. Up to now ${gave} to them, ${got} to you` : ''}`);
            // What the two wager on, on this floor: theirs is what they had, one's own what one would have after this bell.
            const { aim } = floor;
            if (aim) {
                const { name, says, of } = WAGERS[aim.kind], is = of(look ? look.after : floor), { mark } = ui.they, good = mark === null || is >= mark;
                g.fillStyle = '#17131dc0'; g.strokeStyle = '#ffd16688'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x - 196, 498, 206, 112, 10); g.fill(); g.stroke();
                text(`{cup}${aim.prize}${floor.ground === 2 ? '{dawn}' : ''}`, x - 184, 520, { size: 21, colour: '#ffd166', weight: 700 }); text(`{${WAGER[aim.kind]}}${aim.kind === 2 ? ' \u226510' : ''}`, x, 520, { size: 21, align: 'right', weight: 700 });
                zone(x - 196, 498, 206, 112, `${aim.prize} gold for ${name}: ${says}`);
                const stand = (whom, bell_, n, y, a, b) => { text(whom, x - 184, y, { size: 16, colour: a }); text(`{ring}${bell_}`, x - 48, y, { size: 14, colour: SOFT, align: 'right' }); text(n, x, y, { size: 20, colour: b, weight: 700, align: 'right' }); };
                stand(names[0], rung || '\u2013', mark === null ? '?' : String(mark), 554, '#9fd0ff', '#9fd0ff'); stand('You', s.bell, String(is), 584, TEXT, good ? GREEN : RED);
            }
        }
        if (s.phase === RINGS) {
            // What it has brought up to now.
            const so = s.show.filter((e) => (e.step < 99 ? e.step : s.steps + 0.4) <= s.t / STEP), all = (what) => so.reduce((a, e) => a + (e.what === what ? e.n : 0), 0), stolen = all('out'), lost = all('fell');
            row('stolen', stolen, 142, stolen ? RED : SOFT); row('hole', lost, 170, lost ? RED : SOFT); row('bears', '+' + all('bears'), 198, GREEN); row('felled', `${so.filter((e) => e.what === 'down').length}/${s.before.thieves.length}`, 226, TEXT);
            return;
        }
        if (!look) { if (s.phase === PLAY) text('\u2026', x, 100, { align: 'right', colour: SOFT }); return; }
        const { after } = look, then = sum(after);
        text('{ring}', far, 102, { size: 26, align: 'center' }); text(String(then), x, 103, { size: 32, colour: then >= now ? GREEN : RED, align: 'right', weight: 800 }); zone(far - 20, 86, 128, 34, trial ? 'Gold after the bell, if you do this' : 'Gold after the bell, as things lie');
        row('stolen', after.stolen, 142, after.stolen ? RED : SOFT, 'Gold the thieves get away with'); row('hole', after.lost, 170, after.lost ? RED : SOFT, 'Gold that falls through the floor'); row('bears', '+' + after.bears, 198, GREEN, 'Interest: tall piles bear more'); row('felled', `${after.felled}/${look.before.thieves.length}`, 226, TEXT, 'Thieves your guards stop');
        // What stands on its last crack then, or is too heavy for any tile, a bell before it falls. (A new floor is whole, but too much is too much there too.)
        const bears = groundOf(s.bell % ON_FLOOR ? after : { ground: Math.min(2, (after.ground || 0) + 1) }), last = s.bell < BELLS ? after.gold.filter((n, t) => n > bears.most || (s.bell % ON_FLOOR && n > bears.heavy && after.cracks[t] === HOLES - 1)) : [];
        if (last.length) row('warn', last.reduce((a, n) => a + n, 0), 254, '#f0a24a', `${some(last.length, 'pile')} may fall at the bell after this one`);
    }
    /** With signs, what the pointer rests on. */
    function about(s, floor, ui, after) {
        if (ui.x === undefined || ui.still) return;
        const { heavy: HEAVY, most: MOST } = groundOf(floor), i = waiting(floor, ui), o = floor.guards.find((q) => q.at === ui.tile), n = ui.tile >= 0 ? floor.gold[ui.tile] : 0, c = ui.tile >= 0 ? floor.cracks[ui.tile] : 0, kind = i >= 0 && floor.thieves[i].kind;
        const say = i >= 0 ? [`${THIEVES[kind].name}  {heart}${floor.thieves[i].hearts}`, AIMS[kind], kind === TOLL ? '' : `{stolen} ${THIEVES[kind].sack} at most`]
            : ui.from >= 0 ? null
            : o ? [`${GUARDS[o.kind].name}  {hits}${o.kind === MIRROR ? `+${1 + o.grown}` : force(floor, o)}`, ...DOES[o.kind]]
            : n ? [`{coin} ${n}`, interest(n) ? `{ring} {bears}+${interest(n)}` : `{pile}10 {to} {bears}`, n > MOST ? (after && after.cracks[ui.tile] < HOLES ? '{ok} lighter by then' : `>${MOST} {hole}`) : n > HEAVY ? `>${HEAVY} {crack}   >${MOST} {hole}` : `{ok} up to ${HEAVY}`,
                growth(n) ? `{pile} {smash} {to} {thrower} {hits}+${gain(0, n)}   {hammer} {hits}+${gain(1, n)}   ${c + blow(n) >= HOLES ? '{hole}' : '{crack}'}` : '{pile}4 or more: {smash}']
            : c >= HOLES ? ['{hole} {no}', 'Nobody crosses it'] : c ? [`{crack} ${c} / ${HOLES}`] : null;
        // (It has a place of its own at the left: beside the pointer it would cover the numbers one looks at.)
        if (say) say.filter(Boolean).forEach((t, k) => text(t, 24, 414 + k * 32, { size: k ? 17 : 22, colour: k ? TEXT : '#ffd166' }));
    }
    /** The first move, shown and not told: a hand takes a pile to its place, again and again, until one has done something. */
    function lesson({ from, to, smash = 0 }) {
        const c = smash ? '#ffb347' : '#7fe0a0';
        const f = (clock % 130) / 130, go = Math.max(0, Math.min(1, (f - 0.2) / 0.45)), e = go * go * (3 - 2 * go), [ax, ay] = foot(from), [bx, by] = foot(to), x = ax + (bx - ax) * e, y = ay + (by - ay) * e - Math.sin(e * Math.PI) * u * 0.2, press = f > 0.12 && f < 0.72;
        frameOf(to, c, 4, [10, 6]); frameOf(from, c, 4);
        if (smash) { const [X, Y] = foot(to); plate(`{hits}+${smash}`, X, Y - u * 0.98, { colour: c }); }
        g.globalAlpha = f > 0.86 ? (1 - f) / 0.14 : 1; if (go > 0) stack(g, x, y, u, 6, { ghost: true });
        g.save(); g.shadowColor = '#000'; g.shadowBlur = 8; text('{hand}', x + u * 0.12, y + u * (press ? 0.02 : 0.1), { size: u * (press ? 0.34 : 0.38), align: 'center', edge: false }); g.restore(); g.globalAlpha = 1;
    }
    return {
        /** How much room the last page has at the left. */
        aside: () => W - WIDE * u - 28 - 0.2 * u,
        size, draw, centre, foot, outside, tileOf, buttons: () => buttons,
        /** What the sign at the sides at (x, y) means, or ''. */
        saysAt: (x, y) => zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)?.says || '',
        buttonAt: (x, y) => buttons.find((b) => Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(y - b.y) < b.h / 2 + 3) || null,
        /** A new night, or somebody else's: what was done before does not move any more. */
        fresh(from = 0) { seen = from; pops.length = 0; },
    };
}
