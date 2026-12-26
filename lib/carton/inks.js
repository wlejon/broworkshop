// inks.js — few inks, and every colour one of them or two laid over each other: what is seen, and a plate for each.
//
//   const ink = createInks({ green: '#9ed0b8', red: '#e2482d', black: '#2a1a22' }, { paper: '#fff6e6' });
//   ink('green', 'red')                       // the brown the two make: a colour to be used in any SVG
//   ink('red:0.3')                            // a tint, a red dot screen that covers three tenths
//   ink()                                     // the bare board
//   ink.plate('red', svg)                     // the same drawing as the red plate has it, black where there is ink
//   await ink.printed(svg, { w, h, per: 12, out: { red: [0.1, -0.05] } })       // the sheet as it comes off the press, RGBA, red a tenth of a mm out of true
//
// An ink's colour is what it looks like on white; on the board both are seen. Whatever lies on top in the drawing knocks out what is under it. A colour that no ink makes is refused by name, so nothing reaches a printer that they cannot print.
const read = (h) => { const m = /^#([0-9a-f]{6})$/i.exec(h); if (!m) throw new Error(`a colour is '#rrggbb', and this is '${h}'`); return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); }, hex = (c) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

export function createInks(colours, { paper = '#ffffff' } = {}) {
    const names = Object.keys(colours), rgb = Object.fromEntries(names.map((n) => [n, read(colours[n])])), bare = read(paper), made = new Map();
    const over = (much) => bare.map((v, i) => names.reduce((s, n) => s * (1 - (much[n] ?? 0) * (1 - rgb[n][i] / 255)), v));
    const ink = (...what) => {
        const much = {}; for (const w of what) { const [n, k = '1'] = w.split(':'); if (!rgb[n]) throw new Error(`there is no ink '${n}', only ${names.join(', ')}`); if (!(+k > 0 && +k <= 1)) throw new Error(`a tint is over 0 and up to 1, and '${w}' is not`); much[n] = +k; }
        const key = names.map((n) => much[n] ?? 0).join(); let c = over(much), h = hex(c); while (made.has(h) && made.get(h).key !== key) { c = [c[0], c[1], c[2] + (c[2] > 250 ? -1 : 1)]; h = hex(c); }        // (Two that look the same must still be told apart.)
        made.set(h, { key, much }); return h;
    };
    ink.names = names; ink.paper = ink(); ink.of = (h) => made.get(String(h).toLowerCase())?.much ?? null;
    /** Every colour of the drawing looked up. Outlines without a colour, `none` and `url()` are let be. */
    const each = (svg, change) => svg.replace(/(fill|stroke)="([^"]*)"/g, (all, k, v) => { if (v === 'none' || v.startsWith('url(')) return all; const m = ink.of(v); if (!m) throw new Error(`no ink makes ${v}: ask for it with ink(${names.map((n) => `'${n}'`).join(', ')})`); return `${k}="${change(m)}"`; });
    ink.plate = (name, svg) => { if (!rgb[name]) throw new Error(`there is no ink '${name}'`); return each(svg, (m) => { const v = 255 * (1 - (m[name] ?? 0)); return hex([v, v, v]); }); };
    /** An ink laid over a colour that is there, which stays under it: no edge between two plates, so nothing shows when they are out of true. */
    ink.over = (colour, name, much = 1) => { const m = ink.of(colour); if (!m) throw new Error(`no ink makes ${colour}`); return ink(...Object.entries({ ...m, [name]: much }).map(([n, k]) => `${n}:${k}`)); };
    /** The names of the inks a drawing needs. */
    ink.used = (svg) => { const s = new Set(); each(svg, (m) => { for (const n of Object.keys(m)) s.add(n); return ''; }); return names.filter((n) => s.has(n)); };
    /** A drawing `w` by `h` mm, printed: { data, width, height, plates } with `per` px to a mm. `out` how far each plate is out of true, mm; `grain` how unevenly it lies. */
    ink.printed = async (svg, { w, h, per = 12, out = {}, grain = 0.02, seed = 5 } = {}) => {
        const W = Math.round(w * per), H = Math.round(h * per), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), data = new Uint8ClampedArray(W * H * 4), light = new Float32Array(W * H * 3); for (let i = 0; i < W * H; i++) for (let e = 0; e < 3; e++) light[i * 3 + e] = bare[e];
        const plates = {}; let s = seed >>> 0;
        for (const n of ink.used(svg)) {
            const [dx, dy] = out[n] ?? [0, 0], im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-dx} ${-dy} ${w} ${h}">${ink.plate(n, svg)}</svg>`); await im.decode();
            g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, W, H).data, a = plates[n] = new Uint8Array(W * H), k = rgb[n].map((v) => 1 - v / 255);
            for (let i = 0; i < W * H; i++) { const v = 1 - px[i * 4] / 255; a[i] = v * 255; if (v > 0.002) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const m = v * (1 - grain * (s / 4294967296)); for (let e = 0; e < 3; e++) light[i * 3 + e] *= 1 - m * k[e]; } }
        }
        for (let i = 0; i < W * H; i++) { data[i * 4] = light[i * 3]; data[i * 4 + 1] = light[i * 3 + 1]; data[i * 4 + 2] = light[i * 3 + 2]; data[i * 4 + 3] = 255; } return { data, width: W, height: H, per, plates };
    };
    return ink;
}
