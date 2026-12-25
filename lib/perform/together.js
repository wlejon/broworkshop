// together.js — players are never quite together: each drifts a little against the
// others, closer after a cue. The unevenness hangs on the place and the part, not on what
// was asked before, so that overruling one thing moves nothing else.

const hash = (a, b, c) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
/** An evenly spread number as one of a normal spread of 1. */
const normal = (a, b, c) => Math.sqrt(-2 * Math.log(Math.max(1e-9, hash(a, b, c)))) * Math.cos(2 * Math.PI * hash(a, b, c + 7919));
/** A curve through normal numbers, one at each whole x. */
function wander(seed, id, x) { const i = Math.floor(x), f = x - i, w = f * f * (3 - 2 * f); return (normal(seed, id, i) * (1 - w) + normal(seed, id, i + 1) * w) * 1.16; }

const LOOSE = { drums: 0.45, voice: 1.25, strings: 1.15, plucked: 0.8, keyboard: 0.7 };

/** Seconds early or late, and steps louder or softer, for a part's stroke: {late(part, q), hand(part, q, midi), force(part, q, midi)}. */
export function togetherOf(score, r, style, ledger, seed) {
    const many = score.parts.length > 1, families = score.parts.map((p) => (bro.score.instrumentInfo(p.instrument) || {}).family || 'keyboard');
    const spread = ledger.stretch({ rule: 'spread', q: 0, value: style.spread, on: 12, text: (x) => (many ? `the players are about ${Math.round(x)} ms apart, closer where a phrase begins` : `strokes fall within about ${Math.round(x)} ms`), why: many ? `${score.parts.length} of them listen to each other, not to a click` : 'a hand is no machine' }, r.total);
    const cues = r.phrases.map((p) => p.from);
    const near = (q) => { let lo = 0, hi = cues.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cues[m] <= q + 0.01) lo = m; else hi = m - 1; } return cues.length ? q - cues[lo] : 9; };
    const human = style.human;
    return {
        late: (part, q) => { const since = near(q), close = since < 0.02 ? 0.45 : since < 2 ? 0.75 : 1; return spread(q) / 1000 * (LOOSE[families[part]] || 1) * close * (0.65 * wander(seed, part * 2 + 1, q / 4) + 0.5 * wander(seed, part * 2 + 2, q) + 0.35 * normal(seed, part + 101, Math.round(q * 96))); },
        // The keys of one chord are not struck by one lever.
        hand: (part, q, midi) => 0.0035 * human * normal(seed + 31, part * 128 + midi, Math.round(q * 96)),
        force: (part, q, midi) => 2 * human * normal(seed + 67, part * 128 + midi, Math.round(q * 96)),
    };
}
