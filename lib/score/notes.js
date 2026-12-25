// notes.js — a bar before it has a width: which way the stems go, where heads, accidentals, dots and
// rests stand about each beat, and how much room they want. engrave.js lays the bars out from this.
import { glyph } from './glyphs.js';
import { STAFF, VOICES, barTicks, keyAlter } from './score.js';

export const HEAD = 1.18, STEM = 0.12, WHOLE = 1.72;
/** The diatonic place of a staff's middle line under a clef: b4, d3. */
export const MIDDLE = { g: 34, f: 22 };
export const headOf = (e) => (e.base === 1 ? 'head.whole' : e.base === 2 ? 'head.half' : 'head.black');
export const headWidth = (e) => (e.base === 1 ? WHOLE : HEAD);
const flagName = (e, up) => `flag.${e.base}${up ? '' : 'd'}`;

/** What clef each voice's staff has at every note, and what is in force at the start of each bar. */
export function clefs(score) {
    const now = ['g', 'f'], bars = [];
    for (const bar of score.bars) {
        const start = [...now], changes = [[], []];
        for (const v of VOICES) for (const e of bar.voices[v] ?? []) if (e.clef && now[STAFF[v]] !== e.clef) { changes[STAFF[v]].push({ t: e.t, clef: e.clef }); now[STAFF[v]] = e.clef; }
        bars.push({ start, at: (staff, t) => changes[staff].filter((c) => c.t <= t).at(-1)?.clef ?? start[staff], changes });
    }
    return bars;
}

/** Beams of a voice in a bar: [[index, ...], ...], each of two notes or more. */
export function beamGroups(bar, v) {
    const es = bar.voices[v] ?? [], [n, d] = bar.time, whole = barTicks(bar), full = 3840 / d * n, early = full - whole;   // a pickup ends its bar
    const beat = d === 8 && n % 3 === 0 ? 1440 : d === 8 ? 480 * n : 3840 / d, short = es.some((e) => e.base >= 16 && !e.rest);
    const span = beat === 960 && !short && (n === 4 || n === 2) ? 1920 : beat === 960 && !short && n === 3 ? 2880 : beat, out = []; let run = [], place = -1;
    const flush = () => { if (run.length > 1) out.push(run); run = []; };
    es.forEach((e, i) => {
        const k = Math.floor((e.t + early) / span + 1e-6);
        if (e.rest || e.base < 8) return flush();
        if (k !== place) flush(); place = k; run.push(i);
    });
    flush(); return out;
}

// Accidentals of the chords of one staff at one beat, stood in columns to the left: from the top and
// the bottom by turns, each as far right as those there let it.
function stack(list, left) {
    const placed = []; list.sort((a, b) => b.y - a.y);
    const order = []; for (let i = 0, j = list.length - 1; i <= j; i++, j--) { order.push(list[i]); if (j > i) order.push(list[j]); }
    for (const a of order) {
        const g = glyph('acc.' + a.alter), [l, b, r, t] = g.box; let x = left(a.y + b, a.y + t) - 0.22 - r;
        for (let again = true; again;) { again = false; for (const p of placed) if (a.y + b < p.top - 0.02 && a.y + t > p.bottom + 0.02 && x + r > p.x - 0.1 && x + l < p.x + p.w) { x = p.x - 0.14 - r; again = true; } }
        a.x = x; placed.push({ x: x + l, w: r - l, bottom: a.y + b + (a.alter === -1 ? 0.35 : 0.15), top: a.y + t - (a.alter === -1 ? 0.5 : 0.15) });
    }
}

/**
 * One bar's notes, unspaced. Gives { columns: [{ t, events, boxes: [[...], [...]] }], groups }:
 * an event is { v, i, e, staff, up, heads: [{ x, y, n, sign }], accs, dots, rest, y0, y1, beam }
 * with x about its column, y up from the staff's middle line; boxes are what it needs clear, by staff.
 */
