/**
 * Somebody's handwriting, written and not set: text becomes the way of a pen in time.
 *
 *   const her = hand({ size: 2.4, slant: 24, pace: 13 });
 *   const w = her.write('Dear Tom,\nThe boat came on Tuesday.', { wide: 110 });
 *   w.x, w.y (mm), w.press (0 in the air), every w.step seconds; w.words, w.lines, w.seconds
 *
 * How it comes about: the letters are what the writer aims at. The pen goes through them as fast as a hand can, slower where the way
 * bends, and stopping almost at a corner; and the hand follows with a delay it cannot change (`settle`). So at leisure the letters
 * come out as they were learnt, and in haste arches flatten, loops close, corners go round, a dot lands late and becomes a dash, and
 * a pen that should have left the paper trails a hair between two letters. None of it is drawn in.
 */
import { JOINED, PRINT, SIGNS } from './letters.js';

const dice = (s) => { s = (s * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
/** A slow wandering, -1 to 1 or so, at any place. */
const wander = (seed) => { const at = (i) => dice(seed * 7919 + i + 1000)() * 2 - 1; return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return at(i) * (1 - u) + at(i + 1) * u; }; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A smooth way through points, corners where a third number says so, in steps of about `step`. */
export function through(points, step) {
    const n = points.length, out = [], at = (i) => points[clamp(i, 0, n - 1)];
    for (let i = 0; i < n - 1; i++) {
        const a = at(i), b = at(i + 1), p = a[2] ? a : at(i - 1), q = b[2] ? b : at(i + 2), long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, k = Math.max(1, Math.ceil(long / step)), da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(q[0] - b[0], q[1] - b[1]);
        const m = [0, 1].map((c) => { const s = (b[c] - a[c]) / long, l = da ? (a[c] - p[c]) / da : s, r = db ? (q[c] - b[c]) / db : s; return [da ? (l * long + s * da) / (long + da) : s, db ? (r * long + s * db) / (long + db) : s]; });
        for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t, f = (c) => (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * m[c][0] * long + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * m[c][1] * long; out.push([f(0), f(1), j === 0 && (a[2] ?? 0)]); }
    }
    out.push([at(n - 1)[0], at(n - 1)[1], 1]);
    return out;
}

/**
 * `style` 'joined' or 'print'; `size` the height of an x (mm); `slant` degrees; `wide` of the letters; `tall` and `deep`, how far stems
 * and tails go; `room` between letters, `gap` between words, in x-heights; `pace` how fast at ease, x-heights a second; `settle` the hand's own delay (s);
 * `sure` 1 is steady, 0 a beginner's; `firm` how hard it presses, `light` what is left of that on the way up; `lead` begins words with an upstroke;
 * `break` how often a word is taken up anew within; `rise` how much the lines climb (degrees).
 */
export function hand({ style = 'joined', size = 2.5, slant = 20, wide = 1, tall = 1, deep = 1, room = 0, gap = 1.1, pace = 13, settle = 0.022, sure = 0.8, firm = 0.7, light = 0.4, lead = true, break: breaks = 0.06, rise = 0, letters = {}, seed = 1 } = {}) {
    const joined = style === 'joined', own = { ...(joined ? JOINED : PRINT), ...letters }, glyph = (ch) => own[ch] ?? SIGNS[ch] ?? null, lean = Math.tan(slant * Math.PI / 180);
    if (style !== 'joined' && style !== 'print') throw new Error(`hand: no style '${style}': joined, print`);
    const stretch = ([x, y, c]) => [x * wide, y > 1 ? 1 + (y - 1) * tall : y < 0 ? y * deep : y, c];
    const end = (g) => { const s = g.strokes.at(-1), all = g.strokes.flat(); return joined && !g.end ? s.at(-1)[0] : Math.max(...all.map((p) => p[0])) + 0.1; };
    // Under the arm of a T the next letter is tucked in; a stop keeps clear of the last letter's tail.
    const TUCK = { T: 0.5, F: 0.34, P: 0.24, V: 0.3, W: 0.3, Y: joined ? 0 : 0.24, N: joined ? 0.2 : 0 };
    const advance = (ch, next) => { const g = glyph(ch); if (!g) throw new Error(`hand: does not know how to write '${ch}'`); return (joined && !g.end && /[a-z]/i.test(ch) ? end(g) + (next && !/[a-z]/i.test(next) ? 0.2 : -0.06) : end(g) + 0.16 - (next && /[acegijmnopqrsuvwxyz]/.test(next) ? TUCK[ch] ?? 0 : 0)) * wide + room; };
    const plain = (w) => w.replace(/^~~|~~$/g, ''), long = (w) => [...plain(w)].reduce((s, ch, i, all) => s + advance(ch, all[i + 1]), 0);

    /** Words on lines no wider than `wide` mm; each tab at a line's beginning is a step in, and `~~word~~` is struck out. */
    function lay(text, width) {
        const lines = []; for (const part of text.split('\n')) {
            const tabs = /^\t*/.exec(part)[0].length; let x = tabs * 5, words = [];
            for (const w of part.trim().split(/ +/)) { if (!w) continue; const l = long(w); if (words.length && (x + l) * size > width * 1.03) { lines.push(words); words = []; x = 0; } words.push({ text: plain(w), struck: /^~~.+~~$/.test(w), x, long: l }); x += l + gap; }
            lines.push(words);
        }
        return lines;
    }

    /** `at` the first line's beginning, on the line (mm, y down); `leading` from line to line; `haste` 1 is at ease, 2 twice as fast: a number, or how it goes from the text's beginning to its end, [1, 1.4]. `dip` the mm of words after which the pen goes to the pot (0 never): `dips` says when it was back. */
    function write(text, { wide: width = 120, at = [0, 0], leading = size * 4.2, haste = 1, dip = 0, seed: more = 0 } = {}) {
        const rnd = dice(seed * 31 + more + 5), lines = lay(text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'), width), way = [], words = [], count = lines.reduce((s, l) => s + l.length, 0) || 1, rough = 1 - sure, drift = wander(seed * 3 + more), bigger = wander(seed * 5 + more + 1), tilt = wander(seed * 9 + more + 2); let nth = 0, far = 0, since = 0;
        // Each point aimed at, off by a little of the hand's own: of the letter as a whole, and of the point.
        const push = (pts, line, x0, down, word) => { way.push({ pts: pts.map(([x, y, c]) => { const X = x0 + x, s = 1 + (0.03 + 0.10 * rough) * bigger(far + X * 0.35), Y = y * s, l = lean + (0.03 + 0.22 * rough) * tilt(far + X * 0.3); return [at[0] + (X + Y * l) * size, at[1] + line * leading - (Y + (0.05 + 0.26 * rough) * drift(far + X * 0.16)) * size - X * size * Math.tan(rise * Math.PI / 180), c]; }), down, word }); };
        lines.forEach((ws, line) => {
            far += 100;
            for (const w of ws) {
                const late = [], entry = { text: w.text, line, x: at[0] + w.x * size, y: at[1] + line * leading, struck: w.struck, wide: w.long * size }; let x = w.x, run = null, before = null; const id = words.length; words.push(entry);
                const flush = () => { if (run && run.length > 1) push(run, line, 0, true, id); run = null; };
                [...w.text].forEach((ch, i) => {
                    const g = glyph(ch), off = (k) => (rnd() + rnd() - 1) * k, odd = 0.02 + 0.13 * rough, sx = 1 + off(0.04 + 0.12 * rough), sy = 1 + off(0.03 + 0.12 * rough), dy = off(0.02 + 0.10 * rough), put = (p) => { const [a, b, c] = stretch(p); return [x + a * sx + off(odd), b * sy + dy + off(odd), c]; };
                    const letter = joined && /[a-z]/i.test(ch), takes = run && before && letter && !before.end && /[a-z]/.test(ch) && rnd() > breaks;
                    g.strokes.forEach((s, k) => {
                        const pts = s.map(put);
                        if (k === 0 && takes) { // Handed over: from high up a letter is taken where it is; the last point of the one before was only the way here.
                            const from = run.at(-1); if (from[1] > 0.7 && pts[0][1] < 0.7 && ch === 'e') pts[0][1] = 0.5; run.pop(); run.push([lerp(from[0], pts[0][0], 0.12), from[1], 0]);
                            // A round letter is come to over its top, and the pen goes back the way it came: straight up to its hook would make a c an e.
                            if ('acdgq'.includes(ch)) run.push([lerp(pts[0][0], pts[1][0], 1.15), pts[1][1] - 0.02, 0]); run.push(...pts); }
                        else { flush(); run = pts; if (k === 0 && letter && lead && /[a-z]/.test(ch) && i === 0 && !'acdgqo'.includes(ch)) run = [[pts[0][0] - 0.3 - 0.2 * Math.min(1, pts[0][1]), 0.12, 0], ...pts]; }
                    });
                    for (const m of g.late) late.push({ ch, i, pts: m.map(put) });
                    before = letter ? g : null; x += advance(ch, [...w.text][i + 1]);
                });
                flush();
                // One bar for two t's; the marks in the order the hand comes by them.
                for (let i = 0; i < late.length; i++) { const a = late[i], b = late[i + 1]; if (joined && b && a.ch === 't' && b.ch === 't' && b.i === a.i + 1) { a.pts = [a.pts[0], b.pts.at(-1)]; late.splice(i + 1, 1); } push(a.pts, line, 0, true, id); }
                if (w.struck) { const y = 0.45, n = 3 + Math.round(rnd()); way.at(-1).wait = 0.5; for (let k = 0; k < 2; k++) push(Array.from({ length: n + 1 }, (_, i) => { const u = k ? 1 - i / n : i / n; return [w.x - 0.1 + (w.long + 0.1) * u, y + (k ? 0.14 : -0.06) + (rnd() - 0.5) * 0.34, 0]; }), line, 0, true, id); }
                nth++; if (dip && nth < count && way.length && (since += w.long * size) > dip) { since = 0; way.at(-1).wait = (way.at(-1).wait ?? 0) + 1.7; way.at(-1).dip = true; } const stop = /[.!?]$/.test(w.text) ? 0.55 : /[,;:]$/.test(w.text) ? 0.28 : 0.09 * rnd() ** 2; if (way.length) way.at(-1).wait = (way.at(-1).wait ?? 0) + stop + (w === ws.at(-1) ? 0.25 : 0);
            }
            if (way.length) way.at(-1).wait = (way.at(-1).wait ?? 0) + (ws.length ? 0 : 0.6);
        });
        const quick = Array.isArray(haste) ? haste : [haste, haste];
        return drive(way, { words, lines: lines.length, quick: (word) => lerp(quick[0], quick[1], word / Math.max(1, count - 1)) });
    }

    /** Lines of one's own (mm, each a list of [x, y] or [x, y, 1]), drawn by the same hand. */
    const draw = (strokes, { haste = 1, seed: more = 0 } = {}) => { const rnd = dice(seed * 77 + more + 9), k = (0.03 + 0.2 * (1 - sure)) * size, w1 = wander(seed + more + 11), w2 = wander(seed + more + 12); return drive(strokes.map((s, j) => ({ pts: s.map(([x, y, c], i) => [x + k * (w1(j * 9 + i * 0.7) + (rnd() - 0.5) * 0.5), y + k * (w2(j * 9 + i * 0.7) + (rnd() - 0.5) * 0.5), c]), down: true, word: 0, wait: 0.12 })), { words: [], lines: 0, quick: () => haste }); };

    /** The way driven: how fast it can be gone, then followed by the hand. */
    function drive(way, { words, lines, quick }) {
        const X = [], Y = [], P = [], V = [], H = [], W = [], word = [], dipped = [], step = size * 0.03;
        way.forEach((s, j) => {
            const pts = through(s.pts, step), n = pts.length, q = quick(s.word);
            if (j) { // Through the air, a little arch, to where the next one begins.
                const a = [X.at(-1), Y.at(-1)], b = pts[0], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(2, Math.ceil(l / step / 2)); for (let i = 1; i < k; i++) { const t = i / k; X.push(lerp(a[0], b[0], t)); Y.push(lerp(a[1], b[1], t) - Math.sin(Math.PI * t) * Math.min(l * 0.12, size)); P.push(0); V.push(pace * size * 3.2 * q); H.push(q); W.push(0); word.push(s.word); }
            }
            for (let i = 0; i < n; i++) {
                const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1e-6, u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]], turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])), bend = turn / (l / 2) * size;
                // The rule by which hands slow in a bend: as the cube root of its radius.
                const corner = i === 0 || i === n - 1 || b[2]; X.push(b[0]); Y.push(b[1]); V.push(pace * size * q * (corner ? 0.16 : clamp(1.15 / Math.cbrt(Math.max(bend, 0.35)), 0.3, 1.5))); H.push(q); W.push(i === n - 1 ? s.wait ?? 0 : 0); word.push(s.word);
                P.push(firm * lerp(light, 1, clamp(0.5 + 0.75 * dy / l, 0, 1)));
            }
            if (s.dip) dipped.push(X.length - 1);
        });
        const n = X.length; if (!n) return { x: new Float32Array(0), y: new Float32Array(0), press: new Float32Array(0), step: 0.004, words, lines, seconds: 0 };
        // No hand starts or stops at once.
        const ds = (i) => Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]), push = (i) => 2 * pace * 16 * size * H[i] * H[i]; for (let i = 1; i < n; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] ** 2 + push(i) * ds(i))); for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + push(i) * ds(i + 1)));
        const T = new Float64Array(n); for (let i = 1; i < n; i++) T[i] = T[i - 1] + 2 * ds(i) / (V[i] + V[i - 1] + 1e-9) + W[i - 1]; const tick = 0.004, seconds = T[n - 1] + 0.16, m = Math.ceil(seconds / tick), raw = [0, 1, 2].map(() => new Float32Array(m)), whose = new Int32Array(m);
        for (let i = 0, k = 0; k < m; k++) { const t = k * tick; while (i < n - 2 && T[i + 1] < t) i++; const f = clamp((t - T[i]) / (T[i + 1] - T[i] || 1), 0, 1), rest = W[i] && t < T[i] + W[i], g = W[i] ? clamp((t - T[i] - W[i]) / Math.max(1e-6, T[i + 1] - T[i] - W[i]), 0, 1) : f; raw[0][k] = lerp(X[i], X[i + 1], g); raw[1][k] = lerp(Y[i], Y[i + 1], g); raw[2][k] = t > T[n - 1] + 0.02 ? 0 : rest ? (t < T[i] + 0.02 ? P[i] : 0) : P[i + 1] && P[i] ? lerp(P[i], P[i + 1], g) : Math.min(P[i], P[i + 1]); whose[k] = word[i]; }
        // The hand follows: a bell over its delay, on the way and on the pressing alike.
        const half = Math.ceil(settle * 3 / tick), bell = Array.from({ length: 2 * half + 1 }, (_, i) => Math.exp(-0.5 * ((i - half) * tick / settle) ** 2)), sum = bell.reduce((a, b) => a + b, 0), soft = raw.map((r) => { const o = new Float32Array(m); for (let k = 0; k < m; k++) { let s = 0; for (let i = 0; i < bell.length; i++) s += r[clamp(k + i - half, 0, m - 1)] * bell[i]; o[k] = s / sum; } return o; });
        const shake = 0.012 + 0.05 * (1 - sure), s1 = wander(seed + 21), s2 = wander(seed + 22); for (let k = 0; k < m; k++) { soft[0][k] += size * shake * s1(k * tick * 9); soft[1][k] += size * shake * s2(k * tick * 9); if (soft[2][k] < 0.05) soft[2][k] = 0; }
        words.forEach((w) => { w.from = Infinity; w.to = 0; }); for (let k = 0; k < m; k++) if (soft[2][k] && words[whose[k]]) { const w = words[whose[k]]; w.from = Math.min(w.from, k * tick); w.to = Math.max(w.to, k * tick); }
        const dips = [0, ...dipped.map((i) => T[i] + W[i] - 0.15)];
        return { x: soft[0], y: soft[1], press: soft[2], step: tick, dips, words, lines, seconds: m * tick };
    }
    return { write, draw, lay, size, long: (w) => long(w) * size, knows: (ch) => !!glyph(ch) || ch === ' ' };
}
