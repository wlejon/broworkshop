// loud.js — how loud each note is, over what is written: phrases rise to their summits,
// the melody stands out, the metre is felt, a chord's top sings, held notes grow. Loudness
// is in MIDI steps; what changes inside a note is controller 11.

const steps = (v) => `${Math.round(v * 10) / 10}`;
/** Controller 11 where nothing is asked: there is room above it. */
export const REST = 100;
const byDb = (db) => Math.max(1, Math.min(127, REST * 10 ** (db / 40)));
const SUSTAIN = ['strings', 'woodwind', 'brass', 'voice'];

/** How strong a place in its bar is: 1 the downbeat, 0 any other beat, -0.5 between beats. */
export function weightOf(bar, at) {
    if (at.n === 0) return 1;
    const unit = at.valueOf() * bar.time.unit, { beats } = bar.time, whole = beats.reduce((a, b) => a + b, 0);
    if (Math.abs(unit - Math.round(unit)) > 1e-6) return -0.5;
    if (beats.length > 1) { let sum = 0; for (const b of beats) { if (sum === Math.round(unit)) return 0.6; sum += b; } return -0.2; }
    // Six, nine and twelve eighths go by threes.
    if (whole % 3 === 0 && whole > 3) return Math.round(unit) % 3 === 0 ? 0.5 : -0.4;
    return whole === 4 && Math.round(unit) === 2 ? 0.5 : 0;
}

/** Steps to add for a stroke of a lane, and for one note of its chord. */
export function loudnessOf(score, r, style, ledger) {
    const { lanes, leads, phrases } = r, sections = [];
    leads.forEach((l, order) => { const last = sections[sections.length - 1]; if (last && last.lane === l) last.to = order; else sections.push({ lane: l, from: order, to: order }); });
    const many = lanes.filter((l) => !score.parts[l.part].percussion).length > 1, name = (l) => `${score.parts[lanes[l].part].name}${lanes.filter((x) => x.part === lanes[l].part).length > 1 ? `, voice ${lanes[l].voice + 1}` : ''}`;
    const voicing = sections.map((s) => {
        const q = r.bars[s.from].quarter, end = r.bars[s.to + 1] ? r.bars[s.to + 1].quarter : r.total;
        if (s.lane < 0) return 0;
        return ledger.decide({ rule: 'voicing', q, to: end, value: many ? style.voicing : 0, on: 10, text: (x) => `${name(s.lane)} stands ${steps(x)} steps over the others`, why: r.solo(lanes[s.lane].part, q) ? 'the melody is given to it' : 'it has the melody there: the most varied line, and the highest or nearly' });
    });
    const sectionAt = new Int32Array(r.bars.length);
    sections.forEach((s, i) => { for (let k = s.from; k <= s.to; k++) sectionAt[k] = i; });
    const metre = ledger.stretch({ rule: 'metre', q: 0, value: style.metre, on: 3, text: (x) => (x > 0 ? `${steps(x)} steps on the downbeats` : `the weak beats have the weight, by ${steps(-x)} steps`), why: style.metre < 0 ? 'in jazz two and four carry it' : 'so that the bar can be heard' }, r.total);

    // Without a mark of loudness a part follows the shape of the whole.
    const peak = Math.max(...phrases.map((p) => p.top)), low = Math.min(...phrases.map((p) => p.top)), planned = phrases.map((p, i) => {
        if (r.hasLevels.every(Boolean) || style.arch === 0) return null;
        const high = peak > low ? (p.top - low) / (peak - low) : 0.5, last = i === phrases.length - 1 && phrases.length > 2;
        return ledger.decide({ rule: 'level', q: p.from, to: p.to, value: Math.round(54 + 34 * high - (last ? 8 : 0)), text: (x) => `at about ${Math.round(x)} of 127`, why: `no loudness is written; ${high > 0.8 ? 'the melody is at its highest' : high < 0.3 ? 'the melody lies low' : 'it follows the height of the melody'}${last ? ', and the piece ends' : ''}` });
    });
    const planAt = (q) => { let v = null; phrases.forEach((p, i) => { if (p.from <= q + 0.01) v = planned[i]; }); return v; };

    const arches = lanes.map((lane) => lane.phrases.map((p) => {
        if (score.parts[lane.part].percussion || p.last - p.first < 2) return 0;
        return ledger.decide({ rule: 'arch', part: lane.part, q: p.from, to: p.to, value: style.arch * Math.min(1, (p.to - p.from) / r.barQuarters), on: 7, text: (x) => `rises ${steps(x)} steps to the summit and falls away`, why: `a phrase, up to ${bro.score.pitchName(bro.score.spell(p.top, score.bars[lane.strokes[p.first].bar].key.fifths))}; it ends by ${p.why}` });
    }));
    return lanes.map((lane, li) => {
        const part = score.parts[lane.part], which = new Int32Array(lane.strokes.length);
        lane.phrases.forEach((p, i) => { for (let k = p.first; k <= p.last; k++) which[k] = i; });
        // The lowest lane is wanted more than what lies between.
        const lowest = lane.strokes.reduce((a, s) => a + s.low, 0) / lane.strokes.length <= Math.min(...lanes.filter((l) => !score.parts[l.part].percussion).map((l) => l.strokes.reduce((a, s) => a + s.low, 0) / l.strokes.length)) + 1e-6;
        return (s) => {
            const at = sectionAt[s.order], lift = voicing[at] || 0, p = lane.phrases[which[s.index]], arch = arches[li][which[s.index]];
            let v = part.percussion ? 0 : sections[at].lane === li ? lift * 0.5 : -lift * (lowest ? 0.25 : 0.5);
            if (!r.hasLevels[lane.part]) { const plan = planAt(s.quarter); if (plan) v += plan - 72; }
            if (arch) {
                const top = Math.max(0.3, Math.min(0.8, (p.peak - p.from) / (p.to - p.from))), x = Math.min(1, (s.quarter - p.from) / Math.max(0.5, p.to - p.from));
                v += arch * ((x < top ? x / top : (1 - x) / (1 - top)) - 0.45);
            }
            v += metre(s.quarter) * weightOf(score.bars[s.bar], s.at);
            const pull = style.tension && !part.percussion ? r.pullAt(s.order, s.quarter) : null;
            if (pull) v += style.tension * (pull.value - 0.3);
            return v;
        };
    });
}

