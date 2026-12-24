// What to show a person next, and what everybody's answers say. No files, no page.
//
// study  { name, title, clips: [{ id, subject, source, real, sound, w, h }], tries: [{ id, title, app, ask }] }
// card   { kind: 'look' | 'try', clips: [id] } | { kind: 'pair', clips: [left, right] }, repeat: bool| { kind: 'pair', clips: [left, right] }, repeat: bool
// answer { person, kind, clips, repeat, looks, moves, sounds, marks: [{ clip, t, x, y, say }] }
//        a look's values are 1 (fake) .. 5 (real); a pair's -1 (left), 0 (same), 1 (right).
//        a try's done and easy are 1 (no, confusing) .. 3 (yes, easy); its marks have no clip.
//        An aspect the person left alone is absent.

export const ASPECTS = ['looks', 'moves', 'sounds'];
const REPEAT_EVERY = 6;   // one card in six is one the person had before
const REPEAT_GAP = 4;     // and at least this many cards ago

export const cardKey = (c) => c.kind + ':' + c.clips.slice().sort().join('|');

function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; ++i) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return (h ^ (h >>> 13)) >>> 0;
}

/** Every card of a study: each clip alone, and each two clips of one subject. */
export function cardsOf(study) {
    const out = study.clips.map((c) => ({ kind: 'look', clips: [c.id] }));
    study.clips.forEach((a, i) => {
        for (const b of study.clips.slice(i + 1)) {
            if (a.subject === b.subject) out.push({ kind: 'pair', clips: [a.id, b.id] });
        }
    });
    for (const a of study.tries) out.push({ kind: 'try', clips: [a.id] });
    return out;
}

export function progress(study, answers, person) {
    const cards = cardsOf(study);
    const seen = new Set(answers.filter((a) => a.person === person).map(cardKey));
    return { done: cards.filter((c) => seen.has(cardKey(c))).length, of: cards.length };
}

/**
 * The person's next card, or null when they have had them all: the one the
 * fewest people have answered, in an order of the person's own. Now and then
 * a card they had before comes back, a pair with its sides changed.
 */
export function nextCard(study, answers, person) {
    const ids = new Set([...study.clips, ...study.tries].map((c) => c.id));
    const mine = answers.filter((a) => a.person === person && a.clips.every((id) => ids.has(id)));
    if (mine.length % REPEAT_EVERY === REPEAT_EVERY - 1) {
        const twice = new Set(mine.filter((a) => a.repeat).map(cardKey));
        const old = mine.slice(0, -REPEAT_GAP).find((a) => a.kind !== 'try' && !a.repeat && !twice.has(cardKey(a)));
        if (old) return { kind: old.kind, clips: old.clips.slice().reverse(), repeat: true };
    }
    const seen = new Set(mine.map(cardKey)), counts = new Map();
    for (const a of answers) counts.set(cardKey(a), (counts.get(cardKey(a)) || 0) + 1);
    let best = null, bestRank = null;
    for (const c of cardsOf(study)) {
        const key = cardKey(c);
        if (seen.has(key)) continue;
        const rank = [counts.get(key) || 0, hash(person + '/' + key)];
        if (!best || rank[0] < bestRank[0] || (rank[0] === bestRank[0] && rank[1] < bestRank[1])) { best = c; bestRank = rank; }
    }
    if (!best) return null;
    const flip = best.kind === 'pair' && (hash(person + '/side/' + cardKey(best)) & 1);
    return { kind: best.kind, clips: flip ? best.clips.slice().reverse() : best.clips, repeat: false };
}

/** A pair's answer as the clip preferred: its id, 'same', or undefined. */
export function preferred(a, aspect) {
    const v = a[aspect];
    return v === undefined ? undefined : v === 0 ? 'same' : a.clips[v < 0 ? 0 : 1];
}

/** How often two answers to one card agree: a look within a step, a pair exactly. */
function agreement(pairs) {
    const out = {};
    for (const aspect of ASPECTS) {
        let same = 0, of = 0;
        for (const [a, b] of pairs) {
            if (a[aspect] === undefined || b[aspect] === undefined) continue;
            ++of;
            if (a.kind === 'pair' ? preferred(a, aspect) === preferred(b, aspect) : Math.abs(a[aspect] - b[aspect]) <= 1) ++same;
        }
        if (of) out[aspect] = { same, of };
    }
    return out;
}

/** What the answers say, as they were given: nothing here is one score. */
export function summary(study, answers) {
    const first = answers.filter((a) => !a.repeat);
    const clips = study.clips.map((clip) => {
        const looks = {}, against = {};
        for (const a of first) {
            if (!a.clips.includes(clip.id)) continue;
            for (const aspect of ASPECTS) {
                if (a[aspect] === undefined) continue;
                if (a.kind === 'look') { (looks[aspect] = looks[aspect] || {})[a.person] = a[aspect]; continue; }
                const t = against[aspect] = against[aspect] || { won: 0, lost: 0, same: 0 };
                const p = preferred(a, aspect);
                ++t[p === 'same' ? 'same' : p === clip.id ? 'won' : 'lost'];
            }
        }
        const marks = [];
        for (const a of answers) for (const m of a.marks || []) if (m.clip === clip.id) marks.push({ ...m, person: a.person });
        return { clip, looks, against, marks: marks.sort((a, b) => a.t - b.t) };
    });
    const tries = study.tries.map((attempt) => ({ attempt, answers: first.filter((a) => a.kind === 'try' && a.clips[0] === attempt.id) }));
    const people = [...new Set(answers.map((a) => a.person))].sort();
    const withSelf = people.map((person) => ({ person, agree: agreement(answers.filter((a) => a.repeat && a.person === person)
        .map((r) => [first.find((a) => a.person === person && cardKey(a) === cardKey(r)), r]).filter(([a]) => a)) }));
    const between = [];
    first.forEach((a, i) => { for (const b of first.slice(i + 1)) if (a.person !== b.person && cardKey(a) === cardKey(b)) between.push([a, b]); });
    return { people, clips, tries, withSelf, withOthers: agreement(between) };
}
