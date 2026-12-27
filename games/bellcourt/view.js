// view.js — what is written over the court (stage.js): who a mask is, its hearts and
// its turn, what one can do to it, what the bell will bring. It also says how the
// stones are lit: red where a strike falls, pale where one can walk.
import { WIDE, DEEP, DX, DY, MASKS, ROLES, PUSH, TURN, SWAP, PULL, DRUM, TIDE, copy, ring, strikes, reach, act, walk, approach, whyNot, free, playerAt, maskAt, hurtOf } from "./court.js";
import { PLAY, MATES, OVER, TIRED, runners, strays, greatOf, pays, GREAT_PAYS, STRAY_PAYS } from "./rules.js";
import { lookahead, sentence, fate } from "./intent.js";
import { createStage, onScreen, onGround } from "./stage.js";
/** So many frames the court is still seen after the last bell, before the last page. */
export const LINGER = 100;

export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#f3ede0', SOFT = '#cdc6d3', RED = '#ff6a55', MINT = '#7fe0c0', FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI;
const NTH = ['1st', '2nd', '3rd'], nth = (k) => NTH[k] || `${k + 1}th`;
const WAYS = ['up', 'to the right', 'down', 'to the left'], OFF = [0, 0, 0, 0];
/** The deeds as buttons about a mask: where (in squares from it), what is on them, and what they are called. */
const DEEDS = [
    ...[0, 1, 2, 3].map((f) => ({ deed: PUSH, turn: 1, f, dx: DX[f] * 0.86, dy: f === 2 ? 1.12 : DY[f] * 0.92, name: `Push it ${WAYS[f]}` })),
    { deed: TURN, turn: 3, f: -1, dx: -0.74, dy: -0.74, sign: '\u21BA', name: 'Turn it left' }, { deed: TURN, turn: 1, f: -1, dx: 0.74, dy: -0.74, sign: '\u21BB', name: 'Turn it right' },
    { deed: TURN, turn: 2, f: -1, dx: -0.74, dy: 0.74, sign: '180\u00b0', name: 'Turn it round' }, { deed: SWAP, turn: 1, f: -1, dx: 0.74, dy: 0.74, sign: 'Swap', name: 'Change places with it' },
    { deed: PULL, turn: 1, f: -1, dx: 0, dy: 1.75, sign: 'Call', name: 'Call it a square closer' },
];

/** Where people stand after a run: right of the page with the sums. */
const STAND = [[4, 3], [6, 3], [8, 3], [5, 5]];
/** By seat, what each did best in a run; as long as there is something else, nobody is told the same as another. */
export function feats(players) {
    const left = players.filter((p) => p.on), out = new Map();
    for (const [of, least, say] of [[(d) => d.felled, 2, (n) => `felled ${n} by hand`], [(d) => (d.reeled ? 0 : 1), 1, () => 'never struck'], [(d) => d.deeds, 1, (n) => `did ${n} deeds`]]) {
        const p = left.reduce((a, o) => (!a || of(o.did) > of(a.did) ? o : a), null);
        if (p && of(p.did) >= least) { out.set(p.i, say(of(p.did))); left.splice(left.indexOf(p), 1); }
    }
    for (const p of left) out.set(p.i, p.did.felled ? `felled ${p.did.felled} by hand` : `did ${p.did.deeds} ${p.did.deeds === 1 ? 'deed' : 'deeds'}`);
    return out;
}

