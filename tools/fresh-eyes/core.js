// What a person has yet to see, and what everybody's answers say. No files, no page.
//
// brief  { id, purpose, brief, kind: 'image' | 'clip' | 'model' | 'app', alike, measures: [{ key, one, words }],
//          items: [{ id, made: { method, tools, minutes, ... } }] }
// card   { brief, items: [id, ...] }   one thing, or up to SET_OF versions of one thing
// answer { brief, person, items: [id], values: { <key>: 1..5 }, marks } or { ..., pass: true }

export const SET_OF = 10;

function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; ++i) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return (h ^ (h >>> 13)) >>> 0;
}

/** Item -> what the person last said of it: { values } or { pass }. */
export function said(answers, person) {
    const of = new Map();
    for (const a of answers) {
        if (a.person !== person || a.items.length !== 1) continue;
        if (a.pass || Object.keys(a.values || {}).length) of.set(a.items[0], a);
    }
    return of;
}

/**
 * The cards the person has not dealt with, in the order they come. The things of
 * a brief follow each other in the order they were added, so that nothing like
 * what was seen comes back later; a brief that was begun is finished first.
 * They are on one card only when the brief says they are `alike`: versions of one
 * thing, and those are in the person's own order. So are the briefs, but two of one
 * kind do not follow each other while there is another.
 */
export function queue(briefs, answers, person) {
    const known = said(answers, person), left = [];
    for (const b of briefs) {
        const ids = b.items.map((i) => i.id), cards = [];
        if (!b.alike) cards.push(...ids.map((id) => ({ brief: b.id, items: [id] })));
        else {
            ids.sort((x, y) => hash(person + x) - hash(person + y));
            for (let i = 0; i < ids.length; i += SET_OF) cards.push({ brief: b.id, items: ids.slice(i, i + SET_OF) });
        }
        const open = cards.filter((c) => c.items.some((id) => !known.has(id)));
        if (open.length) left.push({ kind: b.kind, cards: open, begun: ids.some((id) => known.has(id)), at: hash(person + b.id) });
    }
    left.sort((a, b) => b.begun - a.begun || a.at - b.at);
    const out = [];
    for (let last = ''; left.length;) {
        const i = left[0].begun ? 0 : Math.max(0, left.findIndex((b) => b.kind !== last)), [next] = left.splice(i, 1);
        out.push(...next.cards);
        last = next.kind;
    }
    return out;
}

/** What the answers say, each measure by itself: there is no one score. */
export function summary(briefs, answers) {
    const people = [...new Set(answers.map((a) => a.person))].sort(), by = new Map(people.map((p) => [p, said(answers, p)])), methods = {};
    const out = briefs.map((b) => ({
        brief: b,
        items: b.items.map((item) => {
            const stars = {}, method = (methods[item.made.method] = methods[item.made.method] || {});
            for (const { key } of b.measures) {
                stars[key] = people.map((person) => ({ person, stars: ((by.get(person).get(item.id) || {}).values || {})[key] })).filter((s) => s.stars);
                (method[key] = method[key] || []).push(...stars[key]);
            }
            return {
                item, stars, skipped: people.filter((p) => (by.get(p).get(item.id) || {}).pass),
                marks: answers.flatMap((a) => (a.marks || []).filter((m) => m.item === item.id).map((m) => ({ ...m, person: a.person }))),
            };
        }),
    }));
    return { briefs: out, methods, people };
}
