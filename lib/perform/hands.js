// hands.js — the touch of unmarked notes, and the right foot: the pedal goes down just
// after a harmony has begun and up as the next one does, half down where the melody
// moves by step over it, and not at all through rests and staccato.

const PEDALS = ['piano', 'electric piano', 'harp', 'vibraphone'];

/** How much of its length each stroke of a lane sounds, 0 to about 1.05. */
export function touchOf(score, r, lane, style, ledger) {
    const part = score.parts[lane.part], { touch } = style, family = (bro.score.instrumentInfo(part.instrument) || {}).family;
    const plain = ledger.stretch({ rule: 'touch', part: lane.part, q: 0, value: touch.plain, on: 0.9, text: (x) => `unmarked notes sound for ${Math.round(x * 100)}% of their length`, why: touch.plain < 0.8 ? 'each finger speaks for itself, and a slur is something else' : 'separate, and not short' }, r.total);
    return (s) => {
        const signs = s.event.articulations || [];
        if (signs.includes('staccatissimo')) return touch.staccatissimo;
        if (signs.includes('staccato')) return s.joins ? 0.72 : touch.staccato;
        if (signs.includes('tenuto')) return touch.tenuto;
        if (signs.includes('marcato')) return touch.marcato;
        if (s.joins) return family === 'keyboard' || family === 'mallets' ? touch.slurred : Math.min(1.03, touch.slurred);
        const p = plain(s.quarter) || touch.plain;
        // Quick notes are closer than slow ones, or they would be specks.
        return s.quarters <= 0.26 ? Math.min(1, p + (1 - p) * 0.4) : p;
    };
}

/** Controller 64 for the parts that have a pedal, from the marks or from the harmony. */
export function pedalsOf(score, r, style, ledger, clock) {
    const out = [];
    score.parts.forEach((part, pi) => {
        const press = (time, quarter, value) => out.push({ time: Math.max(0, time), quarter, part: pi, number: 64, value });
        if (r.hasPedal[pi]) { for (const c of r.base.controls) if (c.part === pi && c.number === 64) press(c.value ? clock.at(c.quarter) + 0.06 : clock.until(c.quarter) - 0.01, c.quarter, c.value); return; }
        if (!PEDALS.includes(part.instrument)) return;
        const strokes = r.lanes.filter((l) => l.part === pi).flatMap((l) => l.strokes).sort((a, b) => a.quarter - b.quarter);
        if (!strokes.length) return;
        const lead = (s) => { const l = r.lanes[r.leads[s.order]]; return l && l.key === s.lane; };
        // Spans of one harmony: over when a new bass or a clashing note comes, or nothing sounds.
        const spans = [];
        let now = null;
        for (const s of strokes) {
            const dry = (s.event.articulations || []).some((a) => a.startsWith('staccat')), tones = s.notes.map((n) => n.midi % 12), silent = now && s.quarter > now.to + 0.24;
            const clash = now && !lead(s) && tones.some((t) => !now.tones.has(t) && (now.tones.has((t + 1) % 12) || now.tones.has((t + 11) % 12))), bass = now && s.low < 55 && s.quarter > now.from + 0.01 && s.low % 12 !== now.bass % 12 && s.low <= now.bass + 4, long = now && s.quarter - now.from >= Math.max(4, r.barQuarters) - 0.01;
            if (!now || silent || clash || bass || long) { now = { from: s.quarter, to: s.end, bass: s.low, tones: new Set(), dry: 0, count: 0, steps: 0, last: null, broken: false, order: s.order }; spans.push(now); }
            for (const t of tones) if (!lead(s)) now.tones.add(t);
            now.to = Math.max(now.to, s.end);
            now.bass = s.quarter <= now.from + 0.01 ? Math.min(now.bass, s.low) : now.bass;
            now.count++;
            if (dry) now.dry++;
            if (!lead(s) && s.quarter > now.from + 0.01) now.broken = true;
            if (lead(s)) { if (now.last !== null && Math.abs(s.top - now.last) > 0 && Math.abs(s.top - now.last) <= 2) now.steps++; now.last = s.top; }
        }
        spans.forEach((p, i) => {
            const next = spans[i + 1], end = next ? Math.min(next.from, p.to + 0.01) : p.to, joined = next && next.from - p.to < 0.05, dry = p.dry / p.count > 0.3, half = p.steps >= 2;
            const own = style.pedal === 'off' || dry || end - p.from < 0.4 ? 'off' : half ? 'half' : 'harmony';
            const v = ledger.decide({ rule: 'pedal', part: pi, q: p.from, to: end, value: own, on: 'harmony', text: (x) => (x === 'half' ? 'half down' : 'down just after the chord, up with the next'), why: half ? `the melody moves by step over one harmony ${p.steps} times, and would blur` : p.broken ? 'the hand leaves notes that belong to the chord' : 'it joins one chord to the next, and the strings ring' });
            if (v === 'off') return;
            press(clock.at(p.from) + 0.07, p.from, v === 'half' ? 72 : 127);
            press(joined ? clock.at(end) + 0.005 : clock.until(end), end, 0);
        });
    });
    return out;
}
