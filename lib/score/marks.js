// marks.js — what goes round the notes: slurs and ties, short and held, fingers, loudness, words,
// the pedal; each clear of what is there already, and how far apart that puts the staves.
import { glyph } from './glyphs.js';
import { HEAD, headWidth } from './notes.js';

const STEP = 0.2;
/** How high and how low a staff's ink reaches along a line, about its middle line. */
export class Sky {
    constructor() { this.hi = new Float32Array(2000).fill(2.05); this.lo = new Float32Array(2000).fill(-2.05); }
    box(x0, y0, x1, y1) { for (let i = Math.max(0, Math.floor(x0 / STEP)); i <= x1 / STEP; i++) { if (y1 > this.hi[i]) this.hi[i] = y1; if (y0 < this.lo[i]) this.lo[i] = y0; } }
    line(x0, y0, x1, y1) { for (let i = Math.max(0, Math.floor(x0 / STEP)); i <= x1 / STEP; i++) { const y = y0 + (y1 - y0) * Math.max(0, Math.min(1, (i * STEP - x0) / (x1 - x0 || 1))); if (y > this.hi[i]) this.hi[i] = y; if (y < this.lo[i]) this.lo[i] = y; } }
    top(x0, x1) { let y = -99; for (let i = Math.max(0, Math.floor(x0 / STEP)); i <= x1 / STEP; i++) y = Math.max(y, this.hi[i]); return y; }
    /** How far above another's middle line this one's has to be, for its ink to stay clear of that above it. */
    over(above) { let y = 0; for (let i = 0; i < this.hi.length; i++) { let a = above.lo[i]; for (let j = Math.max(0, i - 4); j < i + 5; j++) a = Math.min(a, above.lo[j] ?? 0); y = Math.max(y, this.hi[i] - a); } return y; }
    bottom(x0, x1) { let y = 99; for (let i = Math.max(0, Math.floor(x0 / STEP)); i <= x1 / STEP; i++) y = Math.min(y, this.lo[i]); return y; }
}
const TEMPO = /rit|rall|accel|tempo|mosso|calando|string|allarg/i;
const widthOf = (text, size, font, measure) => measure?.(text, size, font) ?? text.length * size * 0.45;

/** A slur's shape between two ends, `h` high: thin at its ends, `thick` in the middle. */
function bow(x0, y0, x1, y1, h, dir, thick, lean = 0) {
    const l = x1 - x0, out = [], back = [], in0 = Math.min(0.3, 0.16 + 1.2 / l), a = [x0 + l * in0, y0 + (y1 - y0) * in0 + dir * h * 4 / 3 + lean], c = [x1 - l * in0, y1 - (y1 - y0) * in0 + dir * h * 4 / 3 - lean];
    for (let i = 0; i <= 40; i++) { const t = i / 40, s = 1 - t, w = 0.05 + thick / 2 * Math.sin(Math.PI * t) ** 0.8, x = s * s * s * x0 + 3 * s * s * t * a[0] + 3 * s * t * t * c[0] + t * t * t * x1, y = s * s * s * y0 + 3 * s * s * t * a[1] + 3 * s * t * t * c[1] + t * t * t * y1; out.push([x, y + w]); back.unshift([x, y - w]); }
    return [...out, ...back];
}

