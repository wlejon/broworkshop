// copy.js — the words of a box, the bars a till reads, and what of them a printer would send back.
//
//   const say = createCopy(net, ink, { faces: { heavy: createLettering(build({ weight: 150 })), plain: ... } });
//   say('front', 'plasters', { x: 45, y: 20, size: 14, face: 'heavy', align: 'middle', fill: ink(), on: ink('red') })      // SVG, and it is remembered
//   say.bars('base', '2000000000008', { x: 5, y: 4, tall: 14, turn: 90 })
//   say.faults()                                                                 // sentences; none when it can go to print
//
// Sizes in mm. `size` is that of the lettering: small letters are half of it high.

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], turned = (s) => [...s].map((c) => (c === '1' ? '0' : '1')).join(''), back = (s) => [...s].reverse().join(''), ODD = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
/** The last figure of an EAN-13 from its first twelve. */
export const check = (twelve) => (10 - [...String(twelve)].slice(0, 12).reduce((s, c, i) => s + +c * (i % 2 ? 3 : 1), 0) % 10) % 10;
/** An EAN-13 as its 95 parts, '1' for dark. */
export function ean(code) {
    const c = String(code); if (!/^\d{13}$/.test(c)) throw new Error(`an EAN-13 has thirteen figures, and '${c}' has not`); if (+c[12] !== check(c)) throw new Error(`the last figure of ${c} should be ${check(c)}`);
    const left = [...c.slice(1, 7)].map((d, i) => (ODD[+c[0]][i] === 'L' ? L[d] : back(turned(L[d])))).join(''), right = [...c.slice(7)].map((d) => turned(L[d])).join(''); return `101${left}01010${right}101`;
}
/** Read again from its parts: the thirteen figures, or null. */
export function readEan(bits) {
    if (bits.length !== 95 || !bits.startsWith('101') || !bits.endsWith('101') || bits.slice(45, 50) !== '01010') return null; const G = L.map((s) => back(turned(s))), R = L.map(turned); let odd = '', out = '';
    for (let i = 0; i < 6; i++) { const s = bits.slice(3 + i * 7, 10 + i * 7), l = L.indexOf(s), g = G.indexOf(s); if (l < 0 && g < 0) return null; odd += l >= 0 ? 'L' : 'G'; out += l >= 0 ? l : g; } for (let i = 0; i < 6; i++) { const r = R.indexOf(bits.slice(50 + i * 7, 57 + i * 7)); if (r < 0) return null; out += r; }
    const first = ODD.indexOf(odd); return first < 0 || +out[11] !== check(first + out) ? null : first + out;
}

