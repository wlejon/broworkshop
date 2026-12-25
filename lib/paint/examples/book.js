// The picture book of story.js: its pages painted to tests/out/shots/book-<n>.png, and once all of them are there, the book
// (tests/out/shots/book.pdf) and all its pictures on one sheet (tests/out/shots/paint-book.png).
//
// Run: bro-headless --grant files,declared lib-tests lib/paint/examples/book.js                  // every page, then the book
//      ... -- 1 2 3 4                                                                          // these pages only
//      ... -- bind                                                                             // the book from the pages there are
//      ... -- 1 7 scale=0.5
//
// Pages painted in one run leave each character beside themselves: tests/out/shots/book-nell.png, and so on.
import { bookOf, paintPage, printed, seenAgain } from '/lib/paint/book.js';
import { together } from '/lib/paint/look.js';
import { STORY } from '/lib/paint/examples/story.js';

const args = [...scriptArgs], scale = Number(args.find((a) => a.startsWith('scale='))?.slice(6) ?? 0.8), asked = args.filter((a) => /^\d+$/.test(a)).map(Number), book = bookOf(STORY), shots = 'tests/out/shots', fileOf = (n) => `${shots}/book-${n}.png`;
const odd = args.find((a) => !/^(\d+|bind|scale=[\d.]+)$/.test(a)) ?? asked.find((n) => !book.pages[n - 1]);
if (odd !== undefined) throw new Error(`'${odd}': say pages from 1 to ${book.pages.length}, bind, or scale=0.8`);
const save = (im, path) => writeFile(path, bro.image.encodePng(new Uint8Array(im.data.buffer, im.data.byteOffset, im.data.byteLength), im.width, im.height, 4));

const made = [];
if (!args.includes('bind')) for (const page of book.pages.filter((q) => !asked.length || asked.includes(q.number))) {
    const began = Date.now(), it = await paintPage(page, { scale });
    made.push(it);
    save(it.image, fileOf(page.number));
    console.log(`${page.number}: ${it.it.compositions[it.it.chosen].name}, ${it.it.mood}, ${((Date.now() - began) / 1000).toFixed(1)} s${it.it.unread.length ? `; not known: ${it.it.unread.join(', ')}` : ''}\n   ${it.it.said.replace(/\n/g, '\n   ')}`);
}
if (made.length > 1) for (const name of book.cast) if (made.some(({ it }) => it.group.members.some((m) => m.called === name.toLowerCase()))) save(seenAgain(made, name), `${shots}/book-${name.toLowerCase()}.png`);

// (A page that is not there yet is no error: the others are painted in another run.)
const there = (n) => { try { const im = bro.image.decodeOriented(fileOf(n)); return im?.width ? new ImageData(new Uint8ClampedArray(im.pixels), im.width, im.height) : null; } catch { return null; } };
const images = book.pages.map((q) => made.find((m) => m.page.number === q.number)?.image ?? there(q.number)), missing = book.pages.filter((_, i) => !images[i]).map((q) => q.number);
if (missing.length) console.log(`not bound yet: page ${missing.join(', ')} still to be painted`);
else {
    writeFile(`${shots}/book.pdf`, printed(book, images, { cover: 2 }));
    save(together(images.map((image, i) => ({ name: `${i + 1}`, image })), { across: 2 }), `${shots}/paint-book.png`);
    console.log(`${shots}/book.pdf, ${shots}/paint-book.png`);
}