/** Controller 11 inside held notes: [{time, quarter, part, number, value}]. `spans` are the lanes' strokes as {s, from, to} in seconds. */
export function swellsOf(score, r, style, ledger, spans) {
    const out = score.parts.map((_, part) => ({ time: 0, quarter: 0, part, number: 11, value: REST }));
    for (const { lane, list } of spans) {
        const part = score.parts[lane.part], family = (bro.score.instrumentInfo(part.instrument) || {}).family;
        if (!SUSTAIN.includes(family) || lanesIn(spans, lane.part) > 1) continue;
        const wedges = [];
        for (const b of r.bars) for (const m of part.bars[b.bar].marks) if (m.kind === 'wedge' && m.end) { const end = r.bars.find((x) => x.order >= b.order && x.bar === m.end.bar); if (end) wedges.push({ from: b.quarter + m.at.valueOf() * 4, to: end.quarter + m.end.at.valueOf() * 4, up: m.type === 'crescendo' }); }
        const ends = new Set(lane.phrases.map((p) => p.last));
        list.forEach(({ s, from, to }, i) => {
            if (s.plucked || to - from < 0.9 || s.quarters < 1.5) return;
            const w = wedges.find((x) => x.from < s.end - 0.5 && x.to > s.quarter + 0.5), last = ends.has(i), next = list[i + 1];
            const db = ledger.decide({ rule: 'swell', part: lane.part, q: s.quarter, to: s.end, value: w ? Math.max(style.swell, style.swell && 4) : style.swell, on: 3, text: (x) => (w ? `the held note ${w.up ? 'grows' : 'fades'} by ${steps(x)} dB` : last ? `the last note opens by ${steps(x / 2)} dB and dies away` : `the held note grows by ${steps(x)} dB`), why: w ? 'a hairpin lies over it' : last ? 'the phrase ends on it' : `it lasts ${(to - from).toFixed(1)} s, and leads on` });
            if (!(db > 0)) return;
            const shape = w ? (x) => (w.up ? db * (x - 0.4) : -db * x) : last ? (x) => (x < 0.3 ? db / 2 * x / 0.3 : db / 2 - db * 2 * (x - 0.3) / 0.7) : (x) => (x < 0.12 ? -db * 0.4 * x / 0.12 : db * (-0.4 + (x - 0.12) / 0.88));
            const count = Math.min(40, Math.max(6, Math.round((to - from) / 0.08)));
            for (let k = 0; k <= count; k++) out.push({ time: from + (to - from) * 0.98 * k / count, quarter: s.quarter + s.quarters * k / count, part: lane.part, number: 11, value: byDb(shape(k / count)) });
            // Back before the next begins.
            out.push({ time: Math.max(to, next ? Math.min(next.from - 0.002, to + 0.03) : to + 0.03), quarter: s.end, part: lane.part, number: 11, value: REST });
        });
    }
    return out;
}
const lanesIn = (spans, part) => spans.filter((x) => x.lane.part === part).length;