export function marks(S, score, put, measure) {
    const seen = S.events.filter((o) => !o.e.hidden), byVoice = {}, on = (v) => byVoice[v] ??= S.events.filter((o) => o.v === v).sort((a, b) => a.b - b.b || a.i - b.i), lineStart = S.bars[0].x0 - 0.4;
    const centre = (o) => o.X + (o.shift ?? 0) + headWidth(o.e) / 2, tips = (o) => [Math.max(o.heads.at(-1).y + 0.5, o.up ? o.y1 ?? -99 : -99), Math.min(o.heads[0].y - 0.5, o.up ? 99 : o.y1 ?? 99)];
    // Short, held and stressed: at the head, away from the stem, in a space of the staff.
    for (const o of seen) {
        const ms = o.e.marks ?? [], p = put(o.staff), sky = S.sky[o.staff]; if (!ms.length || !o.heads.length) continue;
        const dir = o.two ? (o.first ? 1 : -1) : o.up ? -1 : 1; let y = dir > 0 ? tips(o)[0] : tips(o)[1]; const x = centre(o);
        for (const m of ['staccato', 'tenuto', 'accent', 'marcato']) {
            if (!ms.includes(m)) continue; const small = m === 'staccato' || m === 'tenuto';
            let at = y + dir * (small ? 0.5 : 0.95); if (small && Math.abs(at) < 2.3) at = dir * (Math.ceil(dir * at - 0.5) + 0.5); if (!small) at = dir > 0 ? Math.max(at, 2.6) : Math.min(at, -2.6);
            p({ k: 'glyph', name: m, x: x, y: at, s: 1, o }); const g = glyph(m).box; sky.box(x + g[0], at + g[1], x + g[2], at + g[3]); y = at + dir * (small ? 0.2 : 0.5);
        }
    }
    // Fingers: over the right hand, under the left.
    for (const o of seen) {
        const f = o.heads.filter((h) => h.n.finger), up = o.staff === 0; if (!f.length) continue; const x = centre(o);
        for (const h of up ? f : [...f].reverse()) { const y = up ? Math.max(2.5, S.sky[0].top(x - 0.5, x + 0.5) + 0.45) : Math.min(-3.75, S.sky[1].bottom(x - 0.5, x + 0.5) - 1.6); put(o.staff)({ k: 'text', text: h.n.finger, x, y, size: 1.75, font: 'finger', align: 'center' }); S.sky[o.staff].box(x - 0.45, y - 0.05, x + 0.45, y + 1.2); }
    }
    ties(S, on, put, lineStart); slurs(S, score, on, put, lineStart, centre, tips);
    for (const o of seen) {
        // Three in the time of two: by the beam or, without one, the stems.
        const t = o.e.tuplet; if (t && on(o.v)[on(o.v).indexOf(o) - 1]?.e.tuplet?.id !== t.id) {
            const os = on(o.v).filter((q) => q.e.tuplet?.id === t.id), up = os[0].heads.length ? os[0].up : true, x = (os[0].X + os.at(-1).X + HEAD) / 2, sky = S.sky[o.staff], y = up ? sky.top(os[0].X, os.at(-1).X + 1) + 0.5 : sky.bottom(os[0].X, os.at(-1).X + 1) - 1.7;
            put(o.staff)({ k: 'text', text: String(t.count), x, y, size: 1.8, font: 'italic', align: 'center' }); sky.box(x - 0.5, y, x + 0.5, y + 1.3);
            if (!os.every((q) => q.group && q.group === os[0].group)) for (const [a, b, e] of [[os[0].X, x - 0.9, os[0].X], [os.at(-1).X + HEAD, x + 0.9, os.at(-1).X + HEAD]]) { const yy = y + 0.6; put(o.staff)({ k: 'line', x0: a, x1: b, y0: yy, y1: yy, w: 0.11 }); put(o.staff)({ k: 'line', x0: e, x1: e, y0: yy, y1: yy - (up ? 0.6 : -0.6), w: 0.11 }); }
        }
        for (const m of o.e.marks ?? []) {
            if (!['trill', 'turn', 'mordent', 'fermata', 'breath'].includes(m)) continue; const under = m === 'fermata' && o.staff === 1, x = centre(o) + (m === 'breath' ? 2.2 : 0), g = glyph(m).box, w = g[2] - g[0], sky = S.sky[o.staff], gx = m === 'fermata' ? x : x - w / 2;
            const y = under ? Math.min(-2.9, sky.bottom(gx - w / 2, gx + w) - 0.5) : Math.max(2.8, sky.top(gx + g[0], gx + g[2]) + 0.45 - g[1]);
            put(o.staff)({ k: 'glyph', name: m, x: gx, y: under ? y : y, s: 1, flip: under, o }); if (under) sky.box(gx - 1.3, y - 1.5, gx + 1.3, y); else sky.box(gx + g[0], y + g[1], gx + g[2], y + g[3]);
        }
    }
    words(S, score, on, put, measure, lineStart);
}

