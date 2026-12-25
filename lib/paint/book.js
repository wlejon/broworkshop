// book.js — a picture book: the same characters over several pictures of one story, each painted from its sentence, and its words under it.
//
//   const book = bookOf({ title: 'The Goose Nobody Lost', cast: { Nell: { kind: 'girl', ... } }, pages: [{ say: 'Nell feeds five hens in the farmyard', text: '...' }] });
//   const made = [];
//   for (const page of book.pages) made.push(await paintPage(page));                 // { page, it, image }
//   writeFile('book.pdf', printed(book, made.map((m) => m.image)));                   // or look.write(seenAgain(made, 'Nell'), 'nell.png')
//
// `say` is for scene.js, plain and short: who, doing what, where, when. `text` is for whoever reads the book, and says what the picture does not.
// A page may have a `mood`, a `composition`, a `style` or a `seed` of its own.
import { cropped, together } from '/lib/paint/look.js';
import { boxOf, createPainting } from '/lib/paint/painting.js';
import { paintingOf } from '/lib/paint/scene.js';
import { addCharacter } from '/lib/paint/sentence.js';

/** A book whose `cast` { name: who } is made known to sentences (addCharacter() of sentence.js), its pages numbered from 1. */
export function bookOf({ title, by = '', cast = {}, pages, style = 'gouache' }) {
    if (!title || !pages?.length) throw new TypeError('a book has a title and pages');
    const bad = pages.findIndex((q) => !q.say || !q.text);
    if (bad >= 0) throw new TypeError(`page ${bad + 1} wants both: say (what is in the picture) and text (what is read)`);
    for (const [name, who] of Object.entries(cast)) addCharacter(name, who);
    return { title, by, style, cast: Object.keys(cast), pages: pages.map((q, i) => ({ style, ...q, number: i + 1 })) };
}

/** A page's picture worked out and not painted: what paintingOf() gives. */
export const planPage = ({ say, style, mood = null, composition = null, seed = null }) => paintingOf(say, { style, mood, composition, seed });

/** A page painted: { page, it, image }, `scale` px of the image to one of the page's 1200. */
export async function paintPage(page, { scale = 0.8 } = {}) {
    const it = planPage(page), p = await createPainting({ ...it.sheet, scale, keeps: 0 });
    try { it.paint(p); const im = p.image(); return { page, it, image: new ImageData(im.data.slice(), im.width, im.height) }; } finally { p.destroy(); }
}

/** One character on every painted page they are on, side by side at one height: whether they are the same each time is seen here and nowhere else. */
export function seenAgain(made, name, { tall = 300, across = 4 } = {}) {
    const who = name.toLowerCase(), list = [];
    for (const { page, it, image } of made) {
        if (!it.group.members.some((m) => m.called === who)) continue;
        const outline = it.group.outline(who);
        if (outline.length < 3) continue;
        const k = image.width / it.sheet.width, [x, y, w, h] = boxOf(outline, 14).map((v) => v * k);
        list.push({ name: `page ${page.number}`, image: cropped(image, [x, y, w, h], { scale: tall / h }) });
    }
    if (!list.length) throw new Error(`${name} is on none of these pages`);
    return together(list, { across: Math.min(across, list.length) });
}

/**
 * The book as a PDF, its bytes: a cover with the picture of page `cover` on it, then a page to each picture with its words under it. `images` are
 * ImageData in the order of the pages. What a picture shows is its text for whoever cannot see it.
 */
export function printed(book, images, { cover = 1 } = {}) {
    if (images.length !== book.pages.length) throw new RangeError(`${book.pages.length} pages want as many pictures, not ${images.length}`);
    const all = document.createElement('div');
    all.style.cssText = 'position:fixed;left:-20000px;top:0;width:260mm;background:#fbf7ee;color:#2f2a28;font-family:Georgia,"Times New Roman",serif;';
    const put = (tag, css, text = '') => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; };
    const picture = (im, said, wide) => {
        const c = put('canvas', `display:block;width:${wide}mm;height:${wide * im.height / im.width}mm;margin:0 auto;`);
        c.width = im.width; c.height = im.height;
        c.getContext('2d').putImageData(im, 0, 0);
        c.setAttribute('aria-label', said);
        return c;
    };
    const sheet = (first) => { const e = put('section', `box-sizing:border-box;width:260mm;height:229.8mm;padding:14mm 0 0;overflow:hidden;background:#fbf7ee;text-align:center;${first ? '' : 'break-before:page;'}`); all.append(e); return e; };
    const front = sheet(true), chosen = book.pages[cover - 1];
    if (!chosen) throw new RangeError(`there is no page ${cover} for the cover`);
    front.append(put('h1', 'margin:4mm 20mm 8mm;font-size:34pt;font-weight:normal;line-height:1.15;', book.title), picture(images[cover - 1], chosen.say, 190));
    if (book.by) front.append(put('p', 'margin:9mm 0 0;font-size:14pt;font-style:italic;', book.by));
    book.pages.forEach((page, i) => sheet(false).append(picture(images[i], page.say, 224), put('p', 'margin:7mm 24mm 0;font-size:15pt;line-height:1.45;', page.text), put('p', 'margin:3mm 0 0;font-size:10pt;color:#8a7f74;', String(page.number))));
    document.body.append(all);
    try { return bro.pdf.print(all, { size: { width: '260mm', height: '230mm' }, margins: 0, title: book.title, ...(book.by ? { author: book.by } : {}), language: 'en' }); } finally { all.remove(); }
}
