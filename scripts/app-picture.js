// scripts/app-picture.js: an app's picture for the launcher, taken headless of
// what a person would see: run by scripts/app-picture.sh, which gives --picture
// (the file to write), --clicks (what to click first, one after another: a button
// by its words, or an entry of the menu on the document's name) and --wait (ms).
import { clickOn, frames, waitFor } from '/lib/kit/test.js';

const fs = require('fs'), os = require('os'), path = require('path');
const given = (name) => bro.app.argv.find((a) => a.startsWith(`--${name}=`)).slice(name.length + 3);
const OUT = given('picture'), CLICKS = given('clicks'), WAIT = given('wait'), WIDE = 480, HIGH = 280;
const shows = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const named = (sel, words) => [...document.querySelectorAll(sel)].find((e) => shows(e) && e.textContent.trim().startsWith(words));

/** Real time, so that what works in the background gets there too. */
const wait = (ms) => { const end = Date.now() + ms; while (Date.now() < end) { frames(1); sleep(5); } };

wait(500);
for (const words of CLICKS.split('|').filter(Boolean)) {
    // A row may hold the button that is meant, and begins with the same words.
    let el = named('button, [role="button"], a', words) || named('.row', words);
    if (!el) {
        clickOn('#file');
        frames(2);
        el = named('#menu .row', words);
    }
    if (!el) throw new Error(`nothing says "${words}"`);
    clickOn(el);
    wait(500);
}
mouseMove(1, 1);
wait(Number(WAIT));
// A 3D scene is drawn finished: its shadows, sky and exposure.
perf.settle({ maxFrames: 3000 });

const whole = path.join(os.tmpdir(), `bro-picture-${process.pid}.png`), img = new Image();
screenshot(whole);
img.src = whole;
waitFor(() => img.complete && img.naturalWidth, 'the picture');
// The upper part, as wide as the window; halved until near its size, so that thin lines stay.
let from = img, w = img.naturalWidth, h = Math.min(img.naturalHeight, Math.round(w * HIGH / WIDE));
const drawn = (src, sw, sh, dw, dh) => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [dw, dh];
    c.getContext('2d').drawImage(src, 0, 0, sw, sh, 0, 0, dw, dh);
    return c;
};
while (w > 2 * WIDE) { from = drawn(from, w, h, w >> 1, h >> 1); w >>= 1; h >>= 1; }
const small = drawn(from, w, h, WIDE, HIGH);
fs.writeFileSync(OUT, Buffer.from(small.toDataURL('image/png').split(',')[1], 'base64'));
fs.unlinkSync(whole);
console.log(`picture: ${OUT}`);
