// The signs across the top: each a button that shows what it writes, and the key that does the same.
import { h } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { glyph } from '/lib/score/glyphs.js';

const g = (name, x, y, s = 1) => ({ name, x, y, s });
const note = (head, flag, stem = true) => [g(head, -0.6, -1.4), ...(stem ? [{ line: [0.52, -1.3, 0.52, 2] }] : []), ...(flag ? [g(flag, 0.46, 2)] : [])];
const slur = { curve: true };

// id, its key, what it says, its picture (staff spaces from the middle, y up)
export const SIGNS = [
    [['len:1', '1', 'Whole note', note('head.whole', null, false).map((q) => ({ ...q, x: -0.85, y: 0 }))], ['len:2', '2', 'Half note', note('head.half')], ['len:4', '3', 'Quarter note', note('head.black')], ['len:8', '4', 'Eighth note', note('head.black', 'flag.8')], ['len:16', '5', 'Sixteenth note', note('head.black', 'flag.16')], ['len:32', '6', 'Thirty-second note', note('head.black', 'flag.32')],
        ['dot', '.', 'Half as long again', [...note('head.black').map((q) => (q.line ? q : { ...q })), g('dot', 1.1, -1.2, 1.3)]], ['triplet', 'K', 'Three in the time of two', [{ text: '3', size: 2.6 }]], ['rest', 'R', 'A rest', [g('rest.4', -0.5, 0)]]],
    [['alter:-1', '\u2212', 'Lower: flat', [g('acc.-1', -0.45, -0.4)]], ['alter:0', 'N', 'Natural', [g('acc.0', -0.35, 0)]], ['alter:1', '+', 'Higher: sharp', [g('acc.1', -0.5, 0)]], ['tie', 'T', 'Tie to the next note of the same pitch', [g('head.black', -2.3, 0.3, 0.8), g('head.black', 1.35, 0.3, 0.8), { ...slur, y: -0.7, w: 1.5 }]], ['slur', 'S', 'Slur over the notes chosen', [g('head.black', -2.3, -0.9, 0.8), g('head.black', 1.35, 0.1, 0.8), { ...slur, y: 1.1, w: 1.9, up: true }]]],
    [['mark:staccato', ',', 'Short', [g('head.black', -0.6, 0.5), g('staccato', 0, -1)]], ['mark:tenuto', '_', 'Held', [g('head.black', -0.6, 0.5), g('tenuto', 0, -1)]], ['mark:accent', '>', 'Accent', [g('head.black', -0.6, 0.7), g('accent', 0, -0.9)]], ['mark:fermata', '@', 'Pause', [g('fermata', 0, -0.6)]], ['mark:trill', '', 'Trill', [g('trill', -0.9, -0.6)]], ['mark:arpeggio', '', 'Rolled chord', [g('wave', -0.2, -1.5), g('wave', -0.2, -0.5), g('wave', -0.2, 0.5)]]],
    [...['pp', 'p', 'mp', 'mf', 'f', 'ff'].map((l) => ['loud:' + l, '', { pp: 'Very soft', p: 'Soft', mp: 'Rather soft', mf: 'Rather loud', f: 'Loud', ff: 'Very loud' }[l], [{ mid: 'loud.' + l, y: -0.4 }]]), ['hair:<', '[', 'Louder, over the notes chosen', [{ line: [-1.6, 0, 1.6, 0.7] }, { line: [-1.6, 0, 1.6, -0.7] }]], ['hair:>', ']', 'Softer, over the notes chosen', [{ line: [-1.6, 0.7, 1.6, 0] }, { line: [-1.6, -0.7, 1.6, 0] }]], ['pedal', 'P', 'Pedal, over the notes chosen', [{ mid: 'pedal', y: -0.7, s: 0.85 }]]],
    [['voice', 'V', 'Second voice on the staff', [g('head.black', -0.6, 0.5), { line: [0.52, 0.6, 0.52, 2.2] }, g('head.black', -0.6, -0.8), { line: [-0.52, -0.9, -0.52, -2.4] }]]],
];

/** Fills `root`; `press(id)` is called with a sign's name. Returns light(set of names). */
export function palette(root, press) {
    const buttons = new Map();
    for (const group of SIGNS) {
        const box = h('div.group'); root.appendChild(box);
        for (const [id, key, says, picture] of group) {
            const canvas = h('canvas'), b = h('button', { title: says + (key ? `  (${key})` : ''), 'data-sign': id }, canvas, h('span.key', {}, key)); b.addEventListener('click', () => { press(id); b.blur(); }); box.appendChild(b); buttons.set(id, { b, canvas, picture });
        }
    }
    const paint = ({ b, canvas, picture }) => {
        const { ctx, w, h: tall } = fitCanvas(canvas), k = 6.4, ink = b.classList.contains('on') ? '#16181c' : '#d9dce2'; ctx.clearRect(0, 0, w, tall); ctx.save(); ctx.translate(w / 2, tall / 2 + 1); ctx.scale(k, k); ctx.fillStyle = ink; ctx.strokeStyle = ink;
        for (const q of picture) {
            if (q.line) { ctx.lineWidth = 0.17; ctx.beginPath(); ctx.moveTo(q.line[0], -q.line[1]); ctx.lineTo(q.line[2], -q.line[3]); ctx.stroke(); }
            else if (q.curve) { const d = q.up ? -1 : 1; ctx.beginPath(); ctx.moveTo(-q.w, -q.y); ctx.quadraticCurveTo(0, -q.y + d * 1.9, q.w, -q.y); ctx.quadraticCurveTo(0, -q.y + d * 1.4, -q.w, -q.y); ctx.fill(); }
            else if (q.text) { ctx.font = `italic ${q.size}px Baskerville, Georgia, serif`; ctx.textAlign = 'center'; ctx.fillText(q.text, 0, q.size * 0.32); }
            else { const sign = glyph(q.mid ?? q.name), s = q.s ?? 1, x = q.mid ? -(sign.box[0] + sign.box[2]) / 2 * s : q.x; ctx.save(); ctx.translate(x, -q.y); ctx.scale(s, s); ctx.fill(new Path2D(sign.d)); ctx.restore(); }
        }
        ctx.restore();
    };
    const all = () => { for (const q of buttons.values()) paint(q); }; all(); window.addEventListener('resize', all);
    return { light(on) { for (const [id, q] of buttons) if (q.b.classList.contains('on') !== on.has(id)) { q.b.classList.toggle('on', on.has(id)); paint(q); } } };
}
