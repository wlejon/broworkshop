// guitar.js — can a hand play it? Every note gets a string and a fret, the notes that
// ring keep theirs, and the way through the piece that moves the hand least is taken.
// What no hand can do is said, with where and why.

const S = bro.score;

const OPEN = { guitar: [40, 45, 50, 55, 59, 64], 'bass guitar': [28, 33, 38, 43], banjo: [48, 55, 59, 62] };
const LENGTH = { 'bass guitar': 864, banjo: 670 };

/** Millimetres between two frets on a string `long` millimetres long. */
export const reach = (low, high, long) => (long || 650) * (2 ** (-low / 12) - 2 ** (-high / 12));

/**
 * A part's hand: { places: [{bar, at, time, position, notes: [{midi, string, fret, finger}]}], findings }.
 * Strings are counted from the highest, 1, as players do. `tuning` is the open
 * strings from the lowest ('D2 A2 D3 G3 B3 E4'), `capo` a fret, `comfort` and `most`
 * the stretch in millimetres that is easy, and that is possible at all.
 */
export function fretting(score, part, options) {
    const pi = typeof part === 'number' ? part : part === undefined ? 0 : score.parts.findIndex((p) => p.name === part), p = score.parts[pi];
    if (!p) throw new RangeError(`lib/compose: there is no part '${part}'`);
    const kind = OPEN[p.instrument] ? p.instrument : 'guitar', o = Object.assign({ capo: 0, comfort: 98, most: 122, frets: 19, width: 60 }, options), long = LENGTH[kind] || 650;
    const open = (o.tuning ? (typeof o.tuning === 'string' ? o.tuning.trim().split(/\s+/) : o.tuning).map((x) => S.midiOf(S.pitch(x))) : OPEN[kind]).map((m) => m + o.capo), strings = open.length;

    // Strokes by time: notes tied on ring on, and are not struck again.
    const strokes = new Map(), tied = new Map();
    for (const x of [...score.events(pi)].sort((a, b) => a.time.cmp(b.time))) {
        if (x.event.grace) continue;
        for (const n of x.event.notes) {
            const midi = S.midiOf(n), from = x.time.valueOf(), to = from + x.event.length.valueOf(), id = `${x.voice}/${midi}`, before = tied.get(id);
            if (before && Math.abs(before.to - from) < 1e-9) { before.to = to; if (!n.tie) tied.delete(id); continue; }
            const note = { midi, to, voice: x.voice };
            if (n.tie) tied.set(id, note);
            const k = String(x.time);
            if (!strokes.has(k)) strokes.set(k, { bar: x.bar, at: x.at, time: from, notes: [] });
            // Two voices on one note are one string.
            const same = strokes.get(k).notes.find((y) => y.midi === midi);
            if (same) { same.to = Math.max(same.to, to); if (n.tie) tied.set(id, same); } else strokes.get(k).notes.push(note);
        }
    }
    const list = [...strokes.values()].sort((a, b) => a.time - b.time);

    const holds = (held, position) => {
        const down = held.map((h, s) => (h && h.fret > 0 ? { s, fret: h.fret } : null)).filter(Boolean);
        if (!down.length) return { cost: 0, position, wide: 0 };
        const low = Math.min(...down.map((d) => d.fret)), high = Math.max(...down.map((d) => d.fret)), wide = reach(low, high, long), first = down.filter((d) => d.fret === low), rest = down.length - first.length;
        let fingers = down.length, cost = 0;
        if (wide > o.most || high > o.frets) return null;
        if (fingers > 4 || first.length > 2) {
            // One finger flat across; what is under it cannot ring open.
            const [a, z] = [first[0].s, first[first.length - 1].s];
            if (held.some((h, s) => s > a && s < z && h && h.fret === 0)) return null;
            fingers = 1 + rest;
            cost += 1.5;
        }
        if (fingers > 4) return null;
        return { cost: cost + down.length * 0.15 + Math.max(0, wide - o.comfort) * 0.25 + (high > 12 ? (high - 12) * 0.4 : 0), position: low, wide };
    };

    // A few of the best hands are followed from stroke to stroke.
    let hands = [{ held: open.map(() => null), position: 1, cost: 0, back: null }];
    const said = [];
    for (const stroke of list) {
        const next = [];
        const follow = (drop) => {
            for (const h of hands) {
                const ringing = h.held.map((x) => (x && !drop && x.to > stroke.time + 1e-9 ? x : null));
                const lay = (i, held, struck) => {
                    if (next.length > 6000) return;
                    if (i === stroke.notes.length) {
                        const hand = holds(held, h.position);
                        if (!hand) return;
                        const jump = Math.abs(hand.position - h.position), time = h.stroke ? stroke.time - h.stroke.time : 1;
                        next.push({ held, struck, position: hand.position, wide: hand.wide, jump, cut: drop && h.held.some((x) => x && x.to > stroke.time + 1e-9), cost: h.cost + hand.cost + (jump > 1 ? jump * 0.5 / Math.max(0.15, Math.min(1, time * 2)) : jump * 0.1) + (drop ? 6 : 0), back: h, stroke });
                        return;
                    }
                    const n = stroke.notes[i];
                    for (let s = 0; s < strings; s++) {
                        const fret = n.midi - open[s];
                        if (fret < 0 || fret > o.frets || struck.some((x) => x.s === s)) continue;
                        // A string that still rings is not taken, unless by the same note.
                        if (ringing[s] && ringing[s].midi !== n.midi) continue;
                        const now = held.slice();
                        now[s] = { midi: n.midi, fret, to: n.to };
                        lay(i + 1, now, [...struck, { s, fret, midi: n.midi }]);
                    }
                };
                lay(0, ringing, []);
            }
        };
        follow(false);
        if (!next.length) follow(true);
        if (!next.length) {
            const names = stroke.notes.map((n) => S.pitchName(S.spell(n.midi, score.bars[stroke.bar].key.fifths))).join(' ');
            said.push({ stroke, rule: 'unplayable', severity: 'error', text: `${names} cannot be held together`, why: stroke.notes.length > strings ? `there are ${strings} strings` : 'no hand reaches them on strings of their own', try: 'leave one out, or put one an octave away' });
            hands = hands.map((h) => Object.assign({}, h, { held: open.map(() => null) }));
            continue;
        }
        next.sort((a, b) => a.cost - b.cost);
        // Hands that are the same from here on are one.
        const seen = new Set();
        hands = next.filter((h) => { const id = h.held.map((x) => (x ? x.fret : '-')).join() + `/${h.position}`; if (seen.has(id)) return false; seen.add(id); return true; }).slice(0, o.width);
    }

    const places = [], findings = [];
    const say = (stroke, rule, severity, text, why, more) => findings.push({ rule, severity, bar: stroke.bar, at: stroke.at, voices: [p.name], text: `bar ${score.bars[stroke.bar].number}, beat ${Math.round((stroke.at.valueOf() * score.bars[stroke.bar].time.unit + 1) * 100) / 100}: ${text}`, why, try: more });
    for (let h = hands[0]; h && h.stroke; h = h.back) {
        const down = h.held.map((x, s) => ({ s, fret: x ? x.fret : 0 })).filter((d) => d.fret > 0).sort((a, b) => a.fret - b.fret || a.s - b.s), finger = new Map();
        const flat = down.length > 4 || down.filter((d) => d.fret === down[0].fret).length > 2;
        let last = 0;
        // A finger to a fret from the first on, and the next finger where two share one.
        down.forEach((d, i) => {
            if (!(flat && i && d.fret === down[0].fret)) last = Math.min(4 - Math.min(3, down.length - 1 - i), Math.max(last + 1, d.fret - h.position + 1));
            finger.set(d.s, Math.max(1, last));
        });
        places.unshift({
            bar: h.stroke.bar, at: h.stroke.at, time: h.stroke.time, position: h.position, stretch: Math.round(h.wide),
            notes: h.struck.map((x) => ({ midi: x.midi, string: strings - x.s, fret: x.fret + (x.fret ? o.capo : 0), finger: x.fret ? finger.get(x.s) : 0 })).sort((a, b) => a.midi - b.midi),
        });
        if (h.wide > o.comfort) say(h.stroke, 'stretch', 'warning', `the hand spans ${Math.round(h.wide / 10)} cm, frets ${Math.min(...down.map((d) => d.fret))} to ${Math.max(...down.map((d) => d.fret))}`, 'few hands do that without strain', 'let a note go sooner, or move one by an octave');
        if (h.cut) say(h.stroke, 'cut-short', 'hint', 'a note has to stop ringing for the next', 'its string or its finger is needed', 'write it as long as it can sound');
        const time = h.back && h.back.stroke ? (h.stroke.time - h.back.stroke.time) * 4 : 9;
        if (h.jump > 5 && time < 0.6 && !h.back.held.every((x) => !x || !x.fret || x.to <= h.stroke.time + 1e-9)) say(h.stroke, 'shift', 'warning', `the hand jumps ${h.jump} frets while a note is held`, 'the held note is torn off', 'an open string in between gives it time');
    }
    for (const x of said) say(x.stroke, x.rule, x.severity, x.text, x.why, x.try);
    findings.sort((a, b) => a.bar - b.bar || a.at.cmp(b.at));
    return { places, findings };
}

/** The score, copied, with the fingers of the left hand written at its notes. */
export function fingered(score, part, options) {
    const s = score.clone(), pi = typeof part === 'number' ? part : Math.max(0, s.parts.findIndex((p) => p.name === part)), at = new Map(fretting(s, pi, options).places.map((x) => [x.time, x]));
    for (const x of s.events(pi)) {
        const place = x.event.grace || !x.event.notes.length ? null : at.get(x.time.valueOf()), found = place && x.event.notes.map((n) => place.notes.find((y) => y.midi === S.midiOf(n)));
        if (found && found.every(Boolean)) x.event.fingering = found.map((y) => y.finger);
    }
    return s;
}
export const FRETTED = Object.keys(OPEN);
