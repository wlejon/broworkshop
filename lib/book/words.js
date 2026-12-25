// words.js — a text with a little markup as the pieces lines are made of, measured as the page will draw them.
//
//   const measure = createMeasure(host);                      // `host`: an element in the page with the book's style
//   const { pieces, notes, space } = measure.pieces('The *warden* pear.[^Or so I was told.]', { role: 'text', number: () => 7 });
//
// `*italic*`, `^small capitals^`, `[^a note]`, which may have markup of its own, `{words|name}` words of the classes
// `go` and `go-name`, for a page where they do something, `~` a space no line breaks at, and a backslash before any of these where it is meant. A piece's `parts` ({ cls, text }) are what it looks like.

// Where no line breaks is known once the pieces are cut: from there a space that may not break is as wide, and gives as much, as any other.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\u00a0/g, ' ');
const html = (parts) => parts.map(({ cls, text }) => (cls ? `<span class="${cls}">${esc(text)}</span>` : esc(text))).join('');

/** Markup as runs: [{ cls, text }] and [{ note }]. */
export function runsOf(source) {
    const runs = [], on = new Set(); let text = '';
    const put = () => { if (text) runs.push({ cls: [...on].sort().join(' '), text }); text = ''; }, turn = (c) => { put(); if (!on.delete(c)) on.add(c); };
    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (c === '\\' && i + 1 < source.length) text += source[++i];
        else if (c === '*') turn('it'); else if (c === '^') turn('sc'); else if (c === '~') text += '\u00a0';
        else if (c === '{') {
            const said = /^\{([^{}|]+)\|([\w-]+)\}/.exec(source.slice(i)); if (!said) throw new Error(`{words|name} is not closed or has no name: ${source.slice(i, i + 40)}`);
            put(); const cls = `go go-${said[2]}`; for (const r of runsOf(said[1])) runs.push({ cls: [cls, r.cls, ...on].filter(Boolean).join(' '), text: r.text }); i += said[0].length - 1;
        } else if (c === '[' && source[i + 1] === '^') {
            let deep = 1, k = i + 2; while (k < source.length && deep) { if (source[k] === '\\') k++; else if (source[k] === '[') deep++; else if (source[k] === ']') deep--; k++; }
            if (deep) throw new Error(`a note is not closed: ${source.slice(i, i + 40)}`);
            put(); runs.push({ note: source.slice(i + 2, k - 1) }); i = k - 1;
        } else text += c === '\n' ? ' ' : c;
    }
    put(); if (on.size) throw new Error(`*, ^ or their like is not closed: ${source.slice(0, 40)}`);
    return runs;
}

// How far a character may hang out of the line, as shares of its own width: what is small and light hangs most.
const RIGHT = { '.': 0.75, ',': 0.75, '-': 0.6, '\u2010': 0.6, '\u2013': 0.35, '\u2014': 0.2, ';': 0.4, ':': 0.5, '\u201d': 0.55, '\u2019': 0.7, ')': 0.15, '!': 0.25, '?': 0.15, r: 0.08, v: 0.06, w: 0.05, y: 0.06, f: 0.04, k: 0.04, t: 0.05 };
const LEFT = { '\u201c': 0.55, '\u2018': 0.7, '(': 0.15, T: 0.06, V: 0.06, W: 0.05, Y: 0.07, A: 0.05, v: 0.06, w: 0.05, y: 0.05, '\u2014': 0.2 };

/**
 * `lang`; `divide`: words and where they may be divided ({ grandmother: 'grand-mother', tidy: 'tidy' }), before the rules
 * of the language; `before`, `after`: the fewest letters either side; `cost` of dividing one.
 */