function ties(S, on, put, lineStart) {
    for (const v of ['rh', 'rh2', 'lh', 'lh2']) {
        const os = on(v); os.forEach((o, i) => {
            const next = os[i + 1], w = headWidth(o.e);
            const arc = (h, x0, x1, hs, dir) => { const l = x1 - x0, y = h.y + dir * 0.28, tall = Math.min(0.95, 0.32 + l * 0.05), into = l < 2 ? 0 : 0.1; put(o.staff)({ k: 'poly', pts: bow(x0 + into, y + dir * 0.18, x1 - into, y + dir * 0.18, tall, dir, 0.24), o }); S.sky[o.staff].box(x0 + l * 0.2, Math.min(y, y + dir * tall * 1.2), x1 - l * 0.2, Math.max(y, y + dir * tall * 1.2)); };
            const way = (q, k, n) => (q.two ? (q.first ? 1 : -1) : n > 1 ? (k >= n / 2 ? 1 : -1) : q.up ? -1 : 1);
            o.heads.forEach((h, k) => { if (h.n.tie) arc(h, o.X + h.x + w + 0.08, next ? next.X - 0.08 : S.right - 0.4, o.heads, way(o, k, o.heads.length)); });
            if (i === 0) o.heads.forEach((h, k) => { if (h.into) arc(h, Math.min(lineStart, o.X - 1.6), o.X - 0.08, o.heads, way(o, k, o.heads.length)); });
        });
    }
}

function slurs(S, score, on, put, lineStart, centre, tips) {
    for (const v of ['rh', 'rh2', 'lh', 'lh2']) {
        // Those begun on a line before are open as this one begins.
        const open = [], os = on(v); let depth = 0;
        for (let b = 0; b < S.from; b++) for (const e of score.bars[b].voices[v] ?? []) depth += (e.slur?.[0] ?? 0) - (e.slur?.[1] ?? 0);
        for (let i = 0; i < depth; i++) open.push(null);
        const list = [];
        for (const o of os) { for (let i = 0; i < (o.e.slur?.[1] ?? 0); i++) if (open.length) list.push([open.pop(), o]); for (let i = 0; i < (o.e.slur?.[0] ?? 0); i++) open.push(o); }
        for (const o of open) list.push([o, null]);
        for (const [a, z] of list) {
            const i0 = a ? os.indexOf(a) : 0, i1 = z ? os.indexOf(z) : os.length - 1, under = os.slice(i0, i1 + 1).filter((o) => o.heads.length); if (!under.length) continue;
            const staff = under[0].staff, sky = S.sky[staff], dir = under.some((o) => o.two) ? (under[0].first ? 1 : -1) : under.every((o) => o.up) ? -1 : 1;
            const reach = (x0, x1) => (dir > 0 ? sky.top(x0, x1) : sky.bottom(x0, x1)), end = (o, last) => {
                const stemmed = (dir > 0) === o.up && o.e.base > 1, x = stemmed ? o.X + o.stemX + (last ? -0.35 : 0.35) * (o.group ? 1 : 0.6) : centre(o); let y = dir > 0 ? tips(o)[0] : tips(o)[1];
                y += dir * 0.4; const there = reach(x - 0.35, x + 0.35) + dir * 0.35; return [x, dir * Math.max(dir * y, dir * there)];
            };
            let [x0, y0] = a ? end(a, false) : [lineStart, 0], [x1, y1] = z ? end(z, true) : [S.right - 0.3, 0];
            const lift = (x, y) => y + dir * 0.9; if (!a) y0 = lift(x0, z ? y1 : reach(x0, x0 + 4)); if (!z) y1 = lift(x1, a ? y0 : reach(x1 - 4, x1));
            const l = x1 - x0; if (l < 0.6) continue;
            // As flat as clears what is under it: higher first, then its ends too.
            let h = Math.min(2.5, 0.6 + 0.05 * l + (l < 8 ? 0.2 : 0)), best = null; const most = Math.max(h, 0.1 * l + 0.9);
            for (let round = 0; round < 60; round++) {
                const pts = bow(x0, y0, x1, y1, h, dir, 0.3); let hit = 0, side = 0;
                for (let i = 1; i < 40; i++) { const [x, y] = pts[i]; if (x < x0 + 0.4 || x > x1 - 0.4) continue; const over = dir * reach(Math.max(x0 + 0.4, pts[i - 1][0]), Math.min(x1 - 0.4, pts[i + 1][0])) + 0.42 - (dir * y - 0.15); if (over > hit) { hit = over; side = i / 40; } }
                best = pts; if (hit <= 0.02) break;
                if (h < most) h += Math.min(0.3, hit * 0.7 + 0.05); else { const q = Math.min(0.4, hit + 0.05); if (side < 0.62) y0 += dir * q; if (side > 0.38) y1 += dir * q; }
            }
            put(staff)({ k: 'poly', pts: best, smooth: true }); for (let i = 1; i < 41; i++) sky.box(best[i - 1][0], best[i][1] - 0.15, best[i][0], best[i][1] + 0.15);
        }
    }
}

