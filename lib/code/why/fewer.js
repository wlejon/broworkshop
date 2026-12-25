// fewer.js — delta debugging: of a list, the fewest things with which something still holds.

/**
 * Take out of `items` as many as can go while `holds(kept)`, a promise of true or false, stays true: large parts first, from the end, then ever smaller ones, down to
 * one by one. What is left cannot do without any one of its things, as far as `holds` was asked. That it holds for all of them is taken as known; `whole: false` does not ask for none at all.
 */
export async function fewest(items, holds, { whole = true } = {}) {
    let kept = items.slice();
    for (let size = whole ? kept.length : Math.ceil(kept.length / 2); size >= 1 && kept.length;) {
        let did = false;
        for (let end = kept.length; end > 0;) {
            const from = Math.max(0, end - size), next = [...kept.slice(0, from), ...kept.slice(end)];
            if ((next.length || whole) && next.length < kept.length && await holds(next)) { kept = next; did = true; }
            end = from;
        }
        // One by one it goes on until nothing goes: what was needed by something that is gone can go now.
        if (size === 1) { if (!did) break; } else size = Math.min(size, kept.length) >> 1 || 1;
        if (!whole && kept.length <= 1) break;
    }
    return kept;
}