/** `least` how high the smallest small letters may be, mm; `near` how close words may come to a fold or a cut; `drift` how far plates may be out of true. */
export function createCopy(net, ink, { faces, least = 1.2, near = 2, drift = 0.15 } = {}) {
    const words = [], codes = [], names = Object.keys(faces ?? {}); if (!names.length) throw new Error('createCopy() needs faces: { name: createLettering(...) }'); const f = (v) => +v.toFixed(3);
    const path = (contours) => contours.map((c) => 'M' + c.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z').join('');
    /** One line, or several with '\n' or `wide` to be broken in. Without a `fill` the last ink is laid over what they are `on`. `track` mm more between letters, `lead` from line to line (times the size). `stroke` how wide its thinnest line is, as a part of the size. */
    const say = (panel, text, { x = 0, y = 0, size = 5, face = names[0], align = 'start', track = 0, on = ink(), fill = ink.over(on, ink.names.at(-1)), wide = null, lead = 1.02, turn = 0 } = {}) => {
        const p = net.panels[panel]; if (!p) throw new Error(`this box has no '${panel}'`); const F = faces[face]; if (!F) throw new Error(`there is no face '${face}', only ${names.join(', ')}`);
        const lines = text.split('\n').flatMap((one) => { if (!wide) return [one]; const out = []; let l = ''; for (const w of one.split(' ')) { const t = l ? l + ' ' + w : w; if (l && F.set(t, { size, track }).width > wide) { out.push(l); l = w; } else l = t; } return [...out, l]; });
        let d = '', x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        lines.forEach((one, i) => { for (const l of F.set(one, { size, align, track, y: i * size * lead }).letters) d += path(l.contours.map((q) => q.map(([u, v]) => { const X = x + u * c - v * s, Y = y + u * s + v * c; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); return [X, Y]; }))); });
        words.push({ panel, text, size, face, fill, on, box: [x0, y0, x1, y1], lines: lines.length, stroke: (F.stroke ?? 0.09) * size }); say.end = y + lines.length * size * lead; return `<path fill="${fill}" d="${d}"/>`;
    };
    /** The bars alone, `tall` mm high, `scale` 0.8 to 2 times 0.33 mm to a part. `turn` 90 makes a ladder of them. */
    say.bars = (panel, code, { x = 0, y = 0, tall = 15, scale = 0.8, turn = 0, fill = ink(ink.names.at(-1)), on = ink(), quiet = 11 } = {}) => {
        const m = 0.33 * scale, bits = ean(code); let d = ''; for (let i = 0; i < 95;) { if (bits[i] === '0') { i++; continue; } let j = i; while (bits[j] === '1') j++; const a = f((quiet + i) * m), w = f((j - i) * m); d += turn ? `M${f(x)} ${f(y + a)}h${f(tall)}v${w}h${f(-tall)}Z` : `M${f(x + a)} ${f(y)}v${f(tall)}h${w}v${f(-tall)}Z`; i = j; }
        const long = (quiet + 95 + 7) * m; codes.push({ panel, code, scale, fill, on, tall, box: turn ? [x, y, x + tall, y + long] : [x, y, x + long, y + tall] }); return `<path fill="${on}" d="M${f(x)} ${f(y)}h${f(turn ? tall : long)}v${f(turn ? long : tall)}h${f(turn ? -tall : -long)}Z"/><path fill="${fill}" d="${d}"/>`;
    };
    const seen = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), bright = (h) => { const [r, g, b] = seen(h).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    /** What would be sent back, each in a sentence. */
    say.faults = () => {
        const out = [];
        for (const w of words) {
            const p = net.panels[w.panel], who = `${w.panel}: '${w.text.split('\n')[0].slice(0, 28)}'`, high = w.size * 0.5; if (high < least) out.push(`${who} has small letters ${high.toFixed(2)} mm high, and ${least} is the least that is read`);
            const room = Math.min(w.box[0], w.box[1], p.wide - w.box[2], p.tall - w.box[3]); if (room < near) out.push(`${who} comes within ${room.toFixed(1)} mm of an edge, and a fold may be ${near} mm out`);
            const a = bright(w.fill), b = bright(w.on), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < (w.size > 9 ? 3 : 4.5)) out.push(`${who} is too like its ground (${k.toFixed(1)} to 1)`);
            // Letters whose edge two plates share show a rim of one of them when these are out of true.
            const A = ink.of(w.fill) ?? {}, B = ink.of(w.on) ?? {}, meet = ink.names.filter((n) => Math.abs((A[n] ?? 0) - (B[n] ?? 0)) > 0.3); if (meet.length > 1 && w.stroke < 6 * drift) out.push(`${who} has its edge in ${meet.join(' and ')} at once, with strokes of ${w.stroke.toFixed(2)} mm`);
        }
        for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) { const a = words[i], b = words[j]; if (a.panel === b.panel && a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3]) out.push(`${a.panel}: '${a.text.slice(0, 20)}' and '${b.text.slice(0, 20)}' lie on each other`); }
        // Shut, the front's thumb hole shows a piece of the flap behind it.
        if (net.thumb) for (const w of words) if (w.panel === 'lidTuck' && w.box[1] < net.thumb * 0.8 + 0.3 && w.box[2] > net.wide / 2 - net.thumb && w.box[0] < net.wide / 2 + net.thumb) out.push(`lidTuck: a piece of '${w.text.slice(0, 28)}' shows in the thumb hole when the box is shut`);
        for (const c of codes) {
            const p = net.panels[c.panel]; if (c.scale < 0.8 || c.scale > 2) out.push(`${c.panel}: the bars are ${c.scale} of their size, and a till wants 0.8 to 2`); if (Math.min(c.box[0], c.box[1], p.wide - c.box[2], p.tall - c.box[3]) < 0) out.push(`${c.panel}: the bars go round a fold`);
            // A till looks with red light: to it red ink is paper.
            const dark = seen(c.fill)[0], pale = seen(c.on)[0]; if (pale - dark < 0.6) out.push(`${c.panel}: a till sees by red light, and in it these bars are hardly there`);
        }
        return out;
    };
    say.words = words; say.codes = codes; return say;
}
