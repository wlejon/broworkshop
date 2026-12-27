// lettering.js — words as outlines, to be painted, inked, bent or cut: a title, a sign.
//
//   import { build } from '/lib/type/hearth/build.js';
//   import { createLettering, trace } from '/lib/type/lettering.js';
//   const hearth = createLettering(build());                  // any { glyphs, pairs } makeFont() takes
//   const title = hearth.set('The River', { size: 160, x: 960, y: 300, align: 'middle' });
//   for (const letter of title.letters) { trace(ctx, letter.contours); ctx.fill('evenodd'); }
//
// Kerned as the font is. Points are dense, in px, y down, about a baseline at `y`.

/** Contours put into a canvas's path; fill them 'evenodd', or as they are: holes go the other way round. */
export function trace(ctx, contours) {
    ctx.beginPath();
    for (const c of contours) { c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
}

/**
 * `run`: lib/kit/steps.js's, for a picture that is painted again and again and an alphabet that draws a letter when it is asked for
 * (quay.js): a line has no letters until all of its own are drawn, which goes on between the pictures.
 */
export function createLettering({ glyphs, pairs = [] }, { unitsPerEm = 1000, space = 246, run = null } = {}) {
    const wanted = new Set(); let drawing = false;
    function* draw() { yield; for (const g of wanted) { outline(g); wanted.delete(g); yield; } drawing = false; }
    const missing = (text) => { let some = false; for (const char of text) { const g = byCode.get(char.codePointAt(0)); if (g?.drawn === false) { some = true; wanted.add(g); } } if (some && !drawing) { drawing = true; run(draw()); } return some; };
    const byCode = new Map(glyphs.flatMap((g) => g.codes.map((c) => [c, g]))), byName = new Map(glyphs.map((g) => [g.name, g]));
    const closer = new Map(pairs.map((p) => [p.left + ' ' + p.right, p.by])), key = (g) => g.like ?? g.name;
    const outline = (g) => g.contours ?? g.parts.flatMap(({ of, x = 0, y = 0 }) => outline(byName.get(of)).map((c) => c.map(([u, v]) => [u + x, v + y])));
    /** One line of words: { letters: [{ char, x, width, contours }], width }. `align` start, middle or end; `track` px more between letters. */
    const set = (text, { size = 100, x = 0, y = 0, align = 'start', track = 0 } = {}) => {
        if (run && missing(text)) return { width: 1, letters: [] };
        const k = size / unitsPerEm, letters = [];
        let at = 0, last = null;
        for (const char of text.normalize('NFC')) {
            if (char === ' ' || char === '\u00a0') { at += space * k + track; last = null; continue; }
            const g = byCode.get(char.codePointAt(0));
            if (!g) throw new Error(`no letter '${char}' in this alphabet, for '${text}'`);
            if (last) at += (closer.get(key(last) + ' ' + key(g)) ?? 0) * k;
            letters.push({ char, x: at, width: g.advance * k, g }); at += g.advance * k + track; last = g;
        }
        const width = at - (letters.length ? track : 0), from = x - (align === 'middle' ? width / 2 : align === 'end' ? width : 0);
        return { width, letters: letters.map(({ char, x: a, width: w, g }) => ({ char, x: from + a, width: w, contours: outline(g).map((c) => c.map(([u, v]) => [from + a + u * k, y - v * k])) })) };
    };
    return { set };
}
