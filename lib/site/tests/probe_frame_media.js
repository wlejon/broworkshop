// Two things the judge asks of a frame: that widths in rem and em are counted as 16 px each in
// media queries, and that a frame loads though the page is measured right after it was put in.
//
// Run: bro-headless <any app> lib/site/tests/probe_frame_media.js
import { frames, waitFor } from '/lib/kit/test.js';

let wrong = 0;
const say = (what, got, want) => { const same = String(got) === String(want); if (!same) wrong++; console.log(`${same ? 'same  ' : 'DIFFER'} ${what}: ${got}, and it should be ${want}`); };
function put(html) {
    const f = document.createElement('iframe'), it = { f, loaded: false };
    f.style.cssText = 'position:absolute;left:0;top:0;width:1280px;height:300px;border:0;';
    f.addEventListener('load', () => { it.loaded = true; });
    f.srcdoc = `<!DOCTYPE html><html><head>${html}</head><body><p>Text</p></body></html>`;
    document.body.append(f);
    return it;
}

const ASKED = ['(min-width: 768px)', '(min-width: 48rem)', '(min-width: 48em)', '(max-width: 47.99rem)', '(width >= 48rem)'];
const a = put(`<style>${ASKED.map((q, i) => `@media ${q} { :root { --q${i}: yes; } }`).join('\n')}</style>`);
waitFor(() => a.loaded, 'the first frame');
for (const width of [1280, 360]) {
    a.f.style.width = `${width}px`;
    waitFor(() => a.f.contentWindow.innerWidth === width, `the frame to be ${width} px wide`);
    frames(2);
    const s = a.f.contentWindow.getComputedStyle(a.f.contentDocument.documentElement);
    ASKED.forEach((q, i) => {
        const want = q.includes('max') ? width < 768 : width >= 768;
        say(`${width} px, @media ${q}`, s.getPropertyValue(`--q${i}`).trim() === 'yes', want);
        say(`${width} px, matchMedia ${q}`, a.f.contentWindow.matchMedia(q).matches, want);
    });
}
a.f.remove();
frames(2);

const b = put('');
frames(20);
say('a frame loads', b.loaded, true);
b.f.remove();
frames(2);
const c = put('');
c.f.getBoundingClientRect();        // what a ResizeObserver does in every frame
frames(20);
say('a frame loads when the page is measured after it was put in', c.loaded, true);
c.f.remove();
if (wrong) throw new Error(`${wrong} answers are not what they should be`);
