// view.js — what is written over the court (stage.js): who a mask is, its hearts and
// its turn, what one can do to it, what the bell will bring. It also says how the
// stones are lit: red where a strike falls, pale where one can walk.
import { WIDE, DEEP, DX, DY, MASKS, ROLES, PUSH, TURN, SWAP, PULL, DRUM, WHEEL, TIDE, copy, ring, strikes, reach, act, walk, approach, free, playerAt, maskAt, hurtOf } from "./court.js";
import { PLAY, MATES, OVER, TIRED, runners, strays, greatOf, pays, GREAT_PAYS, STRAY_PAYS } from "./rules.js";
import { lookahead, sentence, fate, signOf, whyNot } from "./intent.js";
import { FACES, ROLE, TELLS, line, mark, measure, pattern } from "./marks.js";
import { createStage, onScreen, onGround } from "./stage.js";
/** So many frames the court is still seen after the last bell, before the last page. */
export const LINGER = 100;

export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#f3ede0', SOFT = '#cdc6d3', RED = '#ff9a8a', MINT = '#7fe0c0', GOLD = '#ffe08a', FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI, OFF = [0, 0, 0, 0];
/** The deeds as buttons about a mask: where (in squares from it), and what they are called. */
const DEEDS = [
    ...[0, 1, 2, 3].map((f) => ({ deed: PUSH, turn: 1, f, dx: DX[f] * 0.86, dy: f === 2 ? 1.12 : DY[f] * 0.92, name: 'Push' })),
    { deed: TURN, turn: 3, f: -1, dx: -0.74, dy: -0.74, name: 'Turn left' }, { deed: TURN, turn: 1, f: -1, dx: 0.74, dy: -0.74, name: 'Turn right' },
    { deed: TURN, turn: 2, f: -1, dx: -0.74, dy: 0.74, name: 'Turn round' }, { deed: SWAP, turn: 1, f: -1, dx: 0.74, dy: 0.74, name: 'Change places' },
    { deed: PULL, turn: 1, f: -1, dx: 0, dy: 1.75, name: 'Call closer' },
].map((d) => ({ ...d, sign: signOf(d.deed, d.turn, d.f).slice(1, -1) }));

/** Whether two of them are the same thing done to the same mask. */
const same = (o, b) => o.id === b.id && o.deed === b.deed && (b.deed === PUSH ? o.f === b.f : b.deed !== TURN || o.turn === b.turn);

/** Where people stand after a run: right of the page with the sums. */
const STAND = [[4, 3], [6, 3], [8, 3], [5, 5]];
/** By seat, what each did best in a run; as long as there is something else, nobody is told the same as another. */
export function feats(players) {
    const left = players.filter((p) => p.on), out = new Map();
    for (const [of, least, say] of [[(d) => d.felled, 2, (n) => `{broken}${n}`], [(d) => (d.reeled ? 0 : 1), 1, () => '{hits}0'], [(d) => d.deeds, 1, (n) => `{hand}${n}`]]) {
        const p = left.reduce((a, o) => (!a || of(o.did) > of(a.did) ? o : a), null);
        if (p && of(p.did) >= least) { out.set(p.i, say(of(p.did))); left.splice(left.indexOf(p), 1); }
    }
    for (const p of left) out.set(p.i, p.did.felled ? `{broken}${p.did.felled}` : `{hand}${p.did.deeds}`);
    return out;
}

