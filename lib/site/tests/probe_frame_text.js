// What a page is told of the text in its frame, call by call: the same markup is measured
// in the page itself and in a frame, by the page. The two columns are to be the same.
//
// Run: bro-headless <any app> lib/site/tests/probe_frame_text.js
import { waitFor } from '/lib/kit/test.js';

const CSS = 'body { margin: 0; font: 16px sans-serif; } .a { width: 120px; margin: 0; color: #aaaaaa; }', TEXT = '<p class="a">One line and <a href="#x">another</a> that is longer than its box</p>';
const host = document.createElement('div'), frame = document.createElement('iframe');
host.style.cssText = 'position:absolute;left:0;top:0;width:360px;font:16px sans-serif;';
host.innerHTML = `<style>.a { width: 120px; margin: 0; color: #aaaaaa; }</style>${TEXT}`;
frame.style.cssText = 'position:absolute;left:0;top:300px;width:360px;height:300px;border:0;';
let loaded = false;
frame.addEventListener('load', () => { loaded = true; });
frame.srcdoc = `<!DOCTYPE html><html><head><style>${CSS}</style></head><body>${TEXT}</body></html>`;
document.body.append(host, frame);
waitFor(() => loaded, 'the frame');

const rects = (list) => [...list].map((r) => `${Math.round(r.width)}x${Math.round(r.height)}`).join(' ') || 'none';
function measure(doc, win) {
    const p = doc.querySelector('.a'), text = p.firstChild, over = (range) => { range.selectNodeContents(text); return range; }, s = win.getComputedStyle(p), out = {};
    const ask = (what, fn) => { try { out[what] = fn(); } catch (e) { out[what] = `throws ${e.message}`; } };
    ask('p.getBoundingClientRect', () => rects([p.getBoundingClientRect()]));
    ask('a.getClientRects', () => rects(p.querySelector('a').getClientRects()));
    ask('doc.createRange, text: getClientRects', () => rects(over(doc.createRange()).getClientRects()));
    ask('doc.createRange, text: getBoundingClientRect', () => rects([over(doc.createRange()).getBoundingClientRect()]));
    ask('new win.Range, text: getClientRects', () => rects(over(new win.Range()).getClientRects()));
    ask('win.getComputedStyle: color, fontSize, width', () => [s.color, s.fontSize, s.width].join(' '));
    ask('the page\u2019s own getComputedStyle', () => [getComputedStyle(p).color, getComputedStyle(p).fontSize].join(' '));
    return out;
}
const here = measure(host.ownerDocument, window), there = measure(frame.contentDocument, frame.contentWindow);
let wrong = 0;
for (const k in here) { const same = here[k] === there[k]; if (!same) wrong++; console.log(`${same ? 'same  ' : 'DIFFER'} ${k}: page ${here[k]} | frame ${there[k]}`); }
frame.remove(); host.remove();
if (wrong) throw new Error(`${wrong} of ${Object.keys(here).length} calls tell something else of a frame's text`);
