// hints.js — what the keys do now, in a row: "E to get off   A and D turn it"
// is two deeds, each with its keys drawn as keys.

/** The words of a hint that are keys: a letter by itself where a deed begins or goes on, or one of those with a name. */
const KEYS = /(^|, |and )(Space|Shift|Enter|Delete|Ctrl\+Z|[A-Z])(?=$|[ ,])/g;

/** A deed in pieces: [[whether it is a key, the words]...]. */
export function piecesOf(deed) {
    const all = [];
    let from = 0;
    for (const m of deed.matchAll(KEYS)) {
        const at = m.index + m[1].length;
        if (at > from) all.push([false, deed.slice(from, at)]);
        all.push([true, m[2]]);
        from = at + m[2].length;
    }
    if (from < deed.length) all.push([false, deed.slice(from)]);
    return all;
}

/** Show `hint`, its deeds three spaces apart, in the element `row`. */
export function showHint(row, hint) {
    row.textContent = '';
    for (const deed of hint.split(/ {3,}/).filter(Boolean)) {
        const it = document.createElement('div');
        it.className = 'deed';
        for (const [key, words] of piecesOf(deed)) {
            const piece = document.createElement('span');
            piece.className = key ? 'cap' : 'does';
            piece.textContent = words;
            it.appendChild(piece);
        }
        row.appendChild(it);
    }
}