export async function createView(canvas, under) {
    const g = canvas.getContext('2d'), stage = await createStage(under);
    if (!stage) return null;
    let W = 0, H = 0, clock = 0, seen = 0, then = 0, /* What stands in the court once a run is over. */ left = null;
    const pops = [], buttons = [], asked = [], tags = [], ahead = lookahead(), /* Where a sign at the sides stands, and what it means in a few words. */ zones = [];
    const zone = (x, y, w, h, says) => zones.push({ x, y, w, h, says });

    function size() {
        const k = globalThis.devicePixelRatio || 1;
        W = innerWidth; H = innerHeight;
        canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        g.setTransform(k, 0, 0, k, 0, 0);
        stage.resize(W, H);
    }
    const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const font = (px, weight) => { g.font = `${weight} ${px}px ${FONT}`; };
    /** A line, in which {names} are signs (marks.js). `edge`: with a dark rim, for where it may stand over anything. */
    const write = (s, x, y, px, colour = TEXT, align = 'center', weight = 600, edge = '') => { font(px, weight); return line(g, s, x, y, px, { colour, align, edge }); };
    let aims = [];
    /** What this picture has written over the court so far: whatever comes later finds a place beside it, a little higher, lower or aside; where all is full, the least covered. */
    const taken = [], WAYS = [[0, 0], [0, 0.5], [0, -0.5], [0, 1], [0, -1], [0.6, 0], [-0.6, 0], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6], [0, 1.5], [0, -1.5], [1, 0], [-1, 0], [0, 2]];
    function spot(x, y, w, h) {
        let best = null, least = Infinity;
        for (const [a, b] of WAYS) {
            const px = x + a * w, py = y + b * h; let over = 0;
            for (const o of taken) over += Math.max(0, (o.w + w) / 2 - Math.abs(o.x - px)) * Math.max(0, (o.h + h) / 2 - Math.abs(o.y - py));
            if (over < least) { least = over; best = [px, py]; }
            if (!over) break;
        }
        taken.push({ x: best[0], y: best[1], w, h });
        return best;
    }
    /** A line on a dark plate, so that it can be read over anything. */
    const plate = (s, x, y, px, colour = TEXT, weight = 700) => { font(px, weight); const w = measure(g, s, px) + px * 0.8; [x, y] = spot(x, y, w, px * 1.75); box(x - w / 2, y - px * 0.85, w, px * 1.7, px * 0.5); g.fillStyle = '#120e16d0'; g.fill(); write(s, x, y + 1, px, colour, 'center', weight); };

    /** What has happened since the last picture. */
    function take(s) {
        for (const e of s.events) {
            if (e.id <= seen) continue;
            seen = e.id;
            stage.happen(e);
            const pop = (text, colour, px = 24, up = 1.2) => { const [x, y] = onScreen(e.x, e.y, up); pops.push({ x, y, text, colour, px, t: clock }); };
            if (e.what === 'hurt') pop(`\u2212${e.n}{heart}`, '#ffd0c4', 28);
            if (e.what === 'rears') pop('{held}', GOLD, 48, 1.9);
            if (e.what === 'holds') pop('{held}{bell}', '#e9d9a6', 26, 1.6);
            if (e.what === 'fell') pop('{broken}', GOLD, 38, 1.7);
            if (e.what === 'shut') pop('{shut}', GOLD, 36, 1.5);
            if (e.what === 'out') pop('{out}', RED, 40, 1.5);
            if (e.what === 'reel') pop('\u22121{hand}', RED, 26);
            if (e.what === 'flees') pop(e.over ? '{run}{to}{court}' : '{run}', GOLD, 36);
            if (e.what === 'sum') for (let i = pops.length; i--;) if (pops[i].long) pops.splice(i, 1);
            if (e.what === 'sum') pops.push({ x: W / 2, y: H * 0.42, text: `${e.great ? FACES[e.great] : ''}{broken}${e.n} +${e.got}`, colour: '#ffe08a', px: 30 + 8 * Math.min(5, e.n), t: clock, long: 1.7 });
        }
    }

    /** The turn and hearts of a mask, at its feet: one narrow tag, so that few lie over one another. */
    function label(m, k, how) {
        const at = stage.maskAt(m.id); if (!at) return;
        const [mid, low, u] = onScreen(at[0], at[1] + 0.36, 0), px = Math.max(13, Math.round(u * 0.145)), num = m.kind !== DRUM, dot = px * 0.95, after = m.hp - (how.falls ? m.hp : how.lose || 0);
        // (More hearts than can be told apart are a number.)
        const many = m.most > 5 ? (after < m.hp ? `${m.hp}{to}${after}{heart}` : `${m.hp}{heart}`) : '', stray = m.stray ? ` +${STRAY_PAYS}` : '';
        font(px, 800);
        const hearts = many ? measure(g, many, px) : dot * m.most, more = stray ? measure(g, stray, px) : 0, wide = hearts + more + (num ? px * 1.75 : 0) + px * 0.7, high = px * 1.65, [x, y] = spot(mid, low, wide, high);
        tags.push({ x, y, wide, high, square: m.y * WIDE + m.x });
        box(x - wide / 2, y - high / 2, wide, high, high / 2); g.fillStyle = how.chosen ? '#40364cf0' : '#120e16cc'; g.fill();
        if (how.chosen) { g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
        let X = x - wide / 2 + px * 0.35;
        if (num) { g.beginPath(); g.arc(X + px * 0.55, y, px * 0.68, 0, TAU); g.fillStyle = '#efe6d2'; g.fill(); write(String(k + 1), X + px * 0.55, y + 1, px * 0.95, '#1b1720', 'center', 800); X += px * 1.75; }
        if (many) write(many, X, y + 1, px, '#ffc4b8', 'left', 800); else for (let i = 0; i < m.most; i++) { const there = i < after, gone = !there && i < m.hp, beat = gone ? 0.5 + 0.25 * Math.sin(clock * 7) : there ? 1 : 0.16; g.globalAlpha = beat; mark(g, 'heart', X + dot * (i + 0.5), y, px * 0.46); g.globalAlpha = 1; }
        if (stray) write(stray, X + hearts, y + 1, px, GOLD, 'left', 800);
        const [hx, hy] = onScreen(at[0], at[1], 1.55);
        // (Under the buttons about it there is no room.)
        if (how.runs && !how.chosen) plate('{run}{to}{court}', x, y + high * 1.05, px * 1.1, GOLD);
        else if (!how.chosen) for (const { i, name } of how.takers) plate(i === how.me ? 'Mine' : `{hand}${name}`, x, y + high * 1.05, px, PEOPLE[i]);
        if (how.falls) { g.globalAlpha = soon(); plate('{broken}', hx, hy, 24, GOLD); g.globalAlpha = 1; } else if (how.lose) plate(`\u2212${how.lose}{heart}`, hx, hy, 17, '#fff');
    }


    /** What can be done to mask m, as buttons about it; whoever stands too far walks there first. */
    function wheel(s, me, m, ui) {
        const old = buttons.length ? buttons.slice() : null;
        buttons.length = 0;
        for (const d of DEEDS) {
            if (d.deed === PULL && me.role !== 3) continue;
            // (What the hint marks is done from where the hint says, not from the nearest square.)
            const h = ui.hint, from = h && h.walk && same(h, { ...d, id: m.id }) ? reach(s, me).get(h.walk[1] * WIDE + h.walk[0]) : undefined, to = me.done ? null : from !== undefined ? { x: h.walk[0], y: h.walk[1], steps: from } : approach(s, me, d.deed, m, d.f), [x, low, u] = onScreen(m.x + d.dx, m.y + d.dy, 0.35), r = Math.max(21, u * 0.235), y = Math.min(low, H - 114 - r);
            // (Right after a deed the pointer still lies on its button: what a second one would do is shown once it moves.)
            buttons.push({ ...d, name: d.deed === PUSH && me.role === 0 ? 'Push 2' : d.name, id: m.id, x, y, r: r + 3, ok: !!to, to, both: d.deed === PUSH && !!maskAt(s, m.x + DX[d.f], m.y + DY[d.f]), why: to ? '' : whyNot(s, me, d.deed, m, d.f), bumps: d.deed === PUSH && !free(s, m.x + DX[d.f], m.y + DY[d.f]) && !playerAt(s, m.x + DX[d.f], m.y + DY[d.f]), over: !ui.still && Math.hypot(ui.x - x, ui.y - y) < r + 3 });
            { const b = buttons.at(-1); b.again = b.bumps && !b.both && !!m.bumped; b.reared = b.bumps && !!m.rears && m.hp === m.rears; }
        }
        return old;
    }
    function drawWheel(ui, heavy) {
        for (const b of buttons) {
            // (Marked: what the hint would do, and what somebody else asks for.)
            const is = (o) => same(o, b), told = (ui.hint && is(ui.hint)) || ui.asks.some((o) => o.by !== ui.me && is(o)), r = (b.r - 3) * (b.ok || b.over ? 1 : 0.55), ink = b.ok ? '#2a2110' : '#7d7584';
            g.beginPath(); g.arc(b.x, b.y, r, 0, TAU); g.fillStyle = !b.ok ? '#2c2731d8' : b.over ? '#fff6dc' : '#ecdca9'; g.fill(); g.lineWidth = told ? 5 : 2; g.strokeStyle = told ? MINT : '#1b1720'; g.stroke();
            mark(g, b.sign, b.x, b.y, r * 0.7, ink);
            // (How many steps it takes to get there.)
            if (b.ok && b.to.steps) { const X = b.x + r * 0.78, Y = b.y - r * 0.78; box(X - 16, Y - 10, 34, 20, 10); g.fillStyle = '#1b1720'; g.fill(); write(`{foot}${b.to.steps}`, X, Y + 1, 13, '#ffe9b0', 'center', 750); }
        }
        const b = buttons.find((o) => o.over);
        // (What it does stands under them, or over them where there is no room below.)
        if (b) { const under = Math.max(...buttons.map((o) => o.y)) + b.r + 20, low = under < H - 150 ? under : Math.min(...buttons.map((o) => o.y)) - b.r - 20, lost = `\u2212${heavy ? 2 : 1}{heart}`; plate(b.name + (!b.ok ? '  ' + b.why : b.reared ? '  {held}' : b.bumps ? (b.again ? '  \u22120{heart}' : `  ${lost}${b.both ? ' ' + lost : ''}`) : '') + (ui.again && b.deed === PUSH && ui.again.id === b.id && ui.again.f === b.f ? '   Again?' : ''), Math.max(200, Math.min(W - 200, b.x)), low, 18, b.ok ? TEXT : '#ffb3a6'); }
    }
    /** What the last picture showed as if it were done already. */
    let tried = null, /* How many lanterns the bell puts out, as the strip above it says. */ outs = 0;
    const soon = () => 0.7 + 0.3 * Math.sin(clock * 5);
    /** The hand of the first deed: how far it is in its round, and whether it rests on the button before it presses. */
    const LESSON = 3.4, resting = () => { const f = (clock % LESSON) / LESSON; return f > 0.36 && f < 0.86; };
    /** The first move, shown and not told: a hand goes to a mask, and to the button about it, until one has done something. */
    function lesson({ id, sign }, s, me, chosen) {
        const m = s.masks.find((o) => o.id === id); if (!m || (chosen && chosen.id !== id)) return;
        const p = onScreen(me.x, me.y, 0.5), b = chosen && buttons.find((o) => o.sign === sign && o.ok), u = p[2], q = onScreen(m.x, m.y, 0.6), from = b ? q : p, to = b ? [b.x, b.y] : q, f = (clock % LESSON) / LESSON, go = Math.max(0, Math.min(1, (f - 0.06) / 0.3)), e = go * go * (3 - 2 * go), press = f > 0.72 && f < 0.84, x = from[0] + (to[0] - from[0]) * e, y = from[1] + (to[1] - from[1]) * e;
        g.lineWidth = 4; g.strokeStyle = MINT; g.beginPath(); g.arc(to[0], to[1], (b ? b.r : u * 0.42) + 5 + 4 * Math.sin(clock * 5), 0, TAU); g.stroke();
        g.save(); g.globalAlpha = f > 0.88 ? (1 - f) / 0.12 : Math.min(1, f * 12); g.shadowColor = '#000'; g.shadowBlur = 10; mark(g, 'hand', x + u * 0.1, y + u * 0.2, u * (press ? 0.21 : 0.25), '#fff'); g.restore();
    }

    /** One picture. `ui`: { me, x, y, square, chosen, hint, boon }. */
    function draw(s, ui) {
        const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, (now - (then || now - 16)) / 1000));
        then = now; clock += dt;
        take(s);
        g.clearRect(0, 0, W, H); taken.length = tags.length = zones.length = 0;
        if (s.phase === OVER && s.t > LINGER) { ended(s, ui.me, dt); return; }
        left = null;
        // (What the bell brings stands there: no tag slides under it.)
        taken.push({ x: W / 2, y: H - 98, w: 460, h: 44 }, { x: W / 2, y: H - 47, w: 600, h: 62 });
        if (ui.says) taken.push({ x: W / 2, y: H - 131, w: 560, h: 26 });
        const me = s.players[ui.me] || { on: false }, play = s.phase === PLAY && me.on, chosen = play && s.masks.find((m) => m.id === ui.chosen);
        // Over a button the court is shown as it would be after that deed.
        let c = s, trying = null;
        if (chosen) {
            wheel(s, me, chosen, ui);
            // (While the hand that shows the first deed rests on its button, the court shows what it would do, as it does for a pointer.)
            const b = buttons.find((o) => o.over && o.ok) || (ui.lesson?.id === chosen.id && !ui.hint && resting() && !buttons.some((o) => o.over) ? buttons.find((o) => o.sign === ui.lesson.sign && o.ok) : undefined);
            if (b) { const there = copy(s), p = there.players[me.i]; if (b.to.steps) walk(there, p, b.to.x, b.to.y); if (act(there, p, b.deed, b.id, b.turn)) { c = there; trying = b; } }
        } else buttons.length = 0;
        // (With partners who go after one, what the bell brings is what it brings once they have been at it.)
        const quiet = s.phase === PLAY || s.phase === MATES, plan = s.phase === PLAY ? ahead.look(s, c, trying ? trying.id : 0) : null, after = plan ? plan.after : quiet ? ring(c) : null, light = new Map(), add = (k, l) => { const was = light.get(k); if (!was || was[3] < l[3]) light.set(k, l); };
        if (play && !me.done && !chosen) for (const [k, d] of reach(s, me)) if (d) add(k, k === ui.square ? [1, 0.75, 0.3, 0.9] : [0.75, 0.62, 0.42, 0.13]);
        if (quiet) { const hits = new Map(); for (const m of c.masks) if (m.kind !== DRUM) for (const [x, y] of strikes(c, m)) hits.set(y * WIDE + x, (hits.get(y * WIDE + x) || 0) + 1); for (const [k, n] of hits) add(k, [1, 0.1, 0.05, 0.3 + 0.13 * Math.min(3, n)]); }
        const look = chosen || s.masks.find((m) => m.y * WIDE + m.x === ui.square), looked = look && c.masks.find((o) => o.id === look.id);
        if (looked && quiet) for (const [x, y] of strikes(c, looked)) light.set(y * WIDE + x, [1, 0.12, 0.05, 1.15]);
        // Over a lantern: who strikes it, as they stand now.
        const lamp = quiet && !chosen && !ui.still ? c.lamps.find((l) => { const [x, y, u] = onScreen(l.x, l.y, 0.55); return l.lit && !look && (l.y * WIDE + l.x === ui.square || (Math.abs(ui.x - x) < u * 0.3 && Math.abs(ui.y - y) < u * 0.5)); }) : null, after_ = lamp ? c.masks.map((m, k) => [m, k]).filter(([m]) => m.kind !== DRUM && strikes(c, m).some(([x, y]) => x === lamp.x && y === lamp.y)) : [];
        aims = after_.map(([m]) => m.id);
        for (const [m] of after_) for (const [x, y] of [[m.x, m.y], ...strikes(c, m)]) light.set(y * WIDE + x, [1, 0.12, 0.05, 1.15]);
        if (play && ui.hint && ui.hint.walk) light.set(ui.hint.walk[1] * WIDE + ui.hint.walk[0], [0.25, 1, 0.7, 1]);
        const falls = new Set(after ? c.masks.filter((m) => !after.court.masks.some((o) => o.id === m.id)).map((m) => m.id) : []);
        stage.show(c, dt, { light: (k) => light.get(k) || OFF, falls, chosen: chosen ? chosen.id : -1, reeling: c.players.map((p) => p.on && p.reels) });

        for (const n of s.coming) { const [x, y, u] = onScreen(n.x, n.y); const [ax, ay] = onScreen(n.x - 0.4, n.y - 0.4), [bx, by] = onScreen(n.x + 0.4, n.y - 0.4), [dx, dy] = onScreen(n.x + 0.4, n.y + 0.4), [ex, ey] = onScreen(n.x - 0.4, n.y + 0.4); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(dx, dy); g.lineTo(ex, ey); g.closePath(); g.setLineDash([7, 6]); g.lineWidth = 2; g.strokeStyle = n.stray ? GOLD : '#d3b9e2'; g.stroke(); g.setLineDash([]); g.globalAlpha = 0.6 + 0.25 * Math.sin(clock * 3); mark(g, FACES[n.kind].slice(1, -1), x, y - u * 0.05, u * 0.21); g.globalAlpha = 1; if (n.stray) write(`+${STRAY_PAYS}`, x, y + u * 0.26, u * 0.15, GOLD, 'center', 800, '#120e16'); taken.push({ x, y, w: u * 0.5, h: u * 0.5 }); zone(x - u * 0.4, y - u * 0.35, u * 0.8, u * 0.7, `${MASKS[n.kind].name} comes after the bell`); }
        // (Nor on one of the buttons, which would hide it.)
        for (const o of buttons) taken.push({ x: o.x, y: o.y, w: o.r * 2, h: o.r * 2 });
        // (No tag on a face: that of whoever stands behind gives way.)
        for (const o of [...c.masks, ...c.players.filter((p) => p.on)]) { const [x, y, u] = onScreen(o.x, o.y, 1.02); taken.push({ x, y, w: u * 0.4, h: u * 0.36 }); }
        if (lamp) { const [x, y] = onScreen(lamp.x, lamp.y, 1.9); plate(after_.length ? `{hits}${after_.map(([m, k]) => FACES[m.kind] + (k + 1)).join(' ')}` : '{lantern}{ok}', x, y, 19, after_.length ? RED : '#9ad8a6'); }
        // (No tag over the light of a lantern either.)
        for (const l of s.lamps) { const [x, y, u] = onScreen(l.x, l.y, 0.42); taken.push({ x, y, w: u * 0.4, h: u * 0.5 }); }
        // (What is only to come beats; what has happened stands still.)
        if (after) { g.globalAlpha = soon(); s.lamps.forEach((l, i) => { if (l.lit && !after.court.lamps[i].lit) { const [x, y] = onScreen(l.x, l.y, 1.4); plate('{out}', x, y, 22, RED); } }); g.globalAlpha = 1; }
        if (quiet) c.masks.forEach((m, k) => { const o = after.court.masks.find((q) => q.id === m.id); label(m, k, { runs: s.send === m.id && !!ui.they, me: ui.me, worth: s.worth, takers: play ? s.players.filter((p) => p.on && s.takes[p.i] === m.id) : [], chosen: chosen && chosen.id === m.id, falls: !o, lose: o ? m.hp - o.hp : 0 }); });
        for (const p of c.players) if (p.on) {
            const at = stage.personAt(p.i), [x, y, u] = onScreen(at[0], at[1] + 0.44), mine = p.i === ui.me, o = s.players[p.i];
            // (While the buttons stand about a mask one's own tags stay out from under them.)
            if (!mine || !chosen) plate(mine ? 'You' : o.name, x, y, Math.max(12, u * 0.14), PEOPLE[p.i]);
            else if (trying && (me.x !== p.x || me.y !== p.y)) { const [hx, hy] = onScreen(at[0], at[1], 1.5); plate('You', hx, hy, 15, PEOPLE[p.i]); }
            if (after && after.court.players[p.i].reels) { const [hx, hy] = onScreen(at[0], at[1], 1.5); plate(s.boons.includes('feet') ? '{hits}' : '{hits} \u22121{hand}', hx, hy, 17, RED); }
            if (mine && play && !me.done && !chosen) plate(`{foot}${p.steps}  {hand}${p.deeds}`, x, y + u * 0.24, Math.max(14, u * 0.145), p.deeds ? TEXT : SOFT, 700);
        }
        // Over a pale stone: how one gets there, in one's own colour.
        if (play && !me.done && !chosen && !ui.still && !look) {
            const way = reach(s, me).get(ui.square), X = ui.square % WIDE, Y = (ui.square - X) / WIDE;
            if (way) { const [ax, ay] = onScreen(me.x, me.y), [bx, by, u] = onScreen(X, Y); g.save(); g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = PEOPLE[me.i]; g.setLineDash([1, 11]); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.restore(); write(`{foot}${way}`, bx, by, u * 0.24, PEOPLE[me.i], 'center', 800, '#120e16'); }
        }
        if (plan) for (const mate of plan.mates) intent(c, mate, chosen ? chosen.id : -1);
        // Where somebody points, and what they have said.
        // (What somebody asks others to do to a mask. While one's own buttons stand about it, that button is marked instead.)
        asked.length = 0;
        if (play) for (const [id, { by, deed, at }] of ui.lately) {
            const m = c.masks.find((o) => o.id === id); if (!m || now - at > 9000) continue;
            const [x, y] = onScreen(m.x, m.y, chosen && chosen.id === id ? 2.5 : 1.5); plate(`${['{e}', '{cw}', '{swap}', '{call}'][deed]} ${s.players[by].name}`, x, y, 16, PEOPLE[by]);
        }
        if (play) ui.asks.forEach(({ by, id, deed, turn, f }) => {
            const m = c.masks.find((o) => o.id === id), d = DEEDS.find((o) => o.deed === deed && (deed === PUSH ? o.f === f : o.turn === turn)); if (!m || !d || (chosen && chosen.id === id)) return;
            const [mid, high, u] = onScreen(m.x + 0.36, m.y, chosen && chosen.id === id ? 2.3 : 1.25), r = Math.max(16, u * 0.19) * (1 + 0.06 * Math.sin(now / 160)), [x, y] = spot(mid, high, r * 2, r * 2);
            asked.push({ x, y, r: r + 6, by, id, deed, turn, f });
            g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = PEOPLE[by]; g.fill(); g.lineWidth = 3; g.strokeStyle = '#1b1720'; g.stroke();
            mark(g, d.sign, x, y, r * 0.7, '#1b1720');
            // (With nobody but partners one reads whether one of them will do it.)
            const no = by === ui.me && plan && plan.mates.length && !s.players.some((p) => p.on && p !== me && !p.computer) && !plan.mates.some((o) => o.steps.some((q) => q.says && q.id === id));
            plate(`${by === ui.me ? 'You' : s.players[by].name}?${no ? ' {no}' : ''}`, x, y - r - 16, 17, PEOPLE[by]);
        });
        for (const { by, square, at } of ui.points) {
            const t = (now - at) / 1000 - 4; if (t > 5 || !s.players[by]?.on) continue;
            const x = square % WIDE, y = (square - x) / WIDE, beat = 0.5 - 0.06 * Math.sin(t * 6), corner = [[-beat, -beat], [beat, -beat], [beat, beat], [-beat, beat]].map(([a, b]) => onScreen(x + a, y + b));
            g.globalAlpha = Math.min(1, (5 - t) * 2); g.beginPath(); for (const [a, b] of corner) g.lineTo(a, b); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = PEOPLE[by]; g.stroke();
            const [a, b] = onScreen(x, y, [...c.masks, ...c.lamps, ...c.players.filter((p) => p.on)].some((o) => o.x === x && o.y === y) ? 1.8 : 0); plate(`${by === ui.me ? 'You' : s.players[by].name} {s}`, a, b, 17, PEOPLE[by]); g.globalAlpha = 1;
        }
        for (const p of c.players) if (p.on && ui.word(p.i)) { const [a, b] = onScreen(p.x, p.y, 1.75); plate(ui.word(p.i), a, b, 20, PEOPLE[p.i], 800); }
        if (chosen) drawWheel(ui, s.boons.includes('heavy'));
        if (play && ui.lesson && !me.done && !ui.hint) lesson(ui.lesson, s, me, chosen);
        // (Nothing goes on flying behind the page a run ends with.)
        if (s.phase === OVER) pops.length = 0;
        for (const p of pops) { const long = p.long || 1.05, k = (clock - p.t) / long; if (k >= 1) continue; const y = p.y - 40 * k; g.globalAlpha = 1 - k ** 3; write(p.text, p.x, y, p.px, p.colour, 'center', 800, '#17131bdd'); g.globalAlpha = 1; }
        for (let i = pops.length - 1; i >= 0; i--) if (clock - pops[i].t > (pops[i].long || 1.05)) pops.splice(i, 1);
        around(s, ui, after, looked, look, plan);
        tried = trying;
        return trying;
    }

    /** What a partner is going to do: their way as a dotted line in their colour, and on each mask a round sign of it, but not on the one whose buttons are up (`but`). */
    function intent(c, { i, from, steps }, but) {
        const colour = PEOPLE[i], on = new Map();
        let at = from;
        g.save(); g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = colour; g.setLineDash([1, 11]);
        for (const { to } of steps) if (to) { const [a, b] = onScreen(...at), [x, y] = onScreen(...to); g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); at = to; }
        g.restore();
        for (const o of steps) {
            if (!o.says || o.id === but) continue;
            const m = c.masks.find((q) => q.id === o.id) || o, [x, high, u] = onScreen(m.x, m.y, 1.12), r = Math.max(13, u * 0.15), wide = 2 * r + 3, row = on.get(o.id) || { k: 0 };
            // (Those on one mask stand in a row, where no tag is.)
            if (!row.k) { const n = steps.filter((q) => q.says && q.id === o.id).length; [row.x, row.y] = spot(x + u * 0.3 + (n - 1) * wide / 2, high, n * wide - 6, 2 * r - 4); row.x -= (n - 1) * wide / 2; }
            const y = row.y, X = row.x + row.k++ * wide;
            on.set(o.id, row);
            g.beginPath(); g.arc(X, y, r, 0, TAU); g.fillStyle = colour; g.fill(); g.lineWidth = 2; g.strokeStyle = '#1b1720'; g.stroke();
            mark(g, signOf(o.deed, o.turn, o.f).slice(1, -1), X, y, r * 0.72, '#1b1720');
        }
    }

    /** The courts of the run as gates, those of great masks with their faces; the one that is played now is ringed. */
    function courts(s) {
        let x = 38;
        for (let k = 1; k <= s.courts; k++) {
            const great = greatOf(k), r = great ? 15 : 12; g.globalAlpha = k < s.court ? 0.35 : k === s.court ? 1 : 0.7; mark(g, great ? FACES[great].slice(1, -1) : 'court', x, 34, r); g.globalAlpha = 1;
            if (k === s.court) { g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, 34, 20, 0, TAU); g.stroke(); }
            x += 46;
        }
        zone(16, 10, x - 30, 46, `Court ${s.court} of ${s.courts}. Every third has a great mask`);
        const w = write(`{bell}${s.bell}${s.bell >= TIRED ? '   {mask}\u22121{heart}' : s.bell > 1 ? `   ${TIRED}{to}{mask}\u22121{heart}` : ''}`, 24, 76, 20, SOFT, 'left', 700); zone(20, 62, w + 12, 28, s.bell >= TIRED ? 'The masks tire: a heart less at every bell' : `Bells in this court. From bell ${TIRED} the masks lose a heart at every bell`);
    }
    /** What those felled at one bell bring, as a ladder; `n` fall as things stand, `struck` of them by another mask. */
    function ladder(s, n, struck) {
        for (let k = 1; k <= 4; k++) {
            const y = 74 + (k - 1) * 27, now = k === n || (k === 4 && n > 4);
            if (now) { box(W - 146, y - 14, 132, 27, 9); g.fillStyle = '#ffe08a2e'; g.fill(); }
            g.globalAlpha = now ? 1 : 0.62; write(`{broken}${k === 4 && n > 4 ? n : k}`, W - 134, y, 18, TEXT, 'left', 700); write(String((k === 4 && n > 4 ? pays(n, 0) : pays(k, 0)) * s.worth), W - 24, y, 18, GOLD, 'right', now ? 800 : 650); g.globalAlpha = 1;
        }
        // (Beside what it has doubled already, not beside the points one has.)
        if (s.worth > 1) { write(`\u00d7${s.worth}`, W - 156, 128, 24, '#ffb867', 'right', 800, '#120e16d9'); g.lineWidth = 2; g.strokeStyle = '#ffb86799'; g.beginPath(); g.moveTo(W - 145, 62); g.lineTo(W - 150, 62); g.lineTo(W - 150, 194); g.lineTo(W - 145, 194); g.stroke(); zone(W - 200, 108, 48, 40, `Points count ${s.worth} times in this court`); }
        zone(W - 146, 58, 132, 108, 'Felled at one bell: together they bring far more');
        g.globalAlpha = struck ? 1 : 0.62; write('{hits}{broken}', W - 134, 182, 18, TEXT, 'left', 700); write(`+${(pays(0, 1)) * s.worth}`, W - 24, 182, 18, GOLD, 'right', 650); g.globalAlpha = 1; zone(W - 146, 168, 132, 27, 'More for each that another mask strikes down');
    }

    function around(s, ui, after, m, look, plan) {
        courts(s);
        { const w = write(`${s.points}`, W - 24, 34, 32, GOLD, 'right', 800); zone(W - 26 - w, 14, w + 8, 40, 'Points'); }
        if (after) {
            const n = after.court.fell, out = s.lamps.filter((l, i) => l.lit && !after.court.lamps[i].lit).length;
            outs = out;
            const great = s.great && !after.court.masks.some((o) => MASKS[o.kind].great) ? GREAT_PAYS : 0, stray = (s.strays - strays(after.court.masks)) * STRAY_PAYS, mates = s.players.filter((p) => p.on && p.computer);
            // (Whose deeds are in it: with nobody but oneself nothing is said of that.)
            const a = `{broken}${n}${n ? ` +${(pays(n, after.court.struck) + great) * s.worth + stray}` : ''}`, b = out ? `{out}${out}` : '{lantern}{ok}', who = mates.length && s.phase === PLAY ? s.players.filter((p) => p.on && (!p.computer || plan)).map((p) => `{p${p.i}}`).join('') : '', y = H - 98, all = `{bell}{to} ${who ? who + '   ' : ''}`;
            font(22, 750); const wide = measure(g, `${all}${a}     ${b}${after.log?.some((e) => e.what === 'shut') ? ' {shut}' : ''}`, 22) + 36; let x = W / 2 - wide / 2;
            box(x, y - 21, wide, 42, 12); g.fillStyle = '#120e16cc'; g.fill(); zone(x, y - 21, wide, 42, 'What the bell will bring: masks that fall, lanterns that go out'); x += 18;
            x += write(all, x, y + 1, 22, SOFT, 'left', 750); x += write(a + '     ', x, y + 1, 22, n ? GOLD : SOFT, 'left', 750); write(`${b}${after.log?.some((e) => e.what === 'shut') ? ' {shut}' : ''}`, x, y + 1, 22, out ? RED : '#9ad8a6', 'left', 750);
        }
        let y = 124;
        for (const p of s.players) {
            if (!p.on) continue;
            g.beginPath(); g.arc(36, y, 12, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill();
            { const w = write(`${p.i === ui.me ? 'You' : p.name}${p.computer ? ' {pc}' : ''}`, 58, y + 1, 18, TEXT, 'left', 700, '#120e16d9'), v = write(ROLE[p.role], 66 + w, y + 1, 19, '#e9d9a6', 'left', 700); zone(20, y - 16, 50 + w + v, 32, `${ROLES[p.role].name} ${ROLES[p.role].says}`); }
            const mate = plan && plan.mates.find((o) => o.i === p.i);
            if (ui.speaks(p.i)) { g.beginPath(); g.arc(36, y, 16, 0, TAU); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
            if (mate) { write(sentence(mate.steps), 58, y + 28, 20, PEOPLE[p.i], 'left', 700, '#120e16d9'); zone(54, y + 14, 150, 28, `What ${p.name} will do after you`); y += 68; continue; }
            const left = '{hand}'.repeat(Math.min(6, p.deeds)), did = s.phase === MATES && s.queue.some((o) => o.i === p.i) ? '{slow}' : p.done ? `{ok}${s.phase === PLAY ? left : ''}` : p.computer ? '{slow}' : s.phase === PLAY ? left : '';
            write(did, 58, y + 28, 17, p.done ? '#8f8796' : PEOPLE[p.i], 'left', 700, '#120e16d9'); if (did && !p.computer) zone(54, y + 14, 130, 28, p.done ? 'Has rung' : 'Deeds left before the bell');
            y += 68;
        }
        s.boons.forEach((b, k) => { const spent = b === 'shutters' && !s.shut, w = write(ui.boon(b) + (spent ? ', used' : ''), 24, y + 10 + k * 25, 16, spent ? SOFT : '#dcc8e8', 'left', 650, '#120e16d9'); zone(20, y - 2 + k * 25, w + 12, 25, ui.boon(b, true)); });
        // The other court, as far as one has come oneself.
        if (ui.they && !(look && m && m.stray)) {
            const { names, court, bell, over, then, mine, points, taken, sent, more } = ui.they, X = W - 24, card = taken.at(-1), last = sent.at(-1), low = then ? 100 : 0, THEIRS = '#9fd0ff', L = X - 200, row = (label, a, b, v) => { write(label, L, v, 17, SOFT, 'left'); write(String(a), X - 76, v, 19, THEIRS, 'right', 700); write(String(b), X, v, 19, b >= a ? '#9ad8a6' : RED, 'right', 700); };
            box(L - 16, 280, 230, (card ? 92 : 66) + low + (last ? 36 : 0), 12); g.fillStyle = '#120e16cc'; g.fill();
            write(names.join(', ') + (ui.they.computer ? ' {pc}' : ''), L, 302, 18, THEIRS, 'left', 700); write(String(points) + (over && more ? '+' : ''), X, 302, 20, GOLD, 'right', 800);
            write(over ? '{ok}' : `{court}${court}  {bell}${bell}`, L, 328, 16, TEXT, 'left', 650); zone(L - 16, 288, 230, 52, over ? 'At the end' : 'Where the other side is'); let v = 354;
            if (card) { write(`${ui.boon(card.boon)}${card.worth > 1 ? ` \u00d7${card.worth}` : ''}`, L, v, 15, '#dcc8e8', 'left'); zone(L - 16, v - 12, 230, 24, ui.boon(card.boon, true)); v += 26; }
            // (Both at the last bell that both have come to: whoever is only quicker is not ahead.)
            if (then) { const from = v; write(`{court}${mine.court}  {bell}${mine.bell}`, L, v + 6, 15, SOFT, 'left'); font(14, 600); write('they', X - 76, v + 6, 14, THEIRS, 'right'); write('you', X, v + 6, 14, SOFT, 'right'); row('points', then.points, mine.points, v + 34); row('{lantern}', then.lit, mine.lit, v + 62); zone(L - 16, from - 8, 230, 84, 'Both sides after the same bell'); v += 100; }
            if (last) { write(`${FACES[last.kind]}{to} ${fate(last)}`, L, v, 17, GOLD, 'left', 650); zone(L - 16, v - 14, 230, 28, `Your ${MASKS[last.kind].name} that ran there`); }
        }
        const x = W - 262;
        if (look && m) {
            const k = s.masks.filter((o) => o.kind !== DRUM).findIndex((o) => o.id === look.id);
            // (One from the other court has a line more; the sums of that court then give way.)
            // (As tall as what is in it: the pattern of the great ones is larger.)
            const told = m.stray ? `{court}{to} +${STRAY_PAYS}` : TELLS[m.kind], deep = m.kind === TIDE ? 76 : m.kind === WHEEL ? 105 : 63;
            box(x - 16, 58, 264, 62 + deep + (told ? 28 : 0), 12); g.fillStyle = '#120e16dd'; g.fill();
            write(`${FACES[m.kind]} ${MASKS[m.kind].name}`, x, 82, 22, TEXT, 'left', 750); write(`${m.hp}/${m.most}{heart}`, x + 232, 82, 18, '#ffb3a6', 'right', 700);
            const { h } = pattern(g, m.kind, x, 104, m.kind === TIDE ? 17 : 21);
            // (How hard it strikes, and when.)
            if (k >= 0) { const X = x + 232, v = m.kind === TIDE ? 104 + h + 24 : 124; write(`{hits}\u2212${hurtOf(s, look)}{heart}`, X, v, 18, '#ffb3a6', 'right', 700); write(`{bell}${k + 1}/${s.masks.filter((o) => o.kind !== DRUM).length}`, m.kind === TIDE ? x : X, m.kind === TIDE ? v : 154, 18, '#efe6d2', m.kind === TIDE ? 'left' : 'right', 700); }
            if (told) write(told, x, 122 + deep, 15, m.stray ? GOLD : SOFT, 'left', 600);
            return;
        }
        { const n = after ? after.court.fell : 0; ladder(s, n, after ? after.court.struck : 0); }
        const next = (t, says) => { const w = write(t, W - 24, 222, 20, '#e9d9a6', 'right', 700, '#120e16d9'); zone(W - 30 - w, 206, w + 12, 32, says); };
        if (!s.reserve.length && !s.masks.length) return;
        if (s.great && s.masks.some((m) => MASKS[m.kind].great)) next(`${FACES[s.great]}{broken} +${GREAT_PAYS * s.worth}`, 'It calls more as long as it stands. When it falls the others run');
        else if (!s.reserve.length && s.masks.length && s.masks.length <= runners(s) + 1 && !s.great) next(s.masks.length <= runners(s) ? `{bell}{to}${'{run}'.repeat(s.masks.length)}{to}{court}{ok}` : `{broken}{to}${'{run}'.repeat(runners(s))}{to}{court}{ok}`, s.masks.length <= runners(s) ? 'What is left runs away at the bell, and the court is won' : 'Fell one, and what is left runs away: the court is won');
        else if (s.reserve.length) next(`+${s.reserve.length} {mask}`, 'Masks still to come');
    }

    /** After a run: everybody among the lanterns, under each what they did best, and if it was won the bell rings and the great masks stand there as trophies. */
    function ended(s, me, dt) {
        const n = s.players.filter((p) => p.on), best = feats(s.players);
        if (!left) { left = { rung: -9, masks: s.won ? [3, 6, 9].filter((k) => k <= s.courts).map((k, i) => ({ id: -k, kind: greatOf(k), x: [5, 7, 8][i], y: [1, 1, 2][i], face: 2, hp: 1, most: 1 })) : s.masks.filter((m) => !STAND.some(([x, y]) => x === m.x && y === m.y)) }; buttons.length = pops.length = 0; }
        if (s.won && clock - left.rung > 4) { left.rung = clock; stage.happen({ what: 'bell' }); }
        const c = { ...s, masks: left.masks, players: s.players.map((p) => { if (!p.on) return p; const [x, y] = STAND[n.indexOf(p)]; return { ...p, x, y }; }) };
        stage.show(c, dt, { light: () => OFF, falls: new Set(), chosen: -1, reeling: [] });
        if (s.won) for (const m of left.masks) { const [X, Y] = onScreen(m.x, m.y + 0.62); plate(`${MASKS[m.kind].name} {broken}`, X, Y, 17, '#e9d9a6'); }
        for (const p of n) { const [x, y] = stage.personAt(p.i), [X, Y] = onScreen(x, y + 0.5); plate(p.i === me ? 'You' : p.name, X, Y, 19, PEOPLE[p.i]); plate(best.get(p.i), X, Y + 34, 18, TEXT); }
    }
    /** The court without a word on it, behind the first page. */
    function still(s) { g.clearRect(0, 0, W, H); zones.length = 0; stage.show(s, 1 / 60, { light: () => OFF, falls: new Set(), chosen: -1, reeling: [] }); }

    /**
     * The mask or square under a point: a mask is meant by its name and by its whole
     * figure too, not only by its stone. (Of a stone behind it both sides can be seen.)
     */
    function squareAt(x, y, s) {
        const tag = tags.find((o) => Math.abs(x - o.x) < o.wide / 2 && Math.abs(y - o.y) < o.high / 2);
        if (tag) return tag.square;
        const [a, b] = onGround(x, y).map(Math.round), stone = a >= 0 && b >= 0 && a < WIDE && b < DEEP ? b * WIDE + a : -1;
        if (s) for (const m of [...s.masks].sort((p, q) => q.y - p.y)) {
            const [mx, my, u] = onScreen(m.x, m.y, 0.55);
            if (Math.abs(x - mx) < u * (m.kind === TIDE ? 0.6 : 0.33) && Math.abs(y - my) < u * 0.5) return m.y * WIDE + m.x;
        }
        return stone;
    }
    /** Another run; what happened up to `upto` is no news to whoever has just come. */
    function fresh(upto = 0) { seen = upto; pops.length = 0; stage.fresh(); }
    size();
    return { draw, still, trying: () => tried, outs: () => outs, size, fresh, squareAt, stage, /** What the sign at (x, y) means, or ''. */ saysAt: (x, y) => (buttons.some((b) => Math.hypot(b.x - x, b.y - y) < b.r + 8) ? '' : zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)?.says) || '', /** The masks that strike the lantern under the pointer. */ aims: () => aims, centre: (x, y) => onScreen(x, y, 0.1), /** What somebody asks for, where its sign stands. */ askAt: (x, y) => asked.find((o) => Math.hypot(x - o.x, y - o.y) < o.r) || null, buttonAt: (x, y) => buttons.find((b) => Math.hypot(x - b.x, y - b.y) < b.r) || null, buttons: () => buttons };
}