export async function createView(canvas, under) {
    const g = canvas.getContext('2d'), stage = await createStage(under);
    if (!stage) return null;
    let W = 0, H = 0, clock = 0, seen = 0, then = 0, /* What stands in the court once a run is over. */ left = null;
    const pops = [], buttons = [], asked = [], tags = [], ahead = lookahead();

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
    const write = (s, x, y, px, colour = TEXT, align = 'center', weight = 600) => { font(px, weight); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = colour; g.fillText(s, x, y); };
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
    /** Words on a dark plate, so that they can be read over anything. */
    const plate = (s, x, y, px, colour = TEXT, weight = 700) => { font(px, weight); const w = g.measureText(s).width + px; [x, y] = spot(x, y, w, px * 1.75); box(x - w / 2, y - px * 0.85, w, px * 1.7, px * 0.5); g.fillStyle = '#120e16d0'; g.fill(); write(s, x, y + 1, px, colour, 'center', weight); };
    /** (With a dark rim, for it may stand over anything.) */
    function rim(s, x, y, px, colour) { font(px, 600); g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#120e16d9'; g.strokeText(s, x, y); g.fillStyle = colour; g.fillText(s, x, y); }
    function lines(s, x, y, px, wide, colour) { let line = ''; font(px, 500); for (const w of s.split(' ')) { if (line && g.measureText(line + ' ' + w).width > wide) { rim(line, x, y, px, colour); y += px * 1.35; line = w; font(px, 500); } else line = line ? line + ' ' + w : w; } rim(line, x, y, px, colour); return y + px * 1.35; }

    /** What has happened since the last picture. */
    function take(s) {
        for (const e of s.events) {
            if (e.id <= seen) continue;
            seen = e.id;
            stage.happen(e);
            const pop = (text, colour, px = 24, up = 1.2) => { const [x, y] = onScreen(e.x, e.y, up); pops.push({ x, y, text, colour, px, t: clock }); };
            if (e.what === 'hurt') pop('\u2212' + e.n, '#ffd0c4', 30);
            if (e.what === 'rears') pop('rears up!', '#ffe08a', 34, 1.9);
            if (e.what === 'holds') pop('no more before the bell', '#e9d9a6', 20, 1.6);
            if (e.what === 'fell') pop('falls', '#ffe08a', 26, 1.7);
            if (e.what === 'shut') pop('the shutters hold', '#ffe08a', 22, 1.5);
            if (e.what === 'out') pop('a lantern is out', '#ff9a8a', 22, 1.5);
            if (e.what === 'reel') pop('reels', '#ff9a8a', 22);
            if (e.what === 'flees') pop((e.all ? 'the others run' : 'the last one runs') + (e.over ? e.all ? ', one of them to the other court' : ' to the other court' : ''), '#ffe08a', 26);
            if (e.what === 'sum') for (let i = pops.length; i--;) if (pops[i].long) pops.splice(i, 1);
            if (e.what === 'sum') pops.push({ x: W / 2, y: H * 0.42, text: e.great ? `${MASKS[e.great].name} is down: +${e.got}` : e.n > 1 ? `${e.n} at one bell: +${e.got}` : `+${e.got}`, colour: '#ffe08a', px: 30 + 8 * Math.min(5, e.n), t: clock, long: 1.7 });
        }
    }

    /** The name, turn and hearts of a mask, at its feet. */
    function label(m, k, how) {
        const at = stage.maskAt(m.id); if (!at) return;
        const [mid, low, u] = onScreen(at[0], at[1] + 0.42, 0), px = Math.max(12, Math.round(u * 0.135)), name = MASKS[m.kind].name.replace('The ', '') + (m.stray ? `  +${STRAY_PAYS}` : ''), dot = Math.min(px * 0.66, u * 0.8 / m.most);
        font(px, 700);
        const wide = Math.max(g.measureText(name).width + (m.kind === DRUM ? 0 : px * 1.6), dot * m.most) + px, high = px * 2.35, [x, y] = spot(mid, low, wide, high);
        tags.push({ x, y, wide, high, square: m.y * WIDE + m.x });
        box(x - wide / 2, y - high / 2, wide, high, px * 0.45); g.fillStyle = how.chosen ? '#40364cf0' : '#120e16cc'; g.fill();
        if (how.chosen) { g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
        const left = x - wide / 2 + px * 0.5;
        if (m.kind !== DRUM) { g.beginPath(); g.arc(left + px * 0.6, y - px * 0.5, px * 0.66, 0, TAU); g.fillStyle = '#efe6d2'; g.fill(); write(String(k + 1), left + px * 0.6, y - px * 0.46, px * 0.95, '#1b1720', 'center', 800); }
        write(name, m.kind === DRUM ? x : left + px * 1.6, y - px * 0.48, px, m.stray ? '#ffe08a' : TEXT, m.kind === DRUM ? 'center' : 'left', 700);
        // (More hearts than can be told apart are a number.)
        if (m.most > 6) { const left = m.hp - (how.falls ? m.hp : how.lose || 0); write(left < m.hp ? `${m.hp} \u2192 ${left}\u2665` : `${m.hp}\u2665`, x, y + px * 0.55, px * 1.05, '#ff9d8b', 'center', 800); } else for (let i = 0; i < m.most; i++) { g.beginPath(); g.arc(x + (i - (m.most - 1) / 2) * dot, y + px * 0.6, dot * 0.36, 0, TAU); g.fillStyle = i < m.hp - (how.lose || 0) && !how.falls ? '#ff9d8b' : i < m.hp ? '#ffffff' : '#4a434f'; g.fill(); }
        const [hx, hy] = onScreen(at[0], at[1], 1.55);
        // (Under the buttons about it there is no room; the line at the bottom has said it.)
        if (how.runs && !how.chosen) plate(how.runs, x, y + high * 0.9, px, '#ffe08a');
        else if (!how.chosen) for (const { i, name } of how.takers) plate(i === how.me ? 'You take it' : `${name} takes it`, x, y + high * 0.9, px, PEOPLE[i]);
        if (how.falls) plate('falls', hx, hy, 17, '#ffe08a'); else if (how.lose) plate('\u2212' + how.lose, hx, hy, 17, '#fff');
    }

    function arrow(x, y, f, r, colour) { g.save(); g.translate(x, y); g.rotate(f * TAU / 4); g.beginPath(); for (const [a, b] of [[0, -0.62], [0.5, -0.05], [0.18, -0.05], [0.18, 0.55], [-0.18, 0.55], [-0.18, -0.05], [-0.5, -0.05]]) g.lineTo(a * r, b * r); g.closePath(); g.fillStyle = colour; g.fill(); g.restore(); }
    /** What can be done to mask m, as buttons about it; whoever stands too far walks there first. */
    function wheel(s, me, m, ui) {
        const old = buttons.length ? buttons.slice() : null;
        buttons.length = 0;
        for (const d of DEEDS) {
            if (d.deed === PULL && me.role !== 3) continue;
            const to = me.done ? null : approach(s, me, d.deed, m, d.f), [x, low, u] = onScreen(m.x + d.dx, m.y + d.dy, 0.35), r = Math.max(21, u * 0.235), y = Math.min(low, H - 114 - r);
            // (Right after a deed the pointer still lies on its button: what a second one would do is shown once it moves.)
            buttons.push({ ...d, id: m.id, x, y, r: r + 3, ok: !!to, to, both: d.deed === PUSH && !!maskAt(s, m.x + DX[d.f], m.y + DY[d.f]), why: to ? '' : me.done ? 'you have rung already' : whyNot(s, me, d.deed, m, d.f), bumps: d.deed === PUSH && !free(s, m.x + DX[d.f], m.y + DY[d.f]) && !playerAt(s, m.x + DX[d.f], m.y + DY[d.f]), over: !ui.still && Math.hypot(ui.x - x, ui.y - y) < r + 3 });
            { const b = buttons.at(-1); b.again = b.bumps && !b.both && !!m.bumped; b.reared = b.bumps && !!m.rears && m.hp === m.rears; }
        }
        return old;
    }
    function drawWheel(ui, heavy) {
        for (const b of buttons) {
            // (Marked: what the hint would do, and what somebody else asks for.)
            const is = (o) => o.id === b.id && o.deed === b.deed && (b.deed === PUSH ? o.f === b.f : b.deed !== TURN || o.turn === b.turn), told = (ui.hint && is(ui.hint)) || ui.asks.some((o) => o.by !== ui.me && is(o)), r = (b.r - 3) * (b.ok || b.over ? 1 : 0.55), ink = b.ok ? '#2a2110' : '#7d7584';
            g.beginPath(); g.arc(b.x, b.y, r, 0, TAU); g.fillStyle = !b.ok ? '#2c2731d8' : b.over ? '#fff6dc' : '#ecdca9'; g.fill(); g.lineWidth = told ? 5 : 2; g.strokeStyle = told ? MINT : '#1b1720'; g.stroke();
            if (b.deed === PUSH) arrow(b.x, b.y, b.f, r, ink); else write(b.sign, b.x, b.y + 1, b.sign.length > 1 ? r * 0.58 : r * 1.25, ink, 'center', 750);
            // (How many steps it takes to get there.)
            if (b.ok && b.to.steps) { const X = b.x + r * 0.78, Y = b.y - r * 0.78; g.beginPath(); g.arc(X, Y, 11, 0, TAU); g.fillStyle = '#1b1720'; g.fill(); write(String(b.to.steps), X, Y + 1, 14, '#ffe9b0', 'center', 750); }
        }
        const b = buttons.find((o) => o.over);
        // (What it does is written under them, or over them where there is no room below.)
        if (b) { const under = Math.max(...buttons.map((o) => o.y)) + b.r + 18, low = under < H - 150 ? under : Math.min(...buttons.map((o) => o.y)) - b.r - 18; plate(b.name + (!b.ok ? ': ' + b.why : (b.to.steps ? `, after ${b.to.steps} ${b.to.steps === 1 ? 'step' : 'steps'}` : '') + (b.reared ? '. It has reared up: nothing hurts it before the next bell' : b.bumps ? (b.again ? ', against something: that has hurt it already at this bell' : `, against something: ${b.both ? 'both lose' : 'it loses'} ${heavy ? 'two hearts' : 'a heart'}`) : '')), Math.max(320, Math.min(W - 320, b.x)), low, 17, b.ok ? TEXT : '#ffb3a6'); }
    }

    /** One picture. `ui`: { me, x, y, square, chosen, hint, boon }. */
    function draw(s, ui) {
        const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, (now - (then || now - 16)) / 1000));
        then = now; clock += dt;
        take(s);
        g.clearRect(0, 0, W, H); taken.length = tags.length = 0;
        if (s.phase === OVER && s.t > LINGER) { ended(s, ui.me, dt); return; }
        left = null;
        // (What the bell brings stands there: no tag slides under it.)
        taken.push({ x: W / 2, y: H - 92, w: 700, h: 40 }, { x: W / 2, y: H - 47, w: 600, h: 62 });
        if (ui.says) taken.push({ x: W / 2, y: H - 131, w: 560, h: 26 });
        const me = s.players[ui.me] || { on: false }, play = s.phase === PLAY && me.on, chosen = play && s.masks.find((m) => m.id === ui.chosen);
        // Over a button the court is shown as it would be after that deed.
        let c = s, trying = null;
        if (chosen) {
            wheel(s, me, chosen, ui);
            const b = buttons.find((o) => o.over && o.ok);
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

        for (const n of s.coming) { const [x, y, u] = onScreen(n.x, n.y); const [ax, ay] = onScreen(n.x - 0.4, n.y - 0.4), [bx, by] = onScreen(n.x + 0.4, n.y - 0.4), [dx, dy] = onScreen(n.x + 0.4, n.y + 0.4), [ex, ey] = onScreen(n.x - 0.4, n.y + 0.4); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(dx, dy); g.lineTo(ex, ey); g.closePath(); g.setLineDash([7, 6]); g.lineWidth = 2; g.strokeStyle = n.stray ? '#ffe08a' : '#d3b9e2'; g.stroke(); g.setLineDash([]); write(MASKS[n.kind].name.replace('The ', ''), x, y - u * 0.07, u * 0.17, n.stray ? '#ffe08a' : '#e4d3ee', 'center', 700); write(n.stray ? `comes: +${STRAY_PAYS}` : 'comes', x, y + u * 0.13, u * 0.14, n.stray ? '#ffe08a' : '#c3b2cd'); taken.push({ x, y: y + u * 0.03, w: u * 0.6, h: u * 0.36 }); }
        // (Nor on one of the buttons, which would hide it.)
        for (const o of buttons) taken.push({ x: o.x, y: o.y, w: o.r * 2, h: o.r * 2 });
        // (No tag on a face: that of whoever stands behind gives way.)
        for (const o of [...c.masks, ...c.players.filter((p) => p.on)]) { const [x, y, u] = onScreen(o.x, o.y, 1.02); taken.push({ x, y, w: u * 0.4, h: u * 0.36 }); }
        if (lamp) { const [x, y] = onScreen(lamp.x, lamp.y, 1.9), names = after_.map(([m, k]) => `${MASKS[m.kind].name.replace('The ', '')} ${k + 1}`); plate(names.length ? `${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' : ''}${names.at(-1)} ${names.length > 1 ? 'strike' : 'strikes'} here` : 'Nobody strikes here as they stand', x, y, 16, names.length ? '#ff9a8a' : '#9ad8a6'); }
        if (after) s.lamps.forEach((l, i) => { if (l.lit && !after.court.lamps[i].lit) { const [x, y] = onScreen(l.x, l.y, 1.45); plate('goes out', x, y, 16, '#ff9a8a'); } });
        if (quiet) c.masks.forEach((m, k) => { const o = after.court.masks.find((q) => q.id === m.id); label(m, k, { runs: s.send === m.id && ui.they ? `runs to ${ui.they.names[0]} after the bell` : '', me: ui.me, worth: s.worth, takers: play ? s.players.filter((p) => p.on && s.takes[p.i] === m.id) : [], chosen: chosen && chosen.id === m.id, falls: !o, lose: o ? m.hp - o.hp : 0 }); });
        for (const p of c.players) if (p.on) {
            const at = stage.personAt(p.i), [x, y, u] = onScreen(at[0], at[1] + 0.44), mine = p.i === ui.me, o = s.players[p.i];
            // (While the buttons stand about a mask one's own tags stay out from under them.)
            if (!mine || !chosen) plate(mine ? 'You' : o.name, x, y, Math.max(12, u * 0.14), PEOPLE[p.i]);
            else if (trying && (me.x !== p.x || me.y !== p.y)) { const [hx, hy] = onScreen(at[0], at[1], 1.5); plate('You, if you click', hx, hy, 15, PEOPLE[p.i]); }
            if (after && after.court.players[p.i].reels) { const [hx, hy] = onScreen(at[0], at[1], 1.5); plate(s.boons.includes('feet') ? 'will be struck' : 'will be struck: a deed less', hx, hy, 15, '#ff9a8a'); }
            if (mine && play && !me.done && !chosen) plate(`${p.steps} ${p.steps === 1 ? 'step' : 'steps'}, ${p.deeds} ${p.deeds === 1 ? 'deed' : 'deeds'}`, x, y + u * 0.24, Math.max(12, u * 0.13), p.deeds ? TEXT : SOFT, 600);
        }
        if (plan) for (const mate of plan.mates) intent(c, mate, chosen ? chosen.id : -1);
        // Where somebody points, and what they have said.
        // (What somebody asks others to do to a mask. While one's own buttons stand about it, that button is marked instead.)
        asked.length = 0;
        if (play) for (const [id, { by, deed, at }] of ui.lately) {
            const m = c.masks.find((o) => o.id === id); if (!m || now - at > 9000) continue;
            const [x, y] = onScreen(m.x, m.y, chosen && chosen.id === id ? 2.5 : 1.5); plate(`${['pushed', 'turned', 'swapped', 'called'][deed]} by ${s.players[by].name}`, x, y, 16, PEOPLE[by]);
        }
        if (play) ui.asks.forEach(({ by, id, deed, turn, f }) => {
            const m = c.masks.find((o) => o.id === id), d = DEEDS.find((o) => o.deed === deed && (deed === PUSH ? o.f === f : o.turn === turn)); if (!m || !d || (chosen && chosen.id === id)) return;
            const [mid, high, u] = onScreen(m.x + 0.36, m.y, chosen && chosen.id === id ? 2.3 : 1.25), r = Math.max(16, u * 0.19) * (1 + 0.06 * Math.sin(now / 160)), [x, y] = spot(mid, high, r * 2, r * 2);
            asked.push({ x, y, r: r + 6, by, id, deed, turn, f });
            g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = PEOPLE[by]; g.fill(); g.lineWidth = 3; g.strokeStyle = '#1b1720'; g.stroke();
            if (deed === PUSH) arrow(x, y, f, r * 0.95, '#1b1720'); else write(d.sign, x, y + 1, d.sign.length > 1 ? r * 0.6 : r * 1.3, '#1b1720', 'center', 800);
            // (With nobody but partners one reads whether one of them will do it.)
            const no = by === ui.me && plan && plan.mates.length && !s.players.some((p) => p.on && p !== me && !p.computer) && !plan.mates.some((o) => o.steps.some((q) => q.says && q.id === id));
            plate(`${by === ui.me ? 'You' : s.players[by].name}: ${d.name[0].toLowerCase() + d.name.slice(1)}?${no ? ' None of them will' : ''}`, x, y - r - 16, 17, PEOPLE[by]);
        });
        for (const { by, square, at } of ui.points) {
            const t = (now - at) / 1000 - 4; if (t > 5 || !s.players[by]?.on) continue;
            const x = square % WIDE, y = (square - x) / WIDE, beat = 0.5 - 0.06 * Math.sin(t * 6), corner = [[-beat, -beat], [beat, -beat], [beat, beat], [-beat, beat]].map(([a, b]) => onScreen(x + a, y + b));
            g.globalAlpha = Math.min(1, (5 - t) * 2); g.beginPath(); for (const [a, b] of corner) g.lineTo(a, b); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = PEOPLE[by]; g.stroke();
            const [a, b] = onScreen(x, y, [...c.masks, ...c.lamps, ...c.players.filter((p) => p.on)].some((o) => o.x === x && o.y === y) ? 1.8 : 0); plate(by === ui.me ? 'You point here' : s.players[by].name + ': here', a, b, 17, PEOPLE[by]); g.globalAlpha = 1;
        }
        for (const p of c.players) if (p.on && ui.word(p.i)) { const [a, b] = onScreen(p.x, p.y, 1.75); plate(ui.word(p.i), a, b, 20, PEOPLE[p.i], 800); }
        if (chosen) drawWheel(ui, s.boons.includes('heavy'));
        // (Nothing goes on flying behind the page a run ends with.)
        if (s.phase === OVER) pops.length = 0;
        for (const p of pops) { const long = p.long || 1.05, k = (clock - p.t) / long; if (k >= 1) continue; const y = p.y - 40 * k; g.globalAlpha = 1 - k ** 3; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = '#17131bdd'; font(p.px, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText(p.text, p.x, y); write(p.text, p.x, y, p.px, p.colour, 'center', 800); g.globalAlpha = 1; }
        for (let i = pops.length - 1; i >= 0; i--) if (clock - pops[i].t > (pops[i].long || 1.05)) pops.splice(i, 1);
        around(s, ui, after, looked, look, plan);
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
            if (o.deed === PUSH) arrow(X, y, o.f, r * 0.95, '#1b1720'); else write(o.deed === TURN ? ['', '\u21BB', '180\u00b0', '\u21BA'][o.turn] : o.deed === SWAP ? '\u21C4' : '\u21E3', X, y + 1, o.deed === TURN && o.turn === 2 ? r * 0.8 : r * 1.4, '#1b1720', 'center', 800);
        }
    }

    function around(s, ui, after, m, look, plan) {
        write(`Court ${s.court} of ${s.courts}`, 24, 34, 24, TEXT, 'left', 750);
        write(`Bell ${s.bell}${s.bell >= TIRED ? ': the masks tire, each loses a heart' : ''}`, 24, 63, 16, SOFT, 'left');
        write(String(s.points), W - 24, 34, 28, '#ffe08a', 'right', 800);
        write(s.worth > 1 ? `points, here times ${s.worth}` : 'points', W - 24, 63, 15, SOFT, 'right');
        if (after) {
            const n = after.court.fell, out = s.lamps.filter((l, i) => l.lit && !after.court.lamps[i].lit).length;
            const great = s.great && !after.court.masks.some((o) => MASKS[o.kind].great) ? GREAT_PAYS : 0, stray = (s.strays - strays(after.court.masks)) * STRAY_PAYS, mates = s.players.filter((p) => p.on && p.computer).map((p) => p.name);
            const a = n ? `${n} ${n === 1 ? 'falls' : 'fall'}: +${(pays(n, after.court.struck) + great) * s.worth + stray}` : 'Nobody falls', b = out ? `${out} ${out === 1 ? 'lantern goes' : 'lanterns go'} out${after.log?.some((e) => e.what === 'shut') ? ', one is shut' : ''}` : 'All lanterns hold', y = H - 92;
            if (mates.length && s.phase === PLAY) { const w = plan ? `With ${mates.slice(0, -1).join(', ')}${mates.length > 1 ? ' and ' : ''}${mates.at(-1)}` : 'You alone'; font(16, 600); const wide = g.measureText(w).width; box(W / 2 - 245 - wide, y - 19, wide + 24, 38, 11); g.fillStyle = '#120e16cc'; g.fill(); write(w, W / 2 - 233, y + 1, 16, plan ? '#e9d9a6' : SOFT, 'right'); }
            box(W / 2 - 215, y - 19, 430, 38, 11); g.fillStyle = '#120e16cc'; g.fill();
            write(a, W / 2 - 14, y + 1, 19, n ? '#ffe08a' : SOFT, 'right', 750); write(b, W / 2 + 14, y + 1, 19, out ? '#ff9a8a' : '#9ad8a6', 'left', 750);
        }
        let y = 116;
        for (const p of s.players) {
            if (!p.on) continue;
            g.beginPath(); g.arc(36, y, 12, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill();
            write(p.i === ui.me ? 'You' : p.name, 58, y + 1, 18, TEXT, 'left', 700);
            write(ROLES[p.role].name + (p.computer ? ', the computer' : ''), 58, y + 24, 15, '#e9d9a6', 'left');
            const mate = plan && plan.mates.find((o) => o.i === p.i);
            if (ui.speaks(p.i)) { g.beginPath(); g.arc(36, y, 16, 0, TAU); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
            if (mate) { y = lines('Will ' + sentence(mate.steps), 58, y + 45, 15, 178, PEOPLE[p.i]) + 28; continue; }
            const did = s.phase === MATES && s.queue.some((o) => o.i === p.i) ? 'at it' : p.done ? (p.deeds && s.phase === PLAY ? `done, with ${p.deeds} ${p.deeds === 1 ? 'deed' : 'deeds'} left` : 'done') : p.computer ? 'goes after you' : s.phase === PLAY ? `${p.deeds} ${p.deeds === 1 ? 'deed' : 'deeds'} left` : '';
            write(did, 58, y + 45, 15, p.done ? '#9ad8a6' : SOFT, 'left');
            y += 82;
        }
        if (s.boons.length) { write('This run', 24, y + 6, 15, SOFT, 'left'); s.boons.forEach((b, k) => { const spent = b === 'shutters' && !s.shut; write(ui.boon(b) + (spent ? ', used here' : ''), 24, y + 31 + k * 23, 16, spent ? SOFT : '#dcc8e8', 'left'); if (!ui.still && ui.x < 210 && Math.abs(ui.y - (y + 31 + k * 23)) < 12) { const w = ui.boon(b, true); g.font = `600 16px ${FONT}`; plate(w, 216 + g.measureText(w).width / 2 + 8, y + 31 + k * 23, 16, TEXT, 600); } }); }
        // The other court, as far as one has come oneself.
        if (ui.they && !(look && m && m.stray)) {
            const { names, court, bell, over, then, mine, points, taken, sent, more } = ui.they, X = W - 24, card = taken.at(-1), last = sent.at(-1), low = then ? 128 : 0, THEIRS = '#9fd0ff', row = (label, a, b, v) => { write(label, X - 130, v, 15, SOFT, 'right'); write(String(a), X - 64, v, 19, THEIRS, 'right', 700); write(String(b), X, v, 19, b >= a ? '#9ad8a6' : '#ff9a8a', 'right', 700); };
            box(X - 288, 270, 302, 100 + low + (last ? 52 : 0), 12); g.fillStyle = '#120e16cc'; g.fill();
            write(names.join(' and ') + (ui.they.computer ? ', the computer' : ''), X, 294, 18, THEIRS, 'right', 700); write(over ? more ? `at the end: ${points}, and what runs here may add` : `at the end, with ${points}` : `court ${court}, bell ${bell}: ${points} points`, X, 320, 16, TEXT, 'right', 600);
            write(card ? `took ${ui.boon(card.boon)}${card.worth > 1 ? `, points times ${card.worth}` : ''}` : 'no door yet', X, 346, 15, SOFT, 'right');
            // (Both at the last bell that both have come to: whoever is only quicker is not ahead.)
            if (then) { write(`Both after court ${mine.court}, bell ${mine.bell}`, X, 384, 14, SOFT, 'right'); write('they', X - 64, 408, 14, SOFT, 'right'); write('you', X, 408, 14, SOFT, 'right'); row('points', then.points, mine.points, 434); row('lanterns', then.lit, mine.lit, 462); }
            if (last) { write(`Your ${MASKS[last.kind].name} that ran there`, X, 384 + low, 15, '#ffe08a', 'right', 650); write(fate(last), X, 407 + low, 15, SOFT, 'right'); }
        }
        const x = W - 262;
        y = 116;
        if (look && m) {
            const k = s.masks.filter((o) => o.kind !== DRUM).findIndex((o) => o.id === look.id);
            // (One from the other court has a line more; the sums of that court then give way.)
            box(x - 16, y - 24, 264, m.stray ? 190 : 164, 12); g.fillStyle = '#120e16cc'; g.fill();
            write(MASKS[m.kind].name, x, y, 23, TEXT, 'left', 750); write(`${m.hp} of ${m.most} hearts`, x + 232, y, 16, '#ff9d8b', 'right', 650);
            if (m.stray) write(`From the other court: +${STRAY_PAYS}`, x, 252, 17, '#ffe08a', 'left', 650);
            y = lines(MASKS[m.kind].says[0].toUpperCase() + MASKS[m.kind].says.slice(1), x, y + 31, 17, 236, TEXT);
            if (k >= 0) { write(`Takes ${hurtOf(s, look)} ${hurtOf(s, look) === 1 ? 'heart' : 'hearts'}`, x, y + 6, 17, '#ff9d8b', 'left', 650); write(`Strikes ${nth(k)} of ${s.masks.filter((o) => o.kind !== DRUM).length}`, x, y + 31, 17, '#efe6d2', 'left', 650); }
        } else if (!s.reserve.length && !s.masks.length) return;
        else if (s.great && s.masks.some((m) => MASKS[m.kind].great)) { write(`${MASKS[s.great].name} calls more as long as it stands`, W - 24, 100, 16, '#e9d9a6', 'right'); write(`Fell it: ${GREAT_PAYS * s.worth} points more, and after the bell the others run`, W - 24, 124, 16, SOFT, 'right'); }
        else if (!s.reserve.length && s.masks.length && s.masks.length <= runners(s) + 1 && !s.great) write(s.masks.length === 1 ? 'The last one runs at the bell' : s.masks.length <= runners(s) ? 'The last two run at the bell' : runners(s) > 1 ? 'Fell one, and the other two run at the bell' : 'Two are left: fell one, and the other runs at the bell', W - 24, 100, 16, '#e9d9a6', 'right');
        else write(s.reserve.length ? `${s.reserve.length} still to come, ${s.coming.filter((n) => !n.stray).length} next` : 'No more to come', W - 24, 100, 16, SOFT, 'right');
    }

    /** After a run: everybody among the lanterns, under each what they did best, and if it was won the bell rings and the great masks stand there as trophies. */
    function ended(s, me, dt) {
        const n = s.players.filter((p) => p.on), best = feats(s.players);
        if (!left) { left = { rung: -9, masks: s.won ? [3, 6, 9].filter((k) => k <= s.courts).map((k, i) => ({ id: -k, kind: greatOf(k), x: [5, 7, 8][i], y: [1, 1, 2][i], face: 2, hp: 1, most: 1 })) : s.masks.filter((m) => !STAND.some(([x, y]) => x === m.x && y === m.y)) }; buttons.length = pops.length = 0; }
        if (s.won && clock - left.rung > 4) { left.rung = clock; stage.happen({ what: 'bell' }); }
        const c = { ...s, masks: left.masks, players: s.players.map((p) => { if (!p.on) return p; const [x, y] = STAND[n.indexOf(p)]; return { ...p, x, y }; }) };
        stage.show(c, dt, { light: () => OFF, falls: new Set(), chosen: -1, reeling: [] });
        if (s.won) for (const m of left.masks) { const [X, Y] = onScreen(m.x, m.y + 0.62); plate(`${MASKS[m.kind].name}, felled`, X, Y, 16, '#e9d9a6'); }
        for (const p of n) { const [x, y] = stage.personAt(p.i), [X, Y] = onScreen(x, y + 0.5); plate(p.i === me ? 'You' : p.name, X, Y, 19, PEOPLE[p.i]); plate(best.get(p.i), X, Y + 31, 16, TEXT); }
    }
    /** The court without a word on it, behind the first page. */
    function still(s) { g.clearRect(0, 0, W, H); stage.show(s, 1 / 60, { light: () => OFF, falls: new Set(), chosen: -1, reeling: [] }); }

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
    return { draw, still, size, fresh, squareAt, stage, /** The masks that strike the lantern under the pointer. */ aims: () => aims, centre: (x, y) => onScreen(x, y, 0.1), /** What somebody asks for, where its sign stands. */ askAt: (x, y) => asked.find((o) => Math.hypot(x - o.x, y - o.y) < o.r) || null, buttonAt: (x, y) => buttons.find((b) => Math.hypot(x - b.x, y - b.y) < b.r) || null, buttons: () => buttons };
}