export function layBar(score, b, clef, state) {
    const bar = score.bars[b], columns = new Map(), groups = [], events = [];
    const twoOn = [0, 1].map((s) => VOICES.filter((v) => STAFF[v] === s && bar.voices[v]?.some((e) => !e.hidden)).length > 1);
    // The signs shown: what the key and the bar so far make of a note, against what it is.
    const signs = [new Map(), new Map()], order = [];
    for (const v of VOICES) (bar.voices[v] ?? []).forEach((e, i) => order.push({ v, i, e, staff: STAFF[v] }));
    order.sort((a, c) => a.e.t - c.e.t || VOICES.indexOf(a.v) - VOICES.indexOf(c.v));
    const shows = (staff, n, tiedInto) => {
        const m = signs[staff], had = m.get(n.p) ?? keyAlter(bar.key, ((n.p % 7) + 7) % 7), before = state.last[staff].get(n.p);
        const courtesy = !m.has(n.p) && had === n.alter && before !== undefined && before !== n.alter;     // it was altered in the bar before
        if (tiedInto) return false; m.set(n.p, n.alter); return had !== n.alter || courtesy;
    };
    for (const o of order) {
        const { e, staff, v } = o, mid = MIDDLE[clef.at(staff, e.t)]; events.push(o);
        o.b = b; o.heads = e.notes.map((n, k) => ({ n, k, y: (n.p - mid) / 2, x: 0 }));
        const tied = state.ties[v] ?? []; for (const h of o.heads) h.into = tied.includes(h.n.p);
        if (!e.rest) state.ties[v] = e.notes.filter((n) => n.tie).map((n) => n.p); else state.ties[v] = [];
        o.grace = (e.grace ?? []).map((n) => ({ n, y: (n.p - mid) / 2, acc: shows(staff, n, false) ? n.alter : null }));
        for (const h of o.heads) h.acc = shows(staff, h.n, h.into) ? h.n.alter : null;
        o.two = twoOn[staff]; o.first = !v.endsWith('2');
        const top = o.heads.at(-1)?.y ?? 0, bottom = o.heads[0]?.y ?? 0;
        o.up = e.stem ? e.stem === 'up' : o.two ? o.first : Math.abs(bottom) > Math.abs(top) + 1e-6 ? bottom < 0 : Math.abs(top) > Math.abs(bottom) + 1e-6 ? top < 0 : false;
    }
    state.last = signs.map((m) => m);
    // A beam's stems go one way: that of the note farthest from the middle.
    for (const v of VOICES) for (const g of beamGroups(bar, v)) {
        const os = g.map((i) => events.find((o) => o.v === v && o.i === i));
        if (!os[0].two && !os.some((o) => o.e.stem)) { const hi = Math.max(...os.map((o) => o.heads.at(-1).y)), lo = Math.min(...os.map((o) => o.heads[0].y)), up = -lo > hi + 1e-6; for (const o of os) o.up = up; }
        const G = { os, v, up: os[0].up }; for (const o of os) o.group = G; groups.push(G);
    }
    for (const o of events) { if (!columns.has(o.e.t)) columns.set(o.e.t, { t: o.e.t, events: [], boxes: [[], []] }); columns.get(o.e.t).events.push(o); }
    const cols = [...columns.values()].sort((a, c) => a.t - c.t);
    for (const col of cols) for (const staff of [0, 1]) chord(col, staff, bar, clef);
    return { columns: cols, groups, events, ticks: barTicks(bar) };
}