function words(S, score, on, put, measure, lineStart) {
    const mid = [], below = [], text = (t, x, staff, y, font, size = 2.15, align = 'left') => put(staff)({ k: 'text', text: t, x, y, size, font, align });
    // The tempo, over the first beat.
    if (S.from === 0 && (score.tempo.words || score.tempo.shown)) {
        const x = S.left + 0.6, wide = widthOf(score.tempo.words, 2.5, 'bold', measure), y = Math.max(5.2, S.sky[0].top(x, x + wide + 8) + 1); S.tempo = [{ k: 'text', text: score.tempo.words, x, y, size: 2.5, font: 'bold' }];
        if (score.tempo.shown) { const t = score.tempo, x1 = x + wide + 1.4, half = t.beat >= 1920, dotted = [1440, 720, 2880].includes(t.beat); S.tempo.push({ k: 'glyph', name: half ? 'head.half' : 'head.black', x: x1, y: y + 0.35, s: 0.72 }, { k: 'line2', x: x1 + 0.8, y, h: 2.4 }); if (dotted) S.tempo.push({ k: 'glyph', name: 'dot', x: x1 + 1.15, y: y + 0.45, s: 0.8 }); if (t.beat < 960) S.tempo.push({ k: 'glyph', name: 'flag.8', x: x1 + 0.76, y: y + 2.75, s: 0.72 }); S.tempo.push({ k: 'text', text: `= ${t.bpm}`, x: x1 + (dotted ? 2.1 : 1.6), y, size: 2.2, font: 'roman' }); }
        S.sky[0].box(x, y - 0.5, x + wide + 9, y + 2.2);
    }
    for (const v of ['rh', 'rh2', 'lh', 'lh2']) {
        let hair = null; for (let b = 0; b < S.from; b++) for (const e of score.bars[b].voices[v] ?? []) { if (e.hairEnd || e.loud) hair = null; if (e.hair) hair = { sign: e.hair, x0: lineStart, going: true }; }
        const shut = (x1, going) => { if (hair && x1 - hair.x0 > 1) mid.push({ hair: hair.sign, x0: hair.x0, x1, from: hair.going, going }); hair = null; };
        for (const o of on(v)) {
            const { e } = o, w = e.loud ? glyph('loud.' + e.loud).box : null; let x = o.X;
            const bar = S.bars[o.b - S.from];
            // Neither a loudness nor what leads to one touches a bar line.
            if (e.loud) { x = Math.min(o.X + HEAD / 2 - (w[0] + w[2]) / 2, bar.x1 - 0.7 - w[2]); if (hair) shut(o.e.t < 1 && o.b > S.from ? bar.x0 - 0.55 : x + w[0] - 0.5); mid.push({ loud: e.loud, x0: x + w[0], x1: x + w[2], x }); }
            else if (e.hairEnd) shut(o.X + HEAD + 0.4); else if (e.hair) shut(o.X - 0.4);
            if (e.hair) hair = { sign: e.hair, x0: e.loud ? x + w[2] + 0.5 : o.X };
            if (e.words) {
                const wide = widthOf(e.words, 2.15, 'italic', measure), x0 = o.i === 0 && o.e.hidden ? o.X - 1.5 : o.X;
                if (o.staff === 1) below.push({ words: e.words, x0, x1: x0 + wide });
                else if (TEMPO.test(e.words)) { const y = Math.max(3.2, S.sky[0].top(x0, x0 + wide) + 0.9); text(e.words, x0, 0, y, 'italic', 2.3); S.sky[0].box(x0, y - 0.5, x0 + wide, y + 1.7); }
                else { const before = mid.at(-1), at = before?.loud && before.x1 > x0 - 0.5 ? before.x1 + 0.8 : x0; mid.push({ words: e.words, x0: at, x1: at + wide }); }
            }
            if (e.pedal) below.push({ pedal: e.pedal, x0: e.pedal === 'down' ? o.X - 0.4 : o.X + 0.2, x1: o.X + (e.pedal === 'down' ? 3.3 : 1.8) });
        }
        shut(S.right - 0.5, true);
    }
    // Two of them where one belongs: the words give way.
    mid.sort((a, b) => a.x0 - b.x0); for (let i = 1; i < mid.length; i++) if (mid[i].x0 < mid[i - 1].x1 + 0.4) { if (mid[i].hair) mid[i].x0 = mid[i - 1].x1 + 0.6; else if (mid[i - 1].hair) mid[i - 1].x1 = mid[i].x0 - 0.5; else { const by = mid[i - 1].x1 + 0.6 - mid[i].x0; mid[i].x0 += by; mid[i].x1 += by; } }
    const [A, B] = S.sky; let gap = 5.6;
    for (let i = 0; i < 2000 && i * STEP < S.right; i++) gap = Math.max(gap, -2 - A.lo[i] + B.hi[i] - 2 + 1.1);
    // Those that follow on one another stand on one line, in the middle of the room there is.
    const runs = []; for (const m of mid) { const r = runs.at(-1); if (r && m.x0 - r.at(-1).x1 < 5) r.push(m); else runs.push([m]); }
    for (const r of runs) gap = Math.max(gap, Math.max(...r.map((m) => B.top(m.x0, m.x1) + (m.hair ? 0.95 : 1.4))) - Math.min(...r.map((m) => A.bottom(m.x0, m.x1) - (m.hair ? 0.95 : 1.4))) - 4);
    S.gap = Math.min(gap, 14);
    for (const r of runs) {
        const tall = (m) => (m.hair ? 0.75 : 1.25); let lo = -99, hi = 99; for (const m of r) { hi = Math.min(hi, A.bottom(m.x0, m.x1) - tall(m)); lo = Math.max(lo, B.top(m.x0, m.x1) - 4 - S.gap + tall(m)); }
        const y = Math.max(Math.min((hi + lo) / 2, hi), Math.min(lo, hi)), p = put(0);
        for (const m of r) {
            if (m.loud) p({ k: 'glyph', name: 'loud.' + m.loud, x: m.x, y: y - 0.5, s: 1 });
            else if (m.words) text(m.words, m.x0, 0, y - 0.6, 'italic');
            else { const l = m.x1 - m.x0, h = Math.min(0.68, 0.3 + l * 0.05), open = [m.hair === '<' ? (m.from ? 0.25 : 0) : h, m.hair === '<' ? h : m.going ? 0.25 : 0]; for (const s of [1, -1]) p({ k: 'line', x0: m.x0, x1: m.x1, y0: y + s * open[0], y1: y + s * open[1], w: 0.13 }); }
            A.box(m.x0, y - 0.8, m.x1, y + 0.8);
        }
    }
    if (below.length) {
        let y = Infinity; for (const m of below) y = Math.min(y, B.bottom(m.x0, m.x1) - 0.6); y = Math.min(y, -3.6) - 1.7; let end = -9;
        for (const m of below) { if (m.pedal === 'up') { put(1)({ k: 'glyph', name: 'pedal.up', x: Math.max(m.x0, end + 0.3), y, s: 1 }); } else if (m.pedal) put(1)({ k: 'glyph', name: 'pedal', x: Math.max(m.x0, end + 0.2), y, s: 1 }); else text(m.words, Math.max(m.x0, end + 0.6), 1, y + 0.2, 'italic'); end = Math.max(m.x1, end); B.box(m.x0, y - 0.1, m.x1, y + 1.8); }
    }
    S.up = Math.max(0, A.top(S.left, S.right) - 2); S.down = Math.max(0, -2 - B.bottom(S.left, S.right)); S.height = S.up + 4 + S.gap + 4 + S.down;
}