export function createMeasure(host, { lang = 'en', divide = {}, before = 2, after = 3, cost = 60 } = {}) {
    const known = new Map(), box = document.createElement('div'); box.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;width:max-content'; box.setAttribute('aria-hidden', 'true');
    /** The widths of many bits of markup at once, in the type of `role`. */
    const widths = (role, list) => {
        const fresh = [...new Set(list)].filter((s) => !known.has(role + '|' + s));
        if (fresh.length) {
            box.innerHTML = fresh.map((s) => `<div style="width:max-content;white-space:pre" class="${role}"><span>${s}</span></div>`).join(''); host.append(box); flushLayout();
            fresh.forEach((s, i) => known.set(role + '|' + s, box.children[i].firstChild.getBoundingClientRect().width)); box.remove();
        }
        return list.map((s) => known.get(role + '|' + s));
    };
    const flushLayout = () => box.offsetWidth;

    /** A run of one word cut where a line may break: [{ text, break, hyphen }], the last without `break`. */
    const cut = (text, whole) => {
        const out = [];
        for (const [k, part] of text.split(/(?<=[\u2014\u2013])|(?<=\p{L}-)(?=\p{L})/u).entries()) {
            if (k) Object.assign(out.at(-1), { break: 25, hyphen: false });
            const [, open, word, close] = /^([^\p{L}]*)([\p{L}\u00ad]*)(.*)$/su.exec(part), lower = word.toLowerCase(), own = Object.hasOwn(divide, lower) ? divide[lower] : null;
            // A word that is joined by a hyphen already is divided there and nowhere else.
            let parts = whole.includes('-') && own === null || word.length < before + after || /\p{Lu}.*\p{Lu}/u.test(word) ? [word] : own !== null ? own.split('-').reduce((list, p) => [...list, word.slice(list.join('').length, list.join('').length + p.length)], []) : bro.text.hyphenate(word, lang);
            if (parts.length > 1) { const joined = []; let at = 0; for (const p of parts) { if (joined.length && (at < before || word.length - at < after)) joined[joined.length - 1] += p; else joined.push(p); at += p.length; } parts = joined; }
            parts.forEach((p, i) => out.push({ text: (i ? '' : open) + p + (i === parts.length - 1 ? close : ''), ...(i < parts.length - 1 ? { break: cost + (/^\p{Lu}/u.test(word) ? 60 : 0) + (parts.slice(0, i + 1).join('').length < 3 ? 30 : 0), hyphen: true } : {}) }));
        }
        return out.filter((p, i) => p.text || i === 0);
    };

    /** A source in the type of `role`: its pieces, and the notes it calls, each at its piece. `number()` numbers a note; `before` is what a note has before its first word. */
    const pieces = (source, { role = 'text', number = () => 1, before: mark = '' } = {}) => {
        const words = [mark ? [{ cls: 'num', text: mark, whole: true }] : []], notes = [];
        for (const run of runsOf(source.trim().replace(/\s*\n\s*/g, ' '))) {
            if (run.note !== undefined) { const n = number(); notes.push({ number: n, source: run.note, word: words.length - 1 }); words.at(-1).push({ cls: 'call', text: String(n), whole: true }); continue; }
            run.text.split(/( +)/).forEach((t) => { if (/^ +$/.test(t)) { if (words.at(-1).length) words.push([]); } else if (t) words.at(-1).push({ cls: run.cls, text: t }); });
        }
        if (!words.at(-1).length) words.pop();
        const out = [], first = [], want = [];
        words.forEach((word, k) => {
            const whole = word.filter((p) => p.cls !== 'call').map((p) => p.text).join(''); let list = [{ parts: [] }];
            word.forEach((p) => { if (p.whole) { list.at(-1).parts.push(p); return; } cut(p.text, whole).forEach((c, i) => { if (i) list.push({ parts: [] }); const at = list.at(-1); at.parts.push({ cls: p.cls, text: c.text }); if (c.break !== undefined) Object.assign(at, { break: c.break, hyphen: c.hyphen }); }); });
            first[k] = out.length; let so = [];
            list.forEach((p, i) => { so = [...so, ...p.parts]; const said = p.parts.filter((q) => q.cls !== 'call'); out.push({ ...p, word: k, text: said.map((q) => q.text).join(''), space: i === list.length - 1 && k < words.length - 1, so: html(so) }); });
        });
        for (const p of out) { const a = [...p.parts[0].text][0] ?? '', z = p.parts.at(-1), b = [...z.text].at(-1) ?? ''; p.ends = [html([{ cls: p.parts[0].cls, text: a }]), html([{ cls: z.cls, text: b }]), html([{ cls: z.cls, text: '-' }])]; p.chars = [a, z.cls === 'call' ? '' : b]; want.push(p.so, ...p.ends); }
        const w = widths(role, [...want, 'n n', 'nn']), space = w.at(-2) - w.at(-1);
        out.forEach((p, i) => {
            const [so, a, b, dash] = w.slice(i * 4, i * 4 + 4); p.w = so - (i && out[i - 1].word === p.word ? w[(i - 1) * 4] : 0);
            p.left = (LEFT[p.chars[0]] ?? 0) * a; p.right = p.parts.at(-1).cls === 'call' ? 0 : (RIGHT[p.chars[1]] ?? 0) * b; if (p.hyphen) { p.hyphen = dash; p.hangs = dash * RIGHT['-']; } else delete p.hyphen;
            delete p.so; delete p.ends; delete p.chars;
        });
        for (const note of notes) { let i = first[note.word]; while (!out[i].parts.some((q) => q.cls === 'call' && q.text === String(note.number))) i++; note.piece = i; delete note.word; }
        return { pieces: out, notes, space };
    };
    return { pieces, widths };
}