function chord(col, staff, bar, clef) {
    const os = col.events.filter((o) => o.staff === staff && !o.e.hidden), boxes = col.boxes[staff], notes = os.filter((o) => !o.e.rest); if (!os.length) return;
    for (const o of notes) {
        // Two notes a step apart stand on either side of the stem.
        const w = headWidth(o.e), hs = o.up ? o.heads : [...o.heads].reverse(); let over = false;
        hs.forEach((h, i) => { const near = i && Math.abs(h.y - hs[i - 1].y) < 0.75; over = near ? !over : false; h.x = over ? (o.up ? w - STEM : STEM - w) : 0; });
    }
    if (notes.length > 1) {
        // Two voices at one beat: the lower one steps aside where their heads would run into each other.
        const [a, c] = notes[0].first ? notes : [notes[1], notes[0]], low = a.heads[0].y, high = c.heads.at(-1).y;
        if (low - high < 0.75 && !(low === high && headOf(a.e) === headOf(c.e) && a.e.dots === c.e.dots)) { const by = low - high > 0.25 ? headWidth(a.e) - STEM : low === high ? headWidth(a.e) : headWidth(a.e) + 0.12; c.shift = by; for (const h of c.heads) h.x += by; }
    }
    const heads = notes.flatMap((o) => o.heads.map((h) => ({ ...h, w: headWidth(o.e) })));
    const accs = notes.flatMap((o) => o.heads.filter((h) => h.acc !== null).map((h) => ({ y: h.y, alter: h.acc, h }))).filter((a, i, all) => all.findIndex((q) => q.y === a.y) === i);
    stack(accs, (lo, hi) => Math.min(0, ...heads.filter((h) => h.y + 0.5 > lo && h.y - 0.5 < hi).map((h) => h.x)));
    col.accs ??= []; for (const a of accs) { col.accs.push({ staff, x: a.x, y: a.y, alter: a.alter, o: notes.find((o) => o.heads.includes(a.h)) }); const g = glyph('acc.' + a.alter).box; boxes.push([a.x + g[0], a.y + g[1], a.x + g[2], a.y + g[3]]); }
    const right = Math.max(0, ...heads.map((h) => h.x + h.w));
    for (const o of os) {
        const { e } = o; o.dots = [];
        if (e.rest) {
            const whole = col.t === 0 && Math.abs(e.ticks - barTicks(bar)) < 1; o.sign = `rest.${whole ? 1 : e.base}`; o.wholeBar = whole;
            const g = glyph(o.sign).box, other = os.find((q) => q !== o && !q.e.rest); let y = o.two ? (o.first ? 2 : -2) : 0;
            // Out of the other voice's way, a whole space at a time.
            if (other && o.two) y = o.first ? Math.max(1, Math.ceil(other.heads.at(-1).y + 0.7 - g[1])) : Math.min(-1, Math.floor(other.heads[0].y - 0.7 - g[3]));
            if (e.base === 1 || whole) y += 1; o.y = y; boxes.push([g[0], y + g[1], g[2], y + g[3]]);
            for (let d = 0; d < e.dots && !whole; d++) { o.dots.push({ x: g[2] + 0.35 + d * 0.55, y: y + 0.5 }); boxes.push([g[2] + 0.35, y, g[2] + 0.75 + d * 0.55, y + 1]); }
            continue;
        }
        const w = headWidth(e), xs = o.shift ?? 0; o.stemX = o.up ? xs + w - STEM / 2 : xs + STEM / 2;
        for (const h of o.heads) { boxes.push([h.x, h.y - 0.5, h.x + w, h.y + 0.5]); if (Math.abs(h.y) >= 3) boxes.push([h.x - 0.3, Math.sign(h.y) * 3 - 0.1, h.x + w + 0.3, h.y]); }
        const taken = new Set(); for (const h of [...o.heads].reverse()) { let y = h.y; if (Math.abs(y % 1) < 0.01) y += o.two && !o.first ? -0.5 : 0.5; while (taken.has(y)) y -= 1; taken.add(y); for (let d = 0; d < e.dots; d++) o.dots.push({ x: right + 0.32 + d * 0.55, y }); }
        if (e.dots) for (const d of o.dots) boxes.push([d.x, d.y - 0.2, d.x + 0.4, d.y + 0.2]);
        // Its stem alone; a beam moves the end of it later.
        if (e.base > 1) {
            const near = o.up ? o.heads.at(-1).y : o.heads[0].y, dir = o.up ? 1 : -1, reach = e.base >= 32 ? 4.25 : 3.5; o.y0 = o.up ? o.heads[0].y : o.heads.at(-1).y;
            o.y1 = near + dir * reach; if (dir * o.y1 < 0) o.y1 = 0;
            // Going out of the staff, a stem needs less.
            if (dir * near > 0.75 && !o.group) o.y1 = near + dir * Math.max(2.5, reach - (dir * near - 0.75) * 0.5);
            boxes.push([o.stemX - 0.1, Math.min(near, o.y1), o.stemX + 0.1, Math.max(near, o.y1)]);
            if (!o.group && e.base >= 8) { o.flag = flagName(e, o.up); const g = glyph(o.flag).box; boxes.push([o.stemX, o.y1 + g[1], o.stemX + g[2] * 0.9, o.y1 + g[3]]); }
        }
        if (e.marks?.includes('arpeggio')) { o.arp = Math.min(...boxes.map((q) => q[0])) - 0.75; boxes.push([o.arp, o.heads[0].y - 0.6, o.arp + 0.4, o.heads.at(-1).y + 0.6]); }
        if (o.grace.length) {
            let x = Math.min(...boxes.map((q) => q[0])) - 0.35; const k = 0.62;
            for (const g of [...o.grace].reverse()) { x -= HEAD * k; g.x = x; boxes.push([x, g.y - 0.3, x + HEAD * k, g.y + 2.4]); if (g.acc !== null) { const q = glyph('acc.' + g.acc).box; x -= (q[2] - q[0]) * k + 0.12; g.ax = x; boxes.push([x, g.y - 0.8, x + 0.6, g.y + 0.9]); } x -= 0.32; }
        }
    }
    // A clef that changes here stands before all of it.
    const change = clef.changes[staff].find((c) => c.t === col.t);
    if (change) { const g = glyph('clef.' + change.clef).box, x = Math.min(0, ...boxes.map((q) => q[0])) - 0.5 - g[2] * 0.72; (col.clefs ??= []).push({ staff, clef: change.clef, x }); boxes.push([x, -2, x + g[2] * 0.72, 2]); }
}
