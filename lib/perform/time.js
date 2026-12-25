// time.js — the clock of a performance: seconds for every place, from the written
// tempo, how phrases press on and give way, silence between them, held summits and
// the slowing at the end; and the swing of the eighths.

import { swingAt } from './styles.js';

const CELL = 0.25;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const percent = (v) => `${Math.round(v * 100)}%`;

export function clockOf(r, style, ledger) {
    const { base, total } = r, cells = Math.max(1, Math.ceil(total / CELL - 1e-9)), pace = new Float64Array(cells).fill(1), pauses = [];
    const cellOf = (q) => Math.max(0, Math.min(cells - 1, Math.floor(q / CELL + 1e-9)));
    const over = (from, to, fn) => { for (let i = cellOf(from); i < cells && i * CELL < to - 1e-9; i++) { const q = (i + 0.5) * CELL; if (q > from) pace[i] *= fn(q); } };
    const written = (q) => base.timeAt(q);
    // By the quickest of four sixteenths, so that a fermata is not taken for a slow tempo.
    const bpmAt = (q) => { const from = Math.max(0, Math.min(total - 1, q)); let least = Infinity; for (let k = 0; k < 4; k++) least = Math.min(least, written(from + (k + 1) * CELL) - written(from + k * CELL)); return 60 * CELL / Math.max(1e-6, least); };

    const { phrases, melody } = r;
    phrases.forEach((p, k) => {
        const next = phrases[k + 1], stop = next ? next.from : total, length = stop - p.from;
        if (length < 1) return;
        const level = Math.min(1, p.strength / 2), long = Math.min(1, length / (r.barQuarters * 3)), first = bpmAt(p.from), last = bpmAt(Math.max(p.from, p.to - 1)), changes = Math.abs(last / first - 1) > 0.05;
        // Where the tempo is written to change, that is most of it already.
        const own = style.rubato * (0.45 + 0.35 * level + 0.2 * long) * (changes ? 0.35 : 1);
        const v = ledger.decide({ rule: 'rubato', q: p.from, to: stop, value: own, on: 0.5, text: (x) => `presses on by ${percent(x * 0.08)} towards the summit and gives way by ${percent(x * 0.28 * (0.4 + 0.6 * level))} at the end`, why: `a phrase ends there, by ${p.why}${changes ? '; less of it, the tempo changes as written' : ''}` });
        if (v > 0) {
            const top = Math.max(0.25, Math.min(0.75, (p.peak - p.from) / length)), wide = Math.min(3, length * 0.35), end = Math.max(p.from + 0.5, p.to);
            const before = written(stop) - written(p.from);
            over(p.from, stop, (q) => { const x = (q - p.from) / length, arch = x < top ? ease(x / top) : 1 - ease((x - top) / (1 - top)); return (1 + v * 0.16 * (arch - 0.5)) * (1 - v * 0.28 * (0.4 + 0.6 * level) * ease((q - (end - wide)) / wide)); });
            // What is taken is given back, but for a little.
            let now = 0;
            for (let i = cellOf(p.from + 1e-6); i < cells && i * CELL < stop - 1e-9; i++) now += (written((i + 1) * CELL) - written(i * CELL)) / pace[i];
            const back = now / (before * (1 + 0.035 * v * level));
            if (before > 0 && isFinite(back)) over(p.from, stop, () => back);
        }
        const summit = melody.find((s) => Math.abs(s.quarter - p.peak) < 0.01);
        if (summit && p.last - p.first >= 3 && summit.quarter < p.to - 1) {
            const pull = r.pullAt(summit.order, summit.quarter), value = style.linger * (0.6 + 0.8 * (pull ? pull.value : 0)), held = Math.min(1, summit.quarters);
            const hold = ledger.decide({ rule: 'linger', q: summit.quarter, to: summit.quarter + held, value: value >= 0.03 ? value : 0, on: 0.12, text: (x) => `the summit is held ${percent(x)} longer`, why: `the highest note of the phrase${pull && pull.value > 0.35 ? `, over ${pull.chord}, which pulls away from the key` : ''}` });
            if (hold > 0) over(summit.quarter, summit.quarter + held, () => 1 / (1 + hold));
        }
        if (next) {
            const gap = next.from - p.to, value = gap < 0.4 && p.strength >= 0.9 ? style.pause * Math.min(1.8, p.strength) : 0;
            const wait = ledger.decide({ rule: 'pause', q: next.from, value: value >= 0.03 ? value : 0, on: 0.2, text: (x) => `${x.toFixed(2)} s of silence before the next phrase`, why: `the phrase before ends plainly, by ${p.why}, with no rest written` });
            if (wait > 0) pauses.push({ q: next.from, seconds: wait });
        }
    });
    for (const m of ledger.asked('pause', null)) if (!pauses.some((p) => Math.abs(p.q - m.q) < 0.05)) { const v = ledger.decide({ rule: 'pause', q: m.q, value: 0, on: 0.2, text: (x) => `${x.toFixed(2)} s of silence`, why: '' }); if (v > 0) pauses.push({ q: m.q, seconds: v }); }

    // The end, slowing as a runner stops: the square of the speed, and more, falls evenly.
    if (total > 8) {
        const wide = Math.min(8, Math.max(3, r.barQuarters * 1.5)), from = total - wide, slows = Math.abs(bpmAt(total - 1) / bpmAt(Math.max(0, total - 12)) - 1) > 0.05;
        const v = ledger.decide({ rule: 'ending', q: from, to: total, about: r.bars[r.bars.length - 1].quarter, value: slows ? 0 : style.final, on: 0.6, text: (x) => `slows over ${Math.round(wide * 10) / 10} beats to ${percent(x)} of the tempo`, why: 'the piece ends, and nothing is written about its tempo' });
        if (v > 0 && v < 1) over(from, total, (q) => (1 + (v ** 3 - 1) * (q - from) / wide) ** (1 / 3));
    }

    const at0 = new Float64Array(cells + 1);
    for (let i = 0; i < cells; i++) at0[i + 1] = at0[i] + (written((i + 1) * CELL) - written(i * CELL)) / Math.max(0.2, pace[i]);
    pauses.sort((a, b) => a.q - b.q);
    const plain = (q) => { if (q <= 0) return 0; const i = cellOf(q); return q >= cells * CELL ? at0[cells] + (q - cells * CELL) * 60 / bpmAt(total) : at0[i] + (written(q) - written(i * CELL)) / Math.max(0.2, pace[i]); };
    const waited = (q) => { let t = 0; for (const p of pauses) { if (p.q > q) break; t += p.seconds; } return t; };
    return {
        /** Seconds at which what begins at a place begins. */
        at: (q) => plain(q) + waited(q + 1e-6),
        /** Seconds at which what ends at a place ends: before the silence there. */
        until: (q) => plain(q) + waited(q - 1e-6),
        bpmAt, pauses,
    };
}

/** Swing as a function of a place and a part: a quarter for a quarter. */
export function swingOf(score, r, style, ledger, clock) {
    const bpm = clock.bpmAt(Math.min(4, r.total / 2)), own = score.swing > 0.5 ? score.swing : style.swing === 'tempo' ? swingAt(bpm) : style.swing;
    const at = ledger.stretch({ rule: 'swing', q: 0, value: own > 0.5 ? own : 0, on: swingAt(bpm), text: (x) => `the offbeat eighth falls at ${percent(x)} of the beat, ${(x / (1 - x)).toFixed(1)} to 1`, why: score.swing > 0.5 ? 'the score says so' : `at ${Math.round(bpm)} beats a minute; the faster, the more even` }, r.total);
    return (q) => {
        const s = at(q);
        if (!(s > 0.5)) return q;
        const beat = Math.floor(q + 1e-9), f = q - beat;
        // Triplets are where they are already.
        if (Math.abs(f * 4 - Math.round(f * 4)) > 1e-3) return q;
        return beat + (f < 0.5 ? f * 2 * s : s + (f - 0.5) * 2 * (1 - s));
    };
}
