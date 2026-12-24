// What to show a person next, and what everybody's answers say. No files, no page.
//
// brief  { id, brief, kind: 'image' | 'clip' | 'model' | 'app', measures: [{ key, one, low, high, two }],
//          items: [{ id, made: { method, tools, minutes, ... } }] }
// card   { brief, items: [id] or [left, right], repeat }
// answer { brief, person, items, repeat, values: { <key>: 1..5 alone, -1 | 0 | 1 of two }, marks } or { ..., pass: true }

const TIMES = 3;          // how many pairs of a brief one thing is in, for one person
const REPEAT_EVERY = 8;   // one card in eight is one the person had before
const REPEAT_GAP = 5;     // and at least this many cards ago

export const cardKey = (c) => c.brief + ':' + c.items.slice().sort().join('|');

function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; ++i) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return (h ^ (h >>> 13)) >>> 0;
}

/**
 * The person's next card, or null when there is nothing new for them. Things of
 * one brief are shown two at a time; a lone one, or an app, by itself. What the
 * person has seen least comes first, not the same brief twice running if there
 * is another. A brief they passed on does not come back.
 */
export function nextCard(briefs, answers, person) {
    const known = new Map(briefs.map((b) => [b.id, new Set(b.items.map((i) => i.id))]));
    const mine = answers.filter((a) => a.person === person && known.has(a.brief) && a.items.every((id) => known.get(a.brief).has(id)));
    const passed = new Set(mine.filter((a) => a.pass).map((a) => a.brief)), last = mine.length ? mine[mine.length - 1].brief : '';
    if (mine.length % REPEAT_EVERY === REPEAT_EVERY - 1) {
        const twice = new Set(mine.filter((a) => a.repeat).map(cardKey));
        const kinds = new Map(briefs.map((b) => [b.id, b.kind]));
        const old = mine.slice(0, -REPEAT_GAP).find((a) => !a.repeat && kinds.get(a.brief) !== 'app' && !passed.has(a.brief) && !twice.has(cardKey(a)));
        if (old) return { brief: old.brief, items: old.items.slice().reverse(), repeat: true };
    }
    const seen = new Set(mine.map(cardKey)), times = new Map(), others = new Map();
    for (const a of mine) if (!a.repeat) for (const id of a.items) times.set(id, (times.get(id) || 0) + 1);
    for (const a of answers) others.set(cardKey(a), (others.get(cardKey(a)) || 0) + 1);
    const n = (id) => times.get(id) || 0;
    let best = null, rank = null;
    const offer = (brief, items) => {
        const card = { brief: brief.id, items }, key = cardKey(card);
        if (seen.has(key)) return;
        const r = [items.reduce((s, id) => s + n(id), 0) / items.length, +(brief.id === last), others.get(key) || 0, hash(person + '/' + key)];
        const i = rank ? r.findIndex((v, k) => v !== rank[k]) : 0;
        if (!rank || (i >= 0 && r[i] < rank[i])) { best = card; rank = r; }
    };
    for (const b of briefs) {
        if (passed.has(b.id)) continue;
        if (b.kind === 'app' || b.items.length === 1) { for (const i of b.items) offer(b, [i.id]); continue; }
        const open = b.items.filter((i) => n(i.id) < TIMES);
        open.forEach((x, i) => { for (const y of open.slice(i + 1)) offer(b, [x.id, y.id]); });
    }
    if (!best) return null;
    if (best.items.length === 2 && (hash(person + '/side/' + cardKey(best)) & 1)) best.items.reverse();
    return { ...best, repeat: false };
}

/** Whom a pair's answer prefers: an item's id, 'same', or undefined. */
export function preferred(a, key) {
    const v = a.values && a.values[key];
    return v === undefined || a.items.length < 2 ? undefined : v === 0 ? 'same' : a.items[v < 0 ? 0 : 1];
}

function agree(pairs) {
    let same = 0, of = 0;
    for (const [a, b] of pairs) {
        for (const key in a.values || {}) {
            if (!b.values || b.values[key] === undefined) continue;
            ++of;
            if (a.items.length === 2 ? preferred(a, key) === preferred(b, key) : Math.abs(a.values[key] - b.values[key]) <= 1) ++same;
        }
    }
    return { same, of };
}

/** What the answers say, each measure by itself: there is no one score. */
export function summary(briefs, answers) {
    const first = answers.filter((a) => !a.repeat && !a.pass);
    const tally = () => ({ won: 0, lost: 0, same: 0, alone: [] });
    const methods = {};
    const out = briefs.map((b) => {
        const here = first.filter((a) => a.brief === b.id);
        const items = b.items.map((item) => {
            const by = {};
            for (const { key } of b.measures) {
                const t = by[key] = tally(), m = ((methods[item.made.method] = methods[item.made.method] || {})[key] = methods[item.made.method][key] || tally());
                for (const a of here) {
                    if (!a.items.includes(item.id) || a.values[key] === undefined) continue;
                    if (a.items.length === 1) { t.alone.push(a.values[key]); m.alone.push(a.values[key]); continue; }
                    const p = preferred(a, key), how = p === 'same' ? 'same' : p === item.id ? 'won' : 'lost';
                    ++t[how]; ++m[how];
                }
            }
            const marks = answers.filter((a) => a.brief === b.id).flatMap((a) => (a.marks || []).filter((m) => m.item === item.id).map((m) => ({ ...m, person: a.person })));
            return { item, by, marks };
        });
        return { brief: b, items, passes: answers.filter((a) => a.brief === b.id && a.pass).map((a) => a.person) };
    });
    const firstOf = (a) => first.find((f) => f.person === a.person && cardKey(f) === cardKey(a));
    const people = [...new Set(answers.map((a) => a.person))].sort();
    const between = [];
    first.forEach((a, i) => { for (const b of first.slice(i + 1)) if (a.person !== b.person && cardKey(a) === cardKey(b)) between.push([a, b]); });
    return {
        briefs: out, methods, people, withOthers: agree(between),
        withSelf: people.map((person) => ({ person, ...agree(answers.filter((a) => a.repeat && !a.pass && a.person === person).map((r) => [firstOf(r), r]).filter(([f]) => f)) })),
    };
}
